import test from "node:test";
import assert from "node:assert/strict";
import { buildPerformanceLedger } from "./lib/performance-ledger.js";

test("normalizes deposits and withdrawals as investor cash flows without changing source amounts", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      {
        id: "deposit-1",
        type: "DEPOSIT",
        originalAmount: 1000,
        originalCurrency: "EUR",
        convertedAmount: 1000,
        baseCurrency: "EUR",
        dateTime: "2026-01-02T10:00:00Z"
      },
      {
        id: "withdraw-1",
        type: "WITHDRAW",
        originalAmount: 250,
        originalCurrency: "EUR",
        convertedAmount: 250,
        baseCurrency: "EUR",
        dateTime: "2026-01-03T10:00:00Z"
      }
    ]
  });

  const [deposit, withdrawal] = result.entries;
  assert.equal(deposit.kind, "external_contribution");
  assert.equal(deposit.originalAmount, 1000);
  assert.equal(deposit.investorCashFlow, -1000);
  assert.equal(deposit.portfolioCashFlow, 1000);
  assert.equal(withdrawal.kind, "external_withdrawal");
  assert.equal(withdrawal.originalAmount, 250);
  assert.equal(withdrawal.investorCashFlow, 250);
  assert.equal(withdrawal.portfolioCashFlow, -250);
  assert.equal(result.summary.unconvertedEntries, 0);
});

test("keeps a foreign-currency cash movement unconverted instead of using current FX", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "foreign-withdrawal",
      type: "WITHDRAW",
      originalAmount: 100,
      originalCurrency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-04T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.originalAmount, 100);
  assert.equal(event.originalCurrency, "USD");
  assert.equal(event.accountAmount, null);
  assert.equal(event.investorCashFlow, null);
  assert.equal(event.conversionStatus, "missing");
  assert.equal(result.summary.unconvertedEntries, 1);
});

test("preserves dividend net, gross and withholding facts without making them external flows", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    dividends: [{
      id: "div-1",
      type: "DIVIDEND",
      ticker: "ABC",
      amount: 8,
      netAmount: 8,
      currency: "EUR",
      convertedAmount: 8,
      baseCurrency: "EUR",
      grossAmount: 10,
      grossCurrency: "EUR",
      withholding: 2,
      paidOn: "2026-01-05T08:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.kind, "dividend_income");
  assert.equal(event.accountAmount, 8);
  assert.equal(event.grossAmount, 10);
  assert.equal(event.withholdingAmount, 2);
  assert.equal(event.withholdingCurrency, "EUR");
  assert.equal(event.investorCashFlow, null);
});

test("keeps a foreign dividend's base amount unavailable and labels the conversion missing", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    dividends: [{
      id: "div-usd",
      ticker: "XYZ",
      amount: 4,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      paidOn: "2026-01-05T08:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.accountAmount, null);
  assert.equal(event.accountCurrency, null);
  assert.equal(event.conversionStatus, "missing");
  assert.equal(result.summary.unconvertedEntries, 1);
  assert.equal(event.kind, "unclassified_distribution");
  assert.equal(event.dataStatus, "partial");
  assert.equal(result.summary.unclassifiedDistributions, 1);
});

test("represents fills as internal trade events, never as external investor cash flows", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-1",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "ABC_US_EQ",
      quantity: 2,
      fillPrice: 50,
      fillCost: -100,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      taxes: [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-06T09:30:00Z" }],
      createdAt: "2026-01-06T09:30:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.kind, "trade_execution");
  assert.equal(event.cashImpactAmount, -100);
  assert.equal(event.cashImpactAccountAmount, -100);
  assert.equal(event.realizedPnlAccountAmount, 0);
  assert.deepEqual(event.taxes, [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-06T09:30:00.000Z" }]);
  assert.equal(event.investorCashFlow, null);
});

test("does not treat a fill in an unknown or foreign currency as account-currency value", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-usd",
      hasFill: true,
      fillEventType: "TRADE",
      side: "SELL",
      ticker: "XYZ_US_EQ",
      fillCost: 80,
      currency: "USD",
      realizedProfitLoss: 5,
      realizedCurrency: "USD",
      createdAt: "2026-01-07T09:30:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.cashImpactAccountAmount, null);
  assert.equal(event.realizedPnlAccountAmount, null);
  assert.equal(event.investorCashFlow, null);
});

test("does not turn blank amounts or invalid timestamps into zero or synthetic dates", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "incomplete",
      type: "DEPOSIT",
      amount: " ",
      currency: "EUR",
      dateTime: "not-a-date"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.originalAmount, null);
  assert.equal(event.occurredAt, null);
  assert.equal(event.accountAmount, null);
  assert.equal(event.investorCashFlow, null);
  assert.equal(event.dataStatus, "partial");
});

test("keeps events with missing IDs separate and does not deduplicate similar source rows", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { type: "DEPOSIT", amount: 10, currency: "EUR", dateTime: "2026-01-08T10:00:00Z" },
      { type: "DEPOSIT", amount: 10, currency: "EUR", dateTime: "2026-01-08T10:00:00Z" }
    ]
  });

  assert.equal(result.entries.length, 2);
  assert.notEqual(result.entries[0].id, result.entries[1].id);
  assert.equal(result.summary.unreliableSourceIds, 2);
});

test("sorts normalized source events chronologically and classifies signed transfers within the Invest account", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "later", type: "TRANSFER", amount: 10, currency: "EUR", dateTime: "2026-01-10T10:00:00Z" },
      { id: "earlier", type: "FEE", amount: 1, currency: "EUR", dateTime: "2026-01-09T10:00:00Z" }
    ]
  });

  assert.equal(result.entries[0].sourceId, "earlier");
  assert.equal(result.entries[1].kind, "internal_account_transfer");
  assert.equal(result.entries[1].accountTransferDirection, "transfer_in");
  assert.equal(result.entries[1].portfolioFlowDirection, "transfer_in");
  assert.equal(result.entries[1].flowClassification, "internal_account_transfer");
  assert.equal(result.entries[1].investorCashFlow, -10);
  assert.equal(result.entries[1].portfolioCashFlow, 10);
  assert.equal(result.entries[1].dataStatus, "complete");
});

test("does not infer an account currency from malformed or missing metadata", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EURO",
    transactions: [{
      id: "eur-item",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      dateTime: "2026-01-11T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(result.accountCurrency, null);
  assert.equal(event.accountAmount, null);
  assert.equal(event.investorCashFlow, null);
});


test("marks a fill partial when its amounts lack currency metadata", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-no-currency",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      fillCost: -25,
      currency: null,
      realizedProfitLoss: 0.5,
      realizedCurrency: null,
      createdAt: "2026-01-12T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.dataStatus, "partial");
  assert.equal(event.cashImpactAccountAmount, null);
  assert.equal(event.realizedPnlAccountAmount, null);
});


test("does not create an XIRR cash flow when a deposit or withdrawal has no valid event date", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "undated-deposit",
      type: "DEPOSIT",
      amount: 125,
      currency: "EUR",
      dateTime: "not-a-date"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.dataStatus, "partial");
  assert.equal(event.occurredAt, null);
  assert.equal(event.accountAmount, 125);
  assert.equal(event.investorCashFlow, null);
});


test("classifies a non-trade corporate-action fill without attributing its values to trade P&L", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "split-1",
      hasFill: true,
      fillEventType: "STOCK_SPLIT",
      ticker: "ABC_US_EQ",
      quantity: 2,
      fillCost: 0,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      fillFxRate: 1,
      taxes: [],
      createdAt: "2026-01-13T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.kind, "non_trade_fill");
  assert.equal(event.fillEventType, "STOCK_SPLIT");
  assert.equal(event.realizedPnlAccountAmount, null);
  assert.equal(event.investorCashFlow, null);
  assert.equal(result.summary.nonTradeFills, 1);
  assert.equal(result.summary.unclassifiedFills, 0);
});

test("keeps fills with no event type unclassified and out of realized trade P&L", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-unknown-type",
      hasFill: true,
      ticker: "ABC_US_EQ",
      quantity: 1,
      fillCost: 20,
      currency: "EUR",
      realizedProfitLoss: 0.5,
      realizedCurrency: "EUR",
      createdAt: "2026-01-14T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.kind, "unclassified_fill");
  assert.equal(event.fillEventType, null);
  assert.equal(event.realizedPnlAccountAmount, null);
  assert.equal(event.dataStatus, "partial");
  assert.equal(result.summary.unclassifiedFills, 1);
});


test("does not assume an undocumented fill type is a known corporate action", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-future-type",
      hasFill: true,
      fillEventType: "FUTURE_UNKNOWN_EVENT",
      fillCost: 0,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      createdAt: "2026-01-15T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.fillEventType, "FUTURE_UNKNOWN_EVENT");
  assert.equal(event.kind, "unclassified_fill");
  assert.equal(event.dataStatus, "partial");
  assert.equal(result.summary.unclassifiedFills, 1);
  assert.equal(result.summary.nonTradeFills, 0);
});


test("does not substitute order creation time for a missing fill execution time", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-undated",
      hasFill: true,
      fillEventType: "TRADE",
      fillOccurredAt: null,
      createdAt: "2026-01-16T09:00:00Z",
      fillCost: -20,
      currency: "EUR",
      realizedProfitLoss: 1,
      realizedCurrency: "EUR"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.occurredAt, null);
  assert.equal(event.sourceTimestamp, null);
  assert.equal(event.accountAmount, -20);
  assert.equal(event.realizedPnlAccountAmount, 1);
  assert.equal(event.dataStatus, "partial");
});


test("keeps return-of-capital and tax distributions out of dividend income attribution", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    dividends: [
      {
        id: "ordinary-dividend",
        type: "ORDINARY",
        ticker: "ABC",
        amount: 8,
        currency: "EUR",
        convertedAmount: 8,
        baseCurrency: "EUR",
        paidOn: "2026-01-05T08:00:00Z"
      },
      {
        id: "capital-return",
        type: "RETURN_OF_CAPITAL_NON_US",
        ticker: "ABC",
        amount: 4,
        currency: "EUR",
        convertedAmount: 4,
        baseCurrency: "EUR",
        paidOn: "2026-01-06T08:00:00Z"
      },
      {
        id: "tax-adjustment",
        type: "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
        ticker: "XYZ",
        amount: -2,
        currency: "EUR",
        convertedAmount: -2,
        baseCurrency: "EUR",
        paidOn: "2026-01-07T08:00:00Z"
      },
      {
        id: "unknown-distribution",
        type: "NEW_FUTURE_DISTRIBUTION_TYPE",
        ticker: "XYZ",
        amount: 10,
        currency: "EUR",
        convertedAmount: 10,
        baseCurrency: "EUR",
        paidOn: "2026-01-08T08:00:00Z"
      }
    ]
  });

  assert.deepEqual(result.entries.map((entry) => entry.kind), [
    "dividend_income",
    "return_of_capital_distribution",
    "tax_adjustment_distribution",
    "unclassified_distribution"
  ]);
  assert.equal(result.entries[0].accountAmount, 8);
  assert.equal(result.entries[1].accountAmount, 4);
  assert.equal(result.entries[2].accountAmount, -2);
  assert.equal(result.entries[3].dataStatus, "partial");
  assert.equal(result.summary.nonIncomeDistributions, 1);
  assert.equal(result.summary.taxAdjustmentDistributions, 1);
  assert.equal(result.summary.unclassifiedDistributions, 1);
  assert.equal(result.summary.partialEntries, 1);
});


test("marks an otherwise well-formed unknown transaction type as partial", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "future-transaction-type",
      type: "FUTURE_UNKNOWN_TRANSACTION",
      amount: 25,
      currency: "EUR",
      convertedAmount: 25,
      baseCurrency: "EUR",
      dateTime: "2026-01-17T10:00:00Z"
    }]
  });

  const [event] = result.entries;
  assert.equal(event.kind, "unclassified_transaction");
  assert.equal(event.dataStatus, "partial");
  assert.equal(event.accountAmount, 25);
  assert.equal(result.summary.unclassifiedTransactions, 1);
  assert.equal(result.summary.partialEntries, 1);
});


test("signed internal transfers preserve their direction and use the Invest-account cash-flow perspective", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "transfer-in", type: "TRANSFER", amount: 24.67, currency: "EUR", dateTime: "2026-01-10T10:00:00Z" },
      { id: "transfer-out", type: "TRANSFER", amount: -42.08, currency: "EUR", dateTime: "2026-01-11T10:00:00Z" }
    ]
  });

  assert.equal(result.entries[0].kind, "internal_account_transfer");
  assert.equal(result.entries[0].accountTransferDirection, "transfer_in");
  assert.equal(result.entries[0].investorCashFlow, -24.67);
  assert.equal(result.entries[0].portfolioCashFlow, 24.67);
  assert.equal(result.entries[1].kind, "internal_account_transfer");
  assert.equal(result.entries[1].accountTransferDirection, "transfer_out");
  assert.equal(result.entries[1].investorCashFlow, 42.08);
  assert.equal(result.entries[1].portfolioCashFlow, -42.08);
  assert.equal(result.entries.every((entry) => entry.dataStatus === "complete"), true);
});


test("matches a FEE to a fill tax only when timestamp, currency and amount identify one unique execution", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "fee-1", type: "FEE", amount: -0.02, currency: "EUR",
      dateTime: "2026-01-06T09:30:00Z"
    }],
    orders: [{
      id: "fill-1", hasFill: true, fillEventType: "TRADE", side: "BUY",
      ticker: "ABC_US_EQ", fillCost: -100, currency: "EUR",
      realizedProfitLoss: 0, realizedCurrency: "EUR",
      taxes: [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-06T09:30:00Z" }],
      fillOccurredAt: "2026-01-06T09:30:00Z"
    }]
  });

  const fee = result.entries.find((entry) => entry.kind === "fee");
  assert.deepEqual(fee.feeReconciliation, {
    status: "matched_fill_tax",
    taxName: "STAMP_DUTY",
    fillId: "fill-1",
    ticker: "ABC_US_EQ"
  });
  assert.equal(result.summary.reconciledFeeCount, 1);
  assert.equal(result.summary.unreconciledFeeCount, 0);
});

test("does not guess when multiple fill tax records could explain the same FEE", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "fee-ambiguous", type: "FEE", amount: -0.02, currency: "EUR",
      dateTime: "2026-01-06T09:30:00Z"
    }],
    orders: [
      {
        id: "fill-1", hasFill: true, fillEventType: "TRADE", side: "BUY",
        ticker: "ABC_US_EQ", fillCost: -100, currency: "EUR",
        taxes: [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-06T09:30:00Z" }],
        fillOccurredAt: "2026-01-06T09:30:00Z"
      },
      {
        id: "fill-2", hasFill: true, fillEventType: "TRADE", side: "BUY",
        ticker: "XYZ_US_EQ", fillCost: -100, currency: "EUR",
        taxes: [{ name: "SEC_FEE", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-06T09:30:00Z" }],
        fillOccurredAt: "2026-01-06T09:30:00Z"
      }
    ]
  });

  const fee = result.entries.find((entry) => entry.kind === "fee");
  assert.equal(fee.feeReconciliation.status, "ambiguous");
  assert.equal(result.summary.reconciledFeeCount, 0);
  assert.equal(result.summary.ambiguousFeeCount, 1);
  assert.equal(result.summary.unreconciledFeeCount, 1);
});


test("treats omitted realised P&L on a BUY as zero only in the verified account currency", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [
      {
        id: "buy-without-realised", hasFill: true, fillEventType: "TRADE", side: "BUY",
        fillCost: -100, currency: "EUR", realizedProfitLoss: null, realizedCurrency: "EUR",
        fillOccurredAt: "2026-01-08T10:00:00Z"
      },
      {
        id: "sell-without-realised", hasFill: true, fillEventType: "TRADE", side: "SELL",
        fillCost: 110, currency: "EUR", realizedProfitLoss: null, realizedCurrency: "EUR",
        fillOccurredAt: "2026-01-09T10:00:00Z"
      },
      {
        id: "buy-foreign", hasFill: true, fillEventType: "TRADE", side: "BUY",
        fillCost: -100, currency: "USD", realizedProfitLoss: null, realizedCurrency: "USD",
        fillOccurredAt: "2026-01-10T10:00:00Z"
      }
    ]
  });

  const buy = result.entries.find((entry) => entry.id === "t212_fill:buy-without-realised");
  const sell = result.entries.find((entry) => entry.id === "t212_fill:sell-without-realised");
  const foreignBuy = result.entries.find((entry) => entry.id === "t212_fill:buy-foreign");
  assert.equal(buy.realizedPnlAccountAmount, 0);
  assert.equal(sell.realizedPnlAccountAmount, null);
  assert.equal(foreignBuy.realizedPnlAccountAmount, null);
});


test("reconciles opposite DEPOSIT/WITHDRAW legs as an internal currency conversion only at one exact UTC timestamp", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "fx-out", type: "WITHDRAW", amount: -1.71, currency: "EUR", dateTime: "2026-04-09T14:31:32Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 1.48, currency: "GBP", dateTime: "2026-04-09T16:31:32+02:00" },
      { id: "bank-deposit", type: "DEPOSIT", amount: 10, currency: "EUR", dateTime: "2026-04-10T10:00:00Z" }
    ]
  });

  const fxEntries = result.entries.filter((entry) => entry.kind === "currency_conversion");
  const bankDeposit = result.entries.find((entry) => entry.sourceId === "bank-deposit");
  const fxOut = fxEntries.find((entry) => entry.sourceId === "fx-out");
  const fxIn = fxEntries.find((entry) => entry.sourceId === "fx-in");

  assert.equal(fxEntries.length, 2);
  assert.equal(result.summary.currencyConversionPairCount, 1);
  assert.equal(result.summary.currencyConversionRecordCount, 2);
  assert.equal(fxOut.accountAmount, -1.71);
  assert.equal(fxOut.fxRate, 1);
  assert.equal(fxIn.accountAmount, 1.71);
  assert.ok(Math.abs(fxIn.fxRate - (1.71 / 1.48)) < 1e-12);
  assert.equal(fxIn.externalFlowDirection, null);
  assert.equal(fxIn.investorCashFlow, null);
  assert.equal(fxIn.dataStatus, "complete");
  assert.equal(bankDeposit.kind, "external_contribution");
});

test("does not infer an FX conversion when timestamp group is duplicated or not a strict opposite-currency pair", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "ambiguous-deposit-a", type: "DEPOSIT", amount: 1.48, currency: "GBP", dateTime: "2026-04-09T14:31:32Z" },
      { id: "ambiguous-deposit-b", type: "DEPOSIT", amount: 2.00, currency: "GBP", dateTime: "2026-04-09T14:31:32Z" },
      { id: "ambiguous-withdraw", type: "WITHDRAW", amount: -1.71, currency: "EUR", dateTime: "2026-04-09T14:31:32Z" },
      { id: "same-currency-deposit", type: "DEPOSIT", amount: 10, currency: "EUR", dateTime: "2026-04-10T10:00:00Z" },
      { id: "same-currency-withdraw", type: "WITHDRAW", amount: -10, currency: "EUR", dateTime: "2026-04-10T10:00:00Z" }
    ]
  });

  assert.equal(result.summary.currencyConversionPairCount, 0);
  assert.equal(result.entries.some((entry) => entry.kind === "currency_conversion"), false);
  assert.equal(result.entries.filter((entry) =>
    entry.kind === "external_contribution" || entry.kind === "external_withdrawal"
  ).length, 5);
});

test("reconciles an FX fee to a unique same-timestamp conversion and converts the fee with its executed rate", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "fx-out", type: "WITHDRAW", amount: -0.67, currency: "EUR", dateTime: "2026-04-10T17:35:56Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 272.54, currency: "HUF", dateTime: "2026-04-10T17:35:56Z" },
      { id: "fx-fee", type: "FEE", amount: -0.41, currency: "HUF", dateTime: "2026-04-10T17:35:56Z" }
    ]
  });

  const fee = result.entries.find((entry) => entry.sourceId === "fx-fee");
  assert.equal(fee.feeReconciliation.status, "matched_fx_conversion");
  assert.equal(fee.feeReconciliation.baseCurrency, "EUR");
  assert.equal(fee.feeReconciliation.foreignCurrency, "HUF");
  assert.equal(fee.fxFeeAccountAmount, Number((-0.41 * (0.67 / 272.54)).toFixed(8)));
  assert.equal(fee.accountAmount, fee.fxFeeAccountAmount);
  assert.equal(fee.accountCurrency, "EUR");
  assert.equal(fee.conversionStatus, "converted");
  assert.equal(result.summary.reconciledFxFeeCount, 1);
  assert.equal(result.summary.unreconciledFeeCount, 0);
});


test("does not pair FX legs when their source identities are duplicated", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "duplicate-id", type: "WITHDRAW", amount: -1.71, currency: "EUR", dateTime: "2026-04-12T10:00:00Z" },
      { id: "duplicate-id", type: "DEPOSIT", amount: 1.48, currency: "GBP", dateTime: "2026-04-12T10:00:00Z" }
    ]
  });

  assert.equal(result.summary.currencyConversionPairCount, 0);
  assert.equal(result.entries.some((entry) => entry.kind === "currency_conversion"), false);
  assert.deepEqual(result.entries.map((entry) => entry.kind).sort(), ["external_contribution", "external_withdrawal"]);
});

test("T-03: does not resurrect rejected amountInEuro on a pending foreign-currency dividend", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    dividends: [{
      id: "div-gbp-pending",
      type: "DIVIDEND",
      ticker: "LGEN",
      amount: 2,
      currency: "GBP",
      baseCurrency: "EUR",
      convertedAmount: null,
      amountInEuro: 105,
      pendingConversion: true,
      paidOn: "2026-02-10T09:00:00Z"
    }]
  });

  const [entry] = result.entries;
  assert.equal(entry.kind, "dividend_income");
  assert.equal(entry.originalAmount, 2);
  assert.equal(entry.originalCurrency, "GBP");
  assert.equal(entry.accountAmount, null);
  assert.equal(entry.accountCurrency, null);
  assert.equal(entry.conversionStatus, "missing");
  assert.equal(entry.fxSource, "missing_fx");
  assert.equal(entry.rawAmountInEuro, 105);
  assert.equal(result.summary.unconvertedEntries, 1);
});

test("aggregates execution taxes from fill.taxes[] without double-counting matched FEE rows", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "fee-stamp", type: "FEE", amount: -0.36, currency: "EUR", dateTime: "2026-01-06T09:30:00Z" },
      { id: "fx-out", type: "WITHDRAW", amount: -1.00, currency: "EUR", dateTime: "2026-01-07T10:00:00Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 1.15, currency: "USD", dateTime: "2026-01-07T10:00:00Z" },
      { id: "fx-conv-fee", type: "FEE", amount: -0.11, currency: "EUR", dateTime: "2026-01-07T10:00:00Z" }
    ],
    orders: [
      {
        id: "buy-uk",
        hasFill: true,
        fillEventType: "TRADE",
        side: "BUY",
        ticker: "LGEN_L_EQ",
        fillCost: -100.36,
        currency: "EUR",
        realizedProfitLoss: 0,
        realizedCurrency: "EUR",
        taxes: [{ name: "STAMP_DUTY", quantity: 0.36, currency: "EUR", chargedAt: "2026-01-06T09:30:00Z" }],
        fillOccurredAt: "2026-01-06T09:30:00Z"
      },
      {
        id: "buy-fr",
        hasFill: true,
        fillEventType: "TRADE",
        side: "BUY",
        ticker: "SAN_PA_EQ",
        fillCost: -50.10,
        currency: "EUR",
        realizedProfitLoss: 0,
        realizedCurrency: "EUR",
        taxes: [{ name: "FRENCH_TRANSACTION_TAX", quantity: 0.10, currency: "EUR", chargedAt: "2026-01-06T11:00:00Z" }],
        fillOccurredAt: "2026-01-06T11:00:00Z"
      },
      {
        id: "sell-us",
        hasFill: true,
        fillEventType: "TRADE",
        side: "SELL",
        ticker: "AAPL_US_EQ",
        fillCost: 119.11,
        currency: "EUR",
        realizedProfitLoss: -70.15,
        realizedCurrency: "EUR",
        taxes: [{ name: "CURRENCY_CONVERSION_FEE", quantity: 0.89, currency: "EUR", chargedAt: "2026-01-06T12:00:00Z" }],
        fillOccurredAt: "2026-01-06T12:00:00Z"
      }
    ]
  });

  const sellEntry = result.entries.find((entry) => entry.sourceId === "sell-us");
  assert.equal(sellEntry.realizedPnlAccountAmount, -70.15);
  assert.equal(result.summary.reconciledFillTaxCount, 1);
  assert.equal(result.summary.reconciledFxFeeCount, 1);
  assert.equal(result.summary.fxFeeAccountAmount, -0.11);
  assert.equal(result.summary.executionTaxStatus, "complete");
  assert.equal(result.summary.executionTaxRecordCount, 3);
  assert.equal(result.summary.executionTaxAccountAmount, -1.35);
  assert.equal(result.summary.executionTaxDeduplicatedFeeCount, 1);
  assert.deepEqual(result.summary.executionTaxByName, {
    STAMP_DUTY: -0.36,
    FRENCH_TRANSACTION_TAX: -0.10,
    CURRENCY_CONVERSION_FEE: -0.89
  });
});

test("keeps foreign-currency and missing fill.taxes[] entries explicit instead of coercing them to zero", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [
      {
        id: "fill-foreign-tax",
        hasFill: true,
        fillEventType: "TRADE",
        side: "BUY",
        ticker: "SOGP_US_EQ",
        fillCost: -51.17,
        currency: "USD",
        taxes: [{ name: "CURRENCY_CONVERSION_FEE", quantity: 0.08, currency: "USD", chargedAt: "2025-09-12T15:00:00Z" }],
        fillOccurredAt: "2025-09-12T15:00:00Z"
      },
      {
        id: "fill-missing-tax-amount",
        hasFill: true,
        fillEventType: "TRADE",
        side: "BUY",
        ticker: "ABC_EQ",
        fillCost: -10,
        currency: "EUR",
        taxes: [{ name: "STAMP_DUTY", quantity: null, currency: "EUR", chargedAt: "2025-09-12T16:00:00Z" }],
        fillOccurredAt: "2025-09-12T16:00:00Z"
      }
    ]
  });

  assert.equal(result.summary.executionTaxStatus, "partial");
  assert.equal(result.summary.executionTaxAccountAmount, null);
  assert.equal(result.summary.executionTaxForeignCount, 1);
  assert.deepEqual(result.summary.executionTaxForeignByCurrency, [{ currency: "USD", amount: -0.08, count: 1 }]);
  assert.equal(result.summary.executionTaxMissingCount, 1);
});

test("marks executionTaxStatus as not_available when fills omit the taxes field", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    orders: [{
      id: "fill-no-taxes-field",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "ABC_EQ",
      fillCost: -20,
      currency: "EUR",
      fillOccurredAt: "2026-01-10T10:00:00Z"
    }]
  });

  assert.equal(result.summary.executionTaxStatus, "not_available");
  assert.equal(result.summary.executionTaxAccountAmount, null);
  assert.equal(result.summary.executionTaxFillsWithoutTaxesFieldCount, 1);
});

test("deduplicates a FEE row matching an unnamed fill tax (UNSPECIFIED) to avoid double counting", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [{
      id: "fee-unnamed-tax",
      type: "FEE",
      amount: -0.25,
      currency: "EUR",
      dateTime: "2026-02-01T10:00:00Z"
    }],
    orders: [{
      id: "fill-unnamed-tax",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "ABC_EQ",
      fillCost: -50.25,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      taxes: [{ name: null, quantity: 0.25, currency: "EUR", chargedAt: "2026-02-01T10:00:00Z" }],
      fillOccurredAt: "2026-02-01T10:00:00Z"
    }]
  });

  const fee = result.entries.find((entry) => entry.kind === "fee");
  assert.equal(fee.feeReconciliation.status, "matched_fill_tax");
  assert.equal(fee.feeReconciliation.taxName, "UNSPECIFIED");
  assert.equal(result.summary.reconciledFillTaxCount, 1);
  assert.equal(result.summary.unreconciledFeeCount, 0);
  assert.equal(result.summary.executionTaxAccountAmount, -0.25);
  assert.deepEqual(result.summary.executionTaxByName, { UNSPECIFIED: -0.25 });
});

test("marks ambiguous FX conversion fees when multiple FEE rows share the same conversion timestamp and currency", () => {
  const result = buildPerformanceLedger({
    accountCurrency: "EUR",
    transactions: [
      { id: "fx-out", type: "WITHDRAW", amount: -100, currency: "EUR", dateTime: "2026-03-01T12:00:00Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 110, currency: "USD", dateTime: "2026-03-01T12:00:00Z" },
      { id: "fx-fee-1", type: "FEE", amount: -0.15, currency: "EUR", dateTime: "2026-03-01T12:00:00Z" },
      { id: "fx-fee-2", type: "FEE", amount: -0.15, currency: "EUR", dateTime: "2026-03-01T12:00:00Z" }
    ]
  });

  const fees = result.entries.filter((entry) => entry.kind === "fee");
  assert.equal(fees.every((f) => f.feeReconciliation.status === "ambiguous"), true);
  assert.equal(result.summary.reconciledFxFeeCount, 0);
  assert.equal(result.summary.fxFeeAccountAmount, 0);
  assert.equal(result.summary.ambiguousFeeCount, 2);
  assert.equal(result.summary.unreconciledFeeCount, 2);
});
