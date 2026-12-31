import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import t212Handler, {
  T212_PORTFOLIO_CACHE_TTL_MS,
  T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS,
  resetT212PortfolioCacheForTests
} from "./api/t212.js";
import integrationStatusHandler from "./api/integrations/status.js";
import snapshotsHandler from "./api/snapshots.js";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";

const authEnv = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

async function withEnv(values, callback) {
  const keys = new Set([...Object.keys(authEnv), ...Object.keys(values)]);
  const previous = Object.fromEntries([...keys].map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries({ ...authEnv, ...values })) {
    if (value === null || value === undefined) delete process.env[key];
    else process.env[key] = String(value);
  }
  try {
    return await callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function makeOwnerRequest(method, { query = {}, body = {}, headers = {} } = {}) {
  const token = createSessionToken(
    { sub: "auth0|owner", email: "owner@example.com" },
    authEnv.AUTH_SESSION_SECRET
  );
  return {
    method,
    headers: {
      cookie: `${SESSION_COOKIE}=${token}`,
      ...(method === "POST" ? { origin: authEnv.AUTH0_BASE_URL } : {}),
      ...headers
    },
    query,
    body
  };
}

function makeResponse() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    sent: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.sent = body; return this; },
    setHeader(name, value) { this.headers[name] = value; }
  };
}

function makeUpstreamPortfolioMock(counts, { partial = false, delayMs = 0 } = {}) {
  return async (url) => {
    const requested = String(url);
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (requested.endsWith("/api/v0/equity/account/summary")) {
      counts.summary += 1;
      return {
        ok: true,
        status: 200,
        json: async () => (partial
          ? { currency: "EUR", cash: { availableToTrade: 50 }, investments: {} }
          : {
              currency: "EUR",
              totalValue: 1250.5,
              cash: { availableToTrade: 250.5 },
              investments: { currentValue: 1000, unrealizedProfitLoss: 85.25 }
            })
      };
    }
    if (requested.endsWith("/api/v0/equity/portfolio")) {
      counts.portfolio += 1;
      return {
        ok: true,
        status: 200,
        json: async () => [
          { ticker: "SANe_ES_EQ", quantity: 10, averagePrice: 4.5, currentPrice: 5.0, ppl: 5.0, fxPpl: 0 }
        ]
      };
    }
    if (requested.endsWith("/api/v0/equity/metadata/instruments")) {
      counts.metadata += 1;
      return {
        ok: true,
        status: 200,
        json: async () => [{ ticker: "SANe_ES_EQ", shortName: "Banco Santander", currencyCode: "EUR" }]
      };
    }
    throw new Error("URL upstream inesperada: " + requested);
  };
}

describe("Preview Live Safeguards — api/t212.js caché, enfriamiento y refresco manual", () => {
  it("mantiene operativa la consulta Live en Preview y reutiliza caché durante el TTL", async () => {
    resetT212PortfolioCacheForTests();
    assert.ok(T212_PORTFOLIO_CACHE_TTL_MS >= 30000 && T212_PORTFOLIO_CACHE_TTL_MS <= 60000);
    assert.equal(T212_PORTFOLIO_MIN_UPSTREAM_INTERVAL_MS, 5000);

    await withEnv({
      VERCEL_ENV: "preview",
      T212_ENV: "live",
      T212_API_KEY: "preview-cache-key-1",
      T212_API_SECRET: "preview-cache-secret-1"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const counts = { summary: 0, portfolio: 0, metadata: 0 };
      globalThis.fetch = makeUpstreamPortfolioMock(counts);

      try {
        const res1 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res1);
        assert.equal(res1.statusCode, 200);
        assert.equal(res1.body.connected, true);
        assert.equal(res1.body.env, "live");
        assert.equal(res1.body.cached, false);
        assert.equal(res1.body.positions.length, 1);
        assert.equal(res1.body.cash.total, 1250.5);
        assert.equal(counts.summary, 1);
        assert.equal(counts.portfolio, 1);

        const res2 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res2);
        assert.equal(res2.statusCode, 200);
        assert.equal(res2.body.connected, true);
        assert.equal(res2.body.cached, true);
        assert.equal(res2.body.cash.total, 1250.5);
        assert.equal(counts.summary, 1, "Debe reutilizar caché sin volver a llamar a Trading 212");
        assert.equal(counts.portfolio, 1);
      } finally {
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("evita ráfagas concurrentes deduplicando peticiones en vuelo", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "preview",
      T212_ENV: "live",
      T212_API_KEY: "preview-burst-key-2",
      T212_API_SECRET: "preview-burst-secret-2"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const counts = { summary: 0, portfolio: 0, metadata: 0 };
      globalThis.fetch = makeUpstreamPortfolioMock(counts, { delayMs: 25 });

      try {
        const responses = [makeResponse(), makeResponse(), makeResponse()];
        await Promise.all(
          responses.map((res) =>
            t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res)
          )
        );
        for (const res of responses) {
          assert.equal(res.statusCode, 200);
          assert.equal(res.body.connected, true);
          assert.equal(res.body.cash.total, 1250.5);
        }
        assert.equal(counts.summary, 1, "Las peticiones concurrentes deben compartir una sola llamada upstream");
        assert.equal(counts.portfolio, 1);
      } finally {
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("permite refresco manual respetando el enfriamiento mínimo de 5 segundos", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "preview",
      T212_ENV: "live",
      T212_API_KEY: "preview-manual-key-3",
      T212_API_SECRET: "preview-manual-secret-3"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const originalDateNow = Date.now;
      let fakeNow = 1798640000000;
      Date.now = () => fakeNow;
      const counts = { summary: 0, portfolio: 0, metadata: 0 };
      globalThis.fetch = makeUpstreamPortfolioMock(counts);

      try {
        const resInitial = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), resInitial);
        assert.equal(resInitial.statusCode, 200);
        assert.equal(counts.summary, 1);

        // Refresco manual 2 s después -> diferido a caché por cooldown de 5 s
        fakeNow += 2000;
        const resDeferred = makeResponse();
        await t212Handler(
          makeOwnerRequest("GET", { query: { section: "portfolio", history: "0", refresh: "1" } }),
          resDeferred
        );
        assert.equal(resDeferred.statusCode, 200);
        assert.equal(resDeferred.body.cached, true);
        assert.equal(resDeferred.body.refreshDeferred, true);
        assert.equal(counts.summary, 1, "No debe golpear Trading 212 antes de cumplirse 5 s");

        // Refresco manual 6 s después del primer fetch -> consulta fresca permitida
        fakeNow += 4000;
        const resFresh = makeResponse();
        await t212Handler(
          makeOwnerRequest("GET", { query: { section: "portfolio", history: "0", refresh: "1" } }),
          resFresh
        );
        assert.equal(resFresh.statusCode, 200);
        assert.equal(resFresh.body.cached, false);
        assert.equal(counts.summary, 2, "Tras >= 5 s el refresco manual debe actualizar desde Trading 212");
      } finally {
        Date.now = originalDateNow;
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("aplica enfriamiento de 5 s con HTTP 429 cuando no hay caché completa reutilizable", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "production",
      T212_ENV: "live",
      T212_API_KEY: "prod-partial-key-4",
      T212_API_SECRET: "prod-partial-secret-4"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const originalDateNow = Date.now;
      let fakeNow = 1798640100000;
      Date.now = () => fakeNow;
      const counts = { summary: 0, portfolio: 0, metadata: 0 };
      globalThis.fetch = makeUpstreamPortfolioMock(counts, { partial: true });

      try {
        const res1 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res1);
        assert.equal(res1.statusCode, 200);
        assert.equal(res1.body.dataStatus, "partial");
        assert.equal(counts.summary, 1);

        fakeNow += 1500;
        const res2 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res2);
        assert.equal(res2.statusCode, 429);
        assert.ok(Number(res2.headers["Retry-After"]) >= 1);
        assert.equal(counts.summary, 1);

        fakeNow += 4000;
        const res3 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res3);
        assert.equal(res3.statusCode, 200);
        assert.equal(counts.summary, 2);
      } finally {
        Date.now = originalDateNow;
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("bloquea nuevas llamadas tras HTTP 429 con Retry-After en segundos y conserva private en Cache-Control", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "preview",
      T212_ENV: "live",
      T212_API_KEY: "preview-429-retry-after-key",
      T212_API_SECRET: "preview-429-retry-after-secret"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const originalDateNow = Date.now;
      let fakeNow = 1798641000000;
      Date.now = () => fakeNow;
      let portfolioCalls = 0;
      globalThis.fetch = async (url) => {
        const requested = String(url);
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          return { ok: true, status: 200, json: async () => ({ currency: "EUR", totalValue: 100, cash: { availableToTrade: 100 }, investments: { currentValue: 0, unrealizedProfitLoss: 0 } }) };
        }
        if (requested.endsWith("/api/v0/equity/portfolio")) {
          portfolioCalls += 1;
          return {
            ok: false,
            status: 429,
            headers: new Headers({ "retry-after": "30" }),
            json: async () => ({})
          };
        }
        throw new Error("URL inesperada: " + requested);
      };

      try {
        const res1 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res1);
        assert.equal(res1.statusCode, 429);
        assert.equal(res1.headers["Retry-After"], "30");
        assert.equal(res1.headers["Cache-Control"], "private, no-store, max-age=0");
        assert.equal(portfolioCalls, 1);

        // Durante el bloqueo (incluso con refresh=1), cero nuevas llamadas upstream
        fakeNow += 10000;
        const res2 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0", refresh: "1" } }), res2);
        assert.equal(res2.statusCode, 429);
        assert.equal(res2.headers["Retry-After"], "20");
        assert.equal(res2.headers["Cache-Control"], "private, no-store, max-age=0");
        assert.equal(portfolioCalls, 1);

        // Tras expirar los 30 s, vuelve a permitir consultar upstream
        fakeNow += 21000;
        const res3 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res3);
        assert.equal(res3.statusCode, 429);
        assert.equal(portfolioCalls, 2);

        // resetT212PortfolioCacheForTests limpia el bloqueo de inmediato
        resetT212PortfolioCacheForTests();
        const res4 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res4);
        assert.equal(res4.statusCode, 429);
        assert.equal(portfolioCalls, 3);
      } finally {
        Date.now = originalDateNow;
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("respeta x-ratelimit-reset en HTTP 429 y sirve caché válida cuando existe", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "preview",
      T212_ENV: "live",
      T212_API_KEY: "preview-429-reset-key",
      T212_API_SECRET: "preview-429-reset-secret"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const originalDateNow = Date.now;
      let fakeNow = 1798642000000;
      Date.now = () => fakeNow;
      let mode = "ok";
      const counts = { summary: 0, portfolio: 0, metadata: 0 };
      const okMock = makeUpstreamPortfolioMock(counts);
      globalThis.fetch = async (url) => {
        if (mode === "ok") return okMock(url);
        const requested = String(url);
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          counts.summary += 1;
          return { ok: true, status: 200, json: async () => ({ currency: "EUR", totalValue: 1250.5, cash: { availableToTrade: 250.5 }, investments: { currentValue: 1000, unrealizedProfitLoss: 85.25 } }) };
        }
        if (requested.endsWith("/api/v0/equity/portfolio")) {
          counts.portfolio += 1;
          const resetEpochSeconds = Math.floor((fakeNow + 25000) / 1000);
          return {
            ok: false,
            status: 429,
            headers: new Headers({ "x-ratelimit-reset": String(resetEpochSeconds) }),
            json: async () => ({})
          };
        }
        throw new Error("URL inesperada: " + requested);
      };

      try {
        // 1) Carga inicial válida -> llena caché completa de 45 s
        const resOk = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), resOk);
        assert.equal(resOk.statusCode, 200);
        assert.equal(resOk.headers["Cache-Control"], "private, no-store, max-age=0");
        assert.equal(counts.portfolio, 1);

        // 2) Tras 6 s, refresco manual choca con 429 + x-ratelimit-reset (+25 s)
        fakeNow += 6000;
        mode = "rate_limited";
        const res429 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0", refresh: "1" } }), res429);
        assert.equal(res429.statusCode, 429);
        assert.equal(res429.headers["Retry-After"], "25");
        assert.equal(res429.headers["Cache-Control"], "private, no-store, max-age=0");
        assert.equal(counts.portfolio, 2);

        // 3) 5 s después, sigue en bloqueo 429 pero la caché de 45 s sigue válida -> devuelve caché + Retry-After sin upstream
        fakeNow += 5000;
        const resCached = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0", refresh: "1" } }), resCached);
        assert.equal(resCached.statusCode, 200);
        assert.equal(resCached.body.cached, true);
        assert.equal(resCached.body.refreshDeferred, true);
        assert.equal(resCached.body.cash.total, 1250.5);
        assert.equal(resCached.headers["Retry-After"], "20");
        assert.equal(resCached.headers["Cache-Control"], "private, no-store, max-age=0");
        assert.equal(counts.portfolio, 2, "No debe volver a llamar a Trading 212 durante el bloqueo x-ratelimit-reset");
      } finally {
        Date.now = originalDateNow;
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("mantiene compatibilidad con HTTP 429 sin cabeceras aplicando bloqueo mínimo de 5 s", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "production",
      T212_ENV: "live",
      T212_API_KEY: "prod-429-noheaders-key",
      T212_API_SECRET: "prod-429-noheaders-secret"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const originalDateNow = Date.now;
      let fakeNow = 1798643000000;
      Date.now = () => fakeNow;
      let portfolioCalls = 0;
      globalThis.fetch = async (url) => {
        const requested = String(url);
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          return { ok: true, status: 200, json: async () => ({ currency: "EUR", totalValue: 50, cash: { availableToTrade: 50 }, investments: { currentValue: 0, unrealizedProfitLoss: 0 } }) };
        }
        if (requested.endsWith("/api/v0/equity/portfolio")) {
          portfolioCalls += 1;
          return { ok: false, status: 429, json: async () => ({}) };
        }
        throw new Error("URL inesperada: " + requested);
      };

      try {
        const res1 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res1);
        assert.equal(res1.statusCode, 429);
        assert.equal(res1.headers["Retry-After"], "5");
        assert.equal(res1.headers["Cache-Control"], "private, no-store, max-age=0");
        assert.equal(portfolioCalls, 1);

        fakeNow += 2000;
        const res2 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res2);
        assert.equal(res2.statusCode, 429);
        assert.equal(res2.headers["Retry-After"], "3");
        assert.equal(portfolioCalls, 1);

        fakeNow += 4000;
        const res3 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res3);
        assert.equal(res3.statusCode, 429);
        assert.equal(portfolioCalls, 2);
      } finally {
        Date.now = originalDateNow;
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("evita acortar un bloqueo HTTP 429 largo ante una respuesta concurrente con ventana menor", async () => {
    resetT212PortfolioCacheForTests();
    await withEnv({
      VERCEL_ENV: "preview",
      T212_ENV: "live",
      T212_API_KEY: "preview-429-monotonic-key",
      T212_API_SECRET: "preview-429-monotonic-secret"
    }, async () => {
      const originalFetch = globalThis.fetch;
      const originalDateNow = Date.now;
      let fakeNow = 1798644000000;
      Date.now = () => fakeNow;
      let callCount = 0;
      globalThis.fetch = async (url) => {
        const requested = String(url);
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          callCount += 1;
          return {
            ok: false,
            status: 429,
            headers: new Headers({ "retry-after": "60" }),
            json: async () => ({})
          };
        }
        if (requested.endsWith("/api/v0/equity/account/cash")) {
          return {
            ok: false,
            status: 429,
            headers: new Headers({ "retry-after": "5" }),
            json: async () => ({})
          };
        }
        if (requested.endsWith("/api/v0/equity/portfolio")) {
          return { ok: true, status: 200, json: async () => [] };
        }
        throw new Error("URL inesperada: " + requested);
      };

      try {
        const res1 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res1);
        assert.equal(res1.statusCode, 429);
        assert.equal(res1.headers["Retry-After"], "60", "No debe acortar el bloqueo de 60 s a 5 s");
        assert.equal(callCount, 1);

        fakeNow += 10000;
        const res2 = makeResponse();
        await t212Handler(makeOwnerRequest("GET", { query: { section: "portfolio", history: "0" } }), res2);
        assert.equal(res2.statusCode, 429);
        assert.equal(res2.headers["Retry-After"], "50");
        assert.equal(callCount, 1);
      } finally {
        Date.now = originalDateNow;
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });
});

describe("Preview Live Safeguards — exportaciones CSV y estado de integraciones", () => {
  it("bloquea POST /api/t212 action=request en Preview por defecto (403) sin llamar a Trading 212", async () => {
    await withEnv({
      VERCEL_ENV: "preview",
      ALLOW_PREVIEW_T212_EXPORTS: null,
      T212_ENV: "live",
      T212_API_KEY: "preview-export-key",
      T212_API_SECRET: "preview-export-secret"
    }, async () => {
      const originalFetch = globalThis.fetch;
      let calls = 0;
      globalThis.fetch = async () => { calls += 1; throw new Error("No debe contactar Trading 212"); };
      try {
        const res = makeResponse();
        await t212Handler(makeOwnerRequest("POST", {
          body: { action: "request", timeFrom: "2025-01-01T00:00:00Z", timeTo: "2025-12-31T23:59:59Z" }
        }), res);
        assert.equal(res.statusCode, 403);
        assert.equal(res.body.connected, false);
        assert.match(res.body.error, /ALLOW_PREVIEW_T212_EXPORTS=true/);
        assert.equal(calls, 0);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("permite POST /api/t212 action=request en Preview solo con ALLOW_PREVIEW_T212_EXPORTS=true y siempre en Production", async () => {
    for (const scenario of [
      { VERCEL_ENV: "preview", ALLOW_PREVIEW_T212_EXPORTS: "true" },
      { VERCEL_ENV: "production", ALLOW_PREVIEW_T212_EXPORTS: null }
    ]) {
      await withEnv({
        ...scenario,
        T212_ENV: "live",
        T212_API_KEY: "export-allowed-key",
        T212_API_SECRET: "export-allowed-secret"
      }, async () => {
        const originalFetch = globalThis.fetch;
        let calls = 0;
        globalThis.fetch = async () => {
          calls += 1;
          return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ reportId: 9012 }) };
        };
        try {
          const res = makeResponse();
          await t212Handler(makeOwnerRequest("POST", {
            body: { action: "request", timeFrom: "2025-01-01T00:00:00Z", timeTo: "2025-12-31T23:59:59Z" }
          }), res);
          assert.equal(res.statusCode, 200);
          assert.equal(res.body.reportId, 9012);
          assert.equal(calls, 1);
        } finally {
          globalThis.fetch = originalFetch;
        }
      });
    }
  });

  it("expone deployment.isPreview y exportsEnabled en /api/integrations/status sin revelar secretos", async () => {
    await withEnv({
      VERCEL_ENV: "preview",
      ALLOW_PREVIEW_T212_EXPORTS: null,
      T212_ENV: "live",
      T212_API_KEY: "secret-preview-key",
      T212_API_SECRET: "secret-preview-val",
      DATABASE_URL: null
    }, async () => {
      const res = makeResponse();
      integrationStatusHandler(makeOwnerRequest("GET"), res);
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body.deployment, { environment: "preview", isPreview: true });
      assert.equal(res.body.trading212.environment, "live");
      assert.equal(res.body.trading212.exportsEnabled, false);
      assert.doesNotMatch(JSON.stringify(res.body), /secret-preview-key|secret-preview-val/);
    });

    await withEnv({
      VERCEL_ENV: "production",
      ALLOW_PREVIEW_T212_EXPORTS: null,
      T212_ENV: "live",
      T212_API_KEY: "secret-prod-key",
      T212_API_SECRET: "secret-prod-val",
      DATABASE_URL: null
    }, async () => {
      const res = makeResponse();
      integrationStatusHandler(makeOwnerRequest("GET"), res);
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body.deployment, { environment: "production", isPreview: false });
      assert.equal(res.body.trading212.exportsEnabled, true);
    });
  });
});

describe("Preview Live Safeguards — POST /api/snapshots origen permitido", () => {
  const snapEnv = {
    DATABASE_URL: "postgres://writer:pass@neon-test.example/neondb",
    T212_API_KEY: "test-t212-live-key",
    T212_ENV: "live",
    SNAPSHOTS_ACCOUNT_ID: "acct_preview_test_0001",
    SNAPSHOTS_ACCOUNT_SALT: "synthetic-salt-for-testing-at-least-32-characters"
  };

  it("rechaza source=schedule y orígenes no permitidos con HTTP 400 antes de tocar Neon", async () => {
    await withEnv(snapEnv, async () => {
      const originalFetch = globalThis.fetch;
      let dbCalls = 0;
      globalThis.fetch = async () => { dbCalls += 1; throw new Error("No debe consultar Neon"); };
      try {
        for (const badSource of ["schedule", "SCHEDULE", "cron", "external"]) {
          const res = makeResponse();
          await snapshotsHandler(makeOwnerRequest("POST", {
            body: { total: 100, currency: "EUR", source: badSource }
          }), res);
          assert.equal(res.statusCode, 400, `Debe rechazar source=${badSource}`);
          assert.match(res.body.error, /manual|sync/i);
          assert.equal(dbCalls, 0);
        }
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("acepta source=manual y source=sync en POST /api/snapshots", async () => {
    for (const allowedSource of ["manual", "sync"]) {
      await withEnv(snapEnv, async () => {
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async (_url, options) => {
          const payload = JSON.parse(options.body);
          if (payload.query.includes("RETURNING legacy_account_id")) {
            const legacyCount = payload.params.length - 1;
            const canonical = payload.params[legacyCount];
            return new Response(
              JSON.stringify({
                rows: payload.params.slice(0, legacyCount).map((id) => ({
                  legacy_account_id: id,
                  canonical_account_id: canonical
                }))
              }),
              { status: 200 }
            );
          }
          return new Response(JSON.stringify({ rows: [] }), { status: 200 });
        };
        try {
          const res = makeResponse();
          await snapshotsHandler(makeOwnerRequest("POST", {
            body: {
              total: 100,
              currency: "EUR",
              cashBalance: 20,
              investedValue: 80,
              unrealizedPnl: 5,
              source: allowedSource,
              capturedAt: "2026-12-30T14:00:00.000Z"
            }
          }), res);
          assert.equal(res.statusCode, 200);
          assert.equal(res.body.ok, true);
          assert.equal(res.body.source, allowedSource);
        } finally {
          globalThis.fetch = originalFetch;
        }
      });
    }
  });
});

describe("Preview Live Safeguards — distintivo visual, polling conservador y limpieza en logout", () => {
  it("declara el distintivo PREVIEW · T212 LIVE (SOLO LECTURA) oculto por defecto en Production", () => {
    const indexHtml = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const styles = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

    assert.match(indexHtml, /id="preview-env-banner"[^>]*class="preview-env-banner hidden"/);
    assert.match(indexHtml, /PREVIEW · T212 LIVE \(SOLO LECTURA\)/);
    assert.match(styles, /\.preview-env-banner\s*\{/);
    assert.match(styles, /\.preview-env-banner\.hidden\s*\{\s*display:\s*none;/);
    assert.match(appSrc, /function updatePreviewEnvironmentUI\(\)/);
    assert.match(appSrc, /banner\.classList\.toggle\('hidden', !preview\)/);
    assert.match(appSrc, /if \(isPreviewDeployment\(\)\)/);
    assert.match(appSrc, /!isPreviewDeployment\(\) && \(serverIntegrationStatus\.trading212\?\.configured \|\| t212AccountState\)/);
    assert.match(appSrc, /\/api\/t212\?section=portfolio&history=0&refresh=1/);
  });

  it("limpia exclusivamente aetherterm_t212_history_progress_v1 y aetherterm_daily_snapshots_v1 al cerrar sesión", () => {
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const eventsSrc = fs.readFileSync(new URL("./index-events.js", import.meta.url), "utf8");

    assert.match(eventsSrc, /clearSensitiveFinancialLocalStorage/);
    assert.match(eventsSrc, /aetherterm_t212_history_progress_v1/);
    assert.match(eventsSrc, /aetherterm_daily_snapshots_v1/);

    const fnMatch = appSrc.match(/function clearSensitiveFinancialLocalStorage\(storage\)\s*\{[\s\S]*?\n    \}/);
    assert.ok(fnMatch, "clearSensitiveFinancialLocalStorage debe existir en app.js");

    const store = new Map([
      ["aetherterm_t212_history_progress_v1", '{"orders":[1]}'],
      ["aetherterm_daily_snapshots_v1", '[{"total":100}]'],
      ["aetherterm_favorites_v1", '["BME:SAN"]'],
      ["aetherterm_asset_notes_v1", '{"BME:SAN":"nota"}'],
      ["aetherterm_ticker_tape_v1", "[]"]
    ]);
    const mockStorage = {
      removeItem(key) { store.delete(key); },
      getItem(key) { return store.has(key) ? store.get(key) : null; }
    };

    const sandbox = { mockStorage };
    vm.runInNewContext(fnMatch[0] + "\nclearSensitiveFinancialLocalStorage(mockStorage);", sandbox);

    assert.equal(store.has("aetherterm_t212_history_progress_v1"), false);
    assert.equal(store.has("aetherterm_daily_snapshots_v1"), false);
    assert.equal(store.get("aetherterm_favorites_v1"), '["BME:SAN"]');
    assert.equal(store.get("aetherterm_asset_notes_v1"), '{"BME:SAN":"nota"}');
    assert.equal(store.get("aetherterm_ticker_tape_v1"), "[]");
  });
});
