function optionalNonNegativeValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function cleanTicker(position) {
  return typeof position?.t212Ticker === "string"
    ? position.t212Ticker.trim().toUpperCase()
    : "";
}

function mapByTicker(positions) {
  const map = new Map();
  for (const position of positions) {
    const ticker = cleanTicker(position);
    if (!ticker || map.has(ticker)) return null;
    map.set(ticker, position);
  }
  return map;
}

function hasBaseWalletCurrency(position, baseCurrency) {
  const currency = typeof position?.walletCurrency === "string"
    ? position.walletCurrency.trim().toUpperCase()
    : "";
  return /^[A-Z]{3}$/.test(currency) && currency === baseCurrency;
}

function isCompleteSnapshotData(snapshot, positions, baseCurrency) {
  if (snapshot?.dataStatus !== "complete" || !Array.isArray(positions)) return false;

  if (snapshot.positionCount !== undefined) {
    const positionCount = optionalNonNegativeValue(snapshot.positionCount);
    if (positionCount === null || !Number.isInteger(positionCount) || positionCount !== positions.length) {
      return false;
    }
  }

  // Presence and valuation can be complete even when an individual
  // quantity field is missing. Keep known quantities visible per row;
  // quantityChange will remain null unless both sides are available.
  return positions.every((position) =>
    Boolean(cleanTicker(position)) &&
    hasBaseWalletCurrency(position, baseCurrency) &&
    optionalNonNegativeValue(position.positionValueAccount) !== null
  );
}

/**
 * Compares two daily position snapshots without inferring missing holdings
 * as zero unless both snapshots are complete and denominated in the same currency.
 * Value differences describe valuation changes, not investment returns.
 */
export function comparePositionSnapshots(
  currentSnapshot,
  currentPositions,
  previousSnapshot,
  previousPositions
) {
  if (!currentSnapshot || !previousSnapshot) {
    return { ok: false, reason: "missing_snapshot", positions: [] };
  }

  if (currentSnapshot.dataStatus === "error" || previousSnapshot.dataStatus === "error") {
    return { ok: false, reason: "snapshot_error", positions: [] };
  }

  const currentCurrency = typeof currentSnapshot.baseCurrency === "string"
    ? currentSnapshot.baseCurrency.trim().toUpperCase()
    : "";
  const previousCurrency = typeof previousSnapshot.baseCurrency === "string"
    ? previousSnapshot.baseCurrency.trim().toUpperCase()
    : "";
  if (!/^[A-Z]{3}$/.test(currentCurrency) || currentCurrency !== previousCurrency) {
    return { ok: false, reason: "currency_mismatch", positions: [] };
  }

  if (!Array.isArray(currentPositions) || !Array.isArray(previousPositions)) {
    return { ok: false, reason: "invalid_positions", positions: [] };
  }

  const currentMap = mapByTicker(currentPositions);
  const previousMap = mapByTicker(previousPositions);
  if (!currentMap || !previousMap) {
    return { ok: false, reason: "invalid_positions", positions: [] };
  }
  const currentComplete = isCompleteSnapshotData(currentSnapshot, currentPositions, currentCurrency);
  const previousComplete = isCompleteSnapshotData(previousSnapshot, previousPositions, previousCurrency);
  const completeComparison = currentComplete && previousComplete;
  const sumValuedPositions = (positionMap) => {
    let sum = 0;
    for (const position of positionMap.values()) {
      const value = optionalNonNegativeValue(position.positionValueAccount);
      if (value === null) return null;
      sum += value;
      if (!Number.isFinite(sum)) return null;
    }
    return sum;
  };
  const currentPositionsSum = completeComparison ? sumValuedPositions(currentMap) : null;
  const previousPositionsSum = completeComparison ? sumValuedPositions(previousMap) : null;
  const tickers = new Set([...currentMap.keys(), ...previousMap.keys()]);
  const rows = [];

  for (const ticker of tickers) {
    const current = currentMap.get(ticker) || null;
    const previous = previousMap.get(ticker) || null;
    const currentValue = current
      ? (hasBaseWalletCurrency(current, currentCurrency)
        ? optionalNonNegativeValue(current.positionValueAccount)
        : null)
      : completeComparison ? 0 : null;
    const previousValue = previous
      ? (hasBaseWalletCurrency(previous, previousCurrency)
        ? optionalNonNegativeValue(previous.positionValueAccount)
        : null)
      : completeComparison ? 0 : null;
    const currentQuantity = completeComparison
      ? (current ? optionalNonNegativeValue(current.quantity) : 0)
      : null;
    const previousQuantity = completeComparison
      ? (previous ? optionalNonNegativeValue(previous.quantity) : 0)
      : null;
    const quantityChange = currentQuantity !== null && previousQuantity !== null
      ? Number((currentQuantity - previousQuantity).toFixed(8))
      : null;

    const canComparePresence = completeComparison || Boolean(current && previous);
    const delta = currentValue !== null && previousValue !== null && canComparePresence
      ? Number((currentValue - previousValue).toFixed(4))
      : null;
    const deltaPct = delta !== null && previousValue > 0
      ? Number(((delta / previousValue) * 100).toFixed(4))
      : null;
    const previousWeightPct = completeComparison &&
      previousValue !== null && previousPositionsSum !== null && previousPositionsSum > 0
      ? Number(((previousValue / previousPositionsSum) * 100).toFixed(4))
      : null;
    const currentWeightPct = completeComparison &&
      currentValue !== null && currentPositionsSum !== null && currentPositionsSum > 0
      ? Number(((currentValue / currentPositionsSum) * 100).toFixed(4))
      : null;
    const weightChangePp = previousWeightPct !== null && currentWeightPct !== null
      ? Number((currentWeightPct - previousWeightPct).toFixed(4))
      : null;

    let status = "held";
    if (!current || !previous) {
      const remainingValue = current ? currentValue : previousValue;
      status = completeComparison && remainingValue !== null
        ? (current ? "new" : "closed")
        : "not_comparable";
    } else if (delta === null) {
      status = "not_comparable";
    }

    rows.push({
      ticker,
      name: current?.instrumentName || previous?.instrumentName || ticker,
      previousValue,
      currentValue,
      previousQuantity,
      currentQuantity,
      quantityChange,
      delta,
      deltaPct,
      previousWeightPct,
      currentWeightPct,
      weightChangePp,
      status
    });
  }

  rows.sort((a, b) => {
    if (a.delta === null && b.delta !== null) return 1;
    if (a.delta !== null && b.delta === null) return -1;
    return Math.abs(b.delta || 0) - Math.abs(a.delta || 0) || a.ticker.localeCompare(b.ticker);
  });

  const previousSum = optionalNonNegativeValue(previousSnapshot.positionsValueSum);
  const currentSum = optionalNonNegativeValue(currentSnapshot.positionsValueSum);
  const positionsValueSumChange = completeComparison &&
    previousSum !== null && currentSum !== null
    ? Number((currentSum - previousSum).toFixed(4))
    : null;

  return {
    ok: true,
    currency: currentCurrency,
    previousDate: previousSnapshot.snapshotDate || null,
    currentDate: currentSnapshot.snapshotDate || null,
    completeComparison,
    positionsValueSumChange,
    positions: rows
  };
}
