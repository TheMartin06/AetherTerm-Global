(function exposeAetherTermXirr(global) {
  "use strict";

  function evaluateMoneyWeightedXirr(cashFlows, terminalValue, terminalDate = new Date()) {
    const inputs = Array.isArray(cashFlows) ? cashFlows : [];
    const minRate = -0.8;
    const maxRate = 2.0;
    const scanSteps = 2048;
    const baseDiagnostics = {
      flowCount: 0,
      groupedFlowCount: 0,
      signChanges: null,
      candidateRootCount: 0,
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

    const allFlows = [...flows, { amount: terminalAmount, ms: endMs }];
    const t0 = Math.min(...allFlows.map((flow) => flow.ms));
    const dated = allFlows.map((flow) => ({
      amount: flow.amount,
      years: Math.max(0, (flow.ms - t0) / (365.25 * 24 * 3600 * 1000))
    }));
    const maxYears = Math.max(...dated.map((item) => item.years));
    if (!Number.isFinite(maxYears) || maxYears <= 0.002) {
      return fail("insufficient_time_span", { flowCount: flows.length, maxYears });
    }

    // Agrupar flujos simultáneos antes de analizar cambios de signo.
    const orderedFlows = allFlows
      .map((item) => ({ amount: item.amount, ms: item.ms }))
      .sort((a, b) => a.ms - b.ms);
    const groupedFlows = [];
    for (const item of orderedFlows) {
      const last = groupedFlows[groupedFlows.length - 1];
      if (last && last.ms === item.ms) last.amount += item.amount;
      else groupedFlows.push({ ...item });
    }
    const signs = groupedFlows
      .map((item) => Math.abs(item.amount) < 1e-10 ? 0 : (item.amount > 0 ? 1 : -1))
      .filter(Boolean);
    let signChanges = 0;
    for (let i = 1; i < signs.length; i++) {
      if (signs[i] !== signs[i - 1]) signChanges += 1;
    }

    const diagnostics = {
      flowCount: flows.length,
      groupedFlowCount: groupedFlows.length,
      signChanges,
      candidateRootCount: 0,
      minRate,
      maxRate,
      maxYears
    };
    if (signChanges === 0) return fail("no_cash_flow_sign_change", diagnostics);
    if (signChanges !== 1) return fail("multiple_cash_flow_sign_changes", diagnostics);

    const npv = (rate) => {
      if (rate <= -0.95) return Infinity;
      return dated.reduce((acc, item) => acc + item.amount / Math.pow(1 + rate, item.years), 0);
    };

    // Buscar todas las raíces detectables en el intervalo admitido. Si hay más
    // de una, la rentabilidad no es única y no debemos escoger una arbitrariamente.
    const brackets = [];
    const npvScale = (rate) => dated.reduce((sum, item) =>
      sum + Math.abs(item.amount / Math.pow(1 + rate, item.years)), 0);
    const isNumericalZero = (rate, value) => {
      const scale = npvScale(rate);
      return Number.isFinite(scale) &&
        Math.abs(value) <= Math.max(1e-12, scale * 1e-12);
    };
    let previousRate = minRate;
    let previousValue = npv(previousRate);
    if (!Number.isFinite(previousValue)) return fail("numerical_instability", diagnostics);
    let previousIsZero = isNumericalZero(previousRate, previousValue);
    if (previousIsZero) brackets.push({ exact: minRate });

    for (let i = 1; i <= scanSteps; i++) {
      const rate = i === scanSteps ? maxRate : minRate + ((maxRate - minRate) * i / scanSteps);
      const value = npv(rate);
      if (!Number.isFinite(value)) return fail("numerical_instability", diagnostics);
      const currentIsZero = isNumericalZero(rate, value);

      if (currentIsZero) {
        if (!previousIsZero) brackets.push({ exact: rate });
      } else if (!previousIsZero &&
        ((previousValue < 0 && value > 0) || (previousValue > 0 && value < 0))) {
        brackets.push({ low: previousRate, high: rate, fLow: previousValue });
      }

      previousRate = rate;
      previousValue = value;
      previousIsZero = currentIsZero;
    }

    diagnostics.candidateRootCount = brackets.length;
    if (brackets.length === 0) return fail("no_root_in_supported_range", diagnostics);
    if (brackets.length > 1) return fail("multiple_roots_in_supported_range", diagnostics);

    const only = brackets[0];
    if (only.exact !== undefined) {
      return { value: only.exact * 100, reason: null, diagnostics };
    }

    let low = only.low;
    let high = only.high;
    let fLow = only.fLow;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      const fMid = npv(mid);
      if (!Number.isFinite(fMid)) return fail("numerical_instability", diagnostics);
      if (Math.abs(fMid) < 1e-8 || (high - low) < 1e-8) {
        return { value: mid * 100, reason: null, diagnostics };
      }
      if ((fLow < 0 && fMid > 0) || (fLow > 0 && fMid < 0)) {
        high = mid;
      } else {
        low = mid;
        fLow = fMid;
      }
    }
    return { value: ((low + high) / 2) * 100, reason: null, diagnostics };
  }

  function computeMoneyWeightedXirr(cashFlows, terminalValue, terminalDate = new Date()) {
    return evaluateMoneyWeightedXirr(cashFlows, terminalValue, terminalDate).value;
  }

  global.AetherTermXirr = Object.freeze({
    computeMoneyWeightedXirr,
    evaluateMoneyWeightedXirr
  });
})(typeof window !== "undefined" ? window : globalThis);
