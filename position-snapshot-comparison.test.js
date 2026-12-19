import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comparePositionSnapshots } from "./lib/position-snapshot-comparison.js";

function snapshot(snapshotDate, overrides = {}) {
  return {
    snapshotDate,
    baseCurrency: "EUR",
    dataStatus: "complete",
    positionsValueSum: 500,
    ...overrides
  };
}

function position(ticker, value, overrides = {}) {
  return {
    t212Ticker: ticker,
    instrumentName: ticker,
    positionValueAccount: value,
    quantity: 1,
    walletCurrency: "EUR",
    ...overrides
  };
}

describe("Histórico diario — comparación de posiciones", () => {
  it("calcula cambios de valor y variación porcentual para posiciones presentes en ambas capturas", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18", { positionsValueSum: 450 }),
      [position("AAA", 150, { quantity: 2 }), position("BBB", 300, { quantity: 5 })],
      snapshot("2026-12-17", { positionsValueSum: 400 }),
      [position("AAA", 100, { quantity: 1 }), position("BBB", 300, { quantity: 5 })]
    );

    assert.equal(result.ok, true);
    assert.equal(result.currency, "EUR");
    assert.equal(result.completeComparison, true);
    assert.equal(result.positionsValueSumChange, 50);
    assert.deepEqual(result.positions.map((row) => [
      row.ticker, row.delta, row.deltaPct,
      row.previousQuantity, row.currentQuantity, row.quantityChange,
      row.previousWeightPct, row.currentWeightPct, row.weightChangePp
    ]), [
      ["AAA", 50, 50, 1, 2, 1, 25, 33.3333, 8.3333],
      ["BBB", 0, 0, 5, 5, 0, 75, 66.6667, -8.3333]
    ]);
  });

  it("detecta posiciones nuevas y cerradas solo con dos capturas completas", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18"),
      [position("NEW", 125), position("HELD", 100)],
      snapshot("2026-12-17"),
      [position("CLOSED", 80), position("HELD", 100)]
    );

    const byTicker = new Map(result.positions.map((row) => [row.ticker, row]));
    assert.equal(byTicker.get("NEW").status, "new");
    assert.equal(byTicker.get("NEW").previousValue, 0);
    assert.equal(byTicker.get("NEW").delta, 125);
    assert.equal(byTicker.get("NEW").previousQuantity, 0);
    assert.equal(byTicker.get("NEW").quantityChange, 1);
    assert.equal(byTicker.get("CLOSED").status, "closed");
    assert.equal(byTicker.get("CLOSED").currentValue, 0);
    assert.equal(byTicker.get("CLOSED").delta, -80);
    assert.equal(byTicker.get("CLOSED").currentQuantity, 0);
    assert.equal(byTicker.get("CLOSED").quantityChange, -1);
  });

  it("no interpreta ausencias como cero cuando alguna de las capturas es parcial", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18", { dataStatus: "partial" }),
      [position("NEW", 125), position("HELD", 110)],
      snapshot("2026-12-17"),
      [position("HELD", 100)]
    );

    const byTicker = new Map(result.positions.map((row) => [row.ticker, row]));
    assert.equal(result.completeComparison, false);
    assert.equal(byTicker.get("NEW").status, "not_comparable");
    assert.equal(byTicker.get("NEW").previousValue, null);
    assert.equal(byTicker.get("NEW").delta, null);
    assert.equal(byTicker.get("NEW").weightChangePp, null);
    assert.equal(byTicker.get("NEW").quantityChange, null);
    assert.equal(byTicker.get("HELD").delta, 10);
    assert.equal(byTicker.get("HELD").quantityChange, null);
    assert.equal(byTicker.get("HELD").previousWeightPct, null);
    assert.equal(byTicker.get("HELD").currentWeightPct, null);
    assert.equal(byTicker.get("HELD").weightChangePp, null);
    assert.equal(result.positionsValueSumChange, null, "Una suma de captura parcial no debe presentarse como cambio completo.");
  });

  it("no etiqueta como nueva o cerrada una posición sin valoración válida", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18"),
      [position("NEW", " ")],
      snapshot("2026-12-17"),
      []
    );
    assert.equal(result.positions[0].status, "not_comparable");
    assert.equal(result.positions[0].currentValue, null);
    assert.equal(result.positions[0].delta, null);
  });

  it("oculta el cambio de unidades cuando falta una cantidad válida", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18"),
      [position("AAA", 150, { quantity: " " })],
      snapshot("2026-12-17"),
      [position("AAA", 100, { quantity: 1 })]
    );
    assert.equal(result.positions[0].previousQuantity, 1, "La cantidad anterior conocida debe conservarse.");
    assert.equal(result.positions[0].currentQuantity, null, "La cantidad ausente permanece no disponible.");
    assert.equal(result.positions[0].quantityChange, null);
  });

  it("no calcula cambios cuando las divisas base son distintas", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18", { baseCurrency: "USD" }),
      [position("AAA", 150)],
      snapshot("2026-12-17"),
      [position("AAA", 100)]
    );
    assert.equal(result.ok, false);
    assert.equal(result.reason, "currency_mismatch");
    assert.deepEqual(result.positions, []);
  });

  it("no compara capturas erróneas ni snapshots ausentes", () => {
    assert.equal(comparePositionSnapshots(
      snapshot("2026-12-18", { dataStatus: "error" }),
      [],
      snapshot("2026-12-17"),
      []
    ).reason, "snapshot_error");
    assert.equal(comparePositionSnapshots(
      snapshot("2026-12-18"),
      [],
      null,
      []
    ).reason, "missing_snapshot");
  });

  it("mantiene como no disponibles los valores nulos, booleanos o en blanco", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18"),
      [position("AAA", " ")],
      snapshot("2026-12-17"),
      [position("AAA", false)]
    );
    assert.equal(result.positions[0].previousValue, null);
    assert.equal(result.positions[0].currentValue, null);
    assert.equal(result.positions[0].delta, null);
    assert.equal(result.positions[0].status, "not_comparable");
  });

  it("no compara valores de posición cuya divisa wallet no coincide con la divisa base", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18", { dataStatus: "partial" }),
      [position("AAA", 120, { walletCurrency: "USD" })],
      snapshot("2026-12-17", { dataStatus: "partial" }),
      [position("AAA", 100)]
    );

    assert.equal(result.completeComparison, false);
    assert.equal(result.positions[0].currentValue, null);
    assert.equal(result.positions[0].previousValue, 100);
    assert.equal(result.positions[0].delta, null);
    assert.equal(result.positions[0].status, "not_comparable");
  });

  it("no infiere nuevas o cerradas si el detalle no coincide con el contador de la captura", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18", { positionCount: 2 }),
      [position("NEW", 125)],
      snapshot("2026-12-17", { positionCount: 1 }),
      [position("CLOSED", 80)]
    );

    assert.equal(result.completeComparison, false);
    const byTicker = new Map(result.positions.map((row) => [row.ticker, row]));
    assert.equal(byTicker.get("NEW").status, "not_comparable");
    assert.equal(byTicker.get("NEW").previousValue, null);
    assert.equal(byTicker.get("CLOSED").status, "not_comparable");
    assert.equal(byTicker.get("CLOSED").currentValue, null);
    assert.equal(result.positionsValueSumChange, null);
  });

  it("rechaza listas con tickers vacíos o duplicados en lugar de escoger una fila arbitraria", () => {
    const duplicate = comparePositionSnapshots(
      snapshot("2026-12-18"),
      [position("AAA", 100), position(" AAA ", 200)],
      snapshot("2026-12-17"),
      [position("AAA", 90)]
    );
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.reason, "invalid_positions");
  });

  it("normaliza el ticker y no crea delta porcentual cuando el valor anterior es cero", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18"),
      [position("aaa", 20)],
      snapshot("2026-12-17"),
      [position(" AAA ", 0)]
    );
    assert.equal(result.positions.length, 1);
    assert.equal(result.positions[0].delta, 20);
    assert.equal(result.positions[0].deltaPct, null);
  });

  it("solo calcula el cambio de suma si ambos importes están disponibles", () => {
    const result = comparePositionSnapshots(
      snapshot("2026-12-18", { positionsValueSum: null }),
      [position("AAA", 10)],
      snapshot("2026-12-17", { positionsValueSum: 5 }),
      [position("AAA", 5)]
    );
    assert.equal(result.positions[0].delta, 5);
    assert.equal(result.positionsValueSumChange, null);
  });
});
