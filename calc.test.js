import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { deriveCanonicalAccountId, computeBucketIso as computeManualSnapshotBucketIso } from "./api/snapshots.js";
import { getMadridParts, shouldRunNow, computeBucketIso, mapSummaryToSnapshot, resolveScheduledAt } from "./api/cron-snapshots.js";
import { mapDividends, mapTransactions, resolveT212PageUrl, fetchPaginatedBatch } from "./api/t212.js";

function loadAppHelpers(customFxMap = {}) {
  const code = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  const xirrCode = fs.readFileSync(new URL("./xirr.js", import.meta.url), "utf8");
  const sandbox = {
    window: { appState: { activeSymbol: "OANDA:XAUUSD", activeDecimals: 2 } },
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Map,
    Set,
    Intl,
    JSON,
    parseFloat,
    isFinite,
    isNaN,
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    },
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    navigator: {}
  };
  sandbox.window.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(xirrCode, sandbox, { filename: "xirr.js" });
  vm.runInContext(code, sandbox, { filename: "app.js" });
  return vm.runInContext(
    `(() => {
      const fxEntries = ${JSON.stringify(customFxMap)};
      for (const [k, v] of Object.entries(fxEntries)) {
        liveFxToAccountMap[k] = v;
      }
      return {
        computeMoneyWeightedXirr,
        buildInvestAccountCashFlows,
        isSnapshotPaginationResponseComplete,
        isServerSnapshotHistoryComplete,
        isTransactionHistoryIncomplete,
        compactDailySnapshotsForHistory,
        filterSnapshotsByPeriod,
        getSnapshotPeriodStartMs,
        summarizeSnapshotCoverage,
        computeDividendCompoundSimulation,
        convertAmountToAccountCurrency,
        convertTransactionAmountToAccountCurrency,
        computeKnownPerformanceTotal,
        buildHistoryProgressPayload,
        getHistoryCompletionFlags,
        isTransactionHistoryIncomplete,
        getFreshCompleteAccountValuation,
        isHistoryCacheFresh,
        ingestTrading212HistoryPayload,
        mergeTrading212HistoryBatch,
        getHistoryState: () => t212ActivityState,
        convertDividendAmountToAccountCurrency,
        buildProjectedDividendCalendar,
        ensureAccountFxMap,
        normalizeCurrencyCode
      };
    })()`,
    sandbox
  );
}

describe("Rentabilidad — conversión histórica de aportaciones", () => {
  it("no utiliza el tipo de cambio actual para un depósito extranjero", () => {
    const { convertTransactionAmountToAccountCurrency } = loadAppHelpers({ GBP: 1.25 });
    const [transaction] = mapTransactions([
      { reference: "foreign-deposit", type: "DEPOSIT", amount: 100, currency: "GBP", dateTime: "2024-01-01T00:00:00Z" }
    ], "EUR");
    assert.equal(convertTransactionAmountToAccountCurrency(transaction, "EUR"), null);
  });

  it("conserva el importe original cuando el movimiento ya está en la moneda de cuenta", () => {
    const { convertTransactionAmountToAccountCurrency } = loadAppHelpers({ GBP: 1.25 });
    const [transaction] = mapTransactions([
      { reference: "account-deposit", type: "DEPOSIT", amount: 100, currency: "EUR", dateTime: "2024-01-01T00:00:00Z" }
    ], "EUR");
    assert.equal(convertTransactionAmountToAccountCurrency(transaction, "EUR"), 100);
  });

  it("acepta una conversión explícita solo si está declarada en la moneda de cuenta", () => {
    const { convertTransactionAmountToAccountCurrency } = loadAppHelpers();
    assert.equal(convertTransactionAmountToAccountCurrency({
      originalAmount: 100, originalCurrency: "GBP", convertedAmount: 118, baseCurrency: "EUR"
    }, "EUR"), 118);
    assert.equal(convertTransactionAmountToAccountCurrency({
      originalAmount: 100, originalCurrency: "GBP", convertedAmount: 118, baseCurrency: "USD"
    }, "EUR"), null);
    assert.equal(convertTransactionAmountToAccountCurrency({
      originalAmount: 100, originalCurrency: "GBP", convertedAmount: "", baseCurrency: "EUR"
    }, "EUR"), null);
    assert.equal(convertTransactionAmountToAccountCurrency({
      originalAmount: 100, originalCurrency: "GBP", convertedAmount: true, baseCurrency: "EUR"
    }, "EUR"), null);
  });
});

describe("Historial — integridad de persistencia local", () => {
  it("no conserva la marca de completo si el límite local descarta dividendos", () => {
    const { buildHistoryProgressPayload } = loadAppHelpers();
    const payload = buildHistoryProgressPayload({
      orders: [],
      dividends: Array.from({ length: 1001 }, (_, i) => ({ id: `d${i}` })),
      transactions: [],
      cursors: { dividends: "cursor-final", transactions: null, orders: null },
      doneSections: { dividends: true, transactions: true, orders: true },
      updatedAt: 123
    });
    assert.equal(payload.dividends.length, 1000);
    assert.equal(payload.doneSections.dividends, false);
    assert.equal(payload.cursors.dividends, null);
    assert.equal(payload.doneSections.transactions, true);
  });

  it("restaura los indicadores de truncado desde las secciones pendientes", () => {
    const { getHistoryCompletionFlags } = loadAppHelpers();
    const flags = getHistoryCompletionFlags({ orders: true, dividends: false, transactions: true });
    assert.equal(flags.truncated, true);
    assert.equal(flags.transactionsTruncated, false);
    assert.equal(flags.truncatedSections.dividends, true);
    assert.equal(flags.truncatedSections.orders, false);
  });
  it("ingiere los indicadores de truncado por sección que devuelve el servidor", () => {
    const { ingestTrading212HistoryPayload, getHistoryState } = loadAppHelpers();
    ingestTrading212HistoryPayload({
      history: {
        orders: [{ id: "o1" }],
        dividends: [{ id: "d1" }],
        transactions: [{ id: "t1" }],
        truncatedSections: { orders: false, dividends: true, transactions: false },
        truncated: true
      }
    });
    const state = getHistoryState();
    assert.equal(state.doneSections.orders, true);
    assert.equal(state.doneSections.dividends, false);
    assert.equal(state.doneSections.transactions, true);
    assert.equal(state.transactionsTruncated, false);
    assert.equal(state.truncated, true);
  });

  it("actualiza la fecha más antigua durante la carga progresiva de cada sección", () => {
    const { mergeTrading212HistoryBatch, getHistoryState, buildHistoryProgressPayload } = loadAppHelpers();
    mergeTrading212HistoryBatch("orders", [
      { id: 1, createdAt: "2026-08-28T08:00:00Z" },
      { id: 2, createdAt: "2026-08-26T14:10:00Z" }
    ]);
    mergeTrading212HistoryBatch("dividends", [
      { id: "d1", paidOn: "2025-12-01T10:00:00Z" }
    ]);
    mergeTrading212HistoryBatch("transactions", [
      { id: "t1", dateTime: "2025-11-15T10:00:00Z" }
    ]);

    const state = getHistoryState();
    assert.equal(state.oldestRecordAt, "2025-11-15T10:00:00.000Z");
    const persisted = buildHistoryProgressPayload(state);
    assert.equal(persisted.oldestRecordAt, state.oldestRecordAt);
  });

  it("conserva las páginas válidas de un lote antes de un error posterior", () => {
    const { mergeTrading212HistoryBatch, getHistoryState } = loadAppHelpers();
    mergeTrading212HistoryBatch("transactions", [{ id: "tx-before-429" }]);
    assert.equal(getHistoryState().transactions.length, 1);
    assert.equal(getHistoryState().transactions[0].id, "tx-before-429");
  });

  it("no marca como completo un paquete de cartera que no ha solicitado historial", () => {
    const { ingestTrading212HistoryPayload, getHistoryState } = loadAppHelpers();
    ingestTrading212HistoryPayload({
      history: { orders: [], dividends: [], transactions: [], truncated: false }
    });
    const state = getHistoryState();
    assert.equal(state.doneSections.transactions, false);
    assert.equal(state.doneSections.dividends, false);
    assert.equal(state.doneSections.orders, false);
    assert.equal(state.updatedAt, 0);
  });

  it("una sincronización de cartera sin historial no borra avisos ni conversiones pendientes", () => {
    const { ingestTrading212HistoryPayload, getHistoryState } = loadAppHelpers();
    ingestTrading212HistoryPayload({
      history: {
        orders: [], dividends: [], transactions: [],
        truncatedSections: { orders: false, dividends: false, transactions: false },
        pendingConversionCount: 3,
        errors: ["fallo previo"]
      }
    });
    const state = getHistoryState();
    state.lastError = "Límite de peticiones T212 (HTTP 429)";
    const previousUpdatedAt = state.updatedAt;
    ingestTrading212HistoryPayload({
      history: { orders: [], dividends: [], transactions: [], truncated: false }
    });
    const after = getHistoryState();
    assert.equal(after.pendingConversionCount, 3);
    assert.equal(after.lastError, "Límite de peticiones T212 (HTTP 429)");
    assert.equal(after.updatedAt, previousUpdatedAt);
  });

  it("vuelve a solicitar el historial cuando vence la caché de treinta minutos", () => {
    const { isHistoryCacheFresh } = loadAppHelpers();
    const now = Date.parse("2026-12-23T14:00:00.000Z");
    assert.equal(isHistoryCacheFresh({ updatedAt: now - 29 * 60 * 1000 }, now), true);
    assert.equal(isHistoryCacheFresh({ updatedAt: now - 31 * 60 * 1000 }, now), false);
    assert.equal(isHistoryCacheFresh({ updatedAt: 0 }, now), false);
    assert.equal(isHistoryCacheFresh({ updatedAt: now + 1000 }, now), false);
  });

  it("el estado de órdenes o dividendos incompletos no bloquea el cálculo basado en transacciones", () => {
    const { isTransactionHistoryIncomplete } = loadAppHelpers();
    assert.equal(isTransactionHistoryIncomplete({
      doneSections: { transactions: true, dividends: false, orders: false }
    }), false);
    assert.equal(isTransactionHistoryIncomplete({
      doneSections: { transactions: false, dividends: true, orders: true }
    }), true);
    assert.equal(isTransactionHistoryIncomplete({
      doneSections: { transactions: true, dividends: true, orders: true }
    }, { unconvertedTxCount: 1 }), true);
  });

  it("mantiene completo un historial que cabe íntegro en el almacenamiento local", () => {
    const { buildHistoryProgressPayload } = loadAppHelpers();
    const payload = buildHistoryProgressPayload({
      orders: [{ id: "o1" }], dividends: [{ id: "d1" }], transactions: [{ id: "t1" }],
      cursors: { dividends: "d-cursor", transactions: "t-cursor", orders: null },
      doneSections: { dividends: true, transactions: true, orders: true }, updatedAt: 456
    });
    assert.equal(payload.doneSections.dividends, true);
    assert.equal(payload.cursors.dividends, "d-cursor");
    assert.equal(payload.updatedAt, 456);
  });
});

describe("Rentabilidad — valoración terminal de cuenta", () => {
  it("accepts a fresh complete zero valuation in the expected account currency", () => {
    const { getFreshCompleteAccountValuation } = loadAppHelpers();
    const now = Date.parse("2026-12-23T12:00:00.000Z");
    const result = getFreshCompleteAccountValuation({
      dataStatus: "complete",
      currency: "EUR",
      cash: { total: 0 }
    }, "2026-12-23T11:58:00.000Z", "EUR", { now, maxAgeMs: 300000 });

    assert.equal(result.total, 0);
    assert.equal(result.currency, "EUR");
    assert.equal(result.capturedAtMs, Date.parse("2026-12-23T11:58:00.000Z"));
  });

  it("rejects stale, future, partial, wrong-currency and malformed account valuations", () => {
    const { getFreshCompleteAccountValuation } = loadAppHelpers();
    const now = Date.parse("2026-12-23T12:00:00.000Z");
    const freshTime = "2026-12-23T11:59:00.000Z";
    const complete = { dataStatus: "complete", currency: "EUR", cash: { total: 100 } };
    const options = { now, maxAgeMs: 300000 };

    assert.equal(getFreshCompleteAccountValuation(complete, "2026-12-23T11:54:59.999Z", "EUR", options), null);
    assert.equal(getFreshCompleteAccountValuation(complete, "2026-12-23T12:00:00.001Z", "EUR", options), null);
    assert.equal(getFreshCompleteAccountValuation({ ...complete, dataStatus: "partial" }, freshTime, "EUR", options), null);
    assert.equal(getFreshCompleteAccountValuation(complete, freshTime, "USD", options), null);
    assert.equal(getFreshCompleteAccountValuation({ ...complete, currency: "EURO" }, freshTime, "EUR", options), null);
    assert.equal(getFreshCompleteAccountValuation({ ...complete, cash: { total: "" } }, freshTime, "EUR", options), null);
    assert.equal(getFreshCompleteAccountValuation({ ...complete, cash: { total: true } }, freshTime, "EUR", options), null);
    assert.equal(getFreshCompleteAccountValuation(complete, "not-a-date", "EUR", options), null);
  });
});

describe("Rentabilidad — total conocido y datos incompletos", () => {
  it("suma realizado, no realizado, dividendos e intereses comparables", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, { interestIncome: 0.37, incomeComponentsReconciled: true });
    assert.equal(result.value, 170.37);
    assert.equal(result.complete, true);
    assert.equal(result.reason, "");
  });

  it("conciliates identified performance components against account value less net invested capital", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, {
      interestIncome: 0.37,
      requireReferenceReconciliation: true,
      referenceTotalReturn: 170.37,
      reconciliationTolerance: 0.02
    });
    assert.equal(result.value, 170.37);
    assert.equal(result.reconciliation.referenceTotalReturn, 170.37);
    assert.equal(result.reconciliation.difference, 0);
    assert.equal(result.reconciliation.reconciled, true);
    assert.equal(result.complete, true);
    assert.equal(result.reason, "");
  });

  it("keeps the identified subtotal partial and reports the unexplained residual", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, {
      interestIncome: 0.37,
      requireReferenceReconciliation: true,
      referenceTotalReturn: 166.69,
      reconciliationTolerance: 0.02
    });
    assert.equal(result.value, 170.37);
    assert.equal(result.reconciliation.difference, -3.68);
    assert.equal(result.reconciliation.reconciled, false);
    assert.equal(result.complete, false);
    assert.match(result.reason, /diferencia pendiente de atribuir: -3\.68/i);
  });

  it("does not mark identified components complete when the independent account return is unavailable", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, {
      interestIncome: 0.37,
      requireReferenceReconciliation: true,
      referenceTotalReturn: null
    });
    assert.equal(result.value, 170.37);
    assert.equal(result.reconciliation.difference, null);
    assert.equal(result.reconciliation.reconciled, false);
    assert.equal(result.complete, false);
    assert.match(result.reason, /rentabilidad independiente de la cuenta/i);
  });

  it("does not let numerical reconciliation hide incomplete source classifications", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, {
      interestIncome: 0.37,
      taxAdjustmentDistributions: 1,
      requireReferenceReconciliation: true,
      referenceTotalReturn: 170.37
    });
    assert.equal(result.reconciliation.reconciled, true);
    assert.equal(result.complete, false);
    assert.match(result.reason, /ajuste\(s\) fiscal\(es\)/i);
  });

  it("mantiene parcial el total hasta conciliar dividendos e intereses frente al P&L de T212", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, { interestIncome: 0.37 });
    assert.equal(result.value, 170.37);
    assert.equal(result.complete, false);
    assert.match(result.reason, /pendiente de confirmar la conciliación anti-duplicidad/i);
  });

  it("mantiene parcial el total cuando hay devoluciones de capital fuera del agregado de ingresos", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 0, {
      returnOfCapitalDistributions: 1,
      incomeComponentsReconciled: true
    });
    assert.equal(result.value, 155);
    assert.equal(result.complete, false);
    assert.match(result.reason, /devolución.*capital.*pendiente.*conciliación/i);
  });

  it("marks the known performance subtotal partial when duplicate distribution IDs were omitted", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 10, {
      duplicateDividends: 1,
      incomeComponentsReconciled: true
    });
    assert.equal(result.value, 165);
    assert.equal(result.complete, false);
    assert.match(result.reason, /1 distribución.*duplicada.*ID de origen/i);
  });

  it("marca como parcial el total si hay dividendos sin convertir", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 10, { unconvertedDividends: 2 });
    assert.equal(result.value, 165);
    assert.equal(result.complete, false);
    assert.match(result.reason, /2 dividendo/);
  });

  it("marca como parcial el total cuando hay distribuciones fiscales o sin clasificar", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 10, { unclassifiedDividends: 2 });
    assert.equal(result.value, 165);
    assert.equal(result.complete, false);
    assert.match(result.reason, /2 distribución/);
  });
  it("marca como parcial el total si el historial de dividendos está truncado", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 10, { dividendsTruncated: true });
    assert.equal(result.value, 165);
    assert.equal(result.complete, false);
    assert.match(result.reason, /incompleto/);
  });

  it("marca como parcial los intereses sin convertir o con historial incompleto", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 15, {
      interestIncome: 0.37,
      unconvertedInterest: 2,
      transactionsTruncated: true
    });
    assert.equal(result.value, 170.37);
    assert.equal(result.complete, false);
    assert.match(result.reason, /sin convertir/);
    assert.match(result.reason, /historial de transacciones incompleto/);
  });

  it("no sustituye datos ausentes de Trading 212 por cero", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(null, 35, 10);
    assert.equal(result.value, null);
    assert.equal(result.complete, false);
    assert.match(result.reason, /Faltan datos/);

    const blankRealized = computeKnownPerformanceTotal("", 35, 10, { incomeComponentsReconciled: true });
    assert.equal(blankRealized.value, null);
    assert.equal(blankRealized.complete, false);

    const booleanUnrealized = computeKnownPerformanceTotal(120, true, 10, { incomeComponentsReconciled: true });
    assert.equal(booleanUnrealized.value, null);
    assert.equal(booleanUnrealized.complete, false);

    const blankDividends = computeKnownPerformanceTotal(120, 35, "", { incomeComponentsReconciled: true });
    assert.equal(blankDividends.value, null);
    assert.equal(blankDividends.complete, false);
  });

  it("T-04: reconcilia Result + costes de ejecución separados frente al cash_pnl sin restarlos dos veces de Result", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(-70.15, 0, 0, {
      interestIncome: 0,
      executionCosts: -1.35,
      requireReferenceReconciliation: true,
      referenceTotalReturn: -71.50,
      reconciliationTolerance: 0.02
    });
    assert.equal(result.value, -71.50);
    assert.equal(result.reconciliation.difference, 0);
    assert.equal(result.reconciliation.reconciled, true);
    assert.equal(result.complete, true);
    assert.equal(result.reason, "");

    const invalidCosts = computeKnownPerformanceTotal(-70.15, 0, 0, {
      executionCosts: "",
      incomeComponentsReconciled: true
    });
    assert.equal(invalidCosts.value, null);
    assert.equal(invalidCosts.complete, false);
    assert.match(invalidCosts.reason, /costes e impuestos de ejecución/i);

    const partialTaxes = computeKnownPerformanceTotal(-70.15, 0, 0, {
      executionCosts: -1.35,
      unconvertedExecutionTaxes: 1,
      requireReferenceReconciliation: true,
      referenceTotalReturn: -71.50
    });
    assert.equal(partialTaxes.reconciliation.reconciled, true);
    assert.equal(partialTaxes.complete, false);
    assert.match(partialTaxes.reason, /1 impuesto\(s\)\/comisión\(es\) de ejecución/i);
  });
});

describe("Rentabilidad — cálculo XIRR", () => {
  it("calcula una rentabilidad anualizada simple con fechas reales", () => {
    const { computeMoneyWeightedXirr } = loadAppHelpers();
    const result = computeMoneyWeightedXirr(
      [{ amount: -100, dateTime: "2025-01-01T00:00:00.000Z" }],
      110,
      "2026-01-01T00:00:00.000Z"
    );
    const expectedPct = (Math.pow(1.1, 365.25 / 365) - 1) * 100;
    assert.ok(Number.isFinite(result));
    assert.ok(Math.abs(result - expectedPct) < 0.01);
  });

  it("no devuelve una XIRR cuando los flujos no tienen una raíz en el intervalo admitido", () => {
    const { computeMoneyWeightedXirr } = loadAppHelpers();
    const result = computeMoneyWeightedXirr(
      [{ amount: 100, dateTime: "2025-01-01T00:00:00.000Z" }],
      110,
      "2026-01-01T00:00:00.000Z"
    );
    assert.equal(result, null);
  });

  it("no fuerza una única XIRR cuando el flujo presenta dos raíces dentro del intervalo", () => {
    const { computeMoneyWeightedXirr } = loadAppHelpers();
    const result = computeMoneyWeightedXirr(
      [
        { amount: -100, dateTime: "2025-01-01T00:00:00.000Z" },
        { amount: 230, dateTime: "2026-01-01T00:00:00.000Z" },
        { amount: -132, dateTime: "2027-01-01T00:00:00.000Z" }
      ],
      1,
      "2027-01-01T00:00:00.000Z"
    );
    assert.equal(result, null);
  });
  it("no devuelve una XIRR arbitraria cuando existen tres raíces posibles", () => {
    const { computeMoneyWeightedXirr } = loadAppHelpers();
    const result = computeMoneyWeightedXirr(
      [
        { amount: 1, dateTime: "2025-01-01T00:00:00.000Z" },
        { amount: -3.6, dateTime: "2026-01-01T06:00:00.000Z" },
        { amount: 4.31, dateTime: "2027-01-01T12:00:00.000Z" },
        { amount: -2.716, dateTime: "2028-01-01T18:00:00.000Z" }
      ],
      1,
      "2028-01-01T18:00:00.000Z"
    );
    assert.equal(result, null);
  });

});

describe("AetherTerm v1.11.0 — Revisión técnica final", () => {
  it("calcula el mismo account_id en snapshots y cron-snapshots y aísla cuentas distintas", () => {
    const idCron = deriveCanonicalAccountId({
      apiKey: "key_account_alpha_123",
      envMode: "live",
      serverSecret: "secret_server_xyz",
      fallbackApiKey: "key_account_alpha_123"
    });
    const idBrowser = deriveCanonicalAccountId({
      apiKey: "key_account_alpha_123",
      envMode: "live",
      serverSecret: "secret_server_xyz"
    });
    const idOtherAccount = deriveCanonicalAccountId({
      apiKey: "key_account_beta_999",
      envMode: "live",
      serverSecret: "secret_server_xyz"
    });

    assert.equal(idCron, idBrowser);
    assert.notEqual(idCron, idOtherAccount);
  });

  it("simula reinversión en horizontes de 1 a 70 años separando cartera y efectivo acumulado", () => {
    const { computeDividendCompoundSimulation } = loadAppHelpers();
    for (const yr of [1, 10, 20, 30, 40, 50, 60, 70]) {
      const res = computeDividendCompoundSimulation({
        initial: 10000,
        monthly: 100,
        yieldPct: 4,
        growthPct: 3,
        appreciationPct: 2,
        freq: 4,
        reinvestPct: 50,
        years: yr,
        taxPct: 19
      });
      assert.equal(res.yearlyRows.length, yr);
      assert.ok(Number.isFinite(res.finalCapitalReinv) && res.finalCapitalReinv > 0);
      assert.ok(Number.isFinite(res.finalCapitalNoReinv) && res.finalCapitalNoReinv > 0);
      assert.ok(Number.isFinite(res.cashAccumulated) && res.cashAccumulated > 0);
      assert.ok(res.finalCapitalReinv > res.finalCapitalNoReinv);
    }

    const monthlyQuarterly = computeDividendCompoundSimulation({
      initial: 0, monthly: 100, yieldPct: 0, growthPct: 0,
      appreciationPct: 12, freq: 4, reinvestPct: 0, years: 1, taxPct: 0
    });
    const monthlyPayout = computeDividendCompoundSimulation({
      initial: 0, monthly: 100, yieldPct: 0, growthPct: 0,
      appreciationPct: 12, freq: 12, reinvestPct: 0, years: 1, taxPct: 0
    });
    const monthlyRate = Math.pow(1.12, 1 / 12) - 1;
    const expectedMonthlyContributions = Array.from({ length: 12 }, (_, index) =>
      100 * Math.pow(1 + monthlyRate, 11 - index)
    ).reduce((sum, value) => sum + value, 0);
    assert.ok(Math.abs(monthlyQuarterly.finalCapitalNoReinv - expectedMonthlyContributions) < 0.02);
    assert.ok(Math.abs(monthlyPayout.finalCapitalNoReinv - expectedMonthlyContributions) < 0.02);
    assert.ok(Math.abs(monthlyQuarterly.finalCapitalNoReinv - monthlyPayout.finalCapitalNoReinv) < 0.01);

    const separateGrowthAndPrice = computeDividendCompoundSimulation({
      initial: 1000, monthly: 0, yieldPct: 10, growthPct: 0,
      appreciationPct: 10, freq: 1, reinvestPct: 0, years: 1, taxPct: 0
    });
    assert.equal(separateGrowthAndPrice.finalAnnualDividend, 100);
    assert.equal(separateGrowthAndPrice.finalCapitalNoReinv, 1100);
    assert.equal(separateGrowthAndPrice.cashAccumulated, 100);

    const dividendGrowthOnly = computeDividendCompoundSimulation({
      initial: 1000, monthly: 0, yieldPct: 10, growthPct: 5,
      appreciationPct: 0, freq: 1, reinvestPct: 0, years: 2, taxPct: 0
    });
    assert.equal(dividendGrowthOnly.yearlyRows[0].annualDivNet, 100);
    assert.equal(dividendGrowthOnly.yearlyRows[1].annualDivNet, 105);

    const fullReinv = computeDividendCompoundSimulation({
      initial: 5000,
      monthly: 0,
      yieldPct: 5,
      growthPct: 0,
      appreciationPct: 0,
      freq: 1,
      reinvestPct: 100,
      years: 10,
      taxPct: 0
    });
    assert.equal(fullReinv.cashAccumulated, 0);

    const halfReinv = computeDividendCompoundSimulation({
      initial: 1000, monthly: 0, yieldPct: 10, growthPct: 0,
      appreciationPct: 0, freq: 1, reinvestPct: 50, years: 2, taxPct: 0
    });
    assert.equal(halfReinv.yearlyRows[0].cashAccumulated, 50);
    assert.equal(halfReinv.cashAccumulated, 102.5);

    const noReinv = computeDividendCompoundSimulation({
      initial: 1000, monthly: 0, yieldPct: 10, growthPct: 0,
      appreciationPct: 0, freq: 1, reinvestPct: 0, years: 2, taxPct: 0
    });
    assert.equal(noReinv.cashAccumulated, 200);

    const cappedHorizon = computeDividendCompoundSimulation({
      initial: 1000, monthly: 0, yieldPct: 0, growthPct: 0,
      appreciationPct: 0, freq: 1, reinvestPct: 100, years: 100, taxPct: 0
    });
    assert.equal(cappedHorizon.yearlyRows.length, 70);
  });

  it("convierte dividendos a la divisa de cuenta sin mezclar tasas EUR y tasas de cuenta", () => {
    const { convertAmountToAccountCurrency } = loadAppHelpers({
      USD: 0.92,
      GBP: 1.18,
      GBX: 0.0118
    });

    assert.equal(convertAmountToAccountCurrency(25, "EUR", "EUR", 25), 25);
    assert.ok(Math.abs(convertAmountToAccountCurrency(10, "USD", "EUR", 9.2) - 9.2) < 1e-6);
    const gbpConv = convertAmountToAccountCurrency(2, "GBP", "EUR", 105);
    assert.ok(gbpConv < 5, `Esperado < 5 EUR, recibido ${gbpConv}`);
    const gbxConv = convertAmountToAccountCurrency(200, "GBX", "EUR", null);
    assert.ok(Math.abs(gbxConv - 2.36) < 1e-6);
    assert.equal(convertAmountToAccountCurrency(50, "USD", "USD", null), 50);

    // En una cuenta USD, los tipos guardados son unidades USD por unidad de divisa de origen.
    const usdAccount = loadAppHelpers({ EUR: 1.08, GBP: 1.27 });
    assert.ok(Math.abs(usdAccount.convertAmountToAccountCurrency(10, "GBP", "USD", null) - 12.7) < 1e-9);
    assert.ok(Math.abs(usdAccount.convertAmountToAccountCurrency(10, "EUR", "USD", null) - 10.8) < 1e-9);

    // Al cambiar de divisa base, no se reutilizan tasas de la cuenta anterior.
    const switchedAccount = loadAppHelpers({ EUR: 1.08, GBP: 1.27 });
    switchedAccount.ensureAccountFxMap("USD");
    assert.equal(switchedAccount.convertAmountToAccountCurrency(10, "GBP", "USD", null), null);

    const { convertDividendAmountToAccountCurrency, buildProjectedDividendCalendar } = loadAppHelpers({
      GBP: 1.18,
      GBX: 0.0118,
      USD: 0.92
    });
    // El API especifica que amount/currency ya están en la divisa primaria de la cuenta.
    // amountInEuro no contiene una tasa FX y nunca debe sustituir el importe de cuenta.
    assert.equal(
      convertDividendAmountToAccountCurrency({ netAmount: 2, currency: "GBP", amountInEuro: 105 }, "EUR"),
      null
    );
    assert.equal(
      convertDividendAmountToAccountCurrency({ netAmount: 2, currency: "GBP", amountInEuro: 2.36 }, "EUR"),
      null
    );
    assert.equal(
      convertDividendAmountToAccountCurrency({ netAmount: 10, currency: "USD", amountInEuro: 9.2 }, "EUR"),
      null
    );
    assert.equal(
      convertDividendAmountToAccountCurrency({ netAmount: 2.24, currency: "EUR", amountInEuro: -2.24 }, "EUR"),
      2.24
    );
    assert.equal(
      convertDividendAmountToAccountCurrency({
        netAmount: 2.24, grossAmount: 2.5, currency: "EUR", grossCurrency: "EUR", amountInEuro: -2.24
      }, "EUR", "GROSS"),
      2.5
    );

    const noLiveFx = loadAppHelpers().convertDividendAmountToAccountCurrency;
    assert.equal(noLiveFx({ netAmount: 2, currency: "GBP", amountInEuro: 2.36 }, "EUR"), null);
    assert.equal(noLiveFx({ netAmount: 2, currency: "GBP", amountInEuro: -2.36 }, "EUR"), null);
    assert.equal(noLiveFx({ netAmount: 2, currency: "GBP", amountInEuro: 105 }, "EUR"), null);
    assert.equal(noLiveFx({ netAmount: 2, currency: "GBP", amountInEuro: "" }, "EUR"), null);
    assert.equal(noLiveFx({ netAmount: 2, currency: "GBP", grossAmount: "" }, "EUR", "GROSS"), null);
    assert.equal(noLiveFx({ netAmount: 2, currency: "GBP", grossAmount: " " }, "EUR", "GROSS"), null);

    // Aunque exista amountInEuro, no se acepta un bruto cuya moneda difiere de la cuenta.
    const grossCrossCurrency = convertDividendAmountToAccountCurrency({
      netAmount: 12.5,
      grossAmount: 15.72,
      currency: "GBP",
      grossCurrency: "USD",
      tickerCurrency: "USD",
      amountInEuro: 14.7
    }, "EUR", "GROSS");
    assert.equal(grossCrossCurrency, null);
    assert.equal(
      convertDividendAmountToAccountCurrency({ netAmount: 5, currency: "EUR" }, "EUR", "GROSS"),
      null
    );

    // La previsión usa la divisa del bruto por acción (instrumento), no la divisa del abono neto.
    const paidOn = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    const projected = buildProjectedDividendCalendar([{
      short: "AAPL",
      ticker: "AAPL_US_EQ",
      paidOn,
      quantity: 65.5,
      grossAmountPerShare: 0.24,
      grossCurrency: "USD",
      tickerCurrency: "USD",
      currency: "GBP"
    }], [{ short: "AAPL", quantity: 10, currency: "USD" }], "EUR")
      .find((event) => event.origin === "historical_cadence");
    assert.ok(projected);
    assert.equal(projected.currency, "USD");
    assert.equal(projected.estimatedTotal, 2.4);
  });

  it("mapea el bruto de dividendos en la divisa del instrumento y no calcula retención entre divisas distintas", () => {
    const [crossCurrency] = mapDividends([{
      ticker: "AAPL_US_EQ",
      instrument: { currency: "USD" },
      amount: 12.5,
      amountInEuro: 14.7,
      currency: "GBP",
      tickerCurrency: "USD",
      grossAmountPerShare: 0.24,
      quantity: 65.5,
      paidOn: "2026-07-22T17:21:49.000+03:00"
    }], "EUR");

    assert.equal(crossCurrency.netAmount, 12.5);
    assert.equal(crossCurrency.amountInEuro, 14.7);
    assert.equal(crossCurrency.currency, "GBP");
    assert.equal(crossCurrency.tickerCurrency, "USD");
    assert.equal(crossCurrency.grossCurrency, "USD");
    assert.equal(crossCurrency.grossAmount, 15.72);
    assert.equal(crossCurrency.withholding, null);

    const [sameCurrency] = mapDividends([{
      ticker: "VOD_GB_EQ",
      amount: 2,
      currency: "GBP",
      tickerCurrency: "GBP",
      grossAmountPerShare: 0.05,
      quantity: 50
    }], "GBP");
    assert.equal(sameCurrency.grossCurrency, "GBP");
    assert.equal(sameCurrency.grossAmount, 2.5);
    assert.equal(sameCurrency.withholding, 0.5);
  });

  it("dibuja la simulación anual a partir de las mismas filas que alimentan la tabla", () => {
    const htmlSrc = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const stylesSrc = fs.readFileSync(new URL("./styles.css", import.meta.url), "utf8");

    assert.match(htmlSrc, /id="dcalc-projection-chart" role="img"/);
    assert.match(htmlSrc, /Evolución simulada por año/);
    assert.match(appSrc, /const rows = Array\.isArray\(sim\.yearlyRows\) \? sim\.yearlyRows : \[\]/);
    assert.match(appSrc, /pointsFor\('contributedCapital'\)/);
    assert.match(appSrc, /pointsFor\('capitalNoReinv'\)/);
    assert.match(appSrc, /pointsFor\('capitalReinv'\)/);
    assert.match(appSrc, /projectionChart\.setAttribute\(\s*'aria-label'/);
    assert.match(stylesSrc, /\.simulation-chart-line-reinvest/);
  });

  it("identifica el build v1.15.1, conserva las versiones previas y no expone APP_TOKEN", () => {
    const htmlSrc = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const readmeSrc = fs.readFileSync(new URL("./README.md", import.meta.url), "utf8");

    assert.ok(htmlSrc.includes("AetherTerm Global v1.15.1"));
    assert.ok(htmlSrc.includes("v1.14.0"));
    assert.ok(htmlSrc.includes("v1.13.0 · Atribución de rendimiento"));
    assert.ok(readmeSrc.includes("v1.15.1"));
    assert.ok(readmeSrc.includes("v1.15.0-rc1"));
    assert.ok(readmeSrc.includes("v1.14.0"));
    assert.ok(htmlSrc.includes(">Herramientas</span>"));
    assert.ok(!htmlSrc.includes("Cierre v1.12.0"));
    assert.ok(!htmlSrc.includes('id="app-token-input"'));
    assert.ok(!appSrc.includes("APP_TOKEN_STORAGE"));
    const newsSrc = fs.readFileSync(new URL("./news.js", import.meta.url), "utf8");
    assert.ok(!newsSrc.includes("getSavedAppTokenSafe"));
    assert.ok(!newsSrc.includes('headers["x-app-token"]'));
    assert.ok(newsSrc.includes('localStorage.removeItem("aetherterm_app_token_v1")'));
    assert.ok(readmeSrc.includes("v1.12.0"));
    assert.ok(readmeSrc.includes("v1.13.0"));
  });
});

describe("F01 — Carga progresiva del historial y Resultado total conocido", () => {
  it("fusiona lotes sucesivos sin duplicados y detecta finalización por cursor", () => {
    const code = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    const sandbox = {
      window: { appState: { activeSymbol: "OANDA:XAUUSD", activeDecimals: 2 } },
      console,
      Date,
      Math,
      Number,
      String,
      Array,
      Map,
      Set,
      Intl,
      JSON,
      parseFloat,
      isFinite,
      isNaN,
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} },
      navigator: {}
    };
    sandbox.window.addEventListener = () => {};
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox, { filename: "app.js" });
    const { mergeHistoryItemsUnique } = vm.runInContext("({ mergeHistoryItemsUnique })", sandbox);

    const p1 = [{ id: "tx1", dateTime: "2025-01-01T00:00:00Z", amount: 500 }];
    const p2 = [
      { id: "tx1", dateTime: "2025-01-01T00:00:00Z", amount: 500 },
      { id: "tx2", dateTime: "2025-02-01T00:00:00Z", amount: -100 }
    ];
    const res = mergeHistoryItemsUnique(p1, p2);
    assert.equal(res.merged.length, 2);
    assert.equal(res.dupes, 1);
  });
});

describe("Trading 212 — protección de la paginación autenticada", () => {
  it("no realiza ninguna petición autenticada cuando el cursor apunta fuera de T212", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("No debería realizarse ninguna petición externa.");
    };
    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/dividends",
        { Authorization: "Basic test-secret" },
        "https://attacker.example/collect",
        3
      );
      assert.equal(fetchCalls, 0);
      assert.equal(result.error, "Ruta de paginación de Trading 212 no válida");
      assert.equal(result.nextCursor, null);
      assert.equal(result.truncated, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("conserva el cursor y comunica Retry-After cuando Trading 212 devuelve HTTP 429", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 429,
      headers: { get: (name) => name.toLowerCase() === "retry-after" ? "30" : null }
    });
    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/transactions",
        { Authorization: "Basic test-secret" },
        null,
        3
      );
      assert.equal(result.done, false);
      assert.equal(result.statusCode, 429);
      assert.equal(result.retryable, true);
      assert.equal(result.retryAfterSeconds, 30);
      assert.equal(result.nextCursor, "/api/v0/equity/history/transactions?limit=50");
      assert.match(result.error, /HTTP 429/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("usa x-ratelimit-reset como respaldo cuando un 429 no incluye Retry-After", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 429,
      headers: {
        get: (name) => name.toLowerCase() === "x-ratelimit-reset"
          ? String(Math.ceil((Date.now() + 45_000) / 1000))
          : null
      }
    });
    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/orders",
        { Authorization: "Basic test-secret" },
        null,
        1
      );
      assert.equal(result.statusCode, 429);
      assert.equal(result.retryable, true);
      assert.ok(result.retryAfterSeconds >= 45 && result.retryAfterSeconds <= 46);
      assert.equal(result.nextCursor, "/api/v0/equity/history/orders?limit=50");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("devuelve las páginas ya obtenidas y el cursor fallido si aparece un 429 a mitad del lote", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async (url) => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: true,
          status: 200,
          headers: {
            get: (name) => {
              if (name.toLowerCase() === "x-ratelimit-remaining") return "5";
              if (name.toLowerCase() === "x-ratelimit-reset") return String(Math.ceil((Date.now() + 60_000) / 1000));
              return null;
            }
          },
          json: async () => ({
            items: [{ id: "tx-page-one" }],
            nextPagePath: "/api/v0/equity/history/transactions?cursor=next"
          })
        };
      }
      return {
        ok: false,
        status: 429,
        headers: { get: (name) => name.toLowerCase() === "retry-after" ? "20" : null }
      };
    };
    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/transactions",
        { Authorization: "Basic test-secret" },
        null,
        3
      );
      assert.equal(calls, 2);
      assert.equal(result.items.length, 1);
      assert.equal(result.items[0].id, "tx-page-one");
      assert.equal(result.nextCursor, "/api/v0/equity/history/transactions?cursor=next");
      assert.equal(result.done, false);
      assert.equal(result.statusCode, 429);
      assert.equal(result.retryAfterSeconds, 20);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("clasifica los errores permanentes de T212 como no reintentables", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 403,
      headers: { get: () => null }
    });
    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/orders",
        { Authorization: "Basic test-secret" },
        null,
        3
      );
      assert.equal(result.done, false);
      assert.equal(result.statusCode, 403);
      assert.equal(result.retryable, false);
      assert.equal(result.nextCursor, "/api/v0/equity/history/orders?limit=50");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("anula un cursor repetido para que la interfaz no quede atrapada reintentándolo", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name) => {
          if (name.toLowerCase() === "x-ratelimit-remaining") return "5";
          if (name.toLowerCase() === "x-ratelimit-reset") return String(Math.ceil((Date.now() + 60_000) / 1000));
          return null;
        }
      },
      json: async () => ({
        items: [{ id: "one-page" }],
        nextPagePath: "/api/v0/equity/history/orders?limit=50"
      })
    });
    try {
      const result = await fetchPaginatedBatch(
        "https://live.trading212.com",
        "/api/v0/equity/history/orders",
        { Authorization: "Basic test-secret" },
        null,
        3
      );
      assert.equal(result.done, false);
      assert.equal(result.retryable, false);
      assert.equal(result.nextCursor, null);
      assert.match(result.error, /Cursor repetido/);
      assert.equal(result.items.length, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rechaza cursores externos y solo permite rutas del API de T212", () => {
    const host = "https://live.trading212.com";
    assert.equal(
      resolveT212PageUrl(host, "/api/v0/equity/history/dividends?limit=50", "/api/v0/equity/history/dividends"),
      "https://live.trading212.com/api/v0/equity/history/dividends?limit=50"
    );
    assert.equal(
      resolveT212PageUrl(host, "https://live.trading212.com/api/v0/equity/history/dividends?cursor=abc", "/api/v0/equity/history/dividends"),
      "https://live.trading212.com/api/v0/equity/history/dividends?cursor=abc"
    );
    assert.equal(resolveT212PageUrl(host, "https://attacker.example/collect", "/api/v0/equity/history/dividends"), null);
    assert.equal(resolveT212PageUrl(host, "//attacker.example/api/v0/equity/history/dividends", "/api/v0/equity/history/dividends"), null);
    assert.equal(resolveT212PageUrl(host, "https://live.trading212.com.evil.example/api/v0/equity/history/dividends", "/api/v0/equity/history/dividends"), null);
    assert.equal(resolveT212PageUrl(host, "https://user:pass@live.trading212.com/api/v0/equity/history/dividends", "/api/v0/equity/history/dividends"), null);
    assert.equal(resolveT212PageUrl(host, "/api/v0/../account/summary", "/api/v0/equity/history/dividends"), null);
    assert.equal(resolveT212PageUrl(host, "javascript:alert(1)", "/api/v0/equity/history/dividends"), null);
    assert.equal(
      resolveT212PageUrl(host, "/api/v0/equity/account/summary", "/api/v0/equity/history/dividends"),
      null
    );
  });
});

describe("Trading 212 — conversión y divisa base del historial", () => {
  it("no presupone EUR cuando falta o es inválida la divisa base", () => {
    const [transactionWithoutCurrency] = mapTransactions([{
      type: "DEPOSIT", amount: 25, currency: "USD"
    }]);
    assert.equal(transactionWithoutCurrency.baseCurrency, null);
    assert.equal(transactionWithoutCurrency.convertedAmount, null);
    assert.equal(transactionWithoutCurrency.pendingConversion, true);

    const [dividendWithoutCurrency] = mapDividends([{
      ticker: "ABC", amount: 2, currency: "GBP", amountInEuro: 2.3
    }]);
    assert.equal(dividendWithoutCurrency.baseCurrency, null);
    assert.equal(dividendWithoutCurrency.convertedAmount, null);
    assert.equal(dividendWithoutCurrency.pendingConversion, true);

    const [invalidBaseCurrency] = mapTransactions([{
      type: "DEPOSIT", amount: 25, currency: "EUR"
    }], "EURO");
    assert.equal(invalidBaseCurrency.baseCurrency, null);
    assert.equal(invalidBaseCurrency.convertedAmount, null);
  });


  it("no etiqueta amountInEuro como USD y conserva los importes de la divisa base", () => {
    const usdDividend = mapDividends([{
      ticker: "ABC", amount: 2, currency: "GBP", amountInEuro: 2.3
    }], "USD")[0];
    assert.equal(usdDividend.baseCurrency, "USD");
    assert.equal(usdDividend.convertedAmount, null);
    assert.equal(usdDividend.pendingConversion, true);

    const usdNativeDividend = mapDividends([{
      ticker: "ABC", amount: 4, currency: "USD", amountInEuro: 3.68
    }], "USD")[0];
    assert.equal(usdNativeDividend.convertedAmount, 4);
    assert.equal(usdNativeDividend.fxRate, 1);

    const eurDividend = mapDividends([{
      ticker: "ABC", amount: 2, currency: "GBP", amountInEuro: 2.3
    }], "EUR")[0];
    assert.equal(eurDividend.convertedAmount, null,
      "La currency del endpoint identifica la divisa primaria de la cuenta; no se reasigna amountInEuro ante una discrepancia.");
    assert.equal(eurDividend.pendingConversion, true);

    const usdTransaction = mapTransactions([{
      type: "DIVIDEND", amount: 2, currency: "GBP", amountInEuro: 2.3
    }], "USD")[0];
    assert.equal(usdTransaction.baseCurrency, "USD");
    assert.equal(usdTransaction.convertedAmount, null);
    assert.equal(usdTransaction.pendingConversion, true);

    const usdNativeTransaction = mapTransactions([{
      type: "DEPOSIT", amount: 100, currency: "USD", amountInEuro: 92
    }], "USD")[0];
    assert.equal(usdNativeTransaction.convertedAmount, 100);
    assert.equal(usdNativeTransaction.fxSource, "account_base");
  });

  it("limita métodos y longitudes de entrada en proxies públicos", () => {
    const quoteSrc = fs.readFileSync(new URL("./api/quote.js", import.meta.url), "utf8");
    const resolveSrc = fs.readFileSync(new URL("./api/resolve.js", import.meta.url), "utf8");
    const newsSrc = fs.readFileSync(new URL("./api/news.js", import.meta.url), "utf8");
    for (const source of [quoteSrc, resolveSrc, newsSrc]) {
      assert.match(source, /req\.method !== "GET"/);
      assert.match(source, /status\(405\)/);
    }
    assert.match(quoteSrc, /symbol\.length > 80 \|\| explicitTicker\.length > 80/);
    assert.match(resolveSrc, /rawInput\.length > 100 \|\| nameHint\.length > 120/);
    assert.match(newsSrc, /rawQ\.length > 120 \|\| ticker\.length > 80/);
  });

  it("marca los snapshots privados como no cacheables y permite GET más exportación POST en T212", () => {
    const snapshotsSrc = fs.readFileSync(new URL("./api/snapshots.js", import.meta.url), "utf8");
    const t212Src = fs.readFileSync(new URL("./api/t212.js", import.meta.url), "utf8");
    assert.match(snapshotsSrc, /Cache-Control", "private, no-store, max-age=0"/);
    assert.match(snapshotsSrc, /Pragma", "no-cache"/);
    assert.match(t212Src, /if \(req\.method !== "GET" && req\.method !== "POST"\)[\s\S]*?status\(405\)/);
    assert.match(t212Src, /if \(req\.method === "POST"\)[\s\S]*?handleT212HistoryExport\(req, res, baseUrl, headers\)/);
  });

  it("acepta la divisa de cuenta en las llamadas de historial progresivo", () => {
    const apiSrc = fs.readFileSync(new URL("./api/t212.js", import.meta.url), "utf8");
    const appSrc = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
    assert.match(apiSrc, /req\.query\?\.currency/);
    assert.match(appSrc, /&currency=\$\{encodeURIComponent\(historyCurrency\)\}/);
  });
});

describe("Snapshots programados — integridad por tramo", () => {
  it("permite que un éxito reemplace un error previo, pero nunca que un error reemplace un éxito", () => {
    const cronSrc = fs.readFileSync(new URL("./api/cron-snapshots.js", import.meta.url), "utf8");
    assert.match(
      cronSrc,
      /ON CONFLICT \(account_id, bucket_at\) DO UPDATE SET[\s\S]*?WHERE portfolio_snapshots\.data_status <> 'complete'/
    );
    assert.match(
      cronSrc,
      /data_status, source, error_message[\s\S]*?ON CONFLICT \(account_id, bucket_at\) DO NOTHING/
    );
  });
});


describe("Snapshots programados — cadencia horaria y horario de Madrid", () => {
  it("interpreta correctamente la hora local de Madrid en invierno y verano", () => {
    const winter = getMadridParts(new Date("2026-01-05T07:00:00.000Z"));
    const summer = getMadridParts(new Date("2026-07-06T06:00:00.000Z"));
    assert.deepEqual(winter, { isWeekend: false, hr: 8, min: 0 });
    assert.deepEqual(summer, { isWeekend: false, hr: 8, min: 0 });
  });

  it("usa ce-vsscheduledat para fijar la ranura aunque la ejecución llegue con retraso", () => {
    const fallback = new Date("2026-01-10T07:14:00.000Z");
    const resolved = resolveScheduledAt({
      "ce-vsscheduledat": "2026-01-10T07:00:00.000Z"
    }, fallback);
    assert.equal(resolved.error, null);
    assert.equal(resolved.isScheduled, true);
    assert.equal(resolved.scheduledAt.toISOString(), "2026-01-10T07:00:00.000Z");
    assert.equal(shouldRunNow(resolved.scheduledAt, "", true).allowed, true);
    assert.equal(
      shouldRunNow(new Date("2026-01-10T07:15:00.000Z"), "", true).allowed,
      false
    );
    assert.equal(
      shouldRunNow(new Date("2026-01-10T07:15:00.000Z"), "", false).allowed,
      true
    );
  });

  it("rechaza un encabezado de hora programada que no sea una fecha válida", () => {
    const resolved = resolveScheduledAt({ "ce-vsscheduledat": "not-a-date" }, new Date());
    assert.equal(resolved.isScheduled, true);
    assert.equal(resolved.scheduledAt, null);
    assert.match(resolved.error, /fecha válida/);
  });

  it("respeta los límites de la ventana entre semana", () => {
    assert.equal(shouldRunNow(new Date("2026-01-05T06:45:00.000Z")).allowed, false); // 07:45 Madrid
    assert.equal(shouldRunNow(new Date("2026-01-05T07:00:00.000Z")).allowed, true);  // 08:00 Madrid
    assert.equal(shouldRunNow(new Date("2026-01-05T22:45:00.000Z")).allowed, true); // 23:45 Madrid
    assert.equal(shouldRunNow(new Date("2026-01-05T23:00:00.000Z")).allowed, false); // 00:00 Madrid
  });

  it("ejecuta solo en el primer cuarto de hora de cada tramo de dos horas en fin de semana", () => {
    assert.equal(shouldRunNow(new Date("2026-01-10T07:00:00.000Z")).allowed, true);  // 08:00
    assert.equal(shouldRunNow(new Date("2026-01-10T07:15:00.000Z")).allowed, true);  // 08:15, límite de jitter de 15 min
    assert.equal(shouldRunNow(new Date("2026-01-10T09:00:00.000Z")).allowed, true);  // 10:00
    assert.equal(shouldRunNow(new Date("2026-01-10T09:15:00.000Z")).allowed, true);  // 10:15, límite de jitter de 15 min
    assert.equal(shouldRunNow(new Date("2026-01-10T21:00:00.000Z")).allowed, true);  // 22:00
    assert.equal(shouldRunNow(new Date("2026-01-10T21:15:00.000Z")).allowed, true);  // 22:15, límite de jitter de 15 min
    assert.equal(shouldRunNow(new Date("2026-01-10T22:00:00.000Z")).allowed, false); // 23:00
  });

  it("aplica la cadencia intradía de 30 minutos sin duplicar ejecuciones", () => {
    const previous = process.env.SNAPSHOT_CADENCE_MODE;
    process.env.SNAPSHOT_CADENCE_MODE = "intraday_30m";
    try {
      assert.equal(shouldRunNow(new Date("2026-01-05T07:00:00.000Z")).allowed, true);  // 08:00
      assert.equal(shouldRunNow(new Date("2026-01-05T07:15:00.000Z")).allowed, false); // 08:15
      assert.equal(shouldRunNow(new Date("2026-01-05T07:30:00.000Z")).allowed, true);  // 08:30
      assert.equal(shouldRunNow(new Date("2026-01-05T07:45:00.000Z")).allowed, false); // 08:45
      assert.equal(shouldRunNow(new Date("2026-01-05T07:15:00.000Z"), "", true).allowed, false);
      assert.equal(shouldRunNow(new Date("2026-01-05T07:30:00.000Z"), "", true).allowed, true);
    } finally {
      if (previous === undefined) delete process.env.SNAPSHOT_CADENCE_MODE;
      else process.env.SNAPSHOT_CADENCE_MODE = previous;
    }
  });

  it("mantiene buckets distintos durante la repetición de la hora del cambio otoñal", () => {
    const before = computeBucketIso(new Date("2026-10-25T00:15:00.000Z"), "weekday_15m");
    const after = computeBucketIso(new Date("2026-10-25T01:15:00.000Z"), "weekday_15m");
    assert.notEqual(before, after);
  });


  it("alinea los tramos de dos horas a la hora local de Madrid en invierno y verano", () => {
    assert.equal(
      computeBucketIso(new Date("2026-01-10T07:07:00.000Z"), "weekend_2h"),
      "2026-01-10T07:00:00.000Z"
    );
    assert.equal(
      computeBucketIso(new Date("2026-07-11T06:07:00.000Z"), "weekend_2h"),
      "2026-07-11T06:00:00.000Z"
    );
  });

  it("distingue las dos horas locales repetidas durante el cambio otoñal", () => {
    const firstTwo = computeBucketIso(new Date("2026-10-25T00:15:00.000Z"), "weekend_2h");
    const secondTwo = computeBucketIso(new Date("2026-10-25T01:15:00.000Z"), "weekend_2h");
    assert.equal(firstTwo, "2026-10-25T00:00:00.000Z");
    assert.equal(secondTwo, "2026-10-25T01:00:00.000Z");
    assert.notEqual(firstTwo, secondTwo);
  });

  it("mantiene los mismos buckets de Madrid en capturas manuales y programadas", () => {
    const cases = [
      ["2026-01-10T07:07:00.000Z", "weekend_2h", "2026-01-10T07:00:00.000Z"],
      ["2026-07-11T06:07:00.000Z", "weekend_2h", "2026-07-11T06:00:00.000Z"],
      ["2026-10-25T00:15:00.000Z", "weekend_2h", "2026-10-25T00:00:00.000Z"],
      ["2026-10-25T01:15:00.000Z", "weekend_2h", "2026-10-25T01:00:00.000Z"],
      ["2026-01-05T07:07:00.000Z", "weekday_15m", "2026-01-05T07:00:00.000Z"]
    ];

    for (const [timestamp, cadence, expected] of cases) {
      const capturedAt = new Date(timestamp);
      const manualBucket = computeManualSnapshotBucketIso(capturedAt, cadence);
      const scheduledBucket = computeBucketIso(capturedAt, cadence);
      assert.equal(manualBucket, expected, `bucket manual incorrecto para ${timestamp}`);
      assert.equal(manualBucket, scheduledBucket, `la API manual y el cron divergen para ${timestamp}`);
    }
  });

  it("marca como parcial un resumen sin P&L, efectivo o inversión en lugar de fabricar ceros", () => {
    const partial = mapSummaryToSnapshot({
      totalValue: 1250,
      currency: "EUR",
      cash: { availableToTrade: 250 },
      investments: { currentValue: 1000 }
    });
    assert.equal(partial.totalValue, 1250);
    assert.equal(partial.cashBalance, 250);
    assert.equal(partial.investedValue, 1000);
    assert.equal(partial.unrealizedPnl, null);
    assert.equal(partial.dataStatus, "partial");
    assert.deepEqual(partial.missingFields, ["P&L no realizado"]);
  });

  it("no inventa la valoración total ni la divisa si faltan en la respuesta", () => {
    const missingTotal = mapSummaryToSnapshot({ currency: "EUR", cash: { availableToTrade: 100 }, investments: { currentValue: 200, unrealizedProfitLoss: 10 } });
    assert.equal(missingTotal.totalValue, null);
    const missingCurrency = mapSummaryToSnapshot({
      totalValue: 100,
      cash: { availableToTrade: 50 },
      investments: { currentValue: 50, unrealizedProfitLoss: 0 }
    });
    assert.equal(missingCurrency.currency, null);
    assert.equal(missingCurrency.dataStatus, "partial");
  });

  it("usa el siguiente campo válido cuando el campo preferido llega vacío", () => {
    const snapshot = mapSummaryToSnapshot({
      totalValue: "",
      currency: "EUR",
      cash: { total: 700, availableToTrade: "", free: 200, invested: 500, ppl: 0 },
      investments: { currentValue: "", unrealizedProfitLoss: "" }
    });
    assert.equal(snapshot.totalValue, 700);
    assert.equal(snapshot.cashBalance, 200);
    assert.equal(snapshot.investedValue, 500);
    assert.equal(snapshot.unrealizedPnl, 0);
    assert.equal(snapshot.dataStatus, "complete");
  });

  it("usa el total legacy positivo si el campo principal llega a cero", () => {
    const snapshot = mapSummaryToSnapshot({
      totalValue: 0,
      currency: "EUR",
      cash: { total: 700, availableToTrade: 200 },
      investments: { currentValue: 500, unrealizedProfitLoss: 0 }
    });
    assert.equal(snapshot.totalValue, 700);
    assert.equal(snapshot.dataStatus, "complete");
    assert.deepEqual(snapshot.missingFields, []);
  });

  it("acepta un resumen completo y calcula el total solo con componentes válidos", () => {
    const complete = mapSummaryToSnapshot({
      totalValue: 500,
      currency: "USD",
      cash: { availableToTrade: 100, invested: 400 },
      investments: { currentValue: 400, unrealizedProfitLoss: 12.5 }
    });
    assert.equal(complete.totalValue, 500);
    assert.equal(complete.unrealizedPnl, 12.5);
    assert.equal(complete.dataStatus, "complete");
    assert.deepEqual(complete.missingFields, []);
  });
});


describe("Rentabilidad — integridad de flujos externos", () => {
  it("incluye depósitos y retiradas exactos con fecha normalizada y signo de inversor", () => {
    const { buildInvestAccountCashFlows } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([
      { id: "deposit-1", type: "DEPOSIT", amount: 100, currency: "EUR", dateTime: "2026-01-02T10:00:00+01:00" },
      { id: "withdrawal-1", type: "WITHDRAW", amount: -25, currency: "EUR", dateTime: "2026-01-03T10:00:00Z" },
      { type: "INTEREST_ON_FREE_CASH", amount: 4, currency: "EUR", dateTime: "2026-01-04T10:00:00Z" },
      { type: "DEPOSIT_ADJUSTMENT", amount: 8, currency: "EUR", dateTime: "2026-01-05T10:00:00Z" }
    ], "EUR");

    assert.equal(result.depositsSum, 100);
    assert.equal(result.withdrawalsSum, 25);
    assert.equal(result.txMatchedCount, 2);
    assert.equal(result.unconvertedTxCount, 0);
    assert.equal(result.undatedExternalTxCount, 0);
    assert.equal(result.unreliableExternalTxCount, 0);
    assert.equal(result.cashFlowSeries[0].amount, -100);
    assert.equal(result.cashFlowSeries[1].amount, 25);
    assert.equal(result.cashFlowSeries[0].dateTime, "2026-01-02T09:00:00.000Z");
  });

  it("marks external deposits or withdrawals without valid dates as incomplete", () => {
    const { buildInvestAccountCashFlows, isTransactionHistoryIncomplete } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([
      { id: "deposit-no-date", type: "DEPOSIT", amount: 100, currency: "EUR" },
      { id: "withdraw-no-date", type: "WITHDRAW", amount: 25, currency: "EUR", dateTime: "not-a-date" }
    ], "EUR");

    assert.equal(result.txMatchedCount, 2);
    assert.equal(result.undatedExternalTxCount, 2);
    assert.equal(result.cashFlowSeries.length, 0);
    assert.equal(isTransactionHistoryIncomplete({ doneSections: { transactions: true } }, { undatedExternalTxCount: 2 }), true);
  });

  it("blocks legacy external-flow returns when a non-zero movement lacks a stable broker ID", () => {
    const { buildInvestAccountCashFlows, isTransactionHistoryIncomplete } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([
      { type: "DEPOSIT", amount: 100, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { reference: "withdrawal-1", type: "WITHDRAW", amount: 25, currency: "EUR", dateTime: "2026-01-03T10:00:00Z" },
      { type: "DEPOSIT", amount: 0, currency: "EUR", dateTime: "2026-01-04T10:00:00Z" }
    ], "EUR");

    assert.equal(result.txMatchedCount, 2);
    assert.equal(result.unreliableExternalTxCount, 1);
    assert.equal(result.cashFlowSeries.length, 2);
    assert.equal(isTransactionHistoryIncomplete({ doneSections: { transactions: true } }, { unreliableExternalTxCount: 1 }), true);
  });

  it("deduplicates external cash flows by stable broker ID and marks the history partial", () => {
    const { buildInvestAccountCashFlows, isTransactionHistoryIncomplete } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([
      { id: "deposit-duplicate", type: "DEPOSIT", amount: 100, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { id: "deposit-duplicate", type: "DEPOSIT", amount: 200, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { reference: "withdrawal-1", type: "WITHDRAW", amount: 20, currency: "EUR", dateTime: "2026-01-03T10:00:00Z" }
    ], "EUR");

    assert.equal(result.depositsSum, 100);
    assert.equal(result.withdrawalsSum, 20);
    assert.equal(result.txMatchedCount, 2);
    assert.equal(result.duplicateExternalTxCount, 1);
    assert.equal(result.cashFlowSeries.length, 2);
    assert.equal(isTransactionHistoryIncomplete({ doneSections: { transactions: true } }, { duplicateExternalTxCount: 1 }), true);
  });

  it("includes signed internal transfers in Invest cash flows without relabelling them as external deposits", () => {
    const { buildInvestAccountCashFlows, isTransactionHistoryIncomplete } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([
      { id: "transfer-in", type: "TRANSFER", amount: 60, currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { id: "transfer-out", type: "TRANSFER", amount: -40, currency: "EUR", dateTime: "2026-01-03T10:00:00Z" }
    ], "EUR");

    assert.equal(result.depositsSum, 0);
    assert.equal(result.withdrawalsSum, 0);
    assert.equal(result.transferMatchedCount, 2);
    assert.equal(result.transfersInSum, 60);
    assert.equal(result.transfersOutSum, 40);
    assert.equal(result.netInvestCapital, 20);
    assert.equal(result.cashFlowSeries[0].amount, -60);
    assert.equal(result.cashFlowSeries[1].amount, 40);
    assert.equal(result.cashFlowCount, 2);
    assert.equal(isTransactionHistoryIncomplete({ doneSections: { transactions: true } }), false);
  });

  it("blocks Invest capital returns when an internal transfer has no historical FX conversion", () => {
    const { buildInvestAccountCashFlows, isTransactionHistoryIncomplete } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([{
      id: "transfer-missing-fx",
      type: "TRANSFER",
      amount: 50,
      currency: "USD",
      convertedAmount: null,
      baseCurrency: "EUR",
      dateTime: "2026-01-02T10:00:00Z"
    }], "EUR");

    assert.equal(result.unconvertedTransferCount, 1);
    assert.equal(result.cashFlowSeries.length, 0);
    assert.equal(isTransactionHistoryIncomplete({ doneSections: { transactions: true } }, { unconvertedTransferCount: 1 }), true);
  });

  it("keeps missing amounts and foreign flows out of the account-currency cash-flow series", () => {
    const { buildInvestAccountCashFlows } = loadAppHelpers();
    const result = buildInvestAccountCashFlows([
      { id: "deposit-no-amount", type: "DEPOSIT", amount: " ", currency: "EUR", dateTime: "2026-01-02T10:00:00Z" },
      { id: "withdraw-no-fx", type: "WITHDRAW", amount: 50, currency: "USD", convertedAmount: null, baseCurrency: "EUR", dateTime: "2026-01-03T10:00:00Z" }
    ], "EUR");

    assert.equal(result.txMatchedCount, 2);
    assert.equal(result.unconvertedTxCount, 2);
    assert.equal(result.cashFlowSeries.length, 0);
  });
});

describe("Snapshots servidor — integridad de paginación", () => {

  it("only accepts an explicit exhausted-page signal from the snapshot API", () => {
    const { isSnapshotPaginationResponseComplete } = loadAppHelpers();
    assert.equal(isSnapshotPaginationResponseComplete({ snapshots: [], hasMore: false }), true);
    assert.equal(isSnapshotPaginationResponseComplete({ snapshots: [{ total: 1 }], hasMore: false }), true);
    assert.equal(isSnapshotPaginationResponseComplete({ snapshots: [{ total: 1 }], hasMore: true }), false);
    assert.equal(isSnapshotPaginationResponseComplete({ snapshots: [{ total: 1 }] }), false);
    assert.equal(isSnapshotPaginationResponseComplete({ hasMore: false }), false);
  });

  it("solo declara completa la serie paginada si no quedan páginas y la identidad es estable", () => {
    const { isServerSnapshotHistoryComplete } = loadAppHelpers();
    assert.equal(isServerSnapshotHistoryComplete({
      paginationComplete: true, period: "1Y", stableIdentityConfigured: true
    }, "1Y"), true);
    assert.equal(isServerSnapshotHistoryComplete({
      paginationComplete: false, period: "1Y", stableIdentityConfigured: true
    }, "1Y"), false);
    assert.equal(isServerSnapshotHistoryComplete({
      paginationComplete: true, period: "1Y", stableIdentityConfigured: false
    }, "1Y"), false);
    assert.equal(isServerSnapshotHistoryComplete({
      paginationComplete: true, period: "1M", stableIdentityConfigured: true
    }, "1Y"), false);
  });
});

describe("Rentabilidad — tipos de transacción incompletos", () => {
  it("blocks transaction history completeness only for unknown types and unresolved cash-flow data", () => {
    const { isTransactionHistoryIncomplete } = loadAppHelpers();
    const completeState = { doneSections: { transactions: true } };
    assert.equal(isTransactionHistoryIncomplete(completeState), false);
    assert.equal(isTransactionHistoryIncomplete(completeState, { unconvertedTxCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { undatedExternalTxCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { unclassifiedTransactionCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { unreliableExternalTxCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { duplicateExternalTxCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { unconvertedTransferCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { undatedTransferCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { unreliableTransferCount: 1 }), true);
    assert.equal(isTransactionHistoryIncomplete(completeState, { duplicateTransferCount: 1 }), true);
  });

  it("marks the known performance subtotal partial while broker fees remain unreconciled", () => {
    const { computeKnownPerformanceTotal } = loadAppHelpers();
    const result = computeKnownPerformanceTotal(120, 35, 10, { unreconciledFees: 2 });
    assert.equal(result.value, 165);
    assert.equal(result.complete, false);
    assert.match(result.reason, /2 registro\(s\) FEE sin atribución verificada/);
  });
});


describe("Histórico de cartera — cobertura y frecuencia real", () => {
  it("uses the requested lookback boundaries for all supported periods", () => {
    const { getSnapshotPeriodStartMs } = loadAppHelpers();
    const now = Date.parse("2026-12-23T14:30:00.000Z");
    const day = 24 * 60 * 60 * 1000;

    assert.equal(getSnapshotPeriodStartMs("3M", now), now - 90 * day);
    assert.equal(getSnapshotPeriodStartMs("1Y", now), now - 365 * day);
    assert.equal(getSnapshotPeriodStartMs("1D", now), now - day);
  });

  it("distinguishes a three-sample two-day chart from full three-month coverage", () => {
    const { summarizeSnapshotCoverage } = loadAppHelpers();
    const now = Date.parse("2026-12-23T14:30:00.000Z");
    const rows = [
      { _ms: Date.parse("2026-12-21T14:37:00.000Z"), _storageSource: "local" },
      { _ms: Date.parse("2026-12-22T23:32:00.000Z"), _storageSource: "local" },
      { _ms: Date.parse("2026-12-23T14:28:00.000Z"), _storageSource: "neon" }
    ];
    const result = summarizeSnapshotCoverage(rows, "3M", now);

    assert.equal(result.sampleCount, 3);
    assert.equal(result.neonCount, 1);
    assert.equal(result.localCount, 2);
    assert.equal(result.openingCoverageComplete, false);
    assert.ok(result.observedSpanMs < 2 * 24 * 60 * 60 * 1000);
    assert.ok(result.openingLagMs > 80 * 24 * 60 * 60 * 1000);
    assert.ok(result.medianIntervalMs > 20 * 60 * 60 * 1000);
  });

  it("marks the selected period coverage complete only when snapshots start near its opening", () => {
    const { summarizeSnapshotCoverage } = loadAppHelpers();
    const now = Date.parse("2026-12-23T14:30:00.000Z");
    const start = now - 90 * 24 * 60 * 60 * 1000;
    const rows = [
      { _ms: start + 30 * 60 * 1000, _storageSource: "neon" },
      { _ms: start + 24 * 60 * 60 * 1000, _storageSource: "neon" }
    ];

    const result = summarizeSnapshotCoverage(rows, "3M", now);
    assert.equal(result.openingCoverageComplete, true);
    assert.equal(result.neonCount, 2);
    assert.equal(result.localCount, 0);
  });
});


describe("Trading 212 — caché del historial", () => {
  it("conserva durante treinta minutos una descarga completa antes de volver a pedir todas las páginas", () => {
    const { isHistoryCacheFresh } = loadAppHelpers();
    const now = Date.parse("2026-12-23T14:00:00.000Z");

    assert.equal(isHistoryCacheFresh({ updatedAt: now - 29 * 60 * 1000 }, now), true);
    assert.equal(isHistoryCacheFresh({ updatedAt: now - 31 * 60 * 1000 }, now), false);
    assert.equal(isHistoryCacheFresh({ updatedAt: now + 1000 }, now), false);
  });
});
