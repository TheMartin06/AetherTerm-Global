import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildMonthlyDividendSeries } from "./lib/dividend-history.js";

describe("Histórico mensual de dividendos — solo cobros reales convertibles", () => {
  it("agrupa cobros por mes y excluye registros fuera de los últimos doce meses", () => {
    const result = buildMonthlyDividendSeries([
      { paidOn: "2026-01-15T12:00:00.000Z", amount: 2.5 },
      { paidOn: "2026-11-02T12:00:00.000Z", amount: 1.25 },
      { paidOn: "2026-11-20T12:00:00.000Z", amount: 0.75 },
      { paidOn: "2026-12-10T12:00:00.000Z", amount: 3 },
      { paidOn: "2025-12-31T12:00:00.000Z", amount: 100 },
      { paidOn: "2027-01-01T12:00:00.000Z", amount: 200 }
    ], { now: "2026-12-24T12:00:00.000Z", months: 12 });

    assert.equal(result.ok, true);
    assert.equal(result.monthWindow, 12);
    assert.equal(result.recordCount, 4);
    assert.equal(result.monthCount, 3);
    assert.deepEqual(result.buckets.map((bucket) => bucket.key), [
      "2026-01",
      "2026-11",
      "2026-12"
    ]);
    assert.deepEqual(result.buckets.map((bucket) => bucket.amount), [2.5, 2, 3]);
    assert.equal(result.maxMagnitude, 3);
  });

  it("cuenta fechas e importes inválidos sin convertirlos en ceros", () => {
    const result = buildMonthlyDividendSeries([
      { paidOn: null, amount: 99 },
      { paidOn: "2026-11-10T12:00:00.000Z", amount: null },
      { paidOn: "2026-11-12T12:00:00.000Z", amount: "" },
      { paidOn: "2026-11-15T12:00:00.000Z", amount: 1.5 }
    ], { now: "2026-12-24T12:00:00.000Z", months: 12 });

    assert.equal(result.recordCount, 1);
    assert.equal(result.invalidDateCount, 1);
    assert.equal(result.invalidAmountCount, 2);
    assert.equal(result.buckets.length, 1);
    assert.equal(result.buckets[0].amount, 1.5);
  });

  it("no inventa meses vacíos cuando no existen cobros con fecha", () => {
    const result = buildMonthlyDividendSeries([], {
      now: "2026-12-24T12:00:00.000Z"
    });

    assert.equal(result.ok, true);
    assert.equal(result.recordCount, 0);
    assert.equal(result.monthCount, 0);
    assert.deepEqual(result.buckets, []);
    assert.equal(result.maxMagnitude, 0);
  });

  it("conserva importes negativos y escala por magnitud absoluta", () => {
    const result = buildMonthlyDividendSeries([
      { paidOn: "2026-10-10T12:00:00.000Z", amount: 4 },
      { paidOn: "2026-11-10T12:00:00.000Z", amount: -2 }
    ], { now: "2026-12-24T12:00:00.000Z" });

    assert.deepEqual(result.buckets.map((bucket) => bucket.amount), [4, -2]);
    assert.equal(result.maxMagnitude, 4);
  });

  it("limita ventanas excesivas y devuelve un estado inválido ante una fecha de referencia rota", () => {
    const clamped = buildMonthlyDividendSeries([], {
      now: "2026-12-24T12:00:00.000Z",
      months: 100
    });
    const invalid = buildMonthlyDividendSeries([], { now: "fecha inválida" });

    assert.equal(clamped.monthWindow, 36);
    assert.equal(invalid.ok, false);
    assert.equal(invalid.reason, "invalid_reference_time");
  });
});

describe("UI — gráfico mensual de cobros de dividendos", () => {
  it("muestra solo meses con registros y comunica que una barra ausente no equivale a cero", () => {
    const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const worker = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");

    assert.match(html, /id="dividend-monthly-history-chart" role="img"/);
    assert.match(html, /Los meses sin barra no se interpretan como cero/);
    assert.match(html, /<script type="module" src="dividend-history-browser\.js"><\/script>/);
    assert.match(app, /window\.AetherTermDividendHistory\?\.buildMonthlyDividendSeries/);
    assert.match(app, /filteredDivs\.map\(\(dividend\) =>/);
    assert.match(app, /convertDividendAmountToAccountCurrency\(/);
    assert.match(app, /t212ActivityState\.doneSections\?\.dividends === true/);
    assert.match(app, /const historyFresh = isHistoryCacheFresh\(t212ActivityState\)/);
    assert.match(app, /const mappingCurrent = t212ActivityState\.dividendMappingRefreshPending !== true/);
    assert.match(app, /historyComplete &&\s+historyFresh &&\s+mappingCurrent/);
    assert.match(app, /última lectura antigua/);
    assert.match(app, /reclasificación de distribuciones pendiente/);
    assert.match(app, /paidOn: dividend\.paidOn \|\| dividend\.dateTime \|\| null/);
    assert.match(app, /monthlySeries\.invalidDateCount \+ monthlySeries\.invalidAmountCount/);
    assert.match(app, /monthlySeries\.buckets\.map\(\(bucket\) =>/);
    assert.match(worker, /\.\/dividend-history-browser\.js/);
    assert.match(worker, /\.\/lib\/dividend-history\.js/);
  });
});
