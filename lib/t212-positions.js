const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

function cleanText(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function toOptionalFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function toNonNegativeFiniteNumber(value) {
  const number = toOptionalFiniteNumber(value);
  return number !== null && number >= 0 ? number : null;
}

function normalizeCurrency(value) {
  const currency = cleanText(value)?.toUpperCase() ?? null;
  return currency && CURRENCY_CODE_PATTERN.test(currency) ? currency : null;
}

function failure(message) {
  return {
    ok: false,
    dataStatus: "error",
    positions: [],
    positionCount: 0,
    positionsValueSum: null,
    walletCurrency: null,
    reportedInvestedValue: null,
    reconciliationDifference: null,
    reconciliationStatus: "not_comparable",
    missingFields: [],
    errors: [message]
  };
}

/**
 * Validates and normalizes Trading 212 GET /equity/positions.
 *
 * walletImpact.currentValue is retained as supplied. It is expressed in
 * walletImpact.currency and must not be FX-converted a second time for
 * account-currency portfolio weights.
 *
 * Pure function: no network requests and no database writes.
 */
export function parseT212PositionsResponse(rawPositions, {
  baseCurrency: rawBaseCurrency = null,
  reportedInvestedValue: rawReportedInvestedValue = null
} = {}) {
  if (!Array.isArray(rawPositions)) {
    return failure("La respuesta de /equity/positions no es una lista.");
  }

  const baseCurrency = normalizeCurrency(rawBaseCurrency);
  const rawReportedInvestedValueNumber = toOptionalFiniteNumber(rawReportedInvestedValue);
  const reportedInvestedValue = rawReportedInvestedValueNumber !== null && rawReportedInvestedValueNumber >= 0
    ? rawReportedInvestedValueNumber
    : null;
  const missingFields = [];
  const errors = [];
  const positions = [];
  const seenTickers = new Set();
  const walletCurrencies = new Set();

  if (!baseCurrency) missingFields.push("account.currency");
  if (reportedInvestedValue === null) missingFields.push("account.investments.currentValue");

  for (let index = 0; index < rawPositions.length; index += 1) {
    const raw = rawPositions[index];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`La posición ${index} no es un objeto válido.`);
      continue;
    }

    const instrument = raw.instrument && typeof raw.instrument === "object" ? raw.instrument : {};
    const walletImpact = raw.walletImpact && typeof raw.walletImpact === "object" ? raw.walletImpact : {};
    const t212Ticker = cleanText(instrument.ticker ?? raw.ticker)?.toUpperCase() ?? null;

    if (!t212Ticker) {
      errors.push(`La posición ${index} no contiene un ticker identificable.`);
      continue;
    }
    if (seenTickers.has(t212Ticker)) {
      errors.push(`El ticker ${t212Ticker} aparece más de una vez en la misma respuesta.`);
      continue;
    }
    seenTickers.add(t212Ticker);

    // Open equity positions cannot have negative quantities or unit prices.
    // A sell order may use a negative order quantity, but that is not a position.
    const quantity = toNonNegativeFiniteNumber(raw.quantity);
    const averagePricePaid = toNonNegativeFiniteNumber(raw.averagePricePaid);
    const currentPrice = toNonNegativeFiniteNumber(raw.currentPrice);
    // The documented Instrument model uses currencyCode; accept currency as a compatibility fallback.
    const instrumentCurrency = normalizeCurrency(instrument.currencyCode) ?? normalizeCurrency(instrument.currency);
    const rawPositionValueAccount = toOptionalFiniteNumber(walletImpact.currentValue);
    const positionValueAccount = rawPositionValueAccount !== null && rawPositionValueAccount >= 0
      ? rawPositionValueAccount
      : null;
    const walletCurrency = normalizeCurrency(walletImpact.currency);
    const fxImpactAccount = toOptionalFiniteNumber(walletImpact.fxImpact);
    const totalCostAccount = toOptionalFiniteNumber(walletImpact.totalCost);
    const unrealizedPnlAccount = toOptionalFiniteNumber(walletImpact.unrealizedProfitLoss);
    const quantityAvailable = toOptionalFiniteNumber(raw.quantityAvailableForTrading);
    const quantityInPies = toOptionalFiniteNumber(raw.quantityInPies);

    const requiredFields = [
      ["quantity", quantity],
      ["averagePricePaid", averagePricePaid],
      ["currentPrice", currentPrice],
      ["instrument.currencyCode/currency", instrumentCurrency],
      ["walletImpact.currentValue", positionValueAccount],
      ["walletImpact.currency", walletCurrency]
    ];
    for (const [field, value] of requiredFields) {
      if (value === null) missingFields.push(`positions[${index}].${field}`);
    }
    if (walletCurrency) walletCurrencies.add(walletCurrency);

    positions.push({
      t212Ticker,
      isin: cleanText(instrument.isin)?.toUpperCase() ?? null,
      instrumentType: cleanText(instrument.type)?.toUpperCase() ?? null,
      instrumentName: cleanText(instrument.name),
      quantity,
      averagePricePaid,
      currentPrice,
      instrumentCurrency,
      positionValueAccount,
      walletCurrency,
      fxImpactAccount,
      totalCostAccount,
      unrealizedPnlAccount,
      quantityAvailable,
      quantityInPies
    });
  }

  if (errors.length) {
    return {
      ok: false,
      dataStatus: "error",
      positions: [],
      positionCount: 0,
      positionsValueSum: null,
      walletCurrency: null,
      baseCurrency,
      reportedInvestedValue,
      reconciliationDifference: null,
      reconciliationStatus: "not_comparable",
      missingFields,
      errors
    };
  }

  const walletCurrency = walletCurrencies.size === 1 ? [...walletCurrencies][0] : null;
  if (walletCurrencies.size > 1) {
    missingFields.push("positions.walletImpact.currency (divisas mezcladas)");
  }
  if (positions.length > 0 && !walletCurrency) {
    missingFields.push("positions.walletImpact.currency");
  }
  if (walletCurrency && baseCurrency && walletCurrency !== baseCurrency) {
    missingFields.push(`currency_mismatch:${walletCurrency}/${baseCurrency}`);
  }
  if (positions.length === 0 && reportedInvestedValue !== null && reportedInvestedValue > 0) {
    missingFields.push("positions (lista vacía pese a existir valor invertido)");
  }

  const allPositionValuesAvailable = positions.every((position) => position.positionValueAccount !== null);
  const allPositionCurrenciesKnownAndEqual = positions.every((position) =>
    position.walletCurrency !== null && position.walletCurrency === walletCurrency
  );
  const confirmedEmptyPortfolio =
    positions.length === 0 &&
    baseCurrency !== null &&
    reportedInvestedValue === 0;
  const positionsValueSum = confirmedEmptyPortfolio
    ? 0
    : positions.length > 0 &&
      allPositionValuesAvailable &&
      walletCurrency === baseCurrency &&
      allPositionCurrenciesKnownAndEqual
      ? positions.reduce((sum, position) => sum + position.positionValueAccount, 0)
      : null;

  const canReconcile =
    positionsValueSum !== null &&
    reportedInvestedValue !== null &&
    baseCurrency !== null &&
    (walletCurrency === baseCurrency || (positions.length === 0 && reportedInvestedValue === 0));
  const reconciliationDifference = canReconcile
    ? Number((positionsValueSum - reportedInvestedValue).toFixed(8))
    : null;
  const reconciliationStatus = reconciliationDifference === null
    ? "not_comparable"
    : reconciliationDifference === 0
      ? "matched"
      : "difference";

  const uniqueMissingFields = [...new Set(missingFields)];
  return {
    ok: true,
    dataStatus: uniqueMissingFields.length ? "partial" : "complete",
    positions,
    positionCount: positions.length,
    positionsValueSum: positionsValueSum === null ? null : Number(positionsValueSum.toFixed(8)),
    walletCurrency,
    baseCurrency,
    reportedInvestedValue,
    reconciliationDifference,
    reconciliationStatus,
    missingFields: uniqueMissingFields,
    errors: []
  };
}
