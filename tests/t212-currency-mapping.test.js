import test from "node:test";
import assert from "node:assert/strict";
import { mapDividends, mapTransactions } from "../api/t212.js";

test("dividend mapping uses Trading 212 amountInEuro only for EUR accounts", () => {
  const [converted] = mapDividends([{
    id: "div-usd-1",
    ticker: "ABC_US_EQ",
    amount: 8.5,
    currency: "USD",
    amountInEuro: 7.8,
    grossAmount: 10,
    grossCurrency: "USD",
    withholdingTax: 1.5,
    paidOn: "2026-01-15T12:00:00Z"
  }], "EUR");

  assert.equal(converted.amount, 8.5);
  assert.equal(converted.currency, "USD");
  assert.equal(converted.amountInEuro, 7.8);
  assert.equal(converted.convertedAmount, 7.8);
  assert.equal(converted.baseCurrency, "EUR");
  assert.equal(converted.pendingConversion, false);
  assert.equal(converted.fxRate, 0.917647);

  const [nonEurAccount] = mapDividends([{
    amount: 8.5,
    currency: "USD",
    amountInEuro: 7.8
  }], "GBP");

  assert.equal(nonEurAccount.convertedAmount, null,
    "Una conversión expresada en EUR no debe presentarse como GBP.");
  assert.equal(nonEurAccount.pendingConversion, true);

  const [sameCurrency] = mapDividends([{
    amount: 8.5,
    currency: "USD",
    amountInEuro: 7.8
  }], "USD");

  assert.equal(sameCurrency.convertedAmount, 8.5);
  assert.equal(sameCurrency.fxRate, 1);
});

test("transaction mapping preserves original currency and refuses unsupported FX", () => {
  const [eurConverted, sameCurrency, missingFx] = mapTransactions([
    { id: "tx-usd", amount: 10, currency: "USD", amountInEuro: 9.2 },
    { id: "tx-eur", amount: 10, currency: "EUR", amountInEuro: 10 },
    { id: "tx-no-fx", amount: 10, currency: "USD" }
  ], "EUR");

  assert.equal(eurConverted.originalAmount, 10);
  assert.equal(eurConverted.originalCurrency, "USD");
  assert.equal(eurConverted.convertedAmount, 9.2);
  assert.equal(eurConverted.baseCurrency, "EUR");
  assert.equal(eurConverted.fxSource, "t212_converted");
  assert.equal(eurConverted.pendingConversion, false);

  assert.equal(sameCurrency.convertedAmount, 10);
  assert.equal(sameCurrency.fxRate, 1);
  assert.equal(sameCurrency.fxSource, "account_base");

  assert.equal(missingFx.convertedAmount, null);
  assert.equal(missingFx.fxRate, null);
  assert.equal(missingFx.fxSource, "missing_fx");
  assert.equal(missingFx.pendingConversion, true);

  const [gbpAccount] = mapTransactions([
    { amount: 10, currency: "USD", amountInEuro: 9.2 }
  ], "GBP");
  assert.equal(gbpAccount.convertedAmount, null,
    "amountInEuro no debe confundirse con una conversión a GBP.");
  assert.equal(gbpAccount.pendingConversion, true);
});
