import test from "node:test";
import assert from "node:assert/strict";
import { buildPerformanceLedger } from "../lib/performance-ledger.js";
import { buildPortfolioPerformanceAttribution } from "../lib/performance-attribution.js";

/**
 * SYNTHETIC DIAGNOSTIC FIXTURES — T-05 / Unexplained Residual Analysis.
 *
 * These tests use strictly synthetic broker-shaped fixtures (zero real account
 * data) to demonstrate and guard the accounting mechanisms that can produce an
 * unexplained negative residual (such as the historical −4,48 EUR observed in
 * dev37) and to verify that AetherTerm preserves explicit Partial status rather
 * than forcing reconciliation to zero.
 */

test("synthetic T-05 case 1: standalone wallet FX conversion FEE stays separated from executionTaxAccountAmount", () => {
  const ledger = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "dep-1", type: "DEPOSIT", amount: 1000, currency: "EUR", dateTime: "2026-01-01T09:00:00Z" },
      // Standalone wallet cash conversion (EUR -> USD) plus explicit FX fee row
      { id: "fx-out", type: "WITHDRAW", amount: -200, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 220, currency: "USD", dateTime: "2026-01-02T10:00:00Z" },
      { id: "fx-fee", type: "FEE", amount: -1.50, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" }
    ],
    orders: [{
      id: "buy-1",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "SAN_PA_EQ",
      fillCost: -500.50,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      taxes: [{ name: "FRENCH_TRANSACTION_TAX", quantity: 0.50, currency: "EUR", chargedAt: "2026-01-03T10:00:00Z" }],
      fillOccurredAt: "2026-01-03T10:00:00Z"
    }]
  });

  // Trade execution tax (-0.50) and standalone wallet FX fee (-1.50) remain distinct.
  assert.equal(ledger.summary.executionTaxAccountAmount, -0.5);
  assert.equal(ledger.summary.fxFeeAccountAmount, -1.5);
  assert.equal(ledger.summary.reconciledFxFeeCount, 1);
  assert.equal(ledger.summary.unreconciledFeeCount, 0);

  // If account cash dropped by both -0.50 (fill tax) and -1.50 (wallet FX fee),
  // a subtotal summing only executionTaxAccountAmount without fxFeeAccountAmount
  // leaves an exact -1.50 residual until T-05 proves there is no double-counting.
  const referenceReturn = 100 - 0.50 - 1.50; // +98.00 EUR
  const subtotalWithoutWalletFxFee = 100 + ledger.summary.executionTaxAccountAmount; // +99.50 EUR
  assert.equal(Number((referenceReturn - subtotalWithoutWalletFxFee).toFixed(2)), -1.5);
});

test("synthetic T-05 case 2: foreign-currency execution taxes and unmatched FEE rows force partial attribution", () => {
  const attribution = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    incomeComponentsReconciled: true,
    transactions: [
      { id: "dep-1", type: "DEPOSIT", amount: 1500, currency: "EUR", dateTime: "2026-01-01T09:00:00Z" },
      { id: "fee-unknown", type: "FEE", amount: -1.20, currency: "EUR", dateTime: "2026-01-10T11:00:00Z" }
    ],
    orders: [{
      id: "buy-us",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "AAPL_US_EQ",
      fillCost: -300,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      taxes: [
        { name: "CURRENCY_CONVERSION_FEE", quantity: 0.45, currency: "EUR", chargedAt: "2026-01-05T14:00:00Z" },
        { name: "SEC_FEE", quantity: 0.30, currency: "USD", chargedAt: "2026-01-05T14:00:00Z" }
      ],
      fillOccurredAt: "2026-01-05T14:00:00Z"
    }]
  });

  assert.equal(attribution.executionCosts.status, "partial");
  assert.equal(attribution.executionCosts.executionTaxAccountAmount, -0.45);
  assert.equal(attribution.executionCosts.executionTaxForeignCount, 1);
  assert.deepEqual(attribution.executionCosts.executionTaxForeignByCurrency, [
    { currency: "USD", amount: -0.3, count: 1 }
  ]);
  assert.equal(attribution.unreconciledFeeCount, 1);
  assert.equal(attribution.componentAttributionStatus, "partial");
});

test("synthetic T-05 case 3: non-income distributions (return of capital / tax adjustment) keep attribution partial", () => {
  const attribution = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    incomeComponentsReconciled: true,
    transactions: [
      { id: "dep-1", type: "DEPOSIT", amount: 1000, currency: "EUR", dateTime: "2026-01-01T09:00:00Z" }
    ],
    dividends: [
      {
        id: "div-ok",
        type: "ORDINARY",
        ticker: "O",
        amount: 10,
        currency: "EUR",
        convertedAmount: 10,
        baseCurrency: "EUR",
        grossAmount: 11.76,
        grossCurrency: "EUR",
        withholding: 1.76,
        paidOn: "2026-01-15T09:00:00Z"
      },
      {
        id: "tax-adj",
        type: "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
        ticker: "EPD",
        amount: -1.78,
        currency: "EUR",
        convertedAmount: -1.78,
        baseCurrency: "EUR",
        paidOn: "2026-01-20T09:00:00Z"
      }
    ]
  });

  assert.equal(attribution.ledger.summary.taxAdjustmentDistributions, 1);
  assert.equal(attribution.componentAttributionStatus, "partial");
});

test("synthetic T-05 case 4: foreign-currency FX fee converts using exact executed pair rate (never inverted)", () => {
  const ledger = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      // 100 EUR -> 85 GBP => exact executed rate is 100 / 85 EUR per GBP (~1.17647059)
      { id: "fx-out", type: "WITHDRAW", amount: -100, currency: "EUR", dateTime: "2026-02-10T10:00:00Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 85, currency: "GBP", dateTime: "2026-02-10T10:00:00Z" },
      { id: "fx-fee-gbp", type: "FEE", amount: -0.85, currency: "GBP", dateTime: "2026-02-10T10:00:00Z" }
    ]
  });

  // -0.85 GBP * (100 / 85 EUR/GBP) = exactly -1.00 EUR (if inverted it would be -0.7225 EUR).
  assert.equal(ledger.summary.reconciledFxFeeCount, 1);
  assert.equal(ledger.summary.fxFeeAccountAmount, -1);
});

test("synthetic T-05 case 5: foreign dividend without verified FX ignores amountInEuro and forces partial attribution", () => {
  const attribution = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    incomeComponentsReconciled: true,
    transactions: [
      { id: "dep-1", type: "DEPOSIT", amount: 1000, currency: "EUR", dateTime: "2026-01-01T09:00:00Z" }
    ],
    dividends: [{
      id: "div-usd-unconverted",
      type: "ORDINARY",
      ticker: "MSFT",
      amount: 12.00,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      amountInEuro: 999.99,
      paidOn: "2026-02-15T10:00:00Z"
    }]
  });

  const divEntry = attribution.ledger.entries.find((e) => e.sourceId === "div-usd-unconverted");
  assert.equal(divEntry.accountAmount, null);
  assert.equal(divEntry.rawAmountInEuro, 999.99);
  assert.equal(divEntry.conversionStatus, "missing");
  assert.equal(attribution.componentAttributionStatus, "partial");
});

test("synthetic T-05 case 6: composite synthetic residual (FX fee + foreign tax + unmatched FEE + tax adjustment) never forces zero", () => {
  // Strictly synthetic fixture illustrating how multiple distinct mechanisms can combine
  // into a multi-euro negative gap without claiming any attribution for the real −4,48 EUR.
  const attribution = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    incomeComponentsReconciled: true,
    transactions: [
      { id: "dep-1", type: "DEPOSIT", amount: 1500, currency: "EUR", dateTime: "2026-01-01T09:00:00Z" },
      { id: "fx-out", type: "WITHDRAW", amount: -400, currency: "EUR", dateTime: "2026-01-05T10:00:00Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 440, currency: "USD", dateTime: "2026-01-05T10:00:00Z" },
      { id: "fx-fee-1", type: "FEE", amount: -1.10, currency: "EUR", dateTime: "2026-01-05T10:00:00Z" },
      { id: "fee-unmatched", type: "FEE", amount: -0.95, currency: "EUR", dateTime: "2026-01-08T10:00:00Z" }
    ],
    dividends: [{
      id: "tax-1446f",
      type: "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
      ticker: "MLP",
      amount: -1.43,
      currency: "EUR",
      convertedAmount: -1.43,
      baseCurrency: "EUR",
      paidOn: "2026-01-20T09:00:00Z"
    }],
    orders: [{
      id: "buy-1",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "AAPL_US_EQ",
      fillCost: -300,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      taxes: [
        { name: "STAMP_DUTY", quantity: 0.60, currency: "EUR", chargedAt: "2026-01-10T10:00:00Z" },
        { name: "SEC_FEE", quantity: 1.00, currency: "USD", chargedAt: "2026-01-10T10:00:00Z" }
      ],
      fillOccurredAt: "2026-01-10T10:00:00Z"
    }]
  });

  assert.equal(attribution.executionCosts.executionTaxAccountAmount, -0.6);
  assert.equal(attribution.executionCosts.fxConversionFeeAccountAmount, -1.1);
  assert.equal(attribution.executionCosts.executionTaxForeignCount, 1);
  assert.equal(attribution.unreconciledFeeCount, 1);
  assert.equal(attribution.ledger.summary.taxAdjustmentDistributions, 1);
  assert.equal(attribution.componentAttributionStatus, "partial");
});

test("synthetic T-05 case 7: sanitized network error in fetchPaginatedBatch never leaks internal messages", async () => {
  const { fetchPaginatedBatch } = await import("../api/t212.js");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("ETIMEDOUT secret-proxy-host.internal:8443");
  };
  try {
    const batch = await fetchPaginatedBatch(
      "https://live.trading212.com",
      "/api/v0/equity/history/transactions",
      { Authorization: "Basic synthetic" }
    );
    assert.equal(batch.done, false);
    assert.equal(batch.retryable, true);
    assert.equal(batch.error, "Error de red consultando historial de Trading 212.");
    assert.equal(batch.error.includes("secret-proxy-host"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
