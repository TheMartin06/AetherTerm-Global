import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildAllocationDonutSegments, ALLOCATION_DONUT_PALETTE_SIZE } from "./lib/allocation-donut.js";

describe("Allocation donut geometry — only comparable full-portfolio weights", () => {
  it("orders groups by value and creates cumulative SVG ring segments", () => {
    const result = buildAllocationDonutSegments([
      ["USD", 50],
      ["EUR", 30],
      ["GBP", 20]
    ], 100);

    assert.equal(result.ok, true);
    assert.deepEqual(result.segments.map((segment) => segment.name), [
      "USD", "EUR", "GBP"
    ]);
    assert.deepEqual(result.segments.map((segment) => segment.percentage), [50, 30, 20]);
    assert.equal(result.segments[0].dashOffset, 0);
    assert.ok(result.segments[1].dashOffset < 0);
    assert.ok(result.segments[2].dashOffset < result.segments[1].dashOffset);
    assert.ok(Math.abs(
      result.segments.reduce((sum, segment) => sum + segment.dashLength, 0) -
      result.circumference
    ) < 0.001);
  });

  it("refuses to draw an incomplete subset as if it represented the whole portfolio", () => {
    const result = buildAllocationDonutSegments([
      ["EUR", 70],
      ["USD", 20]
    ], 100);

    assert.equal(result.ok, false);
    assert.equal(result.reason, "total_mismatch");
    assert.deepEqual(result.segments, []);
  });

  it("returns an explicit empty state and skips zero-valued groups", () => {
    const empty = buildAllocationDonutSegments([
      ["EUR", 0],
      ["USD", 0]
    ], 100);
    const valid = buildAllocationDonutSegments([
      ["EUR", 60],
      ["USD", 0],
      ["GBP", 40]
    ], 100);

    assert.equal(empty.ok, true);
    assert.equal(empty.reason, "empty");
    assert.deepEqual(empty.segments, []);
    assert.deepEqual(valid.segments.map((segment) => segment.name), ["EUR", "GBP"]);
  });

  it("rejects malformed entries and invalid totals rather than silently coercing them", () => {
    const invalidTotal = buildAllocationDonutSegments([["EUR", 100]], "");
    const invalidValue = buildAllocationDonutSegments([["EUR", "unknown"]], 100);
    const invalidName = buildAllocationDonutSegments([["", 100]], 100);

    assert.equal(invalidTotal.ok, false);
    assert.equal(invalidValue.reason, "invalid_group_value");
    assert.equal(invalidName.reason, "invalid_entry");
  });

  it("keeps the fixed palette bounded and reuses colors deterministically", () => {
    assert.equal(ALLOCATION_DONUT_PALETTE_SIZE, 8);
    const entries = Array.from({ length: 10 }, (_, index) => [
      "Grupo " + index,
      10
    ]);
    const result = buildAllocationDonutSegments(entries, 100);

    assert.equal(result.ok, true);
    assert.equal(result.segments[0].color, result.segments[8].color);
    assert.equal(result.segments[1].paletteIndex, 1);
    assert.equal(result.segments[9].paletteIndex, 1);
  });
});

describe("UI — exposición por divisa y mercado con gráficos de anillo", () => {
  it("conecta los anillos accesibles con datos comparables y cachea sus módulos", () => {
    const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const app = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const styles = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");
    const worker = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");

    assert.match(html, /Composición de la cartera valorada/);
    assert.match(html, /id="perf-alloc-currency" class="allocation-donut-host"/);
    assert.match(html, /id="perf-alloc-market" class="allocation-donut-host"/);
    assert.match(html, /<script type="module" src="allocation-donut-browser\.js"><\/script>/);
    assert.match(app, /window\.AetherTermAllocationDonut\?\.buildAllocationDonutSegments/);
    assert.match(app, /buildSegments\(Array\.from\(entriesMap\.entries\(\)\), totalValAll\)/);
    assert.match(app, /allocationState === 'partial' \|\| allocationState === 'not_comparable'/);
    assert.match(app, /aria-label="' \+\s*escapeHtml\(groupLabel \+ ': ' \+ ariaSummary\)/);
    assert.match(styles, /\.allocation-donut-svg/);
    assert.match(styles, /\.allocation-donut-legend-row/);
    assert.match(styles, /\.allocation-color-7/);
    assert.match(worker, /\.\/allocation-donut-browser\.js/);
    assert.match(worker, /\.\/lib\/allocation-donut\.js/);
    assert.doesNotMatch(app, /allocation-donut[^<]*style=/);
  });
});
