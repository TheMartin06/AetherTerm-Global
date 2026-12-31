import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("navigation-v116-browser.js no contiene handlers inline, peticiones externas ni activos ficticios", () => {
  const src = readFileSync(new URL("./navigation-v116-browser.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /fetch\(|https?:\/\//i);
  assert.doesNotMatch(src, /\bon(?:click|input|change|submit)\s*=/i);
  assert.doesNotMatch(src, /Aether Cloud|EuroBanc|Nova BioHealth|Sovereign World|prototype\/data\.js/);
  assert.match(src, /openCmdkModal/);
  assert.match(src, /toggleSidebarCollapse/);
  assert.match(src, /openMobileMoreSheet/);
});

test("index.html integra sidebar contraíble, bottom nav móvil, sheet Más y paleta Ctrl+K", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
  assert.match(html, /id="v116-sidebar"/);
  assert.match(html, /id="v116-bottom-nav"/);
  assert.match(html, /id="v116-more-sheet"/);
  assert.match(html, /id="cmdk-modal"/);
  assert.match(html, /src="navigation-v116-browser\.js"/);
  assert.match(sw, /"\.\/navigation-v116-browser\.js"/);
});
