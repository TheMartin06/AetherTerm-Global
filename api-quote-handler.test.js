import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";
import quoteHandler from "./api/quote.js";

const authEnv = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

async function withEnv(callback) {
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

function makeRequest({ authenticated = true, method = "GET", query = {} } = {}) {
  const headers = {};
  if (authenticated) {
    const token = createSessionToken({
      sub: "auth0|owner",
      email: "owner@example.com"
    }, authEnv.AUTH_SESSION_SECRET);
    headers.cookie = SESSION_COOKIE + "=" + token;
  }
  return { method, headers, query };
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

function chartResponse({
  currency = "EUR",
  price = 123.45,
  previousClose = 120,
  regularMarketTime = 1798110000,
  timestamps = [1798106400, 1798110000],
  closes = [120, 123.45]
} = {}) {
  return {
    ok: true,
    status: 200,
    async json() {
      return {
        chart: {
          result: [{
            meta: {
              currency,
              regularMarketPrice: price,
              previousClose,
              chartPreviousClose: previousClose,
              regularMarketTime
            },
            timestamp: timestamps,
            indicators: {
              quote: [{
                open: closes,
                high: closes,
                low: closes,
                close: closes
              }]
            }
          }]
        }
      };
    }
  };
}

async function invokeWithFetch(fetchMock, request = makeRequest({
  query: { symbol: "BME:SAN", ticker: "SAN.MC", range: "1mo", interval: "1d" }
})) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchMock;
  try {
    const response = makeResponse();
    await quoteHandler(request, response);
    return response;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

describe("API privada de cotizaciones — contrato de frescura y divisa", () => {
  it("separa la hora real de mercado de la hora de consulta del servidor", async () => {
    await withEnv(async () => {
      const providerTime = 1798110000;
      const requestedUrls = [];
      const beforeRequest = Date.now();
      const response = await invokeWithFetch(async (url) => {
        requestedUrls.push(new URL(String(url)));
        return chartResponse({
          currency: "EUR",
          price: 123.45,
          previousClose: 120,
          regularMarketTime: providerTime
        });
      });
      const afterRequest = Date.now();

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.symbol, "BME:SAN");
      assert.equal(response.body.yahooTicker, "SAN.MC");
      assert.equal(response.body.price, 123.45);
      assert.equal(response.body.currency, "EUR");
      assert.equal(response.body.sourceUpdatedAt, new Date(providerTime * 1000).toISOString());
      assert.ok(Date.parse(response.body.updatedAt) >= beforeRequest);
      assert.ok(Date.parse(response.body.updatedAt) <= afterRequest);
      assert.equal(response.body.prevClose, 120);
      assert.equal(response.body.changePct, 2.88);
      assert.equal(response.body.fxToEur, 1);
      assert.equal(response.body.fxFallback, false);
      assert.equal(response.body.history.length, 2);
      assert.equal(requestedUrls.length, 2);
      assert.equal(requestedUrls[0].searchParams.get("range"), "1mo");
      assert.equal(requestedUrls[0].searchParams.get("interval"), "1d");
      assert.equal(requestedUrls[1].searchParams.get("range"), "5d");
      assert.equal(requestedUrls[1].searchParams.get("interval"), "1d");
    });
  });

  it("usa la última vela como hora observada cuando Yahoo no facilita regularMarketTime", async () => {
    await withEnv(async () => {
      const lastCandleTime = 1798110000;
      let calls = 0;
      const response = await invokeWithFetch(async () => {
        calls += 1;
        return chartResponse({
          currency: "EUR",
          regularMarketTime: null,
          timestamps: [1798106400, lastCandleTime],
          closes: [120, 123.45]
        });
      });

      assert.equal(response.statusCode, 200);
      assert.equal(response.body.sourceUpdatedAt, new Date(lastCandleTime * 1000).toISOString());
      assert.equal(calls, 2);
    });
  });

  it("conserva el precio original cuando falla la conversión FX y marca el fallback", async () => {
    await withEnv(async () => {
      let fxRequested = false;
      const response = await invokeWithFetch(async (url) => {
        const parsed = new URL(String(url));
        if (decodeURIComponent(parsed.pathname).endsWith("/USDEUR=X")) {
          fxRequested = true;
          return { ok: false, status: 503, async json() { return {}; } };
        }
        return chartResponse({ currency: "USD", price: 50, previousClose: 48 });
      }, makeRequest({
        query: { symbol: "NASDAQ:AAPL", ticker: "AAPL", range: "5d", interval: "1h" }
      }));

      assert.equal(response.statusCode, 200);
      assert.equal(fxRequested, true);
      assert.equal(response.body.price, 50);
      assert.equal(response.body.currency, "USD");
      assert.equal(response.body.fxToEur, null);
      assert.equal(response.body.fxFallback, true);
    });
  });

  it("no devuelve una cotización si el proveedor no aporta una divisa ISO válida", async () => {
    await withEnv(async () => {
      let calls = 0;
      const response = await invokeWithFetch(async () => {
        calls += 1;
        return chartResponse({ currency: "EURO" });
      });

      assert.equal(response.statusCode, 404);
      assert.match(response.body.error, /Sin cotización/);
      assert.equal(calls, 1);
    });
  });

  it("protege la consulta y rechaza métodos y símbolos fuera de límite", async () => {
    await withEnv(async () => {
      const methodResponse = makeResponse();
      await quoteHandler(makeRequest({ method: "POST" }), methodResponse);
      assert.equal(methodResponse.statusCode, 405);
      assert.equal(methodResponse.headers.Allow, "GET");

      const authResponse = makeResponse();
      await quoteHandler(makeRequest({ authenticated: false }), authResponse);
      assert.equal(authResponse.statusCode, 401);

      let calls = 0;
      const longSymbolResponse = await invokeWithFetch(async () => {
        calls += 1;
        return chartResponse();
      }, makeRequest({ query: { symbol: "A".repeat(81) } }));
      assert.equal(longSymbolResponse.statusCode, 400);
      assert.equal(calls, 0);
    });
  });

  it("aplica escala FX correcta (factor 100) para GBP a £85 frente a GBp a 45p", async () => {
    await withEnv(async () => {
      const gbpRes = await invokeWithFetch(async (url) => {
        const parsed = new URL(String(url));
        if (decodeURIComponent(parsed.pathname).endsWith("/GBPEUR=X")) {
          return chartResponse({ currency: "EUR", price: 1.2, previousClose: 1.2 });
        }
        return chartResponse({ currency: "GBP", price: 85, previousClose: 84 });
      }, makeRequest({
        query: { symbol: "LSE:VUSA", ticker: "VUSA.L", range: "5d", interval: "1d" }
      }));

      assert.equal(gbpRes.statusCode, 200);
      assert.equal(gbpRes.body.currency, "GBP");
      assert.equal(gbpRes.body.fxToEur, 1.2);
      assert.equal(gbpRes.body.fxFallback, false);

      const gbpPenceRes = await invokeWithFetch(async (url) => {
        const parsed = new URL(String(url));
        if (decodeURIComponent(parsed.pathname).endsWith("/GBPEUR=X")) {
          return chartResponse({ currency: "EUR", price: 1.2, previousClose: 1.2 });
        }
        return chartResponse({ currency: "GBp", price: 45, previousClose: 44 });
      }, makeRequest({
        query: { symbol: "LSE:XYZ", ticker: "XYZ.L", range: "5d", interval: "1d" }
      }));

      assert.equal(gbpPenceRes.statusCode, 200);
      assert.equal(gbpPenceRes.body.currency, "GBX");
      assert.equal(gbpPenceRes.body.fxToEur, 0.012);
      assert.equal(gbpPenceRes.body.fxFallback, false);
    });
  });
});
