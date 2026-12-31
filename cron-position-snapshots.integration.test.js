import { describe, it } from "node:test";
import assert from "node:assert/strict";
import cronHandler, { mapSummaryToSnapshot } from "./api/cron-snapshots.js";

const CRON_SECRET = "test-cron-secret-value-long-enough";

async function withEnv(callback) {
  const keys = ["CRON_SECRET", "DATABASE_URL", "T212_API_KEY", "T212_API_SECRET", "T212_ENV", "SNAPSHOTS_ACCOUNT_ID", "SNAPSHOTS_ACCOUNT_SALT", "SNAPSHOT_CADENCE_MODE"];
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    CRON_SECRET,
    DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
    T212_API_KEY: "unit-test-key",
    T212_API_SECRET: "unit-test-secret",
    T212_ENV: "live"
  });
  for (const key of ["SNAPSHOTS_ACCOUNT_ID", "SNAPSHOTS_ACCOUNT_SALT", "SNAPSHOT_CADENCE_MODE"]) delete process.env[key];
  try { await callback(); }
  finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function response() {
  return {
    statusCode: 0, body: null, headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader(key, value) { this.headers[key] = value; }
  };
}

describe("Resumen Trading 212 — valores explícitos", () => {
  it("conserva totalValue cero cuando el resumen confirma una cuenta vacía", () => {
    const snapshot = mapSummaryToSnapshot({
      currency: "EUR",
      totalValue: 0,
      cash: { availableToTrade: 0 },
      investments: { currentValue: 0, unrealizedProfitLoss: 0 }
    });
    assert.equal(snapshot.totalValue, 0);
    assert.equal(snapshot.investedValue, 0);
    assert.equal(snapshot.dataStatus, "complete");
    assert.deepEqual(snapshot.missingFields, []);
  });

  it("marca como parcial un resumen sin valor total o con total negativo", () => {
    const missingTotal = mapSummaryToSnapshot({
      currency: "EUR",
      cash: { availableToTrade: 0 },
      investments: { currentValue: 0, unrealizedProfitLoss: 0 }
    });
    assert.equal(missingTotal.totalValue, null);
    assert.equal(missingTotal.dataStatus, "partial");
    assert.ok(missingTotal.missingFields.includes("valor total"));

    const negativeTotal = mapSummaryToSnapshot({
      currency: "EUR",
      totalValue: -1,
      cash: { availableToTrade: 0 },
      investments: { currentValue: 0, unrealizedProfitLoss: 0 }
    });
    assert.equal(negativeTotal.totalValue, null);
    assert.equal(negativeTotal.dataStatus, "partial");
    assert.ok(negativeTotal.missingFields.includes("valor total"));
  });

  it("marca como parcial una inversión negativa sin rechazar un P&L negativo", () => {
    const snapshot = mapSummaryToSnapshot({
      currency: "EUR",
      totalValue: 100,
      cash: { availableToTrade: 100 },
      investments: { currentValue: -10, unrealizedProfitLoss: -5 }
    });
    assert.equal(snapshot.totalValue, 100);
    assert.equal(snapshot.investedValue, null);
    assert.equal(snapshot.unrealizedPnl, -5);
    assert.equal(snapshot.dataStatus, "partial");
    assert.ok(snapshot.missingFields.includes("valor invertido"));
  });
});

describe("Cron — integración de captura diaria de posiciones", () => {
  it("consulta y guarda posiciones al cierre diario sin sustituir el snapshot agregado", async () => {
    await withEnv(async () => {
      const originalFetch = globalThis.fetch;
      const sqlCalls = [];
      let summaryCalls = 0;
      let positionCalls = 0;

      globalThis.fetch = async (url, options = {}) => {
        const requested = String(url);
        if (requested === "https://ep-example.neon.tech/sql") {
          const sql = JSON.parse(options.body);
          sqlCalls.push(sql.query);
          const rows = sql.query.includes("to_regclass")
            ? [{ header_exists: true, items_exist: true }]
            : sql.query.includes("WITH upserted AS")
              ? [{ snapshot_id: 77, item_count: 1 }]
              : [];
          return { ok: true, status: 200, json: async () => ({ rows }) };
        }
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          summaryCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 330,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 230, unrealizedProfitLoss: 80 }
            })
          };
        }
        if (requested.endsWith("/api/v0/equity/positions")) {
          positionCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => [{
              instrument: {
                ticker: "AAPL_US_EQ", isin: "US0378331005",
                type: "STOCK", name: "Apple Inc.", currencyCode: "USD"
              },
              quantity: 1, averagePricePaid: 150, currentPrice: 200,
              quantityAvailableForTrading: 1, quantityInPies: 0,
              walletImpact: {
                currency: "EUR", currentValue: 230, totalCost: 150,
                unrealizedProfitLoss: 80, fxImpact: 5
              }
            }]
          };
        }
        throw new Error("URL inesperada en prueba: " + requested);
      };

      try {
        const res = response();
        await cronHandler({
          method: "GET",
          headers: {
            authorization: "Bearer " + CRON_SECRET,
            "ce-vsscheduledat": "2026-12-17T22:45:00.000Z"
          },
          query: {}
        }, res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.ok, true);
        assert.equal(res.body.dailyPositionsSnapshot.dataStatus, "complete");
        assert.equal(res.body.dailyPositionsSnapshot.reconciliationStatus, "matched");
        assert.equal(res.body.dailyPositionsSnapshot.positionCount, 1);
        assert.equal(summaryCalls, 1);
        assert.equal(positionCalls, 1);
        assert.ok(sqlCalls.some((sql) => sql.includes("to_regclass")));
        assert.equal(
          sqlCalls.some((sql) => sql.includes("CREATE TABLE IF NOT EXISTS portfolio_position_snapshots")),
          false,
          "El cron no debe ejecutar la migración de las tablas nuevas."
        );
        assert.ok(sqlCalls.some((sql) => sql.includes("WITH upserted AS") && sql.includes("jsonb_to_recordset")));
        assert.ok(sqlCalls.some((sql) => sql.includes("INSERT INTO portfolio_snapshots")));
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("no crea tablas nuevas ni consulta posiciones hasta que la migración se aplique", async () => {
    await withEnv(async () => {
      const originalFetch = globalThis.fetch;
      const sqlCalls = [];
      let summaryCalls = 0;
      let positionCalls = 0;

      globalThis.fetch = async (url, options = {}) => {
        const requested = String(url);
        if (requested === "https://ep-example.neon.tech/sql") {
          const sql = JSON.parse(options.body);
          sqlCalls.push(sql.query);
          const rows = sql.query.includes("to_regclass")
            ? [{ header_exists: false, items_exist: false }]
            : [];
          return { ok: true, status: 200, json: async () => ({ rows }) };
        }
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          summaryCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 330,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 230, unrealizedProfitLoss: 80 }
            })
          };
        }
        if (requested.endsWith("/api/v0/equity/positions")) {
          positionCalls += 1;
          throw new Error("No debe consultar posiciones sin esquema migrado.");
        }
        throw new Error("URL inesperada en prueba: " + requested);
      };

      try {
        const res = response();
        await cronHandler({
          method: "GET",
          headers: {
            authorization: "Bearer " + CRON_SECRET,
            "ce-vsscheduledat": "2026-12-17T22:45:00.000Z"
          },
          query: {}
        }, res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.ok, true, "El snapshot agregado existente debe seguir funcionando.");
        assert.equal(res.body.dailyPositionsSnapshot.skipped, true);
        assert.equal(res.body.dailyPositionsSnapshot.reason, "schema_not_initialized");
        assert.equal(res.body.dailyPositionsSnapshot.migrationRequired, true);
        assert.equal(summaryCalls, 1);
        assert.equal(positionCalls, 0);
        assert.ok(sqlCalls.some((sql) => sql.includes("INSERT INTO portfolio_snapshots")));
        assert.equal(
          sqlCalls.some((sql) => sql.includes("CREATE TABLE IF NOT EXISTS portfolio_position_snapshots") ||
            sql.includes("CREATE TABLE IF NOT EXISTS portfolio_position_snapshot_items")),
          false
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("captura posiciones diarias cuando la invocación llega con jitter y sin ce-vsscheduledat", async () => {
    await withEnv(async () => {
      const originalFetch = globalThis.fetch;
      const RealDate = Date;
      // Simula el retraso real observado el 28-12-2026 a las 23:54:45 Europe/Madrid.
      const fakeNowMs = RealDate.parse("2026-12-28T22:54:45.207Z");
      globalThis.Date = class MockDate extends RealDate {
        constructor(...args) {
          super(...(args.length ? args : [fakeNowMs]));
        }
        static now() { return fakeNowMs; }
      };

      const sqlCalls = [];
      let positionsCalls = 0;

      globalThis.fetch = async (url, options = {}) => {
        const requested = String(url);
        if (requested === "https://ep-example.neon.tech/sql") {
          const payload = JSON.parse(options.body);
          sqlCalls.push(payload);
          const rows = payload.query.includes("to_regclass")
            ? [{ header_exists: true, items_exist: true }]
            : payload.query.includes("WITH upserted AS")
              ? [{ snapshot_id: 99, item_count: 1 }]
              : [];
          return { ok: true, status: 200, json: async () => ({ rows }) };
        }
        if (requested.endsWith("/api/v0/equity/account/summary")) {
          return {
            ok: true, status: 200,
            json: async () => ({
              currency: "EUR", totalValue: 330,
              cash: { availableToTrade: 100 },
              investments: { currentValue: 230, unrealizedProfitLoss: 80 }
            })
          };
        }
        if (requested.endsWith("/api/v0/equity/positions")) {
          positionsCalls += 1;
          return {
            ok: true, status: 200,
            json: async () => [{
              instrument: {
                ticker: "AAPL_US_EQ", isin: "US0378331005",
                type: "STOCK", name: "Apple Inc.", currencyCode: "USD"
              },
              quantity: 1, averagePricePaid: 150, currentPrice: 200,
              quantityAvailableForTrading: 1, quantityInPies: 0,
              walletImpact: {
                currency: "EUR", currentValue: 230, totalCost: 150,
                unrealizedProfitLoss: 80, fxImpact: 5
              }
            }]
          };
        }
        throw new Error("URL inesperada en prueba: " + requested);
      };

      try {
        const res = response();
        await cronHandler({
          method: "GET",
          headers: { authorization: "Bearer " + CRON_SECRET },
          query: {}
        }, res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.ok, true);
        assert.equal(res.body.bucketAt, "2026-12-28T22:45:00.000Z");
        assert.equal(res.body.dailyPositionsSnapshot.stored, true);
        assert.equal(res.body.dailyPositionsSnapshot.snapshotDate, "2026-12-28");
        assert.equal(res.body.dailyPositionsSnapshot.dataStatus, "complete");
        assert.equal(positionsCalls, 1);

        const upsertCall = sqlCalls.find((c) => c.query.includes("WITH upserted AS"));
        assert.ok(upsertCall, "Debe ejecutar upsert idempotente de posiciones.");
        assert.equal(upsertCall.params[1], "2026-12-28");

        // Simula ejecución repetida dentro del mismo minuto: debe omitirse sin consultar /positions.
        positionsCalls = 0;
        globalThis.fetch = async (url, options = {}) => {
          const requested = String(url);
          if (requested === "https://ep-example.neon.tech/sql") {
            const payload = JSON.parse(options.body);
            const rows = payload.query.includes("to_regclass")
              ? [{ header_exists: true, items_exist: true }]
              : payload.query.includes("FROM portfolio_position_snapshots")
                ? [{ data_status: "complete", captured_at: "2026-12-28T22:54:45.207Z" }]
                : [];
            return { ok: true, status: 200, json: async () => ({ rows }) };
          }
          if (requested.endsWith("/api/v0/equity/account/summary")) {
            return {
              ok: true, status: 200,
              json: async () => ({
                currency: "EUR", totalValue: 330,
                cash: { availableToTrade: 100 },
                investments: { currentValue: 230, unrealizedProfitLoss: 80 }
              })
            };
          }
          if (requested.endsWith("/api/v0/equity/positions")) {
            positionsCalls += 1;
            throw new Error("No debe reconsultar posiciones si ya existe captura completa igual o posterior.");
          }
          throw new Error("URL inesperada en prueba: " + requested);
        };

        const resRepeat = response();
        await cronHandler({
          method: "GET",
          headers: { authorization: "Bearer " + CRON_SECRET },
          query: {}
        }, resRepeat);

        assert.equal(resRepeat.statusCode, 200);
        assert.equal(resRepeat.body.dailyPositionsSnapshot.skipped, true);
        assert.equal(resRepeat.body.dailyPositionsSnapshot.reason, "already_complete");
        assert.equal(positionsCalls, 0);
      } finally {
        globalThis.Date = RealDate;
        globalThis.fetch = originalFetch;
      }
    });
  });
});
