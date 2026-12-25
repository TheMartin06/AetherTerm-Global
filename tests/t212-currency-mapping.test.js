import test from "node:test";
import assert from "node:assert/strict";
import { mapDividends, mapTransactions } from "../api/t212.js";

test("dividend mapping trusts the amount in account primary currency and preserves amountInEuro separately", () => {
  const [eurAccount] = mapDividends([{
    id: "div-eur-1",
    ticker: "ABC_US_EQ",
    amount: 8.5,
    currency: "EUR",
    amountInEuro: -8.5,
    grossAmount: 10,
    grossCurrency: "USD",
    withholdingTax: 1.5,
    paidOn: "2026-01-15T12:00:00Z"
  }], "EUR");

  assert.equal(eurAccount.amount, 8.5);
  assert.equal(eurAccount.currency, "EUR");
  assert.equal(eurAccount.amountInEuro, -8.5,
    "Se conserva el campo EUR original del broker para auditoría.");
  assert.equal(eurAccount.convertedAmount, 8.5,
    "El importe en divisa principal de cuenta tiene prioridad.");
  assert.equal(eurAccount.baseCurrency, "EUR");
  assert.equal(eurAccount.pendingConversion, false);
  assert.equal(eurAccount.fxRate, 1);

  const [gbpAccount] = mapDividends([{
    amount: 8.5,
    currency: "GBP",
    amountInEuro: 7.8
  }], "GBP");

  assert.equal(gbpAccount.amount, 8.5);
  assert.equal(gbpAccount.currency, "GBP");
  assert.equal(gbpAccount.amountInEuro, 7.8);
  assert.equal(gbpAccount.convertedAmount, 8.5);
  assert.equal(gbpAccount.pendingConversion, false);
  assert.equal(gbpAccount.fxRate, 1);

  const [currencyMismatch] = mapDividends([{
    amount: 8.5,
    currency: "GBP",
    amountInEuro: 7.8
  }], "EUR");

  assert.equal(currencyMismatch.convertedAmount, null,
    "Una moneda de cuenta discordante no debe convertirse por inferencia.");
  assert.equal(currencyMismatch.pendingConversion, true);
});

test("transaction mapping preserves original currency and refuses unsupported FX", () => {
  const [eurConverted, sameCurrency, missingFx] = mapTransactions([
    { id: "tx-usd", amount: 10, currency: "USD", amountInEuro: 9.2 },
    { id: "tx-eur", amount: 10, currency: "EUR" },
    { id: "tx-no-fx", amount: 10, currency: "USD" }
  ], "EUR");

  assert.equal(eurConverted.originalAmount, 10);
  assert.equal(eurConverted.originalCurrency, "USD");
  assert.equal(eurConverted.amountInEuro, 9.2, "El campo extra queda disponible para auditoría.");
  assert.equal(eurConverted.convertedAmount, null,
    "El endpoint público no documenta amountInEuro como conversión de transacciones.");
  assert.equal(eurConverted.baseCurrency, "EUR");
  assert.equal(eurConverted.fxSource, "missing_fx");
  assert.equal(eurConverted.pendingConversion, true);

  assert.equal(sameCurrency.convertedAmount, 10);
  assert.equal(sameCurrency.fxRate, 1);
  assert.equal(sameCurrency.fxSource, "account_base");

  assert.equal(missingFx.convertedAmount, null);
  assert.equal(missingFx.fxRate, null);
  assert.equal(missingFx.fxSource, "missing_fx");
  assert.equal(missingFx.pendingConversion, true);

  const [gbpAccount] = mapTransactions([
    { amount: 10, currency: "USD", amountInEuro: 9.2 }
  ], "GBP");
  assert.equal(gbpAccount.amountInEuro, 9.2);
  assert.equal(gbpAccount.convertedAmount, null,
    "amountInEuro no debe confundirse con una conversión a GBP.");
  assert.equal(gbpAccount.pendingConversion, true);
});

test("missing transaction or dividend amount/currency stays unavailable instead of assuming EUR or zero", () => {
  const [dividendMissingCurrency] = mapDividends([{
    id: "div-missing-currency",
    amount: 5,
    amountInEuro: 4.6
  }], "EUR");
  assert.equal(dividendMissingCurrency.currency, null);
  assert.equal(dividendMissingCurrency.convertedAmount, null);
  assert.equal(dividendMissingCurrency.pendingConversion, true);

  const [dividendMissingAmount] = mapDividends([{
    id: "div-missing-amount",
    currency: "EUR"
  }], "EUR");
  assert.equal(dividendMissingAmount.amount, null);
  assert.equal(dividendMissingAmount.convertedAmount, null);
  assert.equal(dividendMissingAmount.pendingConversion, true);

  const [transactionMissingCurrency] = mapTransactions([{
    id: "tx-missing-currency",
    amount: 100
  }], "EUR");
  assert.equal(transactionMissingCurrency.originalCurrency, null);
  assert.equal(transactionMissingCurrency.convertedAmount, null);
  assert.equal(transactionMissingCurrency.pendingConversion, true);
  assert.equal(transactionMissingCurrency.fxSource, "missing_fx");

  const [transactionMissingAmount] = mapTransactions([{
    id: "tx-missing-amount",
    currency: "EUR",
    amount: ""
  }], "EUR");
  assert.equal(transactionMissingAmount.originalAmount, null);
  assert.equal(transactionMissingAmount.convertedAmount, null);
  assert.equal(transactionMissingAmount.pendingConversion, true);
  assert.equal(transactionMissingAmount.fxRate, null);
});

test("blank amountInEuro is not accepted as a zero-value conversion", () => {
  const [dividend] = mapDividends([{
    amount: 8.5,
    currency: "USD",
    amountInEuro: ""
  }], "EUR");
  assert.equal(dividend.convertedAmount, null);
  assert.equal(dividend.pendingConversion, true);

  const [transaction] = mapTransactions([{
    amount: 10,
    currency: "USD",
    amountInEuro: "   "
  }], "EUR");
  assert.equal(transaction.convertedAmount, null);
  assert.equal(transaction.pendingConversion, true);
  assert.equal(transaction.fxSource, "missing_fx");
});

test("blank gross dividend and withholding values remain unavailable", () => {
  const [dividend] = mapDividends([{
    amount: 5,
    currency: "EUR",
    grossAmount: "",
    grossAmountPerShare: " ",
    quantity: 1,
    withholdingTax: ""
  }], "EUR");
  assert.equal(dividend.grossAmount, null);
  assert.equal(dividend.grossAmountPerShare, null);
  assert.equal(dividend.withholding, null);
});


test("missing dividend quantity stays unavailable instead of becoming zero", () => {
  const [dividend] = mapDividends([{
    id: "div-without-quantity",
    amount: 5,
    currency: "EUR"
  }], "EUR");
  assert.equal(dividend.quantity, null);
  assert.equal(dividend.convertedAmount, 5);
});


test("invalid dividend currency metadata falls back only to the next valid currency", () => {
  const [perShare] = mapDividends([{
    amount: 5,
    currency: "EUR",
    tickerCurrency: "EURO",
    instrument: { currency: "USD" },
    grossAmountPerShare: 2,
    quantity: 3
  }], "EUR");
  assert.equal(perShare.tickerCurrency, "USD");
  assert.equal(perShare.grossCurrency, "USD");
  assert.equal(perShare.grossAmount, 6);

  const [explicitGross] = mapDividends([{
    amount: 5,
    currency: "EUR",
    grossAmount: 6,
    grossCurrency: "EURO"
  }], "EUR");
  assert.equal(explicitGross.grossCurrency, "EUR");
  assert.equal(explicitGross.grossAmount, 6);
});
