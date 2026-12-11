const TOPICS_STORAGE_KEY = "aetherterm_user_topics_v1";

let activeTopics = [];
let currentNewsList = [];
let selectedTopicFilter = "ALL";
let selectedCardId = null;
let showAllTopicChips = false;

function decodeHtmlEntities(str) {
  let out = String(str ?? "");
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
    activeTopics = Array.isArray(saved) && saved.length ? saved : ["Oro", "Plata", "Indra"];
  } catch (e) {
    activeTopics = ["Oro", "Plata", "Indra"];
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

function toggleAllTopicChips() {
  showAllTopicChips = !showAllTopicChips;
  renderCustomTopicsBar();
}

function renderCustomTopicsBar() {
  const bar = document.getElementById("custom-topics-bar");
  if (!bar) return;

  const visibleTopics = showAllTopicChips ? activeTopics : activeTopics.slice(0, 8);
  const hiddenCount = Math.max(0, activeTopics.length - visibleTopics.length);

  const btns = visibleTopics.map((t) => {
    const sel = selectedTopicFilter.toLowerCase() === t.toLowerCase();
    const safeLabel = escapeHtml(t);
    const safeAttr = safeLabel.replace(/&#39;/g, "\'");
    return `<span class="inline-flex items-center gap-0.5 rounded-md border text-[10px] font-semibold ${sel ? "bg-cyan-500 text-slate-950 border-cyan-400" : "bg-term-bg text-slate-200 border-term-border"}">
      <button type="button" onclick="selectTopicFilter('${safeAttr}')" class="px-1.5 py-0.5">${safeLabel}</button>
      <button type="button" onclick="removeTopic('${safeAttr}')" title="Quitar tema" class="pr-1 py-0.5 text-rose-400 hover:text-rose-200 font-bold">×</button>
    </span>`;
  }).join("");

  const toggleBtn = activeTopics.length > 8
    ? `<button type="button" onclick="toggleAllTopicChips()" class="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-term-elevated text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/20">
         ${showAllTopicChips ? "Menos ▲" : `+${hiddenCount} más ▼`}
       </button>`
    : "";

  const isCustomFocused = selectedTopicFilter !== "ALL" && !activeTopics.some(t => t.toLowerCase() === selectedTopicFilter.toLowerCase());
  const focusedBadge = isCustomFocused
    ? `<span class="inline-flex items-center gap-1 rounded-md border text-[10px] font-bold bg-amber-500/20 text-amber-200 border-amber-400/50 px-1.5 py-0.5">
         🎯 ${escapeHtml(selectedTopicFilter)}
       </span>`
    : "";

  bar.innerHTML = `
    <div class="flex flex-wrap items-center gap-1 mb-1.5">
      <button type="button" onclick="selectTopicFilter('ALL')" class="px-2 py-0.5 rounded-md text-[10px] font-bold ${selectedTopicFilter === "ALL" ? "bg-cyan-500 text-slate-950" : "bg-term-bg text-slate-300 border border-term-border"}">Todas</button>
      ${focusedBadge}
      ${btns}
      ${toggleBtn}
    </div>
    <form onsubmit="event.preventDefault(); addUserTopic();" class="flex gap-1">
      <input id="new-topic-input" type="text" placeholder="Añadir activo o tema..." class="flex-1 bg-term-bg border border-term-border focus:border-cyan-400 rounded-md px-2 py-1 text-[10px] text-white placeholder-slate-500 outline-none" />
      <button type="submit" class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px]">+ Añadir</button>
    </form>`;
}

function addUserTopic(explicitTopic) {
  const inp = document.getElementById("new-topic-input");
  const clean = decodeHtmlEntities(explicitTopic || inp?.value || "");
  if (!clean) return;
  if (!activeTopics.some((t) => t.toLowerCase() === clean.toLowerCase())) {
    activeTopics.unshift(clean);
  }
  saveTopicLists();
  if (inp && !explicitTopic) inp.value = "";
  renderCustomTopicsBar();
  fetchFreshNews(true);
}

function removeTopic(topic) {
  activeTopics = activeTopics.filter((t) => t.toLowerCase() !== topic.toLowerCase());
  if (selectedTopicFilter.toLowerCase() === topic.toLowerCase()) {
    selectedTopicFilter = "ALL";
  }
  saveTopicLists();
  renderCustomTopicsBar();
  fetchFreshNews(true);
}

function selectTopicFilter(val) {
  selectedTopicFilter = val;
  renderCustomTopicsBar();
  fetchFreshNews(true);
}

window.focusRadarOnAsset = function(topicTerm, addToTabs = false) {
  const clean = decodeHtmlEntities(topicTerm || "");
  if (!clean) return;
  if (addToTabs && !activeTopics.some(t => t.toLowerCase() === clean.toLowerCase())) {
    activeTopics.unshift(clean);
    saveTopicLists();
  }
  selectedTopicFilter = clean;
  renderCustomTopicsBar();
  fetchFreshNews(true);
};

window.syncTopicsWithPortfolio = function(termsList) {
  if (!Array.isArray(termsList) || !termsList.length) return;
  const cleaned = termsList.map(t => decodeHtmlEntities(t)).filter(Boolean);
  // Priorizar los primeros temas de la cartera sin saturar la lista si hay 30
  for (const term of cleaned.slice(0, 12)) {
    if (!activeTopics.some(t => t.toLowerCase() === term.toLowerCase())) {
      activeTopics.push(term);
    }
  }
  saveTopicLists();
  renderCustomTopicsBar();
};

function cleanSnippet(raw) {
  const txt = decodeHtmlEntities(raw || "");
  return txt.length > 160 ? `${txt.slice(0, 157)}...` : txt;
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
  } else if (/(espa|madrid|ibex|indra|bme)/.test(text)) {
    region = "🇪🇸 Madrid, España";
    lat = 40.41;
    lng = -3.70;
    hubKey = "FRANKFURT";
  } else if (/(europa|bce|fráncfort|alemania|eurozona|bruselas)/.test(text)) {
    region = "🇩🇪 Fráncfort, Eurozona";
    lat = 50.11;
    lng = 8.68;
    hubKey = "FRANKFURT";
  } else if (/(londres|reino unido|lbma|libra)/.test(text)) {
    region = "🇬🇧 Londres, Reino Unido";
    lat = 51.51;
    lng = -0.12;
    hubKey = "LONDON";
  } else if (/(jap|tokio|yen|boj)/.test(text)) {
    region = "🇯🇵 Tokio, Japón";
    lat = 35.68;
    lng = 139.65;
    hubKey = "TOKYO";
  } else if (/(chile|perú|peru|andes|latinoamérica)/.test(text)) {
    region = "🇨🇱 Santiago / Lima";
    lat = -33.45;
    lng = -70.67;
    hubKey = "SANTIAGO";
  }

  let asset = "MERCADO";
  let tvSymbol = "OANDA:XAUUSD";

  if (/(plata|silver|xag)/.test(text)) {
    asset = "PLATA";
    tvSymbol = "OANDA:XAGUSD";
  } else if (/(oro|gold|xau)/.test(text)) {
    asset = "ORO";
    tvSymbol = "OANDA:XAUUSD";
  } else if (/(ibex)/.test(text)) {
    asset = "IBEX 35";
    tvSymbol = "BME:IBEX";
  } else if (/(indra|defensa)/.test(text)) {
    asset = "INDRA";
    tvSymbol = "BME:IDR";
  } else if (/(nasdaq|tecnol|wall street|fed|s&p)/.test(text)) {
    asset = "NDX";
    tvSymbol = "NASDAQ:NDX";
  } else if (/(petr|brent|crudo|opep)/.test(text)) {
    asset = "BRENT";
    tvSymbol = "TVC:UKOIL";
  } else if (/(euro|eur\/usd|bce|divisa)/.test(text)) {
    asset = "EURUSD";
    tvSymbol = "FX:EURUSD";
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
      body: JSON.stringify({ articles: payloadArticles })
    });
    if (serverRes.ok) {
      const data = await serverRes.json();
      if (Array.isArray(data.items) && data.items.length) return data.items;
    }
  } catch (e) {}

  const key = getGeminiKeySafe();
  if (!key) return null;

  const prompt = `Analiza estas noticias financieras. Para cada una devuelve un objeto JSON en un array con:
- idx: índice original
- titleEs: titular traducido/adaptado a español claro
- summaryEs: resumen de 1-2 frases en español sobre su efecto en el mercado
- region: bandera + ciudad y país principal (ej. "🇨🇳 Shanghái, China", "🇪🇸 Madrid, España", "🇺🇸 Washington, EE.UU.")
- lat: latitud numérica
- lng: longitud numérica
- hubKey: "SHANGHAI", "LONDON", "NEWYORK", "FRANKFURT", "TOKYO" o "SANTIAGO"
- impactLevel: "critical", "high" o "medium"
- asset: "ORO", "PLATA", "NDX", "INDRA", "EURUSD", "BRENT" o "IBEX 35"
- direction: "up", "down" o "neutral"
- impactLabel: etiqueta corta ej. "Oro XAU ↑ Alcista"
- tvSymbol: "OANDA:XAUUSD", "OANDA:XAGUSD", "NASDAQ:NDX", "BME:IDR", "FX:EURUSD", "TVC:UKOIL" o "BME:IBEX"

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

  const btnIcon = document.getElementById("ai-refresh-icon");
  if (btnIcon) btnIcon.classList.add("animate-spin");

  const seenNewsKeys = new Set();
  const focusLabel = selectedTopicFilter !== "ALL" ? ` (${escapeHtml(selectedTopicFilter)})` : "";
  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300 animate-pulse">Sincronizando noticias reales${focusLabel}...</div>`;

  try {
    let rawItems = [];

    if (selectedTopicFilter !== "ALL") {
      rawItems = await queryLocalApiNews(selectedTopicFilter);
    } else if (activeTopics.length > 0) {
      const batches = await Promise.all(activeTopics.slice(0, 4).map((t) => queryLocalApiNews(t)));
      const maxLen = Math.max(0, ...batches.map((b) => b.length));
      for (let i = 0; i < maxLen; i++) {
        for (const batch of batches) {
          if (batch[i]) rawItems.push(batch[i]);
        }
      }
    } else {
      rawItems = await queryLocalApiNews("mercados financieros bolsa");
    }

    if (!rawItems.length) {
      rawItems = await queryLocalApiNews("mercados financieros bolsa economia");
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
        snippet: snippet || "Artículo reciente de prensa financiera. Abre el enlace para leer los detalles.",
        link: sanitizeUrl(it.link),
        date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
      });
      if (picked.length >= 7) break;
    }

    const aiList = await enrichNewsWithAI(picked);

    currentNewsList = picked.map((art, i) => {
      const m = Array.isArray(aiList) ? aiList.find((x) => x.idx === i) : null;
      const fallback = inferGeoAndAssetFallback(art.title, art.snippet);

      return {
        id: `real_${Date.now()}_${i}`,
        title: decodeHtmlEntities(m?.titleEs || art.title),
        summary: decodeHtmlEntities(m?.summaryEs || art.snippet),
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
      feedEl.innerHTML = `<div class="p-3 text-xs text-amber-300">No se encontraron noticias para este filtro ahora mismo.</div>`;
      if (typeof window.syncGlobeWithRealNews === "function") window.syncGlobeWithRealNews([]);
      return;
    }

    selectedCardId = currentNewsList[0].id;
    renderFilteredNews();

    if (typeof window.syncGlobeWithRealNews === "function") {
      window.syncGlobeWithRealNews(currentNewsList);
    }
  } catch (e) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-rose-400">Error al consultar /api/news: ${escapeHtml(e.message || e)}</div>`;
  } finally {
    if (btnIcon) btnIcon.classList.remove("animate-spin");
  }
}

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

  if (!currentNewsList.length) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-slate-400">Sin noticias disponibles. Pulsa Actualizar.</div>`;
    return;
  }

  feedEl.innerHTML = currentNewsList.map((it) => {
    const isSel = it.id === selectedCardId;
    const safeId = escapeHtml(it.id);
    const safeRegion = escapeHtml(it.region);
    const safeDate = escapeHtml(it.date);
    const safeTitle = escapeHtml(it.title);
    const safeSummary = escapeHtml(it.summary);
    const safeLink = sanitizeUrl(it.link);

    const imp = (it.impacts && it.impacts[0]) || { label: "Mercado", direction: "neutral" };
    const tagCls = imp.direction === "up"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : imp.direction === "down"
        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
        : "bg-slate-800 text-slate-300 border-slate-700";

    return `
      <article id="real-news-${safeId}" onclick="if (window.selectRealNewsItem) window.selectRealNewsItem('${safeId}', true, false)"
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
        <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-term-border/70">
          <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${tagCls}">${escapeHtml(imp.label)}</span>
          <a href="${safeLink}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()"
            class="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline">Leer ↗</a>
        </div>
      </article>`;
  }).join("");
}

window.addEventListener("DOMContentLoaded", () => {
  loadTopicLists();
  renderCustomTopicsBar();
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
