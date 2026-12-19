import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseT212PositionsResponse, toOptionalFiniteNumber } from "./lib/t212-positions.js";

function position(overrides = {}) {
  return {
    instrument: {
      ticker: "AAPL_US_EQ",
      isin: "US0378331005",
      name: "Apple Inc.",
      currency: "USD"
    },
    quantity: 2,
    averagePricePaid: 150,
    currentPrice: 200,
    quantityAvailableForTrading: 2,
    quantityInPies: 0,
    walletImpact: {
      currency: "EUR",
      currentValue: 368,
      fxImpact: 8,
      totalCost: 276,
      unrealizedProfitLoss: 92
    },
    ...overrides
  };
}

describe("Trading 212 — parser aislado de posiciones", () => {
  it("conserva el valor de cartera en divisa de cuenta sin aplicar un segundo cambio FX", () => {
    const result = parseT212PositionsResponse([position()], {
      baseCurrency: "EUR",
      reportedInvestedValue: 368
    });
    assert.equal(result.ok, true);
    assert.equal(result.dataStatus, "complete");
    assert.equal(result.positions[0].instrumentCurrency, "USD");
    assert.equal(result.positions[0].positionValueAccount, 368);
    assert.equal(result.positions[0].walletCurrency, "EUR");
    assert.equal(result.positions[0].fxImpactAccount, 8);
    assert.equal(result.positionsValueSum, 368);
    assert.equal(result.reconciliationDifference, 0);
    assert.equal(result.reconciliationStatus, "matched");
  });

  it("admite currencyCode como compatibilidad con payloads anteriores", () => {
    const raw = position();
    raw.instrument = {
      ticker: "AAPL_US_EQ",
      isin: "US0378331005",
      name: "Apple Inc.",
      currencyCode: "USD"
    };
    const result = parseT212PositionsResponse([raw], {
      baseCurrency: "EUR",
      reportedInvestedValue: 368
    });
    assert.equal(result.ok, true);
    assert.equal(result.dataStatus, "complete");
    assert.equal(result.positions[0].instrumentCurrency, "USD");
  });

  it("conserva ISIN, tipo y cantidades disponibles/Pies", () => {
    const result = parseT212PositionsResponse([position({
      instrument: { ...position().instrument, type: "ETF" },
      quantityAvailableForTrading: 1.5,
      quantityInPies: 0.5
    })], { baseCurrency: "EUR", reportedInvestedValue: 368 });
    assert.equal(result.positions[0].isin, "US0378331005");
    assert.equal(result.positions[0].instrumentType, "ETF");
    assert.equal(result.positions[0].quantityAvailable, 1.5);
    assert.equal(result.positions[0].quantityInPies, 0.5);
  });

  it("no convierte campos numéricos ausentes o inválidos en cero", () => {
    const result = parseT212PositionsResponse([
      position({ currentPrice: null, quantity: "bad" })
    ], { baseCurrency: "EUR", reportedInvestedValue: 368 });
    assert.equal(result.dataStatus, "partial");
    assert.equal(result.positions[0].currentPrice, null);
    assert.equal(result.positions[0].quantity, null);
    assert.ok(result.missingFields.includes("positions[0].currentPrice"));
    assert.ok(result.missingFields.includes("positions[0].quantity"));
  });

  it("marca como parcial las cantidades y precios unitarios negativos", () => {
    for (const field of ["quantity", "averagePricePaid", "currentPrice"]) {
      const result = parseT212PositionsResponse([
        position({ [field]: -1 })
      ], {
        baseCurrency: "EUR",
        reportedInvestedValue: 368
      });

      assert.equal(result.ok, true);
      assert.equal(result.dataStatus, "partial", field);
      assert.equal(result.positions[0][field], null, field);
      assert.ok(
        result.missingFields.includes(`positions[0].${field}`),
        `Debe señalar ${field} como ausente/inválido.`
      );
    }
  });

  it("marca como incompletas las valoraciones monetarias negativas", () => {
    const rawPosition = position();
    rawPosition.walletImpact = {
      ...rawPosition.walletImpact,
      currentValue: -10
    };
    const positionResult = parseT212PositionsResponse([rawPosition], {
      baseCurrency: "EUR",
      reportedInvestedValue: 368
    });
    assert.equal(positionResult.dataStatus, "partial");
    assert.equal(positionResult.positions[0].positionValueAccount, null);
    assert.equal(positionResult.positionsValueSum, null);
    assert.equal(positionResult.reconciliationStatus, "not_comparable");
    assert.ok(positionResult.missingFields.includes("positions[0].walletImpact.currentValue"));

    const accountResult = parseT212PositionsResponse([], {
      baseCurrency: "EUR",
      reportedInvestedValue: -10
    });
    assert.equal(accountResult.dataStatus, "partial");
    assert.equal(accountResult.reportedInvestedValue, null);
    assert.equal(accountResult.positionsValueSum, null);
    assert.ok(accountResult.missingFields.includes("account.investments.currentValue"));
  });

  it("rechaza una respuesta que no sea un array", () => {
    const result = parseT212PositionsResponse({ positions: [] }, {
      baseCurrency: "EUR", reportedInvestedValue: 0
    });
    assert.equal(result.ok, false);
    assert.equal(result.dataStatus, "error");
    assert.deepEqual(result.positions, []);
  });

  it("no interpreta una lista vacía como cartera vacía si el resumen informa inversión", () => {
    const result = parseT212PositionsResponse([], {
      baseCurrency: "EUR", reportedInvestedValue: 100
    });
    assert.equal(result.ok, true);
    assert.equal(result.dataStatus, "partial");
    assert.ok(result.missingFields.some((field) => field.includes("lista vacía")));
    assert.equal(result.positionsValueSum, null);
    assert.equal(result.reconciliationDifference, null);
    assert.equal(result.reconciliationStatus, "not_comparable");
  });

  it("acepta una lista vacía cuando el resumen confirma valor invertido cero", () => {
    const result = parseT212PositionsResponse([], {
      baseCurrency: "EUR", reportedInvestedValue: 0
    });
    assert.equal(result.ok, true);
    assert.equal(result.dataStatus, "complete");
    assert.equal(result.positionCount, 0);
    assert.equal(result.positionsValueSum, 0);
    assert.equal(result.reconciliationDifference, 0);
    assert.equal(result.reconciliationStatus, "matched");
  });

  it("marca como parcial una divisa wallet distinta de la divisa base", () => {
    const result = parseT212PositionsResponse([position()], {
      baseCurrency: "USD", reportedInvestedValue: 368
    });
    assert.equal(result.dataStatus, "partial");
    assert.equal(result.positionsValueSum, null);
    assert.equal(result.reconciliationDifference, null);
    assert.equal(result.reconciliationStatus, "not_comparable");
    assert.ok(result.missingFields.some((field) => field.startsWith("currency_mismatch:")));
  });


  it("no suma valores cuando se desconoce la divisa base de la cuenta", () => {
    const result = parseT212PositionsResponse([position()], {
      baseCurrency: null,
      reportedInvestedValue: 368
    });
    assert.equal(result.dataStatus, "partial");
    assert.equal(result.positionsValueSum, null);
    assert.equal(result.reconciliationDifference, null);
    assert.equal(result.reconciliationStatus, "not_comparable");
  });

  it("no agrega valores si las posiciones tienen divisas wallet mezcladas", () => {
    const second = position({
      instrument: {
        ticker: "MSFT_US_EQ", isin: "US5949181045",
        name: "Microsoft", currency: "USD"
      },
      walletImpact: {
        currency: "USD", currentValue: 100, fxImpact: 0,
        totalCost: 90, unrealizedProfitLoss: 10
      }
    });
    const result = parseT212PositionsResponse([position(), second], {
      baseCurrency: "EUR", reportedInvestedValue: 468
    });
    assert.equal(result.dataStatus, "partial");
    assert.equal(result.positionsValueSum, null);
    assert.equal(result.reconciliationDifference, null);
    assert.equal(result.reconciliationStatus, "not_comparable");
  });


  it("no suma valores cuando una posición carece de divisa wallet", () => {
    const incompleteCurrency = position({
      instrument: {
        ...position().instrument,
        ticker: "MISSING_CURRENCY_US_EQ"
      },
      walletImpact: {
        currency: null,
        currentValue: 100,
        fxImpact: 0,
        totalCost: 90,
        unrealizedProfitLoss: 10
      }
    });
    const result = parseT212PositionsResponse(
      [position(), incompleteCurrency],
      { baseCurrency: "EUR", reportedInvestedValue: 468 }
    );
    assert.equal(result.dataStatus, "partial");
    assert.equal(result.positionsValueSum, null);
    assert.equal(result.reconciliationDifference, null);
    assert.equal(result.reconciliationStatus, "not_comparable");
    assert.ok(result.missingFields.includes("positions[1].walletImpact.currency"));
  });

  it("rechaza tickers ausentes o duplicados", () => {
    const missingTicker = position({
      instrument: { currency: "USD", isin: "US0378331005", name: "Apple" }
    });
    const missing = parseT212PositionsResponse([missingTicker], {
      baseCurrency: "EUR", reportedInvestedValue: 368
    });
    assert.equal(missing.ok, false);

    const duplicated = parseT212PositionsResponse([position(), position()], {
      baseCurrency: "EUR", reportedInvestedValue: 736
    });
    assert.equal(duplicated.ok, false);
    assert.match(duplicated.errors[0], /más de una vez/);
  });

  it("informa la diferencia frente al resumen sin ocultarla ni aplicar tolerancias inventadas", () => {
    const result = parseT212PositionsResponse([position()], {
      baseCurrency: "EUR", reportedInvestedValue: 370
    });
    assert.equal(result.dataStatus, "complete");
    assert.equal(result.reconciliationDifference, -2);
    assert.equal(result.reconciliationStatus, "difference");
  });

  it("distingue cero explícito de dato ausente", () => {
    assert.equal(toOptionalFiniteNumber(0), 0);
    assert.equal(toOptionalFiniteNumber("0"), 0);
    assert.equal(toOptionalFiniteNumber(null), null);
    assert.equal(toOptionalFiniteNumber(undefined), null);
    assert.equal(toOptionalFiniteNumber(""), null);
    assert.equal(toOptionalFiniteNumber("no-numérico"), null);
    assert.equal(toOptionalFiniteNumber(false), null);
  });
});
