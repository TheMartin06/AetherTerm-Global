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

export function sanitizeNewsUrl(rawUrl) {
  const text = String(rawUrl ?? "").trim();
  if (!text) return "#";
  try {
    const parsed = new URL(text);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      return "#";
    }
    return parsed.href;
  } catch {
    return "#";
  }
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
        link: sanitizeNewsUrl(extractTag(block, "link")),
        pubDate: extractTag(block, "pubDate"),
        description: descClean
      };
    })
    .filter((it) => it.title && !it.title.toLowerCase().includes("google news"));
}

function recordNewsProviderAttempt(diagnostics, provider, state, itemCount = 0, statusCode = null) {
  if (!Array.isArray(diagnostics)) return;
  diagnostics.push({
    provider,
    state,
    itemCount: Number.isSafeInteger(itemCount) && itemCount >= 0 ? itemCount : 0,
    statusCode: Number.isInteger(statusCode) ? statusCode : null
  });
}

async function fetchRssUrl(rssUrl, diagnostics = null) {
  try {
    const response = await fetch(rssUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept": "application/rss+xml, application/xml, text/xml, */*"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      recordNewsProviderAttempt(diagnostics, "Google News RSS", "error", 0, response.status);
      return [];
    }
    const xml = await response.text();
    const items = parseRssXml(xml);
    recordNewsProviderAttempt(diagnostics, "Google News RSS", items.length ? "ready" : "empty", items.length);
    return items;
  } catch (e) {
    recordNewsProviderAttempt(diagnostics, "Google News RSS", "error");
    return [];
  }
}

async function fetchYahooFinanceNews(queryOrTicker, limit = 8, diagnostics = null) {
  const q = decodeEntities(queryOrTicker).trim();
  if (!q) return [];
  try {
    const searchUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=2&newsCount=${limit}`;
    const res = await fetch(searchUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) {
      recordNewsProviderAttempt(diagnostics, "Yahoo Finance", "error", 0, res.status);
      return [];
    }
    const data = await res.json();
    const newsArr = Array.isArray(data?.news) ? data.news : [];
    const items = newsArr.map((n) => ({
      title: decodeEntities(n.title || ""),
      publisher: decodeEntities(n.publisher || "Yahoo Finance"),
      link: sanitizeNewsUrl(n.link),
      pubDate: n.providerPublishTime ? new Date(n.providerPublishTime * 1000).toUTCString() : "",
      description: ""
    })).filter((it) => it.title);
    recordNewsProviderAttempt(diagnostics, "Yahoo Finance", items.length ? "ready" : "empty", items.length);
    return items;
  } catch (e) {
    recordNewsProviderAttempt(diagnostics, "Yahoo Finance", "error");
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
  "fútbol americano"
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
    const diagnostics = [];

    if (mode === "mix") {
      const mixQueries = ["IBEX 35 bolsa", "S&P 500 stock market", "Gold price market", "Eurozone ECB stocks", "Nasdaq tech stocks"];
      const [gMix, yMix] = await Promise.all([
        Promise.all(mixQueries.slice(0, 3).map((mq) =>
          fetchRssUrl(`https://news.google.com/rss/search?q=${encodeURIComponent(`${mq} when:${when}`)}&hl=es&gl=ES&ceid=ES:es`, diagnostics)
        )),
        Promise.all(mixQueries.map((mq) => fetchYahooFinanceNews(mq, 3, diagnostics)))
      ]);
      const maxLen = 4;
      for (let i = 0; i < maxLen; i++) {
        for (const batch of [...gMix, ...yMix]) {
          if (batch[i]) merged.push(batch[i]);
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
        Promise.all(queriesToTry.map((url) => fetchRssUrl(url, diagnostics))),
        fetchYahooFinanceNews(rawQ, 6, diagnostics),
        ticker && ticker.toLowerCase() !== rawQ.toLowerCase()
          ? fetchYahooFinanceNews(ticker, 6, diagnostics)
          : Promise.resolve([])
      ]);

      const sources = [
        googleBatches[0] || [],
        yahooByTicker,
        yahooByQuery,
        googleBatches[1] || []
      ];
      const maxLen = Math.max(0, ...sources.map((items) => items.length));
      for (let i = 0; i < maxLen; i++) {
        for (const items of sources) {
          if (items[i]) merged.push(items[i]);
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
        rawQ.replace(/ (?:acciones|bolsa|cotización|cotizacion|mercado|precio del|precio de la) /gi, "").trim().toLowerCase(),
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

    const requestedCount = diagnostics.length;
    const failedCount = diagnostics.filter((entry) => entry.state === "error").length;
    const successfulCount = diagnostics.filter((entry) => entry.state !== "error").length;
    const uniqueProviders = [...new Set(diagnostics.map((entry) => entry.provider))];
    const coverageState = requestedCount === 0
      ? "not_requested"
      : failedCount === 0
        ? (items.length ? "ready" : "empty")
        : (successfulCount === 0 ? "error" : "partial");
    const coverageSummary = coverageState === "ready"
      ? "Se han recibido titulares desde las fuentes consultadas."
      : coverageState === "empty"
        ? "Las fuentes consultadas han respondido, pero no hay titulares para esta búsqueda y ventana temporal."
        : coverageState === "partial"
          ? "Solo algunas consultas de noticias han respondido. Los titulares disponibles se conservan; la cobertura puede estar incompleta."
          : coverageState === "error"
            ? "Ninguna de las consultas de noticias ha respondido correctamente."
            : "No se ha solicitado ninguna fuente de noticias.";
    const latestPublishedAtMs = items.reduce((latest, item) => {
      const timestamp = Date.parse(String(item.pubDate || ""));
      return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
    }, 0);

    return res.status(200).json({
      items,
      coverage: {
        state: coverageState,
        source: uniqueProviders.join(" · ") || "Fuentes de noticias",
        updatedAt: new Date().toISOString(),
        coveredTo: latestPublishedAtMs > 0 ? new Date(latestPublishedAtMs).toISOString() : null,
        recordCount: items.length,
        recordNoun: "noticia",
        recordNounPlural: "noticias",
        requestedPeriod: when,
        reasonCodes: failedCount ? ["news_provider_request_failed"] : [],
        retryable: failedCount > 0,
        summary: coverageSummary
      },
      diagnostics: {
        requestedCount,
        successfulCount,
        failedCount
      }
    });
  } catch {
    return res.status(500).json({
      error: "Error obteniendo noticias.",
      items: [],
      coverage: {
        state: "error",
        source: "Fuentes de noticias",
        recordCount: null,
        requestedPeriod: when,
        retryable: true,
        summary: "No se pudo completar la consulta de noticias."
      }
    });
  }
}
