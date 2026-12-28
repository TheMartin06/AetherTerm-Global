import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("divide rangos largos de Trading 212 en informes de un año natural", () => {
  const helperSource = readFileSync(new URL("./t212-export-browser.js", import.meta.url), "utf8");
  const browserWindow = {};
  vm.runInNewContext(helperSource, { window: browserWindow });
  const split = browserWindow.AetherTermT212Export.splitDateRange;
  const ranges = split("2025-01-01", "2026-12-26");

  assert.deepEqual(JSON.parse(JSON.stringify(ranges)), [
    {
      dateFrom: "2025-01-01",
      dateTo: "2025-12-31",
      timeFrom: "2025-01-01T00:00:00.000Z",
      timeTo: "2025-12-31T23:59:59.000Z"
    },
    {
      dateFrom: "2026-01-01",
      dateTo: "2026-12-26",
      timeFrom: "2026-01-01T00:00:00.000Z",
      timeTo: "2026-12-26T23:59:59.000Z"
    }
  ]);
  assert.equal(split("2024-02-29", "2024-12-31").length, 1);
  assert.equal(split("2025-02-30", "2025-12-31").length, 0);
  assert.equal(split("2026-01-01", "2025-12-31").length, 0);
});

test("la exportación CSV oficial se solicita y descarga por tramos, respetando los límites", () => {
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
  assert.match(html, /t212-export-browser\.js\?v=1\.14\.0-dev37/);
  assert.match(html, /app\.js\?v=1\.14\.0-dev37/);
  assert.doesNotMatch(html, /\bonclick\s*=/i);
  assert.match(app, /AetherTermT212Export/);
  assert.match(app, /fetch\('\/api\/t212'/);
  assert.match(app, /action: 'request'/);
  assert.match(app, /action: 'download'/);
  assert.match(app, /nextRequestAt/);
  assert.match(app, /nextStatusAt/);
  assert.match(app, /segmentIndex/);
  assert.match(app, /Retry-After/);
  assert.match(app, /URL\.createObjectURL\(blob\)/);
  assert.match(sw, /aetherterm-v1\.14-auth-origin-dev37/);
  assert.match(sw, /t212-export-browser\.js\?v=1\.14\.0-dev37/);
  assert.match(sw, /app\.js\?v=1\.14\.0-dev37/);
});
