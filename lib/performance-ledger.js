const KNOWN_NON_TRADE_FILL_TYPES = new Set([
  "STOCK_SPLIT",
  "STOCK_DISTRIBUTION",
  "FOP",
  "FOP_CORRECTION",
  "CUSTOM_STOCK_DISTRIBUTION",
  "EQUITY_RIGHTS",
  "SCRIP_STOCK_DIVIDENDS",
  "STOCK_DIVIDENDS",
  "STOCK_ACQUISITION",
  "CASH_AND_STOCK_ACQUISITION",
  "SPIN_OFF"
]);
const NON_INCOME_DISTRIBUTION_TYPES = new Set([
  "RETURN_OF_CAPITAL_NON_US",
  "RETURN_OF_CAPITAL_NON_US_MANUFACTURED_PAYMENT",
  "RETURN_OF_CAPITAL",
  "RETURN_OF_CAPITAL_MANUFACTURED_PAYMENT",
  "DEMERGER",
  "DEMERGER_MANUFACTURED_PAYMENT",
  "INTERIM_LIQUIDATION",
  "INTERIM_LIQUIDATION_MANUFACTURED_PAYMENT"
]);
const TAX_ADJUSTMENT_DISTRIBUTION_TYPES = new Set([
  "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
  "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES_MANUFACTURED_PAYMENT",
  "MULTIPLE_1042S_TAX_COMPONENTS",
  "MULTIPLE_1042S_TAX_COMPONENTS_MANUFACTURED_PAYMENT"
]);
const KNOWN_INCOME_DISTRIBUTION_TYPES = new Set([
  "ORDINARY", "BONUS", "PROPERTY_INCOME", "INTEREST",
  "CAPITAL_GAINS_DISTRIBUTION_NON_US", "ORDINARY_MANUFACTURED_PAYMENT",
  "BONUS_MANUFACTURED_PAYMENT", "PROPERTY_INCOME_MANUFACTURED_PAYMENT",
  "INTEREST_MANUFACTURED_PAYMENT", "CAPITAL_GAINS_DISTRIBUTION_NON_US_MANUFACTURED_PAYMENT",
  "INTEREST_PAID_BY_US_OBLIGORS", "INTEREST_PAID_BY_FOREIGN_CORPORATIONS",
  "DIVIDENDS_PAID_BY_US_CORPORATIONS", "DIVIDENDS_PAID_BY_FOREIGN_CORPORATIONS",
  "CAPITAL_GAINS", "REAL_PROPERTY_INCOME_AND_NATURAL_RESOURCES_ROYALTIES",
  "OTHER_INCOME", "QUALIFIED_INVESTMENT_ENTITY", "TRUST_DISTRIBUTION",
  "PUBLICLY_TRADED_PARTNERSHIP_DISTRIBUTION", "CAPITAL_GAINS_DISTRIBUTION",
  "OTHER_DIVIDEND_EQUIVALENT", "PTP_UNCHARACTERISED_INCOME", "DIVIDEND",
  "SHORT_TERM_CAPITAL_GAINS", "LONG_TERM_CAPITAL_GAINS",
  "PROPERTY_INCOME_DISTRIBUTION", "TAX_EXEMPTED",
  "INTEREST_PAID_BY_US_OBLIGORS_MANUFACTURED_PAYMENT",
  "INTEREST_PAID_BY_FOREIGN_CORPORATIONS_MANUFACTURED_PAYMENT",
  "DIVIDENDS_PAID_BY_US_CORPORATIONS_MANUFACTURED_PAYMENT",
  "DIVIDENDS_PAID_BY_FOREIGN_CORPORATIONS_MANUFACTURED_PAYMENT",
  "CAPITAL_GAINS_MANUFACTURED_PAYMENT",
  "REAL_PROPERTY_INCOME_AND_NATURAL_RESOURCES_ROYALTIES_MANUFACTURED_PAYMENT",
  "OTHER_INCOME_MANUFACTURED_PAYMENT", "QUALIFIED_INVESTMENT_ENTITY_MANUFACTURED_PAYMENT",
  "TRUST_DISTRIBUTION_MANUFACTURED_PAYMENT",
  "PUBLICLY_TRADED_PARTNERSHIP_DISTRIBUTION_MANUFACTURED_PAYMENT",
  "CAPITAL_GAINS_DISTRIBUTION_MANUFACTURED_PAYMENT",
  "OTHER_DIVIDEND_EQUIVALENT_MANUFACTURED_PAYMENT",
  "PTP_UNCHARACTERISED_INCOME_MANUFACTURED_PAYMENT", "DIVIDEND_MANUFACTURED_PAYMENT",
  "SHORT_TERM_CAPITAL_GAINS_MANUFACTURED_PAYMENT",
  "LONG_TERM_CAPITAL_GAINS_MANUFACTURED_PAYMENT",
  "PROPERTY_INCOME_DISTRIBUTION_MANUFACTURED_PAYMENT", "TAX_EXEMPTED_MANUFACTURED_PAYMENT"
]);

function classifyDistributionType(rawType) {
  const type = typeof rawType === "string" ? rawType.trim().toUpperCase() : "";
  if (NON_INCOME_DISTRIBUTION_TYPES.has(type)) return "return_of_capital";
  if (TAX_ADJUSTMENT_DISTRIBUTION_TYPES.has(type)) return "tax_adjustment";
  if (KNOWN_INCOME_DISTRIBUTION_TYPES.has(type)) return "income";
  return "unclassified";
}
const TRANSACTION_KINDS = Object.freeze({
  DEPOSIT: "external_contribution",
  WITHDRAW: "external_withdrawal",
  FEE: "fee",
  TRANSFER: "internal_account_transfer",
  INTEREST_ON_FREE_CASH: "cash_interest",
  LENDING_INTEREST: "securities_lending_income"
});

function optionalFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function currencyCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

function isoTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
}

function sourceId(value, index, reliable = true) {
  if (value !== null && value !== undefined && String(value).trim()) {
    return { value: String(value).trim(), reliable: reliable === true };
  }
  return { value: "unidentified:" + index, reliable: false };
}

function resolveAccountAmount(item, originalAmount, originalCurrency, accountCurrency) {
  const explicitAmount = optionalFiniteNumber(item?.convertedAmount);
  const declaredBase = currencyCode(item?.baseCurrency);

  if (explicitAmount !== null && accountCurrency && declaredBase === accountCurrency) {
    return {
      amount: explicitAmount,
      currency: accountCurrency,
      fxRate: optionalFiniteNumber(item?.fxRate),
      fxSource: typeof item?.fxSource === "string" && item.fxSource.trim()
        ? item.fxSource.trim()
        : "broker_explicit"
    };
  }

  if (originalAmount !== null && originalCurrency && accountCurrency === originalCurrency) {
    return {
      amount: originalAmount,
      currency: accountCurrency,
      fxRate: 1,
      fxSource: "account_base"
    };
  }

  return { amount: null, currency: null, fxRate: null, fxSource: "missing_fx" };
}

function baseEvent(source, id, occurredAt, originalAmount, originalCurrency, accountAmount) {
  const dataComplete = occurredAt !== null &&
    originalAmount !== null &&
    originalCurrency !== null;

  return {
    id: source + ":" + id.value,
    source,
    sourceId: id.value,
    sourceIdReliable: id.reliable,
    occurredAt,
    originalAmount,
    originalCurrency,
    accountAmount: accountAmount.amount,
    accountCurrency: accountAmount.currency,
    fxRate: accountAmount.fxRate,
    fxSource: accountAmount.fxSource,
    dataStatus: dataComplete ? "complete" : "partial",
    conversionStatus: accountAmount.amount === null ? "missing" : "converted"
  };
}

/**
 * Builds a read-only, normalized list of financial source events.
 *
 * This function deliberately does not calculate portfolio return. Deposits,
 * withdrawals, trade fills, dividends and interest have different accounting
 * meanings; aggregating them before reconciliation would double count some
 * movements. Unknown currencies and amounts remain null.
 */
function reconciliationAmountKey(value) {
  const amount = optionalFiniteNumber(value);
  return amount === null ? null : Math.abs(amount).toFixed(8);
}

function reconcileFeesWithFillTaxes(entries) {
  const feesByKey = new Map();
  const taxesByKey = new Map();
  const feeEntries = entries.filter((entry) => entry.kind === "fee");

  for (const fee of feeEntries) {
    const amount = reconciliationAmountKey(fee.originalAmount);
    if (amount === null || !fee.originalCurrency || !fee.occurredAt) continue;
    const key = [fee.occurredAt, fee.originalCurrency, amount].join("|");
    if (!feesByKey.has(key)) feesByKey.set(key, []);
    feesByKey.get(key).push(fee);
  }

  for (const fill of entries.filter((entry) =>
    entry.kind === "trade_execution" || entry.kind === "non_trade_fill"
  )) {
    for (const tax of Array.isArray(fill.taxes) ? fill.taxes : []) {
      const amount = reconciliationAmountKey(tax.quantity);
      if (amount === null || !tax.currency || !tax.chargedAt || !tax.name) continue;
      const key = [tax.chargedAt, tax.currency, amount].join("|");
      if (!taxesByKey.has(key)) taxesByKey.set(key, []);
      taxesByKey.get(key).push({ fill, tax });
    }
  }

  let reconciledFeeCount = 0;
  let ambiguousFeeCount = 0;
  for (const [key, fees] of feesByKey) {
    const taxes = taxesByKey.get(key) || [];
    if (fees.length === 1 && taxes.length === 1) {
      const [{ fill, tax }] = taxes;
      fees[0].feeReconciliation = {
        status: "matched_fill_tax",
        taxName: tax.name,
        fillId: fill.sourceId,
        ticker: fill.ticker || null
      };
      reconciledFeeCount += 1;
    } else if (taxes.length > 0) {
      for (const fee of fees) fee.feeReconciliation = { status: "ambiguous" };
      ambiguousFeeCount += fees.length;
    }
  }

  for (const fee of feeEntries) {
    if (!fee.feeReconciliation) fee.feeReconciliation = { status: "unmatched" };
  }

  return {
    feeRecordCount: feeEntries.length,
    reconciledFeeCount,
    ambiguousFeeCount,
    unreconciledFeeCount: feeEntries.length - reconciledFeeCount
  };
}

export function buildPerformanceLedger({
  accountCurrency,
  transactions = [],
  dividends = [],
  orders = []
} = {}) {
  const baseCurrency = currencyCode(accountCurrency);
  const entries = [];

  for (const [index, item] of (Array.isArray(transactions) ? transactions : []).entries()) {
    if (!item || typeof item !== "object") continue;

    const type = String(item.type || "TRANSACTION").trim().toUpperCase();
    const kind = TRANSACTION_KINDS[type] || "unclassified_transaction";
    const originalAmount = optionalFiniteNumber(item.originalAmount ?? item.amount);
    const originalCurrency = currencyCode(item.originalCurrency ?? item.currency);
    const converted = resolveAccountAmount(item, originalAmount, originalCurrency, baseCurrency);
    const id = sourceId(item.id ?? item.reference, index);
    const occurredAt = isoTimestamp(item.dateTime);
    const event = baseEvent(
      "t212_transaction",
      id,
      occurredAt,
      originalAmount,
      originalCurrency,
      converted
    );
    const externalFlowDirection = type === "DEPOSIT"
      ? "contribution_in"
      : type === "WITHDRAW"
        ? "withdrawal_out"
        : null;
    // A TRANSFER is internal to Trading 212 but crosses the Invest-account
    // boundary. The signed transaction amount records whether cash entered or
    // left this account; it therefore belongs in Invest-level XIRR/Modified Dietz.
    const accountTransferDirection = type === "TRANSFER"
      ? (originalAmount > 0 ? "transfer_in" : originalAmount < 0 ? "transfer_out" : null)
      : null;
    const portfolioFlowDirection = externalFlowDirection || accountTransferDirection;
    const isPortfolioInflow = externalFlowDirection === "contribution_in" ||
      accountTransferDirection === "transfer_in";
    // XIRR uses investor perspective: account inflows are negative, outflows positive.
    // Modified Dietz uses the opposite, portfolio perspective.
    const investorCashFlow = converted.amount === null || occurredAt === null || portfolioFlowDirection === null
      ? null
      : isPortfolioInflow
        ? -Math.abs(converted.amount)
        : Math.abs(converted.amount);
    const portfolioCashFlow = investorCashFlow === null ? null : -investorCashFlow;

    entries.push({
      ...event,
      dataStatus: kind === "unclassified_transaction"
        ? "partial"
        : event.dataStatus,
      kind,
      sourceType: type,
      sourceTimestamp: item.dateTime ?? null,
      externalFlowDirection,
      accountTransferDirection,
      portfolioFlowDirection,
      flowClassification: externalFlowDirection
        ? "external"
        : accountTransferDirection
          ? "internal_account_transfer"
          : null,
      investorCashFlow,
      portfolioCashFlow,
      description: type
    });
  }

  for (const [index, item] of (Array.isArray(dividends) ? dividends : []).entries()) {
    if (!item || typeof item !== "object") continue;

    const originalAmount = optionalFiniteNumber(item.netAmount ?? item.amount);
    const originalCurrency = currencyCode(item.currency);
    const converted = resolveAccountAmount({
      convertedAmount: item.convertedAmount ?? item.amountInEuro,
      baseCurrency: item.baseCurrency,
      fxRate: item.fxRate,
      fxSource: item.fxSource
    }, originalAmount, originalCurrency, baseCurrency);
    const id = sourceId(item.id ?? item.reference, index);
    const eventType = typeof item.type === "string" ? item.type.trim().toUpperCase() : "";
    const distributionClass = classifyDistributionType(eventType);
    const baseEventRecord = baseEvent(
      "t212_dividend",
      id,
      isoTimestamp(item.paidOn ?? item.dateTime),
      originalAmount,
      originalCurrency,
      converted
    );
    const event = {
      ...baseEventRecord,
      dataStatus: distributionClass === "unclassified" ? "partial" : baseEventRecord.dataStatus
    };

    const grossAmount = optionalFiniteNumber(item.grossAmount);
    const grossCurrency = currencyCode(item.grossCurrency);
    const withholdingAmount = optionalFiniteNumber(item.withholding);
    const withholdingCurrency = grossCurrency && grossCurrency === originalCurrency
      ? originalCurrency
      : null;

    entries.push({
      ...event,
      kind: distributionClass === "income"
        ? "dividend_income"
        : distributionClass === "return_of_capital"
          ? "return_of_capital_distribution"
          : distributionClass === "tax_adjustment"
            ? "tax_adjustment_distribution"
            : "unclassified_distribution",
      distributionClass,
      sourceType: eventType,
      sourceTimestamp: item.paidOn ?? item.dateTime ?? null,
      ticker: typeof item.ticker === "string" ? item.ticker.trim().toUpperCase() : null,
      grossAmount,
      grossCurrency,
      withholdingAmount,
      withholdingCurrency,
      // Dividends are income events, not external investor cash flows. The
      // account's ending value already contains cash retained in the account.
      investorCashFlow: null
    });
  }

  for (const [index, item] of (Array.isArray(orders) ? orders : []).entries()) {
    if (!item || typeof item !== "object" || item.hasFill !== true) continue;

    const cashImpact = optionalFiniteNumber(item.fillCost);
    const cashCurrency = currencyCode(item.currency);
    const realizedPnl = optionalFiniteNumber(item.realizedProfitLoss);
    const realizedCurrency = currencyCode(item.realizedCurrency);
    const fillSide = String(item.side || "").trim().toUpperCase();
    // In Invest, an opening BUY cannot realise a gain or loss. The API may omit
    // its zero-valued realisedProfitLoss field; accept zero only when wallet
    // currency is verified as the account currency. SELL remains explicit-only.
    const rawFillTimestamp = Object.prototype.hasOwnProperty.call(item, "fillOccurredAt")
      ? item.fillOccurredAt
      : item.createdAt;
    const occurredAt = isoTimestamp(rawFillTimestamp);
    const id = sourceId(item.id, index, item.sourceIdReliable !== false);
    const rawFillEventType = item.fillEventType ?? item.fillType;
    const fillEventType = typeof rawFillEventType === "string"
      ? rawFillEventType.trim().toUpperCase() || null
      : null;
    const fillKind = fillEventType === "TRADE"
      ? "trade_execution"
      : KNOWN_NON_TRADE_FILL_TYPES.has(fillEventType)
        ? "non_trade_fill"
        : "unclassified_fill";
    const taxes = Array.isArray(item.taxes)
      ? item.taxes.filter((tax) => tax && typeof tax === "object").map((tax) => ({
          name: typeof tax.name === "string" ? tax.name.trim().toUpperCase() || null : null,
          quantity: optionalFiniteNumber(tax.quantity),
          currency: currencyCode(tax.currency),
          chargedAt: isoTimestamp(tax.chargedAt)
        }))
      : null;
    const fillAccountAmount = cashImpact !== null && cashCurrency === baseCurrency
      ? { amount: cashImpact, currency: baseCurrency, fxRate: 1, fxSource: "account_base" }
      : { amount: null, currency: null, fxRate: null, fxSource: "missing_fx" };
    const event = baseEvent(
      "t212_fill",
      id,
      occurredAt,
      cashImpact,
      cashCurrency,
      fillAccountAmount
    );
    const fillDataComplete = occurredAt !== null && fillKind !== "unclassified_fill" &&
      ((cashImpact !== null && cashCurrency !== null) ||
       (realizedPnl !== null && realizedCurrency !== null));

    entries.push({
      ...event,
      kind: fillKind,
      fillEventType,
      fillFxRate: optionalFiniteNumber(item.fillFxRate),
      sourceType: String(item.side || "").trim().toUpperCase() || "UNKNOWN_SIDE",
      sourceTimestamp: rawFillTimestamp ?? null,
      ticker: typeof item.ticker === "string" ? item.ticker.trim().toUpperCase() : null,
      quantity: optionalFiniteNumber(item.quantity),
      fillPrice: optionalFiniteNumber(item.fillPrice),
      cashImpactAmount: cashImpact,
      cashImpactCurrency: cashCurrency,
      cashImpactAccountAmount: event.accountAmount,
      realizedPnlAmount: realizedPnl,
      realizedPnlCurrency: realizedCurrency,
      realizedPnlAccountAmount: fillEventType === "TRADE" && realizedCurrency === baseCurrency &&
        (realizedPnl !== null || (fillSide === "BUY" && cashCurrency === baseCurrency))
        ? (realizedPnl ?? 0)
        : null,
      taxes,
      dataStatus: fillDataComplete ? "complete" : "partial",
      // Broker fill events are internal portfolio events, never external investor flows.
      investorCashFlow: null,
      portfolioCashFlow: null
    });
  }
  const feeReconciliationSummary = reconcileFeesWithFillTaxes(entries);
  entries.sort((a, b) => {
    if (a.occurredAt === null && b.occurredAt !== null) return 1;
    if (a.occurredAt !== null && b.occurredAt === null) return -1;
    return String(a.occurredAt || "").localeCompare(String(b.occurredAt || "")) ||
      a.source.localeCompare(b.source) ||
      a.id.localeCompare(b.id);
  });

  const summary = {
    ...feeReconciliationSummary,
    totalEntries: entries.length,
    completeEntries: entries.filter((entry) => entry.dataStatus === "complete").length,
    partialEntries: entries.filter((entry) => entry.dataStatus !== "complete").length,
    unconvertedEntries: entries.filter((entry) =>
      entry.conversionStatus === "missing" &&
      entry.originalAmount !== null &&
      entry.originalCurrency !== null
    ).length,
    unreliableSourceIds: entries.filter((entry) => entry.sourceIdReliable === false).length,
    unclassifiedTransactions: entries.filter((entry) => entry.kind === "unclassified_transaction").length,
    nonTradeFills: entries.filter((entry) => entry.kind === "non_trade_fill").length,
    unclassifiedFills: entries.filter((entry) => entry.kind === "unclassified_fill").length,
    nonIncomeDistributions: entries.filter((entry) => entry.kind === "return_of_capital_distribution").length,
    taxAdjustmentDistributions: entries.filter((entry) => entry.kind === "tax_adjustment_distribution").length,
    unclassifiedDistributions: entries.filter((entry) => entry.kind === "unclassified_distribution").length
  };

  return {
    accountCurrency: baseCurrency,
    entries,
    summary
  };
}
