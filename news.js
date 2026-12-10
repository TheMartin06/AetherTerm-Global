const TOPICS_STORAGE_KEY = "aetherterm_user_topics_v1";
const BLOCKED_STORAGE_KEY = "aetherterm_blocked_topics_v1";

let activeTopics = [];
let blockedTopics = [];
let currentNewsList = [];
let selectedTopicFilter = "ALL";
let seenNewsKeys = new Set();

function loadTopicLists() {
  try {
    const saved = JSON.parse(localStorage.getItem(TOPICS_STORAGE_KEY) || "null");
    activeTopics = Array.isArray(saved) && saved.length ? saved : ["Oro", "Plata", "Indra"];
  } catch (e) { activeTopics = ["Oro", "Plata", "Indra"]; }
  try {
    const blocked = JSON.parse(localStorage.getItem(BLOCKED_STORAGE_KEY) || "[]");
    blockedTopics = Array.isArray(blocked) ? blocked : [];
  } catch (e) { blockedTopics = []; }
}

function saveTopicLists() {
  try {
    localStorage.setItem(TOPICS_STORAGE_KEY, JSON.stringify(activeTopics));
    localStorage.setItem(BLOCKED_STORAGE_KEY, JSON.stringify(blockedTopics));
  } catch (e) {}
}

function getGeminiKeySafe() {
  try { return (localStorage.getItem("aetherterm_gemini_api_key_v1") || "").trim(); } catch (e) { return ""; }
}

function renderCustomTopicsBar() {
  const bar = document.getElementById("custom-topics-bar");
  if (!bar) return;

  const btns = activeTopics.map((t) => {
    const sel = selectedTopicFilter.toLowerCase() === t.toLowerCase();
    const esc = t.replace(/'/g, "\\'");
    return `<span class="inline-flex items-center gap-1 rounded-md border text-[10px] font-semibold ${sel ? "bg-cyan-500 text-slate-950 border-cyan-400" : "bg-term-bg text-slate-200 border-term-border"}">
      <button type="button" onclick="selectTopicFilter('${esc}')" class="px-2 py-0.5">${t}</button>
      <button type="button" onclick="removeTopic('${esc}')" class="pr-1.5 py-0.5 text-rose-400 hover:text-rose-200 font-bold">×</button>
    </span>`;
  }).join("");

  bar.innerHTML = `
    <div class="flex flex-wrap items-center gap-1 mb-1.5">
      <button type="button" onclick="selectTopicFilter('ALL')" class="px-2 py-0.5 rounded-md text-[10px] font-bold ${selectedTopicFilter === "ALL" ? "bg-cyan-500 text-slate-950" : "bg-term-bg text-slate-300 border border-term-border"}">Todas</button>
      ${btns}
    </div>
    <div class="flex gap-1">
      <input id="new-topic-input" type="text" placeholder="Añadir activo o tema..." class="flex-1 bg-term-bg border border-term-border focus:border-cyan-400 rounded-md px-2 py-1 text-[10px] text-white placeholder-slate-500 outline-none" />
      <button type="button" onclick="addUserTopic()" class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px]">+ Añadir</button>
    </div>`;
}

function addUserTopic() {
  const inp = document.getElementById("new-topic-input");
  const clean = (inp?.value || "").trim();
  if (!clean) return;
  blockedTopics = blockedTopics.filter((b) => b.toLowerCase() !== clean.toLowerCase());
  if (!activeTopics.some((t) => t.toLowerCase() === clean.toLowerCase())) activeTopics.push(clean);
  saveTopicLists();
  inp.value = "";
  renderCustomTopicsBar();
  fetchFreshNews(true);
}

function removeTopic(topic) {
  activeTopics = activeTopics.filter((t) => t.toLowerCase() !== topic.toLowerCase());
  if (!blockedTopics.some((b) => b.toLowerCase() === topic.toLowerCase())) blockedTopics.push(topic.toLowerCase());
  if (selectedTopicFilter.toLowerCase() === topic.toLowerCase()) selectedTopicFilter = "ALL";
  saveTopicLists();
  renderCustomTopicsBar();
  renderFilteredNews();
}

function selectTopicFilter(val) {
  selectedTopicFilter = val;
  renderCustomTopicsBar();
  fetchFreshNews(false);
}

function isBlockedByUser(text) {
  const lower = (text || "").toLowerCase();
  return blockedTopics.some((b) => b && lower.includes(b.toLowerCase()));
}

function cleanSnippet(raw) {
  const txt = (raw || "").replace(/\s+/g, " ").trim();
  return txt.length > 160 ? `${txt.slice(0, 157)}...` : txt;
}

async function summarizeWithGemini(articles) {
  const key = getGeminiKeySafe();
  if (!key || !articles.length) return null;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Resume cada noticia en 1-2 frases en español y traduce el título al español si está en inglés. Devuelve JSON array [{"idx":0,"titleEs":"","summaryEs":""}]:\n${JSON.stringify(articles.map((a, idx) => ({ idx, title: a.title, desc: a.snippet })))}` }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

async function queryLocalApiNews(q, hl, gl, ceid) {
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

async function fetchFreshNews(forceNew = false) {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;
  if (forceNew) seenNewsKeys.clear();
  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300 animate-pulse">Cargando noticias desde /api/news...</div>`;

  const mainTerm = selectedTopicFilter !== "ALL"
    ? selectedTopicFilter
    : (activeTopics.length ? activeTopics.join(" OR ") : "bolsa mercados");

  try {
    let items = await queryLocalApiNews(`${mainTerm} economia bolsa`, "es", "ES", "ES:es");
    if (!items.length) {
      items = await queryLocalApiNews("mercados financieros bolsa economia", "es", "ES", "ES:es");
    }

    const picked = [];
    for (const it of items) {
      const title = (it.title || "").trim();
      const snippet = cleanSnippet(it.description || "");
      const k = title.toLowerCase().slice(0, 40);
      if (!title || seenNewsKeys.has(k) || isBlockedByUser(`${title} ${snippet}`)) continue;
      seenNewsKeys.add(k);
      picked.push({
        title,
        snippet: snippet || "Artículo reciente de prensa económica. Abre el enlace para leer los detalles.",
        link: it.link || "#",
        date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
      });
      if (picked.length >= 6) break;
    }

    const ai = await summarizeWithGemini(picked);
    currentNewsList = picked.map((art, i) => {
      const m = Array.isArray(ai) ? ai.find((x) => x.idx === i) : null;
      return { title: m?.titleEs || art.title, summary: m?.summaryEs || art.snippet, link: art.link, date: art.date };
    });

    if (!currentNewsList.length) {
      feedEl.innerHTML = `<div class="p-3 text-xs text-amber-300">No se encontraron noticias para este tema ahora mismo. Pulsa actualizar.</div>`;
      return;
    }

    renderFilteredNews();
  } catch (e) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-rose-400">Error al consultar /api/news: ${e.message || e}</div>`;
  }
}

function renderFilteredNews() {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;
  const visible = currentNewsList.filter((it) => !isBlockedByUser(`${it.title} ${it.summary}`));
  if (!visible.length) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-slate-400">Las noticias recibidas coincidían con algún tema borrado. Pulsa actualizar.</div>`;
    return;
  }
  feedEl.innerHTML = visible.map((it) => `
    <article class="p-3 rounded-xl bg-term-card border border-term-border space-y-1.5">
      <div class="text-[10px] font-mono text-slate-400">${it.date}</div>
      <h4 class="text-xs font-bold text-white leading-snug">${it.title}</h4>
      <p class="text-[11px] text-slate-300 leading-relaxed">${it.summary}</p>
      <a href="${it.link}" target="_blank" rel="noopener noreferrer" class="inline-block text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline">Leer noticia original ↗</a>
    </article>`).join("");
}

window.addEventListener("DOMContentLoaded", () => {
  loadTopicLists();
  renderCustomTopicsBar();
  fetchFreshNews(false);
  const aiBtn = document.getElementById("btn-ai-refresh");
  if (aiBtn) {
    aiBtn.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); fetchFreshNews(true); };
  }
});
