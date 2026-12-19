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

  global.AetherTermPerformanceSummary = Object.freeze({
    readRealizedPnl,
    summarizeExecutedOrders
  });
})(typeof window !== "undefined" ? window : globalThis);
