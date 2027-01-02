/* AetherTerm GLOBAL v1.16 — Shared Contextual News Service (Phase C)
 * Reuses existing /api/news (Google News RSS + Yahoo Finance Search).
 * Zero fake headlines, zero extra external providers, zero financial math edits,
 * in-memory TTL cache (5 min) + in-flight deduplication + honest error/empty states.
 */
(function () {
  "use strict";

  const CACHE_TTL_MS = 5 * 60 * 1000;
  const cache = new Map();
  const inFlight = new Map();
  const lastValid = new Map();

  const SECTOR_DEFS = {
    banking: { label: "Banca europea", q: "banca europea acciones tipos interes" },
    insurance: { label: "Seguros y finanzas", q: "aseguradoras europeas seguros resultados bolsa" },
    energy: { label: "Energía y petróleo", q: "petroleo energia acciones Exxon Chevron" },
    reits: { label: "REITs e inmobiliario", q: "REIT real estate dividends interest rates" },
    consumer: { label: "Consumo defensivo", q: "consumer staples stocks PepsiCo tobacco" },
    telecom: { label: "Telecomunicaciones", q: "telecom stocks AT&T dividends market" },
    mining: { label: "Minería y materiales", q: "mining metals Rio Tinto iron ore copper" },
    shipping: { label: "Transporte marítimo", q: "tanker shipping stocks freight rates" },
    defense_tech: { label: "Defensa y tecnología", q: "defensa tecnologia europea Indra contratos bolsa" },
    etf_index: { label: "ETFs e índices", q: "S&P 500 FTSE 100 IBEX 35 ETF inflows" },
    gold: { label: "Oro y refugio", q: "precio del oro mercado spot XAU" },
    clean_energy: { label: "Energías limpias", q: "clean energy renewable stocks ETF" },
    general: { label: "Mercado bursátil", q: "bolsa mercados resultados empresas" }
  };

  const MARKET_DEFS = {
    es: { label: "España · IBEX 35", q: "IBEX 35 bolsa Espana" },
    eu: { label: "Europa · Euro Stoxx", q: "Euro Stoxx DAX bolsa Europa" },
    us: { label: "EE. UU. · S&P 500", q: "S&P 500 Nasdaq Wall Street" },
    uk: { label: "Reino Unido · FTSE 100", q: "FTSE 100 London Stock Exchange" }
  };

  const MACRO_DEFS = {
    ecb: { label: "BCE y Eurozona", q: "BCE tipos interes eurozona inflacion" },
    fed: { label: "Fed e inflación EE. UU.", q: "Federal Reserve interest rates inflation US" },
    boe: { label: "BoE y economía UK", q: "Bank of England interest rates UK inflation" },
    commodities: { label: "Oro y materias primas", q: "oro petroleo materias primas mercados" },
    fx: { label: "Divisas EUR/USD/GBP", q: "EUR USD GBP tipo de cambio divisas" }
  };

  // Classification derived strictly from public exchange/sector metadata (zero financial data).
  const ASSET_CLASSIFICATION = {
    BBVA: { sector: "banking", market: "es", macro: "ecb" },
    SAN: { sector: "banking", market: "es", macro: "ecb" },
    CABK: { sector: "banking", market: "es", macro: "ecb" },
    BKT: { sector: "banking", market: "es", macro: "ecb" },
    SAB: { sector: "banking", market: "es", macro: "ecb" },
    UNI: { sector: "banking", market: "es", macro: "ecb" },
    EXV1: { sector: "banking", market: "eu", macro: "ecb" },
    MAP: { sector: "insurance", market: "es", macro: "ecb" },
    LGEN: { sector: "insurance", market: "uk", macro: "boe" },
    IDR: { sector: "defense_tech", market: "es", macro: "ecb" },
    PEP: { sector: "consumer", market: "us", macro: "fed" },
    MO: { sector: "consumer", market: "us", macro: "fed" },
    BATS: { sector: "consumer", market: "uk", macro: "boe" },
    CVX: { sector: "energy", market: "us", macro: "commodities" },
    XOM: { sector: "energy", market: "us", macro: "commodities" },
    CNQ: { sector: "energy", market: "us", macro: "commodities" },
    O: { sector: "reits", market: "us", macro: "fed" },
    ADC: { sector: "reits", market: "us", macro: "fed" },
    LTC: { sector: "reits", market: "us", macro: "fed" },
    EPR: { sector: "reits", market: "us", macro: "fed" },
    STAG: { sector: "reits", market: "us", macro: "fed" },
    MAIN: { sector: "banking", market: "us", macro: "fed" },
    BCAT: { sector: "etf_index", market: "us", macro: "fed" },
    T: { sector: "telecom", market: "us", macro: "fed" },
    RIO: { sector: "mining", market: "uk", macro: "commodities" },
    TRMD: { sector: "shipping", market: "us", macro: "commodities" },
    VUSA: { sector: "etf_index", market: "uk", macro: "fed" },
    CS1: { sector: "etf_index", market: "uk", macro: "boe" },
    SGLN: { sector: "gold", market: "uk", macro: "commodities" },
    INRG: { sector: "clean_energy", market: "uk", macro: "ecb" }
  };

  const GLOBAL_SCOPES = [
    { id: "global", label: "Global" },
    { id: "portfolio", label: "Mi cartera" },
    { id: "markets", label: "Mercados" },
    { id: "sectors", label: "Sectores" },
    { id: "macro", label: "Macro" }
  ];

  function extractBaseTicker(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    const noPrefix = s.includes(":") ? s.split(":").pop() : s;
    return noPrefix
      .replace(/_(US_EQ|UK_EQ|DE_EQ|ES_EQ|NL_EQ|FR_EQ|CH_EQ|EQ|CFD)$/i, "")
      .replace(/([A-Z0-9]{1,6})[a-z]$/, "$1")
      .toUpperCase();
  }

  function sanitizeHttpUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || "").trim());
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return "#";
      return parsed.href;
    } catch {
      return "#";
    }
  }

  function inferMarketFromTvSymbol(tvSymbol) {
    const s = String(tvSymbol || "").toUpperCase();
    if (s.startsWith("BME:")) return { market: "es", macro: "ecb" };
    if (s.startsWith("LSE:")) return { market: "uk", macro: "boe" };
    if (s.startsWith("XETR:") || s.startsWith("EPA:") || s.startsWith("AMS:")) return { market: "eu", macro: "ecb" };
    return { market: "us", macro: "fed" };
  }

  function getAssetNewsContexts(asset) {
    const base = extractBaseTicker(asset?.ticker || asset?.rawTicker || "");
    const known = ASSET_CLASSIFICATION[base];
    const inferred = inferMarketFromTvSymbol(asset?.tvSymbol);
    const sectorKey = known?.sector || "general";
    const marketKey = known?.market || inferred.market;
    const macroKey = known?.macro || inferred.macro;
    const companyQuery = String(asset?.newsQuery || asset?.name || base || "bolsa").trim();
    const companyTicker = String(asset?.yahooTicker || base || "").trim();

    return {
      company: {
        scope: "company",
        scopeLabel: "Empresa",
        label: base || companyQuery,
        query: companyQuery,
        ticker: companyTicker,
        mode: "single",
        when: "7d"
      },
      sector: {
        scope: "sector",
        scopeLabel: "Sector",
        label: SECTOR_DEFS[sectorKey].label,
        query: SECTOR_DEFS[sectorKey].q,
        ticker: "",
        mode: "single",
        when: "7d"
      },
      market: {
        scope: "market",
        scopeLabel: "Mercado",
        label: MARKET_DEFS[marketKey].label,
        query: MARKET_DEFS[marketKey].q,
        ticker: "",
        mode: "single",
        when: "7d"
      },
      macro: {
        scope: "macro",
        scopeLabel: "Macro",
        label: MACRO_DEFS[macroKey].label,
        query: MACRO_DEFS[macroKey].q,
        ticker: "",
        mode: "single",
        when: "7d"
      }
    };
  }

  function buildCacheKey(req) {
    const mode = req.mode === "mix" ? "mix" : "single";
    const when = req.when === "2d" ? "2d" : "7d";
    const q = String(req.query || "").trim().toLowerCase();
    const tk = String(req.ticker || "").trim().toUpperCase();
    return `${req.scope || "global"}|${mode}|${when}|${q}|${tk}`;
  }

  function normalizeUserHttpError(status) {
    if (status === 401 || status === 403) return "Sesión no autorizada para consultar noticias. Vuelve a iniciar sesión.";
    if (status === 429) return "Se ha alcanzado temporalmente el límite de consultas de noticias. Espera unos segundos.";
    if (status >= 500) return "El servicio de noticias no está disponible temporalmente (error del servidor).";
    return `No se pudo completar la consulta de noticias (HTTP ${status}).`;
  }

  function decodeCommonEntities(str) {
    let out = String(str || "");
    for (let i = 0; i < 2; i++) {
      out = out
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&nbsp;/gi, " ")
        .replace(/&#(\d+);/g, (_, n) => {
          const code = Number(n);
          return Number.isFinite(code) && code >= 32 && code < 65535 ? String.fromCharCode(code) : " ";
        });
    }
    return out;
  }

  function stripHtmlAndNormalizeText(raw) {
    if (!raw) return "";
    const decoded = decodeCommonEntities(raw);
    return decoded
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function dedupeItems(items) {
    const seen = new Set();
    const out = [];
    for (const raw of (Array.isArray(items) ? items : [])) {
      const title = stripHtmlAndNormalizeText(raw?.title || "");
      if (!title) continue;
      const key = title.toLowerCase().slice(0, 60);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        title,
        publisher: stripHtmlAndNormalizeText(raw?.publisher || raw?.source || "Fuente") || "Fuente",
        link: sanitizeHttpUrl(raw?.link || raw?.url),
        pubDate: String(raw?.pubDate || raw?.publishedAt || "").trim(),
        description: stripHtmlAndNormalizeText(raw?.description || raw?.summary || "")
      });
    }
    return out;
  }

  async function fetchScopedNews(req, options = {}) {
    const force = Boolean(options.force);
    const key = buildCacheKey(req);
    const now = Date.now();

    if (!force && cache.has(key)) {
      const entry = cache.get(key);
      if ((now - entry.ts) < CACHE_TTL_MS) {
        return { ...entry.payload, fromCache: true };
      }
    }

    if (inFlight.has(key)) {
      return inFlight.get(key);
    }

    const params = new URLSearchParams({
      q: String(req.query || "mercados globales").slice(0, 120),
      mode: req.mode === "mix" ? "mix" : "single",
      when: req.when === "2d" ? "2d" : "7d"
    });
    if (req.ticker && req.mode !== "mix") {
      params.set("ticker", String(req.ticker).slice(0, 80));
    }

    const promise = (async () => {
      try {
        const res = await fetch(`/api/news?${params.toString()}`, { cache: "no-store" });
        if (!res.ok) {
          const retained = lastValid.get(key) || [];
          return {
            key,
            scope: req.scope || "global",
            scopeLabel: req.scopeLabel || "Global",
            label: req.label || "",
            state: "error",
            errorKind: res.status === 429 ? "rate_limit" : (res.status >= 500 ? "server" : "http"),
            message: normalizeUserHttpError(res.status),
            items: retained,
            retained: retained.length > 0,
            providers: "",
            updatedAt: new Date().toISOString()
          };
        }
        const json = await res.json();
        const items = dedupeItems(json?.items);
        const covState = String(json?.coverage?.state || "").toLowerCase();
        const providers = String(json?.coverage?.source || "Google News RSS · Yahoo Finance");
        const state = covState === "error"
          ? "error"
          : (covState === "partial"
            ? (items.length ? "partial" : "error")
            : (items.length ? "ready" : "empty"));

        const message = state === "ready"
          ? ""
          : state === "partial"
            ? "Solo algunas fuentes de noticias respondieron. La cobertura puede estar incompleta."
            : state === "empty"
              ? `No se encontraron titulares para «${req.label || req.query}» en la ventana temporal consultada.`
              : "Las fuentes consultadas no devolvieron resultados válidos en este momento.";

        const retained = state === "error" ? (lastValid.get(key) || []) : items;
        const payload = {
          key,
          scope: req.scope || "global",
          scopeLabel: req.scopeLabel || "Global",
          label: req.label || "",
          state,
          errorKind: state === "error" ? "provider" : null,
          message,
          items: retained,
          retained: state === "error" && retained.length > 0,
          providers,
          updatedAt: String(json?.coverage?.updatedAt || new Date().toISOString()),
          fromCache: false
        };

        if (state === "ready" || state === "partial" || state === "empty") {
          cache.set(key, { ts: Date.now(), payload });
          if (items.length > 0) lastValid.set(key, items);
        }
        return payload;
      } catch {
        const retained = lastValid.get(key) || [];
        return {
          key,
          scope: req.scope || "global",
          scopeLabel: req.scopeLabel || "Global",
          label: req.label || "",
          state: "error",
          errorKind: "network",
          message: "No se pudo conectar con el servicio de noticias. Comprueba tu conexión e inténtalo de nuevo.",
          items: retained,
          retained: retained.length > 0,
          providers: "",
          updatedAt: new Date().toISOString()
        };
      } finally {
        inFlight.delete(key);
      }
    })();

    inFlight.set(key, promise);
    return promise;
  }

  const GEO_HUBS = {
    es: { region: "Madrid · España", lat: 40.4168, lng: -3.7038, hubKey: "FRANKFURT" },
    eu: { region: "Fráncfort · Eurozona", lat: 50.1109, lng: 8.6821, hubKey: "FRANKFURT" },
    uk: { region: "Londres · Reino Unido", lat: 51.5074, lng: -0.1278, hubKey: "LONDON" },
    us: { region: "Nueva York · EE. UU.", lat: 40.7128, lng: -74.006, hubKey: "NEWYORK" },
    jp: { region: "Tokio · Japón", lat: 35.6762, lng: 139.6503, hubKey: "TOKYO" },
    cn: { region: "Shanghái · Asia", lat: 31.2304, lng: 121.4737, hubKey: "SHANGHAI" },
    ch: { region: "Zúrich · Suiza", lat: 47.3769, lng: 8.5417, hubKey: "FRANKFURT" }
  };

  function matchGeoText(text) {
    if (/(españa|espana|madrid|ibex|bme)/i.test(text)) return { ...GEO_HUBS.es, impactLevel: "high" };
    if (/(londres|london|ftse|reino unido|bank of england|\bboe\b|lse|\buk\b)/i.test(text)) return { ...GEO_HUBS.uk, impactLevel: "high" };
    if (/(tokio|tokyo|nikkei|jap[oó]n|\bboj\b)/i.test(text)) return { ...GEO_HUBS.jp, impactLevel: "medium" };
    if (/(china|shangh[aá]i|hong kong|asia|apac)/i.test(text)) return { ...GEO_HUBS.cn, impactLevel: "medium" };
    if (/(suiza|z[uú]rich|zurich)/i.test(text)) return { ...GEO_HUBS.ch, impactLevel: "medium" };
    if (/(wall street|nasdaq|s&p|federal reserve|\bfed\b|ee\.\s*uu\.|estados unidos|nyse|nueva york)/i.test(text)) return { ...GEO_HUBS.us, impactLevel: "high" };
    if (/(europa|eurozona|\bbce\b|\becb\b|fr[aá]ncfort|frankfurt|dax|stoxx|xetra)/i.test(text)) return { ...GEO_HUBS.eu, impactLevel: "high" };
    return null;
  }

  function inferGlobePointForNews(item, req = {}) {
    const headlineGeo = matchGeoText(`${item?.title || ""} ${item?.publisher || ""}`);
    if (headlineGeo) return headlineGeo;
    if (req?.scope === "markets" && req?.subKey && GEO_HUBS[req.subKey]) return { ...GEO_HUBS[req.subKey], impactLevel: "high" };
    if (req?.scope === "macro") {
      if (req?.subKey === "ecb") return { ...GEO_HUBS.eu, impactLevel: "high" };
      if (req?.subKey === "boe") return { ...GEO_HUBS.uk, impactLevel: "high" };
      if (req?.subKey === "fed") return { ...GEO_HUBS.us, impactLevel: "high" };
    }
    const reqGeo = matchGeoText(`${req?.label || ""} ${req?.query || ""}`);
    if (reqGeo) return reqGeo;
    return { ...GEO_HUBS.us, impactLevel: "medium" };
  }

  function toGlobeNewsItems(result, req = {}) {
    const items = Array.isArray(result?.items) ? result.items : [];
    const label = String(req?.label || result?.scopeLabel || "MERCADO").slice(0, 14).toUpperCase();
    return items.slice(0, 8).map((n, idx) => {
      const geo = inferGlobePointForNews(n, req);
      const cleanTitle = stripHtmlAndNormalizeText(n.title || "");
      const cleanPub = stripHtmlAndNormalizeText(n.publisher || "Fuente") || "Fuente";
      const cleanDesc = stripHtmlAndNormalizeText(n.description || n.summary || "");
      const fallbackSummary = `${cleanPub} · ${result?.scopeLabel || "Global"}`;
      const summary = cleanDesc && cleanDesc.toLowerCase() !== cleanTitle.toLowerCase()
        ? cleanDesc.slice(0, 280)
        : fallbackSummary;
      return {
        id: `ctx_news_${idx}_${Date.now()}`,
        title: cleanTitle,
        summary,
        source: cleanPub,
        link: sanitizeHttpUrl(n.link),
        date: n.pubDate ? String(n.pubDate).slice(0, 10) : "",
        region: geo.region,
        lat: geo.lat + ((idx % 3) - 1) * 0.4,
        lng: geo.lng + ((idx % 2) === 0 ? 0.35 : -0.35),
        hubKey: geo.hubKey,
        impactLevel: geo.impactLevel,
        impacts: [{ asset: label, direction: "neutral", label: result?.scopeLabel || "Global", tvSymbol: req?.tvSymbol || "OANDA:XAUUSD" }]
      };
    });
  }

  function clearCacheForTests() {
    cache.clear();
    inFlight.clear();
    lastValid.clear();
  }

  window.AetherNewsService = {
    GLOBAL_SCOPES,
    SECTOR_DEFS,
    MARKET_DEFS,
    MACRO_DEFS,
    getAssetNewsContexts,
    fetchScopedNews,
    inferGlobePointForNews,
    toGlobeNewsItems,
    stripHtmlAndNormalizeText,
    extractBaseTicker,
    sanitizeHttpUrl,
    clearCacheForTests
  };
})();
