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

function getCurrentActiveTopicLabel() {
  const raw = window.appState?.activeNewsQuery || window.appState?.activeTitle || "Oro";
  return decodeHtmlEntities(String(raw).replace(/\(.*?\)/g, "").replace(/_[A-Z0-9]+$/i, "").trim()) || "Oro";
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

function cleanSnippet(raw) {
  return decodeHtmlEntities(raw || "");
}

function inferGeoAndAssetFallback(title, summary) {
  const text = `${title} ${summary}`.toLowerCase();

  let region = "🇺🇸 Nueva York / Global";
  let lat = 40.71;
  let lng = -74.0;
  let hubKey = "NEWYORK";

  if (/(china|shangh|pek|beijing|asia|yuan)/.test(text)) {
    region = "🇨🇳 Shanghái, China";
    lat = 31.23;
    lng = 121.47;
    hubKey = "SHANGHAI";
  } else if (/(espa|madrid|ibex|indra|bme|santander|bbva|caixabank|mapfre|bankinter|sabadell)/.test(text)) {
    region = "🇪🇸 Madrid, España";
    lat = 40.41;
    lng = -3.70;
    hubKey = "FRANKFURT";
  } else if (/(europa|bce|fráncfort|alemania|eurozona|bruselas|dax|xetra)/.test(text)) {
    region = "🇩🇪 Fráncfort, Eurozona";
    lat = 50.11;
    lng = 8.68;
    hubKey = "FRANKFURT";
  } else if (/(londres|reino unido|lbma|libra|lse)/.test(text)) {
    region = "🇬🇧 Londres, Reino Unido";
    lat = 51.51;
    lng = -0.12;
    hubKey = "LONDON";
  } else if (/(suiza|zurich|zúrich|six)/.test(text)) {
    region = "🇨🇭 Zúrich, Suiza";
    lat = 47.37;
    lng = 8.54;
    hubKey = "FRANKFURT";
  } else if (/(jap|tokio|yen|boj)/.test(text)) {
    region = "🇯🇵 Tokio, Japón";
    lat = 35.68;
    lng = 139.65;
    hubKey = "TOKYO";
  }

  let asset = getCurrentActiveTopicLabel().toUpperCase().slice(0, 10);
  let tvSymbol = window.appState?.activeSymbol || "OANDA:XAUUSD";

  if (/(plata|silver|xag)/.test(text)) {
    asset = "PLATA";
    tvSymbol = "OANDA:XAGUSD";
  } else if (/(oro|gold|xau)/.test(text)) {
    asset = "ORO";
    tvSymbol = "OANDA:XAUUSD";
  } else if (/(ibex)/.test(text)) {
    asset = "IBEX 35";
    tvSymbol = "BME:IBC";
  } else if (/(indra|defensa)/.test(text)) {
    asset = "INDRA";
    tvSymbol = "BME:IDR";
  } else if (/(nasdaq|tecnol|wall street|fed|s&p)/.test(text)) {
    asset = "NDX";
    tvSymbol = "NASDAQ:NDX";
  }

  const isUp = /(sube|dispara|repunta|alza|récord|impulsa|gana|contrato)/.test(text);
  const isDown = /(cae|desploma|baja|retrocede|pierde|presión bajista)/.test(text);
  const direction = isUp ? "up" : isDown ? "down" : "neutral";
  const arrow = direction === "up" ? "↑" : direction === "down" ? "↓" : "↔";
  const impactLevel = /(récord|dispara|desploma|fed|bce|crisis|guerra|arancel)/.test(text) ? "critical" : "high";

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

  const payloadArticles = articles.map((a, idx) => ({
    idx,
    title: a.title,
    desc: a.snippet
  }));

  try {
    const serverRes = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "news",
        dateContext: new Date().toLocaleDateString("es-ES"),
        articles: payloadArticles
      })
    });
    if (serverRes.ok) {
      const data = await serverRes.json();
      if (Array.isArray(data.items) && data.items.length) return data.items;
    }
  } catch (e) {}

  const key = getGeminiKeySafe();
  if (!key) return null;

  const prompt = `Analiza estas noticias financieras en español claro (${new Date().toLocaleDateString("es-ES")}). Para cada una devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido/adaptado a español claro
- summaryEs: explicación clara y completa en español (2-3 frases) sin recortes
- region: bandera + ciudad y país principal
- lat: latitud numérica
- lng: longitud numérica
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: etiqueta corta del activo o tema
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Oro ↑"
- tvSymbol: símbolo TradingView si aplica

Noticias:
${JSON.stringify(payloadArticles)}`;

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

// Genera siempre la tarjeta de análisis situacional de Gemini adaptada al momento/día/lugar/empresa (o lectura de titulares)
async function buildGeminiAnalysisCard(topicLabel, articles = []) {
  const cleanTopic = decodeHtmlEntities(topicLabel || "Mercados globales");
  const sym = window.appState?.activeSymbol || "";
  const dateStr = new Date().toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
  const headlinesContext = articles.slice(0, 4).map(a => `- ${a.title}`).join("\n");

  const dynamicFallback = {
    id: `gemini_${Date.now()}`,
    isGeminiAnalysis: true,
    region: "🌍 Análisis dinámico · " + dateStr,
    lat: 40.41,
    lng: -3.70,
    hubKey: "FRANKFURT",
    impactLevel: "high",
    title: `Lectura de situación: ${cleanTopic} (${dateStr})`,
    summary: articles.length
      ? `Pulso del día (${dateStr}) en torno a ${cleanTopic}: se registran ${articles.length} titulares activos. Revisa el impacto directo en su cotización, divisa y sector antes de tomar decisiones.`
      : `Pulso del día (${dateStr}) para ${cleanTopic} (${sym || "mercado global"}): al no haber titulares recientes en el feed en este instante, conviene vigilar el comportamiento del precio en su bolsa, su divisa de referencia y el control de riesgo del 1,5 %.`,
    fullText: articles.length
      ? `Fecha: ${dateStr} · Activo: ${cleanTopic} (${sym})\n\nSíntesis de titulares detectados:\n${headlinesContext}\n\nClave operativa: contrasta si el movimiento responde a un catalizador puntual o a ruido de corto plazo, y mantén siempre definido tu Stop Loss.`
      : `Fecha: ${dateStr} · Activo: ${cleanTopic} (${sym})\n\nEstado sin titulares recientes en el RSS: en días o sesiones con poca noticia directa sobre ${cleanTopic}, el precio suele guiarse por el tono general del mercado, la divisa en la que cotiza y los flujos de su sector/región. Comprueba el gráfico y ajusta el tamaño de posición a tu riesgo máximo del 1,5 %.`,
    bias: articles.length ? "Con noticias" : "Sin titular directo",
    keyDrivers: [dateStr, cleanTopic, "Riesgo 1,5 %"],
    impacts: [{
      asset: cleanTopic.toUpperCase().slice(0, 10),
      direction: "neutral",
      label: "Análisis IA",
      tvSymbol: sym || "OANDA:XAUUSD"
    }]
  };

  try {
    const serverRes = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "situation",
        assetContext: cleanTopic,
        symbolContext: sym,
        dateContext: `${dateStr} · Titulares: ${headlinesContext || "ninguno"}`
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
          bias: s.bias || "Análisis IA",
          keyDrivers: Array.isArray(s.keyDrivers) && s.keyDrivers.length ? s.keyDrivers.slice(0, 3) : dynamicFallback.keyDrivers
        };
      }
    }
  } catch (e) {}

  const key = getGeminiKeySafe();
  if (!key) return dynamicFallback;

  try {
    const prompt = `Hoy es ${dateStr}. Activo/tema: "${cleanTopic}" (${sym}).
${articles.length ? `Titulares recientes:\n${headlinesContext}\n` : "No hay titulares recientes hoy en el RSS.\n"}
Escribe en español claro un análisis situacional específico para este momento y lugar en formato JSON:
{"situationTitle":"","situationSummary":"3-4 frases claras sobre la situación actual, catalizadores y contexto","bias":"Análisis IA","keyDrivers":["punto 1","punto 2","punto 3"],"region":"${dynamicFallback.region}","lat":${dynamicFallback.lat},"lng":${dynamicFallback.lng},"hubKey":"${dynamicFallback.hubKey}","impactLevel":"high"}`;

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

async function queryLocalApiNews(q, hl = "es", gl = "ES", ceid = "ES:es") {
  try {
    const url = `/api/news?q=${encodeURIComponent(q)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(ceid)}&_t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" });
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
  const topicForAnalysis = newsMode === "ACTIVE" ? activeTopicLabel : "Mercados globales (mezcla)";

  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300 animate-pulse">Actualizando titulares y análisis IA (${escapeHtml(topicForAnalysis)})...</div>`;

  try {
    let rawItems = [];

    if (newsMode === "ACTIVE") {
      rawItems = await queryLocalApiNews(activeTopicLabel);
    } else if (activeTopics.length > 0) {
      const batches = await Promise.all(activeTopics.slice(0, 5).map((t) => queryLocalApiNews(t)));
      const maxLen = Math.max(0, ...batches.map((b) => b.length));
      for (let i = 0; i < maxLen; i++) {
        for (const batch of batches) {
          if (batch[i]) rawItems.push(batch[i]);
        }
      }
    } else {
      rawItems = await queryLocalApiNews("bolsa mercados financieros");
    }

    const picked = [];
    for (const it of rawItems) {
      const title = decodeHtmlEntities(it.title || "");
      const snippet = cleanSnippet(it.description || "");
      const dedupeKey = title.toLowerCase().slice(0, 45);
      if (!title || seenNewsKeys.has(dedupeKey)) continue;
      seenNewsKeys.add(dedupeKey);
      picked.push({
        title,
        snippet: snippet || "Pulsa para desplegar la lectura completa y abrir el enlace original.",
        link: sanitizeUrl(it.link),
        date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
      });
      if (picked.length >= 7) break;
    }

    // Si en modo "Todas" no salió nada de los temas, buscar actualidad general de bolsa
    if (!picked.length && newsMode === "ALL") {
      const genItems = await queryLocalApiNews("bolsa mercados financieros economia");
      for (const it of genItems) {
        const title = decodeHtmlEntities(it.title || "");
        const snippet = cleanSnippet(it.description || "");
        const dedupeKey = title.toLowerCase().slice(0, 45);
        if (!title || seenNewsKeys.has(dedupeKey)) continue;
        seenNewsKeys.add(dedupeKey);
        picked.push({
          title,
          snippet: snippet || "Pulsa para desplegar la lectura completa y abrir el enlace original.",
          link: sanitizeUrl(it.link),
          date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
        });
        if (picked.length >= 6) break;
      }
    }

    const [aiList, geminiCard] = await Promise.all([
      enrichNewsWithAI(picked),
      buildGeminiAnalysisCard(topicForAnalysis, picked)
    ]);

    currentNewsList = picked.map((art, i) => {
      const m = Array.isArray(aiList) ? aiList.find((x) => x.idx === i) : null;
      const fallback = inferGeoAndAssetFallback(art.title, art.snippet);
      const titleEs = decodeHtmlEntities(m?.titleEs || art.title);
      const summaryEs = decodeHtmlEntities(m?.summaryEs || art.snippet);

      return {
        id: `real_${Date.now()}_${i}`,
        title: titleEs,
        summary: summaryEs,
        fullText: decodeHtmlEntities(`${titleEs}\n\n${summaryEs}${art.snippet && !summaryEs.includes(art.snippet) ? `\n\nDetalle adicional: ${art.snippet}` : ""}`),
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
           <div class="text-[10px] font-mono font-bold text-cyan-300 uppercase">Lectura ampliada</div>
           <p class="text-xs text-slate-200 leading-relaxed whitespace-pre-line">${safeFullText}</p>
           <div class="flex items-center justify-between pt-1 border-t border-term-border/70">
             <button type="button" onclick="event.stopPropagation(); toggleExpandNews('${safeId}')" class="text-[11px] text-slate-400 hover:text-white">
               Cerrar lectura ▲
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

  const emptyNote = !currentNewsList.length && !geminiHtml
    ? `<div class="p-3 text-xs text-slate-400">Sin noticias disponibles. Pulsa Actualizar.</div>`
    : "";

  feedEl.innerHTML = geminiHtml + newsHtml + emptyNote;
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
