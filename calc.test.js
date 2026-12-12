const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { calcPosition } = require('./calc.js');

describe('calcPosition - Calculadora de Riesgo Trading 212', () => {
  it('Modo Invest limitado por saldo disponible (1:1)', () => {
    // Saldo 100€, entrada 50€, SL 49.5€ (dist 0.5€). Riesgo 1.5% = 1.5€.
    // Por riesgo daría 3 unidades (150€), pero por saldo máximo solo puede comprar 2 unidades (100€).
    const res = calcPosition({ capital: 100, entry: 50, sl: 49.5, fxToEur: 1, mode: 'INVEST' });
    assert.equal(res.cappedByCash, true);
    assert.equal(res.units, 2);
    assert.equal(res.notionalEur, 100);
    assert.equal(res.actualRiskEur, 1);
    assert.equal(res.actualRewardEur, 2);
    assert.equal(res.tpPrice, 51);
  });

  it('Modo CFD sin límite de efectivo (permite apalancamiento respetando el 1.5% de riesgo)', () => {
    const res = calcPosition({ capital: 100, entry: 50, sl: 49.5, fxToEur: 1, mode: 'CFD' });
    assert.equal(res.cappedByCash, false);
    assert.equal(res.units, 3);
    assert.equal(res.notionalEur, 150);
    assert.equal(res.actualRiskEur, 1.5);
    assert.equal(res.actualRewardEur, 3);
  });

  it('Entrada igual a Stop Loss devuelve 0 unidades para evitar división por cero', () => {
    const res = calcPosition({ capital: 1000, entry: 100, sl: 100, fxToEur: 1, mode: 'CFD' });
    assert.equal(res.units, 0);
    assert.equal(res.actualRiskEur, 0);
    assert.equal(res.notionalEur, 0);
  });

  it('Saldo 0 devuelve 0 en todos los resultados', () => {
    const res = calcPosition({ capital: 0, entry: 100, sl: 95, fxToEur: 1, mode: 'INVEST' });
    assert.equal(res.units, 0);
    assert.equal(res.actualRiskEur, 0);
    assert.equal(res.notionalEur, 0);
  });

  it('Conversión de divisa USD a EUR correcta', () => {
    // Saldo 1000€, riesgo 15€. Entrada 100 USD, SL 90 USD (dist 10 USD).
    // Con fxToEur = 0.9, riesgo por unidad = 9€. Unidades = 15 / 9 = 1.6666...
    const res = calcPosition({ capital: 1000, entry: 100, sl: 90, fxToEur: 0.9, mode: 'CFD' });
    assert.equal(res.isLong, true);
    assert.ok(Math.abs(res.units - (15 / 9)) < 1e-6);
    assert.ok(Math.abs(res.actualRiskEur - 15) < 1e-6);
    assert.equal(res.tpPrice, 120);
  });

  it('Posición en corto (SL por encima de la entrada)', () => {
    // Entrada 100€, SL 105€ (dist 5€). TP debe ser 100 - (5 * 2) = 90€.
    const res = calcPosition({ capital: 1000, entry: 100, sl: 105, fxToEur: 1, mode: 'CFD' });
    assert.equal(res.isLong, false);
    assert.equal(res.units, 3); // 15€ / 5€ = 3
    assert.equal(res.tpPrice, 90);
    assert.equal(res.actualRiskEur, 15);
    assert.equal(res.actualRewardEur, 30);
  });
});
