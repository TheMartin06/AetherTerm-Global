const SYMBOL_MAP = {
  "OANDA:XAUUSD": "GC=F",
  "OANDA:XAGUSD": "SI=F",
  "NASDAQ:NDX": "^NDX",
  "SP:SPX": "^GSPC",
  "BME:IBEX": "^IBEX",
  "TVC:IBEX": "^IBEX",
  "FX:EURUSD": "EURUSD=X",
  "BME:IDR": "IDR.MC",
  "TVC:UKOIL": "BZ=F",
  "BINANCE:BTCUSDT": "BTC-USD"
};

function resolveYahooTicker(rawSymbol, explicitTicker) {
  if (explicitTicker && /^[A-Z0-9.^=-]{1,20}$/i.test(explicitTicker.trim())) {
    return explicitTicker.trim().toUpperCase();
  }
  const s = String(rawSymbol || "").trim().toUpperCase();
  if (!s) return "GC=F";
  if (SYMBOL_MAP[s]) return SYMBOL_MAP[s];

  if (s.includes(":")) {
    const [ex, sym] = s.split(":");
    if (ex === "BME") return sym === "IBEX" ? "^IBEX" : `${sym}.MC`;
    if (ex === "TVC" && sym === "IBEX") return "^IBEX";
    if (ex === "NASDAQ" || ex === "NYSE" || ex === "AMEX") return sym.replace(".", "-");
    if (ex === "LSE") return `${sym}.L`;
    if (ex === "XETR" || ex === "FWB") return `${sym}.DE`;
    if (ex === "EURONEXT") return `${sym}.PA`;
    if (ex === "BINANCE") return sym.endsWith("USDT") ? `${sym.replace("USDT", "")}-USD` : sym;
    if (ex === "FX") return `${sym}=X`;
    return sym;
  }
  return s;
}

async function fetchYahooChartMeta(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1m&range=1d`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AetherTermBot/1.4)" },
    cache: "no-store"
  });
  if (!res.ok) return null;
  const data = await res.json();
  const meta = data?.chart?.result?.[0]?.meta;
  if (!meta || !Number.isFinite(Number(meta.regularMarketPrice))) return null;
  return {
    ticker,
    price: Number(meta.regularMarketPrice),
    prevClose: Number(meta.chartPreviousClose || meta.previousClose || meta.regularMarketPrice),
    currency: (meta.currency || "USD").toUpperCase(),
    shortName: meta.shortName || meta.symbol || ticker
  };
}

export default async function handler(req, res) {
  const symbol = (req.query.symbol || "OANDA:XAUUSD").toString();
  const explicitTicker = (req.query.ticker || "").toString();
  const yahooTicker = resolveYahooTicker(symbol, explicitTicker);

  try {
    const [quote, fxEurUsd] = await Promise.all([
      fetchYahooChartMeta(yahooTicker),
      fetchYahooChartMeta("EURUSD=X")
    ]);

    if (!quote) {
      return res.status(404).json({ error: `Sin cotización para ${yahooTicker}` });
    }

    const eurUsdRate = fxEurUsd?.price && fxEurUsd.price > 0 ? fxEurUsd.price : 1.08;
    let fxToEur = 1.0;

    if (quote.currency === "EUR") {
      fxToEur = 1.0;
    } else if (quote.currency === "USD") {
      fxToEur = 1 / eurUsdRate;
    } else if (quote.currency === "GBP") {
      const fxEurGbp = await fetchYahooChartMeta("EURGBP=X");
      fxToEur = fxEurGbp?.price ? 1 / fxEurGbp.price : 1.18;
    } else if (quote.currency === "GBX" || quote.currency === "GBPENCE") {
      const fxEurGbp = await fetchYahooChartMeta("EURGBP=X");
      fxToEur = fxEurGbp?.price ? 0.01 / fxEurGbp.price : 0.0118;
    }

    const changePct = quote.prevClose > 0
      ? ((quote.price - quote.prevClose) / quote.prevClose) * 100
      : 0;

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({
      symbol,
      yahooTicker: quote.ticker,
      name: quote.shortName,
      price: quote.price,
      prevClose: quote.prevClose,
      changePct,
      currency: quote.currency,
      fxToEur: Number(fxToEur.toFixed(5)),
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error consultando cotización" });
  }
}
