export const DASHBOARD_COVERAGE_STATES = Object.freeze([
  "not_loaded",
  "not_configured",
  "loading",
  "no_data",
  "partial",
  "reconciliation_pending",
  "not_comparable",
  "error",
  "ready"
]);

const STATE_PRESENTATION = Object.freeze({
  not_loaded: {
    label: "Sin consultar",
    tone: "neutral",
    defaultMessage: "Este panel todavía no se ha consultado."
  },
  not_configured: {
    label: "Sin configurar",
    tone: "neutral",
    defaultMessage: "Falta configurar la fuente necesaria para este panel."
  },
  loading: {
    label: "Cargando",
    tone: "info",
    defaultMessage: "Consultando la fuente de datos."
  },
  no_data: {
    label: "Sin datos",
    tone: "neutral",
    defaultMessage: "La consulta ha terminado correctamente, pero no hay registros para este ámbito."
  },
  partial: {
    label: "Parcial",
    tone: "warning",
    defaultMessage: "Hay datos disponibles, pero la cobertura está incompleta."
  },
  reconciliation_pending: {
    label: "Pendiente de conciliación",
    tone: "warning",
    defaultMessage: "Los datos están cargados, pero falta conciliarlos con otra fuente."
  },
  not_comparable: {
    label: "No comparable",
    tone: "warning",
    defaultMessage: "Los datos disponibles no cumplen los requisitos para calcular esta métrica."
  },
  error: {
    label: "Error",
    tone: "danger",
    defaultMessage: "No se ha podido consultar esta fuente."
  },
  ready: {
    label: "Actualizado",
    tone: "success",
    defaultMessage: "Los datos están disponibles y cumplen los controles de integridad."
  }
});

function cleanText(value, maxLength = 180) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function normalizeRecordCount(value) {
  if (typeof value === "boolean" || value === null || value === undefined || value === "") {
    return null;
  }
  const number = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function normalizeTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
}

function deriveStatus(input, recordCount, hasUsableData) {
  if (input.configured === false) return "not_configured";
  if (input.loaded === false) return "not_loaded";
  if (input.loading === true) return "loading";
  if (input.error) return "error";
  if (input.reconciliationPending === true) return "reconciliation_pending";
  if (input.comparable === false) return "not_comparable";
  if (input.emptyConfirmed === true || (recordCount === 0 && input.complete === true)) {
    return "no_data";
  }
  if (input.complete === false || input.partial === true) return "partial";
  if (hasUsableData || input.complete === true) return "ready";
  return "not_loaded";
}

/**
 * Normalizes one panel's data coverage without inventing values.
 * The current time is injectable so freshness decisions remain deterministic in tests.
 */
export function resolveDashboardCoverage(input = {}, nowMs = Date.now()) {
  const descriptor = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const recordCount = normalizeRecordCount(descriptor.recordCount);
  const updatedAt = normalizeTimestamp(descriptor.updatedAt);
  const updatedAtMs = updatedAt ? Date.parse(updatedAt) : null;
  const source = cleanText(descriptor.source, 80) || null;
  const period = cleanText(descriptor.period, 80) || null;
  const currencyCandidate = cleanText(descriptor.currency, 16).toUpperCase();
  const currency = /^[A-Z]{3}$/.test(currencyCandidate) ? currencyCandidate : null;
  const hasUsableData = typeof descriptor.hasUsableData === "boolean"
    ? descriptor.hasUsableData
    : recordCount !== null && recordCount > 0;

  const explicitStatus = DASHBOARD_COVERAGE_STATES.includes(descriptor.status)
    ? descriptor.status
    : null;
  const status = explicitStatus || deriveStatus(descriptor, recordCount, hasUsableData);
  const presentation = STATE_PRESENTATION[status];

  const maxAgeMs = typeof descriptor.maxAgeMs === "number" &&
      Number.isFinite(descriptor.maxAgeMs) && descriptor.maxAgeMs >= 0
    ? descriptor.maxAgeMs
    : null;
  const validNow = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  let freshness = "unknown";
  if (updatedAtMs !== null && updatedAtMs <= validNow && maxAgeMs !== null) {
    freshness = (validNow - updatedAtMs) <= maxAgeMs ? "fresh" : "stale";
  }

  return Object.freeze({
    status,
    label: presentation.label,
    tone: presentation.tone,
    message: cleanText(descriptor.message, 500) ||
      cleanText(descriptor.error, 500) ||
      cleanText(descriptor.reason, 500) ||
      presentation.defaultMessage,
    source,
    updatedAt,
    period,
    recordCount,
    recordLabel: cleanText(descriptor.recordLabel, 32) || "registros",
    recordLabelSingular: cleanText(descriptor.recordLabelSingular, 32) || "registro",
    currency,
    reason: cleanText(descriptor.reason, 500) || null,
    nextStep: cleanText(descriptor.nextStep, 240) || null,
    hasUsableData,
    freshness,
    maxAgeMs
  });
}

export function formatDashboardCoverageMetadata(coverageInput = {}) {
  const coverage = DASHBOARD_COVERAGE_STATES.includes(coverageInput?.status)
    ? coverageInput
    : resolveDashboardCoverage(coverageInput);
  const parts = [];

  if (coverage.source) parts.push(coverage.source);
  if (coverage.period) parts.push(coverage.period);
  if (coverage.recordCount !== null && coverage.recordCount !== undefined) {
    const noun = coverage.recordCount === 1
      ? coverage.recordLabelSingular
      : coverage.recordLabel;
    parts.push(coverage.recordCount + " " + noun);
  }
  if (coverage.currency) parts.push(coverage.currency);
  if (coverage.updatedAt) {
    const date = new Date(coverage.updatedAt);
    const dateLabel = new Intl.DateTimeFormat("es-ES", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Madrid"
    }).format(date);
    parts.push("Actualizado " + dateLabel);
  }
  if (coverage.freshness === "stale") parts.push("datos antiguos");
  return parts.join(" · ");
}

export function dashboardCoverageStatePresentation(status) {
  const key = DASHBOARD_COVERAGE_STATES.includes(status) ? status : "not_loaded";
  return STATE_PRESENTATION[key];
}
