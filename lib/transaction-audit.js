import { buildPerformanceLedger } from "./performance-ledger.js";

const CURRENCY_CODE = /^[A-Z]{3}$/;

function optionalFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function currencyCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return CURRENCY_CODE.test(code) ? code : null;
}

function sourceIdentity(item) {
  const value = [item?.id, item?.reference].find((candidate) =>
    candidate !== null && candidate !== undefined && String(candidate).trim() !== ""
  );
  return value === undefined ? null : String(value).trim();
}

function normalizeRecord(item, accountCurrency) {
  const type = typeof item?.type === "string" ? item.type.trim().toUpperCase() : "";
  const originalAmount = optionalFiniteNumber(item?.originalAmount ?? item?.amount);
  const originalCurrency = currencyCode(item?.originalCurrency ?? item?.currency);
  const mappedBaseCurrency = currencyCode(item?.baseCurrency);
  const convertedAmount = optionalFiniteNumber(item?.convertedAmount);
  const verifiedConversion = Boolean(
    convertedAmount !== null &&
    accountCurrency &&
    mappedBaseCurrency === accountCurrency &&
    originalCurrency &&
    (originalCurrency === accountCurrency || item?.fxSource !== "missing_fx")
  );

  let unresolvedReason = null;
  if (type === "DEPOSIT" || type === "WITHDRAW") {
    if (originalAmount === null) unresolvedReason = "invalid_amount";
    else if (!originalCurrency) unresolvedReason = "missing_currency";
    else if (!accountCurrency) unresolvedReason = "missing_account_currency";
    else if (!verifiedConversion) unresolvedReason = "missing_historical_fx";
  }

  return {
    id: sourceIdentity(item),
    type,
    dateTime: typeof item?.dateTime === "string" && item.dateTime.trim()
      ? item.dateTime.trim()
      : null,
    originalAmount,
    originalCurrency,
    convertedAmount: verifiedConversion ? convertedAmount : null,
    mappedBaseCurrency,
    fxSource: typeof item?.fxSource === "string" ? item.fxSource.trim() || null : null,
    verifiedConversion,
    unresolvedReason
  };
}

/**
 * Builds a read-only audit view of raw Trading 212 transaction records.
 * It never uses current FX or pairs cross-account transfers. Same-time opposite-currency
 * transaction legs are reconciled conservatively; FEE rows require a unique match.
 */
export function buildTransactionAudit(transactions = [], accountCurrency = null, orders = [], suppliedLedger = null) {
  const baseCurrency = currencyCode(accountCurrency);
  const ledger = suppliedLedger || buildPerformanceLedger({ accountCurrency: baseCurrency, transactions, orders });
  const ledgerTransactions = new Map(ledger.entries
    .filter((entry) => entry.source === "t212_transaction")
    .map((entry) => [entry.sourceId, entry]));
  const records = (Array.isArray(transactions) ? transactions : [])
    .filter((item) => item && typeof item === "object")
    .map((item) => normalizeRecord(item, baseCurrency));

  const currencyConversionRecords = records.filter((record) =>
    ledgerTransactions.get(record.id)?.kind === "currency_conversion"
  ).map((record) => {
    const entry = ledgerTransactions.get(record.id);
    return {
      ...record,
      verifiedConversion: true,
      unresolvedReason: null,
      convertedAmount: entry.accountAmount,
      mappedBaseCurrency: entry.accountCurrency,
      currencyConversion: entry.currencyConversion,
      currencyConversionPairId: entry.currencyConversionPairId
    };
  });
  const currencyConversionIds = new Set(currencyConversionRecords.map((record) => record.id));
  const unresolvedCashFlows = records.filter((record) =>
    (record.type === "DEPOSIT" || record.type === "WITHDRAW") &&
    !currencyConversionIds.has(record.id) &&
    record.unresolvedReason !== null
  );
  const feeLedger = ledger.entries.filter((entry) => entry.kind === "fee");
  const feeEntryById = new Map(feeLedger.map((entry) => [entry.sourceId, entry]));
  const allFeeRecords = records.filter((record) => record.type === "FEE").map((record) => {
    const feeEntry = feeEntryById.get(record.id);
    const fxConverted = feeEntry?.feeReconciliation?.status === "matched_fx_conversion";
    return {
      ...record,
      feeReconciliation: feeEntry?.feeReconciliation || { status: "unmatched" },
      ...(fxConverted ? {
        verifiedConversion: true,
        convertedAmount: feeEntry.accountAmount,
        mappedBaseCurrency: feeEntry.accountCurrency
      } : {})
    };
  });
  const reconciledFillTaxFeeRecords = allFeeRecords.filter((record) => record.feeReconciliation?.status === "matched_fill_tax");
  const reconciledFxFeeRecords = allFeeRecords.filter((record) => record.feeReconciliation?.status === "matched_fx_conversion");
  const reconciledFeeRecords = allFeeRecords.filter((record) =>
    String(record.feeReconciliation?.status || "").startsWith("matched_")
  );
  const feeRecords = allFeeRecords.filter((record) =>
    !String(record.feeReconciliation?.status || "").startsWith("matched_")
  );
  const transfers = records.filter((record) => record.type === "TRANSFER");
  const knownTypes = ["DEPOSIT", "WITHDRAW", "FEE", "TRANSFER", "INTEREST_ON_FREE_CASH", "LENDING_INTEREST"];
  const unknownRecords = records.filter((record) => !knownTypes.includes(record.type));

  return {
    accountCurrency: baseCurrency,
    records: { unresolvedCashFlows, currencyConversionRecords, feeRecords, reconciledFeeRecords, reconciledFillTaxFeeRecords, reconciledFxFeeRecords, transfers, unknownRecords },
    summary: {
      unresolvedCashFlowCount: unresolvedCashFlows.length,
      feeRecordCount: allFeeRecords.length,
      reconciledFeeRecordCount: reconciledFeeRecords.length,
      reconciledFillTaxFeeRecordCount: reconciledFillTaxFeeRecords.length,
      reconciledFxFeeRecordCount: reconciledFxFeeRecords.length,
      currencyConversionRecordCount: currencyConversionRecords.length,
      currencyConversionPairCount: new Set(currencyConversionRecords.map((record) => record.currencyConversionPairId).filter(Boolean)).size,
      unreconciledFeeRecordCount: feeRecords.length,
      transferCount: transfers.length,
      unknownRecordCount: unknownRecords.length
    }
  };
}
