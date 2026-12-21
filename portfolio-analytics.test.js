import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculatePortfolioComposition } from "./lib/portfolio-analytics.js";

function position(ticker, value, overrides = {}) {
  return {
    t212Ticker: ticker,
    instrumentName: ticker,
    positionValueAccount: value,
    walletCurrency: "EUR",
    instrumentCurrency: "USD",
    instrumentType: "STOCK",
    ...overrides
  };
}

describe("Inteligencia de cartera — composición y concentración", () => {
  it("calcula pesos y HHI con valores en la divisa de cuenta", () => {
    const result = calculatePortfolioComposition({
      positions: [
        position("AAA", 500),
        position("BBB", 300),
        position("CCC", 200)
      ],
      baseCurrency: "EUR",
      reportedInvestedValue: 1000
    });

    assert.equal(result.valuationStatus, "complete");
    assert.equal(result.investedValue, 1000);
    assert.equal(result.concentration.hhi, 3800);
    assert.equal(result.concentration.effectiveHoldings, 2.6316);
    assert.equal(result.concentration.top1WeightPct, 50);
    assert.equal(result.concentration.top5WeightPct, 100);
    assert.equal(result.reconciliationStatus, "matched");
    assert.deepEqual(result.topHoldings.map((item) => item.weightPct), [50, 30, 20]);
  });

  it("separa la divisa de cotización del valor en la divisa de cuenta", () => {
    const result = calculatePortfolioComposition({
      positions: [
        position("US", 600, { instrumentCurrency: "USD" }),
        position("UK", 400, { instrumentCurrency: "GBX" })
      ],
      baseCurrency: "EUR"
    });

    assert.equal(result.investedValue, 1000);
    assert.equal(result.exposures.byQuoteCurrency.length, 2);
    assert.deepEqual(
      result.exposures.byQuoteCurrency.map((item) => [item.key, item.weightPct]),
      [["USD", 60], ["GBX", 40]]
    );
    assert.match(result.exposures.classificationNote, /no representa por sí sola la exposición económica/);
  });

  it("agrupa los activos sin tipo o divisa en Sin clasificar", () => {
    const result = calculatePortfolioComposition({
      positions: [
        position("KNOWN", 750),
        position("UNKNOWN", 250, { instrumentCurrency: null, instrumentType: null })
      ],
      baseCurrency: "EUR"
    });

    assert.equal(result.valuationStatus, "complete");
    assert.equal(result.exposures.byQuoteCurrency.find((item) => item.key === "UNCLASSIFIED").weightPct, 25);
    assert.equal(result.exposures.byAssetType.find((item) => item.key === "UNCLASSIFIED").weightPct, 25);
  });

  it("no calcula concentración si falta una valoración", () => {
    const result = calculatePortfolioComposition({
      positions: [
        position("KNOWN", 900),
        position("MISSING", null)
      ],
      baseCurrency: "EUR"
    });

    assert.equal(result.valuationStatus, "partial");
    assert.equal(result.concentrationStatus, "unavailable");
    assert.equal(result.concentration, null);
    assert.equal(result.investedValue, null);
    assert.equal(result.missingValueCount, 1);
    assert.equal(result.topHoldings.length, 0);
  });

  it("no suma valores de posiciones expresados en otra divisa wallet", () => {
    const result = calculatePortfolioComposition({
      positions: [
        position("EUR", 500),
        position("USD", 500, { walletCurrency: "USD" })
      ],
      baseCurrency: "EUR"
    });

    assert.equal(result.valuationStatus, "partial");
    assert.equal(result.concentrationStatus, "unavailable");
    assert.equal(result.investedValue, null);
    assert.equal(result.knownValueSum, null);
    assert.equal(result.walletCurrencyMismatchCount, 1);
    assert.ok(result.exposures.byQuoteCurrency.every((group) => group.value === null));
    assert.ok(result.exposures.byAssetType.every((group) => group.value === null));
  });


  it("rechaza códigos de divisa mal formados y los deja sin clasificar", () => {
    const result = calculatePortfolioComposition({
      positions: [
        position("BAD", 500, {
          walletCurrency: "EUR",
          instrumentCurrency: "EURO"
        })
      ],
      baseCurrency: "EURX"
    });

    assert.equal(result.valuationStatus, "partial");
    assert.equal(result.concentrationStatus, "unavailable");
    assert.equal(result.investedValue, null);
    assert.equal(result.exposures.byQuoteCurrency[0].key, "UNCLASSIFIED");
    assert.equal(result.walletCurrencyMismatchCount, 0);
  });

  it("detecta ticker ausente y duplicados para evitar doble recuento", () => {
    const missingTicker = calculatePortfolioComposition({
      positions: [position("", 100)],
      baseCurrency: "EUR"
    });
    assert.equal(missingTicker.ok, false);
    assert.match(missingTicker.error, /no tiene ticker/);

    const duplicate = calculatePortfolioComposition({
      positions: [position("AAA", 100), position("AAA", 200)],
      baseCurrency: "EUR"
    });
    assert.equal(duplicate.ok, false);
    assert.match(duplicate.error, /Ticker duplicado/);
  });

  it("no fuerza un valor de cartera para una lista vacía sin inversión", () => {
    const result = calculatePortfolioComposition({
      positions: [],
      baseCurrency: "EUR",
      reportedInvestedValue: 0
    });
    assert.equal(result.valuationStatus, "complete");
    assert.equal(result.investedValue, 0);
    assert.equal(result.concentrationStatus, "unavailable");
    assert.equal(result.concentration, null);
  });

  it("no presenta cero invertido si la lista está vacía sin confirmación del resumen", () => {
    for (const reportedInvestedValue of [null, 100]) {
      const result = calculatePortfolioComposition({
        positions: [],
        baseCurrency: "EUR",
        reportedInvestedValue
      });
      assert.equal(result.valuationStatus, "partial");
      assert.equal(result.concentrationStatus, "unavailable");
      assert.equal(result.investedValue, null);
      assert.equal(result.concentration, null);
    }
  });

  it("trata un valor invertido reportado negativo como no disponible para conciliación", () => {
    const result = calculatePortfolioComposition({
      positions: [position("AAA", 100)],
      baseCurrency: "EUR",
      reportedInvestedValue: -10
    });

    assert.equal(result.valuationStatus, "complete");
    assert.equal(result.investedValue, 100);
    assert.equal(result.reportedInvestedValue, null);
    assert.equal(result.reconciliationDifference, null);
    assert.equal(result.reconciliationStatus, "not_comparable");
  });

  it("no trata como cero valores en blanco ni booleanos", () => {
    for (const invalid of [" ", "   ", false, true]) {
      const result = calculatePortfolioComposition({
        positions: [position("AAA", invalid)],
        baseCurrency: "EUR",
        reportedInvestedValue: 0
      });
      assert.equal(result.valuationStatus, "partial", String(invalid));
      assert.equal(result.investedValue, null, String(invalid));
      assert.equal(result.missingValueCount, 1, String(invalid));
      assert.equal(result.concentrationStatus, "unavailable", String(invalid));
    }
  });

  it("muestra la diferencia con el resumen sin ocultarla", () => {
    const result = calculatePortfolioComposition({
      positions: [position("AAA", 100)],
      baseCurrency: "EUR",
      reportedInvestedValue: 101
    });
    assert.equal(result.reconciliationDifference, -1);
    assert.equal(result.reconciliationStatus, "difference");
  });
});
