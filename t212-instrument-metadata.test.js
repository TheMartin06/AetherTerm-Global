import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createInstrumentTypeLookup,
  enrichT212PositionsWithMetadata
} from "./lib/t212-instrument-metadata.js";

describe("Trading 212 — enriquecimiento de tipo de instrumento", () => {
  it("crea un catálogo por ticker e ignora registros inválidos", () => {
    const lookup = createInstrumentTypeLookup([
      { ticker: "aapl_us_eq", type: "stock" },
      { ticker: "ETF_GB_EQ", type: "ETF" },
      { ticker: "", type: "STOCK" },
      { ticker: "BAD", type: " " },
      null
    ]);
    assert.equal(lookup.get("AAPL_US_EQ"), "STOCK");
    assert.equal(lookup.get("ETF_GB_EQ"), "ETF");
    assert.equal(lookup.size, 2);
    assert.equal(createInstrumentTypeLookup(null).size, 0);
  });

  it("añade el tipo por ticker sin modificar los datos originales", () => {
    const positions = [
      { instrument: { ticker: "AAA_US_EQ", name: "Alpha" }, quantity: 1 },
      { instrument: { ticker: "BBB_US_EQ", type: "STOCK" }, quantity: 2 },
      { instrument: { ticker: "UNKNOWN_US_EQ" }, quantity: 3 }
    ];
    const lookup = createInstrumentTypeLookup([
      { ticker: "AAA_US_EQ", type: "ETF" },
      { ticker: "BBB_US_EQ", type: "ETF" }
    ]);

    const enriched = enrichT212PositionsWithMetadata(positions, lookup);
    assert.equal(enriched[0].instrument.type, "ETF");
    assert.equal(enriched[1].instrument.type, "STOCK", "El tipo original tiene prioridad.");
    assert.equal(enriched[2].instrument.type, undefined);
    assert.equal(positions[0].instrument.type, undefined, "No debe mutar la respuesta original.");
  });

  it("no intenta inferir tipos a partir del ticker", () => {
    const positions = [{ instrument: { ticker: "AAPL_US_EQ" } }];
    const enriched = enrichT212PositionsWithMetadata(
      positions,
      createInstrumentTypeLookup([{ ticker: "OTHER_US_EQ", type: "STOCK" }])
    );
    assert.equal(enriched[0].instrument.type, undefined);
  });
});
