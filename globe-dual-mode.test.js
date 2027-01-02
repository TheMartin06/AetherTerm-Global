import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import {
  GLOBE_SKINS,
  DEFAULT_GLOBE_SKIN,
  GLOBE_ASSET_PATHS,
  GLOBE_LAYER_DEFINITIONS,
  DEFAULT_GLOBE_LAYERS,
  isValidCoordinate,
  normalizeGlobeSkin,
  normalizeGlobeLayers,
  filterGlobeItemsByLayers,
  buildHubActivityMap,
  getCountryEconomicFill,
  computeBaseCameraDistance,
  computeDeclutteredPinPositions
} from "./lib/globe-dual-mode.js";

test("Solo expone los skins Dual-Mode previstos y normaliza valores inválidos", () => {
  assert.deepEqual([...GLOBE_SKINS], ["realistic", "economic"]);
  assert.equal(normalizeGlobeSkin("economic"), "economic");
  assert.equal(normalizeGlobeSkin("realistic"), "realistic");
  assert.equal(normalizeGlobeSkin("satellite-fake"), DEFAULT_GLOBE_SKIN);
  assert.equal(normalizeGlobeSkin(null), DEFAULT_GLOBE_SKIN);
});

test("Registro honesto de capas: Macro y PIB marcados explícitamente como sin dato real", () => {
  const byKey = Object.fromEntries(GLOBE_LAYER_DEFINITIONS.map((d) => [d.key, d]));
  assert.equal(byKey.news.available, true);
  assert.equal(byKey.exchanges.available, true);
  assert.equal(byKey.flows.available, true);
  assert.equal(byKey.geopolitics.available, true);
  assert.equal(byKey.macro.available, false);
  assert.equal(byKey.gdp.available, false);
  assert.match(byKey.macro.source, /Sin dato/i);
  assert.match(byKey.gdp.source, /Sin dato/i);
  assert.equal(DEFAULT_GLOBE_LAYERS.news, true);
  assert.equal(DEFAULT_GLOBE_LAYERS.exchanges, true);
  assert.equal(DEFAULT_GLOBE_LAYERS.flows, true);
  assert.equal(DEFAULT_GLOBE_LAYERS.geopolitics, false);
});

test("Validación estricta de coordenadas descarta nulos, cadenas vacías y valores fuera de rango", () => {
  assert.equal(isValidCoordinate(40.4168, -3.7038), true);
  assert.equal(isValidCoordinate("51.5", "-0.12"), true);
  assert.equal(isValidCoordinate(null, 0), false);
  assert.equal(isValidCoordinate(0, undefined), false);
  assert.equal(isValidCoordinate("", 0), false);
  assert.equal(isValidCoordinate(91, 0), false);
  assert.equal(isValidCoordinate(0, -181), false);
  assert.equal(isValidCoordinate(Number.NaN, 10), false);
});

test("filterGlobeItemsByLayers filtra noticias reales sin inventar elementos", () => {
  const items = [
    { id: "1", lat: 51.5, lng: -0.1, impactLevel: "critical", hubKey: "LONDON" },
    { id: "2", lat: 40.7, lng: -74.0, impactLevel: "medium", hubKey: "NEWYORK" },
    { id: "3", lat: null, lng: 10, impactLevel: "high", hubKey: "FRANKFURT" }
  ];
  assert.deepEqual(filterGlobeItemsByLayers(items, { news: true, geopolitics: false }).map((i) => i.id), ["1", "2"]);
  assert.deepEqual(filterGlobeItemsByLayers(items, { news: false, geopolitics: true }).map((i) => i.id), ["1"]);
  assert.deepEqual(filterGlobeItemsByLayers(items, { news: false, geopolitics: false }), []);
});

test("buildHubActivityMap y getCountryEconomicFill reflejan solo actividad real de noticias", () => {
  const activity = buildHubActivityMap([
    { hubKey: "LONDON", impactLevel: "critical" },
    { hubKey: "FRANKFURT", impactLevel: "high" },
    { hubKey: "TOKYO", impactLevel: "medium" }
  ]);
  assert.equal(activity.LONDON.count, 1);
  assert.equal(activity.LONDON.maxImpact, "critical");
  assert.equal(getCountryEconomicFill("826", activity), "#9b3d42");
  assert.equal(getCountryEconomicFill("276", activity), "#b8842d");
  assert.equal(getCountryEconomicFill("392", activity), "#346e63");
  assert.equal(getCountryEconomicFill("840", activity), "#394452");
  assert.equal(getCountryEconomicFill("012", activity), "#27303b");
  assert.equal(getCountryEconomicFill("826", {}), "#394452");
});

test("normalizeGlobeLayers sanea claves desconocidas sin permitir capas no implementadas", () => {
  const out = normalizeGlobeLayers({ news: false, gdp: true, macro: true, flows: 0 });
  assert.deepEqual(out, { news: false, exchanges: true, flows: false, geopolitics: false });
});

test("computeBaseCameraDistance aleja la cámara en viewports estrechos/móviles", () => {
  assert.equal(computeBaseCameraDistance(1.6, 5.6), 5.6);
  assert.ok(computeBaseCameraDistance(0.9, 5.6) > 5.6);
  assert.ok(computeBaseCameraDistance(0.6, 5.6) > computeBaseCameraDistance(0.9, 5.6));
  assert.ok(computeBaseCameraDistance(0.45, 5.6) <= 11.5);
});

test("computeDeclutteredPinPositions evita solapes y oculta secundarios en modo compacto", () => {
  const pins = [
    { id: "A", sx: 150, sy: 150, w: 50, h: 20, priority: 10 },
    { id: "B", sx: 152, sy: 152, w: 50, h: 20, priority: 5 },
    { id: "C", sx: 150, sy: 152, w: 50, h: 20, priority: 2 }
  ];
  const out = computeDeclutteredPinPositions(pins, 320, 300, false);
  const a = out.find((p) => p.id === "A");
  const b = out.find((p) => p.id === "B");
  assert.equal(a.visible, true);
  assert.equal(b.visible, true);
  assert.ok(Math.abs(a.x - b.x) > 10 || Math.abs(a.y - b.y) > 10);
});

test("Todos los assets locales del globo existen y no se superan 2 MB totales", () => {
  let totalBytes = 0;
  for (const relPath of Object.values(GLOBE_ASSET_PATHS)) {
    const fileUrl = new URL(relPath, import.meta.url);
    assert.equal(existsSync(fileUrl), true, `Falta asset local: ${relPath}`);
    totalBytes += statSync(fileUrl).size;
  }
  totalBytes += statSync(new URL("./assets/three.min.js", import.meta.url)).size;
  totalBytes += statSync(new URL("./assets/topojson-client.min.js", import.meta.url)).size;
  assert.ok(totalBytes < 2 * 1024 * 1024, `Assets demasiado pesados: ${totalBytes} bytes`);
});

test("Sin datos ficticios del prototipo ni dependencias CDN de Three/TopoJSON en archivos reales", () => {
  const indexHtml = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const helperSrc = readFileSync(new URL("./globe-dual-mode-browser.js", import.meta.url), "utf8");
  const libSrc = readFileSync(new URL("./lib/globe-dual-mode.js", import.meta.url), "utf8");
  const swSrc = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

  assert.doesNotMatch(indexHtml, /prototype\/data\.js|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/);
  assert.doesNotMatch(helperSrc, /COUNTRY_MACRO|Aether Cloud|EuroBanc|Nova BioHealth|Sovereign World/);
  assert.doesNotMatch(libSrc, /COUNTRY_MACRO|Aether Cloud|EuroBanc|Nova BioHealth|Sovereign World/);
  assert.match(swSrc, /globe-dual-mode-browser\.js/);
  assert.doesNotMatch(swSrc, /earth-day\.jpg|earth-clouds\.png/, "Las texturas pesadas no deben pre-cachearse en install");
});
