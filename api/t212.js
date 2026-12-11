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

const KNOWN_TV_EXCHANGES = {
  "ADC": "NYSE:ADC",
  "PEP": "NASDAQ:PEP",
  "MAP": "BME:MAP",
  "MAPE": "BME:MAP",
  "SAN": "BME:SAN",
  "SANE": "BME:SAN",
  "CVX": "NYSE:CVX",
  "O": "NYSE:O",
  "MO": "NYSE:MO",
  "BKT": "BME:BKT",
  "BKTE": "BME:BKT",
  "XOM": "NYSE:XOM",
  "MAIN": "NYSE:MAIN",
  "VUSA": "LSE:VUSA",
  "VUSAL": "LSE:VUSA",
  "RIO": "NYSE:RIO",
  "RIOL": "NYSE:RIO",
  "LTC": "NYSE:LTC",
  "CNQ": "NYSE:CNQ",
  "EPR": "NYSE:EPR",
  "T": "NYSE:T",
  "BBVA": "BME:BBVA",
  "BBVAE": "BME:BBVA",
  "UNI": "BME:UNI",
  "UNIE": "BME:UNI",
  "SAB": "BME:SAB",
  "SABE": "BME:SAB",
  "SGLN": "LSE:SGLN",
  "SGLNL": "LSE:SGLN",
  "IDR": "BME:IDR",
  "IDRE": "BME:IDR",
  "STAG": "NYSE:STAG",
  "CABK": "BME:CABK",
  "CABKE": "BME:CABK"
};

function normalizeBaseTicker(rawTicker) {
  const raw = String(rawTicker || "").trim().toUpperCase();
  const base = raw.split("_")[0] || raw;
  if (base === "IDRE") return "IDR";
  if (base === "MAPE") return "MAP";
  if (base === "SANE") return "SAN";
  if (base === "BKTE") return "BKT";
  if (base === "BBVAE") return "BBVA";
  if (base === "UNIE") return "UNI";
  if (base === "SABE") return "SAB";
  if (base === "CABKE") return "CABK";
  return base;
}

function mapT212TickerToMarkets(t212Ticker, instrumentName = "") {
  const raw = String(t212Ticker || "").trim().toUpperCase();
  const parts = raw.split("_");
  const base = normalizeBaseTicker(raw);
  const suffix = parts.slice(1).join("_");
  const nameLower = String(instrumentName || "").toLowerCase();

  let tvSymbol = KNOWN_TV_EXCHANGES[base] || `NASDAQ:${base}`;
  let yahooTicker = base;
  let newsQuery = instrumentName && !/^[A-Z0-9_]{2,12}$/.test(instrumentName.trim())
    ? instrumentName.split("(")[0].trim()
    : `${base} bolsa`;

  if (suffix.includes("ES_EQ") || KNOWN_TV_EXCHANGES[base]?.startsWith("BME:")) {
    tvSymbol = KNOWN_TV_EXCHANGES[base] || `BME:${base}`;
    yahooTicker = `${base}.MC`;
  } else if (suffix.includes("UK_EQ") || suffix.includes("L_EQ") || KNOWN_TV_EXCHANGES[base]?.startsWith("LSE:")) {
    tvSymbol = KNOWN_TV_EXCHANGES[base] || `LSE:${base}`;
    yahooTicker = `${base}.L`;
  } else if (suffix.includes("DE_EQ")) {
    tvSymbol = `XETR:${base}`;
    yahooTicker = `${base}.DE`;
  } else if (suffix.includes("FR_EQ") || suffix.includes("NL_EQ")) {
    tvSymbol = `EURONEXT:${base}`;
    yahooTicker = `${base}.PA`;
  } else if (suffix.includes("US_EQ")) {
    tvSymbol = KNOWN_TV_EXCHANGES[base] || `NASDAQ:${base}`;
    yahooTicker = base.replace(".", "-");
  }

  if (nameLower.includes("gold") || nameLower.includes("oro") || base === "SGLN" || base === "IGLN" || base === "4GLD") {
    newsQuery = "Oro";
  } else if (nameLower.includes("silver") || nameLower.includes("plata") || base === "SSLN" || base === "ISLN") {
    newsQuery = "Plata";
  } else if (base === "IDR" || nameLower.includes("indra")) {
    newsQuery = "Indra";
  } else if (base === "SAN" || nameLower.includes("santander")) {
    newsQuery = "Banco Santander";
  } else if (base === "BBVA") {
    newsQuery = "BBVA";
  } else if (base === "CABK" || nameLower.includes("caixabank")) {
    newsQuery = "CaixaBank";
  } else if (base === "MAP" || nameLower.includes("mapfre")) {
    newsQuery = "Mapfre";
  } else if (base === "SAB" || nameLower.includes("sabadell")) {
    newsQuery = "Banco Sabadell";
  } else if (base === "PEP" || nameLower.includes("pepsi")) {
    newsQuery = "PepsiCo";
  } else if (base === "XOM" || nameLower.includes("exxon")) {
    newsQuery = "Exxon Mobil";
  } else if (base === "CVX" || nameLower.includes("chevron")) {
    newsQuery = "Chevron";
  } else if (base === "O" || nameLower.includes("realty income")) {
    newsQuery = "Realty Income";
  } else if (base === "ADC") {
    newsQuery = "Agree Realty";
  } else if (base === "MO") {
    newsQuery = "Altria";
  } else if (base === "BKT") {
    newsQuery = "Bankinter";
  } else if (base === "VUSA") {
    newsQuery = "S&P 500 ETF";
  }

  return { base, tvSymbol, yahooTicker, newsQuery };
}

export default async function handler(req, res) {
  const envMode = (req.headers["x-t212-env"] || req.query.env || process.env.T212_ENV || "live").toString().toLowerCase();
  const baseUrl = envMode === "demo"
    ? "https://demo.trading212.com/api/v0"
    : "https://live.trading212.com/api/v0";

  const headerKey = req.headers["x-t212-key"] || process.env.T212_API_KEY || "";
  const headerSecret = req.headers["x-t212-secret"] || process.env.T212_API_SECRET || "";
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

    let instrumentMap = {};
    try {
      const instRes = await fetch(`${baseUrl}/equity/metadata/instruments`, { headers, cache: "no-store" });
      if (instRes.ok) {
        const instList = await instRes.json();
        if (Array.isArray(instList)) {
          for (const inst of instList) {
            if (inst.ticker) instrumentMap[inst.ticker] = inst;
          }
        }
      }
    } catch (e) {}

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
