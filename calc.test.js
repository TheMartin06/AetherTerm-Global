import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import { deriveCanonicalAccountId } from "./api/snapshots.js";

const require = createRequire(import.meta.url);
const { calcPosition } = require("./calc.js");

function loadAppHelpers(customFxMap = {}) {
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
    `(() => {
      const fxEntries = ${JSON.stringify(customFxMap)};
      for (const [k, v] of Object.entries(fxEntries)) {
        liveFxToEurMap[k] = v;
      }
      return {
        computeMoneyWeightedXirr,
        compactDailySnapshotsForHistory,
        filterSnapshotsByPeriod,
        computeDividendCompoundSimulation,
        convertAmountToAccountCurrency,
        normalizeCurrencyCode
      };
    })()`,
    sandbox
  );
}

describe("AetherTerm v1.11.0 — Revisión técnica final", () => {
  it("calcula el mismo account_id en snapshots y cron-snapshots y aísla cuentas distintas", () => {
    const idCron = deriveCanonicalAccountId({
      apiKey: "key_account_alpha_123",
      envMode: "live",
      serverSecret: "secret_server_xyz",
      fallbackApiKey: "key_account_alpha_123"
    });
    const idBrowser = deriveCanonicalAccountId({
      apiKey: "key_account_alpha_123",
      envMode: "live",
      serverSecret: "secret_server_xyz"
    });
    const idOtherAccount = deriveCanonicalAccountId({
      apiKey: "key_account_beta_999",
      envMode: "live",
      serverSecret: "secret_server_xyz"
    });

    assert.equal(idCron, idBrowser);
    assert.notEqual(idCron, idOtherAccount);
  });

  it("simula reinversión en horizontes de 1 a 70 años separando cartera y efectivo acumulado", () => {
    const { computeDividendCompoundSimulation } = loadAppHelpers();
    for (const yr of [1, 10, 20, 30, 40, 50, 60, 70]) {
      const res = computeDividendCompoundSimulation({
        initial: 10000,
        monthly: 100,
        yieldPct: 4,
        growthPct: 3,
        appreciationPct: 2,
        freq: 4,
        reinvestPct: 50,
        years: yr,
        taxPct: 19
      });
      assert.equal(res.yearlyRows.length, yr);
      assert.ok(Number.isFinite(res.finalCapitalReinv) && res.finalCapitalReinv > 0);
      assert.ok(Number.isFinite(res.finalCapitalNoReinv) && res.finalCapitalNoReinv > 0);
      assert.ok(Number.isFinite(res.cashAccumulated) && res.cashAccumulated > 0);
      assert.ok(res.finalCapitalReinv > res.finalCapitalNoReinv);
    }

    const fullReinv = computeDividendCompoundSimulation({
      initial: 5000,
      monthly: 0,
      yieldPct: 5,
      growthPct: 0,
      appreciationPct: 0,
      freq: 1,
      reinvestPct: 100,
      years: 10,
      taxPct: 0
    });
    assert.equal(fullReinv.cashAccumulated, 0);
  });

  it("convierte dividendos en EUR, USD, GBP y GBX sin escalas desproporcionadas", () => {
    const { convertAmountToAccountCurrency } = loadAppHelpers({
      USD: 0.92,
      GBP: 1.18,
      GBX: 0.0118
    });

    assert.equal(convertAmountToAccountCurrency(25, "EUR", "EUR", 25), 25);
    assert.ok(Math.abs(convertAmountToAccountCurrency(10, "USD", "EUR", 9.2) - 9.2) < 1e-6);
    // Evita que un valor convertido corrupto de ~100 EUR sobre un dividendo de 2 GBP dispare la suma
    const gbpConv = convertAmountToAccountCurrency(2, "GBP", "EUR", 105);
    assert.ok(gbpConv < 5, `Esperado < 5 EUR, recibido ${gbpConv}`);
    // GBX (peniques) convertido a EUR con FX GBX=0.0118
    const gbxConv = convertAmountToAccountCurrency(200, "GBX", "EUR", null);
    assert.ok(Math.abs(gbxConv - 2.36) < 1e-6);
    // Conversión de USD a cuenta en USD
    assert.equal(convertAmountToAccountCurrency(50, "USD", "USD", null), 50);
  });

  it("verifica referencias de versión v1.11.0 y ausencia de APP_TOKEN en frontend", () => {
    const htmlSrc = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const readmeSrc = fs.readFileSync(new URL("./README.md", import.meta.url), "utf8");

    assert.ok(htmlSrc.includes("AetherTerm Global v1.11.0"));
    assert.ok(htmlSrc.includes("Cierre v1.11.0"));
    assert.ok(!htmlSrc.includes('id="app-token-input"'));
    assert.ok(!appSrc.includes("APP_TOKEN_STORAGE"));
    assert.ok(readmeSrc.includes("v1.11.0"));
  });
});

describe("Calculadora de riesgo (calcPosition)", () => {
  it("Modo INVEST limitado por saldo disponible", () => {
    const res = calcPosition({ capital: 100, entry: 50, sl: 49.9, fxToEur: 1, mode: "INVEST" });
    assert.ok(res !== null);
    assert.equal(res.cappedByCash, true);
    assert.ok(Math.abs(res.units - 2) < 1e-9);
    assert.ok(Math.abs(res.exposureEur - 100) < 1e-9);
    assert.ok(Math.abs(res.actualRiskEur - 0.2) < 1e-9);
    assert.ok(Math.abs(res.tpPrice - 50.2) < 1e-9);
    assert.ok(Math.abs(res.actualRewardEur - 0.4) < 1e-9);
  });

  it("Modo CFD sin tope de efectivo (calcula por riesgo 1.5%)", () => {
    const res = calcPosition({ capital: 100, entry: 200, sl: 199, fxToEur: 1, mode: "CFD" });
    assert.ok(res !== null);
    assert.equal(res.cappedByCash, false);
    assert.ok(Math.abs(res.units - 1.5) < 1e-9);
    assert.ok(Math.abs(res.exposureEur - 300) < 1e-9);
    assert.ok(Math.abs(res.actualRiskEur - 1.5) < 1e-9);
    assert.ok(Math.abs(res.tpPrice - 202) < 1e-9);
    assert.ok(Math.abs(res.actualRewardEur - 3.0) < 1e-9);
  });

  it("Entrada igual a Stop Loss devuelve 0 unidades sin NaN ni Infinity", () => {
    const res = calcPosition({ capital: 500, entry: 100, sl: 100, fxToEur: 1, mode: "CFD" });
    assert.ok(res !== null);
    assert.equal(res.units, 0);
    assert.equal(res.actualRiskEur, 0);
    assert.equal(res.exposureEur, 0);
    assert.equal(res.tpPrice, 100);
    assert.equal(res.actualRewardEur, 0);
  });

  it("Saldo 0 devuelve 0 unidades y 0 riesgo", () => {
    const res = calcPosition({ capital: 0, entry: 120, sl: 115, fxToEur: 1, mode: "INVEST" });
    assert.ok(res !== null);
    assert.equal(res.units, 0);
    assert.equal(res.actualRiskEur, 0);
    assert.equal(res.exposureEur, 0);
    assert.equal(res.actualRewardEur, 0);
  });

  it("Conversión de divisa USD vs EUR", () => {
    const resEur = calcPosition({ capital: 1000, entry: 100, sl: 95, fxToEur: 1.0, mode: "CFD" });
    const resUsd = calcPosition({ capital: 1000, entry: 100, sl: 95, fxToEur: 0.9, mode: "CFD" });
    assert.ok(resEur !== null && resUsd !== null);
    assert.ok(Math.abs(resEur.units - 3) < 1e-9);
    assert.ok(Math.abs(resUsd.units - (15 / 4.5)) < 1e-9);
    assert.ok(Math.abs(resUsd.actualRiskEur - 15) < 1e-9);
    assert.ok(Math.abs(resUsd.actualRewardEur - 30) < 1e-9);
  });

  it("Posición en corto (SL por encima de la entrada)", () => {
    const res = calcPosition({ capital: 1000, entry: 100, sl: 105, fxToEur: 1, mode: "CFD" });
    assert.ok(res !== null);
    assert.equal(res.isLong, false);
    assert.ok(Math.abs(res.units - 3) < 1e-9);
    assert.ok(Math.abs(res.actualRiskEur - 15) < 1e-9);
    assert.ok(Math.abs(res.tpPrice - 90) < 1e-9);
    assert.ok(Math.abs(res.actualRewardEur - 30) < 1e-9);
  });
});
