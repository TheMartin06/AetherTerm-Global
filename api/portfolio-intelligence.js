import { createHash } from "node:crypto";
import { requireOwnerSession } from "../lib/auth.js";
import {
  parseT212PositionsResponse,
  toOptionalFiniteNumber
} from "../lib/t212-positions.js";
import { calculatePortfolioComposition } from "../lib/portfolio-analytics.js";
import {
  createInstrumentTypeLookup,
  enrichT212PositionsWithMetadata
} from "../lib/t212-instrument-metadata.js";

const CACHE_TTL_MS = 60 * 1000;
const MIN_UPSTREAM_INTERVAL_MS = 5 * 1000;
const INSTRUMENT_METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const INSTRUMENT_METADATA_MIN_INTERVAL_MS = 50 * 1000;
const responseCache = new Map();
const lastUpstreamRequestAt = new Map();
const instrumentMetadataCache = new Map();
const lastInstrumentMetadataRequestAt = new Map();
const instrumentMetadataInFlight = new Map();

function buildAuthHeader(apiKey, apiSecret) {
  const key = String(apiKey || "").trim();
  const secret = String(apiSecret || "").trim();
  if (!key) return null;
  if (secret) return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
  return key.startsWith("Basic ") ? key : key;
}

function cacheKey(apiKey, apiSecret, environment) {
  return createHash("sha256")
    .update(`${environment}:${apiKey}:${apiSecret}`)
    .digest("hex");
}

function optionalCurrency(value) {
  const currency = String(value || "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : null;
}

function firstFinite(...values) {
  for (const value of values) {
    const number = toOptionalFiniteNumber(value);
    if (number !== null) return number;
  }
  return null;
}

function firstNonNegativeFinite(...values) {
  for (const value of values) {
    const number = toOptionalFiniteNumber(value);
    if (number !== null && number >= 0) return number;
  }
  return null;
}

export function mapAccountSummary(summary) {
  const cash = summary?.cash || {};
  const investments = summary?.investments || {};
  // Un campo principal presente pero inválido no debe bloquear el fallback legacy.
  const currency = optionalCurrency(summary?.currency) ?? optionalCurrency(cash.currency);
  const availableToTrade = firstFinite(cash.availableToTrade, cash.free);
  const investedValue = firstNonNegativeFinite(investments.currentValue, cash.invested);
  const primaryTotalValue = toOptionalFiniteNumber(summary?.totalValue);
  const legacyTotalValue = toOptionalFiniteNumber(cash.total);
  // Mantener la misma prioridad que el cron: un alias legacy positivo corrige
  // un total primario cero; si no hay alternativa positiva, el cero explícito vale.
  const totalValue = primaryTotalValue !== null && primaryTotalValue > 0
    ? primaryTotalValue
    : legacyTotalValue !== null && legacyTotalValue > 0
      ? legacyTotalValue
      : primaryTotalValue === 0 || legacyTotalValue === 0
        ? 0
        : null;
  const unrealizedPnl = firstFinite(investments.unrealizedProfitLoss, cash.ppl);
  const missingFields = [];
  if (!currency) missingFields.push("divisa de cuenta");
  if (availableToTrade === null) missingFields.push("efectivo disponible");
  if (investedValue === null) missingFields.push("valor invertido");
  if (totalValue === null) missingFields.push("valor total");
  if (unrealizedPnl === null) missingFields.push("P&L no realizado");
  return {
    currency,
    availableToTrade,
    investedValue,
    totalValue,
    unrealizedPnl,
    missingFields,
    dataStatus: missingFields.length ? "partial" : "complete"
  };
}

function pruneCache(now) {
  for (const [key, value] of responseCache) {
    if (now - value.cachedAt >= CACHE_TTL_MS) responseCache.delete(key);
  }
  while (responseCache.size > 10) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey === undefined) break;
    responseCache.delete(oldestKey);
  }
}

async function getInstrumentTypeMetadata(fingerprint, host, headers) {
  const now = Date.now();
  const cached = instrumentMetadataCache.get(fingerprint);
  if (cached && now < cached.expiresAt) {
    return {
      lookup: cached.lookup,
      status: cached.lookup.size && cached.status !== "available"
        ? "stale"
        : cached.status === "available"
          ? "cached"
          : cached.status
    };
  }

  const inFlight = instrumentMetadataInFlight.get(fingerprint);
  if (inFlight) return inFlight;

  const lastRequestAt = lastInstrumentMetadataRequestAt.get(fingerprint);
  if (lastRequestAt !== undefined && now - lastRequestAt < INSTRUMENT_METADATA_MIN_INTERVAL_MS) {
    return {
      lookup: cached?.lookup || new Map(),
      status: cached?.lookup?.size ? "stale" : "rate_limited"
    };
  }

  lastInstrumentMetadataRequestAt.set(fingerprint, now);
  const request = (async () => {
    const result = await fetchJson(
      `${host}/api/v0/equity/metadata/instruments`,
      headers
    );
    if (!result.ok || !Array.isArray(result.body)) {
      const failedAt = Date.now();
      const retryDelay = [401, 403].includes(result.status)
        ? INSTRUMENT_METADATA_CACHE_TTL_MS
        : result.status === 429
          ? Math.max(
              INSTRUMENT_METADATA_MIN_INTERVAL_MS,
              result.rateLimitResetAt ? result.rateLimitResetAt - failedAt : 0
            )
          : INSTRUMENT_METADATA_MIN_INTERVAL_MS;
      const status = [401, 403].includes(result.status)
        ? "permission_denied"
        : result.status === 429
          ? "rate_limited"
          : "unavailable";
      const lookup = cached?.lookup || new Map();
      instrumentMetadataCache.set(fingerprint, {
        cachedAt: failedAt,
        expiresAt: failedAt + retryDelay,
        lookup,
        status
      });
      return { lookup, status };
    }

    const lookup = createInstrumentTypeLookup(result.body);
    const status = lookup.size ? "available" : "empty";
    const fetchedAt = Date.now();
    instrumentMetadataCache.set(fingerprint, {
      cachedAt: fetchedAt,
      expiresAt: fetchedAt + INSTRUMENT_METADATA_CACHE_TTL_MS,
      lookup,
      status
    });
    return { lookup, status };
  })().catch(() => {
    const failedAt = Date.now();
    const lookup = cached?.lookup || new Map();
    instrumentMetadataCache.set(fingerprint, {
      cachedAt: failedAt,
      expiresAt: failedAt + INSTRUMENT_METADATA_MIN_INTERVAL_MS,
      lookup,
      status: "unavailable"
    });
    return { lookup, status: "unavailable" };
  });

  instrumentMetadataInFlight.set(fingerprint, request);
  try {
    return await request;
  } finally {
    if (instrumentMetadataInFlight.get(fingerprint) === request) {
      instrumentMetadataInFlight.delete(fingerprint);
    }
  }
}

async function fetchJson(url, headers) {
  try {
    const response = await fetch(url, {
      headers,
      cache: "no-store"
    });
    let body = null;
    if (response.ok) {
      try {
        body = await response.json();
      } catch {
        return { ok: false, status: response.status, error: "Respuesta JSON inválida." };
      }
    }
    const resetHeader = response.headers?.get?.("x-ratelimit-reset");
    const resetSeconds = resetHeader === null || resetHeader === undefined
      ? null
      : Number(resetHeader);
    return {
      ok: response.ok,
      status: response.status,
      body,
      rateLimitResetAt: Number.isFinite(resetSeconds) && resetSeconds > 0
        ? resetSeconds * 1000
        : null
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error?.message || "Error de red consultando Trading 212."
    };
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ connected: false, error: "Método no permitido." });
  }
  if (!requireOwnerSession(req, res)) return;

  const environment = String(process.env.T212_ENV || "").trim().toLowerCase();
  if (!["live", "demo"].includes(environment)) {
    return res.status(503).json({
      connected: false,
      error: "T212_ENV debe ser live o demo."
    });
  }

  const apiKey = String(process.env.T212_API_KEY || "").trim();
  const apiSecret = String(process.env.T212_API_SECRET || "").trim();
  const authHeader = buildAuthHeader(apiKey, apiSecret);
  if (!authHeader) {
    return res.status(503).json({
      connected: false,
      error: "Trading 212 no está configurado en el servidor."
    });
  }

  const now = Date.now();
  const fingerprint = cacheKey(apiKey, apiSecret, environment);
  const forceRefresh = String(req.query?.refresh || "") === "1";
  const cached = responseCache.get(fingerprint);
  const cacheIsFresh = cached && now - cached.cachedAt < CACHE_TTL_MS;
  if (cacheIsFresh && !forceRefresh) {
    return res.status(200).json({ ...cached.data, cached: true });
  }

  const lastRequestAt = lastUpstreamRequestAt.get(fingerprint);
  if (lastRequestAt !== undefined && now - lastRequestAt < MIN_UPSTREAM_INTERVAL_MS) {
    if (cacheIsFresh) {
      return res.status(200).json({
        ...cached.data,
        cached: true,
        refreshDeferred: true
      });
    }
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((MIN_UPSTREAM_INTERVAL_MS - (now - lastRequestAt)) / 1000)
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    return res.status(429).json({
      connected: false,
      error: "Para respetar el límite de Trading 212, espera unos segundos antes de volver a consultar."
    });
  }

  for (const [key, timestamp] of lastUpstreamRequestAt) {
    if (now - timestamp >= MIN_UPSTREAM_INTERVAL_MS) lastUpstreamRequestAt.delete(key);
  }
  lastUpstreamRequestAt.set(fingerprint, now);
  while (lastUpstreamRequestAt.size > 10) {
    const oldestKey = lastUpstreamRequestAt.keys().next().value;
    if (oldestKey === undefined) break;
    lastUpstreamRequestAt.delete(oldestKey);
  }
  pruneCache(now);

  const host = environment === "demo"
    ? "https://demo.trading212.com"
    : "https://live.trading212.com";
  const headers = { Authorization: authHeader, Accept: "application/json" };
  const [summaryResult, positionsResult] = await Promise.all([
    fetchJson(`${host}/api/v0/equity/account/summary`, headers),
    fetchJson(`${host}/api/v0/equity/positions`, headers)
  ]);

  if ([401, 403].includes(summaryResult.status) || [401, 403].includes(positionsResult.status)) {
    return res.status(401).json({
      connected: false,
      error: "Trading 212 ha rechazado la autenticación o los permisos de lectura."
    });
  }
  if (!positionsResult.ok) {
    const status = positionsResult.status === 429 ? 429 : 502;
    return res.status(status).json({
      connected: false,
      error: positionsResult.status === 429
        ? "Trading 212 ha limitado la lectura de posiciones. Inténtalo más tarde."
        : positionsResult.error || `No se pudo leer la cartera (HTTP ${positionsResult.status || "red"}).`
    });
  }

  const metadataNeeded = Array.isArray(positionsResult.body) &&
    positionsResult.body.some((position) =>
      !String(position?.instrument?.type || "").trim()
    );
  const instrumentMetadata = metadataNeeded
    ? await getInstrumentTypeMetadata(fingerprint, host, headers)
    : { lookup: new Map(), status: "not_needed" };
  const normalizedRawPositions = enrichT212PositionsWithMetadata(
    positionsResult.body,
    instrumentMetadata.lookup
  );

  const account = summaryResult.ok ? mapAccountSummary(summaryResult.body) : {
    currency: null,
    availableToTrade: null,
    investedValue: null,
    totalValue: null,
    unrealizedPnl: null,
    missingFields: [summaryResult.error || `resumen HTTP ${summaryResult.status || "red"}`],
    dataStatus: "partial"
  };

  const parsed = parseT212PositionsResponse(normalizedRawPositions, {
    baseCurrency: account.currency,
    reportedInvestedValue: account.investedValue
  });
  if (!parsed.ok) {
    return res.status(502).json({
      connected: false,
      error: parsed.errors.join("; ") || "Trading 212 devolvió una respuesta de posiciones no válida."
    });
  }

  const composition = calculatePortfolioComposition({
    positions: parsed.positions,
    baseCurrency: account.currency,
    reportedInvestedValue: account.investedValue
  });
  const dataStatus = parsed.dataStatus === "complete" && account.dataStatus === "complete"
    ? "complete"
    : "partial";
  const data = {
    connected: true,
    environment,
    fetchedAt: new Date().toISOString(),
    cached: false,
    dataStatus,
    account,
    positionDataStatus: parsed.dataStatus,
    positionMissingFields: parsed.missingFields,
    instrumentMetadataStatus: instrumentMetadata.status,
    reconciliationStatus: parsed.reconciliationStatus,
    reconciliationDifference: parsed.reconciliationDifference,
    composition,
    positions: parsed.positions
  };

  // Cache only complete readings; partial data must be eligible for a later recovery attempt.
  if (dataStatus === "complete") {
    responseCache.set(fingerprint, { cachedAt: now, data });
  }
  return res.status(200).json(data);
}
