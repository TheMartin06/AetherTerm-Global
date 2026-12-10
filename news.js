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
    activeTopics = Array.isArray(saved) && saved.length
      ? saved
      : ["Oro", "Plata", "Indra", "Bolsa", "Energía"];
  } catch (e) {
    activeTopics = ["Oro", "Plata", "Indra", "Bolsa", "Energía"];
  }

  try {
    const blocked = JSON.parse(localStorage.getItem(BLOCKED_STORAGE_KEY) || "[]");
    blockedTopics = Array.isArray(blocked) ? blocked : [];
  } catch (e) {
    blockedTopics = [];
  }
}

function saveTopicLists() {
  try {
    localStorage.setItem(TOPICS_STORAGE_KEY, JSON.stringify(activeTopics));
    localStorage.setItem(BLOCKED_STORAGE_KEY, JSON.stringify(blockedTopics));
  } catch (e) {}
}

function getGeminiKeySafe() {
  try {
    return (localStorage.getItem("aetherterm_gemini_api_key_v1") || "").trim();
  } catch (e) {
    return "";
  }
}

function renderCustomTopicsBar() {
  const bar = document.getElementById("custom-topics-bar");
  if (!bar) return;

  const topicButtons = activeTopics.map((topic) => {
    const isSel = selectedTopicFilter.toLowerCase() === topic.toLowerCase();
    return `
      <span class="inline-flex items-center gap-1 rounded-md border text-[10px] font-semibold ${
        isSel
          ? "bg-cyan-500 text-slate-950 border-cyan-400"
          : "bg-term-bg text-slate-200 border-term-border"
      }">
        <button type="button" onclick="selectTopicFilter('${topic.replace(/'/g, "\\'")}')" class="px-2 py-0.5">
          ${topic}
        </button>
        <button type="button" title="Borrar y ocultar noticias de ${topic}"
          onclick="removeTopic('${topic.replace(/'/g, "\\'")}')"
          class="pr-1.5 py-0.5 text-rose-400 hover:text-rose-200 font-bold">
          ×
        </button>
      </span>
    `;
  }).join("");

  bar.innerHTML = `
    <div class="flex flex-wrap items-center gap-1 mb-1.5">
      <button type="button" onclick="selectTopicFilter('ALL')"
        class="px-2 py-0.5 rounded-md text-[10px] font-bold ${
          selectedTopicFilter === "ALL"
            ? "bg-cyan-500 text-slate-950"
            : "bg-term-bg text-slate-300 border border-term-border"
        }">
        Todas
      </button>
      ${topicButtons}
    </div>
    <div class="flex gap-1">
      <input id="new-topic-input" type="text" placeholder="Añadir activo o tema (ej. Cobre, Tesla)..."
        class="flex-1 bg-term-bg border border-term-border focus:border-cyan-400 rounded-md px-2 py-1 text-[10px] text-white placeholder-slate-500 outline-none" />
      <button type="button" onclick="addUserTopic()"
        class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px]">
        + Añadir
      </button>
    </div>
  `;
}

function addUserTopic() {
  const input = document.getElementById("new-topic-input");
  if (!input) return;
  const clean = input.value.trim();
  if (!clean) return;

  blockedTopics = blockedTopics.filter((b) => b.toLowerCase() !== clean.toLowerCase());
  if (!activeTopics.some((t) => t.toLowerCase() === clean.toLowerCase())) {
    activeTopics.push(clean);
  }
  saveTopicLists();
  input.value = "";
  renderCustomTopicsBar();
  fetchFreshNews(true);
}

function removeTopic(topic) {
  activeTopics = activeTopics.filter((t) => t.toLowerCase() !== topic.toLowerCase());
  if (!blockedTopics.some((b) => b.toLowerCase() === topic.toLowerCase())) {
    blockedTopics.push(topic.toLowerCase());
  }
  if (selectedTopicFilter.toLowerCase() === topic.toLowerCase()) {
    selectedTopicFilter = "ALL";
  }
  saveTopicLists();
  renderCustomTopicsBar();
  renderFilteredNews();
}

function selectTopicFilter(filterVal) {
  selectedTopicFilter = filterVal;
  renderCustomTopicsBar();
  renderFilteredNews();
}

function isBlockedByUser(text) {
  const lower = (text || "").toLowerCase();
  return blockedTopics.some((b) => b && lower.includes(b.toLowerCase()));
}

function cleanSnippet(rawHtmlOrText) {
  const txt = (rawHtmlOrText || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  return txt.length > 165 ? `${txt.slice(0, 162)}...` : txt;
}

async function summarizeWithGeminiIfAvailable(articles) {
  const key = getGeminiKeySafe();
  if (!key || !articles.length) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
  const prompt = `Resume cada titular de prensa financiera en 1 o 2 frases breves y claras en español (sin inventar datos). Si está en inglés, traduce el título al español. Devuelve JSON array con objetos {"idx":0,"titleEs":"","summaryEs":""}:\n${JSON.stringify(
    articles.map((a, idx) => ({ idx, title: a.title, desc: a.snippet }))
  )}`;

  try {
    const res = await fetch(url, {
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

async function queryGoogleNews(queryText, hl, gl, ceid) {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(queryText + " when:2d")}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
  const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.items) ? data.items : [];
}

async function fetchFreshNews(forceNewBatch = false) {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  if (forceNewBatch) {
    seenNewsKeys.clear();
  }

  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300 animate-pulse">Buscando noticias nuevas en prensa...</div>`;

  const focusTerms = selectedTopicFilter !== "ALL"
    ? selectedTopicFilter
    : (activeTopics.length ? activeTopics.join(" OR ") : "mercados financieros oro plata bolsa");

  try {
    const [esItems, enItems] = await Promise.allSettled([
      queryGoogleNews(`${focusTerms} economia bolsa`, "es", "ES", "ES:es"),
      queryGoogleNews(`${focusTerms} markets commodities`, "en-US", "US", "US:en")
    ]);

    const combined = [
      ...(esItems.status === "fulfilled" ? esItems.value : []),
      ...(enItems.status === "fulfilled" ? enItems.value : [])
    ];

    const freshCandidates = [];
    for (const it of combined) {
      const titleClean = (it.title || "").trim();
      const snippetClean = cleanSnippet(it.description || it.content || "");
      const dedupKey = titleClean.toLowerCase().slice(0, 42);

      if (!titleClean || seenNewsKeys.has(dedupKey)) continue;
      if (isBlockedByUser(`${titleClean} ${snippetClean}`)) continue;

      seenNewsKeys.add(dedupKey);
      freshCandidates.push({
        title: titleClean,
        snippet: snippetClean || `Artículo publicado en ${(it.pubDate || "fuente reciente").slice(0, 16)}.`,
        link: it.link || "#",
        date: it.pubDate ? it.pubDate.slice(0, 16) : "Reciente"
      });

      if (freshCandidates.length >= 7) break;
    }

    const aiSummaries = await summarizeWithGeminiIfAvailable(freshCandidates);

    currentNewsList = freshCandidates.map((art, i) => {
      const aiMatch = Array.isArray(aiSummaries) ? aiSummaries.find((x) => x.idx === i) : null;
      return {
        title: aiMatch?.titleEs || art.title,
        summary: aiMatch?.summaryEs || art.snippet,
        link: art.link,
        date: art.date
      };
    });

    renderFilteredNews();
  } catch (e) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-rose-400">No se pudieron obtener noticias ahora mismo. Inténtalo de nuevo.</div>`;
  }
}

function renderFilteredNews() {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  const visible = currentNewsList.filter((item) => !isBlockedByUser(`${item.title} ${item.summary}`));

  if (!visible.length) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-slate-400">No hay noticias disponibles con este filtro. Pulsa actualizar para buscar nuevas.</div>`;
    return;
  }

  feedEl.innerHTML = visible.map((it) => `
    <article class="p-3 rounded-xl bg-term-card border border-term-border space-y-1.5">
      <div class="text-[10px] font-mono text-slate-400">${it.date}</div>
      <h4 class="text-xs font-bold text-white leading-snug">${it.title}</h4>
      <p class="text-[11px] text-slate-300 leading-relaxed">${it.summary}</p>
      <a href="${it.link}" target="_blank" rel="noopener noreferrer"
         class="inline-block text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline">
        Leer noticia original ↗
      </a>
    </article>
  `).join("");
}

window.addEventListener("DOMContentLoaded", () => {
  loadTopicLists();
  renderCustomTopicsBar();
  fetchFreshNews(false);

  const aiBtn = document.getElementById("btn-ai-refresh");
  if (aiBtn) {
    aiBtn.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      fetchFreshNews(true);
    };
  }
});
