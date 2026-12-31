import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isDailyPositionSnapshotSlot } from "./lib/position-snapshots.js";
import cronHandler, { dailyPositionSnapshotSchemaReady, hasCompleteDailySnapshotAtOrAfter } from "./api/cron-snapshots.js";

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

describe("Cron de snapshots — bloqueo por defecto en Vercel Preview", () => {
  it("omite la ejecución en VERCEL_ENV=preview sin tocar Neon ni Trading 212", async () => {
    const prevEnv = {
      VERCEL_ENV: process.env.VERCEL_ENV,
      ALLOW_PREVIEW_CRON: process.env.ALLOW_PREVIEW_CRON,
      CRON_SECRET: process.env.CRON_SECRET,
      DATABASE_URL: process.env.DATABASE_URL,
      T212_API_KEY: process.env.T212_API_KEY,
      T212_ENV: process.env.T212_ENV
    };
    const prevFetch = globalThis.fetch;
    let fetchCalls = 0;

    process.env.VERCEL_ENV = "preview";
    delete process.env.ALLOW_PREVIEW_CRON;
    process.env.CRON_SECRET = "synthetic-cron-secret-at-least-16-chars";
    process.env.DATABASE_URL = "postgres://reader:pass@neon-test.example/neondb";
    process.env.T212_API_KEY = "synthetic-t212-key";
    process.env.T212_ENV = "demo";
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error("Should not call external services in Preview cron guard");
    };

    try {
      const res = {
        statusCode: 0,
        body: null,
        headers: {},
        setHeader(k, v) { this.headers[k] = v; },
        status(c) { this.statusCode = c; return this; },
        json(v) { this.body = v; return this; }
      };
      await cronHandler({
        method: "GET",
        headers: { authorization: "Bearer synthetic-cron-secret-at-least-16-chars" },
        query: {}
      }, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.skipped, true);
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = prevFetch;
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("permite continuar en Preview solo con opt-in explícito ALLOW_PREVIEW_CRON=true", async () => {
    const prevEnv = {
      VERCEL_ENV: process.env.VERCEL_ENV,
      ALLOW_PREVIEW_CRON: process.env.ALLOW_PREVIEW_CRON,
      CRON_SECRET: process.env.CRON_SECRET,
      DATABASE_URL: process.env.DATABASE_URL,
      T212_API_KEY: process.env.T212_API_KEY
    };
    process.env.VERCEL_ENV = "preview";
    process.env.ALLOW_PREVIEW_CRON = "true";
    process.env.CRON_SECRET = "synthetic-cron-secret-at-least-16-chars";
    delete process.env.DATABASE_URL;
    delete process.env.T212_API_KEY;

    try {
      const res = {
        statusCode: 0,
        body: null,
        headers: {},
        setHeader(k, v) { this.headers[k] = v; },
        status(c) { this.statusCode = c; return this; },
        json(v) { this.body = v; return this; }
      };
      await cronHandler({
        method: "GET",
        headers: { authorization: "Bearer synthetic-cron-secret-at-least-16-chars" },
        query: {}
      }, res);

      assert.equal(res.statusCode, 503);
      assert.equal(res.body.ok, false);
    } finally {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
