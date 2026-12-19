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
    summarizeExecutedOrders,
    summarizeRealizedFillPnl
  });
})(typeof window !== "undefined" ? window : globalThis);
