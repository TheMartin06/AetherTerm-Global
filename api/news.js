function decodeXml(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(xmlText) {
  const items = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match;

  while ((match = itemRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i);
    const descMatch = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i);
    const sourceMatch = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i);

    const rawTitle = decodeXml(titleMatch ? titleMatch[1] : "");
    let title = rawTitle;
    let publisher = decodeXml(sourceMatch ? sourceMatch[1] : "");

    if (!publisher && rawTitle.includes(" - ")) {
      const parts = rawTitle.split(" - ");
      publisher = parts.pop().trim();
      title = parts.join(" - ").trim();
    }

    const link = decodeXml(linkMatch ? linkMatch[1] : "");
    const pubDate = decodeXml(pubDateMatch ? pubDateMatch[1] : "");
    const description = decodeXml(descMatch ? descMatch[1] : "");

    if (title) {
      items.push({
        title,
        publisher: publisher || "Google News",
        link,
        pubDate,
        description
      });
    }
  }

  return items;
}

async function fetchGoogleNewsRss(queryStr, hl = "es", gl = "ES", ceid = "ES:es") {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(queryStr)}&hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(gl)}&ceid=${encodeURIComponent(ceid)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; AetherTerm/1.8)"
    }
  });
  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssItems(xml);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method !== "GET") {
    return res.status(405).json({ items: [], error: "Método no permitido" });
  }

  const q = String(req.query?.q || "mercados financieros").trim();
  const mode = String(req.query?.mode || "single").trim().toLowerCase();
  const rawWhen = String(req.query?.when || "2d").trim().toLowerCase();
  const when = rawWhen === "7d" ? "7d" : "2d";

  try {
    if (mode === "mix") {
      const queries = [
        `IBEX 35 bolsa mercados when:${when}`,
        `Wall Street S&P 500 Nasdaq when:${when}`,
        `oro plata materias primas mercado when:${when}`
      ];

      const batches = await Promise.all(
        queries.map((qry) => fetchGoogleNewsRss(qry).catch(() => []))
      );

      const seen = new Set();
      const merged = [];
      for (const list of batches) {
        for (const it of list) {
          const key = it.title.toLowerCase().slice(0, 60);
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(it);
          }
        }
      }

      return res.status(200).json({ when, items: merged.slice(0, 12) });
    }

    const singleQuery = `${q} bolsa OR mercado OR acciones when:${when}`;
    const items = await fetchGoogleNewsRss(singleQuery);
    return res.status(200).json({ when, items: items.slice(0, 12) });
  } catch (err) {
    return res.status(500).json({
      items: [],
      error: err?.message || "Error consultando noticias"
    });
  }
}
