import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEcbProviderRatesUrl,
  parseEcbProviderRates,
  validateEcbFxRequest
} from "./ecb-fx.js";

test("accepts supported foreign currencies and the EUR account base", () => {
  const result = validateEcbFxRequest({
    baseCurrency: "EUR",
    currencies: ["USD", "GBP", "HUF"],
    from: "2025-01-01",
    to: "2026-12-28",
    now: Date.parse("2026-12-28T12:00:00Z")
  });
  assert.equal(result.valid, true);
  assert.deepEqual(result.currencies, ["EUR", "USD", "GBP", "HUF"]);
});

test("rejects malformed, reversed, future and excessively long date ranges", () => {
  const base = {
    baseCurrency: "EUR",
    currencies: ["USD"],
    now: Date.parse("2026-12-28T12:00:00Z")
  };
  assert.equal(validateEcbFxRequest({ ...base, from: "2026-02-30", to: "2026-12-28" }).valid, false);
  assert.equal(validateEcbFxRequest({ ...base, from: "2026-12-28", to: "2026-01-01" }).valid, false);
  assert.equal(validateEcbFxRequest({ ...base, from: "1998-12-31", to: "2026-12-28" }).valid, false);
  assert.equal(validateEcbFxRequest({ ...base, from: "2010-01-01", to: "2026-12-28" }).valid, false);
  assert.equal(validateEcbFxRequest({ ...base, from: "2026-01-01", to: "2027-01-01" }).valid, false);
});

test("does not accept unsupported or unbounded currency lists", () => {
  const base = { baseCurrency: "EUR", from: "2026-01-01", to: "2026-01-31" };
  assert.equal(validateEcbFxRequest({ ...base, currencies: ["ABC"] }).valid, false);
  assert.equal(validateEcbFxRequest({ ...base, currencies: ["USD", "GBP", "HUF", "CHF", "CAD", "AUD", "JPY", "CNY", "PLN"] }).valid, false);
  assert.equal(validateEcbFxRequest({ ...base, baseCurrency: "ABC", currencies: ["USD"] }).valid, false);
  assert.equal(validateEcbFxRequest({
    ...base,
    baseCurrency: "EUR",
    currencies: ["USD", "GBP", "HUF", "CHF", "CAD", "AUD", "JPY", "CNY"]
  }).valid, false);
});

test("builds a bounded Frankfurter request pinned to the ECB provider", () => {
  const url = new URL(buildEcbProviderRatesUrl(
    ["USD", "GBP", "HUF", "EUR"],
    "2026-01-01",
    "2026-01-31"
  ));
  assert.equal(url.origin, "https://api.frankfurter.dev");
  assert.equal(url.pathname, "/v2/providers/ecb/rates");
  assert.equal(url.searchParams.get("base"), "EUR");
  assert.equal(url.searchParams.get("quotes"), "GBP,HUF,USD");
  assert.equal(url.searchParams.get("from"), "2026-01-01");
  assert.equal(url.searchParams.get("to"), "2026-01-31");
  assert.equal(buildEcbProviderRatesUrl(["EUR"], "2026-01-01", "2026-01-31"), null);
  assert.throws(() => buildEcbProviderRatesUrl(["ABC"], "2026-01-01", "2026-01-31"), TypeError);
});

test("parses ECB provider observations and normalizes them as foreign-currency units per EUR", () => {
  const rows = [
    { date: "2026-01-02", base: "EUR", quote: "USD", rate: 1.172 },
    { date: "2026-01-05", base: "EUR", quote: "USD", rate: 1.169 },
    { date: "2026-01-02", base: "EUR", quote: "GBP", rate: 0.86 },
    { date: "2026-01-06", base: "EUR", quote: "USD", rate: "not-a-number" },
    { date: "not-a-date", base: "EUR", quote: "USD", rate: 1.15 },
    { date: "2026-01-02", base: "USD", quote: "GBP", rate: 0.73 },
    { date: "2026-01-02", base: "EUR", quote: "JPY", rate: 160 }
  ];
  const result = parseEcbProviderRates(rows, ["USD", "GBP", "HUF"]);
  assert.deepEqual(result.rates.USD, [
    { date: "2026-01-02", unitsPerEur: 1.172 },
    { date: "2026-01-05", unitsPerEur: 1.169 }
  ]);
  assert.deepEqual(result.rates.GBP, [
    { date: "2026-01-02", unitsPerEur: 0.86 }
  ]);
  assert.equal(result.rates.HUF, undefined);
  assert.deepEqual(result.unavailableCurrencies, ["HUF"]);
  assert.equal(result.observationCount, 3);
  assert.equal(result.invalidObservationCount, 4);
});

test("returns no invented observations when provider payload is missing or malformed", () => {
  const result = parseEcbProviderRates({ rates: {} }, ["USD", "GBP"]);
  assert.deepEqual(result.rates, {});
  assert.deepEqual(result.unavailableCurrencies, ["USD", "GBP"]);
  assert.equal(result.observationCount, 0);
});
