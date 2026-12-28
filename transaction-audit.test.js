import test from "node:test";
import assert from "node:assert/strict";
import { buildTransactionAudit } from "./lib/transaction-audit.js";

test("identifies foreign DEPOSIT/WITHDRAW without verified account-currency conversion", () => {
  const result = buildTransactionAudit([
    {
      id: "usd-deposit", type: "DEPOSIT", amount: 25, currency: "USD",
      convertedAmount: null, baseCurrency: "EUR", fxSource: "missing_fx",
      dateTime: "2025-03-17T12:58:47Z"
    },
    {
      id: "eur-deposit", type: "DEPOSIT", amount: 10, currency: "EUR",
      convertedAmount: 10, baseCurrency: "EUR", fxSource: "account_base",
      dateTime: "2025-03-18T12:58:47Z"
    },
    { id: "invalid-withdraw", type: "WITHDRAW", amount: "", currency: "EUR", convertedAmount: null, baseCurrency: "EUR" }
  ], "EUR");

  assert.equal(result.summary.unresolvedCashFlowCount, 2);
  assert.deepEqual(result.records.unresolvedCashFlows.map((row) => row.id), ["usd-deposit", "invalid-withdraw"]);
  assert.equal(result.records.unresolvedCashFlows[0].originalAmount, 25);
  assert.equal(result.records.unresolvedCashFlows[0].originalCurrency, "USD");
  assert.equal(result.records.unresolvedCashFlows[0].convertedAmount, null);
  assert.equal(result.records.unresolvedCashFlows[0].unresolvedReason, "missing_historical_fx");
  assert.equal(result.records.unresolvedCashFlows[1].unresolvedReason, "invalid_amount");
});

test("keeps FEE records unclassified and preserves their original amount, currency and timestamp", () => {
  const result = buildTransactionAudit([{
    reference: "fee-1", type: "FEE", amount: -0.07, currency: "USD",
    convertedAmount: null, baseCurrency: "EUR", fxSource: "missing_fx",
    dateTime: "2025-09-12T14:54:25Z"
  }], "EUR");
  const [fee] = result.records.feeRecords;
  assert.equal(result.summary.feeRecordCount, 1);
  assert.equal(fee.id, "fee-1");
  assert.equal(fee.originalAmount, -0.07);
  assert.equal(fee.originalCurrency, "USD");
  assert.equal(fee.convertedAmount, null);
  assert.equal(fee.fxSource, "missing_fx");
});

test("preserves signed transfers but does not infer a counterparty or pair", () => {
  const result = buildTransactionAudit([
    { id: "transfer-in", type: "TRANSFER", amount: 24.67, currency: "EUR", convertedAmount: 24.67, baseCurrency: "EUR", fxSource: "account_base", dateTime: "2025-10-16T07:17:14Z" },
    { id: "transfer-out", type: "TRANSFER", amount: -10, currency: "EUR", convertedAmount: -10, baseCurrency: "EUR", fxSource: "account_base", dateTime: "2025-10-17T07:17:14Z" }
  ], "EUR");
  assert.equal(result.summary.transferCount, 2);
  assert.deepEqual(result.records.transfers.map((row) => row.originalAmount), [24.67, -10]);
  assert.equal("counterparty" in result.records.transfers[0], false);
});

test("keeps unknown types visible and does not manufacture currencies or conversions", () => {
  const result = buildTransactionAudit([
    { id: "future", type: "FUTURE_TYPE", amount: 12, currency: "US D", convertedAmount: 12, baseCurrency: "EUR" }
  ], "EUR");
  assert.equal(result.summary.unknownRecordCount, 1);
  assert.equal(result.records.unknownRecords[0].originalCurrency, null);
  assert.equal(result.records.unknownRecords[0].convertedAmount, null);
});

test("returns empty arrays without misrepresenting an unknown account currency", () => {
  const result = buildTransactionAudit([], "EURO");
  assert.equal(result.accountCurrency, null);
  assert.deepEqual(result.summary, {
    unresolvedCashFlowCount: 0, feeRecordCount: 0, reconciledFeeRecordCount: 0,
    reconciledFillTaxFeeRecordCount: 0, reconciledFxFeeRecordCount: 0,
    currencyConversionRecordCount: 0, currencyConversionPairCount: 0,
    unreconciledFeeRecordCount: 0, transferCount: 0, unknownRecordCount: 0
  });
});


test("separates FEE rows uniquely matched to fill taxes from unexplained FEE rows", () => {
  const result = buildTransactionAudit([
    { id: "fee-matched", type: "FEE", amount: -0.02, currency: "EUR", convertedAmount: -0.02, baseCurrency: "EUR", dateTime: "2026-01-06T09:30:00Z" },
    { id: "fee-unmatched", type: "FEE", amount: -0.15, currency: "EUR", convertedAmount: -0.15, baseCurrency: "EUR", dateTime: "2026-01-07T09:30:00Z" }
  ], "EUR", [{
    id: "fill-1", hasFill: true, fillEventType: "TRADE", side: "BUY",
    ticker: "ABC_US_EQ", currency: "EUR", fillCost: -100,
    taxes: [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-06T09:30:00Z" }],
    fillOccurredAt: "2026-01-06T09:30:00Z"
  }]);

  assert.equal(result.summary.feeRecordCount, 2);
  assert.equal(result.summary.reconciledFeeRecordCount, 1);
  assert.equal(result.summary.unreconciledFeeRecordCount, 1);
  assert.equal(result.records.reconciledFeeRecords[0].id, "fee-matched");
  assert.equal(result.records.feeRecords[0].id, "fee-unmatched");
});


test("moves strictly matched DEPOSIT/WITHDRAW FX legs out of unresolved external cash flows", () => {
  const result = buildTransactionAudit([
    { id: "fx-out", type: "WITHDRAW", amount: -1.71, currency: "EUR", dateTime: "2026-04-09T14:31:32Z" },
    { id: "fx-in", type: "DEPOSIT", amount: 1.48, currency: "GBP", dateTime: "2026-04-09T14:31:32Z" },
    { id: "bank-in", type: "DEPOSIT", amount: 10, currency: "EUR", convertedAmount: 10, baseCurrency: "EUR", dateTime: "2026-04-10T10:00:00Z" }
  ], "EUR");

  assert.equal(result.summary.currencyConversionRecordCount, 2);
  assert.equal(result.summary.currencyConversionPairCount, 1);
  assert.equal(result.summary.unresolvedCashFlowCount, 0);
  assert.equal(result.records.currencyConversionRecords.length, 2);
  assert.equal(result.records.currencyConversionRecords[0].verifiedConversion, true);
});

test("reconciles FX fees separately from fill taxes in the transaction inspector", () => {
  const result = buildTransactionAudit([
    { id: "fx-out", type: "WITHDRAW", amount: -0.67, currency: "EUR", dateTime: "2026-04-10T17:35:56Z" },
    { id: "fx-in", type: "DEPOSIT", amount: 272.54, currency: "HUF", dateTime: "2026-04-10T17:35:56Z" },
    { id: "fx-fee", type: "FEE", amount: -0.41, currency: "HUF", dateTime: "2026-04-10T17:35:56Z" }
  ], "EUR");

  assert.equal(result.summary.reconciledFxFeeRecordCount, 1);
  assert.equal(result.summary.unreconciledFeeRecordCount, 0);
  assert.equal(result.records.reconciledFxFeeRecords[0].id, "fx-fee");
  assert.equal(result.records.reconciledFxFeeRecords[0].verifiedConversion, true);
  assert.equal(result.records.reconciledFxFeeRecords[0].mappedBaseCurrency, "EUR");
  assert.equal(
    result.records.reconciledFxFeeRecords[0].convertedAmount,
    Number((-0.41 * (0.67 / 272.54)).toFixed(8))
  );
});
