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

function normalizeStringMap(value) {
  if (!isRecord(value)) return null;
  const entries = [];
  for (const [key, item] of Object.entries(value)) {
    if (!key || DANGEROUS_OBJECT_KEYS.has(key) || typeof item !== "string") continue;
    entries.push([key, item]);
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
      ...item,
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

  const assetNotes = normalizeStringMap(payload.assetNotes);
  if (assetNotes !== null) data.assetNotes = assetNotes;

  const triggeredAlerts = normalizeStringList(payload.triggeredAlerts, true);
  if (triggeredAlerts !== null) data.triggeredAlerts = triggeredAlerts;

  const dailySnapshots = normalizeDailySnapshots(payload.dailySnapshots, safeMaximum);
  if (dailySnapshots !== null) data.dailySnapshots = dailySnapshots;

  const tickerTape = normalizeTickerTape(payload.tickerTape);
  if (tickerTape !== null) data.tickerTape = tickerTape;

  const symbolOverrides = normalizeStringMap(payload.symbolOverrides);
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
