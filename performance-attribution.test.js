import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildPortfolioPerformanceAttribution, normalizeFreshTerminalValuation } from "./lib/performance-attribution.js";

function snapshot(capturedAt, total, overrides = {}) {
  return {
    capturedAt,
    total,
    currency: "EUR",
    dataStatus: "complete",
    ...overrides
  };
}

const xirrStub = (flows, terminalValue, terminalDate) => {
  assert.ok(Array.isArray(flows));
  assert.equal(terminalValue, 1200);
  assert.equal(terminalDate, "2026-01-03T00:00:00.000Z");
  return 12.5;
};

test("orchestrates a complete ledger, Modified Dietz series and XIRR cash-flow convention", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [
      {
        id: "deposit-1",
        type: "DEPOSIT",
        amount: 100,
        currency: "EUR",
        convertedAmount: 100,
        baseCurrency: "EUR",
        dateTime: "2026-01-01T12:00:00.000Z"
      }
    ],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100),
      snapshot("2026-01-03T00:00:00.000Z", 1200)
    ],
    computeXirr: (flows, terminalValue, terminalDate) => {
      assert.equal(flows.length, 1);
      assert.equal(flows[0].amount, -100);
      assert.equal(flows[0].dateTime, "2026-01-01T12:00:00.000Z");
      return xirrStub(flows, terminalValue, terminalDate);
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "complete");
  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.externalFlowCount, 1);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.modifiedDietz.intervalCount, 2);
  assert.equal(result.xirr, 12.5);
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.ledger.entries[0].investorCashFlow, -100);
  assert.equal(result.ledger.entries[0].portfolioCashFlow, 100);
});

test("does not produce XIRR or Modified Dietz from an incomplete transaction history", () => {
  let xirrCalled = false;
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: false,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    computeXirr: () => { xirrCalled = true; return 10; }
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.equal(result.modifiedDietz.reason, "incomplete_external_flow_history");
  assert.equal(result.xirr, null);
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(xirrCalled, false);
});


test("allows Modified Dietz to use a selected period when an unresolved historical flow is already in its opening snapshot", () => {
  let xirrCalled = false;
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "old-usd-deposit",
      type: "DEPOSIT",
      amount: 100,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-10T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100)
    ],
    computeXirr: () => { xirrCalled = true; return 10; }
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(xirrCalled, false);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.ok(Math.abs(result.modifiedDietz.overallReturnPct - 10) < 1e-8);
  assert.deepEqual(result.modifiedDietzFlowIssues, []);
  assert.equal(result.modifiedDietzFlowDiagnostics.unresolvedExternalFlowCount, 0);
});

test("keeps an undated unresolved flow relevant to Modified Dietz because its period cannot be established", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "undated-usd-deposit",
      type: "DEPOSIT",
      amount: 100,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: null
    }],
    snapshots: [
      snapshot("2026-01-10T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.modifiedDietz.status, "not_comparable");
  assert.ok(result.modifiedDietzFlowIssues.includes("unresolved_external_flows"));
  assert.equal(result.modifiedDietzFlowDiagnostics.externalFlowMissingDateCount, 1);
  assert.equal(result.modifiedDietzFlowDiagnostics.unresolvedExternalFlowCount, 1);
});

test("allows period Modified Dietz past an older unknown transaction but keeps lifetime XIRR partial", () => {
  let xirrCalled = false;
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "old-unknown-event",
      type: "UNRECOGNIZED_EVENT",
      amount: 25,
      currency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-10T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100)
    ],
    computeXirr: () => { xirrCalled = true; return 10; }
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.ok(result.flowIssues.includes("ambiguous_transaction_types"));
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(xirrCalled, false);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.deepEqual(result.modifiedDietzFlowIssues, []);
});

test("blocks period Modified Dietz when an unknown transaction falls inside its window", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "period-unknown-event",
      type: "UNRECOGNIZED_EVENT",
      amount: 25,
      currency: "EUR",
      dateTime: "2026-01-10T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-10T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.modifiedDietz.status, "not_comparable");
  assert.ok(result.modifiedDietzFlowIssues.includes("ambiguous_transaction_types"));
});

test("still blocks Modified Dietz when an unresolved external flow falls inside the selected period", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "period-usd-deposit",
      type: "DEPOSIT",
      amount: 100,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-10T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-10T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.modifiedDietz.status, "not_comparable");
  assert.ok(result.modifiedDietzFlowIssues.includes("unresolved_external_flows"));
  assert.equal(result.modifiedDietzFlowDiagnostics.unresolvedExternalFlowCount, 1);
});
test("blocks both return methods when an external flow lacks historical conversion", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    transactions: [{
      id: "usd-deposit",
      type: "DEPOSIT",
      amount: 100,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.equal(result.unresolvedExternalFlowCount, 1);
  assert.ok(result.flowIssues.includes("unresolved_external_flows"));
  assert.equal(result.modifiedDietz.reason, "incomplete_external_flow_history");
  assert.equal(result.xirr, null);
});

test("includes signed internal transfers in Invest-level XIRR and Modified Dietz", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [
      {
        id: "transfer-in",
        type: "TRANSFER",
        amount: 100,
        currency: "EUR",
        convertedAmount: 100,
        baseCurrency: "EUR",
        dateTime: "2026-01-05T00:00:00.000Z"
      },
      {
        id: "transfer-out",
        type: "TRANSFER",
        amount: -40,
        currency: "EUR",
        convertedAmount: -40,
        baseCurrency: "EUR",
        dateTime: "2026-01-06T00:00:00.000Z"
      }
    ],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.ambiguousTransactionCount, 0);
  assert.equal(result.internalAccountTransferCount, 2);
  assert.equal(result.unresolvedAccountTransferCount, 0);
  assert.ok(!result.flowIssues.includes("ambiguous_transaction_types"));
  assert.deepEqual(result.ledger.entries.map((entry) => entry.investorCashFlow), [-100, 40]);
  assert.deepEqual(result.ledger.entries.map((entry) => entry.portfolioCashFlow), [100, -40]);
  assert.equal(result.xirr, 10);
  assert.equal(result.xirrStatus, "complete");
});

test("does not fall back to an older complete snapshot when the latest snapshot is partial", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200, { dataStatus: "partial" })
    ],
    computeXirr: () => 10
  });

  assert.equal(result.xirr, null);
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.xirrReason, "incomplete_terminal_snapshot");
});

test("keeps dividends and internal fills out of the external XIRR cash-flow series", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    dividends: [{
      id: "dividend-1",
      type: "DIVIDEND",
      amount: 5,
      currency: "EUR",
      convertedAmount: 5,
      baseCurrency: "EUR",
      paidOn: "2026-01-08T00:00:00.000Z"
    }],
    orders: [{
      id: "trade-1",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      fillCost: -50,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      createdAt: "2026-01-09T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    computeXirr: (flows) => {
      assert.equal(flows.length, 1);
      assert.equal(flows[0].amount, -100);
      return 8;
    }
  });

  assert.equal(result.externalFlowCount, 1);
  assert.equal(result.ledger.entries.length, 3);
  assert.equal(result.xirr, 8);
});

test("requires a valid base currency and an XIRR terminal snapshot", () => {
  const invalidCurrency = buildPortfolioPerformanceAttribution({
    accountCurrency: "EURO",
    transactionsComplete: true
  });
  assert.equal(invalidCurrency.reason, "invalid_account_currency");

  const missingTerminal = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [{
      capturedAt: "2026-01-21T00:00:00.000Z",
      total: 1200,
      currency: "USD",
      dataStatus: "complete"
    }],
    computeXirr: () => 10
  });
  assert.equal(missingTerminal.xirr, null);
  assert.equal(missingTerminal.xirrReason, "terminal_snapshot_currency_mismatch");
});


test("blocks definitive returns when an external flow has no stable broker identity", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    transactions: [{
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.equal(result.unreliableExternalFlowIdentityCount, 1);
  assert.ok(result.flowIssues.includes("unreliable_external_flow_identity"));
  assert.equal(result.modifiedDietz.reason, "incomplete_external_flow_history");
  assert.equal(result.xirr, null);
});


test("does not compute a complete Modified Dietz series when snapshot pagination is incomplete", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: false,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.modifiedDietz.ok, false);
  assert.equal(result.modifiedDietz.reason, "incomplete_snapshot_history");
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.xirrReason, "incomplete_snapshot_history");
  assert.equal(result.xirr, null);
});


test("uses a current broker valuation for XIRR instead of a stale historical snapshot", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: false,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1050, { dataStatus: "partial" })
    ],
    terminalValuation: snapshot("2026-01-03T00:00:00.000Z", 1200),
    computeXirr: (flows, terminalValue, terminalDate) => {
      assert.equal(terminalValue, 1200);
      assert.equal(terminalDate, "2026-01-03T00:00:00.000Z");
      assert.equal(flows.length, 1);
      return 14.5;
    }
  });

  assert.equal(result.modifiedDietz.reason, "incomplete_snapshot_history");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.xirr, 14.5);
  assert.equal(result.terminalSnapshotAt, "2026-01-03T00:00:00.000Z");
});


test("separates return integrity from incomplete component attribution data", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    orders: [{
      id: "unknown-fill",
      hasFill: true,
      fillEventType: "FUTURE_UNKNOWN_EVENT",
      fillCost: 0,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      fillOccurredAt: "2026-01-01T14:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 1);
  assert.equal(result.unclassifiedFillCount, 1);
});


test("blocks duplicate stable source identities instead of double-counting cash flows", () => {
  const deposit = {
    id: "deposit-duplicate",
    type: "DEPOSIT",
    amount: 100,
    currency: "EUR",
    convertedAmount: 100,
    baseCurrency: "EUR",
    dateTime: "2026-01-01T12:00:00.000Z"
  };
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [deposit, { ...deposit }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1200)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.equal(result.duplicateExternalFlowIdentityCount, 2);
  assert.ok(result.flowIssues.includes("duplicate_external_flow_identity"));
  assert.equal(result.modifiedDietz.reason, "incomplete_external_flow_history");
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.xirr, null);
});


test("keeps total return calculations available but component attribution partial for unreconciled fees", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [
      {
        id: "deposit-fee-test",
        type: "DEPOSIT",
        amount: 100,
        currency: "EUR",
        convertedAmount: 100,
        baseCurrency: "EUR",
        dateTime: "2026-01-01T12:00:00.000Z"
      },
      {
        id: "fee-1",
        type: "FEE",
        amount: -1,
        currency: "EUR",
        convertedAmount: -1,
        baseCurrency: "EUR",
        dateTime: "2026-01-01T15:00:00.000Z"
      }
    ],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 1);
  assert.equal(result.unreconciledFeeCount, 1);
});


test("keeps total return calculations separate from incomplete foreign dividend attribution", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    dividends: [{
      id: "foreign-dividend",
      type: "DIVIDEND",
      amount: 2,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      paidOn: "2026-01-01T16:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 1);
});


test("extends the latest Modified Dietz interval to a complete current broker valuation", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-after-daily-snapshot",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-02T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1050)
    ],
    terminalValuation: snapshot("2026-01-03T00:00:00.000Z", 1160),
    computeXirr: () => 9
  });

  assert.equal(result.modifiedDietzUsesTerminalValuation, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.modifiedDietz.intervalCount, 2);
  assert.equal(result.modifiedDietz.intervals[1].netExternalFlows, 100);
  assert.equal(result.modifiedDietz.intervals[1].endAt, "2026-01-03T00:00:00.000Z");
  assert.equal(result.xirrStatus, "complete");
});

test("does not extend Modified Dietz with a partial or wrong-currency current valuation", () => {
  const makeResult = (terminalValuation) => buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-after-daily-snapshot",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-02T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1050)
    ],
    terminalValuation,
    computeXirr: () => 9
  });

  const partial = makeResult(snapshot("2026-01-03T00:00:00.000Z", 1160, { dataStatus: "partial" }));
  assert.equal(partial.modifiedDietzUsesTerminalValuation, false);
  assert.equal(partial.modifiedDietz.reason, "external_flow_after_last_snapshot");

  const wrongCurrency = makeResult(snapshot("2026-01-03T00:00:00.000Z", 1160, { currency: "USD" }));
  assert.equal(wrongCurrency.modifiedDietzUsesTerminalValuation, false);
  assert.equal(wrongCurrency.modifiedDietz.reason, "external_flow_after_last_snapshot");
});


test("marks component attribution partial when a SELL fill has no realized P&L value", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    orders: [{
      id: "trade-without-realized-pnl",
      hasFill: true,
      fillEventType: "TRADE",
      side: "SELL",
      ticker: "ABC_US_EQ",
      fillCost: -50,
      currency: "EUR",
      realizedProfitLoss: null,
      realizedCurrency: "EUR",
      fillOccurredAt: "2026-01-01T14:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 1);
});

test("marks component attribution partial when a dividend lacks gross or withholding detail", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    dividends: [{
      id: "dividend-without-tax-breakdown",
      type: "ORDINARY",
      amount: 2,
      currency: "EUR",
      convertedAmount: 2,
      baseCurrency: "EUR",
      paidOn: "2026-01-01T16:00:00.000Z",
      grossAmount: null,
      grossCurrency: null,
      withholding: null,
      withholdingCurrency: null
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 1);
});

test("accepts explicit zero realized P&L and zero withholding as known values", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    incomeComponentsReconciled: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    orders: [{
      id: "trade-zero-realized",
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "ABC_US_EQ",
      fillCost: -50,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      fillOccurredAt: "2026-01-01T14:00:00.000Z"
    }],
    dividends: [{
      id: "dividend-no-withholding",
      type: "ORDINARY",
      amount: 2,
      currency: "EUR",
      convertedAmount: 2,
      baseCurrency: "EUR",
      paidOn: "2026-01-01T16:00:00.000Z",
      grossAmount: 2,
      grossCurrency: "EUR",
      withholding: 0,
      withholdingCurrency: "EUR"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.componentAttributionStatus, "complete");
  assert.equal(result.componentAttributionIncompleteEntryCount, 0);
});


test("flags duplicate dividend source identities without changing total-return methods", () => {
  const dividend = {
    id: "duplicate-dividend-1",
    type: "ORDINARY",
    amount: 2,
    currency: "EUR",
    convertedAmount: 2,
    baseCurrency: "EUR",
    paidOn: "2026-01-01T16:00:00.000Z",
    grossAmount: 2,
    grossCurrency: "EUR",
    withholding: 0,
    withholdingCurrency: "EUR"
  };
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    dividends: [dividend, { ...dividend }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.duplicateComponentSourceRecordCount, 2);
});


test("keeps component attribution partial when a fill uses a synthesized identity", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    orders: [{
      id: "order-fill:700|2026-01-01T14:00:00Z|ABC_US_EQ|1|10|10",
      sourceIdReliable: false,
      hasFill: true,
      fillEventType: "TRADE",
      side: "BUY",
      ticker: "ABC_US_EQ",
      fillCost: -10,
      currency: "EUR",
      realizedProfitLoss: 0,
      realizedCurrency: "EUR",
      fillOccurredAt: "2026-01-01T14:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.unreliableComponentSourceIdCount, 1);
});


test("does not use a supplied terminal valuation older than the latest historical snapshot", () => {
  let observedTerminalValue = null;
  let observedTerminalDate = null;
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-02T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-04T00:00:00.000Z", 1200)
    ],
    terminalValuation: snapshot("2026-01-03T00:00:00.000Z", 1150),
    computeXirr: (flows, terminalValue, terminalDate) => {
      observedTerminalValue = terminalValue;
      observedTerminalDate = terminalDate;
      return 10;
    }
  });

  assert.equal(observedTerminalValue, 1200);
  assert.equal(observedTerminalDate, "2026-01-04T00:00:00.000Z");
  assert.equal(result.terminalValuationUsed, false);
  assert.equal(result.terminalSnapshotAt, "2026-01-04T00:00:00.000Z");
  assert.equal(result.xirrStatus, "complete");
});

test("does not fall back around a newer partial snapshot to an older supplied valuation", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: false,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-02T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-04T00:00:00.000Z", 1200, { dataStatus: "partial" })
    ],
    terminalValuation: snapshot("2026-01-03T00:00:00.000Z", 1150),
    computeXirr: () => 10
  });

  assert.equal(result.terminalValuationUsed, false);
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.xirrReason, "incomplete_terminal_snapshot");
  assert.equal(result.xirr, null);
});


test("keeps total-return methods separate from incomplete dividend and order histories", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: false,
    ordersComplete: false,
    snapshotsComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.xirrStatus, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
  assert.deepEqual(result.componentHistoryIssues, [
    "incomplete_dividend_history",
    "incomplete_order_history"
  ]);
});


test("connects the pure attribution engine to the performance panel using complete source flags", () => {
  const appSource = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const workerSource = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

  assert.match(appSource, /import\("\.\/lib\/performance-attribution\.js"\)/);
  assert.match(appSource, /transactionsComplete,/);
  assert.match(appSource, /dividendsComplete,/);
  assert.match(appSource, /ordersComplete,/);
  assert.match(appSource, /snapshotsComplete,/);
  assert.match(appSource, /window\.AetherTermXirr\?\.computeMoneyWeightedXirr/);
  assert.match(appSource, /PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS = 5 \* 60 \* 1000/);
  assert.match(appSource, /module\.normalizeFreshTerminalValuation\(/);
  assert.match(appSource, /dataStatus: t212AccountState\?\.dataStatus === "complete" \? "complete" : "partial"/);
  assert.match(appSource, /result\.nonTradeFillCount/);
  assert.match(appSource, /distributionSummary\.nonIncomeDistributions/);
  assert.match(appSource, /distributionSummary\.taxAdjustmentDistributions/);
  assert.match(appSource, /distributionSummary\.unclassifiedDistributions/);
  assert.match(appSource, /result\.terminalValuationUsed/);
  assert.match(appSource, /último snapshot histórico/);
  assert.match(appSource, /valoración actual sincronizada/);
  assert.match(htmlSource, /id="perf-attribution-panel"/);
  assert.match(htmlSource, /id="perf-attribution-xirr"/);
  assert.match(htmlSource, /id="perf-attribution-dietz"/);
  assert.match(workerSource, /"\.\/lib\/performance-attribution\.js"/);
  assert.match(workerSource, /"\.\/lib\/modified-dietz\.js"/);
  assert.match(workerSource, /"\.\/lib\/performance-ledger\.js"/);
});


test("does not compute XIRR from a historical valuation that predates an external flow", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "deposit-after-terminal",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-03T10:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 12
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.terminalValuationUsed, false);
  assert.equal(result.xirr, null);
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.xirrReason, "portfolio_flow_after_terminal_snapshot");
  assert.equal(result.modifiedDietz.status, "not_comparable");
});


test("rechecks Modified Dietz immediately when the user changes the evolution period", () => {
  const appSource = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const periodStart = appSource.indexOf("function setEvolutionPeriod(");
  const paginationStart = appSource.indexOf("function isSnapshotPaginationResponseComplete", periodStart);
  assert.notEqual(periodStart, -1);
  assert.ok(paginationStart > periodStart);

  const periodFunction = appSource.slice(periodStart, paginationStart);
  assert.match(periodFunction, /fetchServerSnapshots\(activeEvolutionPeriod\)/);
  assert.match(periodFunction, /void renderPerformanceAttributionPanel\(/);
});


test("accepts a complete terminal valuation inside the configured freshness window", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const result = normalizeFreshTerminalValuation({
    capturedAt: "2026-12-22T11:55:00.000Z",
    total: "1234.56",
    currency: "eur",
    dataStatus: "complete",
    source: "trading212_live_account_summary"
  }, { now, maxAgeMs: 5 * 60 * 1000 });

  assert.deepEqual(result, {
    capturedAt: "2026-12-22T11:55:00.000Z",
    total: 1234.56,
    currency: "EUR",
    dataStatus: "complete",
    source: "trading212_live_account_summary"
  });
});

test("accepts an explicit zero valuation at the exact freshness boundary", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const result = normalizeFreshTerminalValuation({
    capturedAt: "2026-12-22T11:55:00.000Z",
    total: 0,
    currency: "EUR",
    dataStatus: "complete"
  }, { now, maxAgeMs: 5 * 60 * 1000 });

  assert.equal(result.total, 0);
  assert.equal(result.source, "current_account_valuation");
});

test("rejects terminal valuations that are stale, future-dated, partial or malformed", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const base = {
    capturedAt: "2026-12-22T11:55:00.000Z",
    total: 100,
    currency: "EUR",
    dataStatus: "complete"
  };

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    capturedAt: "2026-12-22T11:54:59.999Z"
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    capturedAt: "2026-12-22T12:00:00.001Z"
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    dataStatus: "partial"
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    total: ""
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    total: -1
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    currency: "EURO"
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);

  assert.equal(normalizeFreshTerminalValuation({
    ...base,
    capturedAt: "invalid-date"
  }, { now, maxAgeMs: 5 * 60 * 1000 }), null);
});


test("does not use a historical XIRR terminal until snapshot pagination is complete", () => {
  let calculatorCalled = false;
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: false,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => {
      calculatorCalled = true;
      return 10;
    }
  });

  assert.equal(calculatorCalled, false);
  assert.equal(result.terminalSnapshotAt, null);
  assert.equal(result.xirr, null);
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.xirrReason, "incomplete_snapshot_history");
  assert.equal(result.modifiedDietz.reason, "incomplete_snapshot_history");
});


test("keeps component attribution partial when transaction history is incomplete", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: false,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    transactions: [],
    dividends: [{
      id: "dividend-1",
      type: "DIVIDEND",
      amount: 2,
      grossAmount: 2.5,
      grossCurrency: "EUR",
      withholding: 0.5,
      currency: "EUR",
      convertedAmount: 2,
      baseCurrency: "EUR",
      paidOn: "2026-01-01T10:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, false);
  assert.equal(result.componentAttributionStatus, "partial");
  assert.ok(result.componentHistoryIssues.includes("incomplete_transaction_history"));
  assert.equal(result.componentHistoryIssues.includes("incomplete_dividend_history"), false);
  assert.equal(result.componentHistoryIssues.includes("incomplete_order_history"), false);
});


test("keeps return-of-capital and tax adjustment distributions out of complete component attribution", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    dividends: [
      {
        id: "return-capital-1",
        type: "RETURN_OF_CAPITAL",
        amount: 1,
        currency: "EUR",
        convertedAmount: 1,
        baseCurrency: "EUR",
        paidOn: "2026-01-01T10:00:00.000Z"
      },
      {
        id: "tax-adjustment-1",
        type: "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
        amount: 0.5,
        currency: "EUR",
        convertedAmount: 0.5,
        baseCurrency: "EUR",
        paidOn: "2026-01-01T11:00:00.000Z"
      }
    ],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1000)
    ],
    computeXirr: () => null
  });

  assert.equal(result.ledger.summary.nonIncomeDistributions, 1);
  assert.equal(result.ledger.summary.taxAdjustmentDistributions, 1);
  assert.equal(result.componentAttributionStatus, "partial");
  assert.equal(result.componentAttributionIncompleteEntryCount, 2);
});


test("does not let a zero-value external movement block return-flow integrity", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    transactions: [{
      type: "DEPOSIT",
      amount: 0,
      currency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => null
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.externalFlowCount, 0);
  assert.equal(result.unreliableExternalFlowIdentityCount, 0);
  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.componentAttributionStatus, "partial");
});


test("keeps otherwise complete dividend attribution partial until broker P&L inclusion is reconciled", () => {
  const options = {
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "deposit-1",
      type: "DEPOSIT",
      amount: 100,
      currency: "EUR",
      convertedAmount: 100,
      baseCurrency: "EUR",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    dividends: [{
      id: "dividend-1",
      type: "DIVIDEND",
      amount: 2,
      grossAmount: 2.5,
      grossCurrency: "EUR",
      withholding: 0.5,
      currency: "EUR",
      convertedAmount: 2,
      baseCurrency: "EUR",
      paidOn: "2026-01-01T13:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  };

  const pending = buildPortfolioPerformanceAttribution(options);
  assert.equal(pending.status, "complete");
  assert.equal(pending.componentAttributionStatus, "partial");
  assert.ok(pending.componentHistoryIssues.includes("unreconciled_income_components"));

  const reconciled = buildPortfolioPerformanceAttribution({
    ...options,
    incomeComponentsReconciled: true
  });
  assert.equal(reconciled.componentAttributionStatus, "complete");
  assert.equal(reconciled.componentHistoryIssues.includes("unreconciled_income_components"), false);
});


test("reports the exact blockers represented by the current partial-history indicator", () => {
  const transactions = [
    ...Array.from({ length: 106 }, (_, index) => ({
      id: `foreign-deposit-${index}`,
      type: "DEPOSIT",
      amount: 10,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    })),
    ...Array.from({ length: 2 }, (_, index) => ({
      id: `deposit-missing-amount-${index}`,
      type: "DEPOSIT",
      amount: null,
      currency: "EUR",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    })),
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `withdrawal-missing-date-${index}`,
      type: "WITHDRAW",
      amount: 10,
      currency: "EUR",
      convertedAmount: 10,
      baseCurrency: "EUR",
      dateTime: "not-a-valid-date"
    })),
    ...Array.from({ length: 56 }, (_, index) => ({
      id: `ambiguous-transfer-${index}`,
      type: "TRANSFER",
      amount: 10,
      currency: "EUR",
      convertedAmount: 10,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    })),
    ...Array.from({ length: 106 }, (_, index) => ({
      id: `fee-${index}`,
      type: "FEE",
      amount: -0.1,
      currency: "EUR",
      convertedAmount: -0.1,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }))
  ];

  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    transactions,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.unresolvedExternalFlowCount, 111);
  assert.equal(result.externalFlowMissingConversionCount, 106);
  assert.equal(result.externalFlowMissingAmountCount, 2);
  assert.equal(result.externalFlowMissingDateCount, 3);
  assert.equal(result.externalFlowMissingCurrencyCount, 0);
  assert.equal(result.ambiguousTransactionCount, 0);
  assert.equal(result.internalAccountTransferCount, 56);
  assert.equal(result.unresolvedAccountTransferCount, 0);
  assert.equal(result.unreconciledFeeCount, 106);
  assert.ok(result.flowIssues.includes("unresolved_external_flows"));
  assert.ok(!result.flowIssues.includes("ambiguous_transaction_types"));
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.modifiedDietz.reason, "incomplete_external_flow_history");
});


test("blocks Invest-level return attribution when an internal transfer lacks verifiable account-currency conversion", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "transfer-without-fx",
      type: "TRANSFER",
      amount: -100,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-05T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.internalAccountTransferCount, 1);
  assert.equal(result.unresolvedAccountTransferCount, 1);
  assert.equal(result.accountTransferMissingConversionCount, 1);
  assert.ok(result.flowIssues.includes("unresolved_internal_account_transfers"));
  assert.equal(result.xirrStatus, "not_comparable");
  assert.equal(result.modifiedDietz.reason, "incomplete_external_flow_history");
});

test("blocks Modified Dietz when an in-period cash flow is later than the last available snapshot", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [{
      id: "after-terminal-deposit",
      type: "DEPOSIT",
      amount: 25,
      currency: "EUR",
      convertedAmount: 25,
      baseCurrency: "EUR",
      dateTime: "2026-01-12T00:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-10T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.modifiedDietz.status, "not_comparable");
  assert.equal(result.modifiedDietz.reason, "external_flow_after_last_snapshot");
});


test("does not label a short recent snapshot series as the selected three-month Modified Dietz return", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    snapshotPeriodStartAt: "2026-09-24T00:00:00.000Z",
    snapshotOpeningToleranceMs: 3 * 60 * 60 * 1000,
    snapshots: [
      snapshot("2026-12-21T14:37:00.000Z", 1738.79),
      snapshot("2026-12-22T23:32:00.000Z", 1759.78),
      snapshot("2026-12-23T14:28:00.000Z", 1772.37)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.modifiedDietz.status, "partial");
  assert.equal(result.modifiedDietz.ok, true);
  assert.equal(result.modifiedDietz.reason, "snapshot_period_coverage_incomplete");
  assert.equal(result.modifiedDietz.openingLagMs > 80 * 24 * 60 * 60 * 1000, true);
  assert.ok(Number.isFinite(result.modifiedDietz.overallReturnPct));
  assert.equal(result.modifiedDietz.coverageStartAt, "2026-12-21T14:37:00.000Z");
  assert.equal(result.modifiedDietz.coverageEndAt, "2026-12-23T14:28:00.000Z");
});

test("allows period Modified Dietz when the first server snapshot is close to the requested opening", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    snapshotPeriodStartAt: "2026-01-01T00:00:00.000Z",
    snapshotOpeningToleranceMs: 3 * 60 * 60 * 1000,
    snapshots: [
      snapshot("2026-01-01T01:30:00.000Z", 1000),
      snapshot("2026-01-02T01:30:00.000Z", 1100)
    ],
    computeXirr: () => null
  });

  assert.equal(result.modifiedDietz.status, "complete");
  assert.equal(result.modifiedDietz.intervalCount, 1);
});


test("does not count a uniquely fill-reconciled FEE as an unexplained component", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [{
      id: "fee-1", type: "FEE", amount: -0.02, currency: "EUR",
      dateTime: "2026-01-01T15:00:00.000Z"
    }],
    orders: [{
      id: "fill-1", hasFill: true, fillEventType: "TRADE", side: "BUY",
      ticker: "ABC_US_EQ", fillCost: -100, currency: "EUR",
      realizedProfitLoss: null, realizedCurrency: "EUR",
      taxes: [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-01T15:00:00.000Z" }],
      fillOccurredAt: "2026-01-01T15:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.reconciledFeeCount, 1);
  assert.equal(result.unreconciledFeeCount, 0);
  assert.equal(result.componentAttributionIncompleteEntryCount, 0);
});

test("excludes same-currency-account FX conversion legs from external cash flows and reconciles their FX fee", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [
      { id: "fx-out", type: "WITHDRAW", amount: -1.71, currency: "EUR", dateTime: "2026-04-09T14:31:32Z" },
      { id: "fx-in", type: "DEPOSIT", amount: 1.48, currency: "GBP", dateTime: "2026-04-09T14:31:32Z" },
      { id: "fx-fee", type: "FEE", amount: 0, currency: "GBP", dateTime: "2026-04-09T14:31:32Z" },
      { id: "external-deposit", type: "DEPOSIT", amount: 10, currency: "EUR", convertedAmount: 10, baseCurrency: "EUR", dateTime: "2026-04-10T10:00:00Z" }
    ],
    snapshots: [
      snapshot("2026-04-09T00:00:00.000Z", 1000),
      snapshot("2026-04-10T00:00:00.000Z", 1010)
    ],
    computeXirr: () => 10
  });

  assert.equal(result.externalFlowCount, 1);
  assert.equal(result.internalAccountTransferCount, 0);
  assert.equal(result.unresolvedExternalFlowCount, 0);
  assert.equal(result.flowHistoryComplete, true);
});


test("marks independently reconciled component and XIRR results as estimates when account flows use ECB reference FX", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    snapshotsComplete: true,
    incomeComponentsReconciled: true,
    transactions: [{
      id: "estimated-deposit-usd",
      type: "DEPOSIT",
      amount: 117,
      currency: "USD",
      originalAmount: 117,
      originalCurrency: "USD",
      convertedAmount: 100,
      baseCurrency: "EUR",
      fxRate: 100 / 117,
      fxSource: "ecb_daily_reference_estimate",
      fxEstimated: true,
      fxMethod: "ECB_EXR_DAILY_REFERENCE",
      dateTime: "2026-01-01T12:00:00.000Z"
    }],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000)
    ],
    terminalValuation: {
      capturedAt: "2026-01-02T00:00:00.000Z",
      total: 1200,
      currency: "EUR",
      dataStatus: "complete",
      source: "trading212_live_account_summary"
    },
    computeXirr: () => 10
  });

  assert.equal(result.flowHistoryComplete, true);
  assert.equal(result.estimatedFxFlowCount, 1);
  assert.equal(result.estimatedFxComponentCount, 1);
  assert.equal(result.componentAttributionStatus, "estimated");
  assert.equal(result.xirrStatus, "estimated");
  assert.equal(result.xirr, 10);
  assert.equal(result.modifiedDietz.status, "partial");
  assert.equal(result.modifiedDietz.estimatedFxFlowCount, 1);
  assert.equal(result.modifiedDietz.ok, true);
});


test("preserves the detailed mathematical XIRR diagnosis returned by the calculator", () => {
  let computeFallbackCalled = false;
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    transactions: [
      {
        id: "deposit-1",
        type: "DEPOSIT",
        amount: 100,
        currency: "EUR",
        convertedAmount: 100,
        baseCurrency: "EUR",
        dateTime: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "withdraw-1",
        type: "WITHDRAW",
        amount: -30,
        currency: "EUR",
        convertedAmount: -30,
        baseCurrency: "EUR",
        dateTime: "2026-01-05T00:00:00.000Z"
      },
      {
        id: "deposit-2",
        type: "DEPOSIT",
        amount: 10,
        currency: "EUR",
        convertedAmount: 10,
        baseCurrency: "EUR",
        dateTime: "2026-01-10T00:00:00.000Z"
      }
    ],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    evaluateXirr: (flows, terminalValue, terminalDate) => {
      assert.deepEqual(flows.map((flow) => flow.amount), [-100, 30, -10]);
      assert.equal(terminalValue, 1200);
      assert.equal(terminalDate, "2026-01-21T00:00:00.000Z");
      return {
        value: null,
        reason: "multiple_cash_flow_sign_changes",
        diagnostics: {
          flowCount: 3,
          groupedFlowCount: 4,
          signChanges: 3,
          candidateRootCount: 0,
          minRate: -0.8,
          maxRate: 2,
          maxYears: 20 / 365.25
        }
      };
    },
    computeXirr: () => {
      computeFallbackCalled = true;
      return 7;
    }
  });

  assert.equal(computeFallbackCalled, false);
  assert.equal(result.xirr, null);
  assert.equal(result.xirrStatus, "not_computable");
  assert.equal(result.xirrReason, "multiple_cash_flow_sign_changes");
  assert.equal(result.xirrDiagnostics.signChanges, 3);
  assert.equal(result.xirrDiagnostics.flowCount, 3);
});

test("T-04: exposes execution taxes separately from Result without double-counting matched FEE rows or FX conversion fees", () => {
  const result = buildPortfolioPerformanceAttribution({
    accountCurrency: "EUR",
    transactionsComplete: true,
    snapshotsComplete: true,
    dividendsComplete: true,
    ordersComplete: true,
    transactions: [
      {
        id: "deposit-1",
        type: "DEPOSIT",
        amount: 200,
        currency: "EUR",
        convertedAmount: 200,
        baseCurrency: "EUR",
        dateTime: "2026-01-01T09:00:00.000Z"
      },
      {
        id: "fee-stamp-dup",
        type: "FEE",
        amount: -0.36,
        currency: "EUR",
        dateTime: "2026-01-02T10:00:00.000Z"
      },
      {
        id: "fx-out",
        type: "WITHDRAW",
        amount: -10,
        currency: "EUR",
        dateTime: "2026-01-03T10:00:00.000Z"
      },
      {
        id: "fx-in",
        type: "DEPOSIT",
        amount: 11.5,
        currency: "USD",
        dateTime: "2026-01-03T10:00:00.000Z"
      },
      {
        id: "fx-conv-fee",
        type: "FEE",
        amount: -0.11,
        currency: "EUR",
        dateTime: "2026-01-03T10:00:00.000Z"
      }
    ],
    orders: [
      {
        id: "buy-1",
        hasFill: true,
        fillEventType: "TRADE",
        side: "BUY",
        ticker: "LGEN_L_EQ",
        fillCost: -100.36,
        currency: "EUR",
        realizedProfitLoss: 0,
        realizedCurrency: "EUR",
        taxes: [
          { name: "STAMP_DUTY", quantity: 0.36, currency: "EUR", chargedAt: "2026-01-02T10:00:00.000Z" },
          { name: "FRENCH_TRANSACTION_TAX", quantity: 0.10, currency: "EUR", chargedAt: "2026-01-02T10:00:05.000Z" }
        ],
        fillOccurredAt: "2026-01-02T10:00:00.000Z"
      },
      {
        id: "sell-1",
        hasFill: true,
        fillEventType: "TRADE",
        side: "SELL",
        ticker: "ABR_US_EQ",
        fillCost: 28.86,
        currency: "EUR",
        realizedProfitLoss: -70.15,
        realizedCurrency: "EUR",
        taxes: [
          { name: "CURRENCY_CONVERSION_FEE", quantity: 0.89, currency: "EUR", chargedAt: "2026-01-04T10:00:00.000Z" }
        ],
        fillOccurredAt: "2026-01-04T10:00:00.000Z"
      }
    ],
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 200),
      snapshot("2026-01-05T00:00:00.000Z", 128.50)
    ],
    computeXirr: () => null
  });

  const realizedTotal = result.ledger.entries
    .filter((entry) => entry.kind === "trade_execution")
    .reduce((sum, entry) => sum + (entry.realizedPnlAccountAmount ?? 0), 0);

  // Result remains gross of taxes (-70.15); executionCosts carries -1.35 separately.
  assert.equal(Number(realizedTotal.toFixed(2)), -70.15);
  assert.equal(result.reconciledFeeCount, 2);
  assert.equal(result.unreconciledFeeCount, 0);
  assert.equal(result.executionCosts.status, "complete");
  assert.equal(result.executionCosts.executionTaxAccountAmount, -1.35);
  assert.equal(result.executionCosts.deduplicatedFeeRowCount, 1);
  assert.equal(result.executionCosts.fxConversionFeeAccountAmount, -0.11);
  assert.equal(result.executionCosts.reconciledFxFeeCount, 1);
  assert.deepEqual(result.executionCosts.executionTaxByName, {
    STAMP_DUTY: -0.36,
    FRENCH_TRANSACTION_TAX: -0.10,
    CURRENCY_CONVERSION_FEE: -0.89
  });
  // cash_pnl (-71.50) === Result (-70.15) + executionCosts (-1.35)
  assert.equal(Number((realizedTotal + result.executionCosts.executionTaxAccountAmount).toFixed(2)), -71.50);
});
