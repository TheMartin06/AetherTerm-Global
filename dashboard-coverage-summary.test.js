import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");

describe("UI — resumen transversal de cobertura del dashboard", () => {
  it("coloca un estado accesible en la parte superior de la vista", () => {
    assert.match(html, /id="dashboard-coverage-summary" role="status" aria-live="polite"/);
    assert.match(html, /Este indicador no realiza peticiones adicionales/);
    assert.ok(html.includes('id="dashboard-coverage-summary"'));
    assert.ok(html.includes('id="dashboard-coverage-summary"'));
    assert.match(app, /function renderDashboardCoverageVisual\(summaryEl, coverage, metrics\)/);
    assert.match(app, /function renderDashboardCoverageEmpty\(summaryEl, coverage\)/);
    assert.match(app, /dashboard-coverage-summary dashboard-coverage-tone-/);
    assert.match(app, /dashboard-coverage-state-chip dashboard-coverage-chip-/);
    assert.match(app, /dashboard-coverage-segment-confirmed bar-width-/);
    assert.match(app, /dashboard-coverage-segment-attention bar-width-/);
    assert.match(app, /dashboard-coverage-segment-pending bar-width-/);
    assert.match(app, /setAttribute\('aria-label', accessibleSummary\)/);
    assert.match(styles, /\.dashboard-coverage-summary/);
    assert.match(styles, /\.dashboard-coverage-track/);
  });

  it("agrega solo estados ya renderizados y distingue atención, carga y pendientes", () => {
    assert.match(app, /const DASHBOARD_COVERAGE_STATUS_IDS = Object\.freeze\(\[/);
    assert.match(app, /function renderDashboardCoverageSummary\(\)/);
    assert.match(app, /dataset\.coverageStatus/);
    assert.match(app, /counts\.ready \+ counts\.empty/);
    assert.match(app, /counts\.partial \+ counts\.needs_reconciliation/);
    assert.match(app, /counts\.not_configured \+ counts\.not_requested/);
    assert.match(app, /Estados ya visibles · sin consultas adicionales/);
    assert.match(app, /elementId !== 'dashboard-coverage-summary'/);
    const summaryStart = app.indexOf("function renderDashboardCoverageSummary()");
    const summaryEnd = app.indexOf("function renderDashboardDataStatus(", summaryStart);
    assert.ok(summaryStart >= 0 && summaryEnd > summaryStart);
    assert.doesNotMatch(app.slice(summaryStart, summaryEnd), /fetch\(/);
  });


  it("clasifica cada bloque una sola vez en el gráfico y reserva el resto para pendientes", () => {
    assert.match(app, /const pending = Math\.max\(0, total - confirmed - attention\)/);
    assert.match(app, /const confirmedWidth = Math\.floor\(\(confirmed \/ total\) \* 100\)/);
    assert.match(app, /const attentionWidth = Math\.floor\(\(attention \/ total\) \* 100\)/);
    assert.match(app, /const pendingWidth = Math\.max\(0, 100 - confirmedWidth - attentionWidth\)/);
    const visualStart = app.indexOf("function renderDashboardCoverageVisual(");
    const visualEnd = app.indexOf("function renderDashboardCoverageEmpty(", visualStart);
    const visualRenderer = app.slice(visualStart, visualEnd);
    assert.ok(visualStart >= 0 && visualEnd > visualStart);
    assert.match(visualRenderer, /confirmed \+\s*' bloques correctos'/);
    assert.match(visualRenderer, /attention \+\s*' requieren atención'/);
    assert.match(visualRenderer, /pending \+\s*' pendientes'/);
    const summaryStart = app.indexOf("function renderDashboardCoverageSummary()");
    const summaryEnd = app.indexOf("function renderDashboardDataStatus(", summaryStart);
    assert.doesNotMatch(app.slice(summaryStart, summaryEnd), /fetch\(/);
  });

  it("mantiene un estado vacío explícito antes de que haya lecturas", () => {
    assert.match(app, /renderDashboardCoverageEmpty\(summaryEl, coverage\)/);
    assert.match(app, /Esperando primeras lecturas/);
    assert.match(app, /Los indicadores aparecerán conforme consultes las fuentes/);
  });

  it("distingue Gemini configurado de una disponibilidad de modelo aún no comprobada", () => {
    assert.ok(app.includes("renderDashboardDataStatus('gemini-server-status'"));
    assert.ok(app.includes("state: keyConfigured ? 'not_requested' : 'not_configured'"));
    assert.ok(app.includes("disponibilidad de Gemini solo se valida al solicitar un análisis"));
    assert.ok(html.includes('id="gemini-server-status" role="status" aria-live="polite"'));
  });

  it("normaliza el estado de analítica histórica en lugar de dejar mensajes sin estado", () => {
    assert.ok(app.includes("const setAnalyticsCoverageStatus = (state, summary)"));
    assert.ok(app.includes("selected.positionCount !== null"));
    assert.ok(app.includes("selected.positionCount !== undefined"));
    assert.ok(app.includes("setAnalyticsCoverageStatus(\n          'not_requested'"));
    assert.ok(app.includes("selected.dataStatus === 'error' ? 'error' : 'partial'"));
    assert.ok(app.includes("setAnalyticsCoverageStatus('error'"));
    assert.ok(app.includes("setAnalyticsCoverageStatus(\n          'not_comparable'"));
    assert.ok(html.includes('id="position-snapshot-history-analytics-status" role="status" aria-live="polite"'));
  });

  it("incluye los paneles P0 y P1 relevantes sin crear otra fuente de datos", () => {
    for (const id of [
      "portfolio-data-status",
      "portfolio-intelligence-status",
      "gemini-server-status",
      "dividend-coverage-status",
      "orders-coverage-status",
      "allocation-coverage-status",
      "snapshot-evolution-coverage-status",
      "position-snapshot-history-status",
      "position-snapshot-history-analytics-status",
      "position-snapshot-history-comparison-status",
      "quote-sync-status",
      "news-feed-coverage-status",
      "globe-news-coverage-status",
      "price-alerts-coverage-status",
      "backup-status-summary"
    ]) {
      assert.ok(app.includes("'" + id + "'"), "Falta el panel " + id + " en el resumen transversal.");
    }
  });
});
