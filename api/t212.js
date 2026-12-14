const MAX_PAGES_PER_SECTION = 4;
const PAGE_LIMIT = 50;

function getBaseUrl(env) {
  return String(env || "live").toLowerCase() === "demo"
    ? "https://demo.trading212.com"
    : "https://live.trading212.com";
}

function buildAuthHeader(apiKey, apiSecret) {
  const key = String(apiKey || "").trim();
  const secret = String(apiSecret || "").trim();
  if (!key) return "";
  if (secret) {
    const token = Buffer.from(`${key}:${secret}`).toString("base64");
    return `Basic ${token}`;
  }
  return key.startsWith("Basic ") || key.startsWith("Bearer ") ? key : key;
}

function normalizeTickerShort(rawTicker) {
  const s = String(rawTicker || "").trim().toUpperCase();
  if (!s) return "";
  const cleaned = s.replace(/_US_EQ$|_EQ$|_L$|_MC$|_DE$|_PA$|_SW$/i, "");
  return cleaned.split("_")[0].slice(0, 12);
}

async function fetchPaginatedSection(baseUrl, initialPath, headers) {
  const items = [];
  let nextPath = initialPath;
  let pages = 0;

  while (nextPath && pages < MAX_PAGES_PER_SECTION) {
    pages += 1;
    const fullUrl = nextPath.startsWith("http") ? nextPath : `${baseUrl}${nextPath}`;
    const res = await fetch(fullUrl, { headers, cache: "no-store" });
    if (!res.ok) {
      if (pages === 1) return { items: [], error: `HTTP ${res.status}` };
      break;
    }
    const json = await res.json();
    const pageItems = Array.isArray(json?.items) ? json.items : (Array.isArray(json) ? json : []);
    items.push(...pageItems);

    if (json?.nextPagePath && typeof json.nextPagePath === "string") {
      nextPath = json.nextPagePath;
    } else {
      nextPath = null;
    }
  }

  return { items, error: null };
}

export default async function handler(req, res) {
  const apiKey = (req.headers["x-t212-key"] || process.env.T212_API_KEY || "").toString().trim();
  const apiSecret = (req.headers["x-t212-secret"] || process.env.T212_API_SECRET || "").toString().trim();
  const env = (req.headers["x-t212-env"] || process.env.T212_ENV || "live").toString().trim();
  const includeHistory = ["1", "true", "yes"].includes(String(req.query?.history || "1").toLowerCase());

  if (!apiKey) {
    return res.status(401).json({
      connected: false,
      error: "Falta la API Key de Trading 212."
    });
  }

  const baseUrl = getBaseUrl(env);
  const authHeader = buildAuthHeader(apiKey, apiSecret);
  const headers = {
    Authorization: authHeader,
    Accept: "application/json"
  };

  try {
    const [cashRes, posRes] = await Promise.all([
      fetch(`${baseUrl}/api/v0/equity/account/cash`, { headers, cache: "no-store" }),
      fetch(`${baseUrl}/api/v0/equity/portfolio`, { headers, cache: "no-store" })
    ]);

    if (cashRes.status === 401 || cashRes.status === 403 || posRes.status === 401 || posRes.status === 403) {
      return res.status(401).json({
        connected: false,
        error: "Credenciales de Trading 212 rechazadas o sin permisos."
      });
    }

    if (!cashRes.ok || !posRes.ok) {
      return res.status(502).json({
        connected: false,
        error: `Trading 212 devolvió estado ${!cashRes.ok ? cashRes.status : posRes.status}.`
      });
    }

    const cashJson = await cashRes.json();
    const posJson = await posRes.json();
    const rawPositions = Array.isArray(posJson) ? posJson : [];

    const positions = rawPositions.map((p) => {
      const rawTicker = String(p.ticker || "").trim();
      const short = normalizeTickerShort(rawTicker) || rawTicker;
      return {
        ticker: rawTicker,
        short,
        label: short,
        tvSymbol: rawTicker,
        yahooTicker: "",
        newsQuery: short,
        quantity: Number(p.quantity ?? 0),
        averagePrice: Number(p.averagePrice ?? 0),
        currentPrice: Number(p.currentPrice ?? p.averagePrice ?? 0),
        ppl: Number(p.ppl ?? 0),
        currency: String(p.currency || cashJson?.currency || "EUR").toUpperCase()
      };
    });

    const currency = String(cashJson?.currency || "EUR").toUpperCase();
    const free = Number(cashJson?.free ?? 0);
    const total = Number(cashJson?.total ?? free);
    const ppl = Number(cashJson?.ppl ?? positions.reduce((acc, item) => acc + (Number(item.ppl) || 0), 0));

    let ordersHistory = [];
    let dividendsHistory = [];
    let transactionsHistory = [];

    if (includeHistory) {
      const [ordersRes, divsRes, txRes] = await Promise.all([
        fetchPaginatedSection(baseUrl, `/api/v0/equity/history/orders?limit=${PAGE_LIMIT}`, headers),
        fetchPaginatedSection(baseUrl, `/api/v0/equity/history/dividends?limit=${PAGE_LIMIT}`, headers),
        fetchPaginatedSection(baseUrl, `/api/v0/equity/history/transactions?limit=${PAGE_LIMIT}`, headers)
      ]);

      ordersHistory = ordersRes.items.map((o) => {
        const fill = o?.fill || {};
        const orderObj = o?.order || o;
        const ticker = String(orderObj?.ticker || fill?.ticker || "").trim();
        return {
          id: o?.id ?? orderObj?.id ?? null,
          ticker,
          short: normalizeTickerShort(ticker),
          status: String(orderObj?.status || o?.status || ""),
          type: String(orderObj?.type || ""),
          quantity: Number(fill?.quantity ?? orderObj?.quantity ?? 0),
          fillPrice: Number(fill?.price ?? orderObj?.limitPrice ?? orderObj?.stopPrice ?? 0),
          fillCost: Number(fill?.walletImpact?.netValue ?? fill?.walletImpact?.currencyValue ?? 0),
          currency: String(fill?.walletImpact?.currency || currency),
          createdAt: orderObj?.createdAt || fill?.timestamp || null
        };
      });

      dividendsHistory = divsRes.items.map((d) => {
        const ticker = String(d?.ticker || "").trim();
        return {
          id: d?.reference || d?.id || null,
          ticker,
          short: normalizeTickerShort(ticker),
          amount: Number(d?.amount ?? 0),
          amountInEuro: d?.amountInEuro !== undefined && d?.amountInEuro !== null ? Number(d.amountInEuro) : null,
          grossAmountPerShare: d?.grossAmountPerShare !== undefined && d?.grossAmountPerShare !== null ? Number(d.grossAmountPerShare) : null,
          quantity: Number(d?.quantity ?? 0),
          currency: String(d?.currency || currency).toUpperCase(),
          paidOn: d?.paidOn || d?.dateTime || null,
          type: String(d?.type || "DIVIDEND")
        };
      });

      transactionsHistory = txRes.items.map((t) => ({
        id: t?.reference || t?.id || null,
        type: String(t?.type || "TRANSACTION").toUpperCase(),
        amount: Number(t?.amount ?? 0),
        currency: String(t?.currency || currency).toUpperCase(),
        dateTime: t?.dateTime || null
      }));
    }

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({
      connected: true,
      currency,
      cash: {
        free,
        total,
        ppl,
        invested: cashJson?.invested !== undefined ? Number(cashJson.invested) : null,
        blocked: cashJson?.blocked !== undefined ? Number(cashJson.blocked) : null,
        result: cashJson?.result !== undefined ? Number(cashJson.result) : null
      },
      positions,
      history: {
        orders: ordersHistory,
        dividends: dividendsHistory,
        transactions: transactionsHistory
      }
    });
  } catch (err) {
    return res.status(500).json({
      connected: false,
      error: err?.message || "Error conectando con Trading 212"
    });
  }
}
