const DEFAULT_MONTH_WINDOW = 12;
const MAX_MONTH_WINDOW = 36;

function toTimestamp(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Date.parse(value);
  return NaN;
}

function toFiniteAmount(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

/**
 * Groups already-converted dividend income by month for a compact chart.
 * Only months with actual dated records are returned; missing months are not
 * invented as zero. Missing dates and invalid amounts are counted separately.
 */
export function buildMonthlyDividendSeries(records = [], options = {}) {
  const rows = Array.isArray(records) ? records : [];
  const timestamp = toTimestamp(options.now ?? Date.now());
  const requestedWindow = Number(options.months ?? DEFAULT_MONTH_WINDOW);
  const monthWindow = Number.isSafeInteger(requestedWindow)
    ? Math.max(1, Math.min(MAX_MONTH_WINDOW, requestedWindow))
    : DEFAULT_MONTH_WINDOW;

  if (!Number.isFinite(timestamp)) {
    return {
      ok: false,
      reason: "invalid_reference_time",
      monthWindow,
      buckets: [],
      recordCount: 0,
      invalidDateCount: rows.length,
      invalidAmountCount: 0,
      maxMagnitude: null
    };
  }

  const now = new Date(timestamp);
  const firstMonth = new Date(now.getFullYear(), now.getMonth() - monthWindow + 1, 1);
  const firstMonthMs = firstMonth.getTime();
  const buckets = new Map();
  let recordCount = 0;
  let invalidDateCount = 0;
  let invalidAmountCount = 0;

  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      invalidDateCount += 1;
      continue;
    }

    const recordTime = toTimestamp(row.paidOn);
    if (!Number.isFinite(recordTime)) {
      invalidDateCount += 1;
      continue;
    }
    if (recordTime < firstMonthMs || recordTime > timestamp) continue;

    const amount = toFiniteAmount(row.amount);
    if (amount === null) {
      invalidAmountCount += 1;
      continue;
    }

    const date = new Date(recordTime);
    const year = date.getFullYear();
    const month = date.getMonth();
    const key = year + "-" + String(month + 1).padStart(2, "0");
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        year,
        month: month + 1,
        label: new Intl.DateTimeFormat("es-ES", {
          month: "short",
          year: "2-digit"
        }).format(new Date(year, month, 1)),
        amount: 0,
        records: 0
      };
      buckets.set(key, bucket);
    }
    bucket.amount += amount;
    bucket.records += 1;
    recordCount += 1;
  }

  const sortedBuckets = [...buckets.values()].sort((a, b) =>
    a.year - b.year || a.month - b.month
  );
  const maxMagnitude = sortedBuckets.reduce(
    (max, bucket) => Math.max(max, Math.abs(bucket.amount)),
    0
  );

  return {
    ok: true,
    monthWindow,
    startAt: firstMonth.toISOString(),
    endAt: now.toISOString(),
    buckets: sortedBuckets,
    recordCount,
    monthCount: sortedBuckets.length,
    invalidDateCount,
    invalidAmountCount,
    maxMagnitude
  };
}

