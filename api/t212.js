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

export default async function handler(req, res) {
  const envMode = (req.headers["x-t212-env"] || req.query.env || process.env.T212_ENV || "live").toString().toLowerCase();
  const baseUrl = envMode === "demo"
    ? "https://demo.trading212.com/api/v0"
    : "https://live.trading212.com/api/v0";

  const clientKey = (req.headers["x-t212-key"] || "").toString().trim();
  const clientSecret = (req.headers["x-t212-secret"] || "").toString().trim();
  const usingServerKey = !clientKey;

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
    return res.status(401).json({
      error: "Falta API Key de Trading 212."
    });
  }

  const headers = {
    Authorization: authHeader,
    Accept: "application/json"
  };

  try {
    const [summaryRes, portfolioRes] = await Promise.all([
      fetch(`${baseUrl}/equity/account/summary`, { headers, cache: "no-store" }),
      fetch(`${baseUrl}/equity/portfolio`, { headers, cache: "no-store" })
    ]);

    let summaryData = null;
    if (summaryRes.ok) {
      summaryData = await summaryRes.json();
    } else {
      const cashFallback = await fetch(`${baseUrl}/equity/account/cash`, { headers, cache: "no-store" });
      if (!cashFallback.ok) {
        return res.status(cashFallback.status).json({ error: `Trading 212 HTTP ${cashFallback.status}` });
      }
      const cashObj = await cashFallback.json();
      summaryData = { cash: cashObj, currency: "EUR", investments: {} };
    }

    const rawPortfolio = portfolioRes.ok ? await portfolioRes.json() : [];
    const instrumentMap = await getInstrumentMetadataMap(baseUrl, headers);

    const cash = summaryData?.cash || {};
    const freeCash = Number(cash.availableToTrade ?? cash.free ?? 0);
    const investedCash = Number(summaryData?.investments?.currentValue ?? cash.invested ?? 0);
    const totalValue = Number(summaryData?.totalValue ?? cash.total ?? (freeCash + investedCash));
    const totalPpl = Number(summaryData?.investments?.unrealizedProfitLoss ?? cash.ppl ?? 0);
    const currency = (summaryData?.currency || "EUR").toUpperCase();

    const positions = (Array.isArray(rawPortfolio) ? rawPortfolio : []).map((pos) => {
      const meta = instrumentMap[pos.ticker] || {};
      const name = meta.shortName || meta.name || pos.ticker;
      const mapped = mapT212TickerToMarkets(pos.ticker, name);
      const qty = Number(pos.quantity || 0);
      const avgPrice = Number(pos.averagePrice || 0);
      const curPrice = Number(pos.currentPrice || avgPrice);
      const ppl = Number(pos.ppl || 0);
      const fxPpl = Number(pos.fxPpl || 0);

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
        ppl,
        fxPpl,
        currency: String(meta.currencyCode || meta.currency || "").toUpperCase(),
        frontend: pos.frontend || "API"
      };
    });

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({
      connected: true,
      env: envMode,
      currency,
      cash: {
        free: Number(freeCash.toFixed(2)),
        invested: Number(investedCash.toFixed(2)),
        total: Number(totalValue.toFixed(2)),
        ppl: Number(totalPpl.toFixed(2))
      },
      positions,
      syncedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error conectando con Trading 212" });
  }
}
