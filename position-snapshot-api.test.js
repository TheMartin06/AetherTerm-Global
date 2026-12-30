import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";
import positionSnapshotsHandler, { optionalNumber } from "./api/position-snapshots.js";

const authEnv = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

async function withEnv(values, callback) {
  const keys = new Set([...Object.keys(authEnv), ...Object.keys(values)]);
  const previous = Object.fromEntries([...keys].map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries({ ...authEnv, ...values })) {
    if (value === null) delete process.env[key];
    else process.env[key] = String(value);
  }
  try { await callback(); }
  finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function makeRequest(query = {}) {
  const token = createSessionToken({
    sub: "auth0|owner",
    email: "owner@example.com"
  }, authEnv.AUTH_SESSION_SECRET);
  return {
    method: "GET",
    headers: { cookie: SESSION_COOKIE + "=" + token },
    query
  };
}

function makeResponse() {
  return {
    statusCode: 0, body: null, headers: {},
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    setHeader(name, value) { this.headers[name] = value; }
  };
}

const header = {
  id: 77,
  snapshot_date: "2026-12-17",
  captured_at: "2026-12-17T22:45:00.000Z",
  base_currency: "EUR",
  reported_invested_value: "230.0000",
  positions_value_sum: "230.0000",
  position_count: 1,
  data_status: "complete",
  reconciliation_status: "matched",
  reconciliation_difference: "0.0000",
  source: "trading212_positions",
  error_message: null
};

describe("API privada — historial diario de posiciones", () => {
  it("devuelve el historial y el detalle de una fecha sin revelar la identidad de cuenta", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null,
      CRON_SECRET: null,
      APP_TOKEN: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      const sqlCalls = [];
      globalThis.fetch = async (url, options = {}) => {
        assert.equal(String(url), "https://ep-example.neon.tech/sql");
        const request = JSON.parse(options.body);
        const query = request.query;
        sqlCalls.push({ query, params: request.params });

        let rows = [];
        if (query.includes("to_regclass")) {
          rows = [{
            header_table: "portfolio_position_snapshots",
            items_table: "portfolio_position_snapshot_items"
          }];
        } else if (query.includes("DISTINCT ON (snapshot_date)")) {
          rows = [header];
        } else if (query.includes("AND snapshot_date =")) {
          rows = [header];
        } else if (query.includes("FROM portfolio_position_snapshot_items")) {
          rows = [{
            t212_ticker: "AAPL_US_EQ",
            isin: "US0378331005",
            instrument_type: "STOCK",
            instrument_name: "Apple Inc.",
            quantity: "1.25",
            average_price_paid: "150",
            current_price: "200",
            instrument_currency: "USD",
            wallet_currency: "EUR",
            position_value_account: "230",
            total_cost_account: "172.5",
            unrealized_pnl_account: "57.5",
            fx_impact_account: "2",
            quantity_available_for_trading: "1",
            quantity_in_pies: "0.25"
          }];
        }
        return { ok: true, status: 200, json: async () => ({ rows }) };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest({ limit: 1, snapshotDate: "2026-12-17" }), res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.hasMore, false, "No debe anunciar otra página si solo existe una captura.");
        assert.equal(res.body.ready, true);
        assert.equal(res.body.selectedSnapshot.snapshotDate, "2026-12-17");
        assert.equal(res.body.selectedSnapshot.positionCount, 1);
        assert.equal(res.body.selectedSnapshot.positionsValueSum, 230);
        assert.equal(res.body.positions.length, 1);
        assert.equal(res.body.positions[0].t212Ticker, "AAPL_US_EQ");
        assert.equal(res.body.positions[0].positionValueAccount, 230);
        assert.equal(res.body.positions[0].quantityAvailable, 1);
        assert.equal(JSON.stringify(res.body).includes("unit-test-key"), false);
        const historyCall = sqlCalls.find((call) => call.query.includes("DISTINCT ON (snapshot_date)"));
        assert.ok(historyCall, "Debe consultar el historial diario de posiciones.");
        assert.ok(historyCall.query.includes("WHERE account_id IN ($1)"),
          "Los IDs de cuenta deben enlazarse como parámetros SQL, no como literales numéricos.");
        assert.ok(historyCall.query.includes("(account_id = $2) DESC"),
          "La prioridad de la identidad canónica debe usar el segundo parámetro.");
        assert.ok(historyCall.query.includes("LIMIT $3 OFFSET $4"),
          "El límite y el offset deben enlazarse como parámetros.");
        assert.equal(historyCall.params.length, 4);
        assert.equal(historyCall.params[2], 2, "Debe solicitar una fila de adelanto para detectar hasMore.");
        assert.equal(historyCall.params[3], 0);
        const selectedCall = sqlCalls.find((call) => call.query.includes("AND snapshot_date ="));
        assert.ok(selectedCall, "Debe consultar la fecha solicitada.");
        assert.ok(selectedCall.query.includes("AND snapshot_date = $2"));
        assert.ok(selectedCall.query.includes("(account_id = $3) DESC"));
        assert.deepEqual(selectedCall.params.slice(1), ["2026-12-17", selectedCall.params[2]]);
        assert.ok(sqlCalls.some((call) => call.query.includes("FROM portfolio_position_snapshot_items")));
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("devuelve la captura anterior y sus posiciones solo cuando se solicita la comparación", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      const currentHeader = { ...header, id: 77, snapshot_date: "2026-12-18", reported_invested_value: "250", positions_value_sum: "250" };
      const previousHeader = { ...header, id: 76, snapshot_date: "2026-12-17", reported_invested_value: "200", positions_value_sum: "200" };
      const itemFor = (ticker, value) => ({
        t212_ticker: ticker,
        isin: "US0378331005",
        instrument_type: "STOCK",
        instrument_name: "Apple Inc.",
        quantity: "1",
        average_price_paid: "150",
        current_price: "200",
        instrument_currency: "USD",
        wallet_currency: "EUR",
        position_value_account: String(value),
        total_cost_account: "150",
        unrealized_pnl_account: String(value - 150),
        fx_impact_account: "0",
        quantity_available_for_trading: "1",
        quantity_in_pies: "0"
      });
      const sqlCalls = [];
      globalThis.fetch = async (_url, options = {}) => {
        const body = JSON.parse(options.body);
        const query = body.query;
        sqlCalls.push({ query, params: body.params || [] });
        let rows = [];
        if (query.includes("to_regclass")) {
          rows = [{
            header_table: "portfolio_position_snapshots",
            items_table: "portfolio_position_snapshot_items"
          }];
        } else if (query.includes("DISTINCT ON (snapshot_date)")) {
          rows = [currentHeader];
        } else if (query.includes("AND snapshot_date =")) {
          rows = [currentHeader];
        } else if (query.includes("snapshot_date <")) {
          rows = [previousHeader];
        } else if (query.includes("FROM portfolio_position_snapshot_items")) {
          rows = body.params[0] === 76 ? [itemFor("AAPL_US_EQ", 200)] : [itemFor("AAPL_US_EQ", 250)];
        }
        return { ok: true, status: 200, json: async () => ({ rows }) };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest({
          limit: 1,
          snapshotDate: "2026-12-18",
          includePrevious: "1"
        }), res);

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.selectedSnapshot.snapshotDate, "2026-12-18");
        assert.equal(res.body.previousSnapshot.snapshotDate, "2026-12-17");
        assert.equal(res.body.positions[0].positionValueAccount, 250);
        assert.equal(res.body.previousPositions[0].positionValueAccount, 200);

        const previousCall = sqlCalls.find((call) => call.query.includes("snapshot_date <"));
        assert.ok(previousCall);
        assert.match(previousCall.query, /account_id IN \(\$1\)/);
        assert.match(previousCall.query, /snapshot_date < \$2/);
        assert.match(previousCall.query, /account_id = \$3/);
        assert.deepEqual(previousCall.params.slice(1), ["2026-12-18", previousCall.params[2]]);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("no presenta como cero el contador técnico de una captura errónea", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      const errorHeader = {
        ...header,
        id: 78,
        reported_invested_value: null,
        positions_value_sum: null,
        position_count: 0,
        data_status: "error",
        reconciliation_status: "not_comparable",
        reconciliation_difference: null,
        error_message: "Trading 212 positions HTTP 503"
      };
      globalThis.fetch = async (_url, options = {}) => {
        const query = JSON.parse(options.body).query;
        let rows = [];
        if (query.includes("to_regclass")) {
          rows = [{
            header_table: "portfolio_position_snapshots",
            items_table: "portfolio_position_snapshot_items"
          }];
        } else if (query.includes("DISTINCT ON (snapshot_date)")) {
          rows = [errorHeader];
        } else if (query.includes("FROM portfolio_position_snapshot_items")) {
          rows = [];
        }
        return { ok: true, status: 200, json: async () => ({ rows }) };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.selectedSnapshot.dataStatus, "error");
        assert.equal(res.body.selectedSnapshot.positionCount, null);
        assert.equal(res.body.selectedSnapshot.positionsValueSum, null);
        assert.deepEqual(res.body.positions, []);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("devuelve estado vacío sin crear tablas cuando el cron aún no ha generado capturas", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      const sqlCalls = [];
      globalThis.fetch = async (_url, options = {}) => {
        const query = JSON.parse(options.body).query;
        sqlCalls.push(query);
        return {
          ok: true, status: 200,
          json: async () => ({ rows: [{ header_table: null, items_table: null }] })
        };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.ready, false);
        assert.equal(res.body.migrationRequired, true);
        assert.match(res.body.message, /migrations\/001_portfolio_position_snapshots\.sql/);
        assert.deepEqual(res.body.snapshots, []);
        assert.equal(sqlCalls.length, 1);
        assert.equal(sqlCalls.some((sql) => /CREATE TABLE|INSERT INTO|UPDATE /i.test(sql)), false);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });


  it("consulta aliases estables existentes sin crearlos ni modificarlos", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-stable-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: "aetherterm-owner-account-identity",
      SNAPSHOTS_ACCOUNT_SALT: "stable-snapshot-salt-with-at-least-32-characters",
      CRON_SECRET: null,
      APP_TOKEN: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      const sqlCalls = [];
      globalThis.fetch = async (_url, options = {}) => {
        const query = JSON.parse(options.body).query;
        sqlCalls.push(query);
        let rows = [];
        if (query.includes("portfolio_snapshot_account_aliases")) {
          if (query.includes("to_regclass")) {
            rows = [{ alias_table: "portfolio_snapshot_account_aliases" }];
          } else {
            rows = [{ legacy_account_id: "legacy-read-only-alias" }];
          }
        } else if (query.includes("to_regclass('public.portfolio_position_snapshots')")) {
          rows = [{ header_table: null, items_table: null }];
        }
        return { ok: true, status: 200, json: async () => ({ rows }) };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest(), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.ready, false);
        assert.equal(res.body.identityMode, "stable");
        assert.ok(sqlCalls.some((sql) =>
          sql.includes("SELECT legacy_account_id FROM portfolio_snapshot_account_aliases")
        ));
        assert.equal(
          sqlCalls.some((sql) => /CREATE TABLE|INSERT INTO|UPDATE |DELETE FROM/i.test(sql)),
          false
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("enlaza prioridad, límite y offset correctamente al leer aliases estables", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-stable-alias-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: "aetherterm-owner-account-identity",
      SNAPSHOTS_ACCOUNT_SALT: "stable-snapshot-salt-with-at-least-32-characters",
      CRON_SECRET: null,
      APP_TOKEN: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      const sqlCalls = [];
      globalThis.fetch = async (_url, options = {}) => {
        const request = JSON.parse(options.body);
        const query = request.query;
        sqlCalls.push({ query, params: request.params });
        let rows = [];
        if (query.includes("to_regclass('public.portfolio_snapshot_account_aliases')")) {
          rows = [{ alias_table: "portfolio_snapshot_account_aliases" }];
        } else if (query.includes("SELECT legacy_account_id FROM portfolio_snapshot_account_aliases")) {
          rows = [{ legacy_account_id: "legacy-read-only-alias" }];
        } else if (query.includes("to_regclass('public.portfolio_position_snapshots')")) {
          rows = [{
            header_table: "portfolio_position_snapshots",
            items_table: "portfolio_position_snapshot_items"
          }];
        } else if (query.includes("DISTINCT ON (snapshot_date)")) {
          rows = [];
        } else if (query.includes("AND snapshot_date =")) {
          rows = [header];
        }
        return { ok: true, status: 200, json: async () => ({ rows }) };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest({ limit: 90, offset: 0, snapshotDate: "2026-12-17" }), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.ready, true);
        assert.deepEqual(res.body.snapshots, []);

        const historyCall = sqlCalls.find((call) => call.query.includes("DISTINCT ON (snapshot_date)"));
        assert.ok(historyCall);
        assert.ok(historyCall.query.includes("WHERE account_id IN ($1, $2)"));
        assert.ok(historyCall.query.includes("(account_id = $3) DESC"));
        assert.ok(historyCall.query.includes("LIMIT $4 OFFSET $5"));
        assert.equal(historyCall.params.length, 5);
        assert.equal(historyCall.params[1], "legacy-read-only-alias");
        assert.equal(historyCall.params[2], historyCall.params[0],
          "El ID canónico debe compararse con el parámetro correspondiente, no con el alias.");
        assert.equal(historyCall.params[3], 91,
          "El endpoint pide una fila extra para calcular hasMore.");
        assert.equal(historyCall.params[4], 0);

        const selectedCall = sqlCalls.find((call) => call.query.includes("AND snapshot_date ="));
        assert.ok(selectedCall);
        assert.ok(selectedCall.query.includes("WHERE account_id IN ($1, $2) AND snapshot_date = $3"));
        assert.ok(selectedCall.query.includes("(account_id = $4) DESC"));
        assert.equal(selectedCall.params.length, 4);
        assert.equal(selectedCall.params[1], "legacy-read-only-alias");
        assert.equal(selectedCall.params[2], "2026-12-17");
        assert.equal(selectedCall.params[3], selectedCall.params[0]);

        assert.equal(sqlCalls.some((call) => /CREATE TABLE|INSERT INTO|UPDATE |DELETE FROM/i.test(call.query)), false);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("exige sesión de propietario antes de consultar Neon", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-auth-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      let databaseCalls = 0;
      globalThis.fetch = async () => {
        databaseCalls += 1;
        throw new Error("No debe consultarse Neon sin sesión.");
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler({ method: "GET", headers: {}, query: {} }, res);
        assert.equal(res.statusCode, 401);
        assert.equal(databaseCalls, 0);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("limita offsets desmesurados para evitar consultas históricas fuera de rango", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-offset-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://test:test@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      let historyRequest = null;
      globalThis.fetch = async (_url, options = {}) => {
        const request = JSON.parse(options.body);
        if (request.query.includes("to_regclass")) {
          return {
            ok: true, status: 200,
            json: async () => ({ rows: [{
              header_table: "portfolio_position_snapshots",
              items_table: "portfolio_position_snapshot_items"
            }] })
          };
        }
        if (request.query.includes("DISTINCT ON (snapshot_date)")) {
          historyRequest = request;
          const rows = Array.from({ length: 91 }, (_, index) => ({
            ...header,
            id: index + 1,
            snapshot_date: `2026-01-${String((index % 28) + 1).padStart(2, "0")}`
          }));
          return { ok: true, status: 200, json: async () => ({ rows }) };
        }
        return { ok: true, status: 200, json: async () => ({ rows: [] }) };
      };

      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest({ offset: "999999999999999999999" }), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.offset, 10000);
        assert.equal(res.body.snapshots.length, 90);
        assert.equal(res.body.hasMore, false,
          "Al alcanzar el offset máximo no debe ofrecer otra página que repetiría los mismos registros.");
        assert.ok(historyRequest);
        assert.equal(historyRequest.params[2], 91, "Debe mantener la fila extra para calcular hasMore.");
        assert.equal(historyRequest.params[3], 10000);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it("rechaza métodos que podrían modificar el histórico", async () => {
    await withEnv({}, async () => {
      const res = makeResponse();
      await positionSnapshotsHandler({ method: "POST", headers: {}, query: {} }, res);
      assert.equal(res.statusCode, 405);
      assert.equal(res.headers.Allow, "GET");
    });
  });

  it("sanea errores 500 internos sin filtrar detalles de Neon ni credenciales", async () => {
    await withEnv({
      T212_API_KEY: "unit-test-err-key",
      T212_ENV: "live",
      DATABASE_URL: "postgresql://user:supersecret@ep-example.neon.tech/db",
      POSTGRES_URL: null,
      NEON_DATABASE_URL: null,
      SNAPSHOTS_ACCOUNT_ID: null,
      SNAPSHOTS_ACCOUNT_SALT: null
    }, async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async () => {
        throw new Error("internal socket failure postgresql://user:supersecret@ep-example.neon.tech/db");
      };
      try {
        const res = makeResponse();
        await positionSnapshotsHandler(makeRequest(), res);
        assert.equal(res.statusCode, 500);
        assert.equal(res.body.error, "Error leyendo el historial diario de posiciones.");
        assert.equal(JSON.stringify(res.body).includes("supersecret"), false);
        assert.equal(JSON.stringify(res.body).includes("socket failure"), false);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});


describe("API privada — normalización de campos numéricos", () => {
  it("no convierte cadenas vacías, booleanos ni colecciones en importes cero", () => {
    for (const invalid of [" ", "   ", false, true, [], {}]) {
      assert.equal(optionalNumber(invalid), null, String(invalid));
    }
    assert.equal(optionalNumber("0.00"), 0);
    assert.equal(optionalNumber(0), 0);
    assert.equal(optionalNumber("-12.50"), -12.5);
    assert.equal(optionalNumber("Infinity"), null);
  });
});
