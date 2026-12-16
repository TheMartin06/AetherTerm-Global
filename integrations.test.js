import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";
import analyzeHandler from "./api/analyze.js";
import t212Handler from "./api/t212.js";
import integrationStatusHandler from "./api/integrations/status.js";
import snapshotsHandler from "./api/snapshots.js";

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

  it("rechaza credenciales Trading 212 enviadas en cabeceras del navegador", async () => {
    await withEnv({ ...env, T212_API_KEY: null, T212_API_SECRET: null }, async () => {
      const req = makeOwnerRequest("GET", { "x-t212-key": "CLIENT-T212-SECRET" });
      const res = makeResponse();
      await t212Handler(req, res);
      assert.equal(res.statusCode, 400);
      assert.doesNotMatch(JSON.stringify(res.body), /CLIENT-T212-SECRET/);
    });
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
      NEON_DATABASE_URL: null
    }, async () => {
      const req = makeOwnerRequest("GET");
      const res = makeResponse();
      integrationStatusHandler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.gemini.configured, true);
      assert.equal(res.body.trading212.configured, true);
      assert.equal(res.body.trading212.environment, "demo");
      assert.equal(res.body.snapshots.configured, false);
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
