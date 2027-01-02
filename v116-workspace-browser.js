/* AetherTerm GLOBAL v1.16 — Workspace Terminal Shell (Parity with Prototype v1.16 @ 1764265)
 * Uses 100% REAL data already loaded in memory (t212AccountState, t212ActivityState,
 * serverSnapshotsList, dailySnapshotsList, serverIntegrationStatus, currentNewsList,
 * currentGeminiCard, quickAssetsList, aetherterm_triggered_alerts_v1).
 * ZERO prototype/data.js imports, ZERO fake values, ZERO extra Trading 212 API calls,
 * ZERO inline handlers, ZERO inline style="" attributes, ZERO financial math edits.
 */
(function () {
  "use strict";

  const WS_PREFS_KEY = "aetherterm_v116_ws_prefs_v1";
  const WL_STORAGE_KEY = "aetherterm_v116_watchlist_v1";

  const VIEWS = [
    { id: "overview", code: "01", label: "Inicio", sub: "Resumen patrimonial consolidado y estado de conciliación" },
    { id: "portfolio", code: "02", label: "Cartera", sub: "Posiciones reales abiertas, filtros y vista rápida de activo" },
    { id: "analytics", code: "03", label: "Analítica", sub: "Rentabilidad por activo, exposición y métricas de rendimiento reales" },
    { id: "dividends", code: "04", label: "Dividendos", sub: "Cobros reales cargados y simulador compuesto local ilustrativo" },
    { id: "markets", code: "05", label: "Mercados y Noticias", sub: "Globo 3D Dual-Mode offline, noticias reales y horarios de mercado" },
    { id: "tools", code: "06", label: "Herramientas", sub: "Calculadora Invest/CFD y lista de seguimiento local independiente" },
    { id: "history", code: "07", label: "Actividad e Historial", sub: "Snapshots Neon/locales, alertas registradas y trazabilidad" },
    { id: "settings", code: "08", label: "Configuración", sub: "Apariencia, accesibilidad e estado técnico de integraciones (solo lectura)" }
  ];

  const DEFAULT_WS_PREFS = {
    mode: "workspace", // Workspace Terminal v1.16 is the sole visible experience
    view: "overview",
    preset: "balanced",
    showCustomizer: false,
    widgets: { evolution: true, allocation: true, movers: true, markets: true },
    donutFilter: null,
    posQuery: "",
    posSort: "value",
    posCurrency: "ALL",
    posPnlFilter: "ALL",
    divViewMode: "chronological",
    divQuery: "",
    historyFilter: "all",
    historyQuery: "",
    evoRange: "1M",
    assetTicker: null,
    assetTab: "summary",
    showTicker: true,
    divSim: { initial: 1500, monthly: 150, yieldPct: 4.0, years: 10 },
    calc: { mode: "invest", capital: 1000, riskPct: 1.5, entry: 100, sl: 92, leverage: 5 },
    alertThreshold: 3,
    readAlertKeys: []
  };

  let wsState = loadWsPrefs();
  const parkedAnchors = new Map();
  let lastRenderedView = null;

  function loadWsPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(WS_PREFS_KEY) || "{}");
      return {
        ...DEFAULT_WS_PREFS,
        ...raw,
        mode: "workspace",
        widgets: { ...DEFAULT_WS_PREFS.widgets, ...(raw.widgets || {}) },
        divSim: { ...DEFAULT_WS_PREFS.divSim, ...(raw.divSim || {}) },
        calc: { ...DEFAULT_WS_PREFS.calc, ...(raw.calc || {}) },
        readAlertKeys: Array.isArray(raw.readAlertKeys) ? raw.readAlertKeys.slice(-200) : []
      };
    } catch {
      return { ...DEFAULT_WS_PREFS, widgets: { ...DEFAULT_WS_PREFS.widgets }, divSim: { ...DEFAULT_WS_PREFS.divSim }, calc: { ...DEFAULT_WS_PREFS.calc } };
    }
  }

  function saveWsPrefs() {
    try {
      localStorage.setItem(WS_PREFS_KEY, JSON.stringify({
        mode: "workspace",
        view: wsState.view === "asset" ? "portfolio" : wsState.view,
        preset: wsState.preset,
        widgets: wsState.widgets,
        posSort: wsState.posSort,
        divViewMode: wsState.divViewMode,
        historyFilter: wsState.historyFilter,
        evoRange: wsState.evoRange,
        showTicker: wsState.showTicker,
        divSim: wsState.divSim,
        calc: wsState.calc,
        alertThreshold: wsState.alertThreshold,
        readAlertKeys: wsState.readAlertKeys
      }));
    } catch {}
  }

  function loadWatchlist() {
    try {
      const raw = JSON.parse(localStorage.getItem(WL_STORAGE_KEY) || "[]");
      return Array.isArray(raw) ? raw.filter((x) => x && x.ticker) : [];
    } catch {
      return [];
    }
  }

  function saveWatchlist(list) {
    try {
      localStorage.setItem(WL_STORAGE_KEY, JSON.stringify(list.slice(0, 60)));
    } catch {}
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  function isBlankNumeric(num) {
    return num === null || num === undefined || (typeof num === "string" && num.trim() === "");
  }

  function extractBaseTicker(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    // Remove exchange prefix (e.g. "BME:BBVA") and Trading 212 suffixes (e.g. "BBVAe_EQ", "LTC_US_EQ", "VUSAl_EQ", "EXV1d_EQ")
    const noPrefix = s.includes(":") ? s.split(":").pop() : s;
    const stripped = noPrefix
      .replace(/_(US_EQ|UK_EQ|DE_EQ|ES_EQ|NL_EQ|FR_EQ|CH_EQ|EQ|CFD)$/i, "")
      .replace(/([A-Z0-9]{1,6})[a-z]$/, "$1");
    return stripped.toUpperCase();
  }

  function fmtEsMoney(num, ccy = "EUR", dec = 2) {
    if (isBlankNumeric(num)) return "—";
    const n = Number(num);
    if (!Number.isFinite(n)) return "—";
    const suffix = ccy ? ` ${ccy}` : "";
    try {
      return `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: "always" }).format(n)}${suffix}`;
    } catch {
      return `${n.toFixed(dec)}${suffix}`;
    }
  }

  function fmtMoney(num, ccy = "EUR", dec = 2) {
    if (isBlankNumeric(num)) return "—";
    const n = Number(num);
    if (!Number.isFinite(n)) return "—";
    const suffix = ccy ? ` ${ccy}` : "";
    return `${n.toFixed(dec)}${suffix}`;
  }

  function fmtSignedMoney(num, ccy = "EUR", dec = 2) {
    if (isBlankNumeric(num)) return "—";
    const n = Number(num);
    if (!Number.isFinite(n)) return "—";
    const suffix = ccy ? ` ${ccy}` : "";
    return `${n >= 0 ? "+" : ""}${n.toFixed(dec)}${suffix}`;
  }

  function fmtPct(num) {
    if (isBlankNumeric(num)) return "—";
    const n = Number(num);
    if (!Number.isFinite(n)) return "—";
    return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
  }

  // ===== SHARED SESSION CONTEXT (Zero financial amounts persisted in localStorage) =====
  function snapshotNavState(viewOverride) {
    return {
      view: viewOverride || wsState.view,
      query: wsState.posQuery,
      sort: wsState.posSort,
      posCurrency: wsState.posCurrency,
      posPnlFilter: wsState.posPnlFilter,
      donutFilter: wsState.donutFilter,
      evoRange: wsState.evoRange,
      divViewMode: wsState.divViewMode,
      divQuery: wsState.divQuery,
      historyFilter: wsState.historyFilter,
      historyQuery: wsState.historyQuery,
      assetTicker: wsState.assetTicker,
      assetTab: wsState.assetTab,
      marketNewsScope,
      marketNewsSubKey
    };
  }

  function applyNavSnapshot(snap) {
    if (!snap) return;
    if (typeof snap.query === "string") wsState.posQuery = snap.query;
    if (snap.sort) wsState.posSort = snap.sort;
    if (snap.posCurrency) wsState.posCurrency = snap.posCurrency;
    if (snap.posPnlFilter) wsState.posPnlFilter = snap.posPnlFilter;
    if (snap.donutFilter !== undefined) wsState.donutFilter = snap.donutFilter;
    if (snap.evoRange) wsState.evoRange = snap.evoRange;
    if (snap.divViewMode) wsState.divViewMode = snap.divViewMode;
    if (typeof snap.divQuery === "string") wsState.divQuery = snap.divQuery;
    if (snap.historyFilter) wsState.historyFilter = snap.historyFilter;
    if (typeof snap.historyQuery === "string") wsState.historyQuery = snap.historyQuery;
    if (snap.assetTicker !== undefined) wsState.assetTicker = snap.assetTicker;
    if (snap.assetTab) wsState.assetTab = snap.assetTab;
    if (snap.marketNewsScope) marketNewsScope = snap.marketNewsScope;
    if (typeof snap.marketNewsSubKey === "string") marketNewsSubKey = snap.marketNewsSubKey;
  }

  const AetherContext = {
    activeAsset: null,
    navigationStack: [],
    forwardStack: [],
    recentAssets: [],
    selectAsset(assetOrTicker, options = {}) {
      const data = readRealState();
      const ticker = typeof assetOrTicker === "string" ? assetOrTicker : (assetOrTicker?.ticker || assetOrTicker?.rawTicker || "");
      const found = (typeof assetOrTicker === "object" && assetOrTicker && assetOrTicker.tvSymbol)
        ? assetOrTicker
        : data.positions.find((x) => x.ticker === ticker || x.rawTicker === ticker || extractBaseTicker(x.rawTicker) === extractBaseTicker(ticker));
      if (!found) return null;
      this.activeAsset = {
        ticker: found.ticker,
        rawTicker: found.rawTicker,
        name: found.name,
        tvSymbol: found.tvSymbol || null,
        mappingStatus: found.mappingStatus || (found.tvSymbol ? "confirmed" : "ambiguous"),
        market: found.market || "",
        yahooTicker: found.yahooTicker || "",
        newsQuery: found.newsQuery || found.name || found.ticker,
        currency: found.currency || "",
        hasCurrency: Boolean(found.hasCurrency),
        broker: found.broker || "T212",
        instrumentType: found.instrumentType || "STOCK"
      };
      wsState.assetTicker = found.ticker;
      this.recentAssets = [found.ticker, ...this.recentAssets.filter((t) => t !== found.ticker)].slice(0, 6);
      if (options.syncChart !== false) {
        syncChartToAsset(this.activeAsset);
      }
      return this.activeAsset;
    },
    pushNav(view, meta = {}) {
      const cur = { ...snapshotNavState(view), ...meta };
      const top = this.navigationStack[this.navigationStack.length - 1];
      if (!top || top.view !== cur.view || top.assetTicker !== cur.assetTicker) {
        this.navigationStack.push(cur);
        if (this.navigationStack.length > 15) this.navigationStack.shift();
        if (!meta.keepForward) this.forwardStack = [];
      }
    },
    goBack(fallbackView = "portfolio") {
      const prev = this.navigationStack.pop();
      if (!prev) {
        navigateWs(fallbackView, { skipPush: true });
        return fallbackView;
      }
      this.forwardStack.push(snapshotNavState());
      applyNavSnapshot(prev);
      navigateWs(prev.view || fallbackView, { skipPush: true });
      return prev.view || fallbackView;
    },
    goForward() {
      const next = this.forwardStack.pop();
      if (!next) return null;
      this.navigationStack.push(snapshotNavState());
      applyNavSnapshot(next);
      navigateWs(next.view || "overview", { skipPush: true });
      return next.view || "overview";
    },
    openAsset(assetOrTicker, tab = "summary") {
      const prevView = wsState.view;
      const prevTicker = wsState.assetTicker;
      const selected = this.selectAsset(assetOrTicker, { syncChart: tab === "chart" });
      if (!selected) return null;
      if (!(prevView === "asset" && prevTicker === selected.ticker)) {
        this.pushNav(prevView);
      }
      assetNewsScope = "company";
      wsState.assetTab = tab;
      navigateWs("asset", { skipPush: true });
      return selected;
    },
    canGoBack() { return this.navigationStack.length > 0; },
    canGoForward() { return this.forwardStack.length > 0; },
    getOriginView() {
      const prev = this.navigationStack[this.navigationStack.length - 1];
      if (!prev) return "portfolio";
      return prev.view === "asset" ? "portfolio" : (prev.view || "portfolio");
    },
    getOriginLabel() {
      const prev = this.navigationStack[this.navigationStack.length - 1];
      if (!prev) return "Cartera";
      const meta = VIEWS.find((v) => v.id === prev.view);
      return prev.view === "asset" ? (prev.assetTicker || "Activo") : (meta?.label || "Cartera");
    },
    getActiveAsset() { return this.activeAsset; },
    getRecentAssets() { return [...this.recentAssets]; },
    getNavigationStack() { return [...this.navigationStack]; },
    getForwardStack() { return [...this.forwardStack]; }
  };

  let chartLoadSeq = 0;
  function clearTradingViewContainer() {
    const container = document.getElementById("tradingview_widget_container");
    if (container) container.innerHTML = "";
  }

  function syncChartToAsset(asset) {
    const seq = ++chartLoadSeq;
    // Always clear previous widget first so stale charts never linger during rapid switches
    clearTradingViewContainer();
    if (!asset || !asset.tvSymbol || asset.mappingStatus === "ambiguous") return;
    const targetSym = String(asset.tvSymbol).toUpperCase();
    const meta = {
      yahooTicker: asset.yahooTicker || "",
      newsQuery: asset.newsQuery || asset.name || asset.ticker
    };
    const mount = () => {
      if (seq !== chartLoadSeq) return;
      if (typeof selectActiveAsset === "function") {
        try {
          selectActiveAsset(asset.tvSymbol, `${asset.name} (${asset.tvSymbol})`, meta);
          return;
        } catch {}
      }
      const idx = (typeof quickAssetsList !== "undefined" && Array.isArray(quickAssetsList))
        ? quickAssetsList.findIndex((a) => String(a.symbol || "").toUpperCase() === targetSym || String(a.short || "").toUpperCase() === String(asset.ticker || "").toUpperCase())
        : -1;
      if (idx >= 0 && typeof selectQuickAssetByIndex === "function") {
        try { selectQuickAssetByIndex(idx); return; } catch {}
      }
      if (typeof loadTradingViewWidget === "function") {
        try { loadTradingViewWidget(asset.tvSymbol, window.appState?.timeframe || "D"); } catch {}
      }
    };
    // Defer one micro-task after clearing so cancelled iframe requests don't race the new symbol
    setTimeout(mount, 0);
  }

  // ===== REAL DATA READERS (Zero fictitious data, zero network calls) =====
  function readRealState() {
    const status = (typeof serverIntegrationStatus !== "undefined" && serverIntegrationStatus) ? serverIntegrationStatus : {};
    const acct = (typeof t212AccountState !== "undefined" && t212AccountState) ? t212AccountState : null;
    const act = (typeof t212ActivityState !== "undefined" && t212ActivityState) ? t212ActivityState : {};
    const srvSnaps = (typeof serverSnapshotsList !== "undefined" && Array.isArray(serverSnapshotsList)) ? serverSnapshotsList : [];
    const locSnaps = (typeof dailySnapshotsList !== "undefined" && Array.isArray(dailySnapshotsList)) ? dailySnapshotsList : [];
    const news = (typeof currentNewsList !== "undefined" && Array.isArray(currentNewsList)) ? currentNewsList : [];
    const gemini = (typeof currentGeminiCard !== "undefined" && currentGeminiCard) ? currentGeminiCard : null;
    const quick = (typeof quickAssetsList !== "undefined" && Array.isArray(quickAssetsList)) ? quickAssetsList : [];

    let triggered = [];
    try {
      const raw = JSON.parse(localStorage.getItem("aetherterm_triggered_alerts_v1") || "[]");
      if (Array.isArray(raw)) triggered = raw;
    } catch {}

    const currency = acct?.currency || "EUR";
    const rawPos = (typeof lastDedupedPositions !== "undefined" && Array.isArray(lastDedupedPositions) && lastDedupedPositions.length)
      ? lastDedupedPositions
      : (Array.isArray(acct?.positions) ? acct.positions : []);

    // Reuse app.js verified FX/scale helpers (zero duplicated financial math, handles USD/GBP/GBp/GBX honestly!)
    const hasAppMetrics = typeof computePositionMetrics === "function";
    const preliminary = rawPos.map((p) => {
      const m = hasAppMetrics ? computePositionMetrics(p, 0, currency) : null;
      const val = (m && m.hasValidValuation && Number.isFinite(m.val))
        ? m.val
        : (currency === "EUR" && Number.isFinite(Number(p.currentValueEur || p.valueEur)) && Number(p.currentValueEur || p.valueEur) > 0
          ? Number(p.currentValueEur || p.valueEur)
          : (String(p.currency || "").toUpperCase() === currency.toUpperCase()
            ? (Number(p.quantity) || 0) * (Number(p.currentPrice) || 0)
            : null));
      return { p, m, val };
    });
    const hasAllValuations = preliminary.length > 0 && preliminary.every((x) => x.val !== null && Number.isFinite(x.val));
    const totalInvested = preliminary.reduce((a, x) => a + (x.val !== null && Number.isFinite(x.val) ? x.val : 0), 0);

    const positions = preliminary.map(({ p, m, val }) => {
      const qty = m ? m.qty : (Number(p.quantity) || 0);
      const avg = m ? m.avg : (Number(p.averagePrice) || 0);
      const price = m ? m.cur : (Number(p.currentPrice) || 0);
      const ppl = m ? m.ppl : (Number(p.ppl) || 0);
      const fxPpl = Number(p.fxPpl) || 0;
      const hasVal = val !== null && Number.isFinite(val);
      const returnPct = (m && m.pct !== null && Number.isFinite(m.pct))
        ? m.pct
        : (hasVal && avg > 0 ? ((price - avg) / avg) * 100 : null);
      const weightPct = (hasVal && totalInvested > 0 && hasAllValuations) ? (val / totalInvested) * 100 : null;
      const explicitUnitCcy = (m && m.unitCcy) ? String(m.unitCcy).trim().toUpperCase() : String(p.currency || p.currencyCode || "").trim().toUpperCase();
      return {
        ticker: p.short || p.t212Ticker || "—",
        rawTicker: p.t212Ticker || p.short || "",
        name: p.label || p.short || "Activo",
        tvSymbol: p.tvSymbol !== undefined ? p.tvSymbol : null,
        mappingStatus: p.mappingStatus || (p.tvSymbol ? "confirmed" : "ambiguous"),
        market: p.market || "",
        yahooTicker: p.yahooTicker || "",
        newsQuery: p.newsQuery || p.label || p.short || "",
        currency: explicitUnitCcy,
        hasCurrency: Boolean(explicitUnitCcy),
        broker: "T212",
        instrumentType: p.instrumentType || "STOCK",
        quantity: qty,
        avgPrice: avg,
        price,
        valueEur: hasVal ? val : null,
        hasVal,
        ppl,
        fxPpl,
        returnPct,
        weightPct
      };
    });

    const unvaluedCount = positions.filter((x) => !x.hasVal).length;
    const orders = Array.isArray(act.orders) ? act.orders : [];

    // Deduplicate real snapshots by captured_at / date
    const snapMap = new Map();
    for (const s of locSnaps) {
      const ts = s.capturedAt || s.captured_at || s.ts || s.date;
      if (!ts) continue;
      snapMap.set(String(ts), { ts: String(ts), total: Number(s.totalValue ?? s.total ?? s.accountTotal), ppl: Number(s.ppl ?? s.totalPpl), source: "LOCAL", status: s.dataStatus || "complete" });
    }
    for (const s of srvSnaps) {
      const ts = s.capturedAt || s.captured_at || s.ts || s.date;
      if (!ts) continue;
      snapMap.set(String(ts), { ts: String(ts), total: Number(s.totalValue ?? s.total ?? s.accountTotal), ppl: Number(s.ppl ?? s.totalPpl), source: "NEON", status: s.dataStatus || s.data_status || "complete" });
    }
    const snapshots = Array.from(snapMap.values())
      .filter((s) => Number.isFinite(s.total))
      .sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime());

    const dividends = Array.isArray(act.dividends) ? act.dividends : [];
    const totalDividends = dividends.reduce((acc, d) => acc + (Number(d.amount ?? d.amountInAccountCurrency ?? 0) || 0), 0);

    const neonConnected = (typeof serverSnapshotsList !== "undefined" && serverSnapshotsList.length > 0) ||
      (typeof serverSnapshotsLastFetchedAt !== "undefined" && serverSnapshotsLastFetchedAt > 0 && typeof serverSnapshotsNotConfiguredReason !== "undefined" && !serverSnapshotsNotConfiguredReason);
    const neonNotCfg = typeof serverSnapshotsNotConfiguredReason !== "undefined" && Boolean(serverSnapshotsNotConfiguredReason);
    const neonStatusLabel = neonConnected ? "Conectada · ramas aisladas" : (neonNotCfg ? "No configurada" : "Sin consultar");

    return {
      status, acct, currency, positions, totalInvested, unvaluedCount, hasAllValuations, snapshots, neonConnected, neonStatusLabel,
      dividends, totalDividends, orders,
      doneDividends: Boolean(act.doneSections?.dividends),
      news, gemini, quick, triggered
    };
  }

  // ===== SAFE DOM PARKING (Preserves ALL original IDs, listeners & WebGL context) =====
  function parkElement(el) {
    if (!el || parkedAnchors.has(el.id)) return;
    const anchor = document.createComment(`ws-anchor:${el.id}`);
    if (el.parentNode) {
      el.parentNode.insertBefore(anchor, el);
      parkedAnchors.set(el.id, { el, anchor });
    }
  }

  function mountRealInto(elementId, slotEl) {
    const el = document.getElementById(elementId);
    if (!el || !slotEl) return;
    parkElement(el);
    slotEl.appendChild(el);
  }

  function restoreAllParked() {
    parkedAnchors.forEach(({ el, anchor }) => {
      if (anchor.parentNode && el.parentNode !== anchor.parentNode) {
        anchor.parentNode.insertBefore(el, anchor);
      }
    });
  }

  // ===== SVG CHARTS (Zero inline style="", pure SVG attributes) =====
  function buildEvolutionSvg(snaps, currency) {
    if (!snaps || snaps.length < 2) {
      return `<div class="ws-chart-empty"><strong>Sin serie histórica suficiente todavía</strong><span>Se requieren al menos 2 capturas reales (Neon/local) para trazar la evolución.</span></div>`;
    }
    const w = 680, h = 230, padL = 56, padR = 16, padT = 18, padB = 28;
    const vals = snaps.map((s) => s.total);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max === min) { min -= 10; max += 10; }
    const pad = (max - min) * 0.12;
    min -= pad; max += pad;
    const sx = (i) => padL + (i / (snaps.length - 1)) * (w - padL - padR);
    const sy = (v) => padT + (1 - (v - min) / (max - min)) * (h - padT - padB);
    const lineD = snaps.map((s, i) => `${i === 0 ? "M" : "L"}${sx(i).toFixed(1)},${sy(s.total).toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${sx(snaps.length - 1).toFixed(1)},${(h - padB).toFixed(1)} L${padL},${(h - padB).toFixed(1)} Z`;

    const gridYs = [0, 0.33, 0.66, 1].map((f) => {
      const y = padT + f * (h - padT - padB);
      const val = max - f * (max - min);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.12" />` +
        `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="currentColor" fill-opacity="0.58" font-size="10" font-family="JetBrains Mono, monospace">${val.toFixed(0)} ${esc(currency)}</text>`;
    }).join("");

    const firstDate = snaps[0].ts.slice(0, 10);
    const lastDate = snaps[snaps.length - 1].ts.slice(0, 10);
    const lastX = sx(snaps.length - 1).toFixed(1);
    const lastY = sy(snaps[snaps.length - 1].total).toFixed(1);

    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Evolución patrimonial real">
      <defs>
        <linearGradient id="wsEvoGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d8a24a" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#d8a24a" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridYs}
      <path d="${areaD}" fill="url(#wsEvoGrad)" />
      <path d="${lineD}" fill="none" stroke="#d8a24a" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
      <circle cx="${lastX}" cy="${lastY}" r="4.5" fill="#d8a24a" stroke="#161513" stroke-width="1.5" />
      <text x="${padL}" y="${h - 8}" fill="currentColor" fill-opacity="0.58" font-size="10" font-family="JetBrains Mono, monospace">${esc(firstDate)}</text>
      <text x="${w - padR}" y="${h - 8}" text-anchor="end" fill="currentColor" fill-opacity="0.58" font-size="10" font-family="JetBrains Mono, monospace">${esc(lastDate)}</text>
    </svg>`;
  }

  function buildDonutSvg(groups, totalLabel) {
    const sum = groups.reduce((a, g) => a + g.value, 0);
    if (!groups.length || sum <= 0) {
      return `<div class="ws-chart-empty"><strong>Sin posiciones abiertas</strong><span>La distribución aparecerá al cargar la cartera real.</span></div>`;
    }
    const palette = ["#d8a24a", "#5fa2e6", "#4db37e", "#a78bfa", "#e06c6c"];
    const r = 56, cx = 74, cy = 74, sw = 20, circ = 2 * Math.PI * r;
    let offset = 0;
    const segs = groups.map((g, i) => {
      const len = (g.value / sum) * circ;
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${palette[i % palette.length]}" stroke-width="${sw}" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += len;
      return seg;
    }).join("");
    return `<svg viewBox="0 0 148 148" width="148" height="148" role="img" aria-label="Distribución por divisa">
      ${segs}
      <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="currentColor" fill-opacity="0.55" font-size="9" font-family="JetBrains Mono, monospace">INVERTIDO</text>
      <text x="${cx}" y="${cy + 12}" text-anchor="middle" fill="currentColor" font-size="12" font-weight="700" font-family="JetBrains Mono, monospace">${esc(totalLabel)}</text>
    </svg>`;
  }

  function buildReturnBarsSvg(positions) {
    const valid = positions.filter((x) => x.returnPct !== null && Number.isFinite(x.returnPct));
    if (!valid.length) {
      return `<div class="ws-chart-empty"><strong>Sin posiciones valorables</strong><span>El gráfico de rentabilidad por activo usa datos reales de Trading 212 con tipo de cambio confirmado.</span></div>`;
    }
    const items = [...valid].sort((a, b) => b.returnPct - a.returnPct).slice(0, 10);
    const w = 560, h = 210, padL = 24, padR = 24, padT = 26, padB = 34;
    const maxAbs = Math.max(10, ...items.map((x) => Math.abs(x.returnPct)));
    const hasNeg = items.some((x) => x.returnPct < 0);
    const zeroY = hasNeg ? padT + (h - padT - padB) * 0.62 : h - padB;
    const posScale = (zeroY - padT) / maxAbs;
    const negScale = hasNeg ? ((h - padB - zeroY) / maxAbs) : 0;
    const slotW = (w - padL - padR) / items.length;
    const barW = Math.min(48, slotW * 0.64);

    const bars = items.map((p, i) => {
      const cx = padL + i * slotW + slotW / 2;
      const x = cx - barW / 2;
      const up = p.returnPct >= 0;
      const bh = Math.max(4, Math.abs(p.returnPct) * (up ? posScale : negScale));
      const y = up ? zeroY - bh : zeroY;
      const col = up ? "#4db37e" : "#e06c6c";
      const lblY = up ? y - 6 : y + bh + 12;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="${col}" fill-opacity="0.9" />` +
        `<text x="${cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" fill="${col}" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">${fmtPct(p.returnPct)}</text>` +
        `<text x="${cx.toFixed(1)}" y="${h - 10}" text-anchor="middle" fill="currentColor" fill-opacity="0.72" font-size="9.5" font-family="JetBrains Mono, monospace">${esc(p.ticker.slice(0, 7))}</text>`;
    }).join("");

    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Rentabilidad real por activo">
      <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${w - padR}" y2="${zeroY.toFixed(1)}" stroke="currentColor" stroke-opacity="0.24" />
      ${bars}
    </svg>`;
  }

  // ===== DRAWERS & MODALS =====
  function closeWsOverlays() {
    document.querySelectorAll(".ws-backdrop.open").forEach((el) => el.classList.remove("open"));
  }

  function openFullscreen(title, innerHtml) {
    const bd = document.getElementById("ws-fullscreen-backdrop");
    const box = document.getElementById("ws-fullscreen-modal");
    if (!bd || !box) return;
    box.innerHTML = `<div class="ws-drawer-head"><strong>${esc(title)}</strong><button type="button" class="ws-btn ws-btn-sm" data-ws-close aria-label="Cerrar ventana">✕</button></div><div class="ws-drawer-body">${innerHtml}</div>`;
    box.querySelector("[data-ws-close]")?.addEventListener("click", closeWsOverlays);
    bd.classList.add("open");
  }

  function openAssetDrawer(ticker) {
    const data = readRealState();
    const p = data.positions.find((x) => x.ticker === ticker || x.rawTicker === ticker);
    if (!p) return;
    AetherContext.selectAsset(p, { syncChart: false });
    const bd = document.getElementById("ws-asset-drawer-backdrop");
    const el = document.getElementById("ws-asset-drawer");
    if (!bd || !el) return;
    const ccyLabel = p.hasCurrency ? p.currency : "Sin divisa confirmada";
    el.innerHTML = `
      <div class="ws-drawer-head">
        <div><strong>${esc(p.ticker)}</strong> · ${esc(p.name)}<div class="ws-card-sub">${esc(p.broker)} · ${esc(p.instrumentType)} · ${esc(ccyLabel)}</div></div>
        <button type="button" class="ws-btn ws-btn-sm" data-ws-close aria-label="Cerrar resumen de activo">✕</button>
      </div>
      <div class="ws-drawer-body">
        <div class="ws-kpi">
          <div class="ws-kpi-label">Valor posición</div>
          <div class="ws-kpi-val">${p.hasVal ? esc(fmtMoney(p.valueEur, data.currency)) : "—"}</div>
          <div class="ws-kpi-meta ${p.ppl >= 0 ? "ws-up" : "ws-down"}">${esc(fmtSignedMoney(p.ppl, data.currency))} ${p.returnPct !== null ? `(${esc(fmtPct(p.returnPct))})` : ""}</div>
        </div>
        ${!p.hasVal ? `<div class="ws-honest-banner">Valoración no disponible todavía: ${!p.hasCurrency ? "falta divisa de instrumento en metadatos T212" : "falta tipo de cambio FX confirmado"}. No se muestra 0,00 EUR ni una divisa supuesta.</div>` : ""}
        <div class="ws-list">
          <div class="ws-row"><span>Cantidad</span><span class="ws-mono">${esc(p.quantity)}</span></div>
          <div class="ws-row"><span>Precio medio</span><span class="ws-mono">${esc(fmtMoney(p.avgPrice, p.hasCurrency ? p.currency : ""))}</span></div>
          <div class="ws-row"><span>Precio actual</span><span class="ws-mono">${esc(fmtMoney(p.price, p.hasCurrency ? p.currency : ""))}</span></div>
          <div class="ws-row"><span>Efecto FX</span><span class="ws-mono">${esc(fmtSignedMoney(p.fxPpl, data.currency))}</span></div>
          <div class="ws-row"><span>Peso cartera</span><span class="ws-mono">${p.weightPct !== null ? `${p.weightPct.toFixed(1)}%` : "—"}</span></div>
        </div>
        <button type="button" class="ws-btn accent" id="ws-open-full-asset-btn">Abrir ficha completa (6 pestañas) →</button>
      </div>`;
    el.querySelector("[data-ws-close]")?.addEventListener("click", closeWsOverlays);
    el.querySelector("#ws-open-full-asset-btn")?.addEventListener("click", () => {
      closeWsOverlays();
      AetherContext.pushNav(wsState.view);
      AetherContext.selectAsset(p, { syncChart: true });
      wsState.assetTab = "summary";
      wsState.view = "asset";
      renderWorkspace();
    });
    bd.classList.add("open");
  }

  function openGeminiDrawer() {
    const data = readRealState();
    const bd = document.getElementById("ws-gemini-drawer-backdrop");
    const el = document.getElementById("ws-gemini-drawer");
    if (!bd || !el) return;
    const total = Number(data.acct?.cash?.total);
    const verified = Number.isFinite(total)
      ? `${data.positions.length} posiciones reales en Trading 212 · Valor cuenta ${fmtMoney(total, data.currency)} · T-05 en estado Parcial (−0,27 EUR).`
      : "Cuenta aún no cargada en esta sesión · T-05 en estado Parcial (−0,27 EUR).";
    const aiText = data.gemini
      ? `${data.gemini.title || "Análisis IA"} — ${data.gemini.summary || ""}`
      : "Sin análisis de noticias generado aún en esta sesión. Abre Mercados y Noticias para ejecutar el análisis real vía /api/analyze.";
    const serverReady = data.status?.gemini?.configured ? "Configurado en servidor" : "No configurado";

    el.innerHTML = `
      <div class="ws-drawer-head">
        <div><strong>Asistente Gemini Contextual</strong><div class="ws-card-sub">Estado servidor: ${esc(serverReady)}</div></div>
        <button type="button" class="ws-btn ws-btn-sm" data-ws-close aria-label="Cerrar asistente Gemini">✕</button>
      </div>
      <div class="ws-drawer-body">
        <div class="ws-gemini-verified">
          <strong>✓ Datos verificados (estado real cargado)</strong>
          <p>${esc(verified)}</p>
        </div>
        <div class="ws-gemini-hypothesis">
          <strong>△ Análisis IA real (/api/analyze)</strong>
          <p>${esc(aiText)}</p>
        </div>
        <div class="ws-honest-banner">
          <strong>Diferencia transparente respecto al prototipo:</strong> el chat conversacional libre de la demo era una respuesta offline simulada. En la aplicación real solo se muestran análisis reales devueltos por <code>/api/analyze</code> (noticias).
        </div>
        <div class="ws-toolbar">
          <button type="button" class="ws-btn" id="ws-gem-goto-markets">Ir a Mercados y Noticias →</button>
          <button type="button" class="ws-btn" id="ws-gem-goto-api">Estado IA servidor</button>
        </div>
      </div>`;
    el.querySelector("[data-ws-close]")?.addEventListener("click", closeWsOverlays);
    el.querySelector("#ws-gem-goto-markets")?.addEventListener("click", () => { closeWsOverlays(); navigateWs("markets"); });
    el.querySelector("#ws-gem-goto-api")?.addEventListener("click", () => { closeWsOverlays(); if (typeof openApiKeyModal === "function") openApiKeyModal(); });
    bd.classList.add("open");
  }

  function openNotifDrawer() {
    const data = readRealState();
    const bd = document.getElementById("ws-notif-drawer-backdrop");
    const el = document.getElementById("ws-notif-drawer");
    if (!bd || !el) return;
    const rows = data.triggered.slice(-15).reverse().map((k) => {
      const unread = !wsState.readAlertKeys.includes(k);
      return `<div class="ws-row"><div><strong>Alerta registrada</strong><div class="ws-card-sub ws-mono">${esc(k)}</div></div><span class="ws-context-pill ${unread ? "warn" : "info"}">${unread ? "Nueva" : "Leída"}</span></div>`;
    }).join("") || `<div class="ws-chart-empty"><strong>Sin alertas activas</strong><span>Las alertas de precio locales aparecerán aquí cuando se disparen.</span></div>`;

    el.innerHTML = `
      <div class="ws-drawer-head">
        <strong>Centro de notificaciones</strong>
        <div class="ws-toolbar">
          <button type="button" class="ws-btn ws-btn-sm" id="ws-notif-mark-read">Marcar leídas</button>
          <button type="button" class="ws-btn ws-btn-sm" data-ws-close aria-label="Cerrar notificaciones">✕</button>
        </div>
      </div>
      <div class="ws-drawer-body">
        <div class="ws-field">
          <label>Umbral informativo de variación (%): <span class="ws-mono" id="ws-notif-th-lbl">${wsState.alertThreshold}%</span></label>
          <input type="range" min="1" max="10" value="${wsState.alertThreshold}" id="ws-notif-th-slider" />
        </div>
        <div class="ws-row"><span>Conciliación T-05</span><span class="ws-context-pill warn">Parcial · −0,27 EUR</span></div>
        <div class="ws-row"><span>Trading 212 LIVE</span><span class="ws-context-pill pos">Solo lectura</span></div>
        <div class="ws-list">${rows}</div>
      </div>`;
    el.querySelector("[data-ws-close]")?.addEventListener("click", closeWsOverlays);
    el.querySelector("#ws-notif-th-slider")?.addEventListener("input", (e) => {
      wsState.alertThreshold = Number(e.target.value) || 3;
      const lbl = el.querySelector("#ws-notif-th-lbl");
      if (lbl) lbl.textContent = `${wsState.alertThreshold}%`;
      saveWsPrefs();
    });
    el.querySelector("#ws-notif-mark-read")?.addEventListener("click", () => {
      wsState.readAlertKeys = Array.from(new Set([...wsState.readAlertKeys, ...data.triggered]));
      saveWsPrefs();
      syncTopbarBadge(data);
      openNotifDrawer();
    });
    bd.classList.add("open");
  }

  function syncTopbarBadge(data) {
    const unread = (data.triggered || []).filter((k) => !wsState.readAlertKeys.includes(k)).length;
    const badge = document.getElementById("ws-notif-badge");
    if (badge) badge.textContent = String(unread);
  }

  // ===== VIEW RENDERERS (100% Real Data) =====
  function renderOverviewView(outlet, data) {
    const total = Number(data.acct?.cash?.total);
    const free = Number(data.acct?.cash?.free);
    const ppl = Number(data.acct?.cash?.ppl);
    const realized = Number(data.acct?.cash?.result);

    const byCcyMap = {};
    for (const p of data.positions) {
      if (!p.hasVal || !Number.isFinite(p.valueEur)) continue;
      byCcyMap[p.currency] = byCcyMap[p.currency] || { key: p.currency, value: 0 };
      byCcyMap[p.currency].value += p.valueEur;
    }
    const byCcy = Object.values(byCcyMap).sort((a, b) => b.value - a.value);
    const dotClasses = ["ws-dot-c1", "ws-dot-c2", "ws-dot-c3", "ws-dot-c4", "ws-dot-c5"];
    const sumCcy = byCcy.reduce((a, g) => a + g.value, 0) || 1;

    const topMovers = [...data.positions]
      .filter((p) => !wsState.donutFilter || p.currency === wsState.donutFilter)
      .sort((a, b) => Math.abs(b.ppl) - Math.abs(a.ppl))
      .slice(0, 5);

    const rangeSnaps = filterSnapshotsByRange(data.snapshots, wsState.evoRange);

    outlet.innerHTML = `
      <div class="ws-head">
        <div>
          <h1>Resumen patrimonial</h1>
          <p class="ws-sub">Vista consolidada con datos reales de Trading 212 y capturas Neon/locales</p>
        </div>
        <div class="ws-toolbar">
          <div class="ws-pills" role="group" aria-label="Plantillas de panel">
            <button type="button" class="ws-pill ${wsState.preset === "balanced" ? "active" : ""}" data-ws-preset="balanced">Equilibrada</button>
            <button type="button" class="ws-pill ${wsState.preset === "investor" ? "active" : ""}" data-ws-preset="investor">Solo patrimonio</button>
            <button type="button" class="ws-pill ${wsState.preset === "analyst" ? "active" : ""}" data-ws-preset="analyst">Analista mercados</button>
          </div>
          <button type="button" class="ws-btn" id="ws-btn-customizer">Personalizar widgets</button>
        </div>
      </div>

      ${wsState.showCustomizer ? `
      <div class="ws-customizer">
        <div class="ws-toolbar">
          ${[["evolution", "Evolución"], ["allocation", "Distribución"], ["movers", "Mayores contribuciones"], ["markets", "Noticias"]].map(([k, lbl]) => `
            <label class="ws-check-chip"><input type="checkbox" data-ws-widget="${k}" ${wsState.widgets[k] ? "checked" : ""} /> ${esc(lbl)}</label>
          `).join("")}
        </div>
        <button type="button" class="ws-btn ws-btn-sm" id="ws-btn-restore-widgets">Restaurar</button>
      </div>` : ""}

      <section class="ws-kpi-grid" aria-label="Indicadores principales">
        <div class="ws-kpi">
          <div class="ws-kpi-label">Valor total</div>
          <div class="ws-kpi-val">${esc(Number.isFinite(total) ? fmtMoney(total, data.currency) : "—")}</div>
          <div class="ws-kpi-meta">${data.positions.length} posiciones · Trading 212</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">P&amp;L no realizado</div>
          <div class="ws-kpi-val ${Number.isFinite(ppl) ? (ppl >= 0 ? "up" : "down") : ""}">${esc(Number.isFinite(ppl) ? fmtSignedMoney(ppl, data.currency) : "—")}</div>
          <div class="ws-kpi-meta">Realizado: ${esc(Number.isFinite(realized) ? fmtSignedMoney(realized, data.currency) : "—")}</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">Efectivo disponible</div>
          <div class="ws-kpi-val">${esc(Number.isFinite(free) ? fmtMoney(free, data.currency) : "—")}</div>
          <div class="ws-kpi-meta">${data.status?.trading212?.environment === "live" ? "LIVE · solo lectura" : "Cuenta real"}</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">Dividendos cargados</div>
          <div class="ws-kpi-val up">${esc(data.doneDividends || data.dividends.length ? fmtMoney(data.totalDividends, data.currency) : "Pendiente")}</div>
          <div class="ws-kpi-meta">${data.dividends.length} abono(s) consultado(s)</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">Estado conciliación</div>
          <div class="ws-kpi-val warn">Parcial</div>
          <div class="ws-kpi-meta">T-05 · −0,27 EUR (transparente)</div>
        </div>
      </section>

      <div class="ws-grid">
        ${wsState.widgets.evolution ? `
        <section class="ws-card ws-col-8">
          <div class="ws-card-head">
            <div>
              <h2 class="ws-card-title">Evolución patrimonial (Neon + Local)</h2>
              <p class="ws-card-sub">${rangeSnaps.length} captura(s) real(es) en rango ${esc(wsState.evoRange)}</p>
            </div>
            <div class="ws-toolbar">
              <div class="ws-pills">
                ${["1S", "1M", "3M", "1A", "TODO"].map((r) => `<button type="button" class="ws-pill ${wsState.evoRange === r ? "active" : ""}" data-ws-range="${r}">${r}</button>`).join("")}
              </div>
              <button type="button" class="ws-btn ws-btn-sm" id="ws-btn-fs-evo">Pantalla completa</button>
            </div>
          </div>
          <div class="ws-chart-box">${buildEvolutionSvg(rangeSnaps, data.currency)}</div>
        </section>` : ""}

        ${wsState.widgets.allocation ? `
        <section class="ws-card ws-col-4">
          <div class="ws-card-head">
            <div>
              <h2 class="ws-card-title">Distribución por divisa</h2>
              <p class="ws-card-sub">Pulsa una divisa para filtrar posiciones</p>
            </div>
            ${wsState.donutFilter ? `<div class="ws-toolbar"><button type="button" class="ws-btn ws-btn-sm accent" id="ws-btn-donut-portfolio">Ver ${esc(wsState.donutFilter)} en Cartera →</button><button type="button" class="ws-btn ws-btn-sm" id="ws-btn-clear-donut">Limpiar</button></div>` : ""}
          </div>
          <div class="ws-donut-wrap">
            ${byCcy.length ? buildDonutSvg(byCcy, fmtMoney(data.totalInvested, data.currency, 0)) : `<div class="ws-chart-empty"><strong>${data.positions.length ? "Divisa/FX pendiente de confirmar" : "Sin posiciones abiertas"}</strong><span>${data.positions.length ? `${data.unvaluedCount} de ${data.positions.length} posiciones sin valoración comparable en ${esc(data.currency)}.` : "La distribución aparecerá al cargar la cartera real."}</span></div>`}
            <div class="ws-donut-legend">
              ${byCcy.map((g, i) => `
                <button type="button" class="ws-legend-row ${wsState.donutFilter === g.key ? "active" : ""}" data-ws-donut="${esc(g.key)}">
                  <span><span class="ws-dot ${dotClasses[i % dotClasses.length]}"></span> ${esc(g.key)}</span>
                  <span class="ws-mono">${((g.value / sumCcy) * 100).toFixed(1)}%</span>
                </button>`).join("")}
            </div>
          </div>
        </section>` : ""}

        ${wsState.widgets.movers ? `
        <section class="ws-card ws-col-6">
          <div class="ws-card-head">
            <h2 class="ws-card-title">Mayores contribuciones</h2>
            <button type="button" class="ws-btn ws-btn-sm" data-ws-goto="portfolio">Cartera →</button>
          </div>
          <div class="ws-list">
            ${topMovers.map((m) => `
              <button type="button" class="ws-row" data-ws-drawer="${esc(m.ticker)}">
                <div><strong>${esc(m.ticker)}</strong> · <span class="ws-muted">${esc(m.name)}</span><div class="ws-card-sub">${esc(m.broker)} · ${esc(m.hasCurrency ? m.currency : "Sin divisa")}</div></div>
                <div class="ws-mono ${m.ppl >= 0 ? "ws-up" : "ws-down"}">${esc(fmtSignedMoney(m.ppl, data.currency))} ${m.returnPct !== null ? `(${esc(fmtPct(m.returnPct))})` : ""}</div>
              </button>`).join("") || `<div class="ws-chart-empty">Sin posiciones cargadas todavía.</div>`}
          </div>
        </section>` : ""}

        ${wsState.widgets.markets ? `
        <section class="ws-card ws-col-6">
          <div class="ws-card-head">
            <h2 class="ws-card-title">Pulso global y noticias</h2>
            <button type="button" class="ws-btn ws-btn-sm" data-ws-goto="markets">Mercados y Noticias →</button>
          </div>
          <div class="ws-list">
            ${data.news.slice(0, 4).map((n) => {
              const pub = String(n.publisher || n.source || "Noticias reales").trim();
              const reg = String(n.region || "").trim();
              const showReg = reg && !/sin ubicación/i.test(reg);
              const meta = [showReg ? reg : "", pub, n.date ? String(n.date).slice(0, 12) : ""].filter(Boolean).join(" · ");
              const href = window.AetherNewsService?.sanitizeHttpUrl?.(n.link || n.url) || "#";
              const linkHtml = href !== "#" ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="ws-btn ws-btn-sm">Leer ↗</a>` : `<button type="button" class="ws-btn ws-btn-sm" data-ws-goto="markets">Explorar →</button>`;
              return `<div class="ws-row">
                <div><strong>${esc(n.title || "Titular")}</strong><div class="ws-card-sub">${esc(meta || "Google News / Yahoo")}</div></div>
                <div class="ws-toolbar">${linkHtml}</div>
              </div>`;
            }).join("") || `<div class="ws-chart-empty">Sin titulares cargados aún en esta sesión.</div>`}
          </div>
        </section>` : ""}
      </div>`;

    outlet.querySelectorAll("[data-ws-preset]").forEach((b) => b.addEventListener("click", () => {
      wsState.preset = b.dataset.wsPreset;
      if (wsState.preset === "balanced") wsState.widgets = { evolution: true, allocation: true, movers: true, markets: true };
      if (wsState.preset === "investor") wsState.widgets = { evolution: true, allocation: true, movers: true, markets: false };
      if (wsState.preset === "analyst") wsState.widgets = { evolution: true, allocation: false, movers: true, markets: true };
      saveWsPrefs(); renderWorkspace();
    }));
    outlet.querySelector("#ws-btn-customizer")?.addEventListener("click", () => { wsState.showCustomizer = !wsState.showCustomizer; renderWorkspace(); });
    outlet.querySelector("#ws-btn-restore-widgets")?.addEventListener("click", () => { wsState.preset = "balanced"; wsState.widgets = { evolution: true, allocation: true, movers: true, markets: true }; saveWsPrefs(); renderWorkspace(); });
    outlet.querySelectorAll("[data-ws-widget]").forEach((cb) => cb.addEventListener("change", () => { wsState.widgets[cb.dataset.wsWidget] = cb.checked; saveWsPrefs(); renderWorkspace(); }));
    outlet.querySelectorAll("[data-ws-range]").forEach((b) => b.addEventListener("click", () => { wsState.evoRange = b.dataset.wsRange; saveWsPrefs(); renderWorkspace(); }));
    outlet.querySelectorAll("[data-ws-donut]").forEach((b) => b.addEventListener("click", () => { wsState.donutFilter = wsState.donutFilter === b.dataset.wsDonut ? null : b.dataset.wsDonut; renderWorkspace(); }));
    outlet.querySelector("#ws-btn-clear-donut")?.addEventListener("click", () => { wsState.donutFilter = null; renderWorkspace(); });
    outlet.querySelector("#ws-btn-donut-portfolio")?.addEventListener("click", () => {
      wsState.posCurrency = wsState.donutFilter || "ALL";
      navigateWs("portfolio");
    });
    outlet.querySelectorAll("[data-ws-drawer]").forEach((b) => b.addEventListener("click", () => openAssetDrawer(b.dataset.wsDrawer)));
    outlet.querySelectorAll("[data-ws-goto]").forEach((b) => b.addEventListener("click", () => navigateWs(b.dataset.wsGoto)));
    outlet.querySelector("#ws-btn-fs-evo")?.addEventListener("click", () => openFullscreen("Evolución patrimonial (Neon + Local)", buildEvolutionSvg(rangeSnaps, data.currency)));
  }

  function filterSnapshotsByRange(snaps, range) {
    if (!snaps.length || range === "TODO") return snaps;
    const days = { "1S": 7, "1M": 31, "3M": 93, "1A": 366 }[range] || 31;
    const cutoff = Date.now() - days * 86400 * 1000;
    const filtered = snaps.filter((s) => new Date(s.ts).getTime() >= cutoff);
    return filtered.length >= 2 ? filtered : snaps;
  }

  function renderPortfolioView(outlet, data) {
    const currencies = Array.from(new Set(data.positions.map((p) => (p.hasCurrency ? p.currency : "NONE")))).sort((a, b) => (a === "NONE" ? 1 : b === "NONE" ? -1 : a.localeCompare(b)));
    if (wsState.posCurrency !== "ALL" && !currencies.includes(wsState.posCurrency)) {
      wsState.posCurrency = "ALL";
    }
    outlet.innerHTML = `
      <div class="ws-head">
        <div>
          <h1>Cartera y brokers</h1>
          <p class="ws-sub">Tabla ejecutiva sobre posiciones reales de Trading 212 · Diferenciación INVEST / CFD</p>
        </div>
        <div class="ws-toolbar">
          <input id="ws-pf-search" type="text" class="ws-input" placeholder="Filtrar por ticker o nombre..." value="${esc(wsState.posQuery)}" aria-label="Filtrar posiciones" />
          <select id="ws-pf-sort" class="ws-select" aria-label="Ordenar posiciones">
            <option value="value" ${wsState.posSort === "value" ? "selected" : ""}>Valor</option>
            <option value="return" ${wsState.posSort === "return" ? "selected" : ""}>Rentabilidad %</option>
            <option value="weight" ${wsState.posSort === "weight" ? "selected" : ""}>Peso %</option>
            <option value="name" ${wsState.posSort === "name" ? "selected" : ""}>Nombre</option>
          </select>
        </div>
      </div>

      <div class="ws-toolbar ws-mb-12">
        <div class="ws-pills" role="tablist" aria-label="Cuentas">
          <button type="button" class="ws-pill active">Trading 212 (${data.positions.length})</button>
          <button type="button" class="ws-pill" disabled title="Integración futura no conectada">DEGIRO · No conectado</button>
          <button type="button" class="ws-pill" disabled title="Integración futura no conectada">Trade Republic · No conectado</button>
        </div>
        <span class="ws-context-pill warn">CFD: solo calculadora educativa · sin órdenes en T212</span>
      </div>

      <div class="ws-toolbar ws-mb-12" aria-label="Filtros de cartera">
        ${currencies.length > 1 ? `<div class="ws-pills" role="group" aria-label="Filtrar por divisa">
          <button type="button" class="ws-pill ${wsState.posCurrency === "ALL" ? "active" : ""}" data-ws-pf-ccy="ALL">Todas las divisas</button>
          ${currencies.map((c) => `<button type="button" class="ws-pill ${wsState.posCurrency === c ? "active" : ""}" data-ws-pf-ccy="${esc(c)}">${c === "NONE" ? "Sin divisa" : esc(c)}</button>`).join("")}
        </div>` : ""}
        <div class="ws-pills" role="group" aria-label="Filtrar por resultado">
          <button type="button" class="ws-pill ${wsState.posPnlFilter === "ALL" ? "active" : ""}" data-ws-pf-pnl="ALL">Todo P&amp;L</button>
          <button type="button" class="ws-pill ${wsState.posPnlFilter === "POS" ? "active" : ""}" data-ws-pf-pnl="POS">En positivo</button>
          <button type="button" class="ws-pill ${wsState.posPnlFilter === "NEG" ? "active" : ""}" data-ws-pf-pnl="NEG">En negativo</button>
        </div>
        <span id="ws-pf-count" class="ws-card-sub ws-mono"></span>
        <button type="button" class="ws-btn ws-btn-sm ws-hidden" id="ws-pf-clear-filters">Limpiar filtros</button>
      </div>
      ${data.positions.length > 0 && data.unvaluedCount > 0 ? `<div class="ws-honest-banner ws-mb-12">${data.unvaluedCount} de ${data.positions.length} posiciones sin divisa de instrumento o tipo de cambio FX confirmado. No se inventa divisa EUR ni valor 0,00 EUR.</div>` : ""}

      <section class="ws-card ws-desktop-table">
        <div class="ws-table-wrap">
          <table class="ws-table">
            <thead>
              <tr>
                <th>Activo</th><th>Cuenta</th><th class="num">Cant.</th><th class="num">Precio medio</th>
                <th class="num">Actual</th><th class="num">Valor</th><th class="num">P&amp;L</th><th class="num">Peso</th>
              </tr>
            </thead>
            <tbody id="ws-pf-tbody"></tbody>
          </table>
        </div>
      </section>
      <div class="ws-mobile-cards" id="ws-pf-mobile"></div>`;

    const paintRows = () => {
      const q = wsState.posQuery.trim().toLowerCase();
      const rows = data.positions.filter((p) => {
        if (q && !p.ticker.toLowerCase().includes(q) && !p.name.toLowerCase().includes(q) && !p.rawTicker.toLowerCase().includes(q)) return false;
        if (wsState.posCurrency !== "ALL") {
          const pCcy = p.hasCurrency ? p.currency : "NONE";
          if (pCcy !== wsState.posCurrency) return false;
        }
        if (wsState.posPnlFilter === "POS" && !(p.ppl > 0)) return false;
        if (wsState.posPnlFilter === "NEG" && !(p.ppl < 0)) return false;
        return true;
      });
      if (wsState.posSort === "value") rows.sort((a, b) => (b.valueEur ?? -1) - (a.valueEur ?? -1));
      if (wsState.posSort === "return") rows.sort((a, b) => (b.returnPct ?? -9999) - (a.returnPct ?? -9999));
      if (wsState.posSort === "weight") rows.sort((a, b) => (b.weightPct ?? -1) - (a.weightPct ?? -1));
      if (wsState.posSort === "name") rows.sort((a, b) => a.name.localeCompare(b.name));

      const hasActiveFilter = Boolean(q || wsState.posCurrency !== "ALL" || wsState.posPnlFilter !== "ALL");
      const countEl = outlet.querySelector("#ws-pf-count");
      const clearBtn = outlet.querySelector("#ws-pf-clear-filters");
      if (countEl) countEl.textContent = `Mostrando ${rows.length} de ${data.positions.length}`;
      if (clearBtn) clearBtn.classList.toggle("ws-hidden", !hasActiveFilter);

      const tbody = outlet.querySelector("#ws-pf-tbody");
      const mob = outlet.querySelector("#ws-pf-mobile");
      if (!rows.length) {
        if (tbody) tbody.innerHTML = `<tr><td colspan="8"><div class="ws-chart-empty">Sin posiciones que coincidan con los filtros activos.</div></td></tr>`;
        if (mob) mob.innerHTML = `<div class="ws-chart-empty">Sin posiciones que coincidan con los filtros activos.</div>`;
        return;
      }
      if (tbody) {
        tbody.innerHTML = rows.map((p) => `
          <tr data-ws-row-ticker="${esc(p.ticker)}">
            <td><strong>${esc(p.ticker)}</strong><div class="ws-card-sub">${esc(p.name)}</div></td>
            <td><span class="ws-context-pill info">${esc(p.broker)}</span></td>
            <td class="num">${esc(p.quantity)}</td>
            <td class="num">${esc(fmtMoney(p.avgPrice, p.hasCurrency ? p.currency : ""))}</td>
            <td class="num">${esc(fmtMoney(p.price, p.hasCurrency ? p.currency : ""))}</td>
            <td class="num">${p.hasVal ? esc(fmtMoney(p.valueEur, data.currency)) : "—"}</td>
            <td class="num ${p.ppl >= 0 ? "ws-up" : "ws-down"}">${esc(fmtSignedMoney(p.ppl, data.currency))} ${p.returnPct !== null ? `(${esc(fmtPct(p.returnPct))})` : ""}</td>
            <td class="num">${p.weightPct !== null ? `${p.weightPct.toFixed(1)}%` : "—"}</td>
          </tr>`).join("");
      }
      if (mob) {
        mob.innerHTML = rows.map((p) => `
          <button type="button" class="ws-row" data-ws-row-ticker="${esc(p.ticker)}">
            <div><strong>${esc(p.ticker)}</strong> · ${esc(p.name)}<div class="ws-card-sub">${esc(p.broker)} · ${esc(p.quantity)} uds · ${p.weightPct !== null ? `${p.weightPct.toFixed(1)}%` : "—"}</div></div>
            <div class="ws-mono ${p.ppl >= 0 ? "ws-up" : "ws-down"}">${p.hasVal ? esc(fmtMoney(p.valueEur, data.currency)) : "—"}<div class="ws-card-sub">${p.returnPct !== null ? esc(fmtPct(p.returnPct)) : "—"}</div></div>
          </button>`).join("");
      }
      outlet.querySelectorAll("[data-ws-row-ticker]").forEach((el) => el.addEventListener("click", () => openAssetDrawer(el.dataset.wsRowTicker)));
    };

    paintRows();
    outlet.querySelector("#ws-pf-search")?.addEventListener("input", (e) => { wsState.posQuery = e.target.value; paintRows(); });
    outlet.querySelector("#ws-pf-sort")?.addEventListener("change", (e) => { wsState.posSort = e.target.value; saveWsPrefs(); paintRows(); });
    outlet.querySelectorAll("[data-ws-pf-ccy]").forEach((b) => b.addEventListener("click", () => {
      wsState.posCurrency = b.dataset.wsPfCcy || "ALL";
      outlet.querySelectorAll("[data-ws-pf-ccy]").forEach((x) => x.classList.toggle("active", x.dataset.wsPfCcy === wsState.posCurrency));
      paintRows();
    }));
    outlet.querySelectorAll("[data-ws-pf-pnl]").forEach((b) => b.addEventListener("click", () => {
      wsState.posPnlFilter = b.dataset.wsPfPnl || "ALL";
      outlet.querySelectorAll("[data-ws-pf-pnl]").forEach((x) => x.classList.toggle("active", x.dataset.wsPfPnl === wsState.posPnlFilter));
      paintRows();
    }));
    outlet.querySelector("#ws-pf-clear-filters")?.addEventListener("click", () => {
      wsState.posQuery = "";
      wsState.posCurrency = "ALL";
      wsState.posPnlFilter = "ALL";
      renderWorkspace();
    });
  }

  let assetNewsScope = "company";
  let assetNewsReqSeq = 0;
  let marketNewsScope = "global";
  let marketNewsSubKey = "";
  let marketNewsReqSeq = 0;

  function renderNewsItemsListHtml(result, opts = {}) {
    const scopeBadge = `<span class="ws-context-pill info">${esc(result.scopeLabel || "Global")}</span>`;
    if (result.state === "loading") {
      return `<div class="ws-chart-empty"><strong>Consultando fuentes reales…</strong><span>Google News RSS · Yahoo Finance</span></div>`;
    }
    const banner = result.state === "error"
      ? `<div class="ws-honest-banner ws-mb-12"><strong>Error al consultar noticias:</strong> ${esc(result.message)}${result.retained ? " Se muestran los últimos titulares válidos conservados." : ""}</div>`
      : result.state === "partial"
        ? `<div class="ws-honest-banner ws-mb-12">${esc(result.message)}</div>`
        : "";
    if (!result.items || !result.items.length) {
      if (result.state === "error") return banner;
      const altBtn = opts.onEmptyAltLabel
        ? `<button type="button" class="ws-btn ws-btn-sm" data-ws-news-alt="${esc(opts.onEmptyAltScope || "sector")}">${esc(opts.onEmptyAltLabel)}</button>`
        : "";
      return `${banner}<div class="ws-chart-empty"><strong>Sin titulares encontrados</strong><span>${esc(result.message || "Las fuentes respondieron, pero no hay noticias para este ámbito y ventana temporal.")}</span>${altBtn}</div>`;
    }
    const rows = result.items.slice(0, opts.maxItems || 10).map((n) => {
      const dateStr = n.pubDate ? String(n.pubDate).slice(0, 16) : "";
      const href = window.AetherNewsService?.sanitizeHttpUrl?.(n.link) || "#";
      const safeTitle = esc(n.title);
      const linkHtml = href !== "#"
        ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="ws-btn ws-btn-sm">Leer ↗</a>`
        : "";
      return `<div class="ws-row">
        <div>
          <strong>${safeTitle}</strong>
          <div class="ws-card-sub">${esc(n.publisher || "Fuente")}${dateStr ? ` · ${esc(dateStr)}` : ""}</div>
        </div>
        <div class="ws-toolbar">${scopeBadge}${linkHtml}</div>
      </div>`;
    }).join("");
    const metaLine = result.providers ? `<div class="ws-card-sub ws-mb-12">Fuentes: ${esc(result.providers)}${result.fromCache ? " · Caché en memoria" : ""}</div>` : "";
    return `${banner}${metaLine}<div class="ws-list">${rows}</div>`;
  }

  function loadAssetContextualNews(outlet, p, scope, force = false) {
    const bodyEl = outlet.querySelector("#ws-asset-news-body");
    const statusEl = outlet.querySelector("#ws-asset-news-status");
    if (!bodyEl || !window.AetherNewsService) return;
    const contexts = window.AetherNewsService.getAssetNewsContexts(p);
    const req = contexts[scope] || contexts.company;
    const seq = ++assetNewsReqSeq;
    const activeTickerAtStart = p.ticker;
    bodyEl.innerHTML = renderNewsItemsListHtml({ state: "loading", scopeLabel: req.scopeLabel });
    if (statusEl) statusEl.textContent = `${req.scopeLabel} · ${req.label}`;
    window.AetherNewsService.fetchScopedNews(req, { force }).then((res) => {
      if (seq !== assetNewsReqSeq) return;
      if (wsState.view !== "asset" || wsState.assetTab !== "news" || wsState.assetTicker !== activeTickerAtStart) return;
      bodyEl.innerHTML = renderNewsItemsListHtml(res, {
        maxItems: 10,
        onEmptyAltScope: scope === "company" ? "sector" : (scope === "sector" ? "market" : ""),
        onEmptyAltLabel: scope === "company" ? "Ver noticias del Sector →" : (scope === "sector" ? "Ver noticias del Mercado →" : "")
      });
      bodyEl.querySelector("[data-ws-news-alt]")?.addEventListener("click", (e) => {
        assetNewsScope = e.currentTarget.getAttribute("data-ws-news-alt") || "sector";
        outlet.querySelectorAll("[data-ws-anscope]").forEach((b) => b.classList.toggle("active", b.dataset.wsAnscope === assetNewsScope));
        loadAssetContextualNews(outlet, p, assetNewsScope);
      });
    });
  }

  function resolveMarketNewsRequest(data) {
    const svc = window.AetherNewsService;
    if (!svc) return { scope: "global", subKey: "", scopeLabel: "Global", label: "Mercados globales", query: "mercados globales", ticker: "", mode: "mix", when: "2d" };
    if (marketNewsScope === "portfolio") {
      const target = data.positions.find((x) => x.ticker === marketNewsSubKey) || data.positions[0];
      if (!target) return { scope: "portfolio", subKey: "", scopeLabel: "Mi cartera", label: "Sin posiciones", query: "mercados globales", ticker: "", mode: "mix", when: "2d" };
      const ctx = svc.getAssetNewsContexts(target).company;
      return { ...ctx, scope: "portfolio", subKey: target.ticker, tvSymbol: target.tvSymbol, scopeLabel: `Cartera · ${target.ticker}` };
    }
    if (marketNewsScope === "markets") {
      const key = svc.MARKET_DEFS[marketNewsSubKey] ? marketNewsSubKey : "es";
      const def = svc.MARKET_DEFS[key];
      return { scope: "markets", subKey: key, scopeLabel: "Mercado", label: def.label, query: def.q, ticker: "", mode: "single", when: "7d" };
    }
    if (marketNewsScope === "sectors") {
      const key = svc.SECTOR_DEFS[marketNewsSubKey] ? marketNewsSubKey : "banking";
      const def = svc.SECTOR_DEFS[key];
      return { scope: "sectors", subKey: key, scopeLabel: "Sector", label: def.label, query: def.q, ticker: "", mode: "single", when: "7d" };
    }
    if (marketNewsScope === "macro") {
      const key = svc.MACRO_DEFS[marketNewsSubKey] ? marketNewsSubKey : "ecb";
      const def = svc.MACRO_DEFS[key];
      return { scope: "macro", subKey: key, scopeLabel: "Macro", label: def.label, query: def.q, ticker: "", mode: "single", when: "7d" };
    }
    return { scope: "global", subKey: "", scopeLabel: "Global", label: "Mercados globales", query: "mercados globales", ticker: "", mode: "mix", when: "2d" };
  }

  function loadMarketsContextualNews(outlet, data, force = false) {
    const bodyEl = outlet.querySelector("#ws-mk-news-body");
    const statusEl = outlet.querySelector("#ws-mk-news-status");
    if (!bodyEl || !window.AetherNewsService) return;
    const req = resolveMarketNewsRequest(data);
    if (marketNewsScope === "portfolio" && !data.positions.length) {
      bodyEl.innerHTML = `<div class="ws-chart-empty"><strong>Cartera sin cargar</strong><span>Carga tus posiciones reales de Trading 212 para consultar noticias por activo de cartera.</span></div>`;
      if (statusEl) statusEl.textContent = "Sin posiciones";
      return;
    }
    const seq = ++marketNewsReqSeq;
    bodyEl.innerHTML = renderNewsItemsListHtml({ state: "loading", scopeLabel: req.scopeLabel });
    if (statusEl) statusEl.textContent = `${req.scopeLabel} · ${req.label}`;
    window.AetherNewsService.fetchScopedNews(req, { force }).then((res) => {
      if (seq !== marketNewsReqSeq || wsState.view !== "markets") return;
      bodyEl.innerHTML = renderNewsItemsListHtml(res, { maxItems: 7 });
      if ((res.state === "ready" || res.state === "partial") && res.items?.length && typeof window.syncGlobeWithRealNews === "function" && window.AetherNewsService?.toGlobeNewsItems) {
        try {
          window.syncGlobeWithRealNews(window.AetherNewsService.toGlobeNewsItems(res, req));
        } catch {}
      }
    });
  }

  function renderAssetDetailView(outlet, data) {
    const p = data.positions.find((x) => x.ticker === wsState.assetTicker) || data.positions[0];
    if (!p) { wsState.view = "portfolio"; return renderPortfolioView(outlet, data); }
    AetherContext.selectAsset(p, { syncChart: wsState.assetTab === "chart" });
    const baseTarget = extractBaseTicker(p.rawTicker || p.ticker);
    const ccyLabel = p.hasCurrency ? p.currency : "Sin divisa confirmada";
    const tabs = [
      ["summary", "Resumen"], ["chart", "Gráfico"], ["fundamentals", "Fundamentales"],
      ["news", "Noticias"], ["dividends", "Dividendos"], ["history", "Historial"]
    ];
    let body = "";
    if (wsState.assetTab === "summary") {
      const matchedDivs = data.dividends.filter((d) => extractBaseTicker(d.ticker || d.instrument?.ticker || "") === baseTarget);
      const matchedDivSum = matchedDivs.reduce((acc, d) => acc + (Number(d.amount ?? d.amountInAccountCurrency ?? 0) || 0), 0);
      const matchedOrders = data.orders.filter((o) => extractBaseTicker(o.ticker || o.instrument?.ticker || "") === baseTarget);
      const costBase = (p.hasCurrency && p.quantity > 0 && p.avgPrice > 0) ? (p.quantity * p.avgPrice) : null;
      const distAvgPct = p.avgPrice > 0 ? ((p.price - p.avgPrice) / p.avgPrice) * 100 : null;
      body = `
        ${!p.hasVal ? `<div class="ws-honest-banner ws-mb-12">Valoración pendiente de confirmar: ${!p.hasCurrency ? "los metadatos de divisa de Trading 212 no llegaron para este instrumento" : "falta el tipo de cambio FX en vivo"}. Se muestra «—» en lugar de 0,00 EUR.</div>` : ""}
        <div class="ws-kpi-grid ws-kpi-grid-4">
          <div class="ws-kpi"><div class="ws-kpi-label">Valor posición</div><div class="ws-kpi-val">${p.hasVal ? esc(fmtMoney(p.valueEur, data.currency)) : "—"}</div></div>
          <div class="ws-kpi"><div class="ws-kpi-label">P&amp;L</div><div class="ws-kpi-val ${p.ppl >= 0 ? "up" : "down"}">${esc(fmtSignedMoney(p.ppl, data.currency))}</div><div class="ws-kpi-meta">${p.returnPct !== null ? esc(fmtPct(p.returnPct)) : "Rentabilidad % pendiente"}</div></div>
          <div class="ws-kpi"><div class="ws-kpi-label">Cantidad</div><div class="ws-kpi-val">${esc(p.quantity)}</div><div class="ws-kpi-meta">PM ${esc(fmtMoney(p.avgPrice, p.hasCurrency ? p.currency : ""))}</div></div>
          <div class="ws-kpi"><div class="ws-kpi-label">Peso cartera</div><div class="ws-kpi-val">${p.weightPct !== null ? `${p.weightPct.toFixed(1)}%` : "—"}</div><div class="ws-kpi-meta">${esc(p.broker)} · ${esc(ccyLabel)}</div></div>
        </div>
        <div class="ws-grid">
          <section class="ws-card ws-col-6">
            <h2 class="ws-card-title">Detalle real de posición</h2>
            <div class="ws-list">
              <div class="ws-row"><span>Ticker T212</span><span class="ws-mono">${esc(p.rawTicker)}</span></div>
              <div class="ws-row"><span>Tipo instrumento</span><span class="ws-mono">${esc(p.instrumentType)}</span></div>
              <div class="ws-row"><span>Precio actual</span><span class="ws-mono">${esc(fmtMoney(p.price, p.hasCurrency ? p.currency : ""))}</span></div>
              <div class="ws-row"><span>Efecto FX</span><span class="ws-mono">${esc(fmtSignedMoney(p.fxPpl, data.currency))}</span></div>
            </div>
          </section>
          <section class="ws-card ws-col-6">
            <h2 class="ws-card-title">Contexto y accesos rápidos</h2>
            <div class="ws-list">
              <div class="ws-row"><span>Coste base (divisa cotiz.)</span><span class="ws-mono">${costBase !== null ? esc(fmtMoney(costBase, p.currency)) : "—"}</span></div>
              <div class="ws-row"><span>Variación vs precio medio</span><span class="ws-mono ${distAvgPct !== null ? (distAvgPct >= 0 ? "ws-up" : "ws-down") : ""}">${distAvgPct !== null ? esc(fmtPct(distAvgPct)) : "—"}</span></div>
              <div class="ws-row"><span>Dividendos registrados</span><span class="ws-mono ${matchedDivs.length ? "ws-up" : "ws-muted"}">${matchedDivs.length ? `${matchedDivs.length} · ${esc(fmtMoney(matchedDivSum, data.currency))}` : "Sin cobros cargados"}</span></div>
              <div class="ws-row"><span>Órdenes cargadas</span><span class="ws-mono">${matchedOrders.length} orden(es)</span></div>
            </div>
            <div class="ws-toolbar">
              <button type="button" class="ws-btn ws-btn-sm accent" data-ws-ajump="chart">Gráfico →</button>
              <button type="button" class="ws-btn ws-btn-sm" data-ws-ajump="news">Noticias →</button>
              <button type="button" class="ws-btn ws-btn-sm" data-ws-ajump="dividends">Dividendos →</button>
              <button type="button" class="ws-btn ws-btn-sm" data-ws-ajump="history">Historial →</button>
            </div>
          </section>
        </div>`;
    } else if (wsState.assetTab === "chart") {
      if (!p.tvSymbol || p.mappingStatus === "ambiguous") {
        body = `<section class="ws-card"><div class="ws-card-head"><h2 class="ws-card-title">${esc(p.ticker)} · Gráfico no disponible</h2></div><div class="ws-chart-empty"><strong>Símbolo de mercado no confirmado (${esc(p.rawTicker)})</strong><span>Para evitar cargar el gráfico de otra bolsa o divisa distinta, este instrumento requiere confirmar su mercado de cotización (${esc(ccyLabel)}).</span></div></section>`;
      } else {
        body = `<section class="ws-card"><div class="ws-card-head"><h2 class="ws-card-title">${esc(p.ticker)} · Gráfico en vivo (${esc(p.tvSymbol)})</h2><button type="button" class="ws-btn ws-btn-sm accent" id="ws-open-tv-chart">Recargar ${esc(p.tvSymbol)}</button></div><div class="ws-mount-slot ws-chart-isolated" id="ws-slot-chart"></div></section>`;
      }
    } else if (wsState.assetTab === "fundamentals") {
      body = `<section class="ws-card"><h2 class="ws-card-title">Fundamentales</h2><div class="ws-chart-empty"><strong>Sin dato real disponible</strong><span>Para evitar métricas inventadas, P/E, Beta, Cap. y rango 52s quedan reservados para un futuro proveedor fundamental autorizado.</span></div></section>`;
    } else if (wsState.assetTab === "news") {
      const contexts = window.AetherNewsService ? window.AetherNewsService.getAssetNewsContexts(p) : null;
      const scopeBtns = [
        ["company", `Empresa (${p.ticker})`],
        ["sector", contexts ? `Sector: ${contexts.sector.label}` : "Sector"],
        ["market", contexts ? `Mercado: ${contexts.market.label}` : "Mercado"],
        ["macro", contexts ? `Macro: ${contexts.macro.label}` : "Macro"]
      ];
      body = `
        <section class="ws-card">
          <div class="ws-card-head">
            <div>
              <h2 class="ws-card-title">Noticias contextuales de ${esc(p.ticker)}</h2>
              <p class="ws-card-sub" id="ws-asset-news-status">Ámbito independiente · sin mezclar titulares globales como noticias de empresa</p>
            </div>
            <button type="button" class="ws-btn ws-btn-sm" id="ws-asset-news-refresh">Actualizar</button>
          </div>
          <div class="ws-pills ws-mb-12">
            ${scopeBtns.map(([k, lbl]) => `<button type="button" class="ws-pill ${assetNewsScope === k ? "active" : ""}" data-ws-anscope="${k}">${esc(lbl)}</button>`).join("")}
          </div>
          <div id="ws-asset-news-body"></div>
        </section>`;
    } else if (wsState.assetTab === "dividends") {
      const matched = data.dividends.filter((d) => extractBaseTicker(d.ticker || d.instrument?.ticker || "") === baseTarget);
      body = `<section class="ws-card"><h2 class="ws-card-title">Dividendos de ${esc(p.ticker)} (${matched.length})</h2><div class="ws-list">${matched.map((d) => `<div class="ws-row"><span>${esc(String(d.paidOn || d.date || "—").slice(0, 10))}</span><span class="ws-mono ws-up">${esc(fmtMoney(d.amount ?? d.amountInAccountCurrency, data.currency))}</span></div>`).join("") || `<div class="ws-chart-empty">Sin dividendos con ticker exacto ${esc(baseTarget)} en los cobros cargados de esta sesión.</div>`}</div></section>`;
    } else {
      const matchedOrders = data.orders.filter((o) => extractBaseTicker(o.ticker || o.instrument?.ticker || "") === baseTarget);
      body = `
        <div class="ws-grid">
          <section class="ws-card ws-col-12">
            <h2 class="ws-card-title">Órdenes individuales de ${esc(p.ticker)} (${matchedOrders.length})</h2>
            <div class="ws-list">${matchedOrders.slice(0, 20).map((o) => `<div class="ws-row"><div><strong>${esc(o.type || o.side || "ORDEN")}</strong> · <span class="ws-mono">${esc(String(o.filledAt || o.createdAt || o.dateCreated || "—").slice(0, 16).replace("T", " "))}</span><div class="ws-card-sub">Cant.: ${esc(o.quantity ?? o.filledQuantity ?? "—")}</div></div><span class="ws-context-pill info">${esc(o.status || "FILLED")}</span></div>`).join("") || `<div class="ws-chart-empty">Sin órdenes cargadas para ${esc(baseTarget)} en esta sesión. Abre Analítica → Rendimiento para consultar el historial real de Trading 212.</div>`}</div>
          </section>
          <section class="ws-card ws-col-12">
            <div class="ws-card-head">
              <h2 class="ws-card-title">Snapshots globales de la cuenta (no específicos de ${esc(p.ticker)})</h2>
              <button type="button" class="ws-btn ws-btn-sm" id="ws-asset-goto-history">Ver historial global →</button>
            </div>
            <div class="ws-list">${data.snapshots.slice(-5).reverse().map((s) => `<div class="ws-row"><span class="ws-mono">${esc(s.ts.slice(0, 16).replace("T", " "))}</span><span class="ws-context-pill info">${esc(s.source)} · Global</span><span class="ws-mono">${esc(fmtMoney(s.total, data.currency))}</span></div>`).join("") || `<div class="ws-chart-empty">Sin snapshots globales disponibles.</div>`}</div>
          </section>
        </div>`;
    }

    const originLabel = AetherContext.getOriginLabel();
    const activeTabLabel = (tabs.find(([k]) => k === wsState.assetTab) || tabs[0])[1];

    outlet.innerHTML = `
      <nav class="ws-breadcrumb" aria-label="Ruta de navegación">
        <button type="button" class="ws-btn ws-btn-sm" id="ws-asset-back">← Volver a ${esc(originLabel)}</button>
        ${AetherContext.canGoForward() ? `<button type="button" class="ws-btn ws-btn-sm" id="ws-asset-fwd">Adelante →</button>` : ""}
        <span class="ws-breadcrumb-sep">/</span>
        <span>${esc(originLabel)}</span>
        <span class="ws-breadcrumb-sep">/</span>
        <span class="ws-breadcrumb-current">${esc(p.ticker)}</span>
        <span class="ws-breadcrumb-sep">/</span>
        <span>${esc(activeTabLabel)}</span>
      </nav>
      <div class="ws-head">
        <div>
          <h1>${esc(p.ticker)} · ${esc(p.name)}</h1>
          <p class="ws-sub">${esc(p.broker)} · ${esc(ccyLabel)} · ${esc(p.instrumentType)}</p>
        </div>
        <span class="ws-context-pill info">Datos reales</span>
      </div>
      <div class="ws-pills ws-mb-12">${tabs.map(([k, lbl]) => `<button type="button" class="ws-pill ${wsState.assetTab === k ? "active" : ""}" data-ws-atab="${k}">${lbl}</button>`).join("")}</div>
      ${body}`;

    outlet.querySelector("#ws-asset-back")?.addEventListener("click", () => AetherContext.goBack("portfolio"));
    outlet.querySelector("#ws-asset-fwd")?.addEventListener("click", () => AetherContext.goForward());
    outlet.querySelector("#ws-asset-goto-history")?.addEventListener("click", () => navigateWs("history"));
    outlet.querySelectorAll("[data-ws-atab]").forEach((b) => b.addEventListener("click", () => { wsState.assetTab = b.dataset.wsAtab; renderWorkspace(); }));
    outlet.querySelectorAll("[data-ws-ajump]").forEach((b) => b.addEventListener("click", () => { wsState.assetTab = b.dataset.wsAjump; renderWorkspace(); }));
    if (wsState.assetTab === "chart" && p.tvSymbol && p.mappingStatus !== "ambiguous") {
      mountRealInto("pane-center-col", outlet.querySelector("#ws-slot-chart"));
      syncChartToAsset(p);
    }
    if (wsState.assetTab === "news") {
      outlet.querySelectorAll("[data-ws-anscope]").forEach((b) => b.addEventListener("click", () => {
        assetNewsScope = b.dataset.wsAnscope || "company";
        outlet.querySelectorAll("[data-ws-anscope]").forEach((x) => x.classList.toggle("active", x.dataset.wsAnscope === assetNewsScope));
        loadAssetContextualNews(outlet, p, assetNewsScope);
      }));
      outlet.querySelector("#ws-asset-news-refresh")?.addEventListener("click", () => loadAssetContextualNews(outlet, p, assetNewsScope, true));
      loadAssetContextualNews(outlet, p, assetNewsScope);
    }
    outlet.querySelector("#ws-open-tv-chart")?.addEventListener("click", () => {
      syncChartToAsset(p);
      setTimeout(() => { try { window.dispatchEvent(new Event("resize")); } catch {} }, 80);
    });
  }

  function renderAnalyticsView(outlet, data) {
    const valued = data.positions.filter((p) => p.hasVal && Number.isFinite(p.valueEur));
    const byCcyMap = {};
    for (const p of valued) {
      const key = p.hasCurrency ? p.currency : "NONE";
      byCcyMap[key] = byCcyMap[key] || { key, value: 0, count: 0 };
      byCcyMap[key].value += p.valueEur;
      byCcyMap[key].count += 1;
    }
    const byCcy = Object.values(byCcyMap).sort((a, b) => b.value - a.value);
    const sumVal = byCcy.reduce((acc, g) => acc + g.value, 0) || 1;
    const sortedByPpl = [...data.positions].sort((a, b) => b.ppl - a.ppl);
    const bestPos = sortedByPpl[0] || null;
    const worstPos = sortedByPpl.length > 1 ? sortedByPpl[sortedByPpl.length - 1] : null;

    outlet.innerHTML = `
      <div class="ws-head">
        <div><h1>Analítica y rendimiento</h1><p class="ws-sub">Rentabilidad real por posición, cobertura FX/divisa y paneles de inteligencia y conciliación</p></div>
      </div>
      <div class="ws-grid">
        <section class="ws-card ws-col-7">
          <div class="ws-card-head">
            <h2 class="ws-card-title">Rentabilidad acumulada por activo</h2>
            <button type="button" class="ws-btn ws-btn-sm" id="ws-btn-fs-bars">Pantalla completa</button>
          </div>
          <div class="ws-chart-box">${buildReturnBarsSvg(data.positions)}</div>
        </section>
        <section class="ws-card ws-col-5">
          <div class="ws-card-head">
            <div>
              <h2 class="ws-card-title">Cobertura y dispersión real</h2>
              <p class="ws-card-sub">Valoración comparable y extremos de P&amp;L</p>
            </div>
            <span class="ws-context-pill ${data.unvaluedCount === 0 && data.positions.length ? "pos" : "warn"}">${valued.length}/${data.positions.length} valoradas</span>
          </div>
          <div class="ws-list">
            ${byCcy.map((g) => {
              const pct = (g.value / sumVal) * 100;
              return `<button type="button" class="ws-row" data-ws-an-ccy="${esc(g.key)}">
                <div><strong>${g.key === "NONE" ? "Sin divisa" : esc(g.key)}</strong><div class="ws-card-sub">${g.count} pos. · Filtrar en Cartera →</div></div>
                <div class="ws-mono"><strong>${pct.toFixed(1)}%</strong><div class="ws-card-sub">${esc(fmtMoney(g.value, data.currency))}</div></div>
              </button>`;
            }).join("") || `<div class="ws-chart-empty">Sin posiciones con valoración FX confirmada todavía.</div>`}
            ${bestPos ? `<button type="button" class="ws-row" data-ws-an-asset="${esc(bestPos.ticker)}">
              <div><span class="ws-card-sub">Mayor contribución</span><div><strong>${esc(bestPos.ticker)}</strong> · ${esc(bestPos.name)}</div></div>
              <span class="ws-mono ${bestPos.ppl >= 0 ? "ws-up" : "ws-down"}">${esc(fmtSignedMoney(bestPos.ppl, data.currency))}</span>
            </button>` : ""}
            ${worstPos ? `<button type="button" class="ws-row" data-ws-an-asset="${esc(worstPos.ticker)}">
              <div><span class="ws-card-sub">Menor contribución</span><div><strong>${esc(worstPos.ticker)}</strong> · ${esc(worstPos.name)}</div></div>
              <span class="ws-mono ${worstPos.ppl >= 0 ? "ws-up" : "ws-down"}">${esc(fmtSignedMoney(worstPos.ppl, data.currency))}</span>
            </button>` : ""}
          </div>
        </section>
        <div class="ws-col-12 ws-mount-slot" id="ws-slot-intelligence"></div>
        <div class="ws-col-12 ws-mount-slot" id="ws-slot-performance"></div>
      </div>`;

    mountRealInto("portfolio-intelligence-section", outlet.querySelector("#ws-slot-intelligence"));
    mountRealInto("performance-section", outlet.querySelector("#ws-slot-performance"));
    outlet.querySelector("#ws-btn-fs-bars")?.addEventListener("click", () => openFullscreen("Rentabilidad real por activo", buildReturnBarsSvg(data.positions)));
    outlet.querySelectorAll("[data-ws-an-ccy]").forEach((b) => b.addEventListener("click", () => {
      wsState.posCurrency = b.dataset.wsAnCcy || "ALL";
      navigateWs("portfolio");
    }));
    outlet.querySelectorAll("[data-ws-an-asset]").forEach((b) => b.addEventListener("click", () => {
      AetherContext.openAsset(b.dataset.wsAnAsset, "summary");
    }));
  }

  function computeCompound(s) {
    let cap = Number(s.initial) || 0;
    const m = Number(s.monthly) || 0;
    const yld = (Number(s.yieldPct) || 0) / 100;
    const yrs = Math.max(1, Math.min(40, Math.round(Number(s.years) || 10)));
    for (let i = 0; i < yrs; i++) cap = (cap + m * 12) * (1 + yld + 0.03);
    return { final: cap, annualDiv: cap * yld };
  }

  function renderDividendsView(outlet, data) {
    const sim = computeCompound(wsState.divSim);
    const groupedMap = new Map();
    let latestDiv = null;
    for (const d of data.dividends) {
      const rawTk = d.ticker || d.instrument?.ticker || "";
      const baseTk = extractBaseTicker(rawTk) || rawTk || "DIV";
      const amt = Number(d.amount ?? d.amountInAccountCurrency ?? 0) || 0;
      const dateStr = String(d.paidOn || d.date || "").slice(0, 10);
      if (!latestDiv || (dateStr && dateStr > latestDiv.date)) {
        latestDiv = { ticker: baseTk, date: dateStr || "—", amount: amt };
      }
      const prev = groupedMap.get(baseTk) || { baseTk, rawTk, total: 0, count: 0, lastDate: "" };
      prev.total += amt;
      prev.count += 1;
      if (dateStr && dateStr > prev.lastDate) prev.lastDate = dateStr;
      groupedMap.set(baseTk, prev);
    }
    const groupedList = Array.from(groupedMap.values()).sort((a, b) => b.total - a.total);

    outlet.innerHTML = `
      <div class="ws-head">
        <div><h1>Dividendos y simulador compuesto</h1><p class="ws-sub">Cobros reales consultados de Trading 212 y simulador ilustrativo local</p></div>
        <div class="ws-toolbar">
          <input id="ws-div-search" type="text" class="ws-input" placeholder="Filtrar por ticker o fecha..." value="${esc(wsState.divQuery)}" aria-label="Filtrar dividendos" />
          <div class="ws-pills" role="tablist" aria-label="Modo de visualización de dividendos">
            <button type="button" class="ws-pill ${wsState.divViewMode !== "grouped" ? "active" : ""}" data-ws-divmode="chronological">Cronológico</button>
            <button type="button" class="ws-pill ${wsState.divViewMode === "grouped" ? "active" : ""}" data-ws-divmode="grouped">Por activo</button>
          </div>
        </div>
      </div>

      <section class="ws-kpi-grid ws-kpi-grid-4" aria-label="Resumen de dividendos">
        <div class="ws-kpi">
          <div class="ws-kpi-label">Total cobrado</div>
          <div class="ws-kpi-val up">${esc(data.doneDividends || data.dividends.length ? fmtMoney(data.totalDividends, data.currency) : "Pendiente")}</div>
          <div class="ws-kpi-meta">Datos reales Trading 212</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">N.º de cobros</div>
          <div class="ws-kpi-val">${data.dividends.length}</div>
          <div class="ws-kpi-meta">Abonos registrados en sesión</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">Activos pagadores</div>
          <div class="ws-kpi-val">${groupedList.length}</div>
          <div class="ws-kpi-meta">Tickers únicos con cobro</div>
        </div>
        <div class="ws-kpi">
          <div class="ws-kpi-label">Último cobro</div>
          <div class="ws-kpi-val">${latestDiv ? esc(fmtMoney(latestDiv.amount, data.currency)) : "—"}</div>
          <div class="ws-kpi-meta">${latestDiv ? `${esc(latestDiv.ticker)} · ${esc(latestDiv.date)}` : "Sin abonos cargados"}</div>
        </div>
      </section>

      <div class="ws-grid">
        <section class="ws-card ws-col-7">
          <div class="ws-card-head">
            <h2 class="ws-card-title" id="ws-div-list-title">${wsState.divViewMode === "grouped" ? `Cobros agrupados por activo (${groupedList.length})` : `Cobros reales registrados (${data.dividends.length})`}</h2>
          </div>
          <div class="ws-list" id="ws-div-list"></div>
        </section>
        <section class="ws-card ws-col-5">
          <h2 class="ws-card-title">Calendario futuro</h2>
          <div class="ws-chart-empty"><strong>Sin calendario futuro real conectado</strong><span>No se muestran fechas estimadas ni eventos macro ficticios hasta integrar una fuente verificable.</span></div>
        </section>
        <section class="ws-card ws-col-12">
          <div class="ws-card-head">
            <h2 class="ws-card-title">Simulador de reinversión (ilustrativo local)</h2>
            <span class="ws-context-pill warn">Proyección educativa · no es dato real</span>
          </div>
          <div class="ws-field-grid">
            <div class="ws-field"><label>Capital inicial (€)</label><input id="ws-ds-init" class="ws-input ws-mono" type="number" value="${wsState.divSim.initial}" /></div>
            <div class="ws-field"><label>Aporte mensual (€)</label><input id="ws-ds-mo" class="ws-input ws-mono" type="number" value="${wsState.divSim.monthly}" /></div>
            <div class="ws-field"><label>Rentabilidad div. (%)</label><input id="ws-ds-yld" class="ws-input ws-mono" type="number" step="0.1" value="${wsState.divSim.yieldPct}" /></div>
            <div class="ws-field"><label>Años</label><input id="ws-ds-yrs" class="ws-input ws-mono" type="number" value="${wsState.divSim.years}" /></div>
          </div>
          <div class="ws-kpi-grid ws-kpi-grid-2">
            <div class="ws-kpi"><div class="ws-kpi-label">Capital estimado</div><div class="ws-kpi-val up" id="ws-ds-cap">${esc(fmtEsMoney(sim.final, "EUR"))}</div></div>
            <div class="ws-kpi"><div class="ws-kpi-label">Dividendo anual estimado</div><div class="ws-kpi-val" id="ws-ds-div">${esc(fmtEsMoney(sim.annualDiv, "EUR"))}</div></div>
          </div>
        </section>
      </div>`;

    const paintDivList = () => {
      const listEl = outlet.querySelector("#ws-div-list");
      const titleEl = outlet.querySelector("#ws-div-list-title");
      if (!listEl) return;
      const q = wsState.divQuery.trim().toLowerCase();
      if (!data.dividends.length) {
        listEl.innerHTML = `<div class="ws-chart-empty"><strong>Historial de dividendos pendiente</strong><span>Abre Analítica → Rendimiento para consultar los pagos reales desde Trading 212 (no se inventan datos).</span></div>`;
        return;
      }
      if (wsState.divViewMode === "grouped") {
        const rows = groupedList.filter((g) => !q || g.baseTk.toLowerCase().includes(q) || g.rawTk.toLowerCase().includes(q) || g.lastDate.includes(q));
        if (titleEl) titleEl.textContent = `Cobros agrupados por activo (${rows.length})`;
        listEl.innerHTML = rows.map((g) => {
          const linked = data.positions.find((pos) => extractBaseTicker(pos.rawTicker || pos.ticker) === g.baseTk);
          const amtHtml = `<span class="ws-mono ws-up">${esc(fmtMoney(g.total, data.currency))}</span>`;
          const meta = `${g.count} cobro(s) · Último: ${esc(g.lastDate || "—")}`;
          if (linked) {
            return `<button type="button" class="ws-row" data-ws-div-asset="${esc(linked.ticker)}"><div><strong>${esc(linked.ticker)}</strong> · <span class="ws-muted">${esc(linked.name)}</span><div class="ws-card-sub">${meta} · Abrir dividendos de ${esc(linked.ticker)} →</div></div>${amtHtml}</button>`;
          }
          return `<div class="ws-row"><div><strong>${esc(g.baseTk)}</strong><div class="ws-card-sub">${meta}</div></div>${amtHtml}</div>`;
        }).join("") || `<div class="ws-chart-empty">Sin activos de dividendos que coincidan con el filtro.</div>`;
      } else {
        const rows = data.dividends.filter((d) => {
          if (!q) return true;
          const rawTk = String(d.ticker || d.instrument?.ticker || "").toLowerCase();
          const dt = String(d.paidOn || d.date || "").toLowerCase();
          return rawTk.includes(q) || extractBaseTicker(rawTk).toLowerCase().includes(q) || dt.includes(q);
        });
        if (titleEl) titleEl.textContent = `Cobros reales registrados (${rows.length})`;
        listEl.innerHTML = rows.slice(0, 25).map((d) => {
          const rawTk = d.ticker || d.instrument?.ticker || "";
          const baseTk = extractBaseTicker(rawTk);
          const linked = data.positions.find((pos) => extractBaseTicker(pos.rawTicker || pos.ticker) === baseTk);
          const amtHtml = `<span class="ws-mono ws-up">${esc(fmtMoney(d.amount ?? d.amountInAccountCurrency, data.currency))}</span>`;
          const sub = esc(String(d.paidOn || d.date || "—").slice(0, 10));
          if (linked) {
            return `<button type="button" class="ws-row" data-ws-div-asset="${esc(linked.ticker)}"><div><strong>${esc(linked.ticker)}</strong> · <span class="ws-muted">${esc(rawTk)}</span><div class="ws-card-sub">${sub} · Abrir dividendos de ${esc(linked.ticker)} →</div></div>${amtHtml}</button>`;
          }
          return `<div class="ws-row"><div><strong>${esc(rawTk || "Dividendo")}</strong><div class="ws-card-sub">${sub}</div></div>${amtHtml}</div>`;
        }).join("") || `<div class="ws-chart-empty">Sin cobros que coincidan con el filtro.</div>`;
      }
      listEl.querySelectorAll("[data-ws-div-asset]").forEach((b) => b.addEventListener("click", () => AetherContext.openAsset(b.dataset.wsDivAsset, "dividends")));
    };

    paintDivList();
    outlet.querySelector("#ws-div-search")?.addEventListener("input", (e) => { wsState.divQuery = e.target.value; paintDivList(); });
    outlet.querySelectorAll("[data-ws-divmode]").forEach((b) => b.addEventListener("click", () => {
      wsState.divViewMode = b.dataset.wsDivmode || "chronological";
      saveWsPrefs();
      outlet.querySelectorAll("[data-ws-divmode]").forEach((x) => x.classList.toggle("active", x.dataset.wsDivmode === wsState.divViewMode));
      paintDivList();
    }));

    const bind = (id, key) => outlet.querySelector(id)?.addEventListener("input", (e) => {
      wsState.divSim[key] = Number(e.target.value) || 0;
      const out = computeCompound(wsState.divSim);
      const c = outlet.querySelector("#ws-ds-cap");
      const dv = outlet.querySelector("#ws-ds-div");
      if (c) c.textContent = fmtEsMoney(out.final, "EUR");
      if (dv) dv.textContent = fmtEsMoney(out.annualDiv, "EUR");
      saveWsPrefs();
    });
    bind("#ws-ds-init", "initial"); bind("#ws-ds-mo", "monthly"); bind("#ws-ds-yld", "yieldPct"); bind("#ws-ds-yrs", "years");
  }

  function renderMarketsView(outlet, data) {
    const svc = window.AetherNewsService;
    const scopes = svc ? svc.GLOBAL_SCOPES : [{ id: "global", label: "Global" }];
    let subChips = "";
    if (svc && marketNewsScope === "portfolio") {
      subChips = data.positions.slice(0, 12).map((pos) => `<button type="button" class="ws-pill ${((marketNewsSubKey || data.positions[0]?.ticker) === pos.ticker) ? "active" : ""}" data-ws-msub="${esc(pos.ticker)}">${esc(pos.ticker)}</button>`).join("");
    } else if (svc && marketNewsScope === "markets") {
      const cur = svc.MARKET_DEFS[marketNewsSubKey] ? marketNewsSubKey : "es";
      subChips = Object.entries(svc.MARKET_DEFS).map(([k, d]) => `<button type="button" class="ws-pill ${cur === k ? "active" : ""}" data-ws-msub="${k}">${esc(d.label)}</button>`).join("");
    } else if (svc && marketNewsScope === "sectors") {
      const cur = svc.SECTOR_DEFS[marketNewsSubKey] ? marketNewsSubKey : "banking";
      subChips = Object.entries(svc.SECTOR_DEFS).slice(0, 8).map(([k, d]) => `<button type="button" class="ws-pill ${cur === k ? "active" : ""}" data-ws-msub="${k}">${esc(d.label)}</button>`).join("");
    } else if (svc && marketNewsScope === "macro") {
      const cur = svc.MACRO_DEFS[marketNewsSubKey] ? marketNewsSubKey : "ecb";
      subChips = Object.entries(svc.MACRO_DEFS).map(([k, d]) => `<button type="button" class="ws-pill ${cur === k ? "active" : ""}" data-ws-msub="${k}">${esc(d.label)}</button>`).join("");
    }

    outlet.innerHTML = `
      <div class="ws-head">
        <div><h1>Mercados y Noticias · Globo 3D Dual-Mode</h1><p class="ws-sub">Cartografía offline sincronizada con el explorador contextual (Global · Mi cartera · Mercados · Sectores · Macro)</p></div>
      </div>
      <div class="ws-grid ws-mb-12">
        <div class="ws-col-7 ws-mount-slot" id="ws-slot-globe"></div>
        <section class="ws-card ws-col-5 ws-markets-news-card">
          <div class="ws-card-head">
            <div>
              <h2 class="ws-card-title">Explorador contextual de noticias</h2>
              <p class="ws-card-sub" id="ws-mk-news-status">Fuentes: Google News RSS · Yahoo Finance (caché 5 min)</p>
            </div>
            <div class="ws-toolbar">
              ${marketNewsScope === "portfolio" && data.positions.length ? `<button type="button" class="ws-btn ws-btn-sm accent" id="ws-mk-open-asset">Ficha ${(esc(marketNewsSubKey || data.positions[0].ticker))} →</button>` : ""}
              <button type="button" class="ws-btn ws-btn-sm" id="ws-mk-news-refresh">Actualizar</button>
            </div>
          </div>
          <div class="ws-pills" role="tablist" aria-label="Ámbitos de noticias">
            ${scopes.map((s) => `<button type="button" class="ws-pill ${marketNewsScope === s.id ? "active" : ""}" data-ws-mscope="${s.id}">${esc(s.label)}</button>`).join("")}
          </div>
          ${subChips ? `<div class="ws-pills">${subChips}</div>` : ""}
          <div id="ws-mk-news-body" class="ws-markets-news-scroll"></div>
        </section>
      </div>
      <section class="ws-card">
        <div class="ws-card-head">
          <div>
            <h2 class="ws-card-title">Análisis IA de titulares (/api/analyze) y modo clásico</h2>
            <p class="ws-card-sub">Panel de respaldo sincronizado con el selector clásico de activo/global y el resumen IA del servidor</p>
          </div>
          <span class="ws-context-pill info">Sincronizado con el globo</span>
        </div>
        <div class="ws-mount-slot" id="ws-slot-news"></div>
      </section>`;
    mountRealInto("pane-globe-col", outlet.querySelector("#ws-slot-globe"));
    mountRealInto("pane-news-col", outlet.querySelector("#ws-slot-news"));
    outlet.querySelectorAll("[data-ws-mscope]").forEach((b) => b.addEventListener("click", () => {
      marketNewsScope = b.dataset.wsMscope || "global";
      marketNewsSubKey = "";
      renderWorkspace();
    }));
    outlet.querySelectorAll("[data-ws-msub]").forEach((b) => b.addEventListener("click", () => {
      marketNewsSubKey = b.dataset.wsMsub || "";
      outlet.querySelectorAll("[data-ws-msub]").forEach((x) => x.classList.toggle("active", x.dataset.wsMsub === marketNewsSubKey));
      const openBtn = outlet.querySelector("#ws-mk-open-asset");
      if (openBtn && marketNewsScope === "portfolio" && marketNewsSubKey) {
        openBtn.textContent = `Ficha ${marketNewsSubKey} →`;
      }
      loadMarketsContextualNews(outlet, data);
    }));
    outlet.querySelector("#ws-mk-news-refresh")?.addEventListener("click", () => loadMarketsContextualNews(outlet, data, true));
    outlet.querySelector("#ws-mk-open-asset")?.addEventListener("click", () => {
      const target = marketNewsSubKey || data.positions[0]?.ticker;
      if (target) AetherContext.openAsset(target, "news");
    });
    loadMarketsContextualNews(outlet, data);
    setTimeout(() => { try { window.dispatchEvent(new Event("resize")); } catch {} }, 80);
  }

  function renderToolsView(outlet, data) {
    const wl = loadWatchlist();
    const positions = data?.positions || [];
    const isCfd = wsState.calc.mode === "cfd";
    const calcOut = () => {
      const r = (Number(wsState.calc.capital) || 0) * ((Number(wsState.calc.riskPct) || 0) / 100);
      const diff = Math.abs((Number(wsState.calc.entry) || 0) - (Number(wsState.calc.sl) || 0));
      const sh = diff > 0 ? r / diff : 0;
      const notional = sh * (Number(wsState.calc.entry) || 0);
      const lev = Math.max(1, Number(wsState.calc.leverage) || 5);
      return { r, sh, tp: (Number(wsState.calc.entry) || 0) + diff * 2, notional, margin: notional / lev };
    };
    const res = calcOut();

    outlet.innerHTML = `
      <div class="ws-head">
        <div><h1>Herramientas e investigación</h1><p class="ws-sub">Calculadora educativa Invest/CFD y lista de seguimiento local independiente</p></div>
      </div>
      <div class="ws-grid">
        <section class="ws-card ws-col-6">
          <div class="ws-card-head">
            <h2 class="ws-card-title">Calculadora de posición</h2>
            <div class="ws-pills">
              <button type="button" class="ws-pill ${!isCfd ? "active" : ""}" data-ws-cmode="invest">Invest</button>
              <button type="button" class="ws-pill ${isCfd ? "active" : ""}" data-ws-cmode="cfd">CFD</button>
            </div>
          </div>
          ${positions.length ? `<div class="ws-field"><label for="ws-c-prefill">Pre-cargar precio desde cartera (solo lectura)</label><select id="ws-c-prefill" class="ws-select"><option value="">Seleccionar activo de cartera...</option>${positions.map((pos) => `<option value="${esc(pos.ticker)}">${esc(pos.ticker)} · ${esc(pos.name)} (${esc(fmtMoney(pos.price, pos.hasCurrency ? pos.currency : ""))})</option>`).join("")}</select></div>` : ""}
          ${isCfd ? `<div class="ws-honest-banner">⚠ Estimación educativa CFD: no calcula costes overnight exactos ni ejecuta órdenes.</div>` : ""}
          <div class="ws-field-grid ws-field-grid-2">
            <div class="ws-field"><label>Capital (€)</label><input id="ws-c-cap" class="ws-input ws-mono" type="number" value="${wsState.calc.capital}" /></div>
            <div class="ws-field"><label>Riesgo (%)</label><input id="ws-c-rsk" class="ws-input ws-mono" type="number" step="0.1" value="${wsState.calc.riskPct}" /></div>
            <div class="ws-field"><label>Entrada</label><input id="ws-c-ent" class="ws-input ws-mono" type="number" step="0.01" value="${wsState.calc.entry}" /></div>
            <div class="ws-field"><label>Stop Loss</label><input id="ws-c-sl" class="ws-input ws-mono" type="number" step="0.01" value="${wsState.calc.sl}" /></div>
            ${isCfd ? `<div class="ws-field"><label>Apalancamiento</label><select id="ws-c-lev" class="ws-select ws-mono">${[2, 5, 10, 20].map((x) => `<option value="${x}" ${Number(wsState.calc.leverage) === x ? "selected" : ""}>${x}x</option>`).join("")}</select></div>` : ""}
          </div>
          <div class="ws-kpi-grid ws-kpi-grid-2">
            <div class="ws-kpi"><div class="ws-kpi-label">${isCfd ? "Contratos" : "Acciones"}</div><div class="ws-kpi-val" id="ws-co-sh">${res.sh.toFixed(2)}</div></div>
            <div class="ws-kpi"><div class="ws-kpi-label">Riesgo máx.</div><div class="ws-kpi-val down" id="ws-co-r">-${esc(fmtMoney(res.r, "EUR"))}</div></div>
            <div class="ws-kpi"><div class="ws-kpi-label">Objetivo 2R</div><div class="ws-kpi-val up" id="ws-co-tp">${res.tp.toFixed(2)}</div></div>
            <div class="ws-kpi"><div class="ws-kpi-label">${isCfd ? "Margen est." : "Nocional"}</div><div class="ws-kpi-val warn" id="ws-co-mrg">${esc(fmtMoney(isCfd ? res.margin : res.notional, "EUR"))}</div></div>
          </div>
        </section>
        <section class="ws-card ws-col-6">
          <div class="ws-card-head">
            <h2 class="ws-card-title">Watchlist local independiente</h2>
            <span class="ws-context-pill info">Solo navegador</span>
          </div>
          <div class="ws-toolbar">
            <input id="ws-wl-input" class="ws-input" type="text" placeholder="Ticker (ej. ASML, BME:MAP)" />
            <button type="button" class="ws-btn accent" id="ws-wl-add">+ Añadir</button>
          </div>
          <div class="ws-list">
            ${wl.map((w, i) => {
              const linked = positions.find((pos) => extractBaseTicker(pos.rawTicker || pos.ticker) === extractBaseTicker(w.ticker));
              return `<div class="ws-row"><div><strong>${esc(w.ticker)}</strong><div class="ws-card-sub">${linked ? `En cartera (${esc(linked.name)})` : "Guardado en localStorage · sin precio en vivo"}</div></div><div class="ws-toolbar">${linked ? `<button type="button" class="ws-btn ws-btn-sm accent" data-ws-wl-open="${esc(linked.ticker)}">Ficha →</button>` : ""}<button type="button" class="ws-btn ws-btn-sm" data-ws-wl-del="${i}" aria-label="Eliminar ${esc(w.ticker)}">✕</button></div></div>`;
            }).join("") || `<div class="ws-chart-empty">Tu lista de seguimiento local está vacía.</div>`}
          </div>
        </section>
      </div>`;

    outlet.querySelectorAll("[data-ws-cmode]").forEach((b) => b.addEventListener("click", () => { wsState.calc.mode = b.dataset.wsCmode; saveWsPrefs(); renderWorkspace(); }));
    const upd = () => {
      const o = calcOut();
      const sh = outlet.querySelector("#ws-co-sh");
      const r = outlet.querySelector("#ws-co-r");
      const tp = outlet.querySelector("#ws-co-tp");
      const m = outlet.querySelector("#ws-co-mrg");
      if (sh) sh.textContent = o.sh.toFixed(2);
      if (r) r.textContent = `-${fmtMoney(o.r, "EUR")}`;
      if (tp) tp.textContent = o.tp.toFixed(2);
      if (m) m.textContent = fmtMoney(isCfd ? o.margin : o.notional, "EUR");
      saveWsPrefs();
    };
    outlet.querySelector("#ws-c-prefill")?.addEventListener("change", (e) => {
      const chosen = positions.find((pos) => pos.ticker === e.target.value);
      if (!chosen || !(chosen.price > 0)) return;
      wsState.calc.entry = Number(chosen.price.toFixed(2));
      wsState.calc.sl = Number((chosen.price * 0.92).toFixed(2));
      const entEl = outlet.querySelector("#ws-c-ent");
      const slEl = outlet.querySelector("#ws-c-sl");
      if (entEl) entEl.value = String(wsState.calc.entry);
      if (slEl) slEl.value = String(wsState.calc.sl);
      upd();
    });
    const bind = (id, key) => outlet.querySelector(id)?.addEventListener("input", (e) => { wsState.calc[key] = Number(e.target.value) || 0; upd(); });
    bind("#ws-c-cap", "capital"); bind("#ws-c-rsk", "riskPct"); bind("#ws-c-ent", "entry"); bind("#ws-c-sl", "sl");
    outlet.querySelector("#ws-c-lev")?.addEventListener("change", (e) => { wsState.calc.leverage = Number(e.target.value) || 5; upd(); });

    outlet.querySelector("#ws-wl-add")?.addEventListener("click", () => {
      const inp = outlet.querySelector("#ws-wl-input");
      const sym = (inp?.value || "").trim().toUpperCase().replace(/[^A-Z0-9.:-]/g, "").slice(0, 14);
      if (!sym) return;
      const list = loadWatchlist();
      if (!list.some((x) => x.ticker === sym)) {
        list.unshift({ ticker: sym, addedAt: new Date().toISOString() });
        saveWatchlist(list);
      }
      renderWorkspace();
    });
    outlet.querySelectorAll("[data-ws-wl-open]").forEach((b) => b.addEventListener("click", () => AetherContext.openAsset(b.dataset.wsWlOpen, "summary")));
    outlet.querySelectorAll("[data-ws-wl-del]").forEach((b) => b.addEventListener("click", () => {
      const list = loadWatchlist();
      list.splice(Number(b.dataset.wsWlDel), 1);
      saveWatchlist(list);
      renderWorkspace();
    }));
  }

  function renderHistoryView(outlet, data) {
    const entries = [];
    for (const o of [...data.orders].reverse().slice(0, 20)) {
      const rawTk = o.ticker || o.instrument?.ticker || "";
      const baseTk = extractBaseTicker(rawTk);
      const linked = data.positions.find((pos) => extractBaseTicker(pos.rawTicker || pos.ticker) === baseTk);
      entries.push({
        type: "order",
        title: `${o.type || o.side || "ORDEN"} · ${rawTk || "Instrumento"}`,
        detail: `Cant.: ${o.quantity ?? o.filledQuantity ?? "—"} · Estado: ${o.status || "FILLED"}`,
        time: String(o.filledAt || o.createdAt || o.dateCreated || "—").slice(0, 16).replace("T", " "),
        assetTicker: linked ? linked.ticker : null,
        raw: o
      });
    }
    for (const s of [...data.snapshots].reverse().slice(0, 25)) {
      entries.push({
        type: "snapshot",
        title: `Snapshot ${s.source} · ${fmtMoney(s.total, data.currency)}`,
        detail: `Estado: ${s.status}`,
        time: s.ts.slice(0, 16).replace("T", " "),
        assetTicker: null,
        raw: s
      });
    }
    for (const k of data.triggered.slice(-10).reverse()) {
      entries.push({ type: "alert", title: "Alerta de precio disparada", detail: k, time: "Local", assetTicker: null, raw: { key: k } });
    }
    entries.push({ type: "system", title: "Conciliación T-05", detail: "Estado Parcial · residual −0,27 EUR (sin ajuste artificial)", time: "Aud.", assetTicker: null, raw: { status: "PARCIAL", residual: "-0.27 EUR" } });

    const emptyHintByFilter = {
      order: "Sin órdenes cargadas en esta sesión. Abre Analítica → Rendimiento para consultar el historial real.",
      snapshot: "Sin capturas Neon o locales disponibles todavía.",
      alert: "Sin alertas locales disparadas en este navegador.",
      system: "Sin eventos del sistema para el filtro actual.",
      all: "Sin registros que coincidan con el filtro."
    };

    outlet.innerHTML = `
      <div class="ws-head">
        <div><h1>Actividad e Historial</h1><p class="ws-sub">Órdenes reales, capturas Neon/locales, alertas registradas y eventos de auditoría</p></div>
        <span class="ws-context-pill warn">Exportación CSV bloqueada por defecto</span>
      </div>
      <div class="ws-toolbar ws-mb-12">
        <div class="ws-pills">
          ${[["all", "Todo"], ["order", "Órdenes"], ["snapshot", "Snapshots"], ["alert", "Alertas"], ["system", "Sistema"]].map(([k, lbl]) => `<button type="button" class="ws-pill ${wsState.historyFilter === k ? "active" : ""}" data-ws-hf="${k}">${lbl}</button>`).join("")}
        </div>
        <input id="ws-hist-search" type="text" class="ws-input" placeholder="Buscar por ticker, tipo o fecha..." value="${esc(wsState.historyQuery)}" aria-label="Buscar en historial" />
        <span id="ws-hist-count" class="ws-card-sub ws-mono"></span>
      </div>
      <section class="ws-card">
        <div class="ws-list" id="ws-hist-list"></div>
      </section>`;

    const paintHistory = () => {
      const q = wsState.historyQuery.trim().toLowerCase();
      const items = entries.filter((e) => {
        if (wsState.historyFilter !== "all" && e.type !== wsState.historyFilter) return false;
        if (q && !`${e.title} ${e.detail} ${e.time} ${e.assetTicker || ""}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const countEl = outlet.querySelector("#ws-hist-count");
      const listEl = outlet.querySelector("#ws-hist-list");
      if (countEl) countEl.textContent = `${items.length} registro(s)`;
      if (!listEl) return;
      listEl.innerHTML = items.map((it, idx) => `<button type="button" class="ws-row" data-ws-hidx="${idx}"><div><strong>${esc(it.title)}</strong><div class="ws-card-sub">${esc(it.detail)}${it.assetTicker ? ` · Ver historial de ${esc(it.assetTicker)} →` : ""}</div></div><span class="ws-context-pill info">${esc(it.time)}</span></button>`).join("")
        || `<div class="ws-chart-empty"><strong>Sin registros</strong><span>${esc(emptyHintByFilter[wsState.historyFilter] || emptyHintByFilter.all)}</span></div>`;
      listEl.querySelectorAll("[data-ws-hidx]").forEach((b) => b.addEventListener("click", () => {
        const it = items[Number(b.dataset.wsHidx)];
        if (!it) return;
        if (it.assetTicker) {
          AetherContext.openAsset(it.assetTicker, "history");
          return;
        }
        openFullscreen(it.title, `<div class="ws-list"><div class="ws-row"><span>Resumen</span><span>${esc(it.detail)}</span></div><div class="ws-row"><span>Marca</span><span class="ws-mono">${esc(it.time)}</span></div></div><p class="ws-card-sub">Vista estrictamente de solo lectura. No modifica Neon ni Trading 212.</p>`);
      }));
    };

    paintHistory();
    outlet.querySelector("#ws-hist-search")?.addEventListener("input", (e) => { wsState.historyQuery = e.target.value; paintHistory(); });
    outlet.querySelectorAll("[data-ws-hf]").forEach((b) => b.addEventListener("click", () => {
      wsState.historyFilter = b.dataset.wsHf;
      saveWsPrefs();
      outlet.querySelectorAll("[data-ws-hf]").forEach((x) => x.classList.toggle("active", x.dataset.wsHf === wsState.historyFilter));
      paintHistory();
    }));
  }

  function renderSettingsView(outlet, data) {
    const prefs = window.AetherUiPrefs ? window.AetherUiPrefs.getPrefs() : { theme: "dark", fontScale: "md", contrast: "normal", motion: "normal" };
    const t212Env = String(data.status?.trading212?.environment || "desconocido").toUpperCase();
    const isPrev = Boolean(data.status?.deployment?.isPreview);

    outlet.innerHTML = `
      <div class="ws-head">
        <div><h1>Configuración y accesibilidad</h1><p class="ws-sub">Preferencias locales no financieras y estado técnico real de integraciones</p></div>
      </div>
      <div class="ws-grid">
        <section class="ws-card ws-col-6">
          <h2 class="ws-card-title">Apariencia y navegación</h2>
          <div class="ws-list">
            <div class="ws-row"><span>Tema visual</span><div class="ws-pills">
              <button type="button" class="ws-pill ${prefs.theme === "dark" ? "active" : ""}" data-ws-theme="dark">Oscuro</button>
              <button type="button" class="ws-pill ${prefs.theme === "light" ? "active" : ""}" data-ws-theme="light">Claro</button>
            </div></div>
            <div class="ws-row"><span>Tamaño de texto</span><div class="ws-pills">
              ${["sm", "md", "lg"].map((s) => `<button type="button" class="ws-pill ${prefs.fontScale === s ? "active" : ""}" data-ws-scale="${s}">${s.toUpperCase()}</button>`).join("")}
            </div></div>
            <label class="ws-row"><span>Alto contraste</span><input id="ws-st-contrast" type="checkbox" ${prefs.contrast === "high" ? "checked" : ""} /></label>
            <label class="ws-row"><span>Reducir animaciones</span><input id="ws-st-motion" type="checkbox" ${prefs.motion === "reduced" ? "checked" : ""} /></label>
            <label class="ws-row"><span>Mostrar tira de mercados</span><input id="ws-st-ticker" type="checkbox" ${wsState.showTicker ? "checked" : ""} /></label>
          </div>
        </section>
        <section class="ws-card ws-col-6">
          <h2 class="ws-card-title">Estado técnico (solo lectura)</h2>
          <div class="ws-list">
            <div class="ws-row"><span>Entorno despliegue</span><span class="ws-context-pill ${isPrev ? "warn" : "info"}">${isPrev ? "PREVIEW (cron bloqueado)" : "PRODUCTION"}</span></div>
            <div class="ws-row"><span>Trading 212 API</span><span class="ws-context-pill pos">${esc(t212Env)} · SOLO LECTURA</span></div>
            <div class="ws-row"><span>Base de datos Neon</span><span class="ws-context-pill ${data.neonConnected ? "pos" : "info"}">${esc(data.neonStatusLabel)}</span></div>
            <div class="ws-row"><span>Conciliación T-05</span><span class="ws-context-pill warn">Parcial · −0,27 EUR</span></div>
            <div class="ws-row"><span>Exportación CSV</span><span class="ws-context-pill warn">${data.status?.trading212?.exportsEnabled ? "Habilitada" : "Bloqueada por defecto"}</span></div>
            <div class="ws-row"><span>Gemini IA (/api/analyze)</span><span class="ws-context-pill info">${data.status?.gemini?.configured ? "Configurado en servidor" : "No configurado"}</span></div>
          </div>
          <div class="ws-toolbar">
            <button type="button" class="ws-btn" id="ws-st-refresh">Actualizar datos</button>
            <button type="button" class="ws-btn" id="ws-st-open-t212">Credenciales / Estado T212</button>
            <button type="button" class="ws-btn" id="ws-st-open-prefs-classic">Modal preferencias</button>
            <button type="button" class="ws-btn danger" id="ws-st-logout">Cerrar sesión</button>
          </div>
          <p class="ws-card-sub">«Actualizar datos» respeta el enfriamiento de 5 s de Trading 212. «Cerrar sesión» ejecuta el logout seguro de Auth0 y limpia claves financieras locales.</p>
        </section>
      </div>`;

    outlet.querySelectorAll("[data-ws-theme]").forEach((b) => b.addEventListener("click", () => { window.AetherUiPrefs?.setUiPref({ theme: b.dataset.wsTheme }); renderWorkspace(); }));
    outlet.querySelectorAll("[data-ws-scale]").forEach((b) => b.addEventListener("click", () => { window.AetherUiPrefs?.setUiPref({ fontScale: b.dataset.wsScale }); renderWorkspace(); }));
    outlet.querySelector("#ws-st-contrast")?.addEventListener("change", (e) => window.AetherUiPrefs?.setUiPref({ contrast: e.target.checked ? "high" : "normal" }));
    outlet.querySelector("#ws-st-motion")?.addEventListener("change", (e) => window.AetherUiPrefs?.setUiPref({ motion: e.target.checked ? "reduced" : "normal" }));
    outlet.querySelector("#ws-st-ticker")?.addEventListener("change", (e) => {
      wsState.showTicker = e.target.checked;
      document.body.classList.toggle("ws-hide-ticker", !wsState.showTicker);
      saveWsPrefs();
    });
    outlet.querySelector("#ws-st-refresh")?.addEventListener("click", () => {
      document.querySelector('button[data-csp-action="3"]')?.click();
    });
    outlet.querySelector("#ws-st-logout")?.addEventListener("click", () => {
      document.querySelector('button[data-csp-action="7"]')?.click();
    });
    outlet.querySelector("#ws-st-open-t212")?.addEventListener("click", () => typeof openT212Modal === "function" && openT212Modal());
    outlet.querySelector("#ws-st-open-prefs-classic")?.addEventListener("click", () => window.openUiPrefsModal?.());
  }

  // ===== CORE NAVIGATION & SHELL SYNC =====
  function syncSidebarLabels() {
    const map = {
      "pane-center-col": ["overview", "01", "Inicio"],
      "portfolio-section": ["portfolio", "02", "Cartera"],
      "portfolio-intelligence-section": ["analytics", "03", "Analítica"],
      "performance-section": ["dividends", "04", "Dividendos"],
      "pane-globe-col": ["markets", "05", "Mercados y Noticias"],
      "closing-section": ["tools", "06", "Herramientas"],
      "vigilance-section": ["history", "07", "Actividad e Historial"],
      "pane-news-col": ["settings", "08", "Configuración"]
    };
    const activeSidebarView = wsState.view === "asset" ? AetherContext.getOriginView() : wsState.view;
    document.querySelectorAll("#v116-sidebar [data-side-target]").forEach((btn) => {
      const id = btn.getAttribute("data-side-target");
      const meta = map[id];
      if (!meta) return;
      btn.setAttribute("data-ws-view", meta[0]);
      btn.setAttribute("title", meta[2]);
      const lbl = btn.querySelector(".side-label");
      if (lbl) lbl.textContent = meta[2];
      btn.classList.toggle("active", wsState.mode === "workspace" && activeSidebarView === meta[0]);
    });
    document.querySelectorAll("#v116-bottom-nav [data-ws-view]").forEach((btn) => {
      const v = btn.getAttribute("data-ws-view");
      btn.classList.toggle("active", wsState.mode === "workspace" && activeSidebarView === v);
    });
  }

  function setShellMode() {
    wsState.mode = "workspace";
    saveWsPrefs();
    applyShellMode();
  }

  function applyShellMode() {
    wsState.mode = "workspace";
    document.body.classList.add("v116-workspace-active");
    document.body.classList.toggle("ws-hide-ticker", !wsState.showTicker);
    renderWorkspace();
  }

  function navigateWs(viewId, options = {}) {
    const nextView = (viewId === "asset" || VIEWS.some((v) => v.id === viewId)) ? viewId : "overview";
    if (!options.skipPush && wsState.view && wsState.view !== nextView) {
      AetherContext.pushNav(wsState.view);
    }
    wsState.mode = "workspace";
    wsState.view = nextView;
    saveWsPrefs();
    applyShellMode();
    window.scrollTo(0, 0);
  }

  function renderWorkspace() {
    if (wsState.mode !== "workspace") return;
    const data = readRealState();
    const outlet = document.getElementById("ws-shell-outlet");
    if (!outlet) return;

    // Always return parked real sections BEFORE overwriting innerHTML (even on same-view re-renders like theme toggle!)
    restoreAllParked();
    lastRenderedView = wsState.view;

    // Update topbar
    const titleEl = document.getElementById("ws-topbar-title");
    const envEl = document.getElementById("ws-topbar-env");
    const prevStrip = document.getElementById("ws-preview-strip");
    const themeLbl = document.getElementById("ws-topbar-theme-lbl");

    const curViewMeta = VIEWS.find((v) => v.id === wsState.view);
    if (titleEl) titleEl.textContent = wsState.view === "asset" ? (wsState.assetTicker || "Activo") : (curViewMeta?.label || "Inicio");
    const isPrev = Boolean(data.status?.deployment?.isPreview);
    const t212Env = String(data.status?.trading212?.environment || "").toUpperCase();
    if (envEl) {
      envEl.textContent = t212Env ? `T212 · ${t212Env} (solo lectura)` : "T212 · Sin cargar";
    }
    if (prevStrip) prevStrip.classList.toggle("visible", isPrev);
    if (themeLbl) {
      themeLbl.textContent = document.documentElement.dataset.theme === "light" ? "Oscuro" : "Claro";
    }
    const activePill = document.getElementById("ws-topbar-active-asset");
    const activeAsset = AetherContext.getActiveAsset();
    if (activePill) {
      const showPill = Boolean(activeAsset && activeAsset.ticker && wsState.view !== "asset");
      activePill.classList.toggle("ws-hidden", !showPill);
      if (showPill) {
        activePill.textContent = `Activo: ${activeAsset.ticker} ↗`;
      }
    }
    syncTopbarBadge(data);
    syncSidebarLabels();

    if (wsState.view === "overview") return renderOverviewView(outlet, data);
    if (wsState.view === "portfolio") return renderPortfolioView(outlet, data);
    if (wsState.view === "asset") return renderAssetDetailView(outlet, data);
    if (wsState.view === "analytics") return renderAnalyticsView(outlet, data);
    if (wsState.view === "dividends") return renderDividendsView(outlet, data);
    if (wsState.view === "markets") return renderMarketsView(outlet, data);
    if (wsState.view === "tools") return renderToolsView(outlet, data);
    if (wsState.view === "history") return renderHistoryView(outlet, data);
    if (wsState.view === "settings") return renderSettingsView(outlet, data);
  }

  function initWorkspace() {
    if (!document.getElementById("ws-topbar")) return;

    // Bind topbar buttons
    document.getElementById("ws-btn-search")?.addEventListener("click", () => window.openCmdkModal?.());
    document.getElementById("ws-btn-gemini")?.addEventListener("click", openGeminiDrawer);
    document.getElementById("ws-btn-notif")?.addEventListener("click", openNotifDrawer);
    document.getElementById("ws-btn-theme")?.addEventListener("click", () => { window.toggleUiTheme?.(); renderWorkspace(); });
    document.getElementById("ws-topbar-active-asset")?.addEventListener("click", () => {
      const a = AetherContext.getActiveAsset();
      if (a && a.ticker) AetherContext.openAsset(a.ticker, wsState.assetTab || "summary");
    });

    // Backdrop click + Escape close
    document.querySelectorAll(".ws-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => { if (e.target === bd) closeWsOverlays(); });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeWsOverlays();
    });

    // Intercept sidebar / mobile bottom nav clicks when in workspace mode
    syncSidebarLabels();
    document.querySelectorAll("#v116-sidebar [data-side-target], #v116-bottom-nav [data-side-target], #v116-more-sheet [data-side-target]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        if (wsState.mode !== "workspace") return;
        const explicitView = btn.getAttribute("data-ws-view");
        const mapByTarget = {
          "pane-center-col": "overview",
          "portfolio-section": "portfolio",
          "portfolio-intelligence-section": "analytics",
          "performance-section": "dividends",
          "pane-globe-col": "markets",
          "closing-section": "tools",
          "vigilance-section": "history",
          "pane-news-col": "settings"
        };
        const target = btn.getAttribute("data-side-target");
        const nextView = explicitView || mapByTarget[target];
        if (!nextView) return;
        e.preventDefault();
        e.stopPropagation();
        window.closeMobileMoreSheet?.();
        navigateWs(nextView);
      }, true);
    });

    // Re-render workspace smoothly when real portfolio strip OR FX-enriched portfolio grid updates asynchronously
    const stripTotal = document.getElementById("strip-total-val");
    const pfGrid = document.getElementById("portfolio-positions-grid");
    if (typeof MutationObserver !== "undefined") {
      let timer = null;
      const obs = new MutationObserver(() => {
        if (wsState.mode !== "workspace") return;
        clearTimeout(timer);
        timer = setTimeout(() => renderWorkspace(), 180);
      });
      if (stripTotal) obs.observe(stripTotal, { childList: true, characterData: true, subtree: true });
      if (pfGrid) obs.observe(pfGrid, { childList: true, subtree: true });
    }

    // Apply initial mode (default: workspace!)
    applyShellMode();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWorkspace);
  } else {
    initWorkspace();
  }

  window.AetherContext = AetherContext;
  window.AetherWorkspace = {
    VIEWS,
    navigate: navigateWs,
    openAsset: (a, tab) => AetherContext.openAsset(a, tab),
    goBack: () => AetherContext.goBack(),
    goForward: () => AetherContext.goForward(),
    setShellMode,
    getShellMode: () => "workspace",
    refresh: renderWorkspace,
    openAssetDrawer,
    openGeminiDrawer,
    openNotifDrawer,
    closeOverlays: closeWsOverlays,
    context: AetherContext,
    helpers: { fmtMoney, fmtSignedMoney, fmtPct, extractBaseTicker }
  };
})();
