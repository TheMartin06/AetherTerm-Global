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
  assert.equal((html.match(/class="side-icon/g) || []).length, 12, "Sidebar debe usar 8 iconos SVG de sección + 4 iconos SVG en pie");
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
