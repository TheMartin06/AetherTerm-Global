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
 * Cash movements across the measured account boundary use portfolio
 * perspective: inflows are positive and outflows negative. This includes
 * signed internal transfers crossing the Invest-account boundary. A flow can
 * be supplied as a normalized ledger event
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
      weightedAmount: Number(weightedAmount.toFixed(8)),
      sourceId: typeof flow.sourceId === "string" ? flow.sourceId : null,
      fxSource: typeof flow.fxSource === "string" ? flow.fxSource : null,
      fxEstimated: flow.fxEstimated === true || flow.fxSource === "ecb_daily_reference_estimate"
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
    estimatedFxFlowCount: normalizedFlows.filter((flow) => flow.fxEstimated).length,
    netExternalFlows: Number(netExternalFlows.toFixed(8)),
    weightedExternalFlows: Number(weightedExternalFlows.toFixed(8)),
    numerator: Number(numerator.toFixed(8)),
    denominator: Number(denominator.toFixed(8)),
    returnDecimal,
    returnPct,
    flows: normalizedFlows
  };
}


/**
 * Builds a gap-aware series by chaining Modified Dietz sub-period returns.
 *
 * A flow at a shared snapshot boundary belongs to the interval ending at that
 * snapshot (the next interval excludes its start). This prevents counting the
 * same event twice. A segment break resets the linked return; no cumulative
 * result is presented across a non-comparable interval or a currency change.
 */
export function buildModifiedDietzSeries({
  snapshots,
  externalFlows,
  historyComplete = false,
  snapshotHistoryComplete = false,
  maxIntervalDays = 2,
  requiredWindowStartAt = null,
  maxOpeningSnapshotLagMs = 3 * 60 * 60 * 1000
} = {}) {
  if (historyComplete !== true) return resultFailure("incomplete_external_flow_history");
  if (snapshotHistoryComplete !== true) return resultFailure("incomplete_snapshot_history");
  if (!Array.isArray(snapshots) || snapshots.length < 2) {
    return resultFailure("insufficient_snapshots", { intervals: [], segments: [] });
  }
  if (!Array.isArray(externalFlows)) {
    return resultFailure("missing_external_flows", { intervals: [], segments: [] });
  }

  const orderedSnapshots = [];
  for (const snapshot of snapshots) {
    if (!snapshot || typeof snapshot !== "object") {
      return resultFailure("invalid_snapshot", { intervals: [], segments: [] });
    }
    const capturedAt = timestamp(snapshot.capturedAt);
    if (capturedAt === null) {
      return resultFailure("invalid_snapshot_date", { intervals: [], segments: [] });
    }
    orderedSnapshots.push({ snapshot, capturedAt });
  }
  orderedSnapshots.sort((a, b) => a.capturedAt - b.capturedAt);

  const requiredWindowStartMs = requiredWindowStartAt === null || requiredWindowStartAt === undefined
    ? null
    : timestamp(requiredWindowStartAt);
  if (requiredWindowStartAt !== null && requiredWindowStartAt !== undefined && requiredWindowStartMs === null) {
    return resultFailure("invalid_snapshot_window_start", { intervals: [], segments: [] });
  }
  const safeOpeningLagMs = typeof maxOpeningSnapshotLagMs === "number" &&
    Number.isFinite(maxOpeningSnapshotLagMs) && maxOpeningSnapshotLagMs >= 0
    ? maxOpeningSnapshotLagMs
    : 3 * 60 * 60 * 1000;
  const firstSnapshotAtMs = orderedSnapshots[0].capturedAt;
  const openingLagMs = requiredWindowStartMs === null ? 0 : firstSnapshotAtMs - requiredWindowStartMs;
  const openingCoverageIncomplete = requiredWindowStartMs !== null && openingLagMs > safeOpeningLagMs;
  const openingCoverage = {
    requestedWindowStartAt: requiredWindowStartMs === null ? null : new Date(requiredWindowStartMs).toISOString(),
    firstSnapshotAt: new Date(firstSnapshotAtMs).toISOString(),
    openingLagMs: requiredWindowStartMs === null ? null : openingLagMs,
    maxOpeningSnapshotLagMs: safeOpeningLagMs
  };

  for (let index = 1; index < orderedSnapshots.length; index += 1) {
    if (orderedSnapshots[index].capturedAt === orderedSnapshots[index - 1].capturedAt) {
      return resultFailure("duplicate_snapshot_timestamp", { intervals: [], segments: [] });
    }
  }

  const firstMs = orderedSnapshots[0].capturedAt;
  const lastMs = orderedSnapshots[orderedSnapshots.length - 1].capturedAt;
  const datedFlows = [];

  for (const flow of externalFlows) {
    if (!flow || typeof flow !== "object") {
      return resultFailure("invalid_external_flow", { intervals: [], segments: [] });
    }
    const rawDate = Object.prototype.hasOwnProperty.call(flow, "occurredAt")
      ? flow.occurredAt
      : flow.dateTime;
    const occurredAt = timestamp(rawDate);
    if (occurredAt === null) {
      return resultFailure("unavailable_external_flow_date", { intervals: [], segments: [] });
    }
    if (occurredAt > lastMs) {
      return resultFailure("external_flow_after_last_snapshot", { intervals: [], segments: [] });
    }
    // Flows at or before the first valuation are already reflected in that
    // opening snapshot; only flows after it belong to the measured series.
    if (occurredAt < firstMs) continue;
    datedFlows.push({ flow, occurredAt });
  }

  const safeMaxIntervalDays = typeof maxIntervalDays === "number" &&
    Number.isFinite(maxIntervalDays) && maxIntervalDays > 0
    ? maxIntervalDays
    : 2;
  const intervals = [];
  const segments = [];
  let activeSegment = null;
  let segmentFactor = 1;

  for (let index = 1; index < orderedSnapshots.length; index += 1) {
    const start = orderedSnapshots[index - 1];
    const end = orderedSnapshots[index];

    // (start, end] assigns boundary events to the interval that ends there.
    // The start snapshot is treated as already containing events at its time.
    const intervalDays = (end.capturedAt - start.capturedAt) / 86400000;
    const intervalFlows = datedFlows
      .filter((item) => item.occurredAt > start.capturedAt && item.occurredAt <= end.capturedAt)
      .map((item) => item.flow);

    const result = intervalDays > safeMaxIntervalDays
      ? resultFailure("snapshot_gap_too_large", { maxIntervalDays: safeMaxIntervalDays })
      : computeModifiedDietz({
          startSnapshot: start.snapshot,
          endSnapshot: end.snapshot,
          externalFlows: intervalFlows,
          historyComplete: true
        });

    if (!result.ok) {
      intervals.push({
        ...result,
        startAt: new Date(start.capturedAt).toISOString(),
        endAt: new Date(end.capturedAt).toISOString(),
        intervalDays: Number(intervalDays.toFixed(6)),
        segmentId: null,
        linkedReturnPct: null
      });
      activeSegment = null;
      segmentFactor = 1;
      continue;
    }

    if (!activeSegment || activeSegment.currency !== result.currency) {
      activeSegment = {
        segmentId: segments.length + 1,
        currency: result.currency,
        startAt: result.startAt,
        endAt: result.endAt,
        intervalCount: 0,
        returnPct: 0
      };
      segments.push(activeSegment);
      segmentFactor = 1;
    }

    segmentFactor *= (1 + result.returnDecimal);
    const linkedReturnPct = (segmentFactor - 1) * 100;
    activeSegment.endAt = result.endAt;
    activeSegment.intervalCount += 1;
    activeSegment.returnPct = linkedReturnPct;

    intervals.push({
      ...result,
      intervalDays: Number(intervalDays.toFixed(6)),
      segmentId: activeSegment.segmentId,
      linkedReturnPct
    });
  }

  const allComparable = intervals.length > 0 && intervals.every((interval) => interval.ok);
  const currencies = new Set(intervals.filter((interval) => interval.ok).map((interval) => interval.currency));
  const estimatedFxFlowCount = intervals.reduce((total, interval) =>
    total + Number(interval.estimatedFxFlowCount || 0), 0);
  // A single valid linked segment can be reported even when the requested
  // window has an opening gap or a later gap. The UI must label that result
  // Partial and display the actual covered interval rather than hiding it.
  const onlySegment = segments.length === 1 ? segments[0] : null;
  const overallReturnPct = allComparable && onlySegment && currencies.size === 1
    ? onlySegment.returnPct
    : null;
  const completeCoverage = allComparable && currencies.size === 1 &&
    !openingCoverageIncomplete && estimatedFxFlowCount === 0;
  const reason = openingCoverageIncomplete
    ? "snapshot_period_coverage_incomplete"
    : (!allComparable ? "one_or_more_intervals_not_comparable"
      : (estimatedFxFlowCount > 0 ? "estimated_fx_reference_flows" : null));
  const coverageStartAt = onlySegment?.startAt || null;
  const coverageEndAt = onlySegment?.endAt || null;
  const coverageDays = coverageStartAt && coverageEndAt
    ? Number(((Date.parse(coverageEndAt) - Date.parse(coverageStartAt)) / 86400000).toFixed(3))
    : null;

  return {
    ok: Number.isFinite(overallReturnPct),
    status: completeCoverage ? "complete" : "partial",
    reason,
    ...openingCoverage,
    coverageStartAt,
    coverageEndAt,
    coverageDays,
    intervalCount: intervals.length,
    maxIntervalDays: safeMaxIntervalDays,
    comparableIntervalCount: intervals.filter((interval) => interval.ok).length,
    estimatedFxFlowCount,
    currency: currencies.size === 1 ? [...currencies][0] : null,
    overallReturnPct,
    intervals,
    segments
  };
}
