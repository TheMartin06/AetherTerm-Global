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
 * It never creates FX rates or pairs transfers. FEE rows are marked as reconciled
 * only when a unique fill-tax match exists; source values remain unchanged.
 */
export function buildTransactionAudit(transactions = [], accountCurrency = null, orders = []) {
  const baseCurrency = currencyCode(accountCurrency);
  const records = (Array.isArray(transactions) ? transactions : [])
    .filter((item) => item && typeof item === "object")
    .map((item) => normalizeRecord(item, baseCurrency));

  const unresolvedCashFlows = records.filter((record) =>
    (record.type === "DEPOSIT" || record.type === "WITHDRAW") &&
    record.unresolvedReason !== null
  );
  const feeLedger = buildPerformanceLedger({ accountCurrency: baseCurrency, transactions, orders }).entries
    .filter((entry) => entry.kind === "fee");
  const feeStatusById = new Map(feeLedger.map((entry) => [entry.sourceId, entry.feeReconciliation]));
  const allFeeRecords = records.filter((record) => record.type === "FEE").map((record) => ({
    ...record,
    feeReconciliation: feeStatusById.get(record.id) || { status: "unmatched" }
  }));
  const reconciledFeeRecords = allFeeRecords.filter((record) => record.feeReconciliation?.status === "matched_fill_tax");
  const feeRecords = allFeeRecords.filter((record) => record.feeReconciliation?.status !== "matched_fill_tax");
  const transfers = records.filter((record) => record.type === "TRANSFER");
  const knownTypes = ["DEPOSIT", "WITHDRAW", "FEE", "TRANSFER", "INTEREST_ON_FREE_CASH", "LENDING_INTEREST"];
  const unknownRecords = records.filter((record) => !knownTypes.includes(record.type));

  return {
    accountCurrency: baseCurrency,
    records: { unresolvedCashFlows, feeRecords, reconciledFeeRecords, transfers, unknownRecords },
    summary: {
      unresolvedCashFlowCount: unresolvedCashFlows.length,
      feeRecordCount: allFeeRecords.length,
      reconciledFeeRecordCount: reconciledFeeRecords.length,
      unreconciledFeeRecordCount: feeRecords.length,
      transferCount: transfers.length,
      unknownRecordCount: unknownRecords.length
    }
  };
}
