import { resolveSnapshotIdentity, ensureSnapshotAccountAliases } from "../lib/snapshot-identity.js";
import { getMadridParts, computeSnapshotBucketIso as computeBucketIso } from "../lib/snapshot-time.js";
export { getMadridParts, computeBucketIso };
import { timingSafeEqual } from "node:crypto";
import { parseT212PositionsResponse } from "../lib/t212-positions.js";
import {
  getMadridSnapshotDate,
  isDailyPositionSnapshotSlot,
  upsertDailyPositionSnapshot
} from "../lib/position-snapshots.js";

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  ).trim();
}

export function resolveScheduledAt(headers = {}, fallbackDate = new Date()) {
  const rawHeader = headers?.["ce-vsscheduledat"] ?? headers?.["Ce-Vsscheduledat"];
  if (rawHeader === undefined || rawHeader === null || rawHeader === "") {
    return { scheduledAt: fallbackDate, isScheduled: false, error: null };
  }
  const rawValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const timestamp = Date.parse(String(rawValue));
  if (!Number.isFinite(timestamp)) {
    return { scheduledAt: null, isScheduled: true, error: "El encabezado ce-vsscheduledat no contiene una fecha válida." };
  }
  return { scheduledAt: new Date(timestamp), isScheduled: true, error: null };
}

export function shouldRunNow(nowDate, forceMode = "", exactSchedule = false) {
  if (forceMode === "weekday_15m" || forceMode === "intraday_30m" || forceMode === "weekend_2h") {
    return { allowed: true, cadenceMode: forceMode };
  }
  const configuredMode = String(process.env.SNAPSHOT_CADENCE_MODE || "").trim();
  const { isWeekend, hr, min } = getMadridParts(nowDate);
  if (isWeekend) {
    const inWindow = hr >= 8 && hr <= 22;
    const isEvenTwoHourSlot = (hr % 2 === 0) && (exactSchedule ? min === 0 : min <= 15);
    return { allowed: inWindow && isEvenTwoHourSlot, cadenceMode: "weekend_2h" };
  }
  const inWeekdayWindow = hr >= 8 && hr <= 23;
  if (configuredMode === "intraday_30m") {
    const isHalfHourSlot = exactSchedule
      ? (min === 0 || min === 30)
      : ((min < 15) || (min >= 30 && min < 45));
    return { allowed: inWeekdayWindow && isHalfHourSlot, cadenceMode: "intraday_30m" };
  }
  return { allowed: inWeekdayWindow, cadenceMode: "weekday_15m" };
}

export function toOptionalFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function firstOptionalFiniteNumber(...values) {
  for (const value of values) {
    const number = toOptionalFiniteNumber(value);
    if (number !== null) return number;
  }
  return null;
}

function optionalCurrency(value) {
  const currency = String(value || "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : null;
}

export function mapSummaryToSnapshot(summary = {}) {
  const cash = summary?.cash || {};
  const investments = summary?.investments || {};
  const freeCash = firstOptionalFiniteNumber(cash.availableToTrade, cash.free);
  const rawInvestedValue = firstOptionalFiniteNumber(investments.currentValue, cash.invested);
  const investedValue = rawInvestedValue !== null && rawInvestedValue >= 0
    ? rawInvestedValue
    : null;
  const unrealizedPnl = firstOptionalFiniteNumber(investments.unrealizedProfitLoss, cash.ppl);
  // No sumar efectivo disponible e inversión para reconstruir el total:
  // T212 puede incluir efectivo reservado o dentro de Pies fuera de availableToTrade.
  const primaryTotalValue = toOptionalFiniteNumber(summary?.totalValue);
  const legacyTotalValue = toOptionalFiniteNumber(cash.total);
  // A positive legacy alias takes precedence when the primary field is zero;
  // otherwise an explicit zero remains a valid empty-account value.
  const totalValue = primaryTotalValue !== null && primaryTotalValue > 0
    ? primaryTotalValue
    : legacyTotalValue !== null && legacyTotalValue > 0
      ? legacyTotalValue
      : primaryTotalValue === 0 || legacyTotalValue === 0
        ? 0
        : null;
  // Seleccionar el primer código válido, no el primer valor truthy.
  const currency = optionalCurrency(summary?.currency) ?? optionalCurrency(cash.currency);
  const missingFields = [];
  if (freeCash === null) missingFields.push("efectivo disponible");
  if (investedValue === null) missingFields.push("valor invertido");
  if (unrealizedPnl === null) missingFields.push("P&L no realizado");
  if (totalValue === null) missingFields.push("valor total");
  if (!currency) missingFields.push("divisa de cuenta");
  return {
    totalValue: Number.isFinite(totalValue) && totalValue >= 0 ? totalValue : null,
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
    body: JSON.stringify({ query: queryText, params }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) {
    throw new Error(`Neon SQL HTTP ${res.status}`);
  }
  const json = await res.json();
  return Array.isArray(json?.rows) ? json.rows : [];
}

export async function dailyPositionSnapshotSchemaReady(queryNeonHttp, dbUrl) {
  if (typeof queryNeonHttp !== "function") {
    throw new TypeError("queryNeonHttp debe ser una función.");
  }
  const rows = await queryNeonHttp(
    dbUrl,
    `SELECT
       to_regclass('public.portfolio_position_snapshots') IS NOT NULL AS header_exists,
       to_regclass('public.portfolio_position_snapshot_items') IS NOT NULL AS items_exist`
  );
  return Boolean(rows[0]?.header_exists && rows[0]?.items_exist);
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


export function hasCompleteDailySnapshotAtOrAfter(existingRows, attemptedCapturedAt) {
  if (!Array.isArray(existingRows)) return false;
  const attemptedMs = new Date(attemptedCapturedAt).getTime();
  if (!Number.isFinite(attemptedMs)) return false;
  return existingRows.some((row) => {
    if (row?.data_status !== "complete") return false;
    const existingMs = new Date(row.captured_at).getTime();
    return Number.isFinite(existingMs) && existingMs >= attemptedMs;
  });
}

async function captureDailyPositionSnapshot({
  dbUrl,
  accountId,
  host,
  t212Headers,
  scheduledAt,
  capturedAt,
  summarySnapshot
}) {
  const snapshotDate = getMadridSnapshotDate(scheduledAt);
  const base = {
    accountId,
    snapshotDate,
    capturedAt,
    baseCurrency: summarySnapshot?.currency ?? null,
    reportedInvestedValue: summarySnapshot?.investedValue ?? null,
    source: "trading212_positions"
  };

  const persistError = async (message) => {
    const saved = await upsertDailyPositionSnapshot(queryNeonHttp, dbUrl, {
      ...base,
      dataStatus: "error",
      reconciliationStatus: "not_comparable",
      positions: [],
      errorMessage: message
    });
    return {
      attempted: true,
      stored: saved.stored,
      dataStatus: "error",
      reason: message,
      snapshotDate
    };
  };

  try {
    // El cron nunca ejecuta DDL de las tablas nuevas: la migración requiere aprobación explícita.
    const schemaReady = await dailyPositionSnapshotSchemaReady(queryNeonHttp, dbUrl);
    if (!schemaReady) {
      return {
        attempted: false,
        skipped: true,
        reason: "schema_not_initialized",
        migrationRequired: true,
        snapshotDate
      };
    }

    const existing = await queryNeonHttp(
      dbUrl,
      `SELECT data_status, captured_at
       FROM portfolio_position_snapshots
       WHERE account_id = $1 AND snapshot_date = $2
       LIMIT 1`,
      [accountId, snapshotDate]
    );
    if (hasCompleteDailySnapshotAtOrAfter(existing, capturedAt)) {
      return {
        attempted: false,
        skipped: true,
        reason: "already_complete",
        snapshotDate
      };
    }

    const positionsRes = await fetch(`${host}/api/v0/equity/positions`, {
      headers: t212Headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    if (!positionsRes.ok) {
      return await persistError(`Trading 212 positions HTTP ${positionsRes.status}`);
    }

    let rawPositions;
    try {
      rawPositions = await positionsRes.json();
    } catch (error) {
      return await persistError("Trading 212 devolvió JSON inválido en /equity/positions.");
    }

    const parsed = parseT212PositionsResponse(rawPositions, {
      baseCurrency: summarySnapshot?.currency ?? null,
      reportedInvestedValue: summarySnapshot?.investedValue ?? null
    });

    if (!parsed.ok) {
      return await persistError(parsed.errors.join("; ") || "Respuesta de posiciones no válida.");
    }

    const saved = await upsertDailyPositionSnapshot(queryNeonHttp, dbUrl, {
      ...base,
      positionsValueSum: parsed.positionsValueSum,
      positionCount: parsed.positionCount,
      dataStatus: parsed.dataStatus,
      reconciliationStatus: parsed.reconciliationStatus,
      reconciliationDifference: parsed.reconciliationDifference,
      positions: parsed.positions,
      errorMessage: parsed.missingFields.length
        ? `Datos parciales: ${parsed.missingFields.join(", ")}`
        : null
    });

    return {
      attempted: true,
      stored: saved.stored,
      skipped: !saved.stored,
      reason: saved.reason || null,
      dataStatus: parsed.dataStatus,
      reconciliationStatus: parsed.reconciliationStatus,
      positionCount: parsed.positionCount,
      snapshotDate
    };
  } catch {
    // La captura detallada nunca debe interrumpir el snapshot agregado existente.
    return {
      attempted: true,
      stored: false,
      dataStatus: "error",
      snapshotDate,
      error: "Error guardando la captura diaria de posiciones."
    };
  }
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

  // Bloquea ejecuciones automáticas fuera de Producción en Vercel salvo opt-in explícito.
  const vercelEnv = String(process.env.VERCEL_ENV || "").trim().toLowerCase();
  if (vercelEnv === "preview" && process.env.ALLOW_PREVIEW_CRON !== "true") {
    return res.status(200).json({
      ok: true,
      skipped: true,
      reason: "Cron de snapshots deshabilitado en entorno Preview."
    });
  }

  const dbUrl = getDatabaseUrl();
  const t212Key = (process.env.T212_API_KEY || "").trim();
  const t212Secret = (process.env.T212_API_SECRET || "").trim();
  const t212Env = String(process.env.T212_ENV || "").trim().toLowerCase();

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
  const scheduleTime = resolveScheduledAt(req.headers || {}, nowDate);
  if (scheduleTime.error) {
    return res.status(400).json({ ok: false, error: scheduleTime.error });
  }
  const scheduledAt = scheduleTime.scheduledAt;
  const forceMode = String(req.query?.mode || "").trim();
  const gate = shouldRunNow(scheduledAt, forceMode, scheduleTime.isScheduled);
  if (!gate.allowed) {
    return res.status(200).json({
      ok: true,
      skipped: true,
      reason: "Fuera de ventana horaria o tramo de cadencia",
      cadenceMode: gate.cadenceMode,
      scheduledAt: scheduledAt.toISOString(),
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
  const bucketAt = computeBucketIso(scheduledAt, gate.cadenceMode);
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

    const sumRes = await fetch(`${host}/api/v0/equity/account/summary`, {
      headers: t212Headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    if (!sumRes.ok) {
      // No fabricar ceros ante fallo o 429; registrar estado de error sin pisar último dato bueno.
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

      let dailyPositionsSnapshot = null;
      if (isDailyPositionSnapshotSlot(scheduledAt, gate.cadenceMode)) {
        dailyPositionsSnapshot = await captureDailyPositionSnapshot({
          dbUrl, accountId, host, t212Headers, scheduledAt, capturedAt: nowDate,
          summarySnapshot: { currency: null, investedValue: null }
        });
      }

      return res.status(200).json({
        ok: false,
        dataStatus: "error",
        error: `Trading 212 HTTP ${sumRes.status}`,
        bucketAt,
        dailyPositionsSnapshot
      });
    }

    const summary = await sumRes.json();
    const snapshot = mapSummaryToSnapshot(summary);
    let dailyPositionsSnapshot = null;
    if (isDailyPositionSnapshotSlot(scheduledAt, gate.cadenceMode)) {
      dailyPositionsSnapshot = await captureDailyPositionSnapshot({
        dbUrl,
        accountId,
        host,
        t212Headers,
        scheduledAt,
        capturedAt: nowDate,
        summarySnapshot: snapshot
      });
    }

    if (snapshot.totalValue === null || !snapshot.currency) {
      return res.status(200).json({
        ok: false,
        dataStatus: "partial",
        reason: "Valoración o divisa de cuenta no disponibles; se conserva la última fotografía válida.",
        missingFields: snapshot.missingFields,
        bucketAt,
        dailyPositionsSnapshot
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
      scheduledAt: scheduledAt.toISOString(),
      capturedAt: nowDate.toISOString(),
      bucketAt,
      portfolioValue: Number(totalVal.toFixed(2)),
      currency,
      dailyPositionsSnapshot
    });
  } catch {
    return res.status(500).json({ ok: false, error: "Error en ejecución programada." });
  }
}
