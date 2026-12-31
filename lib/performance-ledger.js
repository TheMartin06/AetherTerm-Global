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

function findInternalCurrencyConversionPairs(transactions, accountCurrency) {
  const baseCurrency = currencyCode(accountCurrency);
  const groups = new Map();
  const items = Array.isArray(transactions) ? transactions : [];
  if (!baseCurrency) return new Map();

  const identityCounts = new Map();
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const sourceIdentity = item.id ?? item.reference;
    if (sourceIdentity === null || sourceIdentity === undefined || !String(sourceIdentity).trim()) continue;
    const key = String(sourceIdentity).trim();
    identityCounts.set(key, (identityCounts.get(key) || 0) + 1);
  }

  for (const [index, item] of items.entries()) {
    if (!item || typeof item !== "object") continue;
    const type = String(item.type || "").trim().toUpperCase();
    if (type !== "DEPOSIT" && type !== "WITHDRAW") continue;
    const sourceIdentity = item.id ?? item.reference;
    if (sourceIdentity === null || sourceIdentity === undefined || !String(sourceIdentity).trim()) continue;
    if (identityCounts.get(String(sourceIdentity).trim()) !== 1) continue;

    const amount = optionalFiniteNumber(item.originalAmount ?? item.amount);
    const currency = currencyCode(item.originalCurrency ?? item.currency);
    const occurredAt = isoTimestamp(item.dateTime);
    if (amount === null || amount === 0 || !currency || !occurredAt) continue;

    if (!groups.has(occurredAt)) groups.set(occurredAt, []);
    groups.get(occurredAt).push({ index, type, amount, currency });
  }

  const pairsByIndex = new Map();
  for (const [occurredAt, rows] of groups) {
    // A strict one-DEPOSIT/one-WITHDRAW pair is required. Multiple records
    // at the same instant are deliberately left unresolved.
    if (rows.length !== 2) continue;
    const deposits = rows.filter((row) => row.type === "DEPOSIT");
    const withdrawals = rows.filter((row) => row.type === "WITHDRAW");
    if (deposits.length !== 1 || withdrawals.length !== 1) continue;

    const deposit = deposits[0];
    const withdrawal = withdrawals[0];
    if (deposit.amount <= 0 || withdrawal.amount >= 0 ||
        deposit.currency === withdrawal.currency) continue;

    const depositIsBase = deposit.currency === baseCurrency;
    const withdrawalIsBase = withdrawal.currency === baseCurrency;
    if (depositIsBase === withdrawalIsBase) continue;

    const baseLeg = depositIsBase ? deposit : withdrawal;
    const foreignLeg = depositIsBase ? withdrawal : deposit;
    const baseAmount = Math.abs(baseLeg.amount);
    const foreignAmount = Math.abs(foreignLeg.amount);
    if (!(baseAmount > 0) || !(foreignAmount > 0)) continue;

    const fxRate = baseAmount / foreignAmount;
    if (!Number.isFinite(fxRate) || fxRate <= 0) continue;

    const foreignItem = foreignLeg;
    const pairId = "t212_fx:" + occurredAt + ":" + baseCurrency + ":" + foreignItem.currency;
    const details = {
      pairId,
      occurredAt,
      baseCurrency,
      foreignCurrency: foreignItem.currency,
      baseAmount,
      foreignAmount,
      conversionRate: fxRate,
      depositIndex: deposit.index,
      withdrawalIndex: withdrawal.index
    };

    for (const row of rows) {
      const accountAmount = Math.sign(row.amount) * baseAmount;
      pairsByIndex.set(row.index, {
        ...details,
        legType: row.type,
        legAmount: row.amount,
        legCurrency: row.currency,
        pairedLegType: row.index === deposit.index ? withdrawal.type : deposit.type,
        pairedLegAmount: row.index === deposit.index ? withdrawal.amount : deposit.amount,
        pairedLegCurrency: row.index === deposit.index ? withdrawal.currency : deposit.currency,
        accountAmount,
        fxRate: row.currency === baseCurrency ? 1 : fxRate,
        fxSource: "matched_same_timestamp_currency_pair"
      });
    }
  }

  return pairsByIndex;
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

function reconcileFeesWithFillTaxes(entries, accountCurrency) {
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
      const chargedAt = isoTimestamp(tax.chargedAt);
      if (amount === null || !tax.currency || !chargedAt) continue;
      const key = [chargedAt, tax.currency, amount].join("|");
      if (!taxesByKey.has(key)) taxesByKey.set(key, []);
      taxesByKey.get(key).push({ fill, tax });
    }
  }

  let reconciledFillTaxCount = 0;
  let reconciledFxFeeCount = 0;
  let ambiguousFeeCount = 0;

  // Prefer an exact, unique fill-tax match. A FEE row is never counted twice.
  for (const [key, fees] of feesByKey) {
    const taxes = taxesByKey.get(key) || [];
    if (fees.length === 1 && taxes.length === 1) {
      const [{ fill, tax }] = taxes;
      fees[0].feeReconciliation = {
        status: "matched_fill_tax",
        taxName: tax.name || "UNSPECIFIED",
        fillId: fill.sourceId,
        ticker: fill.ticker || null
      };
      reconciledFillTaxCount += 1;
    } else if (taxes.length > 0) {
      for (const fee of fees) fee.feeReconciliation = { status: "ambiguous" };
      ambiguousFeeCount += fees.length;
    }
  }

  // Trading 212's activity statement shows a separate FX-fee entry at the
  // same timestamp as its two currency-conversion legs. The Public API's FEE
  // row omits its fee category, so match only when timestamp + currency point
  // to one unique conversion pair and one unique still-unmatched FEE row.
  const conversionPairsByTimestamp = new Map();
  const seenPairIds = new Set();
  for (const entry of entries.filter((item) => item.kind === "currency_conversion")) {
    const conversion = entry.currencyConversion;
    if (!conversion?.pairId || seenPairIds.has(conversion.pairId)) continue;
    seenPairIds.add(conversion.pairId);
    if (!conversionPairsByTimestamp.has(conversion.occurredAt)) {
      conversionPairsByTimestamp.set(conversion.occurredAt, []);
    }
    conversionPairsByTimestamp.get(conversion.occurredAt).push(conversion);
  }

  const unmatchedFeeGroups = new Map();
  for (const fee of feeEntries) {
    if (fee.feeReconciliation) continue;
    const amount = optionalFiniteNumber(fee.originalAmount);
    const currency = currencyCode(fee.originalCurrency);
    if (amount === null || !currency || !fee.occurredAt) continue;
    const key = [fee.occurredAt, currency].join("|");
    if (!unmatchedFeeGroups.has(key)) unmatchedFeeGroups.set(key, []);
    unmatchedFeeGroups.get(key).push(fee);
  }

  let fxFeeAccountAmount = 0;
  for (const [key, fees] of unmatchedFeeGroups) {
    const [occurredAt, currency] = key.split("|");
    const pairs = (conversionPairsByTimestamp.get(occurredAt) || []).filter((pair) =>
      currency === pair.baseCurrency || currency === pair.foreignCurrency
    );
    if (fees.length === 1 && pairs.length === 1) {
      const fee = fees[0];
      const pair = pairs[0];
      const fxRate = currency === accountCurrency ? 1 : pair.conversionRate;
      const accountAmount = Number((Number(fee.originalAmount) * fxRate).toFixed(8));
      if (!Number.isFinite(accountAmount)) continue;
      fee.feeReconciliation = {
        status: "matched_fx_conversion",
        pairId: pair.pairId,
        baseCurrency: pair.baseCurrency,
        foreignCurrency: pair.foreignCurrency,
        fxRate,
        accountCurrency,
        accountAmount
      };
      fee.fxFeeAccountAmount = accountAmount;
      fee.accountAmount = accountAmount;
      fee.accountCurrency = accountCurrency;
      fee.fxRate = fxRate;
      fee.fxSource = "matched_same_timestamp_currency_pair";
      fee.conversionStatus = "converted";
      fxFeeAccountAmount += accountAmount;
      reconciledFxFeeCount += 1;
    } else if (pairs.length > 0) {
      for (const fee of fees) fee.feeReconciliation = { status: "ambiguous" };
      ambiguousFeeCount += fees.length;
    }
  }

  for (const fee of feeEntries) {
    if (!fee.feeReconciliation) fee.feeReconciliation = { status: "unmatched" };
  }

  const reconciledFeeCount = reconciledFillTaxCount + reconciledFxFeeCount;
  const executionTaxSummary = summarizeExecutionTaxes(entries, accountCurrency, reconciledFillTaxCount);
  return {
    feeRecordCount: feeEntries.length,
    reconciledFeeCount,
    reconciledFillTaxCount,
    reconciledFxFeeCount,
    fxFeeAccountAmount: Number(fxFeeAccountAmount.toFixed(8)),
    ambiguousFeeCount,
    unreconciledFeeCount: feeEntries.length - reconciledFeeCount,
    ...executionTaxSummary
  };
}

function summarizeExecutionTaxes(entries, accountCurrency, reconciledFillTaxCount = 0) {
  const fillEntries = entries.filter((entry) =>
    entry.kind === "trade_execution" || entry.kind === "non_trade_fill"
  );
  let fillsWithTaxesArrayCount = 0;
  let fillsWithoutTaxesFieldCount = 0;
  let recordCount = 0;
  let baseCurrencyRecordCount = 0;
  let baseCurrencySum = 0;
  let foreignCount = 0;
  let missingCount = 0;
  const byName = Object.create(null);
  const foreignMap = new Map();

  for (const fill of fillEntries) {
    if (!Array.isArray(fill.taxes)) {
      fillsWithoutTaxesFieldCount += 1;
      continue;
    }
    fillsWithTaxesArrayCount += 1;
    for (const tax of fill.taxes) {
      if (!tax || typeof tax !== "object") {
        missingCount += 1;
        continue;
      }
      recordCount += 1;
      const qty = optionalFiniteNumber(tax.quantity);
      const currency = currencyCode(tax.currency);
      if (qty === null || !currency) {
        missingCount += 1;
        continue;
      }
      // Trading 212 reports fill.walletImpact.taxes[].quantity as a positive charge.
      // Store execution costs as signed P&L impact (negative when cost > 0).
      const signedImpact = qty === 0 ? 0 : -Math.abs(qty);
      if (!accountCurrency || currency !== accountCurrency) {
        foreignCount += 1;
        const current = foreignMap.get(currency) || { currency, amount: 0, count: 0 };
        current.amount += signedImpact;
        current.count += 1;
        foreignMap.set(currency, current);
        continue;
      }
      baseCurrencyRecordCount += 1;
      baseCurrencySum += signedImpact;
      const taxName = typeof tax.name === "string" && tax.name.trim()
        ? tax.name.trim().toUpperCase()
        : "UNSPECIFIED";
      byName[taxName] = Number((((byName[taxName] || 0) + signedImpact)).toFixed(8));
    }
  }

  const foreignByCurrency = [...foreignMap.values()]
    .map((item) => ({
      currency: item.currency,
      amount: item.amount === 0 ? 0 : Number(item.amount.toFixed(8)),
      count: item.count
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

  const hasIssues = missingCount > 0 || foreignCount > 0 || fillsWithoutTaxesFieldCount > 0;
  let executionTaxAccountAmount = null;
  if (baseCurrencyRecordCount > 0) {
    executionTaxAccountAmount = baseCurrencySum === 0 ? 0 : Number(baseCurrencySum.toFixed(8));
  } else if (fillsWithTaxesArrayCount > 0 && !hasIssues) {
    executionTaxAccountAmount = 0;
  }

  const executionTaxStatus = fillsWithTaxesArrayCount === 0 && recordCount === 0
    ? "not_available"
    : (hasIssues ? "partial" : "complete");

  return {
    executionTaxStatus,
    executionTaxRecordCount: recordCount,
    executionTaxBaseCurrencyRecordCount: baseCurrencyRecordCount,
    executionTaxAccountAmount,
    executionTaxByName: { ...byName },
    executionTaxForeignCount: foreignCount,
    executionTaxForeignByCurrency: foreignByCurrency,
    executionTaxMissingCount: missingCount,
    executionTaxFillsWithoutTaxesFieldCount: fillsWithoutTaxesFieldCount,
    executionTaxDeduplicatedFeeCount: reconciledFillTaxCount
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
  const currencyConversionPairs = findInternalCurrencyConversionPairs(transactions, baseCurrency);

  for (const [index, item] of (Array.isArray(transactions) ? transactions : []).entries()) {
    if (!item || typeof item !== "object") continue;

    const type = String(item.type || "TRANSACTION").trim().toUpperCase();
    const originalAmount = optionalFiniteNumber(item.originalAmount ?? item.amount);
    const originalCurrency = currencyCode(item.originalCurrency ?? item.currency);
    const id = sourceId(item.id ?? item.reference, index);
    const occurredAt = isoTimestamp(item.dateTime);
    const currencyConversion = currencyConversionPairs.get(index) || null;
    const kind = currencyConversion
      ? "currency_conversion"
      : (TRANSACTION_KINDS[type] || "unclassified_transaction");
    const converted = currencyConversion
      ? {
          amount: currencyConversion.accountAmount,
          currency: baseCurrency,
          fxRate: currencyConversion.fxRate,
          fxSource: currencyConversion.fxSource
        }
      : resolveAccountAmount(item, originalAmount, originalCurrency, baseCurrency);
    const event = baseEvent(
      "t212_transaction",
      id,
      occurredAt,
      originalAmount,
      originalCurrency,
      converted
    );
    const externalFlowDirection = currencyConversion
      ? null
      : type === "DEPOSIT"
        ? "contribution_in"
        : type === "WITHDRAW"
          ? "withdrawal_out"
          : null;
    // A TRANSFER is internal to Trading 212 but crosses the Invest-account
    // boundary. The signed transaction amount records whether cash entered or
    // left this account; it therefore belongs in Invest-level XIRR/Modified Dietz.
    const accountTransferDirection = !currencyConversion && type === "TRANSFER"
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
      fxEstimated: item.fxEstimated === true || converted.fxSource === "ecb_daily_reference_estimate",
      fxMethod: typeof item.fxMethod === "string" ? item.fxMethod : null,
      fxDate: typeof item.fxDate === "string" ? item.fxDate : null,
      externalFlowDirection,
      accountTransferDirection,
      portfolioFlowDirection,
      flowClassification: currencyConversion
        ? "internal_currency_conversion"
        : externalFlowDirection
          ? "external"
          : accountTransferDirection
            ? "internal_account_transfer"
            : null,
      currencyConversionPairId: currencyConversion?.pairId || null,
      currencyConversion: currencyConversion || null,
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
      convertedAmount: item.convertedAmount,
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
      rawAmountInEuro: optionalFiniteNumber(item.amountInEuro),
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
  const feeReconciliationSummary = reconcileFeesWithFillTaxes(entries, baseCurrency);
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
    currencyConversionRecordCount: entries.filter((entry) => entry.kind === "currency_conversion").length,
    currencyConversionPairCount: new Set(entries
      .filter((entry) => entry.kind === "currency_conversion")
      .map((entry) => entry.currencyConversionPairId)
      .filter(Boolean)).size,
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
