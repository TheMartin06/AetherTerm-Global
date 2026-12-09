async function loadRealNewsWithLinks(topicQuery = "gold silver financial markets", assetName = "Mercados") {
  const feedEl = document.getElementById("news-feed-list");
  if (!feedEl) return;

  feedEl.innerHTML = `<div class="p-3 text-xs font-mono text-cyan-300">Cargando noticias reales (${assetName})...</div>`;

  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(topicQuery + " when:2d")}&hl=es&gl=ES&ceid=ES:es`;
  const proxyUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;

  try {
    const res = await fetch(proxyUrl);
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items.slice(0, 6) : [];

    if (!items.length) {
      feedEl.innerHTML = `<div class="p-3 text-xs text-slate-400">No hay noticias recientes para ${assetName}.</div>`;
      return;
    }

    feedEl.innerHTML = items.map((it) => {
      const safeTitle = (it.title || "Noticia financiera").replace(/</g, "&lt;");
      const safeLink = it.link || "#";
      const safeDate = it.pubDate ? it.pubDate.slice(0, 16) : "Reciente";
      return `
        <article class="p-3 rounded-xl bg-term-card border border-term-border space-y-1.5">
          <div class="text-[10px] font-mono text-slate-400">${safeDate}</div>
          <h4 class="text-xs font-bold text-white leading-snug">${safeTitle}</h4>
          <a href="${safeLink}" target="_blank" rel="noopener noreferrer"
             class="inline-block text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline">
            Leer noticia original ↗
          </a>
        </article>
      `;
    }).join("");
  } catch (e) {
    feedEl.innerHTML = `<div class="p-3 text-xs text-rose-400">Error al consultar prensa en este momento.</div>`;
  }
}

window.addEventListener("DOMContentLoaded", () => {
  loadRealNewsWithLinks("oro plata bolsa mercados", "Panorama actual");
});