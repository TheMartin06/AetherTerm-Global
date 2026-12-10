export default async function handler(req, res) {
  const q = (req.query.q || "bolsa mercados").toString().slice(0, 120);
  const hl = (req.query.hl || "es").toString();
  const gl = (req.query.gl || "ES").toString();
  const ceid = (req.query.ceid || "ES:es").toString();

  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(ceid)}`;

  try {
    const response = await fetch(rssUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AetherTermBot/1.0)" }
    });
    if (!response.ok) {
      return res.status(502).json({ error: `Google News HTTP ${response.status}`, items: [] });
    }

    const xml = await response.text();
    const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];

    const decodeEntities = (str) =>
      str
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const extractTag = (block, tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? decodeEntities(m[1]) : "";
    };

    const items = itemBlocks.slice(0, 12).map((block) => ({
      title: extractTag(block, "title"),
      link: extractTag(block, "link") || "#",
      pubDate: extractTag(block, "pubDate"),
      description: extractTag(block, "description")
    })).filter((it) => it.title);

    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error obteniendo RSS", items: [] });
  }
}
