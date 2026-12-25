import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPositionSnapshotTrend,
  summarizePositionSnapshotTrend
} from "./lib/position-snapshot-trend.js";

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


  it("resume el cambio del valor invertido solo con dos capturas completas de la misma divisa", () => {
    const trend = buildPositionSnapshotTrend([
      snapshot("2026-12-18", { reportedInvestedValue: 1250 }),
      snapshot("2026-12-16", { reportedInvestedValue: 1000 }),
      snapshot("2026-12-17", { dataStatus: "partial", reportedInvestedValue: 5000 }),
      snapshot("2026-12-19", { baseCurrency: "USD", reportedInvestedValue: 9000 }),
      snapshot("2026-12-20", { dataStatus: "error", reportedInvestedValue: 8000 })
    ], "EUR");
    const summary = summarizePositionSnapshotTrend(trend);

    assert.equal(summary.available, true);
    assert.equal(summary.currency, "EUR");
    assert.equal(summary.completeSnapshotCount, 2);
    assert.equal(summary.firstDate, "2026-12-16");
    assert.equal(summary.lastDate, "2026-12-18");
    assert.equal(summary.firstValue, 1000);
    assert.equal(summary.lastValue, 1250);
    assert.equal(summary.change, 250);
    assert.equal(summary.changePct, 25);
  });

  it("no inventa cambio porcentual si la primera valoración completa es cero", () => {
    const trend = buildPositionSnapshotTrend([
      snapshot("2026-12-16", { reportedInvestedValue: 0 }),
      snapshot("2026-12-17", { reportedInvestedValue: 100 })
    ], "EUR");
    const summary = summarizePositionSnapshotTrend(trend);

    assert.equal(summary.available, true);
    assert.equal(summary.change, 100);
    assert.equal(summary.changePct, null);
  });

  it("no publica delta con una única captura completa o sin capturas completas", () => {
    const one = summarizePositionSnapshotTrend(buildPositionSnapshotTrend([
      snapshot("2026-12-16")
    ], "EUR"));
    assert.equal(one.available, true);
    assert.equal(one.completeSnapshotCount, 1);
    assert.equal(one.change, null);
    assert.equal(one.changePct, null);

    const none = summarizePositionSnapshotTrend(buildPositionSnapshotTrend([
      snapshot("2026-12-16", { dataStatus: "partial" }),
      snapshot("2026-12-17", { baseCurrency: "USD" })
    ], "EUR"));
    assert.equal(none.available, false);
    assert.equal(none.completeSnapshotCount, 0);
    assert.equal(none.change, null);
  });

  it("no genera una curva sin una divisa base válida", () => {
    const result = buildPositionSnapshotTrend([snapshot("2026-12-18")], "EUR!");
    assert.equal(result.currency, null);
    assert.deepEqual(result.rows, []);
    assert.equal(result.axis, null);
  });
});
