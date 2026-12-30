import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";
import newsHandler from "./api/news.js";

const authEnv = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

async function withAuthEnv(callback) {
  const previous = Object.fromEntries(
    Object.keys(authEnv).map((key) => [key, process.env[key]])
  );
  for (const [key, value] of Object.entries(authEnv)) process.env[key] = value;
  try {
    await callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function makeRequest(query = {}) {
  const token = createSessionToken({
    sub: "auth0|owner",
    email: "owner@example.com"
  }, authEnv.AUTH_SESSION_SECRET);
  return {
    method: "GET",
    headers: { cookie: SESSION_COOKIE + "=" + token },
    query
  };
}

function makeResponse() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader(name, value) { this.headers[name] = value; }
  };
}

function rssResponse() {
  return {
    ok: true,
    status: 200,
    async text() {
      return [
        "<rss><channel>",
        "<item><title>Apple shares rise after earnings - Reuters</title>",
        "<link>https://example.com/apple-earnings</link>",
        "<pubDate>Tue, 24 Dec 2026 10:00:00 GMT</pubDate>",
        "<description>Apple shares advanced after the update.</description></item>",
        "</channel></rss>"
      ].join("");
    }
  };
}

function yahooResponse(withNews = true) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        news: withNews ? [{
          title: "Apple stock gains in market trading",
          publisher: "Yahoo Finance",
          link: "https://example.com/apple-market",
          providerPublishTime: 1798106400
        }] : []
      };
    }
  };
}

async function invokeWithFetch(mockFetch, query = { q: "Apple", ticker: "AAPL", when: "7d", mode: "single" }) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const response = makeResponse();
    await newsHandler(makeRequest(query), response);
    return response;
  } finally {
    globalThis.fetch = previousFetch;
  }
}

describe("API privada de noticias — cobertura de proveedores", () => {
  it("marca la cobertura ready cuando las fuentes consultadas responden con titulares", async () => {
    await withAuthEnv(async () => {
      const response = await invokeWithFetch(async (url) => {
        return String(url).startsWith("https://news.google.com/")
          ? rssResponse()
          : yahooResponse(true);
      });

      assert.equal(response.statusCode, 200);
      assert.ok(Array.isArray(response.body.items));
      assert.ok(response.body.items.length > 0);
      assert.equal(response.body.coverage.state, "ready");
      assert.equal(response.body.coverage.recordCount, response.body.items.length);
      assert.equal(response.body.coverage.recordNounPlural, "noticias");
      assert.equal(response.body.diagnostics.failedCount, 0);
      assert.ok(response.body.diagnostics.successfulCount > 0);
    });
  });

  it("marca la cobertura partial cuando un proveedor falla y otro conserva titulares", async () => {
    await withAuthEnv(async () => {
      const response = await invokeWithFetch(async (url) => {
        return String(url).startsWith("https://news.google.com/")
          ? { ok: false, status: 503, async text() { return ""; } }
          : yahooResponse(true);
      });

      assert.equal(response.statusCode, 200);
      assert.ok(response.body.items.length > 0);
      assert.equal(response.body.coverage.state, "partial");
      assert.ok(response.body.coverage.reasonCodes.includes("news_provider_request_failed"));
      assert.ok(response.body.diagnostics.failedCount > 0);
      assert.ok(response.body.diagnostics.successfulCount > 0);
    });
  });

  it("distingue el vacío confirmado del fallo de todas las fuentes", async () => {
    await withAuthEnv(async () => {
      const empty = await invokeWithFetch(async (url) => {
        return String(url).startsWith("https://news.google.com/")
          ? { ok: true, status: 200, async text() { return "<rss><channel></channel></rss>"; } }
          : yahooResponse(false);
      });
      assert.equal(empty.statusCode, 200);
      assert.equal(empty.body.items.length, 0);
      assert.equal(empty.body.coverage.state, "empty");

      const failed = await invokeWithFetch(async () => ({
        ok: false,
        status: 503,
        async text() { return ""; }
      }));
      assert.equal(failed.statusCode, 200);
      assert.equal(failed.body.items.length, 0);
      assert.equal(failed.body.coverage.state, "error");
      assert.equal(failed.body.diagnostics.failedCount, failed.body.diagnostics.requestedCount);
    });
  });

  it("filtra ruido con acentos en español (fútbol americano) y neutraliza enlaces no HTTP(S)", async () => {
    await withAuthEnv(async () => {
      const response = await invokeWithFetch(async (url) => {
        if (String(url).startsWith("https://news.google.com/")) {
          return {
            ok: true,
            status: 200,
            async text() {
              return [
                "<rss><channel>",
                "<item><title>Partido de fútbol americano en Oro - Deportes</title>",
                "<link>https://example.com/noise</link>",
                "<pubDate>Tue, 24 Dec 2026 10:00:00 GMT</pubDate>",
                "<description>Liga universitaria.</description></item>",
                "<item><title>Apple presenta resultados récord - Reuters</title>",
                "<link>javascript:alert(1)</link>",
                "<pubDate>Tue, 24 Dec 2026 11:00:00 GMT</pubDate>",
                "<description>Apple supera previsiones.</description></item>",
                "</channel></rss>"
              ].join("");
            }
          };
        }
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              news: [{
                title: "Apple cotización en máximos históricos",
                publisher: "Yahoo Finance",
                link: "https://user:pass@evil.example/phish",
                providerPublishTime: 1798106400
              }]
            };
          }
        };
      }, { q: "Apple cotización bolsa", ticker: "AAPL", when: "7d", mode: "single" });

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.items.some((it) => /fútbol americano/i.test(it.title)), false);
      assert.ok(response.body.items.length >= 2);
      for (const item of response.body.items) {
        assert.equal(item.link, "#", "Los enlaces javascript: o con credenciales deben neutralizarse a '#'.");
      }
    });
  });
});

describe("UI — cobertura de noticias y mapa mundial", () => {
  it("expone estados independientes y accesibles para noticias y geolocalización", async () => {
    const fs = await import("node:fs");
    const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const news = fs.readFileSync(new URL("./news.js", import.meta.url), "utf8");
    const api = fs.readFileSync(new URL("./api/news.js", import.meta.url), "utf8");

    assert.match(html, /id="news-feed-coverage-status" role="status" aria-live="polite"/);
    assert.match(html, /id="globe-news-coverage-status" role="status" aria-live="polite"/);
    assert.match(app, /window\.renderDashboardDataStatus = renderDashboardDataStatus/);
    assert.match(app, /function renderGlobeNewsCoverage\(items = globeNewsItems\)/);
    assert.match(app, /globeCartographyCoverage === 'error'/);
    assert.match(app, /globeRendererCoverage === 'error'/);
    assert.match(news, /function setNewsCoverageStatus\(input = \{\}\)/);
    assert.match(news, /function combineNewsQueryResults\(results = \[\]\)/);
    assert.match(news, /if \(!rawItems\.length && sourceCoverage\.state === "error"\)/);
    assert.match(news, /Se conserva la última lectura válida/);
    assert.match(news, /no hay titulares relevantes para este activo y periodo/i);
    assert.match(news, /window\.syncGlobeWithRealNews/);
    assert.match(api, /recordNewsProviderAttempt/);
    assert.match(api, /const coverageState = requestedCount === 0/);
    assert.match(api, /"news_provider_request_failed"/);
  });
});
