function decodeEntities(str) {
  let out = String(str ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ");

  // Decodificar entidades numéricas y hexadecimales
  out = out
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code) || 32))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16) || 32));

  // Repetir reemplazo de entidades con nombre (&nbsp;, &amp;, etc.) por si vienen doblemente codificadas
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

function buildSmartQuery(rawQ) {
  const cleaned = decodeEntities(rawQ).slice(0, 100).trim();
  if (!cleaned) return "bolsa mercados financieros when:2d";
  if (/when:/i.test(cleaned)) return cleaned;

  // Si es un ticker corto de 1-4 letras (ej. O, T, ADC, MO, BKT), añadir contexto de bolsa/acciones para evitar ruido deportivo o local
  const isShortTicker = /^[A-Za-z0-9.^-]{1,4}$/.test(cleaned);
  if (isShortTicker) {
    return `${cleaned} (stock OR shares OR bolsa OR accion OR dividend) when:3d`;
  }
  return `${cleaned} when:2d`;
}

export default async function handler(req, res) {
  const rawQ = (req.query.q || "bolsa mercados").toString();
  const q = buildSmartQuery(rawQ);
  const hl = (req.query.hl || "es").toString();
  const gl = (req.query.gl || "ES").toString();
  const ceid = (req.query.ceid || "ES:es").toString();

  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(ceid)}`;

  try {
    const response = await fetch(rssUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AetherTermBot/1.4)" },
      cache: "no-store"
    });
    if (!response.ok) {
      return res.status(502).json({ error: `Google News HTTP ${response.status}`, items: [] });
    }

    const xml = await response.text();
    const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];

    const extractTag = (block, tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\s\S]*?)<\/${tag}>`, "i"));
      return m ? decodeEntities(m[1]) : "";
    };

    const items = itemBlocks.map((block) => ({
      title: extractTag(block, "title"),
      link: extractTag(block, "link") || "#",
      pubDate: extractTag(block, "pubDate"),
      description: extractTag(block, "description")
    }))
      .filter((it) => it.title)
      .sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0))
      .slice(0, 12);

    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error obteniendo RSS", items: [] });
  }
}
