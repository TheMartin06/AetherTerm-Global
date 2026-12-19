import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeSnapshotBucketIso } from "./lib/snapshot-time.js";
import {
  getMadridSnapshotDate,
  isDailyPositionSnapshotSlot,
  upsertDailyPositionSnapshot
} from "./lib/position-snapshots.js";

function samplePosition(overrides = {}) {
  return {
    t212Ticker: "AAPL_US_EQ",
    isin: "US0378331005",
    instrumentType: "STOCK",
    instrumentName: "Apple Inc.",
    quantity: 1.25,
    averagePricePaid: 150,
    currentPrice: 200,
    instrumentCurrency: "USD",
    walletCurrency: "EUR",
    positionValueAccount: 230,
    totalCostAccount: 172.5,
    unrealizedPnlAccount: 57.5,
    fxImpactAccount: 2,
    quantityAvailable: 1,
    quantityInPies: 0.25,
    ...overrides
  };
}

describe("Snapshots diarios de posiciones — calendario de Madrid", () => {
  it("usa la fecha local de Madrid, no la fecha UTC", () => {
    const utcLate = new Date("2026-12-17T23:30:00.000Z");
    assert.equal(getMadridSnapshotDate(utcLate), "2026-12-18");
  });

  it("captura a las 23:45 entre semana, usando la hora local de Madrid", () => {
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-17T22:45:00.000Z")), true);
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-17T22:30:00.000Z")), false);
  });

  it("respeta el último tramo de la cadencia intradía de 30 minutos", () => {
    assert.equal(
      isDailyPositionSnapshotSlot(new Date("2026-12-17T22:30:00.000Z"), "intraday_30m"),
      true
    );
    assert.equal(
      isDailyPositionSnapshotSlot(new Date("2026-12-17T22:45:00.000Z"), "intraday_30m"),
      false
    );
  });

  it("captura a las 22:00 durante el fin de semana", () => {
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-19T21:00:00.000Z")), true);
    assert.equal(isDailyPositionSnapshotSlot(new Date("2026-12-19T20:00:00.000Z")), false);
  });

  it("mantiene la última captura de día laborable en Madrid antes y después del cambio de hora", () => {
    const beforeSpringChange = new Date("2026-03-30T21:45:00.000Z");
    const afterAutumnChange = new Date("2026-10-26T22:45:00.000Z");

    assert.equal(getMadridSnapshotDate(beforeSpringChange), "2026-03-30");
    assert.equal(isDailyPositionSnapshotSlot(beforeSpringChange, "weekday_15m"), true);
    assert.equal(getMadridSnapshotDate(afterAutumnChange), "2026-10-26");
    assert.equal(isDailyPositionSnapshotSlot(afterAutumnChange, "weekday_15m"), true);
  });

  it("distingue las dos apariciones de las 02:30 al volver al horario de invierno", () => {
    const firstOccurrence = new Date("2026-10-25T00:30:00.000Z");
    const secondOccurrence = new Date("2026-10-25T01:30:00.000Z");

    assert.equal(getMadridSnapshotDate(firstOccurrence), "2026-10-25");
    assert.equal(getMadridSnapshotDate(secondOccurrence), "2026-10-25");
    assert.equal(computeSnapshotBucketIso(firstOccurrence, "weekday_15m"), "2026-10-25T00:30:00.000Z");
    assert.equal(computeSnapshotBucketIso(secondOccurrence, "weekday_15m"), "2026-10-25T01:30:00.000Z");
  });

  it("rechaza fechas inválidas sin generar una captura", () => {
    assert.equal(isDailyPositionSnapshotSlot("fecha-incorrecta"), false);
    assert.throws(() => getMadridSnapshotDate("fecha-incorrecta"), /no válida/);
  });
});

describe("Snapshots diarios de posiciones — persistencia atómica", () => {
  it("define una migración manual idempotente para cabecera, detalle e índice", () => {
    const migration = readFileSync(
      new URL("./migrations/001_portfolio_position_snapshots.sql", import.meta.url),
      "utf8"
    );
    assert.match(migration, /MANUAL MIGRATION ONLY/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS portfolio_position_snapshots/);
    assert.match(migration, /UNIQUE \(account_id, snapshot_date\)/);
    assert.match(migration, /CREATE TABLE IF NOT EXISTS portfolio_position_snapshot_items/);
    assert.match(migration, /REFERENCES portfolio_position_snapshots\(id\) ON DELETE CASCADE/);
    assert.match(migration, /UNIQUE \(snapshot_id, t212_ticker\)/);
    assert.match(migration, /CREATE INDEX IF NOT EXISTS idx_position_snapshots_account_date/);
    assert.match(migration, /COMMIT;/);
  });

  it("guarda cabecera e items en una sola sentencia SQL parametrizada", async () => {
    let captured = null;
    const query = async (_dbUrl, sql, params) => {
      captured = { sql, params };
      return [{ snapshot_id: 42, item_count: 1 }];
    };

    const result = await upsertDailyPositionSnapshot(query, "postgres://test", {
      accountId: "canonical-account-id",
      snapshotDate: "2026-12-17",
      capturedAt: "2026-12-17T22:45:00.000Z",
      baseCurrency: "EUR",
      reportedInvestedValue: 230,
      positionsValueSum: 230,
      positionCount: 1,
      dataStatus: "complete",
      reconciliationStatus: "matched",
      reconciliationDifference: 0,
      positions: [samplePosition()]
    });

    assert.equal(result.stored, true);
    assert.equal(result.snapshotId, 42);
    assert.equal(result.itemCount, 1);
    assert.match(captured.sql, /WITH upserted AS/);
    assert.match(captured.sql, /DELETE FROM portfolio_position_snapshot_items/);
    assert.match(captured.sql, /jsonb_to_recordset\(\$13::jsonb\)/);
    assert.match(captured.sql, /WHEN 'complete' THEN 3[\s\S]*WHEN 'partial' THEN 2[\s\S]*ELSE 1/);
    assert.match(captured.sql, /EXCLUDED\.captured_at >= portfolio_position_snapshots\.captured_at/);
    assert.match(captured.sql, /RETURNING id/);
    assert.equal(captured.params[0], "canonical-account-id");
    assert.equal(captured.params[6], 1);
    assert.deepEqual(JSON.parse(captured.params[12])[0], {
      t212_ticker: "AAPL_US_EQ",
      isin: "US0378331005",
      instrument_type: "STOCK",
      instrument_name: "Apple Inc.",
      quantity: 1.25,
      average_price_paid: 150,
      current_price: 200,
      instrument_currency: "USD",
      wallet_currency: "EUR",
      position_value_account: 230,
      total_cost_account: 172.5,
      unrealized_pnl_account: 57.5,
      fx_impact_account: 2,
      quantity_available_for_trading: 1,
      quantity_in_pies: 0.25
    });
  });

  it("preserva una captura de calidad superior cuando el conflicto no inserta filas", async () => {
    const query = async () => [];
    const result = await upsertDailyPositionSnapshot(query, "postgres://test", {
      accountId: "canonical-account-id",
      snapshotDate: "2026-12-17",
      capturedAt: "2026-12-17T22:45:00.000Z",
      dataStatus: "partial",
      reconciliationStatus: "not_comparable",
      positions: [samplePosition()]
    });
    assert.equal(result.stored, false);
    assert.equal(result.reason, "higher_quality_snapshot_exists");
  });

  it("no permite duplicar tickers dentro de la misma captura", async () => {
    let queryCount = 0;
    const query = async () => {
      queryCount += 1;
      return [];
    };
    await assert.rejects(
      upsertDailyPositionSnapshot(query, "postgres://test", {
        accountId: "canonical-account-id",
        snapshotDate: "2026-12-17",
        capturedAt: "2026-12-17T22:45:00.000Z",
        dataStatus: "complete",
        reconciliationStatus: "matched",
        positions: [samplePosition(), samplePosition()]
      }),
      /Ticker duplicado/
    );
    assert.equal(queryCount, 0);
  });

  it("no convierte cantidades ausentes en cero al preparar los parámetros", async () => {
    let captured = null;
    const query = async (_dbUrl, _sql, params) => {
      captured = params;
      return [{ snapshot_id: 1, item_count: 1 }];
    };
    await upsertDailyPositionSnapshot(query, "postgres://test", {
      accountId: "canonical-account-id",
      snapshotDate: "2026-12-17",
      capturedAt: "2026-12-17T22:45:00.000Z",
      dataStatus: "partial",
      reconciliationStatus: "not_comparable",
      positions: [samplePosition({ currentPrice: null })]
    });
    const row = JSON.parse(captured[12])[0];
    assert.equal(row.current_price, null);

    await upsertDailyPositionSnapshot(query, "postgres://test", {
      accountId: "canonical-account-id",
      snapshotDate: "2026-12-17",
      capturedAt: "2026-12-17T22:45:00.000Z",
      dataStatus: "partial",
      reconciliationStatus: "not_comparable",
      positions: [samplePosition({ currentPrice: "   " })]
    });
    const blankRow = JSON.parse(captured[12])[0];
    assert.equal(blankRow.current_price, null, "Una cadena en blanco no debe convertirse en cero.");
  });

  it("valida identidad, fecha y estado antes de consultar la base de datos", async () => {
    let queryCount = 0;
    const query = async () => {
      queryCount += 1;
      return [];
    };
    const base = {
      accountId: "canonical-account-id",
      snapshotDate: "2026-12-17",
      capturedAt: "2026-12-17T22:45:00.000Z",
      dataStatus: "partial",
      reconciliationStatus: "not_comparable",
      positions: []
    };

    await assert.rejects(
      upsertDailyPositionSnapshot(query, "postgres://test", { ...base, accountId: "" }),
      /accountId es obligatorio/
    );
    await assert.rejects(
      upsertDailyPositionSnapshot(query, "postgres://test", { ...base, snapshotDate: "2026-02-31" }),
      /fecha válida/
    );
    await assert.rejects(
      upsertDailyPositionSnapshot(query, "postgres://test", { ...base, dataStatus: "unknown" }),
      /dataStatus no válido/
    );
    assert.equal(queryCount, 0);
  });
});
