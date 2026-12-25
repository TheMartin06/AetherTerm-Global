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

  it("mantiene la conversión a GBX solo cuando el precio LSE justifica la unidad en peniques", () => {
    assert.equal(
      normalizeYahooQuoteCurrency({ currency: "GBP", regularMarketPrice: 125.5 }, "VUSA.L"),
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
  });

  it("no presupone paridad EUR cuando la divisa de origen falta o es inválida", async () => {
    assert.deepEqual(await getFxToEur(undefined), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur(null), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur(" "), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur("EURO"), { rate: null, fxFallback: true });
    assert.deepEqual(await getFxToEur("EUR"), { rate: 1.0, fxFallback: false });
  });
});
