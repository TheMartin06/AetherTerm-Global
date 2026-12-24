import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
const actions = fs.readFileSync(new URL("./index-events.js", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const serviceWorker = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");
const browserModules = fs.readFileSync(new URL("./position-snapshot-trend-browser.js", import.meta.url), "utf8");

describe("UI — identidad de versión y regresiones de cartera", () => {
  it("identifica la release v1.13.0 en la cabecera, el título, el changelog y las copias", () => {
    assert.match(html, /<title>AetherTerm Global v1\.13\.0/);
    assert.match(html, /<span>v1\.13\.0<\/span>/);
    assert.match(html, /v1\.13\.0 · Atribución de rendimiento/);
    assert.match(app, /version: 'v1\.13\.0'/);
    assert.doesNotMatch(html, /<span>v1\.12\.0<\/span>/);
    assert.doesNotMatch(app, /version: 'v1\.12\.0'/);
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
      "portfolio-intel-top5",
      "portfolio-intel-effective",
      "portfolio-intel-hhi",
      "portfolio-intel-currency-breakdown",
      "portfolio-intel-type-breakdown",
      "portfolio-intel-top-holdings"
    ]) {
      assert.ok(html.includes(`id="${id}"`), `Falta el elemento ${id}`);
    }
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
    assert.match(app, /positionSnapshotHistoryState\.snapshots = \[\]/);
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
  assert.match(browserModules, /from "\.\/lib\/dashboard-coverage\.js"/);
    assert.match(serviceWorker, /aetherterm-v1.14.0-dashboard-coverage/);
    assert.match(serviceWorker, /\.\/lib\/position-snapshot-trend\.js/);
    assert.match(serviceWorker, /\.\/lib\/position-snapshot-comparison\.js/);
    assert.match(serviceWorker, /\.\/lib\/portfolio-analytics\.js/);
    assert.match(serviceWorker, /\.\/lib\/backup-import\.js/);
    assert.match(serviceWorker, /aetherterm-v1.14.0-dashboard-coverage/);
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
    assert.match(app, /serverSnapshotsList = allRows\.filter\(hasUsableSnapshotTotal\)/);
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


it("keeps the known performance total partial only when income components are present and unreconciled", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(appSource, /incomeDividendCount \+= 1/);
  assert.match(appSource, /incomeComponentsReconciled: incomeDividendCount === 0 && Number\(cashInterestSummary\?\.count \|\| 0\) === 0/);
  assert.match(appSource, /returnOfCapitalDistributions: returnOfCapitalCount/);
  assert.match(appSource, /pendiente de confirmar la conciliación anti-duplicidad de dividendos e intereses con el P&L del broker/);
});


it("explains incomplete transaction history in the performance attribution panel", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(appSource, /incomplete_transaction_history: "El historial de transacciones no está completo para atribuir todos los componentes\."/);
  assert.ok(appSource.includes("incomplete_dividend_history:"));
  assert.ok(appSource.includes("incomplete_order_history:"));
  assert.ok(appSource.includes("unreconciled_income_components:"));
  assert.ok(appSource.includes("incomeComponentsReconciled: false"));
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
  assert.ok(appSource.includes("divTotEl.textContent = incomeDividendCount > 0"));
  assert.match(appSource, /distribuciones · \${distributionCounts\.join/);
  assert.match(appSource, /returnOfCapitalCount > 0\) reasons\.push/);
});


it("marks unidentified external transactions as incomplete in the integrity indicator", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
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
  assert.ok(appSource.includes("flowDetails || performanceAttributionIssueMessage(xirrReason)"));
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
  const apiSource = fs.readFileSync(new URL("./api/t212.js", import.meta.url), "utf8");
  const mapperStart = apiSource.indexOf("export function mapTransactions(");
  const mapperEnd = apiSource.indexOf("\n}\n\nfunction mapPendingOrders", mapperStart);
  assert.ok(mapperStart >= 0 && mapperEnd > mapperStart);
  const mapperSource = apiSource.slice(mapperStart, mapperEnd);
  assert.match(mapperSource, /amountInEuro is not part of that schema/);
  assert.match(mapperSource, /amountInEuro: euroAmountForAudit/);
  assert.doesNotMatch(mapperSource, /accCcy === "EUR" && hasExplicitEuroConv/);
});


it("treats TRANSFER as an internal Invest-account cash flow, not an external deposit or unknown movement", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const summarySource = fs.readFileSync(new URL("./performance-summary.js", import.meta.url), "utf8");
  const ledgerSource = fs.readFileSync(new URL("./lib/performance-ledger.js", import.meta.url), "utf8");
  const attributionSource = fs.readFileSync(new URL("./lib/performance-attribution.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.ok(summarySource.includes('if (type === "TRANSFER") return "internal_account_transfer"'));
  assert.ok(ledgerSource.includes('TRANSFER: "internal_account_transfer"'));
  assert.ok(ledgerSource.includes('accountTransferDirection'));
  assert.ok(ledgerSource.includes('flowClassification: externalFlowDirection'));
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
  assert.ok(appSource.includes("Intervalo observado mediano: ~"));
  assert.ok(appSource.includes('"Var. muestras"'));
  assert.ok(appSource.includes("snapshotPeriodStartAt: new Date(getSnapshotPeriodStartMs(activeEvolutionPeriod)).toISOString()"));
  assert.ok(htmlSource.includes('id="evo-period-delta-label"'));
  assert.ok(htmlSource.includes('id="evo-min-max-label"'));
  assert.ok(htmlSource.includes("no como rendimiento del periodo completo"));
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


it("uses the v1.14 coverage contract for portfolio intelligence and persisted snapshot history", () => {
  assert.match(app, /function resolveDashboardCoverage\(/);
  assert.match(app, /function applyDashboardCoverageState\(/);
  assert.match(app, /setDashboardCoverageMetadata\('portfolio-intelligence-coverage-meta'/);
  assert.match(app, /status: 'reconciliation_pending'/);
  assert.match(app, /status: 'not_comparable'/);
  assert.match(app, /status: 'no_data'/);
  assert.match(app, /status: 'not_configured'/);
  assert.match(app, /status: 'loading'/);
  assert.match(app, /hasUsableData: Boolean\(portfolioIntelligenceState\.data\)/);
  assert.match(html, /id="portfolio-intelligence-coverage-meta"/);
  assert.match(html, /id="position-snapshot-history-coverage-meta"/);
  assert.match(app, /payload\.configured === false/);
  assert.match(app, /positionSnapshotHistoryState\.snapshots\.length > 0/);
});


it("distinguishes confirmed empty portfolios and unconfigured price alerts from unqueried data", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.match(appSource, /function setPortfolioPositionsCoverage\(/);
  assert.match(appSource, /status: 'no_data',[\s\S]{0,180}Trading 212 ha confirmado que no hay posiciones abiertas/);
  assert.match(appSource, /status: unvaluedPositions > 0 \? 'partial' : 'ready'/);
  assert.match(appSource, /status: 'not_comparable',[\s\S]{0,180}divisa base válida/);
  assert.match(appSource, /function evaluateAndRenderPriceAlerts\(/);
  assert.match(htmlSource, /id="portfolio-positions-coverage-status"/);
  assert.match(htmlSource, /id="portfolio-positions-coverage-meta"/);
  assert.match(htmlSource, /id="vigilance-alerts-coverage-meta"/);
  assert.match(htmlSource, /id="vigilance-alerts-list" data-coverage-status="not_configured"/);
});


it("reports local price alert setup and selected-period snapshot coverage independently", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.match(appSource, /status: 'not_configured',[\s\S]{0,260}No hay alertas de precio configuradas/);
  assert.match(appSource, /missingQuotes > 0 \? 'partial' : 'ready'/);
  assert.match(appSource, /source: 'Neon \+ almacenamiento local'/);
  assert.match(appSource, /status: periodRows\.length === 0[\s\S]{0,120}\? 'no_data'/);
  assert.match(appSource, /applyDashboardCoverageState\(metaEl, evolutionCoverage\)/);
  assert.match(htmlSource, /id="vigilance-alerts-coverage-meta"/);
  assert.match(htmlSource, /id="vigilance-snapshots-meta" role="status"/);
});


it("reports independent coverage for the four performance subviews", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.match(appSource, /setPerformanceQuadrantCoverage\('perf-summary-coverage-meta'/);
  assert.match(appSource, /setPerformanceQuadrantCoverage\('perf-dividends-coverage-meta'/);
  assert.match(appSource, /setPerformanceQuadrantCoverage\('perf-allocation-coverage-meta'/);
  assert.match(appSource, /setPerformanceQuadrantCoverage\('perf-orders-coverage-meta'/);
  assert.match(appSource, /dividendCoverageStatus/);
  assert.match(appSource, /allocationCoverageStatus/);
  assert.match(appSource, /orderCoverageStatus/);
  for (const id of [
    "perf-summary-coverage-meta",
    "perf-dividends-coverage-meta",
    "perf-allocation-coverage-meta",
    "perf-orders-coverage-meta"
  ]) {
    assert.match(htmlSource, new RegExp('id="' + id + '" role="status" aria-live="polite"'));
  }
  assert.doesNotMatch(appSource, /recordCount: allDistributions\.length/);
});


it("maps XIRR and Modified Dietz badges to canonical coverage states", () => {
  const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

  assert.match(appSource, /const setStatus = \(element, label, tone, coverageStatus = null\)/);
  assert.match(appSource, /setStatus\(statusEl, "Pendiente de sincronización", "neutral", 'not_loaded'\)/);
  assert.match(appSource, /setStatus\(statusEl, "Cargando historial", "warning", 'loading'\)/);
  assert.match(appSource, /setStatus\(xirrStatusEl, "Calculada", "success", 'ready'\)/);
  assert.match(appSource, /result\.xirrStatus === "not_comparable" \? 'not_comparable' : 'partial'/);
  assert.match(appSource, /dietz\.ok \? 'partial' : 'not_comparable'/);
});


it("distinguishes news source failures, empty results and Gemini configuration/runtime errors", () => {
  const newsSource = fs.readFileSync(new URL("./news.js", import.meta.url), "utf8");
  const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

  assert.match(newsSource, /lastNewsQueryState = \{/);
  assert.match(newsSource, /status: failures\.length > 0[\s\S]{0,100}\? \(items\.length > 0 \? "partial" : "error"\)/);
  assert.match(newsSource, /status: "no_data"/);
  assert.match(newsSource, /setNewsCoverageStatus\("news-coverage-status"/);
  assert.match(newsSource, /setNewsCoverageStatus\("gemini-coverage-status"/);
  assert.match(newsSource, /bundle\?\.configured === false \? "not_configured" : "error"/);
  assert.match(newsSource, /currentNewsScope === requestScope/);
  assert.match(htmlSource, /id="news-coverage-status" role="status" aria-live="polite"/);
  assert.match(htmlSource, /id="gemini-coverage-status" role="status" aria-live="polite"/);
});
