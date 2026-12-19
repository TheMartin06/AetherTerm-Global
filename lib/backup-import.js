const DANGEROUS_OBJECT_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeStringList(value, allowNumbers = false) {
  if (!Array.isArray(value)) return null;
  const normalized = [];
  for (const item of value) {
    if (typeof item === "string" || (allowNumbers && typeof item === "number" && Number.isFinite(item))) {
      const text = String(item).trim();
      if (text) normalized.push(text);
    } else {
      return null;
    }
  }
  return [...new Set(normalized)];
}

function optionalFiniteNumber(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeMapKey(rawKey) {
  const sourceKey = String(rawKey || "").trim();
  if (!sourceKey || DANGEROUS_OBJECT_KEYS.has(sourceKey.toLowerCase())) return null;
  return sourceKey.toUpperCase();
}

/**
 * Asset notes in v1.11 are structured records:
 * { watchPrice: number|null, note: string, updatedAt: number }.
 * Preserve the user's note text verbatim and whitelist the supported fields.
 */
function normalizeAssetNotes(value) {
  if (!isRecord(value)) return null;
  const entries = [];
  for (const [rawKey, item] of Object.entries(value)) {
    const key = normalizeMapKey(rawKey);
    if (!key) continue;

    const normalized = {};
    if (typeof item === "string") {
      // Compatibility with early/simple backup formats.
      normalized.note = item;
    } else if (isRecord(item)) {
      if (Object.prototype.hasOwnProperty.call(item, "watchPrice")) {
        if (item.watchPrice === null) {
          normalized.watchPrice = null;
        } else {
          const watchPrice = optionalFiniteNumber(item.watchPrice);
          if (watchPrice !== null && watchPrice > 0) normalized.watchPrice = watchPrice;
        }
      }
      if (typeof item.note === "string") normalized.note = item.note;
      const updatedAt = optionalFiniteNumber(item.updatedAt);
      if (updatedAt !== null && updatedAt >= 0) normalized.updatedAt = updatedAt;
    }

    if (Object.keys(normalized).length) entries.push([key, normalized]);
  }
  return Object.fromEntries(entries);
}

/**
 * Symbol overrides in v1.11 are records containing tvSymbol and yahooTicker.
 * Only these known string fields are imported; arbitrary nested properties
 * from a backup are never copied into application state.
 */
function normalizeSymbolOverrides(value) {
  if (!isRecord(value)) return null;
  const entries = [];
  for (const [rawKey, item] of Object.entries(value)) {
    const key = normalizeMapKey(rawKey);
    if (!key) continue;

    const normalized = {};
    if (typeof item === "string") {
      // Compatibility with backups that stored a TradingView symbol directly.
      const tvSymbol = item.trim();
      if (tvSymbol) normalized.tvSymbol = tvSymbol;
    } else if (isRecord(item)) {
      if (typeof item.tvSymbol === "string" && item.tvSymbol.trim()) {
        normalized.tvSymbol = item.tvSymbol.trim();
      }
      if (typeof item.yahooTicker === "string" && item.yahooTicker.trim()) {
        normalized.yahooTicker = item.yahooTicker.trim();
      }
    }

    if (Object.keys(normalized).length) entries.push([key, normalized]);
  }
  return Object.fromEntries(entries);
}

function normalizeTickerTape(value) {
  if (!Array.isArray(value)) return null;
  const rows = [];
  for (const item of value) {
    if (!isRecord(item) ||
        typeof item.description !== "string" ||
        typeof item.proName !== "string" ||
        !item.description.trim() ||
        !item.proName.trim()) {
      continue;
    }
    rows.push({
      description: item.description.trim(),
      proName: item.proName.trim()
    });
  }
  return rows.length ? rows : null;
}

function normalizeDailySnapshots(value, maxDailySnapshots) {
  if (!Array.isArray(value)) return null;
  const rows = value.filter(isRecord);
  if (value.length > 0 && rows.length === 0) return null;
  return rows.slice(-maxDailySnapshots);
}

/**
 * Normalizes a backup JSON without gating on its version field.
 * This intentionally keeps v1.11 backups restorable while discarding
 * malformed object/array shapes and prototype-pollution keys.
 */
export function normalizeBackupImportPayload(payload, maxDailySnapshots = 365) {
  if (!isRecord(payload)) {
    return { ok: false, reason: "invalid_root", data: null, sourceVersion: null };
  }

  const safeMaximum = Number.isFinite(maxDailySnapshots) && maxDailySnapshots > 0
    ? Math.floor(maxDailySnapshots)
    : 365;
  const data = {};

  const favorites = normalizeStringList(payload.favorites);
  if (favorites !== null) data.favorites = [...new Set(favorites.map((symbol) => symbol.toUpperCase()))];

  const assetNotes = normalizeAssetNotes(payload.assetNotes);
  if (assetNotes !== null) data.assetNotes = assetNotes;

  const triggeredAlerts = normalizeStringList(payload.triggeredAlerts, true);
  if (triggeredAlerts !== null) data.triggeredAlerts = triggeredAlerts;

  const dailySnapshots = normalizeDailySnapshots(payload.dailySnapshots, safeMaximum);
  if (dailySnapshots !== null) data.dailySnapshots = dailySnapshots;

  const tickerTape = normalizeTickerTape(payload.tickerTape);
  if (tickerTape !== null) data.tickerTape = tickerTape;

  const symbolOverrides = normalizeSymbolOverrides(payload.symbolOverrides);
  if (symbolOverrides !== null) data.symbolOverrides = symbolOverrides;

  const sourceVersion = typeof payload.version === "string" && payload.version.trim()
    ? payload.version.trim()
    : "legacy";

  return {
    ok: true,
    sourceVersion,
    data,
    importedFields: Object.keys(data)
  };
}
