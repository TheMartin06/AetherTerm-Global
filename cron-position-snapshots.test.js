import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDailyPositionSnapshotSlot } from "./lib/position-snapshots.js";

describe("Cron de posiciones — configuración", () => {
  it("usa el último tramo de la cadencia de 15 minutos", () => {
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-17T22:45:00.000Z"), "weekday_15m"), true);
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-17T22:30:00.000Z"), "weekday_15m"), false);
  });

  it("usa el último tramo de la cadencia de 30 minutos", () => {
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-17T22:30:00.000Z"), "intraday_30m"), true);
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-17T22:45:00.000Z"), "intraday_30m"), false);
  });
});
