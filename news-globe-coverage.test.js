import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");

function sourceBlock(startMarker, endMarker) {
  const start = app.indexOf(startMarker);
  const end = app.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `No se encontró el bloque ${startMarker}`);
  return app.slice(start, end);
}

describe("UI — coherencia entre el feed de noticias y el globo 3D", () => {
  it("recalcula el estado geográfico cuando cambia la cobertura del feed", () => {
    const statusRenderer = sourceBlock(
      "function renderDashboardDataStatus(",
      "window.renderDashboardDataStatus = renderDashboardDataStatus;"
    );
    assert.match(statusRenderer, /elementId === 'news-feed-coverage-status'/);
    assert.match(statusRenderer, /renderGlobeNewsCoverage\(\)/);
  });

  it("no presenta una fuente aún no consultada como un vacío confirmado", () => {
    const globeRenderer = sourceBlock(
      "function renderGlobeNewsCoverage(items = globeNewsItems)",
      "async function loadRealWorldCartography()"
    );
    assert.match(globeRenderer, /newsCoverageElement\?\.dataset\.coverageStatus \|\| 'not_requested'/);
    assert.match(globeRenderer, /newsState === 'not_requested'[\s\S]*state = 'not_requested'/);
    assert.match(globeRenderer, /newsState === 'empty'[\s\S]*state = 'empty'/);
  });

  it("marca como antiguas las noticias previas cuando falla la última actualización", () => {
    const globeRenderer = sourceBlock(
      "function renderGlobeNewsCoverage(items = globeNewsItems)",
      "async function loadRealWorldCartography()"
    );
    assert.match(globeRenderer, /newsState === 'error'[\s\S]*hasPreviousNewsData \? 'stale' : 'error'/);
    assert.match(globeRenderer, /news_feed_request_failed/);
    assert.match(globeRenderer, /news_feed_stale/);
  });

  it("mantiene los estados parciales y los conteos desconocidos sin convertirlos en cero", () => {
    const globeRenderer = sourceBlock(
      "function renderGlobeNewsCoverage(items = globeNewsItems)",
      "async function loadRealWorldCartography()"
    );
    assert.match(globeRenderer, /newsState === 'partial'[\s\S]*state = 'partial'/);
    assert.match(globeRenderer, /\['not_requested', 'not_configured'\]\.includes\(state\)/);
    assert.match(globeRenderer, /state === 'error' && !hasPreviousNewsData/);
  });
});
