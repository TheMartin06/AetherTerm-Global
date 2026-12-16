import { requireOwnerSession } from "../lib/auth.js";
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

function parseRssXml(xml) {
  const itemBlocks = String(xml || "").match(/<item>[\s\S]*?<\/item>/gi) || [];
  const extractTag = (block, tag) => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\/${tag}>`, "i"));
    return m ? decodeEntities(m[1]) : "";
  };

  return itemBlocks
    .map((block) => {
      const rawTitle = extractTag(block, "title");
      const parts = rawTitle.split(" - ");
      const publisher = parts.length > 1 ? parts.pop().trim() : "";
      const cleanTitle = parts.join(" - ").trim() || rawTitle;
      const rawDesc = extractTag(block, "description");
      const descClean = rawDesc && rawDesc.toLowerCase() !== cleanTitle.toLowerCase() ? rawDesc : "";
      return {
        title: cleanTitle,
        publisher,
        link: extractTag(block, "link") || "#",
        pubDate: extractTag(block, "pubDate"),
        description: descClean
      };
    })
    .filter((it) => it.title && !it.title.toLowerCase().includes("google news"));
}

async function fetchRssUrl(rssUrl) {
  try {
    const response = await fetch(rssUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "application/rss+xml, application/xml, text/xml, */*"
      },
      cache: "no-store"
    });
    if (!response.ok) return [];
    const xml = await response.text();
    return parseRssXml(xml);
  } catch (e) {
    return [];
  }
}

async function fetchYahooFinanceNews(queryOrTicker, limit = 8) {
  const q = decodeEntities(queryOrTicker).trim();
  if (!q) return [];
  try {
    const searchUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=2&newsCount=${limit}`;
    const res = await fetch(searchUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      cache: "no-store"
    });
    if (!res.ok) return [];
    const data = await res.json();
    const newsArr = Array.isArray(data?.news) ? data.news : [];
    return newsArr.map((n) => ({
      title: decodeEntities(n.title || ""),
      publisher: decodeEntities(n.publisher || "Yahoo Finance"),
      link: n.link || "#",
      pubDate: n.providerPublishTime ? new Date(n.providerPublishTime * 1000).toUTCString() : "",
      description: ""
    })).filter((it) => it.title);
  } catch (e) {
    return [];
  }
}

function escapeRegex(str) {
  return String(str ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesWholeWord(haystack, needle) {
  const cleanNeedle = String(needle ?? "").trim();
  if (!cleanNeedle) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(cleanNeedle)}(?![\\p{L}\\p{N}])`, "iu");
  return re.test(String(haystack ?? ""));
}

const NOISE_EXCLUSION_TERMS = [
  "Seasonal Returns Chart",
  "faustino oro",
  "campeonato argentino",
  "long beach poly",
  "campeonato estatal cif",
  "f煤tbol americano"
];

function isNoiseHeadline(title, description = "") {
  const hay = `${title} ${description}`;
  return NOISE_EXCLUSION_TERMS.some((term) => matchesWholeWord(hay, term));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido.", items: [] });
  }

  if (!requireOwnerSession(req, res)) return;

  const rawQ = decodeEntities((req.query.q || "bolsa mercados").toString()).replace(/when:\S+/gi, "").trim();
  const ticker = decodeEntities((req.query.ticker || "").toString()).trim();
  if (rawQ.length > 120 || ticker.length > 80) {
    return res.status(400).json({ error: "Consulta de noticias demasiado larga.", items: [] });
  }
  const mode = (req.query.mode || "single").toString().toLowerCase();
  const when = (req.query.when || "2d").toString().toLowerCase() === "7d" ? "7d" : "2d";

  try {
    let merged = [];

    if (mode === "mix") {
      const mixQueries = ["IBEX 35 bolsa", "S&P 500 stock market", "Gold price market", "Eurozone ECB stocks", "Nasdaq tech stocks"];
      const [gMix, yMix] = await Promise.all([
        Promise.all(mixQueries.slice(0, 3).map(mq => fetchRssUrl(`https://news.google.com/rss/search?q=${encodeURIComponent(`${mq} when:${when}`)}&hl=es&gl=ES&ceid=ES:es`))),
        Promise.all(mixQueries.map(mq => fetchYahooFinanceNews(mq, 3)))
      ]);
      const maxLen = 4;
      for (let i = 0; i < maxLen; i++) {
        for (const b of [...gMix, ...yMix]) {
          if (b[i]) merged.push(b[i]);
        }
      }
    } else {
      const googleQuery = rawQ ? `${rawQ} when:${when}` : "";
      const queriesToTry = googleQuery
        ? [
            `https://news.google.com/rss/search?q=${encodeURIComponent(googleQuery)}&hl=es&gl=ES&ceid=ES:es`,
            `https://news.google.com/rss/search?q=${encodeURIComponent(googleQuery)}&hl=en-US&gl=US&ceid=US:en`
          ]
        : [];

      const [googleBatches, yahooByQuery, yahooByTicker] = await Promise.all([
        Promise.all(queriesToTry.map(fetchRssUrl)),
        fetchYahooFinanceNews(rawQ, 6),
        ticker && ticker.toLowerCase() !== rawQ.toLowerCase() ? fetchYahooFinanceNews(ticker, 6) : Promise.resolve([])
      ]);

      const sources = [
        googleBatches[0] || [],
        yahooByTicker,
        yahooByQuery,
        googleBatches[1] || []
      ];
      const maxLen = Math.max(0, ...sources.map((s) => s.length));
      for (let i = 0; i < maxLen; i++) {
        for (const src of sources) {
          if (src[i]) merged.push(src[i]);
        }
      }
    }

    const seen = new Set();
    const deduped = [];
    for (const it of merged) {
      const key = it.title.toLowerCase().slice(0, 52);
      if (!it.title || seen.has(key)) continue;
      if (isNoiseHeadline(it.title, it.description || "")) continue;
      seen.add(key);
      deduped.push(it);
    }

    let items = deduped;
    if (mode !== "mix") {
      const cleanTicker = ticker.replace(/^[A-Z]+:/i, "").replace(/\.[A-Z]+$/i, "").trim().toLowerCase();
      const rawTerms = [
        rawQ.replace(/ (?:acciones|bolsa|cotizaci贸n|cotizacion|mercado|precio del|precio de la) /gi, "").trim().toLowerCase(),
        cleanTicker
      ].filter((t) => t && t.length >= 2);

      if (rawTerms.length > 0) {
        const filtered = deduped.filter((it) => {
          const hay = `${it.title} ${it.description || ""}`;
          return rawTerms.some((term) => matchesWholeWord(hay, term));
        });
        items = filtered.length >= 3 ? filtered : (filtered.length > 0 ? filtered : deduped);
      }
    }

    items = items.slice(0, 20);

    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error obteniendo noticias", items: [] });
  }
}
