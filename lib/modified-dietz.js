function finiteNonNegative(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function currencyCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

function timestamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function resultFailure(reason, extra = {}) {
  return {
    ok: false,
    status: "not_comparable",
    reason,
    returnPct: null,
    ...extra
  };
}

/**
 * Computes a single Modified Dietz period return.
 *
 * External flows use portfolio perspective: contributions are positive and
 * withdrawals negative. A flow can be supplied as a normalized ledger event
 * (portfolioCashFlow, accountCurrency, occurredAt) or as { amount, currency,
 * occurredAt }. Snapshots must be complete, currency-homogeneous and dated.
 *
 * This function does not annualize the result and never fills missing flows or
 * valuations with zero.
 */
export function computeModifiedDietz({
  startSnapshot,
  endSnapshot,
  externalFlows,
  historyComplete = false
} = {}) {
  if (!startSnapshot || !endSnapshot) return resultFailure("missing_snapshot");
  if (historyComplete !== true) return resultFailure("incomplete_external_flow_history");
  if (!Array.isArray(externalFlows)) return resultFailure("missing_external_flows");

  if (startSnapshot.dataStatus !== "complete" || endSnapshot.dataStatus !== "complete") {
    return resultFailure("incomplete_snapshot");
  }

  const startCurrency = currencyCode(startSnapshot.currency);
  const endCurrency = currencyCode(endSnapshot.currency);
  if (!startCurrency || !endCurrency || startCurrency !== endCurrency) {
    return resultFailure("currency_mismatch");
  }

  const startValue = finiteNonNegative(startSnapshot.total);
  const endValue = finiteNonNegative(endSnapshot.total);
  if (startValue === null || endValue === null) {
    return resultFailure("invalid_snapshot_value");
  }

  const startMs = timestamp(startSnapshot.capturedAt);
  const endMs = timestamp(endSnapshot.capturedAt);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return resultFailure("invalid_period");
  }

  const periodMs = endMs - startMs;
  let netExternalFlows = 0;
  let weightedExternalFlows = 0;
  const normalizedFlows = [];

  for (const flow of externalFlows) {
    if (!flow || typeof flow !== "object") return resultFailure("invalid_external_flow");

    const rawAmount = Object.prototype.hasOwnProperty.call(flow, "portfolioCashFlow")
      ? flow.portfolioCashFlow
      : flow.amount;
    if (rawAmount === null || rawAmount === undefined ||
        (typeof rawAmount !== "number" && typeof rawAmount !== "string") ||
        (typeof rawAmount === "string" && rawAmount.trim() === "")) {
      return resultFailure("unavailable_external_flow_amount");
    }
    const amount = typeof rawAmount === "number" ? rawAmount : Number(rawAmount);
    if (!Number.isFinite(amount)) return resultFailure("invalid_external_flow_amount");

    const rawCurrency = Object.prototype.hasOwnProperty.call(flow, "accountCurrency")
      ? flow.accountCurrency
      : flow.currency;
    const flowCurrency = currencyCode(rawCurrency);
    if (!flowCurrency || flowCurrency !== startCurrency) {
      return resultFailure("external_flow_currency_mismatch");
    }

    const rawOccurredAt = Object.prototype.hasOwnProperty.call(flow, "occurredAt")
      ? flow.occurredAt
      : flow.dateTime;
    const occurredAt = timestamp(rawOccurredAt);
    if (occurredAt === null) return resultFailure("unavailable_external_flow_date");
    if (occurredAt < startMs || occurredAt > endMs) {
      return resultFailure("external_flow_outside_period");
    }

    // A cash flow at the beginning is fully weighted; a flow at the end has
    // no time in the interval and therefore receives weight zero.
    const weight = (endMs - occurredAt) / periodMs;
    const weightedAmount = amount * weight;
    if (!Number.isFinite(weightedAmount)) return resultFailure("invalid_weighted_flow");

    netExternalFlows += amount;
    weightedExternalFlows += weightedAmount;
    normalizedFlows.push({
      amount,
      currency: flowCurrency,
      occurredAt: new Date(occurredAt).toISOString(),
      weight: Number(weight.toFixed(10)),
      weightedAmount: Number(weightedAmount.toFixed(8))
    });
  }

  const numerator = endValue - startValue - netExternalFlows;
  const denominator = startValue + weightedExternalFlows;
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return resultFailure("non_positive_dietz_denominator");
  }

  const returnDecimal = numerator / denominator;
  const returnPct = returnDecimal * 100;
  if (!Number.isFinite(returnPct)) return resultFailure("invalid_return");

  return {
    ok: true,
    status: "complete",
    method: "modified_dietz",
    currency: startCurrency,
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    startValue,
    endValue,
    flowCount: normalizedFlows.length,
    netExternalFlows: Number(netExternalFlows.toFixed(8)),
    weightedExternalFlows: Number(weightedExternalFlows.toFixed(8)),
    numerator: Number(numerator.toFixed(8)),
    denominator: Number(denominator.toFixed(8)),
    returnDecimal,
    returnPct,
    flows: normalizedFlows
  };
}
