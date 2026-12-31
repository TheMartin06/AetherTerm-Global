import { requireOwnerSession } from "../lib/auth.js";
import { resolveSnapshotIdentity, ensureSnapshotAccountAliases } from "../lib/snapshot-identity.js";
import { computeSnapshotBucketIso as computeBucketIso } from "../lib/snapshot-time.js";
export { computeBucketIso };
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


const SUPPORTED_SNAPSHOT_PERIODS = new Set(["1D", "1W", "1M", "3M", "6M", "1Y"]);
const MAX_SNAPSHOT_HISTORY_OFFSET = 50000;

export function normalizeSnapshotHistoryQuery(query = {}) {
  const requestedPeriod = String(query.period || "1M").trim().toUpperCase();
  const period = SUPPORTED_SNAPSHOT_PERIODS.has(requestedPeriod) ? requestedPeriod : "1M";
  const requestedLimit = Number(query.limit || 2500);
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
    ? Math.max(1, Math.min(5000, Math.floor(requestedLimit)))
    : 2500;
  const requestedOffset = Number(query.offset || 0);
  const offset = Number.isFinite(requestedOffset) && requestedOffset >= 0
    ? Math.min(MAX_SNAPSHOT_HISTORY_OFFSET, Math.floor(requestedOffset))
    : 0;
  return { period, limit, offset };
}

function getPeriodStartIso(period) {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  switch (period) {
    case "1D": return new Date(now - 1 * dayMs).toISOString();
    case "1W": return new Date(now - 7 * dayMs).toISOString();
    case "3M": return new Date(now - 90 * dayMs).toISOString();
    case "6M": return new Date(now - 180 * dayMs).toISOString();
    case "1Y": return new Date(now - 365 * dayMs).toISOString();
    case "1M":
    default: return new Date(now - 30 * dayMs).toISOString();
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
    body: JSON.stringify({ query: queryText, params }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) {
    throw new Error(`Neon SQL HTTP ${res.status}`);
  }
  const json = await res.json();
  return Array.isArray(json?.rows) ? json.rows : [];
}

function optionalSnapshotNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export function isValidPortfolioSnapshotTotal(value) {
  if (typeof value !== "number" && typeof value !== "string") return false;
  if (typeof value === "string" && value.trim() === "") return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 1e12;
}

export function normalizeSnapshotCurrency(value) {
  if (typeof value !== "string") return null;
  const currency = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : null;
}

/**
 * Normalizes optional fields from the legacy snapshot write endpoint.
 * Cash and invested balances cannot be negative; P&L can be negative.
 * Booleans, blank strings and missing values are never coerced to numbers.
 */
export function normalizeSnapshotOptionalFields({
  cashBalance,
  investedValue,
  unrealizedPnl
} = {}) {
  const cash = optionalSnapshotNumber(cashBalance);
  const invested = optionalSnapshotNumber(investedValue);
  const pnl = optionalSnapshotNumber(unrealizedPnl);
  const missingFields = [];

  if (cash === null || cash < 0) missingFields.push("efectivo disponible");
  if (invested === null || invested < 0) missingFields.push("valor invertido");
  if (pnl === null) missingFields.push("P&L no realizado");

  return {
    cashBalance: cash !== null && cash >= 0 ? cash : 0,
    investedValue: invested !== null && invested >= 0 ? invested : 0,
    unrealizedPnl: pnl ?? 0,
    missingFields
  };
}

function readMissingSnapshotFields(errorMessage) {
  const marker = "Datos incompletos:";
  const message = String(errorMessage || "");
  const markerIndex = message.indexOf(marker);
  if (markerIndex < 0) return null;
  const description = message.slice(markerIndex + marker.length).split(" · ")[0];
  return new Set(description.split(",").map((field) => field.trim()).filter(Boolean));
}

export function formatPortfolioSnapshotRow(row = {}) {
  const allowedStatuses = new Set(["complete", "partial", "error"]);
  const dataStatus = allowedStatuses.has(row.data_status) ? row.data_status : "partial";
  const missingFields = readMissingSnapshotFields(row.error_message);
  // A legacy partial row without a field list cannot distinguish a real zero
  // from the technical zero used for a missing NOT NULL database value.
  const unclassifiedPartial = dataStatus === "partial" && missingFields === null;
  const isUnavailable = (field) =>
    dataStatus === "error" ||
    unclassifiedPartial ||
    Boolean(missingFields?.has(field));

  return {
    id: row.id,
    capturedAt: row.captured_at,
    bucketAt: row.bucket_at,
    cadenceMode: row.cadence_mode || "weekday_15m",
    currency: dataStatus === "error"
      ? null
      : normalizeSnapshotCurrency(row.base_currency),
    total: dataStatus === "error" ? null : optionalSnapshotNumber(row.portfolio_value),
    free: isUnavailable("efectivo disponible")
      ? null
      : optionalSnapshotNumber(row.cash_balance),
    invested: isUnavailable("valor invertido")
      ? null
      : optionalSnapshotNumber(row.invested_value),
    // Keep the historical API's conservative rule: any partial snapshot
    // must not expose P&L as if the whole financial record were complete.
    ppl: dataStatus === "complete"
      ? optionalSnapshotNumber(row.unrealized_pnl)
      : null,
    dataStatus,
    source: row.source || "sync",
    errorMessage: row.error_message || null
  };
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

async function resolveReadableSnapshotAccountIds(queryFn, dbUrl, identity) {
  const accountIds = [identity.canonicalAccountId];
  if (!identity || identity.mode !== "stable") return accountIds;

  const tableRows = await queryFn(
    dbUrl,
    "SELECT to_regclass('public.portfolio_snapshot_account_aliases') AS alias_table"
  );
  if (!tableRows[0]?.alias_table) return accountIds;

  const aliases = await queryFn(
    dbUrl,
    "SELECT legacy_account_id FROM portfolio_snapshot_account_aliases WHERE canonical_account_id = $1",
    [identity.canonicalAccountId]
  );

  for (const row of aliases) {
    const legacyId = String(row.legacy_account_id || "").trim();
    if (legacyId && !accountIds.includes(legacyId)) accountIds.push(legacyId);
  }
  return accountIds;
}

export default async function handler(req, res) {
  // El histórico de cartera es información financiera privada: nunca debe almacenarse en caché.
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");

  if (!requireOwnerSession(req, res)) return;

  // Rechaza métodos no admitidos antes de cualquier consulta o DDL en Neon.
  if (!["GET", "POST"].includes(String(req.method || "").toUpperCase())) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método no permitido." });
  }

  if (!String(process.env.T212_API_KEY || "").trim()) {
    return res.status(503).json({
      configured: false,
      error: "Snapshots requiere T212_API_KEY en el servidor para identificar de forma estable la cuenta."
    });
  }
  const serverEnv = String(process.env.T212_ENV || "").trim().toLowerCase();
  if (!["live", "demo"].includes(serverEnv)) {
    return res.status(503).json({ configured: false, error: "T212_ENV debe ser live o demo." });
  }

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    return res.status(503).json({
      configured: false,
      error: "Base de datos Neon no configurada en el servidor (DATABASE_URL ausente)."
    });
  }

  const identity = resolveSnapshotIdentity();
  if (!identity.ok) {
    return res.status(503).json({
      configured: false,
      error: identity.reason === "invalid_stable_identity_config"
        ? "La identidad estable de snapshots requiere SNAPSHOTS_ACCOUNT_ID (16-128 caracteres alfanuméricos) y SNAPSHOTS_ACCOUNT_SALT (al menos 32 caracteres)."
        : "No se pudo resolver una identidad de snapshots válida."
    });
  }
  const accountId = identity.canonicalAccountId;

  try {
    if (req.method === "GET") {
      // La ruta GET solo consulta tablas existentes; nunca ejecuta CREATE TABLE, CREATE INDEX, INSERT ni UPDATE.
      const { period, limit: safeLimit, offset: safeOffset } = normalizeSnapshotHistoryQuery(req.query || {});
      const tableRows = await queryNeonHttp(
        dbUrl,
        "SELECT to_regclass('public.portfolio_snapshots') AS snapshots_table"
      );
      if (!tableRows[0]?.snapshots_table) {
        return res.status(200).json({
          configured: true,
          ready: false,
          migrationRequired: true,
          identityMode: identity.mode,
          stableIdentityConfigured: identity.mode === "stable",
          period,
          limit: safeLimit,
          offset: safeOffset,
          hasMore: false,
          snapshots: []
        });
      }

      const accountIds = await resolveReadableSnapshotAccountIds(queryNeonHttp, dbUrl, identity);
      const sinceIso = getPeriodStartIso(period);

      const accountIdPlaceholders = accountIds.map((_, index) => `$${index + 1}`).join(", ");
      const rows = sinceIso
        ? await queryNeonHttp(
            dbUrl,
            `SELECT id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value, cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
             FROM (
               SELECT DISTINCT ON (bucket_at)
                 id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value,
                 cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
               FROM portfolio_snapshots
               WHERE account_id IN (${accountIdPlaceholders}) AND captured_at >= $${accountIds.length + 1}
               ORDER BY bucket_at,
                 CASE data_status WHEN 'complete' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END,
                 (account_id = $${accountIds.length + 2}) DESC,
                 captured_at DESC
             ) AS account_snapshots
             ORDER BY captured_at ASC
             LIMIT $${accountIds.length + 3} OFFSET $${accountIds.length + 4}`,
            [...accountIds, sinceIso, accountId, safeLimit + 1, safeOffset]
          )
        : await queryNeonHttp(
            dbUrl,
            `SELECT id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value, cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
             FROM (
               SELECT DISTINCT ON (bucket_at)
                 id, captured_at, bucket_at, cadence_mode, base_currency, portfolio_value,
                 cash_balance, invested_value, unrealized_pnl, data_status, source, error_message
               FROM portfolio_snapshots
               WHERE account_id IN (${accountIdPlaceholders})
               ORDER BY bucket_at,
                 CASE data_status WHEN 'complete' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END,
                 (account_id = $${accountIds.length + 1}) DESC,
                 captured_at DESC
             ) AS account_snapshots
             ORDER BY captured_at ASC
             LIMIT $${accountIds.length + 2} OFFSET $${accountIds.length + 3}`,
            [...accountIds, accountId, safeLimit + 1, safeOffset]
          );

      return res.status(200).json({
        configured: true,
        identityMode: identity.mode,
        stableIdentityConfigured: identity.mode === "stable",
        period,
        limit: safeLimit,
        offset: safeOffset,
        hasMore: safeOffset < MAX_SNAPSHOT_HISTORY_OFFSET && rows.length > safeLimit,
        snapshots: rows.slice(0, safeLimit).map(formatPortfolioSnapshotRow)
      });
    }

    if (req.method === "POST") {
      // La sesión de propietario ya se ha validado al inicio del handler.
      // Las escrituras del cron usan su endpoint y secreto independientes.

      let body = {};
      try {
        body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      } catch (e) {
        return res.status(400).json({ error: "Cuerpo JSON inválido." });
      }

      const rawTotal = body.portfolioValue ?? body.total;
      if (!isValidPortfolioSnapshotTotal(rawTotal)) {
        return res.status(400).json({ error: "Valor de cartera inválido o fuera de rango." });
      }
      const totalVal = Number(rawTotal);

      const currency = normalizeSnapshotCurrency(body.currency);
      if (!currency) {
        return res.status(400).json({ error: "Divisa base ausente o inválida." });
      }

      const nowDate = body.capturedAt ? new Date(body.capturedAt) : new Date();
      if (Number.isNaN(nowDate.getTime())) {
        return res.status(400).json({ error: "Fecha de captura inválida." });
      }

      const rawSource = body.source === undefined || body.source === null
        ? ""
        : String(body.source).trim().toLowerCase();
      if (rawSource && rawSource !== "manual" && rawSource !== "sync") {
        return res.status(400).json({
          error: "El origen de captura solo admite 'manual' o 'sync'; 'schedule' está reservado al cron del servidor."
        });
      }
      const source = rawSource === "sync" ? "sync" : "manual";

      // Inicialización de tabla y aliases únicamente en operaciones de escritura validadas.
      await ensureSnapshotsTable(dbUrl);
      await ensureSnapshotAccountAliases(queryNeonHttp, dbUrl, identity);

      const cadenceMode = ["weekday_15m", "weekend_2h", "intraday_30m"].includes(String(body.cadenceMode))
        ? String(body.cadenceMode)
        : "weekday_15m";
      const bucketAt = computeBucketIso(nowDate, cadenceMode);

      const rawCashBalance = body.cashBalance ?? body.free;
      const rawInvestedValue = body.investedValue;
      const rawUnrealizedPnl = body.unrealizedPnl ?? body.ppl;
      const normalizedOptionalFields = normalizeSnapshotOptionalFields({
        cashBalance: rawCashBalance,
        investedValue: rawInvestedValue,
        unrealizedPnl: rawUnrealizedPnl
      });
      const {
        cashBalance,
        investedValue,
        unrealizedPnl,
        missingFields: missingSnapshotFields
      } = normalizedOptionalFields;
      const requestedDataStatus = ["complete", "partial", "error"].includes(String(body.dataStatus)) ? String(body.dataStatus) : "complete";
      const dataStatus = requestedDataStatus === "complete" && missingSnapshotFields.length ? "partial" : requestedDataStatus;
      const missingFieldsMessage = missingSnapshotFields.length
        ? `Datos incompletos: ${missingSnapshotFields.join(", ")}`
        : null;
      const suppliedErrorMessage = body.errorMessage ? String(body.errorMessage).slice(0, 300) : null;
      const errorMessage = [missingFieldsMessage, suppliedErrorMessage]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 500) || null;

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
  } catch {
    return res.status(500).json({ error: "Error de persistencia en Neon." });
  }
}
