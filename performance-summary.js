(function exposePerformanceSummary(global) {
  "use strict";

  const KNOWN_NON_TRADE_FILL_TYPES = new Set([
    "STOCK_SPLIT",
    "STOCK_DISTRIBUTION",
    "FOP",
    "FOP_CORRECTION",
    "CUSTOM_STOCK_DISTRIBUTION",
    "EQUITY_RIGHTS",
    "SCRIP_STOCK_DIVIDENDS",
    "STOCK_DIVIDENDS",
    "STOCK_ACQUISITION",
    "CASH_AND_STOCK_ACQUISITION",
    "SPIN_OFF"
  ]);

  const NON_INCOME_DISTRIBUTION_TYPES = new Set([
    "RETURN_OF_CAPITAL_NON_US",
    "RETURN_OF_CAPITAL_NON_US_MANUFACTURED_PAYMENT",
    "RETURN_OF_CAPITAL",
    "RETURN_OF_CAPITAL_MANUFACTURED_PAYMENT",
    "DEMERGER",
    "DEMERGER_MANUFACTURED_PAYMENT",
    "INTERIM_LIQUIDATION",
    "INTERIM_LIQUIDATION_MANUFACTURED_PAYMENT"
  ]);

  const TAX_ADJUSTMENT_DISTRIBUTION_TYPES = new Set([
    "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES",
    "TAX_EVENT_1446F_FOR_PUBLICLY_TRADED_SECURITIES_MANUFACTURED_PAYMENT",
    "MULTIPLE_1042S_TAX_COMPONENTS",
    "MULTIPLE_1042S_TAX_COMPONENTS_MANUFACTURED_PAYMENT"
  ]);

  const KNOWN_INCOME_DISTRIBUTION_TYPES = new Set([
    "ORDINARY",
    "BONUS",
    "PROPERTY_INCOME",
    "INTEREST",
    "CAPITAL_GAINS_DISTRIBUTION_NON_US",
    "ORDINARY_MANUFACTURED_PAYMENT",
    "BONUS_MANUFACTURED_PAYMENT",
    "PROPERTY_INCOME_MANUFACTURED_PAYMENT",
    "INTEREST_MANUFACTURED_PAYMENT",
    "CAPITAL_GAINS_DISTRIBUTION_NON_US_MANUFACTURED_PAYMENT",
    "INTEREST_PAID_BY_US_OBLIGORS",
    "INTEREST_PAID_BY_FOREIGN_CORPORATIONS",
    "DIVIDENDS_PAID_BY_US_CORPORATIONS",
    "DIVIDENDS_PAID_BY_FOREIGN_CORPORATIONS",
    "CAPITAL_GAINS",
    "REAL_PROPERTY_INCOME_AND_NATURAL_RESOURCES_ROYALTIES",
    "OTHER_INCOME",
    "QUALIFIED_INVESTMENT_ENTITY",
    "TRUST_DISTRIBUTION",
    "PUBLICLY_TRADED_PARTNERSHIP_DISTRIBUTION",
    "CAPITAL_GAINS_DISTRIBUTION",
    "OTHER_DIVIDEND_EQUIVALENT",
    "PTP_UNCHARACTERISED_INCOME",
    "DIVIDEND",
    "SHORT_TERM_CAPITAL_GAINS",
    "LONG_TERM_CAPITAL_GAINS",
    "PROPERTY_INCOME_DISTRIBUTION",
    "TAX_EXEMPTED",
    "INTEREST_PAID_BY_US_OBLIGORS_MANUFACTURED_PAYMENT",
    "INTEREST_PAID_BY_FOREIGN_CORPORATIONS_MANUFACTURED_PAYMENT",
    "DIVIDENDS_PAID_BY_US_CORPORATIONS_MANUFACTURED_PAYMENT",
    "DIVIDENDS_PAID_BY_FOREIGN_CORPORATIONS_MANUFACTURED_PAYMENT",
    "CAPITAL_GAINS_MANUFACTURED_PAYMENT",
    "REAL_PROPERTY_INCOME_AND_NATURAL_RESOURCES_ROYALTIES_MANUFACTURED_PAYMENT",
    "OTHER_INCOME_MANUFACTURED_PAYMENT",
    "QUALIFIED_INVESTMENT_ENTITY_MANUFACTURED_PAYMENT",
    "TRUST_DISTRIBUTION_MANUFACTURED_PAYMENT",
    "PUBLICLY_TRADED_PARTNERSHIP_DISTRIBUTION_MANUFACTURED_PAYMENT",
    "CAPITAL_GAINS_DISTRIBUTION_MANUFACTURED_PAYMENT",
    "OTHER_DIVIDEND_EQUIVALENT_MANUFACTURED_PAYMENT",
    "PTP_UNCHARACTERISED_INCOME_MANUFACTURED_PAYMENT",
    "DIVIDEND_MANUFACTURED_PAYMENT",
    "SHORT_TERM_CAPITAL_GAINS_MANUFACTURED_PAYMENT",
    "LONG_TERM_CAPITAL_GAINS_MANUFACTURED_PAYMENT",
    "PROPERTY_INCOME_DISTRIBUTION_MANUFACTURED_PAYMENT",
    "TAX_EXEMPTED_MANUFACTURED_PAYMENT"
  ]);

  const KNOWN_TRANSACTION_TYPES = new Set([
    "DEPOSIT",
    "WITHDRAW",
    "FEE",
    "TRANSFER",
    "INTEREST_ON_FREE_CASH",
    "LENDING_INTEREST"
  ]);

  function classifyTransactionEvent(rawType) {
    const type = typeof rawType === "string" ? rawType.trim().toUpperCase() : "";
    if (type === "DEPOSIT") return "external_contribution";
    if (type === "WITHDRAW") return "external_withdrawal";
    if (type === "FEE") return "unreconciled_fee";
    if (type === "TRANSFER") return "internal_account_transfer";
    if (type === "INTEREST_ON_FREE_CASH") return "cash_interest";
    if (type === "LENDING_INTEREST") return "securities_lending_income";
    return "unclassified";
  }
  function classifyDividendEvent(rawType) {
    const type = typeof rawType === "string" ? rawType.trim().toUpperCase() : "";
    if (NON_INCOME_DISTRIBUTION_TYPES.has(type)) return "return_of_capital";
    if (TAX_ADJUSTMENT_DISTRIBUTION_TYPES.has(type)) return "tax_adjustment";
    if (KNOWN_INCOME_DISTRIBUTION_TYPES.has(type)) return "income";
    return "unclassified";
  }
  function firstFiniteNumber(...values) {
    for (const value of values) {
      if (value === null || value === undefined ||
          (typeof value !== "number" && typeof value !== "string") ||
          (typeof value === "string" && value.trim() === "")) continue;
      const number = Number(value);
      if (Number.isFinite(number)) return number;
    }
    return null;
  }

  function firstCurrencyCode(...values) {
    for (const value of values) {
      const currency = String(value || "").trim().toUpperCase();
      if (/^[A-Z]{3}$/.test(currency)) return currency;
    }
    return null;
  }

  function readRealizedPnl(cashSummary) {
    const raw = cashSummary && cashSummary.result;
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== "number" && typeof raw !== "string") return null;
    if (typeof raw === "string" && raw.trim() === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  function deduplicateStableSourceRecords(records) {
    const seen = new Set();
    const items = [];
    let duplicateCount = 0;
    let unreliableIdentityCount = 0;

    for (const item of records) {
      const identity = [item?.id, item?.reference].find((value) =>
        value !== null && value !== undefined && String(value).trim() !== ""
      );
      if (identity === undefined) {
        unreliableIdentityCount += 1;
        items.push(item);
        continue;
      }

      const key = String(identity).trim();
      if (seen.has(key)) {
        duplicateCount += 1;
        continue;
      }
      seen.add(key);
      items.push(item);
    }

    return { items, duplicateCount, unreliableIdentityCount };
  }

  function summarizeCashInterest(transactions, accountCurrency, options = {}) {
    const baseCurrency = firstCurrencyCode(accountCurrency);
    const rawItems = (Array.isArray(transactions) ? transactions : []).filter((item) =>
      String(item?.type || "").trim().toUpperCase() === "INTEREST_ON_FREE_CASH"
    );
    const deduplicated = options.deduplicate === false
      ? {
          items: rawItems,
          duplicateCount: 0,
          unreliableIdentityCount: rawItems.filter((item) =>
            ![item?.id, item?.reference].some((value) =>
              value !== null && value !== undefined && String(value).trim() !== ""
            )
          ).length
        }
      : deduplicateStableSourceRecords(rawItems);
    const items = deduplicated.items;
    let baseTotal = 0;
    let baseCount = 0;
    let unconvertedCount = 0;
    let missingCount = 0;
    const foreignByCurrency = new Map();

    for (const item of items) {
      const amount = firstFiniteNumber(item?.originalAmount, item?.amount);
      if (amount === null) {
        missingCount += 1;
        continue;
      }

      const currency = firstCurrencyCode(item?.originalCurrency, item?.currency);
      if (!currency) {
        missingCount += 1;
        continue;
      }

      const convertedValue = item?.convertedAmount;
      const convertedCurrency = firstCurrencyCode(item?.baseCurrency);
      const converted = convertedValue !== null && convertedValue !== undefined &&
        (typeof convertedValue === "number" || typeof convertedValue === "string") &&
        !(typeof convertedValue === "string" && convertedValue.trim() === "") &&
        Number.isFinite(Number(convertedValue)) &&
        baseCurrency && convertedCurrency === baseCurrency
          ? Number(convertedValue)
          : (currency === baseCurrency ? amount : null);

      if (converted !== null) {
        baseTotal += converted;
        baseCount += 1;
      } else {
        unconvertedCount += 1;
        foreignByCurrency.set(currency, (foreignByCurrency.get(currency) || 0) + amount);
      }
    }

    return {
      count: items.length,
      sourceCount: rawItems.length,
      duplicateCount: deduplicated.duplicateCount,
      unreliableIdentityCount: deduplicated.unreliableIdentityCount,
      baseCurrency,
      baseTotal: baseCount ? Number(baseTotal.toFixed(2)) : null,
      baseCount,
      unconvertedCount,
      missingCount,
      foreignByCurrency: Array.from(foreignByCurrency.entries())
        .map(([currency, amount]) => ({ currency, amount: Number(amount.toFixed(2)) }))
        .sort((a, b) => a.currency.localeCompare(b.currency))
    };
  }

  function summarizeInterestIncome(transactions, accountCurrency) {
    const items = Array.isArray(transactions) ? transactions : [];
    const allInterestItems = items.filter((item) => {
      const type = String(item?.type || "").trim().toUpperCase();
      return type === "INTEREST_ON_FREE_CASH" || type === "LENDING_INTEREST";
    });
    const deduplicated = deduplicateStableSourceRecords(allInterestItems);
    const cashItems = deduplicated.items.filter((item) =>
      String(item?.type || "").trim().toUpperCase() === "INTEREST_ON_FREE_CASH"
    );
    const lendingItems = deduplicated.items.filter((item) =>
      String(item?.type || "").trim().toUpperCase() === "LENDING_INTEREST"
    );
    const cash = summarizeCashInterest(cashItems, accountCurrency, { deduplicate: false });
    const lending = summarizeCashInterest(
      lendingItems.map((item) => ({ ...item, type: "INTEREST_ON_FREE_CASH" })),
      accountCurrency,
      { deduplicate: false }
    );
    const baseCount = cash.baseCount + lending.baseCount;
    const foreignByCurrency = new Map();
    for (const item of [...cash.foreignByCurrency, ...lending.foreignByCurrency]) {
      foreignByCurrency.set(item.currency, (foreignByCurrency.get(item.currency) || 0) + item.amount);
    }
    return {
      count: cash.count + lending.count,
      duplicateCount: deduplicated.duplicateCount,
      unreliableIdentityCount: deduplicated.unreliableIdentityCount,
      baseCurrency: cash.baseCurrency || lending.baseCurrency,
      baseTotal: baseCount ? Number(((cash.baseTotal || 0) + (lending.baseTotal || 0)).toFixed(2)) : null,
      baseCount,
      unconvertedCount: cash.unconvertedCount + lending.unconvertedCount,
      missingCount: cash.missingCount + lending.missingCount,
      cashBaseTotal: cash.baseCount ? cash.baseTotal : null,
      lendingBaseTotal: lending.baseCount ? lending.baseTotal : null,
      cashCount: cashItems.length,
      lendingCount: lendingItems.length,
      foreignByCurrency: Array.from(foreignByCurrency.entries())
        .map(([currency, amount]) => ({ currency, amount: Number(amount.toFixed(2)) }))
        .sort((a, b) => a.currency.localeCompare(b.currency))
    };
  }

  function summarizeExecutedOrders(orders, historyComplete) {
    const items = Array.isArray(orders) ? orders : [];
    const count = items.reduce((total, order) => {
      const status = String(order?.status || "").trim().toUpperCase();
      return total + (status === "FILLED" ? 1 : 0);
    }, 0);

    let label;
    if (historyComplete === true) {
      label = count === 1 ? "1 orden ejecutada" : `${count} órdenes ejecutadas`;
    } else if (count > 0) {
      label = `${count} órdenes FILLED cargadas · historial parcial`;
    } else {
      label = "Conteo pendiente · historial de órdenes parcial";
    }

    return { count, complete: historyComplete === true, label };
  }

  function summarizeRealizedFillPnl(orders, accountCurrency, historyComplete, summaryRealizedPnl = null) {
    const rawBaseCurrency = String(accountCurrency || "").trim().toUpperCase();
    const baseCurrency = /^[A-Z]{3}$/.test(rawBaseCurrency) ? rawBaseCurrency : null;
    const fills = (Array.isArray(orders) ? orders : []).filter((order) => order?.hasFill === true);
    const fillType = (fill) => typeof fill?.fillEventType === "string"
      ? fill.fillEventType.trim().toUpperCase()
      : "";
    const tradeFills = fills.filter((fill) => fillType(fill) === "TRADE");
    const nonTradeCount = fills.filter((fill) => KNOWN_NON_TRADE_FILL_TYPES.has(fillType(fill))).length;
    const unclassifiedFillCount = fills.length - tradeFills.length - nonTradeCount;
    let value = 0;
    let validCount = 0;
    let missingCount = 0;
    let currencyMismatchCount = 0;

    for (const fill of tradeFills) {
      const rawRealized = fill?.realizedProfitLoss;
      const side = String(fill?.side || "").trim().toUpperCase();
      // An opening BUY in an Invest account cannot realise a gain or loss.
      // Some API payloads omit this zero-valued field; a SELL without P&L
      // remains unresolved and is never silently treated as zero.
      const missingRealized = rawRealized === null || rawRealized === undefined ||
        (typeof rawRealized !== "number" && typeof rawRealized !== "string") ||
        (typeof rawRealized === "string" && rawRealized.trim() === "") ||
        !Number.isFinite(Number(rawRealized));
      if (missingRealized && side !== "BUY") {
        missingCount += 1;
        continue;
      }

      const currency = String(fill?.realizedCurrency || fill?.currency || "").trim().toUpperCase();
      if (!baseCurrency || !currency || currency !== baseCurrency) {
        currencyMismatchCount += 1;
        continue;
      }

      value += missingRealized ? 0 : Number(rawRealized);
      validCount += 1;
    }

    const complete = historyComplete === true &&
      unclassifiedFillCount === 0 &&
      missingCount === 0 &&
      currencyMismatchCount === 0;
    const finalValue = complete ? Number(value.toFixed(2)) : (validCount ? Number(value.toFixed(2)) : null);
    const summaryValue = summaryRealizedPnl === null || summaryRealizedPnl === undefined ||
      (typeof summaryRealizedPnl !== "number" && typeof summaryRealizedPnl !== "string") ||
      (typeof summaryRealizedPnl === "string" && summaryRealizedPnl.trim() === "") ||
      !Number.isFinite(Number(summaryRealizedPnl))
      ? null
      : Number(summaryRealizedPnl);
    const difference = complete && summaryValue !== null
      ? Number((finalValue - summaryValue).toFixed(2))
      : null;

    return {
      value: finalValue,
      count: fills.length,
      tradeCount: tradeFills.length,
      nonTradeCount,
      unclassifiedFillCount,
      validCount,
      missingCount,
      currencyMismatchCount,
      complete,
      difference,
      reconciles: difference !== null && Math.abs(difference) <= 0.01
    };
  }
  global.AetherTermPerformanceSummary = Object.freeze({
    readRealizedPnl,
    classifyDividendEvent,
    classifyTransactionEvent,
    summarizeCashInterest,
    summarizeInterestIncome,
    summarizeExecutedOrders,
    summarizeRealizedFillPnl
  });
})(typeof window !== "undefined" ? window : globalThis);
