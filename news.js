const TOPICS_STORAGE_KEY = "aetherterm_user_topics_v1";

let activeTopics = [];
let currentNewsList = [];
let currentSituationCard = null;
let newsMode = "ACTIVE"; // "ACTIVE" (activo seleccionado arriba) | "ALL" (mezcla general/temas)
let selectedCardId = null;
let expandedNewsId = null;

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
  // Limpiar sufijos técnicos de T212 como _EQ o (BME:IDR)
  return decodeHtmlEntities(String(raw).replace(/\(.*?\)/g, "").replace(/_[A-Z0-9]+$/i, "").trim()) || "Oro";
}

function setNewsViewMode(mode) {
  newsMode = mode;
  expandedNewsId = null;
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
  expandedNewsId = null;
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
  } else if (/(europa|bce|fráncfort|alemania|eurozona|bruselas)/.test(text)) {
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
    tvSymbol = "TVC:IBEX";
  } else if (/(indra|defensa)/.test(text)) {
    asset = "INDRA";
    tvSymbol = "BME:IDR";
  } else if (/(nasdaq|tecnol|wall street|fed|s&p)/.test(text)) {
    asset = "NDX";
    tvSymbol = "TVC:NDX";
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

function buildTailoredSituationFallback(topicLabel) {
  const cleanTopic = decodeHtmlEntities(topicLabel || "este activo");
  const lower = cleanTopic.toLowerCase();

  let region = "🇺🇸 Nueva York / Mercado Global";
  let lat = 40.71;
  let lng = -74.0;
  let hubKey = "NEWYORK";
  let sectorNote = "vigila el pulso del mercado, los tipos de interés y la divisa de cotización antes de abrir.";
  let drivers = ["Tendencia y volumen", "Divisa y tipos", "Riesgo máx. 1,5 %"];

  if (/(ibex|madrid|santander|bbva|caixabank|mapfre|bankinter|sabadell|indra)/.test(lower)) {
    region = "🇪🇸 Madrid, España";
    lat = 40.41;
    lng = -3.70;
    hubKey = "FRANKFURT";
    sectorNote = "en valores y selectivos españoles pesa el tono del BCE, la curva europea y la sesión del IBEX.";
    drivers = ["BCE y tipos EUR", "Sesión IBEX", "Riesgo máx. 1,5 %"];
  } else if (/(londres|uk|lse|vusa|sgln|rio|bat)/.test(lower)) {
    region = "🇬🇧 Londres, Reino Unido";
    lat = 51.51;
    lng = -0.12;
    hubKey = "LONDON";
    sectorNote = "en cotizaciones de Londres conviene vigilar la libra/divisa base y los flujos institucionales europeos.";
    drivers = ["Mercado Londres", "Divisa y liquidez", "Riesgo máx. 1,5 %"];
  } else if (/(suiza|zurich|six)/.test(lower)) {
    region = "🇨🇭 Zúrich, Suiza";
    lat = 47.37;
    lng = 8.54;
    hubKey = "FRANKFURT";
    sectorNote = "en activos suizos es clave vigilar la fortaleza del franco suizo y los tipos de referencia.";
    drivers = ["Franco suizo (CHF)", "Defensivo / Calidad", "Riesgo máx. 1,5 %"];
  } else if (/(oro|gold)/.test(lower)) {
    region = "🇬🇧 Londres / Shanghái";
    lat = 51.51;
    lng = -0.12;
    hubKey = "LONDON";
    sectorNote = "el oro reacciona a rendimientos reales, decisiones de la FED y demanda física.";
    drivers = ["Tipos y dólar", "Demanda física", "Riesgo máx. 1,5 %"];
  } else if (/(plata|silver)/.test(lower)) {
    region = "🇺🇸 Nueva York / Londres";
    lat = 40.71;
    lng = -74.0;
    hubKey = "NEWYORK";
    sectorNote = "la plata combina su componente monetario con el ciclo industrial, con mayor volatilidad que el oro.";
    drivers = ["Impulso del oro", "Ciclo industrial", "Riesgo máx. 1,5 %"];
  }

  return {
    id: `sit_${Date.now()}`,
    region,
    lat,
    lng,
    hubKey,
    impactLevel: "medium",
    title: `Situación del activo: ${cleanTopic}`,
    summary: `Sin noticias nuevas hoy para ${cleanTopic}: ${sectorNote}`,
    bias: "Contexto",
    keyDrivers: drivers,
    impacts: [{
      asset: cleanTopic.toUpperCase().slice(0, 10),
      direction: "neutral",
      label: `${cleanTopic.slice(0, 10)} ↔ Contexto`,
      tvSymbol: window.appState?.activeSymbol || "OANDA:XAUUSD"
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
      body: JSON.stringify({ mode: "news", articles: payloadArticles })
    });
    if (serverRes.ok) {
      const data = await serverRes.json();
      if (Array.isArray(data.items) && data.items.length) return data.items;
    }
  } catch (e) {}

  const key = getGeminiKeySafe();
  if (!key) return null;

  const prompt = `Analiza estas noticias financieras en español claro. Para cada una devuelve un objeto JSON en un array con:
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

async function generateAssetSituationWithGemini(topicLabel) {
  const fallback = buildTailoredSituationFallback(topicLabel);
  const cleanTopic = decodeHtmlEntities(topicLabel || "este activo");

  try {
    const serverRes = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "situation", assetContext: cleanTopic })
    });
    if (serverRes.ok) {
      const sData = await serverRes.json();
      if (sData?.situation?.situationSummary) {
        const s = sData.situation;
        return {
          id: `sit_${Date.now()}`,
          region: s.region || fallback.region,
          lat: Number.isFinite(Number(s.lat)) ? Number(s.lat) : fallback.lat,
          lng: Number.isFinite(Number(s.lng)) ? Number(s.lng) : fallback.lng,
          hubKey: s.hubKey || fallback.hubKey,
          impactLevel: ["critical", "high", "medium"].includes(s.impactLevel) ? s.impactLevel : "medium",
          title: decodeHtmlEntities(s.situationTitle || fallback.title),
          summary: decodeHtmlEntities(s.situationSummary),
          bias: s.bias || fallback.bias,
          keyDrivers: Array.isArray(s.keyDrivers) ? s.keyDrivers.slice(0, 3) : fallback.keyDrivers,
          impacts: [{
            asset: cleanTopic.toUpperCase().slice(0, 10),
            direction: "neutral",
            label: s.bias || "Análisis IA",
            tvSymbol: window.appState?.activeSymbol || "OANDA:XAUUSD"
          }]
        };
      }
    }
  } catch (e) {}

  const key = getGeminiKeySafe();
  if (!key) return fallback;

  try {
    const prompt = `No hay noticias recientes para "${cleanTopic}". Escribe en español claro un breve informe específico de situación actual de "${cleanTopic}" con JSON:
{"situationTitle":"","situationSummary":"3 frases claras sobre qué mueve específicamente a ${cleanTopic} y qué vigilar","bias":"Contexto","keyDrivers":["factor 1","factor 2","riesgo"],"region":"${fallback.region}","lat":${fallback.lat},"lng":${fallback.lng},"hubKey":"${fallback.hubKey}","impactLevel":"medium"}`;

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });
    if (!res.ok) return fallback;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const s = raw ? JSON.parse(raw) : null;
    if (!s?.situationSummary) return fallback;

    return {
      ...fallback,
      region: s.region || fallback.region,
      lat: Number.isFinite(Number(s.lat)) ? Number(s.lat) : fallback.lat,
      lng: Number.isFinite(Number(s.lng)) ? Number(s.lng) : fallback.lng,
      hubKey: s.hubKey || fallback.hubKey,
      title: decodeHtmlEntities(s.situationTitle || fallback.title),
      summary: decodeHtmlEntities(s.situationSummary),
      bias: s.bias || fallback.bias,
      keyDrivers: Array.isArray(s.keyDrivers) ? s.keyDrivers.slice(0, 3) : fallback.keyDrivers
    };
  } catch (e) {
    return fallback;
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
  currentSituationCard = null;
  const activeTopicLabel = getCurrentActiveTopicLabel();

  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300 animate-pulse">Actualizando ${newsMode === "ACTIVE" ? escapeHtml(activeTopicLabel) : "noticias globales"}...</div>`;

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
        snippet: snippet || "Pulsa para leer los detalles de esta noticia y abrir su enlace original.",
        link: sanitizeUrl(it.link),
        date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
      });
      if (picked.length >= 7) break;
    }

    if (!picked.length && newsMode === "ACTIVE") {
      currentSituationCard = await generateAssetSituationWithGemini(activeTopicLabel);
      currentNewsList = [];
      renderFilteredNews();
      if (typeof window.syncGlobeWithRealNews === "function") {
        window.syncGlobeWithRealNews([currentSituationCard]);
      }
      return;
    }

    if (!picked.length) {
      const genItems = await queryLocalApiNews("bolsa mercados financieros economia");
      for (const it of genItems) {
        const title = decodeHtmlEntities(it.title || "");
        const snippet = cleanSnippet(it.description || "");
        const dedupeKey = title.toLowerCase().slice(0, 45);
        if (!title || seenNewsKeys.has(dedupeKey)) continue;
        seenNewsKeys.add(dedupeKey);
        picked.push({
          title,
          snippet: snippet || "Pulsa para leer los detalles de esta noticia y abrir su enlace original.",
          link: sanitizeUrl(it.link),
          date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
        });
        if (picked.length >= 6) break;
      }
    }

    const aiList = await enrichNewsWithAI(picked);

    currentNewsList = picked.map((art, i) => {
      const m = Array.isArray(aiList) ? aiList.find((x) => x.idx === i) : null;
      const fallback = inferGeoAndAssetFallback(art.title, art.snippet);

      return {
        id: `real_${Date.now()}_${i}`,
        title: decodeHtmlEntities(m?.titleEs || art.title),
        summary: decodeHtmlEntities(m?.summaryEs || art.snippet),
        fullText: decodeHtmlEntities(`${m?.titleEs || art.title}. ${m?.summaryEs || art.snippet}${art.snippet && art.snippet !== m?.summaryEs ? ` — ${art.snippet}` : ""}`),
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

    if (!currentNewsList.length) {
      currentSituationCard = await generateAssetSituationWithGemini(activeTopicLabel);
      renderFilteredNews();
      if (typeof window.syncGlobeWithRealNews === "function") {
        window.syncGlobeWithRealNews([currentSituationCard]);
      }
      return;
    }

    selectedCardId = currentNewsList[0].id;
    renderFilteredNews();

    if (typeof window.syncGlobeWithRealNews === "function") {
      window.syncGlobeWithRealNews(currentNewsList);
    }
  } catch (e) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-rose-400">Error al consultar noticias: ${escapeHtml(e.message || e)}</div>`;
  } finally {
    if (btnIcon) btnIcon.classList.remove("animate-spin");
  }
}

window.toggleExpandNews = function(newsId) {
  expandedNewsId = (expandedNewsId === newsId) ? null : newsId;
  selectedCardId = newsId;
  renderFilteredNews();
  if (typeof window.selectRealNewsItem === "function") {
    window.selectRealNewsItem(newsId, true, false);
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

function renderFilteredNews() {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  if (currentSituationCard && !currentNewsList.length) {
    const driversHtml = (currentSituationCard.keyDrivers || [])
      .map(d => `<span class="px-2 py-0.5 rounded bg-term-bg border border-term-border text-[10px] font-mono text-cyan-200">${escapeHtml(d)}</span>`)
      .join("");

    feedEl.innerHTML = `
      <div class="p-3.5 rounded-xl bg-indigo-950/30 border border-indigo-400/40 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">CONTEXTO DEL ACTIVO</span>
          <span class="text-[10px] font-mono text-amber-300">${escapeHtml(currentSituationCard.bias || "Contexto")}</span>
        </div>
        <h4 class="text-xs sm:text-sm font-bold text-white leading-snug">${escapeHtml(currentSituationCard.title)}</h4>
        <p class="text-xs text-slate-200 leading-relaxed">${escapeHtml(currentSituationCard.summary)}</p>
        <div class="flex flex-wrap gap-1 pt-1">${driversHtml}</div>
      </div>`;
    return;
  }

  if (!currentNewsList.length) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-slate-400">Sin noticias disponibles. Pulsa Actualizar.</div>`;
    return;
  }

  feedEl.innerHTML = currentNewsList.map((it) => {
    const isSel = it.id === selectedCardId;
    const isExpanded = it.id === expandedNewsId;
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
