import { describe, it } from "node:test";
import assert from "node:assert/strict";
import snapshotsHandler, {
  formatPortfolioSnapshotRow,
  isValidPortfolioSnapshotTotal,
  normalizeSnapshotOptionalFields,
  normalizeSnapshotHistoryQuery,
  normalizeSnapshotCurrency
} from "./api/snapshots.js";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";

function snapshot(overrides = {}) {
  return {
    id: 1,
    captured_at: "2026-12-18T22:45:00.000Z",
    bucket_at: "2026-12-18T22:45:00.000Z",
    cadence_mode: "weekday_15m",
    base_currency: "EUR",
    portfolio_value: "100.00",
    cash_balance: "0.00",
    invested_value: "0.00",
    unrealized_pnl: "0.00",
    data_status: "complete",
    source: "schedule",
    error_message: null,
    ...overrides
  };
}

describe("API de snapshots agregados — preservación de campos ausentes", () => {
  it("normaliza rangos admitidos, limita la paginación y no permite pedir todo el histórico con un periodo inválido", () => {
    assert.deepEqual(normalizeSnapshotHistoryQuery({}), {
      period: "1M",
      limit: 2500,
      offset: 0
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      period: "TODO",
      limit: "9000",
      offset: "999999999999999999999"
    }), {
      period: "1M",
      limit: 5000,
      offset: 50000
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      period: "6m",
      limit: "125.9",
      offset: "-10"
    }), {
      period: "6M",
      limit: 125,
      offset: 0
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      period: "1Y",
      limit: "invalid",
      offset: "invalid"
    }), {
      period: "1Y",
      limit: 2500,
      offset: 0
    });
    assert.deepEqual(normalizeSnapshotHistoryQuery({
      limit: "0.5"
    }), {
      period: "1M",
      limit: 1,
      offset: 0
    });
  });

  it("exige una divisa base ISO explícita y nunca presupone EUR", () => {
    assert.equal(normalizeSnapshotCurrency("EUR"), "EUR");
    assert.equal(normalizeSnapshotCurrency(" gbp "), "GBP");
    assert.equal(normalizeSnapshotCurrency("GBX"), "GBX");
    assert.equal(normalizeSnapshotCurrency(undefined), null);
    assert.equal(normalizeSnapshotCurrency(null), null);
    assert.equal(normalizeSnapshotCurrency(""), null);
    assert.equal(normalizeSnapshotCurrency("EURO"), null);
    assert.equal(normalizeSnapshotCurrency(true), null);
  });

  it("acepta un total confirmado de cero y rechaza importes ausentes o fuera de rango", () => {
    assert.equal(isValidPortfolioSnapshotTotal(0), true);
    assert.equal(isValidPortfolioSnapshotTotal("0.00"), true);
    assert.equal(isValidPortfolioSnapshotTotal(125.5), true);
    assert.equal(isValidPortfolioSnapshotTotal(null), false);
    assert.equal(isValidPortfolioSnapshotTotal(undefined), false);
    assert.equal(isValidPortfolioSnapshotTotal(""), false);
    assert.equal(isValidPortfolioSnapshotTotal("   "), false);
    assert.equal(isValidPortfolioSnapshotTotal(true), false);
    assert.equal(isValidPortfolioSnapshotTotal(-0.01), false);
    assert.equal(isValidPortfolioSnapshotTotal(1e12 + 1), false);
    assert.equal(isValidPortfolioSnapshotTotal(Number.NaN), false);
  });

  it("acepta ceros reales, rechaza booleanos y negativos en efectivo/inversión y conserva P&L negativo", () => {
    const validZeros = normalizeSnapshotOptionalFields({
      cashBalance: 0,
      investedValue: "0.00",
      unrealizedPnl: 0
    });
    assert.deepEqual(validZeros, {
      cashBalance: 0,
      investedValue: 0,
      unrealizedPnl: 0,
      missingFields: []
    });

    const invalidAmounts = normalizeSnapshotOptionalFields({
      cashBalance: true,
      investedValue: -25,
      unrealizedPnl: -12.5
    });
    assert.deepEqual(invalidAmounts, {
      cashBalance: 0,
      investedValue: 0,
      unrealizedPnl: -12.5,
      missingFields: ["efectivo disponible", "valor invertido"]
    });
  });

  it("marca como parciales los opcionales ausentes, booleanos y cadenas en blanco", () => {
    const result = normalizeSnapshotOptionalFields({
      cashBalance: false,
      investedValue: "   ",
      unrealizedPnl: undefined
    });
    assert.deepEqual(result, {
      cashBalance: 0,
      investedValue: 0,
      unrealizedPnl: 0,
      missingFields: ["efectivo disponible", "valor invertido", "P&L no realizado"]
    });
  });

  it("conserva ceros reales cuando la captura es completa", () => {
    const result = formatPortfolioSnapshotRow(snapshot());
    assert.equal(result.dataStatus, "complete");
    assert.equal(result.total, 100);
    assert.equal(result.free, 0);
    assert.equal(result.invested, 0);
    assert.equal(result.ppl, 0);
    assert.equal(formatPortfolioSnapshotRow(snapshot({ base_currency: null })).currency, null);
    assert.equal(formatPortfolioSnapshotRow(snapshot({ base_currency: "EURO" })).currency, null);

    const blankValues = formatPortfolioSnapshotRow(snapshot({
      portfolio_value: "   ",
      cash_balance: " ",
      invested_value: " ",
      unrealized_pnl: " "
    }));
    assert.equal(blankValues.total, null);
    assert.equal(blankValues.free, null);
    assert.equal(formatPortfolioSnapshotRow(snapshot({ portfolio_value: false })).total, null);
    assert.equal(blankValues.invested, null);
    assert.equal(blankValues.ppl, null);
  });

  it("oculta únicamente los ceros técnicos de campos ausentes en una captura parcial", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      cash_balance: "0.00",
      invested_value: "0.00",
      unrealized_pnl: "-5.00",
      data_status: "partial",
      error_message: "Datos incompletos: efectivo disponible, valor invertido"
    }));
    assert.equal(result.total, 100, "El total sí es válido en una parcial guardada.");
    assert.equal(result.free, null);
    assert.equal(result.invested, null);
    assert.equal(result.ppl, null);
    assert.equal(result.dataStatus, "partial");
  });

  it("mantiene los campos válidos de una parcial cuando solo falta el P&L", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      cash_balance: "25.50",
      invested_value: "74.50",
      unrealized_pnl: "0.00",
      data_status: "partial",
      error_message: "Datos incompletos: P&L no realizado"
    }));
    assert.equal(result.total, 100);
    assert.equal(result.free, 25.5);
    assert.equal(result.invested, 74.5);
    assert.equal(result.ppl, null);
  });

  it("trata de forma conservadora las parciales antiguas sin detalle de campos ausentes", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      data_status: "partial",
      error_message: null
    }));
    assert.equal(result.total, 100);
    assert.equal(result.free, null);
    assert.equal(result.invested, null);
    assert.equal(result.ppl, null);
  });

  it("no presenta los marcadores numéricos de una captura errónea como datos reales", () => {
    const result = formatPortfolioSnapshotRow(snapshot({
      portfolio_value: "0.00",
      cash_balance: "0.00",
      invested_value: "0.00",
      unrealized_pnl: "0.00",
      data_status: "error",
      error_message: "Trading 212 HTTP 503"
    }));
    assert.equal(result.currency, null);
    assert.equal(result.total, null);
    assert.equal(result.free, null);
    assert.equal(result.invested, null);
    assert.equal(result.ppl, null);
    assert.equal(result.dataStatus, "error");
  });
});

describe("API de snapshots agregados — GET estrictamente solo lectura", () => {
  const baseEnv = {
    AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
    AUTH0_CLIENT_ID: "test-client-id",
    AUTH0_CLIENT_SECRET: "test-client-secret",
    AUTH0_BASE_URL: "https://aetherterm-preview.example",
    AUTH0_ALLOWED_EMAIL: "owner@example.com",
    AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters",
    DATABASE_URL: "postgres://reader:pass@neon-test.example/neondb",
    T212_API_KEY: "test-t212-demo-key",
    T212_ENV: "demo",
    SNAPSHOTS_ACCOUNT_ID: "acct_preview_demo_0001",
    SNAPSHOTS_ACCOUNT_SALT: "synthetic-salt-for-testing-at-least-32-characters"
  };

  async function withMockedEnvAndFetch(envOverrides, fetchHandler, fn) {
    const merged = { ...baseEnv, ...envOverrides };
    const previousEnv = Object.fromEntries(
      Object.keys(merged).map((key) => [key, process.env[key]])
    );
    const previousFetch = globalThis.fetch;
    for (const [key, value] of Object.entries(merged)) {
      if (value === null || value === undefined) delete process.env[key];
      else process.env[key] = String(value);
    }
    globalThis.fetch = fetchHandler;
    try {
      await fn();
    } finally {
      globalThis.fetch = previousFetch;
      for (const [key, value] of Object.entries(previousEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }

  function makeReq(method, { query = {}, body } = {}) {
    const token = createSessionToken(
      { sub: "auth0|owner", email: "owner@example.com" },
      baseEnv.AUTH_SESSION_SECRET
    );
    return {
      method,
      headers: {
        cookie: `${SESSION_COOKIE}=${token}`,
        ...(method === "POST" ? { origin: baseEnv.AUTH0_BASE_URL } : {})
      },
      query,
      ...(body !== undefined ? { body } : {})
    };
  }

  function makeRes() {
    return {
      statusCode: 0,
      body: null,
      headers: {},
      status(code) { this.statusCode = code; return this; },
      json(value) { this.body = value; return this; },
      setHeader(name, value) { this.headers[name] = value; }
    };
  }

  const WRITE_SQL_RE = /\b(CREATE\s+TABLE|CREATE\s+INDEX|ALTER\s+TABLE|DROP\s+TABLE|INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|TRUNCATE\s+)/i;

  it("GET no ejecuta DDL ni escrituras cuando portfolio_snapshots no existe", async () => {
    const executed = [];
    await withMockedEnvAndFetch({}, async (_url, options) => {
      const payload = JSON.parse(options.body);
      executed.push(payload);
      return new Response(JSON.stringify({ rows: [{ snapshots_table: null }] }), { status: 200 });
    }, async () => {
      const res = makeRes();
      await snapshotsHandler(makeReq("GET", { query: { period: "1M" } }), res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.configured, true);
      assert.equal(res.body.ready, false);
      assert.equal(res.body.migrationRequired, true);
      assert.deepEqual(res.body.snapshots, []);
      assert.equal(executed.length, 1);
      assert.match(executed[0].query, /to_regclass\('public\.portfolio_snapshots'\)/);
      assert.equal(executed.some((q) => WRITE_SQL_RE.test(q.query)), false);
    });
  });

  it("GET en modo stable solo lee cuando la tabla de aliases no existe", async () => {
    const executed = [];
    await withMockedEnvAndFetch({}, async (_url, options) => {
      const payload = JSON.parse(options.body);
      executed.push(payload);
      if (payload.query.includes("portfolio_snapshots') AS snapshots_table")) {
        return new Response(JSON.stringify({ rows: [{ snapshots_table: "portfolio_snapshots" }] }), { status: 200 });
      }
      if (payload.query.includes("portfolio_snapshot_account_aliases') AS alias_table")) {
        return new Response(JSON.stringify({ rows: [{ alias_table: null }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ rows: [snapshot({ id: 9 })] }), { status: 200 });
    }, async () => {
      const res = makeRes();
      await snapshotsHandler(makeReq("GET", { query: { period: "1M" } }), res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.configured, true);
      assert.equal(res.body.snapshots.length, 1);
      assert.equal(res.body.snapshots[0].id, 9);
      assert.equal(executed.length, 3);
      assert.equal(executed.some((q) => WRITE_SQL_RE.test(q.query)), false);
    });
  });

  it("GET en modo stable lee aliases existentes sin ejecutar CREATE TABLE ni INSERT", async () => {
    const executed = [];
    await withMockedEnvAndFetch({}, async (_url, options) => {
      const payload = JSON.parse(options.body);
      executed.push(payload);
      if (payload.query.includes("snapshots_table")) {
        return new Response(JSON.stringify({ rows: [{ snapshots_table: "portfolio_snapshots" }] }), { status: 200 });
      }
      if (payload.query.includes("alias_table")) {
        return new Response(JSON.stringify({ rows: [{ alias_table: "portfolio_snapshot_account_aliases" }] }), { status: 200 });
      }
      if (payload.query.includes("SELECT legacy_account_id FROM portfolio_snapshot_account_aliases")) {
        return new Response(JSON.stringify({ rows: [{ legacy_account_id: "legacy_id_abc123" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ rows: [snapshot({ id: 12 })] }), { status: 200 });
    }, async () => {
      const res = makeRes();
      await snapshotsHandler(makeReq("GET", { query: { period: "1M" } }), res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.snapshots.length, 1);
      assert.equal(executed.some((q) => WRITE_SQL_RE.test(q.query)), false);
      const dataQuery = executed.find((q) => q.query.includes("FROM portfolio_snapshots"));
      assert.ok(dataQuery.params.includes("legacy_id_abc123"));
      assert.match(dataQuery.query, /account_id IN \(\$1, \$2\)/);
    });
  });

  it("POST inválido devuelve 400 sin ejecutar DDL ni escrituras en Neon", async () => {
    const executed = [];
    await withMockedEnvAndFetch({}, async (_url, options) => {
      executed.push(JSON.parse(options.body));
      return new Response(JSON.stringify({ rows: [] }), { status: 200 });
    }, async () => {
      const res = makeRes();
      await snapshotsHandler(makeReq("POST", { body: { total: -5, currency: "EUR" } }), res);
      assert.equal(res.statusCode, 400);
      assert.equal(executed.length, 0);
    });
  });

  it("POST válido conserva la inicialización idempotente y el upsert en Neon", async () => {
    const executed = [];
    await withMockedEnvAndFetch({}, async (_url, options) => {
      const payload = JSON.parse(options.body);
      executed.push(payload);
      if (payload.query.includes("RETURNING legacy_account_id")) {
        const legacyCount = payload.params.length - 1;
        const canonical = payload.params[legacyCount];
        return new Response(
          JSON.stringify({
            rows: payload.params.slice(0, legacyCount).map((id) => ({
              legacy_account_id: id,
              canonical_account_id: canonical
            }))
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ rows: [] }), { status: 200 });
    }, async () => {
      const res = makeRes();
      await snapshotsHandler(makeReq("POST", {
        body: {
          total: 100,
          currency: "EUR",
          cashBalance: 20,
          investedValue: 80,
          unrealizedPnl: 5,
          capturedAt: "2026-12-30T09:00:00.000Z"
        }
      }), res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.ok, true);
      assert.ok(executed.some((q) => /CREATE TABLE IF NOT EXISTS portfolio_snapshots/i.test(q.query)));
      assert.ok(executed.some((q) => /CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_account_captured/i.test(q.query)));
      assert.ok(executed.some((q) => /INSERT INTO portfolio_snapshots/i.test(q.query)));
    });
  });
});
