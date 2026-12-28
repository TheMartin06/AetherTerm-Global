(function attachTrading212ExportHelper(root) {
  "use strict";

  function parseUtcDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(value + "T00:00:00.000Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
    return date;
  }

  function splitDateRange(timeFrom, timeTo) {
    const start = parseUtcDate(timeFrom);
    const end = parseUtcDate(timeTo);
    if (!start || !end || start.getTime() > end.getTime()) return [];

    const ranges = [];
    let cursor = start;
    while (cursor.getTime() <= end.getTime()) {
      const yearEnd = new Date(Date.UTC(cursor.getUTCFullYear(), 11, 31));
      const segmentEnd = yearEnd.getTime() < end.getTime() ? yearEnd : end;
      const fromDate = cursor.toISOString().slice(0, 10);
      const toDate = segmentEnd.toISOString().slice(0, 10);
      ranges.push({
        dateFrom: fromDate,
        dateTo: toDate,
        timeFrom: fromDate + "T00:00:00.000Z",
        timeTo: toDate + "T23:59:59.000Z"
      });
      cursor = new Date(segmentEnd.getTime() + 24 * 60 * 60 * 1000);
    }
    return ranges;
  }

  root.AetherTermT212Export = Object.freeze({ splitDateRange });
})(window);
