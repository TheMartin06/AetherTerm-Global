import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";
import snapshotsHandler from "./api/snapshots.js";

const authEnv = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

function makeResponse() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(name, value) { this.headers[name] = value; }
  };
}

describe("API de snapshots agregados — métodos no admitidos", () => {
  it("rechaza métodos no admitidos antes de consultar o modificar Neon", async () => {
    const keys = [
      ...Object.keys(authEnv),
      "T212_API_KEY", "T212_ENV", "DATABASE_URL", "POSTGRES_URL",
      "NEON_DATABASE_URL", "SNAPSHOTS_ACCOUNT_ID", "SNAPSHOTS_ACCOUNT_SALT"
    ];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    Object.assign(process.env, authEnv, {
      T212_API_KEY: "unit-test-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db"
    });
    for (const key of ["POSTGRES_URL", "NEON_DATABASE_URL", "SNAPSHOTS_ACCOUNT_ID", "SNAPSHOTS_ACCOUNT_SALT"]) {
      delete process.env[key];
    }

    const originalFetch = globalThis.fetch;
    let databaseCalls = 0;
    globalThis.fetch = async () => {
      databaseCalls += 1;
      throw new Error("Neon no debe consultarse para un método no admitido.");
    };

    try {
      const token = createSessionToken({
        sub: "auth0|owner",
        email: "owner@example.com"
      }, authEnv.AUTH_SESSION_SECRET);
      const res = makeResponse();
      await snapshotsHandler({
        method: "PUT",
        headers: {
          cookie: SESSION_COOKIE + "=" + token,
          origin: authEnv.AUTH0_BASE_URL
        },
        query: {}
      }, res);

      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.Allow, "GET, POST");
      assert.equal(databaseCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
