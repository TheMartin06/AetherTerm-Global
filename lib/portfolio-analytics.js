const UNKNOWN = "UNCLASSIFIED";

function finiteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function cleanLabel(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function round(value, decimals = 4) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function groupBreakdown(positions, keyName, baseValueSum, valuationComplete) {
  const groups = new Map();

  for (const position of positions) {
    const candidate = cleanLabel(position[keyName]);
    const raw = keyName === "instrumentCurrency" && candidate &&
      !/^[A-Z]{3}$/.test(candidate.toUpperCase())
      ? null
      : candidate;
    const key = raw ? raw.toUpperCase() : UNKNOWN;
    const label = raw || "Sin clasificar";
    const current = groups.get(key) || { key, label, value: 0, positions: 0 };
    const value = finiteNumber(position.positionValueAccount);
    if (value !== null && value >= 0) current.value += value;
    current.positions += 1;
    groups.set(key, current);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      value: valuationComplete ? round(group.value, 2) : null,
      weightPct: valuationComplete && baseValueSum > 0
        ? round((group.value / baseValueSum) * 100, 4)
        : null
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/**
 * Calculates portfolio composition from normalized Trading 212 positions.
 *
 * Position values must be expressed in the account's primary currency
 * (walletImpact.currentValue), never instrument quote currency.
 * Cash is deliberately excluded: it is not part of the invested-position
 * concentration denominator. Callers can display available cash separately.
 *
 * Missing classification is assigned to an explicit "Sin clasificar" bucket.
 * Missing valuation or mixed wallet currencies disables percentages/HHI rather
 * than producing deceptively precise results.
 */
export function calculatePortfolioComposition({
  positions,
  baseCurrency: rawBaseCurrency,
  reportedInvestedValue: rawReportedInvestedValue = null
} = {}) {
  if (!Array.isArray(positions)) {
    return {
      ok: false,
      error: "positions debe ser una lista.",
      valuationStatus: "error",
      concentrationStatus: "unavailable"
    };
  }

  const rawBaseCurrencyCode = cleanLabel(rawBaseCurrency)?.toUpperCase() || null;
  const baseCurrency = rawBaseCurrencyCode && /^[A-Z]{3}$/.test(rawBaseCurrencyCode)
    ? rawBaseCurrencyCode
    : null;
  const rawReportedInvestedValueNumber = finiteNumber(rawReportedInvestedValue);
  const reportedInvestedValue = rawReportedInvestedValueNumber !== null && rawReportedInvestedValueNumber >= 0
    ? rawReportedInvestedValueNumber
    : null;
  const seenTickers = new Set();
  const errors = [];

  for (const [index, position] of positions.entries()) {
    if (!position || typeof position !== "object" || Array.isArray(position)) {
      errors.push(`La posición ${index} no es un objeto válido.`);
      continue;
    }
    const ticker = cleanLabel(position.t212Ticker)?.toUpperCase();
    if (!ticker) {
      errors.push(`La posición ${index} no tiene ticker.`);
      continue;
    }
    if (seenTickers.has(ticker)) {
      errors.push(`Ticker duplicado: ${ticker}.`);
      continue;
    }
    seenTickers.add(ticker);
  }

  if (errors.length) {
    return {
      ok: false,
      error: errors.join(" "),
      errors,
      valuationStatus: "error",
      concentrationStatus: "unavailable"
    };
  }

  const valueMissing = positions.filter((position) => {
    const value = finiteNumber(position.positionValueAccount);
    return value === null || value < 0;
  });
  const walletCurrencyMissing = positions.filter((position) => {
    const currency = cleanLabel(position.walletCurrency)?.toUpperCase() || "";
    return !/^[A-Z]{3}$/.test(currency);
  });
  const walletCurrencyMismatch = baseCurrency
    ? positions.filter((position) => {
        const currency = cleanLabel(position.walletCurrency)?.toUpperCase() || "";
        return /^[A-Z]{3}$/.test(currency) && currency !== baseCurrency;
      })
    : [];

  const confirmedEmptyPortfolio =
    positions.length === 0 &&
    baseCurrency !== null &&
    reportedInvestedValue === 0;

  const valuationComplete =
    Boolean(baseCurrency) &&
    valueMissing.length === 0 &&
    walletCurrencyMissing.length === 0 &&
    walletCurrencyMismatch.length === 0 &&
    (positions.length > 0 || confirmedEmptyPortfolio);

  const knownValueSum = positions.reduce((sum, position) => {
    const value = finiteNumber(position.positionValueAccount);
    return value !== null && value >= 0 ? sum + value : sum;
  }, 0);
  const comparableValueSum = valuationComplete ? round(knownValueSum, 2) : null;
  const investedValue = comparableValueSum;

  const reconciliationDifference =
    valuationComplete && reportedInvestedValue !== null
      ? round(comparableValueSum - reportedInvestedValue, 4)
      : null;
  const reconciliationStatus = reconciliationDifference === null
    ? "not_comparable"
    : reconciliationDifference === 0
      ? "matched"
      : "difference";

  let concentration = null;
  let topHoldings = [];
  if (valuationComplete && knownValueSum > 0) {
    const valued = positions
      .map((position) => ({
        t212Ticker: cleanLabel(position.t212Ticker),
        name: cleanLabel(position.instrumentName) || cleanLabel(position.t212Ticker),
        value: finiteNumber(position.positionValueAccount)
      }))
      .sort((a, b) => b.value - a.value || a.t212Ticker.localeCompare(b.t212Ticker));

    const weights = valued.map((item) => item.value / knownValueSum);
    const hhi = weights.reduce((sum, weight) => sum + weight ** 2, 0) * 10000;
    const topWeight = (count) =>
      weights.slice(0, count).reduce((sum, weight) => sum + weight, 0) * 100;

    concentration = {
      hhi: round(hhi, 2),
      effectiveHoldings: round(1 / (hhi / 10000), 4),
      top1WeightPct: round(topWeight(1), 4),
      top5WeightPct: round(topWeight(5), 4),
      top10WeightPct: round(topWeight(10), 4),
      denominator: "invested_positions_only",
      methodology: "HHI = sum of squared position weights × 10,000."
    };

    topHoldings = valued.slice(0, 10).map((item) => ({
      ...item,
      value: round(item.value, 2),
      weightPct: round((item.value / knownValueSum) * 100, 4)
    }));
  }

  return {
    ok: true,
    baseCurrency,
    positionCount: positions.length,
    valuedPositionCount: positions.length - valueMissing.length,
    valuationStatus: valuationComplete ? "complete" : "partial",
    concentrationStatus: concentration ? "available" : "unavailable",
    investedValue,
    knownValueSum: comparableValueSum,
    missingValueCount: valueMissing.length,
    missingWalletCurrencyCount: walletCurrencyMissing.length,
    walletCurrencyMismatchCount: walletCurrencyMismatch.length,
    reportedInvestedValue,
    reconciliationDifference,
    reconciliationStatus,
    concentration,
    topHoldings,
    exposures: {
      byQuoteCurrency: groupBreakdown(
        positions, "instrumentCurrency", knownValueSum, valuationComplete
      ),
      byAssetType: groupBreakdown(
        positions, "instrumentType", knownValueSum, valuationComplete
      ),
      classificationNote: "La divisa es la de cotización del instrumento; no representa por sí sola la exposición económica. Los ETFs se cuentan como instrumentos completos, sin desglosar sus componentes."
    }
  };
}
