import { requireOwnerSession } from "../lib/auth.js";
const KNOWN_EXCHANGES = {
  "OANDA:XAUUSD": { tvSymbol: "OANDA:XAUUSD", yahooTicker: "GC=F", currency: "USD" },
  "OANDA:XAGUSD": { tvSymbol: "OANDA:XAGUSD", yahooTicker: "SI=F", currency: "USD" },
  "NASDAQ:NDX": { tvSymbol: "TVC:NDX", yahooTicker: "^NDX", currency: "USD" },
  "TVC:NDX": { tvSymbol: "TVC:NDX", yahooTicker: "^NDX", currency: "USD" },
  "TVC:IBEX": { tvSymbol: "TVC:IBEX", yahooTicker: "^IBEX", currency: "EUR" },
  "BME:IBEX": { tvSymbol: "TVC:IBEX", yahooTicker: "^IBEX", currency: "EUR" },
  "FX:EURUSD": { tvSymbol: "FX:EURUSD", yahooTicker: "EURUSD=X", currency: "USD" },
  "BME:IDR": { tvSymbol: "BME:IDR", yahooTicker: "IDR.MC", currency: "EUR" },
  "TVC:UKOIL": { tvSymbol: "TVC:UKOIL", yahooTicker: "BZ=F", currency: "USD" },
  "BINANCE:BTCUSDT": { tvSymbol: "BINANCE:BTCUSDT", yahooTicker: "BTC-USD", currency: "USD" }
};

const KNOWN_TICKERS = {
  "ADC": { tvSymbol: "NYSE:ADC", yahooTicker: "ADC", currency: "USD" },
  "PEP": { tvSymbol: "NASDAQ:PEP", yahooTicker: "PEP", currency: "USD" },
  "MAP": { tvSymbol: "BME:MAP", yahooTicker: "MAP.MC", currency: "EUR" },
  "MAPE": { tvSymbol: "BME:MAP", yahooTicker: "MAP.MC", currency: "EUR" },
  "SAN": { tvSymbol: "BME:SAN", yahooTicker: "SAN.MC", currency: "EUR" },
  "SANE": { tvSymbol: "BME:SAN", yahooTicker: "SAN.MC", currency: "EUR" },
  "CVX": { tvSymbol: "NYSE:CVX", yahooTicker: "CVX", currency: "USD" },
  "O": { tvSymbol: "NYSE:O", yahooTicker: "O", currency: "USD" },
  "MO": { tvSymbol: "NYSE:MO", yahooTicker: "MO", currency: "USD" },
  "BKT": { tvSymbol: "BME:BKT", yahooTicker: "BKT.MC", currency: "EUR" },
  "BKTE": { tvSymbol: "BME:BKT", yahooTicker: "BKT.MC", currency: "EUR" },
  "XOM": { tvSymbol: "NYSE:XOM", yahooTicker: "XOM", currency: "USD" },
  "MAIN": { tvSymbol: "NYSE:MAIN", yahooTicker: "MAIN", currency: "USD" },
  "VUSA": { tvSymbol: "LSE:VUSA", yahooTicker: "VUSA.L", currency: "GBX" },
  "VUSAL": { tvSymbol: "LSE:VUSA", yahooTicker: "VUSA.L", currency: "GBX" },
  "RIO": { tvSymbol: "NYSE:RIO", yahooTicker: "RIO", currency: "USD" },
  "RIOL": { tvSymbol: "LSE:RIO", yahooTicker: "RIO.L", currency: "GBX" },
  "LTC": { tvSymbol: "NYSE:LTC", yahooTicker: "LTC", currency: "USD" },
  "CNQ": { tvSymbol: "NYSE:CNQ", yahooTicker: "CNQ", currency: "USD" },
  "EPR": { tvSymbol: "NYSE:EPR", yahooTicker: "EPR", currency: "USD" },
  "T": { tvSymbol: "NYSE:T", yahooTicker: "T", currency: "USD" },
  "BBVA": { tvSymbol: "BME:BBVA", yahooTicker: "BBVA.MC", currency: "EUR" },
  "BBVAE": { tvSymbol: "BME:BBVA", yahooTicker: "BBVA.MC", currency: "EUR" },
  "UNI": { tvSymbol: "BME:UNI", yahooTicker: "UNI.MC", currency: "EUR" },
  "UNIE": { tvSymbol: "BME:UNI", yahooTicker: "UNI.MC", currency: "EUR" },
  "SAB": { tvSymbol: "BME:SAB", yahooTicker: "SAB.MC", currency: "EUR" },
  "SABE": { tvSymbol: "BME:SAB", yahooTicker: "SAB.MC", currency: "EUR" },
  "SGLN": { tvSymbol: "LSE:SGLN", yahooTicker: "SGLN.L", currency: "GBX" },
  "SGLNL": { tvSymbol: "LSE:SGLN", yahooTicker: "SGLN.L", currency: "GBX" },
  "IDR": { tvSymbol: "BME:IDR", yahooTicker: "IDR.MC", currency: "EUR" },
  "IDRE": { tvSymbol: "BME:IDR", yahooTicker: "IDR.MC", currency: "EUR" },
  "STAG": { tvSymbol: "NYSE:STAG", yahooTicker: "STAG", currency: "USD" },
  "CABK": { tvSymbol: "BME:CABK", yahooTicker: "CABK.MC", currency: "EUR" },
  "CABKE": { tvSymbol: "BME:CABK", yahooTicker: "CABK.MC", currency: "EUR" },
  "IBEX": { tvSymbol: "TVC:IBEX", yahooTicker: "^IBEX", currency: "EUR" },
  "ORO": { tvSymbol: "OANDA:XAUUSD", yahooTicker: "GC=F", currency: "USD" },
  "PLATA": { tvSymbol: "OANDA:XAGUSD", yahooTicker: "SI=F", currency: "USD" },
  "INDRA": { tvSymbol: "BME:IDR", yahooTicker: "IDR.MC", currency: "EUR" }
};

function mapExchangeToTvPrefix(exchDisp, exchCode, symbol) {
  const s = String(symbol || "").toUpperCase();
  if (s.endsWith(".MC")) return `BME:${s.replace(".MC", "")}`;
  if (s.endsWith(".L")) return `LSE:${s.replace(".L", "")}`;
  if (s.endsWith(".SW")) return `SIX:${s.replace(".SW", "")}`;
  if (s.endsWith(".DE")) return `XETR:${s.replace(".DE", "")}`;
  if (s.endsWith(".PA")) return `EURONEXT:${s.replace(".PA", "")}`;

  const disp = String(exchDisp || "").toUpperCase();
  const code = String(exchCode || "").toUpperCase();
  if (disp.includes("NYSE") || code === "NYQ" || code === "NYSE") return `NYSE:${s}`;
  if (disp.includes("NASDAQ") || code === "NMS" || code === "NGM" || code === "NCM") return `NASDAQ:${s}`;
  if (disp.includes("MADRID") || disp.includes("BME") || code === "MCE") return `BME:${s}`;
  if (disp.includes("LONDON") || disp.includes("LSE") || code === "LSE") return `LSE:${s}`;
  if (disp.includes("SWISS") || disp.includes("ZURICH") || disp.includes("SIX") || code === "EBS" || code === "SWX") return `SIX:${s}`;
  if (disp.includes("XETRA") || disp.includes("FRANKFURT") || code === "GER" || code === "FRA") return `XETR:${s}`;
  return `NASDAQ:${s}`;
}

function buildGlobalCandidates(cleanBase, primaryTv) {
  const cands = new Set();
  if (primaryTv) cands.add(primaryTv);
  const root = cleanBase.replace(/(EQ|L)$/i, "");
  const bases = Array.from(new Set([cleanBase, root].filter(Boolean)));

  for (const b of bases) {
    cands.add(`NYSE:${b}`);
    cands.add(`NASDAQ:${b}`);
    cands.add(`BME:${b}`);
    cands.add(`LSE:${b}`);
    cands.add(`SIX:${b}`);
    cands.add(`XETR:${b}`);
    cands.add(`EURONEXT:${b}`);
  }
  return Array.from(cands).slice(0, 10);
}

async function searchYahooSymbol(query) {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=6&newsCount=0`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AetherTermBot/1.7)" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
  const best = quotes.find(q => q.quoteType === "EQUITY" || q.quoteType === "ETF" || q.quoteType === "INDEX" || q.quoteType === "FUTURE") || quotes[0];
  if (!best || !best.symbol) return null;

  return {
    yahooTicker: best.symbol,
    tvSymbol: mapExchangeToTvPrefix(best.exchDisp, best.exchange, best.symbol),
    name: best.shortname || best.longname || best.symbol,
    exchange: best.exchDisp || best.exchange || ""
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  if (!requireOwnerSession(req, res)) return;

  const rawInput = (req.query.q || req.query.symbol || "").toString().trim();
  const nameHint = (req.query.name || "").toString().trim();

  if (rawInput.length > 100 || nameHint.length > 120) {
    return res.status(400).json({ error: "Consulta de activo demasiado larga." });
  }

  if (!rawInput) {
    return res.status(400).json({ error: "Falta parámetro q o symbol" });
  }

  const upper = rawInput.toUpperCase();
  if (KNOWN_EXCHANGES[upper]) {
    const k = KNOWN_EXCHANGES[upper];
    const base = k.tvSymbol.split(":")[1] || upper;
    return res.status(200).json({
      query: rawInput,
      tvSymbol: k.tvSymbol,
      yahooTicker: k.yahooTicker,
      name: nameHint || rawInput,
      currency: k.currency,
      candidates: buildGlobalCandidates(base, k.tvSymbol),
      resolvedFrom: "known-map"
    });
  }

  const cleanBase = upper.includes(":") ? upper.split(":")[1].split("_")[0] : upper.split("_")[0];
  if (KNOWN_TICKERS[cleanBase] && !rawInput.includes(":")) {
    const k = KNOWN_TICKERS[cleanBase];
    return res.status(200).json({
      query: rawInput,
      tvSymbol: k.tvSymbol,
      yahooTicker: k.yahooTicker,
      name: nameHint || cleanBase,
      currency: k.currency,
      candidates: buildGlobalCandidates(cleanBase, k.tvSymbol),
      resolvedFrom: "known-ticker"
    });
  }

  try {
    const found = await searchYahooSymbol(cleanBase) || (nameHint ? await searchYahooSymbol(nameHint) : null);
    const primaryTv = found ? (upper.includes(":") ? upper : found.tvSymbol) : (upper.includes(":") ? upper : `NASDAQ:${cleanBase}`);
    return res.status(200).json({
      query: rawInput,
      tvSymbol: primaryTv,
      yahooTicker: found?.yahooTicker || cleanBase,
      name: nameHint || found?.name || cleanBase,
      exchange: found?.exchange || "",
      candidates: buildGlobalCandidates(cleanBase, primaryTv),
      resolvedFrom: found ? "yahoo-search" : "fallback"
    });
  } catch (err) {
    const primaryTv = upper.includes(":") ? upper : `NASDAQ:${cleanBase}`;
    return res.status(200).json({
      query: rawInput,
      tvSymbol: primaryTv,
      yahooTicker: cleanBase,
      name: nameHint || cleanBase,
      candidates: buildGlobalCandidates(cleanBase, primaryTv),
      resolvedFrom: "error-fallback"
    });
  }
}
