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
const HISTORY_SECTIONS = {
  orders:       { path: "/equity/history/orders",       maxPages: 4 },
  dividends:    { path: "/equity/history/dividends",    maxPages: 6 },
  transactions: { path: "/equity/history/transactions", maxPages: 8 }
};

const sectionCache = new Map(); // `${huella}:${sección}` -> { ts, data }

function accountFingerprint(authHeader, envMode) {
  return createHash("sha256").update(`${envMode}|${authHeader}`).digest("hex").slice(0, 16);
}

async function fetchPaginatedSection(host, path, headers, maxPages) {
  const items = [];
  let nextPath = `${path}?limit=${PAGE_LIMIT}`;
  let pages = 0;
  let truncated = false;
  let error = null;

  while (nextPath) {
    if (pages >= maxPages) { truncated = true; break; }
    pages += 1;
    const fullUrl = nextPath.startsWith("http") ? nextPath : `${host}${nextPath}`;
    let res;
    try {
      res = await fetch(fullUrl, { headers, cache: "no-store" });
    } catch (e) {
      error = e?.message || "red";
      truncated = true;
      break;
    }
    if (!res.ok) {
      error = `HTTP ${res.status}`;
      truncated = true; // 429 u otro fallo: lo recibido es parcial
      break;
    }
    const json = await res.json();
    const pageItems = Array.isArray(json?.items) ? json.items : (Array.isArray(json) ? json : []);
    items.push(...pageItems);
    nextPath = typeof json?.nextPagePath === "string" && json.nextPagePath ? json.nextPagePath : null;
  }
  return { items, truncated, error };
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

function mapOrdersHistory(items, accountCurrency) {
  return items.map((o) => {
    const fill = o?.fill || {};
    const orderObj = o?.order || o;
    const ticker = String(orderObj?.ticker || fill?.ticker || "").trim();
    return {
      id: o?.id ?? orderObj?.id ?? null,
      ticker,
      short: normalizeShort(ticker),
      status: String(orderObj?.status || o?.status || ""),
      type: String(orderObj?.type || ""),
      quantity: Number(fill?.quantity ?? orderObj?.quantity ?? 0),
      fillPrice: Number(fill?.price ?? orderObj?.limitPrice ?? orderObj?.stopPrice ?? 0),
      fillCost: Number(fill?.walletImpact?.netValue ?? fill?.walletImpact?.currencyValue ?? 0),
      currency: String(fill?.walletImpact?.currency || accountCurrency),
      createdAt: orderObj?.createdAt || fill?.filledAt || fill?.timestamp || null
    };
  });
}

function mapDividends(items, accountCurrency) {
  return items.map((d) => {
    const ticker = String(d?.ticker || "").trim();
    return {
      id: d?.reference || d?.id || null,
      ticker,
      short: normalizeShort(ticker),
      amount: Number(d?.amount ?? 0),
      amountInEuro: d?.amountInEuro !== undefined && d?.amountInEuro !== null ? Number(d.amountInEuro) : null,
      grossAmountPerShare: d?.grossAmountPerShare !== undefined && d?.grossAmountPerShare !== null ? Number(d.grossAmountPerShare) : null,
      quantity: Number(d?.quantity ?? 0),
      currency: String(d?.currency || accountCurrency).toUpperCase(),
      paidOn: d?.paidOn || d?.dateTime || null,
      type: String(d?.type || "DIVIDEND")
    };
  });
}

function mapTransactions(items, accountCurrency) {
  return items.map((t) => ({
    id: t?.reference || t?.id || null,
    type: String(t?.type || "TRANSACTION").toUpperCase(),
    amount: Number(t?.amount ?? 0),
    currency: String(t?.currency || accountCurrency).toUpperCase(),
    dateTime: t?.dateTime || null
  }));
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

  return {
    pendingOrders: mapPendingOrders(pendingSec.items),
    history: {
      orders: mapOrdersHistory(ordersSec.items, accountCurrency),
      dividends: mapDividends(divsSec.items, accountCurrency),
      transactions: mapTransactions(txSec.items, accountCurrency),
      truncatedSections: {
        orders: Boolean(ordersSec.truncated),
        dividends: Boolean(divsSec.truncated),
        transactions: Boolean(txSec.truncated)
      },
      // true si cualquier sección está incompleta (los totales de capital no serían fiables)
      truncated: Boolean(ordersSec.truncated || divsSec.truncated || txSec.truncated),
      transactionsTruncated: Boolean(txSec.truncated)
    }
  };
}

export default async function handler(req, res) {
  const envMode = (req.headers["x-t212-env"] || req.query.env || process.env.T212_ENV || "live").toString().toLowerCase();
  const host = envMode === "demo" ? "https://demo.trading212.com" : "https://live.trading212.com";
  const baseUrl = `${host}/api/v0`;

  const clientKey = (req.headers["x-t212-key"] || "").toString().trim();
  const clientSecret = (req.headers["x-t212-secret"] || "").toString().trim();
  const usingServerKey = !clientKey;

  // Modo clave del servidor: exige APP_TOKEN (si no, 401)
  if (usingServerKey) {
    const expectedToken = (process.env.APP_TOKEN || "").trim();
    const sentToken = (req.headers["x-app-token"] || "").toString().trim();
    if (!expectedToken || sentToken !== expectedToken) {
      return res.status(401).json({ error: "No autorizado: token de aplicación inválido o ausente." });
    }
  }

  const headerKey = clientKey || (process.env.T212_API_KEY || "").trim();
  const headerSecret = clientSecret || (process.env.T212_API_SECRET || "").trim();
  const authHeader = buildAuthHeader(headerKey, headerSecret);
  if (!authHeader) {
    return res.status(401).json({ error: "Falta API Key de Trading 212." });
  }

  const headers = { Authorization: authHeader, Accept: "application/json" };
  const fp = accountFingerprint(authHeader, envMode);
  const section = String(req.query?.section || "").toLowerCase();
  const wantHistory = !["0", "false", "no"].includes(String(req.query?.history ?? "1").toLowerCase());

  try {
    // Solo historial (llamada aparte, sin tocar cartera ni efectivo)
    if (section === "history") {
      const bundle = await loadHistoryBundle(host, headers, fp, "EUR");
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

    let summaryData = null;
    if (summaryRes.ok) {
      summaryData = await summaryRes.json();
    } else {
      const cashFallback = await fetch(`${baseUrl}/equity/account/cash`, { headers, cache: "no-store" });
      if (!cashFallback.ok) {
        return res.status(cashFallback.status).json({ connected: false, error: `Trading 212 HTTP ${cashFallback.status}` });
      }
      const cashObj = await cashFallback.json();
      summaryData = { cash: cashObj, currency: String(cashObj?.currency || "EUR"), investments: {} };
    }

    const rawPortfolio = portfolioRes.ok ? await portfolioRes.json() : [];
    const instrumentMap = await getInstrumentMetadataMap(baseUrl, headers);

    const cash = summaryData?.cash || {};
    const inv = summaryData?.investments || {};
    const freeCash = Number(cash.availableToTrade ?? cash.free ?? 0);
    const investedCash = Number(inv.currentValue ?? cash.invested ?? 0);
    const totalValue = Number(summaryData?.totalValue ?? cash.total ?? (freeCash + investedCash));
    const totalPpl = Number(inv.unrealizedProfitLoss ?? cash.ppl ?? 0);
    const realized = inv.realizedProfitLoss ?? cash.result;
    const blocked = cash.reservedForOrders ?? cash.blocked;
    const currency = String(summaryData?.currency || cash.currency || "EUR").toUpperCase();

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
      extra = await loadHistoryBundle(host, headers, fp, currency);
    }

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({
      connected: true,
      env: envMode,
      currency,
      cash: {
        free: Number(freeCash.toFixed(2)),
        invested: Number(investedCash.toFixed(2)),
        total: Number(totalValue.toFixed(2)),
        ppl: Number(totalPpl.toFixed(2)),
        result: realized !== undefined && realized !== null ? Number(Number(realized).toFixed(2)) : null,
        blocked: blocked !== undefined && blocked !== null ? Number(Number(blocked).toFixed(2)) : null
      },
      positions,
      pendingOrders: extra.pendingOrders,
      history: extra.history,
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ connected: false, error: err.message || "Error conectando con Trading 212" });
  }
}
