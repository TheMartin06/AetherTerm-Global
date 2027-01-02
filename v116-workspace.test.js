import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("v116-workspace-browser.js usa solo datos reales, sin handlers inline, sin style= ni prototype/data.js", () => {
  const raw = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(src, /import\s.*prototype\/data\.js|from\s+["'].*data\.js|14\.650,63/i);
  assert.doesNotMatch(src, /\bon(?:click|input|change|submit|keydown|keyup)\s*=/i);
  assert.doesNotMatch(src, /\bstyle\s*=/i);
  assert.doesNotMatch(src, /fetch\(/i, "Workspace shell no debe hacer llamadas extra a APIs");
  assert.match(src, /t212AccountState/);
  assert.match(src, /serverSnapshotsList/);
  assert.match(src, /T-05 · −0,27 EUR/);
});

test("index.html y sw.js enlazan v116-workspace.css y v116-workspace-browser.js correctamente", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
  assert.match(html, /href="v116-workspace\.css"/);
  assert.match(html, /src="v116-workspace-browser\.js"/);
  assert.match(html, /id="ws-topbar"/);
  assert.match(html, /id="ws-shell-outlet"/);
  assert.match(html, /id="ws-asset-drawer"/);
  assert.match(html, /id="ws-gemini-drawer"/);
  assert.match(html, /id="ws-notif-drawer"/);
  assert.match(sw, /"\.\/v116-workspace\.css"/);
  assert.match(sw, /"\.\/v116-workspace-browser\.js"/);
  assert.equal((html.match(/class="side-icon/g) || []).length, 16, "8 iconos SVG de sección + 4 en pie de sidebar + 4 en hoja móvil Más");
  assert.doesNotMatch(html, /class="side-code"/, "Sidebar no debe mostrar numeración secuencial en lugar de iconos");
  assert.doesNotMatch(html, /id="ws-btn-classic"/, "No debe existir botón Clásica en el topbar final");
});

test("WS-NAV-DEADZONE eliminado y modo clásico deshabilitado permanentemente", () => {
  const css = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  const ws = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  assert.match(css, /@media \(min-width: 768px\) and \(max-width: 1279px\)/, "Debe existir sidebar compacto entre 768px y 1279px");
  assert.match(css, /@media \(min-width: 1280px\)/, "Debe existir sidebar completo desde 1280px");
  assert.match(css, /@media \(max-width: 767px\)/, "Debe existir bottom nav móvil por debajo de 768px");
  assert.doesNotMatch(ws, /id="ws-mode-classic"/, "No debe existir selector Vista clásica en Configuración");
  assert.doesNotMatch(ws, /setShellMode\("classic"\)/, "No debe quedar ninguna llamada para volver al modo clásico");
  assert.match(ws, /getShellMode:\s*\(\)\s*=>\s*"workspace"/, "getShellMode debe devolver siempre workspace");
  assert.match(ws, /id="ws-st-refresh"/, "Configuración debe ofrecer Actualizar datos");
  assert.match(ws, /id="ws-st-logout"/, "Configuración debe ofrecer Cerrar sesión");
  assert.match(ws, /data-csp-action="3"/, "Actualizar datos debe delegar en el handler existente de T212");
  assert.match(ws, /data-csp-action="7"/, "Cerrar sesión debe delegar en el handler existente de Auth0");
  assert.doesNotMatch(ws, /\/api\/auth\/logout/, "Workspace no debe duplicar la lógica de logout de Auth0");
});

test("Fase A+B: null no se convierte en 0.00 EUR, caché T212 exige divisas, AetherContext y emparejamiento exacto de ticker", () => {
  const ws = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("./v116-workspace.css", import.meta.url), "utf8");
  const t212Api = readFileSync(new URL("./api/t212.js", import.meta.url), "utf8");
  assert.match(ws, /function isBlankNumeric\(/, "Debe existir guarda para valores null/vacíos");
  assert.match(ws, /hasCurrency:\s*Boolean\(explicitUnitCcy\)/, "No debe inventar divisa EUR cuando falta en metadatos");
  assert.match(ws, /window\.AetherContext\s*=\s*AetherContext/, "Debe exponerse AetherContext");
  assert.match(ws, /syncChartToAsset\(p\)/, "Gráfico debe sincronizar automáticamente el activo seleccionado");
  assert.match(ws, /extractBaseTicker\(d\.ticker/, "Dividendos debe usar coincidencia exacta de ticker base");
  assert.match(ws, /Snapshots globales de la cuenta/, "Historial individual debe separarse de snapshots globales");
  assert.match(ws, /portfolio-positions-grid/, "Debe re-renderizar al finalizar la carga de FX en cartera");
  assert.match(css, /\.ws-chart-isolated #pane-center-col > :not\(:first-child\)/, "Debe aislar el gráfico en la pestaña Gráfico");
  assert.match(t212Api, /hasAllPositionCurrencies/, "api/t212.js no debe cachear posiciones sin divisa");
});

test("Fase B: extractBaseTicker y formatters null-safe verificados en ejecución", () => {
  const ws = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  const extractMatch = ws.match(/function extractBaseTicker\(raw\)\s*\{[\s\S]*?\n  \}/);
  const blankMatch = ws.match(/function isBlankNumeric\(num\)\s*\{[\s\S]*?\n  \}/);
  const fmtMoneyMatch = ws.match(/function fmtMoney\(num, ccy = "EUR", dec = 2\)\s*\{[\s\S]*?\n  \}/);
  const fmtPctMatch = ws.match(/function fmtPct\(num\)\s*\{[\s\S]*?\n  \}/);
  assert.ok(extractMatch && blankMatch && fmtMoneyMatch && fmtPctMatch, "Helpers deben existir en v116-workspace-browser.js");
  const run = new Function(`${blankMatch[0]}\n${extractMatch[0]}\n${fmtMoneyMatch[0]}\n${fmtPctMatch[0]}\nreturn { extractBaseTicker, fmtMoney, fmtPct };`)();
  assert.equal(run.fmtMoney(null, "EUR"), "—");
  assert.equal(run.fmtMoney(undefined, "EUR"), "—");
  assert.equal(run.fmtMoney("", "EUR"), "—");
  assert.equal(run.fmtMoney(0, "EUR"), "0.00 EUR");
  assert.equal(run.fmtPct(null), "—");
  assert.equal(run.extractBaseTicker("O_US_EQ"), "O");
  assert.equal(run.extractBaseTicker("RIOl_EQ"), "RIO");
  assert.equal(run.extractBaseTicker("T_US_EQ"), "T");
  assert.equal(run.extractBaseTicker("BKTe_EQ"), "BKT");
  assert.equal(run.extractBaseTicker("BBVAe_EQ"), "BBVA");
  assert.equal(run.extractBaseTicker("BME:BBVA"), "BBVA");
  assert.equal(run.extractBaseTicker("VUSAl_EQ"), "VUSA");
  assert.equal(run.extractBaseTicker("EXV1d_EQ"), "EXV1");
  assert.notEqual(run.extractBaseTicker("RIOl_EQ"), run.extractBaseTicker("O_US_EQ"));
  assert.notEqual(run.extractBaseTicker("STAG_US_EQ"), run.extractBaseTicker("T_US_EQ"));
});

test("Fase D: navegación contextual, breadcrumbs, Ctrl+K recientes, enlaces cruzados e iconos Lucide en hoja móvil Más", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const ws = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  const nav = readFileSync(new URL("./navigation-v116-browser.js", import.meta.url), "utf8");
  const moreMatch = html.match(/id="v116-more-sheet"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/);
  assert.ok(moreMatch, "Debe existir #v116-more-sheet");
  assert.doesNotMatch(moreMatch[0], /cmdk-row-badge">(?:04|06|07|08)<\/span>/, "La hoja móvil Más no debe mostrar códigos numéricos 04/06/07/08");
  assert.equal((moreMatch[0].match(/class="side-icon"/g) || []).length, 4, "La hoja móvil Más debe usar 4 iconos Lucide");
  assert.match(ws, /class="ws-breadcrumb"/, "Debe existir miga de pan contextual");
  assert.match(ws, /goForward\(\)/, "AetherContext debe soportar navegación adelante");
  assert.match(ws, /data-ws-div-asset=/, "Dividendos debe enlazar a la ficha del activo");
  assert.match(ws, /openAsset\(it\.assetTicker, "history"\)/, "Historial debe enlazar órdenes a la ficha del activo");
  assert.match(nav, /getRecentAssets/, "Ctrl+K debe mostrar activos recientes desde AetherContext");
  assert.match(nav, /group:\s*"Reciente"/, "Ctrl+K debe agrupar activos recientes");
});

test("Auditoría integral v1.16: navegación a ficha, filtros Cartera, cobertura Analítica, sincronía Globo y mejoras P1/P2", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const ws = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  assert.match(ws, /viewId === "asset" \|\| VIEWS\.some/, "navigateWs debe permitir navegar directamente a la vista asset");
  assert.match(ws, /data-ws-pf-ccy=/, "Cartera debe incluir filtros dinámicos por divisa");
  assert.match(ws, /data-ws-pf-pnl=/, "Cartera debe incluir filtro por P&L");
  assert.match(ws, /id="ws-btn-donut-portfolio"/, "Donut de Inicio debe permitir saltar a Cartera filtrado");
  assert.match(ws, /Cobertura y dispersión real/, "Analítica debe sustituir la evolución duplicada por cobertura y dispersión");
  assert.match(ws, /syncGlobeWithRealNews\(window\.AetherNewsService\.toGlobeNewsItems/, "Mercados debe sincronizar titulares contextuales con el Globo 3D");
  assert.match(ws, /data-ws-divmode="grouped"/, "Dividendos debe ofrecer agrupación por activo");
  assert.match(ws, /id="ws-div-search"/, "Dividendos debe permitir buscar cobros");
  assert.match(ws, /Contexto y accesos rápidos/, "Ficha Resumen debe ofrecer contexto real y accesos rápidos sin duplicar Fundamentales");
  assert.match(ws, /id="ws-c-prefill"/, "Herramientas debe permitir precargar precio desde cartera en solo lectura");
  assert.match(ws, /id="ws-hist-search"/, "Actividad e Historial debe incluir buscador");
  assert.match(html, /id="ws-topbar-active-asset"/, "Topbar debe incluir indicador discreto de activo activo");
});

test("Iteración Preview real: aislamiento visual TradingView, resolución genérica T212 sin fallback US y contexto sidebar", async () => {
  const { mapT212TickerToMarkets } = await import("./api/t212.js");
  // Dual-listed RIO: GBX/LSE vs USD/NYSE
  const rioUk = mapT212TickerToMarkets("RIOl_EQ", "Rio Tinto", "GBX", "STOCK");
  const rioUs = mapT212TickerToMarkets("RIO_US_EQ", "Rio Tinto ADR", "USD", "STOCK");
  assert.equal(rioUk.tvSymbol, "LSE:RIO");
  assert.equal(rioUk.yahooTicker, "RIO.L");
  assert.equal(rioUs.tvSymbol, "NYSE:RIO");
  assert.equal(rioUs.yahooTicker, "RIO");

  // Real portfolio sweep across exchanges & currencies
  assert.equal(mapT212TickerToMarkets("VUSAl_EQ", "Vanguard S&P 500", "GBP", "ETF").tvSymbol, "LSE:VUSA");
  assert.equal(mapT212TickerToMarkets("BBVAe_EQ", "BBVA", "EUR", "STOCK").tvSymbol, "BME:BBVA");
  assert.equal(mapT212TickerToMarkets("EXV1d_EQ", "STOXX Banks", "EUR", "ETF").tvSymbol, "XETR:EXV1");
  assert.equal(mapT212TickerToMarkets("O_US_EQ", "Realty Income", "USD", "STOCK").tvSymbol, "NYSE:O");
  assert.equal(mapT212TickerToMarkets("T_US_EQ", "AT&T", "USD", "STOCK").tvSymbol, "NYSE:T");
  assert.equal(mapT212TickerToMarkets("ALVd_EQ", "Allianz", "EUR", "STOCK").tvSymbol, "XETR:ALV");
  assert.equal(mapT212TickerToMarkets("MCp_EQ", "LVMH", "EUR", "STOCK").tvSymbol, "EURONEXT:MC");

  // Ambiguous instrument must NOT guess NASDAQ/US
  const ambig = mapT212TickerToMarkets("UNKNOWN_EQ", "Mystery Corp", "EUR", "STOCK");
  assert.equal(ambig.tvSymbol, null);
  assert.equal(ambig.mappingStatus, "ambiguous");

  const css = readFileSync(new URL("./v116-workspace.css", import.meta.url), "utf8");
  const ws = readFileSync(new URL("./v116-workspace-browser.js", import.meta.url), "utf8");
  assert.match(css, /\.ticker-tape-bar[\s\S]*overflow:\s*clip;/, ".ticker-tape-bar debe recortar iframes TradingView");
  assert.match(css, /\.ws-chart-isolated[\s\S]*isolation:\s*isolate;/, ".ws-chart-isolated debe aislar el stacking context");
  assert.match(ws, /chartLoadSeq/, "Cambio rápido de gráfico debe invalidar cargas previas");
  assert.match(ws, /clearTradingViewContainer\(\)/, "Debe limpiar el widget previo antes de montar el nuevo");
  assert.match(ws, /getOriginView\(\)/, "Sidebar debe resaltar la sección real de origen en vista asset");
});
