import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { demoApiResponse } from "../lib/demo-fixtures.js";

test("public demo fixtures return a complete synthetic portfolio", async () => {
  const request = new Request("https://aetherterm-global-git-demo-full-app-public-test.vercel.app/api/t212?section=portfolio&history=0");
  const response = demoApiResponse(request);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.connected, true);
  assert.equal(payload.env, "demo");
  assert.equal(payload.currency, "EUR");
  assert.ok(payload.positions.length >= 5);
  assert.equal(payload.history.truncatedSections.transactions, false);
  assert.ok(payload.positions.every((position) => position.frontend === "DEMO"));
});

test("public demo serves paginated-history endpoint with completed synthetic records", async () => {
  const request = new Request("https://aetherterm-global-git-demo-full-app-public-test.vercel.app/api/t212?section=history&name=transactions&currency=EUR");
  const response = demoApiResponse(request);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.done, true);
  assert.equal(payload.connected, true);
  assert.ok(payload.items.length > 0);
});

test("public demo never permits API mutations", async () => {
  for (const path of ["/api/t212", "/api/snapshots", "/api/analyze", "/api/cron-snapshots"]) {
    const response = demoApiResponse(new Request("https://aetherterm-global-git-demo-full-app-public-test.vercel.app" + path, { method: "POST" }));
    assert.equal(response.status, 403, path);
  }
});

test("public demo does not expose auth or cron handlers", async () => {
  for (const path of ["/api/auth/login", "/api/auth/callback", "/api/cron-snapshots"]) {
    const response = demoApiResponse(new Request("https://aetherterm-global-git-demo-full-app-public-test.vercel.app" + path));
    assert.equal(response.status, 404, path);
  }
});

test("public demo fixture contains no broker, database or AI secrets", async () => {
  const source = await readFile(new URL("../lib/demo-fixtures.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /T212_API_KEY|T212_API_SECRET|DATABASE_URL|GEMINI_API_KEY|AUTH_SESSION_SECRET/);
  const middleware = await readFile(new URL("../middleware.js", import.meta.url), "utf8");
  assert.match(middleware, /VERCEL_ENV === "preview"/);
  assert.match(middleware, /VERCEL_GIT_COMMIT_REF === "demo\/full-app-public"/);
  assert.match(middleware, /url\.hostname\.startsWith\("aetherterm-global-git-demo-full-app-public-"/);
});
