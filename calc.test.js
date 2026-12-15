import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadAppHelpers() {
  const code = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const sandbox = {
    window: { appState: { activeSymbol: "OANDA:XAUUSD", activeDecimals: 2 } },
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Map,
    Set,
    Intl,
    JSON,
    parseFloat,
    isFinite,
    isNaN,
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    navigator: {}
  };
  sandbox.window.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: "app.js" });
  return vm.runInContext(
    `({
      computeMoneyWeightedXirr,
      compactDailySnapshotsForHistory,
      filterSnapshotsByPeriod,
      computeDividendCompoundSimulation,
      normalizeCurrencyCode
    })`,
    sandbox
  );
}

describe("AetherTerm v1.11.0 — Fase 5 (F09-F10) Pruebas financieras, evolución y dividendos", () => {
  it("normaliza códigos de divisa y peniques GBX/GBp de forma coherente", () => {
    const { normalizeCurrencyCode } = loadAppHelpers();
    assert.equal(normalizeCurrencyCode("eur"), "EUR");
    assert.equal(normalizeCurrencyCode("GBp"), "GBX");
    assert.equal(normalizeCurrencyCode("gbx"), "GBX");
    assert.equal(normalizeCurrencyCode(""), "");
  });

  it("calcula XIRR/TIR con flujos de efectivo fechados y devuelve null si faltan datos válidos", () => {
    const { computeMoneyWeightedXirr } = loadAppHelpers();
    const flows = [
      { amount: -1000, dateTime: "2025-01-01T10:00:00Z" },
      { amount: -500, dateTime: "2025-07-01T10:00:00Z" }
    ];
    const xirr = computeMoneyWeightedXirr(flows, 1750, new Date("2026-07-01T10:00:00Z"));
    assert.ok(xirr !== null && Number.isFinite(xirr), "Debe devolver un porcentaje anualizado numérico");
    assert.ok(xirr > 0, "Con valor final superior a aportaciones debe ser positivo");

    assert.equal(computeMoneyWeightedXirr([], 1500, new Date()), null);
    assert.equal(computeMoneyWeightedXirr(flows, 0, new Date()), null);
  });

  it("filtra muestras por periodo y compacta históricos antiguos conservando recientes", () => {
    const { filterSnapshotsByPeriod, compactDailySnapshotsForHistory } = loadAppHelpers();
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const rows = [
      { capturedAt: new Date(now - 45 * dayMs).toISOString(), total: 1000, ppl: 50 },
      { capturedAt: new Date(now - 45 * dayMs + 2 * 3600 * 1000).toISOString(), total: 1010, ppl: 60 },
      { capturedAt: new Date(now - 2 * dayMs).toISOString(), total: 1200, ppl: 120 },
      { capturedAt: new Date(now - 1 * dayMs).toISOString(), total: 1250, ppl: 150 }
    ];

    const w1 = filterSnapshotsByPeriod(rows, "1W");
    assert.equal(w1.length, 2);

    const compacted = compactDailySnapshotsForHistory(rows);
    assert.ok(compacted.length >= 3);
    const olderCompacted = compacted.filter((r) => r.compactedDaily);
    assert.equal(olderCompacted.length, 1);
    assert.equal(olderCompacted[0].total, 1010);
  });

  it("simula reinversión de dividendos con interés compuesto y retención sin mutar cartera", () => {
    const { computeDividendCompoundSimulation } = loadAppHelpers();
    const sim = computeDividendCompoundSimulation({
      initial: 5000,
      monthly: 100,
      yieldPct: 5,
      growthPct: 3,
      freq: 4,
      reinvestPct: 100,
      years: 5,
      taxPct: 19
    });
    assert.equal(sim.yearlyRows.length, 5);
    assert.ok(sim.finalCapitalReinv > 5000 + 100 * 60);
    assert.ok(sim.extraFromReinvest > 0);

    const simNoReinv = computeDividendCompoundSimulation({
      initial: 5000,
      monthly: 100,
      yieldPct: 5,
      growthPct: 3,
      freq: 4,
      reinvestPct: 0,
      years: 5,
      taxPct: 19
    });
    assert.equal(simNoReinv.extraFromReinvest, 0);
  });

  it("verifica presencia de módulos clave y seguridad en endpoints de servidor", () => {
    const snapSrc = fs.readFileSync(new URL("./api_snapshots.js", import.meta.url), "utf8");
    const cronSrc = fs.readFileSync(new URL("./api_cron_snapshots.js", import.meta.url), "utf8");
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

    assert.ok(snapSrc.includes("isWriteAuthorized"));
    assert.ok(snapSrc.includes("resolveIsolatedAccountId"));
    assert.ok(cronSrc.includes("CRON_SECRET"));
    assert.ok(appSrc.includes("renderIntegrityIndicator"));
    assert.ok(appSrc.includes("renderDividendsAdvancedModule"));
    assert.ok(appSrc.includes("renderOrdersDiaryPane"));
  });
});
