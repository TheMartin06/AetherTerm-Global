import { buildPerformanceLedger } from "./performance-ledger.js";
import { buildModifiedDietzSeries } from "./modified-dietz.js";

function currencyCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

function readSnapshotTimestamp(snapshot) {
  if (typeof snapshot?.capturedAt !== "string" || !snapshot.capturedAt.trim()) return null;
  const milliseconds = Date.parse(snapshot.capturedAt);
  return Number.isFinite(milliseconds) ? milliseconds : null;
}

export function normalizeFreshTerminalValuation(value, { now = Date.now(), maxAgeMs = 5 * 60 * 1000 } = {}) {
  if (!value || typeof value !== "object" || value.dataStatus !== "complete") return null;
  if (typeof now !== "number" || !Number.isFinite(now)) return null;
  const safeMaxAgeMs = typeof maxAgeMs === "number" && Number.isFinite(maxAgeMs) && maxAgeMs >= 0
    ? maxAgeMs
    : 5 * 60 * 1000;
  const capturedAt = readSnapshotTimestamp(value);
  const total = typeof value.total === "number"
    ? value.total
    : (typeof value.total === "string" && value.total.trim() !== "" ? Number(value.total) : NaN);
  const currency = currencyCode(value.currency);
  if (capturedAt === null || !Number.isFinite(total) || total < 0 || !currency) return null;
  const ageMs = now - capturedAt;
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > safeMaxAgeMs) return null;
  return {
    capturedAt: new Date(capturedAt).toISOString(),
    total,
    currency,
    dataStatus: "complete",
    source: typeof value.source === "string" && value.source.trim()
      ? value.source.trim()
      : "current_account_valuation"
  };
}
function notComparable(reason, extra = {}) {
  return {
    ok: false,
    status: "not_comparable",
    reason,
    ...extra
  };
}

/**
 * Orchestrates the normalized ledger, Modified Dietz series and optional XIRR.
 *
 * The caller must explicitly confirm that the entire Trading 212 transaction
 * history has loaded. DEPOSIT/WITHDRAW movements are treated as cash flows
 * into or out of the measured Invest account. A signed TRANSFER is treated as
 * an account-level Invest inflow/outflow; its positive or negative amount
 * provides direction, but the API record does not identify the counterparty.
 * XIRR requires complete, converted lifetime cash flows, so unknown transaction
 * types and movements without verifiable dates remain relevant to its result.
 * Modified Dietz scopes dated issues to the selected snapshot window; an
 * undated movement stays in scope because it cannot be located safely. Flows
 * after the last available valuation are rejected rather than calculated
 * against a stale terminal value.
 *
 * The XIRR calculator is injected so this module remains pure and can share
 * the application's tested calculator without duplicating its implementation.
 * No database writes or broker calls are performed here.
 */
export function buildPortfolioPerformanceAttribution({
  accountCurrency,
  transactions = [],
  dividends = [],
  orders = [],
  snapshots = [],
  terminalValuation = null,
  transactionsComplete = false,
  dividendsComplete = false,
  ordersComplete = false,
  snapshotsComplete = false,
  incomeComponentsReconciled = false,
  computeXirr = null,
  evaluateXirr = null,
  maxIntervalDays = 2,
  snapshotPeriodStartAt = null,
  snapshotOpeningToleranceMs = 3 * 60 * 60 * 1000
} = {}) {
  const baseCurrency = currencyCode(accountCurrency);
  if (!baseCurrency) {
    return notComparable("invalid_account_currency", {
      ledger: null,
      modifiedDietz: null,
      xirr: null
    });
  }

  const ledger = buildPerformanceLedger({
    accountCurrency: baseCurrency,
    transactions,
    dividends,
    orders
  });

  const externalEvents = ledger.entries.filter((entry) =>
    (entry.externalFlowDirection === "contribution_in" ||
      entry.externalFlowDirection === "withdrawal_out") &&
    entry.originalAmount !== 0
  );
  const accountTransferEvents = ledger.entries.filter((entry) =>
    entry.kind === "internal_account_transfer" && entry.originalAmount !== 0
  );
  // Ledger entries are already sorted by source timestamp. Rebuild the combined
  // cash-flow series from that source order rather than concatenating categories
  // (which would place every DEPOSIT/WITHDRAW before all TRANSFER rows).
  const portfolioFlowEvents = ledger.entries.filter((entry) =>
    (entry.externalFlowDirection === "contribution_in" ||
      entry.externalFlowDirection === "withdrawal_out" ||
      entry.kind === "internal_account_transfer") &&
    entry.originalAmount !== 0
  );

  const unresolvedExternalFlows = externalEvents.filter((entry) =>
    entry.investorCashFlow === null ||
    entry.portfolioCashFlow === null ||
    entry.occurredAt === null ||
    entry.accountCurrency !== baseCurrency
  );
  const unresolvedAccountTransfers = accountTransferEvents.filter((entry) =>
    entry.investorCashFlow === null ||
    entry.portfolioCashFlow === null ||
    entry.occurredAt === null ||
    entry.accountCurrency !== baseCurrency ||
    (entry.accountTransferDirection !== "transfer_in" && entry.accountTransferDirection !== "transfer_out")
  );
  // Cause counters may overlap: they describe data-quality defects, not unique rows.
  const externalFlowMissingAmountCount = externalEvents.filter((entry) =>
    entry.originalAmount === null || entry.originalAmount === undefined
  ).length;
  const externalFlowMissingDateCount = externalEvents.filter((entry) =>
    entry.occurredAt === null
  ).length;
  const externalFlowMissingCurrencyCount = externalEvents.filter((entry) =>
    entry.originalCurrency === null
  ).length;
  const externalFlowMissingConversionCount = externalEvents.filter((entry) =>
    entry.originalAmount !== null && entry.originalAmount !== undefined &&
    entry.originalCurrency !== null &&
    (entry.accountAmount === null || entry.accountCurrency !== baseCurrency)
  ).length;
  const accountTransferMissingAmountCount = accountTransferEvents.filter((entry) =>
    entry.originalAmount === null || entry.originalAmount === undefined
  ).length;
  const accountTransferMissingDateCount = accountTransferEvents.filter((entry) =>
    entry.occurredAt === null
  ).length;
  const accountTransferMissingCurrencyCount = accountTransferEvents.filter((entry) =>
    entry.originalCurrency === null
  ).length;
  const accountTransferMissingConversionCount = accountTransferEvents.filter((entry) =>
    entry.originalAmount !== null && entry.originalAmount !== undefined &&
    entry.originalCurrency !== null &&
    (entry.accountAmount === null || entry.accountCurrency !== baseCurrency)
  ).length;

  const unreliableExternalFlows = externalEvents.filter((entry) => entry.sourceIdReliable !== true);
  const unreliableAccountTransfers = accountTransferEvents.filter((entry) => entry.sourceIdReliable !== true);
  const externalIdentityCounts = new Map();
  for (const entry of externalEvents) {
    if (entry.sourceIdReliable !== true) continue;
    const identity = `${entry.source}:${entry.sourceId}`;
    externalIdentityCounts.set(identity, (externalIdentityCounts.get(identity) || 0) + 1);
  }
  const duplicateExternalFlowIdentityCount = externalEvents.filter((entry) => {
    if (entry.sourceIdReliable !== true) return false;
    return externalIdentityCounts.get(`${entry.source}:${entry.sourceId}`) > 1;
  }).length;
  const transferIdentityCounts = new Map();
  for (const entry of accountTransferEvents) {
    if (entry.sourceIdReliable !== true) continue;
    const identity = `${entry.source}:${entry.sourceId}`;
    transferIdentityCounts.set(identity, (transferIdentityCounts.get(identity) || 0) + 1);
  }
  const duplicateInternalTransferIdentityCount = accountTransferEvents.filter((entry) => {
    if (entry.sourceIdReliable !== true) return false;
    return transferIdentityCounts.get(`${entry.source}:${entry.sourceId}`) > 1;
  }).length;
  const sourceIdentityCounts = new Map();
  for (const entry of ledger.entries) {
    if (entry.sourceIdReliable !== true) continue;
    const identity = `${entry.source}:${entry.sourceId}`;
    sourceIdentityCounts.set(identity, (sourceIdentityCounts.get(identity) || 0) + 1);
  }
  const duplicateComponentSourceRecordCount = ledger.entries.filter((entry) => {
    if (entry.sourceIdReliable !== true) return false;
    return sourceIdentityCounts.get(`${entry.source}:${entry.sourceId}`) > 1;
  }).length;
  const unreliableComponentSourceIdCount = ledger.entries.filter((entry) => entry.sourceIdReliable !== true).length;
  const ambiguousTransactions = ledger.entries.filter((entry) =>
    entry.kind === "unclassified_transaction"
  );
  const unreconciledFees = ledger.entries.filter((entry) =>
    entry.kind === "fee" && !String(entry.feeReconciliation?.status || "").startsWith("matched_")
  ).length;
  const componentIncompleteEntryIds = new Set();
  for (const entry of ledger.entries) {
    const hasUnconvertedSourceAmount = entry.originalAmount !== null && entry.originalAmount !== undefined &&
      entry.originalCurrency && entry.accountAmount === null;
    const hasUnconvertedFillCashImpact = entry.cashImpactAmount !== null && entry.cashImpactAmount !== undefined &&
      entry.cashImpactCurrency && entry.cashImpactAccountAmount === null;
    const hasUnreconciledTradePnl = entry.kind === "trade_execution" &&
      entry.realizedPnlAccountAmount === null;
    const hasIncompleteDividendBreakdown = entry.kind === "dividend_income" && (
      entry.grossAmount === null || entry.grossAmount === undefined ||
      entry.grossCurrency === null ||
      entry.withholdingAmount === null || entry.withholdingAmount === undefined ||
      entry.withholdingCurrency === null
    );
    const hasDuplicateSourceIdentity = entry.sourceIdReliable === true &&
      sourceIdentityCounts.get(`${entry.source}:${entry.sourceId}`) > 1;
    const hasUnreliableSourceIdentity = entry.sourceIdReliable !== true;
    if (entry.dataStatus !== "complete" ||
        (entry.kind === "fee" && !String(entry.feeReconciliation?.status || "").startsWith("matched_")) ||
        entry.kind === "return_of_capital_distribution" ||
        entry.kind === "tax_adjustment_distribution" ||
        hasUnconvertedSourceAmount || hasUnconvertedFillCashImpact ||
        hasUnreconciledTradePnl || hasIncompleteDividendBreakdown ||
        hasDuplicateSourceIdentity || hasUnreliableSourceIdentity) {
      componentIncompleteEntryIds.add(entry.id);
    }
  }

  const flowIssues = [];
  if (transactionsComplete !== true) flowIssues.push("incomplete_external_flow_history");
  if (unresolvedExternalFlows.length) flowIssues.push("unresolved_external_flows");
  if (unresolvedAccountTransfers.length) flowIssues.push("unresolved_internal_account_transfers");
  if (unreliableExternalFlows.length) flowIssues.push("unreliable_external_flow_identity");
  if (unreliableAccountTransfers.length) flowIssues.push("unreliable_internal_transfer_identity");
  if (duplicateExternalFlowIdentityCount) flowIssues.push("duplicate_external_flow_identity");
  if (duplicateInternalTransferIdentityCount) flowIssues.push("duplicate_internal_transfer_identity");
  if (ambiguousTransactions.length) flowIssues.push("ambiguous_transaction_types");

  const flowHistoryComplete = flowIssues.length === 0;
  const estimatedFxFlowCount = portfolioFlowEvents.filter((entry) =>
    entry.fxEstimated === true || entry.fxSource === "ecb_daily_reference_estimate"
  ).length;
  const estimatedFxComponentCount = ledger.entries.filter((entry) =>
    entry.fxEstimated === true || entry.fxSource === "ecb_daily_reference_estimate"
  ).length;
  const portfolioFlows = portfolioFlowEvents.map((entry) => ({
    portfolioCashFlow: entry.portfolioCashFlow,
    accountCurrency: entry.accountCurrency,
    occurredAt: entry.occurredAt,
    sourceId: entry.sourceId,
    source: entry.source,
    fxSource: entry.fxSource || null,
    fxEstimated: entry.fxEstimated === true
  }));

  // Close the latest historical Modified Dietz interval with the current broker
  // valuation when it is complete, in the same currency and newer than history.
  // This includes deposits/withdrawals since the last daily snapshot without
  // changing or persisting the historical snapshot series.
  const dietzSnapshots = Array.isArray(snapshots) ? [...snapshots] : [];
  let modifiedDietzUsesTerminalValuation = false;
  const terminalValuationTimestamp = readSnapshotTimestamp(terminalValuation);
  if (terminalValuationTimestamp !== null &&
      terminalValuation?.dataStatus === "complete" &&
      currencyCode(terminalValuation?.currency) === baseCurrency) {
    const matchingIndexes = [];
    let latestHistoricalTimestamp = null;
    for (let index = 0; index < dietzSnapshots.length; index += 1) {
      const snapshotTimestamp = readSnapshotTimestamp(dietzSnapshots[index]);
      if (snapshotTimestamp === null) continue;
      if (snapshotTimestamp === terminalValuationTimestamp) matchingIndexes.push(index);
      if (latestHistoricalTimestamp === null || snapshotTimestamp > latestHistoricalTimestamp) {
        latestHistoricalTimestamp = snapshotTimestamp;
      }
    }

    if (latestHistoricalTimestamp === null || terminalValuationTimestamp > latestHistoricalTimestamp) {
      dietzSnapshots.push(terminalValuation);
      modifiedDietzUsesTerminalValuation = true;
    } else if (terminalValuationTimestamp === latestHistoricalTimestamp && matchingIndexes.length === 1) {
      // A live valuation for the exact same instant supersedes the stored row;
      // keep one timestamp so the series never double-counts the boundary.
      dietzSnapshots[matchingIndexes[0]] = terminalValuation;
      modifiedDietzUsesTerminalValuation = true;
    }
  }

  const dietzSnapshotTimestamps = dietzSnapshots
    .map(readSnapshotTimestamp)
    .filter((timestamp) => timestamp !== null);
  const dietzWindowStart = dietzSnapshotTimestamps.length
    ? Math.min(...dietzSnapshotTimestamps)
    : null;
  const isRelevantToDietzWindow = (entry) => {
    if (dietzWindowStart === null) return true;
    if (typeof entry?.occurredAt !== "string" || !entry.occurredAt.trim()) return true;
    const occurredAt = Date.parse(entry.occurredAt);
    if (!Number.isFinite(occurredAt)) return true;
    // The opening valuation already contains movements at or before its timestamp.
    // Keep later movements even when they post-date the last snapshot: the series
    // must reject them rather than silently calculate with a stale terminal value.
    return occurredAt > dietzWindowStart;
  };

  const dietzExternalEvents = externalEvents.filter(isRelevantToDietzWindow);
  const dietzAccountTransferEvents = accountTransferEvents.filter(isRelevantToDietzWindow);
  const dietzPortfolioFlowEvents = portfolioFlowEvents.filter(isRelevantToDietzWindow);
  const dietzUnresolvedExternalFlows = unresolvedExternalFlows.filter(isRelevantToDietzWindow);
  const dietzUnresolvedAccountTransfers = unresolvedAccountTransfers.filter(isRelevantToDietzWindow);
  const dietzUnreliableExternalFlows = unreliableExternalFlows.filter(isRelevantToDietzWindow);
  const dietzUnreliableAccountTransfers = unreliableAccountTransfers.filter(isRelevantToDietzWindow);
  const dietzDuplicateExternalFlowIdentityCount = dietzExternalEvents.filter((entry) => {
    if (entry.sourceIdReliable !== true) return false;
    return externalIdentityCounts.get(`${entry.source}:${entry.sourceId}`) > 1;
  }).length;
  const dietzDuplicateInternalTransferIdentityCount = dietzAccountTransferEvents.filter((entry) => {
    if (entry.sourceIdReliable !== true) return false;
    return transferIdentityCounts.get(`${entry.source}:${entry.sourceId}`) > 1;
  }).length;
  const dietzAmbiguousTransactions = ambiguousTransactions.filter(isRelevantToDietzWindow);

  const dietzFlowIssues = [];
  if (transactionsComplete !== true) dietzFlowIssues.push("incomplete_external_flow_history");
  if (dietzUnresolvedExternalFlows.length) dietzFlowIssues.push("unresolved_external_flows");
  if (dietzUnresolvedAccountTransfers.length) dietzFlowIssues.push("unresolved_internal_account_transfers");
  if (dietzUnreliableExternalFlows.length) dietzFlowIssues.push("unreliable_external_flow_identity");
  if (dietzUnreliableAccountTransfers.length) dietzFlowIssues.push("unreliable_internal_transfer_identity");
  if (dietzDuplicateExternalFlowIdentityCount) dietzFlowIssues.push("duplicate_external_flow_identity");
  if (dietzDuplicateInternalTransferIdentityCount) dietzFlowIssues.push("duplicate_internal_transfer_identity");
  if (dietzAmbiguousTransactions.length) dietzFlowIssues.push("ambiguous_transaction_types");

  const dietzFlowDiagnostics = {
    accountCurrency: baseCurrency,
    externalFlowCount: dietzExternalEvents.length,
    unresolvedExternalFlowCount: dietzUnresolvedExternalFlows.length,
    externalFlowMissingAmountCount: dietzExternalEvents.filter((entry) =>
      entry.originalAmount === null || entry.originalAmount === undefined
    ).length,
    externalFlowMissingDateCount: dietzExternalEvents.filter((entry) =>
      entry.occurredAt === null
    ).length,
    externalFlowMissingCurrencyCount: dietzExternalEvents.filter((entry) =>
      entry.originalCurrency === null
    ).length,
    externalFlowMissingConversionCount: dietzExternalEvents.filter((entry) =>
      entry.originalAmount !== null && entry.originalAmount !== undefined &&
      entry.originalCurrency !== null &&
      (entry.accountAmount === null || entry.accountCurrency !== baseCurrency)
    ).length,
    unreliableExternalFlowIdentityCount: dietzUnreliableExternalFlows.length,
    duplicateExternalFlowIdentityCount: dietzDuplicateExternalFlowIdentityCount,
    internalAccountTransferCount: dietzAccountTransferEvents.length,
    unresolvedAccountTransferCount: dietzUnresolvedAccountTransfers.length,
    accountTransferMissingAmountCount: dietzAccountTransferEvents.filter((entry) =>
      entry.originalAmount === null || entry.originalAmount === undefined
    ).length,
    accountTransferMissingDateCount: dietzAccountTransferEvents.filter((entry) =>
      entry.occurredAt === null
    ).length,
    accountTransferMissingCurrencyCount: dietzAccountTransferEvents.filter((entry) =>
      entry.originalCurrency === null
    ).length,
    accountTransferMissingConversionCount: dietzAccountTransferEvents.filter((entry) =>
      entry.originalAmount !== null && entry.originalAmount !== undefined &&
      entry.originalCurrency !== null &&
      (entry.accountAmount === null || entry.accountCurrency !== baseCurrency)
    ).length,
    unreliableInternalTransferIdentityCount: dietzUnreliableAccountTransfers.length,
    duplicateInternalTransferIdentityCount: dietzDuplicateInternalTransferIdentityCount,
    ambiguousTransactionCount: dietzAmbiguousTransactions.length
  };
  const dietzHistoryComplete = dietzFlowIssues.length === 0;
  const dietzPortfolioFlows = dietzPortfolioFlowEvents.map((entry) => ({
    portfolioCashFlow: entry.portfolioCashFlow,
    accountCurrency: entry.accountCurrency,
    occurredAt: entry.occurredAt,
    sourceId: entry.sourceId,
    source: entry.source,
    fxSource: entry.fxSource || null,
    fxEstimated: entry.fxEstimated === true
  }));

  const hasIncomeComponents = ledger.entries.some((entry) =>
    entry.kind === "dividend_income" ||
    entry.kind === "cash_interest" ||
    entry.kind === "securities_lending_income"
  );
  const incomeReconciliationComplete = !hasIncomeComponents || incomeComponentsReconciled === true;

  const modifiedDietz = buildModifiedDietzSeries({
    snapshots: dietzSnapshots,
    externalFlows: dietzPortfolioFlows,
    historyComplete: dietzHistoryComplete,
    snapshotHistoryComplete: snapshotsComplete,
    maxIntervalDays,
    requiredWindowStartAt: snapshotPeriodStartAt,
    maxOpeningSnapshotLagMs: snapshotOpeningToleranceMs
  });

  const orderedSnapshots = Array.isArray(snapshots)
    ? snapshots.map((snapshot) => ({
        snapshot,
        timestamp: readSnapshotTimestamp(snapshot)
      })).sort((a, b) => {
        if (a.timestamp === null && b.timestamp !== null) return 1;
        if (a.timestamp !== null && b.timestamp === null) return -1;
        return (a.timestamp ?? 0) - (b.timestamp ?? 0);
      })
    : [];
  const latestHistorical = orderedSnapshots.length ? orderedSnapshots[orderedSnapshots.length - 1] : null;
  const historicalTerminal = snapshotsComplete === true ? latestHistorical : null;
  const suppliedTerminalTimestamp = readSnapshotTimestamp(terminalValuation);
  const latestHistoricalTimestamp = latestHistorical?.timestamp ?? null;
  const suppliedTerminalIsCurrent = terminalValuation &&
    typeof terminalValuation === "object" &&
    suppliedTerminalTimestamp !== null &&
    (latestHistoricalTimestamp === null || suppliedTerminalTimestamp >= latestHistoricalTimestamp);
  const terminalSnapshot = suppliedTerminalIsCurrent
    ? terminalValuation
    : historicalTerminal?.snapshot ?? null;
  const terminalValuationUsed = Boolean(suppliedTerminalIsCurrent);
  const terminalTimestamp = readSnapshotTimestamp(terminalSnapshot);

  let xirr = null;
  let xirrStatus = "not_available";
  let xirrReason = null;
  let xirrDiagnostics = null;

  if (!flowHistoryComplete) {
    xirrStatus = "not_comparable";
    xirrReason = flowIssues.join(",");
  } else if (typeof evaluateXirr !== "function" && typeof computeXirr !== "function") {
    xirrStatus = "not_available";
    xirrReason = "xirr_calculator_not_supplied";
  } else if (!terminalSnapshot || terminalTimestamp === null) {
    xirrStatus = "not_comparable";
    xirrReason = latestHistorical?.snapshot?.dataStatus !== "complete" && latestHistorical !== null
      ? "incomplete_terminal_snapshot"
      : (snapshotsComplete === true ? "invalid_terminal_snapshot" : "incomplete_snapshot_history");
  } else if (terminalSnapshot?.dataStatus !== "complete") {
    xirrStatus = "not_comparable";
    xirrReason = "incomplete_terminal_snapshot";
  } else if (portfolioFlowEvents.some((entry) => Date.parse(entry.occurredAt) > terminalTimestamp)) {
    xirrStatus = "not_comparable";
    xirrReason = "portfolio_flow_after_terminal_snapshot";
  } else if (currencyCode(terminalSnapshot?.currency) !== baseCurrency) {
    xirrStatus = "not_comparable";
    xirrReason = "terminal_snapshot_currency_mismatch";
  } else if (typeof terminalSnapshot?.total !== "number" &&
      !(typeof terminalSnapshot?.total === "string" && terminalSnapshot.total.trim() !== "")) {
    xirrStatus = "not_comparable";
    xirrReason = "missing_terminal_value";
  } else {
    const terminalValue = Number(terminalSnapshot.total);
    if (!Number.isFinite(terminalValue) || terminalValue <= 0) {
      xirrStatus = "not_comparable";
      xirrReason = "invalid_terminal_value";
    } else {
      const cashFlows = portfolioFlowEvents.map((entry) => ({
        amount: entry.investorCashFlow,
        dateTime: entry.occurredAt
      }));
      try {
        const terminalDate = new Date(terminalTimestamp).toISOString();
        const evaluation = typeof evaluateXirr === "function"
          ? evaluateXirr(cashFlows, terminalValue, terminalDate)
          : null;
        const candidate = evaluation && typeof evaluation === "object"
          ? evaluation.value
          : computeXirr(cashFlows, terminalValue, terminalDate);
        if (typeof candidate === "number" && Number.isFinite(candidate)) {
          xirr = candidate;
          xirrStatus = estimatedFxFlowCount > 0 ? "estimated" : "complete";
        } else {
          xirrStatus = "not_computable";
          xirrReason = evaluation?.reason || "no_unique_xirr_root_or_insufficient_flows";
          xirrDiagnostics = evaluation?.diagnostics || null;
        }
      } catch {
        xirrStatus = "not_computable";
        xirrReason = "xirr_calculation_failed";
        xirrDiagnostics = null;
      }
    }
  }

  return {
    ok: flowHistoryComplete && (modifiedDietz.ok || xirrStatus === "complete" || xirrStatus === "estimated"),
    status: flowHistoryComplete && modifiedDietz.status === "complete" && xirrStatus === "complete"
      ? "complete"
      : "partial",
    accountCurrency: baseCurrency,
    flowHistoryComplete,
    flowIssues,
    externalFlowCount: externalEvents.length,
    unresolvedExternalFlowCount: unresolvedExternalFlows.length,
    externalFlowMissingAmountCount,
    externalFlowMissingDateCount,
    externalFlowMissingCurrencyCount,
    externalFlowMissingConversionCount,
    unreliableExternalFlowIdentityCount: unreliableExternalFlows.length,
    duplicateExternalFlowIdentityCount,
    internalAccountTransferCount: accountTransferEvents.length,
    unresolvedAccountTransferCount: unresolvedAccountTransfers.length,
    accountTransferMissingAmountCount,
    accountTransferMissingDateCount,
    accountTransferMissingCurrencyCount,
    accountTransferMissingConversionCount,
    unreliableInternalTransferIdentityCount: unreliableAccountTransfers.length,
    duplicateInternalTransferIdentityCount,
    portfolioFlowCount: portfolioFlowEvents.length,
    duplicateComponentSourceRecordCount,
    unreliableComponentSourceIdCount,
    ambiguousTransactionCount: ambiguousTransactions.length,
    unreconciledFeeCount: unreconciledFees,
    reconciledFeeCount: ledger.summary.reconciledFeeCount || 0,
    ambiguousFeeCount: ledger.summary.ambiguousFeeCount || 0,
    executionCosts: {
      status: ledger.summary.executionTaxStatus,
      accountCurrency: baseCurrency,
      executionTaxAccountAmount: ledger.summary.executionTaxAccountAmount,
      executionTaxRecordCount: ledger.summary.executionTaxRecordCount,
      executionTaxByName: ledger.summary.executionTaxByName,
      executionTaxForeignCount: ledger.summary.executionTaxForeignCount,
      executionTaxForeignByCurrency: ledger.summary.executionTaxForeignByCurrency,
      executionTaxMissingCount: ledger.summary.executionTaxMissingCount,
      executionTaxFillsWithoutTaxesFieldCount: ledger.summary.executionTaxFillsWithoutTaxesFieldCount,
      deduplicatedFeeRowCount: ledger.summary.executionTaxDeduplicatedFeeCount,
      fxConversionFeeAccountAmount: ledger.summary.fxFeeAccountAmount,
      reconciledFxFeeCount: ledger.summary.reconciledFxFeeCount
    },
    componentAttributionStatus: componentIncompleteEntryIds.size === 0 &&
      transactionsComplete === true && dividendsComplete === true && ordersComplete === true &&
      incomeReconciliationComplete
        ? (estimatedFxComponentCount > 0 ? "estimated" : "complete")
        : "partial",
    componentAttributionIncompleteEntryCount: componentIncompleteEntryIds.size,
    estimatedFxComponentCount,
    estimatedFxFlowCount,
    componentHistoryIssues: [
      ...(transactionsComplete === true ? [] : ["incomplete_transaction_history"]),
      ...(dividendsComplete === true ? [] : ["incomplete_dividend_history"]),
      ...(ordersComplete === true ? [] : ["incomplete_order_history"]),
      ...(incomeReconciliationComplete ? [] : ["unreconciled_income_components"])
    ],
    unclassifiedFillCount: ledger.summary.unclassifiedFills,
    nonTradeFillCount: ledger.summary.nonTradeFills,
    ledger,
    modifiedDietz,
    modifiedDietzUsesTerminalValuation,
    modifiedDietzFlowIssues: dietzFlowIssues,
    modifiedDietzFlowDiagnostics: dietzFlowDiagnostics,
    xirr,
    xirrStatus,
    xirrReason,
    xirrDiagnostics,
    terminalValuationUsed,
    terminalSnapshotAt: terminalTimestamp !== null
      ? new Date(terminalTimestamp).toISOString()
      : null
  };
}
