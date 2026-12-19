import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDailyPositionSnapshotSlot } from "./lib/position-snapshots.js";
import { dailyPositionSnapshotSchemaReady, hasCompleteDailySnapshotAtOrAfter } from "./api/cron-snapshots.js";

describe("Cron de posiciones — protección de capturas existentes", () => {
  it("omite una captura completa si ya es igual o más reciente que el intento", () => {
    const existing = [{ data_status: "complete", captured_at: "2026-12-17T22:45:00.000Z" }];
    assert.equal(
      hasCompleteDailySnapshotAtOrAfter(existing, "2026-12-17T22:45:00.000Z"),
      true
    );
    assert.equal(
      hasCompleteDailySnapshotAtOrAfter(existing, "2026-12-17T22:30:00.000Z"),
      true
    );
  });

  it("permite actualizar una captura completa anterior con una fotografía más reciente", () => {
    const existing = [{ data_status: "complete", captured_at: "2026-12-17T22:30:00.000Z" }];
    assert.equal(
      hasCompleteDailySnapshotAtOrAfter(existing, "2026-12-17T22:45:00.000Z"),
      false
    );
  });

  it("no trata capturas parciales o fechas inválidas como completas recientes", () => {
    assert.equal(
      hasCompleteDailySnapshotAtOrAfter(
        [{ data_status: "partial", captured_at: "2026-12-17T23:00:00.000Z" }],
        "2026-12-17T22:45:00.000Z"
      ),
      false
    );
    assert.equal(
      hasCompleteDailySnapshotAtOrAfter(
        [{ data_status: "complete", captured_at: "fecha-invalid" }],
        "2026-12-17T22:45:00.000Z"
      ),
      false
    );
    assert.equal(hasCompleteDailySnapshotAtOrAfter([], "2026-12-17T22:45:00.000Z"), false);
  });
});

describe("Cron de posiciones — migración explícita", () => {
  it("reconoce el esquema solo cuando existen cabecera y detalle", async () => {
    let requestedSql = "";
    const ready = await dailyPositionSnapshotSchemaReady(async (_dbUrl, sql) => {
      requestedSql = sql;
      return [{ header_exists: true, items_exist: true }];
    }, "postgres://test");
    assert.equal(ready, true);
    assert.match(requestedSql, /to_regclass\('public\.portfolio_position_snapshots'\)/);
    assert.match(requestedSql, /to_regclass\('public\.portfolio_position_snapshot_items'\)/);
  });

  it("mantiene la captura detallada pendiente si falta cualquiera de las tablas", async () => {
    const missingHeader = await dailyPositionSnapshotSchemaReady(
      async () => [{ header_exists: false, items_exist: true }],
      "postgres://test"
    );
    const missingItems = await dailyPositionSnapshotSchemaReady(
      async () => [{ header_exists: true, items_exist: false }],
      "postgres://test"
    );
    assert.equal(missingHeader, false);
    assert.equal(missingItems, false);
  });
});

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
