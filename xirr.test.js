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
  assert.equal(result.diagnostics.signChanges, 2);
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
  assert.equal(result.diagnostics.minRate, -0.99);
  assert.equal(result.diagnostics.maxRate, 10);
  assert.equal(result.diagnostics.criterionUsed, "descartes_laguerre");
  assert.ok(result.diagnostics.certifiedRate < -99);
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

// ---------------------------------------------------------------------------
// Phase B — Certified global-uniqueness XIRR suite (X-01 .. X-20)
// ---------------------------------------------------------------------------

const YEAR_MS = 365.25 * 24 * 3600 * 1000;
const BASE_MS = Date.parse("2025-01-01T00:00:00.000Z");

function isoAtYears(years) {
  return new Date(Math.round(BASE_MS + years * YEAR_MS)).toISOString();
}

function buildAnonymized194FlowSchedule() {
  // Deterministic synthetic/anonymized 194-flow schedule over ~1.9728 years
  // with 69 individual sign changes, net capital 1546.24, min(S) = -1546.24,
  // max(S_{0..193}) = -10.00 < 0 (Strong Terminal Norstrom).
  const flows = [];
  const totalDays = 720.5;
  const startMs = Date.parse("2025-01-07T10:19:22.000Z");
  const addFlow = (idx, amount) => {
    // Irregular non-uniform spacing within [0, 720.1] days
    const dayOffset = (idx / 194) * (totalDays - 0.4) + ((idx * 17) % 7) * 0.01;
    const ms = Math.round(startMs + dayOffset * 24 * 3600 * 1000);
    flows.push({ amount, dateTime: new Date(ms).toISOString(), ms });
  };

  // Start with initial deposit -10.00 so max(S) starts at -10.00, then deposit
  // a buffer before alternating 34 withdrawal/deposit pairs (69 sign changes
  // including terminal value).
  addFlow(0, -10.0);
  addFlow(1, -120.0);
  let netDeposited = 130.0;
  let idx = 2;

  // 34 alternating pairs: withdrawal (+10) followed by deposit (-20)
  // Sign sequence: - , - , (+, -)*34 , (-) ... , (+) terminal
  // Individual sign changes across the 195 grouped entries:
  // (- to +) x 34 + (+ to -) x 34 + (- to + terminal) x 1 = 69 exact!
  for (let p = 0; p < 34; p++) {
    addFlow(idx++, 10.0);
    netDeposited -= 10.0;
    addFlow(idx++, -20.0);
    netDeposited += 20.0;
  }

  // Remaining 124 deposits summing to exact 1546.24 - netDeposited (= 1076.24)
  const remainingCount = 194 - idx;
  const remainingCapital = Number((1546.24 - netDeposited).toFixed(2));
  const perDeposit = Math.floor((remainingCapital / remainingCount) * 100) / 100;
  let assigned = 0;
  for (let k = 0; k < remainingCount - 1; k++) {
    addFlow(idx++, -perDeposit);
    assigned = Number((assigned + perDeposit).toFixed(2));
  }
  const lastDeposit = Number((remainingCapital - assigned).toFixed(2));
  addFlow(idx++, -lastDeposit);

  // Sort strictly ascending and ensure distinct ms
  flows.sort((a, b) => a.ms - b.ms);
  for (let i = 1; i < flows.length; i++) {
    if (flows[i].ms <= flows[i - 1].ms) {
      flows[i].ms = flows[i - 1].ms + 1000;
      flows[i].dateTime = new Date(flows[i].ms).toISOString();
    }
  }

  const endMs = Math.round(startMs + totalDays * 24 * 3600 * 1000);
  const terminalDate = new Date(endMs).toISOString();
  return {
    flows: flows.map(({ amount, dateTime }) => ({ amount, dateTime })),
    terminalDate,
    endMs,
    startMs: flows[0].ms
  };
}

function exactTerminalForRate(flows, terminalDate, targetRate) {
  const endMs = Date.parse(terminalDate);
  const t0 = Math.min(...flows.map((f) => Date.parse(f.dateTime)));
  const T = (endMs - t0) / YEAR_MS;
  let vt = 0;
  for (const f of flows) {
    const tk = (Date.parse(f.dateTime) - t0) / YEAR_MS;
    vt -= f.amount * Math.pow(1 + targetRate, T - tk);
  }
  return vt;
}

test("X-01 / X-15: accepts exact boundaries at -99%, -80%, +200% and +1000% with C1 certificate", () => {
  const evaluate = loadXirrEvaluator();
  const cases = [
    { vt: 1, expected: -99 },
    { vt: 20, expected: -80 },
    { vt: 300, expected: 200 },
    { vt: 1100, expected: 1000 }
  ];
  for (const { vt, expected } of cases) {
    const res = evaluate(
      [{ amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }],
      vt,
      "2026-01-01T06:00:00.000Z"
    );
    assert.equal(res.reason, null);
    assert.equal(res.value, expected);
    assert.equal(res.diagnostics.criterionUsed, "descartes_laguerre");
    assert.equal(res.diagnostics.candidateRootCount, 1);
  }
});

test("X-02 (T-01): solves anonymized 194-flow schedule with 69 sign changes via C3 Strong Terminal Norstrom", () => {
  const evaluate = loadXirrEvaluator();
  const { flows, terminalDate } = buildAnonymized194FlowSchedule();
  assert.equal(flows.length, 194);

  // Profit scenario with exact analytical target +20.16%
  const vtProfit = exactTerminalForRate(flows, terminalDate, 0.2016);
  const resProfit = evaluate(flows, vtProfit, terminalDate);
  assert.equal(resProfit.reason, null);
  assert.equal(resProfit.diagnostics.signChanges, 69);
  assert.equal(resProfit.diagnostics.cumulativeSignChanges, 1);
  assert.equal(resProfit.diagnostics.criterionUsed, "norstrom_strong_terminal");
  assert.ok(resProfit.diagnostics.iterations <= 15);
  assert.ok(Math.abs(resProfit.value - 20.16) < 1e-6);

  // Break-even scenario (V_T = net capital 1546.24)
  const resBreakEven = evaluate(flows, 1546.24, terminalDate);
  assert.equal(resBreakEven.reason, null);
  assert.equal(resBreakEven.value, 0);
  assert.equal(resBreakEven.diagnostics.criterionUsed, "break_even_monotone");

  // Moderate loss scenario (V_T = 1200.00) — certified globally unique
  const resLoss = evaluate(flows, 1200.0, terminalDate);
  assert.equal(resLoss.reason, null);
  assert.ok(resLoss.value < 0 && resLoss.value > -99);
  assert.ok(
    resLoss.diagnostics.criterionUsed === "norstrom_reverse_nonpos_prefix" ||
    resLoss.diagnostics.criterionUsed === "pure_investment_balance_certificate"
  );

  // Extreme loss scenario (V_T = 150.00) — certified by C4, out of [-99%, +1000%] policy
  const resExtreme = evaluate(flows, 150.0, terminalDate);
  assert.equal(resExtreme.value, null);
  assert.equal(resExtreme.reason, "no_root_in_supported_range");
  assert.equal(resExtreme.diagnostics.criterionUsed, "norstrom_reverse_nonpos_prefix");
  assert.ok(resExtreme.diagnostics.certifiedRate < -99);

  // Near-wipeout scenario (V_T = 10.00) — certified by C4, |x*| beyond diagnostic cap
  const resWipeout = evaluate(flows, 10.0, terminalDate);
  assert.equal(resWipeout.value, null);
  assert.equal(resWipeout.reason, "no_root_in_supported_range");
  assert.equal(resWipeout.diagnostics.criterionUsed, "norstrom_reverse_nonpos_prefix");
  assert.equal(resWipeout.diagnostics.certifiedRate, null);
});

test("X-03: solves irregular fractional dates with exact analytical root +25.000000% (C3)", () => {
  const evaluate = loadXirrEvaluator();
  const times = [0, 0.37, 0.81, 1.43, 2.15];
  const amounts = [-100, 25, -80, 30];
  const flows = amounts.map((amount, i) => ({ amount, dateTime: isoAtYears(times[i]) }));
  const terminalDate = isoAtYears(times[4]);
  const vt = exactTerminalForRate(flows, terminalDate, 0.25);

  const res = evaluate(flows, vt, terminalDate);
  assert.equal(res.reason, null);
  assert.equal(res.diagnostics.criterionUsed, "norstrom_strong_terminal");
  assert.ok(Math.abs(res.value - 25) < 1e-6);
});

test("X-04: solves C3 forward Norstrom with non-negative suffixes ([-100, +110, -5, +45] -> +32.028307%)", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 110, dateTime: isoAtYears(1) },
    { amount: -5, dateTime: isoAtYears(2) }
  ], 45, isoAtYears(3));

  assert.equal(res.reason, null);
  assert.equal(res.diagnostics.criterionUsed, "norstrom_forward_nonneg_suffix");
  assert.ok(Math.abs(res.value - 32.0283065404) < 1e-5);
});

test("X-05: returns exact 0 for irregular break-even stream via C2", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 30, dateTime: isoAtYears(0.4) },
    { amount: -50, dateTime: isoAtYears(1.1) }
  ], 120, isoAtYears(2.0));

  assert.equal(res.reason, null);
  assert.equal(res.value, 0);
  assert.equal(res.diagnostics.criterionUsed, "break_even_monotone");
  assert.equal(res.diagnostics.iterations, 0);
});

test("X-06: solves negative-return portfolio via C4 reverse Norstrom ([-100, +20, -60, +115] -> -11.390522%)", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 20, dateTime: isoAtYears(0.5) },
    { amount: -60, dateTime: isoAtYears(1.0) }
  ], 115, isoAtYears(2.0));

  assert.equal(res.reason, null);
  assert.equal(res.diagnostics.criterionUsed, "norstrom_reverse_nonpos_prefix");
  assert.ok(Math.abs(res.value - (-11.3905221353)) < 1e-5);
});

test("X-07: certifies net-loss pure-investment stream with V(R) > 1 via C5 conservative numerical certificate", () => {
  const evaluate = loadXirrEvaluator();
  // Pure-investment net-loss stream where V(c)=5, V(S)=0, V(R)=3 (fails C1-C4)
  // yet compounded investor balance stays strictly negative at r* ~ -22.1566%.
  // S = [-100, -40, -130, -115, -165, -45]; R_rev = [+120, +70, +85, -5, +55, -45].
  const times = [0, 0.4, 0.8, 1.2, 1.6, 2.0];
  const flows = [
    { amount: -100, dateTime: isoAtYears(times[0]) },
    { amount: 60, dateTime: isoAtYears(times[1]) },
    { amount: -90, dateTime: isoAtYears(times[2]) },
    { amount: 15, dateTime: isoAtYears(times[3]) },
    { amount: -50, dateTime: isoAtYears(times[4]) }
  ];
  const res = evaluate(flows, 120, isoAtYears(times[5]));
  assert.equal(res.reason, null);
  assert.equal(res.diagnostics.reverseCumulativeSignChanges, 3);
  assert.equal(res.diagnostics.criterionUsed, "pure_investment_balance_certificate");
  assert.ok(Math.abs(res.value - (-22.156612)) < 1e-4);

  // Verify C5 conservatively rejects a genuine non-pure-investment stream where a heavy
  // withdrawal during a deeper loss flips the compounded balance strictly positive:
  // [-100, +95, -90, +40, -50, +65] has r* ~ -32.1066% and B_1(r*) = +9.3493 > 0.
  const rejected = evaluate([
    { amount: -100, dateTime: isoAtYears(times[0]) },
    { amount: 95, dateTime: isoAtYears(times[1]) },
    { amount: -90, dateTime: isoAtYears(times[2]) },
    { amount: 40, dateTime: isoAtYears(times[3]) },
    { amount: -50, dateTime: isoAtYears(times[4]) }
  ], 65, isoAtYears(times[5]));
  assert.equal(rejected.value, null);
  assert.equal(rejected.reason, "multiple_cash_flow_sign_changes");
});

test("X-08 (T-02 / CE-1): rejects naive Norstrom trap (V(S)=1 yet 3 real roots: +150%, -60%, -66.67%)", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -3.0, dateTime: isoAtYears(0) },
    { amount: 9.7, dateTime: isoAtYears(1) },
    { amount: -5.9, dateTime: isoAtYears(2) }
  ], 1.0, isoAtYears(3));

  assert.equal(res.value, null);
  assert.equal(res.reason, "multiple_cash_flow_sign_changes");
  assert.equal(res.diagnostics.cumulativeSignChanges, 1);
  assert.equal(res.diagnostics.candidateRootCount, 0);
});

test("X-09 (CE-2): rejects all-negative-prefix net loss with 3 negative roots (-50%, -75%, -80%)", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -40.0, dateTime: isoAtYears(0) },
    { amount: 38.0, dateTime: isoAtYears(1) },
    { amount: -11.0, dateTime: isoAtYears(2) }
  ], 1.0, isoAtYears(3));

  assert.equal(res.value, null);
  assert.equal(res.reason, "multiple_cash_flow_sign_changes");
  assert.equal(res.diagnostics.cumulativeSignChanges, 0);
  assert.equal(res.diagnostics.reverseCumulativeSignChanges, 3);
});

test("X-10 (CE-3): rejects tangent double root at +25% (no sign change in NPV)", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: 0.64, dateTime: isoAtYears(0) },
    { amount: -1.60, dateTime: isoAtYears(1) }
  ], 1.0, isoAtYears(2));

  assert.equal(res.value, null);
  assert.equal(res.reason, "multiple_cash_flow_sign_changes");
});

test("X-11 (CE-4): rejects stream that looks unique in [-80%, +200%] (+25%) but has roots at -90% and +400%", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -1.6, dateTime: isoAtYears(0) },
    { amount: 10.16, dateTime: isoAtYears(1) },
    { amount: -11.0, dateTime: isoAtYears(2) }
  ], 1.0, isoAtYears(3));

  assert.equal(res.value, null);
  assert.equal(res.reason, "multiple_cash_flow_sign_changes");
});

test("X-13: merges simultaneous opposite flows before NPV and sign-change evaluation", () => {
  const evaluate = loadXirrEvaluator();
  const baseline = evaluate(
    [{ amount: -100, dateTime: isoAtYears(0) }],
    110,
    isoAtYears(1)
  );
  const withCancelledPair = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: -500, dateTime: isoAtYears(0.5) },
    { amount: 500, dateTime: isoAtYears(0.5) }
  ], 110, isoAtYears(1));

  assert.equal(withCancelledPair.reason, null);
  assert.equal(withCancelledPair.diagnostics.groupedFlowCount, 2);
  assert.ok(Math.abs(withCancelledPair.value - baseline.value) < 1e-10);
});

test("X-14: handles micro/macro scale, -84.151068% (5y loss), -99.9%/-99.999% (out of range) and short-horizon +350% without overflow", () => {
  const evaluate = loadXirrEvaluator();

  // X-14a: micro portfolio
  const micro = evaluate([{ amount: -0.01, dateTime: isoAtYears(0) }], 0.012, isoAtYears(1));
  assert.equal(micro.reason, null);
  assert.ok(Math.abs(micro.value - 20) < 1e-6);

  // X-14b: macro portfolio
  const macro = evaluate([{ amount: -1e8, dateTime: isoAtYears(0) }], 1.2e8, isoAtYears(1));
  assert.equal(macro.reason, null);
  assert.ok(Math.abs(macro.value - 20) < 1e-6);

  // X-14c: -100 -> +0.01 over 5 years => exact -84.15106808% (inside [-99%, +1000%])
  const loss5y = evaluate([{ amount: -100, dateTime: isoAtYears(0) }], 0.01, isoAtYears(5));
  assert.equal(loss5y.reason, null);
  assert.ok(Math.abs(loss5y.value - (-84.15106808)) < 1e-5);

  // X-14d: -100 -> +0.1 over 1 year => exact -99.9% (outside [-99%, +1000%])
  const loss1y = evaluate([{ amount: -100, dateTime: isoAtYears(0) }], 0.1, isoAtYears(1));
  assert.equal(loss1y.value, null);
  assert.equal(loss1y.reason, "no_root_in_supported_range");
  assert.ok(Math.abs(loss1y.diagnostics.certifiedRate - (-99.9)) < 1e-4);

  // X-14e: -100 -> +0.001 over 1 year => exact -99.999% (outside [-99%, +1000%])
  const lossDeep = evaluate([{ amount: -100, dateTime: isoAtYears(0) }], 0.001, isoAtYears(1));
  assert.equal(lossDeep.value, null);
  assert.equal(lossDeep.reason, "no_root_in_supported_range");
  assert.ok(Math.abs(lossDeep.diagnostics.certifiedRate - (-99.999)) < 1e-4);

  // Short-horizon +350% annualized (inside new +1000% cap)
  const shortFlows = [
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: -50, dateTime: isoAtYears(0.1) }
  ];
  const shortVt = exactTerminalForRate(shortFlows, isoAtYears(0.2), 3.5);
  const shortRes = evaluate(shortFlows, shortVt, isoAtYears(0.2));
  assert.equal(shortRes.reason, null);
  assert.ok(Math.abs(shortRes.value - 350) < 1e-5);

  // Extreme short-horizon gain (+10% in 1.1 days -> x* ~ 31.77, outside +1000%)
  const ultraShort = evaluate([{ amount: -100, dateTime: isoAtYears(0) }], 110, isoAtYears(0.003));
  assert.equal(ultraShort.value, null);
  assert.equal(ultraShort.reason, "no_root_in_supported_range");
});

test("X-16: returns exact 0 for C1 break-even stream ([-100, +100]) without entering root search", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([{ amount: -100, dateTime: isoAtYears(0) }], 100, isoAtYears(1));

  assert.equal(res.reason, null);
  assert.equal(res.value, 0);
  assert.equal(res.diagnostics.iterations, 0);
});

test("X-17: converges accurately under C1 and C4 even when H'(x) changes sign", () => {
  const evaluate = loadXirrEvaluator();

  // C1 with H'(0) = +800 > 0 and H'(ln 5) = 0: [-100, +1000, +1] -> +900.099990%
  const c1NonMono = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 1000, dateTime: isoAtYears(1) }
  ], 1, isoAtYears(2));
  assert.equal(c1NonMono.reason, null);
  assert.equal(c1NonMono.diagnostics.criterionUsed, "descartes_laguerre");
  assert.ok(Math.abs(c1NonMono.value - 900.09999) < 1e-4);

  // C4 with H'(0) = -122 < 0 and H'(-1) = +4.50 > 0: [-100, +99, -20, +20] -> -0.831002%
  const c4NonMono = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 99, dateTime: isoAtYears(1) },
    { amount: -20, dateTime: isoAtYears(2) }
  ], 20, isoAtYears(3));
  assert.equal(c4NonMono.reason, null);
  assert.equal(c4NonMono.diagnostics.criterionUsed, "norstrom_reverse_nonpos_prefix");
  assert.ok(Math.abs(c4NonMono.value - (-0.831002)) < 1e-4);
});

test("X-18: rejects 3-root borrowing/mixed polynomial from calc.test.js", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: 1, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: -3.6, dateTime: "2026-01-01T06:00:00.000Z" },
    { amount: 4.31, dateTime: "2027-01-01T12:00:00.000Z" },
    { amount: -2.716, dateTime: "2028-01-01T18:00:00.000Z" }
  ], 1, "2028-01-01T18:00:00.000Z");

  assert.equal(res.value, null);
  assert.equal(res.reason, "multiple_cash_flow_sign_changes");
});

test("X-19: rejects insufficient_time_span after cancelling an initial simultaneous zero-net pair", () => {
  const evaluate = loadXirrEvaluator();
  const res = evaluate([
    { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: 100, dateTime: "2025-01-01T00:00:00.000Z" },
    { amount: -50, dateTime: "2026-01-01T00:00:00.000Z" }
  ], 55, "2026-01-01T01:00:00.000Z");

  assert.equal(res.value, null);
  assert.equal(res.reason, "insufficient_time_span");
});

test("X-20: conservatively rejects exact zero mid-stream compounded balance under C5", () => {
  const evaluate = loadXirrEvaluator();
  // [-100, +110, -100, +110] has exact root +10%, V(S)=3, and S_hat_1(10%) === 0.
  // Because C5 is a conservative IEEE-754 numerical certificate requiring strict
  // negative margin, this boundary case is conservatively rejected (no false positives).
  const res = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 110, dateTime: isoAtYears(1) },
    { amount: -100, dateTime: isoAtYears(2) }
  ], 110, isoAtYears(3));

  assert.equal(res.value, null);
  assert.equal(res.reason, "multiple_cash_flow_sign_changes");
});

test("D-01: C5 certifies pure-investment streams when solveBracket stops early with wide unshrunk bracket (dir -1 and dir +1)", () => {
  const evaluate = loadXirrEvaluator();

  // PROBE-1 (dir = -1): exact root r* = -90% (x* = ln(0.1) = midpoint of [ln(0.01), 0]),
  // causing solveBracket to exit on iter 1 with width = 4.605. V(R) = 3 (reaches C5),
  // exact compounded balances B = [-1000, -20, -12, -0.2] < 0.
  const probe1 = evaluate([
    { amount: -1000, dateTime: isoAtYears(0) },
    { amount: 80, dateTime: isoAtYears(1) },
    { amount: -10, dateTime: isoAtYears(2) },
    { amount: 1, dateTime: isoAtYears(3) }
  ], 0.02, isoAtYears(4));
  assert.equal(probe1.reason, null);
  assert.equal(probe1.diagnostics.criterionUsed, "pure_investment_balance_certificate");
  assert.equal(probe1.diagnostics.candidateRootCount, 1);
  assert.ok(Math.abs(probe1.value - (-90)) < 1e-6);

  // Opposite-direction midpoint mirror (dir = +1): exact root r* = sqrt(11) - 1 (~+231.662479%),
  // x* = 0.5 * ln(11) = midpoint of [0, ln(11)], causing solveBracket to exit on iter 1 with
  // width = 2.398. S = [-100, +150, -50, -40, +5106.115] -> V(S) = 3 (fails C1-C4, reaches C5),
  // while compounded balances stay strictly negative: [-100, -81.66, -470.84, -1551.61].
  const posMidFactor = Math.sqrt(11);
  const posMidFlows = [
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 250, dateTime: isoAtYears(1) },
    { amount: -200, dateTime: isoAtYears(2) },
    { amount: 10, dateTime: isoAtYears(3) }
  ];
  const posMidVt = exactTerminalForRate(posMidFlows, isoAtYears(4), posMidFactor - 1);
  const probePosMid = evaluate(posMidFlows, posMidVt, isoAtYears(4));
  assert.equal(probePosMid.reason, null);
  assert.equal(probePosMid.diagnostics.criterionUsed, "pure_investment_balance_certificate");
  assert.ok(Math.abs(probePosMid.value - (posMidFactor - 1) * 100) < 1e-6);

  // Benchmark regression cases that previously failed with early residual stop & wide brackets:
  // PURE-17 (dir = +1, exact ~+22.030216%, V(S)=3, width ~0.028)
  const pure17Flows = [
    { amount: -158.0113, dateTime: isoAtYears(0) },
    { amount: 146.43, dateTime: isoAtYears(1) },
    { amount: 22.91, dateTime: isoAtYears(2) },
    { amount: 34.58, dateTime: isoAtYears(3) },
    { amount: -50.26, dateTime: isoAtYears(4) }
  ];
  const pure17Vt = exactTerminalForRate(pure17Flows, isoAtYears(5), 0.22030216);
  const resPure17 = evaluate(pure17Flows, pure17Vt, isoAtYears(5));
  assert.equal(resPure17.reason, null);
  assert.equal(resPure17.diagnostics.criterionUsed, "pure_investment_balance_certificate");
  assert.ok(Math.abs(resPure17.value - 22.030216) < 1e-5);

  // PURE-43 (dir = -1, exact ~-16.650774%, V(R)=3, width ~0.106)
  const pure43Flows = [
    { amount: -112.7444, dateTime: isoAtYears(0) },
    { amount: 76.96, dateTime: isoAtYears(1) },
    { amount: 3.47, dateTime: isoAtYears(2) },
    { amount: -185.01, dateTime: isoAtYears(3) },
    { amount: -128.37, dateTime: isoAtYears(4) }
  ];
  const pure43Vt = exactTerminalForRate(pure43Flows, isoAtYears(5), -0.16650774);
  const resPure43 = evaluate(pure43Flows, pure43Vt, isoAtYears(5));
  assert.equal(resPure43.reason, null);
  assert.equal(resPure43.diagnostics.criterionUsed, "pure_investment_balance_certificate");
  assert.ok(Math.abs(resPure43.value - (-16.650774)) < 1e-5);
});

test("D-02: enforces custom options [minRate, maxRate] across 2-flow and multi-flow routes and normalizes invalid configs", () => {
  const evaluate = loadXirrEvaluator();
  const twoFlowP20 = [{ amount: -100, dateTime: isoAtYears(0) }];
  const multiFlowP20 = [
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: -100, dateTime: isoAtYears(1) }
  ]; // V_T = 264 -> exact +20%
  const multiFlowM5 = [
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: -100, dateTime: isoAtYears(1) }
  ]; // V_T = 185.25 -> exact -5%

  // { minRate: 0.5, maxRate: 2.0 } with +20% root (below minRate): must reject in both 2-flow and multi-flow
  const r2Low = evaluate(twoFlowP20, 120, isoAtYears(1), { minRate: 0.5, maxRate: 2.0 });
  assert.equal(r2Low.value, null);
  assert.equal(r2Low.reason, "no_root_in_supported_range");
  assert.equal(r2Low.diagnostics.minRate, 0.5);
  assert.equal(r2Low.diagnostics.maxRate, 2.0);
  assert.ok(Math.abs(r2Low.diagnostics.certifiedRate - 20) < 1e-6);

  const rMultiLow = evaluate(multiFlowP20, 264, isoAtYears(2), { minRate: 0.5, maxRate: 2.0 });
  assert.equal(rMultiLow.value, null);
  assert.equal(rMultiLow.reason, "no_root_in_supported_range");
  assert.equal(rMultiLow.diagnostics.minRate, 0.5);
  assert.equal(rMultiLow.diagnostics.maxRate, 2.0);
  assert.ok(Math.abs(rMultiLow.diagnostics.certifiedRate - 20) < 1e-6);

  // { minRate: -0.9, maxRate: -0.2 } with -5% root (above maxRate): must reject in both 2-flow and multi-flow
  const r2High = evaluate(twoFlowP20, 95, isoAtYears(1), { minRate: -0.9, maxRate: -0.2 });
  assert.equal(r2High.value, null);
  assert.equal(r2High.reason, "no_root_in_supported_range");
  assert.equal(r2High.diagnostics.minRate, -0.9);
  assert.equal(r2High.diagnostics.maxRate, -0.2);

  const rMultiHigh = evaluate(multiFlowM5, 185.25, isoAtYears(2), { minRate: -0.9, maxRate: -0.2 });
  assert.equal(rMultiHigh.value, null);
  assert.equal(rMultiHigh.reason, "no_root_in_supported_range");
  assert.equal(rMultiHigh.diagnostics.minRate, -0.9);
  assert.equal(rMultiHigh.diagnostics.maxRate, -0.2);
  assert.ok(Math.abs(rMultiHigh.diagnostics.certifiedRate - (-5)) < 1e-6);

  // Disjoint half-lines: positive root with negative-only policy, negative root with positive-only policy
  const rDisjointPos = evaluate(multiFlowP20, 264, isoAtYears(2), { minRate: -0.9, maxRate: -0.5 });
  assert.equal(rDisjointPos.value, null);
  assert.equal(rDisjointPos.reason, "no_root_in_supported_range");
  assert.ok(Math.abs(rDisjointPos.diagnostics.certifiedRate - 20) < 1e-6);

  const rDisjointNeg = evaluate(multiFlowM5, 185.25, isoAtYears(2), { minRate: 0.5, maxRate: 2.0 });
  assert.equal(rDisjointNeg.value, null);
  assert.equal(rDisjointNeg.reason, "no_root_in_supported_range");
  assert.ok(Math.abs(rDisjointNeg.diagnostics.certifiedRate - (-5)) < 1e-6);

  // { minRate: 12, maxRate: 15 }: accepts +1300% in 2-flow and multi-flow, rejects +20%
  const rHigh2 = evaluate(twoFlowP20, 1400, isoAtYears(1), { minRate: 12, maxRate: 15 });
  assert.equal(rHigh2.reason, null);
  assert.ok(Math.abs(rHigh2.value - 1300) < 1e-6);

  const multiFlowP1300Vt = exactTerminalForRate(multiFlowP20, isoAtYears(2), 13.0);
  const rHighMulti = evaluate(multiFlowP20, multiFlowP1300Vt, isoAtYears(2), { minRate: 12, maxRate: 15 });
  assert.equal(rHighMulti.reason, null);
  assert.ok(Math.abs(rHighMulti.value - 1300) < 1e-6);
  assert.equal(evaluate(multiFlowP20, 264, isoAtYears(2), { minRate: 12, maxRate: 15 }).reason, "no_root_in_supported_range");

  // { minRate: -0.9, maxRate: -0.5 }: accepts -70% in 2-flow and multi-flow, rejects -5%
  const rNeg2 = evaluate(twoFlowP20, 30, isoAtYears(1), { minRate: -0.9, maxRate: -0.5 });
  assert.equal(rNeg2.reason, null);
  assert.ok(Math.abs(rNeg2.value - (-70)) < 1e-6);

  const multiFlowM70Vt = exactTerminalForRate(multiFlowM5, isoAtYears(2), -0.7);
  const rNegMulti = evaluate(multiFlowM5, multiFlowM70Vt, isoAtYears(2), { minRate: -0.9, maxRate: -0.5 });
  assert.equal(rNegMulti.reason, null);
  assert.ok(Math.abs(rNegMulti.value - (-70)) < 1e-6);

  // { minRate: 12 } without maxRate must NEVER produce an inverted range (normalizes to [-0.99, 10])
  const rNoMax = evaluate(multiFlowP20, 264, isoAtYears(2), { minRate: 12 });
  assert.ok(rNoMax.diagnostics.maxRate > rNoMax.diagnostics.minRate);
  assert.equal(rNoMax.diagnostics.minRate, -0.99);
  assert.equal(rNoMax.diagnostics.maxRate, 10);

  // Invalid bounds (NaN, Infinity, -Infinity, <= -1, non-numeric, inverted, null) normalize safely
  const invalidOptionsList = [
    { minRate: NaN, maxRate: NaN },
    { minRate: -Infinity, maxRate: Infinity },
    { minRate: -1, maxRate: 2 },
    { minRate: -2, maxRate: 2 },
    { minRate: "0.5", maxRate: "2.0" },
    { minRate: 5, maxRate: 2 },
    { minRate: 2, maxRate: 2 },
    { maxRate: -0.995 },
    null
  ];
  for (const opts of invalidOptionsList) {
    const res = evaluate(multiFlowP20, 264, isoAtYears(2), opts);
    assert.ok(res.diagnostics.maxRate > res.diagnostics.minRate);
    assert.equal(res.reason, null);
    assert.ok(Math.abs(res.value - 20) < 1e-6);
  }
});

test("D-03: 2-flow analytical fast path enforces +1000% and -99% boundaries consistently in rate space", () => {
  const evaluate = loadXirrEvaluator();
  const baseFlow = [{ amount: -100, dateTime: isoAtYears(0) }];

  // Exact +1000% and -99% at T = 1 and T = 2 must succeed with exact boundary values
  assert.equal(evaluate(baseFlow, 1100, isoAtYears(1)).value, 1000);
  assert.equal(evaluate(baseFlow, 12100, isoAtYears(2)).value, 1000);
  assert.equal(evaluate(baseFlow, 1, isoAtYears(1)).value, -99);
  assert.equal(evaluate(baseFlow, 0.01, isoAtYears(2)).value, -99);

  // PROBE-3: xExact = ln(11) + 5e-13 (~1000.00000000055%) must be rejected, never returned > 1000%
  const slightlyAboveMax = evaluate(baseFlow, 100 * 11 * Math.exp(5e-13), isoAtYears(1));
  assert.equal(slightlyAboveMax.value, null);
  assert.equal(slightlyAboveMax.reason, "no_root_in_supported_range");

  // Slightly below -99% (r = -0.9900000001) must be rejected, never returned < -99%
  const slightlyBelowMin = evaluate(baseFlow, 100 * (1 - 0.9900000001), isoAtYears(1));
  assert.equal(slightlyBelowMin.value, null);
  assert.equal(slightlyBelowMin.reason, "no_root_in_supported_range");
});

test("D-04: break-even cumulativeSignChanges ignores sub-zeroEps floating-point residuals without hiding real sign changes", () => {
  const evaluate = loadXirrEvaluator();

  // 194-flow anonymized schedule at exact break-even (V_T = 1546.24):
  const { flows, terminalDate } = buildAnonymized194FlowSchedule();
  const be194 = evaluate(flows, 1546.24, terminalDate);
  assert.equal(be194.reason, null);
  assert.equal(be194.value, 0);
  assert.equal(be194.diagnostics.criterionUsed, "break_even_monotone");
  assert.equal(be194.diagnostics.cumulativeSignChanges, 0);
  assert.equal(be194.diagnostics.reverseCumulativeSignChanges, 0);

  // Explicit float-residual break-even where IEEE-754 sum leaves +1e-13 noise at S[n]
  const beNoise = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: 0.1, dateTime: isoAtYears(0.5) },
    { amount: 0.2, dateTime: isoAtYears(1.0) }
  ], 99.7 + 1e-13, isoAtYears(2.0));
  assert.equal(beNoise.reason, null);
  assert.equal(beNoise.value, 0);
  assert.equal(beNoise.diagnostics.criterionUsed, "break_even_monotone");
  assert.equal(beNoise.diagnostics.cumulativeSignChanges, 0);

  // Real small positive gain (+0.01 >> zeroEps) must still count cumulativeSignChanges === 1
  const smallRealGain = evaluate([
    { amount: -100, dateTime: isoAtYears(0) },
    { amount: -50, dateTime: isoAtYears(0.5) }
  ], 150.01, isoAtYears(1.0));
  assert.equal(smallRealGain.reason, null);
  assert.equal(smallRealGain.diagnostics.cumulativeSignChanges, 1);
  assert.ok(smallRealGain.value > 0);
});
