import test from "node:test";
import assert from "node:assert/strict";
import t212Handler, {
  isTrustedT212ReportUrl,
  normalizeT212ReportId,
  validateT212ExportRange
} from "./api/t212.js";
import { createSessionToken, SESSION_COOKIE } from "./lib/auth.js";

const env = {
  AUTH0_DOMAIN: "aetherterm-test.eu.auth0.com",
  AUTH0_CLIENT_ID: "test-client-id",
  AUTH0_CLIENT_SECRET: "test-client-secret",
  AUTH0_BASE_URL: "https://aetherterm-preview.example",
  AUTH0_ALLOWED_EMAIL: "owner@example.com",
  AUTH_SESSION_SECRET: "a-long-random-test-secret-with-at-least-32-characters"
};

async function withEnv(values, callback) {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === null) delete process.env[key];
    else process.env[key] = String(value);
  }
  try {
    return await callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function makeResponse() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    sent: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.sent = body; return this; },
    setHeader(name, value) { this.headers[name] = value; }
  };
}

function makeOwnerRequest(method, body = {}, extraHeaders = {}) {
  const token = createSessionToken({
    sub: "auth0|owner",
    email: "owner@example.com"
  }, env.AUTH_SESSION_SECRET);
  return {
    method,
    headers: {
      cookie: SESSION_COOKIE + "=" + token,
      origin: env.AUTH0_BASE_URL,
      ...extraHeaders
    },
    body
  };
}

const t212Env = {
  T212_ENV: "live",
  T212_API_KEY: "private-api-key",
  T212_API_SECRET: "private-api-secret"
};

test("normalizes positive report identifiers without accepting arbitrary text", () => {
  assert.equal(normalizeT212ReportId(123), 123);
  assert.equal(normalizeT212ReportId("123"), 123);
  assert.equal(normalizeT212ReportId("0"), null);
  assert.equal(normalizeT212ReportId("-1"), null);
  assert.equal(normalizeT212ReportId("report-123"), null);
});

test("validates a UTC report range and rejects invalid or reversed intervals", () => {
  const valid = validateT212ExportRange({
    timeFrom: "2025-01-01T00:00:00Z",
    timeTo: "2025-12-31T23:59:59Z"
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.timeFrom, "2025-01-01T00:00:00.000Z");
  assert.equal(valid.timeTo, "2025-12-31T23:59:59.000Z");

  assert.equal(validateT212ExportRange({ timeFrom: "2025-01-01", timeTo: "2026-01-01T00:00:00Z" }).valid, false);
  assert.equal(validateT212ExportRange({ timeFrom: "2026-01-01T00:00:00Z", timeTo: "2025-01-01T00:00:00Z" }).valid, false);
  assert.equal(validateT212ExportRange({ timeFrom: "2025-12-31T00:00:00Z", timeTo: "2026-01-01T00:00:00Z" }).valid, false);
});

test("accepts Trading 212's random regional S3 report bucket without opening arbitrary hosts", () => {
  assert.equal(isTrustedT212ReportUrl("https://trading212-reports.s3.amazonaws.com/report.csv?signature=x"), true);
  assert.equal(isTrustedT212ReportUrl("https://trading212-reports.s3.eu-west-1.amazonaws.com/report.csv?X-Amz-Signature=x"), true);
  assert.equal(isTrustedT212ReportUrl("https://trading212-reports.s3-us-east-1.amazonaws.com/report.csv?signature=x"), true);
  assert.equal(isTrustedT212ReportUrl("https://tzswiy3zk5dms05cfeo.s3.eu-central-1.amazonaws.com/report.csv?X-Amz-Signature=x"), true);
  assert.equal(isTrustedT212ReportUrl("https://another-valid-bucket.s3.amazonaws.com/report.csv?signature=x"), true);
  assert.equal(isTrustedT212ReportUrl("https://s3.eu-west-1.amazonaws.com/trading212-reports/report.csv?signature=x"), true);
  assert.equal(isTrustedT212ReportUrl("http://trading212-reports.s3.amazonaws.com/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://evil.example/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://trading212-reports.s3.amazonaws.com.evil.example/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://trading212-reports.s3.eu-central-1.amazonaws.com.evil.example/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://bad_bucket.s3.eu-central-1.amazonaws.com/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://bad..bucket.s3.eu-central-1.amazonaws.com/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://1.2.3.4.s3.eu-central-1.amazonaws.com/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://s3.eu-central-1.amazonaws.com/attacker-bucket/report.csv"), false);
  assert.equal(isTrustedT212ReportUrl("https://user:pass@trading212-reports.s3.amazonaws.com/report.csv"), false);
});

test("rejects unsupported HTTP methods before making upstream calls", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error("Unexpected upstream call"); };
  try {
    const res = makeResponse();
    await t212Handler({ method: "PUT", headers: {}, query: {} }, res);
    assert.equal(res.statusCode, 405);
    assert.equal(res.headers.Allow, "GET, POST");
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("requires the owner session before contacting Trading 212", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; throw new Error("Unexpected upstream call"); };
    try {
      const res = makeResponse();
      await t212Handler({ method: "POST", headers: {}, body: { action: "request" } }, res);
      assert.equal(res.statusCode, 401);
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("creates a read-only CSV export with all four documented data sections", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    let requested = null;
    globalThis.fetch = async (url, options) => {
      requested = { url: String(url), options };
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ reportId: 7351 })
      };
    };
    try {
      const req = makeOwnerRequest("POST", {
        action: "request",
        timeFrom: "2025-01-01T00:00:00Z",
        timeTo: "2025-12-31T23:59:59Z"
      });
      const res = makeResponse();
      await t212Handler(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.reportId, 7351);
      assert.equal(res.body.status, "Queued");
      assert.equal(requested.url, "https://live.trading212.com/api/v0/equity/history/exports");
      assert.equal(requested.options.method, "POST");
      assert.equal(requested.options.redirect, "error");
      assert.match(requested.options.headers.Authorization, /^Basic /);
      assert.doesNotMatch(requested.options.headers.Authorization, /private-api-key|private-api-secret/);
      const payload = JSON.parse(requested.options.body);
      assert.deepEqual(payload.dataIncluded, {
        includeDividends: true,
        includeInterest: true,
        includeOrders: true,
        includeTransactions: true
      });
      assert.equal(payload.timeFrom, "2025-01-01T00:00:00.000Z");
      assert.equal(payload.timeTo, "2025-12-31T23:59:59.000Z");
      assert.doesNotMatch(JSON.stringify(res.body), /private-api-key|private-api-secret/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("returns a clear permission error when Trading 212 denies CSV exports", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 403,
      headers: { get: () => null }
    });
    try {
      const res = makeResponse();
      await t212Handler(makeOwnerRequest("POST", {
        action: "request",
        timeFrom: "2025-01-01T00:00:00Z",
        timeTo: "2025-12-31T23:59:59Z"
      }), res);
      assert.equal(res.statusCode, 403);
      assert.match(res.body.error, /permiso.*exportaciones históricas/i);
      assert.doesNotMatch(JSON.stringify(res.body), /private-api-key|private-api-secret/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("does not fetch a report file until Trading 212 marks the report as Finished", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url: String(url), options });
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => [{ reportId: 7351, status: "Processing" }]
      };
    };
    try {
      const res = makeResponse();
      await t212Handler(makeOwnerRequest("POST", {
        action: "download",
        reportId: 7351
      }), res);

      assert.equal(res.statusCode, 202);
      assert.equal(res.body.status, "Processing");
      assert.equal(res.headers["Retry-After"], "60");
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "https://live.trading212.com/api/v0/equity/history/exports");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("downloads the CSV only from the trusted Trading 212 reports host after completion", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    const csv = "Action,Time,ID\\r\\nDEPOSIT,2025-01-01T00:00:00Z,123\\r\\n";
    globalThis.fetch = async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url) === "https://live.trading212.com/api/v0/equity/history/exports") {
        return {
          ok: true,
          status: 200,
          headers: { get: () => null },
          json: async () => [{
            reportId: 7351,
            status: "Finished",
            downloadLink: "https://trading212-reports.s3.amazonaws.com/report.csv?signature=test"
          }]
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => String(Buffer.byteLength(csv)) },
        arrayBuffer: async () => Buffer.from(csv)
      };
    };
    try {
      const res = makeResponse();
      await t212Handler(makeOwnerRequest("POST", {
        action: "download",
        reportId: 7351
      }), res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.headers["Content-Type"], "text/csv; charset=utf-8");
      assert.match(res.headers["Content-Disposition"], /trading212-history-7351\.csv/);
      assert.equal(Buffer.from(res.sent).toString("utf8"), csv);
      assert.equal(calls.length, 2);
      assert.equal(calls[1].url, "https://trading212-reports.s3.amazonaws.com/report.csv?signature=test");
      assert.equal(calls[1].options.redirect, "error");
      assert.equal(calls[1].options.headers.Authorization, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("blocks untrusted report URLs and does not make the second request", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => [{
          reportId: 7351,
          status: "Finished",
          downloadLink: "https://evil.example/steal"
        }]
      };
    };
    try {
      const res = makeResponse();
      await t212Handler(makeOwnerRequest("POST", {
        action: "download",
        reportId: 7351
      }), res);

      assert.equal(res.statusCode, 502);
      assert.match(res.body.error, /bloqueado por seguridad/i);
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("rejects browser-supplied Trading 212 credentials", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; throw new Error("Unexpected upstream call"); };
    try {
      const res = makeResponse();
      await t212Handler(makeOwnerRequest("POST", {
        action: "request",
        timeFrom: "2025-01-01T00:00:00Z",
        timeTo: "2025-12-31T23:59:59Z"
      }, { "x-t212-key": "client-secret" }), res);

      assert.equal(res.statusCode, 400);
      assert.equal(calls, 0);
      assert.doesNotMatch(JSON.stringify(res.body), /client-secret/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});


test("rejects unknown export actions without contacting Trading 212", async () => {
  await withEnv({ ...env, ...t212Env }, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; throw new Error("Unexpected upstream call"); };
    try {
      const res = makeResponse();
      await t212Handler(makeOwnerRequest("POST", { action: "delete" }), res);
      assert.equal(res.statusCode, 400);
      assert.match(res.body.error, /Acción de exportación no válida/);
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});


test("serves protected ECB daily reference rates through the ECB-pinned provider endpoint", async () => {
  await withEnv(env, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls += 1;
      const parsed = new URL(String(url));
      assert.equal(parsed.origin, "https://api.frankfurter.dev");
      assert.equal(parsed.pathname, "/v2/providers/ecb/rates");
      assert.equal(parsed.searchParams.get("base"), "EUR");
      assert.equal(parsed.searchParams.get("quotes"), "GBP,HUF,USD");
      assert.equal(parsed.searchParams.get("from"), "2026-01-01");
      assert.equal(parsed.searchParams.get("to"), "2026-01-05");
      assert.equal(options?.headers?.Accept, "application/json");
      return {
        ok: true,
        status: 200,
        json: async () => [
          { date: "2026-01-02", base: "EUR", quote: "USD", rate: 1.17 },
          { date: "2026-01-05", base: "EUR", quote: "USD", rate: 1.16 },
          { date: "2026-01-02", base: "EUR", quote: "GBP", rate: 0.86 },
          { date: "2026-01-05", base: "EUR", quote: "GBP", rate: 0.85 },
          { date: "2026-01-02", base: "EUR", quote: "HUF", rate: 365.2 },
          { date: "2026-01-05", base: "EUR", quote: "HUF", rate: 366.1 }
        ]
      };
    };
    try {
      const req = makeOwnerRequest("GET");
      req.query = {
        section: "historical-fx",
        base: "EUR",
        currencies: "USD,GBP,HUF",
        from: "2026-01-01",
        to: "2026-01-05"
      };
      const res = makeResponse();
      await t212Handler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.ok, true);
      assert.equal(res.body.source, "ECB_EXR_DAILY_REFERENCE");
      assert.equal(res.body.transport, "FRANKFURTER_ECB_PROVIDER");
      assert.equal(res.body.rateConvention, "unidades de divisa por 1 EUR");
      assert.equal(res.body.rates.USD[0].unitsPerEur, 1.17);
      assert.equal(res.body.rates.GBP[1].unitsPerEur, 0.85);
      assert.equal(res.body.rates.HUF[0].unitsPerEur, 365.2);
      assert.deepEqual(res.body.unavailableCurrencies, []);
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("keeps currencies without ECB observations explicitly unavailable instead of inventing rates", async () => {
  await withEnv(env, async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => [
        { date: "2026-01-02", base: "EUR", quote: "USD", rate: 1.17 }
      ]
    });
    try {
      const req = makeOwnerRequest("GET");
      req.query = {
        section: "historical-fx",
        base: "EUR",
        currencies: "USD,GBP",
        from: "2026-01-01",
        to: "2026-01-05"
      };
      const res = makeResponse();
      await t212Handler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.rates.USD[0].unitsPerEur, 1.17);
      assert.equal(res.body.rates.GBP, undefined);
      assert.deepEqual(res.body.unavailableCurrencies, [
        "GBP: el BCE no publicó observaciones dentro del rango solicitado"
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("returns actionable provider diagnostics when the ECB reference service cannot be reached", async () => {
  await withEnv(env, async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ message: "service temporarily unavailable" })
    });
    try {
      const req = makeOwnerRequest("GET");
      req.query = {
        section: "historical-fx",
        base: "EUR",
        currencies: "USD",
        from: "2026-01-01",
        to: "2026-01-05"
      };
      const res = makeResponse();
      await t212Handler(req, res);
      assert.equal(res.statusCode, 502);
      assert.equal(res.body.ok, false);
      assert.equal(res.body.source, "ECB_EXR_DAILY_REFERENCE");
      assert.match(res.body.warnings[0], /HTTP 503/);
      assert.match(res.body.warnings[0], /temporarily unavailable/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("validates the historical FX request before contacting the ECB", async () => {
  await withEnv(env, async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; throw new Error("No debe llamar al BCE"); };
    try {
      const req = makeOwnerRequest("GET");
      req.query = {
        section: "historical-fx",
        base: "EUR",
        currencies: "ABC",
        from: "2026-01-01",
        to: "2026-12-28"
      };
      const res = makeResponse();
      await t212Handler(req, res);
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.ok, false);
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
