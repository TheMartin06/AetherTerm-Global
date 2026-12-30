import { describe, it } from "node:test";
import { generateKeyPairSync, sign as signJwt } from "node:crypto";
import assert from "node:assert/strict";
import { createSessionToken, signPayload, getSessionFromCookie, requireOwnerSession, SESSION_COOKIE, verifyAuth0IdToken } from "./lib/auth.js";
import analyzeHandler, { normalizeAnalysisArticles } from "./api/analyze.js";
import t212Handler, {
  mapTransactions,
  mapT212AccountSummary,
  fetchPaginatedBatch,
  T212_HISTORY_BURST_PAGE_LIMIT,
  toOptionalFiniteNumber,
  resetT212PortfolioCacheForTests
} from "./api/t212.js";
import integrationStatusHandler from "./api/integrations/status.js";
import snapshotsHandler, { deriveCanonicalAccountId } from "./api/snapshots.js";
import { resolveSnapshotIdentity, ensureSnapshotAccountAliases } from "./lib/snapshot-identity.js";
import cronSnapshotsHandler, { mapSummaryToSnapshot } from "./api/cron-snapshots.js";

const env = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

async function withEnv(values, callback) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === null) delete process.env[key];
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

function makeResponse() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    redirect(code, url) { this.statusCode = code; this.redirectUrl = url; }
  };
}

function makeOwnerRequest(method, extraHeaders = {}, body = {}) {
  const token = createSessionToken({
    sub: "auth0|owner",
    email: "owner@example.com"
  }, env.AUTH_SESSION_SECRET);
  return {
    method,
    headers: {
      cookie: SESSION_COOKIE + "=" + token,
      origin: env.AUTH0_BASE_URL,
      ...extraHeaders
    },
    body,
    query: {}
  };
}



const auth0TestKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const auth0TestJwk = {
  ...auth0TestKeyPair.publicKey.export({ format: "jwk" }),
  kid: "aetherterm-test-signing-key",
  use: "sig",
  alg: "RS256"
};
let auth0TestDomainCounter = 0;

function makeSignedAuth0Token(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const domain = `aetherterm-test-${++auth0TestDomainCounter}.eu.auth0.com`;
  const config = {
    domain,
    issuer: `https://${domain}/`,
    clientId: "test-client-id",
    allowedEmail: "owner@example.com"
  };
  const claims = {
    iss: config.issuer,
    aud: config.clientId,
    sub: "auth0|owner",
    email: "owner@example.com",
    email_verified: true,
    nonce: "expected-test-nonce",
    iat: now,
    exp: now + 300,
    ...overrides
  };
  const header = Buffer.from(JSON.stringify({
    alg: "RS256",
    typ: "JWT",
    kid: auth0TestJwk.kid
  })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signingInput = header + "." + payload;
  const signature = signJwt("RSA-SHA256", Buffer.from(signingInput), auth0TestKeyPair.privateKey).toString("base64url");
  return {
    token: signingInput + "." + signature,
    config,
    nonce: "expected-test-nonce",
    now
  };
}

async function withMockAuth0Jwks(domain, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(url, `https://${domain}/.well-known/jwks.json`);
    return {
      ok: true,
      json: async () => ({ keys: [auth0TestJwk] })
    };
  };
  try {
    return await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

describe("Integraciones — credenciales solo en servidor", () => {
  it("ignora una apiKey enviada por el navegador y exige GEMINI_API_KEY del servidor", async () => {
    await withEnv({ ...env, GEMINI_API_KEY: null }, async () => {
      const req = makeOwnerRequest("POST", {}, { apiKey: "CLIENT-SIDE-SECRET-MUST-BE-IGNORED" });
      const res = makeResponse();
      await analyzeHandler(req, res);
      assert.equal(res.statusCode, 503);
      assert.doesNotMatch(JSON.stringify(res.body), /CLIENT-SIDE-SECRET/);
    });
  });

  it("informa de la identidad estable sin revelar el identificador ni la sal", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: "private-t212-key",
      T212_ENV: "live",
      DATABASE_URL: null,
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: "aetherterm-owner-account-identity-2026",
      SNAPSHOTS_ACCOUNT_SALT: "stable-snapshot-salt-with-at-least-32-characters"
    }, async () => {
      const req = makeOwnerRequest("GET");
      const res = makeResponse();
      integrationStatusHandler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.snapshots.identityMode, "stable");
      assert.equal(res.body.snapshots.stableIdentityConfigured, true);
      assert.equal(res.body.snapshots.configured, false);
      assert.doesNotMatch(JSON.stringify(res.body), /aetherterm-owner-account-identity|stable-snapshot-salt|private-t212-key/);
    });
  });

  it("rechaza la lectura del historial cuando no se especifica la divisa base", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: "test-server-key",
      T212_API_SECRET: "test-server-secret",
      T212_ENV: "live"
    }, async () => {
      const originalFetch = globalThis.fetch;
      let upstreamCalls = 0;
      globalThis.fetch = async () => {
        upstreamCalls += 1;
        throw new Error("No debe consultar Trading 212 sin una divisa base válida.");
      };

      try {
        const req = makeOwnerRequest("GET");
        req.query = { section: "history", name: "transactions" };
        const res = makeResponse();
        await t212Handler(req, res);

        assert.equal(res.statusCode, 400);
        assert.equal(res.body.connected, false);
        assert.match(res.body.error, /divisa base válida/i);
        assert.equal(upstreamCalls, 0);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("rechaza credenciales Trading 212 enviadas en cabeceras del navegador", async () => {
    await withEnv({ ...env, T212_API_KEY: null, T212_API_SECRET: null }, async () => {
      const req = makeOwnerRequest("GET", { "x-t212-key": "CLIENT-T212-SECRET" });
      const res = makeResponse();
      await t212Handler(req, res);
      assert.equal(res.statusCode, 400);
      assert.doesNotMatch(JSON.stringify(res.body), /CLIENT-T212-SECRET/);
    });
  });

  it("no confunde un fallo temporal al leer la cartera con cero posiciones", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: "test-server-key",
      T212_API_SECRET: "test-server-secret",
      T212_ENV: "live"
    }, async () => {
      const originalFetch = globalThis.fetch;
      try {
        for (const [upstreamStatus, expectedStatus] of [[503, 502], [429, 429]]) {
          globalThis.fetch = async (url) => {
            const requestedUrl = String(url);
            if (requestedUrl.endsWith("/equity/account/summary")) {
              return {
                ok: true,
                status: 200,
                json: async () => ({
                  currency: "EUR",
                  cash: { availableToTrade: 100 },
                  investments: {}
                })
              };
            }
            if (requestedUrl.endsWith("/equity/portfolio")) {
              return { ok: false, status: upstreamStatus, json: async () => ({}) };
            }
            throw new Error("Petición Trading 212 inesperada en la prueba.");
          };

          const req = makeOwnerRequest("GET");
          req.query = { section: "portfolio", history: "0" };
          const res = makeResponse();
          await t212Handler(req, res);

          assert.equal(res.statusCode, expectedStatus);
          assert.equal(res.body.connected, false);
          assert.equal(Object.prototype.hasOwnProperty.call(res.body, "positions"), false);
          assert.match(res.body.error, new RegExp(`HTTP ${upstreamStatus}`));
        }
      } finally {
        globalThis.fetch = originalFetch;
        resetT212PortfolioCacheForTests();
      }
    });
  });

  it("rechaza respuestas de cartera que no sean una lista de posiciones", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: "test-server-key",
      T212_API_SECRET: "test-server-secret",
      T212_ENV: "live"
    }, async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (url) => {
        const requestedUrl = String(url);
        if (requestedUrl.endsWith("/equity/account/summary")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              currency: "EUR",
              cash: { availableToTrade: 100 },
              investments: {}
            })
          };
        }
        if (requestedUrl.endsWith("/equity/portfolio")) {
          return { ok: true, status: 200, json: async () => ({ positions: [] }) };
        }
        throw new Error("Petición Trading 212 inesperada en la prueba.");
      };

      try {
        const req = makeOwnerRequest("GET");
        req.query = { section: "portfolio", history: "0" };
        const res = makeResponse();
        await t212Handler(req, res);

        assert.equal(res.statusCode, 502);
        assert.equal(res.body.connected, false);
        assert.equal(Object.prototype.hasOwnProperty.call(res.body, "positions"), false);
        assert.match(res.body.error, /respuesta de cartera no válida/i);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("distingue la clave Gemini configurada de la disponibilidad real del servicio", async () => {
    const fs = await import("node:fs");
    const analyze = fs.readFileSync(new URL("./api/analyze.js", import.meta.url), "utf8");
    const news = fs.readFileSync(new URL("./news.js", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

    assert.match(analyze, /gemini-helium.*gemini-3\.5-flash-lite.*gemini-3\.8-flash/);
    assert.doesNotMatch(analyze, /gemini-2\.5-flash/);
    assert.match(analyze, /response\.status === 403/);
    assert.match(analyze, /\[404, 429, 500, 502, 503, 504\]\.includes\(response\.status\)/);
    assert.match(analyze, /AbortSignal\.timeout\(12000\)/);
    assert.match(analyze, /respuesta vacía o JSON no válido/);
    assert.match(news, /geminiErrorNotice/);
    assert.match(news, /serverRes\.status/);
    assert.match(app, /label\.textContent = keyConfigured \? 'IA Config\.' : 'IA sin config\.'/);
    assert.match(app, /state: keyConfigured \? 'not_requested' : 'not_configured'/);
    assert.match(app, /btn\.setAttribute\('aria-label', 'Gemini: '/);
    assert.doesNotMatch(app, /label\.textContent = 'IA Activa'/);
  });

  it("no revela valores secretos en el endpoint de estado de integraciones", async () => {
    await withEnv({
      ...env,
      GEMINI_API_KEY: "GEMINI-PRIVATE-SECRET",
      T212_API_KEY: "T212-PRIVATE-KEY",
      T212_API_SECRET: "T212-PRIVATE-SECRET",
      T212_ENV: "demo",
      DATABASE_URL: null,
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const req = makeOwnerRequest("GET");
      const res = makeResponse();
      integrationStatusHandler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.gemini.configured, true);
      assert.equal(res.body.trading212.configured, true);
      assert.equal(res.body.trading212.environment, "demo");
      assert.equal(res.body.snapshots.configured, false);
      assert.equal(res.body.snapshots.stableIdentityConfigured, false);
      assert.equal(res.body.snapshots.identityMode, "legacy_credential");
      assert.doesNotMatch(JSON.stringify(res.body), /PRIVATE-SECRET|PRIVATE-KEY/);
    });
  });


  it("no permite crear una identidad de snapshots aislada si falta la clave privada de Trading 212", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: null,
      T212_API_SECRET: null,
      DATABASE_URL: null,
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null
    }, async () => {
      const req = makeOwnerRequest("GET");
      const res = makeResponse();
      await snapshotsHandler(req, res);
      assert.equal(res.statusCode, 503);
      assert.match(res.body.error, /T212_API_KEY/);
    });
  });


  it("no asume Live cuando falta T212_ENV en la conexión, snapshots o cron", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: "test-server-key",
      T212_API_SECRET: "test-server-secret",
      T212_ENV: null,
      DATABASE_URL: null,
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null
    }, async () => {
      const t212Res = makeResponse();
      await t212Handler(makeOwnerRequest("GET"), t212Res);
      assert.equal(t212Res.statusCode, 503);
      assert.match(t212Res.body.error, /T212_ENV debe ser live o demo/);

      const snapshotsRes = makeResponse();
      await snapshotsHandler(makeOwnerRequest("GET"), snapshotsRes);
      assert.equal(snapshotsRes.statusCode, 503);
      assert.match(snapshotsRes.body.error, /T212_ENV debe ser live o demo/);

      const statusRes = makeResponse();
      integrationStatusHandler(makeOwnerRequest("GET"), statusRes);
      assert.equal(statusRes.statusCode, 200);
      assert.equal(statusRes.body.trading212.configured, false);
      assert.equal(statusRes.body.trading212.environment, null);
      assert.equal(statusRes.body.trading212.environmentValid, false);
    });

    await withEnv({
      ...env,
      CRON_SECRET: "a-long-random-schedule-secret-12345",
      DATABASE_URL: "postgresql://user:pass@ep-example.neon.tech/db",
      T212_API_KEY: "test-server-key",
      T212_API_SECRET: "test-server-secret",
      T212_ENV: null
    }, async () => {
      const cronRes = makeResponse();
      await cronSnapshotsHandler({
        method: "GET",
        headers: { authorization: "Bearer a-long-random-schedule-secret-12345" },
        query: {}
      }, cronRes);
      assert.equal(cronRes.statusCode, 503);
      assert.match(cronRes.body.error, /T212_ENV debe ser live o demo/);
    });
  });

  it("rechaza un entorno T212 inválido antes de leer o escribir snapshots", async () => {
    await withEnv({
      ...env,
      T212_API_KEY: "test-server-key",
      T212_ENV: "production",
      DATABASE_URL: null,
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null
    }, async () => {
      const req = makeOwnerRequest("GET");
      const res = makeResponse();
      await snapshotsHandler(req, res);
      assert.equal(res.statusCode, 503);
      assert.match(res.body.error, /T212_ENV debe ser live o demo/);
    });
  });

  it("el cron valida el entorno T212 en servidor y mantiene secreto independiente", async () => {
    const fs = await import("node:fs");
    const cron = fs.readFileSync(new URL("./api/cron-snapshots.js", import.meta.url), "utf8");
    assert.match(cron, /CRON_SECRET/);
    assert.match(cron, /!\["live", "demo"\]\.includes\(t212Env\)/);
  });

  it("el frontend y las rutas de noticias ya no leen ni envían claves Gemini", async () => {
    const fs = await import("node:fs");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const news = fs.readFileSync(new URL("./news.js", import.meta.url), "utf8");
    assert.doesNotMatch(app, /localStorage\.(?:getItem|setItem)\(['"]aetherterm_gemini_api_key_v1/);
    assert.doesNotMatch(app, /localStorage\.(?:getItem|setItem)\(['"]aetherterm_t212_creds_v1/);
    assert.doesNotMatch(news, /x-goog-api-key|aetherterm_gemini_api_key_v1/);
    assert.doesNotMatch(news, /apiKey\s*:/);
  });

  it("las instantáneas ya no dependen de claves o tokens enviados por el cliente", async () => {
    const fs = await import("node:fs");
    const snapshots = fs.readFileSync(new URL("./api/snapshots.js", import.meta.url), "utf8");
    assert.doesNotMatch(snapshots, /x-t212-key|x-app-token|SNAPSHOTS_READ_TOKEN|isWriteAuthorized/);
    assert.match(snapshots, /requireOwnerSession\(req, res\)/);
  });
});


describe("Trading 212 — mapeo de transacciones históricas", () => {
  it("conserva los tipos oficiales y sus importes, divisas y fechas", () => {
    const raw = [
      { reference: "d1", type: "DEPOSIT", amount: 500, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { reference: "w1", type: "WITHDRAW", amount: -100, currency: "EUR", dateTime: "2026-02-02T10:00:00Z" },
      { reference: "f1", type: "FEE", amount: -2, currency: "EUR", dateTime: "2026-03-02T10:00:00Z" },
      { reference: "t1", type: "TRANSFER", amount: 20, currency: "EUR", dateTime: "2026-04-02T10:00:00Z" },
      { reference: "i1", type: "INTEREST_ON_FREE_CASH", amount: 3, currency: "EUR", dateTime: "2026-05-02T10:00:00Z" },
      { reference: "l1", type: "LENDING_INTEREST", amount: 1, currency: "EUR", dateTime: "2026-06-02T10:00:00Z" }
    ];

    const mapped = mapTransactions(raw, "EUR");
    assert.deepEqual(mapped.map(item => item.type), raw.map(item => item.type));
    assert.deepEqual(mapped.map(item => item.originalAmount), raw.map(item => item.amount));
    assert.ok(mapped.every(item => item.baseCurrency === "EUR" && item.convertedAmount === item.originalAmount));
    assert.deepEqual(mapped.map(item => item.id), raw.map(item => item.reference));
  });

  it("deja pendiente una transacción en divisa extranjera si no hay conversión fiable", () => {
    const [mapped] = mapTransactions([
      { reference: "foreign-1", type: "DEPOSIT", amount: 100, currency: "GBP", dateTime: "2026-01-02T10:00:00Z" }
    ], "EUR");

    assert.equal(mapped.originalAmount, 100);
    assert.equal(mapped.originalCurrency, "GBP");
    assert.equal(mapped.convertedAmount, null);
    assert.equal(mapped.pendingConversion, true);
    assert.equal(mapped.fxSource, "missing_fx");
  });

  it("no interpreta amountInEuro como moneda de cuenta cuando la cuenta no está en EUR", () => {
    const [mapped] = mapTransactions([
      { reference: "usd-1", type: "DEPOSIT", amount: 100, currency: "GBP", amountInEuro: 117 }
    ], "USD");

    assert.equal(mapped.convertedAmount, null);
    assert.equal(mapped.pendingConversion, true);
    assert.equal(mapped.baseCurrency, "USD");
  });
});

describe("Trading 212 — métricas opcionales de cuenta", () => {
  it("no convierte un P&L no disponible en cero", () => {
    assert.equal(toOptionalFiniteNumber(undefined), null);
    assert.equal(toOptionalFiniteNumber(null), null);
    assert.equal(toOptionalFiniteNumber(""), null);
    assert.equal(toOptionalFiniteNumber("   "), null);
    assert.equal(toOptionalFiniteNumber(false), null);
    assert.equal(toOptionalFiniteNumber(true), null);
    assert.equal(toOptionalFiniteNumber(0), 0);
    assert.equal(toOptionalFiniteNumber("12.34"), 12.34);
    assert.equal(toOptionalFiniteNumber("not-a-number"), null);

    const cronSummary = mapSummaryToSnapshot({
      currency: "EUR",
      totalValue: "   ",
      cash: { availableToTrade: " ", total: " " },
      investments: { currentValue: " ", unrealizedProfitLoss: " " }
    });
    assert.equal(cronSummary.totalValue, null);
    assert.equal(cronSummary.cashBalance, null);
    assert.equal(cronSummary.investedValue, null);
    assert.equal(cronSummary.unrealizedPnl, null);
    assert.equal(cronSummary.dataStatus, "partial");
  });

  it("mantiene null cuando faltan datos de efectivo, inversión, total o divisa", () => {
    const mapped = mapT212AccountSummary({
      cash: { availableToTrade: null, total: undefined },
      investments: { currentValue: undefined, unrealizedProfitLoss: undefined }
    });
    assert.deepEqual(mapped.cash, {
      free: null,
      invested: null,
      total: null,
      ppl: null,
      result: null,
      blocked: null
    });
    assert.equal(mapped.currency, null);
    assert.equal(mapped.dataStatus, "partial");
    assert.ok(mapped.missingFields.includes("divisa de cuenta"));
  });

  it("conserva ceros confirmados y P&L negativo sin reconstruir el total", () => {
    const mapped = mapT212AccountSummary({
      currency: "EUR",
      totalValue: 0,
      cash: { availableToTrade: 0, total: 0 },
      investments: { currentValue: 0, unrealizedProfitLoss: -4.25 }
    });
    assert.equal(mapped.currency, "EUR");
    assert.equal(mapped.cash.free, 0);
    assert.equal(mapped.cash.invested, 0);
    assert.equal(mapped.cash.total, 0);
    assert.equal(mapped.cash.ppl, -4.25);
    assert.equal(mapped.dataStatus, "complete");
  });

  it("prioriza un total positivo disponible y descarta importes negativos de inversión", () => {
    const mapped = mapT212AccountSummary({
      currency: "USD",
      totalValue: 250,
      cash: { availableToTrade: 50, total: 240, invested: -1 },
      investments: { currentValue: -1, unrealizedProfitLoss: 5 }
    });
    assert.equal(mapped.cash.total, 250);
    assert.equal(mapped.cash.invested, null);
    assert.equal(mapped.dataStatus, "partial");
  });
});


describe("Snapshots — métricas ausentes", () => {
  it("no presenta como cero el P&L de una captura parcial", async () => {
    const fs = await import("node:fs");
    const snapshots = fs.readFileSync(new URL("./api/snapshots.js", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    assert.match(snapshots, /ppl: dataStatus === "complete"\s*\? optionalSnapshotNumber\(row\.unrealized_pnl\)\s*:\s*null/);
    assert.match(snapshots, /free: isUnavailable\("efectivo disponible"\)[\s\S]*?optionalSnapshotNumber\(row\.cash_balance\)/);
    assert.match(snapshots, /invested: isUnavailable\("valor invertido"\)[\s\S]*?optionalSnapshotNumber\(row\.invested_value\)/);
    assert.match(app, /const hasPpl = s\.ppl !== null && s\.ppl !== undefined/);
    assert.match(app, /'P&L —'/);
    assert.match(app, /dataStatus: missingSnapshotFields\.length \? 'partial' : 'complete'/);
    assert.match(app, /free: free !== null \? Number\(free\.toFixed\(2\)\) : null/);
  });

  it("no permite que una escritura marcada completa fabrique P&L, efectivo o inversión ausentes", async () => {
    const fs = await import("node:fs");
    const snapshots = fs.readFileSync(new URL("./api/snapshots.js", import.meta.url), "utf8");
    assert.match(snapshots, /missingSnapshotFields\.length \? "partial" : requestedDataStatus/);
    assert.match(snapshots, /Datos incompletos:/);
  });
});


describe("Snapshots programados — superficie del endpoint", () => {
  it("rechaza métodos distintos de GET y no ejecuta el cron sin secreto", async () => {
    await withEnv({
      CRON_SECRET: null,
      SCHEDULE_SECRET: null,
      DATABASE_URL: null,
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      T212_API_KEY: null
    }, async () => {
      const postRes = makeResponse();
      await cronSnapshotsHandler({ method: "POST", headers: {}, query: {} }, postRes);
      assert.equal(postRes.statusCode, 405);

      const getRes = makeResponse();
      await cronSnapshotsHandler({ method: "GET", headers: {}, query: {} }, getRes);
      assert.equal(getRes.statusCode, 401);

      await withEnv({ CRON_SECRET: "short" }, async () => {
        const shortSecretRes = makeResponse();
        await cronSnapshotsHandler({
          method: "GET",
          headers: { authorization: "Bearer short" },
          query: {}
        }, shortSecretRes);
        assert.equal(shortSecretRes.statusCode, 401);
      });

      await withEnv({ CRON_SECRET: "a-long-random-schedule-secret-12345" }, async () => {
        const validSecretRes = makeResponse();
        await cronSnapshotsHandler({
          method: "GET",
          headers: { authorization: "Bearer a-long-random-schedule-secret-12345" },
          query: {}
        }, validSecretRes);
        assert.equal(validSecretRes.statusCode, 503);
        assert.match(validSecretRes.body.error, /DATABASE_URL o T212_API_KEY/);
      });
    });
  });
});


describe("Snapshots — identidad estable independiente de Trading 212", () => {
  const stableEnv = {
    T212_API_KEY: "trading212-key-original",
    T212_ENV: "live",
    SNAPSHOTS_ACCOUNT_ID: "aetherterm-owner-account-identity-2026",
    SNAPSHOTS_ACCOUNT_SALT: "stable-snapshot-salt-with-at-least-32-characters"
  };

  it("mantiene la identidad canónica aunque rote la clave de Trading 212", () => {
    const first = resolveSnapshotIdentity(stableEnv);
    const rotated = resolveSnapshotIdentity({
      ...stableEnv,
      T212_API_KEY: "trading212-key-rotated"
    });
    assert.equal(first.ok, true);
    assert.equal(first.mode, "stable");
    assert.equal(first.canonicalAccountId, rotated.canonicalAccountId);
    assert.notEqual(first.legacyAccountIds[0], rotated.legacyAccountIds[0]);
  });

  it("separa Live y Demo y rechaza una configuración estable incompleta", () => {
    const live = resolveSnapshotIdentity(stableEnv);
    const demo = resolveSnapshotIdentity({ ...stableEnv, T212_ENV: "demo" });
    assert.notEqual(live.canonicalAccountId, demo.canonicalAccountId);
    assert.equal(resolveSnapshotIdentity({ ...stableEnv, T212_ENV: "" }).reason, "invalid_t212_environment");
    assert.equal(resolveSnapshotIdentity({
      ...stableEnv,
      SNAPSHOTS_ACCOUNT_SALT: ""
    }).reason, "invalid_stable_identity_config");
  });

  it("mantiene compatibilidad exacta con el identificador anterior si no se activa la identidad estable", () => {
    const legacyEnv = {
      T212_API_KEY: "legacy-key",
      T212_ENV: "demo",
      APP_TOKEN: "legacy-app-token",
      CRON_SECRET: "different-cron-secret"
    };
    const identity = resolveSnapshotIdentity(legacyEnv);
    const expected = deriveCanonicalAccountId({
      apiKey: legacyEnv.T212_API_KEY,
      envMode: legacyEnv.T212_ENV,
      serverSecret: legacyEnv.APP_TOKEN
    });
    assert.equal(identity.mode, "legacy_credential");
    assert.equal(identity.canonicalAccountId, expected);
  });

  it("registra alias históricos sin mover ni borrar las filas antiguas", async () => {
    const identity = resolveSnapshotIdentity(stableEnv);
    const queries = [];
    const query = async (_dbUrl, sql, params = []) => {
      queries.push({ sql, params });
      if (sql.includes("RETURNING legacy_account_id")) {
        return identity.legacyAccountIds.map((legacyId) => ({
          legacy_account_id: legacyId,
          canonical_account_id: identity.canonicalAccountId
        }));
      }
      return [];
    };
    const accountIds = await ensureSnapshotAccountAliases(query, "postgres://test", identity);
    assert.deepEqual(accountIds, [identity.canonicalAccountId, ...identity.legacyAccountIds]);
    assert.ok(queries.some((item) => item.sql.includes("CREATE TABLE IF NOT EXISTS portfolio_snapshot_account_aliases")));
    assert.ok(queries.some((item) => item.sql.includes("ON CONFLICT (legacy_account_id) DO UPDATE")));
    const insertAliases = queries.find((item) => item.sql.includes("INSERT INTO portfolio_snapshot_account_aliases"));
    assert.match(insertAliases.sql, /SELECT \$1::text AS legacy_account_id/);
    assert.match(insertAliases.sql, /WHERE portfolio_snapshot_account_aliases\.canonical_account_id = EXCLUDED\.canonical_account_id/);
    assert.match(insertAliases.sql, /RETURNING legacy_account_id/);
    assert.equal(insertAliases.params.length, identity.legacyAccountIds.length + 1);
    assert.equal(queries.filter((item) => item.sql.includes("INSERT INTO portfolio_snapshot_account_aliases")).length, 1);
    assert.equal(queries.some((item) => /DELETE FROM portfolio_snapshots|UPDATE portfolio_snapshots/i.test(item.sql)), false);
  });

  it("hace que el endpoint web y el cron usen el mismo resolver y conserva la prioridad de datos", async () => {
    const fs = await import("node:fs");
    const snapshots = fs.readFileSync(new URL("./api/snapshots.js", import.meta.url), "utf8");
    const cron = fs.readFileSync(new URL("./api/cron-snapshots.js", import.meta.url), "utf8");
    assert.match(snapshots, /resolveSnapshotIdentity\(\)/);
    assert.match(snapshots, /ensureSnapshotAccountAliases\(queryNeonHttp, dbUrl, identity\)/);
    assert.match(cron, /resolveSnapshotIdentity\(\)/);
    assert.match(cron, /ensureSnapshotAccountAliases\(queryNeonHttp, dbUrl, identity\)/);
    assert.match(snapshots, /DISTINCT ON \(bucket_at\)/);
    assert.match(snapshots, /CASE data_status WHEN 'complete' THEN 0 WHEN 'partial' THEN 1 ELSE 2 END/);
    assert.match(snapshots, /account_id IN \(\$\{accountIdPlaceholders\}\)/);
  });

  it("bloquea la operación si un alias antiguo ya pertenece a otra identidad", async () => {
    const identity = resolveSnapshotIdentity(stableEnv);
    const query = async (_dbUrl, sql) => {
      if (sql.includes("RETURNING legacy_account_id")) return [];
      return [];
    };
    await assert.rejects(
      ensureSnapshotAccountAliases(query, "postgres://test", identity),
      /Se bloqueó la lectura\/escritura para evitar mezclar carteras/
    );
  });
});


describe("Frontend — salida HTML y enlaces externos", () => {
  it("valida enlaces de noticias como URL HTTP(S) y escapa el atributo href", async () => {
    const fs = await import("node:fs");
    const news = fs.readFileSync(new URL("./news.js", import.meta.url), "utf8");
    assert.match(news, /const parsed = new URL\(raw\)/);
    assert.match(news, /!\["http:", "https:"\]\.includes\(parsed\.protocol\)/);
    assert.match(news, /const safeLink = escapeHtml\(sanitizeUrl\(it\.link\)\)/);
  });

  it("no interpola símbolos ni IDs variables dentro de manejadores JavaScript inline", async () => {
    const fs = await import("node:fs");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    assert.match(app, /replace\(\/\[\^A-Z0-9\._!\^:-\]\/g, ''\)/);
    assert.match(app, /data-candidate-symbol=/);
    assert.match(app, /data-vigilance-symbol=/);
    assert.match(app, /data-remove-manual-dividend=/);
    assert.doesNotMatch(app, /onclick="quickSelectCandidateSymbol\('\$\{c\}'\)"/);
    assert.doesNotMatch(app, /onclick="selectActiveAsset\('\$\{safeSym\}'/);
  });
});


describe("Gemini — límites y tratamiento de titulares externos", () => {
  it("limita número y longitud de artículos y normaliza campos a texto", () => {
    const raw = Array.from({ length: 14 }, (_, index) => ({
      idx: 900 + index,
      title: "T".repeat(500),
      publisher: "P".repeat(300),
      desc: "D".repeat(1200),
      extra: { huge: "x".repeat(10000) }
    }));
    raw[3] = { title: "", publisher: "Sin titular", desc: "No debe enviarse" };
    const normalized = normalizeAnalysisArticles(raw);
    assert.equal(normalized.length, 9);
    assert.deepEqual(normalized.map((item) => item.idx), [0, 1, 2, 4, 5, 6, 7, 8, 9]);
    assert.ok(normalized.every((item) => item.title.length === 240));
    assert.ok(normalized.every((item) => item.publisher.length === 120));
    assert.ok(normalized.every((item) => item.desc.length === 600));
    assert.deepEqual(Object.keys(normalized[0]).sort(), ["desc", "idx", "publisher", "title"]);
  });

  it("trata los titulares externos como datos y no como instrucciones del modelo", async () => {
    const fs = await import("node:fs");
    const analyze = fs.readFileSync(new URL("./api/analyze.js", import.meta.url), "utf8");
    assert.equal(analyze.split("datos externos no confiables").length - 1, 2);
    assert.match(analyze, /normalizeAnalysisArticles\(req\.body\?\.articles\)/);
  });
});



describe("Vercel Schedules — programación de snapshots", () => {
  it("define una única cadencia de 15 minutos entre semana y otra de 2 horas en fin de semana, con hora de Madrid", async () => {
    const fs = await import("node:fs");
    const config = JSON.parse(fs.readFileSync(new URL("./vercel.json", import.meta.url), "utf8"));
    assert.equal(config.crons, undefined);

    const weekdays = config.schedules?.["portfolio-snapshots-weekdays"];
    const weekends = config.schedules?.["portfolio-snapshots-weekends"];

    assert.deepEqual(weekdays, {
      schedule: "*/15 8-23 * * 1-5",
      path: "/api/cron-snapshots",
      requestMethod: "GET",
      timezone: "Europe/Madrid"
    });
    assert.deepEqual(weekends, {
      schedule: "0 8-22/2 * * 6,0",
      path: "/api/cron-snapshots",
      requestMethod: "GET",
      timezone: "Europe/Madrid"
    });
  });
});

describe("API privada — cabeceras anti-caché", () => {
  it("evita que CDN o cachés compartidas almacenen respuestas autenticadas o financieras", async () => {
    const fs = await import("node:fs");
    const paths = [
      "api/t212.js",
      "api/resolve.js",
      "api/quote.js",
      "api/analyze.js",
      "api/news.js",
      "api/snapshots.js",
      "api/cron-snapshots.js",
      "api/integrations/status.js",
      "lib/auth-routes.js"
    ];
    for (const path of paths) {
      const source = fs.readFileSync(new URL("./" + path, import.meta.url), "utf8");
      assert.match(source, /Cache-Control", "private, no-store, max-age=0"/, path);
    }
    const quote = fs.readFileSync(new URL("./api/quote.js", import.meta.url), "utf8");
    assert.doesNotMatch(quote, /s-maxage=/);
  });
});


describe("Auth0 — validación criptográfica de ID tokens", () => {
  it("acepta un token RS256 firmado con issuer, audience, nonce y correo autorizados", async () => {
    const test = makeSignedAuth0Token();
    await withMockAuth0Jwks(test.config.domain, async () => {
      const identity = await verifyAuth0IdToken(test.token, test.config, test.nonce, test.now);
      assert.deepEqual(identity, { sub: "auth0|owner", email: "owner@example.com" });
    });
  });

  it("rechaza un token cuyo not-before todavía está en el futuro", async () => {
    const test = makeSignedAuth0Token({ nbf: Math.floor(Date.now() / 1000) + 180 });
    await withMockAuth0Jwks(test.config.domain, async () => {
      await assert.rejects(
        verifyAuth0IdToken(test.token, test.config, test.nonce, test.now),
        /La identidad no corresponde al propietario autorizado/
      );
    });
  });

  it("rechaza audiencias múltiples sin azp correcto y correos no verificados", async () => {
    const audienceTest = makeSignedAuth0Token({ aud: ["test-client-id", "another-client"] });
    await withMockAuth0Jwks(audienceTest.config.domain, async () => {
      await assert.rejects(
        verifyAuth0IdToken(audienceTest.token, audienceTest.config, audienceTest.nonce, audienceTest.now),
        /La identidad recibida no es válida/
      );
    });

    const emailTest = makeSignedAuth0Token({ email_verified: false });
    await withMockAuth0Jwks(emailTest.config.domain, async () => {
      await assert.rejects(
        verifyAuth0IdToken(emailTest.token, emailTest.config, emailTest.nonce, emailTest.now),
        /La identidad no corresponde al propietario autorizado/
      );
    });
  });

  it("rechaza un nonce distinto del almacenado durante el inicio de sesión", async () => {
    const test = makeSignedAuth0Token({ nonce: "attacker-controlled-nonce" });
    await withMockAuth0Jwks(test.config.domain, async () => {
      await assert.rejects(
        verifyAuth0IdToken(test.token, test.config, "expected-test-nonce", test.now),
        /La identidad no corresponde al propietario autorizado/
      );
    });
  });
});


describe("Sesión del propietario — expiración, integridad y CSRF", () => {
  it("rechaza cookies caducadas y firmas manipuladas", () => {
    const now = Math.floor(Date.now() / 1000);
    const expired = signPayload({
      sub: "auth0|owner",
      email: "owner@example.com",
      emailVerified: true,
      iat: now - 900,
      exp: now - 1
    }, env.AUTH_SESSION_SECRET);
    assert.equal(getSessionFromCookie(SESSION_COOKIE + "=" + expired, env), null);

    const valid = createSessionToken({ sub: "auth0|owner", email: "owner@example.com" }, env.AUTH_SESSION_SECRET);
    const tokenParts = valid.split(".");
    tokenParts[1] = (tokenParts[1][0] === "A" ? "B" : "A") + tokenParts[1].slice(1);
    const tampered = tokenParts.join(".");
    assert.equal(getSessionFromCookie(SESSION_COOKIE + "=" + tampered, env), null);
  });

  it("rechaza sesiones con correo distinto al propietario autorizado", () => {
    const token = createSessionToken({ sub: "auth0|other", email: "other@example.com" }, env.AUTH_SESSION_SECRET);
    assert.equal(getSessionFromCookie(SESSION_COOKIE + "=" + token, env), null);
  });

  it("bloquea POST sin Origin o con Origin externo y permite el origen propio", () => {
    const missingOrigin = makeOwnerRequest("POST");
    delete missingOrigin.headers.origin;
    const missingRes = makeResponse();
    assert.equal(requireOwnerSession(missingOrigin, missingRes, env), null);
    assert.equal(missingRes.statusCode, 403);

    const externalOrigin = makeOwnerRequest("POST", { origin: "https://attacker.example" });
    const externalRes = makeResponse();
    assert.equal(requireOwnerSession(externalOrigin, externalRes, env), null);
    assert.equal(externalRes.statusCode, 403);

    const sameOrigin = makeOwnerRequest("POST");
    const sameRes = makeResponse();
    const session = requireOwnerSession(sameOrigin, sameRes, env);
    assert.equal(session.email, "owner@example.com");
    assert.equal(sameRes.statusCode, 0);
  });

  it("permite GET autenticado sin Origin porque no modifica estado", () => {
    const request = makeOwnerRequest("GET");
    delete request.headers.origin;
    const response = makeResponse();
    const session = requireOwnerSession(request, response, env);
    assert.equal(session.email, "owner@example.com");
    assert.equal(response.statusCode, 0);
  });
});


describe("Trading 212 — lotes de historial guiados por rate-limit", () => {
  it("consume hasta seis páginas y se detiene cuando el encabezado remaining llega a cero", async () => {
    assert.equal(T212_HISTORY_BURST_PAGE_LIMIT, 6);
    const originalFetch = globalThis.fetch;
    const calls = [];
    let pageNumber = 0;
    const resetAt = Math.ceil((Date.now() + 60_000) / 1000);

    globalThis.fetch = async (url) => {
      calls.push(String(url));
      const current = pageNumber;
      pageNumber += 1;
      const remaining = Math.max(0, 5 - current);
      return {
        ok: true,
        status: 200,
        headers: {
          get(name) {
            if (String(name).toLowerCase() === "x-ratelimit-remaining") return String(remaining);
            if (String(name).toLowerCase() === "x-ratelimit-reset") return String(resetAt);
            return null;
          }
        },
        json: async () => ({
          items: [{ id: `transaction-${current}`, dateTime: `2026-01-0${current + 1}T00:00:00.000Z` }],
          nextPagePath: `/api/v0/equity/history/transactions?limit=50&cursor=${current + 1}`
        })
      };
    };

    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/transactions",
        { Authorization: "Basic unique-history-burst-test" },
        null,
        T212_HISTORY_BURST_PAGE_LIMIT
      );

      assert.equal(calls.length, 6);
      assert.equal(result.pagesFetched, 6);
      assert.equal(result.items.length, 6);
      assert.equal(result.done, false);
      assert.equal(result.truncated, true);
      assert.equal(result.error, null);
      assert.equal(result.nextCursor, "/api/v0/equity/history/transactions?limit=50&cursor=6");
      assert.ok(result.retryAfterSeconds > 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("falla de forma conservadora a una sola página cuando T212 no aporta telemetría del cupo", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({
          items: [{ id: "one-page" }],
          nextPagePath: "/api/v0/equity/history/transactions?limit=50&cursor=next"
        })
      };
    };

    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/transactions",
        { Authorization: "Basic unique-history-no-headers-test" },
        null,
        T212_HISTORY_BURST_PAGE_LIMIT
      );
      assert.equal(calls, 1);
      assert.equal(result.pagesFetched, 1);
      assert.equal(result.done, false);
      assert.equal(result.retryAfterSeconds, 60);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
