import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const helperSource = fs.readFileSync(new URL("./performance-summary.js", import.meta.url), "utf8");
const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const workerSource = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");

function loadSummaryHelpers() {
  const window = {};
  vm.runInNewContext(helperSource, { window });
  return window.AetherTermPerformanceSummary;
}

describe("Resumen de rendimiento — P&L realizado y órdenes", () => {
  it("conserva P&L realizado positivo, negativo y cero del resumen de T212", () => {
    const helpers = loadSummaryHelpers();
    assert.equal(helpers.readRealizedPnl({ result: 12.34 }), 12.34);
    assert.equal(helpers.readRealizedPnl({ result: "-12.88" }), -12.88);
    assert.equal(helpers.readRealizedPnl({ result: 0 }), 0);
  });

  it("no interpreta valores ausentes o inválidos como P&L cero", () => {
    const helpers = loadSummaryHelpers();
    assert.equal(helpers.readRealizedPnl(null), null);
    assert.equal(helpers.readRealizedPnl({}), null);
    assert.equal(helpers.readRealizedPnl({ result: "" }), null);
    assert.equal(helpers.readRealizedPnl({ result: " " }), null);
    assert.equal(helpers.readRealizedPnl({ result: true }), null);
    assert.equal(helpers.readRealizedPnl({ result: "NaN" }), null);
  });

  it("cuenta solo órdenes con estado exacto FILLED, sin incluir canceladas o pendientes", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeExecutedOrders([
      { status: "FILLED" },
      { status: "filled" },
      { status: "CANCELLED" },
      { status: "NEW" },
      { status: "PARTIALLY_FILLED" },
      { status: "" },
      null
    ], true);
    assert.equal(result.count, 2);
    assert.equal(result.complete, true);
    assert.equal(result.label, "2 órdenes ejecutadas");
  });

  it("no muestra cero como definitivo mientras el historial de órdenes siga parcial", () => {
    const helpers = loadSummaryHelpers();
    const empty = helpers.summarizeExecutedOrders([], false);
    assert.equal(empty.count, 0);
    assert.equal(empty.complete, false);
    assert.match(empty.label, /conteo pendiente/i);

    const partial = helpers.summarizeExecutedOrders([{ status: "FILLED" }], false);
    assert.equal(partial.count, 1);
    assert.match(partial.label, /historial parcial/i);
  });

  it("conecta ambos indicadores a sus elementos y precarga el helper en la aplicación", () => {
    assert.match(htmlSource, /<script src="performance-summary\.js"><\/script>[\s\S]*?<script src="app\.js"><\/script>/);
    assert.match(workerSource, /\.\/performance-summary\.js/);
    assert.match(workerSource, /aetherterm-v1\.12\.5-/);
    assert.match(appSource, /performanceSummary\?\.readRealizedPnl\(t212AccountState\?\.cash\)/);
    assert.match(appSource, /performanceSummary\.summarizeExecutedOrders\(orders, ordersComplete\)/);
    assert.match(appSource, /realPnlEl\.textContent = `\$\{realizedSign\}\$\{apiRealized\.toFixed\(2\)\} \$\{safeAcc\}`/);
    assert.match(appSource, /ordCntEl\.textContent = executionSummary\.label/);
  });
});
