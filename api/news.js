function decodeEntities(str) {
  let out = String(str ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ");

  out = out
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code) || 32))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16) || 32));

  for (let pass = 0; pass < 3; pass++) {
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

function buildCleanQuery(rawQ, lang = "es") {
  const cleaned = decodeEntities(rawQ).replace(/when:\S+/gi, "").trim().slice(0, 90);
  if (!cleaned) {
    return lang === "en" ? "stock market finance when:3d" : "bolsa mercados financieros when:3d";
  }

  // Si es un ticker corto (1-4 letras), añadir una palabra de contexto simple sin paréntesis
  if (/^[A-Za-z0-9.^-]{1,4}$/.test(cleaned)) {
    return lang === "en" ? `${cleaned} stock market when:5d` : `${cleaned} bolsa accion when:5d`;
  }
  return `${cleaned} when:4d`;
}

async function fetchRss(queryStr, hl, gl, ceid) {
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(queryStr)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(ceid)}`;
  const response = await fetch(rssUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AetherTermBot/1.6)" },
    cache: "no-store"
  });
  if (!response.ok) return [];
  const xml = await response.text();
  const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];

  const extractTag = (block, tag) => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\s\S]*?)<\/${tag}>`, "i"));
    return m ? decodeEntities(m[1]) : "";
  };

  return itemBlocks
    .map((block) => ({
      title: extractTag(block, "title"),
      link: extractTag(block, "link") || "#",
      pubDate: extractTag(block, "pubDate"),
      description: extractTag(block, "description")
    }))
    .filter((it) => it.title)
    .sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0))
    .slice(0, 10);
}

export default async function handler(req, res) {
  const rawQ = (req.query.q || "bolsa mercados").toString();
  const hl = (req.query.hl || "es").toString();
  const gl = (req.query.gl || "ES").toString();
  const ceid = (req.query.ceid || "ES:es").toString();

  try {
    // 1) Consulta en idioma solicitado (por defecto ES)
    let items = await fetchRss(buildCleanQuery(rawQ, "es"), hl, gl, ceid);

    // 2) Si no hay resultados en español, probar en inglés (muy útil para valores de EE. UU. o tickers)
    if (!items.length) {
      items = await fetchRss(buildCleanQuery(rawQ, "en"), "en-US", "US", "US:en");
    }

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error obteniendo RSS", items: [] });
  }
}
