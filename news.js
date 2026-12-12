const TOPICS_STORAGE_KEY = "aetherterm_user_topics_v1";

let activeTopics = [];
let currentNewsList = [];
let currentGeminiCard = null;
let newsMode = "ACTIVE"; // "ACTIVE" | "ALL"
let selectedCardId = null;
let expandedIds = new Set();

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
  if (/^https?:\/\//i.test(raw)) return raw;
  return "#";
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

function getGeminiKeySafe() {
  try {
    return (localStorage.getItem("aetherterm_gemini_api_key_v1") || "").trim();
  } catch (e) {
    return "";
  }
}

function getSavedAppTokenSafe() {
  try {
    return (localStorage.getItem("aetherterm_app_token_v1") || "").trim();
  } catch (e) {
    return "";
  }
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
        <button type="button" onclick="setNewsViewMode('ACTIVE')"
          class="px-2.5 py-1 rounded-lg text-[10px] font-bold transition truncate ${
            isActiveMode
              ? "bg-cyan-500 text-slate-950 shadow"
              : "bg-term-bg text-slate-300 border border-term-border hover:text-white"
          }">
          🎯 Activo: ${currentLabel}
        </button>
        <button type="button" onclick="setNewsViewMode('ALL')"
          class="px-2.5 py-1 rounded-lg text-[10px] font-bold transition shrink-0 ${
            !isActiveMode
              ? "bg-cyan-500 text-slate-950 shadow"
              : "bg-term-bg text-slate-300 border border-term-border hover:text-white"
          }">
          Todas (Mezcla)
        </button>
      </div>
      <span class="text-[10px] font-mono text-slate-400 shrink-0">${isActiveMode ? "Sincronizado" : "Global"}</span>
    </div>`;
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

  let region = "🇺🇸 Nueva York / EE. UU.";
  let lat = 40.71;
  let lng = -74.0;
  let hubKey = "NEWYORK";
  let asset = newsMode === "ACTIVE" ? getCurrentShortTicker() : "MERCADO";
  let tvSymbol = window.appState?.activeSymbol || "OANDA:XAUUSD";

  if (/(china|shangh|pek|beijing|asia|yuan)/.test(text)) {
    region = "🇨🇳 Shanghái, China";
    lat = 31.23;
    lng = 121.47;
    hubKey = "SHANGHAI";
    if (newsMode === "ALL") asset = "ASIA";
  } else if (/(portugal|lisboa|caixa geral)/.test(text)) {
    region = "🇵🇹 Lisboa / Europa";
    lat = 38.72;
    lng = -9.14;
    hubKey = "FRANKFURT";
    asset = "BANCA EU";
  } else if (/(bnp|paribas|cetelem|francia|parís|paris|cac)/.test(text)) {
    region = "🇫🇷 París, Eurozona";
    lat = 48.85;
    lng = 2.35;
    hubKey = "FRANKFURT";
    asset = "BANCA EU";
  } else if (/(spain|espa|madrid|ibex|indra|bme|santander|bbva|caixabank|mapfre|bankinter|sabadell|sanchez)/.test(text)) {
    region = "🇪🇸 Madrid, España";
    lat = 40.41;
    lng = -3.70;
    hubKey = "FRANKFURT";
    if (/(ibex|spain|espa|madrid|stock market)/.test(text)) {
      asset = "IBEX 35";
      tvSymbol = "BME:IBC";
    } else if (/(mapfre)/.test(text)) {
      asset = "MAPFRE";
      tvSymbol = "BME:MAP";
    } else if (/(caixabank)/.test(text)) {
      asset = "CABK";
      tvSymbol = "BME:CABK";
    } else if (/(santander)/.test(text)) {
      asset = "SAN";
      tvSymbol = "BME:SAN";
    }
  } else if (/(europa|bce|ecb|fráncfort|alemania|eurozona|bruselas|dax|xetra|stoxx)/.test(text)) {
    region = "🇩🇪 Fráncfort, Eurozona";
    lat = 50.11;
    lng = 8.68;
    hubKey = "FRANKFURT";
    if (newsMode === "ALL") asset = "EUROPA";
  } else if (/(londres|london|reino unido|uk|lbma|libra|lse|ftse)/.test(text)) {
    region = "🇬🇧 Londres, Reino Unido";
    lat = 51.51;
    lng = -0.12;
    hubKey = "LONDON";
    if (newsMode === "ALL") asset = "FTSE / UK";
  } else if (/(suiza|zurich|zúrich|six)/.test(text)) {
    region = "🇨🇭 Zúrich, Suiza";
    lat = 47.37;
    lng = 8.54;
    hubKey = "FRANKFURT";
  }

  if (/(gold|oro|xau)/.test(text)) {
    asset = "ORO";
    tvSymbol = "OANDA:XAUUSD";
  } else if (/(silver|plata|xag)/.test(text)) {
    asset = "PLATA";
    tvSymbol = "OANDA:XAGUSD";
  } else if (/(oil|petr|brent|chevron|exxon)/.test(text)) {
    asset = "ENERGÍA";
    tvSymbol = "TVC:UKOIL";
  } else if (/(walmart|wmt)/.test(text)) {
    asset = "WMT";
    tvSymbol = "NYSE:WMT";
  }

  const isUp = /(sube|dispara|repunta|alza|récord|impulsa|gana|contrato|rise|gain|surge|undervalued|growth)/.test(text);
  const isDown = /(cae|desploma|baja|retrocede|pierde|downturn|fall|drop|slip|lowest)/.test(text);
  const direction = isUp ? "up" : isDown ? "down" : "neutral";
  const arrow = direction === "up" ? "↑" : direction === "down" ? "↓" : "↔";
  const impactLevel = /(récord|dispara|desploma|fed|bce|ecb|crisis|guerra|arancel|bidding|million)/.test(text) ? "critical" : "high";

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

async function enrichNewsWithAI(articles) {
  if (!articles.length) return null;

  const key = getGeminiKeySafe();
  const appToken = getSavedAppTokenSafe();
  const payloadArticles = articles.map((a, idx) => ({
    idx,
    title: a.title,
    publisher: a.publisher,
    desc: a.rawDesc
  }));

  try {
    const headers = { "Content-Type": "application/json" };
    if (appToken) headers["x-app-token"] = appToken;

    const serverRes = await fetch("/api/analyze", {
      method: "POST",
      headers,
      body: JSON.stringify({
        mode: "news",
        apiKey: key,
        dateContext: new Date().toLocaleDateString("es-ES"),
        articles: payloadArticles
      })
    });
    if (serverRes.ok) {
      const data = await serverRes.json();
      if (Array.isArray(data.items) && data.items.length) return data.items;
    }
  } catch (e) {}

  if (!key) return null;

  const prompt = `Traduce al español y resume en 2 frases claras (sin repetir el titular) estas noticias financieras (${new Date().toLocaleDateString("es-ES")}). Devuelve JSON array con:
idx, titleEs, summaryEs, region (bandera + ciudad/país real de la noticia), lat, lng, hubKey, impactLevel, asset (máx 10 chars), direction, impactLabel, tvSymbol.
Noticias: ${JSON.stringify(payloadArticles)}`;

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

async function buildGeminiAnalysisCard(topicLabel, articles = []) {
  const cleanTopic = decodeHtmlEntities(topicLabel || "Mercados globales");
  const sym = newsMode === "ACTIVE" ? (window.appState?.activeSymbol || "") : "GLOBAL";
  const priceText = newsMode === "ACTIVE" ? (document.getElementById("live-price-pill")?.textContent || "") : "Multi-mercado";
  const dateStr = new Date().toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
  const headlinesText = articles.slice(0, 5).map(a => `- ${a.title} (${a.publisher})`).join("\n");
  const key = getGeminiKeySafe();
  const appToken = getSavedAppTokenSafe();

  const fallbackSummary = articles.length
    ? `Pulso de ${cleanTopic} (${sym}) a ${dateStr} (${priceText}): se han recopilado ${articles.length} titulares financieros activos. Evalúa la dirección del precio respecto a su media reciente y ajusta el tamaño de posición al 1,5 % de riesgo.`
    : `Pulso de ${cleanTopic} (${sym}) a ${dateStr} (${priceText}): seguimiento centrado en el comportamiento técnico del precio, la evolución de su sector y la divisa de referencia.`;

  const dynamicFallback = {
    id: `gemini_${Date.now()}`,
    isGeminiAnalysis: true,
    region: `🌍 ${sym} · ${dateStr}`,
    lat: 40.41,
    lng: -3.70,
    hubKey: "FRANKFURT",
    impactLevel: "high",
    title: `Lectura IA: ${cleanTopic} (${dateStr})`,
    summary: fallbackSummary,
    fullText: `${fallbackSummary}${headlinesText ? `\n\nTitulares en seguimiento:\n${headlinesText}` : ""}`,
    bias: "Análisis IA",
    keyDrivers: [dateStr, sym, "Riesgo 1,5 %"],
    impacts: [{
      asset: cleanTopic.toUpperCase().slice(0, 10),
      direction: "neutral",
      label: "Análisis Gemini",
      tvSymbol: window.appState?.activeSymbol || "OANDA:XAUUSD"
    }]
  };

  try {
    const headers = { "Content-Type": "application/json" };
    if (appToken) headers["x-app-token"] = appToken;

    const serverRes = await fetch("/api/analyze", {
      method: "POST",
      headers,
      body: JSON.stringify({
        mode: "situation",
        apiKey: key,
        assetContext: cleanTopic,
        symbolContext: sym,
        marketData: priceText,
        headlinesText,
        dateContext: dateStr
      })
    });
    if (serverRes.ok) {
      const sData = await serverRes.json();
      if (sData?.situation?.situationSummary) {
        const s = sData.situation;
        const sumText = decodeHtmlEntities(s.situationSummary);
        return {
          ...dynamicFallback,
          region: s.region || dynamicFallback.region,
          lat: Number.isFinite(Number(s.lat)) ? Number(s.lat) : dynamicFallback.lat,
          lng: Number.isFinite(Number(s.lng)) ? Number(s.lng) : dynamicFallback.lng,
          hubKey: s.hubKey || dynamicFallback.hubKey,
          impactLevel: ["critical", "high", "medium"].includes(s.impactLevel) ? s.impactLevel : "high",
          title: decodeHtmlEntities(s.situationTitle || dynamicFallback.title),
          summary: sumText,
          fullText: `${sumText}\n\nFactores clave (${dateStr}): ${(Array.isArray(s.keyDrivers) ? s.keyDrivers : []).join(" · ")}`,
          bias: s.bias || "Análisis Gemini",
          keyDrivers: Array.isArray(s.keyDrivers) && s.keyDrivers.length ? s.keyDrivers.slice(0, 3) : dynamicFallback.keyDrivers
        };
      }
    }
  } catch (e) {}

  if (!key) return dynamicFallback;

  try {
    const prompt = `Hoy es ${dateStr}. Analiza "${cleanTopic}" (${sym}, cotización: ${priceText}).
${headlinesText ? `Titulares reales hoy:\n${headlinesText}` : "Sin titulares directos hoy."}
Devuelve JSON: {"situationTitle":"","situationSummary":"4 frases concretas sobre la empresa/ETF/mercado, sector, divisa y qué vigilar hoy","bias":"Análisis IA","keyDrivers":["clave 1","clave 2","clave 3"],"region":"${dynamicFallback.region}","lat":${dynamicFallback.lat},"lng":${dynamicFallback.lng},"hubKey":"${dynamicFallback.hubKey}","impactLevel":"high"}`;

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });
    if (!res.ok) return dynamicFallback;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const s = raw ? JSON.parse(raw) : null;
    if (!s?.situationSummary) return dynamicFallback;

    const sumText = decodeHtmlEntities(s.situationSummary);
    return {
      ...dynamicFallback,
      region: s.region || dynamicFallback.region,
      lat: Number.isFinite(Number(s.lat)) ? Number(s.lat) : dynamicFallback.lat,
      lng: Number.isFinite(Number(s.lng)) ? Number(s.lng) : dynamicFallback.lng,
      hubKey: s.hubKey || dynamicFallback.hubKey,
      title: decodeHtmlEntities(s.situationTitle || dynamicFallback.title),
      summary: sumText,
      fullText: `${sumText}\n\nClaves (${dateStr}): ${(Array.isArray(s.keyDrivers) ? s.keyDrivers : []).join(" · ")}`,
      bias: s.bias || "Análisis IA",
      keyDrivers: Array.isArray(s.keyDrivers) && s.keyDrivers.length ? s.keyDrivers.slice(0, 3) : dynamicFallback.keyDrivers
    };
  } catch (e) {
    return dynamicFallback;
  }
}

async function queryLocalApiNews(q, ticker = "", mode = "single") {
  try {
    const params = new URLSearchParams({ q, mode, _t: Date.now().toString() });
    if (ticker) params.set("ticker", ticker);
    const res = await fetch(`/api/news?${params.toString()}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.items) ? data.items : [];
  } catch (e) {
    return [];
  }
}

async function fetchFreshNews() {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  renderNewsHeaderBar();

  const btnIcon = document.getElementById("ai-refresh-icon");
  if (btnIcon) btnIcon.classList.add("animate-spin");

  const seenNewsKeys = new Set();
  const activeTopicLabel = getCurrentActiveTopicLabel();
  const activeYahoo = window.appState?.activeYahooTicker || "";
  const topicForAnalysis = newsMode === "ACTIVE" ? activeTopicLabel : "Mercados Globales (IBEX, Wall Street, Europa y Materias Primas)";

  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300 animate-pulse">Buscando titulares reales y análisis Gemini (${escapeHtml(topicForAnalysis)})...</div>`;

  try {
    let rawItems = [];

    if (newsMode === "ACTIVE") {
      rawItems = await queryLocalApiNews(activeTopicLabel, activeYahoo, "single");
    } else {
      rawItems = await queryLocalApiNews("mercados globales", "", "mix");
    }

    const picked = [];
    for (const it of rawItems) {
      const title = decodeHtmlEntities(it.title || "");
      const publisher = decodeHtmlEntities(it.publisher || "Fuente financiera");
      const rawDesc = decodeHtmlEntities(it.description || "");
      const dedupeKey = title.toLowerCase().slice(0, 50);
      if (!title || seenNewsKeys.has(dedupeKey)) continue;
      seenNewsKeys.add(dedupeKey);

      picked.push({
        title,
        publisher,
        rawDesc,
        link: sanitizeUrl(it.link),
        date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
      });
      if (picked.length >= 7) break;
    }

    const [aiList, geminiCard] = await Promise.all([
      enrichNewsWithAI(picked),
      buildGeminiAnalysisCard(topicForAnalysis, picked)
    ]);

    currentNewsList = picked.map((art, i) => {
      const m = Array.isArray(aiList) ? aiList.find((x) => x.idx === i) : null;
      const fallback = inferGeoAndAssetFallback(art.title, art.publisher);
      const titleEs = decodeHtmlEntities(m?.titleEs || art.title);

      let summaryEs = decodeHtmlEntities(m?.summaryEs || "");
      if (!summaryEs || summaryEs.toLowerCase() === titleEs.toLowerCase() || summaryEs.toLowerCase() === art.title.toLowerCase()) {
        summaryEs = art.rawDesc && art.rawDesc.toLowerCase() !== art.title.toLowerCase()
          ? art.rawDesc
          : `Publicado por ${art.publisher} (${art.date}). Pulsa "Abrir noticia original" para consultar el artículo completo en la fuente.`;
      }

      const fullText = decodeHtmlEntities(
        `Medio: ${art.publisher} · Fecha: ${art.date}\n\n${summaryEs}`
      );

      return {
        id: `real_${Date.now()}_${i}`,
        title: titleEs,
        summary: summaryEs,
        fullText,
        link: art.link,
        date: art.date,
        region: m?.region || fallback.region,
        lat: Number.isFinite(Number(m?.lat)) ? Number(m.lat) : fallback.lat,
        lng: Number.isFinite(Number(m?.lng)) ? Number(m.lng) : fallback.lng,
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

    currentGeminiCard = geminiCard;

    const combinedForGlobe = currentGeminiCard
      ? [currentGeminiCard, ...currentNewsList]
      : currentNewsList;

    selectedCardId = currentNewsList[0]?.id || currentGeminiCard?.id || null;
    renderFilteredNews();

    if (typeof window.syncGlobeWithRealNews === "function") {
      window.syncGlobeWithRealNews(combinedForGlobe);
    }
  } catch (e) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-rose-400">Error al consultar noticias: ${escapeHtml(e.message || e)}</div>`;
  } finally {
    if (btnIcon) btnIcon.classList.remove("animate-spin");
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

function renderGeminiCardHtml() {
  if (!currentGeminiCard) return "";
  const g = currentGeminiCard;
  const isSel = g.id === selectedCardId;
  const isExpanded = expandedIds.has(g.id);
  const safeId = escapeHtml(g.id);
  const safeRegion = escapeHtml(g.region);
  const safeTitle = escapeHtml(g.title);
  const shortSummary = g.summary.length > 155 && !isExpanded ? `${g.summary.slice(0, 152)}...` : g.summary;
  const safeSummary = escapeHtml(shortSummary);
  const safeFullText = escapeHtml(g.fullText || g.summary);
  const driversHtml = (g.keyDrivers || [])
    .map(d => `<span class="px-1.5 py-0.5 rounded bg-term-bg border border-term-border text-[9px] font-mono text-cyan-200">${escapeHtml(d)}</span>`)
    .join("");

  const expandedBox = isExpanded
    ? `<div class="mt-2 p-2.5 rounded-lg bg-term-bg/95 border border-indigo-400/40 space-y-2 text-xs text-slate-100 leading-relaxed">
         <div class="text-[10px] font-mono font-bold text-indigo-300 uppercase">Análisis completo desplegado</div>
         <p class="text-xs text-slate-200 leading-relaxed whitespace-pre-line">${safeFullText}</p>
         <button type="button" onclick="event.stopPropagation(); toggleExpandNews('${safeId}')" class="text-[11px] text-slate-400 hover:text-white">
           Cerrar análisis ▲
         </button>
       </div>`
    : "";

  return `
    <article id="real-news-${safeId}" onclick="toggleExpandNews('${safeId}')"
      class="p-3 rounded-xl border space-y-1.5 cursor-pointer transition ${
        isSel
          ? "bg-indigo-950/50 border-indigo-400 shadow-lg shadow-indigo-950/30"
          : "bg-indigo-950/25 hover:bg-indigo-950/40 border-indigo-500/40"
      }">
      <div class="flex items-center justify-between gap-2">
        <span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">ANÁLISIS GEMINI</span>
        <span class="text-[10px] font-mono text-amber-300 truncate">${safeRegion}</span>
      </div>
      <h4 class="text-xs font-bold text-white leading-snug">${safeTitle}</h4>
      <p class="text-[11px] text-slate-200 leading-relaxed">${safeSummary}</p>
      ${expandedBox}
      <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-indigo-500/20">
        <div class="flex flex-wrap gap-1">${driversHtml}</div>
        <span class="text-[10px] font-mono text-cyan-300 shrink-0">${isExpanded ? "▲ Ocultar" : "▼ Leer todo"}</span>
      </div>
    </article>`;
}

function renderFilteredNews() {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  const geminiHtml = renderGeminiCardHtml();

  const newsHtml = currentNewsList.map((it) => {
    const isSel = it.id === selectedCardId;
    const isExpanded = expandedIds.has(it.id);
    const safeId = escapeHtml(it.id);
    const safeRegion = escapeHtml(it.region);
    const safeDate = escapeHtml(it.date);
    const safeTitle = escapeHtml(it.title);
    const shortSummary = it.summary.length > 145 && !isExpanded ? `${it.summary.slice(0, 142)}...` : it.summary;
    const safeSummary = escapeHtml(shortSummary);
    const safeFullText = escapeHtml(it.fullText || it.summary);
    const safeLink = sanitizeUrl(it.link);

    const imp = (it.impacts && it.impacts[0]) || { label: "Mercado", direction: "neutral" };
    const tagCls = imp.direction === "up"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : imp.direction === "down"
        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
        : "bg-slate-800 text-slate-300 border-slate-700";

    const expandedPanelHtml = isExpanded
      ? `<div class="mt-2 p-2.5 rounded-lg bg-term-bg/95 border border-cyan-500/30 space-y-2 text-xs text-slate-100 leading-relaxed">
           <div class="text-[10px] font-mono font-bold text-cyan-300 uppercase">Contexto y fuente</div>
           <p class="text-xs text-slate-200 leading-relaxed whitespace-pre-line">${safeFullText}</p>
           <div class="flex items-center justify-between pt-1 border-t border-term-border/70">
             <button type="button" onclick="event.stopPropagation(); toggleExpandNews('${safeId}')" class="text-[11px] text-slate-400 hover:text-white">
               Cerrar ▲
             </button>
             <a href="${safeLink}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"
               class="px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-[11px] font-bold text-cyan-200">
               Abrir noticia original ↗
             </a>
           </div>
         </div>`
      : "";

    return `
      <article id="real-news-${safeId}" onclick="toggleExpandNews('${safeId}')"
        class="p-3 rounded-xl border space-y-1.5 cursor-pointer transition ${
          isSel
            ? "bg-term-elevated border-cyan-400/75 shadow-lg shadow-cyan-950/30"
            : "bg-term-card hover:bg-term-elevated/60 border-term-border"
        }">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] font-mono text-cyan-300 truncate">${safeRegion}</span>
          <span class="text-[10px] font-mono text-slate-400 shrink-0">${safeDate}</span>
        </div>
        <h4 class="text-xs font-bold text-white leading-snug">${safeTitle}</h4>
        <p class="text-[11px] text-slate-300 leading-relaxed">${safeSummary}</p>
        ${expandedPanelHtml}
        <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-term-border/70">
          <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${tagCls}">${escapeHtml(imp.label)}</span>
          <div class="flex items-center gap-2.5">
            <span class="text-[10px] font-mono text-cyan-300">${isExpanded ? "▲ Ocultar" : "▼ Leer más"}</span>
            <a href="${safeLink}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"
              class="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline">Enlace ↗</a>
          </div>
        </div>
      </article>`;
  }).join("");

  feedEl.innerHTML = geminiHtml + newsHtml;
}

window.addEventListener("DOMContentLoaded", () => {
  loadTopicLists();
  renderNewsHeaderBar();
  fetchFreshNews();

  const aiBtn = document.getElementById("btn-ai-refresh");
  if (aiBtn) {
    aiBtn.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      fetchFreshNews();
    };
  }
});
