import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("evolution period controls expose only supported ranges", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const app = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const events = fs.readFileSync(new URL("../index-events.js", import.meta.url), "utf8");

  const controls = [...html.matchAll(/data-evo-period="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(controls, ["1D", "1W", "1M", "3M", "6M", "1Y"]);
  assert.doesNotMatch(html, />\s*TODO\s*</i);
  assert.doesNotMatch(events, /setEvolutionPeriod\(['"]TODO['"]\)/);
  assert.match(app, /const supportedPeriods = new Set\(\['1D', '1W', '1M', '3M', '6M', '1Y'\]\)/);
  assert.match(app, /supportedPeriods\.has\(requestedPeriod\) \? requestedPeriod : '1M'/);
});
