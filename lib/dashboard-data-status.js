const DASHBOARD_DATA_STATES = Object.freeze([
  "not_configured",
  "not_requested",
  "loading",
  "ready",
  "empty",
  "partial",
  "needs_reconciliation",
  "not_comparable",
  "stale",
  "error"
]);

const DASHBOARD_DATA_PRESENTATION = Object.freeze({
  not_configured: { label: "Sin configurar", tone: "neutral" },
  not_requested: { label: "Pendiente", tone: "neutral" },
  loading: { label: "Cargando", tone: "info" },
  ready: { label: "Actualizado", tone: "success" },
  empty: { label: "Sin datos", tone: "neutral" },
  partial: { label: "Parcial", tone: "warning" },
  needs_reconciliation: { label: "Pendiente de conciliación", tone: "warning" },
  not_comparable: { label: "No comparable", tone: "warning" },
  stale: { label: "Datos antiguos", tone: "warning" },
  error: { label: "Error", tone: "danger" }
});

const FALLBACK_SUMMARIES = Object.freeze({
  not_configured: "Falta configurar la fuente necesaria.",
  not_requested: "Los datos todavía no se han consultado.",
  loading: "Consultando datos.",
  ready: "Datos disponibles.",
  empty: "La consulta ha terminado correctamente, pero no hay registros para este ámbito.",
  partial: "Hay datos disponibles, pero la cobertura está incompleta.",
  needs_reconciliation: "Los registros necesitan conciliación antes de considerarse completos.",
  not_comparable: "Los datos actuales no permiten publicar un resultado comparable.",
  stale: "Se conserva la última muestra válida, pero está antigua.",
  error: "No se ha podido completar la última consulta."
});

function cleanText(value, maxLength) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : null;
}

function normalizeTimestamp(value) {
  if (value === null || value === undefined || value === "") return null;
  const milliseconds = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Date.parse(value)
      : NaN;
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const date = new Date(milliseconds);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function normalizeRecordCount(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const count = typeof value === "number" ? value : Number(value);
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function normalizeReasonCodes(values) {
  if (!Array.isArray(values)) return [];
  const normalized = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const code = value.trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{0,47}$/.test(code) || normalized.includes(code)) continue;
    normalized.push(code);
    if (normalized.length >= 20) break;
  }
  return normalized;
}

function normalizeAction(action) {
  if (!action || typeof action !== "object" || Array.isArray(action)) return null;
  const id = cleanText(action.id, 64);
  const label = cleanText(action.label, 80);
  if (!id || !/^[a-z][a-z0-9._-]*$/.test(id) || !label) return null;
  return { id, label };
}

/**
 * Normalizes the status metadata for one dashboard data block.
 *
 * The function is deliberately pure. It does not infer a missing value,
 * turn an unknown count into zero, or decide that a successful empty response
 * means the source is configured. Callers must provide facts from the source.
 */
export function normalizeDashboardDataStatus(input = {}) {
  const value = input && typeof input === "object" && !Array.isArray(input)
    ? input
    : {};
  const rawState = typeof value.state === "string" ? value.state.trim() : "";
  const state = DASHBOARD_DATA_STATES.includes(rawState) ? rawState : "error";
  const reasonCodes = normalizeReasonCodes(value.reasonCodes);

  if (state !== rawState) reasonCodes.push("invalid_or_unknown_state");

  let currency = null;
  if (typeof value.currency === "string" && value.currency.trim()) {
    const candidate = value.currency.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(candidate)) currency = candidate;
    else if (!reasonCodes.includes("invalid_currency")) reasonCodes.push("invalid_currency");
  }

  const updatedAt = normalizeTimestamp(value.updatedAt);
  const coveredFrom = normalizeTimestamp(value.coveredFrom);
  const coveredTo = normalizeTimestamp(value.coveredTo);
  let normalizedCoveredFrom = coveredFrom;
  let normalizedCoveredTo = coveredTo;

  if (value.coveredFrom !== null && value.coveredFrom !== undefined && !coveredFrom) {
    if (!reasonCodes.includes("invalid_coverage_start")) reasonCodes.push("invalid_coverage_start");
  }
  if (value.coveredTo !== null && value.coveredTo !== undefined && !coveredTo) {
    if (!reasonCodes.includes("invalid_coverage_end")) reasonCodes.push("invalid_coverage_end");
  }
  if (coveredFrom && coveredTo && Date.parse(coveredTo) < Date.parse(coveredFrom)) {
    normalizedCoveredFrom = null;
    normalizedCoveredTo = null;
    if (!reasonCodes.includes("invalid_coverage_range")) reasonCodes.push("invalid_coverage_range");
  }

  const rawRetryable = value.retryable;
  const retryable = typeof rawRetryable === "boolean" ? rawRetryable : null;
  const rawIsStale = value.isStale;
  const isStale = state === "stale" || rawIsStale === true;
  const presentation = DASHBOARD_DATA_PRESENTATION[state];

  return {
    state,
    label: presentation.label,
    tone: presentation.tone,
    summary: cleanText(value.summary, 240) || FALLBACK_SUMMARIES[state],
    detail: cleanText(value.detail, 800),
    source: cleanText(value.source, 80),
    updatedAt,
    recordCount: normalizeRecordCount(value.recordCount),
    recordNoun: cleanText(value.recordNoun, 32),
    recordNounPlural: cleanText(value.recordNounPlural, 32),
    currency,
    requestedPeriod: cleanText(value.requestedPeriod, 48),
    coveredFrom: normalizedCoveredFrom,
    coveredTo: normalizedCoveredTo,
    reasonCodes,
    retryable,
    retryAfter: normalizeTimestamp(value.retryAfter),
    hasPreviousData: value.hasPreviousData === true,
    isStale,
    action: normalizeAction(value.action)
  };
}

export function summarizeDashboardDataStatuses(statuses = []) {
  const rows = Array.isArray(statuses)
    ? statuses.filter((item) => item && typeof item === "object")
    : [];
  const counts = Object.fromEntries(DASHBOARD_DATA_STATES.map((state) => [state, 0]));

  for (const item of rows) {
    if (DASHBOARD_DATA_STATES.includes(item.state)) counts[item.state] += 1;
  }

  return {
    total: rows.length,
    ready: counts.ready,
    empty: counts.empty,
    loading: counts.loading,
    partial: counts.partial,
    needsReconciliation: counts.needs_reconciliation,
    notComparable: counts.not_comparable,
    stale: counts.stale,
    notConfigured: counts.not_configured,
    notRequested: counts.not_requested,
    errors: counts.error,
    requiresAttention:
      counts.partial +
      counts.needs_reconciliation +
      counts.not_comparable +
      counts.stale +
      counts.error
  };
}

export const dashboardDataStates = DASHBOARD_DATA_STATES;
