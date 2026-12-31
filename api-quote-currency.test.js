import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getFxToEur,
  normalizeYahooQuoteCurrency
} from "./api/quote.js";

describe("Yahoo Finance — divisa de cotización verificable", () => {
  it("preserva códigos ISO válidos y no inventa USD cuando el proveedor omite la divisa", () => {
    assert.equal(normalizeYahooQuoteCurrency({ currency: "eur" }, "SAN.MC"), "EUR");
    assert.equal(normalizeYahooQuoteCurrency({ currency: "USD" }, "AAPL"), "USD");
    assert.equal(normalizeYahooQuoteCurrency({}, "AAPL"), null);
    assert.equal(normalizeYahooQuoteCurrency({ currency: null }, "AAPL"), null);
    assert.equal(normalizeYahooQuoteCurrency({ currency: "EURO" }, "AAPL"), null);
    assert.equal(normalizeYahooQuoteCurrency({ currency: true }, "AAPL"), null);
  });

  it("T-12: distingue GBP (libras) y GBp/GBX (peniques) por unidad de cotización y no por precio", () => {
    // Caso 1: GBP a £85 (VUSA.L) debe seguir siendo GBP (sin dividir por 100)
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "GBP", regularMarketPrice: 85 }, "VUSA.L"),
      "GBP"
    );
    // Caso 2: GBp a 45p debe convertirse en GBX (dividir por 100) incluso por debajo de 50
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "GBp", regularMarketPrice: 45 }, "XYZ.L"),
      "GBX"
    );
    // Caso 3: GBp a 250p debe convertirse en GBX (dividir por 100)
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "GBp", regularMarketPrice: 250 }, "LGEN.L"),
      "GBX"
    );
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "gbx", previousClose: 12.5 }, "BATS.L"),
      "GBX"
    );
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "GBP", previousClose: 24.5 }, "BATS.L"),
      "GBP"
    );
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "GBP", regularMarketPrice: 125.5 }, "AAPL"),
      "GBP"
    );
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "gbp", regularMarketPrice: 85 }, "VUSA.L"),
      "GBP"
    );
  });

  it("no presupone paridad EUR cuando la divisa de origen falta o es inválida", async () => {
    assert.deepEqual(await getFxToEur(undefined), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur(null), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur(" "), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur("EURO"), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur("EUR"), { rate: 1.0, fxFallback: false });
  });
});
