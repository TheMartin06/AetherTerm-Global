import { describe, it } from "node:test";
import assert from "node:assert/strict";
import authRouteHandler from "./api/auth/[action].js";
import { loginHandler, logoutHandler } from "./lib/auth-routes.js";
import {
  AUTH_TTLS,
  SESSION_COOKIE,
  createPkcePair,
  createSessionToken,
  getAuthConfig,
  getSessionFromCookie,
  makeCookie,
  parseCookies,
  requireOwnerSession,
  signPayload,
  verifyAuth0IdToken,
  verifySignedPayload
} from "./lib/auth.js";
import {
  createHash,
  generateKeyPairSync,
  sign as signJwt
} from "node:crypto";

const env = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

describe("Auth0 — configuración y sesión privada", () => {
  it("solo considera válida una configuración HTTPS completa", () => {
    assert.equal(getAuthConfig(env).callbackUrl, "https://aetherterm-preview.example/api/auth/callback");
    assert.equal(getAuthConfig({ ...env, AUTH0_BASE_URL: "http://aetherterm-preview.example" }), null);
    assert.equal(getAuthConfig({ ...env, AUTH_SESSION_SECRET: "short" }), null);
    assert.equal(getAuthConfig({ ...env, AUTH0_ALLOWED_EMAIL: "" }), null);
  });

  it("firma cookies de sesión, valida caducidad y restringe al correo propietario", () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signPayload({
      sub: "auth0|owner",
      email: "owner@example.com",
      emailVerified: true,
      iat: now,
      exp: now + AUTH_TTLS.sessionSeconds
    }, env.AUTH_SESSION_SECRET);
    const valid = verifySignedPayload(token, env.AUTH_SESSION_SECRET, now);
    assert.equal(valid.sub, "auth0|owner");
    assert.equal(verifySignedPayload(token + "tampered", env.AUTH_SESSION_SECRET, now), null);
    assert.equal(verifySignedPayload(token, env.AUTH_SESSION_SECRET, now + AUTH_TTLS.sessionSeconds), null);

    const cookie = makeCookie(SESSION_COOKIE, createSessionToken({
      sub: "auth0|owner",
      email: "owner@example.com"
    }, env.AUTH_SESSION_SECRET, now), AUTH_TTLS.sessionSeconds);
    assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
    assert.equal(getSessionFromCookie(SESSION_COOKIE + "=" + cookie.split(";")[0].split("=").slice(1).join("="), {
      ...env
    }).email, "owner@example.com");

    const otherOwnerToken = createSessionToken({
      sub: "auth0|intruder",
      email: "intruder@example.com"
    }, env.AUTH_SESSION_SECRET, now);
    assert.equal(getSessionFromCookie(SESSION_COOKIE + "=" + otherOwnerToken, env), null);
  });

  it("lee cookies sin confundir nombres ni valores con signos igual", () => {
    assert.deepEqual(parseCookies("a=1; __Host-aetherterm_session=abc==; b=two"), {
      a: "1",
      "__Host-aetherterm_session": "abc==",
      b: "two"
    });
  });

  it("exige sesión y mismo origen para peticiones que cambian estado", () => {
    const token = createSessionToken({ sub: "auth0|owner", email: "owner@example.com" }, env.AUTH_SESSION_SECRET);
    const response = {
      statusCode: 0,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
    const validReq = {
      method: "POST",
      headers: { cookie: SESSION_COOKIE + "=" + token, origin: env.AUTH0_BASE_URL }
    };
    assert.equal(requireOwnerSession(validReq, response, env).email, "owner@example.com");
    assert.equal(validReq.authUser.sub, "auth0|owner");

    const blockedResponse = { ...response, statusCode: 0, body: null };
    const blockedReq = { method: "POST", headers: { cookie: SESSION_COOKIE + "=" + token, origin: "https://attacker.example" } };
    assert.equal(requireOwnerSession(blockedReq, blockedResponse, env), null);
    assert.equal(blockedResponse.statusCode, 403);
  });

  it("genera un par PKCE S256 válido", () => {
    const pair = createPkcePair();
    assert.ok(pair.verifier.length >= 43 && pair.verifier.length <= 128);
    assert.equal(pair.challenge, createHash("sha256").update(pair.verifier).digest("base64url"));
  });

  it("canonicaliza el host de Preview antes de firmar la cookie de autenticación", () => {
    const keys = Object.keys(env);
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    for (const [key, value] of Object.entries(env)) process.env[key] = value;

    const makeResponse = () => ({
      statusCode: 0,
      headers: {},
      location: "",
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    });

    try {
      const branchResponse = makeResponse();
      loginHandler({
        method: "GET",
        headers: {
          host: "aetherterm-branch-preview.vercel.app",
          "x-forwarded-proto": "https"
        }
      }, branchResponse);

      assert.equal(branchResponse.statusCode, 302);
      assert.equal(branchResponse.location, env.AUTH0_BASE_URL + "/api/auth/login");
      assert.equal(branchResponse.headers["Set-Cookie"], undefined);

      const canonicalResponse = makeResponse();
      loginHandler({
        method: "GET",
        headers: {
          host: "aetherterm-preview.example",
          "x-forwarded-proto": "https"
        }
      }, canonicalResponse);

      assert.equal(canonicalResponse.statusCode, 302);
      assert.match(canonicalResponse.location, /^https:\/\/aetherterm-test\.eu\.auth0\.com\/authorize\?/);
      const authorizeUrl = new URL(canonicalResponse.location);
      assert.equal(
        authorizeUrl.searchParams.get("redirect_uri"),
        env.AUTH0_BASE_URL + "/api/auth/callback"
      );
      assert.match(canonicalResponse.headers["Set-Cookie"], /__Host-aetherterm_auth_txn=/);
    } finally {
      for (const key of keys) {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      }
    }
  });
});

describe("Auth0 — validación criptográfica de ID token", () => {
  it("valida firma RS256, issuer, audience, nonce y correo verificado del propietario", async () => {
    const domain = "auth0-jwks-test.example";
    const config = {
      domain,
      issuer: "https://" + domain + "/",
      clientId: "test-client",
      allowedEmail: "owner@example.com"
    };
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwk = publicKey.export({ format: "jwk" });
    Object.assign(jwk, { kid: "test-key", use: "sig", alg: "RS256" });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });

    try {
      const now = Math.floor(Date.now() / 1000);
      const nonce = "expected-nonce";
      const head = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-key" })).toString("base64url");
      const body = Buffer.from(JSON.stringify({
        iss: config.issuer,
        aud: config.clientId,
        sub: "auth0|owner",
        email: "owner@example.com",
        email_verified: true,
        nonce,
        iat: now,
        exp: now + 300
      })).toString("base64url");
      const input = head + "." + body;
      const signature = signJwt("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url");
      const token = input + "." + signature;

      assert.deepEqual(await verifyAuth0IdToken(token, config, nonce), {
        sub: "auth0|owner",
        email: "owner@example.com"
      });
      await assert.rejects(() => verifyAuth0IdToken(token, config, "wrong-nonce"));
      const wrongAzpBody = Buffer.from(JSON.stringify({
        iss: config.issuer,
        aud: config.clientId,
        azp: "different-client",
        sub: "auth0|owner",
        email: "owner@example.com",
        email_verified: true,
        nonce,
        iat: now,
        exp: now + 300
      })).toString("base64url");
      const wrongAzpInput = head + "." + wrongAzpBody;
      const wrongAzpSignature = signJwt("RSA-SHA256", Buffer.from(wrongAzpInput), privateKey).toString("base64url");
      await assert.rejects(() => verifyAuth0IdToken(wrongAzpInput + "." + wrongAzpSignature, config, nonce));
      const tokenParts = token.split(".");
      const signatureWithOneSignificantBitChanged =
        (tokenParts[2][0] === "A" ? "B" : "A") + tokenParts[2].slice(1);
      await assert.rejects(
        () => verifyAuth0IdToken(tokenParts[0] + "." + tokenParts[1] + "." + signatureWithOneSignificantBitChanged, config, nonce)
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});


describe("Auth0 — protección de rutas y caché", () => {
  it("exige sesión en todas las API privadas y mantiene el cron con su secreto independiente", async () => {
    const fs = await import("node:fs");
    for (const path of [
      "api/analyze.js",
      "api/t212.js",
      "api/snapshots.js",
      "api/quote.js",
      "api/resolve.js",
      "api/news.js",
      "api/integrations/status.js"
    ]) {
      assert.match(fs.readFileSync(new URL("./" + path, import.meta.url), "utf8"), /requireOwnerSession\(req, res\)/);
    }
    const cron = fs.readFileSync(new URL("./api/cron-snapshots.js", import.meta.url), "utf8");
    assert.match(cron, /CRON_SECRET/);
    const middleware = fs.readFileSync(new URL("./middleware.js", import.meta.url), "utf8");
    assert.match(middleware, /getSessionFromCookie/);
    assert.match(middleware, /status: 503/);
    assert.match(middleware, /\/api\/cron-snapshots/);
    assert.match(middleware, /\/logged-out\.html/);
    assert.match(middleware, /\/logged-out\.css/);
  });


  it("protege el logout contra CSRF exigiendo POST y Origin autorizado, y finaliza en logged-out.html", () => {
    const keys = ["AUTH0_DOMAIN", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET", "AUTH0_BASE_URL", "AUTH0_ALLOWED_EMAIL", "AUTH_SESSION_SECRET"];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    for (const [key, value] of Object.entries(env)) process.env[key] = value;

    const makeRes = () => ({
      headers: {},
      statusCode: 0,
      location: "",
      body: null,
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      redirect(code, location) { this.statusCode = code; this.location = location; return this; }
    });

    try {
      const getRes = makeRes();
      logoutHandler({ method: "GET", headers: {} }, getRes);
      assert.equal(getRes.statusCode, 405);
      assert.equal(getRes.headers.Allow, "POST");
      assert.equal(getRes.headers["Cache-Control"], "private, no-store, max-age=0");
      assert.equal(getRes.headers["Set-Cookie"], undefined);

      const csrfRes = makeRes();
      logoutHandler({ method: "POST", headers: { origin: "https://evil.example" } }, csrfRes);
      assert.equal(csrfRes.statusCode, 403);
      assert.equal(csrfRes.headers["Cache-Control"], "private, no-store, max-age=0");
      assert.equal(csrfRes.headers["Set-Cookie"], undefined);

      const noOriginRes = makeRes();
      logoutHandler({ method: "POST", headers: {} }, noOriginRes);
      assert.equal(noOriginRes.statusCode, 403);
      assert.equal(noOriginRes.headers["Cache-Control"], "private, no-store, max-age=0");
      assert.equal(noOriginRes.headers["Set-Cookie"], undefined);

      const redirectRes = makeRes();
      logoutHandler({ method: "POST", headers: { origin: env.AUTH0_BASE_URL } }, redirectRes);
      const target = new URL(redirectRes.location);
      assert.equal(redirectRes.statusCode, 302);
      assert.equal(redirectRes.headers["Cache-Control"], "private, no-store, max-age=0");
      assert.equal(target.pathname, "/v2/logout");
      assert.equal(target.searchParams.get("returnTo"), env.AUTH0_BASE_URL + "/logged-out.html");
      assert.ok(Array.isArray(redirectRes.headers["Set-Cookie"]));

      const jsonRes = makeRes();
      logoutHandler({ method: "POST", headers: { origin: env.AUTH0_BASE_URL, accept: "application/json" } }, jsonRes);
      assert.equal(jsonRes.statusCode, 200);
      assert.equal(jsonRes.headers["Cache-Control"], "private, no-store, max-age=0");
      assert.equal(jsonRes.body.ok, true);
      assert.equal(new URL(jsonRes.body.logoutUrl).searchParams.get("returnTo"), env.AUTH0_BASE_URL + "/logged-out.html");
      assert.ok(Array.isArray(jsonRes.headers["Set-Cookie"]));
    } finally {
      for (const key of keys) {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      }
    }
  });

  it("no incluye el HTML principal en la caché offline del service worker", async () => {
    const fs = await import("node:fs");
    const sw = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");
    assert.doesNotMatch(sw, /"\.\/index\.html"/);
    assert.doesNotMatch(sw, /"\.\/",/);
    assert.match(sw, /aetherterm-v1\.15-rc1/);
    assert.match(sw, /request\.mode === "navigate"/);
    assert.match(sw, /request\.destination === "document"/);
    assert.match(sw, /!isCacheableStaticAsset\(req, url\)/);
  });
});


describe("Auth0 — enrutado compacto para Vercel Hobby", () => {
  it("mantiene las cuatro rutas Auth0 bajo un único endpoint dinámico", () => {
    const keys = [
      "AUTH0_DOMAIN",
      "AUTH0_CLIENT_ID",
      "AUTH0_CLIENT_SECRET",
      "AUTH0_BASE_URL",
      "AUTH0_ALLOWED_EMAIL",
      "AUTH_SESSION_SECRET"
    ];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    for (const key of keys) delete process.env[key];

    const makeResponse = () => ({
      statusCode: 0,
      body: null,
      headers: {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      setHeader(name, value) { this.headers[name] = value; }
    });

    try {
      const sessionResponse = makeResponse();
      authRouteHandler({ method: "GET", query: { action: "session" }, headers: {} }, sessionResponse);
      assert.equal(sessionResponse.statusCode, 503);
      assert.equal(sessionResponse.body.authenticated, false);

      const unknownResponse = makeResponse();
      authRouteHandler({ method: "GET", query: { action: "unknown" }, headers: {} }, unknownResponse);
      assert.equal(unknownResponse.statusCode, 404);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
