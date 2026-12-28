import test from "node:test";
import assert from "node:assert/strict";
import { buildModifiedDietzSeries, computeModifiedDietz } from "./lib/modified-dietz.js";

function snapshot(capturedAt, total, overrides = {}) {
  return {
    capturedAt,
    total,
    currency: "EUR",
    dataStatus: "complete",
    ...overrides
  };
}

function calculate(options) {
  return computeModifiedDietz({ historyComplete: true, ...options });
}


test("computes Modified Dietz with a midpoint contribution using portfolio-flow signs", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-01-31T00:00:00.000Z", 1200),
    externalFlows: [{
      portfolioCashFlow: 100,
      accountCurrency: "EUR",
      occurredAt: "2026-01-16T00:00:00.000Z"
    }]
  });

  assert.equal(result.ok, true);
  assert.equal(result.method, "modified_dietz");
  assert.equal(result.currency, "EUR");
  assert.equal(result.netExternalFlows, 100);
  assert.equal(result.weightedExternalFlows, 50);
  assert.equal(result.numerator, 100);
  assert.equal(result.denominator, 1050);
  assert.ok(Math.abs(result.returnPct - (100 / 1050 * 100)) < 1e-10);
});

test("handles a midpoint withdrawal as a negative portfolio cash flow", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-03-03T00:00:00.000Z", 800),
    externalFlows: [{
      amount: -100,
      currency: "EUR",
      occurredAt: "2026-02-16T00:00:00.000Z"
    }]
  });

  assert.equal(result.ok, true);
  assert.equal(result.netExternalFlows, -100);
  assert.equal(result.weightedExternalFlows, -50);
  assert.equal(result.numerator, -100);
  assert.equal(result.denominator, 950);
  assert.ok(result.returnPct < 0);
});

test("weights a contribution at the start fully and a flow at the end at zero", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-04-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-05-01T00:00:00.000Z", 1200),
    externalFlows: [
      { amount: 100, currency: "EUR", occurredAt: "2026-04-01T00:00:00.000Z" },
      { amount: 50, currency: "EUR", occurredAt: "2026-05-01T00:00:00.000Z" }
    ]
  });

  assert.equal(result.ok, true);
  assert.equal(result.netExternalFlows, 150);
  assert.equal(result.weightedExternalFlows, 100);
  assert.equal(result.flows[0].weight, 1);
  assert.equal(result.flows[1].weight, 0);
});

test("does not compute a return across incomplete snapshots", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1000, { dataStatus: "partial" }),
    endSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1200),
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "incomplete_snapshot");
  assert.equal(result.returnPct, null);
});

test("does not compare snapshots with different or invalid base currencies", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1000, { currency: "EUR" }),
    endSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1200, { currency: "USD" }),
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "currency_mismatch");
});

test("does not use a partial or truncated external transaction history", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1200),
    externalFlows: [],
    historyComplete: false
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "incomplete_external_flow_history");
});

test("rejects an unconverted ledger event without silently dropping it", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1200),
    externalFlows: [{
      portfolioCashFlow: null,
      accountCurrency: null,
      originalAmount: 100,
      originalCurrency: "USD",
      amount: 100,
      currency: "USD",
      occurredAt: "2026-01-15T00:00:00.000Z"
    }]
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "unavailable_external_flow_amount");
});

test("rejects external flows with missing dates, bad amounts or mismatched currencies", () => {
  const start = snapshot("2026-01-01T00:00:00.000Z", 1000);
  const end = snapshot("2026-02-01T00:00:00.000Z", 1200);

  const missingDate = calculate({
    startSnapshot: start,
    endSnapshot: end,
    externalFlows: [{ amount: 100, currency: "EUR", occurredAt: null }]
  });
  assert.equal(missingDate.reason, "unavailable_external_flow_date");

  const badAmount = calculate({
    startSnapshot: start,
    endSnapshot: end,
    externalFlows: [{ amount: " ", currency: "EUR", occurredAt: "2026-01-15T00:00:00Z" }]
  });
  assert.equal(badAmount.reason, "unavailable_external_flow_amount");

  const wrongCurrency = calculate({
    startSnapshot: start,
    endSnapshot: end,
    externalFlows: [{ amount: 100, currency: "USD", occurredAt: "2026-01-15T00:00:00Z" }]
  });
  assert.equal(wrongCurrency.reason, "external_flow_currency_mismatch");
});

test("rejects flows outside the valuation interval and malformed snapshot dates", () => {
  const start = snapshot("2026-01-01T00:00:00.000Z", 1000);
  const end = snapshot("2026-02-01T00:00:00.000Z", 1200);
  const outside = calculate({
    startSnapshot: start,
    endSnapshot: end,
    externalFlows: [{ amount: 100, currency: "EUR", occurredAt: "2025-12-31T23:59:59Z" }]
  });
  assert.equal(outside.reason, "external_flow_outside_period");

  const malformed = calculate({
    startSnapshot: snapshot("not-a-date", 1000),
    endSnapshot: end,
    externalFlows: []
  });
  assert.equal(malformed.reason, "invalid_period");
});

test("rejects a zero or negative Dietz denominator instead of producing an extreme return", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 0),
    endSnapshot: snapshot("2026-02-01T00:00:00.000Z", 10),
    externalFlows: [{ amount: -100, currency: "EUR", occurredAt: "2026-01-01T00:00:00.000Z" }]
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "non_positive_dietz_denominator");
  assert.equal(result.returnPct, null);
});

test("does not accept an empty or reversed valuation period", () => {
  const result = calculate({
    startSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1200),
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "invalid_period");
});

test("requires explicit confirmation that the external-flow history is complete", () => {
  const result = computeModifiedDietz({
    startSnapshot: snapshot("2026-01-01T00:00:00.000Z", 1000),
    endSnapshot: snapshot("2026-02-01T00:00:00.000Z", 1200),
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "incomplete_external_flow_history");
});


test("chains comparable period returns from adjacent complete snapshots", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    maxIntervalDays: 10,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100),
      snapshot("2026-01-21T00:00:00.000Z", 1210)
    ],
    externalFlows: []
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "complete");
  assert.equal(result.intervalCount, 2);
  assert.equal(result.comparableIntervalCount, 2);
  assert.equal(result.segments.length, 1);
  assert.ok(Math.abs(result.overallReturnPct - 21) < 1e-8);
  assert.equal(result.intervals[0].intervalDays, 10);
  assert.equal(result.intervals[1].linkedReturnPct, result.overallReturnPct);
});

test("assigns a flow on a shared snapshot boundary to the ending interval exactly once", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    maxIntervalDays: 10,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100),
      snapshot("2026-01-21T00:00:00.000Z", 1210)
    ],
    externalFlows: [{
      portfolioCashFlow: 100,
      accountCurrency: "EUR",
      occurredAt: "2026-01-11T00:00:00.000Z"
    }]
  });

  assert.equal(result.status, "complete");
  assert.equal(result.intervals[0].netExternalFlows, 100);
  assert.equal(result.intervals[1].netExternalFlows, 0);
  assert.equal(result.intervals[0].returnPct, 0);
  assert.ok(Math.abs(result.overallReturnPct - 10) < 1e-8);
});

test("breaks the linked series at incomplete snapshots instead of bridging across them", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    maxIntervalDays: 10,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100, { dataStatus: "partial" }),
      snapshot("2026-01-21T00:00:00.000Z", 1210),
      snapshot("2026-01-31T00:00:00.000Z", 1331)
    ],
    externalFlows: []
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "partial");
  assert.ok(Math.abs(result.overallReturnPct - 10) < 1e-8);
  assert.equal(result.coverageStartAt, "2026-01-21T00:00:00.000Z");
  assert.equal(result.coverageEndAt, "2026-01-31T00:00:00.000Z");
  assert.equal(result.intervals[0].ok, false);
  assert.equal(result.intervals[1].ok, false);
  assert.equal(result.intervals[2].ok, true);
  assert.equal(result.intervals[2].segmentId, 1);
  assert.equal(result.segments.length, 1);
  assert.ok(Math.abs(result.segments[0].returnPct - 10) < 1e-8);
});

test("marks only the interval containing an unconverted external flow as not comparable", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    maxIntervalDays: 10,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-11T00:00:00.000Z", 1100),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    externalFlows: [{
      portfolioCashFlow: null,
      accountCurrency: null,
      occurredAt: "2026-01-05T00:00:00.000Z",
      originalAmount: 100,
      originalCurrency: "USD"
    }]
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "partial");
  assert.equal(result.intervals[0].reason, "unavailable_external_flow_amount");
  assert.equal(result.intervals[1].ok, true);
  assert.ok(Math.abs(result.overallReturnPct - 9.090909090909083) < 1e-8);
  assert.equal(result.coverageStartAt, "2026-01-11T00:00:00.000Z");
});

test("does not construct a series when one external flow has no valid date", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    externalFlows: [{ amount: 100, currency: "EUR", occurredAt: null }]
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "unavailable_external_flow_date");
});

test("does not bridge a base-currency change and starts a fresh segment only after it", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    maxIntervalDays: 10,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000, { currency: "EUR" }),
      snapshot("2026-01-11T00:00:00.000Z", 1000, { currency: "USD" }),
      snapshot("2026-01-21T00:00:00.000Z", 1100, { currency: "USD" })
    ],
    externalFlows: []
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "partial");
  assert.equal(result.intervals[0].reason, "currency_mismatch");
  assert.equal(result.intervals[1].ok, true);
  assert.equal(result.intervals[1].currency, "USD");
  assert.ok(Math.abs(result.overallReturnPct - 10) < 1e-8);
  assert.equal(result.currency, "USD");
});

test("rejects duplicated valuation timestamps rather than selecting one arbitrarily", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-01T00:00:00.000Z", 1010)
    ],
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "duplicate_snapshot_timestamp");
});

test("requires explicit complete flow history before producing a chained series", () => {
  const result = buildModifiedDietzSeries({
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-21T00:00:00.000Z", 1200)
    ],
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "incomplete_external_flow_history");
});


test("breaks a chained return when snapshots are separated by a long gap", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-10T00:00:00.000Z", 1100),
      snapshot("2026-01-11T00:00:00.000Z", 1210)
    ],
    externalFlows: [],
    maxIntervalDays: 2
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "partial");
  assert.equal(result.intervals[0].reason, "snapshot_gap_too_large");
  assert.equal(result.intervals[0].maxIntervalDays, 2);
  assert.equal(result.intervals[1].ok, true);
  assert.equal(result.segments.length, 1);
  assert.ok(Math.abs(result.overallReturnPct - 10) < 1e-8);
  assert.equal(result.coverageStartAt, "2026-01-10T00:00:00.000Z");
});


test("rejects a return series when an external flow occurs after the final snapshot", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    externalFlows: [{
      portfolioCashFlow: 100,
      accountCurrency: "EUR",
      occurredAt: "2026-01-03T00:00:00.000Z"
    }]
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "external_flow_after_last_snapshot");
  assert.deepEqual(result.intervals, []);
});


test("requires explicit snapshot pagination completeness for a chained series", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshots: [
      snapshot("2026-01-01T00:00:00.000Z", 1000),
      snapshot("2026-01-02T00:00:00.000Z", 1100)
    ],
    externalFlows: []
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "incomplete_snapshot_history");
});


test("rejects a selected period whose first snapshot begins long after its requested opening", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    requiredWindowStartAt: "2026-09-24T00:00:00.000Z",
    maxOpeningSnapshotLagMs: 3 * 60 * 60 * 1000,
    snapshots: [
      snapshot("2026-12-21T14:37:00.000Z", 1738.79),
      snapshot("2026-12-23T14:28:00.000Z", 1772.37)
    ],
    externalFlows: []
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "partial");
  assert.equal(result.reason, "snapshot_period_coverage_incomplete");
  assert.equal(result.intervals.length, 1);
  assert.equal(result.openingLagMs > 80 * 24 * 60 * 60 * 1000, true);
  assert.ok(Number.isFinite(result.overallReturnPct));
  assert.equal(result.coverageStartAt, "2026-12-21T14:37:00.000Z");
  assert.equal(result.coverageEndAt, "2026-12-23T14:28:00.000Z");
});

test("accepts a period opening snapshot inside the configured capture tolerance", () => {
  const result = buildModifiedDietzSeries({
    historyComplete: true,
    snapshotHistoryComplete: true,
    requiredWindowStartAt: "2026-01-01T00:00:00.000Z",
    maxOpeningSnapshotLagMs: 3 * 60 * 60 * 1000,
    snapshots: [
      snapshot("2026-01-01T01:30:00.000Z", 1000),
      snapshot("2026-01-02T01:30:00.000Z", 1100)
    ],
    externalFlows: []
  });

  assert.equal(result.status, "complete");
  assert.equal(result.intervalCount, 1);
});
