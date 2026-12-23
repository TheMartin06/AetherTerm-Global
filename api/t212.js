import { requireOwnerSession } from "../lib/auth.js";
import { createHash } from "node:crypto";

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
    const instRes = await fetch(`${baseUrl}/equity/metadata/instruments`, { headers, cache: "no-store" });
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
  let token = String(rawTicker || "").trim().toUpperCase().split("_")[0] || "";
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

  if (token.length > 3 && (token.endsWith("L") || token.endsWith("D"))) {
    const trimmed = token.slice(0, -1);
    if (EXACT_ASSET_MAP[trimmed]) return trimmed;
  }

  return token;
}

function mapT212TickerToMarkets(t212Ticker, instrumentName = "") {
  const raw = String(t212Ticker || "").trim().toUpperCase();
  const parts = raw.split("_");
  const suffix = parts.slice(1).join("_");
  const base = cleanBaseTicker(raw);
  const nameLower = String(instrumentName || "").toLowerCase();

  if (EXACT_ASSET_MAP[base]) {
    const m = EXACT_ASSET_MAP[base];
    return {
      base,
      tvSymbol: m.tvSymbol,
      yahooTicker: m.yahooTicker,
      newsQuery: m.newsQuery
    };
  }

  let tvSymbol = `NASDAQ:${base}`;
  let yahooTicker = base;
  let newsQuery = instrumentName && !/^[A-Z0-9_]{2,12}$/.test(instrumentName.trim())
    ? instrumentName.split("(")[0].trim()
    : base;

  if (suffix.includes("ES_EQ")) {
    tvSymbol = `BME:${base}`;
    yahooTicker = `${base}.MC`;
  } else if (suffix.includes("UK_EQ") || suffix.includes("L_EQ")) {
    tvSymbol = `LSE:${base}`;
    yahooTicker = `${base}.L`;
  } else if (suffix.includes("DE_EQ")) {
    tvSymbol = `XETR:${base}`;
    yahooTicker = `${base}.DE`;
  } else if (suffix.includes("CH_EQ")) {
    tvSymbol = `SIX:${base}`;
    yahooTicker = `${base}.SW`;
  } else if (suffix.includes("FR_EQ") || suffix.includes("NL_EQ")) {
    tvSymbol = `EURONEXT:${base}`;
    yahooTicker = `${base}.PA`;
  } else if (suffix.includes("US_EQ")) {
    tvSymbol = `NASDAQ:${base}`;
    yahooTicker = base.replace(".", "-");
  }

  if (nameLower.includes("gold") || nameLower.includes("oro")) {
    newsQuery = "precio del oro mercado";
  } else if (nameLower.includes("silver") || nameLower.includes("plata")) {
    newsQuery = "precio de la plata mercado";
  }

  return { base, tvSymbol, yahooTicker, newsQuery };
}

// ---------------------------------------------------------------------------
// Historial (órdenes, dividendos, transacciones, órdenes pendientes)
// Se pide por secciones, con caché por cuenta (sin guardar nunca la clave) para
// no chocar con los límites de Trading 212 en cada refresco de 60 s.
// ---------------------------------------------------------------------------
const HISTORY_TTL_MS = 10 * 60 * 1000; // 10 min
const PENDING_TTL_MS = 50 * 1000;      // 50 s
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
      res = await fetch(fullUrl, { headers, cache: "no-store", redirect: "error" });
    } catch (e) {
      error = e?.message || "red";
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
      res = await fetch(fullUrl, { headers, cache: "no-store", redirect: "error" });
    } catch (e) {
      error = e?.message || "red";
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
        const r = await fetch(`${host}/api/v0/equity/orders`, { headers, cache: "no-store" });
        if (!r.ok) return { items: [], truncated: false, error: `HTTP ${r.status}` };
        const j = await r.json();
        return { items: Array.isArray(j) ? j : [], truncated: false, error: null };
      } catch (e) {
        return { items: [], truncated: false, error: e?.message || "red" };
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

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ connected: false, error: "Método no permitido." });
  }

  if (!requireOwnerSession(req, res)) return;

  // Las credenciales y el entorno de Trading 212 proceden exclusivamente del servidor.
  // Rechazar cabeceras antiguas evita que el navegador vuelva a enviar secretos.
  if (req.headers["x-t212-key"] || req.headers["x-t212-secret"] || req.headers["x-t212-env"]) {
    return res.status(400).json({ connected: false, error: "No se aceptan credenciales Trading 212 desde el navegador. Configúralas en el servidor." });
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
        res.setHeader("Cache-Control", "no-store, max-age=0");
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
      res.setHeader("Cache-Control", "no-store, max-age=0");
      return res.status(200).json({ connected: true, env: envMode, ...bundle, syncedAt: new Date().toISOString() });
    }

    const [summaryRes, portfolioRes] = await Promise.all([
      fetch(`${baseUrl}/equity/account/summary`, { headers, cache: "no-store" }),
      fetch(`${baseUrl}/equity/portfolio`, { headers, cache: "no-store" })
    ]);

    if (summaryRes.status === 401 || summaryRes.status === 403 || portfolioRes.status === 401 || portfolioRes.status === 403) {
      return res.status(401).json({ connected: false, error: "Credenciales de Trading 212 rechazadas o sin permisos." });
    }

    // Un fallo al leer la cartera no equivale a una cuenta sin posiciones.
    // No devolver connected:true con positions:[] si T212 ha rechazado o limitado esta petición.
    if (!portfolioRes.ok) {
      const rateLimited = portfolioRes.status === 429;
      return res.status(rateLimited ? 429 : 502).json({
        connected: false,
        error: rateLimited
          ? "Trading 212 ha limitado la lectura de la cartera (HTTP 429). Se conservan los datos anteriores."
          : `No se pudo leer la cartera de Trading 212 (HTTP ${portfolioRes.status}). Se conservan los datos anteriores.`
      });
    }

    let summaryData = null;
    if (summaryRes.ok) {
      summaryData = await summaryRes.json();
    } else {
      const cashFallback = await fetch(`${baseUrl}/equity/account/cash`, { headers, cache: "no-store" });
      if (!cashFallback.ok) {
        return res.status(cashFallback.status).json({ connected: false, error: `Trading 212 HTTP ${cashFallback.status}` });
      }
      const cashObj = await cashFallback.json();
      summaryData = { cash: cashObj, currency: String(cashObj?.currency || ""), investments: {} };
    }

    const rawPortfolio = await portfolioRes.json();
    if (!Array.isArray(rawPortfolio)) {
      return res.status(502).json({
        connected: false,
        error: "Trading 212 devolvió una respuesta de cartera no válida. Se conservan los datos anteriores."
      });
    }
    const instrumentMap = await getInstrumentMetadataMap(baseUrl, headers);

    const accountSummary = mapT212AccountSummary(summaryData);
    const { cash, currency, dataStatus, missingFields } = accountSummary;

    const positions = (Array.isArray(rawPortfolio) ? rawPortfolio : []).map((pos) => {
      const meta = instrumentMap[pos.ticker] || {};
      const name = meta.shortName || meta.name || pos.ticker;
      const mapped = mapT212TickerToMarkets(pos.ticker, name);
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
        quantity: qty,
        averagePrice: avgPrice,
        currentPrice: curPrice,
        ppl: Number(pos.ppl || 0),
        fxPpl: Number(pos.fxPpl || 0),
        currency: String(meta.currencyCode || meta.currency || "").toUpperCase(),
        frontend: pos.frontend || "API"
      };
    });

    let extra = { pendingOrders: [], history: { orders: [], dividends: [], transactions: [], truncated: false, transactionsTruncated: false } };
    if (wantHistory) {
      if (!currency) {
        extra.history.errors = ["No se pudo determinar la divisa base; se omite la conversión del historial."];
        extra.history.truncated = true;
        extra.history.transactionsTruncated = true;
      } else {
        try {
          extra = await loadHistoryBundle(host, headers, fp, currency);
        } catch (histErr) {
          // Un fallo en el historial nunca debe tumbar la cartera
          extra.history.errors = [String(histErr?.message || "Error leyendo historial")];
          extra.history.truncated = true;
          extra.history.transactionsTruncated = true;
        }
      }
    }

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({
      connected: true,
      env: envMode,
      currency,
      cash,
      dataStatus,
      missingFields,
      positions,
      pendingOrders: extra.pendingOrders,
      history: extra.history,
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ connected: false, error: err.message || "Error conectando con Trading 212" });
  }
}
