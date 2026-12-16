import { requireOwnerSession } from "../lib/auth.js";
import { createHash, timingSafeEqual } from "node:crypto";

// Migración / esquema SQL de referencia para Neon PostgreSQL:
// Ver sección "Migraciones y variables de entorno (Neon + Vercel)" en README.md.

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();
}

function safeTokenEquals(a, b) {
  if (!a || !b) return false;
  const ba = Buffer.from(String(a), "utf8");
  const bb = Buffer.from(String(b), "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function isWriteAuthorized(req) {
  const expectedAppToken = (process.env.APP_TOKEN || "").trim();
  const expectedWriteToken = (process.env.SNAPSHOTS_WRITE_TOKEN || "").trim();
  const cronSecret = (process.env.CRON_SECRET || process.env.SCHEDULE_SECRET || "").trim();

  const sentAppToken = String(req.headers["x-app-token"] || "").trim();
  const sentWriteToken = String(req.headers["x-snapshots-token"] || "").trim();
  const authHeader = String(req.headers["authorization"] || "").trim();
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  // La mera presencia de x-t212-key NUNCA autoriza escrituras.
  if (expectedWriteToken && (safeTokenEquals(sentWriteToken, expectedWriteToken) || safeTokenEquals(bearerToken, expectedWriteToken))) {
    return true;
  }
  if (expectedAppToken && (safeTokenEquals(sentAppToken, expectedAppToken) || safeTokenEquals(bearerToken, expectedAppToken))) {
    return true;
  }
  if (cronSecret && (safeTokenEquals(bearerToken, cronSecret) || safeTokenEquals(sentWriteToken, cronSecret))) {
    return true;
  }
  return false;
}

export function deriveCanonicalAccountId({ apiKey = "", envMode = "live", accountScope = "", serverSecret = "", fallbackApiKey = "" } = {}) {
  const cleanKey = String(apiKey || "").trim();
  const cleanEnv = String(envMode || "live").trim().toLowerCase() || "live";
  const cleanScope = String(accountScope || "").trim();
  const cleanFallback = String(fallbackApiKey || "").trim();
  const secret = String(serverSecret || "").trim();

  const identityMaterial = cleanKey
    ? `${cleanEnv}:${cleanKey}`
    : (cleanScope || (cleanFallback ? `${cleanEnv}:${cleanFallback}` : "isolated_default"));

  return createHash("sha256")
    .update(`${secret || "aetherterm_canonical_v111"}::${identityMaterial}`)
    .digest("hex")
    .slice(0, 32);
}

function resolveIsolatedAccountId(req) {
  const serverSecret = (
    process.env.SNAPSHOTS_ACCOUNT_SALT ||
    process.env.APP_TOKEN ||
    process.env.CRON_SECRET ||
    ""
  ).trim();

  return deriveCanonicalAccountId({
    apiKey: req.headers["x-t212-key"] || "",
    envMode: req.headers["x-t212-env"] || req.query?.env || process.env.T212_ENV || "live",
    accountScope: req.headers["x-account-scope"] || "",
    serverSecret,
    fallbackApiKey: process.env.T212_API_KEY || ""
  });
}

function computeBucketIso(capturedAtDate, cadenceMode = "weekday_15m") {
  const ms = capturedAtDate.getTime();
  const stepMs = cadenceMode === "weekend_2h"
    ? 2 * 60 * 60 * 1000
    : cadenceMode === "intraday_30m"
      ? 30 * 60 * 1000
      : 15 * 60 * 1000;
  const bucketMs = Math.floor(ms / stepMs) * stepMs;
  return new Date(bucketMs).toISOString();
}

function getPeriodStartIso(period) {
  const now = Date.now();
  const p = String(period || "1M").toUpperCase();
  const dayMs = 24 * 60 * 60 * 1000;
  switch (p) {
    case "1D": return new Date(now - 1 * dayMs).toISOString();
    case "1W": return new Date(now - 7 * dayMs).toISOString();
    case "1M": return new Date(now - 30 * dayMs).toISOString();
    case "3M": return new Date(now - 90 * dayMs).toISOString();
    case "6M": return new Date(now - 180 * dayMs).toISOString();
    case "1Y": return new Date(now - 365 * dayMs).toISOString();
    case "TODO":
    default: return null;
  }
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

async function ensureSnapshotsTable(dbUrl) {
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
      source TEXT NOT NULL DEFAULT 'sync',
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (account_id, bucket_at)
    );
  `);
  await queryNeonHttp(dbUrl, `
    CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_account_captured
      ON portfolio_snapshots (account_id, captured_at DESC);
  `);
}

export default async function handler(req, res) {
  // El histórico de cartera es información financiera privada: nunca debe almacenarse en caché.
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");

  if (!requireOwnerSession(req, res)) return;

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    return res.status(503).json({
      configured: false,
      error: "Base de datos Neon no configurada en el servidor (DATABASE_URL ausente)."
    });
  }

  const accountId = resolveIsolatedAccountId(req);

  try {
    await ensureSnapshotsTable(dbUrl);

    if (req.method === "GET") {
      // GET exige token de acceso si APP_TOKEN o SNAPSHOTS_READ_TOKEN está configurado
      const readToken = (process.env.SNAPSHOTS_READ_TOKEN || process.env.APP_TOKEN || "").trim();
      const sentClientKey = String(req.headers["x-t212-key"] || "").trim();
      // Sin token configurado solo se permite leer con la propia clave T212 del navegador
      // (la cuenta se deriva de esa clave); nunca el histórico de la cuenta del servidor.
      if (!readToken && !sentClientKey) {
        return res.status(401).json({ error: "No autorizado: configura APP_TOKEN o envía tu clave de Trading 212." });
      }
      if (readToken && !sentClientKey) {
        const sentApp = String(req.headers["x-app-token"] || "").trim();
        const sentRead = String(req.headers["x-snapshots-token"] || "").trim();
        const authH = String(req.headers["authorization"] || "").trim();
        const bearer = authH.startsWith("Bearer ") ? authH.slice(7).trim() : "";
        if (!safeTokenEquals(sentApp, readToken) && !safeTokenEquals(sentRead, readToken) && !safeTokenEquals(bearer, readToken)) {
          return res.status(401).json({ error: "No autorizado para consultar el histórico." });
        }
      }

      const period = String(req.query?.period || "1M").toUpperCase();
      const sinceIso = getPeriodStartIso(period);
      const requestedLimit = Number(req.query?.limit || 2500);
      const safeLimit = Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(5000, Math.floor(requestedLimit))
        : 2500;
      const offsetRaw = Number(req.query?.offset || 0);
      const safeOffset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? Math.floor(offsetRaw) : 0;

      const rows = sinceIso
        ? await queryNeonHttp(
            dbUrl,
            `SELECT id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value, cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
             FROM portfolio_snapshots
             WHERE account_id = $1 AND captured_at >= $2
             ORDER BY captured_at ASC
             LIMIT $3 OFFSET $4`,
            [accountId, sinceIso, safeLimit, safeOffset]
          )
        : await queryNeonHttp(
            dbUrl,
            `SELECT id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value, cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
             FROM portfolio_snapshots
             WHERE account_id = $1
             ORDER BY captured_at ASC
             LIMIT $2 OFFSET $3`,
            [accountId, safeLimit, safeOffset]
          );

      return res.status(200).json({
        configured: true,
        period,
        limit: safeLimit,
        offset: safeOffset,
        hasMore: rows.length === safeLimit,
        snapshots: rows.map((r) => ({
          id: r.id,
          capturedAt: r.captured_at,
          bucketAt: r.bucket_at,
          cadenceMode: r.cadence_mode || "weekday_15m",
          currency: String(r.base_currency || "EUR").toUpperCase(),
          total: Number(r.portfolio_value),
          free: Number(r.cash_balance ?? 0),
          invested: Number(r.invested_value ?? 0),
          ppl: Number(r.unrealized_pnl ?? 0),
          dataStatus: r.data_status || "complete",
          source: r.source || "sync",
          errorMessage: r.error_message || null
        }))
      });
    }

    if (req.method === "POST") {
      if (!isWriteAuthorized(req)) {
        return res.status(401).json({ error: "No autorizado para escribir fotografías en Neon." });
      }

      let body = {};
      try {
        body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      } catch (e) {
        return res.status(400).json({ error: "Cuerpo JSON inválido." });
      }

      const totalVal = Number(body.portfolioValue ?? body.total);
      if (!Number.isFinite(totalVal) || totalVal <= 0 || totalVal > 1e12) {
        return res.status(400).json({ error: "Valor de cartera inválido o fuera de rango." });
      }

      const rawCcy = String(body.currency || "EUR").toUpperCase().replace(/[^A-Z]/g, "");
      const currency = /^[A-Z]{3,5}$/.test(rawCcy) ? rawCcy : "EUR";

      const nowDate = body.capturedAt ? new Date(body.capturedAt) : new Date();
      if (Number.isNaN(nowDate.getTime())) {
        return res.status(400).json({ error: "Fecha de captura inválida." });
      }

      const cadenceMode = ["weekday_15m", "weekend_2h", "intraday_30m"].includes(String(body.cadenceMode))
        ? String(body.cadenceMode)
        : "weekday_15m";
      const bucketAt = computeBucketIso(nowDate, cadenceMode);

      const cashBalance = Number.isFinite(Number(body.cashBalance ?? body.free)) ? Number(body.cashBalance ?? body.free) : 0;
      const investedValue = Number.isFinite(Number(body.investedValue)) ? Number(body.investedValue) : 0;
      const unrealizedPnl = Number.isFinite(Number(body.unrealizedPnl ?? body.ppl)) ? Number(body.unrealizedPnl ?? body.ppl) : 0;
      const dataStatus = ["complete", "partial", "error"].includes(String(body.dataStatus)) ? String(body.dataStatus) : "complete";
      const source = ["schedule", "manual", "sync"].includes(String(body.source)) ? String(body.source) : "manual";
      const errorMessage = body.errorMessage ? String(body.errorMessage).slice(0, 300) : null;

      // Regla de integridad: una fotografía parcial o errónea NUNCA sobrescribe una completa del mismo tramo.
      if (dataStatus === "complete") {
        await queryNeonHttp(
          dbUrl,
          `INSERT INTO portfolio_snapshots (
            account_id, captured_at, bucket_at, cadence_mode, base_currency,
            portfolio_value, cash_balance, invested_value, unrealized_pnl,
            data_status, source, error_message
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'complete', $10, $11)
          ON CONFLICT (account_id, bucket_at) DO UPDATE SET
            captured_at = EXCLUDED.captured_at,
            portfolio_value = EXCLUDED.portfolio_value,
            cash_balance = EXCLUDED.cash_balance,
            invested_value = EXCLUDED.invested_value,
            unrealized_pnl = EXCLUDED.unrealized_pnl,
            data_status = 'complete',
            source = EXCLUDED.source,
            error_message = EXCLUDED.error_message`,
          [
            accountId,
            nowDate.toISOString(),
            bucketAt,
            cadenceMode,
            currency,
            totalVal,
            cashBalance,
            investedValue,
            unrealizedPnl,
            source,
            errorMessage
          ]
        );
      } else {
        await queryNeonHttp(
          dbUrl,
          `INSERT INTO portfolio_snapshots (
            account_id, captured_at, bucket_at, cadence_mode, base_currency,
            portfolio_value, cash_balance, invested_value, unrealized_pnl,
            data_status, source, error_message
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
          ON CONFLICT (account_id, bucket_at) DO NOTHING`,
          [
            accountId,
            nowDate.toISOString(),
            bucketAt,
            cadenceMode,
            currency,
            totalVal,
            cashBalance,
            investedValue,
            unrealizedPnl,
            dataStatus,
            source,
            errorMessage
          ]
        );
      }

      return res.status(200).json({
        ok: true,
        capturedAt: nowDate.toISOString(),
        bucketAt,
        cadenceMode,
        dataStatus,
        source
      });
    }

    return res.status(405).json({ error: "Método no permitido." });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error de persistencia en Neon." });
  }
}
