// Pure, zero-DOM helper module for AetherTerm GLOBAL Dual-Mode 3D Globe.
// Strictly uses real data contracts (globeNewsItems + FINANCIAL_HUBS).
// ZERO fictitious GDP, macro rates, or demo portfolio data.

export const GLOBE_SKINS = Object.freeze(["realistic", "economic"]);
export const DEFAULT_GLOBE_SKIN = "realistic";

export const GLOBE_ASSET_PATHS = Object.freeze({
  countriesTopoJson: "./assets/countries-110m.json",
  earthDay: "./assets/earth-day.jpg",
  earthBump: "./assets/earth-bump.jpg",
  earthSpecular: "./assets/earth-specular.jpg",
  earthNight: "./assets/earth-night.jpg",
  earthClouds: "./assets/earth-clouds.png"
});

export const GLOBE_LAYER_DEFINITIONS = Object.freeze([
  Object.freeze({ key: "news", label: "Noticias", available: true, defaultOn: true, source: "/api/news · /api/analyze" }),
  Object.freeze({ key: "exchanges", label: "Hubs", available: true, defaultOn: true, source: "FINANCIAL_HUBS" }),
  Object.freeze({ key: "flows", label: "Arcos", available: true, defaultOn: true, source: "Noticias → Hubs" }),
  Object.freeze({ key: "geopolitics", label: "Geopolítica", available: true, defaultOn: false, source: "Impacto alto/crítico" }),
  Object.freeze({ key: "macro", label: "Macro", available: false, defaultOn: false, source: "Sin dato real" }),
  Object.freeze({ key: "gdp", label: "PIB", available: false, defaultOn: false, source: "Sin dato real" })
]);

export const DEFAULT_GLOBE_LAYERS = Object.freeze({
  news: true,
  exchanges: true,
  flows: true,
  geopolitics: false
});

export const HUB_SHORT_LABELS = Object.freeze({
  LONDON: "LON",
  NEWYORK: "NYC",
  FRANKFURT: "FRA",
  TOKYO: "TYO",
  SHANGHAI: "SHA",
  SANTIAGO: "SCL"
});

export const HUB_MARKET_IDS = Object.freeze({
  LONDON: "LSE",
  NEWYORK: "NYSE",
  FRANKFURT: "XETRA",
  TOKYO: "TSE",
  SHANGHAI: "SSE",
  SANTIAGO: null
});

export function isValidCoordinate(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  if (typeof lat === "string" && lat.trim() === "") return false;
  if (typeof lng === "string" && lng.trim() === "") return false;
  const nLat = Number(lat);
  const nLng = Number(lng);
  return Number.isFinite(nLat) && Number.isFinite(nLng) &&
    nLat >= -90 && nLat <= 90 && nLng >= -180 && nLng <= 180;
}

export function normalizeGlobeSkin(skin) {
  return GLOBE_SKINS.includes(skin) ? skin : DEFAULT_GLOBE_SKIN;
}

export function normalizeGlobeLayers(rawLayers) {
  const src = rawLayers && typeof rawLayers === "object" ? rawLayers : {};
  return {
    news: src.news !== undefined ? Boolean(src.news) : DEFAULT_GLOBE_LAYERS.news,
    exchanges: src.exchanges !== undefined ? Boolean(src.exchanges) : DEFAULT_GLOBE_LAYERS.exchanges,
    flows: src.flows !== undefined ? Boolean(src.flows) : DEFAULT_GLOBE_LAYERS.flows,
    geopolitics: src.geopolitics !== undefined ? Boolean(src.geopolitics) : DEFAULT_GLOBE_LAYERS.geopolitics
  };
}

export function filterGlobeItemsByLayers(items, rawLayers) {
  const rows = Array.isArray(items) ? items : [];
  const layers = normalizeGlobeLayers(rawLayers);
  if (!layers.news && !layers.geopolitics) return [];
  return rows.filter((item) => {
    if (!item || !isValidCoordinate(item.lat, item.lng)) return false;
    if (layers.geopolitics && !layers.news) {
      return item.impactLevel === "critical" || item.impactLevel === "high";
    }
    return true;
  });
}

// Compute real news activity per hub key — NEVER fabricates GDP or macro figures.
export function buildHubActivityMap(items) {
  const rows = Array.isArray(items) ? items : [];
  const rank = { critical: 3, high: 2, medium: 1, low: 0 };
  const map = {};
  for (const item of rows) {
    if (!item || !item.hubKey) continue;
    const key = String(item.hubKey);
    const cur = map[key] || { count: 0, maxImpact: "low", maxRank: 0 };
    cur.count += 1;
    const r = rank[String(item.impactLevel || "").toLowerCase()] ?? 1;
    if (r >= cur.maxRank) {
      cur.maxRank = r;
      cur.maxImpact = r >= 3 ? "critical" : r === 2 ? "high" : "medium";
    }
    map[key] = cur;
  }
  return map;
}

// Map Natural Earth ISO numeric codes only to the nearest real FINANCIAL_HUB region
// for subtle regional highlighting strictly driven by real news activity.
export const ISO_TO_HUB_GROUP = Object.freeze({
  "840": "NEWYORK", "124": "NEWYORK", "484": "NEWYORK",
  "826": "LONDON", "372": "LONDON",
  "276": "FRANKFURT", "250": "FRANKFURT", "724": "FRANKFURT", "380": "FRANKFURT",
  "528": "FRANKFURT", "056": "FRANKFURT", "756": "FRANKFURT", "040": "FRANKFURT",
  "620": "FRANKFURT", "752": "FRANKFURT", "578": "FRANKFURT", "208": "FRANKFURT",
  "246": "FRANKFURT", "616": "FRANKFURT", "300": "FRANKFURT",
  "392": "TOKYO", "410": "TOKYO", "158": "TOKYO", "036": "TOKYO", "554": "TOKYO",
  "156": "SHANGHAI", "702": "SHANGHAI", "356": "SHANGHAI", "360": "SHANGHAI", "704": "SHANGHAI",
  "152": "SANTIAGO", "604": "SANTIAGO", "076": "SANTIAGO", "032": "SANTIAGO"
});

export function getCountryEconomicFill(isoNumeric, hubActivityMap) {
  const id = String(isoNumeric ?? "").padStart(3, "0");
  const hubKey = ISO_TO_HUB_GROUP[id];
  const activity = hubKey && hubActivityMap ? hubActivityMap[hubKey] : null;
  if (!activity || activity.count <= 0) {
    return hubKey ? "#394452" : "#27303b";
  }
  if (activity.maxImpact === "critical") return "#9b3d42";
  if (activity.maxImpact === "high") return "#b8842d";
  return "#346e63";
}

export function computeBaseCameraDistance(aspect, defaultDist = 5.6) {
  const a = Number(aspect);
  if (!Number.isFinite(a) || a <= 0) return defaultDist;
  const halfTanV = Math.tan((42 * Math.PI) / 360);
  const effectiveR = 2.28; // globe (1.85) + atmosphere halo (2.09) + breathing margin
  if (a < 1.0) {
    const neededH = effectiveR / Math.max(0.18, halfTanV * a);
    return Math.min(11.5, Math.max(defaultDist, Number(neededH.toFixed(2))));
  }
  return defaultDist;
}

export function computeDeclutteredPinPositions(projectedPins, width, height, compact = false) {
  const list = Array.isArray(projectedPins) ? projectedPins.slice() : [];
  list.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const placed = [];
  const result = [];

  for (const item of list) {
    const pw = item.w || 46;
    const ph = item.h || 20;
    const pad = 4;
    const candidates = [
      [0, -16], [0, 16],
      [pw * 0.65 + 6, 0], [-(pw * 0.65 + 6), 0],
      [pw * 0.55, -22], [-(pw * 0.55), -22],
      [pw * 0.55, 22], [-(pw * 0.55), 22]
    ];
    let chosen = null;
    for (const [ox, oy] of candidates) {
      const cx = item.sx + ox;
      const cy = item.sy + oy;
      const rect = { l: cx - pw / 2 - pad, r: cx + pw / 2 + pad, t: cy - ph / 2 - pad, b: cy + ph / 2 + pad };
      if (rect.l < 4 || rect.r > width - 4 || rect.t < 4 || rect.b > height - 4) continue;
      const overlaps = placed.some((q) => !(rect.r < q.l || rect.l > q.r || rect.b < q.t || rect.t > q.b));
      if (!overlaps) {
        chosen = { cx, cy, rect };
        break;
      }
    }
    if (!chosen && compact) {
      result.push({ id: item.id, visible: false, x: 0, y: 0 });
      continue;
    }
    if (chosen) placed.push(chosen.rect);
    result.push({
      id: item.id,
      visible: true,
      x: chosen ? chosen.cx : Math.max(pw / 2 + 4, Math.min(width - pw / 2 - 4, item.sx)),
      y: chosen ? chosen.cy : Math.max(ph / 2 + 4, Math.min(height - ph / 2 - 4, item.sy - 16))
    });
  }
  return result;
}
