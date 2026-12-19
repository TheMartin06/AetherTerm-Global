import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatPortfolioSnapshotRow,
  isValidPortfolioSnapshotTotal,
  normalizeSnapshotOptionalFields,
  normalizeSnapshotHistoryQuery,
  normalizeSnapshotCurrency
} from "./api/snapshots.js";

function snapshot(overrides = {}) {
  return {
    id: 1,
    captured_at: "2026-12-18T22:45:00.000Z",
    bucket_at: "2026-12-18T22:45:00.000Z",
    cadence_mode: "weekday_15m",
    base_currency: "EUR",
    portfolio_value: "100.00",
    cash_balance: "0.00",
    invested_value: "0.00",
    unrealized_pnl: "0.00",
    data_status: "complete",
    source: "schedule",
    error_message: null,
    ...overrides
  };
}

describe("API de snapshots agregados — preservación de campos ausentes", () => {
  it("normaliza rangos admitidos, limita la paginación y no permite pedir todo el histórico con un periodo inválido", () => {
    assert.deepEqual(normalizeSnapshotHistoryQuery({}), {
      period: "1M",
      limit: 2500,
      offset: 0
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      period: "TODO",
      limit: "9000",
      offset: "999999999999999999999"
    }), {
      period: "1M",
      limit: 5000,
      offset: 50000
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      period: "6m",
      limit: "125.9",
      offset: "-10"
    }), {
      period: "6M",
      limit: 125,
      offset: 0
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      period: "1Y",
      limit: "invalid",
      offset: "invalid"
    }), {
      period: "1Y",
      limit: 2500,
      offset: 0
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      limit: "0.5"
    }), {
      period: "1M",
      limit: 1,
      offset: 0
    });
  });

  it("exige una divisa base ISO explícita y nunca presupone EUR", () => {
    assert.equal(normalizeSnapshotCurrency("EUR"), "EUR");
    assert.equal(normalizeSnapshotCurrency(" gbp "), "GBP");
    assert.equal(normalizeSnapshotCurrency("GBX"), "GBX");
    assert.equal(normalizeSnapshotCurrency(undefined), null);
    assert.equal(normalizeSnapshotCurrency(null), null);
    assert.equal(normalizeSnapshotCurrency(""), null);
    assert.equal(normalizeSnapshotCurrency("EURO"), null);
    assert.equal(normalizeSnapshotCurrency(true), null);
  });

  it("acepta un total confirmado de cero y rechaza importes ausentes o fuera de rango", () => {
    assert.equal(isValidPortfolioSnapshotTotal(0), true);
    assert.equal(isValidPortfolioSnapshotTotal("0.00"), true);
    assert.equal(isValidPortfolioSnapshotTotal(125.5), true);
    assert.equal(isValidPortfolioSnapshotTotal(null), false);
    assert.equal(isValidPortfolioSnapshotTotal(undefined), false);
    assert.equal(isValidPortfolioSnapshotTotal(""), false);
    assert.equal(isValidPortfolioSnapshotTotal("   "), false);
    assert.equal(isValidPortfolioSnapshotTotal(true), false);
    assert.equal(isValidPortfolioSnapshotTotal(-0.01), false);
    assert.equal(isValidPortfolioSnapshotTotal(1e12 + 1), false);
    assert.equal(isValidPortfolioSnapshotTotal(Number.NaN), false);
  });

  it("acepta ceros reales, rechaza booleanos y negativos en efectivo/inversión y conserva P&L negativo", () => {
    const validZeros = normalizeSnapshotOptionalFields({
      cashBalance: 0,
      investedValue: "0.00",
      unrealizedPnl: 0
    });
    assert.deepEqual(validZeros, {
      cashBalance: 0,
      investedValue: 0,
      unrealizedPnl: 0,
      missingFields: []
    });

    const invalidAmounts = normalizeSnapshotOptionalFields({
      cashBalance: true,
      investedValue: -25,
      unrealizedPnl: -12.5
    });
    assert.deepEqual(invalidAmounts, {
      cashBalance: 0,
      investedValue: 0,
      unrealizedPnl: -12.5,
      missingFields: ["efectivo disponible", "valor invertido"]
    });
  });

  it("marca como parciales los opcionales ausentes, booleanos y cadenas en blanco", () => {
    const result = normalizeSnapshotOptionalFields({
      cashBalance: false,
      investedValue: "   ",
      unrealizedPnl: undefined
    });
    assert.deepEqual(result, {
      cashBalance: 0,
      investedValue: 0,
      unrealizedPnl: 0,
      missingFields: ["efectivo disponible", "valor invertido", "P&L no realizado"]
    });
  });

  it("conserva ceros reales cuando la captura es completa", () => {
    const result = formatPortfolioSnapshotRow(snapshot());
    assert.equal(result.dataStatus, "complete");
    assert.equal(result.total, 100);
    assert.equal(result.free, 0);
    assert.equal(result.invested, 0);
    assert.equal(result.ppl, 0);
    assert.equal(formatPortfolioSnapshotRow(snapshot({ base_currency: null })).currency, null);
    assert.equal(formatPortfolioSnapshotRow(snapshot({ base_currency: "EURO" })).currency, null);

    const blankValues = formatPortfolioSnapshotRow(snapshot({
      portfolio_value: "   ",
      cash_balance: " ",
      invested_value: " ",
      unrealized_pnl: " "
    }));
    assert.equal(blankValues.total, null);
    assert.equal(blankValues.free, null);
    assert.equal(formatPortfolioSnapshotRow(snapshot({ portfolio_value: false })).total, null);
    assert.equal(blankValues.invested, null);
    assert.equal(blankValues.ppl, null);
  });

  it("oculta únicamente los ceros técnicos de campos ausentes en una captura parcial", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      cash_balance: "0.00",
      invested_value: "0.00",
      unrealized_pnl: "-5.00",
      data_status: "partial",
      error_message: "Datos incompletos: efectivo disponible, valor invertido"
    }));
    assert.equal(result.total, 100, "El total sí es válido en una parcial guardada.");
    assert.equal(result.free, null);
    assert.equal(result.invested, null);
    assert.equal(result.ppl, null);
    assert.equal(result.dataStatus, "partial");
  });

  it("mantiene los campos válidos de una parcial cuando solo falta el P&L", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      cash_balance: "25.50",
      invested_value: "74.50",
      unrealized_pnl: "0.00",
      data_status: "partial",
      error_message: "Datos incompletos: P&L no realizado"
    }));
    assert.equal(result.total, 100);
    assert.equal(result.free, 25.5);
    assert.equal(result.invested, 74.5);
    assert.equal(result.ppl, null);
  });

  it("trata de forma conservadora las parciales antiguas sin detalle de campos ausentes", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      data_status: "partial",
      error_message: null
    }));
    assert.equal(result.total, 100);
    assert.equal(result.free, null);
    assert.equal(result.invested, null);
    assert.equal(result.ppl, null);
  });

  it("no presenta los marcadores numéricos de una captura errónea como datos reales", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      portfolio_value: "0.00",
      cash_balance: "0.00",
      invested_value: "0.00",
      unrealized_pnl: "0.00",
      data_status: "error",
      error_message: "Trading 212 HTTP 503"
    }));
    assert.equal(result.currency, null);
    assert.equal(result.total, null);
    assert.equal(result.free, null);
    assert.equal(result.invested, null);
    assert.equal(result.ppl, null);
    assert.equal(result.dataStatus, "error");
  });
});
