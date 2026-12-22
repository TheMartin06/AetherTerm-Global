(function exposeAetherTermXirr(global) {
  "use strict";

  function computeMoneyWeightedXirr(cashFlows, terminalValue, terminalDate = new Date()) {
    const inputs = Array.isArray(cashFlows) ? cashFlows : [];
    if (inputs.length === 0) return null;
    const flows = [];
    for (const cf of inputs) {
      const rawAmount = cf?.amount;
      if (rawAmount === null || rawAmount === undefined ||
          (typeof rawAmount !== "number" && typeof rawAmount !== "string") ||
          (typeof rawAmount === "string" && rawAmount.trim() === "")) return null;
      const amount = Number(rawAmount);
      if (!Number.isFinite(amount)) return null;
      if (amount === 0) continue;
      const rawDate = cf?.dateTime;
      if (typeof rawDate !== "string" || !rawDate.trim()) return null;
      const milliseconds = Date.parse(rawDate);
      if (!Number.isFinite(milliseconds)) return null;
      flows.push({ amount, ms: milliseconds });
    }
    const terminalAmount = terminalValue !== null && terminalValue !== undefined &&
      (typeof terminalValue === "number" || typeof terminalValue === "string") &&
      !(typeof terminalValue === "string" && terminalValue.trim() === "")
      ? Number(terminalValue)
      : NaN;
    const endDateValue = terminalDate instanceof Date ? terminalDate.getTime() :
      (typeof terminalDate === "string" && terminalDate.trim() ? Date.parse(terminalDate) : NaN);
    const endMs = Number.isFinite(endDateValue) ? endDateValue : NaN;
    if (!flows.length || !Number.isFinite(terminalAmount) || terminalAmount <= 0 ||
        !Number.isFinite(endMs) || flows.some((flow) => flow.ms > endMs)) return null;
  
    const hasNeg = flows.some(f => f.amount < 0);
    const hasPos = flows.some(f => f.amount > 0);
    const allFlows = [...flows, { amount: terminalAmount, ms: endMs }];
    const t0 = Math.min(...allFlows.map(f => f.ms));
    const dated = allFlows.map(f => ({
      amount: f.amount,
      years: Math.max(0, (f.ms - t0) / (365.25 * 24 * 3600 * 1000))
    }));
    const maxYears = Math.max(...dated.map(item => item.years));
    if (!(hasNeg || hasPos) || maxYears <= 0.002) return null;
  
    // Con más de un cambio de signo en los flujos ordenados pueden existir
    // varias XIRR (o raíces tangentes). En ese caso no se elige una al azar.
    const orderedFlows = allFlows
      .map(item => ({ amount: item.amount, ms: item.ms }))
      .sort((a, b) => a.ms - b.ms);
    const groupedFlows = [];
    for (const item of orderedFlows) {
      const last = groupedFlows[groupedFlows.length - 1];
      if (last && last.ms === item.ms) last.amount += item.amount;
      else groupedFlows.push({ ...item });
    }
    const signs = groupedFlows
      .map(item => Math.abs(item.amount) < 1e-10 ? 0 : (item.amount > 0 ? 1 : -1))
      .filter(Boolean);
    let signChanges = 0;
    for (let i = 1; i < signs.length; i++) {
      if (signs[i] !== signs[i - 1]) signChanges += 1;
    }
    if (signChanges !== 1) return null;
  
    const npv = (rate) => {
      if (rate <= -0.95) return Infinity;
      return dated.reduce((acc, item) => acc + item.amount / Math.pow(1 + rate, item.years), 0);
    };
  
    // Buscar todas las raíces detectables en el intervalo admitido. Si hay más
    // de una, la rentabilidad no es única y no debemos escoger una arbitrariamente.
    const minRate = -0.8;
    const maxRate = 2.0;
    const scanSteps = 2048;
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
    if (!Number.isFinite(previousValue)) return null;
    let previousIsZero = isNumericalZero(previousRate, previousValue);
    if (previousIsZero) brackets.push({ exact: minRate });
  
    for (let i = 1; i <= scanSteps; i++) {
      const rate = i === scanSteps ? maxRate : minRate + ((maxRate - minRate) * i / scanSteps);
      const value = npv(rate);
      if (!Number.isFinite(value)) return null;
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
  
    if (brackets.length !== 1) return null;
    const only = brackets[0];
    if (only.exact !== undefined) return only.exact * 100;
  
    let low = only.low;
    let high = only.high;
    let fLow = only.fLow;
    for (let i = 0; i < 80; i++) {
      const mid = (low + high) / 2;
      const fMid = npv(mid);
      if (!Number.isFinite(fMid)) return null;
      if (Math.abs(fMid) < 1e-8 || (high - low) < 1e-8) return mid * 100;
      if ((fLow < 0 && fMid > 0) || (fLow > 0 && fMid < 0)) {
        high = mid;
      } else {
        low = mid;
        fLow = fMid;
      }
    }
    return ((low + high) / 2) * 100;
  }

  global.AetherTermXirr = Object.freeze({ computeMoneyWeightedXirr });
})(typeof window !== "undefined" ? window : globalThis);
