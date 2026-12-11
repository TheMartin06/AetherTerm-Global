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
  "SAN": "BME:SAN",
  "CVX": "NYSE:CVX",
  "O": "NYSE:O",
  "MO": "NYSE:MO",
  "BKT": "BME:BKT",
  "XOM": "NYSE:XOM",
  "MAIN": "NYSE:MAIN",
  "VUSA": "LSE:VUSA",
  "RIO": "NYSE:RIO",
  "LTC": "NYSE:LTC",
  "CNQ": "NYSE:CNQ",
  "EPR": "NYSE:EPR",
  "T": "NYSE:T",
  "BBVA": "BME:BBVA",
  "UNI": "BME:UNI",
  "SAB": "BME:SAB",
  "SGLN": "LSE:SGLN",
  "IDR": "BME:IDR",
  "STAG": "NYSE:STAG",
  "CABK": "BME:CABK"
};

function mapT212TickerToMarkets(t212Ticker, instrumentName = "") {
  const raw = String(t212Ticker || "").trim();
  const base = raw.split("_")[0].toUpperCase();
  const nameLower = String(instrumentName || "").toLowerCase();

  let tvSymbol = KNOWN_TV_EXCHANGES[base] || `NASDAQ:${base}`;
  let yahooTicker = base;
  let newsQuery = instrumentName ? instrumentName.split("(")[0].trim() : base;

  if (raw.includes("_ES_EQ")) {
    tvSymbol = `BME:${base}`;
    yahooTicker = `${base}.MC`;
  } else if (raw.includes("_UK_EQ") || raw.includes("_L_EQ")) {
    tvSymbol = `LSE:${base}`;
    yahooTicker = `${base}.L`;
  } else if (raw.includes("_DE_EQ")) {
    tvSymbol = `XETR:${base}`;
    yahooTicker = `${base}.DE`;
  } else if (raw.includes("_FR_EQ") || raw.includes("_NL_EQ")) {
    tvSymbol = `EURONEXT:${base}`;
    yahooTicker = `${base}.PA`;
  } else if (raw.includes("_US_EQ")) {
    tvSymbol = KNOWN_TV_EXCHANGES[base] || `NASDAQ:${base}`;
    yahooTicker = base.replace(".", "-");
  }

  if (nameLower.includes("gold") || nameLower.includes("oro") || base === "SGLN" || base === "IGLN" || base === "4GLD") {
    newsQuery = "Oro";
  } else if (nameLower.includes("silver") || nameLower.includes("plata") || base === "SSLN" || base === "ISLN") {
    newsQuery = "Plata";
  } else if (base === "IDR" || nameLower.includes("indra")) {
    newsQuery = "Indra";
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
      error: "Falta API Key de Trading 212. Configúrala en el botón 'Trading 212' o como variable T212_API_KEY en Vercel."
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
        const msg = cashFallback.status === 401
          ? "Credenciales de Trading 212 inválidas o entorno incorrecto (Real vs Demo)."
          : `Trading 212 respondió HTTP ${cashFallback.status}`;
        return res.status(cashFallback.status).json({ error: msg });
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
