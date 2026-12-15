import { createHash } from "node:crypto";

// SQL de referencia para crear/migrar la tabla en Neon:
// CREATE TABLE IF NOT EXISTS portfolio_snapshots (...)
// Ver documentación en README.md.

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();
}

function deriveAccountId(req) {
  const explicit = String(req.headers["x-account-id"] || req.query?.accountId || "").trim();
  if (explicit) {
    return createHash("sha256").update(explicit).digest("hex").slice(0, 20);
  }
  const t212Key = String(req.headers["x-t212-key"] || process.env.T212_API_KEY || "").trim();
  const envMode = String(req.headers["x-t212-env"] || req.query?.env || process.env.T212_ENV || "live").toLowerCase();
  if (t212Key) {
    return createHash("sha256").update(`${envMode}:${t212Key}`).digest("hex").slice(0, 20);
  }
  return "default_local_account";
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
  // Soporta endpoint HTTP SQL de Neon si DATABASE_URL apunta a host neon.tech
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
  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    return res.status(503).json({
      configured: false,
      error: "Base de datos Neon no configurada en el servidor (DATABASE_URL ausente)."
    });
  }

  const accountId = deriveAccountId(req);

  try {
    await ensureSnapshotsTable(dbUrl);

    if (req.method === "GET") {
      const period = String(req.query?.period || "1M").toUpperCase();
      const sinceIso = getPeriodStartIso(period);
      const rows = sinceIso
        ? await queryNeonHttp(
            dbUrl,
            `SELECT id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value, cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
             FROM portfolio_snapshots
             WHERE account_id = $1 AND captured_at >= $2
             ORDER BY captured_at ASC
             LIMIT 2500`,
            [accountId, sinceIso]
          )
        : await queryNeonHttp(
            dbUrl,
            `SELECT id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value, cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
             FROM portfolio_snapshots
             WHERE account_id = $1
             ORDER BY captured_at ASC
             LIMIT 2500`,
            [accountId]
          );

      return res.status(200).json({
        configured: true,
        period,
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
      const expectedToken = (process.env.APP_TOKEN || "").trim();
      const hasClientKey = Boolean(String(req.headers["x-t212-key"] || "").trim());
      if (!hasClientKey && expectedToken) {
        const sentToken = String(req.headers["x-app-token"] || "").trim();
        if (sentToken !== expectedToken) {
          return res.status(401).json({ error: "No autorizado para escribir fotografías." });
        }
      }

      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      const totalVal = Number(body.portfolioValue ?? body.total);
      if (!Number.isFinite(totalVal) || totalVal < 0) {
        return res.status(400).json({ error: "Valor de cartera inválido." });
      }

      const nowDate = body.capturedAt ? new Date(body.capturedAt) : new Date();
      if (Number.isNaN(nowDate.getTime())) {
        return res.status(400).json({ error: "Fecha de captura inválida." });
      }

      const cadenceMode = ["weekday_15m", "weekend_2h", "intraday_30m"].includes(String(body.cadenceMode))
        ? String(body.cadenceMode)
        : "weekday_15m";
      const bucketAt = computeBucketIso(nowDate, cadenceMode);
      const currency = String(body.currency || "EUR").toUpperCase().slice(0, 6);
      const cashBalance = Number.isFinite(Number(body.cashBalance ?? body.free)) ? Number(body.cashBalance ?? body.free) : 0;
      const investedValue = Number.isFinite(Number(body.investedValue)) ? Number(body.investedValue) : 0;
      const unrealizedPnl = Number.isFinite(Number(body.unrealizedPnl ?? body.ppl)) ? Number(body.unrealizedPnl ?? body.ppl) : 0;
      const dataStatus = ["complete", "partial", "error"].includes(String(body.dataStatus)) ? String(body.dataStatus) : "complete";
      const source = ["schedule", "manual", "sync"].includes(String(body.source)) ? String(body.source) : "manual";
      const errorMessage = body.errorMessage ? String(body.errorMessage).slice(0, 300) : null;

      await queryNeonHttp(
        dbUrl,
        `INSERT INTO portfolio_snapshots (
          account_id, captured_at, bucket_at, cadence_mode, base_currency,
          portfolio_value, cash_balance, invested_value, unrealized_pnl,
          data_status, source, error_message
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (account_id, bucket_at) DO UPDATE SET
          captured_at = EXCLUDED.captured_at,
          portfolio_value = EXCLUDED.portfolio_value,
          cash_balance = EXCLUDED.cash_balance,
          invested_value = EXCLUDED.invested_value,
          unrealized_pnl = EXCLUDED.unrealized_pnl,
          data_status = EXCLUDED.data_status,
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
          dataStatus,
          source,
          errorMessage
        ]
      );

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
