import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { callGeminiWithFallback } from "./api/analyze.js";
import middleware from "./middleware.js";

const calcSandbox = { globalThis: {} };
vm.runInNewContext(fs.readFileSync(new URL("./calc.js", import.meta.url), "utf8"), calcSandbox);
const calc = calcSandbox.globalThis.AetherCalc;

describe("v1.15.0-rc1 — Regression suite for technical, security & UI fixes", () => {
  it("calc.js rejects short positions whose computed take-profit is <= 0", () => {
    assert.equal(calc.calcPosition({ capital: 1000, entry: 100, sl: 150, fxToEur: 1, mode: "CFD" }), null);
    assert.equal(calc.calcPosition({ capital: 1000, entry: 100, sl: 160, fxToEur: 1, mode: "CFD" }), null);
    assert.equal(calc.calcPosition({ capital: 0, entry: 100, sl: 160, fxToEur: 1, mode: "CFD" }), null);

    const validShort = calc.calcPosition({ capital: 1000, entry: 100, sl: 120, fxToEur: 1, mode: "CFD" });
    assert.ok(validShort);
    assert.equal(validShort.isLong, false);
    assert.equal(validShort.tpPrice, 60);

    const validLong = calc.calcPosition({ capital: 1000, entry: 100, sl: 90, fxToEur: 1, mode: "INVEST" });
    assert.ok(validLong);
    assert.equal(validLong.isLong, true);
    assert.equal(validLong.tpPrice, 120);
  });

  it("api/analyze.js falls back across Gemini models on HTTP 404 and stops immediately on HTTP 403", async () => {
    const originalFetch = globalThis.fetch;
    try {
      const calls404 = [];
      globalThis.fetch = async (url) => {
        calls404.push(url);
        if (calls404.length === 1) {
          return new Response("model retired", { status: 404 });
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ items: [], situation: { situationTitle: "ok" } }) }] } }]
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      };
      const fallbackRes = await callGeminiWithFallback("fake-key", "hola");
      assert.equal(fallbackRes.ok, true);
      assert.equal(calls404.length, 2);

      const calls403 = [];
      globalThis.fetch = async (url) => {
        calls403.push(url);
        return new Response("forbidden", { status: 403 });
      };
      const forbiddenRes = await callGeminiWithFallback("fake-key", "hola");
      assert.equal(forbiddenRes.ok, false);
      assert.equal(forbiddenRes.status, 403);
      assert.equal(calls403.length, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("middleware sets Cache-Control: no-store on unauthenticated 302 login redirect", () => {
    const keys = ["AUTH0_DOMAIN", "AUTH0_CLIENT_ID", "AUTH0_CLIENT_SECRET", "AUTH0_BASE_URL", "AUTH0_ALLOWED_EMAIL", "AUTH_SESSION_SECRET"];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    process.env.AUTH0_DOMAIN = "demo-tenant.eu.auth0.com";
    process.env.AUTH0_CLIENT_ID = "client_id";
    process.env.AUTH0_CLIENT_SECRET = "client_secret";
    process.env.AUTH0_BASE_URL = "https://preview.aetherterm.example";
    process.env.AUTH0_ALLOWED_EMAIL = "owner@example.com";
    process.env.AUTH_SESSION_SECRET = "a".repeat(48);

    try {
      const response = middleware(new Request("https://preview.aetherterm.example/", { method: "GET" }));
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("Location"), "https://preview.aetherterm.example/api/auth/login");
      assert.equal(response.headers.get("Cache-Control"), "no-store");
    } finally {
      for (const key of keys) {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      }
    }
  });

  it("API 500 catch blocks never expose raw internal err.message", () => {
    for (const file of [
      "./api/analyze.js",
      "./api/cron-snapshots.js",
      "./api/news.js",
      "./api/quote.js",
      "./api/snapshots.js",
      "./api/t212.js"
    ]) {
      const src = fs.readFileSync(new URL(file, import.meta.url), "utf8");
      assert.doesNotMatch(src, /status\(500\)\.json\([\s\S]{0,120}\berr\.message\b/, file + " must not return err.message in 500 response");
    }
  });

  it("repo hygiene, PWA icons, manifest and FX coverage banner refresh are wired cleanly", () => {
    const gitignore = fs.readFileSync(new URL("./.gitignore", import.meta.url), "utf8");
    assert.match(gitignore, /^node_modules\/$/m);
    assert.match(gitignore, /^\.env$/m);

    const manifest = JSON.parse(fs.readFileSync(new URL("./manifest.json", import.meta.url), "utf8"));
    assert.equal(manifest.icons.length, 3);
    for (const iconPath of ["icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"]) {
      const buf = fs.readFileSync(new URL("./" + iconPath, import.meta.url));
      assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], iconPath + " must be a valid PNG");
      assert.ok(buf.length > 1000, iconPath + " should not be empty");
    }

    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    assert.match(appSrc, /function refreshPositionsCoverageStatus\(/);
    assert.match(appSrc, /function rerenderPortfolioFromState\(\)\s*\{[\s\S]*refreshPositionsCoverageStatus\(/);
    assert.match(appSrc, /validPoints\.length < 2/);
    assert.match(appSrc, /!Number\.isFinite\(d\.getTime\(\)\)/);

    const styles = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    assert.match(styles, /header\.editorial-header-bar\s*\{\s*position:\s*relative;/);
    assert.match(styles, /\.globe-overlay-row\s*\{/);
  });
});
