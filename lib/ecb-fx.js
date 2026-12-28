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

function parseCsvRow(line) {
  const fields = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      fields.push(value);
      value = "";
    } else {
      value += char;
    }
  }
  fields.push(value);
  return fields;
}

export function parseEcbDailyCsv(csvText) {
  if (typeof csvText !== "string" || !csvText.trim()) return [];
  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const headers = parseCsvRow(lines[0]).map((header) => header.trim().toUpperCase());
  const dateIndex = headers.indexOf("TIME_PERIOD");
  const valueIndex = headers.indexOf("OBS_VALUE");
  if (dateIndex < 0 || valueIndex < 0) return [];
  const byDate = new Map();
  for (const line of lines.slice(1)) {
    const row = parseCsvRow(line);
    const date = row[dateIndex]?.trim();
    const rawValue = row[valueIndex]?.trim();
    const rate = rawValue === "" ? NaN : Number(rawValue);
    if (!isValidIsoDateOnly(date) || !Number.isFinite(rate) || rate <= 0) continue;
    byDate.set(date, rate);
  }
  return [...byDate.entries()]
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, unitsPerEur]) => ({ date, unitsPerEur }));
}

export function buildEcbDailySeriesUrl(currency, from, to) {
  const code = String(currency || "").trim().toUpperCase();
  if (!ECB_SUPPORTED_CURRENCIES.has(code) || code === "EUR") {
    throw new TypeError("Divisa BCE no válida para una serie diaria frente al EUR.");
  }
  if (!isValidIsoDateOnly(from) || !isValidIsoDateOnly(to) || to < from) {
    throw new TypeError("Rango de fechas BCE no válido.");
  }
  const params = new URLSearchParams({
    startPeriod: from,
    endPeriod: to,
    format: "csvdata"
  });
  return "https://data-api.ecb.europa.eu/service/data/EXR/D." +
    code + ".EUR.SP00.A?" + params.toString();
}
