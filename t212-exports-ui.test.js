import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("la exportación CSV oficial está integrada como acción manual y no inline", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

  for (const id of [
    "perf-t212-export",
    "perf-t212-export-from",
    "perf-t212-export-to",
    "perf-t212-export-request",
    "perf-t212-export-download",
    "perf-t212-export-status"
  ]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /value="2025-01-01"/);
  assert.match(html, /value="2026-12-26"/);
  assert.match(html, /app\.js\?v=1\.14\.0-dev28/);
  assert.doesNotMatch(html, /\bonclick\s*=/i);
  assert.match(app, /fetch\('\/api\/t212-exports'/);
  assert.match(app, /action: 'request'/);
  assert.match(app, /action: 'download'/);
  assert.match(app, /Retry-After/);
  assert.match(app, /URL\.createObjectURL\(blob\)/);
  assert.match(app, /t212ExportPanel/);
  assert.match(sw, /aetherterm-v1\.14-data-status-dev28/);
  assert.match(sw, /app\.js\?v=1\.14\.0-dev28/);
});
