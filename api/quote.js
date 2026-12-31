import { requireOwnerSession } from "../lib/auth.js";
const DIRECT_MAP = {
  "OANDA:XAUUSD": { ticker: "GC=F", currency: "USD" },
  "OANDA:XAGUSD": { ticker: "SI=F", currency: "USD" },
  "NASDAQ:NDX": { ticker: "^NDX", currency: "USD" },
  "TVC:NDX": { ticker: "^NDX", currency: "USD" },
  "BME:IBC": { ticker: "^IBEX", currency: "EUR" },
  "TVC:IBEX": { ticker: "^IBEX", currency: "EUR" },
  "FX:EURUSD": { ticker: "EURUSD=X", currency: "USD" },
  "TVC:UKOIL": { ticker: "BZ=F", currency: "USD" },
  "TVC:USOIL": { ticker: "CL=F", currency: "USD" },
  "BINANCE:BTCUSDT": { ticker: "BTC-USD", currency: "USD" },
  "XETR:EXV1": { ticker: "EXV1.DE", currency: "EUR" },
  "LSE:VUSA": { ticker: "VUSA.L", currency: "GBX" },
  "LSE:BATS": { ticker: "BATS.L", currency: "GBX" },
  "LSE:CS1": { ticker: "CS1.L", currency: "GBX" },
  "LSE:SGLN": { ticker: "SGLN.L", currency: "GBX" },
  "LSE:INRG": { ticker: "INRG.L", currency: "GBX" },
  "LSE:LGEN": { ticker: "LGEN.L", currency: "GBX" },
  "NYSE:BCAT": { ticker: "BCAT", currency: "USD" }
};

const VALID_RANGES = new Set(["1d", "5d", "1mo", "3mo", "6mo", "ytd", "1y", "2y", "5y", "max"]);
const VALID_INTERVALS = new Set(["5m", "15m", "30m", "60m", "1h", "1d", "1wk", "1mo"]);

const FX_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos
const FX_CACHE_MAX_ENTRIES = 32;
const fxCache = new Map();

function pruneFxCache(now) {
  for (const [key, entry] of fxCache) {
    if (now - entry.ts >= FX_CACHE_TTL_MS) fxCache.delete(key);
  }
  while (fxCache.size >= FX_CACHE_MAX_ENTRIES) {
    const oldestKey = fxCache.keys().next().value;
    if (oldestKey === undefined) break;
    fxCache.delete(oldestKey);
  }
}

function tvSymbolToYahooTicker(tvSymbol) {
  const s = (tvSymbol || "").trim().toUpperCase();
  if (DIRECT_MAP[s]) return DIRECT_MAP[s].ticker;

  if (s.startsWith("BME:")) return `${s.slice(4)}.MC`;
  if (s.startsWith("LSE:")) return `${s.slice(4)}.L`;
  if (s.startsWith("SIX:")) return `${s.slice(4)}.SW`;
  if (s.startsWith("XETR:")) return `${s.slice(5)}.DE`;
  if (s.startsWith("EURONEXT:")) return `${s.slice(9)}.PA`;
  if (s.startsWith("NYSE:") || s.startsWith("NASDAQ:")) return s.split(":")[1].replace(".", "-");
  if (s.includes(":")) return s.split(":")[1];
  return s || "GC=F";
}

export function normalizeYahooQuoteCurrency(meta = {}, ticker = "") {
  const raw = typeof meta?.currency === "string"
    ? meta.currency.trim()
    : "";
  if (!raw) return null;

  // Yahoo Finance distinguishes British pence ("GBp") from pounds ("GBP") by case.
  // Check raw case before uppercasing and never infer quote unit from price magnitude.
  if (raw === "GBp" || raw.toUpperCase() === "GBX") {
    return "GBX";
  }

  const upper = raw.toUpperCase();
  if (!/^[A-Z]{3}$/.test(upper)) return null;
  return upper;
}

async function fetchYahooChart(ticker, range = "5d", interval = "1h") {
  const safeRange = VALID_RANGES.has(range.toLowerCase()) ? range.toLowerCase() : "5d";
  const safeInterval = VALID_INTERVALS.has(interval.toLowerCase()) ? interval.toLowerCase() : "1h";

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${encodeURIComponent(safeInterval)}&range=${encodeURIComponent(safeRange)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
    cache: "no-store",
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  const meta = result?.meta;
  if (!meta) return null;

  const timestamps = result?.timestamp || [];
  const quoteObj = result?.indicators?.quote?.[0] || {};
  const closes = quoteObj.close || [];
  const opens = quoteObj.open || [];
  const highs = quoteObj.high || [];
  const lows = quoteObj.low || [];

  const history = [];
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (c == null || !Number.isFinite(Number(c))) continue;
    history.push({
      t: timestamps[i] * 1000,
      o: Number(opens[i] ?? c),
      h: Number(highs[i] ?? c),
      l: Number(lows[i] ?? c),
      c: Number(c)
    });
  }

  let price = Number(meta.regularMarketPrice || meta.previousClose || (history.length ? history[history.length - 1].c : 0));
  let prevClose = Number(meta.chartPreviousClose || meta.previousClose || price);
  const currency = normalizeYahooQuoteCurrency(meta, ticker);
  if (!currency) return null;
  const providerTimestampSeconds = Number(meta.regularMarketTime);
  const providerTimestampMs = Number.isFinite(providerTimestampSeconds) && providerTimestampSeconds > 0
    ? providerTimestampSeconds * 1000
    : history.length
      ? Number(history[history.length - 1].t)
      : NaN;
  const sourceUpdatedAtDate = new Date(providerTimestampMs);
  const sourceUpdatedAt = Number.isFinite(sourceUpdatedAtDate.getTime())
    ? sourceUpdatedAtDate.toISOString()
    : null;

  if (!price || price <= 0) return null;
  return {
    price,
    prevClose,
    currency,
    range: safeRange,
    interval: safeInterval,
    sourceUpdatedAt,
    history: history.slice(-150)
  };
}

export async function getFxToEur(currency) {
  const ccy = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  if (!/^[A-Z]{3}$/.test(ccy)) return { rate: null, fxFallback: true };
  if (ccy === "EUR") return { rate: 1.0, fxFallback: false };

  const now = Date.now();
  const cached = fxCache.get(ccy);
  if (cached && (now - cached.ts) < FX_CACHE_TTL_MS) {
    return { rate: cached.rate, fxFallback: false };
  }

  if (ccy === "GBX" || ccy === "GBP") {
    const gbpEur = await fetchYahooChart("GBPEUR=X", "1d", "15m");
    if (gbpEur && gbpEur.price > 0) {
      const rate = ccy === "GBX" ? gbpEur.price / 100 : gbpEur.price;
      pruneFxCache(now);
      fxCache.set(ccy, { rate, ts: now });
      return { rate, fxFallback: false };
    }
    return { rate: null, fxFallback: true };
  }

  const pair = `${ccy}EUR=X`;
  const fxData = await fetchYahooChart(pair, "1d", "15m");
  if (fxData && fxData.price > 0) {
    pruneFxCache(now);
    fxCache.set(ccy, { rate: fxData.price, ts: now });
    return { rate: fxData.price, fxFallback: false };
  }

  return { rate: null, fxFallback: true };
}

function extractPenultimateDailyClose(dailyChart) {
  const hist = Array.isArray(dailyChart?.history) ? dailyChart.history : [];
  const closes = hist.map((p) => Number(p.c)).filter((v) => Number.isFinite(v) && v > 0);
  if (closes.length >= 2) {
    return closes[closes.length - 2];
  }
  const metaPrev = Number(dailyChart?.prevClose);
  if (Number.isFinite(metaPrev) && metaPrev > 0) {
    return metaPrev;
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  if (!requireOwnerSession(req, res)) return;

  const symbol = (req.query.symbol || "OANDA:XAUUSD").toString().trim();
  const explicitTicker = (req.query.ticker || "").toString().trim();
  if (symbol.length > 80 || explicitTicker.length > 80) {
    return res.status(400).json({ error: "Símbolo o ticker demasiado largo." });
  }
  const range = (req.query.range || "5d").toString();
  const interval = (req.query.interval || "1h").toString();
  const yahooTicker = explicitTicker || tvSymbolToYahooTicker(symbol);

  try {
    const quote = await fetchYahooChart(yahooTicker, range, interval);
    if (!quote) {
      return res.status(404).json({ error: `Sin cotización para ${yahooTicker}` });
    }

    const fxResult = await getFxToEur(quote.currency);

    const dailyChart = await fetchYahooChart(yahooTicker, "5d", "1d");
    const dailyPrevClose = extractPenultimateDailyClose(dailyChart);

    const changePct = (dailyPrevClose != null && dailyPrevClose > 0 && quote.price > 0)
      ? Number((((quote.price - dailyPrevClose) / dailyPrevClose) * 100).toFixed(2))
      : null;

    return res.status(200).json({
      symbol,
      yahooTicker,
      range: quote.range,
      interval: quote.interval,
      price: Number(quote.price.toFixed(4)),
      prevClose: dailyPrevClose != null ? Number(dailyPrevClose.toFixed(4)) : null,
      changePct,
      currency: quote.currency,
      fxToEur: fxResult.rate != null ? Number(fxResult.rate.toFixed(5)) : null,
      fxFallback: fxResult.fxFallback,
      updatedAt: new Date().toISOString(),
      sourceUpdatedAt: quote.sourceUpdatedAt,
      history: quote.history
    });
  } catch {
    return res.status(500).json({ error: "Error consultando cotización." });
  }
}
