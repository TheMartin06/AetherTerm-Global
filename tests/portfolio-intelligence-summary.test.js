import test from "node:test";
import assert from "node:assert/strict";
import { mapAccountSummary } from "../api/portfolio-intelligence.js";
import { mapSummaryToSnapshot } from "../api/cron-snapshots.js";
import { mapT212AccountSummary } from "../api/t212.js";

test("account summary is partial when unrealized P&L is absent", () => {
  const result = mapAccountSummary({
    currency: "EUR",
    cash: { availableToTrade: 10 },
    investments: { currentValue: 90 },
    totalValue: 100
  });

  assert.equal(result.dataStatus, "partial");
  assert.deepEqual(result.missingFields, ["P&L no realizado"]);
  assert.equal(result.unrealizedPnl, null);
});

test("explicit zero unrealized P&L is valid and keeps a complete summary", () => {
  const result = mapAccountSummary({
    currency: "EUR",
    cash: { availableToTrade: 10 },
    investments: { currentValue: 90, unrealizedProfitLoss: 0 },
    totalValue: 100
  });

  assert.equal(result.dataStatus, "complete");
  assert.deepEqual(result.missingFields, []);
  assert.equal(result.unrealizedPnl, 0);
});

test("legacy cash P&L remains a supported fallback", () => {
  const result = mapAccountSummary({
    currency: "EUR",
    cash: { availableToTrade: 10, ppl: -2 },
    investments: { currentValue: 90 },
    totalValue: 100
  });

  assert.equal(result.dataStatus, "complete");
  assert.equal(result.unrealizedPnl, -2);
});


test("invalid primary account currency falls back to valid cash currency in intelligence summary", () => {
  for (const invalidCurrency of [" ", "EURO"]) {
    const result = mapAccountSummary({
      currency: invalidCurrency,
      cash: { currency: "USD", availableToTrade: 10, ppl: 0 },
      investments: { currentValue: 90 },
      totalValue: 100
    });
    assert.equal(result.currency, "USD");
    assert.equal(result.dataStatus, "complete");
  }
});

test("cron snapshot uses valid cash currency when primary currency is invalid", () => {
  for (const invalidCurrency of [" ", "EURO"]) {
    const result = mapSummaryToSnapshot({
      currency: invalidCurrency,
      cash: { currency: "GBP", availableToTrade: 10, ppl: 0 },
      investments: { currentValue: 90 },
      totalValue: 100
    });
    assert.equal(result.currency, "GBP");
    assert.equal(result.dataStatus, "complete");
  }
});

test("valid primary currency keeps precedence over a different valid cash currency", () => {
  const intelligence = mapAccountSummary({
    currency: "EUR",
    cash: { currency: "USD", availableToTrade: 10, ppl: 0 },
    investments: { currentValue: 90 },
    totalValue: 100
  });
  const cron = mapSummaryToSnapshot({
    currency: "EUR",
    cash: { currency: "USD", availableToTrade: 10, ppl: 0 },
    investments: { currentValue: 90 },
    totalValue: 100
  });
  assert.equal(intelligence.currency, "EUR");
  assert.equal(cron.currency, "EUR");
});


test("Trading 212 shared account summary falls back to valid cash currency", () => {
  for (const invalidCurrency of [" ", "EURO"]) {
    const result = mapT212AccountSummary({
      currency: invalidCurrency,
      cash: { currency: "USD", availableToTrade: 10, ppl: 0 },
      investments: { currentValue: 90, unrealizedProfitLoss: 0 },
      totalValue: 100
    });
    assert.equal(result.currency, "USD");
    assert.equal(result.dataStatus, "complete");
  }

  const primaryWins = mapT212AccountSummary({
    currency: "EUR",
    cash: { currency: "USD", availableToTrade: 10, ppl: 0 },
    investments: { currentValue: 90, unrealizedProfitLoss: 0 },
    totalValue: 100
  });
  assert.equal(primaryWins.currency, "EUR");

  const noCurrency = mapT212AccountSummary({
    currency: "EURO",
    cash: { currency: " " },
    availableToTrade: 10,
    investments: { currentValue: 90, unrealizedProfitLoss: 0 },
    totalValue: 100
  });
  assert.equal(noCurrency.currency, null);
  assert.equal(noCurrency.dataStatus, "partial");
});


test("invalid primary and cash currencies stay unavailable across all account summaries", () => {
  const summary = {
    currency: "EURO",
    cash: { currency: " ", availableToTrade: 10, ppl: 0 },
    investments: { currentValue: 90, unrealizedProfitLoss: 0 },
    totalValue: 100
  };
  const intelligence = mapAccountSummary(summary);
  const cron = mapSummaryToSnapshot(summary);
  const shared = mapT212AccountSummary(summary);

  assert.equal(intelligence.currency, null);
  assert.equal(cron.currency, null);
  assert.equal(shared.currency, null);
  assert.equal(intelligence.dataStatus, "partial");
  assert.equal(cron.dataStatus, "partial");
  assert.equal(shared.dataStatus, "partial");
});


test("legacy positive cash.total takes precedence over a zero primary total in all account mappers", () => {
  const summary = {
    currency: "EUR",
    totalValue: 0,
    cash: { currency: "EUR", total: 25, availableToTrade: 5, ppl: 0 },
    investments: { currentValue: 20, unrealizedProfitLoss: 0 }
  };

  const intelligence = mapAccountSummary(summary);
  const cron = mapSummaryToSnapshot(summary);
  const shared = mapT212AccountSummary(summary);

  assert.equal(intelligence.totalValue, 25);
  assert.equal(cron.totalValue, 25);
  assert.equal(shared.cash.total, 25);
});
