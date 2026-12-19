import test from "node:test";
import assert from "node:assert/strict";
import { deduplicateHistoryRecords } from "../api/t212.js";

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
