import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
const actions = fs.readFileSync(new URL("./index-events.js", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const serviceWorker = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");
const quoteApi = fs.readFileSync(new URL("./api/quote.js", import.meta.url), "utf8");
const browserModules = fs.readFileSync(new URL("./position-snapshot-trend-browser.js", import.meta.url), "utf8");
const dashboardDataStatusBrowser = fs.readFileSync(new URL("./dashboard-data-status-browser.js", import.meta.url), "utf8");

describe("UI — identidad de versión y regresiones de cartera", () => {
  it("identifica la compilación v1.15.0-rc1 y preserva la versión de esquema de backup", () => {
    assert.match(html, /<title>AetherTerm Global v1\.15\.0-rc1/);
    assert.match(html, /<span>v1\.15\.0-rc1<\/span>/);
    assert.match(html, /v1\.15\.0-rc1 · Release Candidate/);
    assert.match(html, /v1\.14\.0 · Observabilidad y cobertura/);
    assert.match(html, /v1\.13\.0 · Atribución de rendimiento/);
    assert.match(app, /version: 'v1\.13\.0'/);
    assert.doesNotMatch(html, /<span>v1\.12\.0<\/span>/);
    assert.doesNotMatch(app, /version: 'v1\.12\.0'/);
    assert.match(html, /<span[^>]*>Herramientas<\/span>/);
    assert.doesNotMatch(html, /Cierre v1\.12\.0/);
  });

  it("usa el normalizador puro compartido para restaurar backups legacy", () => {
    assert.match(app, /window\.normalizeBackupImportPayload/);
    assert.match(app, /normalizeBackupImportPayload\(parsed, MAX_DAILY_SNAPSHOTS\)/);
    assert.match(browserModules, /from "\.\/lib\/backup-import\.js"/);
    assert.match(browserModules, /window\.normalizeBackupImportPayload = normalizeBackupImportPayload/);
    assert.match(serviceWorker, /\.\/lib\/backup-import\.js/);
  });

  it("añade una sección de análisis sin sustituir el globo, el gráfico ni la cartera actual", () => {
    assert.match(html, /id="portfolio-intelligence-section"/);
    assert.match(html, /id="portfolio-section"/);
    assert.match(html, /id="portfolio-positions-grid"/);
    assert.match(html, /id="globe-container"/);
    assert.match(html, /TradingView Official Widget Script/);
    assert.match(html, /id="portfolio-evolution-canvas"/);
  });

  it("expone los indicadores y gráficos que ya calcula el endpoint", () => {
    for (const id of [
      "portfolio-intel-invested",
      "portfolio-intel-cash",
      "portfolio-intel-count",
      "portfolio-intel-top1",
      "portfolio-intel-top1-track",
      "portfolio-intel-top1-bar",
      "portfolio-intel-top5",
      "portfolio-intel-top5-track",
      "portfolio-intel-top5-bar",
      "portfolio-intel-effective",
      "portfolio-intel-hhi",
      "portfolio-intel-currency-breakdown",
      "portfolio-intel-type-breakdown",
      "portfolio-intel-top-holdings"
    ]) {
      assert.ok(html.includes(`id="${id}"`), `Falta el elemento ${id}`);
    }
  });

  it("presenta capital como métricas principales y concentración como barras visuales comparables", () => {
    assert.match(html, /portfolio-hero-metric p-3/);
    assert.match(html, /id="portfolio-intel-top1-track" role="img"/);
    assert.match(html, /id="portfolio-intel-top5-track" role="img"/);
    assert.match(html, /Cómo leer estas métricas/);
    assert.match(app, /const setConcentrationBar = \(trackId, fillId, rawValue, label, palette\)/);
    assert.match(app, /const percentage = valuationComplete \? toPortfolioIntelligenceNumber\(rawValue\) : null/);
    assert.match(app, /portfolioIntelligenceBarClass\(percentage\)/);
    assert.match(app, /percentage === null[\s\S]{0,100}dato no comparable/);
    assert.match(styles, /\.portfolio-intel-concentration-fill-top1/);
    assert.match(styles, /\.portfolio-intel-concentration-fill-top5/);
    assert.match(styles, /\.portfolio-intel-method-details/);
    assert.doesNotMatch(app, /portfolio-intel-concentration-fill[^\n]*style=/);
  });

  it("visualiza la concentración como Top 1, posiciones 2–5 y resto sin inventar porcentajes", () => {
    for (const id of [
      "portfolio-intel-concentration-mix",
      "portfolio-intel-concentration-stacked",
      "portfolio-intel-concentration-top1",
      "portfolio-intel-concentration-next",
      "portfolio-intel-concentration-rest"
    ]) {
      assert.ok(html.includes('id="' + id + '"'));
    }
    assert.ok(html.includes("Peso sobre las posiciones invertidas · efectivo excluido"));
    assert.ok(app.includes("function renderPortfolioIntelligenceConcentrationMix(concentration, valuationComplete)"));
    assert.ok(app.includes("top1 >= 0 && top1 <= top5 && top5 <= 100"));
    assert.ok(app.includes("const nextWeight = Math.max(0, top5 - top1)"));
    assert.ok(app.includes("const restWeight = Math.max(0, 100 - top5)"));
    assert.ok(app.includes("const restWidth = Math.max(0, 100 - top1Width - nextWidth)"));
    assert.ok(app.includes("Los porcentajes suman el 100%; el efectivo disponible queda excluido"));
    assert.ok(app.includes("renderPortfolioIntelligenceConcentrationMix(concentration, valuationComplete)"));
    assert.ok(styles.includes(".portfolio-intel-stacked-track"));
    assert.ok(styles.includes(".portfolio-intel-segment-top1"));
    assert.ok(styles.includes(".portfolio-intel-segment-next"));
    assert.ok(styles.includes(".portfolio-intel-segment-rest"));
    const rendererStart = app.indexOf("function renderPortfolioIntelligenceConcentrationMix");
    const rendererEnd = app.indexOf("function renderPortfolioIntelligence(data)", rendererStart);
    const renderer = app.slice(rendererStart, rendererEnd);
    assert.ok(rendererStart >= 0 && rendererEnd > rendererStart);
    assert.ok(!renderer.includes("style="));
  });

  it("resume el histórico con lecturas completas y llama al cambio una variación observada, no rentabilidad", () => {
    assert.match(html, /id="position-snapshot-history-trend-summary"/);
    assert.match(app, /window\.summarizePositionSnapshotTrend/);
    assert.match(app, /summary\.completeSnapshotCount/);
    assert.match(app, /Cambio de valor observado/);
    assert.match(app, /Cambio de valoración, no rentabilidad/);
    assert.match(styles, /\.position-snapshot-trend-summary-grid/);
    assert.match(styles, /\.position-snapshot-trend-summary-positive/);
    assert.match(styles, /\.position-snapshot-trend-summary-negative/);
    assert.match(app, /Se necesitan dos capturas completas para calcular un cambio/);
  });

  it("no asigna EUR ni conversión 1:1 a activos nuevos sin divisa confirmada", () => {
    const start = app.indexOf("async function handleUniversalSearch(e)");
    const end = app.indexOf("function selectActiveAsset", start);
    const handler = app.slice(start, end);
    assert.ok(start >= 0 && end > start);
    assert.match(handler, /resolved\.currency/);
    assert.match(handler, /const resolvedCurrency = \/\^\[A-Z\]\{3\}\$\/\.test\(rawResolvedCurrency\)/);
    assert.match(handler, /quoteCcy: resolvedCurrency \|\| '—'/);
    assert.match(handler, /fxToEur: resolvedCurrency === 'EUR' \? 1\.0 : null/);
    assert.doesNotMatch(handler, /quoteCcy: 'EUR'/);
    assert.doesNotMatch(handler, /fxToEur: 1\.0/);
    assert.match(app, /'ORO': \{[^}]*currency: 'USD'/);
    assert.match(app, /'PLATA': \{[^}]*currency: 'USD'/);
    assert.match(app, /'SAN': \{[^}]*currency: 'EUR'/);
  });

  it("compara la concentración Top 1 y Top 5 entre capturas completas con eje cero en puntos porcentuales", () => {
    assert.ok(html.includes('id="position-snapshot-history-concentration-shift"'));
    assert.ok(app.includes("function renderPositionSnapshotConcentrationShift(comparison)"));
    assert.ok(app.includes("comparison.completeComparison !== true"));
    assert.ok(app.includes("previousWeightPct"));
    assert.ok(app.includes("currentWeightPct"));
    assert.ok(app.includes("Top 1 y Top 5 se recalculan por separado en cada fecha"));
    assert.ok(app.includes("no es rentabilidad"));
    assert.ok(styles.includes(".position-history-concentration-zero"));
    assert.ok(styles.includes(".position-history-concentration-increase"));
    assert.ok(styles.includes(".position-history-concentration-decrease"));
    assert.ok(styles.includes(".position-history-concentration-width-50"));
    const start = app.indexOf("function renderPositionSnapshotConcentrationShift(comparison)");
    const end = app.indexOf("function renderPositionSnapshotComparison(comparison)", start);
    const renderer = app.slice(start, end);
    assert.ok(start >= 0 && end > start);
    assert.ok(!renderer.includes("fetch("));
    assert.doesNotMatch(renderer, /style\\s*=/);
  });

  it("consulta el endpoint privado bajo demanda y mantiene una caché local breve", () => {
    assert.match(app, /fetch\(endpoint/);
    assert.match(app, /'\/api\/portfolio-intelligence\?refresh=1'/);
    assert.match(app, /elapsedSinceRequest < 5500/);
    assert.match(app, /reserveT212AccountSummarySlot\(\)/);
    assert.match(app, /navigator\.locks[\s\S]*?navigator\.locks\.request/);
    assert.match(app, /localStorage\.getItem/);
    assert.match(app, /localStorage\.setItem/);
    assert.match(app, /Otra pestaña ha consultado Trading 212 hace poco/);
    assert.match(app, /aetherterm:t212-account-summary:last-request/);
    assert.match(app, /navigator\.locks\.request\(T212_SUMMARY_REQUEST_LOCK, reserve\)/);
    const syncStart = app.indexOf('async function syncTrading212Account');
    const syncSnippet = app.slice(syncStart, syncStart + 1800);
    assert.match(syncSnippet, /reserveT212AccountSummarySlot\(\)/);
    assert.match(syncSnippet, /!sharedSlot\.allowed/);
    assert.match(app, /localCacheTtlMs = portfolioIntelligenceState\.data\?\.dataStatus === 'complete'/);
    assert.match(app, /const fetchedAtMs = Date\.parse\(String\(payload\.fetchedAt/);
    assert.match(app, /loadedAt = Number\.isFinite\(fetchedAtMs\)[\s\S]*?Date\.now\(\)/);
    assert.match(app, /45000[\s\S]*: 5000/);
    assert.match(app, /if \(tab === 'ANALYSIS'\) loadPortfolioIntelligence\(false\)/);
    assert.match(actions, /"95"[\s\S]*loadPortfolioIntelligence\(true\)/);
    assert.match(actions, /"96"[\s\S]*setMobileTab\('ANALYSIS'\)/);
    assert.doesNotMatch(app.slice(app.indexOf("DOMContentLoaded")), /loadPortfolioIntelligence\(true\)/);
  });

  it("conecta el histórico diario de posiciones con carga manual y selector de fecha", () => {
    for (const id of [
      "position-snapshot-history-load",
      "position-snapshot-history-status",
      "position-snapshot-history-content",
      "position-snapshot-history-date",
      "position-snapshot-history-summary",
      "position-snapshot-history-positions",
      "position-snapshot-history-older",
      "position-snapshot-history-trend",
      "position-snapshot-history-analytics",
      "position-snapshot-history-analysis-top10",
      "position-snapshot-history-analysis-top-holdings",
      "position-snapshot-history-compare",
      "position-snapshot-history-export",
      "position-snapshot-history-comparison",
      "position-snapshot-history-comparison-status",
      "position-snapshot-history-comparison-table",
      "position-snapshot-history-comparison-export"
    ]) {
      assert.ok(html.includes('id="' + id + '"'), 'Falta el elemento ' + id);
    }
    assert.match(app, /const endpoint = '\/api\/position-snapshots\?limit=90&offset=' \+ offset \+ suffix/);
    assert.match(app, /payload\.migrationRequired/);
    assert.match(app, /if \(!positionSnapshotHistoryState\.snapshots\.length\)[\s\S]*position-snapshot-history-content/);
    assert.match(app, /hasPreviousData: positionSnapshotHistoryState\.snapshots\.length > 0/);
    assert.doesNotMatch(app, /positionSnapshotHistoryState\.snapshots = \[\]/);
    assert.match(app, /const offset = appendOlder \? positionSnapshotHistoryState\.pageOffset : 0/);
    assert.match(app, /positionSnapshotHistoryState\.pageOffset \+= fetchedPageRows\.length/);
    assert.match(app, /if \(selected && !snapshots\.some\(\(row\) => row\.snapshotDate === selected\.snapshotDate\)\)/);
    assert.match(app, /function loadOlderPositionSnapshotHistory\(\)/);
    assert.match(app, /positionSnapshotHistoryState\.hasMore = payload\.hasMore === true/);
    assert.match(app, /Esta lectura no consulta Trading 212/);
    assert.match(app, /function renderPositionSnapshotHistory\(payload\)/);
    assert.match(app, /function loadPositionSnapshotComparison\(\)/);
    assert.match(app, /function exportSelectedPositionSnapshotCsv\(\)/);
    assert.match(app, /function exportPositionSnapshotComparisonCsv\(\)/);
    assert.match(app, /aetherterm-comparacion-posiciones-/);
    assert.match(app, /aetherterm-historico-posiciones-/);
    assert.match(actions, /"102"[\s\S]*exportPositionSnapshotComparisonCsv\(\)/);
    assert.match(app, /function escapeCsvSpreadsheetTextCell\(value\)/);
    assert.match(app, /escapeCsvSpreadsheetTextCell\(value\)/);
    assert.match(app, /\^\\s\*\[=\+\\-@\]/);
    assert.match(app, /safePositionFields/);
    assert.match(actions, /"101"[\s\S]*exportSelectedPositionSnapshotCsv\(\)/);
    assert.match(app, /includePrevious=1/);
    assert.match(app, /position\.previousWeightPct/);
    assert.match(app, /position\.currentWeightPct/);
    assert.match(app, /position\.weightChangePp/);
    assert.match(app, /position\.quantityChange/);
    assert.match(app, /position\.quantityChange > 0 \? '\+' : position\.quantityChange < 0 \? '-' : ''/);
    assert.match(app, /CantidadAnterior/);
    assert.match(app, /CambioUnidades/);
    assert.match(app, /PesoAnteriorPct/);
    assert.match(app, /CambioPesoPuntosPorcentuales/);
    assert.match(app, /window\.comparePositionSnapshots/);
    assert.match(app, /positionSnapshotHistoryState\.comparisonInFlight/);
    assert.match(actions, /"100"[\s\S]*loadPositionSnapshotComparison\(\)/);
    assert.match(app, /function renderPositionSnapshotTrend\(containerId, snapshots, baseCurrency\)/);
    assert.match(app, /window\.buildPositionSnapshotTrend/);
    assert.match(app, /position-snapshot-trend-swatch-invested/);
    assert.match(app, /position-snapshot-trend-swatch-positions/);
    assert.doesNotMatch(app, /position-snapshot-trend-swatch[^\n]*style=/);
    assert.match(app, /No hay capturas comparables suficientes/);
    assert.match(html, /type="module" src="position-snapshot-trend-browser\.js"/);
    assert.match(serviceWorker, /aetherterm-v1\.15-rc1/);
    assert.match(html, /app\.js\?v=1\.15\.0-rc1/);
    assert.match(serviceWorker, /\.\/app\.js\?v=1\.15\.0-rc1/);
    assert.match(serviceWorker, /\.\/lib\/position-snapshot-trend\.js/);
    assert.match(serviceWorker, /\.\/lib\/position-snapshot-comparison\.js/);
    assert.match(serviceWorker, /\.\/lib\/portfolio-analytics\.js/);
    assert.match(serviceWorker, /\.\/lib\/backup-import\.js/);
    assert.match(serviceWorker, /aetherterm-v1\.15-rc1/);
    const htmlIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(htmlIds).size, htmlIds.length, "El HTML no debe repetir identificadores de elementos.");
    assert.match(app, /function renderPositionSnapshotAnalytics\(selected, positions\)/);
    assert.match(app, /position-snapshot-history-analysis-top10/);
    assert.match(app, /concentration\.top10WeightPct/);
    assert.match(app, /Array\.isArray\(result\.topHoldings\)[\s\S]*?slice\(0, 10\)/);
    assert.match(app, /position-snapshot-history-analysis-top-holdings/);
    assert.match(app, /const name = escapeHtml\(holding\.name/);
    assert.match(app, /selected\.dataStatus !== 'complete'/);
    assert.match(app, /calculatePortfolioComposition/);
    assert.match(app, /const name = escapeHtml\(position\.instrumentName/);
    assert.match(actions, /"97"[\s\S]*loadPositionSnapshotHistory\(''\)/);
    assert.match(actions, /"98"[\s\S]*loadPositionSnapshotHistory\(event\.target\.value\)/);
    assert.match(actions, /"99"[\s\S]*loadOlderPositionSnapshotHistory\(\)/);
  });

  it("muestra por separado las diferencias de conciliación frente al resumen de T212", () => {
    assert.match(app, /data\.reconciliationStatus === 'difference'/);
    assert.match(app, /data\.reconciliationDifference/);
    assert.match(app, /difiere del valor invertido de Trading 212/);
  });

  it("no presenta campos ausentes como cero y escapa los nombres de instrumentos", () => {
    assert.match(app, /function toPortfolioIntelligenceNumber\(value\)[\s\S]*typeof value !== 'number' && typeof value !== 'string'[\s\S]*value\.trim\(\) === ''/);
    assert.match(app, /const name = escapeHtml\(holding\.name/);
    assert.match(app, /formatPortfolioIntelligenceMoney\(position\.positionValueAccount, walletCurrency\)/);
    assert.match(app, /formatPortfolioIntelligenceMoney\(position\.unrealizedPnlAccount, walletCurrency\)/);
    assert.match(app, /Valor wallet/);
    assert.match(app, /const label = escapeHtml\(group\.label/);
  });

  it("no convierte campos ausentes del resumen T212 en capital cero ni asume EUR", () => {
    assert.match(app, /const freeVal = toOptionalSnapshotNumber\(t212AccountState\.cash\.free\)/);
    assert.match(app, /const totalVal = toOptionalSnapshotNumber\(t212AccountState\.cash\.total\)/);
    assert.match(app, /Total T212 no disponible/);
    assert.match(app, /Libre T212 no disponible/);
    assert.match(app, /if \(!\/\^\[A-Z\]\{3\}\$\/\.test\(accountCurrency\)\)/);
    assert.match(app, /getElementById\('strip-total-val'\)\.textContent = totalLabel === null/);
    assert.match(app, /getElementById\('strip-free-cash'\)\.textContent = freeLabel === null/);
    assert.match(app, /const historyCurrency = normalizeCurrencyCode\(t212AccountState\?\.currency \|\| ''\)/);
    assert.match(app, /No se consulta el historial hasta disponer de una divisa base válida/);
    assert.doesNotMatch(app, /t212AccountState\?\.currency \|\| lastAccountCurrency \|\| 'EUR'/);
  });

  it("conserva capturas cuyo total confirmado es cero sin convertir campos ausentes en cero", () => {
    assert.match(app, /function toOptionalSnapshotNumber\(value\)[\s\S]*?value === null \|\| value === undefined/);
    assert.match(app, /typeof value !== 'number' && typeof value !== 'string'/);
    assert.match(app, /typeof value === 'string' && value\.trim\(\) === ''/);
    assert.match(app, /function hasUsableSnapshotTotal\(snapshot = \{\}\)[\s\S]*?total !== null && total >= 0/);
    assert.match(app, /serverSnapshotsRawList = Array\.from\(mergedRawRows\.values\(\)\)/);
    assert.match(app, /serverSnapshotsList = serverSnapshotsRawList\.filter\(hasUsableSnapshotTotal\)/);
    assert.match(app, /\.filter\(s => Number\.isFinite\(s\._ms\) &&\s+hasUsableSnapshotTotal\(s\) &&\s+normalizeCurrencyCode\(s\.currency \|\| ''\) === targetCurrency\)/);
    assert.match(app, /const total = toOptionalSnapshotNumber\(t212AccountState\.cash\.total\)/);
    assert.match(app, /if \(total === null \|\| total < 0 \|\| !acc\)/);
    assert.match(app, /free: free !== null \? Number\(free\.toFixed\(2\)\) : null/);
    assert.match(app, /dataStatus: missingSnapshotFields\.length \? 'partial' : 'complete'/);
  });

  it("usa barras CSS definidas sin insertar estilos en línea", () => {
    assert.match(app, /portfolio-intel-bar-fill/);
    assert.match(styles, /\.portfolio-intel-bar-track/);
    assert.match(styles, /\.portfolio-intel-bar-fill/);
    assert.doesNotMatch(app, /portfolio-intel-bar-fill[^\n]*style=/);
  });

  it("permite llegar a la sección desde la navegación móvil sin quitar los otros destinos", () => {
    assert.match(html, /id="mtab-analysis" data-csp-action="96"/);
    assert.match(app, /ANALYSIS: 'portfolio-intelligence-section'/);
    assert.match(app, /\['CHART', 'NEWS', 'GLOBE', 'PORTFOLIO', 'ANALYSIS'\]/);
    for (const id of ["mtab-chart", "mtab-news", "mtab-globe", "mtab-portfolio"]) {
      assert.ok(html.includes(`id="${id}"`), `Se perdió la navegación ${id}`);
    }
  });
});


it("app does not assume EUR when the Trading 212 account currency is unavailable", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("let lastAccountCurrency = ''"));
  assert.ok(appSource.includes("if (!/^[A-Z]{3}$/.test(fromCcy) || !/^[A-Z]{3}$/.test(toCcy)) return null;"));
  assert.ok(appSource.includes("function ensureAccountFxMap(accountCurrency = '')"));
  assert.ok(appSource.includes("if (!acc) return;"));
  assert.ok(appSource.includes("No se puede exportar: falta una divisa base válida de la cuenta."));
  assert.ok(!appSource.includes("normalizeCurrencyCode(origCurrency || accountCurrency) || 'EUR'"));
  assert.ok(!appSource.includes("normalizeCurrencyCode(accountCurrency || 'EUR') || 'EUR'"));
});


it("app keeps all account-level portfolio and performance labels denomination-aware", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("const acc = normalizeCurrencyCode(lastAccountCurrency || t212AccountState?.currency || '');"));
  assert.ok(appSource.includes("async function refreshPortfolioTodayPrevCloses(positions, accountCcy = '', force = false)"));
  assert.ok(appSource.includes("const safeAcc = escapeHtml(acc || '—');"));
  assert.ok(appSource.includes("const ccy = escapeHtml(lastAccountCurrency || '—');"));
  assert.ok(!appSource.includes("lastAccountCurrency || t212AccountState?.currency || 'EUR'"));
  assert.ok(!appSource.includes("accountCcy = 'EUR'"));
  assert.ok(!appSource.includes("lastAccountCurrency || 'EUR'"));
});


it("quote currency control starts unknown instead of assuming EUR or USD", () => {
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(htmlSource, /Divisa → cuenta/);
  assert.match(htmlSource, /id="t212-ccy-label"[^>]*>—<\/span>/);
});


it("account currency converter rejects absent, blank and non-numeric amounts", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("if (amount === null || amount === undefined ||"));
  assert.ok(appSource.includes("(typeof amount !== 'number' && typeof amount !== 'string')"));
  assert.ok(appSource.includes("(typeof amount === 'string' && amount.trim() === '')) return null;"));
  assert.ok(appSource.includes("return /^[A-Z]{3}$/.test(code) ? code : null;"));
});


it("manual dividend event uses a valid account currency when position currency is invalid", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("const positionCurrency = normalizeCurrencyCode(pos?.currency || '');"));
  assert.ok(appSource.includes("const accountCurrency = normalizeCurrencyCode(lastAccountCurrency || '');"));
  assert.ok(appSource.includes("const code = /^[A-Z]{3}$/.test(positionCurrency) ? positionCurrency : accountCurrency;"));
});


it("conciliates known performance components against an independent account-return reference", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(appSource, /incomeDividendCount \+= 1/);
  assert.match(appSource, /requireReferenceReconciliation: true/);
  assert.match(appSource, /referenceTotalReturn: !isHistoryIncomplete && cashFlowCount > 0 && hasFreshAccountValue/);
  assert.match(appSource, /reconciliationTolerance: 0\.02/);
  assert.match(appSource, /returnOfCapitalDistributions: returnOfCapitalCount/);
  assert.match(appSource, /taxAdjustmentDistributions: taxAdjustmentDistributionCount/);
  assert.match(appSource, /diferencia pendiente de atribuir/);
  assert.match(appSource, /no se vuelve a sumar al P&L no realizado/);
});


it("explains incomplete transaction history in the performance attribution panel", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(appSource, /incomplete_transaction_history: "El historial de transacciones no está completo para atribuir todos los componentes\."/);
  assert.ok(appSource.includes("incomplete_dividend_history:"));
  assert.ok(appSource.includes("incomplete_order_history:"));
  assert.ok(appSource.includes("unreconciled_income_components:"));
  assert.ok(appSource.includes("incomeComponentsReconciled: incomeComponentsReconciled === true"));
});


it("does not display a second amountInEuro conversion beside account-currency dividend amounts", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const listStart = appSource.indexOf("const divListEl = document.getElementById('perf-dividends-list')");
  const listEnd = appSource.indexOf("const performanceSummary =", listStart);
  assert.ok(listStart >= 0 && listEnd > listStart);
  const listSource = appSource.slice(listStart, listEnd);
  assert.match(listSource, /amount\/currency are already in the account's primary currency/);
  assert.match(listSource, /origCcy !== acc/);
  assert.doesNotMatch(listSource, /convertedDividendRaw/);
  assert.doesNotMatch(listSource, /~\$\{convertedDividend/);
});

it("does not display capital returns or tax adjustments as dividend income", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(appSource, /Devolución de capital/);
  assert.match(appSource, /Ajuste fiscal/);
  assert.match(appSource, /Sin clasificar/);
  assert.match(appSource, /const amountPrefix = isIncomeDistribution && Number\.isFinite\(origAmt\) && origAmt > 0 \? '\+' : ''/);
  assert.ok(appSource.includes("if (distributionClass === 'tax_adjustment')"));
  assert.ok(appSource.includes("taxAdjustmentDistributionCount > 0"));
  assert.ok(appSource.includes("if (convertedIncomeDividendCount > 0)"));
  assert.ok(appSource.includes("dividendsHistoryComplete && unconvertedDivCount === 0 && unclassifiedDistributionCount === 0"));
  assert.ok(appSource.includes("divTotEl.textContent = '0.00 ' + safeAcc"));
  assert.match(appSource, /distribuciones · \${distributionCounts\.join/);
  assert.match(appSource, /returnOfCapitalCount > 0\) reasons\.push/);
});


it("marks unidentified external transactions as incomplete in the integrity indicator", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.ok(appSource.includes("unreliableExternalTxCount: 0"));
  assert.ok(appSource.includes("totalsMeta.unreliableExternalTxCount || 0"));
  assert.ok(appSource.includes("movimiento(s) DEPOSIT/WITHDRAW sin ID original fiable"));
  assert.ok(appSource.includes("unclassifiedTransactionCount,\n        unreliableExternalTxCount"));
  assert.ok(appSource.includes("duplicateExternalTxCount: 0"));
  assert.ok(appSource.includes("movimiento(s) DEPOSIT/WITHDRAW duplicado(s) por ID"));
});


it("surfaces duplicate and unidentified interest records in the performance detail", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("cashInterestSummary?.duplicateCount"));
  assert.ok(appSource.includes("cashInterestSummary?.unreliableIdentityCount"));
  assert.ok(appSource.includes("duplicado(s) omitido(s) por ID de origen"));
});


it("labels the income distribution metric without calling every distribution a dividend", () => {
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(htmlSource.includes("Ingresos por distribuciones"));
  assert.ok(htmlSource.includes("distribuciones clasificadas como ingreso y ya liquidadas"));
  assert.ok(!htmlSource.includes(">Dividendos cobrados<"));
});


it("omits duplicate distribution IDs from the visible list and reports them as partial", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(appSource.includes("const dedupedDividends = []"));
  assert.ok(appSource.includes("duplicateDividendCount += 1"));
  assert.ok(appSource.includes("dedupedDividends.slice(0, 40)"));
  assert.ok(appSource.includes("duplicateDividends: duplicateDividendCount"));
  assert.ok(appSource.includes("duplicado(s) omitido(s)"));
});


it("explains the exact external-flow blockers for XIRR and Modified Dietz", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("function performanceAttributionFlowIssueDetails(result = {})"));
  assert.ok(appSource.includes("result.unresolvedExternalFlowCount"));
  assert.ok(appSource.includes("result.externalFlowMissingConversionCount"));
  assert.ok(appSource.includes("result.externalFlowMissingAmountCount"));
  assert.ok(appSource.includes("result.externalFlowMissingDateCount"));
  assert.ok(appSource.includes("result.externalFlowMissingCurrencyCount"));
  assert.ok(appSource.includes("const unresolvedCauseCount ="));
  assert.ok(appSource.includes("result.ambiguousTransactionCount"));
  assert.ok(appSource.includes("[xirrPrimaryDetail, mathDetails.length ? \"Diagnóstico: \" + mathDetails.join("));
  assert.ok(appSource.includes(", flowDetails].filter(Boolean).join("));
  assert.ok(appSource.includes('dietzReason === "incomplete_external_flow_history"'));
  assert.ok(appSource.includes("flowDetails || snapshotSourceDetails || performanceAttributionIssueMessage(dietzReason)"));
});


it("separates downloaded transaction history from pending financial reconciliation in the capital cards", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const allHistorySectionsDownloaded = Boolean("));
  assert.ok(appSource.includes("const transactionBadgeLabel = allHistorySectionsDownloaded ? 'Conciliación' : 'Parcial'"));
  assert.ok(appSource.includes("Descarga completa; conciliación pendiente:"));
  assert.ok(appSource.includes("movimiento(s) DEPOSIT/WITHDRAW sin importe válido o conversión histórica"));
  assert.ok(appSource.includes("transactionIntegrityDetail"));
});


it("does not use the undocumented amountInEuro field as transaction FX", () => {
  const apiSource = fs.readFileSync(new URL("./api/t212.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const mapperStart = apiSource.indexOf("export function mapTransactions(");
  const mapperEnd = apiSource.indexOf("\n}\n\nfunction mapPendingOrders", mapperStart);
  assert.ok(mapperStart >= 0 && mapperEnd > mapperStart);
  const mapperSource = apiSource.slice(mapperStart, mapperEnd);
  assert.match(mapperSource, /amountInEuro is not part of that schema/);
  assert.match(mapperSource, /amountInEuro: euroAmountForAudit/);
  assert.doesNotMatch(mapperSource, /accCcy === "EUR" && hasExplicitEuroConv/);
});


it("treats TRANSFER as an internal Invest-account cash flow, not an external deposit or unknown movement", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const summarySource = fs.readFileSync(new URL("./performance-summary.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const ledgerSource = fs.readFileSync(new URL("./lib/performance-ledger.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const attributionSource = fs.readFileSync(new URL("./lib/performance-attribution.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8").replace(/\r\n/g, "\n");

  assert.ok(summarySource.includes('if (type === "TRANSFER") return "internal_account_transfer"'));
  assert.ok(ledgerSource.includes('TRANSFER: "internal_account_transfer"'));
  assert.ok(ledgerSource.includes('accountTransferDirection'));
  assert.ok(ledgerSource.includes('flowClassification: currencyConversion'));
  assert.ok(ledgerSource.includes('externalFlowDirection\n          ? "external"'));
  assert.ok(attributionSource.includes("const accountTransferEvents = ledger.entries.filter"));
  assert.ok(attributionSource.includes("const portfolioFlowEvents = ledger.entries.filter"));
  assert.ok(attributionSource.includes('entry.kind === "internal_account_transfer"'));
  assert.ok(attributionSource.includes("portfolioFlowEvents.map((entry) => ({"));
  assert.ok(appSource.includes("const isInternalTransfer = type === \"TRANSFER\""));
  assert.ok(appSource.includes("result.transfersInSum += absoluteAmount"));
  assert.ok(appSource.includes("result.transfersOutSum += absoluteAmount"));
  assert.ok(appSource.includes("neither is an external bank deposit"));
  assert.ok(appSource.includes("transferencia(s) interna(s)"));
  assert.ok(htmlSource.includes("Capital neto de la cuenta Invest"));
  assert.ok(htmlSource.includes("DEPOSIT/WITHDRAW y transferencias internas hacia/desde Invest"));
});


it("explains precise transfer reconciliation causes and treats sync errors as a partial state", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const isPartial = hasError ||"));
  assert.ok(appSource.includes("transferencia(s) interna(s) sin importe original válido"));
  assert.ok(appSource.includes("transferencia(s) interna(s) sin fecha válida"));
  assert.ok(appSource.includes("transferencia(s) interna(s) sin divisa de origen válida"));
  assert.ok(appSource.includes("transferencia(s) interna(s) sin conversión histórica verificable"));
  assert.ok(appSource.includes("unresolvedTransferCauseCount === 0"));
  assert.ok(appSource.includes("DEPOSIT/WITHDRAW sin importe válido o conversión histórica verificable"));
});


it("requires complete history sections and a fresh complete account valuation for the legacy return card", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("!Boolean(t212ActivityState.doneSections?.transactions)"));
  assert.ok(appSource.includes("!Boolean(t212ActivityState.doneSections?.dividends)"));
  assert.ok(appSource.includes("!Boolean(t212ActivityState.doneSections?.orders)"));
  assert.ok(appSource.includes("const freshAccountValuation = getFreshCompleteAccountValuation("));
  assert.ok(appSource.includes("const hasFreshAccountValue = freshAccountValuation !== null"));
  assert.ok(appSource.includes("toOptionalSnapshotNumber(accountState.cash?.total)"));
  assert.ok(appSource.includes("new Date(currentSummaryTimestamp)"));
  assert.ok(appSource.includes("XIRR no computable con un valor final de cartera igual a cero"));
  assert.ok(appSource.includes("falta una valoración T212 completa y sincronizada en los últimos 5 minutos"));
});


it("renders Modified Dietz diagnostics from the selected snapshot window, not the entire account history", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const attributionSource = fs.readFileSync(new URL("./lib/performance-attribution.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("result.modifiedDietzFlowDiagnostics || {}"));
  assert.ok(appSource.includes("result.modifiedDietzFlowIssues || result.flowIssues"));
  assert.ok(attributionSource.includes("const dietzWindowStart = dietzSnapshotTimestamps.length"));
  assert.ok(attributionSource.includes("return occurredAt > dietzWindowStart"));
  assert.ok(attributionSource.includes("Keep later movements even when they post-date the last snapshot"));
  assert.ok(attributionSource.includes("modifiedDietzFlowDiagnostics: dietzFlowDiagnostics"));
});


it("discloses observed snapshot coverage, storage origin and measured cadence", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.ok(appSource.includes('_storageSource: "local"'));
  assert.ok(appSource.includes('_storageSource: "neon"'));
  assert.ok(appSource.includes("Neon ${coverage.neonCount} · Local ${coverage.localCount}"));
  assert.ok(appSource.includes("Mediana: ~"));
  assert.ok(appSource.includes('evo-meta-chip'));
  assert.ok(htmlSource.includes('id="evo-storage-mode" class="evo-meta-chip-list"'));
  assert.ok(appSource.includes('"Var. muestras"'));
  assert.ok(appSource.includes("snapshotPeriodStartAt: new Date(getSnapshotPeriodStartMs(activeEvolutionPeriod)).toISOString()"));
  assert.ok(htmlSource.includes('id="evo-period-delta-label"'));
  assert.ok(htmlSource.includes('id="evo-min-max-label"'));
  assert.ok(htmlSource.includes("no como rendimiento del periodo completo"));
});


it("presenta la cobertura del histórico en chips y limita el relleno a intervalos observados", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const stylesSource = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");

  assert.match(htmlSource, /<details class="evo-method-details">/);
  assert.match(htmlSource, /id="portfolio-evolution-canvas" role="img"/);
  assert.match(appSource, /modeEl\.innerHTML = \[/);
  assert.match(appSource, /escapeHtml\(identityLabel\)/);
  assert.match(appSource, /escapeHtml\(sourceSummary\)/);
  assert.match(appSource, /ctx\.moveTo\(x0, top \+ ph\)/);
  assert.match(appSource, /if \(dtGap > gapThresholdMs\)/);
  assert.match(appSource, /rgba\(16, 185, 129, 0\.10\)/);
  assert.match(stylesSource, /\.evo-meta-chip-list/);
  assert.match(stylesSource, /\.evo-method-details/);
  assert.match(stylesSource, /\.portfolio-evolution-chart-frame/);
});


it("loads the three Trading 212 history sections concurrently and preserves per-section cooldowns", () => {
  const apiSource = fs.readFileSync(new URL("./api/t212.js", import.meta.url), "utf8");

  assert.match(app, /async function fetchTrading212HistorySection\(/);
  assert.match(app, /await Promise\.all\(HISTORY_SECTION_ORDER\.map\(async \(secName\)/);
  assert.match(app, /async function fetchT212HistoryBatch\(/);
  assert.match(app, /aetherterm_t212_history_cooldown_v1_/);
  assert.match(app, /Retry-After/);
  assert.match(app, /T212_HISTORY_CACHE_TTL_MS = 30 \* 60 \* 1000/);
  assert.match(apiSource, /T212_HISTORY_BURST_PAGE_LIMIT = 6/);
  assert.match(apiSource, /x-ratelimit-remaining/);
  assert.match(apiSource, /x-ratelimit-reset/);
  assert.match(apiSource, /HISTORY_RATE_LIMIT_FALLBACK_SECONDS = 60/);
});


describe("UI — cobertura explícita de cartera y Trading 212", () => {
  it("carga y cachea el contrato de estado de datos antes de inicializar la interfaz", () => {
    assert.match(html, /<script type="module" src="dashboard-data-status-browser\.js"><\/script>/);
    assert.match(dashboardDataStatusBrowser, /normalizeDashboardDataStatus/);
    assert.match(dashboardDataStatusBrowser, /summarizeDashboardDataStatuses/);
    assert.match(dashboardDataStatusBrowser, /window\.AetherTermDashboardDataStatus/);
    assert.match(serviceWorker, /aetherterm-v1\.15-rc1/);
    assert.match(serviceWorker, /\.\/dashboard-data-status-browser\.js/);
    assert.match(serviceWorker, /\.\/lib\/dashboard-data-status\.js/);
  });

  it("muestra un estado accesible para posiciones y distingue un vacío confirmado de un fallo", () => {
    assert.match(html, /id="portfolio-data-status" role="status" aria-live="polite"/);
    assert.match(app, /function renderDashboardDataStatus\(elementId, input = \{\}, compact = false\)/);
    assert.match(app, /positions\.length === 0[\s\S]{0,100}'empty'/);
    assert.match(app, /unvaluedPositionCount > 0[\s\S]{0,80}'partial'/);
    assert.match(app, /Trading 212 confirmó que no hay posiciones abiertas/);
    assert.match(app, /hasPreviousData: Boolean\(t212AccountState\)/);
    assert.match(app, /isStale: Boolean\(t212AccountState\)/);
  });

  it("distingue conciliación pendiente, datos no comparables y errores con datos anteriores en inteligencia", () => {
    assert.match(app, /function getPortfolioIntelligenceCoverageState\(data\)/);
    assert.match(app, /return 'needs_reconciliation'/);
    assert.match(app, /return 'not_comparable'/);
    assert.match(app, /createPortfolioIntelligenceCoverage\(/);
    assert.match(app, /hasPreviousData: Boolean\(portfolioIntelligenceState\.data\)/);
    assert.match(app, /state: 'error'[\s\S]{0,180}hasPreviousData: Boolean\(portfolioIntelligenceState\.data\)/);
  });

  it("aplica el contrato común al historial de rendimiento y a XIRR / Modified Dietz", () => {
    assert.match(app, /function renderIntegrityIndicator\(acc, totalsMeta\)/);
    assert.match(app, /coverageState = allHistorySectionsDownloaded \? 'needs_reconciliation' : 'partial'/);
    assert.match(app, /coverageState = 'empty'/);
    assert.match(app, /coverageState = 'stale'/);
    assert.match(app, /coverageState = 'error'/);
    assert.match(app, /historyAgeMs > T212_HISTORY_CACHE_TTL_MS/);
    assert.match(app, /hasPreviousData: Boolean\(updatedAtIso\)/);
    assert.match(app, /badgeEl\.dataset\.coverageStatus = coverage\.state/);
    assert.match(app, /metaEl\.title = formatDashboardDataStatusMetadata\(coverage\)/);
    assert.match(app, /const setStatus = \(element, label, tone, state = null, summary = ''\)/);
    assert.match(app, /const xirrNotComputable = result\.xirrStatus === "not_computable"/);
    assert.match(app, /const xirrNotComparable = result\.xirrStatus === "not_comparable" \|\| xirrNotComputable/);
    assert.match(app, /if \(dietz\.ok === true && Number\.isFinite\(dietz\.overallReturnPct\)\)/);
    assert.match(app, /dietz\.reason === "snapshot_period_coverage_incomplete"/);
    assert.match(app, /setStatus\(statusEl, "No disponible", "warning", 'error'/);
  });


it("exposes dividend and order section coverage and does not invent a zero before the history is complete", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.match(htmlSource, /id="dividend-coverage-status" role="status" aria-live="polite"/);
  assert.match(htmlSource, /id="orders-coverage-status" role="status" aria-live="polite"/);
  assert.match(appSource, /renderHistorySectionCoverage\(\s*'dividend-coverage-status',\s*'dividends'/);
  assert.match(appSource, /renderHistorySectionCoverage\('orders-coverage-status', 'orders', orders\)/);
  assert.match(appSource, /convertedIncomeDividendCount \+= 1/);
  assert.match(appSource, /const dividendsHistoryComplete = t212ActivityState\.doneSections\?\.dividends === true/);
  assert.match(appSource, /knownTotalIsPartial = !dividendsHistoryComplete \|\|\s*unconvertedDivCount > 0 \|\|\s*unclassifiedDistributionCount > 0/);
  assert.match(appSource, /Historial de distribuciones pendiente de completar; todavía no se confirma un cero/);
  assert.match(appSource, /Historial de dividendos pendiente de completar/);
  assert.match(appSource, /historial de transacciones parcial; el importe es un subtotal/);
  const interestCoveragePosition = appSource.indexOf("const transactionsHistoryComplete = t212ActivityState.doneSections?.transactions === true");
  const interestValuePosition = appSource.indexOf("cashInterestTotalEl.textContent = cashInterestSummary?.estimatedCount > 0");
  assert.ok(interestCoveragePosition >= 0 && interestValuePosition > interestCoveragePosition);
});


  it("reports allocation coverage and suppresses percentages when only a valued subtotal exists", () => {
    assert.match(html, /id="allocation-coverage-status" role="status" aria-live="polite"/);
    assert.match(app, /let comparablePositionCount = 0/);
    assert.match(app, /allocationState = 'empty'/);
    assert.match(app, /allocationState = 'not_comparable'/);
    assert.match(app, /allocationState = 'partial'/);
    assert.match(app, /allocationState = 'stale'/);
    assert.match(app, /renderDashboardDataStatus\('allocation-coverage-status'/);
    assert.match(app, /Se omiten los porcentajes para no presentar el subtotal valorado como si fuera el 100% de la cartera/);
    assert.match(app, /if \(allocationState === 'partial' \|\| allocationState === 'not_comparable'\)/);
    assert.match(app, /No hay posiciones abiertas/);
  });


  it("aplica cobertura al histórico diario detallado y conserva las capturas válidas ante errores", () => {
    assert.match(html, /id="position-snapshot-history-status" role="status" aria-live="polite"/);
    assert.match(app, /function setPositionSnapshotHistoryStatus\(message, tone = 'neutral', statusInput = \{\}\)/);
    assert.match(app, /selectedHistoryState = 'needs_reconciliation'/);
    assert.match(app, /selectedHistoryState = 'not_comparable'/);
    assert.match(app, /selectedHistoryState = 'partial'/);
    assert.match(app, /selectedHistoryState = 'empty'/);
    assert.match(app, /payload\?\.configured === true[\s\S]{0,180}payload\?\.stableIdentityConfigured === true[\s\S]{0,140}pageSnapshots\.length === 0[\s\S]{0,100}payload\.hasMore === false/);
    assert.match(app, /selectedHistoryState = 'stale'/);
    assert.match(app, /state: 'loading'/);
    assert.match(app, /state: 'not_configured'/);
    assert.match(app, /state: 'error'[\s\S]{0,300}hasPreviousData: positionSnapshotHistoryState\.snapshots\.length > 0/);
    assert.match(app, /positionSnapshotHistoryState\.lastError = String\(errorMessage\)\.slice\(0, 220\)/);
    assert.match(app, /stableIdentityConfigured/);
    assert.match(app, /historyCaptureIsStale/);
  });


  it("normaliza la cobertura de las comparaciones de capturas", () => {
    assert.match(app, /function setPositionSnapshotComparisonStatus\(message, tone = 'neutral', statusInput = \{\}\)/);
    assert.match(html, /id="position-snapshot-history-comparison-status" role="status" aria-live="polite"/);
    assert.match(app, /state: 'loading',[\s\S]{0,80}hasPreviousData: true/);
    assert.match(app, /comparisonState = comparisonReason === 'request_error' \? 'error' : 'not_comparable'/);
    assert.match(app, /state: comparison\.completeComparison \? 'ready' : 'partial'/);
    assert.match(app, /recordNoun: 'posición'/);
    assert.match(app, /recordNounPlural: 'posiciones'/);
  });


  it("reports quote availability, provider time and malformed responses through the common contract", () => {
    assert.match(html, /id="quote-sync-status" role="status" aria-live="polite"/);
    assert.match(app, /function setQuoteCoverageStatus\(statusInput = \{\}\)/);
    assert.match(app, /let liveQuoteRequestSequence = 0/);
    assert.match(app, /const LIVE_QUOTE_MAX_AGE_MS = 4 \* 60 \* 60 \* 1000/);
    assert.match(app, /requestId !== liveQuoteRequestSequence/);
    assert.match(app, /res\.status === 404 \|\| res\.status === 400 \? 'not_comparable' : 'error'/);
    assert.match(app, /quotePrice <= 0[\s\S]{0,80}!\/\^\[A-Z\]\{3\}\$\/\.test\(quoteCurrency\)/);
    assert.match(app, /quoteIsStale \? 'stale' : 'ready'/);
    assert.match(app, /fxUnavailable[\s\S]{0,100}coverageState = 'partial'/);
    assert.match(app, /q\.sourceUpdatedAt/);
    assert.match(quoteApi, /sourceUpdatedAt,/);
    assert.match(quoteApi, /meta\.regularMarketTime/);
    assert.match(app, /Se conserva el último precio válido/);
  });


  it("integra el histórico mensual de cobros sin convertir meses ausentes en ceros", () => {
    assert.match(html, /id="dividend-monthly-history-chart" role="img"/);
    assert.match(html, /Los meses sin barra no se interpretan como cero/);
    assert.match(html, /<script type="module" src="dividend-history-browser\.js"><\/script>/);
    assert.match(app, /window\.AetherTermDividendHistory\?\.buildMonthlyDividendSeries/);
    assert.match(app, /t212ActivityState\.doneSections\?\.dividends === true/);
    assert.match(app, /monthlySeries\.invalidDateCount \+ monthlySeries\.invalidAmountCount/);
    assert.match(app, /monthlySeries\.buckets\.map\(\(bucket\) =>/);
    assert.match(app, /monthlyComplete \? 'Historial completo' : 'Subtotal parcial'/);
    assert.match(serviceWorker, /\.\/dividend-history-browser\.js/);
    assert.match(serviceWorker, /\.\/lib\/dividend-history\.js/);
  });

  it("limpia los indicadores de cartera cuando Trading 212 confirma una cartera vacía", () => {
    const start = app.indexOf("function renderPortfolioSectionCards(");
    const end = app.indexOf("async function prefetchPortfolioLiveFxRates(", start);
    const renderer = app.slice(start, end);
    assert.ok(start >= 0 && end > start);
    assert.match(renderer, /if \(!lastDedupedPositions\.length\)/);
    assert.match(renderer, /summaryCount\) summaryCount\.textContent = '0'/);
    assert.match(renderer, /summaryCoverage\) summaryCoverage\.textContent = '0 \/ 0'/);
    assert.match(renderer, /summaryValue\) summaryValue\.textContent = '—'/);
    assert.match(renderer, /No hay posiciones abiertas en tu cuenta Invest actualmente/);
  });

  it("distingue visualmente la rentabilidad individual del peso global de cartera", () => {
    assert.match(app, /const returnMarkerPosition = m\.pct === null/);
    assert.match(app, /position-return-track" role="img"/);
    assert.match(app, /position-return-marker-' \+ returnMarkerPosition/);
    assert.match(app, /position-weight-fill bar-width-/);
    assert.match(app, /valuationComplete \? 'Peso en cartera' : 'Peso suspendido'/);
    assert.match(styles, /\.position-return-track/);
    assert.match(styles, /\.position-return-marker-50/);
    assert.match(styles, /\.position-weight-fill/);
    assert.doesNotMatch(app.slice(app.indexOf("function renderPortfolioSectionCards"), app.indexOf("async function prefetchPortfolioLiveFxRates")), /style\s*=/i);
  });

  it("no presenta como total de cartera un subtotal con posiciones sin valoración", () => {
    assert.match(html, /id="portfolio-summary-value-label"/);
    assert.match(html, /id="portfolio-summary-coverage"/);
    assert.match(app, /const valuedCount = positionValuations\.filter/);
    assert.match(app, /const valuationComplete = valuedCount === lastDedupedPositions\.length/);
    assert.match(app, /const totalPortfolioValue = valuationComplete \? knownPortfolioValue : 0/);
    assert.match(app, /Valor conocido · subtotal/);
    assert.match(app, /'No comparable'/);
    assert.match(app, /Peso suspendido/);
    assert.match(styles, /\.portfolio-summary-card-warning/);
  });

it("presenta los estados de Gemini y Trading 212 como tarjetas sin confundir configuración y consulta", () => {
  assert.match(html, /id="t212-modal-state-label"/);
  assert.match(html, /id="t212-modal-environment"/);
  assert.match(html, /id="gemini-modal-state-label"/);
  assert.match(app, /modalStateLabels = \{/);
  assert.match(app, /ready: connected \? 'Cuenta consultada' : 'Datos disponibles'/);
  assert.match(app, /not_requested: configured \? 'Credenciales configuradas' : 'Sin configurar'/);
  assert.match(app, /modalEnvironment\.textContent = configured/);
  assert.match(app, /Clave configurada en servidor/);
  assert.match(app, /Falta configurar la clave/);
  assert.match(styles, /\.integration-state-card/);
  assert.match(styles, /\.integration-state-ready/);
  assert.match(styles, /\.integration-environment-chip/);
});


it("presenta la vigilancia como tarjetas visuales sin dibujar objetivos con cotizaciones antiguas", () => {
  assert.match(html, /id="vigilance-alerts-summary-grid"/);
  assert.match(html, /id="vigilance-alerts-state-bar" role="img"/);
  assert.match(html, /id="vigilance-alerts-state-legend"/);
  assert.match(app, /const clampedDiff = Math\.max\(-5, Math\.min\(5, diffPct\)\)/);
  assert.match(app, /alert-gap-marker-' \+ markerPosition/);
  assert.match(app, /evidence\.state === 'stale'/);
  assert.match(app, /statusLabel = 'Cotización antigua'/);
  assert.match(app, /Dato no actual/);
  assert.match(app, /notifyPriceAlertTriggered\(sym, target, evidence\.price\)/);
  assert.match(styles, /\.alert-visual-card/);
  assert.match(styles, /\.alert-coverage-track/);
  assert.match(styles, /\.alert-gap-marker-0/);
  assert.match(styles, /\.alert-gap-marker-100/);
  assert.doesNotMatch(app.slice(app.indexOf("function evaluateAndRenderPriceAlerts"), app.indexOf("function evaluateAndRenderPriceAlerts") + 12000), /style\s*=/i);
});


  it("only evaluates price alerts using fresh provider prices, never manual or preset entry values", () => {
    assert.match(html, /id="price-alerts-coverage-status" role="status" aria-live="polite"/);
    assert.match(app, /function getCurrentPriceEvidenceForSymbol\(sym\)/);
    assert.match(app, /lastValidLiveQuote\?\.symbol === upper/);
    assert.match(app, /LIVE_QUOTE_MAX_AGE_MS/);
    assert.match(app, /T212_POSITION_PRICE_MAX_AGE_MS/);
    assert.match(app, /function getCurrentPriceForSymbol\(sym\)/);
    assert.doesNotMatch(app.slice(app.indexOf("function getCurrentPriceForSymbol"), app.indexOf("function evaluateAndRenderPriceAlerts")), /t212-entry|defaultEntry/);
    assert.match(app, /if \(evidence\.state === 'ready'/);
    assert.match(app, /evidence\.state === 'stale'/);
    assert.match(app, /notifyPriceAlertTriggered\(sym, target, evidence\.price\)/);
    assert.match(app, /renderDashboardDataStatus\('price-alerts-coverage-status'/);
    assert.match(app, /state: 'empty'[\s\S]{0,80}recordCount: 0/);
  });

});


describe("Navegación rápida de la terminal", () => {
  it("enlaza las áreas principales con secciones reales y conserva acceso por teclado", () => {
    const navStart = html.indexOf('<nav id="dashboard-section-nav"');
    const navEnd = html.indexOf("</nav>", navStart);
    assert.ok(navStart >= 0 && navEnd > navStart);
    const nav = html.slice(navStart, navEnd + 6);
    assert.match(nav, /aria-label="Navegación rápida de la terminal"/);
    const destinations = [
      "pane-center-col",
      "pane-globe-col",
      "pane-news-col",
      "portfolio-intelligence-section",
      "portfolio-section",
      "performance-section",
      "vigilance-section",
      "closing-section"
    ];
    for (const id of destinations) {
      assert.match(nav, new RegExp('href="#' + id + '"'));
      assert.match(html, new RegExp('id="' + id + '"'));
    }
    assert.match(styles, /\.dashboard-section-link:focus-visible/);
    assert.match(styles, /prefers-reduced-motion: reduce/);
    assert.match(styles, /scroll-margin-top: 7\.5rem/);
  });
});
