import { deriveCanonicalAccountId } from "./snapshots.js";
import { timingSafeEqual } from "node:crypto";
import { createHash } from "node:crypto";

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();
}

function getMadridParts(dateObj = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(dateObj);
  const wd = parts.find((p) => p.type === "weekday")?.value || "Mon";
  const hr = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const min = Number(parts.find((p) => p.type === "minute")?.value || 0);
  const isWeekend = wd === "Sat" || wd === "Sun" || wd === "sáb." || wd === "dom.";
  return { isWeekend, hr, min };
}

function shouldRunNow(nowDate, forceMode = "") {
  if (forceMode === "weekday_15m" || forceMode === "intraday_30m" || forceMode === "weekend_2h") {
    return { allowed: true, cadenceMode: forceMode };
  }
  const configuredMode = String(process.env.SNAPSHOT_CADENCE_MODE || "").trim();
  const { isWeekend, hr, min } = getMadridParts(nowDate);
  if (isWeekend) {
    const inWindow = hr >= 8 && hr <= 22;
    const isEvenTwoHourSlot = (hr % 2 === 0) && min < 20;
    return { allowed: inWindow && isEvenTwoHourSlot, cadenceMode: "weekend_2h" };
  }
  const inWeekdayWindow = hr >= 8 && hr <= 23;
  if (configuredMode === "intraday_30m") {
    const isHalfHourSlot = (min < 15) || (min >= 30 && min < 45);
    return { allowed: inWeekdayWindow && isHalfHourSlot, cadenceMode: "intraday_30m" };
  }
  return { allowed: inWeekdayWindow, cadenceMode: "weekday_15m" };
}

function computeBucketIso(capturedAtDate, cadenceMode) {
  const stepMs = cadenceMode === "weekend_2h"
    ? 2 * 60 * 60 * 1000
    : cadenceMode === "intraday_30m"
      ? 30 * 60 * 1000
      : 15 * 60 * 1000;
  const bucketMs = Math.floor(capturedAtDate.getTime() / stepMs) * stepMs;
  return new Date(bucketMs).toISOString();
}

async function queryNeonHttp(dbUrl, queryText, params = []) {
  const parsed = new URL(dbUrl);
  const endpoint = `https://${parsed.hostname}/sql`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": dbUrl
    },
    body: JSON.stringify({ query: queryText, params })
  });
  if (!res.ok) {
    throw new Error(`Neon SQL HTTP ${res.status}`);
  }
  const json = await res.json();
  return Array.isArray(json?.rows) ? json.rows : [];
}

function buildAuthHeader(apiKey, apiSecret) {
  const key = (apiKey || "").trim();
  const secret = (apiSecret || "").trim();
  if (!key) return null;
  if (secret) {
    return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
  }
  return key.startsWith("Basic ") ? key : key;
}

export default async function handler(req, res) {
  // Protección obligatoria para tareas programadas (comparación en tiempo constante)
  const cronSecret = (process.env.CRON_SECRET || process.env.SCHEDULE_SECRET || "").trim();
  const authHeader = String(req.headers["authorization"] || "").trim();
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const customSecret = String(req.headers["x-schedule-secret"] || "").trim();
  const eqSafe = (a, b) => {
    if (!a || !b) return false;
    const ba = Buffer.from(String(a), "utf8");
    const bb = Buffer.from(String(b), "utf8");
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  };
  if (!cronSecret || (!eqSafe(bearerToken, cronSecret) && !eqSafe(customSecret, cronSecret))) {
    return res.status(401).json({ error: "No autorizado para tarea programada." });
  }

  const dbUrl = getDatabaseUrl();
  const t212Key = (process.env.T212_API_KEY || "").trim();
  const t212Secret = (process.env.T212_API_SECRET || "").trim();
  const t212Env = (process.env.T212_ENV || "live").toLowerCase();

  if (!dbUrl || !t212Key) {
    return res.status(503).json({
      ok: false,
      error: "Falta DATABASE_URL o T212_API_KEY en el entorno del servidor."
    });
  }
  if (!["live", "demo"].includes(t212Env)) {
    return res.status(503).json({
      ok: false,
      error: "T212_ENV debe ser live o demo."
    });
  }

  const nowDate = new Date();
  const forceMode = String(req.query?.mode || "").trim();
  const gate = shouldRunNow(nowDate, forceMode);
  if (!gate.allowed) {
    return res.status(200).json({
      ok: true,
      skipped: true,
      reason: "Fuera de ventana horaria o tramo de cadencia",
      cadenceMode: gate.cadenceMode,
      checkedAt: nowDate.toISOString()
    });
  }

  const serverSecret = (
    process.env.SNAPSHOTS_ACCOUNT_SALT ||
    process.env.APP_TOKEN ||
    process.env.CRON_SECRET ||
    ""
  ).trim();
  const accountId = deriveCanonicalAccountId({
    apiKey: t212Key,
    envMode: t212Env,
    serverSecret,
    fallbackApiKey: t212Key
  });
  const bucketAt = computeBucketIso(nowDate, gate.cadenceMode);
  const t212Headers = { Authorization: buildAuthHeader(t212Key, t212Secret), Accept: "application/json" };
  const host = t212Env === "demo" ? "https://demo.trading212.com" : "https://live.trading212.com";

  try {
    await queryNeonHttp(dbUrl, `
      CREATE TABLE IF NOT EXISTS portfolio_snapshots (
        id BIGSERIAL PRIMARY KEY,
        account_id TEXT NOT NULL,
        captured_at TIMESTAMPTZ NOT NULL,
        bucket_at TIMESTAMPTZ NOT NULL,
        cadence_mode TEXT NOT NULL DEFAULT 'weekday_15m',
        base_currency TEXT NOT NULL DEFAULT 'EUR',
        portfolio_value NUMERIC(18, 4) NOT NULL,
        cash_balance NUMERIC(18, 4) NOT NULL DEFAULT 0,
        invested_value NUMERIC(18, 4) NOT NULL DEFAULT 0,
        unrealized_pnl NUMERIC(18, 4) NOT NULL DEFAULT 0,
        data_status TEXT NOT NULL DEFAULT 'complete',
        source TEXT NOT NULL DEFAULT 'schedule',
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (account_id, bucket_at)
      );
    `);

    const sumRes = await fetch(`${host}/api/v0/equity/account/summary`, { headers: t212Headers, cache: "no-store" });
    if (!sumRes.ok) {
      // No fabricar ceros ante fallo o 429; registrar estado de error sin pisar último dato bueno
      await queryNeonHttp(
        dbUrl,
        `INSERT INTO portfolio_snapshots (
          account_id, captured_at, bucket_at, cadence_mode, base_currency,
          portfolio_value, cash_balance, invested_value, unrealized_pnl,
          data_status, source, error_message
        ) VALUES ($1, $2, $3, $4, 'EUR', 0, 0, 0, 0, 'error', 'schedule', $5)
        ON CONFLICT (account_id, bucket_at) DO NOTHING`,
        [accountId, nowDate.toISOString(), bucketAt, gate.cadenceMode, `T212 HTTP ${sumRes.status}`]
      );
      return res.status(200).json({
        ok: false,
        dataStatus: "error",
        error: `Trading 212 HTTP ${sumRes.status}`,
        bucketAt
      });
    }

    const summary = await sumRes.json();
    const cash = summary?.cash || {};
    const inv = summary?.investments || {};
    const freeCash = Number(cash.availableToTrade ?? cash.free ?? 0);
    const investedCash = Number(inv.currentValue ?? cash.invested ?? 0);
    const totalVal = Number(summary?.totalValue ?? cash.total ?? (freeCash + investedCash));
    const pplVal = Number(inv.unrealizedProfitLoss ?? cash.ppl ?? 0);
    const currency = String(summary?.currency || cash.currency || "EUR").toUpperCase();

    if (!Number.isFinite(totalVal) || totalVal <= 0) {
      return res.status(200).json({
        ok: false,
        dataStatus: "partial",
        reason: "Valoración no válida o cero; se conserva la última fotografía válida.",
        bucketAt
      });
    }

    await queryNeonHttp(
      dbUrl,
      `INSERT INTO portfolio_snapshots (
        account_id, captured_at, bucket_at, cadence_mode, base_currency,
        portfolio_value, cash_balance, invested_value, unrealized_pnl,
        data_status, source, error_message
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'complete', 'schedule', NULL)
      ON CONFLICT (account_id, bucket_at) DO UPDATE SET
        captured_at = EXCLUDED.captured_at,
        cadence_mode = EXCLUDED.cadence_mode,
        base_currency = EXCLUDED.base_currency,
        portfolio_value = EXCLUDED.portfolio_value,
        cash_balance = EXCLUDED.cash_balance,
        invested_value = EXCLUDED.invested_value,
        unrealized_pnl = EXCLUDED.unrealized_pnl,
        data_status = 'complete',
        source = 'schedule',
        error_message = NULL
      WHERE portfolio_snapshots.data_status <> 'complete'`,
      [
        accountId,
        nowDate.toISOString(),
        bucketAt,
        gate.cadenceMode,
        currency,
        Number(totalVal.toFixed(2)),
        Number(freeCash.toFixed(2)),
        Number(investedCash.toFixed(2)),
        Number(pplVal.toFixed(2))
      ]
    );

    return res.status(200).json({
      ok: true,
      dataStatus: "complete",
      cadenceMode: gate.cadenceMode,
      bucketAt,
      portfolioValue: Number(totalVal.toFixed(2)),
      currency
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || "Error en ejecución programada." });
  }
}
