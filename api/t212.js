import { requireOwnerSession } from "../lib/auth.js";
import { createHash } from "node:crypto";
import { buildEcbProviderRatesUrl, parseEcbProviderRates, validateEcbFxRequest } from "../lib/ecb-fx.js";

function buildAuthHeader(apiKey, apiSecret) {
  const key = (apiKey || "").trim();
  const secret = (apiSecret || "").trim();
  if (!key) return null;
  if (secret) {
    const token = Buffer.from(`${key}:${secret}`).toString("base64");
    return `Basic ${token}`;
  }
  return key.startsWith("Basic ") ? key : key;
}

const INSTRUMENTS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const INSTRUMENTS_MIN_COOLDOWN_MS = 50 * 1000;        // 50 segundos

let cachedInstrumentMap = {};
let instrumentsFetchedAt = 0;
let lastInstrumentAttemptAt = 0;

async function getInstrumentMetadataMap(baseUrl, headers) {
  const now = Date.now();
  const hasCached = Object.keys(cachedInstrumentMap).length > 0;
  const isFresh = hasCached && (now - instrumentsFetchedAt) < INSTRUMENTS_CACHE_TTL_MS;

  if (isFresh) {
    return cachedInstrumentMap;
  }

  // No volver a pedir antes de 50 segundos
  if ((now - lastInstrumentAttemptAt) < INSTRUMENTS_MIN_COOLDOWN_MS) {
    return cachedInstrumentMap;
  }

  lastInstrumentAttemptAt = now;
  try {
    const instRes = await fetch(`${baseUrl}/equity/metadata/instruments`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    if (instRes.status === 429) {
      // Servir caché aunque esté caducada si la API devuelve 429
      return cachedInstrumentMap;
    }
    if (instRes.ok) {
      const instList = await instRes.json();
      if (Array.isArray(instList) && instList.length > 0) {
        const nextMap = {};
        for (const inst of instList) {
          if (inst.ticker) nextMap[inst.ticker] = inst;
        }
        cachedInstrumentMap = nextMap;
        instrumentsFetchedAt = Date.now();
      }
    }
  } catch (e) {
    // Mantener caché caducada si falla la red
  }

  return cachedInstrumentMap;
}

const EXACT_ASSET_MAP = {
  "EXV1": { tvSymbol: "XETR:EXV1", yahooTicker: "EXV1.DE", newsQuery: "iShares STOXX Europe 600 Banks EXV1" },
  "VUSA": { tvSymbol: "LSE:VUSA", yahooTicker: "VUSA.L", newsQuery: "Vanguard S&P 500 VUSA" },
  "BATS": { tvSymbol: "LSE:BATS", yahooTicker: "BATS.L", newsQuery: "British American Tobacco" },
  "CS1":  { tvSymbol: "LSE:CS1",  yahooTicker: "CS1.L",  newsQuery: "CS1 FTSE 100" },
  "SGLN": { tvSymbol: "LSE:SGLN", yahooTicker: "SGLN.L", newsQuery: "precio del oro mercado" },
  "INRG": { tvSymbol: "LSE:INRG", yahooTicker: "INRG.L", newsQuery: "iShares Global Clean Energy" },
  "BCAT": { tvSymbol: "NYSE:BCAT", yahooTicker: "BCAT", newsQuery: "BlackRock Capital Allocation BCAT" },
  "LGEN": { tvSymbol: "LSE:LGEN", yahooTicker: "LGEN.L", newsQuery: "Legal & General" },
  "ADC":  { tvSymbol: "NYSE:ADC", yahooTicker: "ADC", newsQuery: "Agree Realty" },
  "PEP":  { tvSymbol: "NASDAQ:PEP", yahooTicker: "PEP", newsQuery: "PepsiCo" },
  "MAP":  { tvSymbol: "BME:MAP", yahooTicker: "MAP.MC", newsQuery: "Mapfre" },
  "SAN":  { tvSymbol: "BME:SAN", yahooTicker: "SAN.MC", newsQuery: "Banco Santander" },
  "CVX":  { tvSymbol: "NYSE:CVX", yahooTicker: "CVX", newsQuery: "Chevron" },
  "O":    { tvSymbol: "NYSE:O", yahooTicker: "O", newsQuery: "Realty Income" },
  "MO":   { tvSymbol: "NYSE:MO", yahooTicker: "MO", newsQuery: "Altria" },
  "BKT":  { tvSymbol: "BME:BKT", yahooTicker: "BKT.MC", newsQuery: "Bankinter" },
  "XOM":  { tvSymbol: "NYSE:XOM", yahooTicker: "XOM", newsQuery: "Exxon Mobil" },
  "MAIN": { tvSymbol: "NYSE:MAIN", yahooTicker: "MAIN", newsQuery: "Main Street Capital" },
  "RIO":  { tvSymbol: "NYSE:RIO", yahooTicker: "RIO", newsQuery: "Rio Tinto" },
  "LTC":  { tvSymbol: "NYSE:LTC", yahooTicker: "LTC", newsQuery: "LTC Properties" },
  "CNQ":  { tvSymbol: "NYSE:CNQ", yahooTicker: "CNQ", newsQuery: "Canadian Natural Resources" },
  "EPR":  { tvSymbol: "NYSE:EPR", yahooTicker: "EPR", newsQuery: "EPR Properties" },
  "T":    { tvSymbol: "NYSE:T", yahooTicker: "T", newsQuery: "AT&T" },
  "BBVA": { tvSymbol: "BME:BBVA", yahooTicker: "BBVA.MC", newsQuery: "BBVA" },
  "UNI":  { tvSymbol: "BME:UNI", yahooTicker: "UNI.MC", newsQuery: "Unicaja Banco" },
  "SAB":  { tvSymbol: "BME:SAB", yahooTicker: "SAB.MC", newsQuery: "Banco Sabadell" },
  "STAG": { tvSymbol: "NYSE:STAG", yahooTicker: "STAG", newsQuery: "STAG Industrial" },
  "CABK": { tvSymbol: "BME:CABK", yahooTicker: "CABK.MC", newsQuery: "CaixaBank" },
  "IDR":  { tvSymbol: "BME:IDR", yahooTicker: "IDR.MC", newsQuery: "Indra acciones bolsa" },
  "IBEX": { tvSymbol: "BME:IBC", yahooTicker: "^IBEX", newsQuery: "IBEX 35" }
};

function cleanBaseTicker(rawTicker) {
  const trimmed = String(rawTicker || "").trim();
  const parts = trimmed.split("_");
  const origHead = parts[0] || "";
  const suffix = parts.slice(1).join("_").toUpperCase();
  let token = origHead.toUpperCase();

  if (token === "IDRE") return "IDR";
  if (token === "MAPE") return "MAP";
  if (token === "SANE") return "SAN";
  if (token === "BKTE") return "BKT";
  if (token === "BBVAE") return "BBVA";
  if (token === "UNIE") return "UNI";
  if (token === "SABE") return "SAB";
  if (token === "CABKE") return "CABK";
  if (token === "EXV1D") return "EXV1";

  if (EXACT_ASSET_MAP[token]) return token;

  // Strip lowercase single-letter T212 exchange marker generically (e.g. ALVd_EQ -> ALV, MCp_EQ -> MC, RIOl_EQ -> RIO)
  if (suffix === "EQ" && origHead.length >= 2 && /[ledpas]$/.test(origHead)) {
    return origHead.slice(0, -1).toUpperCase();
  }

  if (token.length > 3 && (token.endsWith("L") || token.endsWith("D"))) {
    const candidate = token.slice(0, -1);
    if (EXACT_ASSET_MAP[candidate]) return candidate;
  }

  return token;
}

function detectListingMarket(rawTicker, currencyCode = "") {
  const raw = String(rawTicker || "").trim().toUpperCase();
  const parts = raw.split("_");
  const head = parts[0] || "";
  const suffix = parts.slice(1).join("_");
  const ccy = String(currencyCode || "").trim().toUpperCase();

  // Explicit T212 exchange/market suffix takes priority
  if (suffix.includes("US_EQ")) return { market: "US", tvExchange: "NASDAQ", yahooSuffix: "", confidence: "suffix" };
  if (suffix.includes("UK_EQ") || suffix.includes("L_EQ")) return { market: "UK", tvExchange: "LSE", yahooSuffix: ".L", confidence: "suffix" };
  if (suffix.includes("ES_EQ")) return { market: "ES", tvExchange: "BME", yahooSuffix: ".MC", confidence: "suffix" };
  if (suffix.includes("DE_EQ")) return { market: "DE", tvExchange: "XETR", yahooSuffix: ".DE", confidence: "suffix" };
  if (suffix.includes("CH_EQ")) return { market: "CH", tvExchange: "SIX", yahooSuffix: ".SW", confidence: "suffix" };
  if (suffix.includes("FR_EQ") || suffix.includes("NL_EQ")) return { market: "EU", tvExchange: "EURONEXT", yahooSuffix: ".PA", confidence: "suffix" };

  // Lowercase exchange marker encoded in raw T212 head before "_EQ" (e.g. RIOl_EQ, VUSAl_EQ, BBVAe_EQ, EXV1d_EQ)
  const origHead = String(rawTicker || "").trim().split("_")[0] || "";
  if (suffix === "EQ" && origHead.length >= 2) {
    const tail = origHead[origHead.length - 1];
    if (tail === "l") return { market: "UK", tvExchange: "LSE", yahooSuffix: ".L", confidence: "suffix" };
    if (tail === "e") return { market: "ES", tvExchange: "BME", yahooSuffix: ".MC", confidence: "suffix" };
    if (tail === "d") return { market: "DE", tvExchange: "XETR", yahooSuffix: ".DE", confidence: "suffix" };
    if (tail === "p") return { market: "EU", tvExchange: "EURONEXT", yahooSuffix: ".PA", confidence: "suffix" };
    if (tail === "a") return { market: "EU", tvExchange: "EURONEXT", yahooSuffix: ".AS", confidence: "suffix" };
    if (tail === "s") return { market: "CH", tvExchange: "SIX", yahooSuffix: ".SW", confidence: "suffix" };
  }

  // Cross-check unambiguous single-country currencies
  if (ccy === "GBX" || ccy === "GBP") return { market: "UK", tvExchange: "LSE", yahooSuffix: ".L", confidence: "currency" };
  if (ccy === "CHF") return { market: "CH", tvExchange: "SIX", yahooSuffix: ".SW", confidence: "currency" };
  if (ccy === "USD") return { market: "US", tvExchange: "NASDAQ", yahooSuffix: "", confidence: "currency" };

  // Unknown or multi-country currency (e.g. EUR without exchange suffix)
  return { market: null, tvExchange: null, yahooSuffix: "", confidence: "none" };
}

function tvExchangeToMarket(tvSymbol) {
  const ex = String(tvSymbol || "").split(":")[0].toUpperCase();
  if (ex === "BME") return "ES";
  if (ex === "LSE") return "UK";
  if (ex === "XETR" || ex === "FWB") return "DE";
  if (ex === "SIX") return "CH";
  if (ex === "EURONEXT" || ex === "EPA" || ex === "AMS") return "EU";
  if (ex === "NYSE" || ex === "NASDAQ" || ex === "AMEX") return "US";
  return null;
}

export function mapT212TickerToMarkets(t212Ticker, instrumentName = "", currencyCode = "", instrumentType = "") {
  const raw = String(t212Ticker || "").trim().toUpperCase();
  const base = cleanBaseTicker(t212Ticker);
  const nameLower = String(instrumentName || "").toLowerCase();
  const listing = detectListingMarket(t212Ticker, currencyCode);
  const ccy = String(currencyCode || "").trim().toUpperCase();

  let newsQuery = instrumentName && !/^[A-Z0-9_]{2,12}$/.test(instrumentName.trim())
    ? instrumentName.split("(")[0].trim()
    : base;
  if (nameLower.includes("gold") || nameLower.includes("oro")) {
    newsQuery = "precio del oro mercado";
  } else if (nameLower.includes("silver") || nameLower.includes("plata")) {
    newsQuery = "precio de la plata mercado";
  }

  // Use EXACT_ASSET_MAP only when it does NOT contradict the detected listing market/currency
  if (EXACT_ASSET_MAP[base]) {
    const m = EXACT_ASSET_MAP[base];
    const mappedMarket = tvExchangeToMarket(m.tvSymbol);
    const matchesDetected = !listing.market || !mappedMarket || listing.market === mappedMarket;
    if (matchesDetected) {
      return {
        base,
        tvSymbol: m.tvSymbol,
        yahooTicker: m.yahooTicker,
        newsQuery: m.newsQuery || newsQuery,
        market: mappedMarket || listing.market,
        instrumentType: String(instrumentType || "").toUpperCase(),
        mappingStatus: "confirmed"
      };
    }
    // Dual-listed or cross-exchange instrument (e.g. RIOl_EQ GBX vs RIO_US_EQ USD)
    if (listing.tvExchange) {
      return {
        base,
        tvSymbol: `${listing.tvExchange}:${base}`,
        yahooTicker: `${base}${listing.yahooSuffix}`,
        newsQuery,
        market: listing.market,
        instrumentType: String(instrumentType || "").toUpperCase(),
        mappingStatus: listing.confidence === "suffix" ? "confirmed" : "inferred"
      };
    }
  }

  // Generic deterministic mapping strictly from verified suffix/currency — NEVER guess US/NASDAQ by default!
  if (listing.tvExchange) {
    const yh = listing.market === "US" ? base.replace(".", "-") : `${base}${listing.yahooSuffix}`;
    return {
      base,
      tvSymbol: `${listing.tvExchange}:${base}`,
      yahooTicker: yh,
      newsQuery,
      market: listing.market,
      instrumentType: String(instrumentType || "").toUpperCase(),
      mappingStatus: listing.confidence === "suffix" ? "confirmed" : "inferred"
    };
  }

  // Ambiguous / insufficient market metadata: do NOT fabricate a US exchange symbol
  return {
    base,
    tvSymbol: null,
    yahooTicker: base,
    newsQuery,
    market: null,
    currency: ccy,
    instrumentType: String(instrumentType || "").toUpperCase(),
    mappingStatus: "ambiguous"
  };
}

// ---------------------------------------------------------------------------
// Historial (órdenes, dividendos, transacciones, órdenes pendientes)
// Se pide por secciones, con caché por cuenta (sin guardar nunca la clave) para
// no chocar con los límites de Trading 212 en cada refresco de 60 s.
// ---------------------------------------------------------------------------
const HISTORY_TTL_MS = 10 * 60 * 1000; // 10 min
const PENDING_TTL_MS = 50 * 1000;      // 50 s
export const T212_PORTFOLIO_CACHE_TTL_MS = 45 * 1000; // 45 s (rango 30-60 s)
export const T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS = 5 * 1000; // 5 s mínimo entre consultas upstream
const PAGE_LIMIT = 50;
export const T212_HISTORY_BURST_PAGE_LIMIT = 6;
const PROGRESSIVE_PAGES_PER_CALL = T212_HISTORY_BURST_PAGE_LIMIT;
// Pequeña separación entre llamadas de un mismo lote. El límite real lo controla
// x-ratelimit-remaining/reset devuelto por Trading 212, no un reloj fijo más lento.
const HISTORY_REQUEST_MIN_INTERVAL_MS = 250;
const HISTORY_RATE_LIMIT_FALLBACK_SECONDS = 60;
const SAFETY_MAX_PAGES_PER_SECTION = 250; // Tope de seguridad por sección
const HISTORY_SECTIONS = {
  orders:       { path: "/equity/history/orders",       maxPages: SAFETY_MAX_PAGES_PER_SECTION },
  dividends:    { path: "/equity/history/dividends",    maxPages: SAFETY_MAX_PAGES_PER_SECTION },
  transactions: { path: "/equity/history/transactions", maxPages: SAFETY_MAX_PAGES_PER_SECTION }
};

const sectionCache = new Map(); // `${huella}:${sección}` -> { ts, data }
const portfolioResponseCache = new Map(); // huella -> { cachedAt, data }
const portfolioLastUpstreamAt = new Map(); // huella -> timestamp
const portfolioRateLimitUntil = new Map(); // huella -> timestamp (bloqueo HTTP 429 upstream)
const portfolioInFlight = new Map(); // huella -> Promise

export function resetT212PortfolioCacheForTests() {
  portfolioResponseCache.clear();
  portfolioLastUpstreamAt.clear();
  portfolioRateLimitUntil.clear();
  portfolioInFlight.clear();
}

function parseRetryAfterSeconds(headers, nowMs = Date.now()) {
  let waitSeconds = null;
  const retryAfter = headers?.get?.("retry-after");
  if (retryAfter !== null && retryAfter !== undefined && String(retryAfter).trim() !== "") {
    const raw = String(retryAfter).trim();
    const numericSeconds = Number(raw);
    if (Number.isFinite(numericSeconds) && numericSeconds >= 0) {
      waitSeconds = Math.min(3600, Math.ceil(numericSeconds));
    } else {
      const dateDelayMs = Date.parse(raw) - nowMs;
      if (Number.isFinite(dateDelayMs) && dateDelayMs > 0) {
        waitSeconds = Math.min(3600, Math.ceil(dateDelayMs / 1000));
      }
    }
  }

  const resetHeader = headers?.get?.("x-ratelimit-reset");
  if (resetHeader !== null && resetHeader !== undefined && String(resetHeader).trim() !== "") {
    const resetNumeric = Number(String(resetHeader).trim());
    if (Number.isFinite(resetNumeric) && resetNumeric > 0) {
      const resetMs = resetNumeric > 1e12 ? resetNumeric : resetNumeric * 1000;
      const resetDelayMs = resetMs - nowMs;
      if (resetDelayMs > 0) {
        const resetDelaySeconds = Math.min(3600, Math.ceil(resetDelayMs / 1000));
        waitSeconds = waitSeconds === null
          ? resetDelaySeconds
          : Math.max(waitSeconds, resetDelaySeconds);
      }
    }
  }

  return waitSeconds;
}

function recordPortfolioRateLimit(fp, headers, nowMs = Date.now()) {
  const parsedSeconds = parseRetryAfterSeconds(headers, nowMs);
  const fallbackSeconds = Math.ceil(T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS / 1000);
  const effectiveSeconds = parsedSeconds !== null && parsedSeconds > 0
    ? parsedSeconds
    : fallbackSeconds;
  const candidateUntil = nowMs + effectiveSeconds * 1000;
  const existingUntil = portfolioRateLimitUntil.get(fp) || 0;
  // Nunca acortar un bloqueo más largo ya activo por una respuesta concurrente o sin cabeceras.
  const finalUntil = candidateUntil > existingUntil ? candidateUntil : existingUntil;
  portfolioRateLimitUntil.set(fp, finalUntil);
  return Math.max(1, Math.ceil((finalUntil - nowMs) / 1000));
}

function prunePortfolioCache(now) {
  for (const [key, entry] of portfolioResponseCache) {
    if (now - entry.cachedAt >= T212_PORTFOLIO_CACHE_TTL_MS) {
      portfolioResponseCache.delete(key);
    }
  }
  while (portfolioResponseCache.size > 10) {
    const oldestKey = portfolioResponseCache.keys().next().value;
    if (oldestKey === undefined) break;
    portfolioResponseCache.delete(oldestKey);
  }
  for (const [key, ts] of portfolioLastUpstreamAt) {
    if (now - ts >= T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS) {
      portfolioLastUpstreamAt.delete(key);
    }
  }
  while (portfolioLastUpstreamAt.size > 10) {
    const oldestKey = portfolioLastUpstreamAt.keys().next().value;
    if (oldestKey === undefined) break;
    portfolioLastUpstreamAt.delete(oldestKey);
  }
  for (const [key, until] of portfolioRateLimitUntil) {
    if (until <= now) {
      portfolioRateLimitUntil.delete(key);
    }
  }
  while (portfolioRateLimitUntil.size > 10) {
    const oldestKey = portfolioRateLimitUntil.keys().next().value;
    if (oldestKey === undefined) break;
    portfolioRateLimitUntil.delete(oldestKey);
  }
}

// Reserva secuencial por cuenta y endpoint dentro de esta instancia serverless.
// El navegador también aplica la misma separación entre pestañas; esta cola
// evita que dos rutas concurrentes de esta instancia pisen la ventana.
const historyLastRequestAt = new Map();
const historyRequestQueues = new Map();

async function waitForHistoryRequestSlot(host, path, headers) {
  const fingerprint = accountFingerprint(headers?.Authorization || "", host);
  const endpoint = new URL(path, host).pathname;
  const key = `${fingerprint}:${endpoint}`;
  const previous = historyRequestQueues.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  const queued = previous.then(() => current);
  historyRequestQueues.set(key, queued);

  await previous;
  try {
    const last = historyLastRequestAt.get(key);
    const waitMs = last === undefined
      ? 0
      : HISTORY_REQUEST_MIN_INTERVAL_MS - (Date.now() - last);
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    historyLastRequestAt.set(key, Date.now());
    while (historyLastRequestAt.size > 40) {
      const oldestKey = historyLastRequestAt.keys().next().value;
      if (oldestKey === undefined) break;
      historyLastRequestAt.delete(oldestKey);
    }
  } finally {
    release();
    if (historyRequestQueues.get(key) === queued) historyRequestQueues.delete(key);
  }
}

function accountFingerprint(authHeader, envMode) {
  return createHash("sha256").update(`${envMode}|${authHeader}`).digest("hex").slice(0, 16);
}

function buildRecordDedupKey(item, idx) {
  if (!item || typeof item !== "object") return `idx:${idx}`;

  // Una orden puede contener fills distintos. El ID del fill identifica cada
  // ejecución individual y evita colapsar dos ejecuciones de la misma orden.
  const fillId = item.fill?.id;
  if (fillId !== null && fillId !== undefined && String(fillId).trim() !== "") {
    return `fill:${String(fillId).trim()}`;
  }

  // Without a broker fill ID, the order ID is not a unique execution ID.
  // Two legitimate fills can have identical timestamps and economics; keep
  // both rather than guessing that matching payloads are duplicate records.
  if (item.fill && typeof item.fill === "object") return `idx:${idx}`;

  const id = item.id ?? item.reference ?? null;
  if (id !== null && id !== undefined && String(id).trim() !== "") {
    return `id:${String(id).trim()}`;
  }

  // Sin ID estable no podemos afirmar que dos operaciones aparentemente iguales
  // sean la misma: se conservan ambas para no borrar movimientos legítimos.
  return `idx:${idx}`;
}

function extractOldestTimestamp(items) {
  let oldestMs = null;
  let oldestIso = null;
  for (const it of items) {
    const rawTs = it?.dateTime ?? it?.paidOn ?? it?.fill?.filledAt ?? it?.fill?.timestamp ?? it?.createdAt ?? it?.order?.createdAt ?? null;
    if (!rawTs) continue;
    const ms = Date.parse(String(rawTs));
    if (Number.isFinite(ms) && (oldestMs === null || ms < oldestMs)) {
      oldestMs = ms;
      oldestIso = new Date(ms).toISOString();
    }
  }
  return oldestIso;
}

export function deduplicateHistoryRecords(rawItems) {
  const deduped = [];
  const seenKeys = new Set();
  let duplicatesRemoved = 0;
  rawItems.forEach((it, idx) => {
    const key = buildRecordDedupKey(it, idx);
    if (seenKeys.has(key)) {
      duplicatesRemoved += 1;
      return;
    }
    seenKeys.add(key);
    deduped.push(it);
  });
  return { deduped, duplicatesRemoved };
}

export function resolveT212PageUrl(host, nextPath, expectedPath) {
  try {
    const base = new URL(host);
    const target = new URL(String(nextPath || ""), base);
    const expected = new URL(String(expectedPath || ""), base);
    const allowedPaths = new Set([
      "/api/v0/equity/history/orders",
      "/api/v0/equity/history/dividends",
      "/api/v0/equity/history/transactions"
    ]);
    if (target.protocol !== "https:" || target.origin !== base.origin) return null;
    if (target.username || target.password) return null;
    // El cursor solo puede continuar la misma sección de historial solicitada.
    if (!allowedPaths.has(expected.pathname) || target.pathname !== expected.pathname) return null;
    return target.toString();
  } catch (e) {
    return null;
  }
}

export async function fetchPaginatedBatch(host, path, headers, startCursor = null, maxPagesPerCall = PROGRESSIVE_PAGES_PER_CALL) {
  const rawItems = [];
  const rawCursor = typeof startCursor === "string" && startCursor.trim() ? startCursor.trim() : null;
  let nextPath = rawCursor || `${path}?limit=${PAGE_LIMIT}`;
  let pages = 0;
  let error = null;
  let statusCode = null;
  let retryable = false;
  let retryAfterSeconds = null;
  const seenCursors = new Set();

  while (nextPath) {
    if (seenCursors.has(nextPath)) {
      error = "Cursor repetido detectado";
      nextPath = null;
      break;
    }
    seenCursors.add(nextPath);

    if (pages >= maxPagesPerCall) {
      break;
    }
    pages += 1;

    const fullUrl = resolveT212PageUrl(host, nextPath, path);
    if (!fullUrl) {
      error = "Ruta de paginación de Trading 212 no válida";
      nextPath = null;
      break;
    }
    let res;
    try {
      await waitForHistoryRequestSlot(host, path, headers);
      res = await fetch(fullUrl, { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
    } catch {
      error = "Error de red consultando historial de Trading 212.";
      retryable = true;
      break;
    }
    statusCode = res.status;
    if (!res.ok) {
      retryable = res.status === 429 || res.status >= 500;
      const retryAfter = res.headers?.get?.("retry-after");
      if (retryAfter) {
        const seconds = Number(retryAfter);
        const dateDelay = Date.parse(retryAfter) - Date.now();
        retryAfterSeconds = Number.isFinite(seconds) && seconds >= 0
          ? Math.min(3600, Math.ceil(seconds))
          : (Number.isFinite(dateDelay) && dateDelay > 0 ? Math.min(3600, Math.ceil(dateDelay / 1000)) : null);
      }
      // Trading 212 publica el instante Unix exacto del reinicio del cupo.
      // Usarlo como respaldo evita reintentar cada pocos segundos mientras
      // el mismo límite por cuenta sigue activo.
      const resetHeader = res.headers?.get?.("x-ratelimit-reset");
      const resetSeconds = resetHeader === null || resetHeader === undefined
        ? null
        : Number(resetHeader);
      const resetDelayMs = Number.isFinite(resetSeconds) && resetSeconds > 0
        ? resetSeconds * 1000 - Date.now()
        : 0;
      if (resetDelayMs > 0) {
        const resetDelaySeconds = Math.min(3600, Math.ceil(resetDelayMs / 1000));
        retryAfterSeconds = retryAfterSeconds === null
          ? resetDelaySeconds
          : Math.max(retryAfterSeconds, resetDelaySeconds);
      }
      error = res.status === 429 ? "Límite de peticiones T212 (HTTP 429)" : `HTTP ${res.status}`;
      break;
    }

    let json;
    try {
      json = await res.json();
    } catch (e) {
      error = "Respuesta JSON inválida";
      break;
    }

    const pageItems = Array.isArray(json?.items) ? json.items : (Array.isArray(json) ? json : []);
    rawItems.push(...pageItems);
    nextPath = typeof json?.nextPagePath === "string" && json.nextPagePath ? json.nextPagePath : null;

    // Trading 212 permite ráfagas dentro del cupo. Consumimos como máximo el
    // remanente que comunica cada respuesta y pausamos hasta su reset antes
    // de pedir otra página. Los límites son por cuenta y por endpoint.
    if (nextPath) {
      const remainingHeader = res.headers?.get?.("x-ratelimit-remaining");
      const resetHeader = res.headers?.get?.("x-ratelimit-reset");
      const remaining = remainingHeader === null || remainingHeader === undefined
        ? NaN
        : Number(remainingHeader);
      const resetSeconds = resetHeader === null || resetHeader === undefined
        ? NaN
        : Number(resetHeader);

      if (!Number.isFinite(remaining) || !Number.isFinite(resetSeconds)) {
        // Sin telemetría de cupo no seguimos a ciegas: una página ahora y
        // pausa conservadora de un minuto para no provocar un HTTP 429.
        retryAfterSeconds = HISTORY_RATE_LIMIT_FALLBACK_SECONDS;
        break;
      }
      if (remaining <= 0) {
        const resetDelayMs = resetSeconds * 1000 - Date.now();
        retryAfterSeconds = resetDelayMs > 0
          ? Math.min(3600, Math.max(1, Math.ceil(resetDelayMs / 1000)))
          : HISTORY_RATE_LIMIT_FALLBACK_SECONDS;
        break;
      }
    }
  }

  const { deduped, duplicatesRemoved } = deduplicateHistoryRecords(rawItems);
  const done = !error && nextPath === null;

  return {
    items: deduped,
    nextCursor: error ? nextPath : nextPath,
    done,
    pagesFetched: pages,
    duplicatesRemoved,
    oldestRecordAt: extractOldestTimestamp(deduped),
    truncated: Boolean(error) || !done,
    statusCode,
    retryable,
    retryAfterSeconds,
    error
  };
}

async function fetchPaginatedSection(host, path, headers, maxPages) {
  const rawItems = [];
  let nextPath = `${path}?limit=${PAGE_LIMIT}`;
  let pages = 0;
  let truncated = false;
  let error = null;
  const seenCursors = new Set();

  while (nextPath) {
    if (seenCursors.has(nextPath)) {
      error = "Cursor repetido detectado";
      truncated = true;
      break;
    }
    seenCursors.add(nextPath);

    if (pages >= maxPages) {
      truncated = true;
      break;
    }
    pages += 1;

    const fullUrl = resolveT212PageUrl(host, nextPath, path);
    if (!fullUrl) {
      error = "Ruta de paginación de Trading 212 no válida";
      truncated = true;
      break;
    }
    let res;
    try {
      await waitForHistoryRequestSlot(host, path, headers);
      res = await fetch(fullUrl, { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
    } catch {
      error = "Error de red consultando historial de Trading 212.";
      truncated = true;
      break;
    }
    if (!res.ok) {
      error = res.status === 429 ? "Límite de peticiones T212 (HTTP 429)" : `HTTP ${res.status}`;
      truncated = true;
      break;
    }

    let json;
    try {
      json = await res.json();
    } catch (e) {
      error = "Respuesta JSON inválida";
      truncated = true;
      break;
    }

    const pageItems = Array.isArray(json?.items) ? json.items : (Array.isArray(json) ? json : []);
    rawItems.push(...pageItems);
    nextPath = typeof json?.nextPagePath === "string" && json.nextPagePath ? json.nextPagePath : null;
  }

  const { deduped, duplicatesRemoved } = deduplicateHistoryRecords(rawItems);

  return {
    items: deduped,
    pagesFetched: pages,
    duplicatesRemoved,
    oldestRecordAt: extractOldestTimestamp(deduped),
    truncated,
    error
  };
}

async function getCachedSection(fp, name, ttl, loader) {
  const key = `${fp}:${name}`;
  const now = Date.now();
  const hit = sectionCache.get(key);
  if (hit && (now - hit.ts) < ttl) return hit.data;

  const fresh = await loader();
  // Si la carga nueva fue parcial pero la anterior estaba completa, conservar la anterior
  if (hit && fresh.truncated && !hit.data.truncated) {
    return hit.data;
  }
  if (fresh.items.length || !fresh.error || !hit) {
    sectionCache.set(key, { ts: now, data: fresh });
    for (const [entryKey, entryVal] of sectionCache) {
      if ((now - entryVal.ts) >= HISTORY_TTL_MS) sectionCache.delete(entryKey);
    }
    while (sectionCache.size > 30) {
      const oldestKey = sectionCache.keys().next().value;
      if (oldestKey === undefined) break;
      sectionCache.delete(oldestKey);
    }
    return fresh;
  }
  return hit.data;
}

function normalizeShort(ticker) {
  return cleanBaseTicker(ticker);
}

export function mapOrdersHistory(items, accountCurrency) {
  return items.map((o) => {
    const fill = o?.fill && typeof o.fill === "object" ? o.fill : {};
    const orderObj = o?.order && typeof o.order === "object" ? o.order : o;
    const ticker = String(orderObj?.ticker || fill?.ticker || "").trim();
    const orderId = orderObj?.id ?? o?.id ?? null;
    const rawWalletCurrency = String(fill?.walletImpact?.currency || "").trim().toUpperCase();
    const walletCurrency = /^[A-Z]{3}$/.test(rawWalletCurrency) ? rawWalletCurrency : null;
    // The fill price is a per-unit instrument price, not the wallet cash currency.
    // Prefer the instrument currency and use the explicit order currency only as fallback.
    const rawPriceCurrency = String(orderObj?.instrument?.currency || orderObj?.currency || "").trim().toUpperCase();
    const fillPriceCurrency = /^[A-Z]{3}$/.test(rawPriceCurrency) ? rawPriceCurrency : null;
    const hasFill = Boolean(o?.fill && typeof o.fill === "object" && Object.keys(fill).length > 0);
    const fillEventType = String(fill?.type || "").trim().toUpperCase() || null;
    const fallbackFillId = hasFill && orderId !== null && orderId !== undefined
      ? `order-fill:${String(orderId)}|${String(fill.filledAt ?? fill.timestamp ?? "")}|${ticker}|${String(fill.quantity ?? "")}|${String(fill.price ?? "")}|${String(fill.walletImpact?.netValue ?? "")}`
      : null;
    const rawTaxes = fill?.walletImpact?.taxes;
    const taxes = Array.isArray(rawTaxes)
      ? rawTaxes.filter((tax) => tax && typeof tax === "object").map((tax) => {
          const rawCurrency = String(tax.currency || "").trim().toUpperCase();
          return {
            name: String(tax.name || "").trim().toUpperCase() || null,
            quantity: toOptionalFiniteNumber(tax.quantity),
            currency: /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : null,
            chargedAt: typeof tax.chargedAt === "string" && tax.chargedAt.trim() ? tax.chargedAt : null
          };
        })
      : null;
    return {
      id: fill?.id ?? fallbackFillId ?? orderId ?? null,
      sourceIdReliable: fill?.id !== null && fill?.id !== undefined && String(fill.id).trim() !== "",
      ticker,
      short: normalizeShort(ticker),
      side: String(orderObj?.side || o?.side || "").toUpperCase(),
      status: String(orderObj?.status || o?.status || ""),
      type: String(orderObj?.type || ""),
      fillEventType,
      quantity: toOptionalFiniteNumber(hasFill ? fill.quantity : orderObj?.quantity),
      fillPrice: toOptionalFiniteNumber(hasFill ? fill.price : (orderObj?.limitPrice ?? orderObj?.stopPrice)),
      fillPriceCurrency: hasFill ? fillPriceCurrency : rawPriceCurrency && /^[A-Z]{3}$/.test(rawPriceCurrency) ? rawPriceCurrency : null,
      fillCost: toOptionalFiniteNumber(fill?.walletImpact?.netValue ?? fill?.walletImpact?.currencyValue),
      fillFxRate: toOptionalFiniteNumber(fill?.walletImpact?.fxRate),
      realizedProfitLoss: toOptionalFiniteNumber(fill?.walletImpact?.realisedProfitLoss),
      realizedCurrency: walletCurrency,
      taxes,
      hasFill,
      currency: walletCurrency,
      fillOccurredAt: fill?.filledAt || fill?.timestamp || null,
      createdAt: fill?.filledAt || fill?.timestamp || orderObj?.createdAt || null
    };
  });
}
export function mapDividends(items, accountCurrency) {
  const rawAccountCurrency = String(accountCurrency || "").trim().toUpperCase();
  const accCcy = /^[A-Z]{3}$/.test(rawAccountCurrency) ? rawAccountCurrency : null;
  return items.map((d) => {
    const ticker = String(d?.ticker || "").trim();
    const mapped = mapT212TickerToMarkets(ticker, d?.companyName || d?.name || "");
    const rawCurrency = String(d?.currency || "").trim().toUpperCase();
    const ccy = /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : null;
    const rawTickerCurrency = String(d?.tickerCurrency || "").trim().toUpperCase();
    const rawInstrumentCurrency = String(d?.instrument?.currency || "").trim().toUpperCase();
    const tickerCcy = /^[A-Z]{3}$/.test(rawTickerCurrency)
      ? rawTickerCurrency
      : (/^[A-Z]{3}$/.test(rawInstrumentCurrency) ? rawInstrumentCurrency : ccy);
    const netAmt = toOptionalFiniteNumber(d?.amount);
    const explicitGrossAmount = toOptionalFiniteNumber(d?.grossAmount);
    const hasExplicitGrossAmount = explicitGrossAmount !== null;
    const grossAmountPerShare = toOptionalFiniteNumber(d?.grossAmountPerShare);
    const hasGrossAmountPerShare = grossAmountPerShare !== null && grossAmountPerShare > 0;
    const quantity = toOptionalFiniteNumber(d?.quantity);
    const rawGrossCurrency = String(d?.grossCurrency || "").trim().toUpperCase();
    const grossCurrency = /^[A-Z]{3}$/.test(rawGrossCurrency)
      ? rawGrossCurrency
      : (hasExplicitGrossAmount ? ccy : (hasGrossAmountPerShare ? tickerCcy : ccy));
    const grossAmt = hasExplicitGrossAmount
      ? explicitGrossAmount
      : (hasGrossAmountPerShare && quantity !== null && quantity > 0
        ? Number((grossAmountPerShare * quantity).toFixed(4))
        : null);
    const explicitWithholdingTax = toOptionalFiniteNumber(d?.withholdingTax);
    const taxAmt = explicitWithholdingTax !== null
      ? explicitWithholdingTax
      : (grossAmt !== null && grossCurrency && grossCurrency === ccy && netAmt !== null && grossAmt >= netAmt
        ? Number((grossAmt - netAmt).toFixed(4))
        : null);
    // Official T212 schema: amount/currency are expressed in the account's primary currency.
    // amountInEuro is a separate EUR value; preserve it, but never let it override amount
    // when the account currency is already EUR (the two fields can disagree in bad records).
    // grossAmountPerShare remains in the instrument currency.
    const euroConversion = toOptionalFiniteNumber(d?.amountInEuro);
    const convAmt = netAmt !== null && ccy && accCcy && ccy === accCcy
      ? netAmt
      : null;
    const fxUsed = convAmt !== null ? 1 : null;

    return {
      id: d?.reference || d?.id || null,
      company: String(d?.companyName || d?.name || mapped.newsQuery || mapped.base || ticker),
      ticker,
      short: normalizeShort(ticker),
      amount: netAmt,
      netAmount: netAmt,
      grossAmount: grossAmt,
      grossCurrency,
      tickerCurrency: tickerCcy,
      withholding: taxAmt,
      amountInEuro: euroConversion,
      convertedAmount: convAmt,
      baseCurrency: accCcy,
      fxRate: fxUsed,
      pendingConversion: convAmt === null,
      grossAmountPerShare: hasGrossAmountPerShare ? grossAmountPerShare : null,
      quantity,
      currency: ccy,
      paidOn: d?.paidOn || d?.dateTime || null,
      type: typeof d?.type === "string" && d.type.trim() ? d.type.trim().toUpperCase() : null
    };
  });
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

function roundOptionalMoney(value) {
  return value === null ? null : Number(value.toFixed(2));
}

export function mapT212AccountSummary(summary = {}) {
  const cash = summary?.cash || {};
  const investments = summary?.investments || {};
  const freeCash = firstOptionalFiniteNumber(cash.availableToTrade, cash.free);
  const rawInvestedValue = firstOptionalFiniteNumber(investments.currentValue, cash.invested);
  const investedValue = rawInvestedValue !== null && rawInvestedValue >= 0
    ? rawInvestedValue
    : null;

  const primaryTotal = toOptionalFiniteNumber(summary?.totalValue);
  const legacyTotal = toOptionalFiniteNumber(cash.total);
  const totalValue = primaryTotal !== null && primaryTotal > 0
    ? primaryTotal
    : legacyTotal !== null && legacyTotal > 0
      ? legacyTotal
      : primaryTotal === 0 || legacyTotal === 0
        ? 0
        : null;

  const unrealizedPnl = firstOptionalFiniteNumber(
    investments.unrealizedProfitLoss,
    cash.ppl
  );
  const realized = firstOptionalFiniteNumber(investments.realizedProfitLoss, cash.result);
  const blocked = firstOptionalFiniteNumber(cash.reservedForOrders, cash.blocked);
  const primaryCurrency = String(summary?.currency || "").trim().toUpperCase();
  const cashCurrency = String(cash.currency || "").trim().toUpperCase();
  const currency = /^[A-Z]{3}$/.test(primaryCurrency)
    ? primaryCurrency
    : (/^[A-Z]{3}$/.test(cashCurrency) ? cashCurrency : null);

  const missingFields = [];
  if (freeCash === null) missingFields.push("efectivo disponible");
  if (investedValue === null) missingFields.push("valor invertido");
  if (totalValue === null) missingFields.push("valor total");
  if (unrealizedPnl === null) missingFields.push("P&L no realizado");
  if (!currency) missingFields.push("divisa de cuenta");

  return {
    currency,
    cash: {
      free: roundOptionalMoney(freeCash),
      invested: roundOptionalMoney(investedValue),
      total: roundOptionalMoney(totalValue),
      ppl: roundOptionalMoney(unrealizedPnl),
      result: roundOptionalMoney(realized),
      blocked: roundOptionalMoney(blocked)
    },
    dataStatus: missingFields.length ? "partial" : "complete",
    missingFields
  };
}

export function mapTransactions(items, accountCurrency) {
  const rawAccountCurrency = String(accountCurrency || "").trim().toUpperCase();
  const accCcy = /^[A-Z]{3}$/.test(rawAccountCurrency) ? rawAccountCurrency : null;
  return items.map((t) => {
    const rawCurrency = String(t?.currency || "").trim().toUpperCase();
    const origCcy = /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : null;
    const origAmt = toOptionalFiniteNumber(t?.amount);
    // The documented transactions endpoint exposes amount in transaction currency,
    // currency, dateTime and reference. amountInEuro is not part of that schema:
    // keep any extra field for audit, but never treat it as an FX conversion.
    const euroAmountForAudit = toOptionalFiniteNumber(t?.amountInEuro);
    const convertedAmt = origAmt !== null && origCcy && origCcy === accCcy
      ? origAmt
      : null;
    const fxRate = convertedAmt !== null ? 1 : null;

    return {
      id: t?.reference || t?.id || null,
      type: String(t?.type || "TRANSACTION").toUpperCase(),
      amount: origAmt,
      originalAmount: origAmt,
      originalCurrency: origCcy,
      amountInEuro: euroAmountForAudit,
      convertedAmount: convertedAmt,
      baseCurrency: accCcy,
      fxRate,
      fxDate: convertedAmt !== null ? (t?.dateTime || null) : null,
      fxSource: convertedAmt !== null ? "account_base" : "missing_fx",
      pendingConversion: convertedAmt === null,
      currency: origCcy,
      dateTime: t?.dateTime || null
    };
  });
}

function mapPendingOrders(raw) {
  return (Array.isArray(raw) ? raw : []).map((o) => {
    const ticker = String(o?.ticker || "").trim();
    return {
      id: o?.id ?? null,
      ticker,
      short: normalizeShort(ticker),
      type: String(o?.type || "LIMIT"),
      status: String(o?.status || "NEW"),
      quantity: Number(o?.quantity ?? 0),
      filledQuantity: Number(o?.filledQuantity ?? 0),
      limitPrice: o?.limitPrice !== undefined && o?.limitPrice !== null ? Number(o.limitPrice) : null,
      stopPrice: o?.stopPrice !== undefined && o?.stopPrice !== null ? Number(o.stopPrice) : null,
      createdAt: o?.creationTime || o?.createdAt || null
    };
  });
}

async function loadHistoryBundle(host, headers, fp, accountCurrency) {
  const [pendingSec, ordersSec, divsSec, txSec] = await Promise.all([
    getCachedSection(fp, "pending", PENDING_TTL_MS, async () => {
      try {
        const r = await fetch(`${host}/api/v0/equity/orders`, {
          headers,
          cache: "no-store",
          signal: AbortSignal.timeout(10000)
        });
        if (!r.ok) return { items: [], truncated: false, error: `HTTP ${r.status}` };
        const j = await r.json();
        return { items: Array.isArray(j) ? j : [], truncated: false, error: null };
      } catch {
        return { items: [], truncated: false, error: "Error de red consultando órdenes pendientes." };
      }
    }),
    ...Object.entries(HISTORY_SECTIONS).map(([name, cfg]) =>
      getCachedSection(fp, name, HISTORY_TTL_MS, () =>
        fetchPaginatedSection(host, `/api/v0${cfg.path}`, headers, cfg.maxPages)
      )
    )
  ]);

  const mappedOrders = mapOrdersHistory(ordersSec.items, accountCurrency);
  const mappedDividends = mapDividends(divsSec.items, accountCurrency);
  const mappedTransactions = mapTransactions(txSec.items, accountCurrency);
  const pendingConvCount =
    mappedDividends.filter(d => d.pendingConversion).length +
    mappedTransactions.filter(t => t.pendingConversion).length;
  const oldestCandidates = [
    ordersSec.oldestRecordAt,
    divsSec.oldestRecordAt,
    txSec.oldestRecordAt
  ].filter(Boolean).map(d => Date.parse(d)).filter(Number.isFinite);
  const oldestRecordAt = oldestCandidates.length ? new Date(Math.min(...oldestCandidates)).toISOString() : null;

  return {
    pendingOrders: mapPendingOrders(pendingSec.items),
    history: {
      orders: mappedOrders,
      dividends: mappedDividends,
      transactions: mappedTransactions,
      truncatedSections: {
        orders: Boolean(ordersSec.truncated),
        dividends: Boolean(divsSec.truncated),
        transactions: Boolean(txSec.truncated)
      },
      truncated: Boolean(ordersSec.truncated || divsSec.truncated || txSec.truncated),
      transactionsTruncated: Boolean(txSec.truncated),
      duplicatesRemoved: Number(
        (ordersSec.duplicatesRemoved || 0) +
        (divsSec.duplicatesRemoved || 0) +
        (txSec.duplicatesRemoved || 0)
      ),
      pendingConversionCount: pendingConvCount,
      oldestRecordAt,
      errors: [ordersSec.error, divsSec.error, txSec.error].filter(Boolean)
    }
  };
}


const REPORT_RATE_LIMIT_SECONDS = 60;
const MAX_REPORT_BYTES = 25 * 1024 * 1024;
const TRUSTED_REPORT_BUCKET = "trading212-reports";

function cleanIsoDate(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(text)) return null;
  const time = Date.parse(text);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function validateT212ExportRange(body = {}) {
  const timeFrom = cleanIsoDate(body.timeFrom);
  const timeTo = cleanIsoDate(body.timeTo);
  if (!timeFrom || !timeTo) return { valid: false, error: "El intervalo debe usar fechas ISO 8601 en UTC." };
  if (Date.parse(timeFrom) >= Date.parse(timeTo)) {
    return { valid: false, error: "La fecha inicial debe ser anterior a la final." };
  }
  const fromYear = new Date(timeFrom).getUTCFullYear();
  const toYear = new Date(timeTo).getUTCFullYear();
  if (fromYear !== toYear) {
    return {
      valid: false,
      error: "Trading 212 solo admite un año natural por archivo CSV. Divide el intervalo por años."
    };
  }
  if (Date.parse(timeTo) > Date.now() + 5 * 60 * 1000) {
    return { valid: false, error: "La fecha final no puede estar en el futuro." };
  }
  return { valid: true, timeFrom, timeTo };
}

export function normalizeT212ReportId(value) {
  const numeric = typeof value === "number" ? value : Number(String(value || "").trim());
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null;
}

export function isTrustedT212ReportUrl(value) {
  try {
    const url = new URL(String(value || ""));
    const hostname = url.hostname.toLowerCase();
    const path = url.pathname;
    const safeEnvelope = url.protocol === "https:" &&
      !url.username && !url.password && !url.port && !url.hash && path.length > 1;
    if (!safeEnvelope) return false;

    // Trading 212 uses per-report S3 buckets and regional endpoints.
    const virtualHosted = hostname.match(
      /^([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/
    );
    if (virtualHosted) {
      const bucket = virtualHosted[1];
      const looksLikeIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(bucket);
      const invalidBucket = bucket.length < 3 || bucket.length > 63 ||
        bucket.includes("..") || bucket.includes(".-") || bucket.includes("-.") ||
        bucket.startsWith("xn--") || bucket.startsWith("sthree-") ||
        bucket.startsWith("amzn-s3-demo-") || looksLikeIp;
      return !invalidBucket;
    }

    // Keep path-style compatibility only for the documented fixed bucket.
    const pathHosted = /^s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(hostname);
    return pathHosted && path.startsWith("/" + TRUSTED_REPORT_BUCKET + "/");
  } catch {
    return false;
  }
}
function statusForExportUpstream(status) {
  if (status === 401) return 401;
  if (status === 403) return 403;
  if (status === 408) return 504;
  if (status === 429) return 429;
  if (status >= 400 && status < 500) return status;
  return 502;
}

function exportUpstreamMessage(status, action) {
  if (status === 401) return "Trading 212 ha rechazado las credenciales configuradas en el servidor.";
  if (status === 403) return "La clave API no tiene permiso para exportaciones históricas o le falta el alcance necesario. No se ha modificado ningún dato.";
  if (status === 408) return "Trading 212 ha agotado el tiempo de espera al procesar el informe.";
  if (status === 429) return "Trading 212 ha limitado la operación. Respeta el intervalo indicado antes de volver a intentarlo.";
  if (status === 400) return action === "request"
    ? "Trading 212 no ha aceptado el intervalo del informe."
    : "Trading 212 no ha aceptado la consulta del informe.";
  return "No se pudo completar la exportación de Trading 212 (HTTP " + status + ").";
}

async function readExportJson(response) {
  try { return await response.json(); } catch { return null; }
}

async function handleT212HistoryExport(req, res, baseUrl, headers) {
  const action = String(req.body?.action || "").trim().toLowerCase();
  if (action !== "request" && action !== "download") {
    return res.status(400).json({ connected: false, error: "Acción de exportación no válida." });
  }

  try {
    if (action === "request") {
      const vercelEnv = String(process.env.VERCEL_ENV || "").trim().toLowerCase();
      if (vercelEnv === "preview" && process.env.ALLOW_PREVIEW_T212_EXPORTS !== "true") {
        return res.status(403).json({
          connected: false,
          error: "Las exportaciones CSV hacia Trading 212 están deshabilitadas en Preview por seguridad. Define ALLOW_PREVIEW_T212_EXPORTS=true si necesitas habilitarlas temporalmente."
        });
      }

      const range = validateT212ExportRange(req.body);
      if (!range.valid) return res.status(400).json({ connected: false, error: range.error });

      const upstream = await fetch(baseUrl + "/equity/history/exports", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          dataIncluded: {
            includeDividends: true,
            includeInterest: true,
            includeOrders: true,
            includeTransactions: true
          },
          timeFrom: range.timeFrom,
          timeTo: range.timeTo
        }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000)
      });

      if (!upstream.ok) {
        const status = statusForExportUpstream(upstream.status);
        const retryAfter = upstream.headers?.get?.("retry-after");
        if (retryAfter && /^\d+$/.test(retryAfter)) res.setHeader("Retry-After", retryAfter);
        return res.status(status).json({
          connected: false,
          upstreamStatus: upstream.status,
          error: exportUpstreamMessage(upstream.status, action)
        });
      }

      const payload = await readExportJson(upstream);
      const reportId = normalizeT212ReportId(payload?.reportId);
      if (!reportId) {
        return res.status(502).json({ connected: false, error: "Trading 212 respondió sin un identificador de informe válido." });
      }
      return res.status(200).json({
        connected: true,
        reportId,
        status: "Queued",
        timeFrom: range.timeFrom,
        timeTo: range.timeTo,
        dataIncluded: {
          includeDividends: true,
          includeInterest: true,
          includeOrders: true,
          includeTransactions: true
        },
        message: "Trading 212 ha recibido la solicitud. La generación es asíncrona."
      });
    }

    const reportId = normalizeT212ReportId(req.body?.reportId);
    if (!reportId) return res.status(400).json({ connected: false, error: "Identificador de informe no válido." });

    const listResponse = await fetch(baseUrl + "/equity/history/exports", {
      method: "GET",
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15000)
    });
    if (!listResponse.ok) {
      const status = statusForExportUpstream(listResponse.status);
      const retryAfter = listResponse.headers?.get?.("retry-after");
      if (retryAfter && /^\d+$/.test(retryAfter)) res.setHeader("Retry-After", retryAfter);
      return res.status(status).json({
        connected: false,
        upstreamStatus: listResponse.status,
        error: exportUpstreamMessage(status, action)
      });
    }

    const reports = await readExportJson(listResponse);
    if (!Array.isArray(reports)) {
      return res.status(502).json({ connected: false, error: "Trading 212 devolvió una lista de informes no válida." });
    }
    const report = reports.find((item) => normalizeT212ReportId(item?.reportId) === reportId);
    if (!report) return res.status(404).json({ connected: false, error: "No se encontró el informe solicitado en Trading 212." });

    const reportStatus = String(report.status || "").trim();
    if (reportStatus !== "Finished") {
      if (reportStatus === "Failed" || reportStatus === "Canceled") {
        return res.status(409).json({
          connected: false,
          reportId,
          status: reportStatus,
          error: "Trading 212 no pudo completar el informe. No se ha descargado ningún archivo."
        });
      }
      res.setHeader("Retry-After", String(REPORT_RATE_LIMIT_SECONDS));
      return res.status(202).json({
        connected: true,
        reportId,
        status: reportStatus || "Processing",
        retryAfterSeconds: REPORT_RATE_LIMIT_SECONDS,
        message: "El informe todavía se está generando. La API de informes solo permite consultar su estado una vez por minuto."
      });
    }

    if (!isTrustedT212ReportUrl(report.downloadLink)) {
      let downloadHost = null;
      try {
        downloadHost = new URL(String(report.downloadLink || "")).hostname.toLowerCase().slice(0, 253);
      } catch {}
      return res.status(502).json({
        connected: false,
        reportId,
        downloadHost,
        error: "Trading 212 devolvió una dirección de descarga no reconocida. Se ha bloqueado por seguridad." +
          (downloadHost ? " Host recibido: " + downloadHost + "." : "")
      });
    }
    const fileResponse = await fetch(report.downloadLink, {
      method: "GET",
      headers: { Accept: "text/csv, application/octet-stream" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000)
    });
    if (!fileResponse.ok) {
      return res.status(502).json({
        connected: false,
        reportId,
        error: "Trading 212 indicó que el informe estaba listo, pero no se pudo descargar el archivo."
      });
    }
    const declaredLength = Number(fileResponse.headers?.get?.("content-length") || 0);
    if (declaredLength > MAX_REPORT_BYTES) {
      return res.status(413).json({ connected: false, reportId, error: "El informe supera el tamaño máximo admitido." });
    }
    const csvBuffer = Buffer.from(await fileResponse.arrayBuffer());
    if (!csvBuffer.length || csvBuffer.length > MAX_REPORT_BYTES) {
      return res.status(csvBuffer.length > MAX_REPORT_BYTES ? 413 : 502).json({
        connected: false,
        reportId,
        error: csvBuffer.length > MAX_REPORT_BYTES
          ? "El informe supera el tamaño máximo admitido."
          : "Trading 212 devolvió un informe vacío."
      });
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="trading212-history-' + reportId + '.csv"');
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).send(csvBuffer);
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      connected: false,
      error: timedOut
        ? "La solicitud de exportación ha agotado el tiempo de espera. Puedes volver a consultar el informe más tarde."
        : "No se pudo conectar con Trading 212 para gestionar el informe."
    });
  }
}

const ECB_FX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const ecbProviderRatesCache = new Map();

async function fetchEcbProviderRates(currencies, from, to) {
  const normalizedCurrencies = [...new Set(currencies.filter((currency) => currency !== "EUR"))].sort();
  if (!normalizedCurrencies.length) return {
    rates: {},
    unavailableCurrencies: [],
    observationCount: 0,
    invalidObservationCount: 0
  };

  const cacheKey = [normalizedCurrencies.join(","), from, to].join("|");
  const cached = ecbProviderRatesCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < ECB_FX_CACHE_TTL_MS) return cached.promise;

  const promise = (async () => {
    const url = buildEcbProviderRatesUrl(normalizedCurrencies, from, to);
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) {
      let detail = "";
      try {
        const errorPayload = await response.json();
        detail = String(errorPayload?.message || errorPayload?.error || "").slice(0, 120);
      } catch {
        // Keep the HTTP status when the provider does not return JSON.
      }
      throw new Error("Proveedor ECB HTTP " + response.status + (detail ? ": " + detail : ""));
    }

    const rows = await response.json();
    const parsed = parseEcbProviderRates(rows, normalizedCurrencies);
    if (!parsed.observationCount) {
      throw new Error("El proveedor ECB no devolvió observaciones diarias válidas para el periodo solicitado.");
    }
    return parsed;
  })();

  const now = Date.now();
  for (const [entryKey, entryVal] of ecbProviderRatesCache) {
    if (now - entryVal.cachedAt >= ECB_FX_CACHE_TTL_MS) ecbProviderRatesCache.delete(entryKey);
  }
  while (ecbProviderRatesCache.size >= 30) {
    const oldestKey = ecbProviderRatesCache.keys().next().value;
    if (oldestKey === undefined) break;
    ecbProviderRatesCache.delete(oldestKey);
  }
  ecbProviderRatesCache.set(cacheKey, { cachedAt: now, promise });
  try {
    return await promise;
  } catch (error) {
    ecbProviderRatesCache.delete(cacheKey);
    throw error;
  }
}

async function handleHistoricalFxRequest(req, res) {
  const validation = validateEcbFxRequest({
    baseCurrency: req.query?.base,
    currencies: req.query?.currencies,
    from: req.query?.from,
    to: req.query?.to
  });
  if (!validation.valid) {
    return res.status(400).json({ ok: false, error: validation.error });
  }

  const requestedForeignCurrencies = validation.currencies.filter((currency) => currency !== "EUR");
  let result = {
    rates: {},
    unavailableCurrencies: [],
    observationCount: 0,
    invalidObservationCount: 0
  };
  if (requestedForeignCurrencies.length) {
    try {
      result = await fetchEcbProviderRates(requestedForeignCurrencies, validation.from, validation.to);
    } catch (error) {
      const rawMessage = String(error?.message || "");
      const detail = (rawMessage.startsWith("Proveedor ECB") || rawMessage.startsWith("El proveedor ECB"))
        ? rawMessage.slice(0, 180)
        : "Error de red consultando el proveedor BCE.";
      return res.status(502).json({
        ok: false,
        source: "ECB_EXR_DAILY_REFERENCE",
        transport: "FRANKFURTER_ECB_PROVIDER",
        error: "No se pudieron recuperar los tipos históricos oficiales del BCE.",
        warnings: [detail]
      });
    }
  }

  return res.status(200).json({
    ok: true,
    source: "ECB_EXR_DAILY_REFERENCE",
    transport: "FRANKFURTER_ECB_PROVIDER",
    rateConvention: "unidades de divisa por 1 EUR",
    baseCurrency: validation.baseCurrency,
    from: validation.from,
    to: validation.to,
    rates: result.rates,
    unavailableCurrencies: result.unavailableCurrencies.map((currency) =>
      currency + ": el BCE no publicó observaciones dentro del rango solicitado"
    ),
    observationCount: result.observationCount,
    invalidObservationCount: result.invalidObservationCount
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ connected: false, error: "Método no permitido." });
  }

  if (!requireOwnerSession(req, res)) return;

  // Las credenciales y el entorno de Trading 212 proceden exclusivamente del servidor.
  // Rechazar cabeceras antiguas evita que el navegador vuelva a enviar secretos.
  if (req.headers["x-t212-key"] || req.headers["x-t212-secret"] || req.headers["x-t212-env"]) {
    return res.status(400).json({ connected: false, error: "No se aceptan credenciales Trading 212 desde el navegador. Configúralas en el servidor." });
  }

  if (req.method === "GET" && String(req.query?.section || "").toLowerCase() === "historical-fx") {
    return handleHistoricalFxRequest(req, res);
  }

  const envMode = String(process.env.T212_ENV || "").trim().toLowerCase();
  if (!["live", "demo"].includes(envMode)) {
    return res.status(503).json({ connected: false, error: "T212_ENV debe ser live o demo." });
  }
  const host = envMode === "demo" ? "https://demo.trading212.com" : "https://live.trading212.com";
  const baseUrl = `${host}/api/v0`;
  const headerKey = (process.env.T212_API_KEY || "").trim();
  const headerSecret = (process.env.T212_API_SECRET || "").trim();
  const authHeader = buildAuthHeader(headerKey, headerSecret);
  if (!authHeader) {
    return res.status(503).json({ connected: false, error: "Trading 212 no está configurado en las variables privadas del servidor." });
  }

  const headers = { Authorization: authHeader, Accept: "application/json" };
  if (req.method === "POST") {
    return handleT212HistoryExport(req, res, baseUrl, headers);
  }
  const fp = accountFingerprint(authHeader, envMode);
  const section = String(req.query?.section || "").toLowerCase();
  const wantHistory = !["0", "false", "no"].includes(String(req.query?.history ?? "1").toLowerCase());

  try {
    // Solo historial (llamada aparte, sin tocar cartera ni efectivo)
    if (section === "history") {
      const histName = String(req.query?.name || "").toLowerCase();
      const requestedCurrency = String(req.query?.currency || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(requestedCurrency)) {
        return res.status(400).json({
          connected: false,
          error: "Se necesita una divisa base válida para convertir el historial."
        });
      }
      if (histName && Object.prototype.hasOwnProperty.call(HISTORY_SECTIONS, histName)) {
        const cfg = HISTORY_SECTIONS[histName];
        const cursor = req.query?.cursor ? String(req.query.cursor) : null;
        const batch = await fetchPaginatedBatch(host, `/api/v0${cfg.path}`, headers, cursor, PROGRESSIVE_PAGES_PER_CALL);
        const historyCurrency = requestedCurrency;
        const mappedItems = histName === "orders"
          ? mapOrdersHistory(batch.items, historyCurrency)
          : histName === "dividends"
            ? mapDividends(batch.items, historyCurrency)
            : mapTransactions(batch.items, historyCurrency);
        res.setHeader("Cache-Control", "private, no-store, max-age=0");
        const responseStatus = batch.statusCode === 429 ? 429
          : batch.retryable ? 502
            : (Number(batch.statusCode) >= 400 && Number(batch.statusCode) < 500
              ? Number(batch.statusCode)
              : (batch.error ? 400 : 200));
        if (batch.retryAfterSeconds !== null) {
          res.setHeader("Retry-After", String(batch.retryAfterSeconds));
        }
        return res.status(responseStatus).json({
          connected: true,
          env: envMode,
          name: histName,
          items: mappedItems,
          nextCursor: batch.nextCursor,
          done: batch.done,
          pagesFetched: batch.pagesFetched,
          duplicatesRemoved: batch.duplicatesRemoved,
          oldestRecordAt: batch.oldestRecordAt,
          truncated: batch.truncated,
          statusCode: batch.statusCode,
          retryable: batch.retryable,
          retryAfterSeconds: batch.retryAfterSeconds,
          error: batch.error,
          syncedAt: new Date().toISOString()
        });
      }
      const bundle = await loadHistoryBundle(host, headers, fp, requestedCurrency);
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      return res.status(200).json({ connected: true, env: envMode, ...bundle, syncedAt: new Date().toISOString() });
    }

    const now = Date.now();
    prunePortfolioCache(now);
    const forceRefresh = ["1", "true"].includes(String(req.query?.refresh || "").trim().toLowerCase());
    const cachedPortfolio = portfolioResponseCache.get(fp);
    const cacheIsFresh = Boolean(
      cachedPortfolio && (now - cachedPortfolio.cachedAt) < T212_PORTFOLIO_CACHE_TTL_MS
    );

    const buildPortfolioPayload = async (coreData, extraMeta = {}) => {
      let extra = {
        pendingOrders: [],
        history: { orders: [], dividends: [], transactions: [], truncated: false, transactionsTruncated: false }
      };
      if (wantHistory) {
        if (!coreData.currency) {
          extra.history.errors = ["No se pudo determinar la divisa base; se omite la conversión del historial."];
          extra.history.truncated = true;
          extra.history.transactionsTruncated = true;
        } else {
          try {
            extra = await loadHistoryBundle(host, headers, fp, coreData.currency);
          } catch {
            // Un fallo en el historial nunca debe tumbar la cartera
            extra.history.errors = ["Error leyendo historial."];
            extra.history.truncated = true;
            extra.history.transactionsTruncated = true;
          }
        }
      }

      return {
        connected: true,
        env: envMode,
        currency: coreData.currency,
        cash: coreData.cash,
        dataStatus: coreData.dataStatus,
        missingFields: coreData.missingFields,
        positions: coreData.positions,
        pendingOrders: extra.pendingOrders,
        history: extra.history,
        syncedAt: coreData.syncedAt,
        ...extraMeta
      };
    };

    if (cacheIsFresh && !forceRefresh) {
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      return res.status(200).json(await buildPortfolioPayload(cachedPortfolio.data, { cached: true }));
    }

    const rateLimitedUntil = portfolioRateLimitUntil.get(fp) || 0;
    if (rateLimitedUntil > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((rateLimitedUntil - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      if (cacheIsFresh) {
        return res.status(200).json(
          await buildPortfolioPayload(cachedPortfolio.data, { cached: true, refreshDeferred: true })
        );
      }
      return res.status(429).json({
        connected: false,
        error: "Trading 212 ha limitado la lectura de la cartera (HTTP 429). Espera antes de volver a consultar."
      });
    }

    const lastUpstreamAt = portfolioLastUpstreamAt.get(fp);
    const inCooldown = lastUpstreamAt !== undefined &&
      (now - lastUpstreamAt) < T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS;
    if (inCooldown) {
      if (cacheIsFresh) {
        res.setHeader("Cache-Control", "private, no-store, max-age=0");
        return res.status(200).json(
          await buildPortfolioPayload(cachedPortfolio.data, { cached: true, refreshDeferred: true })
        );
      }
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS - (now - lastUpstreamAt)) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        connected: false,
        error: "Para respetar el límite de Trading 212, espera unos segundos antes de volver a consultar."
      });
    }

    const loadUpstreamPortfolio = async () => {
      const [summaryRes, portfolioRes] = await Promise.all([
        fetch(`${baseUrl}/equity/account/summary`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) }),
        fetch(`${baseUrl}/equity/portfolio`, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) })
      ]);

      if (summaryRes.status === 401 || summaryRes.status === 403 || portfolioRes.status === 401 || portfolioRes.status === 403) {
        return { ok: false, status: 401, body: { connected: false, error: "Credenciales de Trading 212 rechazadas o sin permisos." } };
      }

      // Un fallo al leer la cartera no equivale a una cuenta sin posiciones.
      // No devolver connected:true con positions:[] si T212 ha rechazado o limitado esta petición.
      if (!portfolioRes.ok) {
        const rateLimited = portfolioRes.status === 429;
        let retryAfterSeconds = null;
        if (rateLimited) {
          retryAfterSeconds = recordPortfolioRateLimit(fp, portfolioRes.headers, Date.now());
        }
        return {
          ok: false,
          status: rateLimited ? 429 : 502,
          retryAfterSeconds,
          body: {
            connected: false,
            error: rateLimited
              ? "Trading 212 ha limitado la lectura de la cartera (HTTP 429). Se conservan los datos anteriores."
              : `No se pudo leer la cartera de Trading 212 (HTTP ${portfolioRes.status}). Se conservan los datos anteriores.`
          }
        };
      }

      let summaryData = null;
      if (summaryRes.ok) {
        summaryData = await summaryRes.json();
      } else {
        if (summaryRes.status === 429) {
          const summaryRetry = parseRetryAfterSeconds(summaryRes.headers, Date.now());
          if (summaryRetry !== null && summaryRetry > 0) {
            recordPortfolioRateLimit(fp, summaryRes.headers, Date.now());
          }
        }
        const cashFallback = await fetch(`${baseUrl}/equity/account/cash`, {
          headers,
          cache: "no-store",
          signal: AbortSignal.timeout(10000)
        });
        if (!cashFallback.ok) {
          const fallbackRateLimited = cashFallback.status === 429;
          const retryAfterSeconds = fallbackRateLimited
            ? recordPortfolioRateLimit(fp, cashFallback.headers, Date.now())
            : null;
          return {
            ok: false,
            status: cashFallback.status,
            retryAfterSeconds,
            body: { connected: false, error: `Trading 212 HTTP ${cashFallback.status}` }
          };
        }
        const cashObj = await cashFallback.json();
        summaryData = { cash: cashObj, currency: String(cashObj?.currency || ""), investments: {} };
      }

      const rawPortfolio = await portfolioRes.json();
      if (!Array.isArray(rawPortfolio)) {
        return {
          ok: false,
          status: 502,
          body: {
            connected: false,
            error: "Trading 212 devolvió una respuesta de cartera no válida. Se conservan los datos anteriores."
          }
        };
      }
      const instrumentMap = await getInstrumentMetadataMap(baseUrl, headers);

      const accountSummary = mapT212AccountSummary(summaryData);
      const { cash, currency, dataStatus, missingFields } = accountSummary;

      const positions = rawPortfolio.map((pos) => {
        const meta = instrumentMap[pos.ticker] || {};
        const name = meta.shortName || meta.name || pos.ticker;
        const posCurrency = String(meta.currencyCode || meta.currency || "").toUpperCase();
        const posType = String(meta.type || meta.instrumentType || "").toUpperCase();
        const mapped = mapT212TickerToMarkets(pos.ticker, name, posCurrency, posType);
        const qty = Number(pos.quantity || 0);
        const avgPrice = Number(pos.averagePrice || 0);
        const curPrice = Number(pos.currentPrice || avgPrice);
        return {
          t212Ticker: pos.ticker,
          short: mapped.base,
          label: name,
          tvSymbol: mapped.tvSymbol,
          yahooTicker: mapped.yahooTicker,
          newsQuery: mapped.newsQuery,
          mappingStatus: mapped.mappingStatus,
          market: mapped.market || "",
          instrumentType: posType || mapped.instrumentType || "STOCK",
          quantity: qty,
          averagePrice: avgPrice,
          currentPrice: curPrice,
          ppl: Number(pos.ppl || 0),
          fxPpl: Number(pos.fxPpl || 0),
          currency: posCurrency,
          frontend: pos.frontend || "API"
        };
      });

      const fetchedAt = Date.now();
      const coreData = {
        currency,
        cash,
        dataStatus,
        missingFields,
        positions,
        syncedAt: new Date(fetchedAt).toISOString()
      };
      portfolioLastUpstreamAt.set(fp, fetchedAt);
      // Solo se cachean lecturas completas con metadatos de divisa en todas las posiciones;
      // si /equity/metadata/instruments falló o devolvió 429 en frío, no envenenamos la caché de 45 s.
      const hasAllPositionCurrencies = positions.every((p) => Boolean(p.currency));
      if (dataStatus === "complete" && hasAllPositionCurrencies) {
        portfolioResponseCache.set(fp, { cachedAt: fetchedAt, data: coreData });
      }
      return { ok: true, coreData };
    };

    let upstreamPromise = portfolioInFlight.get(fp);
    if (!upstreamPromise) {
      upstreamPromise = loadUpstreamPortfolio().finally(() => {
        if (portfolioInFlight.get(fp) === upstreamPromise) {
          portfolioInFlight.delete(fp);
        }
      });
      portfolioInFlight.set(fp, upstreamPromise);
    }

    const upstreamResult = await upstreamPromise;
    if (!upstreamResult.ok) {
      if (upstreamResult.retryAfterSeconds !== null && upstreamResult.retryAfterSeconds !== undefined) {
        res.setHeader("Retry-After", String(upstreamResult.retryAfterSeconds));
      }
      return res.status(upstreamResult.status).json(upstreamResult.body);
    }

    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    return res.status(200).json(await buildPortfolioPayload(upstreamResult.coreData, { cached: false }));
  } catch {
    return res.status(500).json({ connected: false, error: "Error conectando con Trading 212." });
  }
}
