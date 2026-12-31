import { requireOwnerSession } from "../lib/auth.js";
import { resolveSnapshotIdentity } from "../lib/snapshot-identity.js";

const MAX_HISTORY_OFFSET = 10000;

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();
}

async function queryNeonHttp(dbUrl, queryText, params = []) {
  const parsed = new URL(dbUrl);
  const endpoint = `https://${parsed.hostname}/sql`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": dbUrl
    },
    body: JSON.stringify({ query: queryText, params }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`Neon SQL HTTP ${response.status}`);
  const json = await response.json();
  return Array.isArray(json?.rows) ? json.rows : [];
}

export function optionalNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatSnapshot(row) {
  const validStatuses = new Set(["complete", "partial", "error"]);
  const dataStatus = validStatuses.has(row.data_status) ? row.data_status : "partial";
  const rawPositionCount = optionalNumber(row.position_count);
  const positionCount = dataStatus === "error" ||
    rawPositionCount === null ||
    !Number.isInteger(rawPositionCount) ||
    rawPositionCount < 0
    ? null
    : rawPositionCount;

  return {
    id: row.id,
    snapshotDate: row.snapshot_date,
    capturedAt: row.captured_at,
    baseCurrency: row.base_currency || null,
    reportedInvestedValue: optionalNumber(row.reported_invested_value),
    positionsValueSum: optionalNumber(row.positions_value_sum),
    positionCount,
    dataStatus,
    reconciliationStatus: row.reconciliation_status || "not_comparable",
    reconciliationDifference: optionalNumber(row.reconciliation_difference),
    source: row.source || "trading212_positions",
    errorMessage: row.error_message || null
  };
}

function formatPosition(row) {
  return {
    t212Ticker: row.t212_ticker,
    isin: row.isin || null,
    instrumentType: row.instrument_type || null,
    instrumentName: row.instrument_name || null,
    quantity: optionalNumber(row.quantity),
    averagePricePaid: optionalNumber(row.average_price_paid),
    currentPrice: optionalNumber(row.current_price),
    instrumentCurrency: row.instrument_currency || null,
    walletCurrency: row.wallet_currency || null,
    positionValueAccount: optionalNumber(row.position_value_account),
    totalCostAccount: optionalNumber(row.total_cost_account),
    unrealizedPnlAccount: optionalNumber(row.unrealized_pnl_account),
    fxImpactAccount: optionalNumber(row.fx_impact_account),
    quantityAvailable: optionalNumber(row.quantity_available_for_trading),
    quantityInPies: optionalNumber(row.quantity_in_pies)
  };
}


async function resolveReadableSnapshotAccountIds(queryNeonHttp, dbUrl, identity) {
  const accountIds = [identity.canonicalAccountId];
  if (identity.mode !== "stable") return accountIds;

  const tableRows = await queryNeonHttp(
    dbUrl,
    "SELECT to_regclass('public.portfolio_snapshot_account_aliases') AS alias_table"
  );
  if (!tableRows[0]?.alias_table) return accountIds;

  const aliases = await queryNeonHttp(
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

function readBoundedInteger(value, fallback, maximum) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.min(maximum, Math.floor(parsed))
    : fallback;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ configured: false, error: "Método no permitido." });
  }
  if (!requireOwnerSession(req, res)) return;

  if (!String(process.env.T212_API_KEY || "").trim()) {
    return res.status(503).json({
      configured: false,
      error: "El historial de posiciones requiere T212_API_KEY en el servidor."
    });
  }
  const serverEnv = String(process.env.T212_ENV || "").trim().toLowerCase();
  if (!["live", "demo"].includes(serverEnv)) {
    return res.status(503).json({
      configured: false,
      error: "T212_ENV debe ser live o demo."
    });
  }

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) {
    return res.status(503).json({
      configured: false,
      error: "Base de datos Neon no configurada en el servidor."
    });
  }

  const identity = resolveSnapshotIdentity();
  if (!identity.ok) {
    return res.status(503).json({
      configured: false,
      error: identity.reason === "invalid_stable_identity_config"
        ? "La identidad estable de snapshots no está configurada correctamente."
        : "No se pudo resolver una identidad de snapshots válida."
    });
  }

  try {
    // La ruta GET solo consulta tablas existentes; el cron es quien registra aliases y crea tablas.
    const accountIds = await resolveReadableSnapshotAccountIds(queryNeonHttp, dbUrl, identity);
    const accountPlaceholders = accountIds.map((_, index) => `$${index + 1}`).join(", ");
    const tableRows = await queryNeonHttp(
      dbUrl,
      "SELECT to_regclass('public.portfolio_position_snapshots') AS header_table, to_regclass('public.portfolio_position_snapshot_items') AS items_table"
    );

    if (!tableRows[0]?.header_table || !tableRows[0]?.items_table) {
      return res.status(200).json({
        configured: true,
        ready: false,
        migrationRequired: true,
        identityMode: identity.mode,
        stableIdentityConfigured: identity.mode === "stable",
        snapshots: [],
        selectedSnapshot: null,
        positions: [],
        message: "El histórico detallado todavía no está inicializado. Requiere aplicar manualmente migrations/001_portfolio_position_snapshots.sql cuando se autorice."
      });
    }

    const requestedLimit = readBoundedInteger(req.query?.limit, 90, 365);
    const offset = readBoundedInteger(req.query?.offset, 0, MAX_HISTORY_OFFSET);

    const historyRowsWithLookahead = await queryNeonHttp(
      dbUrl,
      `SELECT id, snapshot_date::text AS snapshot_date, captured_at,
              base_currency, reported_invested_value, positions_value_sum,
              position_count, data_status, reconciliation_status,
              reconciliation_difference, source, error_message
       FROM (
         SELECT DISTINCT ON (snapshot_date)
                id, snapshot_date, captured_at, base_currency,
                reported_invested_value, positions_value_sum, position_count,
                data_status, reconciliation_status, reconciliation_difference,
                source, error_message, account_id
         FROM portfolio_position_snapshots
         WHERE account_id IN (${accountPlaceholders})
         ORDER BY snapshot_date,
           CASE data_status WHEN 'complete' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END,
           (account_id = $${accountIds.length + 1}) DESC,
           captured_at DESC
       ) AS account_position_snapshots
       ORDER BY snapshot_date DESC
       LIMIT $${accountIds.length + 2} OFFSET $${accountIds.length + 3}`,
      [...accountIds, identity.canonicalAccountId, requestedLimit + 1, offset]
    );
    // El offset está acotado a MAX_HISTORY_OFFSET. Si se alcanza ese techo,
    // no ofrecer otra página que volvería a solicitar el mismo offset.
    const hasMore = offset < MAX_HISTORY_OFFSET && historyRowsWithLookahead.length > requestedLimit;
    const historyRows = historyRowsWithLookahead.slice(0, requestedLimit);

    let selectedRow = historyRows[0] || null;
    const requestedDate = String(req.query?.snapshotDate || "").trim();
    if (requestedDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
        return res.status(400).json({ configured: true, error: "snapshotDate debe tener formato YYYY-MM-DD." });
      }
      const parsedDate = new Date(`${requestedDate}T00:00:00.000Z`);
      if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== requestedDate) {
        return res.status(400).json({ configured: true, error: "snapshotDate no es una fecha válida." });
      }
      const selectedRows = await queryNeonHttp(
        dbUrl,
        `SELECT id, snapshot_date::text AS snapshot_date, captured_at,
                base_currency, reported_invested_value, positions_value_sum,
                position_count, data_status, reconciliation_status,
                reconciliation_difference, source, error_message
         FROM portfolio_position_snapshots
         WHERE account_id IN (${accountPlaceholders}) AND snapshot_date = $${accountIds.length + 1}
         ORDER BY CASE data_status WHEN 'complete' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END,
                  (account_id = $${accountIds.length + 2}) DESC,
                  captured_at DESC
         LIMIT 1`,
        [...accountIds, requestedDate, identity.canonicalAccountId]
      );
      selectedRow = selectedRows[0] || null;
      if (!selectedRow) {
        return res.status(404).json({
          configured: true,
          error: "No existe una captura de posiciones para esa fecha."
        });
      }
    }

    const positionItemsQuery = `SELECT t212_ticker, isin, instrument_type, instrument_name,
                quantity, average_price_paid, current_price,
                instrument_currency, wallet_currency, position_value_account,
                total_cost_account, unrealized_pnl_account, fx_impact_account,
                quantity_available_for_trading, quantity_in_pies
         FROM portfolio_position_snapshot_items
         WHERE snapshot_id = $1
         ORDER BY position_value_account DESC NULLS LAST, t212_ticker ASC`;

    let positionRows = [];
    if (selectedRow) {
      positionRows = await queryNeonHttp(dbUrl, positionItemsQuery, [selectedRow.id]);
    }

    let previousSnapshotRow = null;
    let previousPositionRows = [];
    const includePrevious = ["1", "true"].includes(
      String(req.query?.includePrevious || "").trim().toLowerCase()
    );
    if (includePrevious && selectedRow) {
      const previousRows = await queryNeonHttp(
        dbUrl,
        `SELECT id, snapshot_date::text AS snapshot_date, captured_at,
                base_currency, reported_invested_value, positions_value_sum,
                position_count, data_status, reconciliation_status,
                reconciliation_difference, source, error_message
         FROM portfolio_position_snapshots
         WHERE account_id IN (${accountPlaceholders})
           AND snapshot_date < $${accountIds.length + 1}
         ORDER BY snapshot_date DESC,
                  CASE data_status WHEN 'complete' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END,
                  (account_id = $${accountIds.length + 2}) DESC,
                  captured_at DESC
         LIMIT 1`,
        [...accountIds, selectedRow.snapshot_date, identity.canonicalAccountId]
      );
      previousSnapshotRow = previousRows[0] || null;
      if (previousSnapshotRow) {
        previousPositionRows = await queryNeonHttp(
          dbUrl,
          positionItemsQuery,
          [previousSnapshotRow.id]
        );
      }
    }

    return res.status(200).json({
      configured: true,
      ready: true,
      identityMode: identity.mode,
      stableIdentityConfigured: identity.mode === "stable",
      limit: requestedLimit,
      offset,
      hasMore,
      snapshots: historyRows.map(formatSnapshot),
      selectedSnapshot: selectedRow ? formatSnapshot(selectedRow) : null,
      positions: positionRows.map(formatPosition),
      previousSnapshot: previousSnapshotRow ? formatSnapshot(previousSnapshotRow) : null,
      previousPositions: previousPositionRows.map(formatPosition)
    });
  } catch {
    return res.status(500).json({
      configured: true,
      error: "Error leyendo el historial diario de posiciones."
    });
  }
}
