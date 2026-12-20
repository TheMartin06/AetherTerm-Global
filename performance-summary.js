(function exposePerformanceSummary(global) {
  "use strict";

  function readRealizedPnl(cashSummary) {
    const raw = cashSummary && cashSummary.result;
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== "number" && typeof raw !== "string") return null;
    if (typeof raw === "string" && raw.trim() === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  function summarizeCashInterest(transactions, accountCurrency) {
    const baseCurrency = String(accountCurrency || "").trim().toUpperCase();
    const items = (Array.isArray(transactions) ? transactions : []).filter((item) =>
      String(item?.type || "").trim().toUpperCase() === "INTEREST_ON_FREE_CASH"
    );
    let baseTotal = 0;
    let baseCount = 0;
    let unconvertedCount = 0;
    let missingCount = 0;
    const foreignByCurrency = new Map();

    for (const item of items) {
      const amountValue = item?.originalAmount ?? item?.amount;
      if (amountValue === null || amountValue === undefined ||
          (typeof amountValue !== "number" && typeof amountValue !== "string") ||
          (typeof amountValue === "string" && amountValue.trim() === "") ||
          !Number.isFinite(Number(amountValue))) {
        missingCount += 1;
        continue;
      }

      const amount = Number(amountValue);
      const currency = String(item?.originalCurrency || item?.currency || "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) {
        missingCount += 1;
        continue;
      }

      const convertedValue = item?.convertedAmount;
      const convertedCurrency = String(item?.baseCurrency || "").trim().toUpperCase();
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
    const baseCurrency = String(accountCurrency || "").trim().toUpperCase();
    const fills = (Array.isArray(orders) ? orders : []).filter((order) => order?.hasFill === true);
    let value = 0;
    let validCount = 0;
    let missingCount = 0;
    let currencyMismatchCount = 0;

    for (const fill of fills) {
      const realized = fill?.realizedProfitLoss;
      if (realized === null || realized === undefined ||
          (typeof realized !== "number" && typeof realized !== "string") ||
          (typeof realized === "string" && realized.trim() === "") ||
          !Number.isFinite(Number(realized))) {
        missingCount += 1;
        continue;
      }

      const currency = String(fill?.realizedCurrency || "").trim().toUpperCase();
      if (!baseCurrency || !currency || currency !== baseCurrency) {
        currencyMismatchCount += 1;
        continue;
      }

      value += Number(realized);
      validCount += 1;
    }

    const complete = historyComplete === true &&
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
    summarizeCashInterest,
    summarizeExecutedOrders,
    summarizeRealizedFillPnl
  });
})(typeof window !== "undefined" ? window : globalThis);
