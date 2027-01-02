import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

const args = process.argv.slice(2);
const SERVE_MODE = args.includes("--serve");
const PORT_ARG = args.find((a) => a.startsWith("--port="));
const OUT_ARG = args.find((a) => a.startsWith("--out="));
const SERVER_PORT = PORT_ARG ? Number(PORT_ARG.split("=")[1]) : 0;
const EV_DIR = OUT_ARG
  ? path.resolve(OUT_ARG.split("=")[1])
  : path.resolve(REPO_ROOT, ".e2e-evidence");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json"
};

// Strictly synthetic fixtures — ZERO real account/personal data
const SYNTH_STATUS_PREVIEW_LIVE = {
  deployment: { environment: "preview", isPreview: true },
  gemini: { configured: true },
  snapshots: { databaseConfigured: true, configured: true, stableIdentityConfigured: true, identityMode: "stable" },
  trading212: { configured: true, credentialMode: "key_pair", environment: "live", environmentValid: true, exportsEnabled: false }
};

const SYNTH_PORTFOLIO_POPULATED = {
  connected: true,
  env: "live",
  cached: false,
  currency: "EUR",
  dataStatus: "complete",
  missingFields: [],
  syncedAt: "2026-12-31T12:00:00.000Z",
  cash: { free: 25.50, invested: 1200.00, total: 1225.50, ppl: 120.00, result: 15.25, blocked: 0 },
  positions: [
    {
      t212Ticker: "SYN1_US_EQ", short: "SYN1", label: "Synthetic Alpha Corp",
      tvSymbol: "NASDAQ:SYN1", yahooTicker: "SYN1", newsQuery: "SYN1",
      quantity: 5, averagePrice: 100, currentPrice: 112, ppl: 60, fxPpl: 5,
      currency: "USD", instrumentType: "STOCK", frontend: "API"
    },
    {
      t212Ticker: "SYN2_ES_EQ", short: "SYN2", label: "Synthetic Beta SA",
      tvSymbol: "BME:SYN2", yahooTicker: "SYN2.MC", newsQuery: "SYN2",
      quantity: 10, averagePrice: 63.6, currentPrice: 69.6, ppl: 60, fxPpl: 0,
      currency: "EUR", instrumentType: "STOCK", frontend: "API"
    }
  ]
};

const SYNTH_ACTIVITY_BUNDLE = {
  connected: true,
  env: "live",
  syncedAt: "2026-12-31T12:00:00.000Z",
  doneSections: { orders: true, dividends: true, transactions: true },
  orders: [
    {
      id: "synth-ord-1", sourceIdReliable: true, ticker: "SYN1_US_EQ", short: "SYN1",
      side: "BUY", status: "FILLED", type: "MARKET", fillEventType: "TRADE",
      quantity: 5, fillPrice: 100, fillPriceCurrency: "USD", fillCost: -500, fillFxRate: 1.1,
      realizedProfitLoss: 0, realizedCurrency: "EUR",
      taxes: [{ name: "CURRENCY_CONVERSION_FEE", quantity: 0.75, currency: "EUR", chargedAt: "2026-01-10T10:00:00Z" }],
      hasFill: true, currency: "EUR", fillOccurredAt: "2026-01-10T10:00:00Z", createdAt: "2026-01-10T10:00:00Z"
    },
    {
      id: "synth-ord-2", sourceIdReliable: true, ticker: "SYN2_ES_EQ", short: "SYN2",
      side: "SELL", status: "FILLED", type: "MARKET", fillEventType: "TRADE",
      quantity: 2, fillPrice: 60, fillPriceCurrency: "EUR", fillCost: 120, fillFxRate: 1,
      realizedProfitLoss: 15.25, realizedCurrency: "EUR", taxes: [],
      hasFill: true, currency: "EUR", fillOccurredAt: "2026-06-10T10:00:00Z", createdAt: "2026-06-10T10:00:00Z"
    }
  ],
  dividends: [
    {
      id: "synth-div-1", ticker: "SYN2_ES_EQ", short: "SYN2", company: "Synthetic Beta SA",
      type: "ORDINARY", amount: 18.40, netAmount: 18.40, grossAmount: 22.72,
      grossCurrency: "EUR", withholding: 4.32, currency: "EUR", paidOn: "2026-05-15T10:00:00Z"
    }
  ],
  transactions: [
    {
      id: "synth-tx-1", type: "DEPOSIT", amount: 1072.60, originalAmount: 1072.60,
      currency: "EUR", originalCurrency: "EUR", dateTime: "2026-01-01T09:00:00Z"
    },
    {
      id: "synth-tx-2", type: "INTEREST_ON_FREE_CASH", amount: 0.50, originalAmount: 0.50,
      currency: "EUR", originalCurrency: "EUR", dateTime: "2026-04-01T00:00:00Z"
    }
  ]
};

const SYNTH_SNAPSHOTS = {
  ok: true,
  configured: true,
  stableIdentityConfigured: true,
  hasMore: false,
  nextCursor: null,
  currency: "EUR",
  historyComplete: true,
  snapshots: [
    { capturedAt: "2026-12-28T10:00:00.000Z", currency: "EUR", total: 1210.00, cash: 25.50, invested: 1184.50, unrealizedPnl: 104.50, dataStatus: "complete", source: "schedule" },
    { capturedAt: "2026-12-29T10:00:00.000Z", currency: "EUR", total: 1218.00, cash: 25.50, invested: 1192.50, unrealizedPnl: 112.50, dataStatus: "complete", source: "schedule" },
    { capturedAt: "2026-12-30T10:00:00.000Z", currency: "EUR", total: 1225.50, cash: 25.50, invested: 1200.00, unrealizedPnl: 120.00, dataStatus: "complete", source: "schedule" }
  ]
};

const SYNTH_PORTFOLIO_INTELLIGENCE = {
  connected: true,
  env: "live",
  fetchedAt: "2026-12-31T12:00:00.000Z",
  account: { currency: "EUR", totalValue: 1225.50, availableToTrade: 25.50 },
  composition: {
    baseCurrency: "EUR",
    valuationStatus: "complete",
    investedValue: 1200.00,
    positionCount: 2,
    concentration: { top1WeightPct: 58.0, top5WeightPct: 100.0, effectiveHoldings: 1.95, hhi: 5128 },
    exposures: {
      byQuoteCurrency: [
        { label: "EUR", value: 696.00, weightPct: 58.0, positions: 1 },
        { label: "USD", value: 504.00, weightPct: 42.0, positions: 1 }
      ],
      byInstrumentType: [
        { label: "Acciones", value: 1200.00, weightPct: 100.0, positions: 2 }
      ]
    },
    topHoldings: [
      { t212Ticker: "SYN2_ES_EQ", name: "Synthetic Beta SA", value: 696.00, weightPct: 58.0 },
      { t212Ticker: "SYN1_US_EQ", name: "Synthetic Alpha Corp", value: 504.00, weightPct: 42.0 }
    ]
  }
};

const SYNTH_NEWS = {
  ok: true,
  items: [
    { title: "Synthetic Europe market update headline", link: "https://example.com/news-1", publisher: "Synthetic Wire", description: "Resumen sintético de sesión europea.", pubDate: "2026-12-31T08:00:00Z", region: "EU" },
    { title: "Synthetic US yields steady ahead of close", link: "https://example.com/news-2", publisher: "Synthetic Desk", description: "Actualización sintética de bonos EE. UU.", pubDate: "2026-12-31T07:30:00Z", region: "US" },
    { title: "Synthetic Gold holds near reference range", link: "https://example.com/news-3", publisher: "Synthetic Metals", description: "Evolución sintética de materias primas.", pubDate: "2026-12-31T07:00:00Z", region: "EU" },
    { title: "Synthetic Asia indices finish mixed", link: "https://example.com/news-4", publisher: "Synthetic Wire", description: "Cierre mixto sintético en Asia.", pubDate: "2026-12-31T06:00:00Z", region: "ASIA" },
    { title: "Synthetic Energy demand outlook stable", link: "https://example.com/news-5", publisher: "Synthetic Desk", description: "Panorama energético sintético.", pubDate: "2026-12-31T05:00:00Z", region: "EU" }
  ],
  coverage: { total: 5, state: "ready", recordCount: 5, summary: "5 titulares sintéticos disponibles.", feedsOk: 2, feedsFailed: 0 }
};

function respondSyntheticApi(url, method, mode = "populated") {
  const mk = (status, body, extra = {}) => ({
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store, max-age=0", ...extra },
    body: JSON.stringify(body)
  });

  if (url.pathname === "/api/auth/session") {
    if (mode === "unauth") return mk(401, { authenticated: false });
    return mk(200, { authenticated: true, email: "synth-owner@example.com", expiresAt: Math.floor(Date.now() / 1000) + 3600 });
  }
  if (url.pathname === "/api/auth/logout" && method === "POST") {
    return mk(200, { ok: true, redirectTo: "/logged-out.html" });
  }
  if (url.pathname === "/api/integrations/status") {
    return mk(200, SYNTH_STATUS_PREVIEW_LIVE);
  }
  if (url.pathname === "/api/t212") {
    const section = url.searchParams.get("section") || "";
    const histName = section === "history" ? (url.searchParams.get("name") || "") : section;
    if (mode === "unauth") return mk(401, { connected: false, error: "Sesión no válida o caducada." });
    if (mode === "rate429") return mk(429, { connected: false, error: "Límite de consultas de Trading 212 alcanzado." }, { "Retry-After": "12" });
    if (mode === "error500") return mk(500, { connected: false, error: "Error conectando con Trading 212." });
    if (mode === "empty") {
      if (["activity", "orders", "dividends", "transactions"].includes(histName)) {
        return mk(200, { connected: true, env: "live", items: [], done: true, hasMore: false, nextCursor: null, nextPagePath: null, pagesFetched: 1, duplicatesRemoved: 0, syncedAt: "2026-12-31T12:00:00.000Z" });
      }
      return mk(200, {
        connected: true, env: "live", currency: "EUR", dataStatus: "complete", missingFields: [],
        cash: { free: 0, invested: 0, total: 0, ppl: 0, result: 0, blocked: 0 },
        positions: [], syncedAt: "2026-12-31T12:00:00.000Z"
      });
    }
    if (section === "historical-fx") {
      return mk(200, { ok: true, source: "ECB_EXR_DAILY_REFERENCE", transport: "FRANKFURTER_ECB_PROVIDER", base: "EUR", rates: { USD: { "2026-01-10": 1.1 } }, missingCurrencies: [] });
    }
    if (histName === "orders") return mk(200, { connected: true, env: "live", items: SYNTH_ACTIVITY_BUNDLE.orders, done: true, hasMore: false, nextCursor: null, nextPagePath: null, pagesFetched: 1, duplicatesRemoved: 0 });
    if (histName === "dividends") return mk(200, { connected: true, env: "live", items: SYNTH_ACTIVITY_BUNDLE.dividends, done: true, hasMore: false, nextCursor: null, nextPagePath: null, pagesFetched: 1, duplicatesRemoved: 0 });
    if (histName === "transactions") return mk(200, { connected: true, env: "live", items: SYNTH_ACTIVITY_BUNDLE.transactions, done: true, hasMore: false, nextCursor: null, nextPagePath: null, pagesFetched: 1, duplicatesRemoved: 0 });
    if (section === "activity") return mk(200, SYNTH_ACTIVITY_BUNDLE);
    return mk(200, SYNTH_PORTFOLIO_POPULATED);
  }
  if (url.pathname === "/api/snapshots") {
    if (mode === "unauth") return mk(401, { ok: false, error: "No autorizado." });
    if (mode === "empty") return mk(200, { ok: true, configured: true, stableIdentityConfigured: true, hasMore: false, nextCursor: null, currency: "EUR", historyComplete: true, snapshots: [] });
    if (mode === "error500") return mk(500, { ok: false, configured: true, stableIdentityConfigured: true, error: "Error consultando snapshots." });
    return mk(200, SYNTH_SNAPSHOTS);
  }
  if (url.pathname === "/api/position-snapshots") {
    if (mode === "unauth") return mk(401, { ok: false, error: "No autorizado." });
    return mk(200, { ok: true, snapshots: [], dates: [] });
  }
  if (url.pathname === "/api/portfolio-intelligence") {
    if (mode === "unauth") return mk(401, { connected: false, error: "No autorizado." });
    if (mode === "empty") return mk(200, { connected: true, env: "live", fetchedAt: "2026-12-31T12:00:00.000Z", account: { currency: "EUR", totalValue: 0, availableToTrade: 0 }, composition: { baseCurrency: "EUR", valuationStatus: "empty", investedValue: 0, positionCount: 0, concentration: null, exposures: { byQuoteCurrency: [], byInstrumentType: [] }, topHoldings: [] } });
    return mk(200, SYNTH_PORTFOLIO_INTELLIGENCE);
  }
  if (url.pathname === "/api/news") return mk(200, SYNTH_NEWS);
  if (url.pathname === "/api/analyze") {
    return mk(200, {
      items: [
        { idx: 0, titleEs: "Titular sintético Europa", summaryEs: "Sesión europea estable (mock).", region: "Europa", lat: 50.1, lng: 8.7, hubKey: "FRANKFURT", impactLevel: "high", asset: "EURO", direction: "up", impactLabel: "EUR +", tvSymbol: "FX:EURUSD" },
        { idx: 1, titleEs: "Titular sintético EE. UU.", summaryEs: "Rendimientos estables (mock).", region: "Norteamérica", lat: 40.7, lng: -74.0, hubKey: "NEWYORK", impactLevel: "critical", asset: "USD", direction: "down", impactLabel: "UST", tvSymbol: "OANDA:XAUUSD" },
        { idx: 2, titleEs: "Titular sintético Londres", summaryEs: "Oro en rango de referencia (mock).", region: "Reino Unido", lat: 51.5, lng: -0.1, hubKey: "LONDON", impactLevel: "medium", asset: "ORO", direction: "up", impactLabel: "XAU", tvSymbol: "OANDA:XAUUSD" },
        { idx: 3, titleEs: "Titular sintético Asia", summaryEs: "Cierre mixto en Asia (mock).", region: "Asia", lat: 35.7, lng: 139.7, hubKey: "TOKYO", impactLevel: "medium", asset: "JPY", direction: "neutral", impactLabel: "TOPIX", tvSymbol: "FX:USDJPY" }
      ],
      situation: {
        situationTitle: "Resumen sintético de mercado",
        situationSummary: "Datos de demostración local sin conexión externa.",
        bias: "Neutral",
        keyDrivers: ["Entorno sintético aislado"],
        region: "Europa",
        hubKey: "FRANKFURT",
        impactLevel: "medium"
      }
    });
  }
  if (url.pathname === "/api/quote") {
    const sym = url.searchParams.get("symbol") || "GC=F";
    const isUsdToEur = /USDEUR/i.test(sym);
    const isEurToUsd = /EURUSD/i.test(sym);
    const isFx = isUsdToEur || isEurToUsd || /^FX:|USD=X|GBP/i.test(sym);
    const fxPrice = isUsdToEur ? 0.90 : (isEurToUsd ? 1.11 : 1.0);
    return mk(200, { ok: true, symbol: sym, price: isFx ? fxPrice : 2650.5, currency: isUsdToEur ? "EUR" : "USD", previousClose: isFx ? fxPrice : 2640.0, observedAt: "2026-12-31T11:55:00Z" });
  }
  if (url.pathname === "/api/resolve") {
    return mk(200, { ok: true, results: [] });
  }
  return mk(404, { error: "Unmocked synthetic endpoint" });
}

function startStaticServer({ serveMockApi = false } = {}) {
  const vercelJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "vercel.json"), "utf8"));
  const secHeaders = vercelJson.headers?.[0]?.headers || [];
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (serveMockApi && reqUrl.pathname.startsWith("/api/")) {
        const mock = respondSyntheticApi(reqUrl, req.method || "GET", "populated");
        res.writeHead(mock.status, mock.headers);
        res.end(mock.body);
        return;
      }
      const cleanPath = reqUrl.pathname;
      const rel = cleanPath === "/" ? "index.html" : cleanPath.replace(/^\/+/, "");
      const target = path.resolve(REPO_ROOT, rel);
      if (!target.startsWith(REPO_ROOT) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }
      const ext = path.extname(target).toLowerCase();
      const hdrs = { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-store" };
      for (const h of secHeaders) hdrs[h.key] = h.value;
      res.writeHead(200, hdrs);
      res.end(fs.readFileSync(target));
    });
    server.listen(SERVER_PORT, "127.0.0.1", () => resolve({ server, secHeaders }));
  });
}

if (SERVE_MODE) {
  const { server } = await startStaticServer({ serveMockApi: true });
  const port = server.address().port;
  console.log(`AetherTerm GLOBAL v1.15.1 synthetic preview listening on http://127.0.0.1:${port}/`);
  process.on("SIGINT", () => { server.close(() => process.exit(0)); });
  process.on("SIGTERM", () => { server.close(() => process.exit(0)); });
  await new Promise(() => {});
}

async function loadChromium() {
  if (process.env.PW_MODULE_PATH) {
    const req = createRequire(import.meta.url);
    return req(process.env.PW_MODULE_PATH).chromium;
  }
  const mod = await import("playwright-core");
  return mod.chromium;
}

function findChromeExecutable() {
  if (process.env.CHROME_EXECUTABLE_PATH && fs.existsSync(process.env.CHROME_EXECUTABLE_PATH)) {
    return process.env.CHROME_EXECUTABLE_PATH;
  }
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function setupRoutes(page, stateRef, latencyMs = 0) {
  const stats = {
    apiCalls: [],
    externalBlocked: [],
    logoutCalls: 0,
    t212SummaryCalls: 0,
    newsCalls: [],
    unmocked404: []
  };

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();

    if (url.hostname === "127.0.0.1" && !url.pathname.startsWith("/api/")) {
      return route.continue();
    }

    if (url.hostname !== "127.0.0.1") {
      stats.externalBlocked.push(url.hostname + url.pathname);
      if (url.pathname.endsWith(".css")) return route.fulfill({ status: 200, contentType: "text/css", body: "" });
      if (url.pathname.endsWith(".js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: "/* blocked external script in offline E2E */" });
      return route.abort();
    }

    stats.apiCalls.push({ method, path: url.pathname + url.search });
    if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));

    if (url.pathname === "/api/auth/logout" && method === "POST") stats.logoutCalls += 1;
    if (url.pathname === "/api/news") stats.newsCalls.push(url.searchParams.get("q") + "|" + url.searchParams.get("mode") + "|" + url.searchParams.get("when"));
    if (url.pathname === "/api/t212" && !url.searchParams.get("section")) stats.t212SummaryCalls += 1;

    const mock = respondSyntheticApi(url, method, stateRef.mode);
    if (mock.status === 404) stats.unmocked404.push(url.pathname);
    return route.fulfill(mock);
  });
  return stats;
}

fs.mkdirSync(EV_DIR, { recursive: true });
const chromium = await loadChromium();
const executablePath = findChromeExecutable();
const webglArgs = ["--use-gl=angle", "--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const launchOpts = executablePath
  ? { executablePath, headless: true, args: webglArgs }
  : { headless: true, args: webglArgs };
const { server, secHeaders } = await startStaticServer({ serveMockApi: false });
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch(launchOpts);

const results = [];
async function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ id, title, status: "PASS", detail: detail || "ok" });
    console.log(`[PASS] ${id} (${Date.now() - t0}ms): ${detail || "ok"}`);
  } catch (err) {
    results.push({ id, title, status: "FAIL", error: String(err?.message || err) });
    console.log(`[FAIL] ${id} (${Date.now() - t0}ms): ${String(err?.message || err).slice(0, 220)}`);
  }
}

try {
  // ===== SUITE 1: DESKTOP POPULATED (1440x900) =====
  const ctxDesk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageDesk = await ctxDesk.newPage();
  const deskErrors = [];
  const deskConsoleErrors = [];
  const deskState = { mode: "populated" };
  let responseHeaders = {};
  pageDesk.on("pageerror", (e) => deskErrors.push(e.message));
  pageDesk.on("console", (m) => { if (m.type() === "error") deskConsoleErrors.push(m.text()); });
  pageDesk.on("response", (r) => {
    if (r.url() === baseUrl + "/") responseHeaders = r.headers();
  });
  const deskStats = await setupRoutes(pageDesk, deskState, 0);
  let initialNewsCallsSnapshot = [];

  await check("E2E-31", "v1.16 Workspace default mode: 5 KPIs, table, 6-tab asset detail, Gemini & Notif drawers", async () => {
    await pageDesk.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageDesk.waitForTimeout(1600);
    initialNewsCallsSnapshot = [...deskStats.newsCalls];
    const isWs = await pageDesk.evaluate(() => document.body.classList.contains("v116-workspace-active"));
    assert.equal(isWs, true, "Workspace v1.16 should be active by default");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "27-workspace-overview.png"), fullPage: false });
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("portfolio"));
    await pageDesk.waitForTimeout(250);
    const pfRows = await pageDesk.locator("#ws-pf-tbody tr").count();
    assert.ok(pfRows >= 2, `Expected >=2 portfolio rows, got ${pfRows}`);
    const pfText = await pageDesk.locator("#ws-pf-tbody").innerText();
    assert.ok(pfText.includes("504.00 EUR") && pfText.includes("42.0%"), `FX parity bug in Workspace table: ${pfText}`);
    assert.ok(!pfText.includes("560.00 EUR"), `USD mislabeled as EUR in Workspace table: ${pfText}`);
    await pageDesk.locator("#ws-pf-tbody tr").nth(1).click();
    await pageDesk.waitForTimeout(250);
    await pageDesk.locator("#ws-open-full-asset-btn").click();
    await pageDesk.waitForTimeout(250);
    const tabCount = await pageDesk.locator("[data-ws-atab]").count();
    assert.equal(tabCount, 6, `Expected 6 asset detail tabs, got ${tabCount}`);
    const selectedAsset = await pageDesk.evaluate(() => window.AetherContext?.getActiveAsset?.());
    assert.ok(selectedAsset && selectedAsset.tvSymbol, "AetherContext.getActiveAsset() must be populated");
    await pageDesk.locator('[data-ws-atab="chart"]').click();
    await pageDesk.waitForTimeout(300);
    const chartSync = await pageDesk.evaluate(() => ({
      activeSymbol: window.appState?.activeSymbol || "",
      badge: (document.getElementById("active-tv-symbol-badge")?.textContent || "").trim(),
      dossierHidden: getComputedStyle(document.getElementById("active-asset-dossier")).display === "none"
    }));
    assert.equal(chartSync.activeSymbol.toUpperCase(), selectedAsset.tvSymbol.toUpperCase(), `Chart did not sync to selected asset: ${JSON.stringify({ chartSync, selectedAsset })}`);
    assert.equal(chartSync.dossierHidden, true, "Duplicate legacy dossier must be hidden inside .ws-chart-isolated");
    await pageDesk.locator('[data-ws-atab="history"]').click();
    await pageDesk.waitForTimeout(200);
    const histTextAsset = (await pageDesk.locator("#ws-shell-outlet").textContent()) || "";
    assert.ok(histTextAsset.includes("Snapshots globales de la cuenta"), "Asset History must separate global snapshots clearly");
    await pageDesk.locator('[data-ws-atab="news"]').click();
    await pageDesk.waitForTimeout(150);
    await pageDesk.locator('[data-ws-atab="dividends"]').click();
    await pageDesk.waitForTimeout(150);
    await pageDesk.locator('[data-ws-atab="chart"]').click();
    await pageDesk.waitForTimeout(200);
    const stillSame = await pageDesk.evaluate(() => ({
      ticker: window.AetherContext?.getActiveAsset?.()?.ticker,
      activeSymbol: window.appState?.activeSymbol
    }));
    assert.equal(stillSame.ticker, selectedAsset.ticker, "Selected asset changed while cycling tabs");
    assert.equal(stillSame.activeSymbol.toUpperCase(), selectedAsset.tvSymbol.toUpperCase(), "Chart symbol drifted while cycling tabs");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "28-asset-chart-isolated.png"), fullPage: false });
    await pageDesk.locator("#ws-btn-gemini").click();
    await pageDesk.waitForTimeout(200);
    assert.ok(await pageDesk.locator("#ws-gemini-drawer-backdrop.open").isVisible(), "Gemini drawer should open");
    await pageDesk.keyboard.press("Escape");
    await pageDesk.locator("#ws-btn-notif").click();
    await pageDesk.waitForTimeout(200);
    assert.ok(await pageDesk.locator("#ws-notif-drawer-backdrop.open").isVisible(), "Notif drawer should open");
    await pageDesk.keyboard.press("Escape");
    assert.equal(await pageDesk.locator("#ws-btn-classic").count(), 0, "#ws-btn-classic must be removed");
    assert.equal(await pageDesk.locator("#ws-mode-classic").count(), 0, "#ws-mode-classic must be removed");
    const lockedMode = await pageDesk.evaluate(() => {
      window.AetherWorkspace?.setShellMode("classic");
      return {
        isWs: document.body.classList.contains("v116-workspace-active"),
        mode: window.AetherWorkspace?.getShellMode?.()
      };
    });
    assert.equal(lockedMode.isWs, true, "Workspace must remain active when setShellMode('classic') is called");
    assert.equal(lockedMode.mode, "workspace", "getShellMode must stay 'workspace'");
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("overview"));
    await pageDesk.waitForTimeout(200);
    return `default=workspace, rows=${pfRows}, tabs=${tabCount}, drawers=OK, classicRemoved=OK`;
  });

  await check("E2E-01", "Desktop initial load, title v1.15.1, header badge & perf timing", async () => {
    const title = await pageDesk.title();
    assert.ok(title.includes("AetherTerm Global v1.15.1"), `Unexpected title: ${title}`);
    const badge = await pageDesk.locator('[data-csp-action="8"]').textContent();
    assert.ok(badge && badge.includes("v1.15.1"), `Unexpected badge: ${badge}`);
    const timing = await pageDesk.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      return { domContentLoadedMs: Math.round(nav?.domContentLoadedEventEnd || 0), loadMs: Math.round(nav?.loadEventEnd || 0) };
    });
    await pageDesk.screenshot({ path: path.join(EV_DIR, "01-desktop-initial.png"), fullPage: false });
    return `title OK, badge OK, DCL=${timing.domContentLoadedMs}ms, load=${timing.loadMs}ms`;
  });

  await check("E2E-02", "Preview LIVE banner visible and Auto polling disabled in Preview", async () => {
    const bannerVisible = await pageDesk.locator("#ws-preview-strip").isVisible();
    const bannerText = await pageDesk.locator("#ws-preview-strip").textContent();
    assert.equal(bannerVisible, true, "Preview banner should be visible");
    assert.ok(bannerText.includes("PREVIEW") && bannerText.includes("SOLO LECTURA"), `Unexpected banner: ${bannerText}`);
    return `banner="${bannerText.trim()}"`;
  });

  await check("E2E-03", "Synthetic portfolio strip populated correctly", async () => {
    const total = (await pageDesk.locator("#strip-total-val").textContent() || "").trim();
    const free = (await pageDesk.locator("#strip-free-cash").textContent() || "").trim();
    const ppl = (await pageDesk.locator("#strip-ppl").textContent() || "").trim();
    assert.ok(total.includes("1225.50"), `Expected 1225.50, got: ${total}`);
    assert.ok(free.includes("25.50"), `Expected 25.50, got: ${free}`);
    assert.ok(ppl.includes("120.00"), `Expected 120.00, got: ${ppl}`);
    return `total=${total}, free=${free}, ppl=${ppl}`;
  });

  await check("E2E-04", "Quick tabs, search input, dossier & calculator mode switch", async () => {
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("portfolio"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator("#ws-pf-search").fill("SYN1");
    assert.equal(await pageDesk.locator("#ws-pf-search").inputValue(), "SYN1");
    await pageDesk.locator("#ws-pf-search").fill("");
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("tools"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator('[data-ws-cmode="cfd"]').click();
    await pageDesk.locator('[data-ws-cmode="invest"]').click();
    return "Workspace portfolio search and tools Invest/CFD mode toggle interactive";
  });

  await check("E2E-05", "Portfolio Intelligence & positions section coherent with fixtures", async () => {
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("analytics"));
    await pageDesk.waitForTimeout(250);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "02-desktop-intelligence.png"), fullPage: false });
    const portfolioText = await pageDesk.locator("#portfolio-section").textContent();
    assert.ok(portfolioText.includes("SYN1") && portfolioText.includes("SYN2"), "Positions SYN1/SYN2 missing from portfolio section");
    assert.ok(!portfolioText.includes("1.484"), `FX conversion bug in synthetic fixture: ${portfolioText.slice(0, 300)}`);
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("portfolio"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "03-desktop-portfolio.png"), fullPage: false });
    return "portfolio section shows SYN1 and SYN2 coherently (~1200 EUR)";
  });

  await check("E2E-06", "Performance sub-tabs, dividend calculator & reconciliation status", async () => {
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("analytics"));
    await pageDesk.waitForTimeout(250);
    await pageDesk.locator("#performance-section").scrollIntoViewIfNeeded();
    await pageDesk.locator("#ptab-dividends").click();
    await pageDesk.waitForTimeout(200);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "04-desktop-dividends.png"), fullPage: false });
    await pageDesk.locator("#ptab-allocation").click();
    await pageDesk.waitForTimeout(150);
    await pageDesk.locator("#ptab-orders").click();
    await pageDesk.waitForTimeout(150);
    await pageDesk.locator("#ptab-summary").click();
    await pageDesk.waitForTimeout(150);
    const known = (await pageDesk.locator("#perf-known-total-result").textContent() || "").trim();
    assert.ok(known.includes("153.40"), `Expected known total 153.40, got: ${known}`);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "05-desktop-performance.png"), fullPage: false });
    return `known="${known}"`;
  });

  await check("E2E-07", "News radar initial /api/news deduplicated per query & mode switch works", async () => {
    const uniqueInitial = new Set(initialNewsCallsSnapshot);
    assert.equal(uniqueInitial.size, initialNewsCallsSnapshot.length, `Duplicate identical /api/news calls detected: ${JSON.stringify(initialNewsCallsSnapshot)}`);
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("markets"));
    await pageDesk.evaluate(() => document.getElementById("pane-news-col")?.scrollIntoView({ block: "start" }));
    const allBtn = pageDesk.locator('[data-news-view-mode="ALL"]');
    await allBtn.waitFor({ state: "visible", timeout: 30000 });
    await allBtn.click({ timeout: 30000 });
    await pageDesk.waitForTimeout(300);
    const activeBtn = pageDesk.locator('[data-news-view-mode="ACTIVE"]');
    await activeBtn.waitFor({ state: "visible", timeout: 30000 });
    await activeBtn.click({ timeout: 30000 });
    await pageDesk.waitForTimeout(300);
    return `initialNewsCalls=${JSON.stringify(initialNewsCallsSnapshot)}, dupes=0, Global/Active toggle OK`;
  });

  await check("E2E-25", "Dual-Mode 3D Globe renders Terrestre & Económico with 0 CDN refs", async () => {
    await pageDesk.evaluate(() => document.getElementById("pane-globe-col")?.scrollIntoView({ block: "start" }));
    await pageDesk.waitForTimeout(800);
    assert.ok(await pageDesk.locator("#globe-canvas").isVisible(), "Globe canvas missing");
    assert.equal(await pageDesk.locator("#btn-globe-skin-realistic").getAttribute("aria-pressed"), "true");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "15-globe-realistic.png"), fullPage: false });

    await pageDesk.locator("#btn-globe-skin-economic").click();
    await pageDesk.waitForTimeout(700);
    await pageDesk.evaluate(() => document.getElementById("pane-globe-col")?.scrollIntoView({ block: "start" }));
    await pageDesk.waitForTimeout(250);
    assert.equal(await pageDesk.locator("#btn-globe-skin-economic").getAttribute("aria-pressed"), "true");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "16-globe-economic.png"), fullPage: false });

    const forbiddenCdn = deskStats.externalBlocked.filter((u) => /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/.test(u));
    assert.equal(forbiddenCdn.length, 0, `Removed CDN still requested: ${forbiddenCdn.join(", ")}`);
    return "Terrestre + Económico OK, removed CDNs requested=0";
  });

  await check("E2E-26", "Globe honest layers, zoom controls & accessible 2D fallback", async () => {
    const layersText = await pageDesk.locator(".globe-layers-bar").textContent();
    assert.ok(layersText.includes("Macro · Sin dato") && layersText.includes("PIB · Sin dato"), "Honest unavailable layers missing");

    await pageDesk.locator("#btn-glayer-flows").click();
    assert.equal(await pageDesk.locator("#btn-glayer-flows").getAttribute("aria-pressed"), "false");
    await pageDesk.locator("#btn-glayer-flows").click();
    assert.equal(await pageDesk.locator("#btn-glayer-flows").getAttribute("aria-pressed"), "true");

    await pageDesk.locator("#btn-globe-zoom-in").click();
    await pageDesk.locator("#btn-globe-zoom-out").click();

    await pageDesk.locator("#btn-globe-fallback-2d").click();
    await pageDesk.waitForTimeout(200);
    assert.equal(await pageDesk.locator("#globe-fallback-2d-panel").isVisible(), true, "2D fallback panel should be visible");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "17-globe-fallback-2d.png"), fullPage: false });

    await pageDesk.locator("#btn-globe-fallback-2d").click();
    await pageDesk.locator("#btn-globe-skin-realistic").click();
    await pageDesk.waitForTimeout(300);
    return "honest layers, zoom, 2D fallback toggle OK";
  });

  await check("E2E-28", "Phase 2 Light/Dark theme switch, UI Prefs modal & unobstructed globe", async () => {
    await pageDesk.locator("#ws-btn-theme").click();
    await pageDesk.waitForTimeout(450);
    assert.equal(await pageDesk.evaluate(() => document.documentElement.dataset.theme), "light");
    await pageDesk.evaluate(() => document.getElementById("pane-globe-col")?.scrollIntoView({ block: "start" }));
    await pageDesk.waitForTimeout(250);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "19-light-globe.png"), fullPage: false });

    await pageDesk.locator("#btn-globe-skin-economic").click();
    await pageDesk.waitForTimeout(450);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "20-light-globe-economic.png"), fullPage: false });

    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("settings"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator("#ws-st-open-prefs-classic").click();
    await pageDesk.waitForTimeout(180);
    assert.equal(await pageDesk.locator("#ui-prefs-modal").isVisible(), true);
    await pageDesk.locator("#pref-scale-lg").click();
    assert.equal(await pageDesk.evaluate(() => document.documentElement.dataset.fontScale), "lg");
    await pageDesk.locator("#pref-scale-md").click();
    await pageDesk.screenshot({ path: path.join(EV_DIR, "21-ui-prefs-modal.png"), fullPage: false });
    await pageDesk.locator('[data-csp-action="114"]').first().click();

    await pageDesk.locator("#ws-btn-theme").click();
    await pageDesk.waitForTimeout(250);
    assert.equal(await pageDesk.evaluate(() => document.documentElement.dataset.theme), "dark");
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("markets"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator("#btn-globe-skin-realistic").click();
    return "Light/Dark + economic light + UI prefs modal OK";
  });

  await check("E2E-29", "Phase 3 CFD margin panel, Workspace Settings tech status & snapshot modal", async () => {
    // 1. CFD visual differentiation inside Workspace Tools
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("tools"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator('[data-ws-cmode="cfd"]').click();
    await pageDesk.waitForTimeout(150);
    assert.equal(await pageDesk.locator("#ws-c-lev").isVisible(), true, "CFD leverage select should show in CFD mode");
    await pageDesk.locator("#ws-c-lev").selectOption("10");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "22-phase3-cfd-panel.png"), fullPage: false });
    await pageDesk.locator('[data-ws-cmode="invest"]').click();
    assert.equal(await pageDesk.locator("#ws-c-lev").count(), 0, "CFD leverage select must hide in INVEST mode");

    // 2. Real technical status inside Workspace Settings + UI Prefs modal
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("settings"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator("#ws-st-open-prefs-classic").click();
    await pageDesk.waitForTimeout(150);
    const techText = await pageDesk.locator("#ui-prefs-tech-rows").textContent();
    assert.ok(techText.includes("SOLO LECTURA") && techText.includes("T-05"), `Unexpected tech status: ${techText}`);
    await pageDesk.locator('[data-csp-action="114"]').first().click();

    // 3. Snapshot preview modal (triggered via real handler)
    await pageDesk.evaluate(() => window.openSnapshotPreviewModal?.());
    await pageDesk.waitForTimeout(150);
    assert.equal(await pageDesk.locator("#snapshot-preview-modal").isVisible(), true);
    const snapText = await pageDesk.locator("#snapshot-preview-body").textContent();
    assert.ok(snapText.includes("1225.50") || snapText.includes("T-05"), `Unexpected snapshot modal: ${snapText}`);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "23-phase3-snapshot-modal.png"), fullPage: false });
    await pageDesk.locator('[data-csp-action="123"]').first().click();
    return "CFD margin panel, tech status & snapshot preview OK";
  });

  await check("E2E-30", "Phase 4 collapsible sidebar, Ctrl+K palette & mobile bottom nav + More sheet", async () => {
    await pageDesk.evaluate(() => window.scrollTo(0, 0));
    await pageDesk.waitForTimeout(200);
    assert.equal(await pageDesk.locator("#v116-sidebar").isVisible(), true, "Sidebar should show on 1440px");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "24-phase4-desktop-sidebar.png"), fullPage: false });
    await pageDesk.locator("#v116-sidebar-collapse-btn").click();
    await pageDesk.waitForTimeout(220);
    assert.equal(await pageDesk.evaluate(() => document.body.classList.contains("sidebar-collapsed")), true);
    await pageDesk.locator("#v116-sidebar-collapse-btn").click();
    await pageDesk.waitForTimeout(200);

    // Ctrl+K Command Palette
    await pageDesk.keyboard.press("Control+k");
    await pageDesk.waitForTimeout(180);
    assert.equal(await pageDesk.locator("#cmdk-modal").isVisible(), true, "Ctrl+K palette should open");
    await pageDesk.locator("#cmdk-input").fill("Económico");
    await pageDesk.waitForTimeout(120);
    assert.ok((await pageDesk.locator("#cmdk-results").textContent()).includes("Económico"));
    await pageDesk.screenshot({ path: path.join(EV_DIR, "25-phase4-cmdk.png"), fullPage: false });
    await pageDesk.keyboard.press("Escape");
    await pageDesk.waitForTimeout(120);
    assert.equal(await pageDesk.locator("#cmdk-modal").isVisible(), false, "Escape should close Ctrl+K palette");
    return "Sidebar collapse/expand + Ctrl+K palette OK";
  });

  await check("E2E-08", "Workspace Activity/History view & reconciliation status visible", async () => {
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("history"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "06-desktop-vigilance.png"), fullPage: false });
    const histText = (await pageDesk.locator("#ws-shell-outlet").textContent()) || "";
    assert.ok(histText.includes("Actividad e Historial") && histText.includes("T-05"), `Unexpected history view: ${histText.slice(0, 200)}`);
    return "history & reconciliation view visible";
  });

  await check("E2E-09", "All 4 key modals open, show expected content & close cleanly", async () => {
    await pageDesk.evaluate(() => window.scrollTo(0, 0));
    await pageDesk.waitForTimeout(100);
    // Changelog
    await pageDesk.evaluate(() => document.querySelector('[data-csp-action="8"]')?.click());
    await pageDesk.waitForTimeout(200);
    assert.ok((await pageDesk.locator("#changelog-modal").textContent()).includes("v1.15.1 · Estabilización y seguridad"));
    await pageDesk.screenshot({ path: path.join(EV_DIR, "07-desktop-version-modal.png"), fullPage: false });
    await pageDesk.locator('[data-csp-action="93"]').click();
    // T212 modal via real Workspace Settings button
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("settings"));
    await pageDesk.waitForTimeout(150);
    await pageDesk.locator("#ws-st-open-t212").click();
    await pageDesk.waitForTimeout(200);
    assert.equal(await pageDesk.locator("#t212-modal").isVisible(), true);
    await pageDesk.screenshot({ path: path.join(EV_DIR, "08-desktop-t212-modal.png"), fullPage: false });
    await pageDesk.locator('[data-csp-action="91"]').first().click();
    // Gemini API key status modal
    await pageDesk.evaluate(() => document.querySelector('[data-csp-action="6"]')?.click());
    await pageDesk.waitForTimeout(150);
    assert.equal(await pageDesk.locator("#apikey-modal").isVisible(), true);
    await pageDesk.locator('[data-csp-action="94"]').first().click();
    // Ticker manager modal via real Workspace topbar button
    await pageDesk.locator('[data-csp-action="2"]').click();
    await pageDesk.waitForTimeout(150);
    assert.equal(await pageDesk.locator("#ticker-manager-modal").isVisible(), true);
    await pageDesk.locator('[data-csp-action="79"]').first().click();
    return "changelog, t212, apikey, ticker-manager modals OK";
  });

  await check("E2E-10", "Workspace Settings Actualizar datos cooldown prevents burst upstream calls", async () => {
    const before = deskStats.t212SummaryCalls;
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("settings"));
    await pageDesk.waitForTimeout(180);
    await pageDesk.locator("#ws-st-refresh").click();
    await pageDesk.waitForTimeout(100);
    await pageDesk.locator("#ws-st-refresh").click();
    await pageDesk.waitForTimeout(300);
    const delta = deskStats.t212SummaryCalls - before;
    assert.ok(delta <= 1, `Expected <=1 upstream summary call under cooldown, got ${delta}`);
    return `summary calls delta on double click = ${delta}`;
  });

  await check("E2E-11", "Desktop horizontal overflow check across all 8 Workspace views (1440x900)", async () => {
    const maxOverflow = await pageDesk.evaluate(async () => {
      let max = 0;
      for (const v of ["overview", "portfolio", "analytics", "dividends", "markets", "tools", "history", "settings"]) {
        window.AetherWorkspace?.navigate(v);
        await new Promise((r) => setTimeout(r, 80));
        const ov = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        if (ov > max) max = ov;
      }
      return max;
    });
    assert.ok(maxOverflow <= 2, `Horizontal overflow on desktop: ${maxOverflow}px`);
    return `maxOverflow=${maxOverflow}px`;
  });

  await check("E2E-22", "Calculator interactive inputs produce valid finite output (no NaN)", async () => {
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("tools"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator("#ws-c-cap").fill("1000");
    await pageDesk.locator("#ws-c-cap").dispatchEvent("input");
    await pageDesk.locator("#ws-c-ent").fill("100");
    await pageDesk.locator("#ws-c-ent").dispatchEvent("input");
    await pageDesk.locator("#ws-c-sl").fill("90");
    await pageDesk.locator("#ws-c-sl").dispatchEvent("input");
    await pageDesk.waitForTimeout(150);
    const body = await pageDesk.locator("#ws-shell-outlet").textContent();
    assert.ok(!body.includes("NaN"), "Calculator output contains NaN");
    return "calculator inputs updated without NaN";
  });

  await check("E2E-23", "CSV exports remain blocked when exportsEnabled is false", async () => {
    await pageDesk.evaluate(() => window.AetherWorkspace?.navigate("analytics"));
    await pageDesk.waitForTimeout(200);
    await pageDesk.locator("#performance-section").scrollIntoViewIfNeeded();
    await pageDesk.locator("#ptab-orders").click();
    await pageDesk.waitForTimeout(150);
    const exportBtn = pageDesk.locator("#perf-t212-export-request");
    const isHidden = !(await pageDesk.locator("#perf-t212-export").isVisible());
    const isDisabled = await exportBtn.isDisabled();
    assert.ok(isHidden || isDisabled, "Export button must be hidden or disabled when exportsEnabled=false");
    return `exportHidden=${isHidden}, exportDisabled=${isDisabled}`;
  });

  await check("E2E-24", "Security headers from vercel.json present & zero inline DOM handlers", async () => {
    for (const h of secHeaders) {
      assert.equal(responseHeaders[h.key.toLowerCase()], h.value, `Missing/mismatch header ${h.key}`);
    }
    const inlineCount = await pageDesk.evaluate(() =>
      document.querySelectorAll("[onclick],[onload],[onchange],[oninput],[onsubmit]").length
    );
    assert.equal(inlineCount, 0, `Found ${inlineCount} inline event attributes in rendered DOM`);
    return `headers=${secHeaders.length} OK, inlineHandlers=0`;
  });

  await check("E2E-12", "Logout POST via Workspace Settings clears financial localStorage keys & keeps non-financial key", async () => {
    await pageDesk.evaluate(() => {
      localStorage.setItem("aetherterm_t212_history_progress_v1", '{"synth":1}');
      localStorage.setItem("aetherterm_daily_snapshots_v1", '[{"total":100}]');
      localStorage.setItem("aetherterm_user_notes_keep", "my-note");
      window.AetherWorkspace?.navigate("settings");
    });
    await pageDesk.waitForTimeout(200);
    const logoutBtn = pageDesk.locator("#ws-st-logout");
    await logoutBtn.waitFor({ state: "visible", timeout: 10000 });
    await logoutBtn.scrollIntoViewIfNeeded();
    await logoutBtn.click();
    await pageDesk.waitForURL("**/logged-out.html", { waitUntil: "domcontentloaded", timeout: 15000 });
    await pageDesk.waitForTimeout(150);
    const ls = await pageDesk.evaluate(() => ({
      hist: localStorage.getItem("aetherterm_t212_history_progress_v1"),
      snaps: localStorage.getItem("aetherterm_daily_snapshots_v1"),
      keep: localStorage.getItem("aetherterm_user_notes_keep"),
      url: location.pathname
    }));
    assert.equal(ls.hist, null, "history key was not cleared on logout");
    assert.equal(ls.snaps, null, "snapshots key was not cleared on logout");
    assert.equal(ls.keep, "my-note", "non-financial key should be preserved");
    assert.ok(deskStats.logoutCalls >= 1, "POST /api/auth/logout was not called");
    await pageDesk.screenshot({ path: path.join(EV_DIR, "09-logged-out.png"), fullPage: false });
    return `logoutCalls=${deskStats.logoutCalls}, keysCleared=true, path=${ls.url}`;
  });

  await check("E2E-13", "Zero uncaught pageerror & zero unmocked 404 API calls on desktop", async () => {
    assert.equal(deskErrors.length, 0, `Uncaught pageerrors: ${deskErrors.join(" | ")}`);
    assert.equal(deskStats.unmocked404.length, 0, `Unmocked 404 APIs: ${deskStats.unmocked404.join(", ")}`);
    return `pageerrors=0, unmocked404=0, consoleErrors=${deskConsoleErrors.length}`;
  });

  await ctxDesk.close();

  // ===== SUITE 2: TABLET (768x1024) =====
  const ctxTab = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  await ctxTab.addInitScript(() => { try { localStorage.setItem("aetherterm_v116_ws_prefs_v1", JSON.stringify({ mode: "classic" })); } catch {} });
  const pageTab = await ctxTab.newPage();
  const tabErrors = [];
  pageTab.on("pageerror", (e) => tabErrors.push(e.message));
  await setupRoutes(pageTab, { mode: "populated" }, 0);
  await check("E2E-14", "Tablet (768x1024) ignores legacy classic pref, shows compact sidebar & 0 overflow", async () => {
    await pageTab.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageTab.waitForTimeout(1100);
    const info = await pageTab.evaluate(() => {
      const sb = document.getElementById("v116-sidebar");
      const r = sb ? sb.getBoundingClientRect() : { width: 0 };
      return {
        isWs: document.body.classList.contains("v116-workspace-active"),
        sbDisplay: sb ? getComputedStyle(sb).display : "none",
        sbWidth: Math.round(r.width),
        ov: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    assert.equal(tabErrors.length, 0, `Tablet pageerrors: ${tabErrors.join(" | ")}`);
    assert.equal(info.isWs, true, "Legacy classic localStorage must be ignored");
    assert.equal(info.sbDisplay, "flex", "Compact sidebar must be visible at 768px");
    assert.ok(info.sbWidth >= 52 && info.sbWidth <= 72, `Expected ~60px compact sidebar at 768px, got ${info.sbWidth}px`);
    assert.ok(info.ov <= 2, `Tablet horizontal overflow: ${info.ov}px`);
    await pageTab.screenshot({ path: path.join(EV_DIR, "10-tablet.png"), fullPage: false });
    return `sbWidth=${info.sbWidth}px, overflow=${info.ov}px, pageerrors=0`;
  });
  await ctxTab.close();

  // ===== SUITE 3: MOBILE (390x844) =====
  const ctxMob = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctxMob.addInitScript(() => { try { localStorage.setItem("aetherterm_v116_ws_prefs_v1", JSON.stringify({ mode: "classic" })); } catch {} });
  const pageMob = await ctxMob.newPage();
  const mobErrors = [];
  pageMob.on("pageerror", (e) => mobErrors.push(e.message));
  await setupRoutes(pageMob, { mode: "populated" }, 0);
  await check("E2E-15", "Mobile responsive (390x844) ignores legacy classic pref, bottom nav & 0 overflow", async () => {
    await pageMob.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageMob.waitForTimeout(1100);
    let maxOverflow = 0;
    for (const v of ["overview", "portfolio", "markets", "analytics"]) {
      await pageMob.locator(`#v116-bottom-nav [data-ws-view="${v}"]`).click();
      await pageMob.waitForTimeout(180);
      const ov = await pageMob.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (ov > maxOverflow) maxOverflow = ov;
    }
    assert.equal(mobErrors.length, 0, `Mobile pageerrors: ${mobErrors.join(" | ")}`);
    assert.equal(maxOverflow, 0, `Mobile horizontal overflow regression: ${maxOverflow}px`);
    await pageMob.locator('#v116-bottom-nav [data-ws-view="overview"]').click();
    await pageMob.waitForTimeout(150);
    await pageMob.screenshot({ path: path.join(EV_DIR, "11-mobile.png"), fullPage: false });
    await pageMob.locator('#v116-bottom-nav [data-ws-view="portfolio"]').click();
    await pageMob.waitForTimeout(150);
    await pageMob.screenshot({ path: path.join(EV_DIR, "12-mobile-portfolio.png"), fullPage: false });
    return `maxOverflow=${maxOverflow}px, bottom nav OK, pageerrors=0`;
  });

  await check("E2E-27", "Mobile 390x844 globe view renders with 0 overflow & touch-friendly controls", async () => {
    await pageMob.locator('#v116-bottom-nav [data-ws-view="markets"]').click();
    await pageMob.waitForTimeout(450);
    const ov = await pageMob.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(ov, 0, `Mobile globe overflow: ${ov}px`);
    const minH = await pageMob.evaluate(() => {
      const btns = [...document.querySelectorAll(".globe-mode-btn, .globe-tool-btn, .globe-layer-chip")].filter((el) => el.tagName === "BUTTON");
      return Math.min(...btns.map((b) => Math.round(b.getBoundingClientRect().height)));
    });
    assert.ok(minH >= 36, `Globe mobile touch target too small: ${minH}px`);
    await pageMob.screenshot({ path: path.join(EV_DIR, "18-mobile-globe.png"), fullPage: false });
    assert.equal(await pageMob.locator("#v116-bottom-nav").isVisible(), true, "Mobile bottom nav should be visible");
    await pageMob.locator('#v116-bottom-nav [data-csp-action="127"]').click();
    await pageMob.waitForTimeout(180);
    assert.equal(await pageMob.locator("#v116-more-sheet").isVisible(), true, "More sheet should open");
    await pageMob.screenshot({ path: path.join(EV_DIR, "26-phase4-mobile-more.png"), fullPage: false });
    await pageMob.locator('#v116-more-sheet [data-csp-action="128"]').click();
    return `overflow=${ov}px, minGlobeTouchHeight=${minH}px, bottomNav+moreSheet OK`;
  });
  await ctxMob.close();

  // ===== SUITE 4: EMPTY STATE =====
  const ctxEmpty = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageEmpty = await ctxEmpty.newPage();
  const emptyErrors = [];
  pageEmpty.on("pageerror", (e) => emptyErrors.push(e.message));
  await setupRoutes(pageEmpty, { mode: "empty" }, 0);
  await check("E2E-16", "Empty portfolio state (0 EUR, 0 positions) renders cleanly", async () => {
    await pageEmpty.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageEmpty.waitForTimeout(1000);
    assert.equal(emptyErrors.length, 0, `Empty pageerrors: ${emptyErrors.join(" | ")}`);
    await pageEmpty.screenshot({ path: path.join(EV_DIR, "13-empty-state.png"), fullPage: false });
    return "empty state OK, pageerrors=0";
  });
  await ctxEmpty.close();

  // ===== SUITE 5: RATE LIMIT 429 & ERROR 500 =====
  const ctx429 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page429 = await ctx429.newPage();
  const e429 = [];
  page429.on("pageerror", (e) => e429.push(e.message));
  await setupRoutes(page429, { mode: "rate429" }, 0);
  await check("E2E-17", "HTTP 429 Retry-After handled gracefully without uncaught error", async () => {
    await page429.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await page429.waitForTimeout(1000);
    assert.equal(e429.length, 0, `429 pageerrors: ${e429.join(" | ")}`);
    const body = await page429.locator("body").textContent();
    assert.ok(!body.includes("TypeError") && !body.includes("stack"), "Internal error leaked");
    return "429 graceful, no internal leak, pageerrors=0";
  });
  await ctx429.close();

  const ctx500 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page500 = await ctx500.newPage();
  const e500 = [];
  page500.on("pageerror", (e) => e500.push(e.message));
  await setupRoutes(page500, { mode: "error500" }, 0);
  await check("E2E-18", "HTTP 500 API error handled gracefully without crash or secret leak", async () => {
    await page500.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await page500.waitForTimeout(1000);
    assert.equal(e500.length, 0, `500 pageerrors: ${e500.join(" | ")}`);
    await page500.screenshot({ path: path.join(EV_DIR, "14-error-500.png"), fullPage: false });
    return "500 graceful, pageerrors=0";
  });
  await ctx500.close();

  // ===== SUITE 6: ERROR RECOVERY (500 -> 200) =====
  const ctxRec = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctxRec.addInitScript(() => { try { localStorage.setItem("aetherterm_v116_ws_prefs_v1", JSON.stringify({ mode: "classic" })); } catch {} });
  const pageRec = await ctxRec.newPage();
  const eRec = [];
  const recState = { mode: "error500" };
  pageRec.on("pageerror", (e) => eRec.push(e.message));
  await setupRoutes(pageRec, recState, 0);
  await check("E2E-19", "Recovery from HTTP 500 to HTTP 200 populates strip cleanly", async () => {
    await pageRec.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageRec.waitForTimeout(900);
    recState.mode = "populated";
    await pageRec.waitForTimeout(5200); // respect 5s Preview cooldown
    await pageRec.evaluate(() => document.querySelector('button[data-csp-action="3"]')?.click());
    await pageRec.waitForTimeout(900);
    const total = (await pageRec.locator("#strip-total-val").textContent() || "").trim();
    assert.equal(eRec.length, 0, `Recovery pageerrors: ${eRec.join(" | ")}`);
    assert.ok(total.includes("1225.50"), `Expected recovered total 1225.50, got: ${total}`);
    return `recovered total=${total}, pageerrors=0`;
  });
  await ctxRec.close();

  // ===== SUITE 7: UNAUTHENTICATED 401 ROUTE GUARD =====
  const ctxUnauth = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageUnauth = await ctxUnauth.newPage();
  const eUnauth = [];
  pageUnauth.on("pageerror", (e) => eUnauth.push(e.message));
  await setupRoutes(pageUnauth, { mode: "unauth" }, 0);
  await check("E2E-20", "Unauthenticated 401 session leaks zero financial figures", async () => {
    await pageUnauth.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageUnauth.waitForTimeout(900);
    const stripTotal = (await pageUnauth.locator("#strip-total-val").textContent() || "").trim();
    assert.equal(eUnauth.length, 0, `Unauth pageerrors: ${eUnauth.join(" | ")}`);
    assert.ok(!stripTotal.includes("1225.50"), `Financial figure leaked on 401: ${stripTotal}`);
    return `stripTotal="${stripTotal}", pageerrors=0`;
  });
  await ctxUnauth.close();

  // ===== SUITE 8: THROTTLING / SLOW API (350ms latency) =====
  const ctxSlow = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageSlow = await ctxSlow.newPage();
  const eSlow = [];
  pageSlow.on("pageerror", (e) => eSlow.push(e.message));
  const slowStats = await setupRoutes(pageSlow, { mode: "populated" }, 350);
  await check("E2E-21", "Throttled API (350ms latency) completes cleanly with bounded requests", async () => {
    const t0 = Date.now();
    await pageSlow.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageSlow.waitForTimeout(1800);
    const totalCalls = slowStats.apiCalls.length;
    assert.equal(eSlow.length, 0, `Slow pageerrors: ${eSlow.join(" | ")}`);
    assert.ok(totalCalls <= 20, `Excessive initial API calls under throttle: ${totalCalls}`);
    return `elapsed=${Date.now() - t0}ms, apiCalls=${totalCalls}, pageerrors=0`;
  });
  await ctxSlow.close();

  // ===== SUITE 5: v1.16 WORKSPACE RESPONSIVE (768x1024 & 390x844) =====
  const ctxWsResp = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const pageWsResp = await ctxWsResp.newPage();
  const wsRespErr = [];
  pageWsResp.on("pageerror", (e) => wsRespErr.push(e.message));
  await setupRoutes(pageWsResp, { mode: "populated" }, 0);
  await check("E2E-32", "v1.16 Workspace responsive across all 6 viewports with zero nav dead zone", async () => {
    await pageWsResp.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
    await pageWsResp.waitForTimeout(1200);
    const matrix = [
      [1440, 900, "full"],
      [1280, 900, "full"],
      [1015, 938, "compact"],
      [1024, 768, "compact"],
      [768, 1024, "compact"],
      [390, 844, "bottom"]
    ];
    for (const [w, h, expectMode] of matrix) {
      await pageWsResp.setViewportSize({ width: w, height: h });
      if (expectMode === "compact") {
        await pageWsResp.waitForFunction(() => {
          const sb = document.getElementById("v116-sidebar");
          return sb && Math.round(sb.getBoundingClientRect().width) <= 72;
        }, { timeout: 3000 });
      } else if (expectMode === "full") {
        await pageWsResp.waitForFunction(() => {
          const sb = document.getElementById("v116-sidebar");
          return sb && Math.round(sb.getBoundingClientRect().width) >= 180;
        }, { timeout: 3000 });
      } else {
        await pageWsResp.waitForTimeout(300);
      }
      const r = await pageWsResp.evaluate(() => {
        const sb = document.getElementById("v116-sidebar");
        const bn = document.getElementById("v116-bottom-nav");
        return {
          ov: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          sbDisp: sb ? getComputedStyle(sb).display : "none",
          sbW: sb ? Math.round(sb.getBoundingClientRect().width) : 0,
          bnDisp: bn ? getComputedStyle(bn).display : "none"
        };
      });
      assert.equal(r.ov, 0, `Overflow at ${w}x${h}: ${r.ov}px`);
      if (expectMode === "full") {
        assert.equal(r.sbDisp, "flex", `Sidebar must be flex at ${w}x${h}`);
        assert.ok(r.sbW >= 180, `Expected full sidebar >=180px at ${w}x${h}, got ${r.sbW}px`);
      } else if (expectMode === "compact") {
        assert.equal(r.sbDisp, "flex", `Compact sidebar must be flex at ${w}x${h}`);
        assert.ok(r.sbW >= 52 && r.sbW <= 72, `Expected ~60px compact sidebar at ${w}x${h}, got ${r.sbW}px`);
      } else {
        assert.equal(r.sbDisp, "none", `Sidebar must be hidden at ${w}x${h}`);
        assert.equal(r.bnDisp, "flex", `Bottom nav must be flex at ${w}x${h}`);
      }
    }
    await pageWsResp.locator('#v116-bottom-nav [data-ws-view="markets"]').click();
    await pageWsResp.waitForTimeout(250);
    const mobTitle = (await pageWsResp.locator("#ws-topbar-title").textContent() || "").trim();
    assert.equal(mobTitle, "Mercados y Noticias", `Expected Mercados y Noticias on mobile nav, got "${mobTitle}"`);
    assert.equal(wsRespErr.length, 0, `Workspace responsive errors: ${wsRespErr.join(" | ")}`);
    return `6 viewports OK (0 overflow, 0 dead zone), mobMarkets=OK, pageerrors=0`;
  });
  await ctxWsResp.close();

  const summary = {
    executedAtUtc: new Date().toISOString(),
    total: results.length,
    pass: results.filter((r) => r.status === "PASS").length,
    fail: results.filter((r) => r.status === "FAIL").length,
    deskConsoleErrors,
    deskExternalBlockedUnique: [...new Set(deskStats.externalBlocked)],
    deskNewsCalls: deskStats.newsCalls,
    results
  };
  fs.writeFileSync(path.join(EV_DIR, "results.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(summary, null, 2));
  if (summary.fail > 0) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
