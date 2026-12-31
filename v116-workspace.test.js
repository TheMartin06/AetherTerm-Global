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
});
