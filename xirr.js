(function exposeAetherTermXirr(global) {
  "use strict";

  const DAYS_PER_YEAR = 365.25;
  const MS_PER_YEAR = DAYS_PER_YEAR * 24 * 3600 * 1000;
  const MIN_TIME_SPAN_YEARS = 0.002;
  const DEFAULT_MIN_RATE = -0.99;
  const DEFAULT_MAX_RATE = 10.0;
  const UNIT_ROUNDOFF = Number.EPSILON * 0.5; // 2^-53
  const C5_SAFETY_FACTOR = 1000;
  const MAX_SOLVER_ITERATIONS = 100;

  function neumaierAdd(state, value) {
    const t = state.sum + value;
    if (Math.abs(state.sum) >= Math.abs(value)) {
      state.comp += (state.sum - t) + value;
    } else {
      state.comp += (value - t) + state.sum;
    }
    state.sum = t;
  }

  function neumaierTotal(state) {
    return state.sum + state.comp;
  }

  function countStrictSignChanges(values, zeroTolerance = 0) {
    let previousSign = 0;
    let changes = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (Math.abs(v) <= zeroTolerance) continue;
      const sign = v > 0 ? 1 : -1;
      if (previousSign !== 0 && sign !== previousSign) {
        changes += 1;
      }
      previousSign = sign;
    }
    return changes;
  }

  /**
   * Normalizes optional reportable rate bounds [minRate, maxRate].
   * Each bound must be a finite number strictly greater than -1; invalid
   * individual values fall back to their default (-0.99 or 10.0). If the
   * resulting pair fails the strict invariant maxRate > minRate (e.g.,
   * { minRate: 12 } without maxRate, { maxRate: -0.995 } without minRate, or
   * inverted bounds), the entire range falls back to [-0.99, 10.0].
   */
  function resolveRateRange(options) {
    const opts = options && typeof options === "object" ? options : null;
    const rawMin = opts ? opts.minRate : undefined;
    const rawMax = opts ? opts.maxRate : undefined;
    const minValid = typeof rawMin === "number" && Number.isFinite(rawMin) && rawMin > -1;
    const maxValid = typeof rawMax === "number" && Number.isFinite(rawMax) && rawMax > -1;
    let minRate = minValid ? rawMin : DEFAULT_MIN_RATE;
    let maxRate = maxValid ? rawMax : DEFAULT_MAX_RATE;
    if (!(maxRate > minRate)) {
      minRate = DEFAULT_MIN_RATE;
      maxRate = DEFAULT_MAX_RATE;
    }
    return { minRate, maxRate };
  }

  /**
   * Evaluates money-weighted XIRR with explicit global-uniqueness certification
   * over the full economic domain r in (-1, +infinity):
   *
   * - C1 (descartes_laguerre), C2 (break_even_monotone),
   *   C3 (norstrom_strong_terminal / norstrom_forward_nonneg_suffix) and
   *   C4 (norstrom_reverse_nonpos_prefix) are mathematical global-uniqueness
   *   certificates valid for arbitrary irregular timestamps 0 = t_0 < ... < t_n.
   * - C5 (pure_investment_balance_certificate) is a CONSERVATIVE NUMERICAL
   *   CERTIFICATE in IEEE-754 binary64 (Higham forward-error margin, 1000x
   *   safety factor). ECMAScript does not expose directed rounding modes, so C5
   *   is intentionally conservative and is never claimed to be a formal
   *   directed-rounding interval-arithmetic proof.
   *
   * Global uniqueness (-1, +infinity), numerical bracketing, and the reportable
   * policy range [minRate, maxRate] are handled as strictly separate stages.
   */
  function evaluateMoneyWeightedXirr(cashFlows, terminalValue, terminalDate = new Date(), options = {}) {
    const inputs = Array.isArray(cashFlows) ? cashFlows : [];
    const { minRate, maxRate } = resolveRateRange(options);

    const baseDiagnostics = {
      flowCount: 0,
      groupedFlowCount: 0,
      signChanges: null,
      cumulativeSignChanges: null,
      reverseCumulativeSignChanges: null,
      candidateRootCount: 0,
      criterionUsed: null,
      certifiedRate: null,
      iterations: 0,
      minRate,
      maxRate
    };
    const fail = (reason, extra = {}) => ({
      value: null,
      reason,
      diagnostics: { ...baseDiagnostics, ...extra }
    });

    if (inputs.length === 0) return fail("no_cash_flows");

    const flows = [];
    for (const [index, cf] of inputs.entries()) {
      const rawAmount = cf?.amount;
      if (rawAmount === null || rawAmount === undefined ||
          (typeof rawAmount !== "number" && typeof rawAmount !== "string") ||
          (typeof rawAmount === "string" && rawAmount.trim() === "")) {
        return fail("invalid_cash_flow_amount", { invalidFlowIndex: index, flowCount: flows.length });
      }
      const amount = Number(rawAmount);
      if (!Number.isFinite(amount)) {
        return fail("invalid_cash_flow_amount", { invalidFlowIndex: index, flowCount: flows.length });
      }
      if (amount === 0) continue;

      const rawDate = cf?.dateTime;
      if (typeof rawDate !== "string" || !rawDate.trim()) {
        return fail("invalid_cash_flow_date", { invalidFlowIndex: index, flowCount: flows.length + 1 });
      }
      const milliseconds = Date.parse(rawDate);
      if (!Number.isFinite(milliseconds)) {
        return fail("invalid_cash_flow_date", { invalidFlowIndex: index, flowCount: flows.length + 1 });
      }
      flows.push({ amount, ms: milliseconds });
    }
    if (!flows.length) return fail("no_nonzero_cash_flows");

    const terminalAmount = terminalValue !== null && terminalValue !== undefined &&
      (typeof terminalValue === "number" || typeof terminalValue === "string") &&
      !(typeof terminalValue === "string" && terminalValue.trim() === "")
      ? Number(terminalValue)
      : NaN;
    if (!Number.isFinite(terminalAmount) || terminalAmount <= 0) {
      return fail("invalid_terminal_value", { flowCount: flows.length });
    }

    const endDateValue = terminalDate instanceof Date ? terminalDate.getTime() :
      (typeof terminalDate === "string" && terminalDate.trim() ? Date.parse(terminalDate) : NaN);
    const endMs = Number.isFinite(endDateValue) ? endDateValue : NaN;
    if (!Number.isFinite(endMs)) {
      return fail("invalid_terminal_date", { flowCount: flows.length });
    }
    if (flows.some((flow) => flow.ms > endMs)) {
      return fail("cash_flow_after_terminal_date", { flowCount: flows.length });
    }

    // Merge all flows sharing the exact same millisecond timestamp (including
    // terminal valuation) using Neumaier compensated summation before ANY
    // sign-change, span, certificate, or NPV evaluation.
    const allOrdered = [...flows, { amount: terminalAmount, ms: endMs }]
      .sort((a, b) => a.ms - b.ms);
    const mergedRaw = [];
    for (let i = 0; i < allOrdered.length; i++) {
      const item = allOrdered[i];
      const last = mergedRaw[mergedRaw.length - 1];
      if (last && last.ms === item.ms) {
        neumaierAdd(last.acc, item.amount);
      } else {
        const acc = { sum: item.amount, comp: 0 };
        mergedRaw.push({ ms: item.ms, acc });
      }
    }

    let maxAbsAmount = 0;
    const mergedGroups = mergedRaw.map((group) => {
      const amount = neumaierTotal(group.acc);
      const absVal = Math.abs(amount);
      if (absVal > maxAbsAmount) maxAbsAmount = absVal;
      return { ms: group.ms, amount };
    });

    const zeroEps = Math.max(1e-12, maxAbsAmount * 1e-12);
    const nonZeroGroups = mergedGroups.filter((group) => Math.abs(group.amount) > zeroEps);
    if (nonZeroGroups.length < 2) {
      return fail("no_nonzero_cash_flows", {
        flowCount: flows.length,
        groupedFlowCount: nonZeroGroups.length
      });
    }

    const t0 = nonZeroGroups[0].ms;
    const dated = nonZeroGroups.map((group) => ({
      amount: group.amount,
      years: Math.max(0, (group.ms - t0) / MS_PER_YEAR)
    }));
    const n = dated.length - 1;
    const T = dated[n].years;
    if (!Number.isFinite(T) || T <= MIN_TIME_SPAN_YEARS) {
      return fail("insufficient_time_span", {
        flowCount: flows.length,
        groupedFlowCount: dated.length,
        maxYears: T
      });
    }

    // Exact compensated prefix sums S_k and suffix sums R_k.
    const S = new Array(dated.length);
    const prefixAcc = { sum: 0, comp: 0 };
    for (let k = 0; k <= n; k++) {
      neumaierAdd(prefixAcc, dated[k].amount);
      S[k] = neumaierTotal(prefixAcc);
    }

    const R = new Array(dated.length);
    const suffixAcc = { sum: 0, comp: 0 };
    for (let k = n; k >= 0; k--) {
      neumaierAdd(suffixAcc, dated[k].amount);
      R[k] = neumaierTotal(suffixAcc);
    }

    const Rrev = new Array(dated.length);
    for (let k = 0; k <= n; k++) {
      Rrev[k] = R[n - k];
    }

    const signChanges = countStrictSignChanges(dated.map((item) => item.amount));
    const cumulativeSignChanges = countStrictSignChanges(S, zeroEps);
    const reverseCumulativeSignChanges = countStrictSignChanges(Rrev, zeroEps);
    const Sn = S[n];
    const c0 = dated[0].amount;
    const cn = dated[n].amount;

    const diagnostics = {
      flowCount: flows.length,
      groupedFlowCount: dated.length,
      signChanges,
      cumulativeSignChanges,
      reverseCumulativeSignChanges,
      candidateRootCount: 0,
      criterionUsed: null,
      certifiedRate: null,
      iterations: 0,
      minRate,
      maxRate,
      maxYears: T
    };

    if (signChanges === 0) return fail("no_cash_flow_sign_change", diagnostics);

    // Strict sign checks (R-05): never relax <= 0 or >= 0 toward the unsafe sign.
    let allPrefixNonPos = S[0] < 0;
    let allPrefixNonNeg = S[0] > 0;
    for (let k = 0; k < n; k++) {
      if (S[k] > 0) allPrefixNonPos = false;
      if (S[k] < 0) allPrefixNonNeg = false;
    }
    let allSuffixNonNeg = true;
    let allSuffixNonPos = true;
    for (let k = 1; k <= n; k++) {
      if (R[k] < 0) allSuffixNonNeg = false;
      if (R[k] > 0) allSuffixNonPos = false;
    }

    // Check exact single-partition hypotheses for C3 / C3' / C4 / C4'.
    function hasSingleNegativeToPositivePrefixPartition() {
      let firstPos = -1;
      for (let k = 0; k <= n; k++) {
        if (S[k] > 0) { firstPos = k; break; }
      }
      if (firstPos < 1) return false;
      for (let k = 0; k < firstPos; k++) {
        if (S[k] > 0) return false;
      }
      for (let k = firstPos; k <= n; k++) {
        if (S[k] < 0) return false;
      }
      return true;
    }

    function hasSinglePositiveToNegativePrefixPartition() {
      let firstNeg = -1;
      for (let k = 0; k <= n; k++) {
        if (S[k] < 0) { firstNeg = k; break; }
      }
      if (firstNeg < 1) return false;
      for (let k = 0; k < firstNeg; k++) {
        if (S[k] < 0) return false;
      }
      for (let k = firstNeg; k <= n; k++) {
        if (S[k] > 0) return false;
      }
      return true;
    }

    function hasSinglePositiveToNegativeSuffixPartition() {
      let highestNeg = -1;
      for (let k = n; k >= 0; k--) {
        if (R[k] < 0) { highestNeg = k; break; }
      }
      if (highestNeg < 0 || highestNeg >= n) return false;
      for (let k = n; k > highestNeg; k--) {
        if (R[k] < 0) return false;
      }
      for (let k = highestNeg; k >= 0; k--) {
        if (R[k] > 0) return false;
      }
      return true;
    }

    function hasSingleNegativeToPositiveSuffixPartition() {
      let highestPos = -1;
      for (let k = n; k >= 0; k--) {
        if (R[k] > 0) { highestPos = k; break; }
      }
      if (highestPos < 0 || highestPos >= n) return false;
      for (let k = n; k > highestPos; k--) {
        if (R[k] > 0) return false;
      }
      for (let k = highestPos; k >= 0; k--) {
        if (R[k] < 0) return false;
      }
      return true;
    }

    // Tier 1: Exact mathematical global-uniqueness certificates (C2, C1, C3, C4).
    // C2 is evaluated before C1 so break-even streams always return exact 0.
    let mode = "none"; // "exact_zero" | "a_priori" | "c5_candidate" | "none"
    let criterion = null;
    let direction = 0; // +1 for x > 0, -1 for x < 0

    if (Math.abs(Sn) <= zeroEps && (allPrefixNonPos || allPrefixNonNeg)) {
      mode = "exact_zero";
      criterion = "break_even_monotone";
    } else if (signChanges === 1) {
      criterion = "descartes_laguerre";
      if (Math.abs(Sn) <= zeroEps) {
        mode = "exact_zero";
      } else {
        mode = "a_priori";
        direction = (c0 * Sn < 0) ? 1 : -1;
      }
    } else if (Sn > zeroEps && S[0] < 0 && allSuffixNonNeg && hasSingleNegativeToPositivePrefixPartition()) {
      mode = "a_priori";
      criterion = allPrefixNonPos ? "norstrom_strong_terminal" : "norstrom_forward_nonneg_suffix";
      direction = 1;
    } else if (Sn < -zeroEps && S[0] > 0 && allSuffixNonPos && hasSinglePositiveToNegativePrefixPartition()) {
      mode = "a_priori";
      criterion = allPrefixNonNeg ? "norstrom_strong_terminal" : "norstrom_forward_nonneg_suffix";
      direction = 1;
    } else if (Sn < -zeroEps && R[n] > 0 && allPrefixNonPos && hasSinglePositiveToNegativeSuffixPartition()) {
      mode = "a_priori";
      criterion = "norstrom_reverse_nonpos_prefix";
      direction = -1;
    } else if (Sn > zeroEps && R[n] < 0 && allPrefixNonNeg && hasSingleNegativeToPositiveSuffixPartition()) {
      mode = "a_priori";
      criterion = "norstrom_reverse_nonpos_prefix";
      direction = -1;
    } else if (c0 < 0 && cn > 0 && Math.abs(Sn) > zeroEps) {
      mode = "c5_candidate";
      criterion = "pure_investment_balance_certificate";
      direction = Sn > 0 ? 1 : -1;
    }

    if (mode === "none") {
      return fail("multiple_cash_flow_sign_changes", diagnostics);
    }

    if (mode === "exact_zero") {
      diagnostics.criterionUsed = criterion;
      diagnostics.certifiedRate = 0;
      if (0 < minRate || 0 > maxRate) {
        return fail("no_root_in_supported_range", diagnostics);
      }
      diagnostics.candidateRootCount = 1;
      return { value: 0, reason: null, diagnostics };
    }

    // Exact closed-form fast path for 2 non-zero opposite-sign flows (0, c0) and (T, c1).
    const minRateTol = 16 * Number.EPSILON * Math.max(1, Math.abs(minRate));
    const maxRateTol = 16 * Number.EPSILON * Math.max(1, Math.abs(maxRate));

    if (dated.length === 2 && mode === "a_priori") {
      const ratio = -cn / c0;
      if (!Number.isFinite(ratio) || ratio <= 0) {
        return fail("numerical_instability", diagnostics);
      }
      const xExact = Math.log(ratio) / T;
      if (!Number.isFinite(xExact)) {
        return fail("numerical_instability", diagnostics);
      }
      const exactRate = T === 1 ? (ratio - 1) : Math.expm1(xExact);
      diagnostics.criterionUsed = criterion;
      diagnostics.certifiedRate = Number.isFinite(exactRate) ? exactRate * 100 : null;
      const xMinPolicy = Math.log1p(minRate);
      const xMaxPolicy = Math.log1p(maxRate);
      // Fast overflow-safe out-of-range guard when xExact is far outside policy bounds.
      if (xExact < xMinPolicy - 1 || xExact > xMaxPolicy + 1) {
        return fail("no_root_in_supported_range", diagnostics);
      }
      if (!Number.isFinite(exactRate)) {
        return fail("numerical_instability", diagnostics);
      }
      // Enforce policy bounds strictly in rate space r with ULP-level rounding tolerance
      // so a root outside [minRate, maxRate] can never pass in x-space and leak out in r-space.
      if (exactRate < minRate - minRateTol || exactRate > maxRate + maxRateTol) {
        return fail("no_root_in_supported_range", diagnostics);
      }
      diagnostics.candidateRootCount = 1;
      if (exactRate <= minRate + minRateTol) {
        diagnostics.certifiedRate = minRate * 100;
        return { value: minRate * 100, reason: null, diagnostics };
      }
      if (exactRate >= maxRate - maxRateTol) {
        diagnostics.certifiedRate = maxRate * 100;
        return { value: maxRate * 100, reason: null, diagnostics };
      }
      return { value: exactRate * 100, reason: null, diagnostics };
    }

    // Overflow-free evaluator across the entire real line x = ln(1 + r):
    // - For x >= 0: F+(x) = g(x) = sum c_k exp(-x * t_k) (all exponents <= 0).
    //   The H(x)/H'(x) Newton denominator is T * g(x) + g'(x) without exp(x*T).
    // - For x <  0: F-(x) = H(x) = sum c_k exp(x * (T - t_k)) (all exponents <= 0).
    function evalF(x) {
      if (x >= 0) {
        const gAcc = { sum: 0, comp: 0 };
        const gpAcc = { sum: 0, comp: 0 };
        const scaleAcc = { sum: 0, comp: 0 };
        for (let k = 0; k <= n; k++) {
          const item = dated[k];
          const w = Math.exp(-x * item.years);
          const term = item.amount * w;
          neumaierAdd(gAcc, term);
          neumaierAdd(gpAcc, -item.years * term);
          neumaierAdd(scaleAcc, Math.abs(term));
        }
        const g = neumaierTotal(gAcc);
        const gp = neumaierTotal(gpAcc);
        const scale = neumaierTotal(scaleAcc);
        return { f: g, df: T * g + gp, scale };
      }

      const hAcc = { sum: 0, comp: 0 };
      const hpAcc = { sum: 0, comp: 0 };
      const scaleAcc = { sum: 0, comp: 0 };
      for (let k = 0; k <= n; k++) {
        const item = dated[k];
        const dt = T - item.years;
        const w = Math.exp(x * dt);
        const term = item.amount * w;
        neumaierAdd(hAcc, term);
        neumaierAdd(hpAcc, dt * term);
        neumaierAdd(scaleAcc, Math.abs(term));
      }
      const h = neumaierTotal(hAcc);
      const hp = neumaierTotal(hpAcc);
      const scale = neumaierTotal(scaleAcc);
      return { f: h, df: hp, scale };
    }

    function isEvalZero(evalObj) {
      return Number.isFinite(evalObj.f) && Number.isFinite(evalObj.scale) &&
        Math.abs(evalObj.f) <= Math.max(1e-12, evalObj.scale * 1e-12);
    }

    function hasOppositeSigns(a, b) {
      return (a < 0 && b > 0) || (a > 0 && b < 0);
    }

    // Safeguarded Newton-Bisection strictly clamped inside [lo, hi].
    // Always checks endpoint zeros first so fLo === 0 can never bias toward hi.
    function solveBracket(initialLo, initialHi, initialFLo, initialFHi) {
      if (!Number.isFinite(initialFLo.f) || !Number.isFinite(initialFHi.f)) {
        return { ok: false, reason: "numerical_instability" };
      }
      if (isEvalZero(initialFLo)) {
        return { ok: true, x: initialLo, lo: initialLo, hi: initialLo, exactEndpoint: "lo", iterations: 0 };
      }
      if (isEvalZero(initialFHi)) {
        return { ok: true, x: initialHi, lo: initialHi, hi: initialHi, exactEndpoint: "hi", iterations: 0 };
      }
      if (!hasOppositeSigns(initialFLo.f, initialFHi.f)) {
        return { ok: false, reason: "no_bracket" };
      }

      let lo = initialLo;
      let hi = initialHi;
      let fLo = initialFLo.f;
      let x = 0.5 * (lo + hi);
      let prevPrevWidth = hi - lo;
      let newtonStreak = 0;

      for (let iter = 1; iter <= MAX_SOLVER_ITERATIONS; iter++) {
        const cur = evalF(x);
        if (!Number.isFinite(cur.f) || !Number.isFinite(cur.scale)) {
          return { ok: false, reason: "numerical_instability" };
        }
        if (isEvalZero(cur) || (hi - lo) <= 1e-13 * Math.max(1, Math.abs(x))) {
          return { ok: true, x, lo, hi, exactEndpoint: null, iterations: iter };
        }

        if (hasOppositeSigns(fLo, cur.f)) {
          hi = x;
        } else {
          lo = x;
          fLo = cur.f;
        }

        const width = hi - lo;
        let nextX = null;
        const allowNewton = newtonStreak < 2 || width <= 0.5 * prevPrevWidth;
        if (allowNewton && Number.isFinite(cur.df) && cur.df !== 0) {
          const candidate = x - cur.f / cur.df;
          const margin = 1e-15 * width;
          if (Number.isFinite(candidate) && candidate > lo + margin && candidate < hi - margin) {
            nextX = candidate;
            newtonStreak += 1;
          }
        }
        if (nextX === null) {
          nextX = 0.5 * (lo + hi);
          newtonStreak = 0;
          prevPrevWidth = width;
        } else if (newtonStreak === 1) {
          prevPrevWidth = width;
        }
        x = nextX;
      }

      return { ok: true, x: 0.5 * (lo + hi), lo, hi, exactEndpoint: null, iterations: MAX_SOLVER_ITERATIONS };
    }

    // Optional bounded diagnostic root estimation when an a priori certified
    // root lies outside [minRate, maxRate]. Dynamically capped by 500 / T to
    // prevent IEEE-754 underflow on long horizons.
    function estimateOutOfRangeCertifiedRate(dir, xStart, fStartObj) {
      const xDiagCap = Math.min(30, 500 / T);
      if (!(xDiagCap > Math.abs(xStart))) return null;
      let prevX = xStart;
      let prevObj = fStartObj;
      let step = 0.25 * dir;
      for (let i = 0; i < 40; i++) {
        let curX = prevX + step;
        if (Math.abs(curX) > xDiagCap) curX = dir * xDiagCap;
        const curObj = evalF(curX);
        if (!Number.isFinite(curObj.f)) return null;
        if (isEvalZero(curObj) || hasOppositeSigns(prevObj.f, curObj.f)) {
          const lo = Math.min(prevX, curX);
          const hi = Math.max(prevX, curX);
          const fLoObj = lo === prevX ? prevObj : curObj;
          const fHiObj = hi === prevX ? prevObj : curObj;
          const solved = solveBracket(lo, hi, fLoObj, fHiObj);
          if (!solved.ok) return null;
          const rate = Math.expm1(solved.x);
          return Number.isFinite(rate) ? rate * 100 : null;
        }
        if (Math.abs(curX) >= xDiagCap) break;
        prevX = curX;
        prevObj = curObj;
        step *= 1.6;
      }
      return null;
    }

    // Conservative IEEE-754 numerical certificate for C5 (Pure-Investment
    // Project Balance). Explicitly NOT a formal directed-rounding proof:
    // uses Higham forward-error bounds multiplied by C5_SAFETY_FACTOR (1000x).
    function verifyConservativeC5Certificate(xStar, solvedLo, solvedHi, dir, xBoundLimit) {
      function eta(termCount, xAbs) {
        return C5_SAFETY_FACTOR * (2 * termCount + 10 + 4 * xAbs * T) * UNIT_ROUNDOFF;
      }

      // Step A: Find the narrowest half-line-clamped bracket [a, b] where
      // F(a) > +noise and F(b) < -noise (investor perspective: c0 < 0, cn > 0).
      // Because Step B upper bounds are monotone non-decreasing with bracket width,
      // tight symmetric perturbations around xStar MUST be tested before any wide
      // unshrunk solver bracket (which occurs when solveBracket exits early on residual).
      const halfLoLimit = dir > 0 ? 0 : xBoundLimit;
      const halfHiLimit = dir > 0 ? xBoundLimit : 0;

      const clampedSolvedLo = Math.max(halfLoLimit, Math.min(solvedLo, xStar));
      const clampedSolvedHi = Math.min(halfHiLimit, Math.max(solvedHi, xStar));
      const solvedWidth = clampedSolvedHi - clampedSolvedLo;

      const symmetricDeltas = [1e-11, 1e-9, 1e-7, 1e-5, 1e-4];
      const candidates = [];
      if (clampedSolvedLo < clampedSolvedHi && solvedWidth <= 1e-11) {
        candidates.push([clampedSolvedLo, clampedSolvedHi]);
      }
      for (let i = 0; i < symmetricDeltas.length; i++) {
        const d = symmetricDeltas[i];
        candidates.push([
          Math.max(halfLoLimit, xStar - d),
          Math.min(halfHiLimit, xStar + d)
        ]);
      }
      if (clampedSolvedLo < clampedSolvedHi && solvedWidth > 1e-11) {
        candidates.push([clampedSolvedLo, clampedSolvedHi]);
      }

      let certA = null;
      let certB = null;
      for (let i = 0; i < candidates.length; i++) {
        const a = candidates[i][0];
        const b = candidates[i][1];
        if (!(a < b)) continue;
        const evalA = evalF(a);
        const evalB = evalF(b);
        if (!Number.isFinite(evalA.f) || !Number.isFinite(evalB.f)) continue;
        const marginA = Math.max(1e-12, eta(dated.length, Math.abs(a)) * evalA.scale);
        const marginB = Math.max(1e-12, eta(dated.length, Math.abs(b)) * evalB.scale);
        if (evalA.f > marginA && evalB.f < -marginB) {
          certA = a;
          certB = b;
          break;
        }
      }
      if (certA === null || certB === null) return false;

      // Step B: Uniform overflow-free upper bound on cumulative balance over [certA, certB].
      if (dir > 0) {
        // certA >= 0: all exponents -certA * t_j and -certB * t_j are <= 0.
        const upperAcc = { sum: 0, comp: 0 };
        const scaleAcc = { sum: 0, comp: 0 };
        for (let k = 0; k < n; k++) {
          const item = dated[k];
          const wPos = Math.exp(-certA * item.years);
          const wNeg = Math.exp(-certB * item.years);
          const term = item.amount >= 0 ? item.amount * wPos : item.amount * wNeg;
          neumaierAdd(upperAcc, term);
          neumaierAdd(scaleAcc, Math.abs(item.amount) * wPos);
          const upper = neumaierTotal(upperAcc);
          const scale = neumaierTotal(scaleAcc);
          const margin = Math.max(1e-9, eta(k + 1, Math.abs(certB)) * scale);
          if (!Number.isFinite(upper) || !(upper < -margin)) {
            return false;
          }
        }
        return true;
      }

      // dir < 0 => certB <= 0: use compounded balance B_bar_k(certA, certB)
      // where all exponents certA*(t_k - t_j) and certB*(t_k - t_j) are <= 0.
      let posPart = 0;
      let negPart = 0;
      for (let k = 0; k < n; k++) {
        if (k > 0) {
          const dt = dated[k].years - dated[k - 1].years;
          posPart *= Math.exp(certB * dt);
          negPart *= Math.exp(certA * dt);
        }
        const amt = dated[k].amount;
        if (amt >= 0) posPart += amt;
        else negPart += amt;
        const upper = posPart + negPart;
        const scale = posPart - negPart;
        const margin = Math.max(1e-9, eta(k + 1, Math.abs(certA)) * scale);
        if (!Number.isFinite(upper) || !(upper < -margin)) {
          return false;
        }
      }
      return true;
    }

    // Direct bracketing strictly inside the intersection of the certified
    // half-line ((0, +inf) or (-inf, 0)) and the reportable policy range [minRate, maxRate].
    const xMin = Math.log1p(minRate);
    const xMax = Math.log1p(maxRate);
    const fZero = evalF(0);
    if (!Number.isFinite(fZero.f)) {
      return fail("numerical_instability", diagnostics);
    }

    // If the reportable policy range is completely disjoint from the certified half-line,
    // no valid root can lie inside [minRate, maxRate].
    if ((direction > 0 && xMax <= 0) || (direction < 0 && xMin >= 0)) {
      if (mode === "a_priori") {
        diagnostics.criterionUsed = criterion;
        diagnostics.certifiedRate = estimateOutOfRangeCertifiedRate(direction, 0, fZero);
        return fail("no_root_in_supported_range", diagnostics);
      }
      return fail("multiple_cash_flow_sign_changes", diagnostics);
    }

    const bracketLo = direction > 0 ? Math.max(0, xMin) : xMin;
    const bracketHi = direction > 0 ? xMax : Math.min(0, xMax);
    const fLoObj = bracketLo === 0 ? fZero : evalF(bracketLo);
    const fHiObj = bracketHi === 0 ? fZero : evalF(bracketHi);
    if (!Number.isFinite(fLoObj.f) || !Number.isFinite(fHiObj.f)) {
      return fail("numerical_instability", diagnostics);
    }

    const loIsZero = isEvalZero(fLoObj);
    const hiIsZero = isEvalZero(fHiObj);
    if (!loIsZero && !hiIsZero && !hasOppositeSigns(fLoObj.f, fHiObj.f)) {
      if (mode === "a_priori") {
        diagnostics.criterionUsed = criterion;
        if (direction > 0 && bracketLo > 0 && hasOppositeSigns(fZero.f, fLoObj.f)) {
          const diagSolved = solveBracket(0, bracketLo, fZero, fLoObj);
          const diagRate = diagSolved.ok ? Math.expm1(diagSolved.x) : NaN;
          diagnostics.certifiedRate = Number.isFinite(diagRate) ? diagRate * 100 : null;
        } else if (direction < 0 && bracketHi < 0 && hasOppositeSigns(fHiObj.f, fZero.f)) {
          const diagSolved = solveBracket(bracketHi, 0, fHiObj, fZero);
          const diagRate = diagSolved.ok ? Math.expm1(diagSolved.x) : NaN;
          diagnostics.certifiedRate = Number.isFinite(diagRate) ? diagRate * 100 : null;
        } else {
          const xBound = direction > 0 ? bracketHi : bracketLo;
          const fBound = direction > 0 ? fHiObj : fLoObj;
          diagnostics.certifiedRate = estimateOutOfRangeCertifiedRate(direction, xBound, fBound);
        }
        return fail("no_root_in_supported_range", diagnostics);
      }
      // C5 failed to find a root inside the reportable range; do not claim uniqueness.
      return fail("multiple_cash_flow_sign_changes", diagnostics);
    }

    const solved = solveBracket(bracketLo, bracketHi, fLoObj, fHiObj);
    if (!solved.ok) {
      return fail(solved.reason === "numerical_instability" ? "numerical_instability" : "no_root_in_supported_range", diagnostics);
    }

    diagnostics.iterations = solved.iterations;

    if (mode === "c5_candidate") {
      const xBoundLimit = direction > 0 ? xMax : xMin;
      const passedC5 = verifyConservativeC5Certificate(solved.x, solved.lo, solved.hi, direction, xBoundLimit);
      if (!passedC5) {
        return fail("multiple_cash_flow_sign_changes", diagnostics);
      }
    }

    // Preserve exact policy boundary values and enforce strict [minRate, maxRate] output invariant.
    let ratePct;
    if (solved.exactEndpoint === "lo" && bracketLo === xMin) {
      ratePct = minRate * 100;
    } else if (solved.exactEndpoint === "hi" && bracketHi === xMax) {
      ratePct = maxRate * 100;
    } else if ((solved.exactEndpoint === "lo" && bracketLo === 0) ||
        (solved.exactEndpoint === "hi" && bracketHi === 0)) {
      ratePct = 0;
    } else {
      const r = Math.expm1(solved.x);
      if (!Number.isFinite(r)) return fail("numerical_instability", diagnostics);
      if (r < minRate - minRateTol || r > maxRate + maxRateTol) {
        if (mode === "a_priori") {
          diagnostics.criterionUsed = criterion;
          diagnostics.certifiedRate = r * 100;
          return fail("no_root_in_supported_range", diagnostics);
        }
        return fail("multiple_cash_flow_sign_changes", diagnostics);
      }
      ratePct = Math.min(maxRate, Math.max(minRate, r)) * 100;
    }

    diagnostics.criterionUsed = criterion;
    diagnostics.certifiedRate = ratePct;
    diagnostics.candidateRootCount = 1;
    return { value: ratePct, reason: null, diagnostics };
  }

  function computeMoneyWeightedXirr(cashFlows, terminalValue, terminalDate = new Date(), options) {
    return evaluateMoneyWeightedXirr(cashFlows, terminalValue, terminalDate, options).value;
  }

  global.AetherTermXirr = Object.freeze({
    computeMoneyWeightedXirr,
    evaluateMoneyWeightedXirr
  });
})(typeof window !== "undefined" ? window : globalThis);
