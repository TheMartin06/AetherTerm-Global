const TYPE_PATTERN = /^[A-Z][A-Z0-9_]{0,39}$/;

function cleanString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Builds a ticker-to-type lookup from Trading 212's instrument metadata.
 * Unknown/future API fields are ignored rather than inferred from ticker text.
 */
export function createInstrumentTypeLookup(rawMetadata) {
  const lookup = new Map();
  if (!Array.isArray(rawMetadata)) return lookup;

  for (const item of rawMetadata) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const ticker = cleanString(item.ticker)?.toUpperCase();
    const type = cleanString(item.type)?.toUpperCase();
    if (!ticker || !type || !TYPE_PATTERN.test(type)) continue;
    lookup.set(ticker, type);
  }
  return lookup;
}

/**
 * Adds metadata types only where the positions endpoint omitted them.
 * Existing position fields always take precedence over catalogue enrichment.
 */
export function enrichT212PositionsWithMetadata(rawPositions, typeLookup) {
  if (!Array.isArray(rawPositions) || !(typeLookup instanceof Map) || !typeLookup.size) {
    return rawPositions;
  }

  return rawPositions.map((position) => {
    if (!position || typeof position !== "object" || Array.isArray(position)) return position;
    const instrument = position.instrument && typeof position.instrument === "object" &&
      !Array.isArray(position.instrument)
      ? position.instrument
      : {};
    if (cleanString(instrument.type)) return position;

    const ticker = cleanString(instrument.ticker ?? position.ticker)?.toUpperCase();
    const type = ticker ? typeLookup.get(ticker) : null;
    if (!type) return position;

    return {
      ...position,
      instrument: { ...instrument, type }
    };
  });
}
