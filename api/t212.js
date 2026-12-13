export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method !== "GET") {
    return res.status(405).json({ connected: false, error: "Método no permitido" });
  }

  const requiredToken = (process.env.APP_TOKEN || "").trim();
  const providedToken = String(req.headers["x-app-token"] || "").trim();

  const apiKey = String(req.headers["x-t212-key"] || process.env.T212_API_KEY || "").trim();
  const apiSecret = String(req.headers["x-t212-secret"] || process.env.T212_API_SECRET || "").trim();
  const env = String(req.headers["x-t212-env"] || process.env.T212_ENV || "live").trim().toLowerCase();

  if (!req.headers["x-t212-key"] && requiredToken && providedToken !== requiredToken) {
    return res.status(401).json({ connected: false, error: "Token de acceso requerido (APP_TOKEN)" });
  }

  if (!apiKey) {
    return res.status(200).json({ connected: false, error: "API Key de Trading 212 no configurada" });
  }

  const baseUrl = env === "demo"
    ? "https://demo.trading212.com/api/v0"
    : "https://live.trading212.com/api/v0";

  const authHeader = apiSecret
    ? `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`
    : apiKey;

  const t212Headers = {
    Authorization: authHeader,
    Accept: "application/json"
  };

  try {
    const [cashRes, posRes, metaRes] = await Promise.all([
      fetch(`${baseUrl}/equity/account/cash`, { headers: t212Headers }),
      fetch(`${baseUrl}/equity/portfolio`, { headers: t212Headers }),
      fetch(`${baseUrl}/equity/metadata/instruments`, { headers: t212Headers }).catch(() => null)
    ]);

    if (!cashRes.ok || !posRes.ok) {
      const status = !cashRes.ok ? cashRes.status : posRes.status;
      return res.status(status === 429 ? 429 : 502).json({
        connected: false,
        error: status === 429
          ? "Límite de peticiones de Trading 212 alcanzado; reintentando en breve"
          : `Error Trading 212 (HTTP ${status})`
      });
    }

    const cashData = await cashRes.json();
    const rawPositions = await posRes.json();
    let instrumentsList = [];
    if (metaRes && metaRes.ok) {
      try {
        const parsedMeta = await metaRes.json();
        if (Array.isArray(parsedMeta)) instrumentsList = parsedMeta;
      } catch (e) {}
    }

    const metaByTicker = new Map();
    for (const inst of instrumentsList) {
      if (inst && inst.ticker) {
        metaByTicker.set(String(inst.ticker).toUpperCase(), inst);
      }
    }

    const currency = String(cashData.currencyCode || "EUR").toUpperCase();

    const positions = (Array.isArray(rawPositions) ? rawPositions : []).map((p) => {
      const rawTicker = String(p.ticker || "").trim();
      const meta = metaByTicker.get(rawTicker.toUpperCase()) || {};
      const cleanShort = String(meta.shortName || rawTicker.split("_")[0] || rawTicker)
        .toUpperCase()
        .replace(/[^A-Z0-9.-]/g, "");

      let tvSymbol = cleanShort ? `NASDAQ:${cleanShort}` : "OANDA:XAUUSD";
      let yahooTicker = cleanShort;

      if (rawTicker.endsWith("_US_EQ")) {
        tvSymbol = `NASDAQ:${cleanShort}`;
        yahooTicker = cleanShort;
      } else if (rawTicker.endsWith("_UK_EQ") || rawTicker.endsWith("_L_EQ")) {
        tvSymbol = `LSE:${cleanShort}`;
        yahooTicker = `${cleanShort}.L`;
      } else if (rawTicker.endsWith("_ES_EQ") || rawTicker.endsWith("_MC_EQ")) {
        tvSymbol = `BME:${cleanShort}`;
        yahooTicker = `${cleanShort}.MC`;
      } else if (rawTicker.endsWith("_DE_EQ") || rawTicker.endsWith("_GY_EQ")) {
        tvSymbol = `XETR:${cleanShort}`;
        yahooTicker = `${cleanShort}.DE`;
      } else if (rawTicker.endsWith("_CH_EQ")) {
        tvSymbol = `SIX:${cleanShort}`;
        yahooTicker = `${cleanShort}.SW`;
      } else if (rawTicker.endsWith("_FR_EQ") || rawTicker.endsWith("_NL_EQ")) {
        tvSymbol = `EURONEXT:${cleanShort}`;
        yahooTicker = `${cleanShort}.PA`;
      }

      const label = String(meta.name || cleanShort || rawTicker).trim();

      return {
        ticker: rawTicker,
        short: cleanShort || rawTicker,
        label,
        newsQuery: label,
        tvSymbol,
        yahooTicker,
        quantity: Number(p.quantity || 0),
        averagePrice: Number(p.averagePrice || 0),
        currentPrice: Number(p.currentPrice || 0),
        ppl: Number(p.ppl || 0),
        currency: meta.currencyCode || meta.currency || ""
      };
    });

    return res.status(200).json({
      connected: true,
      currency,
      cash: {
        free: Number(cashData.free || 0),
        total: Number(cashData.total || 0),
        invested: Number(cashData.invested || 0),
        ppl: Number(cashData.ppl || 0),
        result: Number(cashData.result || 0)
      },
      positions
    });
  } catch (err) {
    return res.status(500).json({
      connected: false,
      error: err?.message || "Error interno conectando con Trading 212"
    });
  }
}
