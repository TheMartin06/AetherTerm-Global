import test from "node:test";
import assert from "node:assert/strict";
import { mapDividends, mapOrdersHistory, mapTransactions } from "./api/t212.js";
import { buildPortfolioPerformanceAttribution } from "./lib/performance-attribution.js";

function snapshot(capturedAt, total) {
  return {
    capturedAt,
    total,
    currency: "EUR",
    dataStatus: "complete"
  };
}

test("reconciles Trading 212 transaction, dividend and fill mappers into one read-only performance ledger", () => {
  const transactions = mapTransactions([
    {
      reference: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      dateTime: "2026-01-01T06:00:00.000Z"
    },
    {
      reference: "withdrawal-1",
      type: "WITHDRAW",
      amount: 20,
      currency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    },
    {
      reference: "transfer-in-1",
      type: "TRANSFER",
      amount: 40,
      currency: "EUR",
      dateTime: "2026-01-01T09:00:00.000Z"
    },
    {
      reference: "interest-1",
      type: "INTEREST_ON_FREE_CASH",
      amount: 1.25,
      currency: "EUR",
      dateTime: "2026-01-01T13:00:00.000Z"
    },
    {
      reference: "transfer-out-1",
      type: "TRANSFER",
      amount: -15,
      currency: "EUR",
      dateTime: "2026-01-01T14:00:00.000Z"
    }
  ], "EUR");

  const dividends = mapDividends([{
    reference: "dividend-1",
    ticker: "AAPL_US_EQ",
    type: "DIVIDEND",
    amount: 2,
    grossAmount: 2.5,
    withholdingTax: 0.5,
    currency: "EUR",
    paidOn: "2026-01-01T14:00:00.000Z"
  }], "EUR");

  const orders = mapOrdersHistory([{
    order: {
      id: 700,
      ticker: "AAPL_US_EQ",
      side: "BUY",
      status: "FILLED"
    },
    fill: {
      id: 9001,
      type: "TRADE",
      filledAt: "2026-01-01T15:00:00.000Z",
      quantity: 1,
      price: 100,
      walletImpact: {
        netValue: -100,
        currency: "EUR",
        realisedProfitLoss: 3
      }
    }
  }], "EUR");

  const xirrCalls = [];
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactions,
    dividends,
    orders,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    computeXirr: (flows, terminalValue, terminalDate) => {
      xirrCalls.push({ flows, terminalValue, terminalDate });
      return 0.125;
    }
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.externalFlowCount, 2);
  assert.equal(result.internalAccountTransferCount, 2);
  assert.equal(result.portfolioFlowCount, 4);
  assert.equal(result.unresolvedExternalFlowCount, 0);
  assert.equal(result.unresolvedAccountTransferCount, 0);
  assert.equal(result.ambiguousTransactionCount, 0);
  assert.equal(result.unreconciledFeeCount, 0);
  assert.deepEqual(xirrCalls[0].flows.map((flow) => flow.amount), [-100, -40, 20, 15]);
  assert.equal(xirrCalls[0].terminalValue, 1100);
  assert.equal(xirrCalls[0].terminalDate, "2026-01-02T00:00:00.000Z");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.xirr, 0.125);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.modifiedDietz.intervalCount, 1);

  const entries = result.ledger.entries;
  assert.equal(entries.length, 5);
  assert.equal(entries.find((entry) => entry.kind === "internal_account_transfer" && entry.accountTransferDirection === "transfer_in").investorCashFlow, -40);
  assert.equal(entries.find((entry) => entry.kind === "internal_account_transfer" && entry.accountTransferDirection === "transfer_out").investorCashFlow, 15);
  assert.equal(entries.find((entry) => entry.kind === "cash_interest").investorCashFlow, null);
  assert.equal(entries.find((entry) => entry.kind === "dividend_income").investorCashFlow, null);
  assert.equal(entries.find((entry) => entry.kind === "trade_execution").investorCashFlow, null);
  assert.equal(entries.find((entry) => entry.kind === "trade_execution").realizedPnlAccountAmount, 3);
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 0);
  assert.ok(result.componentHistoryIssues.includes("unreconciled_income_components"));
});
