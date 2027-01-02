import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function loadNewsServiceWithFetch(fetchImpl) {
  const code = readFileSync(new URL("./news-context-service.js", import.meta.url), "utf8");
  const windowObj = {};
  const fn = new Function("window", "fetch", "URL", "URLSearchParams", code);
  fn(windowObj, fetchImpl, URL, URLSearchParams);
  return windowObj.AetherNewsService;
}

test("Fase C: taxonomía contextual BBVA y PEP sin mezclar empresa, sector, mercado ni macro", () => {
  const svc = loadNewsServiceWithFetch(async () => ({ ok: true, json: async () => ({ items: [] }) }));
  const bbva = svc.getAssetNewsContexts({ ticker: "BBVA", rawTicker: "BBVAe_EQ", tvSymbol: "BME:BBVA", yahooTicker: "BBVA.MC", newsQuery: "BBVA" });
  const pep = svc.getAssetNewsContexts({ ticker: "PEP", rawTicker: "PEP_US_EQ", tvSymbol: "NASDAQ:PEP", yahooTicker: "PEP", newsQuery: "PepsiCo" });
  assert.equal(bbva.company.query, "BBVA");
  assert.equal(bbva.company.ticker, "BBVA.MC");
  assert.equal(bbva.sector.label, "Banca europea");
  assert.equal(bbva.market.label, "España · IBEX 35");
  assert.equal(bbva.macro.label, "BCE y Eurozona");
  assert.equal(pep.company.query, "PepsiCo");
  assert.equal(pep.sector.label, "Consumo defensivo");
  assert.equal(pep.market.label, "EE. UU. · S&P 500");
  assert.equal(pep.macro.label, "Fed e inflación EE. UU.");
});

test("Fase C: deduplicación en vuelo, caché 5 min, retención de válidos ante HTTP 429/500 y diferenciación vacío vs error", async () => {
  let calls = 0;
  let mode = "ok";
  const svc = loadNewsServiceWithFetch(async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    if (mode === "429") return { ok: false, status: 429, json: async () => ({}) };
    if (mode === "empty") return { ok: true, status: 200, json: async () => ({ items: [], coverage: { state: "empty", source: "Google News RSS" } }) };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          { title: "BBVA presenta resultados récord", publisher: "EFE", link: "https://example.com/1", pubDate: "2027-01-02" },
          { title: "BBVA presenta resultados récord", publisher: "Dupe", link: "https://example.com/2", pubDate: "2027-01-02" },
          { title: "Malicious link filtered", publisher: "X", link: "javascript:alert(1)", pubDate: "2027-01-02" }
        ],
        coverage: { state: "ready", source: "Google News RSS · Yahoo Finance" }
      })
    };
  });

  const req = { scope: "company", scopeLabel: "Empresa", label: "BBVA", query: "BBVA", ticker: "BBVA.MC", mode: "single", when: "7d" };
  const [a, b] = await Promise.all([svc.fetchScopedNews(req), svc.fetchScopedNews(req)]);
  assert.equal(calls, 1, "Peticiones concurrentes idénticas deben coalescerse en 1 sola llamada");
  assert.equal(a.items.length, 2, "Debe deduplicar titulares repetidos");
  assert.equal(b.items[1].link, "#", "Debe neutralizar URLs no http/https");

  const c = await svc.fetchScopedNews(req);
  assert.equal(calls, 1, "Caché en memoria debe responder sin volver a llamar a /api/news");
  assert.equal(c.fromCache, true);

  mode = "429";
  const errRes = await svc.fetchScopedNews(req, { force: true });
  assert.equal(errRes.state, "error");
  assert.equal(errRes.errorKind, "rate_limit");
  assert.equal(errRes.retained, true, "Debe conservar los últimos titulares válidos ante error HTTP 429");
  assert.equal(errRes.items.length, 2);
  assert.doesNotMatch(errRes.message, /\{|\}|stack|quota/i, "No debe exponer JSON técnico");

  mode = "empty";
  const emptyRes = await svc.fetchScopedNews({ ...req, query: "INEXISTENTE_XYZ", ticker: "XYZ" });
  assert.equal(emptyRes.state, "empty");
  assert.equal(emptyRes.items.length, 0);
});

test("Fase C: news.js sanitiza errores crudos de Gemini (429/503/JSON)", () => {
  const src = readFileSync(new URL("./news.js", import.meta.url), "utf8");
  const m = src.match(/function formatUserFriendlyAiError\(rawError\)\s*\{[\s\S]*?\n\}/);
  assert.ok(m, "Debe existir formatUserFriendlyAiError");
  const fn = new Function(`${m[0]}; return formatUserFriendlyAiError;`)();
  const r429 = fn('HTTP 429 — { "error": { "code": 429, "message": "You exceeded your current quota" } }');
  const r503 = fn('HTTP 503 — { "error": { "code": 503, "message": "high demand" } }');
  assert.doesNotMatch(r429, /\{|\}|429|quota/i);
  assert.doesNotMatch(r503, /\{|\}|503|demand/i);
  assert.match(r429, /límite de uso/i);
  assert.match(r503, /saturado/i);
});

test("Auditoría integral v1.16: inferencia genérica para activos arbitrarios y mapeo geográfico al Globo 3D", () => {
  const svc = loadNewsServiceWithFetch(async () => ({ ok: true, json: async () => ({ items: [] }) }));
  const arbitraryDe = svc.getAssetNewsContexts({ ticker: "ALV", rawTicker: "ALVd_EQ", tvSymbol: "XETR:ALV", yahooTicker: "ALV.DE", newsQuery: "Allianz" });
  assert.equal(arbitraryDe.market.label, "Europa · Euro Stoxx");
  assert.equal(arbitraryDe.macro.label, "BCE y Eurozona");
  assert.equal(arbitraryDe.sector.label, "Mercado bursátil");

  const globeItems = svc.toGlobeNewsItems({
    scopeLabel: "Mercado",
    items: [
      { title: "IBEX 35 lidera las subidas en Madrid", publisher: "EFE", link: "https://example.com/es", pubDate: "2027-01-02" },
      { title: "FTSE 100 avanza en Londres tras datos del BoE", publisher: "Reuters", link: "https://example.com/uk", pubDate: "2027-01-02" }
    ]
  }, { scope: "markets", subKey: "es", label: "España · IBEX 35" });
  assert.equal(globeItems.length, 2);
  assert.equal(globeItems[0].region, "Madrid · España");
  assert.equal(globeItems[1].region, "Londres · Reino Unido");
  assert.equal(globeItems[1].hubKey, "LONDON");
});

test("Iteración Preview real: stripHtmlAndNormalizeText y toGlobeNewsItems eliminan HTML/entidades RSS y validan URLs", () => {
  const svc = loadNewsServiceWithFetch(async () => ({ ok: true, json: async () => ({ items: [] }) }));
  const dirty = '&lt;a href="https://news.google.com/rss/x" target="_blank"&gt;Titular limpio&lt;/a&gt;&nbsp;&lt;font color="#6f6f6f"&gt;Reuters&lt;/font&gt;<script>alert(1)</script>';
  const cleaned = svc.stripHtmlAndNormalizeText(dirty);
  assert.equal(cleaned, "Titular limpio Reuters");
  assert.doesNotMatch(cleaned, /<|>|&lt;|&gt;|script|font|href/i);

  const mapped = svc.toGlobeNewsItems({
    scopeLabel: "Global",
    items: [{
      title: "&lt;b&gt;Mercado europeo&lt;/b&gt; cierra al alza",
      publisher: "EFE",
      description: dirty,
      link: "javascript:alert(1)",
      pubDate: "2027-01-02T12:00:00Z"
    }]
  }, { scope: "global", label: "Global" });
  assert.equal(mapped[0].title, "Mercado europeo cierra al alza");
  assert.equal(mapped[0].summary, "Titular limpio Reuters");
  assert.equal(mapped[0].link, "#");
});
