import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DASHBOARD_COVERAGE_STATES,
  dashboardCoverageStatePresentation,
  formatDashboardCoverageMetadata,
  resolveDashboardCoverage
} from "./lib/dashboard-coverage.js";

describe("Dashboard coverage — contrato común de estados", () => {
  it("expone exactamente los estados canónicos documentados", () => {
    assert.deepEqual(DASHBOARD_COVERAGE_STATES, [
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
  });

  it("distingue una fuente no configurada de un panel aún no consultado", () => {
    assert.equal(resolveDashboardCoverage({ configured: false }).status, "not_configured");
    assert.equal(resolveDashboardCoverage({ loaded: false }).status, "not_loaded");
  });

  it("no interpreta un array inicial vacío como una consulta confirmada sin datos", () => {
    assert.equal(resolveDashboardCoverage({ recordCount: 0 }).status, "not_loaded");
    assert.equal(resolveDashboardCoverage({ recordCount: 0, complete: true }).status, "no_data");
    assert.equal(resolveDashboardCoverage({ emptyConfirmed: true }).status, "no_data");
  });

  it("prioriza configuración, carga, error y conciliación al derivar un estado", () => {
    assert.equal(resolveDashboardCoverage({ configured: false, loading: true }).status, "not_configured");
    assert.equal(resolveDashboardCoverage({ loading: true, error: "timeout" }).status, "loading");
    assert.equal(resolveDashboardCoverage({ error: "timeout" }).status, "error");
    assert.equal(resolveDashboardCoverage({ reconciliationPending: true, comparable: false }).status, "reconciliation_pending");
  });

  it("distingue datos parciales y datos no comparables de una lectura lista", () => {
    assert.equal(resolveDashboardCoverage({ hasUsableData: true, complete: false }).status, "partial");
    assert.equal(resolveDashboardCoverage({ hasUsableData: true, comparable: false }).status, "not_comparable");
    assert.equal(resolveDashboardCoverage({ hasUsableData: true, complete: true }).status, "ready");
  });

  it("respeta estados explícitos proporcionados por el adaptador de cada fuente", () => {
    assert.equal(resolveDashboardCoverage({ status: "no_data", hasUsableData: true }).status, "no_data");
    assert.equal(resolveDashboardCoverage({ status: "reconciliation_pending" }).label, "Pendiente de conciliación");
    assert.equal(resolveDashboardCoverage({ status: "unknown" }).status, "not_loaded");
  });

  it("conserva datos anteriores durante carga o error sin declararlos nuevos", () => {
    const loading = resolveDashboardCoverage({ loading: true, hasUsableData: true, recordCount: 12 });
    const error = resolveDashboardCoverage({ error: "timeout", hasUsableData: true, recordCount: 12 });

    assert.equal(loading.status, "loading");
    assert.equal(loading.hasUsableData, true);
    assert.equal(error.status, "error");
    assert.equal(error.hasUsableData, true);
    assert.equal(error.message, "timeout");
  });
});

describe("Dashboard coverage — metadatos y frescura", () => {
  const now = Date.parse("2026-12-24T12:00:00.000Z");

  it("normaliza fuente, periodo, recuento y divisa sin inventar valores", () => {
    const result = resolveDashboardCoverage({
      status: "ready",
      source: " Trading 212 ",
      period: " 1Y ",
      recordCount: "4",
      currency: "eur",
      updatedAt: now
    }, now);

    assert.equal(result.source, "Trading 212");
    assert.equal(result.period, "1Y");
    assert.equal(result.recordCount, 4);
    assert.equal(result.currency, "EUR");
    assert.equal(result.updatedAt, new Date(now).toISOString());
  });

  it("rechaza recuentos fraccionarios, booleanos y divisas inválidas", () => {
    const result = resolveDashboardCoverage({
      recordCount: true,
      currency: "EURO",
      updatedAt: "fecha-no-válida"
    }, now);

    assert.equal(result.recordCount, null);
    assert.equal(result.currency, null);
    assert.equal(result.updatedAt, null);
  });

  it("distingue datos frescos, antiguos y con antigüedad desconocida", () => {
    const recent = resolveDashboardCoverage({
      status: "ready",
      updatedAt: now - 30_000,
      maxAgeMs: 60_000
    }, now);
    const stale = resolveDashboardCoverage({
      status: "ready",
      updatedAt: now - 120_000,
      maxAgeMs: 60_000
    }, now);
    const unknown = resolveDashboardCoverage({ status: "ready" }, now);

    assert.equal(recent.freshness, "fresh");
    assert.equal(stale.freshness, "stale");
    assert.equal(unknown.freshness, "unknown");
  });

  it("deja la frescura como desconocida si no se ha definido un umbral", () => {
    const result = resolveDashboardCoverage({
      status: "ready",
      updatedAt: now - 60_000
    }, now);
    assert.equal(result.freshness, "unknown");
  });

  it("no considera fresca una marca temporal futura", () => {
    const result = resolveDashboardCoverage({
      status: "ready",
      updatedAt: now + 60_000,
      maxAgeMs: 60_000
    }, now);

    assert.equal(result.freshness, "unknown");
  });

  it("formatea metadatos sin añadir campos que no están disponibles", () => {
    const result = resolveDashboardCoverage({
      status: "ready",
      source: "Neon",
      period: "3M",
      recordCount: 2,
      recordLabel: "capturas",
      recordLabelSingular: "captura",
      currency: "EUR",
      updatedAt: now - 120_000,
      maxAgeMs: 60_000
    }, now);
    const metadata = formatDashboardCoverageMetadata(result);

    assert.match(metadata, /Neon/);
    assert.match(metadata, /3M/);
    assert.match(metadata, /2 capturas/);
    assert.match(metadata, /EUR/);
    assert.match(metadata, /Actualizado/);
    assert.match(metadata, /datos antiguos/);
  });

  it("formatea correctamente el singular de los recuentos", () => {
    const result = resolveDashboardCoverage({ status: "ready", recordCount: 1 });
    assert.match(formatDashboardCoverageMetadata(result), /1 registro/);
    const snapshot = resolveDashboardCoverage({
      status: "ready",
      recordCount: 1,
      recordLabel: "capturas",
      recordLabelSingular: "captura"
    });
    assert.match(formatDashboardCoverageMetadata(snapshot), /1 captura/);
  });

  it("limita y normaliza los textos de explicación y siguiente paso", () => {
    const result = resolveDashboardCoverage({
      status: "partial",
      reason: "  Faltan    conversiones históricas  ",
      nextStep: " Descarga el CSV original "
    });

    assert.equal(result.message, "Faltan conversiones históricas");
    assert.equal(result.nextStep, "Descarga el CSV original");
    assert.equal(result.tone, "warning");
  });

  it("proporciona presentación neutra para estados desconocidos", () => {
    assert.equal(dashboardCoverageStatePresentation("invalid").label, "Sin consultar");
  });
});
