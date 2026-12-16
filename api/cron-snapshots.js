import { resolveSnapshotIdentity, ensureSnapshotAccountAliases } from "../lib/snapshot-identity.js";
import { timingSafeEqual } from "node:crypto";

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();
}

function getMadridDateTimeParts(dateObj = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const parts = formatter.formatToParts(dateObj);
  const read = (type) => parts.find((p) => p.type === type)?.value;
  const wd = read("weekday") || "Mon";
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    isWeekend: wd === "Sat" || wd === "Sun" || wd === "sáb." || wd === "dom.",
    hr: Number(read("hour") || 0),
    min: Number(read("minute") || 0),
    sec: Number(read("second") || 0)
  };
}

export function getMadridParts(dateObj = new Date()) {
  const { isWeekend, hr, min } = getMadridDateTimeParts(dateObj);
  return { isWeekend, hr, min };
}

export function shouldRunNow(nowDate, forceMode = "") {
  if (forceMode === "weekday_15m" || forceMode === "intraday_30m" || forceMode === "weekend_2h") {
    return { allowed: true, cadenceMode: forceMode };
  }
  const configuredMode = String(process.env.SNAPSHOT_CADENCE_MODE || "").trim();
  const { isWeekend, hr, min } = getMadridParts(nowDate);
  if (isWeekend) {
    const inWindow = hr >= 8 && hr <= 22;
    const isEvenTwoHourSlot = (hr % 2 === 0) && min <= 15;
    return { allowed: inWindow && isEvenTwoHourSlot, cadenceMode: "weekend_2h" };
  }
  const inWeekdayWindow = hr >= 8 && hr <= 23;
  if (configuredMode === "intraday_30m") {
    const isHalfHourSlot = (min < 15) || (min >= 30 && min < 45);
    return { allowed: inWeekdayWindow && isHalfHourSlot, cadenceMode: "intraday_30m" };
  }
  return { allowed: inWeekdayWindow, cadenceMode: "weekday_15m" };
}

export function computeBucketIso(capturedAtDate, cadenceMode) {
  const local = getMadridDateTimeParts(capturedAtDate);
  const bucketHour = cadenceMode === "weekend_2h"
    ? Math.floor(local.hr / 2) * 2
    : local.hr;
  const bucketMinute = cadenceMode === "intraday_30m"
    ? Math.floor(local.min / 30) * 30
    : cadenceMode === "weekend_2h"
      ? 0
      : Math.floor(local.min / 15) * 15;

  // Conserva el offset real de este instante: también distingue las dos 02:00
  // que existen durante el cambio otoñal de hora en Europe/Madrid.
  const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hr, local.min, local.sec);
  const capturedAtSecond = Math.floor(capturedAtDate.getTime() / 1000) * 1000;
  const offsetMs = localAsUtc - capturedAtSecond;
  const bucketAsUtc = Date.UTC(local.year, local.month - 1, local.day, bucketHour, bucketMinute, 0);
  return new Date(bucketAsUtc - offsetMs).toISOString();
}

export function toOptionalFiniteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function firstOptionalFiniteNumber(...values) {
  for (const value of values) {
    const number = toOptionalFiniteNumber(value);
    if (number !== null) return number;
  }
  return null;
}

export function mapSummaryToSnapshot(summary = {}) {
  const cash = summary?.cash || {};
  const investments = summary?.investments || {};
  const freeCash = firstOptionalFiniteNumber(cash.availableToTrade, cash.free);
  const investedValue = firstOptionalFiniteNumber(investments.currentValue, cash.invested);
  const unrealizedPnl = firstOptionalFiniteNumber(investments.unrealizedProfitLoss, cash.ppl);
  // No sumar efectivo disponible e inversión para reconstruir el total:
  // T212 puede incluir efectivo reservado o dentro de Pies fuera de availableToTrade.
  const totalValue = [summary?.totalValue, cash.total]
    .map(toOptionalFiniteNumber)
    .find((value) => value !== null && value > 0) ?? null;
  const rawCurrency = String(summary?.currency || cash.currency || "").trim().toUpperCase();
  const currency = /^[A-Z]{3,5}$/.test(rawCurrency) ? rawCurrency : null;
  const missingFields = [];
  if (freeCash === null) missingFields.push("efectivo disponible");
  if (investedValue === null) missingFields.push("valor invertido");
  if (unrealizedPnl === null) missingFields.push("P&L no realizado");
  if (!currency) missingFields.push("divisa de cuenta");
  return {
    totalValue: Number.isFinite(totalValue) && totalValue > 0 ? totalValue : null,
    cashBalance: freeCash,
    investedValue,
    unrealizedPnl,
    currency,
    missingFields,
    dataStatus: missingFields.length ? "partial" : "complete"
  };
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
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Método no permitido." });
  }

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
  if (cronSecret.length < 16 || (!eqSafe(bearerToken, cronSecret) && !eqSafe(customSecret, cronSecret))) {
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

  const identity = resolveSnapshotIdentity();
  if (!identity.ok) {
    return res.status(503).json({
      ok: false,
      error: identity.reason === "invalid_stable_identity_config"
        ? "La identidad estable de snapshots requiere SNAPSHOTS_ACCOUNT_ID (16-128 caracteres alfanuméricos) y SNAPSHOTS_ACCOUNT_SALT (al menos 32 caracteres)."
        : "No se pudo resolver una identidad de snapshots válida."
    });
  }
  const accountId = identity.canonicalAccountId;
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

    await ensureSnapshotAccountAliases(queryNeonHttp, dbUrl, identity);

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
    const snapshot = mapSummaryToSnapshot(summary);
    if (snapshot.totalValue === null || !snapshot.currency) {
      return res.status(200).json({
        ok: false,
        dataStatus: "partial",
        reason: "Valoración o divisa de cuenta no disponibles; se conserva la última fotografía válida.",
        missingFields: snapshot.missingFields,
        bucketAt
      });
    }
    const totalVal = snapshot.totalValue;
    // La columna histórica es NOT NULL; el cero almacenado es solo un marcador técnico.
    // La API de lectura devuelve null cuando data_status=partial, para no presentarlo como un P&L real.
    const freeCash = snapshot.cashBalance ?? 0;
    const investedCash = snapshot.investedValue ?? 0;
    const pplVal = snapshot.unrealizedPnl ?? 0;
    const currency = snapshot.currency;

    await queryNeonHttp(
      dbUrl,
      `INSERT INTO portfolio_snapshots (
        account_id, captured_at, bucket_at, cadence_mode, base_currency,
        portfolio_value, cash_balance, invested_value, unrealized_pnl,
        data_status, source, error_message
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'schedule', $11)
      ON CONFLICT (account_id, bucket_at) DO UPDATE SET
        captured_at = EXCLUDED.captured_at,
        cadence_mode = EXCLUDED.cadence_mode,
        base_currency = EXCLUDED.base_currency,
        portfolio_value = EXCLUDED.portfolio_value,
        cash_balance = EXCLUDED.cash_balance,
        invested_value = EXCLUDED.invested_value,
        unrealized_pnl = EXCLUDED.unrealized_pnl,
        data_status = EXCLUDED.data_status,
        source = 'schedule',
        error_message = EXCLUDED.error_message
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
        Number(pplVal.toFixed(2)),
        snapshot.dataStatus,
        snapshot.missingFields.length ? `Datos incompletos: ${snapshot.missingFields.join(", ")}` : null
      ]
    );

    return res.status(200).json({
      ok: true,
      dataStatus: snapshot.dataStatus,
      missingFields: snapshot.missingFields,
      cadenceMode: gate.cadenceMode,
      bucketAt,
      portfolioValue: Number(totalVal.toFixed(2)),
      currency
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || "Error en ejecución programada." });
  }
}
