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
  assert.match(html, /La variación compara la primera y la última captura disponible/);
  assert.match(html, /no como rendimiento del periodo completo/);
  assert.match(html, /solo las 10 capturas más recientes/);
  assert.match(app, /const absDelta = Number\(last\.total\) - Number\(first\.total\)/);
  assert.match(app, /\[\.\.\.periodRows\]\.reverse\(\)\.slice\(0, 10\)/);
  assert.match(app, /const supportedPeriods = new Set\(\['1D', '1W', '1M', '3M', '6M', '1Y'\]\)/);
  assert.match(app, /supportedPeriods\.has\(requestedPeriod\) \? requestedPeriod : '1M'/);
  assert.match(app, /function filterSnapshotsByPeriod\(list, period, baseCurrency, nowMs = Date\.now\(\)\)/);
  assert.match(app, /normalizeCurrencyCode\(s\.currency \|\| ''\) === targetCurrency/);
  assert.match(app, /const evolutionCurrency = normalizeCurrencyCode\(/);
  assert.match(app, /t212AccountState\?\.currency \|\| lastAccountCurrency/);
  assert.doesNotMatch(app, /periodRows\[periodRows\.length - 1\]\?\.currency \|\| lastAccountCurrency \|\| 'EUR'/);
});
