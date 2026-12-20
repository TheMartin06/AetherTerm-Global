import test from "node:test";
import assert from "node:assert/strict";
import { mapAccountSummary } from "../api/portfolio-intelligence.js";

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
