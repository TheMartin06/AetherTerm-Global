const TOPICS_STORAGE_KEY = "aetherterm_user_topics_v1";
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash"];
const GEMINI_SESSION_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

let activeTopics = [];
let currentNewsList = [];
let currentGeminiCard = null;
let noGeminiKeyNotice = false;
let geminiErrorNotice = "";
let newsMode = "ACTIVE"; // "ACTIVE" | "ALL"
let selectedCardId = null;
let expandedIds = new Set();
let newsReqSeq = 0;
let inFlightNewsKey = "";
let fewActiveNewsNotice = false;
let currentNewsCoverage = {
  state: "not_requested",
  source: "Google News RSS · Yahoo Finance",
  recordCount: null,
  recordNoun: "noticia",
  recordNounPlural: "noticias",
  requestedPeriod: "Últimos 7 días",
  hasPreviousData: false,
  summary: "Las noticias todavía no se han consultado."
};
const NOISE_EXCLUSION_TERMS = [
  "Seasonal Returns Chart",
  "faustino oro",
  "campeonato argentino",
  "long beach poly",
  "campeonato estatal cif",
  "fútbol americano"
];

function isNoiseHeadline(title, description = "") {
  const hay = `${title} ${description}`;
  return NOISE_EXCLUSION_TERMS.some((term) => matchesWholeWord(hay, term));
}


function escapeRegex(str) {
  return String(str ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesWholeWord(haystack, needle) {
  const cleanNeedle = String(needle ?? "").trim();
  if (!cleanNeedle) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(cleanNeedle)}(?![\\p{L}\\p{N}])`, "iu");
  return re.test(String(haystack ?? ""));
}

function stripPictographics(str) {
  return String(str ?? "").replace(/\p{Extended_Pictographic}/gu, "").replace(/\s{2,}/g, " ").trim();
}

function truncateAtWordBoundary(str, maxLen = 22) {
  const clean = stripPictographics(str);
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen + 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > 4 ? sliced.slice(0, lastSpace) : clean.slice(0, maxLen);
  return `${cut.trim()}…`;
}

function parseHeadlineTimestamp(rawDate) {
  if (!rawDate) return null;
  const ms = Date.parse(String(rawDate));
  return Number.isFinite(ms) ? ms : null;
}


function decodeHtmlEntities(str) {
  let out = String(str ?? "");
  out = out
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ");
  out = out
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code) || 32))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16) || 32));
  for (let i = 0; i < 3; i++) {
    out = out
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'");
  }
  return out.replace(/\s+/g, " ").trim();
}

function escapeHtml(str) {
  return decodeHtmlEntities(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeUrl(url) {
  const raw = String(url ?? "").trim();
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return "#";
    return parsed.href;
  } catch {
    return "#";
  }
}

function loadTopicLists() {
  try {
    const saved = JSON.parse(localStorage.getItem(TOPICS_STORAGE_KEY) || "null");
    activeTopics = Array.isArray(saved) && saved.length ? saved : ["Oro", "Plata", "Indra", "IBEX 35"];
  } catch (e) {
    activeTopics = ["Oro", "Plata", "Indra", "IBEX 35"];
  }
}

function saveTopicLists() {
  try {
    localStorage.setItem(TOPICS_STORAGE_KEY, JSON.stringify(activeTopics));
  } catch (e) {}
}

// El token de aplicación heredado ya no se usa en el cliente.
// Elimina cualquier copia antigua que pudiera quedar en este navegador.
try {
  localStorage.removeItem("aetherterm_app_token_v1");
} catch (e) {}

function computeHeadlinesHash(scopeKey, articles) {
  const input = `${scopeKey}|${articles.map(a => `${a.title}::${a.date}`).join("||")}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `aether_gem_v3_${(hash >>> 0).toString(16)}`;
}

function readGeminiSessionCache(cacheKey) {
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !entry.ts || (Date.now() - entry.ts) > GEMINI_SESSION_CACHE_TTL_MS) {
      sessionStorage.removeItem(cacheKey);
      return null;
    }
    return entry.data || null;
  } catch (e) {
    return null;
  }
}

function writeGeminiSessionCache(cacheKey, data) {
  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
  } catch (e) {}
}

function getCurrentActiveTopicLabel() {
  const raw = window.appState?.activeNewsQuery || window.appState?.activeTitle || "Oro";
  return decodeHtmlEntities(String(raw).replace(/\(.*?\)/g, "").replace(/_[A-Z0-9]+$/i, "").trim()) || "Oro";
}

function getCurrentShortTicker() {
  const sym = String(window.appState?.activeSymbol || "");
  if (sym.includes(":")) return sym.split(":")[1].toUpperCase().slice(0, 8);
  return getCurrentActiveTopicLabel().toUpperCase().slice(0, 8);
}

function cleanTopicForSearch(label) {
  let out = String(label ?? "").trim();
  out = out.replace(/^(?:precio\s+(?:del|de\s+la))\s+/i, "");
  out = out.replace(/(?:\s+(?:bolsa|acciones|mercado|cotizaci[óo]n))+\s*$/i, "");
  return out.replace(/\s+/g, " ").trim();
}


function setNewsViewMode(mode) {
  newsMode = mode;
  renderNewsHeaderBar();
  fetchFreshNews();
}

function renderNewsHeaderBar() {
  const bar = document.getElementById("custom-topics-bar");
  if (!bar) return;

  const currentLabel = escapeHtml(getCurrentActiveTopicLabel());
  const isActiveMode = newsMode === "ACTIVE";

  bar.innerHTML = `
    <div class="flex items-center justify-between gap-1.5">
      <div class="flex items-center gap-1.5 min-w-0">
        <button type="button" data-news-view-mode="ACTIVE"
          class="px-2.5 py-1 rounded-lg text-[10px] font-bold transition truncate ${
            isActiveMode
              ? "bg-amber-500 text-stone-950 shadow"
              : "bg-term-bg text-slate-300 border border-term-border hover:text-white"
          }">
          ${currentLabel}
        </button>
        <button type="button" data-news-view-mode="ALL"
          class="px-2.5 py-1 rounded-lg text-[10px] font-bold transition shrink-0 ${
            !isActiveMode
              ? "bg-amber-500 text-stone-950 shadow"
              : "bg-term-bg text-slate-300 border border-term-border hover:text-white"
          }">
          Global
        </button>
      </div>
      <span class="text-[10px] font-mono text-slate-400 shrink-0">${isActiveMode ? "Sincronizado" : "Global"}</span>
    </div>`;
  bar.querySelectorAll("[data-news-view-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      setNewsViewMode(button.getAttribute("data-news-view-mode") || "ACTIVE");
    });
  });
}

window.focusRadarOnAsset = function(_topicTerm, _addToTabs = false) {
  newsMode = "ACTIVE";
  renderNewsHeaderBar();
  fetchFreshNews();
};

window.syncTopicsWithPortfolio = function(termsList) {
  if (!Array.isArray(termsList) || !termsList.length) return;
  for (const term of termsList.slice(0, 12)) {
    const clean = decodeHtmlEntities(term);
    if (clean && !activeTopics.some(t => t.toLowerCase() === clean.toLowerCase())) {
      activeTopics.push(clean);
    }
  }
  saveTopicLists();
};

function inferGeoAndAssetFallback(title, publisher = "") {
  const text = `${title} ${publisher}`.toLowerCase();

  let region = "Sin ubicación en el mapa";
  let lat = null;
  let lng = null;
  let hubKey = "LONDON";
  let asset = newsMode === "ACTIVE" ? getCurrentShortTicker() : "MERCADO";
  let tvSymbol = window.appState?.activeSymbol || "OANDA:XAUUSD";

  const reMalasia = /(?<![\p{L}\p{N}])(?:malasia|malaysia|kuala lumpur|penang|johor|sarawak|sabah|ringgit|myr|bursa malaysia)(?![\p{L}\p{N}])/iu;
  const reSingapur = /(?<![\p{L}\p{N}])(?:singapur|singapore|sgx)(?![\p{L}\p{N}])/iu;
  const reJapon = /(?<![\p{L}\p{N}])(?:japón|japon|japan|tokio|tokyo|nikkei|tocom|yen|jpy|boj)(?![\p{L}\p{N}])/iu;
  const reCorea = /(?<![\p{L}\p{N}])(?:corea|korea|seúl|seul|seoul|kospi)(?![\p{L}\p{N}])/iu;
  const reIndia = /(?<![\p{L}\p{N}])(?:india|mumbai|bombay|nueva delhi|new delhi|nifty|sensex|rupia)(?![\p{L}\p{N}])/iu;
  const reChina = /(?<![\p{L}\p{N}])(?:china|shanghái|shanghai|pekín|beijing|shenzhen|hong kong|yuan|cny|cnh)(?![\p{L}\p{N}])/iu;
  const reAsiaGeneral = /(?<![\p{L}\p{N}])(?:asia|asiático|asiatico|asian|apac|sudeste asiático|southeast asia)(?![\p{L}\p{N}])/iu;
  const rePortugal = /(?<![\p{L}\p{N}])(?:portugal|lisboa|caixa geral)(?![\p{L}\p{N}])/iu;
  const reFrancia = /(?<![\p{L}\p{N}])(?:bnp|paribas|cetelem|francia|parís|paris|cac)(?![\p{L}\p{N}])/iu;
  const reEspana = /(?<![\p{L}\p{N}])(?:spain|españa|espana|madrid|ibex|indra|bme|santander|bbva|caixabank|mapfre|bankinter|sabadell|sánchez|sanchez)(?![\p{L}\p{N}])/iu;
  const reEuropa = /(?<![\p{L}\p{N}])(?:europa|europe|bce|ecb|fráncfort|frankfurt|alemania|germany|eurozona|eurozone|bruselas|brussels|dax|xetra|stoxx)(?![\p{L}\p{N}])/iu;
  const reReinoUnido = /(?<![\p{L}\p{N}])(?:reino unido|londres|london|ftse|lbma|libra|lse)(?![\p{L}\p{N}])/iu;
  const reSuiza = /(?<![\p{L}\p{N}])(?:suiza|switzerland|zurich|zúrich|six)(?![\p{L}\p{N}])/iu;
  const reEEUU = /(?<![\p{L}\p{N}])(?:ee\.uu\.|estados unidos|united states|nueva york|new york|wall street|nasdaq|s&p|fed|comex)(?![\p{L}\p{N}])/iu;

  if (reMalasia.test(text)) {
    region = "[MY] Kuala Lumpur, Malasia";
    lat = 3.139;
    lng = 101.6869;
    hubKey = "SHANGHAI";
    if (newsMode === "ALL") asset = "ASIA";
  } else if (reSingapur.test(text)) {
    region = "[SG] Singapur";
    lat = 1.3521;
    lng = 103.8198;
    hubKey = "SHANGHAI";
    if (newsMode === "ALL") asset = "ASIA";
  } else if (reJapon.test(text)) {
    region = "[JP] Tokio, Japón";
    lat = 35.6762;
    lng = 139.6503;
    hubKey = "TOKYO";
    if (newsMode === "ALL") asset = "NIKKEI";
  } else if (reCorea.test(text)) {
    region = "[KR] Seúl, Corea del Sur";
    lat = 37.5665;
    lng = 126.978;
    hubKey = "TOKYO";
    if (newsMode === "ALL") asset = "ASIA";
  } else if (reIndia.test(text)) {
    region = "[IN] Mumbai, India";
    lat = 19.076;
    lng = 72.8777;
    hubKey = "SHANGHAI";
    if (newsMode === "ALL") asset = "INDIA";
  } else if (reChina.test(text)) {
    region = "[CN] Shanghái, China";
    lat = 31.23;
    lng = 121.47;
    hubKey = "SHANGHAI";
    if (newsMode === "ALL") asset = "ASIA";
  } else if (reAsiaGeneral.test(text)) {
    region = "[APAC] Asia-Pacífico";
    lat = 15.87;
    lng = 108.22;
    hubKey = "SHANGHAI";
    if (newsMode === "ALL") asset = "ASIA";
  } else if (rePortugal.test(text)) {
    region = "[PT] Lisboa / Europa";
    lat = 38.72;
    lng = -9.14;
    hubKey = "FRANKFURT";
    asset = "BANCA EU";
  } else if (reFrancia.test(text)) {
    region = "[FR] París, Eurozona";
    lat = 48.85;
    lng = 2.35;
    hubKey = "FRANKFURT";
    asset = "BANCA EU";
  } else if (reEspana.test(text)) {
    region = "[ES] Madrid, España";
    lat = 40.41;
    lng = -3.70;
    hubKey = "FRANKFURT";
    if (/(?<![\p{L}\p{N}])(?:ibex|spain|españa|espana|madrid|stock market)(?![\p{L}\p{N}])/iu.test(text)) {
      asset = "IBEX 35";
      tvSymbol = "BME:IBC";
    } else if (/(?<![\p{L}\p{N}])(?:mapfre)(?![\p{L}\p{N}])/iu.test(text)) {
      asset = "MAPFRE";
      tvSymbol = "BME:MAP";
    } else if (/(?<![\p{L}\p{N}])(?:caixabank)(?![\p{L}\p{N}])/iu.test(text)) {
      asset = "CABK";
      tvSymbol = "BME:CABK";
    } else if (/(?<![\p{L}\p{N}])(?:santander)(?![\p{L}\p{N}])/iu.test(text)) {
      asset = "SAN";
      tvSymbol = "BME:SAN";
    }
  } else if (reEuropa.test(text)) {
    region = "[DE] Fráncfort, Eurozona";
    lat = 50.11;
    lng = 8.68;
    hubKey = "FRANKFURT";
    if (newsMode === "ALL") asset = "EUROPA";
  } else if (reReinoUnido.test(text)) {
    region = "[GB] Londres, Reino Unido";
    lat = 51.51;
    lng = -0.12;
    hubKey = "LONDON";
    if (newsMode === "ALL") asset = "FTSE / UK";
  } else if (reSuiza.test(text)) {
    region = "[CH] Zúrich, Suiza";
    lat = 47.37;
    lng = 8.54;
    hubKey = "FRANKFURT";
  } else if (reEEUU.test(text)) {
    region = "[US] Nueva York / EE. UU.";
    lat = 40.71;
    lng = -74.0;
    hubKey = "NEWYORK";
  }

  if (/(?<![\p{L}\p{N}])(?:gold|oro|xau)(?![\p{L}\p{N}])/iu.test(text)) {
    asset = "ORO";
    tvSymbol = "OANDA:XAUUSD";
  } else if (/(?<![\p{L}\p{N}])(?:silver|plata|xag)(?![\p{L}\p{N}])/iu.test(text)) {
    asset = "PLATA";
    tvSymbol = "OANDA:XAGUSD";
  } else if (/(?<![\p{L}\p{N}])(?:oil|petróleo|petroleo|brent|chevron|exxon)(?![\p{L}\p{N}])/iu.test(text)) {
    asset = "ENERGÍA";
    tvSymbol = "TVC:UKOIL";
  } else if (/(?<![\p{L}\p{N}])(?:walmart|wmt)(?![\p{L}\p{N}])/iu.test(text)) {
    asset = "WMT";
    tvSymbol = "NYSE:WMT";
  }

  const isUp = /(?<![\p{L}\p{N}])(?:sube|dispara|repunta|alza|récord|record|impulsa|gana|contrato|rise|gain|surge|undervalued|growth)(?![\p{L}\p{N}])/iu.test(text);
  const isDown = /(?<![\p{L}\p{N}])(?:cae|desploma|baja|retrocede|pierde|downturn|fall|drop|slip|lowest)(?![\p{L}\p{N}])/iu.test(text);
  const direction = isUp ? "up" : isDown ? "down" : "neutral";
  const arrow = direction === "up" ? "↑" : direction === "down" ? "↓" : "↔";
  const impactLevel = /(?<![\p{L}\p{N}])(?:récord|record|dispara|desploma|fed|bce|ecb|crisis|guerra|arancel|bidding|million)(?![\p{L}\p{N}])/iu.test(text) ? "critical" : "high";

  return {
    region,
    lat,
    lng,
    hubKey,
    impactLevel,
    impacts: [{
      asset,
      direction,
      label: `${asset} ${arrow}`,
      tvSymbol
    }]
  };
}
const CLIENT_BUNDLE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          idx: { type: "INTEGER" },
          titleEs: { type: "STRING" },
          summaryEs: { type: "STRING" },
          region: { type: "STRING" },
          lat: { type: "NUMBER" },
          lng: { type: "NUMBER" },
          hubKey: { type: "STRING" },
          impactLevel: { type: "STRING" },
          asset: { type: "STRING" },
          direction: { type: "STRING" },
          impactLabel: { type: "STRING" },
          tvSymbol: { type: "STRING" }
        },
        required: ["idx", "titleEs", "summaryEs", "region", "hubKey", "impactLevel", "asset", "direction", "impactLabel"]
      }
    },
    situation: {
      type: "OBJECT",
      properties: {
        situationTitle: { type: "STRING" },
        situationSummary: { type: "STRING" },
        bias: { type: "STRING" },
        keyDrivers: {
          type: "ARRAY",
          items: { type: "STRING" }
        },
        region: { type: "STRING" },
        lat: { type: "NUMBER" },
        lng: { type: "NUMBER" },
        hubKey: { type: "STRING" },
        impactLevel: { type: "STRING" }
      },
      required: ["situationTitle", "situationSummary", "bias", "keyDrivers", "region", "hubKey", "impactLevel"]
    }
  },
  required: ["items", "situation"]
};

async function fetchSingleGeminiBundle({ topicLabel, sym, priceText, dateStr, articles }) {
  const headlinesText = articles.slice(0, 8).map(a => "- " + a.title + " (" + a.publisher + ")").join("\n");
  const payloadArticles = articles.map((a, idx) => ({
    idx,
    title: a.title,
    publisher: a.publisher,
    desc: a.rawDesc
  }));

  try {
    const serverRes = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        mode: "bundle",
        assetContext: topicLabel,
        symbolContext: sym,
        marketData: priceText,
        headlinesText,
        dateContext: dateStr,
        articles: payloadArticles
      })
    });

    let data = {};
    try {
      data = await serverRes.json();
    } catch (e) {
      data = {};
    }

    if (!serverRes.ok) {
      const errorText = typeof data?.error === "string" && data.error.trim()
        ? data.error.trim()
        : `Gemini no respondió correctamente (HTTP ${serverRes.status}).`;
      return { authorized: false, items: [], situation: null, error: errorText.slice(0, 480) };
    }

    return {
      authorized: true,
      items: Array.isArray(data.items) ? data.items : [],
      situation: data.situation || null,
      error: null
    };
  } catch (e) {
    const errorText = String(e?.message || "No se pudo contactar con el servidor de análisis.");
    return { authorized: false, items: [], situation: null, error: errorText.slice(0, 240) };
  }
}

function setNewsCoverageStatus(input = {}) {
  const hasPreviousData = typeof input.hasPreviousData === "boolean"
    ? input.hasPreviousData
    : currentNewsList.length > 0;
  const coverage = {
    ...currentNewsCoverage,
    ...input,
    source: input.source || currentNewsCoverage.source || "Google News RSS · Yahoo Finance",
    recordNoun: "noticia",
    recordNounPlural: "noticias",
    requestedPeriod: input.requestedPeriod || "Últimos 7 días",
    hasPreviousData
  };
  currentNewsCoverage = coverage;

  if (typeof window.renderDashboardDataStatus === "function") {
    return window.renderDashboardDataStatus("news-feed-coverage-status", coverage, true);
  }

  const element = document.getElementById("news-feed-coverage-status");
  if (element) {
    const labels = {
      not_configured: "Sin configurar",
      not_requested: "Pendiente",
      loading: "Cargando",
      ready: "Actualizado",
      empty: "Sin noticias",
      partial: "Parcial",
      needs_reconciliation: "Pendiente de conciliación",
      not_comparable: "No comparable",
      stale: "Datos antiguos",
      error: "Error"
    };
    element.textContent = (labels[coverage.state] || "Error") + ": " +
      String(coverage.summary || "Estado de noticias no disponible.");
    element.dataset.coverageStatus = coverage.state || "error";
    element.dataset.coverageHasPreviousData = hasPreviousData ? "true" : "false";
  }
  return coverage;
}

function combineNewsQueryResults(results = []) {
  const rows = Array.isArray(results) ? results.filter(Boolean) : [];
  const best = rows.slice().sort((a, b) => (b.items?.length || 0) - (a.items?.length || 0))[0] || {
    items: [],
    coverage: { state: "error", summary: "No se pudo consultar ninguna fuente de noticias." }
  };
  const failed = rows.some((row) => ["error", "partial"].includes(row.coverage?.state));
  const allFailed = rows.length > 0 && rows.every((row) => row.coverage?.state === "error");
  const items = Array.isArray(best.items) ? best.items : [];
  const state = items.length
    ? (failed ? "partial" : (best.coverage?.state || "ready"))
    : allFailed
      ? "error"
      : failed
        ? "partial"
        : (best.coverage?.state || "empty");
  const baseSummary = best.coverage?.summary || "Consulta de noticias completada.";
  return {
    items,
    coverage: {
      ...(best.coverage || {}),
      state,
      summary: rows.length > 1 && failed
        ? baseSummary + " Una de las ventanas de búsqueda falló; se conserva el mejor resultado disponible."
        : baseSummary,
      hasPreviousData: false
    }
  };
}

async function queryLocalApiNews(q, ticker = "", mode = "single") {
  const fetchWithWindow = async (whenWindow) => {
    try {
      const params = new URLSearchParams({ q, mode, when: whenWindow, _t: Date.now().toString() });
      if (ticker) params.set("ticker", ticker);
      const res = await fetch(`/api/news?${params.toString()}`, { cache: "no-store" });
      let data = {};
      try { data = await res.json(); }
      catch (error) {
        return {
          items: [],
          coverage: {
            state: "error",
            source: "API de noticias",
            requestedPeriod: whenWindow,
            retryable: true,
            summary: "El servidor devolvió una respuesta de noticias no válida."
          }
        };
      }
      if (!res.ok) {
        return {
          items: [],
          coverage: {
            ...(data.coverage || {}),
            state: "error",
            source: data.coverage?.source || "API de noticias",
            requestedPeriod: whenWindow,
            retryable: true,
            summary: String(data?.error || data.coverage?.summary || "No se pudo consultar el servicio de noticias.")
          }
        };
      }
      if (!Array.isArray(data.items)) {
        return {
          items: [],
          coverage: {
            state: "error",
            source: "API de noticias",
            requestedPeriod: whenWindow,
            retryable: true,
            summary: "La respuesta del servidor no contiene una lista de noticias válida."
          }
        };
      }
      return {
        items: data.items,
        coverage: data.coverage && typeof data.coverage === "object"
          ? data.coverage
          : {
              state: data.items.length ? "ready" : "empty",
              source: "API de noticias",
              recordCount: data.items.length,
              requestedPeriod: whenWindow,
              summary: data.items.length
                ? "Se han recibido titulares."
                : "La consulta ha terminado sin titulares."
            }
      };
    } catch (error) {
      return {
        items: [],
        coverage: {
          state: "error",
          source: "API de noticias",
          requestedPeriod: whenWindow,
          retryable: true,
          summary: String(error?.message || "Error de red al consultar noticias.").slice(0, 220)
        }
      };
    }
  };

  if (mode === "mix") {
    const items2d = await fetchWithWindow("2d");
    if (items2d.items.length >= 5 && items2d.coverage.state !== "error") return items2d;
    const items7d = await fetchWithWindow("7d");
    return combineNewsQueryResults([items2d, items7d]);
  }

  return fetchWithWindow("7d");
}

async function fetchFreshNews(options = {}) {
  const activeTopicLabel = getCurrentActiveTopicLabel();
  const activeYahoo = window.appState?.activeYahooTicker || "";
  const topicForAnalysis = newsMode === "ACTIVE" ? activeTopicLabel : "Mercados Globales (IBEX, Wall Street, Europa y Materias Primas)";
  const sym = newsMode === "ACTIVE" ? (window.appState?.activeSymbol || "") : "GLOBAL";
  const requestKey = `${newsMode}|${topicForAnalysis}|${sym}|${activeYahoo}`;
  if (!options?.force && inFlightNewsKey && inFlightNewsKey === requestKey) {
    return;
  }

  const myReq = ++newsReqSeq;
  inFlightNewsKey = requestKey;
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) {
    inFlightNewsKey = "";
    return;
  }

  renderNewsHeaderBar();
  const btnIcon = document.getElementById("ai-refresh-icon");
  if (btnIcon) btnIcon.classList.add("animate-spin");

  const seenNewsKeys = new Set();
  const priceText = newsMode === "ACTIVE" ? (document.getElementById("live-price-pill")?.textContent || "") : "Multi-mercado";
  const dateStr = new Date().toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
  const retainedCount = currentNewsList.length;
  const retainedUpdatedAt = currentNewsCoverage.updatedAt || currentNewsCoverage.coveredTo || null;

  setNewsCoverageStatus({
    state: "loading",
    source: "Google News RSS · Yahoo Finance",
    updatedAt: retainedUpdatedAt,
    recordCount: retainedCount || null,
    requestedPeriod: "Últimos 7 días",
    hasPreviousData: retainedCount > 0,
    isStale: Boolean(retainedUpdatedAt && Date.now() - Date.parse(retainedUpdatedAt) > 30 * 60 * 1000),
    summary: retainedCount
      ? "Actualizando titulares de " + topicForAnalysis + "; se conservan las " + retainedCount + " noticias de la última lectura."
      : "Consultando titulares y cobertura geográfica de " + topicForAnalysis + "."
  });

  if (!retainedCount && !currentGeminiCard) {
    feedEl.innerHTML = `<div class="p-3.5 text-xs font-mono text-amber-300 animate-pulse">Cargando titulares y contexto IA (${escapeHtml(topicForAnalysis)})...</div>`;
  }

  try {
    let newsResult;
    if (newsMode === "ACTIVE") {
      const symUpper = String(sym || "").toUpperCase();
      const cleanedTopic = cleanTopicForSearch(activeTopicLabel) || activeTopicLabel.trim();
      const labelLower = cleanedTopic.toLowerCase();
      const formattedTopic = /\s/.test(cleanedTopic) ? `"${cleanedTopic}"` : cleanedTopic;
      let queryWithFinance = formattedTopic;
      if (symUpper.includes("XAU") || labelLower === "oro" || labelLower.includes("precio del oro")) {
        queryWithFinance = "precio del oro";
      } else if (symUpper.includes("XAG") || labelLower === "plata" || labelLower.includes("precio de la plata")) {
        queryWithFinance = "precio de la plata";
      } else if (symUpper.includes("IBC") || symUpper.includes("NDX")) {
        queryWithFinance = activeTopicLabel;
      }
      newsResult = await queryLocalApiNews(queryWithFinance, activeYahoo, "single");
      if (myReq !== newsReqSeq) return;
    } else {
      newsResult = await queryLocalApiNews("mercados globales", "", "mix");
      if (myReq !== newsReqSeq) return;
    }

    const rawItems = Array.isArray(newsResult?.items) ? newsResult.items : [];
    const sourceCoverage = newsResult?.coverage && typeof newsResult.coverage === "object"
      ? newsResult.coverage
      : {
          state: rawItems.length ? "ready" : "error",
          summary: "No se recibió el estado de cobertura de las fuentes."
        };

    if (!rawItems.length && sourceCoverage.state === "error") {
      setNewsCoverageStatus({
        ...sourceCoverage,
        recordCount: retainedCount || null,
        hasPreviousData: retainedCount > 0,
        isStale: retainedCount > 0,
        summary: String(sourceCoverage.summary || "No se pudo consultar ninguna fuente de noticias.") +
          (retainedCount ? " Se conserva la última lectura válida." : " No hay una lectura anterior disponible.")
      });
      renderFilteredNews();
      if (typeof window.syncGlobeWithRealNews === "function") {
        const previousGlobeItems = currentGeminiCard ? [currentGeminiCard, ...currentNewsList] : currentNewsList;
        window.syncGlobeWithRealNews(previousGlobeItems);
      }
      return;
    }

    const candidates = [];
    for (const it of rawItems) {
      const title = decodeHtmlEntities(it.title || "");
      const publisher = decodeHtmlEntities(it.publisher || "Fuente financiera");
      const rawDesc = decodeHtmlEntities(it.description || "");
      const dedupeKey = title.toLowerCase().slice(0, 50);
      if (!title || seenNewsKeys.has(dedupeKey)) continue;
      seenNewsKeys.add(dedupeKey);

      const parsedMs = parseHeadlineTimestamp(it.pubDate);
      const formattedDate = it.pubDate
        ? (parsedMs === null ? it.pubDate.slice(0, 16) : new Date(parsedMs).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" }))
        : "Reciente";

      if (isNoiseHeadline(title, rawDesc)) continue;

      candidates.push({
        title,
        publisher,
        rawDesc,
        link: sanitizeUrl(it.link),
        date: formattedDate,
        tsMs: parsedMs
      });
    }

    fewActiveNewsNotice = false;
    let picked = candidates;
    if (newsMode === "ACTIVE") {
      fewActiveNewsNotice = candidates.length < 3;
    }

    picked = [...picked].sort((a, b) => {
      const aHas = typeof a.tsMs === "number" && Number.isFinite(a.tsMs);
      const bHas = typeof b.tsMs === "number" && Number.isFinite(b.tsMs);
      if (aHas && bHas) return b.tsMs - a.tsMs;
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      return 0;
    }).slice(0, 12);

    if (!picked.length) {
      currentNewsList = [];
      currentGeminiCard = null;
      const isPartial = sourceCoverage.state === "partial";
      setNewsCoverageStatus({
        ...sourceCoverage,
        state: isPartial ? "partial" : "empty",
        recordCount: 0,
        updatedAt: sourceCoverage.updatedAt || new Date().toISOString(),
        coveredTo: sourceCoverage.coveredTo || null,
        hasPreviousData: false,
        summary: isPartial
          ? "Las fuentes han respondido de forma parcial, pero no quedan titulares utilizables tras los filtros de calidad."
          : "Las fuentes han respondido; no hay titulares relevantes para este activo y periodo."
      });
      renderFilteredNews();
      if (typeof window.syncGlobeWithRealNews === "function") window.syncGlobeWithRealNews([]);
      return;
    }

    const geminiArticles = picked.slice(0, 8);
    const cacheScope = `${newsMode}|${topicForAnalysis}|${sym}`;
    const cacheKey = computeHeadlinesHash(cacheScope, geminiArticles);

    let bundle = readGeminiSessionCache(cacheKey);
    if (!bundle) {
      bundle = await fetchSingleGeminiBundle({
        topicLabel: topicForAnalysis,
        sym,
        priceText,
        dateStr,
        articles: geminiArticles
      });
      if (myReq !== newsReqSeq) return;
      if (bundle && bundle.authorized && (bundle.items?.length || bundle.situation?.situationSummary)) {
        writeGeminiSessionCache(cacheKey, bundle);
      }
    }

    const aiList = Array.isArray(bundle?.items) ? bundle.items : [];
    const sit = bundle?.situation || null;

    currentNewsList = picked.map((art, i) => {
      const m = aiList.find((x) => Number(x.idx) === i);
      const fallback = inferGeoAndAssetFallback(art.title, art.publisher);
      const titleEs = decodeHtmlEntities(m?.titleEs || art.title);

      let summaryEs = decodeHtmlEntities(m?.summaryEs || "");
      if (!summaryEs || summaryEs.toLowerCase() === titleEs.toLowerCase() || summaryEs.toLowerCase() === art.title.toLowerCase()) {
        summaryEs = art.rawDesc && art.rawDesc.toLowerCase() !== art.title.toLowerCase()
          ? art.rawDesc
          : `Fuente: ${art.publisher} (${art.date}). Abre el enlace para leer el artículo completo.`;
      }

      const fullText = decodeHtmlEntities(
        `Medio: ${art.publisher} · Fecha: ${art.date}\\n\\n${summaryEs}`
      );

      return {
        id: `real_${Date.now()}_${i}`,
        title: titleEs,
        summary: summaryEs,
        fullText,
        link: art.link,
        date: art.date,
        region: (m?.lat !== null && m?.lat !== undefined && Number.isFinite(Number(m?.lat)) && m?.lng !== null && m?.lng !== undefined && Number.isFinite(Number(m?.lng))) ? (m?.region || fallback.region) : (fallback.lat == null ? "Sin ubicación en el mapa" : (m?.region || fallback.region)),
        lat: (m?.lat !== null && m?.lat !== undefined && Number.isFinite(Number(m?.lat))) ? Number(m.lat) : fallback.lat,
        lng: (m?.lng !== null && m?.lng !== undefined && Number.isFinite(Number(m?.lng))) ? Number(m.lng) : fallback.lng,
        hubKey: m?.hubKey || fallback.hubKey,
        impactLevel: ["critical", "high", "medium"].includes(m?.impactLevel) ? m.impactLevel : fallback.impactLevel,
        impacts: m?.asset
          ? [{
              asset: m.asset,
              direction: m.direction || "neutral",
              label: m.impactLabel || m.asset,
              tvSymbol: m.tvSymbol || fallback.impacts[0].tvSymbol
            }]
          : fallback.impacts
      };
    });

    const validTimestamps = picked.map(p => p.tsMs).filter(t => typeof t === "number" && Number.isFinite(t));
    const newestTs = validTimestamps.length ? Math.max(...validTimestamps) : null;
    const newestDateLabel = newestTs !== null
      ? new Date(newestTs).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" })
      : (picked[0]?.date || dateStr);
    const isWithin48h = newestTs !== null && ((Date.now() - newestTs) <= (48 * 3600 * 1000));

    const rawBias = stripPictographics(decodeHtmlEntities(sit?.bias || ""));
    const hasInsufficientBias = !rawBias || /sin datos suficientes/i.test(rawBias);
    const hasRelevantHeadlines = currentNewsList.length > 0;

    if (bundle?.authorized) geminiErrorNotice = "";

    if (sit && sit.situationSummary && !hasInsufficientBias && hasRelevantHeadlines && isWithin48h) {
      noGeminiKeyNotice = false;
      geminiErrorNotice = "";
      const sumText = stripPictographics(decodeHtmlEntities(sit.situationSummary));
      const biasText = rawBias;
      const cleanDrivers = (Array.isArray(sit.keyDrivers) && sit.keyDrivers.length ? sit.keyDrivers.slice(0, 3) : [dateStr, sym])
        .map(d => stripPictographics(decodeHtmlEntities(d)))
        .filter(Boolean);
      const sourceMetaLine = `Basado en ${picked.length} titulares · el más reciente: ${newestDateLabel}`;
      currentGeminiCard = {
        id: `gemini_${Date.now()}`,
        isGeminiAnalysis: true,
        region: stripPictographics(decodeHtmlEntities(sit.region || `[GLB] ${sym} · ${dateStr}`)),
        lat: Number.isFinite(Number(sit.lat)) ? Number(sit.lat) : 40.41,
        lng: Number.isFinite(Number(sit.lng)) ? Number(sit.lng) : -3.70,
        hubKey: sit.hubKey || "FRANKFURT",
        impactLevel: ["critical", "high", "medium"].includes(sit.impactLevel) ? sit.impactLevel : "high",
        title: stripPictographics(decodeHtmlEntities(sit.situationTitle || `Lectura IA: ${topicForAnalysis} (${dateStr})`)),
        summary: sumText,
        sourceMetaLine,
        contextOnly: `Contexto: ${biasText}`,
        driversOnly: `Claves (${dateStr}): ${cleanDrivers.join(" · ")}`,
        bias: biasText,
        keyDrivers: cleanDrivers.slice(0, 3),
        impacts: [{
          asset: stripPictographics(topicForAnalysis.toUpperCase()).slice(0, 12),
          direction: "neutral",
          label: truncateAtWordBoundary(biasText, 22),
          tvSymbol: window.appState?.activeSymbol || "OANDA:XAUUSD"
        }]
      };
    } else if (!bundle?.authorized) {
      currentGeminiCard = null;
      noGeminiKeyNotice = true;
      geminiErrorNotice = formatUserFriendlyAiError(bundle?.error);
    } else {
      currentGeminiCard = null;
      noGeminiKeyNotice = false;
      geminiErrorNotice = "";
    }

    const combinedForGlobe = currentGeminiCard
      ? [currentGeminiCard, ...currentNewsList]
      : currentNewsList;

    const latestCoverageSummary = sourceCoverage.state === "partial"
      ? (sourceCoverage.summary || "Cobertura de noticias parcial.")
      : "Se han recibido titulares desde las fuentes consultadas.";
    setNewsCoverageStatus({
      ...sourceCoverage,
      state: sourceCoverage.state === "partial" ? "partial" : "ready",
      updatedAt: sourceCoverage.updatedAt || new Date().toISOString(),
      recordCount: currentNewsList.length,
      recordNoun: "noticia",
      recordNounPlural: "noticias",
      coveredTo: sourceCoverage.coveredTo || (newestTs ? new Date(newestTs).toISOString() : null),
      hasPreviousData: true,
      isStale: false,
      summary: currentNewsList.length + " noticias para " + topicForAnalysis + ". " + latestCoverageSummary
    });

    selectedCardId = currentNewsList[0]?.id || currentGeminiCard?.id || null;
    renderFilteredNews();

    if (typeof window.syncGlobeWithRealNews === "function") {
      window.syncGlobeWithRealNews(combinedForGlobe);
    }
  } catch (e) {
    if (myReq !== newsReqSeq) return;
    const message = String(e?.message || e || "Error al consultar noticias.").slice(0, 220);
    setNewsCoverageStatus({
      state: "error",
      source: "Google News RSS · Yahoo Finance",
      updatedAt: retainedUpdatedAt,
      recordCount: retainedCount || null,
      hasPreviousData: retainedCount > 0,
      isStale: retainedCount > 0,
      retryable: true,
      summary: message + (retainedCount ? " Se conserva la última lectura válida." : "")
    });
    renderFilteredNews();
  } finally {
    if (myReq === newsReqSeq) {
      inFlightNewsKey = "";
      if (btnIcon) btnIcon.classList.remove("animate-spin");
    }
  }
}

window.toggleExpandNews = function(itemId) {
  if (expandedIds.has(itemId)) {
    expandedIds.delete(itemId);
  } else {
    expandedIds.add(itemId);
  }
  selectedCardId = itemId;
  renderFilteredNews();
  if (typeof window.selectRealNewsItem === "function") {
    window.selectRealNewsItem(itemId, true, false);
  }
};

window.highlightNewsCard = function(newsId, scrollIntoView = false) {
  selectedCardId = newsId;
  renderFilteredNews();
  if (scrollIntoView) {
    const el = document.getElementById(`real-news-${newsId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
};

function formatUserFriendlyAiError(rawError) {
  const text = String(rawError || "");
  if (/429|quota|exceeded|rate.?limit/i.test(text)) {
    return "El servicio de análisis IA ha alcanzado temporalmente su límite de uso. Las noticias reales siguen disponibles.";
  }
  if (/503|demand|overloaded|unavailable/i.test(text)) {
    return "El servicio de análisis IA está temporalmente saturado. Inténtalo de nuevo en unos minutos.";
  }
  if (/401|403|api.?key|unauthorized/i.test(text)) {
    return "El análisis IA no está autorizado en este entorno.";
  }
  return "El análisis IA no está disponible en este momento. Se conservan las noticias reales.";
}

function renderGeminiCardHtml() {
  if (!currentGeminiCard) {
    if (noGeminiKeyNotice) {
      const detail = geminiErrorNotice
        ? `<span class="text-amber-300">${escapeHtml(geminiErrorNotice)}</span>`
        : "El servicio de análisis no ha respondido.";
      return `<div class="px-3 py-2 rounded-xl bg-term-card border border-term-border text-[11px] font-mono text-slate-400">IA no disponible: ${detail}</div>`;
    }
    return "";
  }
  const g = currentGeminiCard;
  if (!g.bias || /sin datos suficientes/i.test(g.bias)) return "";
  const isSel = g.id === selectedCardId;
  const isExpanded = expandedIds.has(g.id);
  const safeId = escapeHtml(g.id);
  const safeRegion = escapeHtml(stripPictographics(g.region));
  const safeTitle = escapeHtml(stripPictographics(g.title));
  const displaySummary = isExpanded
    ? stripPictographics(g.summary)
    : (g.summary.length > 155 ? `${stripPictographics(g.summary).slice(0, 152)}...` : stripPictographics(g.summary));
  const safeSummary = escapeHtml(displaySummary);
  const safeMetaLine = escapeHtml(stripPictographics(g.sourceMetaLine || ""));
  const safeContext = escapeHtml(stripPictographics(g.contextOnly || `Contexto: ${g.bias}`));
  const safeDrivers = escapeHtml(stripPictographics(g.driversOnly || ""));
  const driversHtml = (g.keyDrivers || [])
    .map(d => `<span class="px-1.5 py-0.5 rounded bg-term-bg border border-term-border text-[11px] font-mono text-amber-200">${escapeHtml(stripPictographics(d))}</span>`)
    .join("");

  const expandedBox = isExpanded
    ? `<div class="mt-2 p-2.5 rounded-lg bg-term-bg border border-amber-500/40 space-y-1.5 text-xs text-stone-100 leading-relaxed">
         <div class="text-[11px] font-mono font-bold text-amber-300 uppercase">Contexto y claves</div>
         <p class="text-xs text-stone-200 leading-relaxed">${safeContext}</p>
         <p class="text-xs text-stone-300 leading-relaxed">${safeDrivers}</p>
         <button type="button" data-toggle-expand-news="${safeId}" class="text-[11px] text-stone-400 hover:text-white">
           Cerrar análisis ▲
         </button>
       </div>`
    : "";

  const metaLineHtml = safeMetaLine
    ? `<p class="text-[11px] font-mono text-stone-400">${safeMetaLine}</p>`
    : "";

  return `
    <article id="real-news-${safeId}" data-gemini-news-id="${safeId}"
      class="p-3.5 rounded-lg border space-y-2 cursor-pointer transition bg-term-card ${
        isSel
          ? "border-amber-400 bg-term-elevated"
          : "border-amber-500/40 hover:bg-term-elevated/70"
      }">
      <div class="flex items-center justify-between gap-2">
        <span class="px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-term-elevated text-amber-300 border border-amber-500/40">Análisis IA</span>
        <span class="text-[11px] font-mono text-amber-300 truncate">${safeRegion}</span>
      </div>
      <h4 class="text-xs font-bold text-white leading-snug">${safeTitle}</h4>
      ${metaLineHtml}
      <p class="text-xs text-stone-200 leading-relaxed">${safeSummary}</p>
      ${expandedBox}
      <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-term-border">
        <div class="flex flex-wrap gap-1">${driversHtml}</div>
        <span class="text-[11px] font-mono text-amber-300 shrink-0">${isExpanded ? "▲ Ocultar" : "▼ Leer todo"}</span>
      </div>
    </article>`;
}

function renderFilteredNews() {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  const geminiHtml = renderGeminiCardHtml();

  const newsHtml = currentNewsList.map((it) => {
    const isSel = it.id === selectedCardId;
    const safeId = escapeHtml(it.id);
    const safeRegion = escapeHtml(stripPictographics(it.region));
    const safeDate = escapeHtml(stripPictographics(it.date));
    const safeTitle = escapeHtml(stripPictographics(it.title));
    const shortSummary = it.summary.length > 145 ? `${stripPictographics(it.summary).slice(0, 142)}...` : stripPictographics(it.summary);
    const safeSummary = escapeHtml(shortSummary);
    const safeLink = escapeHtml(sanitizeUrl(it.link));

    const imp = (it.impacts && it.impacts[0]) || { label: "Mercado", direction: "neutral" };
    const cleanImpLabel = truncateAtWordBoundary(imp.label, 24);
    const tagCls = imp.direction === "up"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : imp.direction === "down"
        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
        : "bg-slate-800 text-slate-300 border-slate-700";

    return `
      <article id="real-news-${safeId}" data-real-news-id="${safeId}"
        class="p-3.5 rounded-xl border space-y-2 cursor-pointer transition ${
          isSel
            ? "bg-term-elevated border-amber-400/75"
            : "bg-term-card hover:bg-term-elevated/60 border-term-border"
        }">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-mono text-amber-300 truncate">${safeRegion}</span>
          <span class="text-[11px] font-mono text-slate-400 shrink-0">${safeDate}</span>
        </div>
        <h4 class="text-xs font-bold text-white leading-snug">${safeTitle}</h4>
        <p class="text-xs text-slate-300 leading-relaxed">${safeSummary}</p>
        <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-term-border/70">
          <span class="px-1.5 py-0.5 rounded text-[11px] font-mono font-bold border ${tagCls}">${escapeHtml(cleanImpLabel)}</span>
          <a href="${safeLink}" target="_blank" rel="noopener noreferrer"
            class="text-[11px] font-semibold text-amber-400 hover:text-amber-300 underline">Enlace ↗</a>
        </div>
      </article>`;
  }).join("");

  const endNoticeHtml = (newsMode === "ACTIVE" && currentNewsList.length > 0 && (currentNewsList.length < 3 || fewActiveNewsNotice))
    ? `<div class="px-3 py-2.5 rounded-lg bg-term-card border border-term-border text-xs text-slate-400 text-center">No hay más noticias de este activo en los últimos 7 días</div>`
    : "";
  const emptyNoticeHtml = !currentGeminiCard && !currentNewsList.length
    ? `<div class="px-3 py-3 rounded-lg bg-term-card border border-term-border text-xs text-slate-400 text-center">${escapeHtml(currentNewsCoverage.summary || "Todavía no hay noticias disponibles.")}</div>`
    : "";

  feedEl.innerHTML = geminiHtml + newsHtml + endNoticeHtml + emptyNoticeHtml;

  feedEl.querySelectorAll("[data-gemini-news-id]").forEach((card) => {
    card.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("[data-toggle-expand-news]")) return;
      toggleExpandNews(card.getAttribute("data-gemini-news-id") || "");
    });
  });
  feedEl.querySelectorAll("[data-toggle-expand-news]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleExpandNews(button.getAttribute("data-toggle-expand-news") || "");
    });
  });
  feedEl.querySelectorAll("[data-real-news-id]").forEach((card) => {
    card.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest("a")) return;
      if (typeof window.selectRealNewsItem === "function") {
        window.selectRealNewsItem(card.getAttribute("data-real-news-id") || "", true, false);
      }
    });
  });
}

window.addEventListener("DOMContentLoaded", () => {
  loadTopicLists();
  renderNewsHeaderBar();
  fetchFreshNews();

  const aiBtn = document.getElementById("btn-ai-refresh");
  if (aiBtn) {
    aiBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      fetchFreshNews({ force: true });
    });
  }
});
