import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("theme-tokens.css soporta temas dark/light, escala SM/MD/LG, alto contraste y reduced motion", () => {
  const css = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  assert.match(css, /html\[data-theme="dark"\]/);
  assert.match(css, /html\[data-theme="light"\]/);
  assert.match(css, /html\[data-font-scale="sm"\]/);
  assert.match(css, /html\[data-font-scale="md"\]/);
  assert.match(css, /html\[data-font-scale="lg"\]/);
  assert.match(css, /html\[data-contrast="high"\]\[data-theme="dark"\]/);
  assert.match(css, /html\[data-contrast="high"\]\[data-theme="light"\]/);
  assert.match(css, /html\[data-motion="reduced"\]/);
  assert.match(css, /min-height:\s*40px/);
});

test("theme-init-browser.js usa clave no financiera, sin handlers inline ni llamadas externas", () => {
  const src = readFileSync(new URL("./theme-init-browser.js", import.meta.url), "utf8");
  assert.match(src, /const PREFS_KEY = "aetherterm_ui_prefs_v1"/);
  assert.doesNotMatch(src, /fetch\(|https?:\/\//i);
  assert.doesNotMatch(src, /\bon(?:click|input|change|submit)\s*=/i);
  assert.doesNotMatch(src, /T212_API|DATABASE_URL|AUTH0/);
});

test("index.html y sw.js enlazan theme-tokens.css y theme-init-browser.js correctamente", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
  assert.match(html, /href="theme-tokens\.css"/);
  assert.match(html, /src="theme-init-browser\.js"/);
  assert.ok(html.indexOf('href="styles.css"') < html.indexOf('href="theme-tokens.css"'));
  assert.match(sw, /"\.\/theme-tokens\.css"/);
  assert.match(sw, /"\.\/theme-init-browser\.js"/);
  assert.match(sw, /aetherterm-v1\.15\.1/);
});

test("El foco del globo está fuera del contenedor canvas para no tapar el hemisferio sur", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const idxCloseGlobe = html.indexOf('id="globe-hover-tooltip"');
  const marker = 'id="globe-focus-card"';
  const idxFocusCard = html.indexOf(marker);
  assert.ok(idxCloseGlobe > 0 && idxFocusCard > idxCloseGlobe);
  const between = html.slice(idxCloseGlobe, idxFocusCard + marker.length);
  assert.match(between, /<\/div>\s*<\/div>\s*<div id="globe-focus-card"/, "globe-focus-card debe ir en flujo normal debajo del contenedor del globo");
});

test("Modo claro cubre bg-term-card/80, chips de cobertura, text-stone-* y scroll-margin-top", () => {
  const css = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  assert.match(css, /\.bg-term-card\\\/80/);
  assert.match(css, /\.bg-term-card\\\/40/);
  assert.match(css, /\.bg-term-elevated\\\/60/);
  assert.match(css, /html\[data-theme="light"\] \.dashboard-coverage-chip-warning/);
  assert.match(css, /html\[data-theme="light"\] \.text-stone-200/);
  assert.match(css, /scroll-margin-top:\s*172px/);
});
