import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { mapOrdersHistory, mapT212AccountSummary } from "./api/t212.js";
import { buildPerformanceLedger } from "./lib/performance-ledger.js";

const helperSource = fs.readFileSync(new URL("./performance-summary.js", import.meta.url), "utf8");
const appSource = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
const htmlSource = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const workerSource = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");

function loadSummaryHelpers() {
  const window = {};
  vm.runInNewContext(helperSource, { window });
  return window.AetherTermPerformanceSummary;
}

describe("Resumen de rendimiento — P&L realizado y órdenes", () => {
  it("conserva P&L realizado positivo, negativo y cero del resumen de T212", () => {
    const helpers = loadSummaryHelpers();
    assert.equal(helpers.readRealizedPnl({ result: 12.34 }), 12.34);
    assert.equal(helpers.readRealizedPnl({ result: "-12.88" }), -12.88);
    assert.equal(helpers.readRealizedPnl({ result: 0 }), 0);
  });

  it("transporta el P&L realizado oficial del resumen T212 hasta el helper de presentación", () => {
    const helpers = loadSummaryHelpers();
    const mapped = mapT212AccountSummary({
      currency: "EUR",
      totalValue: 1721.84,
      cash: { availableToTrade: 0.91 },
      investments: {
        currentValue: 1720.93,
        unrealizedProfitLoss: 132.15,
        realizedProfitLoss: -12.88
      }
    });

    assert.equal(mapped.cash.result, -12.88);
    assert.equal(helpers.readRealizedPnl(mapped.cash), -12.88);
  });

  it("no interpreta valores ausentes o inválidos como P&L cero", () => {
    const helpers = loadSummaryHelpers();
    assert.equal(helpers.readRealizedPnl(null), null);
    assert.equal(helpers.readRealizedPnl({}), null);
    assert.equal(helpers.readRealizedPnl({ result: "" }), null);
    assert.equal(helpers.readRealizedPnl({ result: " " }), null);
    assert.equal(helpers.readRealizedPnl({ result: true }), null);
    assert.equal(helpers.readRealizedPnl({ result: "NaN" }), null);
  });

  it("separa el interés sobre efectivo por divisa y no inventa conversiones", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeCashInterest([
      { type: "INTEREST_ON_FREE_CASH", amount: 1.25, currency: "EUR", originalAmount: 1.25, originalCurrency: "EUR", convertedAmount: 1.25, baseCurrency: "EUR" },
      { type: "INTEREST_ON_FREE_CASH", amount: 2, currency: "USD", originalAmount: 2, originalCurrency: "USD", convertedAmount: null, baseCurrency: "EUR" },
      { type: "DEPOSIT", amount: 100, currency: "EUR" },
      { type: "LENDING_INTEREST", amount: 0.5, currency: "EUR" },
      { type: "INTEREST_ON_FREE_CASH", amount: "", currency: "GBP" }
    ], "EUR");

    assert.equal(result.count, 3);
    assert.equal(result.baseTotal, 1.25);
    assert.equal(result.baseCount, 1);
    assert.equal(result.unconvertedCount, 1);
    assert.equal(result.missingCount, 1);
    assert.equal(result.foreignByCurrency.length, 1);
    assert.equal(result.foreignByCurrency[0].currency, "USD");
    assert.equal(result.foreignByCurrency[0].amount, 2);
  });

  it("classifies every documented Trading 212 transaction type and keeps future types unknown", () => {
    const helpers = loadSummaryHelpers();
    assert.equal(helpers.classifyTransactionEvent("DEPOSIT"), "external_contribution");
    assert.equal(helpers.classifyTransactionEvent("WITHDRAW"), "external_withdrawal");
    assert.equal(helpers.classifyTransactionEvent("FEE"), "unreconciled_fee");
    assert.equal(helpers.classifyTransactionEvent("TRANSFER"), "internal_account_transfer");
    assert.equal(helpers.classifyTransactionEvent("INTEREST_ON_FREE_CASH"), "cash_interest");
    assert.equal(helpers.classifyTransactionEvent("LENDING_INTEREST"), "securities_lending_income");
    assert.equal(helpers.classifyTransactionEvent("NEW_UNKNOWN_TRANSACTION"), "unclassified");
    assert.equal(helpers.classifyTransactionEvent(null), "unclassified");
  });

  it("keeps UI and ledger distribution classification in sync", () => {
    const helpers = loadSummaryHelpers();
    const types = [
      "DIVIDEND",
      "ORDINARY_MANUFACTURED_PAYMENT",
      "RETURN_OF_CAPITAL_NON_US",
      "DEMERGER",
      "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
      "MULTIPLE_1042S_TAX_COMPONENTS_MANUFACTURED_PAYMENT",
      "UNDOCUMENTED_FUTURE_DISTRIBUTION",
      null
    ];

    for (const [index, type] of types.entries()) {
      const ledger = buildPerformanceLedger({
        accountCurrency: "EUR",
        dividends: [{
          id: "distribution-" + index,
          type,
          amount: 1,
          currency: "EUR",
          convertedAmount: 1,
          baseCurrency: "EUR",
          paidOn: "2026-01-01T10:00:00.000Z"
        }]
      });
      assert.equal(ledger.entries[0].distributionClass, helpers.classifyDividendEvent(type));
    }
  });

  it("classifies income, return-of-capital and tax distributions separately", () => {
    const helpers = loadSummaryHelpers();
    assert.equal(helpers.classifyDividendEvent("DIVIDEND"), "income");
    assert.equal(helpers.classifyDividendEvent("INTEREST"), "income");
    assert.equal(helpers.classifyDividendEvent("ORDINARY_MANUFACTURED_PAYMENT"), "income");
    assert.equal(helpers.classifyDividendEvent("RETURN_OF_CAPITAL_NON_US"), "return_of_capital");
    assert.equal(helpers.classifyDividendEvent("DEMERGER"), "return_of_capital");
    assert.equal(helpers.classifyDividendEvent("TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES"), "tax_adjustment");
    assert.equal(helpers.classifyDividendEvent("TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES_MANUFACTURED_PAYMENT"), "tax_adjustment");
    assert.equal(helpers.classifyDividendEvent("MULTIPLE_1042S_TAX_COMPONENTS_MANUFACTURED_PAYMENT"), "tax_adjustment");
    assert.equal(helpers.classifyDividendEvent("NEW_UNKNOWN_DISTRIBUTION"), "unclassified");
    assert.equal(helpers.classifyDividendEvent(null), "unclassified");
  });

  it("incluye intereses de efectivo y préstamo cuando la divisa es comparable", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeInterestIncome([
      { type: "INTEREST_ON_FREE_CASH", amount: 1.25, currency: "EUR" },
      { type: "LENDING_INTEREST", amount: 0.2, currency: "EUR" },
      { type: "LENDING_INTEREST", amount: 2, currency: "USD", convertedAmount: null, baseCurrency: "EUR" }
    ], "EUR");

    assert.equal(result.baseTotal, 1.45);
    assert.equal(result.cashBaseTotal, 1.25);
    assert.equal(result.lendingBaseTotal, 0.2);
    assert.equal(result.cashCount, 1);
    assert.equal(result.lendingCount, 2);
    assert.equal(result.unconvertedCount, 1);
    assert.equal(result.foreignByCurrency[0].currency, "USD");
  });

  it("deduplicates cash and lending interest by stable broker ID while preserving anonymous events", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeInterestIncome([
      { id: "cash-interest-1", type: "INTEREST_ON_FREE_CASH", amount: 1.25, currency: "EUR" },
      { id: "cash-interest-1", type: "INTEREST_ON_FREE_CASH", amount: 1.25, currency: "EUR" },
      { id: "lending-interest-1", type: "LENDING_INTEREST", amount: 0.5, currency: "EUR" },
      { type: "INTEREST_ON_FREE_CASH", amount: 0.2, currency: "EUR" }
    ], "EUR");

    assert.equal(result.count, 3);
    assert.equal(result.baseTotal, 1.95);
    assert.equal(result.cashCount, 2);
    assert.equal(result.lendingCount, 1);
    assert.equal(result.duplicateCount, 1);
    assert.equal(result.unreliableIdentityCount, 1);
  });

  it("uses the first valid cash-interest amount and currency and rejects an invalid account currency", () => {
    const helpers = loadSummaryHelpers();
    const fallback = helpers.summarizeCashInterest([{
      type: "INTEREST_ON_FREE_CASH",
      originalAmount: "",
      amount: 1.5,
      originalCurrency: "EURO",
      currency: "EUR",
      convertedAmount: null
    }], "EUR");
    assert.equal(fallback.baseTotal, 1.5);
    assert.equal(fallback.baseCount, 1);
    assert.equal(fallback.missingCount, 0);

    const invalidBase = helpers.summarizeCashInterest([{
      type: "INTEREST_ON_FREE_CASH",
      amount: 1.5,
      currency: "EUR"
    }], "EURO");
    assert.equal(invalidBase.baseCurrency, null);
    assert.equal(invalidBase.baseTotal, null);
    assert.equal(invalidBase.unconvertedCount, 1);
    assert.equal(invalidBase.foreignByCurrency.length, 1);
    assert.equal(invalidBase.foreignByCurrency[0].currency, "EUR");
    assert.equal(invalidBase.foreignByCurrency[0].amount, 1.5);
  });

  it("cuenta solo órdenes con estado exacto FILLED, sin incluir canceladas o pendientes", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeExecutedOrders([
      { status: "FILLED" },
      { status: "filled" },
      { status: "CANCELLED" },
      { status: "NEW" },
      { status: "PARTIALLY_FILLED" },
      { status: "" },
      null
    ], true);
    assert.equal(result.count, 2);
    assert.equal(result.complete, true);
    assert.equal(result.label, "2 órdenes ejecutadas");
  });

  it("cuenta las órdenes FILLED con el payload anidado real de T212", () => {
    const helpers = loadSummaryHelpers();
    const mapped = mapOrdersHistory([
      {
        order: { id: 700, ticker: "D4DD_US_EQ", status: "FILLED", side: "BUY" },
        fill: {
          id: 9001,
          quantity: 3,
          price: 0.98,
          walletImpact: { netValue: 2.95, currency: "EUR" }
        }
      },
      {
        order: { id: 701, ticker: "D4DD_US_EQ", status: "CANCELLED", side: "SELL" },
        fill: {
          id: 9002,
          quantity: -4.3388,
          price: 1,
          walletImpact: { netValue: 0, currency: "EUR" }
        }
      },
      {
        order: { id: 702, ticker: "D4DD_US_EQ", status: "FILLED", side: "SELL" },
        fill: {
          id: 9003,
          quantity: -4.3388,
          price: 1,
          walletImpact: { netValue: 4.32, currency: "EUR" }
        }
      }
    ], "EUR");

    const result = helpers.summarizeExecutedOrders(mapped, true);
    assert.deepEqual(mapped.map((order) => order.status), ["FILLED", "CANCELLED", "FILLED"]);
    assert.deepEqual(mapped.map((order) => order.side), ["BUY", "SELL", "SELL"]);
    assert.deepEqual(mapped.map((order) => order.id), [9001, 9002, 9003]);
    assert.equal(result.count, 2);
    assert.equal(result.label, "2 órdenes ejecutadas");
  });

  it("reconcilia el P&L de los fills solo cuando el historial y las divisas son completos", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0.07, realizedCurrency: "EUR" }
    ], "EUR", true, 0.07);

    assert.equal(result.value, 0.07);
    assert.equal(result.count, 2);
    assert.equal(result.complete, true);
    assert.equal(result.difference, 0);
    assert.equal(result.reconciles, true);
  });

  it("no presenta como conciliación completa los fills incompletos o de otra divisa", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0.07, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: null, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0.03, realizedCurrency: "USD" }
    ], "EUR", true, 0.10);

    assert.equal(result.value, 0.07);
    assert.equal(result.complete, false);
    assert.equal(result.missingCount, 1);
    assert.equal(result.currencyMismatchCount, 1);
    assert.equal(result.difference, null);
    assert.equal(result.reconciles, false);
  });

  it("reconoce como cero realizado un BUY sin campo explícito y sigue exigiendo P&L a los SELL", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", side: "BUY", realizedProfitLoss: null, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "TRADE", side: "BUY", realizedProfitLoss: 0, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "TRADE", side: "SELL", realizedProfitLoss: -1.25, realizedCurrency: "EUR" }
    ], "EUR", true, -1.25);

    assert.equal(result.value, -1.25);
    assert.equal(result.validCount, 3);
    assert.equal(result.missingCount, 0);
    assert.equal(result.complete, true);
    assert.equal(result.difference, 0);
    assert.equal(result.reconciles, true);
  });

  it("no supone cero realizado para un SELL cuyo resultado está ausente", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", side: "SELL", realizedProfitLoss: null, realizedCurrency: "EUR" }
    ], "EUR", true, 0);

    assert.equal(result.value, null);
    assert.equal(result.missingCount, 1);
    assert.equal(result.complete, false);
    assert.equal(result.difference, null);
  });

  it("no compara el P&L de fills con el resumen mientras falte historial", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: -1.25, realizedCurrency: "EUR" }
    ], "EUR", false, -1.25);

    assert.equal(result.value, -1.25);
    assert.equal(result.complete, false);
    assert.equal(result.difference, null);
  });



  it("excludes non-trade corporate-action fills from the realized trade P&L reconciliation", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0.07, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "STOCK_SPLIT", realizedProfitLoss: 50, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "STOCK_DISTRIBUTION", realizedProfitLoss: 25, realizedCurrency: "EUR" }
    ], "EUR", true, 0.07);

    assert.equal(result.value, 0.07);
    assert.equal(result.count, 3);
    assert.equal(result.tradeCount, 1);
    assert.equal(result.nonTradeCount, 2);
    assert.equal(result.unclassifiedFillCount, 0);
    assert.equal(result.complete, true);
    assert.equal(result.difference, 0);
    assert.equal(result.reconciles, true);
  });

  it("does not reconcile realized trade P&L while any fill type remains unclassified", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0.07, realizedCurrency: "EUR" },
      { hasFill: true, realizedProfitLoss: 0.03, realizedCurrency: "EUR" }
    ], "EUR", true, 0.10);

    assert.equal(result.value, 0.07);
    assert.equal(result.tradeCount, 1);
    assert.equal(result.unclassifiedFillCount, 1);
    assert.equal(result.complete, false);
    assert.equal(result.difference, null);
    assert.equal(result.reconciles, false);
  });

  it("keeps undocumented future fill types unclassified instead of treating them as non-trade", () => {
    const helpers = loadSummaryHelpers();
    const result = helpers.summarizeRealizedFillPnl([
      { hasFill: true, fillEventType: "TRADE", realizedProfitLoss: 0.07, realizedCurrency: "EUR" },
      { hasFill: true, fillEventType: "FUTURE_UNKNOWN_EVENT", realizedProfitLoss: 50, realizedCurrency: "EUR" }
    ], "EUR", true, 0.07);

    assert.equal(result.value, 0.07);
    assert.equal(result.tradeCount, 1);
    assert.equal(result.nonTradeCount, 0);
    assert.equal(result.unclassifiedFillCount, 1);
    assert.equal(result.complete, false);
    assert.equal(result.difference, null);
  });

  it("no muestra cero como definitivo mientras el historial de órdenes siga parcial", () => {
    const helpers = loadSummaryHelpers();
    const empty = helpers.summarizeExecutedOrders([], false);
    assert.equal(empty.count, 0);
    assert.equal(empty.complete, false);
    assert.match(empty.label, /conteo pendiente/i);

    const partial = helpers.summarizeExecutedOrders([{ status: "FILLED" }], false);
    assert.equal(partial.count, 1);
    assert.match(partial.label, /historial parcial/i);
  });

  it("dibuja el desglose del resultado solo cuando todos los componentes son comparables", () => {
    assert.match(htmlSource, /id="perf-known-breakdown-chart" role="img"/);
    assert.match(htmlSource, /id="perf-metric-definitions"/);
    assert.match(appSource, /known\.complete === true/);
    assert.match(appSource, /contributionRows\.every\(\(row\) => row\.numeric !== null && Number\.isFinite\(row\.numeric\)\)/);
    assert.match(appSource, /Los componentes ausentes no se dibujan como cero/);
    assert.match(appSource, /performance-contribution-fill/);
    assert.match(appSource, /performance-contribution-zero/);
    assert.match(appSource, /performance-contribution-to-right/);
    assert.match(appSource, /performance-contribution-to-left/);
    assert.ok(appSource.includes("Math.min(50, Math.round((magnitude / maxMagnitude) * 50)"));
    assert.ok(appSource.includes("' bar-width-' + width + '"));
    assert.match(htmlSource, /Las pérdidas se extienden a la izquierda de cero y las ganancias a la derecha/);
    assert.match(appSource, /eje de equilibrio/i);
    assert.match(appSource, /accessibleRows/);
  });


  it("describe los registros FEE como pendientes de atribución, sin asumir que todos sean costes FX", () => {
    assert.match(appSource, /registro\(s\) FEE pendientes de clasificar y atribuir a ejecuciones o costes del broker/);
    assert.match(appSource, /registro\(s\) FEE sin atribución verificada/);
    assert.doesNotMatch(appSource, /comisi[oó]n\(es\)\/coste\(s\) FX pendiente\(s\) de conciliar/);
  });

  it("presenta la inspección de movimientos sin alterar los cálculos ni inventar contrapartes", () => {
    assert.match(htmlSource, /id="perf-transaction-audit"/);
    assert.match(htmlSource, /id="perf-transaction-audit-content"/);
    assert.match(appSource, /async function renderTransactionAuditPanel\(accountCurrency, transactions, orders = \[\], performanceLedger = null\) \{[\s\S]*?const setText = \(element, value\) => \{ if \(element\) element\.textContent = value; \};/);
    assert.match(appSource, /module\.buildTransactionAudit\(rows, accountCurrency, orders, performanceLedger\)/);
    assert.match(appSource, /La API no devuelve la cuenta contraparte/);
    assert.match(appSource, /no se aplica un tipo de cambio actual/i);
    assert.match(appSource, /FEE conciliados/);
    assert.match(appSource, /Cambio de divisa · conciliado/);
    assert.match(appSource, /group === "fx-paired"/);
    assert.match(appSource, /conversionRate/);
    assert.match(appSource, /currencyConversionIds\.has/);
    assert.match(appSource, /currencyConversionIds = new Set/);
    assert.match(appSource, /FEE · pendientes de atribución/);
    assert.match(appSource, /FEE · conciliadas con ejecuciones/);
    assert.match(workerSource, /\.\/lib\/transaction-audit\.js/);
    assert.match(appSource, /transactionAuditPanel\.addEventListener\([\'"]toggle[\'"]/);
    assert.match(appSource, /event\.target\?\.closest\?\.\([\'"]#perf-transaction-audit[\'"]\)/);
    assert.match(appSource, /Trading 212 está recuperando el historial/);
  });

  it("conecta ambos indicadores a sus elementos y precarga el helper en la aplicación", () => {
    assert.match(htmlSource, /<script src="performance-summary\.js"><\/script>[\s\S]*?<script src="xirr\.js"><\/script>[\s\S]*?<script src="app\.js\?v=1\.14\.0-dev38"><\/script>/);
    assert.match(workerSource, /\.\/performance-summary\.js/);
    assert.match(workerSource, /aetherterm-v1.14-auth-origin-dev38/);
    assert.match(workerSource, /\.\/xirr\.js/);
    assert.match(appSource, /performanceSummary\?\.readRealizedPnl\(t212AccountState\?\.cash\)/);
    assert.match(appSource, /classifyDividendEvent\(d\.type\)/);
    assert.match(appSource, /allDistributions\.filter\(\(item\) => classifyDistribution\(item\) === 'income'\)/);
    assert.match(appSource, /buildProjectedDividendCalendar\(dividends, lastDedupedPositions, acc\)/);
    assert.match(appSource, /unclassifiedDividends: unclassifiedDistributionCount/);
    assert.match(appSource, /classifyTransactionEvent\(transaction\?\.type\)/);
    assert.doesNotMatch(appSource, /ambiguousTransferCount/);
    assert.match(appSource, /unreconciledFeeCount/);
    assert.match(appSource, /unclassifiedTransactionCount/);
    assert.match(htmlSource, /id="div-classification-note"/);
    assert.match(appSource, /returnOfCapitalBaseTotal/);
    assert.match(appSource, /taxAdjustmentBaseTotal/);
    assert.match(appSource, /const dividends = allDistributions\.filter\(\(item\) => classifyDistribution\(item\) === 'income'\)/);
    assert.match(appSource, /buildProjectedDividendCalendar\(dividends, lastDedupedPositions, acc\)/);
    assert.match(appSource, /window\.AetherTermXirr\?\.computeMoneyWeightedXirr/);
    assert.match(appSource, /window\.AetherTermPerformanceSummary\?\.summarizeInterestIncome\(transactions, acc\)/);
    assert.match(htmlSource, /id="perf-cash-interest-total"/);
    assert.match(htmlSource, /Intereses e ingresos por préstamo/);
    assert.match(appSource, /interestIncome: interestVal/);
    assert.match(appSource, /unconvertedInterest:/);
    assert.match(appSource, /performanceSummary\.summarizeExecutedOrders\(orders, ordersComplete\)/);
    assert.match(appSource, /performanceSummary\?\.summarizeRealizedFillPnl/);
    assert.match(appSource, /fillAudit\.reconciles/);
    assert.match(appSource, /fillAudit\.validCount}\/\$\{fillAudit\.tradeCount}/);
    assert.match(appSource, /fillAudit\.missingCount > 0/);
    assert.match(appSource, /fillAudit\.currencyMismatchCount > 0/);
    assert.match(appSource, /interestRecordCount/);
    assert.ok(appSource.includes("de ellos con tipo diario de referencia BCE"));
    assert.match(appSource, /xirrNotComputable\s*\?\s*\[xirrPrimaryDetail, flowDetails\]/);
    assert.match(htmlSource, /id="perf-realized-detail"/);
    assert.match(appSource, /realPnlEl\.textContent = `\$\{realizedSign\}\$\{apiRealized\.toFixed\(2\)\} \$\{safeAcc\}`/);
    assert.match(appSource, /ordCntEl\.textContent = executionSummary\.label/);
  });
});


describe("Conversión histórica estimada de ingresos y flujos con tipos diarios BCE", () => {
  it("convierte USD, GBP y HUF con el último tipo BCE disponible en o antes de la fecha", () => {
    const helpers = loadSummaryHelpers();
    const transactions = [
      { id: "interest-usd", type: "INTEREST_ON_FREE_CASH", amount: 120, currency: "USD", dateTime: "2026-01-03T10:00:00Z" },
      { id: "interest-gbp", type: "LENDING_INTEREST", amount: 80, currency: "GBP", dateTime: "2026-01-03T10:00:00Z" },
      { id: "interest-huf", type: "INTEREST_ON_FREE_CASH", amount: 40000, currency: "HUF", dateTime: "2026-01-03T10:00:00Z" }
    ];
    const rates = {
      USD: [{ date: "2026-01-02", unitsPerEur: 1.2 }],
      GBP: [{ date: "2026-01-02", unitsPerEur: 0.8 }],
      HUF: [{ date: "2026-01-02", unitsPerEur: 400 }]
    };
    const enriched = helpers.applyHistoricalFxToTransactions(transactions, "EUR", rates);
    assert.equal(enriched.estimatedCount, 3);
    assert.equal(enriched.estimatedInterestCount, 3);
    assert.equal(enriched.estimatedFlowCount, 0);
    assert.equal(enriched.items[0].convertedAmount, 100);
    assert.equal(enriched.items[1].convertedAmount, 100);
    assert.equal(enriched.items[2].convertedAmount, 100);
    assert.equal(enriched.items[0].fxSource, "ecb_daily_reference_estimate");
    assert.equal(enriched.items[0].fxDate, "2026-01-02");
    assert.equal(enriched.items[0].fxEstimated, true);

    const summary = helpers.summarizeInterestIncome(enriched.items, "EUR");
    assert.equal(summary.baseTotal, 300);
    assert.equal(summary.count, 3);
    assert.equal(summary.baseCount, 3);
    assert.equal(summary.unconvertedCount, 0);
    assert.equal(summary.estimatedCount, 3);
  });

  it("no reutiliza tipos demasiado antiguos ni reemplaza conversiones verificadas del broker", () => {
    const helpers = loadSummaryHelpers();
    const transactions = [
      { id: "old-usd", type: "INTEREST_ON_FREE_CASH", amount: 120, currency: "USD", dateTime: "2026-01-20T10:00:00Z" },
      { id: "broker-gbp", type: "INTEREST_ON_FREE_CASH", amount: 80, currency: "GBP", convertedAmount: 92, baseCurrency: "EUR", fxSource: "broker_explicit", dateTime: "2026-01-03T10:00:00Z" }
    ];
    const enriched = helpers.applyHistoricalFxToTransactions(transactions, "EUR", {
      USD: [{ date: "2026-01-02", unitsPerEur: 1.2 }],
      GBP: [{ date: "2026-01-02", unitsPerEur: 0.8 }]
    });
    assert.equal(enriched.estimatedCount, 0);
    assert.equal(enriched.items[0].convertedAmount, undefined);
    assert.equal(enriched.items[1].convertedAmount, 92);
    assert.equal(enriched.items[1].fxSource, "broker_explicit");
    assert.equal(enriched.unresolvedByCurrency.length, 1);
    assert.equal(enriched.unresolvedByCurrency[0].currency, "USD");
    assert.equal(enriched.unresolvedByCurrency[0].count, 1);
  });

  it("aplica el tipo de referencia diario también a depósitos y transferencias, sin tocar otros tipos", () => {
    const helpers = loadSummaryHelpers();
    const transactions = [
      { id: "deposit-usd", type: "DEPOSIT", amount: 117, currency: "USD", dateTime: "2026-01-05T10:00:00Z" },
      { id: "transfer-gbp", type: "TRANSFER", amount: -85, currency: "GBP", dateTime: "2026-01-05T10:00:00Z" },
      { id: "unknown", type: "OTHER", amount: 10, currency: "USD", dateTime: "2026-01-05T10:00:00Z" }
    ];
    const enriched = helpers.applyHistoricalFxToTransactions(transactions, "EUR", {
      USD: [{ date: "2026-01-05", unitsPerEur: 1.17 }],
      GBP: [{ date: "2026-01-05", unitsPerEur: 0.85 }]
    });
    assert.equal(enriched.estimatedCount, 2);
    assert.equal(enriched.estimatedFlowCount, 2);
    assert.equal(enriched.items[0].convertedAmount, 100);
    assert.equal(enriched.items[1].convertedAmount, -100);
    assert.equal(enriched.items[2].convertedAmount, undefined);
  });
});
