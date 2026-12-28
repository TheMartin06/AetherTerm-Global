import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadXirrApi() {
  const source = fs.readFileSync(new URL("./xirr.js", import.meta.url), "utf8");
  const window = {};
  vm.runInNewContext(source, { window, Date, Math, Number, Array });
  return window.AetherTermXirr;
}

function loadXirr() {
  return loadXirrApi().computeMoneyWeightedXirr;
}

function loadXirrEvaluator() {
  return loadXirrApi().evaluateMoneyWeightedXirr;
}

test("computes a conventional annualized return from dated external cash flows", () => {
  const compute = loadXirr();
  const result = compute(
    [{ amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }],
    110,
    "2026-01-01T00:00:00.000Z"
  );
  const expected = (Math.pow(1.1, 365.25 / 365) - 1) * 100;
  assert.ok(Number.isFinite(result));
  assert.ok(Math.abs(result - expected) < 0.01);
});

test("rejects a non-zero cash flow with no usable date instead of silently omitting it", () => {
  const compute = loadXirr();
  const result = compute([
    { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: -50, dateTime: "" }
  ], 160, "2026-01-01T00:00:00.000Z");
  assert.equal(result, null);
});

test("rejects missing, blank, boolean and non-finite flow amounts", () => {
  const compute = loadXirr();
  for (const flow of [
    { dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: null, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: " ", dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: true, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: "NaN", dateTime: "2025-01-01T00:00:00.000Z" }
  ]) {
    assert.equal(compute([flow], 110, "2026-01-01T00:00:00.000Z"), null);
  }
});

test("rejects external cash flows occurring after the terminal valuation date", () => {
  const compute = loadXirr();
  const result = compute(
    [{ amount: -100, dateTime: "2026-01-02T00:00:00.000Z" }],
    110,
    "2026-01-01T00:00:00.000Z"
  );
  assert.equal(result, null);
});

test("does not choose an arbitrary root when cash flows admit multiple sign changes", () => {
  const compute = loadXirr();
  const result = compute([
    { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: 230, dateTime: "2026-01-01T00:00:00.000Z" },
    { amount: -132, dateTime: "2027-01-01T00:00:00.000Z" }
  ], 1, "2027-01-01T00:00:00.000Z");
  assert.equal(result, null);
});

test("accepts a unique XIRR exactly at the lower supported rate boundary", () => {
  const compute = loadXirr();
  const result = compute(
    [{ amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }],
    20,
    "2026-01-01T06:00:00.000Z"
  );

  assert.equal(result, -80);
});

test("accepts a unique XIRR exactly at the upper supported rate boundary", () => {
  const compute = loadXirr();
  const result = compute(
    [{ amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }],
    300,
    "2026-01-01T06:00:00.000Z"
  );

  assert.equal(result, 200);
});

test("rejects non-positive or malformed terminal values and dates", () => {
  const compute = loadXirr();
  const flows = [{ amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }];
  assert.equal(compute(flows, 0, "2026-01-01T00:00:00.000Z"), null);
  assert.equal(compute(flows, null, "2026-01-01T00:00:00.000Z"), null);
  assert.equal(compute(flows, 110, "not-a-date"), null);
  assert.equal(compute([], 110, "2026-01-01T00:00:00.000Z"), null);
});


test("explains multiple cash-flow sign changes instead of returning an opaque null", () => {
  const evaluate = loadXirrEvaluator();
  const result = evaluate([
    { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: 230, dateTime: "2026-01-01T00:00:00.000Z" },
    { amount: -132, dateTime: "2027-01-01T00:00:00.000Z" }
  ], 1, "2027-01-01T00:00:00.000Z");

  assert.equal(result.value, null);
  assert.equal(result.reason, "multiple_cash_flow_sign_changes");
  assert.equal(result.diagnostics.flowCount, 3);
  assert.equal(result.diagnostics.signChanges, 3);
  assert.equal(result.diagnostics.candidateRootCount, 0);
});

test("distinguishes a series with no sign change from a series with multiple sign changes", () => {
  const evaluate = loadXirrEvaluator();
  const result = evaluate([
    { amount: 100, dateTime: "2025-01-01T00:00:00.000Z" }
  ], 110, "2026-01-01T00:00:00.000Z");

  assert.equal(result.value, null);
  assert.equal(result.reason, "no_cash_flow_sign_change");
  assert.equal(result.diagnostics.signChanges, 0);
});

test("reports when a valid solution lies outside the supported annualized rate range", () => {
  const evaluate = loadXirrEvaluator();
  const result = evaluate([
    { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }
  ], 0.1, "2026-01-01T00:00:00.000Z");

  assert.equal(result.value, null);
  assert.equal(result.reason, "no_root_in_supported_range");
  assert.equal(result.diagnostics.candidateRootCount, 0);
  assert.equal(result.diagnostics.minRate, -0.8);
  assert.equal(result.diagnostics.maxRate, 2);
});

test("reports an insufficient time span separately from an absent or ambiguous root", () => {
  const evaluate = loadXirrEvaluator();
  const result = evaluate([
    { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }
  ], 110, "2025-01-01T01:00:00.000Z");

  assert.equal(result.value, null);
  assert.equal(result.reason, "insufficient_time_span");
  assert.ok(result.diagnostics.maxYears <= 0.002);
});
