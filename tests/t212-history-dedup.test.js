import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deduplicateHistoryRecords, mapDividends, mapOrdersHistory } from "../api/t212.js";

test("history deduplication uses the stable T212 record ID", () => {
  const first = { id: "tx-1", dateTime: "2026-01-01T10:00:00Z", ticker: "ABC", amount: 10 };
  const duplicateWithUpdatedFields = { id: "tx-1", dateTime: "2026-01-01T10:00:01Z", ticker: "ABC", amount: 10.01 };
  const distinct = { id: "tx-2", dateTime: "2026-01-01T10:00:00Z", ticker: "ABC", amount: 10 };

  const result = deduplicateHistoryRecords([first, duplicateWithUpdatedFields, distinct]);

  assert.deepEqual(result.deduped, [first, distinct]);
  assert.equal(result.duplicatesRemoved, 1);
});

test("history records without a stable ID are preserved rather than guessed duplicates", () => {
  const first = { dateTime: "2026-01-01T10:00:00Z", ticker: "ABC", amount: 10 };
  const second = { dateTime: "2026-01-01T10:00:00Z", ticker: "ABC", amount: 10 };

  const result = deduplicateHistoryRecords([first, second]);

  assert.deepEqual(result.deduped, [first, second]);
  assert.equal(result.duplicatesRemoved, 0);
});

test("distinct fills from one order are kept and repeated fill IDs are deduplicated", () => {
  const firstFill = {
    order: { id: 700, ticker: "ABC_US_EQ", side: "BUY" },
    fill: { id: 9001, filledAt: "2026-01-01T10:00:00Z", quantity: 1, price: 10 }
  };
  const duplicateFill = {
    order: { id: 700, ticker: "ABC_US_EQ", side: "BUY" },
    fill: { id: 9001, filledAt: "2026-01-01T10:00:00Z", quantity: 1, price: 10.01 }
  };
  const secondFill = {
    order: { id: 700, ticker: "ABC_US_EQ", side: "BUY" },
    fill: { id: 9002, filledAt: "2026-01-01T10:00:02Z", quantity: 2, price: 10.02 }
  };

  const result = deduplicateHistoryRecords([firstFill, duplicateFill, secondFill]);

  assert.deepEqual(result.deduped, [firstFill, secondFill]);
  assert.equal(result.duplicatesRemoved, 1);
});

test("mapped historical orders retain the fill ID and explicit BUY/SELL side", () => {
  const [buy, sell] = mapOrdersHistory([
    {
      order: { id: 700, ticker: "ABC_US_EQ", status: "FILLED", side: "BUY", quantity: 1 },
      fill: {
        id: 9001,
        type: "TRADE",
        filledAt: "2026-01-01T10:01:00Z",
        quantity: 1,
        price: 10,
        walletImpact: {
          netValue: 10,
          currency: "EUR",
          fxRate: 1.08,
          realisedProfitLoss: 0.07,
          taxes: [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-01T10:01:00Z" }]
        }
      }
    },
    {
      order: { id: 701, ticker: "ABC_US_EQ", status: "FILLED", side: "SELL", quantity: 1 },
      fill: { id: 9002, type: "TRADE", quantity: -1, price: 11, walletImpact: { netValue: 11, currency: "EUR" } }
    }
  ], "EUR");

  assert.equal(buy.id, 9001);
  assert.equal(buy.side, "BUY");
  assert.equal(buy.createdAt, "2026-01-01T10:01:00Z");
  assert.equal(buy.realizedProfitLoss, 0.07);
  assert.equal(buy.fillEventType, "TRADE");
  assert.equal(buy.sourceIdReliable, true);
  assert.equal(buy.fillFxRate, 1.08);
  assert.equal(buy.fillPriceCurrency, null);
  assert.deepEqual(buy.taxes, [{ name: "STAMP_DUTY", quantity: 0.02, currency: "EUR", chargedAt: "2026-01-01T10:01:00Z" }]);
  assert.equal(sell.id, 9002);
  assert.equal(sell.fillEventType, "TRADE");
  assert.equal(sell.side, "SELL");
});

test("legacy fills without fill.id keep distinct stable identities and are not collapsed", () => {
  const raw = [
    {
      order: { id: 700, ticker: "ABC_US_EQ", status: "FILLED", side: "BUY" },
      fill: { filledAt: "2026-01-01T10:00:00Z", quantity: 1, price: 10, walletImpact: { netValue: 10 } }
    },
    {
      order: { id: 700, ticker: "ABC_US_EQ", status: "FILLED", side: "BUY" },
      fill: { filledAt: "2026-01-01T10:00:02Z", quantity: 2, price: 10.02, walletImpact: { netValue: 20.04 } }
    }
  ];
  const mapped = mapOrdersHistory(raw, "EUR");

  assert.equal(mapped.length, 2);
  assert.notEqual(mapped[0].id, mapped[1].id);
  assert.equal(mapped[0].sourceIdReliable, false);
  assert.equal(mapped[1].sourceIdReliable, false);
  assert.equal(mapped[0].id, "order-fill:700|2026-01-01T10:00:00Z|ABC_US_EQ|1|10|10");
  assert.equal(mapped[1].id, "order-fill:700|2026-01-01T10:00:02Z|ABC_US_EQ|2|10.02|20.04");
});

test("preserves identical legacy fills when the broker omits a fill ID", () => {
  const rawFill = {
    order: { id: 700, ticker: "ABC_US_EQ", status: "FILLED", side: "BUY" },
    fill: {
      filledAt: "2026-01-01T10:00:00Z",
      quantity: 1,
      price: 10,
      walletImpact: { netValue: 10, currency: "EUR" }
    }
  };

  const result = deduplicateHistoryRecords([{ ...rawFill }, { ...rawFill }]);

  assert.equal(result.deduped.length, 2);
  assert.equal(result.duplicatesRemoved, 0);
});

test("client history merge preserves legacy fills without broker-supplied IDs", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(appSource, /if \(item\.sourceIdReliable === false\) return \`unreliable:\$\{idx\}\`/);
});

test("history pagination resumes the same cursor after a bounded 429 cooldown", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(appSource, /consecutiveRateLimitRetries < 2/);
  assert.match(appSource, /retryDelaySeconds \* 1000 \+ 500/);
  assert.match(appSource, /if \(data\?\.nextCursor\) t212ActivityState\.cursors\[secName\] = data\.nextCursor/);
});

test("history pagination stays below the documented per-minute request ceiling", () => {
  const apiSource = fs.readFileSync(new URL("../api/t212.js", import.meta.url), "utf8");
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(apiSource, /T212_HISTORY_BURST_PAGE_LIMIT = 6/);
  assert.match(apiSource, /HISTORY_REQUEST_MIN_INTERVAL_MS = 250/);
  assert.match(apiSource, /waitForHistoryRequestSlot\(host, path, headers\)/);
  assert.match(apiSource, /x-ratelimit-remaining/);
  assert.match(apiSource, /x-ratelimit-reset/);
  assert.match(apiSource, /if \(remaining <= 0\)/);
  assert.doesNotMatch(appSource, /T212_HISTORY_REQUEST_INTERVAL_MS/);
  assert.match(appSource, /fetchT212HistoryBatch\(secName, qUrl, headers\)/);
  assert.match(appSource, /if \(navigator\?\.locks\?\.request\) \{\s*return navigator\.locks\.request\(lockName, requestBatch\);/);
  assert.match(appSource, /await Promise\.all\(HISTORY_SECTION_ORDER\.map\(async \(secName\)/);
  assert.match(appSource, /reserveT212AccountSummarySlot\(\)/);
});

test("client history deduplication preserves records without IDs without referencing removed fields", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const start = appSource.indexOf("function buildClientHistoryRecordKey");
  assert.notEqual(start, -1, "client history key helper must exist");
  const end = appSource.indexOf("\n    }\n", start);
  assert.notEqual(end, -1, "client history key helper must be complete");
  const helper = appSource.slice(start, end);
  assert.match(helper, /return `idx:/);
  assert.doesNotMatch(helper, /\b(?:ts|tkr|amt)\b/);
});


test("mapped fills do not assume the account currency when wallet currency is absent or invalid", () => {
  const [missing] = mapOrdersHistory([{
    order: { id: 800, ticker: "ABC_US_EQ", status: "FILLED", side: "BUY" },
    fill: { id: 9003, quantity: 1, price: 10, walletImpact: { netValue: 10 } }
  }], "EUR");
  assert.equal(missing.currency, null);
  assert.equal(missing.realizedCurrency, null);

  const [invalid] = mapOrdersHistory([{
    order: { id: 801, ticker: "ABC_US_EQ", status: "FILLED", side: "BUY" },
    fill: { id: 9004, quantity: 1, price: 10, walletImpact: { netValue: 10, currency: "EURO" } }
  }], "EUR");
  assert.equal(invalid.currency, null);
  assert.equal(invalid.realizedCurrency, null);
});

test("order history UI does not label unknown fill currency as account currency or EUR", () => {
  const source = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(source, /const ccy = o\.currency \? escapeHtml\(o\.currency\) : 'divisa no disponible'/);
  assert.doesNotMatch(source, /o\.currency \|\| lastAccountCurrency \|\| 'EUR'/);
});

test("missing order fill values remain null and are not exported or rendered as zero", () => {
  const [partialFill, pendingOrder] = mapOrdersHistory([
    {
      order: { id: 810, ticker: "ABC_US_EQ", status: "PARTIALLY_FILLED", side: "BUY", quantity: 5 },
      fill: { id: 9010, walletImpact: { currency: "EUR" } }
    },
    {
      order: { id: 811, ticker: "ABC_US_EQ", status: "NEW", side: "BUY", quantity: 3, limitPrice: 12.5 }
    }
  ], "EUR");

  assert.equal(partialFill.hasFill, true);
  assert.equal(partialFill.quantity, null);
  assert.equal(partialFill.fillPrice, null);
  assert.equal(partialFill.fillCost, null);

  assert.equal(pendingOrder.hasFill, false);
  assert.equal(pendingOrder.quantity, 3);
  assert.equal(pendingOrder.fillPrice, 12.5);
  assert.equal(pendingOrder.fillCost, null);

  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(appSource, /cantidad no disponible/);
  assert.match(appSource, /o\.fillPrice !== null/);
  assert.match(appSource, /o\.fillCost !== null/);
  assert.match(appSource, /o\.quantity \?\? ''/);
});


test("does not substitute order creation time for a missing fill execution timestamp", () => {
  const [mapped] = mapOrdersHistory([{
    order: {
      id: 880,
      ticker: "ABC_US_EQ",
      status: "FILLED",
      side: "BUY",
      createdAt: "2026-01-16T08:00:00Z"
    },
    fill: {
      id: 9901,
      type: "TRADE",
      quantity: 1,
      price: 20,
      walletImpact: { netValue: 20, currency: "EUR" }
    }
  }], "EUR");

  assert.equal(mapped.fillEventType, "TRADE");
  assert.equal(mapped.fillOccurredAt, null);
  assert.equal(mapped.createdAt, "2026-01-16T08:00:00Z");
});


test("dividend mapper preserves explicit distribution type and never invents DIVIDEND", () => {
  const [missingType, returnOfCapital] = mapDividends([
    { id: "missing-type", ticker: "ABC", amount: 1, currency: "EUR", paidOn: "2026-01-01T10:00:00Z" },
    { id: "capital-return", ticker: "ABC", type: "RETURN_OF_CAPITAL_NON_US", amount: 2, currency: "EUR", paidOn: "2026-01-02T10:00:00Z" }
  ], "EUR");

  assert.equal(missingType.type, null);
  assert.equal(returnOfCapital.type, "RETURN_OF_CAPITAL_NON_US");
});


test("maps unit fill price to instrument currency and wallet impact to account currency", () => {
  const [mapped] = mapOrdersHistory([{
    order: {
      id: 920,
      ticker: "ABC_US_EQ",
      side: "BUY",
      status: "FILLED",
      currency: "EUR",
      instrument: { currency: "USD" }
    },
    fill: {
      id: 9920,
      type: "TRADE",
      quantity: 1,
      price: 25,
      filledAt: "2026-01-02T10:00:00Z",
      walletImpact: { netValue: -21.5, currency: "EUR" }
    }
  }], "EUR");

  assert.equal(mapped.fillPrice, 25);
  assert.equal(mapped.fillPriceCurrency, "USD");
  assert.equal(mapped.fillCost, -21.5);
  assert.equal(mapped.currency, "EUR");

  const [fallback] = mapOrdersHistory([{
    order: {
      id: 921,
      ticker: "XYZ_US_EQ",
      side: "BUY",
      status: "FILLED",
      currency: "GBP"
    },
    fill: {
      id: 9921,
      type: "TRADE",
      quantity: 1,
      price: 10,
      walletImpact: { netValue: -8, currency: "EUR" }
    }
  }], "EUR");

  assert.equal(fallback.fillPriceCurrency, "GBP");
  assert.equal(fallback.currency, "EUR");
});

test("does not guess the unit fill-price currency from wallet impact", () => {
  const [mapped] = mapOrdersHistory([{
    order: { id: 922, ticker: "UNKNOWN_EQ", side: "BUY", status: "FILLED" },
    fill: {
      id: 9922,
      type: "TRADE",
      quantity: 1,
      price: 10,
      walletImpact: { netValue: -10, currency: "EUR" }
    }
  }], "EUR");

  assert.equal(mapped.fillPriceCurrency, null);
  assert.equal(mapped.currency, "EUR");
});


test("uses T212 dividend amount in the primary account currency instead of overriding it with amountInEuro", () => {
  const [mapped] = mapDividends([{
    reference: "dividend-eur-sign-check",
    ticker: "ABC_US_EQ",
    type: "DIVIDEND",
    amount: 2.24,
    amountInEuro: -2.24,
    currency: "EUR",
    tickerCurrency: "USD",
    paidOn: "2026-12-22T10:00:00Z"
  }], "EUR");

  assert.equal(mapped.amount, 2.24);
  assert.equal(mapped.netAmount, 2.24);
  assert.equal(mapped.currency, "EUR");
  assert.equal(mapped.amountInEuro, -2.24, "raw EUR-side broker field stays available for inspection");
  assert.equal(mapped.convertedAmount, 2.24, "primary-currency amount is authoritative for an EUR account");
  assert.equal(mapped.baseCurrency, "EUR");
  assert.equal(mapped.fxRate, 1);
  assert.equal(mapped.pendingConversion, false);
});

test("keeps the broker EUR equivalent separate for a non-EUR primary account", () => {
  const [mapped] = mapDividends([{
    reference: "dividend-gbp-eur-check",
    ticker: "ABC_GB_EQ",
    type: "DIVIDEND",
    amount: 5.2,
    amountInEuro: 6.1,
    currency: "GBP",
    tickerCurrency: "GBP",
    paidOn: "2026-12-22T10:00:00Z"
  }], "GBP");

  assert.equal(mapped.amount, 5.2);
  assert.equal(mapped.currency, "GBP");
  assert.equal(mapped.amountInEuro, 6.1);
  assert.equal(mapped.convertedAmount, 5.2);
  assert.equal(mapped.baseCurrency, "GBP");
  assert.equal(mapped.fxRate, 1);
});


test("duplicate counter measures stable IDs repeated inside one sync, not the existing cache baseline", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.match(appSource, /function createHistorySyncIdentitySets\(\)/);
  assert.match(appSource, /function countHistorySyncDuplicates\(section, items\)/);
  assert.match(appSource, /item\.sourceIdReliable === false\) continue/);
  assert.match(appSource, /const duplicatesInSync = countHistorySyncDuplicates\(section, items\)/);
  assert.match(appSource, /const safeServerDuplicateCount = Number\(serverDuplicateCount\)/);
  assert.match(appSource, /data\?\.duplicatesRemoved/);
  assert.match(appSource, /historySyncSeenIds = createHistorySyncIdentitySets\(\)/);
  assert.match(appSource, /t212ActivityState\.duplicatesRemoved = 0/);
  assert.match(appSource, /Duplicados omitidos \(carga\):/);
  assert.doesNotMatch(appSource, /duplicatesRemoved = Number\(t212ActivityState\.duplicatesRemoved \|\| 0\) \+ merged\.dupes/);
  assert.doesNotMatch(appSource, /mOrders\.dupes \+ mDivs\.dupes \+ mTx\.dupes/);
});


test("invalidates cached dividends until the current mapper finishes a complete refetch", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const T212_DIVIDEND_MAPPING_STORAGE = 'aetherterm_t212_dividend_mapping_version'"));
  assert.ok(appSource.includes("const T212_DIVIDEND_MAPPING_PENDING_STORAGE = 'aetherterm_t212_dividend_mapping_pending_version'"));
  assert.ok(appSource.includes("const T212_DIVIDEND_MAPPING_VERSION = 4"));
  assert.ok(appSource.includes("localStorage.getItem(T212_DIVIDEND_MAPPING_STORAGE) || 0"));
  assert.ok(appSource.includes("t212ActivityState.dividendMappingRefreshPending"));
  assert.ok(appSource.includes("t212ActivityState[section] = []"));
  assert.ok(appSource.includes("sectionsToRefresh.push('dividends')"));
  assert.ok(appSource.includes("dividends: false"));
  assert.ok(appSource.includes("dividends: null"));
  assert.ok(appSource.includes("secName === 'dividends' && data.done === true"));
  assert.ok(appSource.includes("localStorage.setItem(pendingStorageKey, String(pendingVersion))"));
  assert.ok(appSource.includes("localStorage.removeItem(T212_DIVIDEND_MAPPING_PENDING_STORAGE)"));
  assert.ok(appSource.includes("localStorage.setItem(T212_DIVIDEND_MAPPING_STORAGE, String(T212_DIVIDEND_MAPPING_VERSION))"));
  assert.ok(appSource.includes("amount/currency are already in the account's primary currency."));
  assert.ok(appSource.includes("origCcy !== acc"));
  assert.ok(!appSource.includes("convertedDividendRaw"));

  const payloadStart = appSource.indexOf("function buildHistoryProgressPayload");
  const payloadEnd = appSource.indexOf("function saveHistoryProgressToStorage", payloadStart);
  const payloadSource = appSource.slice(payloadStart, payloadEnd);
  assert.doesNotMatch(payloadSource, /dividendMappingVersion/);
});


test("history cache retains the current account's observed history and does not silently cap below it", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const caps = { orders: 2000, dividends: 1000, transactions: 2500 };"));
  assert.match(appSource, /HISTORY_CLIENT_MAX_PAGES_PER_SECTION = 250/);
  assert.match(appSource, /fetchedPages < HISTORY_CLIENT_MAX_PAGES_PER_SECTION/);
  assert.match(appSource, /El cursor se conserva para reanudar la descarga/);
});

test("history integrity indicator distinguishes fully downloaded sections from financial reconciliation gaps", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const allHistorySectionsDownloaded = Boolean("));
  assert.ok(appSource.includes("statusLabel = allHistorySectionsDownloaded ? 'Conciliación pendiente' : 'Parcial'"));
  assert.ok(appSource.includes("Las tres secciones del historial están descargadas."));
});


test("capital and return cards do not label fully downloaded history as a pagination failure", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const allHistorySectionsDownloaded = Boolean("));
  assert.ok(appSource.includes("const transactionBadgeLabel = allHistorySectionsDownloaded ? 'Conciliación' : 'Parcial'"));
  assert.ok(appSource.includes("Descarga completa; conciliación pendiente:"));
});


test("invalidates cached transactions until the documented transaction mapper completes a full refetch", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const T212_TRANSACTION_MAPPING_STORAGE = 'aetherterm_t212_transaction_mapping_version'"));
  assert.ok(appSource.includes("const T212_TRANSACTION_MAPPING_PENDING_STORAGE = 'aetherterm_t212_transaction_mapping_pending_version'"));
  assert.ok(appSource.includes("const T212_TRANSACTION_MAPPING_VERSION = 1"));
  assert.ok(appSource.includes("localStorage.getItem(T212_TRANSACTION_MAPPING_STORAGE) || 0"));
  assert.ok(appSource.includes("t212ActivityState.transactionMappingRefreshPending"));
  assert.ok(appSource.includes("t212ActivityState[section] = []"));
  assert.ok(appSource.includes("sectionsToRefresh.push('transactions')"));
  assert.ok(appSource.includes("transactions: false"));
  assert.ok(appSource.includes("transactions: null"));
  assert.ok(appSource.includes("secName === 'transactions' && data.done === true"));
  assert.ok(appSource.includes("localStorage.setItem(pendingStorageKey, String(pendingVersion))"));
  assert.ok(appSource.includes("localStorage.removeItem(T212_TRANSACTION_MAPPING_PENDING_STORAGE)"));
  assert.ok(appSource.includes("localStorage.setItem(T212_TRANSACTION_MAPPING_STORAGE, String(T212_TRANSACTION_MAPPING_VERSION))"));

  const payloadStart = appSource.indexOf("function buildHistoryProgressPayload");
  const payloadEnd = appSource.indexOf("function saveHistoryProgressToStorage", payloadStart);
  const payloadSource = appSource.slice(payloadStart, payloadEnd);
  assert.doesNotMatch(payloadSource, /transactionMappingVersion/);
});


test("internal Trading 212 transfers participate in Invest capital flows but do not count as external deposits", () => {
  const appSource = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");

  assert.ok(appSource.includes("const isInternalTransfer = type === \"TRANSFER\""));
  assert.ok(appSource.includes("result.transfersInSum += absoluteAmount"));
  assert.ok(appSource.includes("result.transfersOutSum += absoluteAmount"));
  assert.ok(appSource.includes("result.netInvestCapital = result.depositsSum - result.withdrawalsSum +"));
  assert.ok(appSource.includes("transferencia(s) interna(s)"));
  assert.ok(appSource.includes('"unconvertedTransferCount"'));
  assert.ok(appSource.includes('"undatedTransferCount"'));
  assert.ok(appSource.includes('"unreliableTransferCount"'));
  assert.ok(appSource.includes('"duplicateTransferCount"'));
});
