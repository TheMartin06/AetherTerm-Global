import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPositionSnapshotTrend } from "./lib/position-snapshot-trend.js";

function snapshot(snapshotDate, overrides = {}) {
  return {
    snapshotDate,
    baseCurrency: "EUR",
    dataStatus: "complete",
    reportedInvestedValue: 1000,
    positionsValueSum: 995,
    ...overrides
  };
}

describe("Histórico diario — curva de valoración sin datos inventados", () => {
  it("ordena cronológicamente las capturas aunque la API las devuelva en descendente", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-18"),
      snapshot("2026-12-16"),
      snapshot("2026-12-17")
    ], "EUR");

    assert.deepEqual(result.rows.map((row) => row.snapshotDate), [
      "2026-12-16", "2026-12-17", "2026-12-18"
    ]);
    assert.equal(result.series.reportedInvestedValue[0].length, 3);
  });

  it("no mezcla divisas y utiliza la fecha de otra divisa como hueco", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-16"),
      snapshot("2026-12-17", { baseCurrency: "USD", reportedInvestedValue: 900 }),
      snapshot("2026-12-18")
    ], "EUR");

    assert.equal(result.rows.length, 3);
    assert.equal(result.rows[1].currencyMatches, false);
    assert.equal(result.rows[1].reportedInvestedValue, null);
    assert.equal(result.series.reportedInvestedValue.length, 2);
    assert.deepEqual(
      result.series.reportedInvestedValue.map((segment) => segment.length),
      [1, 1]
    );
  });

  it("conserva un cero real y mantiene los importes ausentes como huecos", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-16", { reportedInvestedValue: 0, positionsValueSum: null }),
      snapshot("2026-12-17", { reportedInvestedValue: null, positionsValueSum: 0 })
    ], "EUR");

    assert.equal(result.rows[0].reportedInvestedValue, 0);
    assert.equal(result.rows[0].positionsValueSum, null);
    assert.equal(result.rows[1].reportedInvestedValue, null);
    assert.equal(result.rows[1].positionsValueSum, 0);
    assert.equal(result.series.reportedInvestedValue[0][0].value, 0);
    assert.equal(result.series.positionsValueSum[0][0].value, 0);
  });

  it("rechaza booleanos, cadenas en blanco, infinitos y valores negativos como puntos de la curva", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-16", { reportedInvestedValue: " ", positionsValueSum: false }),
      snapshot("2026-12-17", { reportedInvestedValue: -1, positionsValueSum: "Infinity" }),
      snapshot("2026-12-18", { reportedInvestedValue: "125.50", positionsValueSum: 0 })
    ], "EUR");

    assert.equal(result.rows.length, 3);
    assert.equal(result.rows[0].reportedInvestedValue, null);
    assert.equal(result.rows[0].positionsValueSum, null);
    assert.equal(result.rows[1].reportedInvestedValue, null);
    assert.equal(result.rows[1].positionsValueSum, null);
    assert.equal(result.rows[2].reportedInvestedValue, 125.5);
    assert.equal(result.rows[2].positionsValueSum, 0);
    assert.equal(result.series.reportedInvestedValue.length, 1);
    assert.equal(result.series.reportedInvestedValue[0].length, 1);
  });

  it("excluye las capturas con error y las fechas inexistentes sin convertirlas en vacío", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-16"),
      snapshot("2026-12-17", { dataStatus: "error", reportedInvestedValue: 2000, positionsValueSum: 2000 }),
      snapshot("2026-02-30", { reportedInvestedValue: 3000 }),
      snapshot("not-a-date", { reportedInvestedValue: 4000 }),
      snapshot("2026-12-18")
    ], "EUR");

    assert.equal(result.rows.length, 3, "La captura fallida se conserva como hueco para no unir días a través de un error.");
    assert.equal(result.rows[1].dataStatus, "error");
    assert.equal(result.rows[1].reportedInvestedValue, null);
    assert.deepEqual(result.series.reportedInvestedValue.map((segment) => segment.length), [1, 1]);
  });

  it("abre un hueco si faltan uno o más días de capturas", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-14"),
      snapshot("2026-12-17")
    ], "EUR");

    assert.deepEqual(result.series.reportedInvestedValue.map((segment) => segment.length), [1, 1]);
  });

  it("etiqueta correctamente una cartera cuyo valor máximo confirmado es cero", () => {
    const result = buildPositionSnapshotTrend([
      snapshot("2026-12-18", { reportedInvestedValue: 0, positionsValueSum: 0 })
    ], "EUR");
    assert.equal(result.axis.labelMaxValue, 0);
    assert.equal(result.axis.maxValue, 1);
    assert.equal(result.series.reportedInvestedValue[0][0].y, result.axis.bottom);
  });

  it("coloca una sola captura centrada en el eje temporal", () => {
    const result = buildPositionSnapshotTrend([snapshot("2026-12-18")], "EUR");
    assert.equal(result.series.reportedInvestedValue[0][0].x, 300);
    assert.equal(result.series.positionsValueSum[0][0].x, 300);
  });

  it("no genera una curva sin una divisa base válida", () => {
    const result = buildPositionSnapshotTrend([snapshot("2026-12-18")], "EUR!");
    assert.equal(result.currency, null);
    assert.deepEqual(result.rows, []);
    assert.equal(result.axis, null);
  });
});
