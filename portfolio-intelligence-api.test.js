import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";
import portfolioIntelligenceHandler, {
  resetPortfolioIntelligenceCacheForTests
} from "./api/portfolio-intelligence.js";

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
    if (value === null) delete process.env[key];
    else process.env[key] = String(value);
  }
  try { await callback(); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function makeRequest(authenticated = true, query = {}) {
  const headers = {};
  if (authenticated) {
    const token = createSessionToken({
      sub: "auth0|owner",
      email: "owner@example.com"
    }, authEnv.AUTH_SESSION_SECRET);
    headers.cookie = SESSION_COOKIE + "=" + token;
  }
  return { method: "GET", headers, query };
}

function makeResponse() {
  return {
    statusCode: 0, body: null, headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader(name, value) { this.headers[name] = value; }
  };
}

function samplePositions() {
  return [
    {
      instrument: { ticker: "AAA_US_EQ", isin: "US0000000001", type: "STOCK", name: "Alpha", currencyCode: "USD" },
      quantity: 1, averagePricePaid: 100, currentPrice: 200,
      quantityAvailableForTrading: 1, quantityInPies: 0,
      walletImpact: { currency: "EUR", currentValue: 200, totalCost: 100, unrealizedProfitLoss: 100, fxImpact: 0 }
    },
    {
      instrument: { ticker: "BBB_US_EQ", isin: "US0000000002", type: "ETF", name: "Beta Fund", currencyCode: "USD" },
      quantity: 1, averagePricePaid: 100, currentPrice: 200,
      quantityAvailableForTrading: 1, quantityInPies: 0,
      walletImpact: { currency: "EUR", currentValue: 200, totalCost: 100, unrealizedProfitLoss: 100, fxImpact: 0 }
    }
  ];
}

async function runWithFetch(fetchMock, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, ...args) => {
    try {
      return await fetchMock(url, ...args);
    } catch (error) {
      if (String(url).endsWith("/api/v0/equity/metadata/instruments")) {
        return { ok: false, status: 403, json: async () => null };
      }
      throw error;
    }
  };
  try { await callback(); }
  finally { globalThis.fetch = originalFetch; }
}

describe("API privada — inteligencia actual de cartera", () => {
  it("calcula composición desde Trading 212 y reutiliza caché durante 60 segundos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      let summaryCalls = 0;
      let positionCalls = 0;
      await runWithFetch(async (url) => {
        if (String(url).endsWith("/api/v0/equity/account/summary")) {
          summaryCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 500,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 400, unrealizedProfitLoss: 200 }
            })
          };
        }
        if (String(url).endsWith("/api/v0/equity/positions")) {
          positionCalls += 1;
          return { ok: true, status: 200, json: async () => samplePositions() };
        }
        throw new Error("URL inesperada: " + String(url));
      }, async () => {
        const first = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), first);
        assert.equal(first.statusCode, 200);
        assert.equal(first.body.dataStatus, "complete");
        assert.equal(first.body.account.availableToTrade, 100);
        assert.equal(first.body.composition.investedValue, 400);
        assert.equal(first.body.composition.concentration.hhi, 5000);
        assert.equal(first.body.composition.concentration.top1WeightPct, 50);
        assert.equal(first.body.positions.length, 2);
        assert.equal(first.body.cached, false);

        const second = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), second);
        assert.equal(second.statusCode, 200);
        assert.equal(second.body.cached, true);
        assert.equal(second.body.composition.concentration.hhi, 5000);
        assert.equal(summaryCalls, 1);
        assert.equal(positionCalls, 1);
      });
    });
  });

  it("enriquece los tipos desde metadatos opcionales y reutiliza su caché", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-instrument-metadata-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      let metadataCalls = 0;
      await runWithFetch(async (url) => {
        const path = String(url);
        if (path.endsWith("/api/v0/equity/account/summary")) {
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 500,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 400, unrealizedProfitLoss: 200 }
            })
          };
        }
        if (path.endsWith("/api/v0/equity/positions")) {
          const positions = samplePositions().map((item) => ({
            ...item,
            instrument: { ...item.instrument }
          }));
          for (const item of positions) delete item.instrument.type;
          return { ok: true, status: 200, json: async () => positions };
        }
        if (path.endsWith("/api/v0/equity/metadata/instruments")) {
          metadataCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => [
              { ticker: "AAA_US_EQ", type: "STOCK" },
              { ticker: "BBB_US_EQ", type: "ETF" }
            ]
          };
        }
        throw new Error("URL inesperada: " + path);
      }, async () => {
        const first = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), first);
        assert.equal(first.statusCode, 200);
        assert.equal(first.body.dataStatus, "complete");
        assert.equal(first.body.instrumentMetadataStatus, "available");
        assert.deepEqual(
          first.body.composition.exposures.byAssetType.map((item) => [item.key, item.positions]),
          [["ETF", 1], ["STOCK", 1]]
        );
        assert.equal(metadataCalls, 1);

        const second = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), second);
        assert.equal(second.statusCode, 200);
        assert.equal(second.body.cached, true);
        assert.equal(metadataCalls, 1);
      });
    });
  });

  it("mantiene el análisis completo si Trading 212 no concede acceso a metadatos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-metadata-forbidden-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      await runWithFetch(async (url) => {
        const path = String(url);
        if (path.endsWith("/api/v0/equity/account/summary")) {
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 500,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 400, unrealizedProfitLoss: 200 }
            })
          };
        }
        if (path.endsWith("/api/v0/equity/positions")) {
          const positions = samplePositions().map((item) => ({
            ...item,
            instrument: { ...item.instrument }
          }));
          for (const item of positions) delete item.instrument.type;
          return { ok: true, status: 200, json: async () => positions };
        }
        if (path.endsWith("/api/v0/equity/metadata/instruments")) {
          return { ok: false, status: 403, json: async () => null };
        }
        throw new Error("URL inesperada: " + path);
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.dataStatus, "complete");
        assert.equal(res.body.instrumentMetadataStatus, "permission_denied");
        assert.equal(res.body.composition.exposures.byAssetType[0].key, "UNCLASSIFIED");
      });
    });
  });

  it("recuerda durante diez minutos la falta de permiso de metadatos y evita reintentos repetidos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-metadata-permission-cache-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      const originalNow = Date.now;
      let fakeNow = originalNow();
      let metadataCalls = 0;
      Date.now = () => fakeNow;
      try {
        await runWithFetch(async (url) => {
          const path = String(url);
          if (path.endsWith("/api/v0/equity/account/summary")) {
            return {
              ok: true, status: 200,
              json: async () => ({
                currency: "EUR", totalValue: 500,
                cash: { availableToTrade: 100 },
                investments: { currentValue: 400, unrealizedProfitLoss: 200 }
              })
            };
          }
          if (path.endsWith("/api/v0/equity/positions")) {
            const positions = samplePositions().map((item) => ({
              ...item,
              instrument: { ...item.instrument }
            }));
            for (const item of positions) delete item.instrument.type;
            return { ok: true, status: 200, json: async () => positions };
          }
          if (path.endsWith("/api/v0/equity/metadata/instruments")) {
            metadataCalls += 1;
            return { ok: false, status: 403, json: async () => null };
          }
          throw new Error("URL inesperada: " + path);
        }, async () => {
          const first = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), first);
          assert.equal(first.statusCode, 200);
          assert.equal(first.body.instrumentMetadataStatus, "permission_denied");
          assert.equal(first.body.dataStatus, "complete");
          assert.equal(metadataCalls, 1);

          fakeNow += 65_000;
          const second = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), second);
          assert.equal(second.statusCode, 200);
          assert.equal(second.body.instrumentMetadataStatus, "permission_denied");
          assert.equal(second.body.dataStatus, "complete");
          assert.equal(metadataCalls, 1, "No debe repetir una petición cuyo permiso ya fue denegado.");
        });
      } finally {
        Date.now = originalNow;
      }
    });
  });

  it("respeta x-ratelimit-reset de Trading 212 al recibir 429 en los metadatos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-metadata-rate-reset-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      const originalNow = Date.now;
      let fakeNow = originalNow();
      let metadataCalls = 0;
      const resetAt = fakeNow + 120_000;
      Date.now = () => fakeNow;
      try {
        await runWithFetch(async (url) => {
          const path = String(url);
          if (path.endsWith("/api/v0/equity/account/summary")) {
            return {
              ok: true, status: 200,
              json: async () => ({
                currency: "EUR", totalValue: 500,
                cash: { availableToTrade: 100 },
                investments: { currentValue: 400, unrealizedProfitLoss: 200 }
              })
            };
          }
          if (path.endsWith("/api/v0/equity/positions")) {
            const positions = samplePositions().map((item) => ({
              ...item,
              instrument: { ...item.instrument }
            }));
            for (const item of positions) delete item.instrument.type;
            return { ok: true, status: 200, json: async () => positions };
          }
          if (path.endsWith("/api/v0/equity/metadata/instruments")) {
            metadataCalls += 1;
            return {
              ok: false,
              status: 429,
              headers: {
                get(name) {
                  return name.toLowerCase() === "x-ratelimit-reset"
                    ? String(Math.ceil(resetAt / 1000))
                    : null;
                }
              },
              json: async () => null
            };
          }
          throw new Error("URL inesperada: " + path);
        }, async () => {
          const first = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), first);
          assert.equal(first.statusCode, 200);
          assert.equal(first.body.instrumentMetadataStatus, "rate_limited");
          assert.equal(first.body.dataStatus, "complete");
          assert.equal(metadataCalls, 1);

          fakeNow += 60_000;
          const second = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), second);
          assert.equal(second.statusCode, 200);
          assert.equal(second.body.instrumentMetadataStatus, "rate_limited");
          assert.equal(second.body.dataStatus, "complete");
          assert.equal(metadataCalls, 1, "Debe esperar a reset aunque haya pasado la ventana mínima local.");
        });
      } finally {
        Date.now = originalNow;
      }
    });
  });

  it("prioriza un total legacy positivo sobre un cero primario y conserva el cero legítimo", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-total-fallback-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      await runWithFetch(async (url) => {
        if (String(url).endsWith("/api/v0/equity/account/summary")) {
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 0,
              cash: { total: 500, availableToTrade: 100 },
              investments: { currentValue: 400, unrealizedProfitLoss: -5 }
            })
          };
        }
        if (String(url).endsWith("/api/v0/equity/positions")) {
          return { ok: true, status: 200, json: async () => samplePositions() };
        }
        throw new Error("URL inesperada: " + String(url));
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.account.totalValue, 500);
      });
    });

    await withEnv({
      T212_API_KEY: "unit-test-total-zero-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      await runWithFetch(async (url) => {
        if (String(url).endsWith("/api/v0/equity/account/summary")) {
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 0,
              cash: { availableToTrade: 0 },
              investments: { currentValue: 0, unrealizedProfitLoss: 0 }
            })
          };
        }
        if (String(url).endsWith("/api/v0/equity/positions")) {
          return { ok: true, status: 200, json: async () => [] };
        }
        throw new Error("URL inesperada: " + String(url));
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.dataStatus, "complete");
        assert.equal(res.body.account.totalValue, 0);
      });
    });
  });

  it("el refresco manual omite la caché solo tras respetar el intervalo mínimo de cinco segundos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-force-refresh-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      const originalNow = Date.now;
      let fakeNow = originalNow();
      let summaryCalls = 0;
      let positionCalls = 0;
      Date.now = () => fakeNow;
      try {
        await runWithFetch(async (url) => {
          if (String(url).endsWith("/api/v0/equity/account/summary")) {
            summaryCalls += 1;
            return {
              ok: true, status: 200,
              json: async () => ({
                currency: "EUR", totalValue: 500,
                cash: { availableToTrade: 100 },
                investments: { currentValue: 400, unrealizedProfitLoss: 200 }
              })
            };
          }
          if (String(url).endsWith("/api/v0/equity/positions")) {
            positionCalls += 1;
            return { ok: true, status: 200, json: async () => samplePositions() };
          }
          throw new Error("URL inesperada: " + String(url));
        }, async () => {
          const first = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), first);
          assert.equal(first.statusCode, 200);
          assert.equal(first.body.cached, false);
          assert.equal(summaryCalls, 1);
          assert.equal(positionCalls, 1);

          const earlyRefresh = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(true, { refresh: "1" }), earlyRefresh);
          assert.equal(earlyRefresh.statusCode, 200);
          assert.equal(earlyRefresh.body.cached, true);
          assert.equal(earlyRefresh.body.refreshDeferred, true);
          assert.equal(summaryCalls, 1);
          assert.equal(positionCalls, 1);

          fakeNow += 5500;
          const refreshed = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(true, { refresh: "1" }), refreshed);
          assert.equal(refreshed.statusCode, 200);
          assert.equal(refreshed.body.cached, false);
          assert.equal(refreshed.body.refreshDeferred, undefined);
          assert.equal(summaryCalls, 2);
          assert.equal(positionCalls, 2);
        });
      } finally {
        Date.now = originalNow;
      }
    });
  });

  it("no acepta valores invertidos o totales negativos y conserva P&L negativo válido", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-negative-summary-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      await runWithFetch(async (url) => {
        if (String(url).endsWith("/api/v0/equity/account/summary")) {
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR",
              totalValue: -1,
              cash: { availableToTrade: 100 },
              investments: { currentValue: -10, unrealizedProfitLoss: -5 }
            })
          };
        }
        if (String(url).endsWith("/api/v0/equity/positions")) {
          return { ok: true, status: 200, json: async () => samplePositions() };
        }
        throw new Error("URL inesperada: " + String(url));
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.dataStatus, "partial");
        assert.equal(res.body.account.totalValue, null);
        assert.equal(res.body.account.investedValue, null);
        assert.equal(res.body.account.unrealizedPnl, -5);
        assert.equal(res.body.composition.investedValue, 400);
      });
    });
  });

  it("devuelve análisis parcial tras un fallo de resumen y limita el reintento a cinco segundos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-partial-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      const originalNow = Date.now;
      let fakeNow = originalNow();
      let summaryCalls = 0;
      let positionCalls = 0;
      Date.now = () => fakeNow;
      try {
        await runWithFetch(async (url) => {
          if (String(url).endsWith("/api/v0/equity/account/summary")) {
            summaryCalls += 1;
            return { ok: false, status: 503 };
          }
          if (String(url).endsWith("/api/v0/equity/positions")) {
            positionCalls += 1;
            return { ok: true, status: 200, json: async () => samplePositions() };
          }
          throw new Error("URL inesperada: " + String(url));
        }, async () => {
          const first = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), first);
          assert.equal(first.statusCode, 200);
          assert.equal(first.body.dataStatus, "partial");
          assert.equal(first.body.account.currency, null);
          assert.equal(first.body.composition.investedValue, null);
          assert.equal(first.body.composition.concentrationStatus, "unavailable");
          assert.equal(first.body.cached, false);

          const earlyRetry = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), earlyRetry);
          assert.equal(earlyRetry.statusCode, 429);
          assert.equal(earlyRetry.headers["Retry-After"], "5");
          assert.equal(summaryCalls, 1);
          assert.equal(positionCalls, 1);

          fakeNow += 5500;
          const second = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), second);
          assert.equal(second.statusCode, 200);
          assert.equal(second.body.dataStatus, "partial");
          assert.equal(second.body.cached, false);
          assert.equal(summaryCalls, 2, "Un fallo del resumen no debe quedar guardado en la caché.");
          assert.equal(positionCalls, 2);
        });
      } finally {
        Date.now = originalNow;
      }
    });
  });

  it("propaga el límite de Trading 212 sin tratarlo como una cartera vacía", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-rate-limit-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      await runWithFetch(async (url) => {
        if (String(url).endsWith("/api/v0/equity/account/summary")) {
          return { ok: true, status: 200, json: async () => ({ currency: "EUR" }) };
        }
        if (String(url).endsWith("/api/v0/equity/positions")) {
          return { ok: false, status: 429 };
        }
        throw new Error("URL inesperada: " + String(url));
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), res);
        assert.equal(res.statusCode, 429);
        assert.equal(res.body.connected, false);
        assert.doesNotMatch(JSON.stringify(res.body), /positions:\s*\[\]/);
      });
    });
  });

  it("exige sesión de propietario antes de consultar Trading 212", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-auth-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      let calls = 0;
      await runWithFetch(async () => {
        calls += 1;
        throw new Error("No debe realizarse ninguna consulta.");
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(false), res);
        assert.equal(res.statusCode, 401);
        assert.equal(calls, 0);
      });
    });
  });

  it("sanea errores de red internos sin filtrar detalles técnicos al cliente", async () => {
    resetPortfolioIntelligenceCacheForTests();
    await withEnv({
      T212_API_KEY: "unit-test-network-error-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      await runWithFetch(async () => {
        throw new Error("ECONNREFUSED 10.0.0.1:443 internal-host-secret");
      }, async () => {
        const res = makeResponse();
        await portfolioIntelligenceHandler(makeRequest(), res);
        assert.equal(res.statusCode, 502);
        assert.equal(res.body.error, "Error de red consultando Trading 212.");
        assert.equal(JSON.stringify(res.body).includes("internal-host-secret"), false);
      });
    });
  });

  it("bloquea nuevas consultas durante HTTP 429 Retry-After y propaga la cabecera", async () => {
    resetPortfolioIntelligenceCacheForTests();
    await withEnv({
      T212_API_KEY: "unit-test-429-backoff-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      const originalNow = Date.now;
      let fakeNow = originalNow();
      let upstreamCalls = 0;
      Date.now = () => fakeNow;
      try {
        await runWithFetch(async (url) => {
          upstreamCalls += 1;
          if (String(url).endsWith("/api/v0/equity/account/summary")) {
            return { ok: true, status: 200, json: async () => ({ currency: "EUR" }) };
          }
          if (String(url).endsWith("/api/v0/equity/positions")) {
            return {
              ok: false,
              status: 429,
              headers: {
                get(name) {
                  return name.toLowerCase() === "retry-after" ? "30" : null;
                }
              }
            };
          }
          throw new Error("URL inesperada: " + String(url));
        }, async () => {
          const first = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), first);
          assert.equal(first.statusCode, 429);
          assert.equal(first.headers["Retry-After"], "30");
          assert.equal(upstreamCalls, 2);

          // 10s después (>5s cooldown pero aún dentro de Retry-After: 30s) no debe llamar upstream.
          fakeNow += 10_000;
          const second = makeResponse();
          await portfolioIntelligenceHandler(makeRequest(), second);
          assert.equal(second.statusCode, 429);
          assert.equal(second.headers["Retry-After"], "20");
          assert.equal(upstreamCalls, 2);
        });
      } finally {
        Date.now = originalNow;
        resetPortfolioIntelligenceCacheForTests();
      }
    });
  });

  it("deduplica ráfagas concurrentes en frío mediante inFlight sin llamadas duplicadas", async () => {
    resetPortfolioIntelligenceCacheForTests();
    await withEnv({
      T212_API_KEY: "unit-test-inflight-dedup-key",
      T212_API_SECRET: "unit-test-secret",
      T212_ENV: "live"
    }, async () => {
      let summaryCalls = 0;
      let positionCalls = 0;
      let releaseFetch;
      const gate = new Promise((resolve) => { releaseFetch = resolve; });

      await runWithFetch(async (url) => {
        await gate;
        if (String(url).endsWith("/api/v0/equity/account/summary")) {
          summaryCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 500,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 400, unrealizedProfitLoss: 200 }
            })
          };
        }
        if (String(url).endsWith("/api/v0/equity/positions")) {
          positionCalls += 1;
          return { ok: true, status: 200, json: async () => samplePositions() };
        }
        throw new Error("URL inesperada: " + String(url));
      }, async () => {
        const res1 = makeResponse();
        const res2 = makeResponse();
        const p1 = portfolioIntelligenceHandler(makeRequest(), res1);
        const p2 = portfolioIntelligenceHandler(makeRequest(), res2);
        releaseFetch();
        await Promise.all([p1, p2]);

        assert.equal(res1.statusCode, 200);
        assert.equal(res2.statusCode, 200);
        assert.equal(summaryCalls, 1);
        assert.equal(positionCalls, 1);
      });
    });
    resetPortfolioIntelligenceCacheForTests();
  });
});
