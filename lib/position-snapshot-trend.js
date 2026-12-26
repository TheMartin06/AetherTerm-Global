const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function optionalNonNegativeNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function readSnapshotDate(value) {
  const snapshotDate = typeof value === "string" ? value.trim() : "";
  if (!DATE_PATTERN.test(snapshotDate)) return null;
  const timestamp = Date.parse(snapshotDate + "T00:00:00.000Z");
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== snapshotDate) {
    return null;
  }
  return { snapshotDate, timestamp };
}

function safeDimension(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function buildSeries(rows, key, axis) {
  const segments = [];
  let current = [];
  let previousTimestamp = null;

  const finishSegment = () => {
    if (current.length) segments.push(current);
    current = [];
  };

  for (const row of rows) {
    const value = row[key];
    if (value === null || value === undefined ||
        (previousTimestamp !== null && row.timestamp - previousTimestamp > DAY_MS)) {
      finishSegment();
    }

    if (value !== null && value !== undefined) {
      const x = axis.firstTimestamp === axis.lastTimestamp
        ? (axis.left + axis.right) / 2
        : axis.left + (
            (row.timestamp - axis.firstTimestamp) /
            (axis.lastTimestamp - axis.firstTimestamp)
          ) * (axis.right - axis.left);
      const y = axis.bottom - (value / axis.maxValue) * (axis.bottom - axis.top);
      current.push({
        date: row.snapshotDate,
        value,
        x: Number(x.toFixed(2)),
        y: Number(y.toFixed(2))
      });
    }

    previousTimestamp = row.timestamp;
  }

  finishSegment();
  return segments;
}

/**
 * Builds a gap-aware daily valuation trend.
 *
 * Only values reported in the requested account currency are plotted.
 * Missing, invalid, errored, or currency-mismatched rows create gaps rather
 * than zeros. Long gaps between calendar dates also split the line.
 */
export function buildPositionSnapshotTrend(snapshots, requestedCurrency, options = {}) {
  const rawCurrency = typeof requestedCurrency === "string"
    ? requestedCurrency.trim().toUpperCase()
    : "";
  const currency = CURRENCY_PATTERN.test(rawCurrency) ? rawCurrency : null;
  const width = safeDimension(options.width, 600);
  const height = safeDimension(options.height, 158);
  const left = safeDimension(options.left, 32);
  const right = safeDimension(options.right, width - 32);
  const top = safeDimension(options.top, 14);
  const bottom = safeDimension(options.bottom, height - 46);

  if (!currency || !Array.isArray(snapshots)) {
    return { currency, rows: [], series: { reportedInvestedValue: [], positionsValueSum: [] }, axis: null };
  }

  const byDate = new Map();
  for (const snapshot of snapshots) {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) continue;
    const date = readSnapshotDate(snapshot.snapshotDate);
    if (!date) continue;

    const rawRowCurrency = typeof snapshot.baseCurrency === "string"
      ? snapshot.baseCurrency.trim().toUpperCase()
      : "";
    const currencyMatches = rawRowCurrency === currency;
    const dataStatus = ["complete", "partial", "error"].includes(snapshot.dataStatus)
      ? snapshot.dataStatus
      : "partial";

    const row = {
      snapshotDate: date.snapshotDate,
      timestamp: date.timestamp,
      dataStatus,
      currencyMatches,
      reportedInvestedValue: currencyMatches && dataStatus !== "error"
        ? optionalNonNegativeNumber(snapshot.reportedInvestedValue)
        : null,
      positionsValueSum: currencyMatches && dataStatus !== "error"
        ? optionalNonNegativeNumber(snapshot.positionsValueSum)
        : null
    };
    byDate.set(date.snapshotDate, row);
  }

  const rows = [...byDate.values()].sort((a, b) => a.timestamp - b.timestamp);
  const values = rows.flatMap((row) => [
    row.reportedInvestedValue,
    row.positionsValueSum
  ]).filter((value) => value !== null);
  const rawMaxValue = values.length ? Math.max(...values) : 0;
  const maxValue = rawMaxValue > 0 ? rawMaxValue * 1.08 : 1;
  const firstTimestamp = rows.length ? rows[0].timestamp : 0;
  const lastTimestamp = rows.length ? rows[rows.length - 1].timestamp : 0;
  const axis = rows.length ? {
    width,
    height,
    left,
    right: Math.max(left + 1, right),
    top,
    bottom: Math.max(top + 1, bottom),
    firstTimestamp,
    lastTimestamp,
    maxValue,
    labelMaxValue: rawMaxValue,
    currency
  } : null;

  return {
    currency,
    rows,
    axis,
    series: axis ? {
      reportedInvestedValue: buildSeries(rows, "reportedInvestedValue", axis),
      positionsValueSum: buildSeries(rows, "positionsValueSum", axis)
    } : {
      reportedInvestedValue: [],
      positionsValueSum: []
    }
  };
}


/**
 * Summarizes the observed reported-invested-value series using complete,
 * same-currency snapshots only. The delta is a valuation change, not a return:
 * contributions, withdrawals, purchases and sales can all affect it.
 */
export function summarizePositionSnapshotTrend(trend) {
  const currency = typeof trend?.currency === "string"
    ? trend.currency.trim().toUpperCase()
    : "";
  if (!CURRENCY_PATTERN.test(currency) || !Array.isArray(trend?.rows)) {
    return {
      available: false,
      currency: null,
      completeSnapshotCount: 0,
      firstDate: null,
      lastDate: null,
      firstValue: null,
      lastValue: null,
      change: null,
      changePct: null
    };
  }

  const completeRows = trend.rows.filter((row) =>
    row?.dataStatus === "complete" &&
    row.currencyMatches === true &&
    optionalNonNegativeNumber(row.reportedInvestedValue) !== null
  );
  if (!completeRows.length) {
    return {
      available: false,
      currency,
      completeSnapshotCount: 0,
      firstDate: null,
      lastDate: null,
      firstValue: null,
      lastValue: null,
      change: null,
      changePct: null
    };
  }

  const first = completeRows[0];
  const last = completeRows[completeRows.length - 1];
  const firstValue = optionalNonNegativeNumber(first.reportedInvestedValue);
  const lastValue = optionalNonNegativeNumber(last.reportedInvestedValue);
  const hasTwoObservations = completeRows.length >= 2;
  const change = hasTwoObservations
    ? Math.round(((lastValue - firstValue) + Number.EPSILON) * 100) / 100
    : null;
  const rawChangePct = change !== null && firstValue > 0
    ? (change / firstValue) * 100
    : null;
  const changePct = rawChangePct !== null
    ? Math.round((rawChangePct + Number.EPSILON) * 100) / 100
    : null;

  return {
    available: true,
    currency,
    completeSnapshotCount: completeRows.length,
    firstDate: first.snapshotDate,
    lastDate: last.snapshotDate,
    firstValue,
    lastValue,
    change,
    changePct
  };
}
