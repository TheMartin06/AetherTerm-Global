import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEcbDailySeriesUrl,
  parseEcbDailyCsv,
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

test("parses ECB SDMX CSV and ignores missing or invalid observations", () => {
  const csv = [
    "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE",
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-01-02,1.1720",
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-01-05,1.1690",
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-01-06,",
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,not-a-date,1.1500"
  ].join("\n");
  assert.deepEqual(parseEcbDailyCsv(csv), [
    { date: "2026-01-02", unitsPerEur: 1.172 },
    { date: "2026-01-05", unitsPerEur: 1.169 }
  ]);
});

test("constructs a fixed ECB endpoint only for allow-listed currency series", () => {
  const url = new URL(buildEcbDailySeriesUrl("HUF", "2026-01-01", "2026-01-31"));
  assert.equal(url.origin, "https://data-api.ecb.europa.eu");
  assert.equal(url.pathname, "/service/data/EXR/D.HUF.EUR.SP00.A");
  assert.equal(url.searchParams.get("startPeriod"), "2026-01-01");
  assert.equal(url.searchParams.get("endPeriod"), "2026-01-31");
  assert.equal(url.searchParams.get("format"), "csvdata");
  assert.throws(() => buildEcbDailySeriesUrl("ABC", "2026-01-01", "2026-01-31"), TypeError);
});
