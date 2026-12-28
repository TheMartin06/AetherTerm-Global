import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dashboardDataStates,
  normalizeDashboardDataStatus,
  summarizeDashboardDataStatuses
} from "./lib/dashboard-data-status.js";

describe("Dashboard — contrato común de estado y cobertura de datos", () => {
  it("expone un conjunto explícito de estados sin confundir configuración, ausencia y error", () => {
    assert.deepEqual(dashboardDataStates, [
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
  });

  it("normaliza una muestra válida sin alterar su origen, periodo o divisa", () => {
    const result = normalizeDashboardDataStatus({
      state: "ready",
      source: "Trading 212",
      summary: "Historial actualizado.",
      updatedAt: "2026-12-24T10:00:00.000Z",
      recordCount: 12,
      currency: "eur",
      requestedPeriod: "1M",
      coveredFrom: "2026-11-24T00:00:00.000Z",
      coveredTo: "2026-12-24T00:00:00.000Z"
    });

    assert.equal(result.state, "ready");
    assert.equal(result.label, "Actualizado");
    assert.equal(result.source, "Trading 212");
    assert.equal(result.recordCount, 12);
    assert.equal(result.recordNoun, null);
    assert.equal(result.recordNounPlural, null);
    assert.equal(result.currency, "EUR");

    const dividendCount = normalizeDashboardDataStatus({
      state: "ready",
      recordCount: 1,
      recordNoun: "dividendo",
      recordNounPlural: "dividendos"
    });
    assert.equal(dividendCount.recordNoun, "dividendo");
    assert.equal(dividendCount.recordNounPlural, "dividendos");
    assert.equal(result.requestedPeriod, "1M");
    assert.equal(result.coveredFrom, "2026-11-24T00:00:00.000Z");
    assert.equal(result.coveredTo, "2026-12-24T00:00:00.000Z");
  });

  it("preserva el cero explícito y no convierte un dato desconocido en cero", () => {
    const empty = normalizeDashboardDataStatus({ state: "empty", recordCount: 0 });
    const unknown = normalizeDashboardDataStatus({ state: "partial", recordCount: null });

    assert.equal(empty.recordCount, 0);
    assert.equal(unknown.recordCount, null);
  });

  it("usa una descripción distinta para sin configurar, no solicitado y sin registros", () => {
    const notConfigured = normalizeDashboardDataStatus({ state: "not_configured" });
    const notRequested = normalizeDashboardDataStatus({ state: "not_requested" });
    const empty = normalizeDashboardDataStatus({ state: "empty" });

    assert.notEqual(notConfigured.summary, notRequested.summary);
    assert.notEqual(notRequested.summary, empty.summary);
    assert.notEqual(notConfigured.label, empty.label);
  });

  it("marca un estado desconocido como error en vez de dejar un estado sin representar", () => {
    const result = normalizeDashboardDataStatus({ state: "unknown_state" });

    assert.equal(result.state, "error");
    assert.ok(result.reasonCodes.includes("invalid_or_unknown_state"));
    assert.equal(result.tone, "danger");
  });

  it("no acepta cantidades negativas, decimales ni valores no numéricos como conteos", () => {
    assert.equal(normalizeDashboardDataStatus({ state: "ready", recordCount: -1 }).recordCount, null);
    assert.equal(normalizeDashboardDataStatus({ state: "ready", recordCount: 2.5 }).recordCount, null);
    assert.equal(normalizeDashboardDataStatus({ state: "ready", recordCount: "—" }).recordCount, null);
  });

  it("rechaza divisas y rangos temporales mal formados sin inventar cobertura", () => {
    const result = normalizeDashboardDataStatus({
      state: "partial",
      currency: "EURO",
      coveredFrom: "2026-12-24T12:00:00.000Z",
      coveredTo: "2026-12-23T12:00:00.000Z"
    });

    assert.equal(result.currency, null);
    assert.equal(result.coveredFrom, null);
    assert.equal(result.coveredTo, null);
    assert.ok(result.reasonCodes.includes("invalid_currency"));
    assert.ok(result.reasonCodes.includes("invalid_coverage_range"));
  });

  it("deduplica códigos de motivo y normaliza acciones sin aceptar destinos arbitrarios", () => {
    const result = normalizeDashboardDataStatus({
      state: "partial",
      reasonCodes: ["missing_fx", "missing_fx", "INVALID CODE", "snapshot_gap"],
      action: { id: "reload.snapshots", label: "Cargar snapshots" }
    });

    assert.deepEqual(result.reasonCodes, ["missing_fx", "snapshot_gap"]);
    assert.deepEqual(result.action, { id: "reload.snapshots", label: "Cargar snapshots" });
    assert.equal(
      normalizeDashboardDataStatus({ state: "partial", action: { id: "javascript:alert(1)", label: "Abrir" } }).action,
      null
    );
  });

  it("conserva los datos anteriores si el estado actual es un error y la fuente lo confirma", () => {
    const result = normalizeDashboardDataStatus({
      state: "error",
      summary: "No se pudo actualizar; se conserva la última captura.",
      hasPreviousData: true,
      isStale: true,
      retryable: true,
      retryAfter: "2026-12-24T12:05:00.000Z"
    });

    assert.equal(result.hasPreviousData, true);
    assert.equal(result.isStale, true);
    assert.equal(result.retryable, true);
    assert.equal(result.retryAfter, "2026-12-24T12:05:00.000Z");
  });

  it("resume el estado de todos los bloques sin perder el cero", () => {
    const summary = summarizeDashboardDataStatuses([
      { state: "ready" },
      { state: "empty" },
      { state: "partial" },
      { state: "needs_reconciliation" },
      { state: "not_comparable" },
      { state: "stale" },
      { state: "error" },
      { state: "not_configured" },
      { state: "not_requested" }
    ]);

    assert.equal(summary.total, 9);
    assert.equal(summary.ready, 1);
    assert.equal(summary.empty, 1);
    assert.equal(summary.notConfigured, 1);
    assert.equal(summary.notRequested, 1);
    assert.equal(summary.errors, 1);
    assert.equal(summary.requiresAttention, 5);
  });
});
