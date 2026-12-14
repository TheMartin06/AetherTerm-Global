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

const T212_SYMBOL_MAP = {
  "PEP_US_EQ": { tvSymbol: "NASDAQ:PEP", yahooTicker: "PEP", currency: "USD" },
  "BATSL_EQ": { tvSymbol: "LSE:BATS", yahooTicker: "BATS.L", currency: "GBX" },
  "LGENL_EQ": { tvSymbol: "LSE:LGEN", yahooTicker: "LGEN.L", currency: "GBX" },
  "CS1L_EQ": { tvSymbol: "LSE:CS1", yahooTicker: "CS1.L", currency: "GBX" },
  "SGLNL_EQ": { tvSymbol: "LSE:SGLN", yahooTicker: "SGLN.L", currency: "GBX" },
  "INRGL_EQ": { tvSymbol: "LSE:INRG", yahooTicker: "INRG.L", currency: "GBX" },
  "VUSAL_EQ": { tvSymbol: "LSE:VUSA", yahooTicker: "VUSA.L", currency: "GBX" },
  "RIOL_EQ": { tvSymbol: "LSE:RIO", yahooTicker: "RIO.L", currency: "GBX" },
  "EXV1DE_EQ": { tvSymbol: "XETR:EXV1", yahooTicker: "EXV1.DE", currency: "EUR" },
  "EXV1_EQ": { tvSymbol: "XETR:EXV1", yahooTicker: "EXV1.DE", currency: "EUR" },
  "MAPE_EQ": { tvSymbol: "BME:MAP", yahooTicker: "MAP.MC", currency: "EUR" },
  "IDRE_EQ": { tvSymbol: "BME:IDR", yahooTicker: "IDR.MC", currency: "EUR" },
  "SANE_EQ": { tvSymbol: "BME:SAN", yahooTicker: "SAN.MC", currency: "EUR" },
  "BBVAE_EQ": { tvSymbol: "BME:BBVA", yahooTicker: "BBVA.MC", currency: "EUR" },
  "CABKE_EQ": { tvSymbol: "BME:CABK", yahooTicker: "CABK.MC", currency: "EUR" },
  "BKTE_EQ": { tvSymbol: "BME:BKT", yahooTicker: "BKT.MC", currency: "EUR" },
  "SABE_EQ": { tvSymbol: "BME:SAB", yahooTicker: "SAB.MC", currency: "EUR" },
  "UNIE_EQ": { tvSymbol: "BME:UNI", yahooTicker: "UNI.MC", currency: "EUR" },
  "BCAT_US_EQ": { tvSymbol: "NYSE:BCAT", yahooTicker: "BCAT", currency: "USD" },
  "MAIN_US_EQ": { tvSymbol: "NYSE:MAIN", yahooTicker: "MAIN", currency: "USD" },
  "LTC_US_EQ": { tvSymbol: "NYSE:LTC", yahooTicker: "LTC", currency: "USD" },
  "EPR_US_EQ": { tvSymbol: "NYSE:EPR", yahooTicker: "EPR", currency: "USD" },
  "MO_US_EQ": { tvSymbol: "NYSE:MO", yahooTicker: "MO", currency: "USD" },
  "O_US_EQ": { tvSymbol: "NYSE:O", yahooTicker: "O", currency: "USD" },
  "STAG_US_EQ": { tvSymbol: "NYSE:STAG", yahooTicker: "STAG", currency: "USD" },
  "CNQ_US_EQ": { tvSymbol: "NYSE:CNQ", yahooTicker: "CNQ", currency: "USD" },
  "CVX_US_EQ": { tvSymbol: "NYSE:CVX", yahooTicker: "CVX", currency: "USD" },
  "T_US_EQ": { tvSymbol: "NYSE:T", yahooTicker: "T", currency: "USD" },
  "XOM_US_EQ": { tvSymbol: "NYSE:XOM", yahooTicker: "XOM", currency: "USD" },
  "TRMD_US_EQ": { tvSymbol: "NASDAQ:TRMD", yahooTicker: "TRMD", currency: "USD" }
};

function resolveT212Instrument(rawTicker, fallbackCurrency = "EUR") {
  const s = String(rawTicker || "").trim().toUpperCase();
  if (!s) {
    return { tvSymbol: "OANDA:XAUUSD", yahooTicker: "GC=F", currency: fallbackCurrency };
  }
  if (T212_SYMBOL_MAP[s]) {
    const m = T212_SYMBOL_MAP[s];
    return {
      tvSymbol: m.tvSymbol,
      yahooTicker: m.yahooTicker,
      currency: m.currency || fallbackCurrency
    };
  }
  if (s.includes(":")) {
    return { tvSymbol: s, yahooTicker: s.split(":")[1], currency: fallbackCurrency };
  }
  if (s.endsWith("_US_EQ")) {
    const sym = s.slice(0, -6).replace(/_/g, "-");
    return { tvSymbol: `NYSE:${sym}`, yahooTicker: sym, currency: "USD" };
  }
  if (s.endsWith("L_EQ")) {
    const sym = s.slice(0, -4).replace(/_/g, "-");
    return { tvSymbol: `LSE:${sym}`, yahooTicker: `${sym}.L`, currency: "GBX" };
  }
  if (s.endsWith("DE_EQ")) {
    const sym = s.slice(0, -5).replace(/_/g, "-");
    return { tvSymbol: `XETR:${sym}`, yahooTicker: `${sym}.DE`, currency: "EUR" };
  }
  if (s.endsWith("E_EQ")) {
    const sym = s.slice(0, -4).replace(/_/g, "-");
    return { tvSymbol: `BME:${sym}`, yahooTicker: `${sym}.MC`, currency: "EUR" };
  }
  const cleanRoot = normalizeTickerShort(s) || s;
  return { tvSymbol: cleanRoot, yahooTicker: cleanRoot, currency: fallbackCurrency };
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

    const accountCurrency = String(cashJson?.currency || "EUR").toUpperCase();
    const positions = rawPositions.map((p) => {
      const rawTicker = String(p.ticker || "").trim();
      const short = normalizeTickerShort(rawTicker) || rawTicker;
      const resolved = resolveT212Instrument(rawTicker, accountCurrency);
      const explicitCcy = String(p.currency || "").trim().toUpperCase();
      return {
        ticker: rawTicker,
        short,
        label: short,
        tvSymbol: resolved.tvSymbol,
        yahooTicker: resolved.yahooTicker,
        newsQuery: short,
        quantity: Number(p.quantity ?? 0),
        averagePrice: Number(p.averagePrice ?? 0),
        currentPrice: Number(p.currentPrice ?? p.averagePrice ?? 0),
        ppl: Number(p.ppl ?? 0),
        currency: explicitCcy || resolved.currency || accountCurrency
      };
    });

    const currency = String(cashJson?.currency || "EUR").toUpperCase();
    const free = Number(cashJson?.free ?? 0);
    const total = Number(cashJson?.total ?? free);
    const ppl = Number(cashJson?.ppl ?? positions.reduce((acc, item) => acc + (Number(item.ppl) || 0), 0));

    let pendingOrders = [];
    let ordersHistory = [];
    let dividendsHistory = [];
    let transactionsHistory = [];

    if (includeHistory) {
      const [activeOrdersRes, ordersRes, divsRes, txRes] = await Promise.all([
        fetch(`${baseUrl}/api/v0/equity/orders`, { headers, cache: "no-store" })
          .then(async (r) => (r.ok ? await r.json() : []))
          .catch(() => []),
        fetchPaginatedSection(baseUrl, `/api/v0/equity/history/orders?limit=${PAGE_LIMIT}`, headers),
        fetchPaginatedSection(baseUrl, `/api/v0/equity/history/dividends?limit=${PAGE_LIMIT}`, headers),
        fetchPaginatedSection(baseUrl, `/api/v0/equity/history/transactions?limit=${PAGE_LIMIT}`, headers)
      ]);

      const rawPending = Array.isArray(activeOrdersRes) ? activeOrdersRes : [];
      pendingOrders = rawPending.map((o) => {
        const ticker = String(o?.ticker || "").trim();
        return {
          id: o?.id ?? null,
          ticker,
          short: normalizeTickerShort(ticker),
          type: String(o?.type || "LIMIT"),
          status: String(o?.status || "NEW"),
          quantity: Number(o?.quantity ?? 0),
          filledQuantity: Number(o?.filledQuantity ?? 0),
          limitPrice: o?.limitPrice !== undefined && o?.limitPrice !== null ? Number(o.limitPrice) : null,
          stopPrice: o?.stopPrice !== undefined && o?.stopPrice !== null ? Number(o.stopPrice) : null,
          createdAt: o?.creationTime || o?.createdAt || null
        };
      });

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
      pendingOrders,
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
