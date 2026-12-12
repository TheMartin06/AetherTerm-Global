const test = require("node:test");
const assert = require("node:assert/strict");
const { calcPosition } = require("./calc.js");

test("Modo INVEST limitado por saldo disponible", () => {
  const res = calcPosition({ capital: 100, entry: 50, sl: 49.9, fxToEur: 1, mode: "INVEST" });
  assert.ok(res !== null);
  assert.equal(res.cappedByCash, true);
  assert.ok(Math.abs(res.units - 2) < 1e-9);
  assert.ok(Math.abs(res.exposureEur - 100) < 1e-9);
  assert.ok(Math.abs(res.actualRiskEur - 0.2) < 1e-9);
  assert.ok(Math.abs(res.tpPrice - 50.2) < 1e-9);
  assert.ok(Math.abs(res.actualRewardEur - 0.4) < 1e-9);
});

test("Modo CFD sin tope de efectivo (calcula por riesgo 1.5%)", () => {
  const res = calcPosition({ capital: 100, entry: 200, sl: 199, fxToEur: 1, mode: "CFD" });
  assert.ok(res !== null);
  assert.equal(res.cappedByCash, false);
  assert.ok(Math.abs(res.units - 1.5) < 1e-9);
  assert.ok(Math.abs(res.exposureEur - 300) < 1e-9);
  assert.ok(Math.abs(res.actualRiskEur - 1.5) < 1e-9);
  assert.ok(Math.abs(res.tpPrice - 202) < 1e-9);
  assert.ok(Math.abs(res.actualRewardEur - 3.0) < 1e-9);
});

test("Entrada igual a Stop Loss devuelve 0 unidades sin NaN ni Infinity", () => {
  const res = calcPosition({ capital: 500, entry: 100, sl: 100, fxToEur: 1, mode: "CFD" });
  assert.ok(res !== null);
  assert.equal(res.units, 0);
  assert.equal(res.actualRiskEur, 0);
  assert.equal(res.exposureEur, 0);
  assert.equal(res.tpPrice, 100);
  assert.equal(res.actualRewardEur, 0);
});

test("Saldo 0 devuelve 0 unidades y 0 riesgo", () => {
  const res = calcPosition({ capital: 0, entry: 120, sl: 115, fxToEur: 1, mode: "INVEST" });
  assert.ok(res !== null);
  assert.equal(res.units, 0);
  assert.equal(res.actualRiskEur, 0);
  assert.equal(res.exposureEur, 0);
  assert.equal(res.actualRewardEur, 0);
});

test("Conversión de divisa USD vs EUR", () => {
  const resEur = calcPosition({ capital: 1000, entry: 100, sl: 95, fxToEur: 1.0, mode: "CFD" });
  const resUsd = calcPosition({ capital: 1000, entry: 100, sl: 95, fxToEur: 0.9, mode: "CFD" });
  assert.ok(resEur !== null && resUsd !== null);
  assert.ok(Math.abs(resEur.units - 3) < 1e-9);
  assert.ok(Math.abs(resUsd.units - (15 / 4.5)) < 1e-9);
  assert.ok(Math.abs(resUsd.actualRiskEur - 15) < 1e-9);
  assert.ok(Math.abs(resUsd.actualRewardEur - 30) < 1e-9);
});

test("Posición en corto (SL por encima de la entrada)", () => {
  const res = calcPosition({ capital: 1000, entry: 100, sl: 105, fxToEur: 1, mode: "CFD" });
  assert.ok(res !== null);
  assert.equal(res.isLong, false);
  assert.ok(Math.abs(res.units - 3) < 1e-9);
  assert.ok(Math.abs(res.actualRiskEur - 15) < 1e-9);
  assert.ok(Math.abs(res.tpPrice - 90) < 1e-9);
  assert.ok(Math.abs(res.actualRewardEur - 30) < 1e-9);
});
