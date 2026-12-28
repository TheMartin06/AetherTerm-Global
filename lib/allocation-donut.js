const DONUT_RADIUS = 44;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const DONUT_PALETTE = [
  "#d49b42",
  "#38bdf8",
  "#4ade80",
  "#a78bfa",
  "#fb7185",
  "#facc15",
  "#2dd4bf",
  "#c084fc"
];

function parseFinitePositive(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * Builds deterministic SVG ring segments for a fully valued allocation.
 * The denominator must match the sum of the supplied groups so an incomplete
 * subset cannot be presented visually as the whole portfolio.
 */
export function buildAllocationDonutSegments(entries = [], totalValue) {
  const total = parseFinitePositive(totalValue);
  if (!Array.isArray(entries) || total === null) {
    return { ok: false, reason: "invalid_total_or_entries", total: null, segments: [] };
  }

  const rows = [];
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length < 2 ||
        typeof entry[0] !== "string" || !entry[0].trim()) {
      return { ok: false, reason: "invalid_entry", total, segments: [] };
    }
    const value = parseFinitePositive(entry[1]);
    if (value === null) {
      if (entry[1] === 0) continue;
      return { ok: false, reason: "invalid_group_value", total, segments: [] };
    }
    rows.push({ name: entry[0], value });
  }

  rows.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const sum = rows.reduce((acc, row) => acc + row.value, 0);
  if (rows.length === 0 || !Number.isFinite(sum) || sum <= 0) {
    return { ok: true, reason: "empty", total, sum: 0, segments: [] };
  }

  const tolerance = Math.max(0.01, total * 1e-8);
  if (Math.abs(sum - total) > tolerance) {
    return {
      ok: false,
      reason: "total_mismatch",
      total,
      sum,
      segments: []
    };
  }

  let accumulatedLength = 0;
  const segments = rows.map((row, index) => {
    const percentage = (row.value / total) * 100;
    const dashLength = index === rows.length - 1
      ? Math.max(0, DONUT_CIRCUMFERENCE - accumulatedLength)
      : DONUT_CIRCUMFERENCE * (row.value / total);
    const segment = {
      name: row.name,
      value: row.value,
      percentage,
      color: DONUT_PALETTE[index % DONUT_PALETTE.length],
      paletteIndex: index % DONUT_PALETTE.length,
      dashLength,
      dashOffset: accumulatedLength === 0 ? 0 : -accumulatedLength
    };
    accumulatedLength += dashLength;
    return segment;
  });

  return {
    ok: true,
    reason: null,
    total,
    sum,
    circumference: DONUT_CIRCUMFERENCE,
    segments
  };
}

export const ALLOCATION_DONUT_PALETTE_SIZE = DONUT_PALETTE.length;
