const ECB_SUPPORTED_CURRENCIES = new Set([
  "AUD", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR", "GBP", "HKD",
  "HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KRW", "MXN", "MYR", "NOK",
  "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "ZAR"
]);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDateOnly(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateEcbFxRequest({ baseCurrency, currencies, from, to, now = Date.now() } = {}) {
  const base = typeof baseCurrency === "string" ? baseCurrency.trim().toUpperCase() : "";
  if (!ECB_SUPPORTED_CURRENCIES.has(base)) {
    return { valid: false, error: "La divisa base no está disponible en las series diarias del BCE." };
  }
  if (!isValidIsoDateOnly(from) || !isValidIsoDateOnly(to)) {
    return { valid: false, error: "El intervalo histórico debe utilizar fechas UTC YYYY-MM-DD válidas." };
  }
  const fromMs = Date.parse(from + "T00:00:00.000Z");
  const toMs = Date.parse(to + "T00:00:00.000Z");
  if (fromMs < Date.parse("1999-01-04T00:00:00.000Z") || toMs < fromMs || toMs > now + 86400000) {
    return { valid: false, error: "El intervalo histórico está fuera del rango admitido por las series del BCE." };
  }
  if ((toMs - fromMs) / 86400000 > 3653) {
    return { valid: false, error: "La consulta de tipos históricos no puede superar diez años." };
  }
  const rawCurrencies = Array.isArray(currencies) ? currencies : String(currencies || "").split(",");
  const normalized = [...new Set(rawCurrencies.map((item) => String(item || "").trim().toUpperCase()).filter(Boolean))];
  if (normalized.length > 8 || normalized.some((currency) => !ECB_SUPPORTED_CURRENCIES.has(currency))) {
    return { valid: false, error: "La lista de divisas no es válida o supera el máximo de ocho." };
  }
  const requested = [...new Set([base, ...normalized])];
  if (requested.filter((currency) => currency !== "EUR").length > 8) {
    return { valid: false, error: "La consulta no puede superar ocho series de divisas frente al EUR." };
  }
  return { valid: true, baseCurrency: base, currencies: requested, from, to };
}

export function buildEcbProviderRatesUrl(currencies, from, to) {
  if (!isValidIsoDateOnly(from) || !isValidIsoDateOnly(to) || to < from) {
    throw new TypeError("Rango de fechas BCE no válido.");
  }
  const requested = [...new Set((Array.isArray(currencies) ? currencies : [])
    .map((item) => String(item || "").trim().toUpperCase())
    .filter((currency) => currency && currency !== "EUR"))]
    .sort();
  if (requested.length > 8 || requested.some((currency) => !ECB_SUPPORTED_CURRENCIES.has(currency))) {
    throw new TypeError("Lista de divisas BCE no válida.");
  }
  if (!requested.length) return null;
  const params = new URLSearchParams({
    base: "EUR",
    quotes: requested.join(","),
    from,
    to
  });
  return "https://api.frankfurter.dev/v2/providers/ecb/rates?" + params.toString();
}

export function parseEcbProviderRates(payload, requestedCurrencies) {
  const requested = [...new Set((Array.isArray(requestedCurrencies) ? requestedCurrencies : [])
    .map((item) => String(item || "").trim().toUpperCase())
    .filter((currency) => currency && currency !== "EUR"))];
  const requestedSet = new Set(requested);
  const byCurrency = new Map(requested.map((currency) => [currency, new Map()]));

  if (!Array.isArray(payload)) {
    return {
      rates: {},
      unavailableCurrencies: requested,
      observationCount: 0,
      invalidObservationCount: 0
    };
  }

  let invalidObservationCount = 0;
  for (const row of payload) {
    const date = typeof row?.date === "string" ? row.date.trim() : "";
    const base = typeof row?.base === "string" ? row.base.trim().toUpperCase() : "";
    const quote = typeof row?.quote === "string" ? row.quote.trim().toUpperCase() : "";
    const rate = typeof row?.rate === "number" ? row.rate : Number(row?.rate);

    if (base !== "EUR" || !requestedSet.has(quote) || !isValidIsoDateOnly(date) ||
        !Number.isFinite(rate) || rate <= 0) {
      invalidObservationCount += 1;
      continue;
    }
    byCurrency.get(quote).set(date, rate);
  }

  const rates = {};
  const unavailableCurrencies = [];
  let observationCount = 0;
  for (const currency of requested) {
    const observations = [...(byCurrency.get(currency) || new Map()).entries()]
      .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
      .map(([date, unitsPerEur]) => ({ date, unitsPerEur }));
    if (!observations.length) {
      unavailableCurrencies.push(currency);
      continue;
    }
    rates[currency] = observations;
    observationCount += observations.length;
  }

  return { rates, unavailableCurrencies, observationCount, invalidObservationCount };
}
