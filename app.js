const LEGACY_API_KEY_STORAGE = 'aetherterm_gemini_api_key_v1';
    const LEGACY_T212_CREDS_STORAGE = 'aetherterm_t212_creds_v1';
    try {
      localStorage.removeItem(LEGACY_API_KEY_STORAGE);
      localStorage.removeItem(LEGACY_T212_CREDS_STORAGE);
      localStorage.removeItem('aetherterm_app_token_v1');
    } catch (e) {}
    let serverIntegrationStatus = {
      deployment: { environment: 'unknown', isPreview: false },
      gemini: { configured: false },
      trading212: { configured: false, environment: null, exportsEnabled: true }
    };

    function isPreviewDeployment() {
      return serverIntegrationStatus.deployment?.isPreview === true;
    }

    function clearSensitiveFinancialLocalStorage(storage) {
      const target = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!target || typeof target.removeItem !== 'function') return;
      for (const key of ['aetherterm_t212_history_progress_v1', 'aetherterm_daily_snapshots_v1']) {
        try {
          target.removeItem(key);
        } catch (e) {}
      }
    }

    function updatePreviewEnvironmentUI() {
      const banner = document.getElementById('preview-env-banner');
      const bannerText = document.getElementById('preview-env-banner-text');
      const autoBadge = document.getElementById('strip-auto-badge');
      const preview = isPreviewDeployment();

      if (banner) {
        banner.classList.toggle('hidden', !preview);
      }
      if (bannerText && preview) {
        const t212Env = serverIntegrationStatus.trading212?.environment;
        bannerText.textContent = t212Env === 'demo'
          ? 'PREVIEW · T212 DEMO (SOLO LECTURA)'
          : (t212Env === 'live'
            ? 'PREVIEW · T212 LIVE (SOLO LECTURA)'
            : 'PREVIEW · ENTORNO DE PRUEBAS');
      }
      if (autoBadge) {
        autoBadge.textContent = preview ? 'Manual' : 'Auto';
      }
    }
    const TICKER_TAPE_STORAGE = 'aetherterm_ticker_tape_v1';
    const SYMBOL_OVERRIDES_STORAGE = 'aetherterm_symbol_overrides_v1';
    // APP_TOKEN no se guarda en localStorage del navegador para evitar exponer secretos en cliente.
    const FAVORITES_STORAGE = 'aetherterm_favorites_v1';
    const ASSET_NOTES_STORAGE = 'aetherterm_asset_notes_v1';

    const DEFAULT_TICKER_ITEMS = [
      { description: "IBEX 35", proName: "BME:IBC" },
      { description: "ORO XAU/USD", proName: "OANDA:XAUUSD" },
      { description: "PLATA XAG/USD", proName: "OANDA:XAGUSD" },
      { description: "NASDAQ 100", proName: "NASDAQ:NDX" },
      { description: "EUR/USD", proName: "FX:EURUSD" },
      { description: "INDRA (BME)", proName: "BME:IDR" },
      { description: "PETRÓLEO BRENT", proName: "TVC:UKOIL" },
      { description: "BITCOIN", proName: "BINANCE:BTCUSDT" }
    ];

    const DEFAULT_QUICK_ASSETS = [
      { label: 'IBEX 35', fullTitle: 'IBEX 35 (BME:IBC)', symbol: 'BME:IBC', yahooTicker: '^IBEX', newsQuery: 'IBEX 35 bolsa', short: 'IBEX', quoteCcy: 'EUR', fxToEur: 1.0, defaultEntry: 11500, decimals: 2, source: 'CFD' },
      { label: 'Oro XAU/USD', fullTitle: 'Oro XAU/USD (OANDA:XAUUSD)', symbol: 'OANDA:XAUUSD', yahooTicker: 'GC=F', newsQuery: 'precio del oro mercado', short: 'ORO', quoteCcy: 'USD', fxToEur: null, defaultEntry: 3728.00, decimals: 2, source: 'CFD' },
      { label: 'Plata XAG/USD', fullTitle: 'Plata XAG/USD (OANDA:XAGUSD)', symbol: 'OANDA:XAGUSD', yahooTicker: 'SI=F', newsQuery: 'precio de la plata mercado', short: 'PLATA', quoteCcy: 'USD', fxToEur: null, defaultEntry: 44.50, decimals: 2, source: 'CFD' },
      { label: 'Nasdaq 100', fullTitle: 'Nasdaq 100 (NASDAQ:NDX)', symbol: 'NASDAQ:NDX', yahooTicker: '^NDX', newsQuery: 'Nasdaq 100 bolsa', short: 'NDX', quoteCcy: 'USD', fxToEur: null, defaultEntry: 21480.00, decimals: 2, source: 'CFD' },
      { label: 'Indra (BME:IDR)', fullTitle: 'Indra (BME:IDR)', symbol: 'BME:IDR', yahooTicker: 'IDR.MC', newsQuery: 'Indra acciones bolsa', short: 'INDRA', quoteCcy: 'EUR', fxToEur: 1.0, defaultEntry: 18.45, decimals: 2, source: 'CFD' },
      { label: 'EUR/USD', fullTitle: 'EUR/USD (FX:EURUSD)', symbol: 'FX:EURUSD', yahooTicker: 'EURUSD=X', newsQuery: 'EUR USD BCE', short: 'EURUSD', quoteCcy: 'USD', fxToEur: null, defaultEntry: 1.0850, decimals: 4, source: 'CFD' }
    ];

    let tickerTapeItems = [];
    let symbolOverrides = {};
    let quickAssetsList = [...DEFAULT_QUICK_ASSETS];
    let t212AccountState = null;
    let lastT212SummaryAt = null;
    let lastValidLiveQuote = null;
    let liveQuoteRequestSequence = 0;
    const LIVE_QUOTE_MAX_AGE_MS = 4 * 60 * 60 * 1000;
    const T212_POSITION_PRICE_MAX_AGE_MS = 60 * 60 * 1000;
    let performanceAttributionModulePromise = null;
    let performanceAttributionRenderSequence = 0;
    let historicalFxEnrichmentCacheKey = "";
    let historicalFxEnrichmentCacheResult = null;
    let historicalFxEnrichmentCacheAt = 0;
    let historicalFxEnrichmentPromise = null;
    let historicalFxEnrichmentPromiseKey = "";
    let transactionAuditModulePromise = null;
    let transactionAuditRenderSequence = 0;
    let transactionAuditLastRenderKey = null;
    const PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS = 5 * 60 * 1000;
    const T212_HISTORY_CACHE_TTL_MS = 30 * 60 * 1000;
    let t212ActivityState = {
      pendingOrders: [],
      orders: [],
      dividends: [],
      transactions: [],
      cursors: { transactions: null, dividends: null, orders: null },
      doneSections: { transactions: false, dividends: false, orders: false },
      transactionMappingRefreshPending: false,
      dividendMappingRefreshPending: false,
      duplicatesRemoved: 0,
      truncated: false,
      transactionsTruncated: true,
      truncatedSections: { transactions: true, dividends: true, orders: true },
      sectionErrors: { transactions: null, dividends: null, orders: null },
      updatedAt: 0
    };
    let historyFetchInFlight = null;
    let historySyncSeenIds = null;

    function computeMoneyWeightedXirr(cashFlows, terminalValue, terminalDate = new Date()) {
      const calculator = window.AetherTermXirr?.computeMoneyWeightedXirr;
      return typeof calculator === 'function'
        ? calculator(cashFlows, terminalValue, terminalDate)
        : null;
    }
    async function getHistoricalFxEnrichedTransactions(transactions, accountCurrency) {
      const sourceItems = Array.isArray(transactions) ? transactions : [];
      const baseCurrency = normalizeCurrencyCode(accountCurrency || "");
      const helpers = window.AetherTermPerformanceSummary;
      if (!baseCurrency || !helpers?.applyHistoricalFxToTransactions || !sourceItems.length) {
        return { items: sourceItems, estimatedCount: 0, estimatedInterestCount: 0, estimatedFlowCount: 0, estimatedFeeCount: 0, unresolvedByCurrency: [], error: null };
      }

      const eligibleTypes = new Set(["DEPOSIT", "WITHDRAW", "TRANSFER", "FEE", "INTEREST_ON_FREE_CASH", "LENDING_INTEREST"]);
      const pending = sourceItems.filter((item) => {
        const type = String(item?.type || "").trim().toUpperCase();
        if (!eligibleTypes.has(type)) return false;
        const currency = normalizeCurrencyCode(item?.originalCurrency || item?.currency || "");
        const date = typeof item?.dateTime === "string" ? item.dateTime : "";
        const alreadyConverted = item?.convertedAmount !== null && item?.convertedAmount !== undefined &&
          Number.isFinite(Number(item.convertedAmount)) &&
          normalizeCurrencyCode(item?.baseCurrency || "") === baseCurrency &&
          item?.fxSource !== "missing_fx";
        return Boolean(currency && currency !== baseCurrency && Number.isFinite(Date.parse(date)) && !alreadyConverted);
      });
      const currencies = [...new Set(pending.map((item) =>
        normalizeCurrencyCode(item.originalCurrency || item.currency || "")
      ))].filter(Boolean).sort();
      if (!pending.length || !currencies.length) {
        return { items: sourceItems, estimatedCount: 0, estimatedInterestCount: 0, estimatedFlowCount: 0, estimatedFeeCount: 0, unresolvedByCurrency: [], error: null };
      }

      const dates = pending.map((item) => new Date(item.dateTime).toISOString().slice(0, 10)).sort();
      const from = dates[0];
      const to = dates[dates.length - 1];
      const fingerprint = pending.map((item) => [
        item.id || item.reference || "",
        item.type || "",
        item.dateTime || "",
        item.originalAmount ?? item.amount ?? "",
        item.originalCurrency || item.currency || ""
      ].join(":")).join("|");
      const key = [baseCurrency, currencies.join(","), from, to, fingerprint].join("||");
      const now = Date.now();
      if (key === historicalFxEnrichmentCacheKey && historicalFxEnrichmentCacheResult &&
          now - historicalFxEnrichmentCacheAt < (historicalFxEnrichmentCacheResult.error ? 5 * 60 * 1000 : 6 * 60 * 60 * 1000)) {
        return historicalFxEnrichmentCacheResult;
      }
      if (key === historicalFxEnrichmentPromiseKey && historicalFxEnrichmentPromise) {
        return historicalFxEnrichmentPromise;
      }

      historicalFxEnrichmentPromiseKey = key;
      historicalFxEnrichmentPromise = (async () => {
        try {
          const query = new URLSearchParams({
            section: "historical-fx",
            base: baseCurrency,
            currencies: currencies.join(","),
            from,
            to
          });
          const response = await fetch("/api/t212?" + query.toString(), {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
            credentials: "same-origin"
          });
          const payload = await response.json().catch(() => null);
          if (!response.ok || payload?.ok !== true || !payload?.rates) {
            const providerDiagnostics = [
              payload?.error,
              ...(Array.isArray(payload?.warnings) ? payload.warnings : [])
            ].filter((value) => typeof value === "string" && value.trim()).join(" · ");
            throw new Error(providerDiagnostics || "No se pudieron recuperar los tipos históricos diarios del BCE.");
          }
          const enriched = helpers.applyHistoricalFxToTransactions(
            sourceItems,
            baseCurrency,
            payload.rates,
            { maxCarryForwardDays: 7 }
          );
          return {
            ...enriched,
            error: null,
            source: payload.source,
            transport: payload.transport,
            rateConvention: payload.rateConvention,
            unavailableCurrencies: Array.isArray(payload.unavailableCurrencies) ? payload.unavailableCurrencies : [],
            observationCount: Number(payload.observationCount || 0),
            dateRange: { from: payload.from, to: payload.to }
          };
        } catch (error) {
          return {
            items: sourceItems,
            estimatedCount: 0,
            estimatedInterestCount: 0,
            estimatedFlowCount: 0,
            estimatedFeeCount: 0,
            unresolvedByCurrency: currencies.map((currency) => ({
              currency,
              count: pending.filter((item) => normalizeCurrencyCode(item.originalCurrency || item.currency || "") === currency).length
            })),
            error: String(error?.message || "No se pudo completar la conversión histórica de referencia.").slice(0, 200)
          };
        }
      })();

      const result = await historicalFxEnrichmentPromise;
      historicalFxEnrichmentCacheKey = key;
      historicalFxEnrichmentCacheResult = result;
      historicalFxEnrichmentCacheAt = Date.now();
      historicalFxEnrichmentPromise = null;
      historicalFxEnrichmentPromiseKey = "";
      return result;
    }

    function renderIntegrityIndicator(acc, totalsMeta) {
      const badgeEl = document.getElementById('perf-integrity-badge');
      const sumEl = document.getElementById('perf-integrity-summary');
      const metaEl = document.getElementById('perf-integrity-meta');
      if (!badgeEl || !sumEl || !metaEl) return;

      const hasSyncedHistory = Number(t212ActivityState.updatedAt || 0) > 0;
      const hasError = Boolean(t212ActivityState.lastError) ||
        (Array.isArray(t212ActivityState.errors) && t212ActivityState.errors.length > 0);
      const isPartial = hasError ||
        Boolean(t212ActivityState.truncated) ||
        Boolean(t212ActivityState.transactionsTruncated) ||
        Number(totalsMeta.unconvertedTxCount || 0) > 0 ||
        Number(totalsMeta.undatedExternalTxCount || 0) > 0 ||
        Number(totalsMeta.unreliableExternalTxCount || 0) > 0 ||
        Number(totalsMeta.duplicateExternalTxCount || 0) > 0 ||
        Number(totalsMeta.unconvertedTransferCount || 0) > 0 ||
        Number(totalsMeta.undatedTransferCount || 0) > 0 ||
        Number(totalsMeta.unreliableTransferCount || 0) > 0 ||
        Number(totalsMeta.duplicateTransferCount || 0) > 0 ||
        Number(totalsMeta.unconvertedDivCount || 0) > 0 ||
        Number(totalsMeta.returnOfCapitalCount || 0) > 0 ||
        Number(totalsMeta.duplicateDividendCount || 0) > 0 ||
        Number(totalsMeta.unclassifiedDistributionCount || 0) > 0 ||
        Number(totalsMeta.unreconciledFeeCount || 0) > 0 ||
        Number(totalsMeta.unclassifiedTransactionCount || 0) > 0 ||
        !Boolean(t212ActivityState.doneSections?.transactions) ||
        !Boolean(t212ActivityState.doneSections?.dividends) ||
        !Boolean(t212ActivityState.doneSections?.orders);

      const allHistorySectionsDownloaded = Boolean(
        t212ActivityState.doneSections?.transactions &&
        t212ActivityState.doneSections?.dividends &&
        t212ActivityState.doneSections?.orders
      );
      const countTotal = (t212ActivityState.orders?.length || 0) +
        (t212ActivityState.dividends?.length || 0) +
        (t212ActivityState.transactions?.length || 0);

      let summaryText = 'Sincroniza o abre el panel para evaluar la integridad del historial.';
      if (hasError && !hasSyncedHistory) {
        const errorMessage = String(
          t212ActivityState.lastError || t212ActivityState.errors?.[0] || 'error de red'
        ).slice(0, 220);
        summaryText = 'Fallo al obtener historial: ' + errorMessage + '.';
      } else if (t212ActivityState.loadingInProgress) {
        summaryText = 'Cargando historial: ' + countTotal + ' movimientos. ' +
          (hasSyncedHistory ? 'Se conservan los datos válidos ya descargados.' : 'Todavía no hay una lectura completa.');
      } else if (!hasSyncedHistory) {
        summaryText = serverIntegrationStatus.trading212?.configured
          ? 'Historial aún no consultado. Abre una pestaña del rendimiento para iniciar la carga.'
          : 'Trading 212 no está configurado en el servidor; el historial no se ha consultado.';
      } else if (isPartial) {
        const reasons = [];
        if (!t212ActivityState.doneSections?.transactions) reasons.push('transacciones pendientes');
        if (!t212ActivityState.doneSections?.dividends) reasons.push('dividendos pendientes');
        if (!t212ActivityState.doneSections?.orders) reasons.push('órdenes pendientes');
        if (totalsMeta.unconvertedTxCount > 0) reasons.push(totalsMeta.unconvertedTxCount + ' movimiento(s) DEPOSIT/WITHDRAW sin importe válido o conversión histórica verificable a ' + acc);
        if (totalsMeta.undatedExternalTxCount > 0) reasons.push(totalsMeta.undatedExternalTxCount + ' movimiento(s) DEPOSIT/WITHDRAW sin fecha válida');
        if (totalsMeta.unreliableExternalTxCount > 0) reasons.push(totalsMeta.unreliableExternalTxCount + ' movimiento(s) DEPOSIT/WITHDRAW sin ID original fiable');
        if (totalsMeta.duplicateExternalTxCount > 0) reasons.push(totalsMeta.duplicateExternalTxCount + ' movimiento(s) DEPOSIT/WITHDRAW duplicado(s) por ID');
        if (totalsMeta.unconvertedTransferCount > 0) reasons.push(totalsMeta.unconvertedTransferCount + ' transferencia(s) interna(s) sin importe válido o conversión histórica verificable a ' + acc);
        if (totalsMeta.undatedTransferCount > 0) reasons.push(totalsMeta.undatedTransferCount + ' transferencia(s) interna(s) sin fecha válida');
        if (totalsMeta.unreliableTransferCount > 0) reasons.push(totalsMeta.unreliableTransferCount + ' transferencia(s) interna(s) sin ID original fiable');
        if (totalsMeta.duplicateTransferCount > 0) reasons.push(totalsMeta.duplicateTransferCount + ' transferencia(s) interna(s) duplicada(s) por ID');
        if (totalsMeta.unconvertedDivCount > 0) reasons.push(totalsMeta.unconvertedDivCount + ' dividendo(s) en divisa extranjera sin convertir');
        if (totalsMeta.returnOfCapitalCount > 0) reasons.push(totalsMeta.returnOfCapitalCount + ' devolución(es) de capital pendientes de conciliar');
        if (totalsMeta.duplicateDividendCount > 0) reasons.push(totalsMeta.duplicateDividendCount + ' distribución(es) duplicada(s) por ID de origen');
        if (totalsMeta.unclassifiedDistributionCount > 0) reasons.push(totalsMeta.unclassifiedDistributionCount + ' distribución(es) fiscal(es) o sin tipo reconocido');
        if (totalsMeta.unreconciledFeeCount > 0) reasons.push(totalsMeta.unreconciledFeeCount + ' registro(s) FEE pendientes de clasificar y atribuir a ejecuciones o costes del broker');
        if (totalsMeta.unclassifiedTransactionCount > 0) reasons.push(totalsMeta.unclassifiedTransactionCount + ' movimiento(s) con tipo no reconocido');
        if (totalsMeta.transferMatchedCount > 0) reasons.push(totalsMeta.transferMatchedCount + ' transferencia(s) internas contabilizadas dentro de los flujos de Invest, separadas de los depósitos bancarios');
        if (hasError) {
          const errorMessage = String(t212ActivityState.lastError || t212ActivityState.errors?.[0] || 'error de red').slice(0, 180);
          reasons.push('última petición: ' + errorMessage);
        }
        const transactionStatus = isTransactionHistoryIncomplete(t212ActivityState, totalsMeta)
          ? 'Capital neto y TIR pendientes de completar transacciones.'
          : 'Capital neto y TIR disponibles con las transacciones y transferencias completas.';
        const statusLabel = allHistorySectionsDownloaded ? 'Conciliación pendiente' : 'Parcial';
        summaryText = allHistorySectionsDownloaded
          ? statusLabel + ': Las tres secciones del historial están descargadas. ' + 'Conciliación pendiente: ' + reasons.join(' · ') + '. ' + transactionStatus
          : statusLabel + ': historial incompleto (' + (reasons.join(' · ') || 'faltan secciones por confirmar') + '). ' + transactionStatus;
      } else if (countTotal === 0) {
        summaryText = 'Trading 212 ha confirmado las tres secciones del historial y no ha devuelto órdenes, dividendos ni transacciones para el ámbito disponible.';
      } else {
        summaryText = 'Historial recuperado sin truncado ni incidencias de integridad pendientes. Las transferencias entre cuentas se contabilizan por separado dentro de los flujos de Invest.';
      }

      const updatedAtMs = Number(t212ActivityState.updatedAt || 0);
      const updatedAtDate = new Date(updatedAtMs);
      const updatedAtIso = hasSyncedHistory && Number.isFinite(updatedAtDate.getTime())
        ? updatedAtDate.toISOString()
        : null;
      const historyAgeMs = updatedAtIso ? Math.max(0, Date.now() - updatedAtMs) : 0;
      const isStale = Boolean(updatedAtIso) &&
        !t212ActivityState.loadingInProgress &&
        historyAgeMs > T212_HISTORY_CACHE_TTL_MS;
      if (isStale && !isPartial && hasSyncedHistory) {
        summaryText += ' La última lectura válida supera los 30 minutos; se conserva como referencia y no se presenta como actual.';
      }
      let coverageState = 'not_requested';
      if (t212ActivityState.loadingInProgress) {
        coverageState = 'loading';
      } else if (hasError) {
        coverageState = 'error';
      } else if (!hasSyncedHistory) {
        coverageState = serverIntegrationStatus.trading212?.configured ? 'not_requested' : 'not_configured';
      } else if (isPartial) {
        coverageState = allHistorySectionsDownloaded ? 'needs_reconciliation' : 'partial';
      } else if (countTotal === 0) {
        coverageState = 'empty';
      } else if (isStale) {
        coverageState = 'stale';
      } else {
        coverageState = 'ready';
      }

      const coverage = normalizeDashboardDataStatusForUi({
        state: coverageState,
        source: 'Trading 212',
        updatedAt: updatedAtIso,
        recordCount: updatedAtIso ? countTotal : null,
        recordNoun: 'movimiento',
        recordNounPlural: 'movimientos',
        currency: /^[A-Z]{3}$/.test(String(acc || '')) ? acc : null,
        requestedPeriod: 'Historial disponible',
        hasPreviousData: Boolean(updatedAtIso),
        isStale: isStale,
        retryable: hasError ? true : null,
        reasonCodes: [
          ...(hasError ? ['history_fetch_error'] : []),
          ...(!allHistorySectionsDownloaded && hasSyncedHistory ? ['incomplete_history_sections'] : []),
          ...(allHistorySectionsDownloaded && isPartial ? ['history_needs_reconciliation'] : [])
        ],
        summary: summaryText
      });

      const badgeToneClass = coverage.tone === 'danger'
        ? 'px-2 py-0.5 rounded text-[11px] font-bold bg-rose-950/70 text-rose-300 border border-rose-500/40'
        : coverage.tone === 'warning' || coverage.tone === 'info'
          ? 'px-2 py-0.5 rounded text-[11px] font-bold bg-amber-950/70 text-amber-300 border border-amber-500/40'
          : coverage.tone === 'success'
            ? 'px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-500/40'
            : 'px-2 py-0.5 rounded text-[11px] font-bold bg-term-elevated text-slate-300 border border-term-border';

      badgeEl.textContent = coverage.label;
      badgeEl.className = badgeToneClass;
      badgeEl.dataset.coverageStatus = coverage.state;
      badgeEl.dataset.coverageHasPreviousData = coverage.hasPreviousData ? 'true' : 'false';
      badgeEl.title = coverage.label + ': ' + coverage.summary;
      badgeEl.setAttribute('aria-label', 'Integridad del historial: ' + coverage.label + '. ' + coverage.summary);
      sumEl.textContent = summaryText;
      sumEl.dataset.coverageStatus = coverage.state;
      sumEl.title = coverage.summary;

      const syncTime = updatedAtIso
        ? new Date(updatedAtMs).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
        : '—';
      const oldestStr = t212ActivityState.oldestRecordAt
        ? new Date(t212ActivityState.oldestRecordAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
        : '—';
      const dupes = Number(t212ActivityState.duplicatesRemoved || 0);
      metaEl.textContent = 'Movimientos: ' + countTotal + ' · Más antiguo: ' + oldestStr +
        ' · Duplicados omitidos (carga): ' + dupes + ' · Sync: ' + syncTime;
      metaEl.dataset.coverageStatus = coverage.state;
      metaEl.title = formatDashboardDataStatusMetadata(coverage);
    }

    const T212_PROGRESS_STORAGE = 'aetherterm_t212_history_progress_v1';
    const T212_DIVIDEND_MAPPING_STORAGE = 'aetherterm_t212_dividend_mapping_version';
    const T212_DIVIDEND_MAPPING_PENDING_STORAGE = 'aetherterm_t212_dividend_mapping_pending_version';
    const T212_DIVIDEND_MAPPING_VERSION = 4;
    const T212_TRANSACTION_MAPPING_STORAGE = 'aetherterm_t212_transaction_mapping_version';
    const T212_TRANSACTION_MAPPING_PENDING_STORAGE = 'aetherterm_t212_transaction_mapping_pending_version';
    const T212_TRANSACTION_MAPPING_VERSION = 1;
    const HISTORY_SECTION_ORDER = ['transactions', 'dividends', 'orders'];
    const HISTORY_CLIENT_MAX_PAGES_PER_SECTION = 250;

    function buildClientHistoryRecordKey(item, idx = 0) {
      if (!item || typeof item !== 'object') return `idx:${idx}`;
      // A synthesized legacy fill ID keeps the row identifiable within its
      // batch, but is not a broker ID. It must not be used to merge two
      // different executions that happen to share the same visible fields.
      if (item.sourceIdReliable === false) return `unreliable:${idx}`;
      const id = item.id ?? item.reference ?? null;
      // Orders, dividends and transactions are merged separately, so the T212
      // record ID alone is the stable deduplication key.
      if (id !== null && id !== undefined && String(id).trim() !== '') {
        return `id:${String(id).trim()}`;
      }
      // Sin ID estable no deduplicamos por semejanza: conservamos cada registro.
      // El índice local evita colisiones dentro del lote combinado.
      return `idx:${idx}`;
    }

    function mergeHistoryItemsUnique(existingItems, incomingItems) {
      const merged = [];
      const seen = new Set();
      let dupes = 0;
      for (const it of (existingItems || [])) {
        const k = buildClientHistoryRecordKey(it, merged.length);
        if (seen.has(k)) { dupes += 1; continue; }
        seen.add(k);
        merged.push(it);
      }
      for (const it of (incomingItems || [])) {
        const k = buildClientHistoryRecordKey(it, merged.length);
        if (seen.has(k)) { dupes += 1; continue; }
        seen.add(k);
        merged.push(it);
      }
      return { merged, dupes };
    }

    function createHistorySyncIdentitySets() {
      return {
        orders: new Set(),
        dividends: new Set(),
        transactions: new Set()
      };
    }

    // Count only stable IDs repeated within this pagination run. Existing
    // localStorage records are merge baselines, not fresh broker duplicates.
    function countHistorySyncDuplicates(section, items) {
      const seen = historySyncSeenIds?.[section];
      if (!(seen instanceof Set)) return 0;
      let duplicates = 0;
      for (const item of (Array.isArray(items) ? items : [])) {
        if (!item || typeof item !== 'object' || item.sourceIdReliable === false) continue;
        const identity = item.id ?? item.reference;
        if (identity === null || identity === undefined || !String(identity).trim()) continue;
        const key = String(identity).trim();
        if (seen.has(key)) duplicates += 1;
        else seen.add(key);
      }
      return duplicates;
    }

    function mergeTrading212HistoryBatch(section, batchItems, serverDuplicateCount = 0) {
      const items = Array.isArray(batchItems) ? batchItems : [];
      const safeServerDuplicateCount = Number(serverDuplicateCount);
      const duplicatesInSync = countHistorySyncDuplicates(section, items) +
        (Number.isFinite(safeServerDuplicateCount) && safeServerDuplicateCount > 0
          ? Math.floor(safeServerDuplicateCount)
          : 0);
      if (section === 'orders') {
        const merged = mergeHistoryItemsUnique(t212ActivityState.orders, items);
        t212ActivityState.orders = merged.merged;
        t212ActivityState.duplicatesRemoved = Number(t212ActivityState.duplicatesRemoved || 0) + duplicatesInSync;
      } else if (section === 'dividends') {
        const merged = mergeHistoryItemsUnique(t212ActivityState.dividends, items);
        t212ActivityState.dividends = merged.merged;
        t212ActivityState.duplicatesRemoved = Number(t212ActivityState.duplicatesRemoved || 0) + duplicatesInSync;
      } else if (section === 'transactions') {
        const merged = mergeHistoryItemsUnique(t212ActivityState.transactions, items);
        t212ActivityState.transactions = merged.merged;
        t212ActivityState.duplicatesRemoved = Number(t212ActivityState.duplicatesRemoved || 0) + duplicatesInSync;
      }
      refreshHistoryOldestTimestamp();
    }

    function buildHistoryProgressPayload(state = {}) {
      const caps = { orders: 2000, dividends: 1000, transactions: 2500 };
      const payload = {
        orders: [],
        dividends: [],
        transactions: [],
        cursors: { ...(state.cursors || {}) },
        doneSections: { ...(state.doneSections || {}) },
        oldestRecordAt: state.oldestRecordAt || null,
        sectionErrors: { ...(state.sectionErrors || {}) },
        updatedAt: Number(state.updatedAt || 0)
      };
      for (const section of Object.keys(caps)) {
        const items = Array.isArray(state[section]) ? state[section] : [];
        const wasTruncated = items.length > caps[section];
        payload[section] = items.slice(-caps[section]);
        if (wasTruncated) {
          // El navegador no conserva todo el historial: no heredar una marca de completo
          // ni un cursor final, porque al recargar faltarían los registros descartados.
          payload.doneSections[section] = false;
          payload.cursors[section] = null;
        } else {
          payload.doneSections[section] = Boolean(payload.doneSections[section]);
          payload.cursors[section] = payload.cursors[section] || null;
        }
      }
      return payload;
    }

    function saveHistoryProgressToStorage() {
      try {
        const payload = buildHistoryProgressPayload(t212ActivityState);
        localStorage.setItem(T212_PROGRESS_STORAGE, JSON.stringify(payload));
      } catch (e) {}
    }

    function getFreshCompleteAccountValuation(
      accountState,
      capturedAt,
      expectedCurrency,
      { now = Date.now(), maxAgeMs = PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS } = {}
    ) {
      if (!accountState || accountState.dataStatus !== "complete") return null;
      if (typeof capturedAt !== "string" || !capturedAt.trim()) return null;
      if (typeof now !== "number" || !Number.isFinite(now)) return null;
      if (typeof maxAgeMs !== "number" || !Number.isFinite(maxAgeMs) || maxAgeMs < 0) return null;

      const expected = normalizeCurrencyCode(expectedCurrency || "");
      const currency = normalizeCurrencyCode(accountState.currency || "");
      if (!/^[A-Z]{3}$/.test(expected) || currency !== expected) return null;

      const total = toOptionalSnapshotNumber(accountState.cash?.total);
      if (total === null || total < 0) return null;

      const capturedAtMs = Date.parse(capturedAt);
      if (!Number.isFinite(capturedAtMs)) return null;
      const ageMs = now - capturedAtMs;
      if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) return null;

      return { total, currency, capturedAtMs };
    }

    function isTransactionHistoryIncomplete(state, integrity = {}) {
      const incompleteCounters = [
        "unconvertedTxCount",
        "undatedExternalTxCount",
        "unclassifiedTransactionCount",
        "unreliableExternalTxCount",
        "duplicateExternalTxCount",
        "unconvertedTransferCount",
        "undatedTransferCount",
        "unreliableTransferCount",
        "duplicateTransferCount"
      ];
      return !Boolean(state?.doneSections?.transactions) ||
        incompleteCounters.some((key) => Number(integrity?.[key] || 0) > 0);
    }

    function buildInvestAccountCashFlows(transactions, accountCurrency, currencyConversionIds = new Set()) {
      const result = {
        depositsSum: 0,
        withdrawalsSum: 0,
        transfersInSum: 0,
        transfersOutSum: 0,
        txMatchedCount: 0,
        transferMatchedCount: 0,
        unconvertedTxCount: 0,
        undatedExternalTxCount: 0,
        unreliableExternalTxCount: 0,
        duplicateExternalTxCount: 0,
        unconvertedTransferCount: 0,
        undatedTransferCount: 0,
        unreliableTransferCount: 0,
        duplicateTransferCount: 0,
        currencyConversionCount: 0,
        estimatedFxFlowCount: 0,
        cashFlowSeries: []
      };
      const items = Array.isArray(transactions) ? transactions : [];
      const seenCashFlowIds = new Set();

      for (const transaction of items) {
        const type = String(transaction?.type || "").trim().toUpperCase();
        const isDeposit = type === "DEPOSIT";
        const isWithdrawal = type === "WITHDRAW";
        const isInternalTransfer = type === "TRANSFER";
        if (!isDeposit && !isWithdrawal && !isInternalTransfer) continue;

        const isTransfer = isInternalTransfer;
        const rawAmount = transaction?.originalAmount ?? transaction?.amount;
        const amount = rawAmount === null || rawAmount === undefined ||
          (typeof rawAmount === "string" && rawAmount.trim() === "") ||
          (typeof rawAmount !== "number" && typeof rawAmount !== "string")
          ? null
          : Number(rawAmount);
        if (amount === null || !Number.isFinite(amount)) {
          if (isTransfer) {
            result.unconvertedTransferCount += 1;
          } else {
            result.txMatchedCount += 1;
            result.unconvertedTxCount += 1;
          }
          continue;
        }
        if (amount === 0) continue;

        const transactionIdentity = [transaction?.id, transaction?.reference]
          .find((value) => value !== null && value !== undefined && String(value).trim() !== "");
        if (transactionIdentity !== undefined &&
            currencyConversionIds instanceof Set &&
            currencyConversionIds.has(String(transactionIdentity).trim())) {
          result.currencyConversionCount += 1;
          continue;
        }
        if (transactionIdentity === undefined) {
          if (isTransfer) result.unreliableTransferCount += 1;
          else result.unreliableExternalTxCount += 1;
        } else {
          const stableId = String(transactionIdentity).trim();
          if (seenCashFlowIds.has(stableId)) {
            if (isTransfer) result.duplicateTransferCount += 1;
            else result.duplicateExternalTxCount += 1;
            continue;
          }
          seenCashFlowIds.add(stableId);
        }

        if (isTransfer) result.transferMatchedCount += 1;
        else result.txMatchedCount += 1;

        const convertedAmount = convertTransactionAmountToAccountCurrency(transaction, accountCurrency);
        if (convertedAmount === null || !Number.isFinite(convertedAmount)) {
          if (isTransfer) result.unconvertedTransferCount += 1;
          else result.unconvertedTxCount += 1;
          continue;
        }

        if (transaction?.fxEstimated === true || transaction?.fxSource === "ecb_daily_reference_estimate") {
          result.estimatedFxFlowCount += 1;
        }

        const absoluteAmount = Math.abs(convertedAmount);
        const dateValue = typeof transaction?.dateTime === "string"
          ? transaction.dateTime.trim()
          : "";
        const timestamp = dateValue ? Date.parse(dateValue) : NaN;
        if (!Number.isFinite(timestamp)) {
          if (isTransfer) result.undatedTransferCount += 1;
          else result.undatedExternalTxCount += 1;
          continue;
        }

        const normalizedDate = new Date(timestamp).toISOString();
        if (isTransfer) {
          // Trading 212's TRANSFER is a signed movement between its own accounts.
          // For this Invest-account view, a positive amount enters Invest and a
          // negative amount leaves it; neither is an external bank deposit.
          if (convertedAmount > 0) {
            result.transfersInSum += absoluteAmount;
            result.cashFlowSeries.push({ amount: -absoluteAmount, dateTime: normalizedDate });
          } else {
            result.transfersOutSum += absoluteAmount;
            result.cashFlowSeries.push({ amount: absoluteAmount, dateTime: normalizedDate });
          }
        } else if (isDeposit) {
          result.depositsSum += absoluteAmount;
          result.cashFlowSeries.push({ amount: -absoluteAmount, dateTime: normalizedDate });
        } else {
          result.withdrawalsSum += absoluteAmount;
          result.cashFlowSeries.push({ amount: absoluteAmount, dateTime: normalizedDate });
        }
      }

      result.netInvestCapital = result.depositsSum - result.withdrawalsSum +
        result.transfersInSum - result.transfersOutSum;
      result.cashFlowCount = result.txMatchedCount + result.transferMatchedCount;
      return result;
    }

    function isHistoryCacheFresh(state, now = Date.now()) {
      const updatedAt = Number(state?.updatedAt || 0);
      return updatedAt > 0 && now >= updatedAt && (now - updatedAt) < T212_HISTORY_CACHE_TTL_MS;
    }

    function getHistoryCompletionFlags(doneSections = {}) {
      const done = {
        orders: Boolean(doneSections.orders),
        dividends: Boolean(doneSections.dividends),
        transactions: Boolean(doneSections.transactions)
      };
      return {
        truncated: !(done.orders && done.dividends && done.transactions),
        transactionsTruncated: !done.transactions,
        truncatedSections: {
          orders: !done.orders,
          dividends: !done.dividends,
          transactions: !done.transactions
        }
      };
    }

    function loadHistoryProgressFromStorage() {
      try {
        const raw = JSON.parse(localStorage.getItem(T212_PROGRESS_STORAGE) || 'null');
        if (raw && typeof raw === 'object') {
          t212ActivityState.orders = Array.isArray(raw.orders) ? raw.orders : (t212ActivityState.orders || []);
          t212ActivityState.dividends = Array.isArray(raw.dividends) ? raw.dividends : (t212ActivityState.dividends || []);
          t212ActivityState.transactions = Array.isArray(raw.transactions) ? raw.transactions : (t212ActivityState.transactions || []);
          t212ActivityState.cursors = raw.cursors || { transactions: null, dividends: null, orders: null };
          t212ActivityState.doneSections = raw.doneSections || { transactions: false, dividends: false, orders: false };
          t212ActivityState.sectionErrors = raw.sectionErrors && typeof raw.sectionErrors === 'object'
            ? {
                transactions: typeof raw.sectionErrors.transactions === 'string' ? raw.sectionErrors.transactions : null,
                dividends: typeof raw.sectionErrors.dividends === 'string' ? raw.sectionErrors.dividends : null,
                orders: typeof raw.sectionErrors.orders === 'string' ? raw.sectionErrors.orders : null
              }
            : { transactions: null, dividends: null, orders: null };
          if (raw.updatedAt) t212ActivityState.updatedAt = Number(raw.updatedAt);
          t212ActivityState.oldestRecordAt = raw.oldestRecordAt || null;
          Object.assign(t212ActivityState, getHistoryCompletionFlags(t212ActivityState.doneSections));
        }

        // Separate durable mapper markers: generic history-cache writes cannot
        // certify that a section has been re-fetched with the current mapper.
        const storedDividendMappingVersion = Number(
          localStorage.getItem(T212_DIVIDEND_MAPPING_STORAGE) || 0
        );
        const storedTransactionMappingVersion = Number(
          localStorage.getItem(T212_TRANSACTION_MAPPING_STORAGE) || 0
        );
        const storedDividendPendingVersion = Number(
          localStorage.getItem(T212_DIVIDEND_MAPPING_PENDING_STORAGE) || 0
        );
        const storedTransactionPendingVersion = Number(
          localStorage.getItem(T212_TRANSACTION_MAPPING_PENDING_STORAGE) || 0
        );
        t212ActivityState.dividendMappingRefreshPending =
          storedDividendMappingVersion < T212_DIVIDEND_MAPPING_VERSION;
        t212ActivityState.transactionMappingRefreshPending =
          storedTransactionMappingVersion < T212_TRANSACTION_MAPPING_VERSION;

        // A pending marker means a previous tab already began the migration.
        // Keep its saved cursor and rows so an interrupted long history download
        // can resume instead of restarting from page one on every reload.
        const sectionsToRefresh = [];
        if (t212ActivityState.dividendMappingRefreshPending &&
            storedDividendPendingVersion !== T212_DIVIDEND_MAPPING_VERSION) {
          sectionsToRefresh.push('dividends');
        }
        if (t212ActivityState.transactionMappingRefreshPending &&
            storedTransactionPendingVersion !== T212_TRANSACTION_MAPPING_VERSION) {
          sectionsToRefresh.push('transactions');
        }

        if (sectionsToRefresh.length) {
          for (const section of sectionsToRefresh) {
            t212ActivityState[section] = [];
            t212ActivityState.cursors = {
              ...(t212ActivityState.cursors || {}),
              [section]: null
            };
            t212ActivityState.doneSections = {
              ...(t212ActivityState.doneSections || {}),
              [section]: false
            };
            const pendingStorageKey = section === 'dividends'
              ? T212_DIVIDEND_MAPPING_PENDING_STORAGE
              : T212_TRANSACTION_MAPPING_PENDING_STORAGE;
            const pendingVersion = section === 'dividends'
              ? T212_DIVIDEND_MAPPING_VERSION
              : T212_TRANSACTION_MAPPING_VERSION;
            try {
              localStorage.setItem(pendingStorageKey, String(pendingVersion));
            } catch (storageError) {}
          }
          t212ActivityState.updatedAt = 0;
          Object.assign(t212ActivityState, getHistoryCompletionFlags(t212ActivityState.doneSections));
          refreshHistoryOldestTimestamp();
          saveHistoryProgressToStorage();
          return;
        }

        refreshHistoryOldestTimestamp();
      } catch (e) {}
    }

    function getHistoryRecordTimestamp(record, section) {
      const raw = section === 'orders'
        ? (record?.createdAt ?? record?.fill?.filledAt ?? record?.fill?.timestamp ?? record?.order?.createdAt)
        : section === 'dividends'
          ? (record?.paidOn ?? record?.dateTime)
          : (record?.dateTime ?? record?.createdAt);
      const ms = Date.parse(String(raw || ''));
      return Number.isFinite(ms) ? ms : null;
    }

    function refreshHistoryOldestTimestamp() {
      let oldestMs = null;
      for (const section of ['orders', 'dividends', 'transactions']) {
        const records = Array.isArray(t212ActivityState[section]) ? t212ActivityState[section] : [];
        for (const record of records) {
          const ms = getHistoryRecordTimestamp(record, section);
          if (ms !== null && (oldestMs === null || ms < oldestMs)) oldestMs = ms;
        }
      }
      t212ActivityState.oldestRecordAt = oldestMs === null ? null : new Date(oldestMs).toISOString();
      return t212ActivityState.oldestRecordAt;
    }

    function ingestTrading212HistoryPayload(data) {
      if (!data) return;
      const h = data.history || {};
      const hasHistoryObj = Boolean(data.history && typeof data.history === 'object');
      const prevCursors = t212ActivityState.cursors || { transactions: null, dividends: null, orders: null };
      const prevDone = t212ActivityState.doneSections || { transactions: false, dividends: false, orders: false };
      const hasSectionStatus = Boolean(h.truncatedSections && typeof h.truncatedSections === 'object');
      const nextDone = hasSectionStatus
        ? {
            orders: !Boolean(h.truncatedSections.orders),
            dividends: !Boolean(h.truncatedSections.dividends),
            transactions: !Boolean(h.truncatedSections.transactions)
          }
        : prevDone;

      const mOrders = mergeHistoryItemsUnique(t212ActivityState.orders, hasHistoryObj ? h.orders : []);
      const mDivs = mergeHistoryItemsUnique(t212ActivityState.dividends, hasHistoryObj ? h.dividends : []);
      const mTx = mergeHistoryItemsUnique(t212ActivityState.transactions, hasHistoryObj ? h.transactions : []);

      t212ActivityState = {
        pendingOrders: Array.isArray(data.pendingOrders) ? data.pendingOrders : (t212ActivityState.pendingOrders || []),
        orders: mOrders.merged,
        dividends: mDivs.merged,
        transactions: mTx.merged,
        cursors: prevCursors,
        doneSections: nextDone,
        loadingInProgress: Boolean(t212ActivityState.loadingInProgress),
        truncated: !(nextDone.transactions && nextDone.dividends && nextDone.orders),
        transactionsTruncated: !nextDone.transactions,
        truncatedSections: {
          orders: !nextDone.orders,
          dividends: !nextDone.dividends,
          transactions: !nextDone.transactions
        },
        duplicatesRemoved: Number(t212ActivityState.duplicatesRemoved || 0),
        pendingConversionCount: hasSectionStatus
          ? Number(h.pendingConversionCount || 0)
          : Number(t212ActivityState.pendingConversionCount || 0),
        oldestRecordAt: hasHistoryObj && h.oldestRecordAt ? h.oldestRecordAt : (t212ActivityState.oldestRecordAt || null),
        errors: hasHistoryObj && Array.isArray(h.errors) ? h.errors : (t212ActivityState.errors || []),
        lastError: hasSectionStatus ? null : (t212ActivityState.lastError || null),
        sectionErrors: t212ActivityState.sectionErrors || { transactions: null, dividends: null, orders: null },
        updatedAt: hasSectionStatus ? Date.now() : (t212ActivityState.updatedAt || 0)
      };
      saveHistoryProgressToStorage();
      window.t212ActivityState = t212ActivityState;
    }

    function sleepMs(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    }

    async function fetchT212HistoryBatch(section, url, headers) {
      const safeSection = ['orders', 'dividends', 'transactions'].includes(String(section))
        ? String(section)
        : 'unknown';
      const lockName = `aetherterm-t212-history-${safeSection}`;
      const cooldownStorageKey = `aetherterm_t212_history_cooldown_v1_${safeSection}`;

      const requestBatch = async () => {
        let waitMs = 0;
        try {
          const nextAllowedAt = Number(localStorage.getItem(cooldownStorageKey) || 0);
          if (Number.isFinite(nextAllowedAt) && nextAllowedAt > Date.now()) {
            waitMs = nextAllowedAt - Date.now();
          }
        } catch (storageError) {}
        if (waitMs > 0) await sleepMs(Math.min(waitMs, 60 * 60 * 1000));

        const response = await fetch(url, { headers, cache: 'no-store' });
        const retryAfterSeconds = Number(response.headers?.get?.('Retry-After') || 0);
        const nextAllowedAt = retryAfterSeconds > 0
          ? Date.now() + Math.min(3600, Math.ceil(retryAfterSeconds)) * 1000 + 500
          : Date.now() + 250;
        try {
          localStorage.setItem(cooldownStorageKey, String(nextAllowedAt));
        } catch (storageError) {}
        return response;
      };

      // El bloqueo permanece activo durante el lote, no solo durante la
      // reserva: dos pestañas del mismo perfil no pueden consumir el mismo cupo.
      if (navigator?.locks?.request) {
        return navigator.locks.request(lockName, requestBatch);
      }
      return requestBatch();
    }

    async function fetchTrading212HistorySection(secName, historyCurrency, headers, sectionErrors, publishSectionErrors) {
      let fetchedPages = 0;
      let consecutiveRateLimitRetries = 0;

      while (!t212ActivityState.doneSections?.[secName] &&
             fetchedPages < HISTORY_CLIENT_MAX_PAGES_PER_SECTION) {
        const curCursor = t212ActivityState.cursors?.[secName] || '';
        const qUrl = `/api/t212?section=history&name=${encodeURIComponent(secName)}&currency=${encodeURIComponent(historyCurrency)}${curCursor ? `&cursor=${encodeURIComponent(curCursor)}` : ''}`;

        const res = await fetchT212HistoryBatch(secName, qUrl, headers);
        let data = null;
        try {
          data = await res.json();
        } catch (parseError) {
          data = null;
        }

        const pageCount = Number(data?.pagesFetched);
        if (Number.isFinite(pageCount) && pageCount > 0) {
          fetchedPages += Math.floor(pageCount);
        }

        if (!res.ok || !data || data.error || data.connected === false) {
          const retryAfter = Number(data?.retryAfterSeconds || res.headers?.get?.('Retry-After') || 0);
          const errorMessage = res.status === 429
            ? `Límite de peticiones T212 (HTTP 429)${retryAfter > 0 ? `. Se reanudará en ${Math.ceil(retryAfter)} s.` : '. Se reintentará tras la ventana de espera.'}`
            : String(data?.error || `HTTP ${res.status || 'desconocido'}`);
          sectionErrors[secName] = errorMessage;
          publishSectionErrors();

          // Si el lote devolvió filas antes del error, se conservan; el cursor
          // apunta a la primera página no completada y se reanuda desde ahí.
          const partialItems = Array.isArray(data?.items) ? data.items : [];
          if (partialItems.length) {
            mergeTrading212HistoryBatch(secName, partialItems, data?.duplicatesRemoved);
          }
          if (data?.nextCursor) t212ActivityState.cursors[secName] = data.nextCursor;
          else if (data?.retryable === false) t212ActivityState.cursors[secName] = null;
          saveHistoryProgressToStorage();
          renderPerformanceDashboard();

          if (res.status === 429 && consecutiveRateLimitRetries < 2 && data?.retryable !== false) {
            consecutiveRateLimitRetries += 1;
            const retryDelaySeconds = retryAfter > 0
              ? Math.min(3600, Math.ceil(retryAfter))
              : 60;
            await sleepMs(retryDelaySeconds * 1000 + 500);
            continue;
          }
          break;
        }

        consecutiveRateLimitRetries = 0;
        const batchItems = Array.isArray(data.items) ? data.items : [];
        mergeTrading212HistoryBatch(secName, batchItems, data?.duplicatesRemoved);

        t212ActivityState.doneSections[secName] = data.done === true;
        t212ActivityState.cursors[secName] = data.done === true ? null : (data.nextCursor || null);
        t212ActivityState.updatedAt = Date.now();

        if (secName === 'dividends' && data.done === true) {
          try {
            localStorage.setItem(T212_DIVIDEND_MAPPING_STORAGE, String(T212_DIVIDEND_MAPPING_VERSION));
            localStorage.removeItem(T212_DIVIDEND_MAPPING_PENDING_STORAGE);
            t212ActivityState.dividendMappingRefreshPending = false;
          } catch (storageError) {}
        }
        if (secName === 'transactions' && data.done === true) {
          try {
            localStorage.setItem(T212_TRANSACTION_MAPPING_STORAGE, String(T212_TRANSACTION_MAPPING_VERSION));
            localStorage.removeItem(T212_TRANSACTION_MAPPING_PENDING_STORAGE);
            t212ActivityState.transactionMappingRefreshPending = false;
          } catch (storageError) {}
        }

        if (data.done !== true && !data.nextCursor) {
          sectionErrors[secName] = 'Trading 212 no devolvió un cursor ni confirmó el final del historial. La sección queda pendiente.';
          publishSectionErrors();
          saveHistoryProgressToStorage();
          renderPerformanceDashboard();
          break;
        }

        if (data.error) sectionErrors[secName] = String(data.error);
        else delete sectionErrors[secName];
        publishSectionErrors();

        t212ActivityState.truncated = !(
          t212ActivityState.doneSections.transactions &&
          t212ActivityState.doneSections.dividends &&
          t212ActivityState.doneSections.orders
        );
        t212ActivityState.transactionsTruncated = !t212ActivityState.doneSections.transactions;
        saveHistoryProgressToStorage();
        renderPerformanceDashboard();
        renderDossierPendingOrders();

        // Un lote puede haber agotado el cupo con una respuesta 200. Esperamos
        // el reset comunicado por T212 antes de continuar con el cursor.
        const quotaWaitSeconds = Number(data.retryAfterSeconds || 0);
        if (data.done !== true && quotaWaitSeconds > 0) {
          sectionErrors[secName] = `Lote recibido; cupo T212 agotado. Se reanudará en ${Math.ceil(quotaWaitSeconds)} s.`;
          publishSectionErrors();
          await sleepMs(Math.min(3600, Math.ceil(quotaWaitSeconds)) * 1000 + 500);
          delete sectionErrors[secName];
          publishSectionErrors();
        }
      }

      if (!t212ActivityState.doneSections?.[secName] &&
          fetchedPages >= HISTORY_CLIENT_MAX_PAGES_PER_SECTION) {
        sectionErrors[secName] = `La sección ${secName} alcanzó el límite de ${HISTORY_CLIENT_MAX_PAGES_PER_SECTION} páginas por sincronización. El cursor se conserva para reanudar la descarga.`;
        publishSectionErrors();
        saveHistoryProgressToStorage();
        renderPerformanceDashboard();
      }

      return Boolean(t212ActivityState.doneSections?.[secName]);
    }

    async function fetchTrading212HistoryIfNeeded(force = false) {
      loadHistoryProgressFromStorage();
      t212ActivityState.cursors ||= { transactions: null, dividends: null, orders: null };
      t212ActivityState.doneSections ||= { transactions: false, dividends: false, orders: false };
      const now = Date.now();
      const allDone = Boolean(
        t212ActivityState.doneSections?.transactions &&
        t212ActivityState.doneSections?.dividends &&
        t212ActivityState.doneSections?.orders
      );
      const cacheFresh = isHistoryCacheFresh(t212ActivityState, now);
      if (!force && allDone && cacheFresh) {
        renderPerformanceDashboard();
        renderDossierPendingOrders();
        return true;
      }

      const historyCurrency = normalizeCurrencyCode(t212AccountState?.currency || '');
      if (!/^[A-Z]{3}$/.test(historyCurrency)) {
        t212ActivityState.lastError = 'No se consulta el historial hasta disponer de una divisa base válida de Trading 212.';
        renderPerformanceDashboard();
        return false;
      }
      if (historyFetchInFlight) {
        return historyFetchInFlight;
      }

      if (force || allDone) {
        t212ActivityState.cursors = { transactions: null, dividends: null, orders: null };
        t212ActivityState.doneSections = { transactions: false, dividends: false, orders: false };
      }

      historySyncSeenIds = createHistorySyncIdentitySets();
      t212ActivityState.duplicatesRemoved = 0;
      const headers = { 'Content-Type': 'application/json' };

      historyFetchInFlight = (async () => {
        t212ActivityState.loadingInProgress = true;
        t212ActivityState.lastError = null;
        renderPerformanceDashboard();

        const sectionErrors = { ...(t212ActivityState.sectionErrors || {}) };
        const publishSectionErrors = () => {
          t212ActivityState.sectionErrors = {
            transactions: sectionErrors.transactions || null,
            dividends: sectionErrors.dividends || null,
            orders: sectionErrors.orders || null
          };
          t212ActivityState.lastError = HISTORY_SECTION_ORDER
            .map((section) => sectionErrors[section])
            .find(Boolean) || null;
        };

        try {
          // Cada endpoint tiene su propio cupo. Los tres se recuperan a la vez;
          // dentro de cada uno, el proxy consume ráfagas de hasta seis páginas
          // siguiendo los encabezados oficiales de límite y reset.
          await Promise.all(HISTORY_SECTION_ORDER.map(async (secName) => {
            if (t212ActivityState.doneSections?.[secName]) return;
            delete sectionErrors[secName];
            publishSectionErrors();
            try {
              await fetchTrading212HistorySection(
                secName,
                historyCurrency,
                headers,
                sectionErrors,
                publishSectionErrors
              );
            } catch (error) {
              sectionErrors[secName] = String(error?.message || 'Error de red al recuperar el historial.');
              publishSectionErrors();
              saveHistoryProgressToStorage();
              renderPerformanceDashboard();
            }
          }));
          publishSectionErrors();
          return true;
        } catch (error) {
          t212ActivityState.lastError = String(error?.message || 'Error inesperado recuperando el historial.');
          return false;
        } finally {
          t212ActivityState.loadingInProgress = false;
          historyFetchInFlight = null;
          historySyncSeenIds = null;
          renderPerformanceDashboard();
        }
      })();

      return historyFetchInFlight;
    }

    let activePerformanceTab = 'SUMMARY';

    function setPerformanceTab(tab) {
      activePerformanceTab = tab;
      fetchTrading212HistoryIfNeeded(false);
      ['SUMMARY', 'DIVIDENDS', 'ALLOCATION', 'ORDERS'].forEach((k) => {
        const btn = document.getElementById(`ptab-${k.toLowerCase()}`);
        const pane = document.getElementById(`perf-pane-${k.toLowerCase()}`);
        if (btn) {
          btn.className = (k === tab)
            ? 'px-2.5 py-1 rounded font-bold bg-amber-500 text-stone-950'
            : 'px-2.5 py-1 rounded font-semibold text-slate-300 hover:text-white';
        }
        if (pane) {
          pane.classList.toggle('hidden', k !== tab);
        }
      });
    }

    function detectMarketLabelFromTvSymbol(tvSymbol) {
      const s = String(tvSymbol || '').toUpperCase();
      if (s.startsWith('BME:')) return 'España (BME)';
      if (s.startsWith('NASDAQ:')) return 'EE. UU. (NASDAQ)';
      if (s.startsWith('NYSE:')) return 'EE. UU. (NYSE)';
      if (s.startsWith('LSE:')) return 'Reino Unido (LSE)';
      if (s.startsWith('XETR:')) return 'Alemania (XETRA)';
      if (s.startsWith('EURONEXT:')) return 'Europa (Euronext)';
      if (s.startsWith('SIX:')) return 'Suiza (SIX)';
      return 'Otros mercados';
    }

    function renderDossierPendingOrders() {
      const box = document.getElementById('dossier-pending-orders');
      if (!box) return;
      const list = Array.isArray(t212ActivityState.pendingOrders) ? t212ActivityState.pendingOrders : [];
      const sym = String(appState.activeSymbol || '').toUpperCase();
      const preset = quickAssetsList.find(a => String(a.symbol || '').toUpperCase() === sym) || {};
      const shortNeedle = String(preset.short || sym.split(':').pop() || '').toUpperCase();

      const matching = list.filter((o) => {
        const oShort = String(o.short || '').toUpperCase();
        return shortNeedle && oShort === shortNeedle;
      });

      if (!matching.length) {
        box.innerHTML = `<span class="text-slate-400">Sin órdenes pendientes en este activo</span>`;
        return;
      }

      box.innerHTML = matching.map((o) => {
        const side = Number(o.quantity) >= 0 ? 'COMPRA' : 'VENTA';
        const sideCls = Number(o.quantity) >= 0 ? 'text-emerald-400' : 'text-rose-400';
        const target = o.limitPrice != null ? `Lím ${o.limitPrice}` : (o.stopPrice != null ? `Stop ${o.stopPrice}` : o.type);
        return `<div class="flex items-center justify-between gap-2 py-1 border-b border-term-border/50 last:border-b-0">
          <span class="font-bold ${sideCls}">${escapeHtml(side)} ${formatCleanQty(Math.abs(o.quantity))} uds</span>
          <span class="text-amber-300">${escapeHtml(target)} · ${escapeHtml(o.status)}</span>
        </div>`;
      }).join('');
    }

        const MANUAL_DIVIDENDS_STORAGE = 'aetherterm_manual_dividends_v1';
    let manualDividendEvents = [];

    function loadManualDividendEvents() {
      try {
        const raw = JSON.parse(localStorage.getItem(MANUAL_DIVIDENDS_STORAGE) || '[]');
        manualDividendEvents = Array.isArray(raw) ? raw : [];
      } catch (e) {
        manualDividendEvents = [];
      }
    }

    function saveManualDividendEvents() {
      try {
        localStorage.setItem(MANUAL_DIVIDENDS_STORAGE, JSON.stringify(manualDividendEvents.slice(0, 120)));
      } catch (e) {}
    }

    function toggleDividendManualForm() {
      const f = document.getElementById('div-manual-form');
      if (f) f.classList.toggle('hidden');
    }

    function handleAddManualDividendEvent(ev) {
      ev.preventDefault();
      const company = document.getElementById('div-m-company')?.value.trim() || '';
      const ticker = (document.getElementById('div-m-ticker')?.value.trim() || '').toUpperCase();
      const exDate = document.getElementById('div-m-exdate')?.value || '';
      const payDate = document.getElementById('div-m-paydate')?.value || '';
      const dps = Number(document.getElementById('div-m-dps')?.value || 0);
      const rawShares = document.getElementById('div-m-shares')?.value;
      const pos = lastDedupedPositions.find(p => String(p.short || '').toUpperCase() === ticker);
      const shares = rawShares !== '' && Number.isFinite(Number(rawShares))
        ? Number(rawShares)
        : Number(pos?.quantity || 0);
      const status = document.getElementById('div-m-status')?.value || 'PROJECTION';

      if (!company || !ticker || !payDate || !(dps > 0)) return;

      manualDividendEvents.push({
        id: `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        company,
        ticker,
        announceDate: getMadridDayKey(),
        exDate: exDate || null,
        recordDate: null,
        payDate,
        dps,
        currency: (() => {
          const positionCurrency = normalizeCurrencyCode(pos?.currency || '');
          const accountCurrency = normalizeCurrencyCode(lastAccountCurrency || '');
          const code = /^[A-Z]{3}$/.test(positionCurrency) ? positionCurrency : accountCurrency;
          return /^[A-Z]{3}$/.test(code) ? code : null;
        })(),
        shares,
        status,
        origin: 'manual'
      });
      saveManualDividendEvents();
      ev.target.reset();
      toggleDividendManualForm();
      renderDividendsAdvancedModule();
      showToast(`Evento de dividendo añadido para ${ticker}`, 'success');
    }

    function removeManualDividendEvent(id) {
      manualDividendEvents = manualDividendEvents.filter(e => e.id !== id);
      saveManualDividendEvents();
      renderDividendsAdvancedModule();
    }

    function buildProjectedDividendCalendar(dividends, positions, acc) {
      const events = [];
      const nowMs = Date.now();
      const posByShort = new Map();
      for (const p of (positions || [])) {
        if (Number(p.quantity) > 0) {
          posByShort.set(String(p.short || '').toUpperCase(), p);
        }
      }

      // 1. Eventos introducidos manualmente
      for (const m of manualDividendEvents) {
        const pos = posByShort.get(String(m.ticker || '').toUpperCase());
        const shares = Number(m.shares) > 0 ? Number(m.shares) : Number(pos?.quantity || 0);
        const estTotal = Number((Number(m.dps) * shares).toFixed(2));
        events.push({
          ...m,
          shares,
          estimatedTotal: estTotal
        });
      }

      // 2. Proyecciones automáticas a partir de cobros históricos recurrentes de posiciones aún abiertas
      const byShort = new Map();
      for (const d of (dividends || [])) {
        const sh = String(d.short || d.ticker || '').toUpperCase();
        if (!sh || !posByShort.has(sh) || !d.paidOn) continue;
        const ms = Date.parse(String(d.paidOn));
        if (!Number.isFinite(ms)) continue;
        if (!byShort.has(sh)) byShort.set(sh, []);
        byShort.get(sh).push({ ...d, _ms: ms });
      }

      for (const [sh, list] of byShort.entries()) {
        list.sort((a, b) => a._ms - b._ms);
        const latest = list[list.length - 1];
        const pos = posByShort.get(sh);
        const shares = Number(pos?.quantity || 0);
        if (!(shares > 0)) continue;

        let stepDays = 365;
        if (list.length >= 2) {
          const prev = list[list.length - 2];
          const diffDays = Math.round((latest._ms - prev._ms) / (24 * 3600 * 1000));
          if (diffDays >= 20 && diffDays <= 45) stepDays = 30;
          else if (diffDays >= 75 && diffDays <= 110) stepDays = 91;
          else if (diffDays >= 160 && diffDays <= 200) stepDays = 182;
        }

        const hasGrossPerShare = Number(latest.grossAmountPerShare) > 0;
        const dps = hasGrossPerShare
          ? Number(latest.grossAmountPerShare)
          : (Number(latest.quantity) > 0 ? Number(latest.netAmount ?? latest.amount ?? 0) / Number(latest.quantity) : 0);
        if (!(dps > 0)) continue;

        let nextMs = latest._ms + stepDays * 24 * 3600 * 1000;
        while (nextMs < nowMs - 7 * 24 * 3600 * 1000) {
          nextMs += stepDays * 24 * 3600 * 1000;
        }

        const nextIso = new Date(nextMs).toISOString().slice(0, 10);
        const ccy = normalizeCurrencyCode(
          hasGrossPerShare
            ? (latest.grossCurrency || latest.tickerCurrency || latest.currency || acc)
            : (latest.currency || acc)
        ) || acc;
        events.push({
          id: `proj_${sh}_${nextIso}`,
          company: latest.company || sh,
          ticker: sh,
          announceDate: null,
          exDate: null,
          recordDate: null,
          payDate: nextIso,
          dps: Number(dps.toFixed(4)),
          currency: ccy,
          shares,
          estimatedTotal: Number((dps * shares).toFixed(2)),
          status: 'ESTIMATED',
          origin: 'historical_cadence'
        });
      }

      return events.sort((a, b) => String(a.payDate || '').localeCompare(String(b.payDate || '')));
    }

    function computeDividendCompoundSimulation(params) {
      const initial = Math.max(0, Number(params.initial || 0));
      const monthly = Math.max(0, Number(params.monthly || 0));
      const yieldPct = Math.min(1, Math.max(0, Number(params.yieldPct || 0) / 100));
      const growthPct = Math.max(-0.9, Math.min(0.5, Number(params.growthPct || 0) / 100));
      const appreciationPct = Math.max(-0.9, Math.min(0.5, Number(params.appreciationPct ?? 0) / 100));
      const freq = Math.max(1, Math.min(12, Math.floor(Number(params.freq || 4))));
      const reinvestRatio = Math.min(1, Math.max(0, Number(params.reinvestPct ?? 100) / 100));
      const years = Math.min(70, Math.max(1, Math.floor(Number(params.years || 10))));
      const taxRatio = Math.min(0.8, Math.max(0, Number(params.taxPct || 0) / 100));

      // Modelo por acciones: el precio evoluciona con la revalorización y el
      // dividendo por acción crece solo con growthPct. Así no se confunden ambos.
      // Las aportaciones entran al cierre de mes y generan rendimiento desde el siguiente.
      const monthlyAppreciation = Math.pow(1 + appreciationPct, 1 / 12) - 1;
      const monthsPerPayout = 12 / freq;
      let sharePrice = 1;
      let sharesReinv = initial;
      let sharesNoReinv = initial;
      let contributedCapital = initial;
      let cashAccumulated = 0;
      let cumDivNet = 0;
      const yearlyRows = [];

      for (let yr = 1; yr <= years; yr++) {
        const divGrowthFactor = Math.pow(1 + growthPct, yr - 1);
        const netDividendPerSharePerPayout = (yieldPct * divGrowthFactor * (1 - taxRatio)) / freq;
        let yrDivNet = 0;

        for (let month = 1; month <= 12; month++) {
          sharePrice *= 1 + monthlyAppreciation;

          if (month % monthsPerPayout === 0) {
            const dividend = sharesReinv * netDividendPerSharePerPayout;
            yrDivNet += dividend;
            cumDivNet += dividend;
            sharesReinv += (dividend * reinvestRatio) / sharePrice;
            cashAccumulated += dividend * (1 - reinvestRatio);
          }

          const purchasedShares = monthly / sharePrice;
          sharesReinv += purchasedShares;
          sharesNoReinv += purchasedShares;
          contributedCapital += monthly;
        }

        const capitalReinv = sharesReinv * sharePrice;
        const capitalNoReinv = sharesNoReinv * sharePrice;
        const safeCapReinv = Number.isFinite(capitalReinv) ? Number(capitalReinv.toFixed(2)) : 0;
        const safeCapNoReinv = Number.isFinite(capitalNoReinv) ? Number(capitalNoReinv.toFixed(2)) : 0;
        const safeCashAcc = Number.isFinite(cashAccumulated) ? Number(cashAccumulated.toFixed(2)) : 0;
        const safeAnnDiv = Number.isFinite(yrDivNet) ? Number(yrDivNet.toFixed(2)) : 0;
        const safeCumDiv = Number.isFinite(cumDivNet) ? Number(cumDivNet.toFixed(2)) : 0;

        yearlyRows.push({
          year: yr,
          contributedCapital: Number(contributedCapital.toFixed(2)),
          capitalReinv: safeCapReinv,
          capitalNoReinv: safeCapNoReinv,
          cashAccumulated: safeCashAcc,
          annualDivNet: safeAnnDiv,
          cumDivNet: safeCumDiv
        });
      }

      const last = yearlyRows[yearlyRows.length - 1] || {
        contributedCapital: initial,
        capitalReinv: initial,
        capitalNoReinv: initial,
        cashAccumulated: 0,
        annualDivNet: 0,
        cumDivNet: 0
      };
      return {
        contributedCapital: last.contributedCapital,
        finalCapitalReinv: last.capitalReinv,
        finalCapitalNoReinv: last.capitalNoReinv,
        cashAccumulated: last.cashAccumulated,
        extraFromReinvest: Number((last.capitalReinv - last.capitalNoReinv).toFixed(2)),
        finalAnnualDividend: last.annualDivNet,
        cumulativeDividends: last.cumDivNet,
        yearlyRows
      };
    }

    function prefillDividendCalculatorFromPortfolio() {
      const totalVal = Number(t212AccountState?.cash?.total || 0);
      const inp = document.getElementById('dcalc-initial');
      if (inp && totalVal > 0) {
        inp.value = totalVal.toFixed(0);
      }
      runDividendReinvestSimulation();
    }

    function runDividendReinvestSimulation() {
      const sim = computeDividendCompoundSimulation({
        initial: document.getElementById('dcalc-initial')?.value,
        monthly: document.getElementById('dcalc-monthly')?.value,
        yieldPct: document.getElementById('dcalc-yield')?.value,
        growthPct: document.getElementById('dcalc-growth')?.value,
        appreciationPct: document.getElementById('dcalc-appreciation')?.value,
        freq: document.getElementById('dcalc-freq')?.value,
        reinvestPct: document.getElementById('dcalc-reinvest-pct')?.value,
        years: document.getElementById('dcalc-years')?.value,
        taxPct: document.getElementById('dcalc-tax')?.value
      });

      const acc = normalizeCurrencyCode(lastAccountCurrency) || '—';
      const capEl = document.getElementById('dcalc-out-capital');
      const annEl = document.getElementById('dcalc-out-annual-div');
      const cumEl = document.getElementById('dcalc-out-cum-div');
      const diffEl = document.getElementById('dcalc-out-diff-noreinv');
      const cashEl = document.getElementById('dcalc-out-cash');
      const tblEl = document.getElementById('dcalc-yearly-table');

      if (capEl) capEl.textContent = `${sim.finalCapitalReinv.toFixed(2)} ${acc}`;
      if (annEl) annEl.textContent = `${sim.finalAnnualDividend.toFixed(2)} ${acc}/año`;
      if (cumEl) cumEl.textContent = `${sim.cumulativeDividends.toFixed(2)} ${acc}`;
      if (diffEl) diffEl.textContent = `+${sim.extraFromReinvest.toFixed(2)} ${acc}`;
      if (cashEl) cashEl.textContent = `${sim.cashAccumulated.toFixed(2)} ${acc}`;

      if (tblEl) {
        tblEl.innerHTML = sim.yearlyRows.map((r) => `
          <div class="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-term-card/70 border border-term-border/60">
            <span class="text-slate-300">Año ${r.year}</span>
            <span class="text-white font-bold">Cap: ${r.capitalReinv.toFixed(0)} ${acc}</span>
            <span class="text-emerald-400">Div/año: ${r.annualDivNet.toFixed(2)} ${acc}</span>
          </div>
        `).join('');
      }

      const projectionChart = document.getElementById('dcalc-projection-chart');
      if (projectionChart) {
        const rows = Array.isArray(sim.yearlyRows) ? sim.yearlyRows : [];
        if (!rows.length) {
          projectionChart.innerHTML = '<p class="text-[11px] text-slate-500">No hay puntos suficientes para dibujar la simulación.</p>';
          projectionChart.setAttribute('aria-label', 'No hay datos anuales para el gráfico de simulación.');
        } else {
          const values = rows.flatMap((row) => [
            Number(row.contributedCapital),
            Number(row.capitalNoReinv),
            Number(row.capitalReinv)
          ]).filter(Number.isFinite);
          const maxValue = Math.max(1, ...values);
          const pointX = (index) => rows.length === 1
            ? 320
            : 24 + (index / (rows.length - 1)) * 592;
          const pointY = (value) => 178 - (Math.max(0, Number(value) || 0) / maxValue) * 146;
          const pointsFor = (key) => rows.map((row, index) =>
            pointX(index).toFixed(1) + ',' + pointY(row[key]).toFixed(1)
          ).join(' ');
          const last = rows[rows.length - 1];
          const lastX = pointX(rows.length - 1).toFixed(1);
          const contributedY = pointY(last.contributedCapital).toFixed(1);
          const noReinvestY = pointY(last.capitalNoReinv).toFixed(1);
          const reinvestY = pointY(last.capitalReinv).toFixed(1);
          projectionChart.innerHTML = [
            '<svg viewBox="0 0 640 216" role="presentation" aria-hidden="true" class="simulation-projection-svg">',
            '<line x1="24" y1="32" x2="616" y2="32" class="simulation-chart-gridline"/>',
            '<line x1="24" y1="105" x2="616" y2="105" class="simulation-chart-gridline"/>',
            '<line x1="24" y1="178" x2="616" y2="178" class="simulation-chart-gridline"/>',
            '<polyline points="' + pointsFor('contributedCapital') + '" class="simulation-chart-line-contributed"/>',
            '<polyline points="' + pointsFor('capitalNoReinv') + '" class="simulation-chart-line-no-reinvest"/>',
            '<polyline points="' + pointsFor('capitalReinv') + '" class="simulation-chart-line-reinvest"/>',
            '<circle cx="' + lastX + '" cy="' + contributedY + '" r="3.5" class="simulation-chart-dot-contributed"/>',
            '<circle cx="' + lastX + '" cy="' + noReinvestY + '" r="3.5" class="simulation-chart-dot-no-reinvest"/>',
            '<circle cx="' + lastX + '" cy="' + reinvestY + '" r="3.5" class="simulation-chart-dot-reinvest"/>',
            '<text x="24" y="205" class="simulation-chart-axis-label">Año 1</text>',
            '<text x="616" y="205" text-anchor="end" class="simulation-chart-axis-label">Año ' + escapeHtml(last.year) + '</text>',
            '</svg>'
          ].join('');
          projectionChart.setAttribute(
            'aria-label',
            'Simulación hasta el año ' + last.year + ': capital aportado ' +
            last.contributedCapital.toFixed(2) + ' ' + acc +
            ', capital sin reinversión ' + last.capitalNoReinv.toFixed(2) + ' ' + acc +
            ', capital con reinversión ' + last.capitalReinv.toFixed(2) + ' ' + acc + '.'
          );
        }
      }
    }

        function convertAmountToAccountCurrency(amount, origCurrency, accountCurrency, explicitConvertedBase = null) {
      if (amount === null || amount === undefined ||
          (typeof amount !== 'number' && typeof amount !== 'string') ||
          (typeof amount === 'string' && amount.trim() === '')) return null;
      const amt = typeof amount === 'number' ? amount : Number(amount);
      if (!Number.isFinite(amt)) return null;
      const fromCcy = normalizeCurrencyCode(origCurrency);
      const toCcy = normalizeCurrencyCode(accountCurrency);
      if (!/^[A-Z]{3}$/.test(fromCcy) || !/^[A-Z]{3}$/.test(toCcy)) return null;
      if (fromCcy === toCcy) return amt;

      // liveFxToAccountMap contiene unidades de divisa de origen expresadas en la divisa de la cuenta.
      const getRateToAccountCurrency = (code) => {
        if (code === toCcy) return 1.0;
        const r = Number(liveFxToAccountMap[code] || 0);
        if (r > 0) return r;
        if (code === 'GBX' && Number(liveFxToAccountMap.GBP) > 0) return Number(liveFxToAccountMap.GBP) / 100;
        if (code === 'GBP' && Number(liveFxToAccountMap.GBX) > 0) return Number(liveFxToAccountMap.GBX) * 100;
        return null;
      };

      const fromRate = getRateToAccountCurrency(fromCcy);

      const hasExplicitConvertedBase =
        (typeof explicitConvertedBase === 'number' && Number.isFinite(explicitConvertedBase)) ||
        (typeof explicitConvertedBase === 'string' && explicitConvertedBase.trim() !== '' && Number.isFinite(Number(explicitConvertedBase)));
      if (hasExplicitConvertedBase) {
        const expVal = Number(explicitConvertedBase);
        if (toCcy === 'EUR') {
          if (fromRate !== null && Math.abs(amt) > 0) {
            const directBase = amt * fromRate;
            const ratio = Math.abs(expVal) / Math.max(1e-9, Math.abs(directBase));
            return (ratio > 4 || ratio < 0.25) ? directBase : expVal;
          }

          // Sin FX disponible (por ejemplo, un activo ya vendido), no aceptar importes
          // absurdos de amountInEuro. Los rangos son deliberadamente amplios y solo
          // sirven para detectar errores de escala; no sustituyen un tipo histórico.
          const eurRateBounds = {
            USD: [0.5, 2], GBP: [0.5, 2], GBX: [0.005, 0.02], CHF: [0.5, 2],
            CAD: [0.3, 1.5], AUD: [0.3, 1.5], NZD: [0.3, 1.5], SGD: [0.5, 2],
            JPY: [0.001, 0.02], CNY: [0.05, 0.5], HKD: [0.05, 0.5],
            SEK: [0.05, 0.2], NOK: [0.05, 0.2], DKK: [0.05, 0.5],
            PLN: [0.1, 0.5], CZK: [0.02, 0.2], HUF: [0.001, 0.02],
            INR: [0.005, 0.05], ZAR: [0.02, 0.2], MXN: [0.02, 0.2],
            BRL: [0.1, 0.5], TRY: [0.005, 0.2], ILS: [0.1, 0.5],
            AED: [0.1, 0.5], SAR: [0.1, 0.5], THB: [0.01, 0.2],
            IDR: [0.00001, 0.01], VND: [0.000001, 0.001]
          };
          const bounds = eurRateBounds[fromCcy];
          const impliedRate = Math.abs(amt) > 1e-12 ? Math.abs(expVal / amt) : NaN;
          if (!bounds || !Number.isFinite(impliedRate) || impliedRate < bounds[0] || impliedRate > bounds[1]) {
            return null;
          }
          return expVal;
        }
        return fromRate !== null ? amt * fromRate : null;
      }

      return fromRate !== null ? amt * fromRate : null;
    }

    function computeKnownPerformanceTotal(realized, unrealized, dividends, options = {}) {
      const parseOptionalFiniteNumber = (value) => {
        if (value === null || value === undefined) return null;
        if (typeof value !== 'number' && typeof value !== 'string') return null;
        if (typeof value === 'string' && value.trim() === '') return null;
        const number = typeof value === 'number' ? value : Number(value);
        return Number.isFinite(number) ? number : null;
      };
      const realizedValue = parseOptionalFiniteNumber(realized);
      const unrealizedValue = parseOptionalFiniteNumber(unrealized);
      if (realizedValue === null || unrealizedValue === null) {
        return { value: null, complete: false, reason: 'Faltan datos de P&L realizado o no realizado de Trading 212.', reconciliation: null };
      }
      const dividendValue = parseOptionalFiniteNumber(dividends);
      if (dividendValue === null) {
        return { value: null, complete: false, reason: 'El total de dividendos no es válido.', reconciliation: null };
      }

      const interestValue = options.interestIncome === null || options.interestIncome === undefined
        ? 0
        : parseOptionalFiniteNumber(options.interestIncome);
      const hasExecutionCosts = options.executionCosts !== undefined && options.executionCosts !== null;
      const executionCostsValue = hasExecutionCosts
        ? parseOptionalFiniteNumber(options.executionCosts)
        : 0;
      const value = interestValue === null || executionCostsValue === null
        ? null
        : Number((realizedValue + unrealizedValue + dividendValue + interestValue + executionCostsValue).toFixed(2));
      const incompleteReasons = [];

      if (Number(options.unconvertedDividends || 0) > 0) incompleteReasons.push(`${Number(options.unconvertedDividends)} dividendo(s) sin convertir`);
      if (options.dividendsTruncated) incompleteReasons.push('historial de dividendos incompleto');
      if (Number(options.returnOfCapitalDistributions || 0) > 0) incompleteReasons.push(`${Number(options.returnOfCapitalDistributions)} devolución(es) de capital excluida(s) del total y pendiente(s) de conciliación`);
      if (Number(options.taxAdjustmentDistributions || 0) > 0) incompleteReasons.push(`${Number(options.taxAdjustmentDistributions)} ajuste(s) fiscal(es) excluido(s) del subtotal y pendiente(s) de conciliación`);
      if (Number(options.duplicateDividends || 0) > 0) incompleteReasons.push(`${Number(options.duplicateDividends)} distribución(es) duplicada(s) por ID de origen`);
      if (Number(options.unclassifiedDividends || 0) > 0) incompleteReasons.push(`${Number(options.unclassifiedDividends)} distribución(es) sin clasificar`);
      if (Number(options.unreconciledFees || 0) > 0) incompleteReasons.push(`${Number(options.unreconciledFees)} registro(s) FEE sin atribución verificada a ejecuciones o costes del broker`);
      if (executionCostsValue === null) incompleteReasons.push('el total de costes e impuestos de ejecución no es válido');
      if (Number(options.unconvertedExecutionTaxes || 0) > 0) incompleteReasons.push(`${Number(options.unconvertedExecutionTaxes)} impuesto(s)/comisión(es) de ejecución sin convertir o incompletos`);
      if (interestValue === null) incompleteReasons.push('el total de intereses no es válido');
      if (Number(options.unconvertedInterest || 0) > 0) incompleteReasons.push(`${Number(options.unconvertedInterest)} abono(s) de intereses sin convertir`);
      if (options.transactionsTruncated) incompleteReasons.push('historial de transacciones incompleto');
      if (options.ordersTruncated) incompleteReasons.push('historial de órdenes incompleto');

      const estimatedFxInterestCount = Math.max(0, Math.floor(Number(options.estimatedFxInterestCount || 0)));
      const estimatedFxFlowCount = Math.max(0, Math.floor(Number(options.estimatedFxFlowCount || 0)));
      const estimatedFxFeeCount = Math.max(0, Math.floor(Number(options.estimatedFxFeeCount || 0)));
      const estimatedFxCount = estimatedFxInterestCount + estimatedFxFlowCount + estimatedFxFeeCount;
      const estimatedReasons = [];
      if (estimatedFxInterestCount > 0) estimatedReasons.push(`${estimatedFxInterestCount} abono(s) de intereses convertidos con tipo histórico diario BCE estimado`);
      if (estimatedFxFlowCount > 0) estimatedReasons.push(`${estimatedFxFlowCount} flujo(s) de capital convertidos con tipo histórico diario BCE estimado`);
      if (estimatedFxFeeCount > 0) estimatedReasons.push(`${estimatedFxFeeCount} comisión(es) convertidas con tipo histórico diario BCE estimado`);

      let reconciliation = null;
      if (options.requireReferenceReconciliation === true) {
        const referenceTotalReturn = parseOptionalFiniteNumber(options.referenceTotalReturn);
        const requestedTolerance = parseOptionalFiniteNumber(options.reconciliationTolerance);
        const tolerance = requestedTolerance !== null && requestedTolerance >= 0
          ? Math.min(requestedTolerance, 1)
          : 0.02;

        reconciliation = {
          referenceTotalReturn,
          difference: referenceTotalReturn !== null && value !== null
            ? Number((referenceTotalReturn - value).toFixed(2))
            : null,
          tolerance,
          reconciled: false
        };

        if (referenceTotalReturn === null) {
          incompleteReasons.push('falta una rentabilidad independiente de la cuenta para conciliar los componentes');
        } else if (value === null) {
          incompleteReasons.push('no se puede comparar el subtotal con la rentabilidad independiente de la cuenta');
        } else {
          reconciliation.reconciled = Math.abs(reconciliation.difference) <= tolerance;
          if (!reconciliation.reconciled) {
            const diffSign = reconciliation.difference > 0 ? '+' : '';
            incompleteReasons.push(`diferencia pendiente de atribuir: ${diffSign}${reconciliation.difference.toFixed(2)} frente al resultado independiente de la cuenta`);
          }
        }
      } else if (options.incomeComponentsReconciled !== true) {
        // Compatibilidad con los consumidores antiguos del helper. El dashboard
        // actual exige una conciliación contra valor de cuenta menos capital neto.
        incompleteReasons.push('pendiente de confirmar la conciliación anti-duplicidad de dividendos e intereses con el P&L del broker');
      }

      const complete = value !== null && incompleteReasons.length === 0 && estimatedFxCount === 0;
      const estimated = value !== null && incompleteReasons.length === 0 && estimatedFxCount > 0;
      return {
        value,
        complete,
        estimated,
        estimatedFxCount,
        reason: [...incompleteReasons, ...estimatedReasons].join(' · '),
        reconciliation
      };
    }

    function convertTransactionAmountToAccountCurrency(transaction, accountCurrency) {
      const targetCurrency = normalizeCurrencyCode(accountCurrency || '');
      const originalCurrency = normalizeCurrencyCode(
        transaction?.originalCurrency ?? transaction?.currency ?? ''
      );
      const rawOriginalAmount = transaction?.originalAmount ?? transaction?.amount;
      const originalAmount = typeof rawOriginalAmount === 'number'
        ? rawOriginalAmount
        : (typeof rawOriginalAmount === 'string' && rawOriginalAmount.trim() !== ''
          ? Number(rawOriginalAmount)
          : NaN);
      if (!targetCurrency || !originalCurrency || !Number.isFinite(originalAmount)) return null;

      const explicitConverted = transaction?.convertedAmount;
      const hasExplicitConverted =
        (typeof explicitConverted === 'number' && Number.isFinite(explicitConverted)) ||
        (typeof explicitConverted === 'string' && explicitConverted.trim() !== '' && Number.isFinite(Number(explicitConverted)));
      const declaredBase = normalizeCurrencyCode(transaction?.baseCurrency || '') || '';
      if (hasExplicitConverted && declaredBase === targetCurrency) {
        return Number(explicitConverted);
      }

      // No usar el FX actual para revalorar un depósito/retirada histórico.
      return originalCurrency === targetCurrency ? originalAmount : null;
    }

    function convertDividendAmountToAccountCurrency(dividend, accountCurrency, amountType = 'NET') {
      const parseOptionalAmount = (value) => {
        if (typeof value !== 'number' && typeof value !== 'string') return null;
        if (typeof value === 'string' && value.trim() === '') return null;
        const number = typeof value === 'number' ? value : Number(value);
        return Number.isFinite(number) ? number : null;
      };

      const targetCurrency = normalizeCurrencyCode(accountCurrency || '');
      const netCurrency = normalizeCurrencyCode(dividend?.currency || '');
      if (!/^[A-Z]{3}$/.test(targetCurrency) || !/^[A-Z]{3}$/.test(netCurrency)) return null;

      const netAmount = parseOptionalAmount(dividend?.netAmount ?? dividend?.amount);
      const grossAmount = parseOptionalAmount(dividend?.grossAmount);
      const grossCurrency = normalizeCurrencyCode(
        dividend?.grossCurrency || dividend?.tickerCurrency || netCurrency
      ) || netCurrency;
      const useGross = String(amountType).toUpperCase() === 'GROSS';
      if (useGross && grossAmount === null) return null;

      const sourceAmount = useGross ? grossAmount : netAmount;
      const sourceCurrency = useGross ? grossCurrency : netCurrency;
      if (sourceAmount === null || !Number.isFinite(sourceAmount)) return null;

      // Trading 212 returns amount/currency in the account's primary currency.
      // amountInEuro is a separate EUR-side field, not a conversion rate and not
      // an alternate account-currency amount. Without an explicit FX rate and
      // conversion date, never use it to translate a historical payment.
      if (sourceCurrency !== targetCurrency) return null;

      return sourceAmount;
    }

    function renderDividendsAdvancedModule() {
      const acc = normalizeCurrencyCode(lastAccountCurrency || t212AccountState?.currency || '');
      const safeAcc = escapeHtml(acc || '—');
      const allDistributions = Array.isArray(t212ActivityState.dividends) ? t212ActivityState.dividends : [];
      const classifyDistribution = (item) =>
        window.AetherTermPerformanceSummary?.classifyDividendEvent(item?.type) || 'unclassified';
      const dividends = allDistributions.filter((item) => classifyDistribution(item) === 'income');
      const excludedDistributions = allDistributions.filter((item) => classifyDistribution(item) !== 'income');
      const returnOfCapitalItems = excludedDistributions.filter((item) => classifyDistribution(item) === 'return_of_capital');
      const taxAdjustmentItems = excludedDistributions.filter((item) => classifyDistribution(item) === 'tax_adjustment');
      const unclassifiedDistributionCount = excludedDistributions.filter((item) => classifyDistribution(item) === 'unclassified').length;
      let returnOfCapitalBaseTotal = 0;
      let returnOfCapitalUnconvertedCount = 0;
      for (const item of returnOfCapitalItems) {
        const value = convertDividendAmountToAccountCurrency(item, acc, 'NET');
        if (value !== null && Number.isFinite(value)) returnOfCapitalBaseTotal += value;
        else returnOfCapitalUnconvertedCount += 1;
      }
      let taxAdjustmentBaseTotal = 0;
      let taxAdjustmentUnconvertedCount = 0;
      for (const item of taxAdjustmentItems) {
        const value = convertDividendAmountToAccountCurrency(item, acc, 'NET');
        if (value !== null && Number.isFinite(value)) taxAdjustmentBaseTotal += value;
        else taxAdjustmentUnconvertedCount += 1;
      }

      const classificationNoteEl = document.getElementById('div-classification-note');
      if (classificationNoteEl) {
        const notes = [];
        if (returnOfCapitalItems.length) {
          notes.push(`${returnOfCapitalItems.length} devolución(es) de capital excluida(s) de ingresos (${returnOfCapitalBaseTotal.toFixed(2)} ${safeAcc}${returnOfCapitalUnconvertedCount ? ` · ${returnOfCapitalUnconvertedCount} sin convertir` : ''})`);
        }
        if (taxAdjustmentItems.length) {
          notes.push(`${taxAdjustmentItems.length} ajuste(s) fiscal(es) separado(s) (${taxAdjustmentBaseTotal.toFixed(2)} ${safeAcc}${taxAdjustmentUnconvertedCount ? ` · ${taxAdjustmentUnconvertedCount} sin convertir` : ''})`);
        }
        if (unclassifiedDistributionCount) notes.push(`${unclassifiedDistributionCount} distribución(es) sin clasificar`);
        classificationNoteEl.textContent = notes.length
          ? `Clasificación de cobros: ${notes.join(' · ')}. No se incluyen en el total de dividendos ni en las previsiones.`
          : (allDistributions.length ? 'Los cobros cargados están clasificados como ingresos.' : '');
        classificationNoteEl.classList.toggle('hidden', notes.length === 0 && allDistributions.length === 0);
      }

      const tkSel = document.getElementById('div-filter-ticker');
      const ccySel = document.getElementById('div-filter-currency');
      const taxMode = document.getElementById('div-tax-mode')?.value || 'NET';

      if (tkSel) {
        const prevTk = tkSel.value || 'ALL';
        const tickers = Array.from(new Set(dividends.map(d => String(d.short || d.ticker || '').toUpperCase()).filter(Boolean))).sort();
        tkSel.innerHTML = `<option value="ALL">Todas las empresas</option>` +
          tickers.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
        if (tickers.includes(prevTk)) tkSel.value = prevTk;
      }

      if (ccySel) {
        const prevCcy = ccySel.value || 'ALL';
        const ccys = Array.from(new Set(dividends.map(d => normalizeCurrencyCode(d.currency || acc)).filter(Boolean))).sort();
        ccySel.innerHTML = `<option value="ALL">Todas las divisas</option>` +
          ccys.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        if (ccys.includes(prevCcy)) ccySel.value = prevCcy;
      }

      const selectedTk = tkSel?.value || 'ALL';
      const selectedCcy = ccySel?.value || 'ALL';

      // F11.4 Comparativa histórica (año actual vs año anterior, media mensual, resto año)
      const now = new Date();
      const curYear = now.getFullYear();
      const prevYear = curYear - 1;
      let ytdSum = 0;
      let prevYearSum = 0;
      const activeMonthsSet = new Set();

      for (const d of dividends) {
        const val = convertDividendAmountToAccountCurrency(d, acc, 'NET');
        if (val === null || !Number.isFinite(val) || !d.paidOn) continue;
        const dt = new Date(d.paidOn);
        if (Number.isNaN(dt.getTime())) continue;
        const y = dt.getFullYear();
        if (y === curYear) {
          ytdSum += val;
          activeMonthsSet.add(`${y}-${dt.getMonth()}`);
        } else if (y === prevYear) {
          prevYearSum += val;
        }
      }

      const calendarEvents = buildProjectedDividendCalendar(dividends, lastDedupedPositions, acc);
      const restOfYearEst = calendarEvents
        .filter((ev) => {
          const dt = new Date(ev.payDate);
          return !Number.isNaN(dt.getTime()) && dt.getFullYear() === curYear && dt >= now;
        })
        .reduce((sum, ev) => {
          const ccy = normalizeCurrencyCode(ev.currency || acc) || acc;
          const fx = ccy === acc ? 1 : (Number(liveFxToAccountMap[ccy]) || 0);
          return fx > 0 ? sum + Number(ev.estimatedTotal || 0) * fx : sum;
        }, 0);

      const ytdEl = document.getElementById('div-cmp-ytd');
      const prevEl = document.getElementById('div-cmp-prev-year');
      const yoyEl = document.getElementById('div-cmp-yoy');
      const mAvgEl = document.getElementById('div-cmp-monthly-avg');
      const restEl = document.getElementById('div-cmp-rest-year');
      const yieldEl = document.getElementById('div-cmp-yield');

      if (ytdEl) ytdEl.textContent = `+${ytdSum.toFixed(2)} ${safeAcc}`;
      if (prevEl) prevEl.textContent = `+${prevYearSum.toFixed(2)} ${safeAcc}`;
      if (yoyEl) {
        if (prevYearSum > 0) {
          const yoy = ((ytdSum - prevYearSum) / prevYearSum) * 100;
          const s = yoy >= 0 ? '+' : '';
          yoyEl.textContent = `YoY ${s}${yoy.toFixed(1)}% vs ${prevYear}`;
        } else {
          yoyEl.textContent = `Sin base completa en ${prevYear}`;
        }
      }
      const mAvg = activeMonthsSet.size > 0 ? (ytdSum / activeMonthsSet.size) : 0;
      if (mAvgEl) mAvgEl.textContent = `${mAvg.toFixed(2)} ${safeAcc}/mes`;
      if (restEl) restEl.textContent = `~${restOfYearEst.toFixed(2)} ${safeAcc}`;

      // F11.2 Previsión de ingresos filtrada por empresa/divisa y bruto/neto
      const filteredDivs = dividends.filter((d) => {
        const sh = String(d.short || d.ticker || '').toUpperCase();
        const ccy = normalizeCurrencyCode(d.currency || acc) || acc;
        if (selectedTk !== 'ALL' && sh !== selectedTk) return false;
        if (selectedCcy !== 'ALL' && ccy !== selectedCcy) return false;
        return true;
      });

      const monthlyChart = document.getElementById('dividend-monthly-history-chart');
      const monthlyChartStatus = document.getElementById('dividend-history-chart-status');
      if (monthlyChart && monthlyChartStatus) {
        const buildMonthlySeries = window.AetherTermDividendHistory?.buildMonthlyDividendSeries;
        if (typeof buildMonthlySeries !== 'function') {
          monthlyChartStatus.textContent = 'Motor del gráfico no disponible';
          monthlyChart.innerHTML = '<p class="text-[11px] text-slate-500">No se ha podido cargar el módulo de análisis mensual.</p>';
          monthlyChart.setAttribute('aria-label', 'Gráfico de cobros mensuales no disponible.');
        } else {
          const monthlyRecords = filteredDivs.map((dividend) => ({
            paidOn: dividend.paidOn || dividend.dateTime || null,
            amount: convertDividendAmountToAccountCurrency(
              dividend,
              acc,
              taxMode === 'GROSS' ? 'GROSS' : 'NET'
            )
          }));
          const monthlySeries = buildMonthlySeries(monthlyRecords, {
            now: now.getTime(),
            months: 12
          });
          const historyComplete = t212ActivityState.doneSections?.dividends === true;
          const historyFresh = isHistoryCacheFresh(t212ActivityState);
          const mappingCurrent = t212ActivityState.dividendMappingRefreshPending !== true;
          const conversionIssues = monthlySeries.invalidDateCount + monthlySeries.invalidAmountCount;
          const monthlyComplete = monthlySeries.ok &&
            historyComplete &&
            historyFresh &&
            mappingCurrent &&
            conversionIssues === 0;
          const partialParts = [];
          if (!historyComplete) partialParts.push('historial todavía parcial');
          if (!historyFresh) partialParts.push('última lectura antigua');
          if (!mappingCurrent) partialParts.push('reclasificación de distribuciones pendiente');
          if (monthlySeries.invalidDateCount) partialParts.push(monthlySeries.invalidDateCount + ' sin fecha');
          if (monthlySeries.invalidAmountCount) partialParts.push(monthlySeries.invalidAmountCount + ' sin conversión comparable');

          if (!monthlySeries.ok) {
            monthlyChartStatus.textContent = 'No disponible';
            monthlyChart.innerHTML = '<p class="text-[11px] text-slate-500">No se puede determinar el período de referencia.</p>';
            monthlyChart.setAttribute('aria-label', 'Gráfico mensual no disponible por fecha de referencia inválida.');
          } else if (!monthlySeries.buckets.length) {
            monthlyChartStatus.textContent = monthlyComplete
              ? 'Sin cobros registrados en el período consultado'
              : 'Parcial · no hay barras comparables';
            monthlyChart.innerHTML = '<p class="text-[11px] text-slate-500">' +
              (monthlyComplete
                ? 'No hay cobros con fecha y conversión comparable en los últimos 12 meses del historial recibido.'
                : 'No hay cobros convertibles con fecha para dibujar. ' + partialParts.join(' · ') + '.') +
              ' Los meses sin barra no se interpretan como cero.</p>';
            monthlyChart.setAttribute(
              'aria-label',
              'No hay barras mensuales comparables; los meses sin barra no se interpretan como cero.'
            );
          } else {
            const taxModeLabel = taxMode === 'GROSS' ? 'bruto' : 'neto';
            monthlyChartStatus.textContent = (monthlyComplete ? 'Historial completo' : 'Subtotal parcial') +
              ' · ' + monthlySeries.recordCount + ' cobro(s) · ' + acc + ' · ' + taxModeLabel +
              (partialParts.length ? ' · ' + partialParts.join(', ') : '');
            monthlyChart.setAttribute(
              'aria-label',
              'Cobros mensuales reales convertidos a ' + acc +
              '. Solo se muestran meses con registros; no es una previsión.'
            );
            monthlyChart.innerHTML = monthlySeries.buckets.map((bucket) => {
              const amount = bucket.amount;
              const sign = amount >= 0 ? '+' : '';
              const width = monthlySeries.maxMagnitude > 0
                ? Math.min(100, Math.round((Math.abs(amount) / monthlySeries.maxMagnitude) * 100))
                : 0;
              const tone = amount >= 0 ? 'dividend-history-positive' : 'dividend-history-negative';
              return [
                '<div class="grid grid-cols-[minmax(0,5rem)_minmax(0,1fr)_auto] items-center gap-2">',
                '<span class="text-[10px] text-slate-400 capitalize">' + escapeHtml(bucket.label) + '</span>',
                '<div class="dividend-history-track"><div class="dividend-history-fill ' +
                  tone + ' bar-width-' + width + '"></div></div>',
                '<span class="text-[10px] font-mono font-semibold ' +
                  (amount >= 0 ? 'text-emerald-300' : 'text-rose-300') + '">' +
                  sign + amount.toFixed(2) + ' ' + safeAcc + '</span>',
                '</div>'
              ].join('');
            }).join('');
          }
        }
      }

      const cutoff12m = Date.now() - 365 * 24 * 3600 * 1000;
      let trailing12mBase = 0;
      for (const d of filteredDivs) {
        const ms = Date.parse(String(d.paidOn || ''));
        if (!Number.isFinite(ms) || ms < cutoff12m) continue;
        const convertedAmount = convertDividendAmountToAccountCurrency(
          d,
          acc,
          taxMode === 'GROSS' ? 'GROSS' : 'NET'
        );
        if (convertedAmount !== null && Number.isFinite(convertedAmount)) {
          trailing12mBase += convertedAmount;
        }
      }

      const annualEst = trailing12mBase > 0 ? trailing12mBase : restOfYearEst;
      const dEl = document.getElementById('div-est-daily');
      const mEl = document.getElementById('div-est-monthly');
      const qEl = document.getElementById('div-est-quarterly');
      const aEl = document.getElementById('div-est-annual');
      if (dEl) dEl.textContent = `~${(annualEst / 365).toFixed(2)} ${safeAcc}`;
      if (mEl) mEl.textContent = `~${(annualEst / 12).toFixed(2)} ${safeAcc}`;
      if (qEl) qEl.textContent = `~${(annualEst / 4).toFixed(2)} ${safeAcc}`;
      if (aEl) aEl.textContent = `~${annualEst.toFixed(2)} ${safeAcc}`;

      const portTotal = Number(t212AccountState?.cash?.total || 0);
      if (yieldEl) {
        if (portTotal > 0 && annualEst > 0) {
          yieldEl.textContent = `~${((annualEst / portTotal) * 100).toFixed(2)}%`;
        } else {
          yieldEl.textContent = '—';
        }
      }

      // F11.1 Render calendario de próximos dividendos
      const calEl = document.getElementById('div-calendar-list');
      if (calEl) {
        const statusLabels = {
          CONFIRMED: { text: 'Confirmado', cls: 'text-emerald-400 border-emerald-500/40 bg-emerald-950/40' },
          ANNOUNCED: { text: 'Anunciado', cls: 'text-amber-300 border-amber-500/40 bg-amber-950/40' },
          ESTIMATED: { text: 'Estimación', cls: 'text-slate-300 border-term-border bg-term-card' },
          PROJECTION: { text: 'Proyección propia', cls: 'text-amber-200 border-amber-500/30 bg-term-card' }
        };
        calEl.innerHTML = calendarEvents.length
          ? calendarEvents.map((ev) => {
              const st = statusLabels[ev.status] || statusLabels.ESTIMATED;
              const delBtn = ev.origin === 'manual'
                ? `<button type="button" data-remove-manual-dividend="${escapeHtml(ev.id)}" class="text-rose-400 hover:text-rose-200 ml-1">✕</button>`
                : '';
              const exPart = ev.exDate ? ` · Ex-div: ${escapeHtml(ev.exDate)}` : '';
              return `<div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-term-card/70 border border-term-border/70">
                <div class="min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-bold text-white">${escapeHtml(ev.company)}</span>
                    <span class="text-amber-300">(${escapeHtml(ev.ticker)})</span>
                    <span class="px-1.5 py-0.5 rounded text-[10px] border ${st.cls}">${st.text}</span>
                  </div>
                  <div class="text-[10px] text-slate-400 mt-0.5">
                    Pago est.: ${escapeHtml(ev.payDate || '—')}${exPart} · ${Number(ev.dps).toFixed(3)} ${escapeHtml(ev.currency)}/acc × ${formatCleanQty(ev.shares)} acc
                  </div>
                </div>
                <div class="flex items-center gap-1 whitespace-nowrap">
                  <span class="font-bold text-emerald-400">~${Number(ev.estimatedTotal || 0).toFixed(2)} ${escapeHtml(ev.currency)}</span>
                  ${delBtn}
                </div>
              </div>`;
            }).join('')
          : `<div class="text-slate-400">No hay eventos futuros estimados todavía. Puedes añadir uno manualmente arriba.</div>`;
        calEl.querySelectorAll('[data-remove-manual-dividend]').forEach((button) => {
          button.addEventListener('click', () => removeManualDividendEvent(button.getAttribute('data-remove-manual-dividend') || ''));
        });
      }

      runDividendReinvestSimulation();
    }

        function renderOrdersDiaryPane() {
      const ordersPaneEl = document.getElementById('perf-orders-list');
      if (!ordersPaneEl) return;
      const orders = Array.isArray(t212ActivityState.orders) ? t212ActivityState.orders : [];
      const tkFilter = String(document.getElementById('orders-filter-ticker')?.value || '').trim().toUpperCase();
      const sideFilter = document.getElementById('orders-filter-side')?.value || 'ALL';
      const statusFilter = document.getElementById('orders-filter-status')?.value || 'ALL';

      const filtered = orders.filter((o) => {
        const explicitSide = String(o.side || '').toUpperCase();
        const inferredSide = o.quantity !== null && o.quantity !== undefined &&
          Number.isFinite(Number(o.quantity)) ? Number(o.quantity) >= 0 : null;
        const isBuy = explicitSide === 'BUY' ? true : explicitSide === 'SELL' ? false : inferredSide;
        const sh = String(o.short || o.ticker || '').toUpperCase();
        const st = String(o.status || '').toUpperCase();
        if (tkFilter && !sh.includes(tkFilter)) return false;
        if (sideFilter === 'BUY' && isBuy !== true) return false;
        if (sideFilter === 'SELL' && isBuy !== false) return false;
        if (statusFilter !== 'ALL' && !st.includes(statusFilter)) return false;
        return true;
      });

      ordersPaneEl.innerHTML = filtered.length
        ? filtered.slice(0, 60).map((o) => {
            const dt = o.createdAt ? new Date(o.createdAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
            const explicitSide = String(o.side || '').toUpperCase();
            const inferredSide = o.quantity !== null && o.quantity !== undefined &&
              Number.isFinite(Number(o.quantity)) ? Number(o.quantity) >= 0 : null;
            const isBuy = explicitSide === 'BUY' ? true : explicitSide === 'SELL' ? false : inferredSide;
            const sideLbl = isBuy === null ? 'OPERACIÓN' : (isBuy ? 'COMPRA' : 'VENTA');
            const sideCls = isBuy === null ? 'text-slate-400' : (isBuy ? 'text-emerald-400' : 'text-rose-400');
            const ccy = o.currency ? escapeHtml(o.currency) : 'divisa no disponible';
            const priceCcy = o.fillPriceCurrency ? escapeHtml(o.fillPriceCurrency) : '';
            const hasQuantity = o.quantity !== null && o.quantity !== undefined && Number.isFinite(Number(o.quantity));
            const hasPrice = o.fillPrice !== null && o.fillPrice !== undefined && Number.isFinite(Number(o.fillPrice));
            const hasCost = o.fillCost !== null && o.fillCost !== undefined && Number.isFinite(Number(o.fillCost));
            const quantityLabel = hasQuantity ? `${formatCleanQty(Math.abs(Number(o.quantity)))} uds` : 'cantidad no disponible';
            const priceLabel = hasPrice ? ` @ ${Number(o.fillPrice).toFixed(2)}${priceCcy ? ` ${priceCcy}` : ''}` : '';
            const costStr = hasCost ? ` · Neto ${Number(o.fillCost).toFixed(2)} ${ccy}` : '';
            return `<div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-term-bg border border-term-border/70">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold ${sideCls}">${sideLbl}</span>
                <span class="font-bold text-white">${escapeHtml(o.short || o.ticker)}</span>
                <span class="text-slate-400">${quantityLabel}${priceLabel}${escapeHtml(costStr)}</span>
              </div>
              <div class="flex items-center gap-3 text-slate-300">
                <span class="px-1.5 py-0.5 rounded text-[10px] bg-term-card border border-term-border">${escapeHtml(o.status || '—')}</span>
                <span class="text-slate-400 text-[11px]">${escapeHtml(dt)}</span>
              </div>
            </div>`;
          }).join('')
        : `<div class="text-slate-400">No hay órdenes que coincidan con los filtros seleccionados.</div>`;
    }

    function performanceAttributionFlowIssueDetails(result = {}) {
      const issues = new Set(Array.isArray(result.flowIssues) ? result.flowIssues : []);
      const details = [];
      const currency = normalizeCurrencyCode(result.accountCurrency || '') || 'la divisa de cuenta';

      if (issues.has('incomplete_external_flow_history')) {
        details.push('La paginación de transacciones no ha confirmado todavía el final del historial.');
      }
      if (Number(result.externalFlowMissingConversionCount || 0) > 0) {
        details.push(`${Number(result.externalFlowMissingConversionCount)} depósito(s)/retirada(s) sin conversión histórica verificable a ${currency}.`);
      }
      if (Number(result.externalFlowMissingAmountCount || 0) > 0) {
        details.push(`${Number(result.externalFlowMissingAmountCount)} flujo(s) DEPOSIT/WITHDRAW sin importe original válido.`);
      }
      if (Number(result.externalFlowMissingDateCount || 0) > 0) {
        details.push(`${Number(result.externalFlowMissingDateCount)} flujo(s) DEPOSIT/WITHDRAW sin fecha válida.`);
      }
      if (Number(result.externalFlowMissingCurrencyCount || 0) > 0) {
        details.push(`${Number(result.externalFlowMissingCurrencyCount)} flujo(s) DEPOSIT/WITHDRAW sin divisa de origen válida.`);
      }
      const unresolvedCauseCount =
        Number(result.externalFlowMissingConversionCount || 0) +
        Number(result.externalFlowMissingAmountCount || 0) +
        Number(result.externalFlowMissingDateCount || 0) +
        Number(result.externalFlowMissingCurrencyCount || 0);
      if (Number(result.unresolvedExternalFlowCount || 0) > 0 && unresolvedCauseCount === 0) {
        details.push(`${Number(result.unresolvedExternalFlowCount)} flujo(s) DEPOSIT/WITHDRAW sin datos suficientes para calcular rentabilidad.`);
      }
      if (Number(result.unreliableExternalFlowIdentityCount || 0) > 0) {
        details.push(`${Number(result.unreliableExternalFlowIdentityCount)} flujo(s) DEPOSIT/WITHDRAW sin ID original fiable.`);
      }
      if (Number(result.duplicateExternalFlowIdentityCount || 0) > 0) {
        details.push(`${Number(result.duplicateExternalFlowIdentityCount)} registro(s) DEPOSIT/WITHDRAW con ID duplicado.`);
      }
      if (Number(result.internalAccountTransferCount || 0) > 0) {
        details.push(`${Number(result.internalAccountTransferCount)} transferencia(s) entre cuentas de Trading 212 contabilizada(s) como entrada/salida de la cuenta Invest, no como aportación bancaria externa.`);
      }
      if (Number(result.accountTransferMissingAmountCount || 0) > 0) {
        details.push(`${Number(result.accountTransferMissingAmountCount)} transferencia(s) interna(s) sin importe original válido.`);
      }
      if (Number(result.accountTransferMissingDateCount || 0) > 0) {
        details.push(`${Number(result.accountTransferMissingDateCount)} transferencia(s) interna(s) sin fecha válida.`);
      }
      if (Number(result.accountTransferMissingCurrencyCount || 0) > 0) {
        details.push(`${Number(result.accountTransferMissingCurrencyCount)} transferencia(s) interna(s) sin divisa de origen válida.`);
      }
      if (Number(result.accountTransferMissingConversionCount || 0) > 0) {
        details.push(`${Number(result.accountTransferMissingConversionCount)} transferencia(s) interna(s) sin conversión histórica verificable a ${currency}.`);
      }
      const unresolvedTransferCauseCount =
        Number(result.accountTransferMissingAmountCount || 0) +
        Number(result.accountTransferMissingDateCount || 0) +
        Number(result.accountTransferMissingCurrencyCount || 0) +
        Number(result.accountTransferMissingConversionCount || 0);
      if (Number(result.unresolvedAccountTransferCount || 0) > 0 && unresolvedTransferCauseCount === 0) {
        details.push(`${Number(result.unresolvedAccountTransferCount)} transferencia(s) interna(s) sin datos suficientes para calcular rentabilidad.`);
      }
      if (Number(result.unreliableInternalTransferIdentityCount || 0) > 0) {
        details.push(`${Number(result.unreliableInternalTransferIdentityCount)} transferencia(s) interna(s) sin ID original fiable.`);
      }
      if (Number(result.duplicateInternalTransferIdentityCount || 0) > 0) {
        details.push(`${Number(result.duplicateInternalTransferIdentityCount)} transferencia(s) interna(s) con ID duplicado.`);
      }
      if (Number(result.ambiguousTransactionCount || 0) > 0) {
        details.push(`${Number(result.ambiguousTransactionCount)} movimiento(s) con tipo no reconocido; no se puede determinar su efecto en el capital Invest.`);
      }

      const knownIssues = new Set([
        'incomplete_external_flow_history',
        'unresolved_external_flows',
        'unreliable_external_flow_identity',
        'duplicate_external_flow_identity',
        'unresolved_internal_account_transfers',
        'unreliable_internal_transfer_identity',
        'duplicate_internal_transfer_identity',
        'ambiguous_transaction_types'
      ]);
      for (const issue of issues) {
        if (!knownIssues.has(issue)) details.push(performanceAttributionIssueMessage(issue));
      }
      return [...new Set(details)].join(' · ');
    }

    function performanceAttributionIssueMessage(reason) {
      const messages = {
        incomplete_external_flow_history: "El historial de transacciones aún no está completo.",
        incomplete_transaction_history: "El historial de transacciones no está completo para atribuir todos los componentes.",
        incomplete_dividend_history: "El historial de distribuciones no está completo para atribuir los ingresos.",
        incomplete_order_history: "El historial de órdenes y fills no está completo para conciliar el P&L realizado.",
        unreconciled_income_components: "Los dividendos o intereses aún no están conciliados con el P&L oficial de Trading 212.",
        unresolved_external_flows: "Hay entradas/salidas DEPOSIT/WITHDRAW sin importe o conversión en la divisa de cuenta.",
        unreliable_external_flow_identity: "Hay movimientos DEPOSIT/WITHDRAW sin un identificador original fiable.",
        duplicate_external_flow_identity: "Hay movimientos DEPOSIT/WITHDRAW duplicados por identidad de origen.",
        unresolved_internal_account_transfers: "Hay transferencias entre cuentas de Trading 212 sin importe, fecha o conversión verificable para la cuenta Invest.",
        unreliable_internal_transfer_identity: "Hay transferencias internas sin identificador original fiable.",
        duplicate_internal_transfer_identity: "Hay transferencias internas duplicadas por identidad de origen.",
        ambiguous_transaction_types: "Hay movimientos con tipos no reconocidos pendientes de clasificar.",
        incomplete_snapshot_history: "La paginación del histórico de snapshots no ha terminado.",
        insufficient_snapshots: "No hay suficientes valoraciones guardadas en Neon para calcular este periodo.",
        snapshot_period_coverage_incomplete: "El resultado muestra únicamente el tramo continuo realmente cubierto; faltan capturas al inicio del periodo seleccionado y no representa todo el periodo.",
        snapshot_gap_too_large: "Hay un hueco de más de dos días entre valoraciones.",
        incomplete_snapshot: "Uno de los snapshots del periodo es parcial.",
        currency_mismatch: "Los snapshots no comparten una misma divisa de cuenta.",
        external_flow_after_last_snapshot: "Hay un flujo posterior a la última valoración histórica.",
        external_flow_after_terminal_snapshot: "La valoración final es anterior a un movimiento DEPOSIT/WITHDRAW.",
        portfolio_flow_after_terminal_snapshot: "La valoración final es anterior a un depósito, retirada o transferencia de la cuenta Invest.",
        unavailable_external_flow_date: "Un flujo externo no tiene una fecha válida.",
        unavailable_external_flow_amount: "Un flujo externo no tiene un importe disponible.",
        external_flow_currency_mismatch: "Un flujo externo no está en la divisa de cuenta.",
        terminal_snapshot_currency_mismatch: "La valoración final no coincide con la divisa de cuenta.",
        incomplete_terminal_snapshot: "La valoración final es parcial.",
        invalid_terminal_snapshot: "No hay una valoración final fechada disponible.",
        invalid_terminal_value: "El valor final de cartera no es válido.",
        no_cash_flows: "No hay movimientos de capital para calcular una XIRR.",
        no_nonzero_cash_flows: "No hay flujos no nulos que permitan calcular una XIRR.",
        invalid_cash_flow_amount: "Al menos un movimiento no tiene un importe numérico válido.",
        invalid_cash_flow_date: "Al menos un movimiento no tiene una fecha válida.",
        invalid_terminal_date: "La fecha de la valoración final no es válida.",
        cash_flow_after_terminal_date: "Hay un movimiento posterior a la valoración final.",
        insufficient_time_span: "El tiempo entre el primer movimiento y la valoración final es demasiado corto para anualizarlo.",
        no_cash_flow_sign_change: "Los flujos y el valor final no presentan un cambio de signo; no existe una XIRR válida.",
        multiple_cash_flow_sign_changes: "La secuencia alterna entre entradas y salidas varias veces; puede producir varias soluciones XIRR y no se elige una arbitrariamente.",
        no_root_in_supported_range: "No se ha detectado una solución dentro del rango anualizado admitido (−99% a +1.000%).",
        multiple_roots_in_supported_range: "Se han detectado varias soluciones dentro del rango admitido; la XIRR no es única.",
        numerical_instability: "El cálculo encontró inestabilidad numérica con los importes y fechas disponibles.",
        no_unique_xirr_root_or_insufficient_flows: "Los flujos disponibles no permiten obtener una XIRR única y verificable; no se elige una raíz arbitraria.",
        xirr_calculator_not_supplied: "El cálculo XIRR no está disponible.",
        invalid_account_currency: "No se conoce una divisa base válida para la cuenta."
      };
      return messages[reason] || "El cálculo no es comparable con los datos actuales.";
    }

    async function renderPerformanceAttributionPanel(accountCurrency, transactions, dividends, orders, incomeComponentsReconciled = false) {
      const panel = document.getElementById("perf-attribution-panel");
      if (!panel) return;

      const statusEl = document.getElementById("perf-attribution-status");
      const xirrStatusEl = document.getElementById("perf-attribution-xirr-status");
      const xirrEl = document.getElementById("perf-attribution-xirr");
      const xirrDetailEl = document.getElementById("perf-attribution-xirr-detail");
      const dietzStatusEl = document.getElementById("perf-attribution-dietz-status");
      const dietzEl = document.getElementById("perf-attribution-dietz");
      const dietzDetailEl = document.getElementById("perf-attribution-dietz-detail");
      const detailEl = document.getElementById("perf-attribution-detail");
      const setText = (element, value) => { if (element) element.textContent = value; };
      const setStatus = (element, label, tone, state = null, summary = '') => {
        if (!element) return;
        const fallbackState = state || (tone === 'success' ? 'ready' : tone === 'warning' ? 'partial' : 'not_requested');
        const coverage = normalizeDashboardDataStatusForUi({
          state: fallbackState,
          source: 'Trading 212',
          updatedAt: Number(t212ActivityState.updatedAt || 0) > 0 &&
            Number.isFinite(new Date(Number(t212ActivityState.updatedAt)).getTime())
            ? new Date(Number(t212ActivityState.updatedAt)).toISOString()
            : null,
          recordCount: Number(t212ActivityState.updatedAt || 0) > 0
            ? (transactions.length + dividends.length + orders.length)
            : null,
          currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
          requestedPeriod: 'Historial y snapshots de ' + activeEvolutionPeriod,
          hasPreviousData: Number(t212ActivityState.updatedAt || 0) > 0,
          isStale: Number(t212ActivityState.updatedAt || 0) > 0 &&
            Date.now() - Number(t212ActivityState.updatedAt) > T212_HISTORY_CACHE_TTL_MS,
          summary: summary || label
        });
        element.textContent = label;
        element.dataset.coverageStatus = coverage.state;
        element.dataset.coverageHasPreviousData = coverage.hasPreviousData ? 'true' : 'false';
        element.title = coverage.label + ': ' + coverage.summary;
        element.setAttribute('aria-label', label + '. ' + coverage.summary);
        const classes = {
          success: "px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-500/30",
          warning: "px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950/60 text-amber-200 border border-amber-500/30",
          neutral: "px-2 py-0.5 rounded text-[10px] font-bold bg-term-bg text-slate-400 border border-term-border"
        };
        element.className = classes[tone] || classes.neutral;
      };

      const sequence = ++performanceAttributionRenderSequence;
      const currency = normalizeCurrencyCode(accountCurrency || "");
      if (!currency || !t212AccountState) {
        setStatus(statusEl, "Pendiente de sincronización", "neutral", serverIntegrationStatus.trading212?.configured ? 'not_requested' : 'not_configured', "La atribución necesita una cuenta conectada y una divisa base válida.");
        setStatus(xirrStatusEl, "Pendiente", "neutral", serverIntegrationStatus.trading212?.configured ? 'not_requested' : 'not_configured', "Todavía no hay un historial de flujos consultado.");
        setText(xirrEl, "—");
        setText(xirrDetailEl, "Conecta Trading 212 para obtener el valor actual de la cartera.");
        setStatus(dietzStatusEl, "Pendiente", "neutral", 'not_requested', "Modified Dietz necesita capturas históricas en una misma divisa.");
        setText(dietzEl, "—");
        setText(dietzDetailEl, "Necesita capturas históricas en una misma divisa.");
        setText(detailEl, "La atribución no se calcula hasta disponer de una cuenta y una divisa base válidas.");
        return;
      }

      if (t212ActivityState.loadingInProgress) {
        setStatus(statusEl, "Cargando historial", "warning", 'loading', "Se está recuperando el historial paginado de Trading 212.");
        setStatus(xirrStatusEl, "Cargando", "neutral", 'loading', "Esperando a que termine la recuperación progresiva de transacciones.");
        setText(xirrEl, "—");
        setText(xirrDetailEl, "Esperando a que termine la recuperación progresiva de transacciones.");
        setStatus(dietzStatusEl, "Pendiente", "neutral", 'loading', "Esperando a que termine la recuperación de snapshots e historial.");
        setText(dietzEl, "—");
        setText(dietzDetailEl, "Esperando a que termine la recuperación del historial.");
        setText(detailEl, "No se publican porcentajes mientras se está cargando el historial para evitar resultados transitorios.");
        return;
      }


      const snapshots = Array.isArray(serverSnapshotsList)
        ? serverSnapshotsList.map((snapshot) => ({ ...snapshot }))
        : [];
      const snapshotsComplete = hasCompleteServerSnapshotHistory(activeEvolutionPeriod);
      const transactionsComplete = t212ActivityState.doneSections?.transactions === true;
      const dividendsComplete = t212ActivityState.doneSections?.dividends === true;
      const ordersComplete = t212ActivityState.doneSections?.orders === true;

      try {
        if (!performanceAttributionModulePromise) {
          performanceAttributionModulePromise = import("./lib/performance-attribution.js");
        }
        const module = await performanceAttributionModulePromise;
        if (sequence !== performanceAttributionRenderSequence) return;

        const terminalValuation = module.normalizeFreshTerminalValuation({
          capturedAt: lastT212SummaryAt,
          total: t212AccountState?.cash?.total,
          currency: t212AccountState?.currency,
          dataStatus: t212AccountState?.dataStatus === "complete" ? "complete" : "partial",
          source: "trading212_live_account_summary"
        }, {
          now: Date.now(),
          maxAgeMs: PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS
        });

        const result = module.buildPortfolioPerformanceAttribution({
          accountCurrency: currency,
          transactions: Array.isArray(transactions) ? transactions : [],
          dividends: Array.isArray(dividends) ? dividends : [],
          orders: Array.isArray(orders) ? orders : [],
          snapshots,
          terminalValuation,
          transactionsComplete,
          dividendsComplete,
          ordersComplete,
          snapshotsComplete,
          snapshotPeriodStartAt: new Date(getSnapshotPeriodStartMs(activeEvolutionPeriod)).toISOString(),
          snapshotOpeningToleranceMs: 3 * 60 * 60 * 1000,
          incomeComponentsReconciled: incomeComponentsReconciled === true,
          computeXirr: window.AetherTermXirr?.computeMoneyWeightedXirr,
          evaluateXirr: window.AetherTermXirr?.evaluateMoneyWeightedXirr,
          maxIntervalDays: 2
        });

        if (sequence !== performanceAttributionRenderSequence) return;

        const fullStatus = result.status === "complete" &&
          result.componentAttributionStatus === "complete";
        const estimatedStatus = !fullStatus && result.flowHistoryComplete === true &&
          result.componentAttributionStatus === "estimated";
        const statusLabel = fullStatus ? "Completa" : (estimatedStatus ? "Estimada" : "Parcial");
        const statusSummary = fullStatus
          ? "Atribución completa con los componentes disponibles."
          : (estimatedStatus
            ? "Componentes conciliados; parte de las conversiones de divisa utiliza tipos diarios de referencia BCE, no el tipo ejecutado del broker."
            : "Hay componentes, flujos o secciones del historial pendientes de conciliación.");
        setStatus(statusEl, statusLabel, fullStatus ? "success" : "warning", fullStatus ? 'ready' : 'partial', statusSummary);

        if ((result.xirrStatus === "complete" || result.xirrStatus === "estimated") && Number.isFinite(result.xirr)) {
          const isEstimatedXirr = result.xirrStatus === "estimated";
          const sign = result.xirr >= 0 ? "+" : "";
          setStatus(
            xirrStatusEl,
            isEstimatedXirr ? "Estimación" : "Calculada",
            isEstimatedXirr ? "warning" : "success",
            isEstimatedXirr ? 'partial' : 'ready',
            isEstimatedXirr
              ? "XIRR calculada con uno o más flujos convertidos usando tipos diarios de referencia BCE; no es el tipo de ejecución de Trading 212."
              : "XIRR calculada con flujos y valoración terminal comparables."
          );
          setText(xirrEl, (isEstimatedXirr ? "≈" : "") + sign + result.xirr.toFixed(2) + "%");
          const terminalLabel = result.terminalSnapshotAt
            ? formatMadridTimestamp(result.terminalSnapshotAt)
            : "—";
          const terminalSource = result.terminalValuationUsed
            ? "valoración actual sincronizada"
            : "último snapshot histórico";
          setText(xirrDetailEl, "Anualizada · " + result.externalFlowCount + " movimiento(s) DEPOSIT/WITHDRAW + " +
            Number(result.internalAccountTransferCount || 0) + " transferencia(s) interna(s) de Invest · " +
            terminalSource + " " + terminalLabel +
            (isEstimatedXirr ? " · " + Number(result.estimatedFxFlowCount || 0) + " flujo(s) con tipo diario BCE estimado." : "."));
        } else {
          const xirrNotComputable = result.xirrStatus === "not_computable";
          const xirrNotComparable = result.xirrStatus === "not_comparable" || xirrNotComputable;
          setStatus(
            xirrStatusEl,
            xirrNotComputable ? "No calculable" : (xirrNotComparable ? "No comparable" : "Pendiente"),
            "warning",
            xirrNotComparable ? 'not_comparable' : 'partial',
            performanceAttributionIssueMessage(result.xirrReason || result.flowIssues?.[0] || "xirr_calculator_not_supplied")
          );
          setText(xirrEl, "—");
          const xirrReason = result.xirrReason || result.flowIssues?.[0] || "xirr_calculator_not_supplied";
          const xirrPrimaryDetail = performanceAttributionIssueMessage(xirrReason);
          const flowDetails = performanceAttributionFlowIssueDetails(result);
          const xirrDiagnostics = result.xirrDiagnostics || {};
          const mathDetails = [];
          if (Number.isFinite(xirrDiagnostics.flowCount)) {
            mathDetails.push(xirrDiagnostics.flowCount + " flujo(s) no nulo(s)");
          }
          if (Number.isFinite(xirrDiagnostics.signChanges)) {
            mathDetails.push(xirrDiagnostics.signChanges + " cambio(s) de signo");
          }
          if (Number.isFinite(xirrDiagnostics.candidateRootCount)) {
            mathDetails.push(xirrDiagnostics.candidateRootCount + " raíz/raíces detectada(s)");
          }
          // Keep the exact mathematical cause and its counters visible alongside
          // contextual information such as internal Invest transfers.
          setText(xirrDetailEl, xirrNotComputable
            ? [xirrPrimaryDetail, mathDetails.length ? "Diagnóstico: " + mathDetails.join(" · ") : "", flowDetails].filter(Boolean).join(" · ")
            : (flowDetails || xirrPrimaryDetail));
        }

        const dietz = result.modifiedDietz || {};
        if (dietz.ok === true && Number.isFinite(dietz.overallReturnPct)) {
          const dietzComplete = dietz.status === "complete";
          const estimatedDietz = Number(dietz.estimatedFxFlowCount || 0) > 0;
          const sign = dietz.overallReturnPct >= 0 ? "+" : "";
          const dietzLabel = dietzComplete ? "Completa" : (estimatedDietz ? "Estimación" : "Cobertura parcial");
          const dietzValuePrefix = estimatedDietz ? "≈" : "";
          const dietzSummary = dietzComplete
            ? "Modified Dietz calculado con cobertura completa e intervalos válidos."
            : (estimatedDietz
              ? "Modified Dietz usa flujos convertidos con tipos diarios de referencia BCE; el porcentaje es estimado."
              : "Resultado calculado solo para el tramo histórico realmente cubierto; no representa todo el periodo seleccionado.");
          setStatus(dietzStatusEl, dietzLabel, dietzComplete ? "success" : "warning", dietzComplete ? 'ready' : 'partial', dietzSummary);
          setText(dietzEl, dietzValuePrefix + sign + dietz.overallReturnPct.toFixed(2) + "%");
          const coverageRange = dietz.coverageStartAt && dietz.coverageEndAt
            ? "Cobertura real " + formatMadridTimestamp(dietz.coverageStartAt) + " — " + formatMadridTimestamp(dietz.coverageEndAt)
            : activeEvolutionPeriod;
          const openingNote = dietz.reason === "snapshot_period_coverage_incomplete"
            ? " · faltan capturas al inicio del periodo solicitado"
            : "";
          const fxNote = estimatedDietz
            ? " · " + Number(dietz.estimatedFxFlowCount || 0) + " flujo(s) con FX de referencia BCE"
            : "";
          setText(
            dietzDetailEl,
            dietz.intervalCount + " intervalo(s) · " + currency + " · " + coverageRange +
              (result.modifiedDietzUsesTerminalValuation ? " · incluye valoración actual" : "") +
              openingNote + fxNote + "."
          );
        } else {
          setStatus(dietzStatusEl, dietz.ok ? "Parcial" : "No comparable", "warning", dietz.ok ? 'partial' : 'not_comparable', "Modified Dietz no dispone de cobertura comparable suficiente para todo el periodo.");
          setText(dietzEl, "—");
          const failedInterval = Array.isArray(dietz.intervals)
            ? dietz.intervals.find((interval) => !interval.ok)
            : null;
          const dietzReason = failedInterval?.reason || dietz.reason || "insufficient_snapshots";
          const flowDetails = dietzReason === "incomplete_external_flow_history"
            ? performanceAttributionFlowIssueDetails({
                ...result,
                ...(result.modifiedDietzFlowDiagnostics || {}),
                flowIssues: result.modifiedDietzFlowIssues || result.flowIssues
              })
            : "";
          const localPeriodSnapshots = filterSnapshotsByPeriod(
            dailySnapshotsList,
            activeEvolutionPeriod,
            currency
          );
          const snapshotSourceDetails = dietzReason === "insufficient_snapshots"
            ? `Neon: ${snapshots.length} captura(s) en ${activeEvolutionPeriod}; Local: ${localPeriodSnapshots.length}. Modified Dietz solo utiliza capturas históricas de Neon, no la caché local del navegador.`
            : dietzReason === "incomplete_snapshot_history"
              ? "La consulta de Neon no ha confirmado que se haya descargado todo el histórico del periodo. Las capturas locales de la gráfica no completan esa validación."
              : dietzReason === "snapshot_period_coverage_incomplete"
                ? `Primera captura Neon: ${dietz.firstSnapshotAt ? formatMadridTimestamp(dietz.firstSnapshotAt) : "—"}; inicio solicitado: ${dietz.requestedWindowStartAt ? formatMadridTimestamp(dietz.requestedWindowStartAt) : "—"}. No hay cobertura suficiente para ${activeEvolutionPeriod}.`
                : "";
          setText(
            dietzDetailEl,
            flowDetails || snapshotSourceDetails || performanceAttributionIssueMessage(dietzReason)
          );
        }

        const componentIssues = [];
        if (Array.isArray(result.componentHistoryIssues)) {
          result.componentHistoryIssues.forEach((issue) => componentIssues.push(performanceAttributionIssueMessage(issue)));
        }
        if (result.componentAttributionIncompleteEntryCount > 0) {
          componentIssues.push(result.componentAttributionIncompleteEntryCount + " evento(s) con campos de atribución no disponibles o sin conciliar");
        }
        if (result.duplicateComponentSourceRecordCount > 0) {
          componentIssues.push(result.duplicateComponentSourceRecordCount + " registro(s) con identidad de origen repetida");
        }
        if (result.internalAccountTransferCount > 0) {
          componentIssues.push(result.internalAccountTransferCount + " transferencia(s) entre cuentas de Trading 212 incluidas en flujos de la cuenta Invest");
        }
        if (result.ambiguousTransactionCount > 0) {
          componentIssues.push(result.ambiguousTransactionCount + " movimiento(s) con tipo no reconocido y efecto pendiente de clasificar");
        }
        if (result.unreliableComponentSourceIdCount > 0) {
          componentIssues.push(result.unreliableComponentSourceIdCount + " evento(s) sin ID original fiable");
        }
        if (result.nonTradeFillCount > 0) {
          componentIssues.push(result.nonTradeFillCount + " evento(s) corporativo(s) separados de las compraventas");
        }
        if (result.unclassifiedFillCount > 0) {
          componentIssues.push(result.unclassifiedFillCount + " fill(s) sin tipo reconocido");
        }
        const distributionSummary = result.ledger?.summary || {};
        if (distributionSummary.nonIncomeDistributions > 0) {
          componentIssues.push(distributionSummary.nonIncomeDistributions + " devolución(es) de capital mostradas aparte de los dividendos");
        }
        if (distributionSummary.taxAdjustmentDistributions > 0) {
          componentIssues.push(distributionSummary.taxAdjustmentDistributions + " ajuste(s) fiscales separado(s) de los ingresos");
        }
        if (distributionSummary.unclassifiedDistributions > 0) {
          componentIssues.push(distributionSummary.unclassifiedDistributions + " distribución(es) sin clasificar");
        }
        if (result.unreconciledFeeCount > 0) {
          componentIssues.push(result.unreconciledFeeCount + " registro(s) FEE sin atribución verificada");
        }
        if (componentIssues.length) {
          setText(detailEl, "Atribución por componentes parcial: " + componentIssues.join(" · ") +
            ". Los porcentajes de XIRR y Modified Dietz no suman estos conceptos por separado.");
        } else {
          setText(detailEl, "Componentes cargados sin incidencias de identidad o campos. La inclusión de dividendos, intereses y comisiones en el P&L oficial sigue sujeta a conciliación anti-duplicidad.");
        }
      } catch (error) {
        if (sequence !== performanceAttributionRenderSequence) return;
        performanceAttributionModulePromise = null;
        setStatus(statusEl, "No disponible", "warning", 'error', "No se pudo cargar el módulo de atribución financiera.");
        setStatus(xirrStatusEl, "No disponible", "neutral", 'error', "No se pudo cargar el módulo de atribución financiera.");
        setText(xirrEl, "—");
        setText(xirrDetailEl, "No se pudo cargar el módulo de atribución financiera.");
        setStatus(dietzStatusEl, "No disponible", "neutral", 'error', "No se pudo calcular Modified Dietz con esta carga.");
        setText(dietzEl, "—");
        setText(dietzDetailEl, "No se pudo calcular Modified Dietz con esta carga.");
        setText(detailEl, "Se conservan los indicadores anteriores; no se han modificado snapshots ni datos de cuenta.");
      }
    }


    function transactionAuditAmount(value, currency) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
      return new Intl.NumberFormat("es-ES", { maximumFractionDigits: 6 }).format(Number(value)) +
        (currency ? " " + currency : "");
    }

    function transactionAuditDate(value) {
      if (typeof value !== "string" || !value.trim()) return "—";
      const timestamp = Date.parse(value);
      return Number.isFinite(timestamp)
        ? new Date(timestamp).toLocaleString("es-ES", { timeZone: "UTC" }) + " UTC"
        : value;
    }

    function renderTransactionAuditTable(rows, group) {
      const records = Array.isArray(rows) ? rows : [];
      if (!records.length) return '<p class="text-[11px] text-slate-500 p-2">No hay registros de esta categoría en la respuesta recibida.</p>';
      const reasonLabel = (reason) => ({
        invalid_amount: "Importe ausente o inválido",
        missing_currency: "Divisa ausente o inválida",
        missing_account_currency: "Divisa base desconocida",
        missing_historical_fx: "Sin conversión histórica verificable"
      }[reason] || "Sin detalle adicional");
      const noteFor = (row) => {
        if (group === "fees-matched") return "Impuesto " + (row.feeReconciliation?.taxName || "de ejecución") + " vinculado a fill " + (row.feeReconciliation?.fillId || "verificado");
         if (group === "fees-fx") return "Coste FX conciliado con conversión " + (row.feeReconciliation?.pairId || "verificada");
         if (group === "fees") return "Tipo FEE genérico; naturaleza pendiente de atribución";
        if (group === "transfers") {
          if (row.originalAmount === null) return "Importe no disponible";
          return row.originalAmount > 0 ? "Entrada en Invest; contraparte no publicada" :
            row.originalAmount < 0 ? "Salida de Invest; contraparte no publicada" : "Importe cero";
        }
        if (group === "cash") return reasonLabel(row.unresolvedReason);
        if (group === "fx-paired") {
          const pair = row.currencyConversion || {};
          const rate = Number.isFinite(Number(pair.conversionRate))
            ? " · tipo implícito " + Number(pair.conversionRate).toFixed(6) + " " + pair.baseCurrency + "/" + pair.foreignCurrency
            : "";
          return "Pareja " + (pair.pairedLegType || "DEPOSIT/WITHDRAW") + " " +
            transactionAuditAmount(pair.pairedLegAmount, pair.pairedLegCurrency) + rate;
        }
        return "Tipo no incluido en el contrato conocido";
      };
      const body = records.map((row) => {
        const original = transactionAuditAmount(row.originalAmount, row.originalCurrency);
        const accountValue = row.verifiedConversion
          ? transactionAuditAmount(row.convertedAmount, row.mappedBaseCurrency)
          : "—";
        return '<tr class="border-t border-term-border/70">' +
          '<td class="px-2 py-1.5 whitespace-nowrap text-slate-300">' + escapeHtml(transactionAuditDate(row.dateTime)) + '</td>' +
          '<td class="px-2 py-1.5 whitespace-nowrap text-amber-300">' + escapeHtml(row.type || "—") + '</td>' +
          '<td class="px-2 py-1.5 whitespace-nowrap text-slate-200">' + escapeHtml(original) + '</td>' +
          '<td class="px-2 py-1.5 whitespace-nowrap text-slate-200">' + escapeHtml(accountValue) + '</td>' +
          '<td class="px-2 py-1.5 text-slate-400">' + escapeHtml(row.id || "Sin referencia") + '</td>' +
          '<td class="px-2 py-1.5 text-slate-400">' + escapeHtml(noteFor(row)) + '</td>' +
          '</tr>';
      }).join("");
      return '<div class="max-h-72 overflow-y-auto overflow-x-auto rounded-lg border border-term-border/70">' +
        '<table class="w-full text-[10px] font-mono text-left">' +
        '<thead class="sticky top-0 bg-term-card text-slate-400"><tr>' +
        '<th class="px-2 py-1.5">Fecha (UTC)</th><th class="px-2 py-1.5">Tipo</th>' +
        '<th class="px-2 py-1.5">Importe original</th><th class="px-2 py-1.5">Importe cuenta verificado</th>' +
        '<th class="px-2 py-1.5">Referencia</th><th class="px-2 py-1.5">Lectura</th>' +
        '</tr></thead><tbody>' + body + '</tbody></table></div>';
    }

    async function renderTransactionAuditPanel(accountCurrency, transactions, orders = [], performanceLedger = null) {
      const panel = document.getElementById("perf-transaction-audit");
      if (!panel) return;
      const statusEl = document.getElementById("perf-transaction-audit-status");
      const summaryEl = document.getElementById("perf-transaction-audit-summary");
      const contentEl = document.getElementById("perf-transaction-audit-content");
      // Setter local: renderPerformanceAttributionPanel tiene su propio helper
      // privado y no puede compartirse con este panel de inspección.
      const setText = (element, value) => { if (element) element.textContent = value; };
      const rows = Array.isArray(transactions) ? transactions : [];
      const sectionComplete = t212ActivityState.doneSections?.transactions === true;
      const configured = serverIntegrationStatus.trading212?.configured === true;
      const loading = t212ActivityState.loadingInProgress === true;
      const updateAt = Number(t212ActivityState.updatedAt || 0);
      const firstIdentity = rows.length
        ? String(rows[0]?.id || rows[0]?.reference || rows[0]?.dateTime || "")
        : "";
      const lastIdentity = rows.length
        ? String(rows[rows.length - 1]?.id || rows[rows.length - 1]?.reference || rows[rows.length - 1]?.dateTime || "")
        : "";
      const renderKey = [
        accountCurrency || "—", rows.length, firstIdentity, lastIdentity, updateAt,
        Array.isArray(orders) ? orders.length : 0,
        sectionComplete ? "done" : "partial", loading ? "loading" : "idle"
      ].join("|");

      if (!rows.length && !sectionComplete) {
        if (statusEl) setText(statusEl, loading
          ? "Trading 212 está recuperando el historial. Todavía no hay registros de transacciones disponibles para inspeccionar."
          : (configured
            ? "No hay registros de transacciones en memoria; abre el historial para iniciar o reanudar la descarga."
            : "Trading 212 no está configurado; no hay historial consultado."));
        if (summaryEl) setText(summaryEl,
          "0 transacciones disponibles en este momento. No se mostrarán contadores estimados ni se alterarán los cálculos.");
        if (contentEl) contentEl.innerHTML = "";
        // No cachear el estado vacío: la siguiente actualización del historial
        // debe volver a evaluar el panel aunque conserve la misma fecha de sync.
        transactionAuditLastRenderKey = null;
        return;
      }
      if (renderKey === transactionAuditLastRenderKey) {
        if (statusEl && loading) setText(statusEl, "Actualizando el historial; se conserva la última lectura disponible.");
        return;
      }

      const sequence = ++transactionAuditRenderSequence;
      if (statusEl) setText(statusEl, "Preparando la inspección de solo lectura…");
      try {
        if (!transactionAuditModulePromise) transactionAuditModulePromise = import("./lib/transaction-audit.js");
        const module = await transactionAuditModulePromise;
        if (sequence !== transactionAuditRenderSequence) return;
        const audit = module.buildTransactionAudit(rows, accountCurrency, orders, performanceLedger);
        const summary = audit.summary;
        const estimatedFxRecords = (Array.isArray(rows) ? rows : []).filter((entry) =>
          entry?.fxEstimated === true || entry?.fxSource === "ecb_daily_reference_estimate"
        );
        if (statusEl) setText(statusEl, sectionComplete
          ? "Trading 212 ha confirmado el final del historial descargado."
          : "Cobertura parcial: los registros visibles todavía no representan necesariamente todo el historial.");
        if (summaryEl) setText(summaryEl,
          summary.unresolvedCashFlowCount + " DEPOSIT/WITHDRAW sin EUR verificable · " +
          summary.reconciledFeeRecordCount + " FEE conciliados · " +
          summary.currencyConversionPairCount + " conversiones de divisa conciliadas · " +
          summary.unreconciledFeeRecordCount + " FEE pendientes de atribución · " +
          summary.transferCount + " transferencias internas · " +
          summary.unknownRecordCount + " tipos no reconocidos · " +
          estimatedFxRecords.length + " conversión(es) con referencia diaria BCE estimada"
        );
        if (contentEl) {
          const group = (label, items, note, key) =>
            '<details class="rounded-lg border border-term-border/70 bg-term-bg p-2 space-y-2">' +
            '<summary class="cursor-pointer select-none flex items-center justify-between gap-2 text-[11px] font-bold text-slate-200">' +
            '<span>' + escapeHtml(label) + '</span><span class="text-amber-300">' + items.length + '</span></summary>' +
            '<p class="text-[10px] text-slate-500">' + escapeHtml(note) + '</p>' +
            renderTransactionAuditTable(items, key) + '</details>';
          contentEl.innerHTML = '<div class="grid grid-cols-1 md:grid-cols-2 gap-2">' +
            group("Cambio de divisa · conciliado", audit.records.currencyConversionRecords,
              "Dos apuntes DEPOSIT/WITHDRAW con misma fecha UTC, importes opuestos por divisa y una única pata en la moneda de cuenta. Se excluyen de aportaciones y retiradas externas.", "fx-paired") +
            group("FX de referencia BCE · estimadas", estimatedFxRecords,
              "Conversión aproximada con el tipo diario de referencia BCE del día de la operación (último día hábil anterior, máximo siete días). No es el tipo de ejecución de Trading 212 y queda identificada como estimación.", "fx-estimated") +
            group("DEPOSIT / WITHDRAW sin conversión EUR", audit.records.unresolvedCashFlows,
              "Se muestran los importes originales y el motivo de la falta de conversión. No se aplica un tipo de cambio actual ni se excluyen automáticamente del capital.", "cash") +
             group("FEE · pendientes de atribución", audit.records.feeRecords,
               "No hay una coincidencia única con taxes[] de una ejecución ni con una conversión FX por fecha UTC y divisa. No se asigna una naturaleza por aproximación.", "fees") +
             group("FEE · conciliadas con ejecuciones", audit.records.reconciledFillTaxFeeRecords,
               "Coincidencia única entre la transacción FEE y taxes[] de una ejecución por fecha UTC, importe y divisa. Se conserva el registro original sin volver a sumar el coste.", "fees-matched") +
             group("FEE · conciliadas con cambio de divisa", audit.records.reconciledFxFeeRecords,
               "Coincidencia única con una conversión de divisa de la misma fecha UTC y divisa. El coste se convierte al tipo implícito de esa operación.", "fees-fx") +
            group("TRANSFER · movimientos internos", audit.records.transfers,
              "El signo indica entrada o salida desde Invest. La API no devuelve la cuenta contraparte y estos registros no se emparejan automáticamente con CFD.", "transfers") +
            group("Otros tipos de transacción", audit.records.unknownRecords,
              "Se conservan como tipo desconocido; no se les asigna un significado contable por aproximación.", "unknown") +
            '</div>';
        }
        transactionAuditLastRenderKey = renderKey;
      } catch (error) {
        if (sequence !== transactionAuditRenderSequence) return;
        transactionAuditModulePromise = null;
        if (statusEl) setText(statusEl, "No se pudo cargar el módulo de inspección de movimientos.");
        if (summaryEl) setText(summaryEl, "La inspección no modifica los cálculos financieros.");
        if (contentEl) contentEl.innerHTML = "";
      }
    }

        async function renderPerformanceDashboard() {
      const acc = normalizeCurrencyCode(lastAccountCurrency || t212AccountState?.currency || '');
      const safeAcc = escapeHtml(acc || '—');
      const orders = Array.isArray(t212ActivityState.orders) ? t212ActivityState.orders : [];
      const dividends = Array.isArray(t212ActivityState.dividends) ? t212ActivityState.dividends : [];
      let transactions = Array.isArray(t212ActivityState.transactions) ? t212ActivityState.transactions : [];
      let historicalFxResult = null;
      if (t212ActivityState.doneSections?.transactions === true && transactions.length > 0) {
        historicalFxResult = await getHistoricalFxEnrichedTransactions(transactions, acc);
        if (Array.isArray(historicalFxResult.items)) transactions = historicalFxResult.items;
      }
      const classifyTransaction = (transaction) =>
        window.AetherTermPerformanceSummary?.classifyTransactionEvent(transaction?.type) || 'unclassified';
      let unreconciledFeeCount = transactions.filter((item) => classifyTransaction(item) === 'unreconciled_fee').length;
      let performanceLedger = null;
      try {
        const ledgerModule = await import("./lib/performance-ledger.js");
        performanceLedger = ledgerModule.buildPerformanceLedger({
          accountCurrency: acc, transactions, orders
        });
        const feeSummary = performanceLedger.summary || {};
        if (Number.isFinite(Number(feeSummary.unreconciledFeeCount))) {
          unreconciledFeeCount = Number(feeSummary.unreconciledFeeCount);
        }
      } catch (error) {
        // Keep the conservative unclassified count if the reconciliation module cannot load.
      }
      const unclassifiedTransactionCount = transactions.filter((item) => classifyTransaction(item) === 'unclassified').length;
      const currencyConversionIds = new Set((performanceLedger?.entries || [])
        .filter((entry) => entry.kind === "currency_conversion")
        .map((entry) => entry.sourceId));
      void renderTransactionAuditPanel(acc, transactions, orders, performanceLedger);

      // 1. Flujos de efectivo de la cuenta Invest: depósitos/retiradas externas y transferencias internas firmadas.
      const investCashFlows = buildInvestAccountCashFlows(transactions, acc, currencyConversionIds);
      const {
        depositsSum,
        withdrawalsSum,
        txMatchedCount,
        transferMatchedCount,
        transfersInSum,
        transfersOutSum,
        unconvertedTxCount,
        undatedExternalTxCount,
        unreliableExternalTxCount,
        duplicateExternalTxCount,
        unconvertedTransferCount,
        undatedTransferCount,
        unreliableTransferCount,
        duplicateTransferCount,
        currencyConversionCount,
        estimatedFxFlowCount,
        netInvestCapital,
        cashFlowCount,
        cashFlowSeries
      } = investCashFlows;

      // 2. Dividendos cobrados (bruto/retención/neto y conversión sin perder extranjeros)
      let totalDivBase = 0;
      let incomeDividendCount = 0;
      let convertedIncomeDividendCount = 0;
      let unconvertedDivCount = 0;
      let returnOfCapitalCount = 0;
      let taxAdjustmentDistributionCount = 0;
      let unclassifiedDistributionCount = 0;
      let duplicateDividendCount = 0;
      const foreignDivByCcy = new Map();
      const byTickerMap = new Map();
      const seenDivIds = new Set();
      const dedupedDividends = [];

      for (const d of dividends) {
        const dividendIdentity = [d.id, d.reference].find((value) => value !== null && value !== undefined && String(value).trim() !== '');
        const dedupId = dividendIdentity === undefined ? null : String(dividendIdentity).trim();
        if (dedupId && seenDivIds.has(dedupId)) {
          duplicateDividendCount += 1;
          continue;
        }
        if (dedupId) seenDivIds.add(dedupId);
        dedupedDividends.push(d);

        const distributionClass = window.AetherTermPerformanceSummary?.classifyDividendEvent(d.type) || 'unclassified';
        if (distributionClass === 'return_of_capital') {
          returnOfCapitalCount += 1;
          continue;
        }
        if (distributionClass === 'tax_adjustment') {
          taxAdjustmentDistributionCount += 1;
          continue;
        }
        if (distributionClass !== 'income') {
          unclassifiedDistributionCount += 1;
          continue;
        }
        incomeDividendCount += 1;

        const ccy = normalizeCurrencyCode(d.currency || '') || '—';
        const rawNetAmt = d.netAmount ?? d.amount;
        const netAmt = rawNetAmt === null || rawNetAmt === undefined || rawNetAmt === ''
          ? NaN
          : Number(rawNetAmt);
        const amtBase = convertDividendAmountToAccountCurrency(d, acc, 'NET');

        const k = d.short || d.ticker || 'OTRO';
        if (amtBase !== null && Number.isFinite(amtBase)) {
          convertedIncomeDividendCount += 1;
          totalDivBase += amtBase;
          byTickerMap.set(k, (byTickerMap.get(k) || 0) + amtBase);
        } else if (!Number.isFinite(netAmt) || netAmt !== 0) {
          unconvertedDivCount += 1;
          if (Number.isFinite(netAmt)) {
            foreignDivByCcy.set(ccy, (foreignDivByCcy.get(ccy) || 0) + netAmt);
          }
        }
      }

      renderIntegrityIndicator(acc, {
        unconvertedTxCount,
        undatedExternalTxCount,
        unreliableExternalTxCount,
        duplicateExternalTxCount,
        unconvertedDivCount,
        returnOfCapitalCount,
        duplicateDividendCount,
        unclassifiedDistributionCount,
        unclassifiedTransactionCount,
        unconvertedTransferCount,
        undatedTransferCount,
        unreliableTransferCount,
        duplicateTransferCount,
        transferMatchedCount,
        unreconciledFeeCount
      });

      const historyUpdatedAtMs = Number(t212ActivityState.updatedAt || 0);
      const historyUpdatedAtDate = new Date(historyUpdatedAtMs);
      const historyUpdatedAtIso = historyUpdatedAtMs > 0 && Number.isFinite(historyUpdatedAtDate.getTime())
        ? historyUpdatedAtDate.toISOString()
        : null;
      const historyIsStale = Boolean(historyUpdatedAtIso) &&
        Date.now() - historyUpdatedAtMs > T212_HISTORY_CACHE_TTL_MS;
      const renderHistorySectionCoverage = (elementId, sectionName, records, issueCount = 0) => {
        const rows = Array.isArray(records) ? records : [];
        const sectionComplete = t212ActivityState.doneSections?.[sectionName] === true;
        const hasPreviousData = sectionComplete || rows.length > 0;
        const configured = serverIntegrationStatus.trading212?.configured === true;
        let sectionState = 'not_requested';
        if (t212ActivityState.loadingInProgress) {
          sectionState = 'loading';
        } else if (!hasPreviousData) {
          sectionState = configured ? 'not_requested' : 'not_configured';
        } else if (!sectionComplete) {
          sectionState = 'partial';
        } else if (issueCount > 0) {
          sectionState = 'needs_reconciliation';
        } else if (rows.length === 0) {
          sectionState = 'empty';
        } else if (historyIsStale) {
          sectionState = 'stale';
        } else {
          sectionState = 'ready';
        }

        const sectionLabel = sectionName === 'dividends' ? 'Dividendos' : 'Órdenes';
        let sectionSummary = '';
        if (sectionState === 'loading') {
          sectionSummary = 'Consultando el historial de ' + sectionLabel.toLowerCase() + ' de Trading 212.';
        } else if (sectionState === 'not_configured') {
          sectionSummary = 'Trading 212 no está configurado; no se ha consultado este historial.';
        } else if (sectionState === 'not_requested') {
          sectionSummary = 'El historial de ' + sectionLabel.toLowerCase() + ' todavía no se ha consultado.';
        } else if (sectionState === 'partial') {
          sectionSummary = rows.length + ' registro(s) recibidos; Trading 212 todavía no ha confirmado el final de esta sección.';
        } else if (sectionState === 'needs_reconciliation') {
          sectionSummary = issueCount + ' incidencia(s) requieren conciliación antes de considerar completos los importes o la clasificación.';
        } else if (sectionState === 'empty') {
          sectionSummary = 'Trading 212 ha confirmado que no hay registros en esta sección del historial disponible.';
        } else if (sectionState === 'stale') {
          sectionSummary = 'Se conserva la última lectura completa de ' + sectionLabel.toLowerCase() + ', pero supera los 30 minutos.';
        } else {
          sectionSummary = 'Historial de ' + sectionLabel.toLowerCase() + ' completo: ' + rows.length + ' registro(s) recibidos.';
        }

        return renderDashboardDataStatus(elementId, {
          state: sectionState,
          source: 'Trading 212',
          updatedAt: historyUpdatedAtIso,
          recordCount: hasPreviousData ? rows.length : null,
          recordNoun: sectionName === 'dividends' ? 'dividendo' : 'orden',
          recordNounPlural: sectionName === 'dividends' ? 'dividendos' : 'órdenes',
          currency: /^[A-Z]{3}$/.test(acc) ? acc : null,
          requestedPeriod: 'Historial disponible',
          hasPreviousData,
          isStale: sectionState === 'stale',
          retryable: sectionState === 'partial' ? true : null,
          reasonCodes: [
            ...(!sectionComplete && hasPreviousData ? ['incomplete_history_section'] : []),
            ...(issueCount > 0 ? ['history_needs_reconciliation'] : [])
          ],
          summary: sectionSummary
        });
      };

      renderHistorySectionCoverage(
        'dividend-coverage-status',
        'dividends',
        dividends,
        unconvertedDivCount + unclassifiedDistributionCount + duplicateDividendCount
      );
      renderHistorySectionCoverage('orders-coverage-status', 'orders', orders);

      // Capital contributed to this Invest account includes cash entering/leaving
      // it from other Trading 212 accounts, kept separately from bank deposits.
      const netDeposits = netInvestCapital;
      const isHistoryIncomplete = isTransactionHistoryIncomplete(t212ActivityState, {
        unconvertedTxCount,
        undatedExternalTxCount,
        unclassifiedTransactionCount,
        unreliableExternalTxCount,
        duplicateExternalTxCount,
        unconvertedTransferCount,
        undatedTransferCount,
        unreliableTransferCount,
        duplicateTransferCount
      });
      const freshAccountValuation = getFreshCompleteAccountValuation(
        t212AccountState,
        lastT212SummaryAt,
        acc
      );
      const currentTotal = freshAccountValuation?.total ?? NaN;
      const currentSummaryTimestamp = freshAccountValuation?.capturedAtMs ?? NaN;
      const hasFreshAccountValue = freshAccountValuation !== null;
      const depEl = document.getElementById('perf-net-deposits');
      const depDetEl = document.getElementById('perf-deposits-detail');
      const realRetEl = document.getElementById('perf-real-return');
      const realRetPctEl = document.getElementById('perf-real-return-pct');

      const depBadgeEl = document.getElementById('perf-net-deposits-badge');
      const retBadgeEl = document.getElementById('perf-real-return-badge');
      const allHistorySectionsDownloaded = Boolean(
        t212ActivityState.doneSections?.transactions &&
        t212ActivityState.doneSections?.dividends &&
        t212ActivityState.doneSections?.orders
      );
      const transactionIntegrityReasons = [];
      if (unconvertedTxCount > 0) transactionIntegrityReasons.push(`${unconvertedTxCount} movimiento(s) DEPOSIT/WITHDRAW sin importe válido o conversión histórica a ${safeAcc}`);
      if (undatedExternalTxCount > 0) transactionIntegrityReasons.push(`${undatedExternalTxCount} flujo(s) DEPOSIT/WITHDRAW sin fecha válida`);
      if (unconvertedTransferCount > 0) transactionIntegrityReasons.push(`${unconvertedTransferCount} transferencia(s) interna(s) sin conversión histórica verificable a ${safeAcc}`);
      if (undatedTransferCount > 0) transactionIntegrityReasons.push(`${undatedTransferCount} transferencia(s) interna(s) sin fecha válida`);
      if (unreliableTransferCount > 0) transactionIntegrityReasons.push(`${unreliableTransferCount} transferencia(s) interna(s) sin ID original fiable`);
      if (duplicateTransferCount > 0) transactionIntegrityReasons.push(`${duplicateTransferCount} transferencia(s) interna(s) duplicada(s) por ID`);
      if (unclassifiedTransactionCount > 0) transactionIntegrityReasons.push(`${unclassifiedTransactionCount} movimiento(s) con tipo no reconocido`);
      if (unreliableExternalTxCount > 0) transactionIntegrityReasons.push(`${unreliableExternalTxCount} flujo(s) DEPOSIT/WITHDRAW sin ID original fiable`);
      if (duplicateExternalTxCount > 0) transactionIntegrityReasons.push(`${duplicateExternalTxCount} flujo(s) DEPOSIT/WITHDRAW con ID duplicado`);
      const transactionIntegrityDetail = allHistorySectionsDownloaded
        ? `Descarga completa; conciliación pendiente: ${transactionIntegrityReasons.join(' · ') || 'faltan datos financieros verificables'}.`
        : `Historial incompleto: ${transactionIntegrityReasons.join(' · ') || 'faltan secciones por descargar'}.`;
      const transactionBadgeLabel = allHistorySectionsDownloaded ? 'Conciliación' : 'Parcial';

      if (depBadgeEl) {
        depBadgeEl.textContent = isHistoryIncomplete ? transactionBadgeLabel : (cashFlowCount > 0 ? 'Completo' : 'Sin datos');
      }
      if (retBadgeEl) {
        retBadgeEl.textContent = isHistoryIncomplete ? transactionBadgeLabel : (cashFlowCount > 0 && hasFreshAccountValue ? 'Calculado' : 'Pendiente');
      }
      if (depEl && depDetEl && realRetEl && realRetPctEl) {
        if (isHistoryIncomplete) {
          depEl.textContent = '—';
          depEl.className = 'text-base font-extrabold text-slate-400 mt-1';
          depDetEl.textContent = transactionIntegrityDetail;
          realRetEl.textContent = '—';
          realRetEl.className = 'text-base font-extrabold text-slate-400 mt-1';
          realRetPctEl.textContent = transactionIntegrityDetail;
        } else if (cashFlowCount > 0) {
          depEl.textContent = `${netDeposits.toFixed(2)} ${safeAcc}`;
          depEl.className = 'text-base font-extrabold text-white mt-1';
          depDetEl.textContent = `Entradas DEPOSIT ${depositsSum.toFixed(2)} · Salidas WITHDRAW ${withdrawalsSum.toFixed(2)} · ${transferMatchedCount} transferencia(s) interna(s) +${transfersInSum.toFixed(2)}/-${transfersOutSum.toFixed(2)} ${safeAcc} · ${currencyConversionCount} apuntes de conversión interna excluidos`;
          if (hasFreshAccountValue) {
            const diff = currentTotal - netDeposits;
            const dSign = diff >= 0 ? '+' : '';
            realRetEl.textContent = `${dSign}${diff.toFixed(2)} ${safeAcc}`;
            realRetEl.className = diff >= 0 ? 'text-base font-extrabold text-emerald-400 mt-1' : 'text-base font-extrabold text-rose-400 mt-1';
            if (currentTotal > 0) {
              const xirrPct = computeMoneyWeightedXirr(
                cashFlowSeries,
                currentTotal,
                new Date(currentSummaryTimestamp)
              );
              if (xirrPct !== null && Number.isFinite(xirrPct)) {
                const xSign = xirrPct >= 0 ? '+' : '';
                realRetPctEl.textContent = `TIR/XIRR ${xSign}${xirrPct.toFixed(2)}% anualizada`;
              } else {
                realRetPctEl.textContent = 'XIRR no computable con los flujos o la valoración terminal disponibles.';
              }
            } else {
              realRetPctEl.textContent = 'XIRR no computable con un valor final de cartera igual a cero.';
            }
          } else {
            realRetEl.textContent = '—';
            realRetEl.className = 'text-base font-extrabold text-slate-400 mt-1';
            realRetPctEl.textContent = 'Rentabilidad pendiente: falta una valoración T212 completa y sincronizada en los últimos 5 minutos.';
          }
        } else {
          depEl.textContent = '—';
          depEl.className = 'text-base font-extrabold text-slate-400 mt-1';
          depDetEl.textContent = 'Sin depósitos, retiradas ni transferencias en el historial';
          realRetEl.textContent = '—';
          realRetEl.className = 'text-base font-extrabold text-slate-400 mt-1';
          realRetPctEl.textContent = 'Valor actual vs aportado';
        }
      }

      const cashInterestSummary = window.AetherTermPerformanceSummary?.summarizeInterestIncome(transactions, acc);
      const cashInterestTotalEl = document.getElementById('perf-cash-interest-total');
      const cashInterestDetailEl = document.getElementById('perf-cash-interest-detail');
      const transactionsHistoryComplete = t212ActivityState.doneSections?.transactions === true;
      if (cashInterestTotalEl && cashInterestDetailEl) {
        if (cashInterestSummary?.baseTotal !== null && cashInterestSummary?.baseTotal !== undefined) {
          const interestSign = cashInterestSummary.baseTotal >= 0 ? '+' : '';
          const interestValueLabel = `${interestSign}${cashInterestSummary.baseTotal.toFixed(2)} ${safeAcc}`;
          cashInterestTotalEl.textContent = cashInterestSummary?.estimatedCount > 0
            ? 'Estimado · ' + interestValueLabel
            : (transactionsHistoryComplete ? interestValueLabel : 'Parcial · ' + interestValueLabel);
        } else {
          cashInterestTotalEl.textContent = '—';
        }
        const foreignInterest = (cashInterestSummary?.foreignByCurrency || [])
          .map((item) => `${item.amount >= 0 ? '+' : ''}${item.amount.toFixed(2)} ${item.currency}`)
          .join(' · ');
        const detailParts = [];
        if (cashInterestSummary?.cashCount) detailParts.push(`${cashInterestSummary.cashCount} abono(s) de interés sobre efectivo`);
        if (cashInterestSummary?.lendingCount) detailParts.push(`${cashInterestSummary.lendingCount} abono(s) de préstamo de acciones`);
        const interestRecordCount = Number(cashInterestSummary?.cashCount || 0) + Number(cashInterestSummary?.lendingCount || 0);
        if (cashInterestSummary?.baseCount) detailParts.push(`${cashInterestSummary.baseCount}/${interestRecordCount} abono(s) comparables en ${safeAcc}`);
        if (cashInterestSummary?.estimatedCount) detailParts.push(`${cashInterestSummary.estimatedCount} de ellos con tipo diario de referencia BCE (estimación; no es el tipo ejecutado por Trading 212)`);
        if (cashInterestSummary?.unconvertedCount) detailParts.push(`${cashInterestSummary.unconvertedCount} abono(s) sin convertir`);
        const unavailableFxCurrencies = Array.from(new Set([
          ...(historicalFxResult?.unavailableCurrencies || []).map((item) => String(item).split(":")[0].trim()),
          ...(historicalFxResult?.unresolvedByCurrency || []).map((item) => normalizeCurrencyCode(item?.currency || ""))
        ])).filter(Boolean);
        if (unavailableFxCurrencies.length) detailParts.push('Sin observaciones BCE válidas para ' + unavailableFxCurrencies.join(', '));
        if (historicalFxResult?.error) detailParts.push('FX histórico no disponible: ' + historicalFxResult.error);
        if (foreignInterest) detailParts.push(`${foreignInterest} sin convertir`);
        if (cashInterestSummary?.missingCount) detailParts.push(`${cashInterestSummary.missingCount} sin importe/divisa válida`);
        if (cashInterestSummary?.duplicateCount) detailParts.push(`${cashInterestSummary.duplicateCount} duplicado(s) omitido(s) por ID de origen`);
        if (cashInterestSummary?.unreliableIdentityCount) detailParts.push(`${cashInterestSummary.unreliableIdentityCount} sin ID original fiable`);
        if (!transactionsHistoryComplete && detailParts.length) {
          detailParts.push('historial de transacciones parcial; el importe es un subtotal');
        }
        cashInterestDetailEl.textContent = detailParts.join(' · ') || (
          t212ActivityState.doneSections?.transactions === true
            ? 'No hay abonos de interés sobre efectivo en el historial completo de transacciones.'
            : 'Todavía no hay abonos de interés confirmados; el historial de transacciones sigue incompleto.'
        );
      }

      const divTotEl = document.getElementById('perf-dividends-total');
      const divCntEl = document.getElementById('perf-dividends-count');
      const dividendsHistoryComplete = t212ActivityState.doneSections?.dividends === true;
      if (divTotEl) {
        if (convertedIncomeDividendCount > 0) {
          const knownDividendTotal = `${totalDivBase >= 0 ? '+' : ''}${totalDivBase.toFixed(2)} ${safeAcc}`;
          const knownTotalIsPartial = !dividendsHistoryComplete ||
            unconvertedDivCount > 0 ||
            unclassifiedDistributionCount > 0;
          divTotEl.textContent = knownTotalIsPartial ? 'Parcial · ' + knownDividendTotal : knownDividendTotal;
        } else if (dividendsHistoryComplete && unconvertedDivCount === 0 && unclassifiedDistributionCount === 0) {
          divTotEl.textContent = '0.00 ' + safeAcc;
        } else {
          divTotEl.textContent = '—';
        }
      }
      if (divCntEl) {
        const extraForeign = unconvertedDivCount > 0
          ? ` · +${unconvertedDivCount} sin convertir (${Array.from(foreignDivByCcy.entries()).map(([c, v]) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} ${c}`).join(', ')})`
          : '';
        const distributionCounts = [];
        if (incomeDividendCount > 0) distributionCounts.push(`${incomeDividendCount} de ingreso`);
        if (returnOfCapitalCount > 0) distributionCounts.push(`${returnOfCapitalCount} devolución(es) de capital`);
        if (taxAdjustmentDistributionCount > 0) distributionCounts.push(`${taxAdjustmentDistributionCount} ajuste(s) fiscal(es)`);
        if (unclassifiedDistributionCount > 0) distributionCounts.push(`${unclassifiedDistributionCount} sin clasificar`);
        divCntEl.textContent = dedupedDividends.length
          ? `${dedupedDividends.length} distribuciones · ${distributionCounts.join(' · ')}${duplicateDividendCount ? ` · ${duplicateDividendCount} duplicado(s) omitido(s)` : ''}${extraForeign}` + (dividendsHistoryComplete ? '' : ' · historial parcial')
          : (dividendsHistoryComplete
            ? 'Sin distribuciones registradas'
            : 'Historial de distribuciones pendiente de completar; todavía no se confirma un cero.');
      }

      const divByTickerEl = document.getElementById('perf-dividends-by-ticker');
      if (divByTickerEl) {
        const sortedTickers = Array.from(byTickerMap.entries()).sort((a, b) => b[1] - a[1]);
        divByTickerEl.innerHTML = sortedTickers.length
          ? sortedTickers.map(([tk, val]) => `
              <div class="bg-term-bg p-2.5 rounded-lg border border-term-border flex items-center justify-between gap-2">
                <span class="font-bold text-white">${escapeHtml(tk)}</span>
                <span class="font-bold text-emerald-400">+${val.toFixed(2)} ${safeAcc}</span>
              </div>
            `).join('')
          : `<div class="col-span-full text-slate-400">${unconvertedDivCount > 0 ? 'Hay dividendos extranjeros pendientes de conversión a ' + safeAcc + '.' : !dividendsHistoryComplete ? 'Historial de dividendos pendiente de completar.' : 'Sin dividendos registrados en el historial reciente.'}</div>`;
      }

      const divListEl = document.getElementById('perf-dividends-list');
      if (divListEl) {
        divListEl.innerHTML = dedupedDividends.length
          ? dedupedDividends.slice(0, 40).map((d) => {
              const dt = d.paidOn ? new Date(d.paidOn).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
              const origCcy = normalizeCurrencyCode(d.currency || '') || '—';
              const rawOrigAmt = d.netAmount ?? d.amount;
              const origAmt = rawOrigAmt === null || rawOrigAmt === undefined || rawOrigAmt === ''
                ? NaN
                : Number(rawOrigAmt);
              const distributionClass = window.AetherTermPerformanceSummary?.classifyDividendEvent(d.type) || 'unclassified';
              const isIncomeDistribution = distributionClass === 'income';
              const distributionLabel = distributionClass === 'income'
                ? 'Ingreso'
                : (distributionClass === 'return_of_capital'
                  ? 'Devolución de capital'
                  : (distributionClass === 'tax_adjustment' ? 'Ajuste fiscal' : 'Sin clasificar'));
              const distributionTone = distributionClass === 'income'
                ? 'text-emerald-300'
                : (distributionClass === 'return_of_capital'
                  ? 'text-amber-300'
                  : (distributionClass === 'tax_adjustment' ? 'text-cyan-300' : 'text-slate-400'));
              // amount/currency are already in the account's primary currency.
              // Do not display amountInEuro as a second, potentially contradictory FX amount.
              const convStr = isIncomeDistribution && origCcy !== acc
                ? ' · No sumado al total'
                : '';
              const originalAmountLabel = Number.isFinite(origAmt)
                ? `${origAmt.toFixed(2)} ${escapeHtml(origCcy)}`
                : `Importe no disponible (${escapeHtml(origCcy)})`;
              const amountPrefix = isIncomeDistribution && Number.isFinite(origAmt) && origAmt > 0 ? '+' : '';
              const taxStr = d.withholding !== null && d.withholding !== undefined && Number(d.withholding) > 0 ? ` · Ret. ${Number(d.withholding).toFixed(2)} ${escapeHtml(origCcy)}` : '';
              return `<div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-term-bg border border-term-border/70">
                <div class="flex items-center gap-2 min-w-0 flex-wrap">
                  <span class="font-bold text-white">${escapeHtml(d.company || d.short || d.ticker)}</span>
                  <span class="text-amber-300 text-[11px]">${escapeHtml(d.short || d.ticker)}</span>
                  <span class="${distributionTone} text-[10px] font-semibold">${distributionLabel}</span>
                  <span class="text-slate-400">${escapeHtml(dt)}${escapeHtml(taxStr)}</span>
                </div>
                <span class="font-bold ${isIncomeDistribution ? 'text-emerald-400' : 'text-slate-300'} whitespace-nowrap">${amountPrefix}${originalAmountLabel}${escapeHtml(convStr)}</span>
              </div>`;
            }).join('')
          : `<div class="text-slate-400">${dividendsHistoryComplete ? 'No hay pagos de dividendos para mostrar.' : 'Historial de dividendos pendiente de completar.'}</div>`;
      }

      // 3. P&L realizado, P&L no realizado y Efecto divisa (separados)
      const performanceSummary = window.AetherTermPerformanceSummary;
      const apiRealized = performanceSummary?.readRealizedPnl(t212AccountState?.cash) ?? null;
      const apiUnrealized = t212AccountState?.cash?.ppl;
      const realPnlEl = document.getElementById('perf-realized-pnl');
      const ordCntEl = document.getElementById('perf-orders-count');
      const unrealEl = document.getElementById('perf-unrealized-pnl');
      const fxEffEl = document.getElementById('perf-fx-effect');
      const fxDetEl = document.getElementById('perf-fx-detail');

      if (realPnlEl) {
        if (apiRealized !== null) {
          const realizedSign = apiRealized >= 0 ? '+' : '';
          realPnlEl.textContent = `${realizedSign}${apiRealized.toFixed(2)} ${safeAcc}`;
          realPnlEl.className = apiRealized >= 0
            ? 'text-base font-extrabold text-emerald-400 mt-1'
            : 'text-base font-extrabold text-rose-400 mt-1';
        } else {
          realPnlEl.textContent = '—';
          realPnlEl.className = 'text-base font-extrabold text-slate-400 mt-1';
        }
      }

      const ordersComplete = Boolean(t212ActivityState.doneSections?.orders);
      if (ordCntEl) {
        const executionSummary = performanceSummary
          ? performanceSummary.summarizeExecutedOrders(orders, ordersComplete)
          : { label: 'Conteo de órdenes no disponible' };
        ordCntEl.textContent = executionSummary.label;
      }

      const realizedDetailEl = document.getElementById('perf-realized-detail');
      if (realizedDetailEl) {
        const fillAudit = performanceSummary?.summarizeRealizedFillPnl(
          orders,
          acc,
          ordersComplete,
          apiRealized
        );
        if (!fillAudit || fillAudit.value === null) {
          realizedDetailEl.textContent = fillAudit?.count
            ? `P&L por fills no comparable: ${fillAudit.missingCount} sin resultado y ${fillAudit.currencyMismatchCount} sin divisa de cuenta coincidente.`
            : 'Conciliación por fills pendiente de cargar.';
        } else {
          const fillSign = fillAudit.value >= 0 ? '+' : '';
          const fillValue = `${fillSign}${fillAudit.value.toFixed(2)} ${safeAcc}`;
          if (!fillAudit.complete) {
            const fillIssues = [];
            if (fillAudit.missingCount > 0) fillIssues.push(`${fillAudit.missingCount} operación(es) TRADE sin P&L informado`);
            if (fillAudit.currencyMismatchCount > 0) fillIssues.push(`${fillAudit.currencyMismatchCount} operación(es) TRADE en divisa distinta de ${safeAcc}`);
            if (fillAudit.unclassifiedFillCount > 0) fillIssues.push(`${fillAudit.unclassifiedFillCount} fill(s) sin tipo reconocido`);
            if (!ordersComplete) fillIssues.push("historial de órdenes aún incompleto");
            if (fillAudit.nonTradeCount > 0) fillIssues.push(`${fillAudit.nonTradeCount} evento(s) corporativo(s) excluido(s) de las compraventas`);
            const tradeProgress = fillAudit.tradeCount > 0
              ? `${fillAudit.validCount}/${fillAudit.tradeCount} operaciones TRADE con resultado en ${safeAcc}`
              : "sin operaciones TRADE con P&L comparable";
            realizedDetailEl.textContent = `P&L de compraventas: ${tradeProgress}: ${fillValue} · ${fillIssues.join(" · ") || "conciliación pendiente"}.`;
          } else if (fillAudit.reconciles) {
            realizedDetailEl.textContent = `P&L por fills: ${fillValue} · conciliado con el resumen T212.`;
          } else if (fillAudit.difference !== null) {
            const diffSign = fillAudit.difference >= 0 ? '+' : '';
            realizedDetailEl.textContent = `P&L por fills: ${fillValue} · diferencia ${diffSign}${fillAudit.difference.toFixed(2)} ${safeAcc} frente al resumen T212.`;
          } else {
            realizedDetailEl.textContent = `P&L por fills: ${fillValue} · sin resumen T212 comparable.`;
          }
        }
      }

      if (unrealEl) {
        if (apiUnrealized !== null && apiUnrealized !== undefined && Number.isFinite(Number(apiUnrealized))) {
          const uNum = Number(apiUnrealized);
          const uSign = uNum >= 0 ? '+' : '';
          unrealEl.textContent = `${uSign}${uNum.toFixed(2)} ${safeAcc}`;
          unrealEl.className = uNum >= 0 ? 'text-base font-extrabold text-emerald-400 mt-1' : 'text-base font-extrabold text-rose-400 mt-1';
        } else {
          unrealEl.textContent = '—';
        }
      }

      if (fxEffEl && fxDetEl) {
        let fxSum = 0;
        let fxCount = 0;
        for (const p of lastDedupedPositions) {
          if (p.fxPpl !== undefined && p.fxPpl !== null && Number.isFinite(Number(p.fxPpl))) {
            fxSum += Number(p.fxPpl);
            fxCount += 1;
          }
        }
        if (fxCount > 0) {
          const fSign = fxSum >= 0 ? '+' : '';
          fxEffEl.textContent = `${fSign}${fxSum.toFixed(2)} ${safeAcc}`;
          fxEffEl.className = fxSum >= 0 ? 'text-base font-extrabold text-emerald-400 mt-1' : 'text-base font-extrabold text-rose-400 mt-1';
          // Trading 212 documents position unrealised P&L as currentValue - totalCost
          // in wallet currency; fxImpact is a diagnostic part of that valuation, not
          // an additional return component to add to the account-level unrealised P&L.
          fxDetEl.textContent = `Calculado en ${fxCount} posición(es); desglose incluido en el valor/P&L de cuenta`;
        } else {
          fxEffEl.textContent = '—';
          fxEffEl.className = 'text-base font-extrabold text-slate-400 mt-1';
          fxDetEl.textContent = 'Sin desglose FX por posición en API';
        }
      }

      const knownTotalEl = document.getElementById('perf-known-total-result');
      const knownDetEl = document.getElementById('perf-known-total-detail');
      if (knownTotalEl && knownDetEl) {
        const divVal = dividends.length ? totalDivBase : 0;
        const interestVal = Number(cashInterestSummary?.baseTotal || 0);
        const ledgerSummary = performanceLedger?.summary || {};
        const executionCostsVal = Number(ledgerSummary.executionTaxBaseCurrencyRecordCount || 0) > 0 &&
          Number.isFinite(Number(ledgerSummary.executionTaxAccountAmount))
          ? Number(ledgerSummary.executionTaxAccountAmount)
          : null;
        const unconvertedExecutionTaxes = Number(ledgerSummary.executionTaxForeignCount || 0) +
          Number(ledgerSummary.executionTaxMissingCount || 0);
        const known = computeKnownPerformanceTotal(apiRealized, apiUnrealized, divVal, {
          interestIncome: interestVal,
          ...(executionCostsVal !== null ? { executionCosts: executionCostsVal } : {}),
          unconvertedExecutionTaxes,
          unconvertedDividends: unconvertedDivCount,
          unclassifiedDividends: unclassifiedDistributionCount,
          returnOfCapitalDistributions: returnOfCapitalCount,
          taxAdjustmentDistributions: taxAdjustmentDistributionCount,
          duplicateDividends: duplicateDividendCount,
          unreconciledFees: unreconciledFeeCount,
          dividendsTruncated: !Boolean(t212ActivityState.doneSections?.dividends),
          unconvertedInterest: Number(cashInterestSummary?.unconvertedCount || 0) + Number(cashInterestSummary?.missingCount || 0),
          estimatedFxInterestCount: Number(cashInterestSummary?.estimatedCount || 0),
          estimatedFxFlowCount: Number(estimatedFxFlowCount || 0),
          estimatedFxFeeCount: Number(historicalFxResult?.estimatedFeeCount || 0),
          transactionsTruncated: !Boolean(t212ActivityState.doneSections?.transactions) || unconvertedTxCount > 0 || undatedExternalTxCount > 0 || unclassifiedTransactionCount > 0 || unreliableExternalTxCount > 0 || duplicateExternalTxCount > 0 || unconvertedTransferCount > 0 || undatedTransferCount > 0 || unreliableTransferCount > 0 || duplicateTransferCount > 0,
          ordersTruncated: !ordersComplete,
          requireReferenceReconciliation: true,
          referenceTotalReturn: !isHistoryIncomplete && cashFlowCount > 0 && hasFreshAccountValue
            ? currentTotal - netDeposits
            : null,
          reconciliationTolerance: 0.02
        });
        void renderPerformanceAttributionPanel(acc, transactions, dividends, orders, known.complete || known.estimated);
        if (known.value === null) {
          knownTotalEl.textContent = '—';
          knownTotalEl.className = 'text-base font-extrabold text-slate-400 mt-1';
          knownDetEl.textContent = known.reason;
        } else {
          const kSign = known.value >= 0 ? '+' : '';
          const knownPrefix = known.estimated ? 'Estimado · ' : (known.complete ? '' : 'Parcial · ');
          knownTotalEl.textContent = `${knownPrefix}${kSign}${known.value.toFixed(2)} ${safeAcc}`;
          knownTotalEl.className = known.value >= 0 ? 'text-base font-extrabold text-emerald-400 mt-1' : 'text-base font-extrabold text-rose-400 mt-1';
          const reconciliation = known.reconciliation;
          const referenceDetail = reconciliation?.referenceTotalReturn === null || !reconciliation
            ? 'Referencia independiente de cuenta pendiente'
            : `Referencia cuenta ${reconciliation.referenceTotalReturn >= 0 ? '+' : ''}${reconciliation.referenceTotalReturn.toFixed(2)} ${safeAcc}`;
          const differenceDetail = reconciliation?.difference === null || !reconciliation
            ? ''
            : `Diferencia cuenta − componentes ${reconciliation.difference > 0 ? '+' : ''}${reconciliation.difference.toFixed(2)} ${safeAcc}`;
          const reconciliationLabel = known.complete
            ? 'Componentes conciliados'
            : (known.estimated ? 'Componentes conciliados con conversiones históricas BCE estimadas' : known.reason);
          const executionCostsText = executionCostsVal !== null
            ? ` + Costes ejec. ${executionCostsVal.toFixed(2)}`
            : '';
          knownDetEl.textContent = [
            `Realizado ${Number(apiRealized).toFixed(2)} + No real. ${Number(apiUnrealized).toFixed(2)} + Div. ${divVal.toFixed(2)} + Intereses ${interestVal.toFixed(2)}${executionCostsText} ${safeAcc}`,
            referenceDetail,
            differenceDetail,
            reconciliationLabel,
            'El desglose FX se muestra aparte y no se vuelve a sumar al P&L no realizado.'
          ].filter(Boolean).join(' · ');
        }

        const contributionChart = document.getElementById('perf-known-breakdown-chart');
        const contributionStatus = document.getElementById('perf-known-breakdown-status');
        if (contributionChart && contributionStatus) {
          const contributionRows = [
            { label: 'P&L realizado', value: apiRealized },
            { label: 'P&L no realizado', value: apiUnrealized },
            { label: 'Dividendos', value: divVal },
            { label: 'Intereses', value: interestVal },
            ...(executionCostsVal !== null
              ? [{ label: 'Costes e impuestos ejec.', value: executionCostsVal }]
              : [])
          ].map((row) => ({
            ...row,
            numeric: row.value === null || row.value === undefined || row.value === ''
              ? null
              : Number(row.value)
          }));
          const contributionComparable = (known.complete === true || known.estimated === true) &&
            contributionRows.every((row) => row.numeric !== null && Number.isFinite(row.numeric));

          if (!contributionComparable) {
            contributionStatus.textContent = 'Parcial · desglose no comparable';
            contributionChart.innerHTML =
              '<p class="text-[11px] text-slate-500">El desglose aparecerá cuando el historial, las valoraciones y las conversiones estén completos. Los componentes ausentes no se dibujan como cero.</p>';
            contributionChart.setAttribute(
              'aria-label',
              'Desglose pendiente: falta completar el historial, las valoraciones o las conversiones.'
            );
          } else {
            const maxMagnitude = Math.max(0, ...contributionRows.map((row) => Math.abs(row.numeric)));
            contributionStatus.textContent = known.estimated
              ? 'Estimado · eje de equilibrio'
              : 'Completo · eje de equilibrio';
            const accessibleRows = contributionRows.map((row) =>
              row.label + ': ' + (row.numeric >= 0 ? 'ganancia ' : 'pérdida ') +
              Math.abs(row.numeric).toFixed(2) + ' ' + safeAcc
            ).join('. ');
            contributionChart.setAttribute(
              'aria-label',
              (known.estimated
                ? 'Componentes estimados con tipos diarios de referencia BCE. El eje central representa cero; '
                : 'Componentes completos del resultado conocido. El eje central representa cero; ') +
              'las pérdidas se extienden hacia la izquierda y las ganancias hacia la derecha. ' +
              accessibleRows + '. Las barras comparan magnitudes absolutas, no porcentajes del total.'
            );
            const axisLegend = [
              '<div class="performance-contribution-axis-legend" aria-hidden="true">',
              '<span>− Pérdida</span><span>0</span><span>Ganancia +</span>',
              '</div>'
            ].join('');
            contributionChart.innerHTML = axisLegend + contributionRows.map((row) => {
              const magnitude = Math.abs(row.numeric);
              const width = maxMagnitude > 0
                ? Math.min(50, Math.round((magnitude / maxMagnitude) * 50))
                : 0;
              const amount = (row.numeric >= 0 ? '+' : '') +
                row.numeric.toFixed(2) + ' ' + safeAcc;
              const tone = row.numeric >= 0
                ? 'performance-contribution-positive performance-contribution-to-right'
                : 'performance-contribution-negative performance-contribution-to-left';
              return [
                '<div class="performance-contribution-row">',
                '<div class="performance-contribution-row-head">',
                '<span class="text-[11px] text-slate-300">' + row.label + '</span>',
                '<span class="text-[11px] font-mono font-semibold ' +
                  (row.numeric >= 0 ? 'text-emerald-300' : 'text-rose-300') + '">' + amount + '</span>',
                '</div>',
                '<div class="performance-contribution-track" aria-hidden="true">',
                '<span class="performance-contribution-zero"></span>',
                '<span class="performance-contribution-fill ' + tone +
                  ' bar-width-' + width + '"></span>',
                '</div></div>'
              ].join('');
            }).join('');
          }
        }
      }

      renderOrdersDiaryPane();

      // 4. Reparto por divisa y por mercado
      const ccyMap = new Map();
      const mktMap = new Map();
      let totalValAll = 0;
      let comparablePositionCount = 0;
      for (const pos of lastDedupedPositions) {
        const m = computePositionMetrics(pos, 0, acc);
        if (!m.hasValidValuation || m.val == null || !Number.isFinite(m.val) || !(m.val > 0)) continue;
        comparablePositionCount += 1;
        totalValAll += m.val;
        const cKey = m.unitCcy || acc;
        const mKey = detectMarketLabelFromTvSymbol(pos.tvSymbol);
        ccyMap.set(cKey, (ccyMap.get(cKey) || 0) + m.val);
        mktMap.set(mKey, (mktMap.get(mKey) || 0) + m.val);
      }

      const allocationPositionCount = lastDedupedPositions.length;
      const uncomparablePositionCount = Math.max(0, allocationPositionCount - comparablePositionCount);
      const allocationUpdatedAtMs = Date.parse(String(lastT212SummaryAt || ''));
      const allocationUpdatedAtIso = Number.isFinite(allocationUpdatedAtMs) && allocationUpdatedAtMs > 0
        ? new Date(allocationUpdatedAtMs).toISOString()
        : null;
      const allocationIsStale = Boolean(allocationUpdatedAtIso) &&
        Date.now() - allocationUpdatedAtMs > PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS;
      const allocationConfigured = serverIntegrationStatus.trading212?.configured === true;
      let allocationState = 'not_requested';
      let allocationSummary = '';
      if (!t212AccountState) {
        allocationState = allocationConfigured ? 'not_requested' : 'not_configured';
        allocationSummary = allocationConfigured
          ? 'Trading 212 está configurado, pero la cartera todavía no se ha consultado.'
          : 'Trading 212 no está configurado; no se puede calcular el reparto.';
      } else if (allocationPositionCount === 0) {
        allocationState = 'empty';
        allocationSummary = 'Trading 212 ha confirmado que no hay posiciones abiertas para repartir.';
      } else if (comparablePositionCount === 0) {
        allocationState = 'not_comparable';
        allocationSummary = 'Hay ' + allocationPositionCount + ' posiciones, pero ninguna tiene una valoración positiva comparable en la divisa de cuenta.';
      } else if (uncomparablePositionCount > 0) {
        allocationState = 'partial';
        allocationSummary = uncomparablePositionCount + ' de ' + allocationPositionCount + ' posiciones no tienen una valoración positiva comparable. Se omiten los porcentajes para no presentar el subtotal valorado como si fuera el 100% de la cartera.';
      } else if (allocationIsStale) {
        allocationState = 'stale';
        allocationSummary = 'Se conserva el último reparto calculable, pero la valoración de cartera supera los cinco minutos.';
      } else {
        allocationState = 'ready';
        allocationSummary = 'Las ' + allocationPositionCount + ' posiciones tienen una valoración positiva comparable en ' + (acc || 'la divisa de cuenta') + '.';
      }

      const allocationCoverage = renderDashboardDataStatus('allocation-coverage-status', {
        state: allocationState,
        source: 'Trading 212',
        updatedAt: allocationUpdatedAtIso,
        recordCount: t212AccountState ? allocationPositionCount : null,
        currency: /^[A-Z]{3}$/.test(acc) ? acc : null,
        requestedPeriod: 'Cartera actual',
        hasPreviousData: Boolean(t212AccountState),
        isStale: allocationState === 'stale',
        retryable: ['partial', 'not_comparable', 'stale'].includes(allocationState),
        reasonCodes: [
          ...(uncomparablePositionCount > 0 ? ['unvalued_positions'] : []),
          ...(allocationIsStale ? ['stale_account_valuation'] : [])
        ],
        summary: allocationSummary
      });

      const renderAllocationDonut = (entriesMap, targetId, groupLabel) => {
        const el = document.getElementById(targetId);
        if (!el) return;
        if (allocationState === 'partial' || allocationState === 'not_comparable') {
          el.textContent = allocationSummary;
          return;
        }
        if (allocationState === 'empty') {
          el.textContent = 'La cuenta no tiene posiciones abiertas.';
          return;
        }
        if (allocationState === 'not_requested' || allocationState === 'not_configured') {
          el.textContent = allocationSummary;
          return;
        }

        const buildSegments = window.AetherTermAllocationDonut?.buildAllocationDonutSegments;
        if (typeof buildSegments !== 'function') {
          el.textContent = 'No se ha podido cargar el gráfico de composición.';
          return;
        }
        const model = buildSegments(Array.from(entriesMap.entries()), totalValAll);
        if (!model.ok) {
          el.textContent = 'El reparto no se puede representar porque los subtotales no cuadran con el valor total.';
          return;
        }
        if (!model.segments.length) {
          el.textContent = allocationSummary || 'No hay posiciones valoradas para calcular el reparto.';
          return;
        }

        const circumference = model.circumference;
        const segmentMarkup = model.segments.map((segment) => {
          const remainingLength = Math.max(0, circumference - segment.dashLength);
          return '<circle cx="60" cy="60" r="44" fill="none" stroke="' +
            segment.color + '" stroke-width="14" stroke-linecap="butt" ' +
            'stroke-dasharray="' + segment.dashLength.toFixed(3) + ' ' +
            remainingLength.toFixed(3) + '" stroke-dashoffset="' +
            segment.dashOffset.toFixed(3) + '" transform="rotate(-90 60 60)"></circle>';
        }).join('');
        const legendMarkup = model.segments.map((segment) => {
          return '<div class="allocation-donut-legend-row">' +
            '<span class="allocation-donut-swatch allocation-color-' +
              segment.paletteIndex + '" aria-hidden="true"></span>' +
            '<span class="allocation-donut-name">' + escapeHtml(segment.name) + '</span>' +
            '<strong class="allocation-donut-percent">' +
              segment.percentage.toFixed(1) + '%</strong>' +
            '<span class="allocation-donut-value">~' +
              segment.value.toFixed(1) + ' ' + safeAcc + '</span>' +
          '</div>';
        }).join('');
        const ariaSummary = model.segments.map((segment) =>
          segment.name + ' ' + segment.percentage.toFixed(1) + '%'
        ).join(', ');

        el.innerHTML =
          '<div class="allocation-donut-layout">' +
            '<svg class="allocation-donut-svg" viewBox="0 0 120 120" role="img" aria-label="' +
              escapeHtml(groupLabel + ': ' + ariaSummary) + '">' +
              '<circle cx="60" cy="60" r="44" fill="none" stroke="#2f2d28" stroke-width="14"></circle>' +
              segmentMarkup +
              '<text x="60" y="57" text-anchor="middle" class="allocation-donut-count">' +
                model.segments.length + '</text>' +
              '<text x="60" y="70" text-anchor="middle" class="allocation-donut-center-label">' +
                (model.segments.length === 1 ? 'grupo' : 'grupos') + '</text>' +
            '</svg>' +
            '<div class="allocation-donut-legend" aria-label="Detalle de ' +
              escapeHtml(groupLabel.toLowerCase()) + '">' + legendMarkup + '</div>' +
          '</div>' +
          '<div class="allocation-donut-total">Valor valorado · ' +
            totalValAll.toLocaleString("es-ES", { maximumFractionDigits: 0 }) +
            ' ' + safeAcc + '</div>';
      };

      renderAllocationDonut(ccyMap, 'perf-alloc-currency', 'Distribución por divisa');
      renderAllocationDonut(mktMap, 'perf-alloc-market', 'Distribución por mercado');
      renderDividendsAdvancedModule();
    }


    let quickAssetsTab = 'ALL';
    let quickBarExpanded = false;

    const FINANCIAL_HUBS = {
      SHANGHAI:  { name: 'Shanghái SGE', lat: 31.2304, lng: 121.4737 },
      LONDON:    { name: 'Londres LBMA', lat: 51.5074, lng: -0.1278 },
      NEWYORK:   { name: 'Nueva York COMEX', lat: 40.7128, lng: -74.0060 },
      FRANKFURT: { name: 'Fráncfort BCE', lat: 50.1109, lng: 8.6821 },
      TOKYO:     { name: 'Tokio TOCOM', lat: 35.6762, lng: 139.6503 },
      SANTIAGO:  { name: 'Santiago / Lima Minería', lat: -33.4489, lng: -70.6693 }
    };

    let globeNewsItems = [];
    let globeRendererCoverage = 'loading';
    let globeCartographyCoverage = 'loading';
    let userEditedCapital = false;
    let capitalSourceMode = 'FREE'; // 'FREE' | 'TOTAL' | 'MANUAL'

    function applyCapitalFromSourceMode() {
      const inp = document.getElementById('t212-capital');
      const tag = document.getElementById('capital-source-tag');
      if (!inp) return;

      if (capitalSourceMode === 'MANUAL') {
        userEditedCapital = true;
        if (tag) {
          tag.textContent = 'Manual';
          tag.className = 'text-[11px] font-mono text-amber-300 mt-0.5';
        }
        return;
      }

      if (!t212AccountState || !t212AccountState.cash) {
        if (tag) {
          tag.textContent = capitalSourceMode === 'TOTAL' ? 'Total (sin T212)' : 'Libre (sin T212)';
          tag.className = 'text-[11px] font-mono text-slate-400 mt-0.5';
        }
        return;
      }

      userEditedCapital = false;
      const freeVal = toOptionalSnapshotNumber(t212AccountState.cash.free);
      const totalVal = toOptionalSnapshotNumber(t212AccountState.cash.total);
      const selectedValue = capitalSourceMode === 'TOTAL' ? totalVal : freeVal;

      if (selectedValue === null || selectedValue < 0) {
        inp.value = '';
        if (tag) {
          tag.textContent = capitalSourceMode === 'TOTAL'
            ? 'Total T212 no disponible'
            : 'Libre T212 no disponible';
          tag.className = 'text-[11px] font-mono text-slate-400 mt-0.5';
        }
        for (const id of ['t212-out-size', 't212-out-risk', 't212-out-tp', 't212-out-reward']) {
          const output = document.getElementById(id);
          if (output) output.textContent = '—';
        }
        const notional = document.getElementById('t212-out-notional');
        if (notional) notional.textContent = 'Saldo no disponible';
        return;
      }

      inp.value = selectedValue.toFixed(2);
      if (tag) {
        tag.textContent = capitalSourceMode === 'TOTAL'
          ? 'Total T212'
          : (selectedValue === 0 ? 'Libre 0 €' : 'Libre T212');
        tag.className = selectedValue === 0
          ? 'text-[11px] font-mono text-amber-300 mt-0.5'
          : 'text-[11px] font-mono text-emerald-400 mt-0.5';
      }
      calculateT212Risk();
    }

    function handleCapitalSourceChange() {
      const sel = document.getElementById('t212-capital-source');
      capitalSourceMode = sel ? sel.value : 'FREE';
      applyCapitalFromSourceMode();
    }

    function handleManualCapitalInput() {
      const sel = document.getElementById('t212-capital-source');
      capitalSourceMode = 'MANUAL';
      if (sel) sel.value = 'MANUAL';
      userEditedCapital = true;
      const tag = document.getElementById('capital-source-tag');
      if (tag) {
        tag.textContent = 'Manual';
        tag.className = 'text-[11px] font-mono text-amber-300 mt-0.5';
      }
      calculateT212Risk();
    }

    let userEditedEntry = false;
    let userEditedSL = false;
    let fxRateInvalid = false;

    window.appState = {
      activeSymbol: 'OANDA:XAUUSD',
      activeYahooTicker: 'GC=F',
      activeNewsQuery: 'Oro',
      activeTitle: 'Oro XAU/USD',
      activeDecimals: 2,
      timeframe: '15',
      accountMode: 'INVEST',
      selectedNewsId: null,
      autoRotate: true
    };
    const appState = window.appState;

    function formatCleanQty(val) {
      const n = Number(val);
      if (!Number.isFinite(n)) return '0';
      return Number(n.toFixed(4)).toString();
    }

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // -----------------------------------------------------------------------
    // TIRA SUPERIOR DINÁMICA Y EDITABLE
    // -----------------------------------------------------------------------
    function loadTickerTapeConfig() {
      try {
        const saved = JSON.parse(localStorage.getItem(TICKER_TAPE_STORAGE) || 'null');
        tickerTapeItems = Array.isArray(saved) && saved.length ? saved : [...DEFAULT_TICKER_ITEMS];
      } catch (e) {
        tickerTapeItems = [...DEFAULT_TICKER_ITEMS];
      }
      try {
        symbolOverrides = JSON.parse(localStorage.getItem(SYMBOL_OVERRIDES_STORAGE) || '{}') || {};
      } catch (e) {
        symbolOverrides = {};
      }
    }

    function saveTickerTapeConfig() {
      try { localStorage.setItem(TICKER_TAPE_STORAGE, JSON.stringify(tickerTapeItems)); } catch (e) {}
    }

    function getQuoteParamsForTimeframe(tf) {
      switch (String(tf || '15')) {
        case '5':   return { range: '1d',  interval: '5m',  tvInterval: '5',  label: '1 día (5m)' };
        case '15':  return { range: '5d',  interval: '15m', tvInterval: '15', label: '5 días (15m)' };
        case '60':  return { range: '1mo', interval: '1h',  tvInterval: '60', label: '1 mes (1h)' };
        case 'D':   return { range: '3mo', interval: '1d',  tvInterval: 'D',  label: '3 meses (1D)' };
        case '1M':  return { range: '1mo', interval: '1d',  tvInterval: 'D',  label: '1 Mes' };
        case '6M':  return { range: '6mo', interval: '1d',  tvInterval: 'D',  label: '6 Meses' };
        case 'YTD': return { range: 'ytd', interval: '1d',  tvInterval: 'D',  label: 'YTD (Año en curso)' };
        case '1Y':  return { range: '1y',  interval: '1wk', tvInterval: 'W',  label: '1 Año' };
        case '5Y':  return { range: '5y',  interval: '1wk', tvInterval: 'W',  label: '5 Años' };
        default:    return { range: '5d',  interval: '15m', tvInterval: '15', label: '5 días' };
      }
    }

    let forceFallbackChart = false;
    let lastQuoteHistory = [];

    function isRestrictedInFreeTvEmbed(sym) {
      const s = String(sym || '').trim().toUpperCase().replace(/[^A-Z0-9._!^:-]/g, '').slice(0, 40);
      // El widget gratuito de TradingView suele bloquear acciones/ETFs de LSE y el índice NASDAQ:NDX en modo embebido
      return s.startsWith('LSE:') || s === 'NASDAQ:NDX' || s === 'TVC:NDX';
    }

    function isAllowedInTickerTapeWidget(sym) {
      const s = String(sym || '').trim().toUpperCase().replace(/[^A-Z0-9._!^:-]/g, '').slice(0, 40);
      if (!s || s.endsWith('D') && s.includes('EXV1D')) return false;
      if (s.startsWith('LSE:') || s === 'NASDAQ:NDX' || s === 'TVC:NDX') return false;
      return true;
    }

    function updateExternalTvLinks(sym) {
      const clean = encodeURIComponent(String(sym || 'OANDA:XAUUSD'));
      const url = `https://es.tradingview.com/chart/?symbol=${clean}`;
      const a1 = document.getElementById('open-tv-external-link');
      const a2 = document.getElementById('fallback-tv-btn');
      if (a1) a1.href = url;
      if (a2) a2.href = url;
    }

    function toggleChartRendererMode() {
      forceFallbackChart = !forceFallbackChart;
      const btn = document.getElementById('btn-toggle-fallback-chart');
      if (btn) {
        btn.textContent = forceFallbackChart ? 'Widget TV' : 'Respaldo';
      }
      if (forceFallbackChart) {
        showFallbackChartPanel();
      } else {
        hideFallbackChartPanel();
        loadTradingViewWidget(appState.activeSymbol, appState.timeframe);
      }
    }

    function showFallbackChartPanel() {
      const panel = document.getElementById('fallback-chart-panel');
      if (!panel) return;
      panel.classList.remove('hidden');
      drawFallbackCanvasChart(lastQuoteHistory);
    }

    function hideFallbackChartPanel() {
      const panel = document.getElementById('fallback-chart-panel');
      if (panel) panel.classList.add('hidden');
    }

    function drawFallbackCanvasChart(history) {
      const canvas = document.getElementById('fallback-price-canvas');
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width || 600));
      const h = Math.max(180, Math.floor(rect.height || 260));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#121210';
      ctx.fillRect(0, 0, w, h);

      if (!Array.isArray(history) || history.length < 2) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px JetBrains Mono, monospace';
        ctx.fillText('Cargando serie histórica de cotización...', 20, h / 2);
        return;
      }

      const validPoints = history
        .filter((p) => p && typeof p === 'object' && Number.isFinite(Number(p.c)))
        .map((p) => ({ t: p.t, c: Number(p.c) }));
      if (validPoints.length < 2) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px JetBrains Mono, monospace';
        ctx.fillText('Serie histórica no disponible', 20, h / 2);
        return;
      }

      const vals = validPoints.map((p) => p.c);
      const minVal = Math.min(...vals);
      const maxVal = Math.max(...vals);
      const pad = (maxVal - minVal) * 0.1 || 1;
      const lo = minVal - pad;
      const hi = maxVal + pad;

      const leftPad = 14;
      const rightPad = 62;
      const topPad = 16;
      const botPad = 22;
      const plotW = w - leftPad - rightPad;
      const plotH = h - topPad - botPad;

      // Rejilla
      ctx.strokeStyle = 'rgba(30, 45, 74, 0.5)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#64748b';
      ctx.font = '10px JetBrains Mono, monospace';
      for (let i = 0; i <= 4; i++) {
        const y = topPad + (plotH * i) / 4;
        const val = hi - ((hi - lo) * i) / 4;
        ctx.beginPath();
        ctx.moveTo(leftPad, y);
        ctx.lineTo(w - rightPad, y);
        ctx.stroke();
        ctx.fillText(val.toFixed(appState.activeDecimals || 2), w - rightPad + 6, y + 3);
      }

      const isUp = vals[vals.length - 1] >= vals[0];
      const lineColor = isUp ? '#10b981' : '#f43f5e';

      ctx.beginPath();
      vals.forEach((v, idx) => {
        const x = leftPad + (plotW * idx) / (vals.length - 1);
        const y = topPad + plotH - ((v - lo) / (hi - lo)) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Área degradada bajo la línea
      ctx.lineTo(leftPad + plotW, topPad + plotH);
      ctx.lineTo(leftPad, topPad + plotH);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, topPad, 0, topPad + plotH);
      grad.addColorStop(0, isUp ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.25)');
      grad.addColorStop(1, 'rgba(6, 9, 17, 0.0)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Etiquetas de fecha/hora en el eje inferior
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px JetBrains Mono, monospace';
      const firstDate = new Date(validPoints[0].t);
      const midDate = new Date(validPoints[Math.floor(validPoints.length / 2)].t);
      const lastDate = new Date(validPoints[validPoints.length - 1].t);
      const isIntraday = ['5', '15', '60'].includes(String(appState.timeframe));
      const fmt = (d) => !Number.isFinite(d.getTime())
        ? '—'
        : isIntraday
          ? d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: '2-digit' });

      ctx.fillText(fmt(firstDate), leftPad, h - 6);
      ctx.fillText(fmt(midDate), leftPad + plotW * 0.42, h - 6);
      ctx.fillText(fmt(lastDate), Math.max(leftPad, w - rightPad - 55), h - 6);

      const tfMeta = getQuoteParamsForTimeframe(appState.timeframe);
      const subEl = document.getElementById('fallback-chart-subtitle');
      if (subEl) subEl.textContent = `Gráfico de respaldo · ${tfMeta.label}`;
    }

    function normalizeTvSymbolForWidgets(rawSym) {
      const s = String(rawSym || '').trim().toUpperCase();
      if (!s) return 'OANDA:XAUUSD';
      if (s === 'TVC:IBEX' || s === 'BME:IBEX') return 'BME:IBC';
      if (s === 'TVC:NDX') return 'NASDAQ:NDX';
      if (s.includes('EXV1D')) return 'XETR:EXV1';
      return s;
    }

    function renderDynamicTickerTape() {
      const host = document.getElementById('dynamic-ticker-tape-host');
      if (!host) return;

      const safeList = tickerTapeItems.slice(0, 45).map(it => {
        const syncedPro = normalizeTvSymbolForWidgets(it.proName);
        return {
          description: String(it.description || syncedPro).slice(0, 28),
          proName: syncedPro
        };
      }).filter(it => it.proName && isAllowedInTickerTapeWidget(it.proName));

      host.innerHTML = `
        <div class="tradingview-widget-container w-full h-full">
          <div class="tradingview-widget-container__widget"></div>
        </div>
      `;

      const widgetBox = host.querySelector('.tradingview-widget-container');
      const script = document.createElement('script');
      script.type = 'text/javascript';
      script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js';
      script.async = true;
      script.text = JSON.stringify({
        symbols: safeList,
        showSymbolLogo: false,
        isTransparent: true,
        displayMode: 'regular',
        colorTheme: 'dark',
        locale: 'es'
      });
      widgetBox.appendChild(script);
    }

    function openTickerManagerModal() {
      renderTickerItemsModalList();
      const m = document.getElementById('ticker-manager-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }

    function renderTickerItemsModalList() {
      const listEl = document.getElementById('ticker-items-list');
      if (!listEl) return;
      listEl.innerHTML = tickerTapeItems.map((it, i) => `
        <div class="flex items-center justify-between gap-2 bg-term-bg px-3 py-1.5 rounded-xl border border-term-border text-xs font-mono">
          <span class="text-white font-semibold truncate">${escapeHtml(it.description)} <span class="text-amber-400">(${escapeHtml(it.proName)})</span></span>
          <button type="button" data-remove-ticker-index="${i}" class="text-rose-400 hover:text-rose-200 font-bold px-1.5">✕</button>
        </div>
      `).join('');
      listEl.querySelectorAll('[data-remove-ticker-index]').forEach((button) => {
        button.addEventListener('click', () => {
          removeTickerTapeItem(Number(button.getAttribute('data-remove-ticker-index')));
        });
      });
    }

    function handleAddTickerItem(e) {
      e.preventDefault();
      const label = document.getElementById('new-ticker-label').value.trim();
      const proName = document.getElementById('new-ticker-proname').value.trim().toUpperCase();
      if (!label || !proName) return;
      tickerTapeItems.unshift({ description: label, proName });
      saveTickerTapeConfig();
      renderDynamicTickerTape();
      renderTickerItemsModalList();
      document.getElementById('new-ticker-label').value = '';
      document.getElementById('new-ticker-proname').value = '';
      showToast(`Añadido a la tira: ${label} (${proName})`, 'success');
    }

    function removeTickerTapeItem(idx) {
      tickerTapeItems.splice(idx, 1);
      saveTickerTapeConfig();
      renderDynamicTickerTape();
      renderTickerItemsModalList();
    }

    function resetDefaultTickerItems() {
      tickerTapeItems = [...DEFAULT_TICKER_ITEMS];
      saveTickerTapeConfig();
      renderDynamicTickerTape();
      renderTickerItemsModalList();
      showToast('Tira restaurada con IBEX 35 y activos base.', 'info');
    }

    function syncTickerWithPortfolio() {
      const t212Pos = quickAssetsList.filter(a => a.source === 'T212');
      if (!t212Pos.length) {
        showToast('Conecta primero Trading 212 para importar tus posiciones.', 'info');
        return;
      }
      const baseEssentials = DEFAULT_TICKER_ITEMS.slice(0, 4);
      const posItems = t212Pos.map(p => ({
        description: p.short,
        proName: p.symbol
      }));
      tickerTapeItems = [...baseEssentials, ...posItems].slice(0, 38);
      saveTickerTapeConfig();
      renderDynamicTickerTape();
      showToast(`Tira actualizada con ${posItems.length} posiciones de Trading 212`, 'success');
    }

    // -----------------------------------------------------------------------
    // CANDIDATOS Y AJUSTE DE SÍMBOLO TRADINGVIEW
    // -----------------------------------------------------------------------
    function getSymbolCandidates(sym, shortName = '') {
      const s = String(sym || '').toUpperCase();
      const base = (s.includes(':') ? s.split(':')[1] : s).replace(/[^A-Z0-9]/g, '');
      const root = base.replace(/(EQ|L)$/i, '');
      const list = new Set();
      if (s) list.add(s);

      if (base.includes('IBEX')) {
        ['TVC:IBEX', 'BME:IBC', 'INDEX:IBX', 'SP:IBEX'].forEach(x => list.add(x));
      } else if (base.includes('NDX') || shortName.toLowerCase().includes('nasdaq')) {
        ['TVC:NDX', 'NASDAQ:IXIC', 'CME_MINI:NQ1!', 'NASDAQ:NDX'].forEach(x => list.add(x));
      } else if (base.includes('CL') || shortName.toLowerCase().includes('crude') || shortName.toLowerCase().includes('petr')) {
        ['TVC:USOIL', 'TVC:UKOIL', 'NYMEX:CL1!'].forEach(x => list.add(x));
      } else {
        for (const b of Array.from(new Set([base, root].filter(Boolean)))) {
          [`NYSE:${b}`, `NASDAQ:${b}`, `BME:${b}`, `LSE:${b}`, `SIX:${b}`, `XETR:${b}`, `EURONEXT:${b}`].forEach(x => list.add(x));
        }
      }
      return Array.from(list).slice(0, 10);
    }

    function openExchangeFixModal() {
      document.getElementById('fix-tv-symbol').value = appState.activeSymbol;
      document.getElementById('fix-yahoo-ticker').value = appState.activeYahooTicker;

      const candidates = getSymbolCandidates(appState.activeSymbol, appState.activeTitle);
      const box = document.getElementById('candidate-symbols-box');
      if (!box) return;
      box.innerHTML = candidates.map(c => {
        const safeCandidate = escapeHtml(c);
        return `
          <button type="button" data-candidate-symbol="${safeCandidate}"
            class="px-2 py-1 rounded-lg bg-term-bg hover:bg-term-elevated border border-amber-500/40 text-[10px] font-mono text-amber-200 transition">
            Probar ${safeCandidate}
          </button>
        `;
      }).join('');
      box.querySelectorAll('[data-candidate-symbol]').forEach((button) => {
        button.addEventListener('click', () => {
          quickSelectCandidateSymbol(button.getAttribute('data-candidate-symbol') || '');
        });
      });

      const m = document.getElementById('exchange-fix-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }

    function quickSelectCandidateSymbol(cand) {
      document.getElementById('fix-tv-symbol').value = cand;
      applyExchangeFix();
    }

    function setPrefixOnFix(prefix) {
      const inp = document.getElementById('fix-tv-symbol');
      const cur = (inp.value || '').trim().toUpperCase();
      const rawSym = cur.includes(':') ? cur.split(':')[1] : cur;
      inp.value = `${prefix}${rawSym}`;
    }

    function applyExchangeFix() {
      const newTv = document.getElementById('fix-tv-symbol').value.trim().toUpperCase();
      const newYh = document.getElementById('fix-yahoo-ticker').value.trim().toUpperCase();
      if (!newTv) return;

      const oldSym = appState.activeSymbol;
      symbolOverrides[oldSym] = { tvSymbol: newTv, yahooTicker: newYh };
      try { localStorage.setItem(SYMBOL_OVERRIDES_STORAGE, JSON.stringify(symbolOverrides)); } catch (e) {}

      quickAssetsList = quickAssetsList.map(a =>
        a.symbol === oldSym
          ? { ...a, symbol: newTv, fullTitle: `${a.label} (${newTv})`, yahooTicker: newYh || a.yahooTicker }
          : a
      );

      let tapeUpdated = false;
      tickerTapeItems = tickerTapeItems.map(it => {
        if (it.proName === oldSym) {
          tapeUpdated = true;
          return { ...it, proName: newTv };
        }
        return it;
      });
      if (tapeUpdated) {
        saveTickerTapeConfig();
        renderDynamicTickerTape();
      }

      closeModal('exchange-fix-modal');
      selectActiveAsset(newTv, `${appState.activeNewsQuery} (${newTv})`, { yahooTicker: newYh, newsQuery: appState.activeNewsQuery });
      showToast(`Símbolo actualizado a ${newTv}`, 'success');
    }

    // -----------------------------------------------------------------------
    // TRADING 212: CREDENCIALES, SECCIÓN DE POSICIONES Y AUTO-SYNC
    // -----------------------------------------------------------------------
    async function refreshServerIntegrationStatus() {
      try {
        const response = await fetch('/api/integrations/status', { cache: 'no-store' });
        if (!response.ok) return false;
        const data = await response.json();
        serverIntegrationStatus = {
          deployment: data.deployment || { environment: 'unknown', isPreview: false },
          gemini: data.gemini || { configured: false },
          trading212: data.trading212 || { configured: false, environment: null, exportsEnabled: true }
        };
        updatePreviewEnvironmentUI();
        updateApiKeyStatusUI();
        updateT212StatusUI(Boolean(t212AccountState), lastDedupedPositions.length);
        if (serverIntegrationStatus.trading212.configured && !t212AccountState) {
          await syncTrading212Account(false);
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    function updateApiKeyStatusUI() {
      const keyConfigured = Boolean(serverIntegrationStatus.gemini?.configured);
      const dot = document.getElementById('apikey-status-dot');
      const label = document.getElementById('apikey-btn-label');
      const btn = document.getElementById('header-apikey-btn');

      const configuredSummary = keyConfigured
        ? 'La clave está configurada en el servidor. La disponibilidad de Gemini solo se valida al solicitar un análisis.'
        : 'Falta GEMINI_API_KEY en el servidor; no se puede solicitar un análisis Gemini.';
      renderDashboardDataStatus('gemini-server-status', {
        state: keyConfigured ? 'not_requested' : 'not_configured',
        source: 'Gemini · servidor',
        requestedPeriod: 'Configuración de IA',
        hasPreviousData: false,
        summary: configuredSummary
      }, true);

      const modalStateLabel = document.getElementById('gemini-modal-state-label');
      const modalStateDot = document.getElementById('gemini-modal-state-dot');
      if (modalStateLabel) {
        modalStateLabel.textContent = keyConfigured ? 'Clave configurada en servidor' : 'Falta configurar la clave';
      }
      if (modalStateDot) {
        modalStateDot.className = 'integration-state-dot ' +
          (keyConfigured ? 'integration-state-ready' : 'integration-state-missing');
      }

      if (dot && label && btn) {
        dot.className = 'w-2 h-2 rounded-full ' +
          (keyConfigured ? 'bg-slate-400' : 'bg-amber-400');
        label.textContent = keyConfigured ? 'IA Config.' : 'IA sin config.';
        btn.title = configuredSummary;
        btn.setAttribute('aria-label', 'Gemini: ' + configuredSummary);
        btn.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-term-card hover:bg-term-elevated border border-term-border text-xs font-semibold text-slate-200 transition whitespace-nowrap';
      }
    }

    function updateT212StatusUI(connected, positionsCount = 0, coverageInput = null) {
      const statusText = document.getElementById('t212-server-status');
      const configured = Boolean(serverIntegrationStatus.trading212?.configured);
      if (statusText) statusText.textContent = configured
        ? 'Configurada en el servidor (' + (serverIntegrationStatus.trading212.environment === 'demo' ? 'Demo' : 'Live') + '). Las claves no se envían al navegador.'
        : 'No configurada en el servidor.';

      const defaultState = connected
        ? (positionsCount === 0 ? 'empty' : 'ready')
        : (configured ? 'not_requested' : 'not_configured');
      const input = coverageInput && typeof coverageInput === 'object' ? coverageInput : {};
      const coverage = renderDashboardDataStatus('portfolio-data-status', {
        ...input,
        state: input.state || defaultState,
        source: input.source || 'Trading 212',
        recordCount: Object.prototype.hasOwnProperty.call(input, 'recordCount')
          ? input.recordCount
          : (connected ? positionsCount : null),
        currency: input.currency || t212AccountState?.currency || null,
        updatedAt: input.updatedAt || lastT212SummaryAt,
        requestedPeriod: input.requestedPeriod || 'Cartera actual',
        hasPreviousData: input.hasPreviousData === true || Boolean(t212AccountState),
        summary: input.summary || (
          defaultState === 'not_configured'
            ? 'La integración no está configurada en el servidor.'
            : defaultState === 'not_requested'
              ? 'La cartera todavía no se ha consultado.'
              : defaultState === 'empty'
                ? 'Trading 212 confirmó que no hay posiciones abiertas.'
                : 'Trading 212 ha devuelto las posiciones abiertas.'
        )
      }, true);

      const modalStateLabel = document.getElementById('t212-modal-state-label');
      const modalStateDot = document.getElementById('t212-modal-state-dot');
      const modalEnvironment = document.getElementById('t212-modal-environment');
      const modalStateLabels = {
        ready: connected ? 'Cuenta consultada' : 'Datos disponibles',
        empty: 'Cuenta consultada · sin posiciones',
        loading: 'Consultando cuenta',
        partial: 'Cobertura parcial',
        needs_reconciliation: 'Datos pendientes de conciliar',
        stale: 'Datos antiguos',
        error: 'Error al consultar',
        not_comparable: 'Datos no comparables',
        not_configured: 'Sin configurar',
        not_requested: configured ? 'Credenciales configuradas' : 'Sin configurar'
      };
      if (modalStateLabel) {
        modalStateLabel.textContent = modalStateLabels[coverage.state] || 'Estado no disponible';
      }
      if (modalStateDot) {
        const modalTone = coverage.tone === 'success'
          ? 'ready'
          : coverage.tone === 'danger'
            ? 'missing'
            : coverage.state === 'stale' || coverage.state === 'partial' || coverage.state === 'needs_reconciliation'
              ? 'warning'
              : 'pending';
        modalStateDot.className = 'integration-state-dot integration-state-' + modalTone;
      }
      if (modalEnvironment) {
        modalEnvironment.textContent = configured
          ? (serverIntegrationStatus.trading212.environment === 'demo' ? 'DEMO' : 'LIVE')
          : 'NO CONFIG.';
        modalEnvironment.className = 'integration-environment-chip' +
          (configured ? ' integration-environment-active' : ' integration-environment-muted');
      }

      const dot = document.getElementById('t212-status-dot');
      const label = document.getElementById('t212-btn-label');
      const btn = document.getElementById('header-t212-btn');
      if (!dot || !label || !btn) return;

      dot.className = 'w-2 h-2 rounded-full ' + (
        coverage.tone === 'danger'
          ? 'bg-rose-500'
          : coverage.tone === 'success'
            ? 'bg-emerald-400'
            : 'bg-amber-400'
      );
      btn.title = coverage.label + ': ' + coverage.summary;
      btn.setAttribute('aria-label', 'Trading 212: ' + coverage.label + '. ' + coverage.summary);

      if (connected) {
        label.textContent = 'T212 (' + positionsCount + ')';
        btn.className = coverage.tone === 'success'
          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/40 text-xs font-semibold text-emerald-200 transition whitespace-nowrap'
          : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-term-card hover:bg-term-elevated border border-term-border text-xs font-semibold text-slate-200 transition whitespace-nowrap';
      } else {
        label.textContent = coverage.state === 'not_configured'
          ? 'T212 sin configurar'
          : coverage.state === 'loading'
            ? 'T212 cargando'
            : coverage.state === 'error'
              ? 'T212 error'
              : coverage.state === 'partial'
                ? 'T212 parcial'
                : coverage.state === 'needs_reconciliation'
                  ? 'T212 conciliar'
                  : coverage.state === 'not_comparable'
                    ? 'T212 no comparable'
                    : configured ? 'T212 listo' : 'T212 sin configurar';
        btn.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-term-card hover:bg-term-elevated border border-term-border text-xs font-semibold text-slate-200 transition whitespace-nowrap';
      }
    }

    function openT212Modal() {
      refreshServerIntegrationStatus();
      const m = document.getElementById('t212-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }

    async function saveAndSyncTrading212() {
      await refreshServerIntegrationStatus();
      if (!serverIntegrationStatus.trading212?.configured) {
        showToast('Trading 212 aún no está configurado en el servidor. No introduzcas aquí tus claves.', 'info');
        return;
      }
      const ok = Boolean(t212AccountState) || await syncTrading212Account(true);
      if (ok) closeModal('t212-modal');
    }

    let favoriteSymbolsSet = new Set();
    let assetNotesMap = {};
    let dossierExpanded = false;
    let activeDossierTab = 'POS';
    let lastDedupedPositions = [];
    let lastAccountCurrency = '';
    const DAILY_SNAPSHOTS_STORAGE = 'aetherterm_daily_snapshots_v1';
    const TRIGGERED_ALERTS_STORAGE = 'aetherterm_triggered_alerts_v1';
    const MAX_DAILY_SNAPSHOTS = 90;

    let dailySnapshotsList = [];
    let triggeredAlertKeysSet = new Set();
    let lastAutoSnapshotDayKey = '';

    function loadVigilanceStateFromStorage() {
      try {
        const rawSnaps = JSON.parse(localStorage.getItem(DAILY_SNAPSHOTS_STORAGE) || '[]');
        dailySnapshotsList = Array.isArray(rawSnaps) ? rawSnaps : [];
      } catch (e) {
        dailySnapshotsList = [];
      }
      try {
        const rawTrig = JSON.parse(localStorage.getItem(TRIGGERED_ALERTS_STORAGE) || '[]');
        triggeredAlertKeysSet = new Set(Array.isArray(rawTrig) ? rawTrig : []);
      } catch (e) {
        triggeredAlertKeysSet = new Set();
      }
    }

    function saveDailySnapshotsToStorage() {
      try {
        localStorage.setItem(DAILY_SNAPSHOTS_STORAGE, JSON.stringify(dailySnapshotsList.slice(-MAX_DAILY_SNAPSHOTS)));
      } catch (e) {}
    }

    function saveTriggeredAlertsToStorage() {
      try {
        localStorage.setItem(TRIGGERED_ALERTS_STORAGE, JSON.stringify(Array.from(triggeredAlertKeysSet).slice(-200)));
      } catch (e) {}
    }

    function getMadridDayKey(dateObj = new Date()) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(dateObj);
      const y = parts.find(p => p.type === 'year')?.value || '1970';
      const m = parts.find(p => p.type === 'month')?.value || '01';
      const d = parts.find(p => p.type === 'day')?.value || '01';
      return `${y}-${m}-${d}`;
    }

    async function requestBrowserNotificationsPermission() {
      if (typeof Notification === 'undefined') {
        showToast('Este navegador no soporta notificaciones de escritorio.', 'info');
        return;
      }
      if (Notification.permission === 'granted') {
        showToast('Avisos del navegador ya activados.', 'success');
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        showToast('Avisos del navegador activados para alertas de precio.', 'success');
      } else {
        showToast('Permiso de notificaciones no concedido.', 'info');
      }
    }

    function notifyPriceAlertTriggered(sym, watchPrice, currentPrice) {
      const dayKey = getMadridDayKey();
      const alertKey = `${sym}_${Number(watchPrice).toFixed(4)}_${dayKey}`;
      if (triggeredAlertKeysSet.has(alertKey)) return;

      triggeredAlertKeysSet.add(alertKey);
      saveTriggeredAlertsToStorage();

      const msg = `Alerta de precio en ${sym}: actual ${Number(currentPrice).toFixed(2)} vs objetivo ${Number(watchPrice).toFixed(2)}`;
      showToast(msg, 'success');

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('AetherTerm — Alerta de Precio', { body: msg });
        } catch (e) {}
      }
    }

    function getCurrentPriceEvidenceForSymbol(sym) {
      const upper = String(sym || '').trim().toUpperCase();
      const activeSymbol = String(appState.activeSymbol || '').trim().toUpperCase();
      if (upper && upper === activeSymbol && lastValidLiveQuote?.symbol === upper) {
        const sourceMs = Date.parse(String(lastValidLiveQuote.sourceUpdatedAt || ''));
        if (!Number.isFinite(sourceMs) || sourceMs <= 0) {
          return {
            state: 'not_comparable',
            price: null,
            reason: 'Yahoo Finance no facilitó la hora real de mercado.'
          };
        }
        if (Date.now() - sourceMs > LIVE_QUOTE_MAX_AGE_MS) {
          return {
            state: 'stale',
            price: null,
            source: 'Yahoo Finance',
            updatedAt: lastValidLiveQuote.sourceUpdatedAt,
            reason: 'La última cotización supera las cuatro horas.'
          };
        }
        return {
          state: 'ready',
          price: Number(lastValidLiveQuote.price),
          currency: lastValidLiveQuote.currency,
          source: 'Yahoo Finance',
          updatedAt: lastValidLiveQuote.sourceUpdatedAt
        };
      }

      const position = lastDedupedPositions.find((item) =>
        String(item.tvSymbol || '').trim().toUpperCase() === upper
      );
      if (position) {
        const summaryMs = Date.parse(String(lastT212SummaryAt || ''));
        if (!Number.isFinite(summaryMs) || summaryMs <= 0) {
          return {
            state: 'not_comparable',
            price: null,
            reason: 'La última sincronización de Trading 212 no tiene fecha verificable.'
          };
        }
        if (Date.now() - summaryMs > T212_POSITION_PRICE_MAX_AGE_MS) {
          return {
            state: 'stale',
            price: null,
            source: 'Trading 212',
            updatedAt: lastT212SummaryAt,
            reason: 'La última sincronización de Trading 212 supera una hora.'
          };
        }
        const price = Number(position.currentPrice);
        if (Number.isFinite(price) && price > 0) {
          return {
            state: 'ready',
            price,
            currency: lastAccountCurrency || t212AccountState?.currency || null,
            source: 'Trading 212',
            updatedAt: new Date(summaryMs).toISOString()
          };
        }
        return {
          state: 'not_comparable',
          price: null,
          reason: 'Trading 212 no ha facilitado un precio positivo para esta posición.'
        };
      }

      return {
        state: 'not_comparable',
        price: null,
        reason: 'No hay una cotización verificable reciente para este símbolo.'
      };
    }

    function getCurrentPriceForSymbol(sym) {
      const evidence = getCurrentPriceEvidenceForSymbol(sym);
      return evidence.state === 'ready' &&
        Number.isFinite(evidence.price) &&
        evidence.price > 0
        ? evidence.price
        : null;
    }

    function evaluateAndRenderPriceAlerts() {
      const listEl = document.getElementById('vigilance-alerts-list');
      const countEl = document.getElementById('vigilance-alerts-count');
      const summaryGridEl = document.getElementById('vigilance-alerts-summary-grid');
      const stateBarEl = document.getElementById('vigilance-alerts-state-bar');
      const stateLegendEl = document.getElementById('vigilance-alerts-state-legend');
      if (!listEl) return;

      const entries = Object.entries(assetNotesMap || {})
        .filter(([, cfg]) => cfg && cfg.watchPrice !== null && cfg.watchPrice !== undefined &&
          Number.isFinite(Number(cfg.watchPrice)) && Number(cfg.watchPrice) > 0);

      if (countEl) countEl.textContent = entries.length + ' configuradas';
      if (!entries.length) {
        if (summaryGridEl) {
          summaryGridEl.innerHTML = '<div class="alert-summary-empty col-span-2 sm:col-span-4">Configura un precio objetivo desde la ficha de cualquier activo.</div>';
        }
        if (stateBarEl) {
          stateBarEl.innerHTML = '<span class="alert-coverage-segment alert-coverage-ready bar-width-0"></span>' +
            '<span class="alert-coverage-segment alert-coverage-stale bar-width-0"></span>' +
            '<span class="alert-coverage-segment alert-coverage-unavailable bar-width-0"></span>';
          stateBarEl.setAttribute('aria-label', 'Sin alertas configuradas; no hay cotizaciones que evaluar.');
        }
        if (stateLegendEl) stateLegendEl.textContent = 'La cobertura aparecerá cuando añadas objetivos.';
        listEl.innerHTML = '<div class="alert-list-empty">Define un nivel de vigilancia en la pestaña "Notas & Vigilancia" de la ficha del activo para verlo aquí.</div>';
        renderDashboardDataStatus('price-alerts-coverage-status', {
          state: 'empty',
          source: 'Configuración local',
          recordCount: 0,
          recordNoun: 'alerta',
          recordNounPlural: 'alertas',
          requestedPeriod: 'Vigilancia de precios',
          hasPreviousData: false,
          summary: 'No hay alertas de precio configuradas.'
        });
        return;
      }

      let readyCount = 0;
      let staleCount = 0;
      let unavailableCount = 0;
      let reachedCount = 0;
      let latestUpdateMs = 0;
      const currencies = new Set();

      listEl.innerHTML = entries.map(([sym, cfg]) => {
        const target = Number(cfg.watchPrice);
        const evidence = getCurrentPriceEvidenceForSymbol(sym);
        let statusLabel = 'Sin precio verificable';
        let statusKind = 'unavailable';
        let statusDetail = '';
        let actualMarkup = '<span class="alert-price-value alert-price-muted">Sin dato actual</span>';
        let gapMarkup = '';

        if (evidence.state === 'ready' && Number.isFinite(evidence.price) && evidence.price > 0) {
          readyCount += 1;
          const sourceMs = Date.parse(String(evidence.updatedAt || ''));
          if (Number.isFinite(sourceMs)) latestUpdateMs = Math.max(latestUpdateMs, sourceMs);
          if (/^[A-Z]{3}$/.test(String(evidence.currency || ''))) currencies.add(evidence.currency);

          const diffPct = ((evidence.price - target) / target) * 100;
          const reached = Math.abs(diffPct) <= 0.5;
          const sign = diffPct > 0 ? '+' : '';
          const diffText = sign + diffPct.toFixed(2) + '%';
          const currencyLabel = /^[A-Z]{3}$/.test(String(evidence.currency || ''))
            ? ' ' + escapeHtml(evidence.currency)
            : '';

          statusKind = reached ? 'reached' : 'ready';
          statusLabel = reached
            ? 'Objetivo alcanzado'
            : (diffPct > 0 ? 'Por encima' : 'Por debajo');
          statusDetail = diffText + ' respecto al objetivo';
          actualMarkup = '<span class="alert-price-value">' +
            evidence.price.toFixed(2) + currencyLabel + '</span>';
          if (reached) {
            reachedCount += 1;
            notifyPriceAlertTriggered(sym, target, evidence.price);
          }

          const clampedDiff = Math.max(-5, Math.min(5, diffPct));
          const markerPosition = Math.round(((clampedDiff + 5) / 10) * 20) * 5;
          const markerTone = reached ? 'alert-gap-marker-reached' :
            (diffPct > 0 ? 'alert-gap-marker-above' : 'alert-gap-marker-below');
          gapMarkup =
            '<div class="alert-gap-block">' +
              '<div class="alert-gap-track" role="img" aria-label="Precio actual ' +
                evidence.price.toFixed(2) + currencyLabel + '; ' + diffText +
                ' frente al objetivo. Escala visual limitada a menos cinco y más cinco por ciento.">' +
                '<span class="alert-gap-target" aria-hidden="true"></span>' +
                '<span class="alert-gap-marker alert-gap-marker-' + markerPosition + ' ' +
                  markerTone + '" aria-hidden="true"></span>' +
              '</div>' +
              '<div class="alert-gap-axis"><span>−5%</span><span>Objetivo</span><span>+5%</span></div>' +
            '</div>';
        } else if (evidence.state === 'stale') {
          staleCount += 1;
          const sourceMs = Date.parse(String(evidence.updatedAt || ''));
          if (Number.isFinite(sourceMs)) latestUpdateMs = Math.max(latestUpdateMs, sourceMs);
          statusKind = 'stale';
          statusLabel = 'Cotización antigua';
          statusDetail = evidence.source ? 'Última fuente: ' + evidence.source : 'No se dibuja distancia sin precio actual verificable.';
          actualMarkup = '<span class="alert-price-value alert-price-muted">Dato no actual</span>';
        } else {
          unavailableCount += 1;
          statusKind = 'unavailable';
          statusLabel = 'Sin precio verificable';
          statusDetail = evidence.reason || 'No se puede calcular la distancia al objetivo.';
        }

        const safeSym = escapeHtml(sym);
        const noteSnippet = cfg.note
          ? '<p class="alert-note-snippet">' + escapeHtml(cfg.note) + '</p>'
          : '';
        const statusMarkup = '<span class="alert-state-chip alert-state-' + statusKind + '">' +
          escapeHtml(statusLabel) + '</span>';

        return '<article class="alert-visual-card">' +
          '<div class="alert-card-head">' +
            '<button type="button" data-vigilance-symbol="' + safeSym +
              '" class="alert-symbol-button">' + safeSym + '</button>' +
            statusMarkup +
          '</div>' +
          '<div class="alert-card-prices">' +
            '<div class="alert-price-cell"><span>Objetivo</span><strong>' +
              target.toFixed(2) + '</strong></div>' +
            '<div class="alert-price-cell"><span>Actual</span><strong>' +
              actualMarkup + '</strong></div>' +
            (statusKind === 'ready' || statusKind === 'reached'
              ? '<div class="alert-gap-reading">' + escapeHtml(statusDetail) + '</div>'
              : '<div class="alert-gap-reading alert-gap-reading-muted">' + escapeHtml(statusDetail) + '</div>') +
          '</div>' +
          gapMarkup +
          noteSnippet +
        '</article>';
      }).join('');

      if (summaryGridEl) {
        const metrics = [
          { label: 'Configuradas', value: entries.length, kind: 'configured' },
          { label: 'Objetivo alcanzado', value: reachedCount, kind: 'reached' },
          { label: 'Cotización antigua', value: staleCount, kind: 'stale' },
          { label: 'Sin precio', value: unavailableCount, kind: 'unavailable' }
        ];
        summaryGridEl.innerHTML = metrics.map((metric) =>
          '<div class="alert-summary-metric alert-summary-' + metric.kind + '">' +
            '<span>' + metric.label + '</span><strong>' + metric.value + '</strong></div>'
        ).join('');
      }

      const readyWidth = Math.floor((readyCount / entries.length) * 100);
      const staleWidth = Math.floor((staleCount / entries.length) * 100);
      const unavailableWidth = Math.max(0, 100 - readyWidth - staleWidth);
      if (stateBarEl) {
        stateBarEl.innerHTML =
          '<span class="alert-coverage-segment alert-coverage-ready bar-width-' + readyWidth + '"></span>' +
          '<span class="alert-coverage-segment alert-coverage-stale bar-width-' + staleWidth + '"></span>' +
          '<span class="alert-coverage-segment alert-coverage-unavailable bar-width-' + unavailableWidth + '"></span>';
        stateBarEl.setAttribute(
          'aria-label',
          'Cobertura de cotizaciones: ' + readyCount + ' actuales, ' +
            staleCount + ' antiguas y ' + unavailableCount + ' sin precio verificable.'
        );
      }
      if (stateLegendEl) {
        stateLegendEl.innerHTML =
          '<span><i class="alert-legend-dot alert-coverage-ready"></i>Actuales ' + readyCount + '</span>' +
          '<span><i class="alert-legend-dot alert-coverage-stale"></i>Antiguas ' + staleCount + '</span>' +
          '<span><i class="alert-legend-dot alert-coverage-unavailable"></i>Sin precio ' + unavailableCount + '</span>';
      }

      listEl.querySelectorAll('[data-vigilance-symbol]').forEach((button) => {
        button.addEventListener('click', () => {
          const symbol = button.getAttribute('data-vigilance-symbol') || '';
          selectActiveAsset(symbol, symbol);
        });
      });

      let coverageState = 'ready';
      if (readyCount === 0 && staleCount > 0 && unavailableCount === 0) {
        coverageState = 'stale';
      } else if (readyCount === 0 && unavailableCount > 0) {
        coverageState = 'not_comparable';
      } else if (readyCount + staleCount + unavailableCount < entries.length || staleCount > 0 || unavailableCount > 0) {
        coverageState = 'partial';
      }
      const summaryParts = [
        entries.length + ' alerta(s) configurada(s)',
        readyCount + ' con precio verificable',
        reachedCount + ' alcanzada(s)'
      ];
      if (staleCount) summaryParts.push(staleCount + ' con precio antiguo');
      if (unavailableCount) summaryParts.push(unavailableCount + ' sin precio verificable');
      renderDashboardDataStatus('price-alerts-coverage-status', {
        state: coverageState,
        source: 'Trading 212 / Yahoo Finance',
        updatedAt: latestUpdateMs > 0 ? new Date(latestUpdateMs).toISOString() : null,
        recordCount: entries.length,
        recordNoun: 'alerta',
        recordNounPlural: 'alertas',
        currency: currencies.size === 1 ? Array.from(currencies)[0] : null,
        requestedPeriod: 'Vigilancia de precios',
        hasPreviousData: readyCount + staleCount > 0,
        isStale: coverageState === 'stale',
        retryable: coverageState !== 'ready',
        reasonCodes: [
          ...(staleCount ? ['alert_quote_stale'] : []),
          ...(unavailableCount ? ['alert_quote_unavailable'] : [])
        ],
        summary: summaryParts.join(' · ') + '.'
      });
    }

    let activeEvolutionPeriod = '1M';
    let serverSnapshotsList = [];
    let serverSnapshotsRawList = [];
    let serverSnapshotsHistoryComplete = false;
    let serverSnapshotsHistoryPeriod = null;
    let serverSnapshotsLoading = false;
    let serverSnapshotsLastError = null;
    let serverSnapshotsNotConfiguredReason = null;
    let serverSnapshotsLastFetchedAt = 0;
    let serverSnapshotsPaginationLimited = false;
    let serverSnapshotsRequestSequence = 0;
    let neonServerConfigured = false;
    let neonStableIdentityConfigured = false;

    function detectCadenceModeNow(dateObj = new Date()) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid',
        weekday: 'short'
      }).formatToParts(dateObj);
      const wd = parts.find(p => p.type === 'weekday')?.value || 'Mon';
      const isWeekend = wd === 'Sat' || wd === 'Sun' || wd === 'sáb.' || wd === 'dom.';
      return isWeekend ? 'weekend_2h' : 'weekday_15m';
    }

    function formatMadridTimestamp(isoOrMs) {
      const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(String(isoOrMs || ''));
      if (!Number.isFinite(ms)) return '—';
      return new Date(ms).toLocaleString('es-ES', {
        timeZone: 'Europe/Madrid',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    function getSnapshotMs(s) {
      if (s?.capturedAt) {
        const p = Date.parse(String(s.capturedAt));
        if (Number.isFinite(p)) return p;
      }
      if (Number.isFinite(Number(s?.ts))) return Number(s.ts);
      if (s?.dayKey) {
        const p = Date.parse(`${s.dayKey}T12:00:00Z`);
        if (Number.isFinite(p)) return p;
      }
      return NaN;
    }

    function setEvolutionPeriod(period) {
      const requestedPeriod = String(period || '1M').toUpperCase();
      const supportedPeriods = new Set(['1D', '1W', '1M', '3M', '6M', '1Y']);
      activeEvolutionPeriod = supportedPeriods.has(requestedPeriod) ? requestedPeriod : '1M';
      document.querySelectorAll('.evo-p-btn').forEach((btn) => {
        const p = btn.getAttribute('data-evo-period');
        btn.className = (p === activeEvolutionPeriod)
          ? 'evo-p-btn px-2 py-0.5 rounded font-bold bg-amber-500 text-stone-950'
          : 'evo-p-btn px-2 py-0.5 rounded font-semibold text-slate-300 hover:text-white';
      });
      fetchServerSnapshots(activeEvolutionPeriod);
      renderSnapshotsAndEvolutionChart();
      const orders = Array.isArray(t212ActivityState.orders) ? t212ActivityState.orders : [];
      const dividends = Array.isArray(t212ActivityState.dividends) ? t212ActivityState.dividends : [];
      const transactions = Array.isArray(t212ActivityState.transactions) ? t212ActivityState.transactions : [];
      void renderPerformanceAttributionPanel(
        normalizeCurrencyCode(lastAccountCurrency || t212AccountState?.currency || ""),
        transactions,
        dividends,
        orders
      );
    }

    function isSnapshotPaginationResponseComplete(response = {}) {
      return Array.isArray(response?.snapshots) && response?.hasMore === false;
    }

    function isServerSnapshotHistoryComplete(state = {}, period = activeEvolutionPeriod) {
      return state?.paginationComplete === true &&
        state?.period === period &&
        state?.stableIdentityConfigured === true;
    }

    function hasCompleteServerSnapshotHistory(period = activeEvolutionPeriod) {
      return isServerSnapshotHistoryComplete({
        paginationComplete: serverSnapshotsHistoryComplete,
        period: serverSnapshotsHistoryPeriod,
        stableIdentityConfigured: neonStableIdentityConfigured
      }, period);
    }

    function buildSnapshotClientHeaders() {
      return { 'Content-Type': 'application/json' };
    }

    function toOptionalSnapshotNumber(value) {
      if (value === null || value === undefined) return null;
      if (typeof value !== 'number' && typeof value !== 'string') return null;
      if (typeof value === 'string' && value.trim() === '') return null;
      const number = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(number) ? number : null;
    }

    function hasUsableSnapshotTotal(snapshot = {}) {
      if (!snapshot || snapshot.dataStatus === 'error') return false;
      const total = toOptionalSnapshotNumber(snapshot.total);
      return total !== null && total >= 0;
    }

    async function fetchServerSnapshots(period = activeEvolutionPeriod) {
      const headers = buildSnapshotClientHeaders();
      const requestId = ++serverSnapshotsRequestSequence;
      const allRows = [];
      let offset = 0;
      let paginationComplete = false;
      let responseSeen = false;
      let fetchError = null;
      serverSnapshotsLoading = true;
      serverSnapshotsLastError = null;
      serverSnapshotsPaginationLimited = false;
      serverSnapshotsHistoryComplete = false;
      serverSnapshotsHistoryPeriod = period;
      // /api/snapshots admite hasta 5.000 filas por página. Diez páginas
      // cubren el histórico anual habitual de la cadencia de 15 minutos.
      // Si el límite se agota y quedan páginas, no se declara completa la serie.
      const pageLimit = 5000;
      const maxPages = 10;
      renderSnapshotsAndEvolutionChart();

      try {
        for (let page = 0; page < maxPages; page++) {
          const url = '/api/snapshots?period=' + encodeURIComponent(period) +
            '&limit=' + pageLimit + '&offset=' + offset;
          const res = await fetch(url, { headers, cache: 'no-store' });
          if (requestId !== serverSnapshotsRequestSequence) return null;

          let data = null;
          try { data = await res.json(); }
          catch (error) {
            fetchError = 'El servidor devolvió una respuesta de histórico no válida.';
            break;
          }
          if (requestId !== serverSnapshotsRequestSequence) return null;

          if (data?.configured === false) {
            neonServerConfigured = false;
            neonStableIdentityConfigured = false;
            serverSnapshotsNotConfiguredReason = String(
              data.error || 'Neon no está configurado para consultar el histórico persistido.'
            ).slice(0, 220);
            break;
          }
          if (!res.ok) {
            if (data?.configured === true) {
              neonServerConfigured = true;
              neonStableIdentityConfigured = data.stableIdentityConfigured === true;
            }
            fetchError = String(
              data?.error || 'No se pudo consultar el histórico (HTTP ' + res.status + ').'
            ).slice(0, 220);
            break;
          }
          if (data?.configured !== true) {
            fetchError = 'El servidor no ha confirmado que el histórico esté configurado.';
            break;
          }

          neonServerConfigured = true;
          neonStableIdentityConfigured = data.stableIdentityConfigured === true;
          serverSnapshotsNotConfiguredReason = null;
          if (!Array.isArray(data?.snapshots) || typeof data?.hasMore !== 'boolean') {
            fetchError = 'La respuesta del histórico no contiene una página y un indicador hasMore válidos.';
            break;
          }

          responseSeen = true;
          const batch = data.snapshots;
          allRows.push(...batch);
          if (isSnapshotPaginationResponseComplete(data)) {
            paginationComplete = true;
            break;
          }
          // Una respuesta hasMore=true debe contener una página completa.
          // Una página corta e inconsistente no equivale al final del histórico.
          if (batch.length < pageLimit) break;
          offset += batch.length;
        }

        if (requestId !== serverSnapshotsRequestSequence) return null;
        if (responseSeen) {
          const rowKey = (row, index) => String(
            row?.bucketAt || row?.capturedAt || row?.id || row?.ts || ('row-' + index)
          );
          const mergedRawRows = new Map(
            serverSnapshotsRawList.map((row, index) => [rowKey(row, index), row])
          );
          allRows.forEach((row, index) => mergedRawRows.set(rowKey(row, index), row));
          serverSnapshotsRawList = Array.from(mergedRawRows.values());
          serverSnapshotsList = serverSnapshotsRawList.filter(hasUsableSnapshotTotal);
        }

        serverSnapshotsHistoryComplete = paginationComplete;
        serverSnapshotsPaginationLimited = !paginationComplete &&
          responseSeen &&
          allRows.length >= pageLimit * maxPages;
        if (!fetchError && responseSeen && !paginationComplete && !serverSnapshotsPaginationLimited) {
          fetchError = 'La paginación del histórico terminó de forma inconsistente; no se declara completa.';
        }
        serverSnapshotsLastError = fetchError;
        serverSnapshotsLastFetchedAt = Date.now();
      } catch (error) {
        if (requestId === serverSnapshotsRequestSequence) {
          serverSnapshotsLastError = String(
            error?.message || 'Error de red al consultar el histórico persistido.'
          ).slice(0, 220);
          serverSnapshotsHistoryComplete = false;
          serverSnapshotsLastFetchedAt = Date.now();
        }
      } finally {
        if (requestId === serverSnapshotsRequestSequence) {
          serverSnapshotsLoading = false;
          renderSnapshotsAndEvolutionChart();
          renderPerformanceDashboard();
        }
      }
      return null;
    }

    async function persistSnapshotToServer(_snap) {
      // Las escrituras de snapshots en Neon las realiza el cron en servidor;
      // el navegador solo consulta /api/snapshots para leer la serie persistida.
      await fetchServerSnapshots(activeEvolutionPeriod);
    }

    function compactDailySnapshotsForHistory(list) {
      // Mantiene puntos recientes intactos y resume días anteriores a una muestra diaria de cierre
      const cutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
      const recent = [];
      const byDayOlder = new Map();

      for (const s of list) {
        const ms = getSnapshotMs(s);
        if (!Number.isFinite(ms)) continue;
        if (ms >= cutoffMs) {
          recent.push(s);
        } else {
          const dk = getMadridDayKey(new Date(ms));
          const prev = byDayOlder.get(dk);
          if (!prev || ms >= getSnapshotMs(prev)) {
            byDayOlder.set(dk, { ...s, compactedDaily: true });
          }
        }
      }

      return [...byDayOlder.values(), ...recent].sort((a, b) => getSnapshotMs(a) - getSnapshotMs(b));
    }

    function captureDailyPortfolioSnapshot(notify = false) {
      if (!t212AccountState || !t212AccountState.cash) {
        if (notify) showToast('Conecta Trading 212 para guardar una fotografía.', 'info');
        return;
      }

      const now = new Date();
      const dayKey = getMadridDayKey(now);
      const cadenceMode = detectCadenceModeNow(now);
      const acc = normalizeCurrencyCode(t212AccountState.currency || lastAccountCurrency || '');
      const total = toOptionalSnapshotNumber(t212AccountState.cash.total);
      const free = toOptionalSnapshotNumber(t212AccountState.cash.free);
      const rawInvested = toOptionalSnapshotNumber(t212AccountState.cash.invested);
      const invested = rawInvested !== null && rawInvested >= 0 ? rawInvested : null;
      const ppl = toOptionalSnapshotNumber(t212AccountState.cash.ppl);
      if (total === null || total < 0 || !acc) {
        if (notify) showToast('Valoración o divisa no disponible; no se guarda la fotografía.', 'info');
        return;
      }

      const missingSnapshotFields = [];
      if (free === null) missingSnapshotFields.push('efectivo disponible');
      if (invested === null) missingSnapshotFields.push('valor invertido');
      if (ppl === null) missingSnapshotFields.push('P&L no realizado');

      const snap = {
        dayKey,
        capturedAt: now.toISOString(),
        ts: now.getTime(),
        cadenceMode,
        currency: acc,
        total: Number(total.toFixed(2)),
        free: free !== null ? Number(free.toFixed(2)) : null,
        invested: invested !== null ? Number(invested.toFixed(2)) : null,
        ppl: ppl !== null ? Number(ppl.toFixed(2)) : null,
        dataStatus: missingSnapshotFields.length ? 'partial' : 'complete',
        source: notify ? 'manual' : 'sync',
        positionsCount: Array.isArray(lastDedupedPositions) ? lastDedupedPositions.length : 0
      };

      const existingIdx = dailySnapshotsList.findIndex(s => s.dayKey === dayKey);
      if (existingIdx >= 0) {
        dailySnapshotsList[existingIdx] = snap;
      } else {
        dailySnapshotsList.push(snap);
      }
      dailySnapshotsList = compactDailySnapshotsForHistory(dailySnapshotsList).slice(-MAX_DAILY_SNAPSHOTS);
      lastAutoSnapshotDayKey = dayKey;
      saveDailySnapshotsToStorage();
      persistSnapshotToServer(snap);
      renderSnapshotsAndEvolutionChart();

      if (notify) {
        showToast(`Fotografía registrada (${dayKey}: ${snap.total.toFixed(2)} ${acc})`, 'success');
      }
    }

    function getSnapshotPeriodStartMs(period, nowMs = Date.now()) {
      if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) return null;
      const periodDays = {
        "1D": 1,
        "1W": 7,
        "1M": 30,
        "3M": 90,
        "6M": 180,
        "1Y": 365
      };
      const requestedPeriod = String(period || "1M").toUpperCase();
      const days = periodDays[requestedPeriod] || periodDays["1M"];
      return nowMs - days * 24 * 60 * 60 * 1000;
    }

    function formatSnapshotDuration(durationMs) {
      if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0) return "—";
      const totalMinutes = Math.round(durationMs / 60000);
      if (totalMinutes < 60) return totalMinutes + "m";
      const totalHours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      const days = Math.floor(totalHours / 24);
      const hours = totalHours % 24;
      const parts = [];
      if (days) parts.push(days + "d");
      if (hours) parts.push(hours + "h");
      if (minutes && days === 0) parts.push(minutes + "m");
      return parts.join("") || "0m";
    }

    function summarizeSnapshotCoverage(periodRows, period, nowMs = Date.now()) {
      const rows = Array.isArray(periodRows)
        ? periodRows.filter((row) => Number.isFinite(row?._ms)).slice().sort((a, b) => a._ms - b._ms)
        : [];
      const requestedStartMs = getSnapshotPeriodStartMs(period, nowMs);
      const firstMs = rows.length ? rows[0]._ms : null;
      const lastMs = rows.length ? rows[rows.length - 1]._ms : null;
      const observedSpanMs = rows.length > 1 ? Math.max(0, lastMs - firstMs) : 0;
      const gaps = [];
      for (let index = 1; index < rows.length; index += 1) {
        const gap = rows[index]._ms - rows[index - 1]._ms;
        if (Number.isFinite(gap) && gap >= 0) gaps.push(gap);
      }
      gaps.sort((a, b) => a - b);
      const middle = Math.floor(gaps.length / 2);
      const medianIntervalMs = !gaps.length
        ? null
        : gaps.length % 2
          ? gaps[middle]
          : (gaps[middle - 1] + gaps[middle]) / 2;
      const openingLagMs = firstMs === null || requestedStartMs === null
        ? null
        : firstMs - requestedStartMs;
      const neonCount = rows.filter((row) => row._storageSource === "neon").length;
      const localCount = rows.filter((row) => row._storageSource !== "neon").length;

      return {
        sampleCount: rows.length,
        requestedStartMs,
        firstMs,
        lastMs,
        observedSpanMs,
        openingLagMs,
        medianIntervalMs,
        neonCount,
        localCount,
        openingCoverageComplete: rows.length >= 2 &&
          openingLagMs !== null &&
          openingLagMs <= 3 * 60 * 60 * 1000
      };
    }

    function filterSnapshotsByPeriod(list, period, baseCurrency, nowMs = Date.now()) {
      const targetCurrency = normalizeCurrencyCode(baseCurrency || '');
      if (!targetCurrency) return [];
      const sorted = [...list]
        .map(s => ({ ...s, _ms: getSnapshotMs(s) }))
        .filter(s => Number.isFinite(s._ms) &&
          hasUsableSnapshotTotal(s) &&
          normalizeCurrencyCode(s.currency || '') === targetCurrency)
        .sort((a, b) => a._ms - b._ms);

      const minMs = getSnapshotPeriodStartMs(period, nowMs);
      return minMs === null ? [] : sorted.filter(s => s._ms >= minMs);
    }

    function renderSnapshotsAndEvolutionChart() {
      const metaEl = document.getElementById('vigilance-snapshots-meta');
      const modeEl = document.getElementById('evo-storage-mode');
      const deltaLabelEl = document.getElementById('evo-period-delta-label');
      const deltaEl = document.getElementById('evo-period-delta');
      const prevCloseEl = document.getElementById('evo-prev-close-delta');
      const minMaxLabelEl = document.getElementById('evo-min-max-label');
      const minMaxEl = document.getElementById('evo-min-max');
      const lastUpdEl = document.getElementById('evo-last-updated');
      const listEl = document.getElementById('vigilance-snapshots-list');
      const canvas = document.getElementById('portfolio-evolution-canvas');

      const mergedMap = new Map();
      for (const s of dailySnapshotsList) {
        const key = s.bucketAt || s.capturedAt || s.dayKey || String(s.ts);
        mergedMap.set(key, { ...s, _storageSource: "local" });
      }
      for (const s of serverSnapshotsList) {
        const key = s.bucketAt || s.capturedAt || getMadridDayKey(new Date(s.capturedAt));
        mergedMap.set(key, {
          ...s,
          _storageSource: "neon",
          dayKey: getMadridDayKey(new Date(s.capturedAt))
        });
      }

      const allSnapshots = Array.from(mergedMap.values());
      const latestSnapshotCurrency = allSnapshots
        .slice()
        .sort((a, b) => getSnapshotMs(b) - getSnapshotMs(a))
        .map((snapshot) => normalizeCurrencyCode(snapshot.currency || ''))
        .find(Boolean) || '';
      const evolutionCurrency = normalizeCurrencyCode(
        t212AccountState?.currency || lastAccountCurrency || ''
      ) || latestSnapshotCurrency;
      const periodRows = filterSnapshotsByPeriod(allSnapshots, activeEvolutionPeriod, evolutionCurrency);
      const coverage = summarizeSnapshotCoverage(periodRows, activeEvolutionPeriod);
      const periodStartMs = getSnapshotPeriodStartMs(activeEvolutionPeriod);
      const isWithinActivePeriod = (snapshot) => {
        const timestamp = getSnapshotMs(snapshot);
        return Number.isFinite(timestamp) &&
          periodStartMs !== null &&
          timestamp >= periodStartMs;
      };
      const excludedServerErrorCount = serverSnapshotsRawList.filter((snapshot) =>
        snapshot?.dataStatus === 'error' && isWithinActivePeriod(snapshot)
      ).length;
      const excludedLocalErrorCount = dailySnapshotsList.filter((snapshot) =>
        snapshot?.dataStatus === 'error' && isWithinActivePeriod(snapshot)
      ).length;
      const excludedErrorCount = excludedServerErrorCount + excludedLocalErrorCount;
      const partialSnapshotCount = allSnapshots.filter((snapshot) => {
        if (snapshot?.dataStatus !== 'partial' || !isWithinActivePeriod(snapshot)) return false;
        const snapshotCurrency = normalizeCurrencyCode(snapshot?.currency || '');
        return !snapshotCurrency || snapshotCurrency === evolutionCurrency;
      }).length;
      let maxGapMs = 0;
      for (let index = 1; index < periodRows.length; index += 1) {
        maxGapMs = Math.max(maxGapMs, periodRows[index]._ms - periodRows[index - 1]._ms);
      }
      const hasLargeGap = maxGapMs > 3.5 * 60 * 60 * 1000;
      const latestPeriodMs = coverage.lastMs;
      const latestPeriodSnapshot = periodRows.length ? periodRows[periodRows.length - 1] : null;
      const freshnessLimitMs = latestPeriodSnapshot?.cadenceMode === 'weekend_2h'
        ? 6 * 60 * 60 * 1000
        : latestPeriodSnapshot?.cadenceMode === 'intraday_30m'
          ? 90 * 60 * 1000
          : 45 * 60 * 1000;
      const snapshotsAreStale = Number.isFinite(latestPeriodMs) &&
        latestPeriodMs > 0 &&
        Date.now() - latestPeriodMs > freshnessLimitMs;
      const serverHistoryComplete = hasCompleteServerSnapshotHistory(activeEvolutionPeriod);
      const hasAnyPeriodData = periodRows.length > 0 ||
        coverage.localCount > 0 ||
        coverage.neonCount > 0;
      let evolutionCoverageState = 'not_requested';
      let evolutionCoverageSummary = '';
      if (serverSnapshotsLoading) {
        evolutionCoverageState = 'loading';
        evolutionCoverageSummary = 'Consultando el histórico persistido de ' + activeEvolutionPeriod +
          '; se mantienen las muestras locales y la última lectura válida.';
      } else if (serverSnapshotsLastError) {
        evolutionCoverageState = 'error';
        evolutionCoverageSummary = serverSnapshotsLastError +
          (hasAnyPeriodData ? ' Se conserva la última serie válida disponible.' : '');
      } else if (!serverSnapshotsHistoryPeriod) {
        evolutionCoverageState = 'not_requested';
        evolutionCoverageSummary = 'El histórico de evolución todavía no se ha consultado.';
      } else if (!neonServerConfigured) {
        evolutionCoverageState = hasAnyPeriodData ? 'partial' : 'not_configured';
        evolutionCoverageSummary = hasAnyPeriodData
          ? 'Neon no está disponible. Se muestran únicamente las capturas locales o ya conservadas; no se confirma cobertura persistida.'
          : (serverSnapshotsNotConfiguredReason || 'Neon no está configurado y no hay capturas locales para este periodo.');
      } else if (excludedErrorCount > 0 || partialSnapshotCount > 0) {
        evolutionCoverageState = 'needs_reconciliation';
        evolutionCoverageSummary = excludedErrorCount + ' captura(s) con error y ' +
          partialSnapshotCount + ' captura(s) parciales detectadas. Los puntos inválidos se excluyen y no se consideran ceros.';
      } else if (!periodRows.length) {
        evolutionCoverageState = serverHistoryComplete ? 'empty' : 'partial';
        evolutionCoverageSummary = serverHistoryComplete
          ? 'Neon confirmó que no hay capturas válidas para ' + activeEvolutionPeriod + '.'
          : 'No hay muestras válidas, pero la consulta no confirmó el final del histórico.';
      } else if (!serverHistoryComplete || !coverage.openingCoverageComplete || hasLargeGap || serverSnapshotsPaginationLimited) {
        evolutionCoverageState = 'partial';
        const reasons = [];
        if (!serverSnapshotsHistoryComplete) reasons.push('paginación persistida incompleta');
        if (!neonStableIdentityConfigured) reasons.push('identidad estable de cuenta pendiente');
        if (!coverage.openingCoverageComplete) reasons.push('falta cobertura del inicio del periodo');
        if (hasLargeGap) reasons.push('hay huecos superiores a 3,5 horas');
        if (serverSnapshotsPaginationLimited) reasons.push('se alcanzó el límite de 50.000 capturas');
        evolutionCoverageSummary = 'Cobertura parcial de ' + activeEvolutionPeriod + ': ' +
          (reasons.join(' · ') || 'faltan muestras para confirmar el periodo completo') + '.';
      } else if (snapshotsAreStale) {
        evolutionCoverageState = 'stale';
        evolutionCoverageSummary = 'La última captura supera el intervalo de frescura esperado. Se conserva la serie, pero no se presenta como actual.';
      } else {
        evolutionCoverageState = 'ready';
        evolutionCoverageSummary = 'Cobertura inicial confirmada para ' + activeEvolutionPeriod +
          ' con identidad estable, paginación completa y ' + periodRows.length + ' muestras comparables.';
      }

      renderDashboardDataStatus('snapshot-evolution-coverage-status', {
        state: evolutionCoverageState,
        source: 'Neon ' + coverage.neonCount + ' · Local ' + coverage.localCount,
        updatedAt: Number.isFinite(latestPeriodMs) && latestPeriodMs > 0
          ? new Date(latestPeriodMs).toISOString()
          : null,
        recordCount: periodRows.length,
        recordNoun: 'muestra',
        recordNounPlural: 'muestras',
        currency: /^[A-Z]{3}$/.test(evolutionCurrency) ? evolutionCurrency : null,
        requestedPeriod: activeEvolutionPeriod,
        coveredFrom: coverage.firstMs ? new Date(coverage.firstMs).toISOString() : null,
        coveredTo: coverage.lastMs ? new Date(coverage.lastMs).toISOString() : null,
        hasPreviousData: hasAnyPeriodData,
        isStale: evolutionCoverageState === 'stale',
        retryable: ['error', 'partial', 'stale'].includes(evolutionCoverageState),
        reasonCodes: [
          ...(!serverHistoryComplete ? ['server_pagination_incomplete'] : []),
          ...(!neonStableIdentityConfigured && neonServerConfigured ? ['stable_identity_pending'] : []),
          ...(!coverage.openingCoverageComplete && periodRows.length ? ['period_opening_gap'] : []),
          ...(hasLargeGap ? ['snapshot_interval_gap'] : []),
          ...(excludedErrorCount ? ['snapshot_errors_excluded'] : []),
          ...(partialSnapshotCount ? ['partial_snapshots_present'] : []),
          ...(serverSnapshotsPaginationLimited ? ['snapshot_page_limit_reached'] : [])
        ],
        summary: evolutionCoverageSummary
      });
      const ccy = escapeHtml(evolutionCurrency || '—');
      const sourceSummary = `Neon ${coverage.neonCount} · Local ${coverage.localCount}`;
      const targetCadence = "Objetivo: 15m laborables / 2h fin de semana";
      const observedCadence = coverage.medianIntervalMs === null
        ? "Mediana: sin muestras"
        : "Mediana: ~" + formatSnapshotDuration(coverage.medianIntervalMs);

      if (modeEl) {
        const identityLabel = neonServerConfigured
          ? (neonStableIdentityConfigured ? "Neon · identidad estable" : "Neon · identidad T212")
          : "Neon no configurado";
        modeEl.innerHTML = [
          '<span class="evo-meta-chip">' + escapeHtml(identityLabel) + '</span>',
          '<span class="evo-meta-chip">' + escapeHtml(sourceSummary) + '</span>',
          '<span class="evo-meta-chip evo-meta-chip-muted">' + escapeHtml(targetCadence) + '</span>',
          '<span class="evo-meta-chip">' + escapeHtml(observedCadence) + '</span>'
        ].join('');
      }

      if (!periodRows.length) {
        if (deltaLabelEl) deltaLabelEl.textContent = "Variación";
        if (minMaxLabelEl) minMaxLabelEl.textContent = "Máx / Mín";
        if (metaEl) {
          metaEl.textContent = `Sin muestras en ${activeEvolutionPeriod} · ${sourceSummary}`;
          metaEl.className = "text-amber-300";
        }
        if (deltaEl) { deltaEl.textContent = '—'; deltaEl.className = 'font-bold text-slate-300'; }
        if (prevCloseEl) { prevCloseEl.textContent = '—'; prevCloseEl.className = 'font-bold text-slate-300'; }
        if (minMaxEl) minMaxEl.textContent = '—';
        if (lastUpdEl) lastUpdEl.textContent = '—';
        if (metaEl) metaEl.className = "text-amber-300";
      } else {
        const first = periodRows[0];
        const last = periodRows[periodRows.length - 1];
        const vals = periodRows.map(r => Number(r.total));
        const minV = Math.min(...vals);
        const maxV = Math.max(...vals);
        const absDelta = Number(last.total) - Number(first.total);
        const pctDelta = Number(first.total) > 0 ? (absDelta / Number(first.total)) * 100 : null;
        const dSign = absDelta >= 0 ? '+' : '';
        const pctStr = pctDelta !== null ? ` (${dSign}${pctDelta.toFixed(2)}%)` : '';
        const observedRange = periodRows.length > 1
          ? `${formatMadridTimestamp(first._ms)}–${formatMadridTimestamp(last._ms)} · ${formatSnapshotDuration(coverage.observedSpanMs)}`
          : formatMadridTimestamp(first._ms);
        const coverageLabel = coverage.openingCoverageComplete
          ? "cobertura inicial disponible"
          : "cobertura parcial; no representa todo el periodo";
        if (metaEl) {
          metaEl.textContent = `${periodRows.length} muestra(s) · ${activeEvolutionPeriod} · ${observedRange} · ${sourceSummary} · ${coverageLabel}`;
          metaEl.className = coverage.openingCoverageComplete ? "text-slate-400" : "text-amber-300";
        }
        if (deltaLabelEl) deltaLabelEl.textContent = coverage.openingCoverageComplete ? "Var. periodo" : "Var. muestras";
        if (minMaxLabelEl) minMaxLabelEl.textContent = coverage.openingCoverageComplete ? "Máx / Mín periodo" : "Máx / Mín disp.";
        if (deltaEl) {
          deltaEl.textContent = `${dSign}${absDelta.toFixed(2)} ${ccy}${pctStr}`;
          deltaEl.className = absDelta >= 0 ? 'font-bold text-emerald-400' : 'font-bold text-rose-400';
        }
        if (minMaxEl) minMaxEl.textContent = `${maxV.toFixed(0)} / ${minV.toFixed(0)} ${ccy}`;
        if (lastUpdEl) lastUpdEl.textContent = formatMadridTimestamp(last._ms);

        // Comparación frente al último punto del día anterior disponible
        const lastDayKey = getMadridDayKey(new Date(last._ms));
        const priorDayRows = periodRows.filter(r => getMadridDayKey(new Date(r._ms)) < lastDayKey);
        if (prevCloseEl) {
          if (priorDayRows.length) {
            const prevDayClose = Number(priorDayRows[priorDayRows.length - 1].total);
            const dayDiff = Number(last.total) - prevDayClose;
            const daySign = dayDiff >= 0 ? '+' : '';
            prevCloseEl.textContent = `${daySign}${dayDiff.toFixed(2)} ${ccy}`;
            prevCloseEl.className = dayDiff >= 0 ? 'font-bold text-emerald-400' : 'font-bold text-rose-400';
          } else {
            prevCloseEl.textContent = 'Sin día previo';
            prevCloseEl.className = 'font-bold text-slate-400';
          }
        }
      }

      if (listEl) {
        listEl.innerHTML = periodRows.length
          ? [...periodRows].reverse().slice(0, 10).map((s) => {
              const hasPpl = s.ppl !== null && s.ppl !== undefined && Number.isFinite(Number(s.ppl));
              const pSign = hasPpl && Number(s.ppl) >= 0 ? '+' : '';
              const pplClass = hasPpl ? (Number(s.ppl) >= 0 ? 'text-emerald-400' : 'text-rose-400') : 'text-slate-400';
              const pplLabel = hasPpl ? `P&L ${pSign}${Number(s.ppl).toFixed(2)}` : 'P&L —';
              const statusTag = s.dataStatus === 'partial' ? ' · Parcial' : '';
              const sourceLabel = s._storageSource === "neon" ? "NEON" : "LOCAL";
              return `<div class="flex items-center justify-between gap-2 px-2.5 py-1 rounded bg-term-card/80 border border-term-border/60">
                <span class="text-slate-300">${escapeHtml(formatMadridTimestamp(s._ms))} · ${sourceLabel}${escapeHtml(statusTag)}</span>
                <span class="font-bold text-white">${Number(s.total).toFixed(2)} ${escapeHtml(s.currency || '—')}</span>
                <span class="${pplClass}">${pplLabel}</span>
              </div>`;
            }).join('')
          : `<div class="text-slate-400">Aún no hay fotografías registradas en este periodo.</div>`;
      }

      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(280, Math.floor(rect.width || 520));
      const h = Math.max(120, Math.floor(rect.height || 160));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#121210';
      ctx.fillRect(0, 0, w, h);

      if (periodRows.length < 2) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px JetBrains Mono, monospace';
        const msg = periodRows.length === 1
          ? `1 muestra (${formatMadridTimestamp(periodRows[0]._ms)}: ${Number(periodRows[0].total).toFixed(2)}). Hacen falta al menos 2 muestras.`
          : 'Sin muestras suficientes en este periodo para trazar curva.';
        ctx.fillText(msg, 14, h / 2);
        return;
      }

      const vals = periodRows.map(s => Number(s.total)).filter(Number.isFinite);
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const pad = (maxV - minV) * 0.12 || 1;
      const lo = minV - pad;
      const hi = maxV + pad;

      const left = 12;
      const right = 58;
      const top = 12;
      const bot = 20;
      const pw = w - left - right;
      const ph = h - top - bot;

      ctx.strokeStyle = 'rgba(239, 234, 224, 0.08)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px JetBrains Mono, monospace';
      for (let i = 0; i <= 3; i++) {
        const y = top + (ph * i) / 3;
        const val = hi - ((hi - lo) * i) / 3;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(w - right, y);
        ctx.stroke();
        ctx.fillText(val.toFixed(0), w - right + 6, y + 3);
      }

      // Dibuja segmentos respetando huecos temporales (> 3.5 horas)
      const gapThresholdMs = 3.5 * 60 * 60 * 1000;
      const firstSnapshotMs = periodRows[0]._ms;
      const observedSpanMs = Math.max(1, periodRows[periodRows.length - 1]._ms - firstSnapshotMs);
      const isUp = vals[vals.length - 1] >= vals[0];
      ctx.strokeStyle = isUp ? '#10b981' : '#d49b42';
      ctx.lineWidth = 2;

      for (let i = 1; i < periodRows.length; i++) {
        const dtGap = periodRows[i]._ms - periodRows[i - 1]._ms;
        const x0 = left + pw * ((periodRows[i - 1]._ms - firstSnapshotMs) / observedSpanMs);
        const y0 = top + ph - ((Number(periodRows[i - 1].total) - lo) / (hi - lo)) * ph;
        const x1 = left + pw * ((periodRows[i]._ms - firstSnapshotMs) / observedSpanMs);
        const y1 = top + ph - ((Number(periodRows[i].total) - lo) / (hi - lo)) * ph;

        if (dtGap > gapThresholdMs) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x0, top + ph);
          ctx.lineTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x1, top + ph);
          ctx.closePath();
          ctx.fillStyle = isUp
            ? 'rgba(16, 185, 129, 0.10)'
            : 'rgba(212, 155, 66, 0.10)';
          ctx.fill();
          ctx.restore();

          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }

      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px JetBrains Mono, monospace';
      ctx.fillText(formatMadridTimestamp(periodRows[0]._ms), left, h - 5);
      const endLbl = formatMadridTimestamp(periodRows[periodRows.length - 1]._ms);
      ctx.fillText(endLbl, Math.max(left, w - right - 68), h - 5);
    }

    function refreshVigilancePanel() {
      evaluateAndRenderPriceAlerts();
      renderSnapshotsAndEvolutionChart();
      renderMarketHoursGrid();
    }

    const MARKET_SESSIONS_FALLBACK = [
      { key: 'BME', name: 'Bolsa Madrid (BME)', tvPrefix: 'BME:', timeZone: 'Europe/Madrid', startMinutes: 540, endMinutes: 1050 },
      { key: 'XETRA', name: 'XETRA / Fráncfort', tvPrefix: 'XETR:', timeZone: 'Europe/Berlin', startMinutes: 540, endMinutes: 1050 },
      { key: 'LSE', name: 'Londres (LSE)', tvPrefix: 'LSE:', timeZone: 'Europe/London', startMinutes: 480, endMinutes: 990 },
      { key: 'US', name: 'Wall Street (NYSE/NASDAQ)', tvPrefix: 'NYSE:', timeZone: 'America/New_York', startMinutes: 570, endMinutes: 960 }
    ];

    function getMarketSessions() {
      const sessions = window.AetherTermMarketHours?.marketSessions;
      return Array.isArray(sessions) && sessions.length
        ? sessions
        : MARKET_SESSIONS_FALLBACK;
    }

    function getMarketSessionStatusNow(session, now = new Date()) {
      const evaluator = window.AetherTermMarketHours?.getMarketSessionStatusNow;
      if (typeof evaluator === 'function') return evaluator(session, now);
      return {
        open: false,
        state: 'loading',
        label: 'Horario local no disponible'
      };
    }

    function getPositionMarketBadgeHtml(tvSymbol) {
      const symbol = String(tvSymbol || '').toUpperCase();
      const sessions = getMarketSessions();
      const matched = sessions.find((session) =>
        symbol.startsWith(session.tvPrefix) ||
        (session.tvPrefix === 'NYSE:' && symbol.startsWith('NASDAQ:'))
      );
      if (!matched) return '';
      const status = getMarketSessionStatusNow(matched);
      const classes = status.open
        ? 'text-emerald-400 border-emerald-500/30 bg-emerald-950/30'
        : 'text-slate-400 border-term-border bg-term-bg';
      const label = status.open ? 'Horario habitual' :
        status.state === 'weekend' ? 'Fin de semana' : 'Fuera de horario';
      const title = matched.name + ' · ' + (status.scheduleLabel || matched.timeZone) +
        '. No se verifican festivos ni cierres especiales.';
      return '<span title="' + escapeHtml(title) +
        '" class="px-1 py-0.2 rounded text-[10px] font-mono border ' + classes + '">' +
        escapeHtml(matched.key) + ': ' + escapeHtml(label) + '</span>';
    }

    let lastMarketHoursRenderMinute = null;

    function renderMarketHoursGrid() {
      const grid = document.getElementById('market-hours-grid');
      const updated = document.getElementById('markets-schedule-updated');
      if (!grid) return;
      const now = new Date();
      if (updated) {
        updated.textContent = 'MAD ' +
          now.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour12: false });
      }
      const currentMinute = Math.floor(now.getTime() / 60000);
      if (lastMarketHoursRenderMinute === currentMinute) return;
      lastMarketHoursRenderMinute = currentMinute;
      grid.innerHTML = getMarketSessions().map((session) => {
        const status = getMarketSessionStatusNow(session, now);
        const dotClass = status.open ? 'bg-emerald-400' : 'bg-slate-500';
        const textClass = status.open ? 'text-emerald-300 font-bold' : 'text-slate-400';
        const tooltip = session.name + ' · ' + (status.scheduleLabel || session.timeZone) +
          '. Horario regular; no verifica festivos, cierres anticipados ni subastas.';
        return '<div title="' + escapeHtml(tooltip) +
          '" class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-2.5 py-1.5 rounded-lg bg-term-card border border-term-border/70 min-w-0">' +
          '<span class="flex items-center gap-1.5 text-slate-200 min-w-0 truncate">' +
          '<span class="w-1.5 h-1.5 shrink-0 rounded-full ' + dotClass + '"></span>' +
          '<span class="truncate">' + escapeHtml(session.name) + '</span></span>' +
          '<span class="' + textClass + ' text-right min-w-0">' + escapeHtml(status.label) + '</span>' +
          '</div>';
      }).join('');
    }


    function triggerFileDownload(filename, content, mimeType) {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function escapeCsvCell(val) {
      const s = String(val ?? '');
      if (/[";,\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    }

    function escapeCsvSpreadsheetTextCell(value) {
      const raw = String(value ?? '');
      const safe = /^\s*[=+\-@]/.test(raw) ? "'" + raw : raw;
      return escapeCsvCell(safe);
    }

    function getLocalBackupRecordCount() {
      const counts = [
        favoriteSymbolsSet?.size || 0,
        Object.keys(assetNotesMap || {}).length,
        triggeredAlertKeysSet?.size || 0,
        Array.isArray(dailySnapshotsList) ? dailySnapshotsList.length : 0,
        Array.isArray(tickerTapeItems) ? tickerTapeItems.length : 0,
        Object.keys(symbolOverrides || {}).length
      ];
      return counts.reduce((total, count) => total + count, 0);
    }

    function countNormalizedBackupEntries(backup = {}) {
      return [
        Array.isArray(backup.favorites) ? backup.favorites.length : 0,
        backup.assetNotes && typeof backup.assetNotes === 'object' ? Object.keys(backup.assetNotes).length : 0,
        Array.isArray(backup.triggeredAlerts) ? backup.triggeredAlerts.length : 0,
        Array.isArray(backup.dailySnapshots) ? backup.dailySnapshots.length : 0,
        Array.isArray(backup.tickerTape) ? backup.tickerTape.length : 0,
        backup.symbolOverrides && typeof backup.symbolOverrides === 'object' ? Object.keys(backup.symbolOverrides).length : 0
      ].reduce((total, count) => total + count, 0);
    }

    function setBackupCoverageStatus(state, summary, metadata = {}) {
      const existingCount = getLocalBackupRecordCount();
      return renderDashboardDataStatus('backup-status-summary', {
        state,
        source: metadata.source || 'Navegador · almacenamiento local',
        updatedAt: metadata.updatedAt || new Date().toISOString(),
        recordCount: Object.prototype.hasOwnProperty.call(metadata, 'recordCount')
          ? metadata.recordCount
          : null,
        recordNoun: metadata.recordNoun || 'elemento',
        recordNounPlural: metadata.recordNounPlural || 'elementos',
        currency: metadata.currency || null,
        requestedPeriod: metadata.requestedPeriod || 'Copia y exportaciones',
        hasPreviousData: typeof metadata.hasPreviousData === 'boolean'
          ? metadata.hasPreviousData
          : existingCount > 0,
        isStale: metadata.isStale === true,
        retryable: typeof metadata.retryable === 'boolean' ? metadata.retryable : null,
        reasonCodes: Array.isArray(metadata.reasonCodes) ? metadata.reasonCodes : [],
        summary
      });
    }

    function escapeCsvSafeDataCell(value) {
      if (typeof value === 'number' && Number.isFinite(value)) return escapeCsvCell(value);
      const raw = String(value ?? '');
      if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim())) return escapeCsvCell(raw);
      return escapeCsvSpreadsheetTextCell(raw);
    }

    function exportBackupJson() {
      const payload = {
        app: 'AetherTerm-Global',
        version: 'v1.13.0',
        exportedAt: new Date().toISOString(),
        favorites: Array.from(favoriteSymbolsSet),
        assetNotes: assetNotesMap,
        triggeredAlerts: Array.from(triggeredAlertKeysSet),
        dailySnapshots: dailySnapshotsList,
        tickerTape: tickerTapeItems,
        symbolOverrides: symbolOverrides
      };
      const dayKey = getMadridDayKey();
      try {
        triggerFileDownload('aetherterm-backup-' + dayKey + '.json', JSON.stringify(payload, null, 2), 'application/json');
        const recordCount = countNormalizedBackupEntries(payload);
        setBackupCoverageStatus(
          'ready',
          'Copia JSON local descargada: ' + payload.favorites.length + ' favoritos, ' +
            Object.keys(payload.assetNotes).length + ' notas, ' + payload.triggeredAlerts.length +
            ' alertas, ' + payload.dailySnapshots.length + ' fotos, ' + payload.tickerTape.length +
            ' símbolos de tira y ' + Object.keys(payload.symbolOverrides).length +
            ' equivalencias. No incluye credenciales, historial del servidor ni snapshots persistidos en Neon.',
          {
            recordCount,
            recordNoun: 'elemento',
            recordNounPlural: 'elementos',
            requestedPeriod: 'JSON local',
            hasPreviousData: recordCount > 0
          }
        );
        showToast('Copia de seguridad JSON descargada.', 'success');
      } catch (error) {
        setBackupCoverageStatus('error', 'No se pudo generar la copia JSON local. No se ha confirmado ningún archivo descargado.', {
          recordCount: getLocalBackupRecordCount(),
          requestedPeriod: 'JSON local',
          retryable: true
        });
        showToast('No se pudo generar la copia de seguridad JSON.', 'error');
      }
    }

    async function handleImportBackupJson(ev) {
      const file = ev?.target?.files?.[0];
      if (!file) return;
      setBackupCoverageStatus('loading', 'Validando la copia JSON local. Todavía no se ha aplicado ningún cambio.', {
        recordCount: getLocalBackupRecordCount(),
        requestedPeriod: 'Importación JSON',
        hasPreviousData: getLocalBackupRecordCount() > 0
      });
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const normalizeBackupImportPayload = window.normalizeBackupImportPayload;
        if (typeof normalizeBackupImportPayload !== 'function') {
          setBackupCoverageStatus('error', 'No se pudo cargar el normalizador de copias; el archivo no se ha aplicado.', {
            recordCount: getLocalBackupRecordCount(), requestedPeriod: 'Importación JSON', retryable: true
          });
          showToast('No se ha podido cargar el normalizador de copias de seguridad.', 'error');
          return;
        }
        const normalizedBackup = normalizeBackupImportPayload(parsed, MAX_DAILY_SNAPSHOTS);
        if (!normalizedBackup.ok) {
          setBackupCoverageStatus('error', 'El JSON no tiene una estructura de copia compatible (' + String(normalizedBackup.reason || 'formato no válido') + '). No se han importado datos.', {
            recordCount: getLocalBackupRecordCount(), requestedPeriod: 'Importación JSON', retryable: false
          });
          showToast('Archivo JSON no válido.', 'info');
          return;
        }
        const backup = normalizedBackup.data;
        
        if (Array.isArray(backup.favorites)) {
          favoriteSymbolsSet = new Set(backup.favorites.map(s => String(s).toUpperCase()));
          saveFavoritesToStorage();
        }
        if (backup.assetNotes && typeof backup.assetNotes === 'object' && !Array.isArray(backup.assetNotes)) {
          assetNotesMap = backup.assetNotes;
          saveAssetNotesToStorage();
        }
        if (Array.isArray(backup.triggeredAlerts)) {
          triggeredAlertKeysSet = new Set(backup.triggeredAlerts.map(String));
          saveTriggeredAlertsToStorage();
        }
        if (Array.isArray(backup.dailySnapshots)) {
          dailySnapshotsList = backup.dailySnapshots.slice(-MAX_DAILY_SNAPSHOTS);
          saveDailySnapshotsToStorage();
        }
        if (Array.isArray(backup.tickerTape) && backup.tickerTape.length) {
          tickerTapeItems = backup.tickerTape;
          saveTickerTapeConfig();
          renderDynamicTickerTape();
        }
        if (backup.symbolOverrides && typeof backup.symbolOverrides === 'object' && !Array.isArray(backup.symbolOverrides)) {
          symbolOverrides = backup.symbolOverrides;
          try { localStorage.setItem(SYMBOL_OVERRIDES_STORAGE, JSON.stringify(symbolOverrides)); } catch (e) {}
        }

        renderQuickAssetsBar();
        updateActiveAssetDossier();
        refreshVigilancePanel();
        const importedCount = countNormalizedBackupEntries(backup);
        setBackupCoverageStatus(
          'ready',
          'Copia local restaurada desde ' + String(file.name || 'archivo JSON').slice(0, 100) +
            ': ' + importedCount + ' elementos compatibles aplicados. La importación solo actualiza datos locales; no modifica Trading 212 ni restaura datos persistidos en Neon.',
          { source: 'Archivo JSON local', recordCount: importedCount, recordNoun: 'elemento', recordNounPlural: 'elementos', requestedPeriod: 'Importación JSON', hasPreviousData: importedCount > 0 }
        );
        showToast('Copia de seguridad restaurada.', 'success');
      } catch (e) {
        setBackupCoverageStatus('error', 'No se pudo leer o aplicar el archivo JSON. Los datos locales anteriores se conservan; revisa que el archivo sea una copia válida.', {
          recordCount: getLocalBackupRecordCount(), requestedPeriod: 'Importación JSON', hasPreviousData: getLocalBackupRecordCount() > 0, retryable: true
        });
        showToast('No se pudo leer el archivo JSON.', 'info');
      } finally {
        ev.target.value = '';
      }
    }

    function exportPositionsCsv() {
      if (!lastDedupedPositions.length) {
        const summaryTimestamp = Date.parse(String(lastT212SummaryAt || ''));
        const summaryIsStale = !Number.isFinite(summaryTimestamp) ||
          Date.now() - summaryTimestamp > PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS;
        const confirmedEmpty = Boolean(t212AccountState && Array.isArray(t212AccountState.positions));
        const emptyState = confirmedEmpty ? (summaryIsStale ? 'stale' : 'empty') : 'not_requested';
        setBackupCoverageStatus(
          emptyState,
          confirmedEmpty
            ? summaryIsStale
              ? 'La última lectura de Trading 212 confirmó cero posiciones, pero supera el intervalo de frescura esperado; no se presenta como cartera actual.'
              : 'Trading 212 ha confirmado cero posiciones abiertas; no se ha generado un CSV de cartera.'
            : 'No hay una lectura confirmada de posiciones abiertas; no se presenta la ausencia como una cartera vacía.',
          { source: 'Trading 212', recordCount: confirmedEmpty ? 0 : null, updatedAt: lastT212SummaryAt, requestedPeriod: 'CSV de cartera', hasPreviousData: false, isStale: summaryIsStale, retryable: summaryIsStale }
        );
        showToast('No hay posiciones abiertas para exportar.', 'info');
        return;
      }
      const acc = normalizeCurrencyCode(lastAccountCurrency);
      if (!/^[A-Z]{3}$/.test(acc)) {
        setBackupCoverageStatus('not_comparable', 'Hay posiciones, pero falta una divisa base válida de la cuenta; no se ha generado un CSV con importes ambiguos.', {
          source: 'Trading 212',
          recordCount: lastDedupedPositions.length,
          recordNoun: 'posición',
          recordNounPlural: 'posiciones',
          updatedAt: lastT212SummaryAt,
          requestedPeriod: 'CSV de cartera',
          hasPreviousData: true
        });
        showToast('No se puede exportar: falta una divisa base válida de la cuenta.', 'info');
        return;
      }
      const totalVal = lastDedupedPositions.reduce((sum, p) => {
        const v = detectPositionMetricsSafeVal(p, acc);
        return v !== null ? sum + v : sum;
      }, 0);
      const header = ['Ticker', 'SimboloTV', 'Cantidad', 'PrecioMedio', 'PrecioActual', 'Divisa', `Valor_${acc}`, 'PesoPct', `Resultado_${acc}`];
      const rows = lastDedupedPositions.map((p) => {
        const m = computePositionMetrics(p, totalVal, acc);
        return [
          p.short || p.ticker,
          p.tvSymbol,
          m.qty,
          m.avg,
          m.cur,
          m.unitCcy || acc,
          m.val !== null ? m.val.toFixed(2) : '',
          m.weight !== null ? m.weight.toFixed(2) : '',
          m.ppl.toFixed(2)
        ].map(escapeCsvSafeDataCell).join(';');
      });
      const csv = [header.map(escapeCsvCell).join(';'), ...rows].join('\n');
      triggerFileDownload(`t212-posiciones-${getMadridDayKey()}.csv`, csv, 'text/csv;charset=utf-8;');
      const unvaluedCount = lastDedupedPositions.filter((position) =>
        detectPositionMetricsSafeVal(position, acc) === null
      ).length;
      const summaryTimestamp = Date.parse(String(lastT212SummaryAt || ''));
      const summaryIsStale = !Number.isFinite(summaryTimestamp) ||
        Date.now() - summaryTimestamp > PERFORMANCE_ATTRIBUTION_TERMINAL_MAX_AGE_MS;
      const positionCoverageState = unvaluedCount
        ? 'partial'
        : summaryIsStale ? 'stale' : 'ready';
      setBackupCoverageStatus(
        positionCoverageState,
        'CSV de cartera descargado con ' + lastDedupedPositions.length + ' posiciones en ' + acc + '.' +
          (unvaluedCount ? ' ' + unvaluedCount + ' no tienen valoración comparable y sus celdas quedan vacías.' : '') +
          (summaryIsStale ? ' La lectura de cuenta es antigua o no tiene hora verificable.' : ''),
        {
          source: 'Trading 212',
          recordCount: lastDedupedPositions.length,
          recordNoun: 'posición',
          recordNounPlural: 'posiciones',
          currency: acc,
          updatedAt: lastT212SummaryAt,
          requestedPeriod: 'Cartera actual',
          hasPreviousData: true,
          isStale: summaryIsStale,
          retryable: summaryIsStale || unvaluedCount > 0
        }
      );
      showToast('CSV de cartera descargado.', 'success');
    }

    function getT212HistorySectionExportCoverage(section) {
      const rows = Array.isArray(t212ActivityState[section]) ? t212ActivityState[section] : [];
      const complete = t212ActivityState.doneSections?.[section] === true;
      const updatedAtMs = Number(t212ActivityState.updatedAt || 0);
      const hasUpdatedAt = Number.isFinite(updatedAtMs) && updatedAtMs > 0;
      const errorMessage = String(t212ActivityState.sectionErrors?.[section] || '').trim();
      const hasError = Boolean(errorMessage);
      const hasAttempt = hasUpdatedAt || t212ActivityState.loadingInProgress === true ||
        rows.length > 0 || hasError;
      const isStale = hasUpdatedAt &&
        Date.now() - updatedAtMs > T212_HISTORY_CACHE_TTL_MS;
      let state = 'not_requested';
      if (hasError) state = 'error';
      else if (complete) state = isStale ? 'stale' : (rows.length ? 'ready' : 'empty');
      else if (hasAttempt) state = 'partial';

      return {
        state,
        complete,
        hasAttempt,
        hasError,
        isStale,
        errorMessage,
        updatedAt: hasUpdatedAt ? new Date(updatedAtMs).toISOString() : null,
        recordCount: rows.length
      };
    }

    function exportDividendsCsv() {
      const divs = Array.isArray(t212ActivityState.dividends) ? t212ActivityState.dividends : [];
      if (!divs.length) {
        const sectionCoverage = getT212HistorySectionExportCoverage('dividends');
        const emptySummary = sectionCoverage.state === 'empty'
          ? 'Trading 212 ha confirmado que no hay distribuciones en el historial consultado.'
          : sectionCoverage.state === 'not_requested'
            ? 'El historial de dividendos todavía no se ha consultado; no se confirma un CSV vacío.'
            : sectionCoverage.state === 'error'
              ? 'La última consulta del historial de dividendos falló: ' + sectionCoverage.errorMessage
              : sectionCoverage.state === 'stale'
                ? 'El último historial completo de dividendos es antiguo; se conserva como referencia, pero no se presenta como actual.'
                : 'El historial de dividendos no está completo; no se confirma un CSV vacío.';
        setBackupCoverageStatus(sectionCoverage.state, emptySummary, {
          source: 'Trading 212',
          recordCount: sectionCoverage.state === 'empty' ? 0 : null,
          updatedAt: sectionCoverage.updatedAt,
          requestedPeriod: 'Historial de dividendos',
          hasPreviousData: false,
          isStale: sectionCoverage.isStale,
          retryable: ['error', 'partial', 'stale'].includes(sectionCoverage.state)
        });
        showToast('No hay dividendos confirmados para exportar.', 'info');
        return;
      }
      const accountCcy = normalizeCurrencyCode(lastAccountCurrency || t212AccountState?.currency || '');
      if (!/^[A-Z]{3}$/.test(accountCcy)) {
        setBackupCoverageStatus('not_comparable', 'Hay distribuciones en el historial, pero falta una divisa base válida de la cuenta; no se han generado importes convertidos.', {
          source: 'Trading 212',
          recordCount: divs.length,
          recordNoun: 'distribución',
          recordNounPlural: 'distribuciones',
          requestedPeriod: 'Historial de dividendos',
          hasPreviousData: true
        });
        showToast('No se puede exportar: falta una divisa base válida de la cuenta.', 'info');
        return;
      }
      const header = ['FechaPago', 'Ticker', 'Cantidad', 'Importe', 'Divisa', 'ImporteDivisaCuenta', 'DivisaCuenta'];
      const rows = divs.map((d) => {
        const converted = convertDividendAmountToAccountCurrency(d, accountCcy, 'NET');
        return [
          d.paidOn || '',
          d.short || d.ticker || '',
          d.quantity ?? '',
          d.amount ?? '',
          d.currency || '',
          converted !== null && Number.isFinite(converted) ? converted.toFixed(2) : '',
          accountCcy
        ].map(escapeCsvSafeDataCell).join(';');
      });
      const csv = [header.map(escapeCsvCell).join(';'), ...rows].join('\n');
      triggerFileDownload(`t212-dividendos-${getMadridDayKey()}.csv`, csv, 'text/csv;charset=utf-8;');
      const unconvertedCount = divs.filter((dividend) =>
        convertDividendAmountToAccountCurrency(dividend, accountCcy, 'NET') === null
      ).length;
      const sectionCoverage = getT212HistorySectionExportCoverage('dividends');
      const partial = !sectionCoverage.complete || unconvertedCount > 0;
      const coverageState = sectionCoverage.state === 'error'
        ? 'error'
        : partial ? 'partial' : sectionCoverage.state;
      const reasons = [];
      if (!sectionCoverage.complete) reasons.push('paginación sin confirmar');
      if (unconvertedCount) reasons.push(unconvertedCount + ' importes no convertibles');
      if (sectionCoverage.isStale) reasons.push('última lectura antigua');
      if (sectionCoverage.errorMessage) reasons.push('fallo en la última consulta: ' + sectionCoverage.errorMessage);
      setBackupCoverageStatus(
        coverageState,
        'CSV de dividendos descargado con ' + divs.length + ' registros en ' + accountCcy +
          (reasons.length ? '; cobertura: ' + reasons.join(' · ') + '. Las celdas no convertibles quedan vacías.' : '. Historial completo y conversiones disponibles.'),
        {
          recordCount: divs.length,
          source: 'Trading 212',
          recordNoun: 'distribución',
          recordNounPlural: 'distribuciones',
          currency: accountCcy,
          updatedAt: sectionCoverage.updatedAt,
          requestedPeriod: 'Historial de dividendos',
          hasPreviousData: true,
          isStale: sectionCoverage.isStale,
          retryable: ['error', 'partial', 'stale'].includes(coverageState)
        }
      );
      showToast('CSV de dividendos descargado.', 'success');
    }

    function exportOrdersCsv() {
      const orders = Array.isArray(t212ActivityState.orders) ? t212ActivityState.orders : [];
      if (!orders.length) {
        const sectionCoverage = getT212HistorySectionExportCoverage('orders');
        const emptySummary = sectionCoverage.state === 'empty'
          ? 'Trading 212 ha confirmado que no hay órdenes en el historial consultado.'
          : sectionCoverage.state === 'not_requested'
            ? 'El historial de órdenes todavía no se ha consultado; no se confirma un CSV vacío.'
            : sectionCoverage.state === 'error'
              ? 'La última consulta del historial de órdenes falló: ' + sectionCoverage.errorMessage
              : sectionCoverage.state === 'stale'
                ? 'El último historial completo de órdenes es antiguo; se conserva como referencia, pero no se presenta como actual.'
                : 'El historial de órdenes no está completo; no se confirma un CSV vacío.';
        setBackupCoverageStatus(sectionCoverage.state, emptySummary, {
          source: 'Trading 212',
          recordCount: sectionCoverage.state === 'empty' ? 0 : null,
          updatedAt: sectionCoverage.updatedAt,
          requestedPeriod: 'Historial de órdenes',
          hasPreviousData: false,
          isStale: sectionCoverage.isStale,
          retryable: ['error', 'partial', 'stale'].includes(sectionCoverage.state)
        });
        showToast('No hay órdenes confirmadas para exportar.', 'info');
        return;
      }
      const header = ['Fecha', 'Ticker', 'Tipo', 'Estado', 'Cantidad', 'PrecioEjecucion', 'ImporteNeto', 'Divisa'];
      const rows = orders.map((o) => [
        o.createdAt || '',
        o.short || o.ticker || '',
        o.type || '',
        o.status || '',
        o.quantity ?? '',
        o.fillPrice ?? '',
        o.fillCost ?? '',
        o.currency || ''
      ].map(escapeCsvSafeDataCell).join(';'));
      const csv = [header.map(escapeCsvCell).join(';'), ...rows].join('\n');
      triggerFileDownload(`t212-ordenes-${getMadridDayKey()}.csv`, csv, 'text/csv;charset=utf-8;');
      const sectionCoverage = getT212HistorySectionExportCoverage('orders');
      setBackupCoverageStatus(
        sectionCoverage.state,
        'CSV de órdenes descargado con ' + orders.length + ' registros. ' +
          (sectionCoverage.state === 'ready'
            ? 'La sección está completa.'
            : sectionCoverage.state === 'error'
              ? 'La última consulta notificó un error: ' + sectionCoverage.errorMessage
              : sectionCoverage.state === 'stale'
                ? 'La última lectura completa es antigua.'
                : sectionCoverage.state === 'not_requested'
                  ? 'La fuente no ha confirmado la consulta.'
                  : 'Trading 212 todavía no ha confirmado el final de la sección.'),
        {
          source: 'Trading 212',
          recordCount: orders.length,
          recordNoun: 'orden',
          recordNounPlural: 'órdenes',
          updatedAt: sectionCoverage.updatedAt,
          requestedPeriod: 'Historial de órdenes',
          hasPreviousData: true,
          isStale: sectionCoverage.isStale,
          retryable: ['error', 'partial', 'stale'].includes(sectionCoverage.state)
        }
      );
      showToast('CSV de órdenes descargado.', 'success');
    }



    function loadAssetExtrasFromStorage() {
      try {
        const favs = JSON.parse(localStorage.getItem(FAVORITES_STORAGE) || '[]');
        favoriteSymbolsSet = new Set(Array.isArray(favs) ? favs.map(s => String(s).toUpperCase()) : []);
      } catch (e) {
        favoriteSymbolsSet = new Set();
      }
      try {
        assetNotesMap = JSON.parse(localStorage.getItem(ASSET_NOTES_STORAGE) || '{}') || {};
      } catch (e) {
        assetNotesMap = {};
      }
    }

    function saveFavoritesToStorage() {
      try { localStorage.setItem(FAVORITES_STORAGE, JSON.stringify(Array.from(favoriteSymbolsSet))); } catch (e) {}
    }

    function saveAssetNotesToStorage() {
      try { localStorage.setItem(ASSET_NOTES_STORAGE, JSON.stringify(assetNotesMap)); } catch (e) {}
    }

    function isSymbolFavorite(sym) {
      return favoriteSymbolsSet.has(String(sym || '').toUpperCase());
    }

    function toggleFavoriteActiveAsset() {
      const sym = String(appState.activeSymbol || '').toUpperCase();
      if (!sym) return;
      if (favoriteSymbolsSet.has(sym)) {
        favoriteSymbolsSet.delete(sym);
        showToast(`Quitado de favoritos: ${sym}`, 'info');
      } else {
        favoriteSymbolsSet.add(sym);
        showToast(`Añadido a favoritos: ${sym}`, 'success');
      }
      saveFavoritesToStorage();
      renderQuickAssetsBar();
      updateActiveAssetDossier();
    }

    function addActiveAssetToTickerTape() {
      const sym = normalizeTvSymbolForWidgets(appState.activeSymbol);
      const label = (appState.activeNewsQuery || sym.split(':').pop() || sym).toUpperCase().slice(0, 14);
      if (tickerTapeItems.some(it => normalizeTvSymbolForWidgets(it.proName) === sym)) {
        showToast(`${label} ya está en la tira superior.`, 'info');
        return;
      }
      tickerTapeItems.unshift({ description: label, proName: sym });
      saveTickerTapeConfig();
      renderDynamicTickerTape();
      showToast(`Añadido ${label} (${sym}) a la tira superior`, 'success');
    }

    function toggleDossierDetails() {
      dossierExpanded = !dossierExpanded;
      const drawer = document.getElementById('dossier-details-drawer');
      const btn = document.getElementById('btn-toggle-dossier-details');
      if (drawer) drawer.classList.toggle('hidden', !dossierExpanded);
      if (btn) btn.textContent = dossierExpanded ? 'Ocultar' : 'Detalle';
    }

    function setDossierTab(tab) {
      activeDossierTab = tab;
      ['POS', 'NOTES', 'CAT'].forEach(k => {
        const btn = document.getElementById(`dtab-${k.toLowerCase()}`);
        const pane = document.getElementById(`dossier-pane-${k.toLowerCase()}`);
        if (btn) {
          btn.className = (k === tab)
            ? 'px-2.5 py-1 rounded font-bold bg-amber-500 text-stone-950'
            : 'px-2.5 py-1 rounded font-semibold text-slate-300 hover:text-white';
        }
        if (pane) {
          pane.classList.toggle('hidden', k !== tab);
        }
      });
    }

    function saveActiveAssetNote() {
      const sym = String(appState.activeSymbol || '').toUpperCase();
      if (!sym) return;
      const wpRaw = document.getElementById('dossier-watch-price')?.value.trim();
      const noteText = document.getElementById('dossier-note-text')?.value.trim() || '';
      const watchPrice = wpRaw !== '' && Number.isFinite(Number(wpRaw)) ? Number(wpRaw) : null;

      if (watchPrice === null && !noteText) {
        delete assetNotesMap[sym];
      } else {
        assetNotesMap[sym] = { watchPrice, note: noteText, updatedAt: Date.now() };
      }
      saveAssetNotesToStorage();
      updateActiveAssetDossier();
      evaluateAndRenderPriceAlerts();
      showToast(`Nota y vigilancia guardadas para ${sym}`, 'success');
    }

    let liveFxToAccountMap = {};
    let liveFxAccountCurrency = '';

    function ensureAccountFxMap(accountCurrency = '') {
      const acc = normalizeCurrencyCode(accountCurrency);
      if (!/^[A-Z]{3}$/.test(acc)) {
        liveFxToAccountMap = {};
        liveFxAccountCurrency = '';
        return '';
      }
      if (liveFxAccountCurrency !== acc) {
        liveFxToAccountMap = { [acc]: 1.0 };
        liveFxAccountCurrency = acc;
      } else {
        liveFxToAccountMap[acc] = 1.0;
      }
      return acc;
    }
    let prevCloseByTickerMap = new Map();
    let lastTodayQuoteFetchTs = 0;

    function getPositionYahooTickerForToday(pos) {
      const sym = String(pos?.tvSymbol || '').toUpperCase();
      const ov = symbolOverrides[sym] || symbolOverrides[pos?.short] || {};
      if (ov.yahooTicker) return String(ov.yahooTicker).trim().toUpperCase();
      if (pos?.yahooTicker) return String(pos.yahooTicker).trim().toUpperCase();
      if (sym.startsWith('BME:')) return `${sym.slice(4)}.MC`;
      if (sym.startsWith('LSE:')) return `${sym.slice(4)}.L`;
      if (sym.startsWith('SIX:')) return `${sym.slice(4)}.SW`;
      if (sym.startsWith('XETR:')) return `${sym.slice(5)}.DE`;
      if (sym.startsWith('EURONEXT:')) return `${sym.slice(9)}.PA`;
      if (sym.startsWith('NYSE:') || sym.startsWith('NASDAQ:')) return sym.split(':')[1].replace('.', '-');
      return '';
    }

    function recomputeAndRenderTodayPortfolioPnl(positions, accountCcy = '') {
      const hoyBox = document.getElementById('strip-today-box');
      const hoyEl = document.getElementById('strip-today');
      if (!hoyEl) return;

      const acc = ensureAccountFxMap(accountCcy);
      if (!acc) {
        if (hoyBox) hoyBox.classList.add('hidden');
        hoyEl.textContent = '—';
        hoyEl.className = 'text-xs sm:text-sm font-bold text-slate-400 leading-tight whitespace-nowrap';
        return;
      }

      // Primero respetar si la API ya envía todayPpl numérico explícito
      const apiToday = (t212AccountState?.cash && t212AccountState.cash.todayPpl !== undefined && t212AccountState.cash.todayPpl !== null && Number.isFinite(Number(t212AccountState.cash.todayPpl)))
        ? Number(t212AccountState.cash.todayPpl)
        : ((t212AccountState?.todayPpl !== undefined && t212AccountState.todayPpl !== null && Number.isFinite(Number(t212AccountState.todayPpl))) ? Number(t212AccountState.todayPpl) : null);

      if (apiToday !== null) {
        if (hoyBox) hoyBox.classList.remove('hidden');
        const hSign = apiToday >= 0 ? '+' : '';
        const apiTodayPct = (t212AccountState?.cash && Number.isFinite(Number(t212AccountState.cash.todayPct))) ? Number(t212AccountState.cash.todayPct) : null;
        const pctPart = apiTodayPct !== null ? ` (${hSign}${apiTodayPct.toFixed(2)}%)` : '';
        hoyEl.textContent = `${hSign}${apiToday.toFixed(2)} ${acc}${pctPart}`;
        hoyEl.className = apiToday >= 0 ? 'text-xs sm:text-sm font-bold text-emerald-400 leading-tight whitespace-nowrap' : 'text-xs sm:text-sm font-bold text-rose-400 leading-tight whitespace-nowrap';
        return;
      }

      const list = Array.isArray(positions) ? positions : [];
      if (!list.length) {
        if (hoyBox) hoyBox.classList.add('hidden');
        hoyEl.textContent = '—';
        return;
      }

      let totalTodayAcc = 0;
      let totalPrevAcc = 0;
      let validCount = 0;

      for (const pos of list) {
        const qty = Number(pos.quantity || 0);
        const cur = Number(pos.currentPrice || 0);
        const norm = detectPositionCurrencyAndScale(pos, acc);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cur) || cur <= 0) continue;
        if (!norm.hasValidValuation || norm.fxToAccount == null || !(norm.fxToAccount > 0)) continue;

        const yhTick = getPositionYahooTickerForToday(pos);
        const prevClose = yhTick ? prevCloseByTickerMap.get(yhTick) : null;
        if (prevClose == null || !(Number(prevClose) > 0)) continue;

        const diffUnit = cur - Number(prevClose);
        const todayItemAcc = qty * diffUnit * norm.fxToAccount;
        const prevItemAcc = qty * Number(prevClose) * norm.fxToAccount;
        if (!Number.isFinite(todayItemAcc) || !Number.isFinite(prevItemAcc)) continue;

        totalTodayAcc += todayItemAcc;
        totalPrevAcc += prevItemAcc;
        validCount += 1;
      }

      if (validCount > 0 && validCount === list.length && totalPrevAcc > 0) {
        if (hoyBox) hoyBox.classList.remove('hidden');
        const hSign = totalTodayAcc >= 0 ? '+' : '';
        const pct = (totalTodayAcc / totalPrevAcc) * 100;
        const pctStr = Number.isFinite(pct) ? ` (${hSign}${pct.toFixed(2)}%)` : '';
        hoyEl.textContent = `${hSign}${totalTodayAcc.toFixed(2)} ${acc}${pctStr}`;
        hoyEl.className = totalTodayAcc >= 0
          ? 'text-xs sm:text-sm font-bold text-emerald-400 leading-tight whitespace-nowrap'
          : 'text-xs sm:text-sm font-bold text-rose-400 leading-tight whitespace-nowrap';
      } else {
        if (hoyBox) hoyBox.classList.add('hidden');
        hoyEl.textContent = '—';
        hoyEl.className = 'text-xs sm:text-sm font-bold text-slate-400 leading-tight whitespace-nowrap';
      }
    }

    async function refreshPortfolioTodayPrevCloses(positions, accountCcy = '', force = false) {
      const now = Date.now();
      if (!normalizeCurrencyCode(accountCcy)) {
        recomputeAndRenderTodayPortfolioPnl(positions, '');
        return;
      }
      if (!force && (now - lastTodayQuoteFetchTs) < 45000) {
        recomputeAndRenderTodayPortfolioPnl(positions, accountCcy);
        return;
      }

      const tickers = Array.from(new Set(
        (positions || []).map(getPositionYahooTickerForToday).filter(Boolean)
      ));
      if (!tickers.length) {
        recomputeAndRenderTodayPortfolioPnl(positions, accountCcy);
        return;
      }

      lastTodayQuoteFetchTs = now;
      await Promise.allSettled(tickers.map(async (tk) => {
        try {
          const res = await fetch(`/api/quote?symbol=${encodeURIComponent(tk)}&ticker=${encodeURIComponent(tk)}&range=5d&interval=1d`, { cache: 'no-store' });
          if (!res.ok) return;
          const q = await res.json();
          const pc = Number(q.prevClose);
          if (Number.isFinite(pc) && pc > 0) {
            prevCloseByTickerMap.set(tk, pc);
          }
        } catch (e) {}
      }));

      recomputeAndRenderTodayPortfolioPnl(positions, accountCcy);
    }


    function normalizeCurrencyCode(rawCode) {
      const s = String(rawCode || '').trim();
      if (!s) return '';
      if (s === 'GBp' || s.toUpperCase() === 'GBX') return 'GBX';
      return s.toUpperCase();
    }

    function detectPositionCurrencyAndScale(pos, accountCcy = '') {
      const qty = Number(pos.quantity || 0);
      const avgRaw = Number(pos.averagePrice || 0);
      const curRaw = Number(pos.currentPrice || avgRaw || 0);
      const accCcy = normalizeCurrencyCode(accountCcy);

      // Usar estrictamente pos.currency (o pos.currencyCode) cuando exista; sin heurísticas ni divisas inventadas
      const explicitCcy = normalizeCurrencyCode(pos.currency ?? pos.currencyCode ?? '');
      const isPence = explicitCcy === 'GBX';

      let fxRate = null;
      if (explicitCcy) {
        if (explicitCcy === accCcy) {
          fxRate = 1.0;
        } else if (Object.prototype.hasOwnProperty.call(liveFxToAccountMap, explicitCcy) && Number(liveFxToAccountMap[explicitCcy]) > 0) {
          fxRate = Number(liveFxToAccountMap[explicitCcy]);
        }
      }

      const backendValEur = accCcy === 'EUR' ? Number(pos.currentValueEur || pos.valueEur || 0) : 0;
      const hasValidValuation = Boolean(accCcy) && (backendValEur > 0 || (fxRate !== null && fxRate > 0));
      const valAccount = backendValEur > 0
        ? backendValEur
        : (fxRate !== null && fxRate > 0 ? (qty * curRaw * fxRate) : null);
      const costAccount = (fxRate !== null && fxRate > 0) ? (qty * avgRaw * fxRate) : null;

      return {
        unitCcy: explicitCcy,
        isPence,
        fxToAccount: fxRate,
        hasValidValuation,
        valAccount,
        costAccount
      };
    }

    function computePositionMetrics(pos, totalPortfolioValueAccount, accountCcy = '') {
      const qty = Number(pos.quantity || 0);
      const avg = Number(pos.averagePrice || 0);
      const cur = Number(pos.currentPrice || avg || 0);
      const ppl = Number(pos.ppl || 0);
      const norm = detectPositionCurrencyAndScale(pos, accountCcy);

      const val = norm.valAccount;
      const cost = norm.costAccount;
      const hasValidValuation = norm.hasValidValuation && val !== null && Number.isFinite(val);

      // Si no hay cambio real en vivo para esa divisa, peso, valor y rentabilidad se devuelven como null ("—")
      const pct = hasValidValuation
        ? (avg > 0 ? ((cur - avg) / avg) * 100 : (cost > 0 ? (ppl / cost) * 100 : null))
        : null;

      const weight = (hasValidValuation && totalPortfolioValueAccount > 0)
        ? (val / totalPortfolioValueAccount) * 100
        : null;

      return {
        qty,
        avg,
        cur,
        ppl,
        val,
        cost,
        pct,
        weight,
        hasValidValuation,
        unitCcy: norm.unitCcy,
        isPence: norm.isPence,
        fxToAccount: norm.fxToAccount
      };
    }

    function updateActiveAssetDossier(livePriceOverride = null) {
      const sym = String(appState.activeSymbol || '').toUpperCase();
      const preset = quickAssetsList.find(a => String(a.symbol || '').toUpperCase() === sym) || {};
      const pos = lastDedupedPositions.find(p =>
        String(p.tvSymbol || '').toUpperCase() === sym ||
        (preset.short && String(p.short || '').toUpperCase() === String(preset.short).toUpperCase())
      );

      const nameEl = document.getElementById('dossier-asset-name');
      const srcEl = document.getElementById('dossier-source-badge');
      const favBtn = document.getElementById('btn-toggle-favorite');
      if (nameEl) nameEl.textContent = appState.activeTitle || sym;
      if (srcEl) {
        if (pos || preset.source === 'T212') {
          srcEl.textContent = 'Cartera T212';
          srcEl.className = 'px-1.5 py-0.5 rounded text-[11px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
        } else {
          srcEl.textContent = preset.source === 'CUSTOM' ? 'Personalizado' : 'CFD / Mercado';
          srcEl.className = 'px-1.5 py-0.5 rounded text-[11px] font-mono bg-term-bg text-slate-300 border border-term-border';
        }
      }
      if (favBtn) {
        const isFav = isSymbolFavorite(sym);
        favBtn.textContent = isFav ? 'Favorito activo' : 'Favorito';
        favBtn.className = isFav
          ? 'px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-[11px] font-mono font-bold text-amber-300 transition'
          : 'px-2 py-1 rounded-lg bg-term-bg hover:bg-term-elevated border border-term-border text-[11px] font-mono text-slate-300 transition';
      }

      const qtyEl = document.getElementById('dossier-qty');
      const avgEl = document.getElementById('dossier-avg-price');
      const valEl = document.getElementById('dossier-value');
      const pnlEl = document.getElementById('dossier-pnl');
      const wgtEl = document.getElementById('dossier-weight');
      const distAvgEl = document.getElementById('dossier-dist-avg');
      const fxInfoEl = document.getElementById('dossier-fx-info');

      const ccy = escapeHtml(lastAccountCurrency || '—');
      const currentEntry = livePriceOverride !== null
        ? Number(livePriceOverride)
        : (parseFloat(document.getElementById('t212-entry')?.value) || 0);
      const quoteCcy = document.getElementById('t212-ccy-label')?.textContent || '—';
      const fxVal = document.getElementById('t212-fx')?.value || '—';
      if (fxInfoEl) fxInfoEl.textContent = `${quoteCcy} · ${fxVal} ${lastAccountCurrency || '—'}`;

      if (pos) {
        const totalVal = lastDedupedPositions.reduce((acc, item) => {
          const v = detectPositionMetricsSafeVal(item, lastAccountCurrency);
          return v !== null ? acc + v : acc;
        }, 0);
        const m = computePositionMetrics(pos, totalVal, lastAccountCurrency);
        const sign = m.ppl >= 0 ? '+' : '';
        const cls = m.ppl >= 0 ? 'text-emerald-400' : 'text-rose-400';
        const safeUnitCcy = escapeHtml(m.unitCcy);
        const unitSuffix = safeUnitCcy ? ` ${safeUnitCcy}` : '';

        if (qtyEl) qtyEl.textContent = `${formatCleanQty(m.qty)} uds`;
        if (avgEl) avgEl.textContent = m.avg > 0 ? `${m.avg.toFixed(2)}${unitSuffix}` : '—';

        if (m.hasValidValuation && m.val !== null) {
          const pctSign = (m.pct !== null && m.pct >= 0) ? '+' : '';
          const pctText = m.pct !== null ? ` (${pctSign}${m.pct.toFixed(2)}%)` : '';
          if (valEl) valEl.textContent = `~${m.val.toFixed(2)} ${ccy}`;
          if (pnlEl) {
            pnlEl.textContent = `${sign}${m.ppl.toFixed(2)} ${ccy}${pctText}`;
            pnlEl.className = `font-bold ${cls} mt-0.5`;
          }
          if (wgtEl) wgtEl.textContent = m.weight !== null ? `${m.weight.toFixed(1)} %` : '—';
          if (distAvgEl) {
            distAvgEl.textContent = m.pct !== null ? `${pctSign}${m.pct.toFixed(2)} % vs media` : '—';
            distAvgEl.className = `font-bold ${cls}`;
          }
        } else {
          if (valEl) valEl.textContent = '—';
          if (pnlEl) {
            pnlEl.textContent = '—';
            pnlEl.className = 'font-bold text-slate-400 mt-0.5';
          }
          if (wgtEl) wgtEl.textContent = '—';
          if (distAvgEl) {
            distAvgEl.textContent = 'Sin cambio FX en vivo';
            distAvgEl.className = 'font-bold text-slate-400';
          }
        }
      } else {
        if (qtyEl) qtyEl.textContent = 'Sin posición';
        if (avgEl) avgEl.textContent = '—';
        if (valEl) valEl.textContent = currentEntry > 0 ? `Ref: ${currentEntry.toFixed(appState.activeDecimals || 2)}` : '—';
        if (pnlEl) {
          pnlEl.textContent = '—';
          pnlEl.className = 'font-bold text-slate-400 mt-0.5';
        }
        if (wgtEl) wgtEl.textContent = '0.0 %';
        if (distAvgEl) {
          distAvgEl.textContent = 'No en cartera T212';
          distAvgEl.className = 'font-bold text-slate-300';
        }
      }

      // Sync Notes & Watchlist alert pill
      const savedNote = assetNotesMap[sym] || null;
      const wpInput = document.getElementById('dossier-watch-price');
      const noteInput = document.getElementById('dossier-note-text');
      const alertPill = document.getElementById('dossier-alert-pill');

      if (wpInput && document.activeElement !== wpInput) {
        wpInput.value = savedNote && savedNote.watchPrice !== null ? savedNote.watchPrice : '';
      }
      if (noteInput && document.activeElement !== noteInput) {
        noteInput.value = savedNote ? (savedNote.note || '') : '';
      }

      renderDossierPendingOrders();

      if (alertPill) {
        if (savedNote && savedNote.watchPrice !== null && currentEntry > 0) {
          const diffPct = ((currentEntry - savedNote.watchPrice) / savedNote.watchPrice) * 100;
          const reached = Math.abs(diffPct) <= 0.5;
          alertPill.textContent = reached
            ? `Nivel alcanzado (${savedNote.watchPrice})`
            : `Vigilancia: ${savedNote.watchPrice} (${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}%)`;
          alertPill.classList.remove('hidden');
        } else if (savedNote && savedNote.note) {
          alertPill.textContent = 'Nota activa';
          alertPill.classList.remove('hidden');
        } else {
          alertPill.classList.add('hidden');
        }
      }
      evaluateAndRenderPriceAlerts();
    }

    function detectPositionMetricsSafeVal(pos, accountCcy = '') {
      return detectPositionCurrencyAndScale(pos, accountCcy).valAccount;
    }

    function refreshPositionsCoverageStatus(rawPositions = lastDedupedPositions, currency = lastAccountCurrency) {
      const positions = Array.isArray(rawPositions) ? rawPositions : [];
      const accCcy = String(currency || lastAccountCurrency || '').trim();
      const unvaluedPositionCount = positions.filter((position) =>
        detectPositionMetricsSafeVal(position, accCcy) === null
      ).length;
      const positionsCoverageState = positions.length === 0
        ? 'empty'
        : unvaluedPositionCount > 0
          ? 'partial'
          : 'ready';
      const positionsCoverageMessage = positions.length === 0
        ? 'Trading 212 confirmó que no hay posiciones abiertas.'
        : unvaluedPositionCount > 0
          ? unvaluedPositionCount + ' de ' + positions.length + ' posiciones no tienen una valoración comparable en la divisa de la cuenta.'
          : 'Trading 212 ha devuelto las posiciones abiertas con valoración disponible.';
      updateT212StatusUI(Boolean(t212AccountState || positions.length), positions.length, {
        state: positionsCoverageState,
        source: 'Trading 212',
        updatedAt: lastT212SummaryAt,
        recordCount: positions.length,
        currency: accCcy || null,
        requestedPeriod: 'Cartera actual',
        summary: positionsCoverageMessage
      });
    }

    function rerenderPortfolioFromState() {
      renderPortfolioSectionCards(lastDedupedPositions, lastAccountCurrency);
      if (t212AccountState || lastDedupedPositions.length) {
        refreshPositionsCoverageStatus(lastDedupedPositions, lastAccountCurrency);
      }
    }


    let portfolioIntelligenceState = {
      data: null,
      loadedAt: 0,
      lastRequestedAt: 0,
      inFlight: null
    };

    let positionSnapshotHistoryState = {
      snapshots: [],
      selectedSnapshot: null,
      positions: [],
      hasMore: false,
      pageOffset: 0,
      inFlight: null,
      comparisonInFlight: null,
      comparison: null,
      configured: null,
      stableIdentityConfigured: null,
      lastFetchedAt: 0,
      lastError: null
    };


    const T212_SHARED_SUMMARY_REQUEST_KEY = 'aetherterm:t212-account-summary:last-request';
    const T212_SUMMARY_REQUEST_LOCK = 'aetherterm-t212-account-summary-request';

    async function reserveT212AccountSummarySlot() {
      const reserve = () => {
        const now = Date.now();
        let lastRequestedAt = 0;
        try {
          lastRequestedAt = Number(localStorage.getItem(T212_SHARED_SUMMARY_REQUEST_KEY)) || 0;
        } catch (error) {}

        if (lastRequestedAt > 0 && now >= lastRequestedAt && now - lastRequestedAt < 5500) {
          return { allowed: false, lastRequestedAt };
        }

        try {
          localStorage.setItem(T212_SHARED_SUMMARY_REQUEST_KEY, String(now));
        } catch (error) {}

        return { allowed: true, lastRequestedAt: now };
      };

      try {
        if (typeof navigator !== 'undefined' && navigator.locks &&
            typeof navigator.locks.request === 'function') {
          return await navigator.locks.request(T212_SUMMARY_REQUEST_LOCK, reserve);
        }
      } catch (error) {
        // Browsers without Web Locks fall back to the synchronous localStorage reservation.
      }

      return reserve();
    }

    function toPortfolioIntelligenceNumber(value) {
      if (value === null || value === undefined) return null;
      if (typeof value !== 'number' && typeof value !== 'string') return null;
      if (typeof value === 'string' && value.trim() === '') return null;
      const number = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(number) ? number : null;
    }

    function formatPortfolioIntelligenceMoney(value, currency) {
      const amount = toPortfolioIntelligenceNumber(value);
      const code = String(currency || '').trim().toUpperCase();
      if (amount === null || !/^[A-Z]{3}$/.test(code)) return '—';
      try {
        return new Intl.NumberFormat('es-ES', {
          style: 'currency',
          currency: code,
          maximumFractionDigits: 2
        }).format(amount);
      } catch (error) {
        return `${amount.toFixed(2)} ${code}`;
      }
    }

    function formatPortfolioIntelligencePercent(value) {
      const number = toPortfolioIntelligenceNumber(value);
      return number !== null ? `${number.toFixed(1)} %` : '—';
    }

    function portfolioIntelligenceBarClass(value) {
      const number = toPortfolioIntelligenceNumber(value);
      if (number === null) return 'bar-width-0';
      return `bar-width-${Math.max(0, Math.min(100, Math.round(number)))}`;
    }

    const DASHBOARD_DATA_STATUS_FALLBACKS = Object.freeze({
      not_configured: { label: 'Sin configurar', tone: 'neutral', summary: 'Falta configurar la fuente necesaria.' },
      not_requested: { label: 'Sin consultar', tone: 'neutral', summary: 'Los datos todavía no se han consultado.' },
      loading: { label: 'Cargando', tone: 'info', summary: 'Consultando datos.' },
      ready: { label: 'Actualizado', tone: 'success', summary: 'Datos disponibles.' },
      empty: { label: 'Sin datos', tone: 'neutral', summary: 'La consulta ha terminado correctamente, pero no hay registros para este ámbito.' },
      partial: { label: 'Parcial', tone: 'warning', summary: 'Hay datos disponibles, pero la cobertura está incompleta.' },
      needs_reconciliation: { label: 'Pendiente de conciliación', tone: 'warning', summary: 'Los registros necesitan conciliación antes de considerarse completos.' },
      not_comparable: { label: 'No comparable', tone: 'warning', summary: 'Los datos actuales no permiten publicar un resultado comparable.' },
      stale: { label: 'Datos antiguos', tone: 'warning', summary: 'Se conserva la última muestra válida, pero está antigua.' },
      error: { label: 'Error', tone: 'danger', summary: 'No se ha podido completar la última consulta.' }
    });

    function normalizeDashboardDataStatusForUi(input = {}) {
      const normalizer = window.AetherTermDashboardDataStatus?.normalizeDashboardDataStatus;
      if (typeof normalizer === 'function') return normalizer(input);

      const value = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
      const rawState = typeof value.state === 'string' ? value.state : '';
      const state = Object.prototype.hasOwnProperty.call(DASHBOARD_DATA_STATUS_FALLBACKS, rawState)
        ? rawState
        : 'error';
      const presentation = DASHBOARD_DATA_STATUS_FALLBACKS[state];
      const count = typeof value.recordCount === 'number' && Number.isSafeInteger(value.recordCount) && value.recordCount >= 0
        ? value.recordCount
        : null;
      return {
        state,
        label: presentation.label,
        tone: presentation.tone,
        summary: typeof value.summary === 'string' && value.summary.trim()
          ? value.summary.trim().slice(0, 240)
          : presentation.summary,
        source: typeof value.source === 'string' && value.source.trim() ? value.source.trim() : null,
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : null,
        recordCount: count,
        recordNoun: typeof value.recordNoun === 'string' ? value.recordNoun.trim().slice(0, 32) : null,
        recordNounPlural: typeof value.recordNounPlural === 'string' ? value.recordNounPlural.trim().slice(0, 32) : null,
        currency: typeof value.currency === 'string' ? value.currency : null,
        requestedPeriod: typeof value.requestedPeriod === 'string' ? value.requestedPeriod : null,
        hasPreviousData: value.hasPreviousData === true,
        isStale: value.isStale === true
      };
    }

    function formatDashboardDataStatusMetadata(coverage) {
      const parts = [];
      if (coverage.source) parts.push(coverage.source);
      if (coverage.recordCount !== null && coverage.recordCount !== undefined) {
        const singularNoun = coverage.recordNoun || 'posición';
        const pluralNoun = coverage.recordNounPlural || 'posiciones';
        parts.push(
          coverage.recordCount.toLocaleString('es-ES') + ' ' +
          (coverage.recordCount === 1 ? singularNoun : pluralNoun)
        );
      }
      if (coverage.currency) parts.push('Divisa ' + coverage.currency);
      if (coverage.requestedPeriod) parts.push(coverage.requestedPeriod);

      const updatedAtMs = Date.parse(String(coverage.updatedAt || ''));
      if (Number.isFinite(updatedAtMs) && updatedAtMs > 0) {
        const updatedLabel = new Intl.DateTimeFormat('es-ES', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Europe/Madrid'
        }).format(new Date(updatedAtMs));
        parts.push('Actualizado ' + updatedLabel);
      }
      if (coverage.hasPreviousData) parts.push('Se conserva la última lectura válida');
      if (coverage.isStale) parts.push('lectura antigua');
      return parts.join(' · ');
    }

    const DASHBOARD_COVERAGE_STATUS_IDS = Object.freeze([
      'portfolio-data-status',
      'portfolio-intelligence-status',
      'gemini-server-status',
      'dividend-coverage-status',
      'orders-coverage-status',
      'allocation-coverage-status',
      'perf-integrity-badge',
      'perf-attribution-status',
      'perf-attribution-xirr-status',
      'perf-attribution-dietz-status',
      'snapshot-evolution-coverage-status',
      'position-snapshot-history-status',
      'position-snapshot-history-analytics-status',
      'position-snapshot-history-comparison-status',
      'quote-sync-status',
      'news-feed-coverage-status',
      'globe-news-coverage-status',
      'price-alerts-coverage-status',
      'backup-status-summary'
    ]);
    const DASHBOARD_COVERAGE_STATE_SET = new Set([
      'not_configured', 'not_requested', 'loading', 'ready', 'empty',
      'partial', 'needs_reconciliation', 'not_comparable', 'stale', 'error'
    ]);

    function renderDashboardCoverageVisual(summaryEl, coverage, metrics) {
      const total = Math.max(0, Number(metrics.total) || 0);
      if (!total) return renderDashboardCoverageEmpty(summaryEl, coverage);

      const confirmed = Math.max(0, Number(metrics.confirmed) || 0);
      const attention = Math.max(0, Number(metrics.attention) || 0);
      const pending = Math.max(0, total - confirmed - attention);
      const confirmedWidth = Math.floor((confirmed / total) * 100);
      const attentionWidth = Math.floor((attention / total) * 100);
      const pendingWidth = Math.max(0, 100 - confirmedWidth - attentionWidth);
      const tone = coverage.tone === 'danger'
        ? 'danger'
        : coverage.tone === 'warning'
          ? 'warning'
          : coverage.tone === 'success'
            ? 'success'
            : 'neutral';
      const accessibleSummary = 'Cobertura del dashboard: ' + confirmed +
        ' bloques correctos, ' + attention + ' requieren atención y ' +
        pending + ' pendientes, de ' + total + ' observados.';

      summaryEl.className = 'dashboard-coverage-summary dashboard-coverage-tone-' + tone;
      summaryEl.setAttribute('aria-label', accessibleSummary);
      summaryEl.title = metrics.summary || accessibleSummary;
      summaryEl.innerHTML =
        '<div class="dashboard-coverage-header">' +
          '<div class="dashboard-coverage-heading">' +
            '<span class="dashboard-coverage-eyebrow">Cobertura del dashboard</span>' +
            '<strong>Estado de las fuentes</strong>' +
          '</div>' +
          '<span class="dashboard-coverage-state-chip dashboard-coverage-chip-' + tone + '">' +
            escapeHtml(coverage.label || 'Estado pendiente') +
          '</span>' +
        '</div>' +
        '<div class="dashboard-coverage-metrics">' +
          '<div class="dashboard-coverage-metric dashboard-coverage-metric-confirmed">' +
            '<strong>' + confirmed + '</strong><span>Correctos</span>' +
          '</div>' +
          '<div class="dashboard-coverage-metric dashboard-coverage-metric-attention">' +
            '<strong>' + attention + '</strong><span>Atención</span>' +
          '</div>' +
          '<div class="dashboard-coverage-metric dashboard-coverage-metric-pending">' +
            '<strong>' + pending + '</strong><span>Pendientes</span>' +
          '</div>' +
        '</div>' +
        '<div class="dashboard-coverage-track" role="img" aria-label="' +
          accessibleSummary + '">' +
          '<span class="dashboard-coverage-segment dashboard-coverage-segment-confirmed bar-width-' +
            confirmedWidth + '"></span>' +
          '<span class="dashboard-coverage-segment dashboard-coverage-segment-attention bar-width-' +
            attentionWidth + '"></span>' +
          '<span class="dashboard-coverage-segment dashboard-coverage-segment-pending bar-width-' +
            pendingWidth + '"></span>' +
        '</div>' +
        '<p class="dashboard-coverage-footnote">' + total +
          ' bloques observados · reutiliza estados visibles, sin consultas adicionales.</p>';
    }

    function renderDashboardCoverageEmpty(summaryEl, coverage) {
      const tone = coverage.tone === 'danger'
        ? 'danger'
        : coverage.tone === 'warning'
          ? 'warning'
          : coverage.tone === 'success'
            ? 'success'
            : 'neutral';
      summaryEl.className = 'dashboard-coverage-summary dashboard-coverage-tone-' + tone;
      summaryEl.setAttribute('aria-label', 'La cobertura del dashboard todavía no tiene lecturas.');
      summaryEl.title = coverage.summary || 'Sin lecturas todavía.';
      summaryEl.innerHTML =
        '<div class="dashboard-coverage-header">' +
          '<div class="dashboard-coverage-heading">' +
            '<span class="dashboard-coverage-eyebrow">Cobertura del dashboard</span>' +
            '<strong>Esperando primeras lecturas</strong>' +
          '</div>' +
          '<span class="dashboard-coverage-state-chip dashboard-coverage-chip-neutral">Pendiente</span>' +
        '</div>' +
        '<p class="dashboard-coverage-footnote">Los indicadores aparecerán conforme consultes las fuentes. No se realizan consultas adicionales.</p>';
    }

    function renderDashboardCoverageSummary() {
      const rows = DASHBOARD_COVERAGE_STATUS_IDS
        .map((id) => document.getElementById(id))
        .filter((element) => element && DASHBOARD_COVERAGE_STATE_SET.has(element.dataset.coverageStatus))
        .map((element) => ({ state: element.dataset.coverageStatus }));
      const summaryEl = document.getElementById('dashboard-coverage-summary');
      if (!summaryEl) return null;

      if (!rows.length) {
        const coverage = renderDashboardDataStatus('dashboard-coverage-summary', {
          state: 'not_requested',
          source: 'Paneles del dashboard',
          requestedPeriod: 'Vista actual',
          recordCount: null,
          summary: 'La cobertura aparecerá aquí conforme se consulten las fuentes. Este resumen reutiliza estados visibles y no realiza peticiones adicionales.'
        }, true);
        renderDashboardCoverageEmpty(summaryEl, coverage);
        return coverage;
      }

      const counts = Object.fromEntries([...DASHBOARD_COVERAGE_STATE_SET].map((state) => [state, 0]));
      rows.forEach((row) => { counts[row.state] += 1; });
      const confirmed = counts.ready + counts.empty;
      const attention = counts.partial + counts.needs_reconciliation +
        counts.not_comparable + counts.stale + counts.error;
      let state = 'ready';
      if (counts.error > 0) state = 'error';
      else if (attention > 0) state = 'partial';
      else if (counts.loading > 0) state = 'loading';
      else if (confirmed === 0) state = 'not_requested';

      const parts = [
        rows.length + ' bloques observados',
        confirmed + ' con lectura válida o vacío confirmado'
      ];
      if (counts.loading) parts.push(counts.loading + ' cargando');
      if (attention) {
        const details = [];
        if (counts.partial) details.push(counts.partial + ' parciales');
        if (counts.needs_reconciliation) details.push(counts.needs_reconciliation + ' por conciliar');
        if (counts.not_comparable) details.push(counts.not_comparable + ' no comparables');
        if (counts.stale) details.push(counts.stale + ' antiguos');
        if (counts.error) details.push(counts.error + ' con error');
        parts.push(attention + ' requieren atención (' + details.join(', ') + ')');
      }
      const pending = counts.not_configured + counts.not_requested;
      if (pending) parts.push(pending + ' sin configurar o aún no consultados');

      const coverage = renderDashboardDataStatus('dashboard-coverage-summary', {
        state,
        source: 'Estados ya visibles · sin consultas adicionales',
        requestedPeriod: 'Vista actual',
        recordCount: rows.length,
        recordNoun: 'bloque',
        recordNounPlural: 'bloques',
        hasPreviousData: confirmed > 0,
        summary: parts.join(' · ') + '.'
      }, true);
      renderDashboardCoverageVisual(summaryEl, coverage, {
        total: rows.length,
        confirmed,
        attention,
        summary: parts.join(' · ') + '.'
      });
      return coverage;
    }

    function renderDashboardDataStatus(elementId, input = {}, compact = false) {
      const coverage = normalizeDashboardDataStatusForUi(input);
      const element = document.getElementById(elementId);
      if (!element) return coverage;

      const metadata = formatDashboardDataStatusMetadata(coverage);
      element.textContent = coverage.label + ': ' + coverage.summary +
        (metadata ? ' · ' + metadata : '');
      element.dataset.coverageStatus = coverage.state;
      element.dataset.coverageHasPreviousData = coverage.hasPreviousData ? 'true' : 'false';
      element.title = coverage.summary;

      const toneClass = coverage.tone === 'danger'
        ? 'border-rose-500/30 bg-term-bg text-rose-200'
        : coverage.tone === 'warning'
          ? 'border-amber-500/30 bg-term-bg text-amber-200'
          : coverage.tone === 'success'
            ? 'border-emerald-500/30 bg-term-bg text-emerald-200'
            : 'border-term-border bg-term-bg text-slate-300';
      if (elementId === 'dashboard-coverage-summary') {
        const summaryToneClass = coverage.tone === 'danger'
          ? 'border-rose-500/30 text-rose-200'
          : coverage.tone === 'warning'
            ? 'border-amber-500/30 text-amber-200'
            : coverage.tone === 'success'
              ? 'border-emerald-500/30 text-emerald-200'
              : 'border-term-border/70 text-slate-400';
        element.className = 'border-b bg-transparent px-1 py-1.5 text-[10px] leading-relaxed font-mono ' + summaryToneClass;
      } else {
        element.className = (compact
          ? 'rounded-lg border px-3 py-2 text-[10px] font-mono '
          : 'rounded-xl border px-3 py-3 text-xs ') + toneClass;
      }
      if (elementId === 'news-feed-coverage-status') {
        renderGlobeNewsCoverage();
      } else if (elementId !== 'dashboard-coverage-summary') {
        renderDashboardCoverageSummary();
      }
      return coverage;
    }

    window.renderDashboardDataStatus = renderDashboardDataStatus;

    function getPortfolioIntelligenceCoverageState(data) {
      if (!data || !data.composition || !data.account) return 'not_requested';
      if (data.reconciliationStatus === 'difference') return 'needs_reconciliation';

      const positionCount = toPortfolioIntelligenceNumber(data.composition.positionCount);
      const valuationComplete = data.composition.valuationStatus === 'complete';
      if (data.dataStatus === 'complete' && valuationComplete) {
        return positionCount === 0 ? 'empty' : 'ready';
      }
      if (data.dataStatus === 'complete' && !valuationComplete) return 'not_comparable';
      return 'partial';
    }

    function createPortfolioIntelligenceCoverage(data, summary, overrides = {}) {
      const hasData = Boolean(data && data.composition && data.account);
      return {
        state: overrides.state || (hasData ? getPortfolioIntelligenceCoverageState(data) : 'not_requested'),
        source: 'Trading 212',
        updatedAt: hasData ? data.fetchedAt : null,
        recordCount: hasData
          ? toPortfolioIntelligenceNumber(data.composition.positionCount)
          : null,
        currency: hasData ? (data.account.currency || data.composition.baseCurrency || null) : null,
        requestedPeriod: 'Cartera actual',
        hasPreviousData: overrides.hasPreviousData === true,
        isStale: overrides.isStale === true,
        retryable: typeof overrides.retryable === 'boolean' ? overrides.retryable : null,
        summary: summary || ''
      };
    }

    function setPortfolioIntelligenceStatus(message, tone = 'neutral', statusInput = {}) {
      const fallbackState = tone === 'error'
        ? 'error'
        : tone === 'warning'
          ? 'partial'
          : tone === 'success'
            ? 'ready'
            : 'not_requested';
      const coverage = renderDashboardDataStatus('portfolio-intelligence-status', {
        ...statusInput,
        state: statusInput.state || fallbackState,
        source: statusInput.source || 'Trading 212',
        summary: message
      });
      const badge = document.getElementById('portfolio-intelligence-badge');
      if (badge) {
        badge.textContent = coverage.label;
        badge.dataset.coverageStatus = coverage.state;
        badge.title = coverage.summary;
      }
      return coverage;
    }

    function renderPortfolioIntelligenceBreakdown(containerId, groups, currency) {
      const container = document.getElementById(containerId);
      if (container == null) return;
      if (!Array.isArray(groups) || !groups.length) {
        container.innerHTML = '<p class="text-xs text-slate-500">Sin datos de composición.</p>';
        return;
      }

      container.innerHTML = groups.map((group) => {
        const label = escapeHtml(group.label || 'Sin clasificar');
        const pct = toPortfolioIntelligenceNumber(group.weightPct);
        const value = toPortfolioIntelligenceNumber(group.value);
        const weightLabel = pct === null ? '—' : formatPortfolioIntelligencePercent(pct);
        const valueLabel = value === null ? 'Valor no comparable' : formatPortfolioIntelligenceMoney(value, currency);
        const barClass = portfolioIntelligenceBarClass(pct);
        const count = toPortfolioIntelligenceNumber(group.positions) ?? 0;
        return `
          <div class="portfolio-intel-breakdown-row">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="min-w-0 truncate text-slate-200">${label}</span>
              <span class="shrink-0 font-mono font-semibold text-amber-300">${weightLabel}</span>
            </div>
            <div class="portfolio-intel-bar-track mt-2">
              <div class="portfolio-intel-bar-fill ${barClass}"></div>
            </div>
            <div class="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>${valueLabel}</span>
              <span>${count} pos.</span>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderPortfolioIntelligenceTopHoldings(holdings, currency) {
      const container = document.getElementById('portfolio-intel-top-holdings');
      const meta = document.getElementById('portfolio-intel-list-meta');
      if (container == null) return;
      if (!Array.isArray(holdings) || !holdings.length) {
        container.innerHTML = '<p class="text-xs text-slate-500">No hay posiciones valoradas para mostrar.</p>';
        if (meta) meta.textContent = '';
        return;
      }
      if (meta) meta.textContent = `${holdings.length} de las mayores posiciones`;

      container.innerHTML = holdings.map((holding, index) => {
        const name = escapeHtml(holding.name || holding.t212Ticker || 'Instrumento');
        const ticker = escapeHtml(holding.t212Ticker || '');
        const value = formatPortfolioIntelligenceMoney(holding.value, currency);
        const pct = toPortfolioIntelligenceNumber(holding.weightPct);
        const pctLabel = pct === null ? '—' : formatPortfolioIntelligencePercent(pct);
        return `
          <div class="portfolio-intel-holding-row">
            <div class="flex items-center gap-3">
              <span class="w-5 shrink-0 pt-0.5 text-[10px] font-mono text-slate-500">${index + 1}.</span>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="min-w-0">
                    <span class="text-xs font-semibold text-white">${name}</span>
                    <span class="ml-1 text-[10px] font-mono text-slate-500">${ticker}</span>
                  </div>
                  <span class="shrink-0 text-xs font-mono font-semibold text-slate-200">${pctLabel}</span>
                </div>
                <div class="portfolio-intel-bar-track mt-2">
                  <div class="portfolio-intel-bar-fill ${portfolioIntelligenceBarClass(pct)}"></div>
                </div>
                <div class="mt-1 text-[10px] text-slate-500">${value}</div>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderPortfolioIntelligenceConcentrationMix(concentration, valuationComplete) {
      const track = document.getElementById('portfolio-intel-concentration-stacked');
      const totalLabel = document.getElementById('portfolio-intel-concentration-total');
      const top1Label = document.getElementById('portfolio-intel-concentration-top1');
      const nextLabel = document.getElementById('portfolio-intel-concentration-next');
      const restLabel = document.getElementById('portfolio-intel-concentration-rest');
      if (!track) return;

      const top1 = toPortfolioIntelligenceNumber(concentration?.top1WeightPct);
      const top5 = toPortfolioIntelligenceNumber(concentration?.top5WeightPct);
      const comparable = valuationComplete &&
        top1 !== null && top5 !== null &&
        top1 >= 0 && top1 <= top5 && top5 <= 100;

      if (!comparable) {
        track.innerHTML =
          '<span class="portfolio-intel-stacked-segment portfolio-intel-segment-top1 bar-width-0"></span>' +
          '<span class="portfolio-intel-stacked-segment portfolio-intel-segment-next bar-width-0"></span>' +
          '<span class="portfolio-intel-stacked-segment portfolio-intel-segment-rest bar-width-0"></span>';
        track.setAttribute(
          'aria-label',
          'Distribución de concentración no comparable: se necesita una valoración completa y porcentajes válidos.'
        );
        if (totalLabel) totalLabel.textContent = 'No comparable';
        if (top1Label) top1Label.textContent = '—';
        if (nextLabel) nextLabel.textContent = '—';
        if (restLabel) restLabel.textContent = '—';
        return;
      }

      // Top 5 is cumulative: split it into the largest position and ranks 2–5.
      // The final segment absorbs rounding so the displayed bar always totals 100%.
      const top1Width = Math.round(top1);
      const top5Width = Math.round(top5);
      const nextWidth = Math.max(0, top5Width - top1Width);
      const restWidth = Math.max(0, 100 - top1Width - nextWidth);
      const nextWeight = Math.max(0, top5 - top1);
      const restWeight = Math.max(0, 100 - top5);
      const exactSummary = [
        'Mayor posición ' + formatPortfolioIntelligencePercent(top1),
        'posiciones 2 a 5 ' + formatPortfolioIntelligencePercent(nextWeight),
        'resto ' + formatPortfolioIntelligencePercent(restWeight)
      ].join('; ');

      track.innerHTML =
        '<span class="portfolio-intel-stacked-segment portfolio-intel-segment-top1 ' +
          portfolioIntelligenceBarClass(top1Width) + '"></span>' +
        '<span class="portfolio-intel-stacked-segment portfolio-intel-segment-next ' +
          portfolioIntelligenceBarClass(nextWidth) + '"></span>' +
        '<span class="portfolio-intel-stacked-segment portfolio-intel-segment-rest ' +
          portfolioIntelligenceBarClass(restWidth) + '"></span>';
      track.setAttribute(
        'aria-label',
        'Concentración de las posiciones invertidas: ' + exactSummary +
        '. Los porcentajes suman el 100%; el efectivo disponible queda excluido.'
      );
      if (totalLabel) totalLabel.textContent = '100 % de posiciones invertidas';
      if (top1Label) top1Label.textContent = formatPortfolioIntelligencePercent(top1);
      if (nextLabel) nextLabel.textContent = formatPortfolioIntelligencePercent(nextWeight);
      if (restLabel) restLabel.textContent = formatPortfolioIntelligencePercent(restWeight);
    }

    function renderPortfolioIntelligence(data) {
      if (!data || !data.composition || !data.account) return;
      const content = document.getElementById('portfolio-intelligence-content');
      if (content) content.classList.remove('hidden');

      const composition = data.composition;
      const account = data.account;
      const currency = account.currency || composition.baseCurrency || '';
      const concentration = composition.concentration || null;
      const valuationComplete = composition.valuationStatus === 'complete';
      const el = (id) => document.getElementById(id);
      const write = (id, value) => {
        const node = el(id);
        if (node) node.textContent = value;
      };

      write('portfolio-intel-invested', formatPortfolioIntelligenceMoney(composition.investedValue, currency));
      write('portfolio-intel-cash', formatPortfolioIntelligenceMoney(account.availableToTrade, currency));
      write('portfolio-intel-count', toPortfolioIntelligenceNumber(composition.positionCount) !== null
        ? String(composition.positionCount)
        : '—');
      write('portfolio-intel-top1', formatPortfolioIntelligencePercent(concentration?.top1WeightPct));
      write('portfolio-intel-top5', formatPortfolioIntelligencePercent(concentration?.top5WeightPct));
      write('portfolio-intel-effective', concentration
        ? `${concentration.effectiveHoldings.toFixed(1)}`
        : '—');
      write('portfolio-intel-hhi', concentration
        ? `HHI: ${Math.round(concentration.hhi).toLocaleString('es-ES')}`
        : 'HHI: no disponible');

      const setConcentrationBar = (trackId, fillId, rawValue, label, palette) => {
        const track = el(trackId);
        const fill = el(fillId);
        if (!track || !fill) return;
        const percentage = valuationComplete ? toPortfolioIntelligenceNumber(rawValue) : null;
        fill.className = 'portfolio-intel-bar-fill portfolio-intel-concentration-fill-' +
          palette + ' ' + portfolioIntelligenceBarClass(percentage);
        track.setAttribute(
          'aria-label',
          percentage === null
            ? label + ': dato no comparable'
            : label + ': ' + formatPortfolioIntelligencePercent(percentage)
        );
      };
      setConcentrationBar(
        'portfolio-intel-top1-track',
        'portfolio-intel-top1-bar',
        concentration?.top1WeightPct,
        'Peso de la mayor posición',
        'top1'
      );
      setConcentrationBar(
        'portfolio-intel-top5-track',
        'portfolio-intel-top5-bar',
        concentration?.top5WeightPct,
        'Peso conjunto de las cinco mayores posiciones',
        'top5'
      );

      renderPortfolioIntelligenceConcentrationMix(concentration, valuationComplete);
      renderPortfolioIntelligenceBreakdown(
        'portfolio-intel-currency-breakdown',
        composition.exposures?.byQuoteCurrency,
        currency
      );
      renderPortfolioIntelligenceBreakdown(
        'portfolio-intel-type-breakdown',
        composition.exposures?.byAssetType,
        currency
      );
      renderPortfolioIntelligenceTopHoldings(composition.topHoldings, currency);

      const reasons = [
        ...(Array.isArray(account.missingFields) ? account.missingFields : []),
        ...(Array.isArray(data.positionMissingFields) ? data.positionMissingFields : [])
      ];
      if (!valuationComplete && !reasons.length) {
        reasons.push('valoraciones o divisas no comparables');
      }

      const intelligenceCoverage = createPortfolioIntelligenceCoverage(data);
      const coverageState = intelligenceCoverage.state;
      if (coverageState === 'needs_reconciliation') {
        const differenceLabel = formatPortfolioIntelligenceMoney(
          data.reconciliationDifference,
          currency
        );
        setPortfolioIntelligenceStatus(
          'Datos recibidos, pero la suma de posiciones difiere del valor invertido de Trading 212' +
            (differenceLabel === '—' ? '' : ' en ' + differenceLabel) +
            '. Conviene revisar esa diferencia antes de interpretar el reparto.',
          'warning',
          intelligenceCoverage
        );
      } else if (coverageState === 'empty') {
        setPortfolioIntelligenceStatus(
          'Trading 212 confirmó que no hay posiciones abiertas. El efectivo de la cuenta se muestra por separado.',
          'neutral',
          intelligenceCoverage
        );
      } else if (coverageState === 'ready') {
        setPortfolioIntelligenceStatus(
          'Análisis actualizado con datos completos y conciliados con el resumen de Trading 212. La concentración se calcula únicamente sobre las posiciones abiertas.',
          'success',
          intelligenceCoverage
        );
      } else if (coverageState === 'not_comparable') {
        const summary = reasons.length
          ? reasons.slice(0, 4).join(' · ')
          : 'valoraciones o divisas no comparables';
        setPortfolioIntelligenceStatus(
          'Los datos se han recibido, pero no permiten comparar todas las posiciones en una divisa de cuenta común: ' +
            summary + '. No se publican porcentajes ni concentración.',
          'warning',
          intelligenceCoverage
        );
      } else {
        const summary = reasons.length
          ? reasons.slice(0, 4).join(' · ')
          : 'Faltan datos para calcular todas las métricas.';
        setPortfolioIntelligenceStatus(
          'Análisis parcial: ' + summary +
            '. Los porcentajes y métricas que requieren datos completos se muestran como no disponibles.',
          'warning',
          intelligenceCoverage
        );
      }

      const updated = el('portfolio-intel-updated');
      if (updated) {
        const fetchedAt = Date.parse(String(data.fetchedAt || ''));
        const timeLabel = Number.isFinite(fetchedAt)
          ? new Date(fetchedAt).toLocaleString('es-ES', {
              day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
            })
          : 'hora desconocida';
        updated.textContent = `Consulta: ${timeLabel}${data.cached ? ' · respuesta servida desde caché de servidor' : ' · consulta directa a T212'}.`;
      }

      const method = el('portfolio-intelligence-method');
      if (method) {
        method.textContent = valuationComplete
          ? `El HHI es la suma de los pesos de cada posición elevados al cuadrado (escala 0–10.000). ${concentration ? `Tu cartera equivale a ${concentration.effectiveHoldings.toFixed(1)} posiciones del mismo peso.` : ''}`
          : 'La valoración no está completa o no está expresada en una única divisa de cuenta; no se publican porcentajes ni concentración.';
      }
    }

    async function loadPortfolioIntelligence(force = false) {
      if (portfolioIntelligenceState.inFlight) return portfolioIntelligenceState.inFlight;
      const localCacheTtlMs = portfolioIntelligenceState.data?.dataStatus === 'complete'
        ? 45000
        : 5000;
      const requestStartedAt = Date.now();
      if (!force && portfolioIntelligenceState.data &&
          requestStartedAt - portfolioIntelligenceState.loadedAt < localCacheTtlMs) {
        renderPortfolioIntelligence(portfolioIntelligenceState.data);
        return portfolioIntelligenceState.data;
      }

      const elapsedSinceRequest = requestStartedAt - portfolioIntelligenceState.lastRequestedAt;
      if (portfolioIntelligenceState.lastRequestedAt > 0 && elapsedSinceRequest < 5500) {
        const retryInSeconds = Math.ceil((5500 - elapsedSinceRequest) / 1000);
        const message = `Para respetar el límite de Trading 212, espera ${retryInSeconds} s antes de actualizar de nuevo.`;
        setPortfolioIntelligenceStatus(message, 'warning', createPortfolioIntelligenceCoverage(
          portfolioIntelligenceState.data,
          message,
          { state: 'loading', hasPreviousData: Boolean(portfolioIntelligenceState.data) }
        ));
        return portfolioIntelligenceState.data;
      }

      // Reserve a shared browser-wide slot so two tabs do not query T212 together.
      const sharedRequestSlot = await reserveT212AccountSummarySlot();
      portfolioIntelligenceState.lastRequestedAt = sharedRequestSlot.lastRequestedAt;
      if (!sharedRequestSlot.allowed) {
        const elapsedShared = Math.max(0, Date.now() - sharedRequestSlot.lastRequestedAt);
        const retryInSeconds = Math.max(1, Math.ceil((5500 - elapsedShared) / 1000));
        const message = 'Otra pestaña ha consultado Trading 212 hace poco. Espera ' + retryInSeconds + ' s antes de actualizar.';
        setPortfolioIntelligenceStatus(
          message,
          'warning',
          createPortfolioIntelligenceCoverage(
            portfolioIntelligenceState.data,
            message,
            { state: 'loading', hasPreviousData: Boolean(portfolioIntelligenceState.data) }
          )
        );
        return portfolioIntelligenceState.data;
      }

      const button = document.getElementById('portfolio-intelligence-refresh');
      if (button) {
        button.disabled = true;
        button.textContent = 'Consultando…';
      }
      setPortfolioIntelligenceStatus(
        'Consultando el resumen y las posiciones actuales de Trading 212…',
        'neutral',
        createPortfolioIntelligenceCoverage(
          portfolioIntelligenceState.data,
          'Consultando el resumen y las posiciones actuales de Trading 212…',
          { state: 'loading', hasPreviousData: Boolean(portfolioIntelligenceState.data) }
        )
      );

      portfolioIntelligenceState.inFlight = (async () => {
        try {
          const endpoint = force
            ? '/api/portfolio-intelligence?refresh=1'
            : '/api/portfolio-intelligence';
          const response = await fetch(endpoint, {
            headers: { Accept: 'application/json' },
            cache: 'no-store'
          });
          let payload = {};
          try {
            payload = await response.json();
          } catch (error) {
            throw new Error('El servidor devolvió una respuesta no válida.');
          }
          if (!response.ok || !payload.connected) {
            throw new Error(payload.error || `No se pudo consultar la cartera (HTTP ${response.status}).`);
          }

          portfolioIntelligenceState.data = payload;
          if (!payload.refreshDeferred) {
            const fetchedAtMs = Date.parse(String(payload.fetchedAt || ''));
            portfolioIntelligenceState.loadedAt = Number.isFinite(fetchedAtMs)
              ? fetchedAtMs
              : Date.now();
          }
          renderPortfolioIntelligence(payload);
          if (payload.refreshDeferred) {
            const deferredMessage = 'La actualización se ha aplazado unos segundos para respetar el límite de Trading 212. Se mantiene la última lectura disponible.';
            setPortfolioIntelligenceStatus(
              deferredMessage,
              'warning',
              createPortfolioIntelligenceCoverage(
                payload,
                deferredMessage,
                {
                  state: getPortfolioIntelligenceCoverageState(payload),
                  hasPreviousData: true
                }
              )
            );
          }
          return payload;
        } catch (error) {
          const errorMessage = error?.message || 'No se pudo actualizar la inteligencia de cartera.';
          setPortfolioIntelligenceStatus(
            errorMessage,
            'error',
            createPortfolioIntelligenceCoverage(
              portfolioIntelligenceState.data,
              errorMessage,
              {
                state: 'error',
                hasPreviousData: Boolean(portfolioIntelligenceState.data),
                isStale: Boolean(portfolioIntelligenceState.data),
                retryable: true
              }
            )
          );
          return null;
        } finally {
          if (button) {
            button.disabled = false;
            button.textContent = portfolioIntelligenceState.data ? 'Actualizar análisis' : 'Reintentar análisis';
          }
          portfolioIntelligenceState.inFlight = null;
        }
      })();
      return portfolioIntelligenceState.inFlight;
    }

    function setPositionSnapshotHistoryStatus(message, tone = 'neutral', statusInput = {}) {
      const rows = Array.isArray(positionSnapshotHistoryState.snapshots)
        ? positionSnapshotHistoryState.snapshots
        : [];
      const selected = positionSnapshotHistoryState.selectedSnapshot;
      const fallbackState = tone === 'error'
        ? 'error'
        : tone === 'warning'
          ? 'partial'
          : tone === 'success'
            ? 'ready'
            : 'not_requested';
      const hasPreviousData = typeof statusInput.hasPreviousData === 'boolean'
        ? statusInput.hasPreviousData
        : rows.length > 0 || Boolean(selected);
      const selectedCount = selected
        ? selected.positionCount
        : statusInput.recordCount;
      return renderDashboardDataStatus('position-snapshot-history-status', {
        ...statusInput,
        state: statusInput.state || fallbackState,
        source: statusInput.source || 'Neon',
        updatedAt: statusInput.updatedAt || selected?.capturedAt || null,
        recordCount: Object.prototype.hasOwnProperty.call(statusInput, 'recordCount')
          ? statusInput.recordCount
          : selectedCount,
        recordNoun: statusInput.recordNoun || (selected ? 'posición' : 'captura'),
        recordNounPlural: statusInput.recordNounPlural || (selected ? 'posiciones' : 'capturas'),
        currency: statusInput.currency || selected?.baseCurrency || null,
        requestedPeriod: statusInput.requestedPeriod || 'Histórico diario de posiciones',
        hasPreviousData,
        summary: message
      });
    }

    function formatPositionSnapshotQuantity(value) {
      const number = toOptionalSnapshotNumber(value);
      return number === null
        ? '—'
        : new Intl.NumberFormat('es-ES', { maximumFractionDigits: 8 }).format(number);
    }

    function renderPositionSnapshotTrend(containerId, snapshots, baseCurrency) {
      const container = document.getElementById(containerId);
      if (!container) return;

      const builder = window.buildPositionSnapshotTrend;
      if (typeof builder !== 'function') {
        container.textContent = 'No se ha podido cargar el módulo de análisis del histórico.';
        return;
      }

      const trend = builder(snapshots, baseCurrency);
      const summaryEl = document.getElementById('position-snapshot-history-trend-summary');
      const summarizer = window.summarizePositionSnapshotTrend;
      if (summaryEl) {
        const summary = typeof summarizer === 'function' ? summarizer(trend) : null;
        if (!summary || !summary.available) {
          summaryEl.innerHTML =
            '<div class="position-snapshot-trend-summary-empty">' +
              'No hay capturas completas comparables para resumir esta serie. ' +
              'Los registros parciales, fallidos o en otra divisa no se usan como extremos del periodo.' +
            '</div>';
        } else {
          const latestValue = formatPortfolioIntelligenceMoney(summary.lastValue, summary.currency);
          const rangeLabel = summary.firstDate === summary.lastDate
            ? summary.firstDate
            : summary.firstDate + ' → ' + summary.lastDate;
          let changeValue = '—';
          let changeDetail = 'Se necesitan dos capturas completas para calcular un cambio.';
          let changeTone = 'neutral';
          if (summary.change !== null) {
            const changePrefix = summary.change > 0 ? '+' : '';
            changeValue = changePrefix + formatPortfolioIntelligenceMoney(summary.change, summary.currency);
            changeTone = summary.change > 0 ? 'positive' : summary.change < 0 ? 'negative' : 'neutral';
            changeDetail = summary.changePct === null
              ? 'Porcentaje no definido porque la primera valoración es cero.'
              : (summary.changePct > 0 ? '+' : '') +
                summary.changePct.toFixed(2) + ' % sobre el primer valor observado.';
          }
          summaryEl.innerHTML =
            '<div class="position-snapshot-trend-summary-card">' +
              '<span>Último valor completo</span>' +
              '<strong>' + escapeHtml(latestValue) + '</strong>' +
              '<small>' + escapeHtml(summary.lastDate || 'Fecha desconocida') + '</small>' +
            '</div>' +
            '<div class="position-snapshot-trend-summary-card position-snapshot-trend-summary-' + changeTone + '">' +
              '<span>Cambio de valor observado</span>' +
              '<strong>' + escapeHtml(changeValue) + '</strong>' +
              '<small>' + escapeHtml(changeDetail) + '</small>' +
            '</div>' +
            '<div class="position-snapshot-trend-summary-card">' +
              '<span>Capturas completas</span>' +
              '<strong>' + summary.completeSnapshotCount + '</strong>' +
              '<small>' + escapeHtml(rangeLabel) + '</small>' +
            '</div>' +
            '<p class="position-snapshot-trend-summary-note">' +
              'Cambio de valoración, no rentabilidad: también puede reflejar aportaciones, retiradas, compras, ventas y movimientos de divisa.' +
            '</p>';
        }
      }
      const points = [
        ...trend.series.reportedInvestedValue.flat(),
        ...trend.series.positionsValueSum.flat()
      ];
      if (!trend.axis || !points.length) {
        container.textContent = 'No hay capturas comparables suficientes en ' +
          (trend.currency || 'la divisa seleccionada') +
          '. Los días sin datos o con otra divisa no se convierten ni se representan como cero.';
        return;
      }

      const axis = trend.axis;
      const seriesDefinitions = [
        {
          key: 'reportedInvestedValue',
          label: 'Valor invertido (resumen T212)',
          color: '#fbbf24'
        },
        {
          key: 'positionsValueSum',
          label: 'Suma de posiciones',
          color: '#38bdf8'
        }
      ];

      const svgParts = [
        '<svg viewBox="0 0 ' + axis.width + ' ' + axis.height + '" class="w-full h-auto" role="img" aria-label="Valor invertido y suma de posiciones en ' + escapeHtml(trend.currency) + '">',
        '<line x1="' + axis.left + '" y1="' + axis.top + '" x2="' + axis.right + '" y2="' + axis.top + '" stroke="#3f3f46" stroke-dasharray="3 4" stroke-width="1"></line>',
        '<line x1="' + axis.left + '" y1="' + ((axis.top + axis.bottom) / 2).toFixed(2) + '" x2="' + axis.right + '" y2="' + ((axis.top + axis.bottom) / 2).toFixed(2) + '" stroke="#3f3f46" stroke-dasharray="3 4" stroke-width="1"></line>',
        '<line x1="' + axis.left + '" y1="' + axis.bottom + '" x2="' + axis.right + '" y2="' + axis.bottom + '" stroke="#71717a" stroke-width="1"></line>',
        '<text x="2" y="' + (axis.top + 4) + '" fill="#a1a1aa" font-size="9">' + escapeHtml(new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 1 }).format(axis.labelMaxValue)) + '</text>',
        '<text x="2" y="' + axis.bottom + '" fill="#a1a1aa" font-size="9">0</text>'
      ];

      for (const definition of seriesDefinitions) {
        const segments = trend.series[definition.key];
        for (const segment of segments) {
          const pointList = segment.map((point) => point.x + ',' + point.y).join(' ');
          if (segment.length > 1) {
            svgParts.push(
              '<polyline points="' + pointList + '" fill="none" stroke="' +
              definition.color + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></polyline>'
            );
          }
          for (const point of segment) {
            const money = formatPortfolioIntelligenceMoney(point.value, trend.currency);
            svgParts.push(
              '<circle cx="' + point.x + '" cy="' + point.y + '" r="2.8" fill="' +
              definition.color + '" stroke="#18181b" stroke-width="1">' +
              '<title>' + escapeHtml(point.date + ' · ' + definition.label + ': ' + money) + '</title></circle>'
            );
          }
        }
      }

      const validDates = points.map((point) => point.date).sort();
      const firstDate = validDates[0];
      const lastDate = validDates[validDates.length - 1];
      svgParts.push(
        '<text x="' + axis.left + '" y="' + (axis.height - 8) + '" fill="#a1a1aa" font-size="9">' + escapeHtml(firstDate) + '</text>',
        '<text x="' + axis.right + '" y="' + (axis.height - 8) + '" text-anchor="end" fill="#a1a1aa" font-size="9">' + escapeHtml(lastDate) + '</text>',
        '</svg>'
      );

      const legend = seriesDefinitions.map((definition) => {
        const hasData = trend.series[definition.key].length > 0;
        return '<span class="inline-flex items-center gap-1.5 text-[10px] ' +
          (hasData ? 'text-slate-300' : 'text-slate-600') + '">' +
          '<span class="position-snapshot-trend-swatch ' +
          (definition.key === 'reportedInvestedValue'
            ? 'position-snapshot-trend-swatch-invested'
            : 'position-snapshot-trend-swatch-positions') + '"></span>' +
          escapeHtml(definition.label) + '</span>';
      }).join('');

      container.innerHTML = svgParts.join('') +
        '<div class="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">' +
        '<span class="text-[10px] text-slate-500">Divisa: ' + escapeHtml(trend.currency) + '</span>' +
        legend + '</div>';
    }

    function exportSelectedPositionSnapshotCsv() {
      const selected = positionSnapshotHistoryState.selectedSnapshot;
      if (!selected || selected.dataStatus === 'error') {
        showToast('No hay una captura válida para exportar.', 'info');
        return;
      }

      const rows = Array.isArray(positionSnapshotHistoryState.positions)
        ? positionSnapshotHistoryState.positions
        : [];
      if (selected.positionCount !== 0 && !rows.length) {
        showToast('La captura no contiene detalle de posiciones para exportar.', 'info');
        return;
      }

      const header = [
        'FechaCaptura',
        'FechaHora',
        'EstadoDatos',
        'DivisaBase',
        'ValorInvertidoT212',
        'SumaPosiciones',
        'EstadoConciliacion',
        'DiferenciaConciliacion',
        'Ticker',
        'Nombre',
        'ISIN',
        'TipoInstrumento',
        'Cantidad',
        'PrecioMedio',
        'PrecioActual',
        'DivisaInstrumento',
        'DivisaWallet',
        'ValorPosicionCuenta',
        'CosteTotalCuenta',
        'PnLNoRealizadoCuenta',
        'ImpactoFXCuenta',
        'CantidadDisponible',
        'CantidadEnPies'
      ];

      const snapshotFields = [
        selected.snapshotDate,
        selected.capturedAt,
        selected.dataStatus,
        selected.baseCurrency,
        selected.reportedInvestedValue,
        selected.positionsValueSum,
        selected.reconciliationStatus,
        selected.reconciliationDifference
      ];

      const exportRows = (rows.length ? rows : [null]).map((position) => {
        const positionFields = position ? [
          position.t212Ticker,
          position.instrumentName,
          position.isin,
          position.instrumentType,
          position.quantity,
          position.averagePricePaid,
          position.currentPrice,
          position.instrumentCurrency,
          position.walletCurrency,
          position.positionValueAccount,
          position.totalCostAccount,
          position.unrealizedPnlAccount,
          position.fxImpactAccount,
          position.quantityAvailable,
          position.quantityInPies
        ] : Array(15).fill(null);

        const safePositionFields = positionFields.map((value, index) =>
          [0, 1, 2, 3, 7, 8].includes(index)
            ? escapeCsvSpreadsheetTextCell(value)
            : escapeCsvCell(value)
        );
        return [
          ...snapshotFields.map(escapeCsvCell),
          ...safePositionFields
        ].join(';');
      });

      const csv = [
        header.map(escapeCsvCell).join(';'),
        ...exportRows
      ].join('\n');
      const date = String(selected.snapshotDate || getMadridDayKey());
      triggerFileDownload(
        'aetherterm-historico-posiciones-' + date + '.csv',
        csv,
        'text/csv;charset=utf-8;'
      );
      showToast('Captura histórica CSV descargada.', 'success');
    }

    function exportPositionSnapshotComparisonCsv() {
      const comparison = positionSnapshotHistoryState.comparison;
      if (!comparison || !comparison.ok || !Array.isArray(comparison.positions)) {
        showToast('No hay una comparación válida para exportar.', 'info');
        return;
      }

      const header = [
        'FechaAnterior',
        'FechaActual',
        'DivisaBase',
        'ComparacionCompleta',
        'CambioSumaPosiciones',
        'Ticker',
        'Nombre',
        'ValorAnterior',
        'ValorActual',
        'CambioValor',
        'CambioPorcentualValor',
        'CantidadAnterior',
        'CantidadActual',
        'CambioUnidades',
        'PesoAnteriorPct',
        'PesoActualPct',
        'CambioPesoPuntosPorcentuales',
        'Estado'
      ];
      const statusLabels = {
        new: 'Nueva',
        closed: 'Cerrada',
        held: 'Se mantiene',
        not_comparable: 'No comparable'
      };
      const rows = comparison.positions.map((position) => {
        const fixedFields = [
          comparison.previousDate,
          comparison.currentDate,
          comparison.currency,
          comparison.completeComparison ? 'Sí' : 'No',
          comparison.positionsValueSumChange
        ];
        const textFields = [
          position.ticker,
          position.name || position.ticker
        ];
        const numericFields = [
          position.previousValue,
          position.currentValue,
          position.delta,
          position.deltaPct,
          position.previousQuantity,
          position.currentQuantity,
          position.quantityChange,
          position.previousWeightPct,
          position.currentWeightPct,
          position.weightChangePp
        ];
        const status = statusLabels[position.status] || 'No comparable';
        return [
          ...fixedFields.map(escapeCsvCell),
          ...textFields.map(escapeCsvSpreadsheetTextCell),
          ...numericFields.map(escapeCsvCell),
          escapeCsvSpreadsheetTextCell(status)
        ].join(';');
      });

      const csv = [
        header.map(escapeCsvCell).join(';'),
        ...rows
      ].join('\n');
      const filename = 'aetherterm-comparacion-posiciones-' +
        String(comparison.previousDate || 'anterior') + '-' +
        String(comparison.currentDate || 'actual') + '.csv';
      triggerFileDownload(filename, csv, 'text/csv;charset=utf-8;');
      showToast('Comparación histórica CSV descargada.', 'success');
    }

    function setPositionSnapshotComparisonStatus(message, tone = 'neutral', statusInput = {}) {
      const selected = positionSnapshotHistoryState.selectedSnapshot;
      const fallbackState = tone === 'error'
        ? 'error'
        : tone === 'warning'
          ? 'not_comparable'
          : tone === 'success'
            ? 'ready'
            : 'not_requested';
      return renderDashboardDataStatus('position-snapshot-history-comparison-status', {
        ...statusInput,
        state: statusInput.state || fallbackState,
        source: statusInput.source || 'Neon',
        updatedAt: statusInput.updatedAt || selected?.capturedAt || null,
        recordCount: Object.prototype.hasOwnProperty.call(statusInput, 'recordCount')
          ? statusInput.recordCount
          : null,
        recordNoun: 'posición',
        recordNounPlural: 'posiciones',
        currency: statusInput.currency || selected?.baseCurrency || null,
        requestedPeriod: statusInput.requestedPeriod ||
          (selected?.snapshotDate ? 'Comparación de ' + selected.snapshotDate : 'Comparación de capturas'),
        hasPreviousData: typeof statusInput.hasPreviousData === 'boolean'
          ? statusInput.hasPreviousData
          : Boolean(selected),
        summary: message
      });
    }

    function renderPositionSnapshotConcentrationShift(comparison) {
      const container = document.getElementById('position-snapshot-history-concentration-shift');
      if (!container) return;

      if (!comparison || comparison.ok !== true || comparison.completeComparison !== true ||
          !Array.isArray(comparison.positions) || !comparison.positions.length) {
        container.innerHTML =
          '<p class="position-history-concentration-empty">' +
            'Concentración histórica no comparable. Se necesitan dos capturas completas, ' +
            'con la misma divisa y todas las posiciones valoradas.' +
          '</p>';
        return;
      }

      const readTopWeight = (field, count) => {
        const weights = comparison.positions.map((row) => row[field]);
        if (!weights.length || weights.some((value) =>
          typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100
        )) return null;
        const total = weights.reduce((sum, value) => sum + value, 0);
        if (!Number.isFinite(total) || Math.abs(total - 100) > 0.2) return null;
        return weights.sort((a, b) => b - a).slice(0, count)
          .reduce((sum, value) => sum + value, 0);
      };

      // Each date gets its own ranking: Top 1/5 compare concentration levels,
      // not the identity or return of the individual instruments.
      const previousTop1 = readTopWeight('previousWeightPct', 1);
      const currentTop1 = readTopWeight('currentWeightPct', 1);
      const previousTop5 = readTopWeight('previousWeightPct', 5);
      const currentTop5 = readTopWeight('currentWeightPct', 5);
      if ([previousTop1, currentTop1, previousTop5, currentTop5].some((value) => value === null)) {
        container.innerHTML =
          '<p class="position-history-concentration-empty">' +
            'Los pesos de ambas capturas no suman el 100% o no están disponibles; no se publica el cambio.' +
          '</p>';
        return;
      }

      const shifts = [
        { label: 'Peso de la mayor posición (Top 1)', previous: previousTop1, current: currentTop1 },
        { label: 'Peso acumulado de las cinco mayores (Top 5)', previous: previousTop5, current: currentTop5 }
      ].map((item) => ({
        ...item,
        delta: Number((item.current - item.previous).toFixed(2))
      }));
      const maxMagnitude = Math.max(0, ...shifts.map((item) => Math.abs(item.delta)));
      const formatter = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const formatPp = (value) => (value > 0 ? '+' : '') + formatter.format(value) + ' pp';
      const tracks = shifts.map((item) => {
        const width = maxMagnitude > 0
          ? Math.min(50, Math.round((Math.abs(item.delta) / maxMagnitude) * 50))
          : 0;
        const direction = item.delta > 0
          ? 'position-history-concentration-increase'
          : item.delta < 0
            ? 'position-history-concentration-decrease'
            : 'position-history-concentration-neutral';
        const previousLabel = formatPortfolioIntelligencePercent(item.previous);
        const currentLabel = formatPortfolioIntelligencePercent(item.current);
        const deltaLabel = formatPp(item.delta);
        return [
          '<article class="position-history-concentration-card">',
          '<div class="position-history-concentration-card-head">',
          '<span>' + escapeHtml(item.label) + '</span>',
          '<strong class="' + direction + '">' + escapeHtml(deltaLabel) + '</strong>',
          '</div>',
          '<div class="position-history-concentration-values">',
          '<span>Anterior <b>' + escapeHtml(previousLabel) + '</b></span>',
          '<span>Actual <b>' + escapeHtml(currentLabel) + '</b></span>',
          '</div>',
          '<div class="position-history-concentration-track" role="img" aria-label="' +
            escapeHtml(item.label + ': ' + previousLabel + ' a ' + currentLabel + ', cambio ' + deltaLabel) + '">',
          '<span class="position-history-concentration-zero"></span>',
          '<span class="position-history-concentration-fill ' + direction +
            ' position-history-concentration-width-' + width + '"></span>',
          '</div>',
          '</article>'
        ].join('');
      }).join('');

      container.innerHTML =
        '<div class="position-history-concentration-heading">' +
          '<strong>Concentración entre capturas</strong>' +
          '<span>' + escapeHtml(comparison.previousDate || 'Anterior') + ' → ' +
            escapeHtml(comparison.currentDate || 'Actual') + '</span>' +
        '</div>' +
        '<div class="position-history-concentration-grid">' + tracks + '</div>' +
        '<p class="position-history-concentration-note">Top 1 y Top 5 se recalculan por separado en cada fecha. El cambio está expresado en puntos porcentuales (pp); no es rentabilidad ni identifica por sí solo el motivo del movimiento.</p>';
    }

    function renderPositionSnapshotComparison(comparison) {
      const panel = document.getElementById('position-snapshot-history-comparison');
      const table = document.getElementById('position-snapshot-history-comparison-table');
      if (!panel || !table) return;
      panel.classList.remove('hidden');

      const exportButton = document.getElementById('position-snapshot-history-comparison-export');
      if (exportButton) exportButton.hidden = !comparison || !comparison.ok || !comparison.positions.length;

      if (!comparison || !comparison.ok) {
        const messages = {
          missing_snapshot: 'No existe una captura anterior para comparar.',
          snapshot_error: 'Una de las capturas terminó con error; no se puede comparar.',
          currency_mismatch: 'Las capturas no comparten una misma divisa base; no se convierten importes.',
          invalid_positions: 'El detalle de posiciones no tiene un formato válido.'
        };
        table.textContent = '';
        renderPositionSnapshotConcentrationShift(null);
        const comparisonReason = comparison && comparison.reason;
        const comparisonState = comparisonReason === 'request_error' ? 'error' : 'not_comparable';
        setPositionSnapshotComparisonStatus(
          messages[comparisonReason] || (comparisonReason === 'request_error'
            ? 'No se pudo consultar la captura anterior guardada en Neon.'
            : 'No se puede realizar esta comparación.'),
          comparisonState === 'error' ? 'error' : 'warning',
          {
            state: comparisonState,
            hasPreviousData: Boolean(positionSnapshotHistoryState.selectedSnapshot),
            retryable: comparisonState === 'error',
            requestedPeriod: positionSnapshotHistoryState.selectedSnapshot?.snapshotDate
              ? 'Comparación de ' + positionSnapshotHistoryState.selectedSnapshot.snapshotDate
              : 'Comparación de capturas'
          }
        );
        return;
      }

      renderPositionSnapshotConcentrationShift(comparison);
      const changeLabel = formatPortfolioIntelligenceMoney(comparison.positionsValueSumChange, comparison.currency);
      setPositionSnapshotComparisonStatus(
        (comparison.completeComparison ? 'Comparación completa' : 'Comparación parcial') +
        ' · ' + comparison.previousDate + ' → ' + comparison.currentDate +
        ' · Cambio de la suma de posiciones: ' + changeLabel +
        (comparison.completeComparison
          ? '. Las aperturas y cierres se identifican porque ambas capturas son completas.'
          : '. Solo se comparan tickers presentes en ambas capturas y con valores disponibles; las ausencias no se consideran cero.'),
        comparison.completeComparison ? 'success' : 'warning',
        {
          state: comparison.completeComparison ? 'ready' : 'partial',
          recordCount: Array.isArray(comparison.positions) ? comparison.positions.length : null,
          currency: comparison.currency,
          updatedAt: positionSnapshotHistoryState.selectedSnapshot?.capturedAt || null,
          hasPreviousData: true,
          retryable: false
        }
      );

      if (!comparison.positions.length) {
        table.textContent = 'No hay posiciones que comparar en estas capturas.';
        return;
      }

      const statusLabels = { new: 'Nueva', closed: 'Cerrada', held: 'Se mantiene', not_comparable: 'No comparable' };
      const rows = comparison.positions.map((position) => {
        const name = escapeHtml(position.name || position.ticker);
        const ticker = escapeHtml(position.ticker);
        const previousValue = formatPortfolioIntelligenceMoney(position.previousValue, comparison.currency);
        const currentValue = formatPortfolioIntelligenceMoney(position.currentValue, comparison.currency);
        const delta = toOptionalSnapshotNumber(position.delta);
        const deltaLabel = delta === null ? '—' : formatPortfolioIntelligenceMoney(delta, comparison.currency);
        const deltaClass = delta === null ? 'text-slate-500' : delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-rose-300' : 'text-slate-300';
        const pct = position.deltaPct === null || position.deltaPct === undefined ? '—' : formatPortfolioIntelligencePercent(position.deltaPct);
        const previousQuantity = formatPositionSnapshotQuantity(position.previousQuantity);
        const currentQuantity = formatPositionSnapshotQuantity(position.currentQuantity);
        const quantityChange = position.quantityChange === null || position.quantityChange === undefined
          ? '—'
          : (position.quantityChange > 0 ? '+' : position.quantityChange < 0 ? '-' : '') + formatPositionSnapshotQuantity(Math.abs(position.quantityChange));
        const previousWeight = position.previousWeightPct === null || position.previousWeightPct === undefined
          ? '—'
          : formatPortfolioIntelligencePercent(position.previousWeightPct);
        const currentWeight = position.currentWeightPct === null || position.currentWeightPct === undefined
          ? '—'
          : formatPortfolioIntelligencePercent(position.currentWeightPct);
        const weightChange = position.weightChangePp === null || position.weightChangePp === undefined
          ? '—'
          : (position.weightChangePp > 0 ? '+' : '') + position.weightChangePp.toFixed(1) + ' pp';
        const status = statusLabels[position.status] || 'No comparable';
        return [
          '<tr class="border-t border-term-border/70">',
          '<td class="py-2 pr-3"><div class="text-xs font-semibold text-white">' + name + '</div><div class="text-[10px] font-mono text-slate-500">' + ticker + '</div></td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + previousValue + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + currentValue + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono ' + deltaClass + '">' + deltaLabel + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + pct + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + previousQuantity + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + currentQuantity + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + quantityChange + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + previousWeight + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + currentWeight + '</td>',
          '<td class="py-2 px-2 text-right text-xs font-mono ' + deltaClass + '">' + weightChange + '</td>',
          '<td class="py-2 pl-2 text-right text-[10px] text-slate-400">' + status + '</td>',
          '</tr>'
        ].join('');
      }).join('');

      table.innerHTML = [
        '<div class="overflow-x-auto"><table class="w-full min-w-[1200px] border-collapse">',
        '<thead><tr class="text-[10px] uppercase tracking-wide text-slate-500">',
        '<th class="pb-2 pr-3 text-left font-semibold">Instrumento</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Anterior</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Actual</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Cambio valor</th>',
        '<th class="pb-2 px-2 text-right font-semibold">% cambio valor</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Cant. ant.</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Cant. act.</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Cambio uds.</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Peso ant.</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Peso act.</th>',
        '<th class="pb-2 px-2 text-right font-semibold">Cambio peso</th>',
        '<th class="pb-2 pl-2 text-right font-semibold">Estado</th>',
        '</tr></thead><tbody>', rows, '</tbody></table></div>'
      ].join('');
    }

    async function loadPositionSnapshotComparison() {
      if (positionSnapshotHistoryState.comparisonInFlight) return positionSnapshotHistoryState.comparisonInFlight;
      if (positionSnapshotHistoryState.inFlight) return positionSnapshotHistoryState.inFlight;
      const selected = positionSnapshotHistoryState.selectedSnapshot;
      if (!selected || !selected.snapshotDate) return null;

      const button = document.getElementById('position-snapshot-history-compare');
      const select = document.getElementById('position-snapshot-history-date');
      const olderButton = document.getElementById('position-snapshot-history-older');
      const panel = document.getElementById('position-snapshot-history-comparison');
      if (button) { button.disabled = true; button.textContent = 'Comparando…'; }
      if (select) select.disabled = true;
      if (olderButton) olderButton.disabled = true;
      if (panel) panel.classList.remove('hidden');
      setPositionSnapshotComparisonStatus(
        'Consultando la captura anterior guardada en Neon. No se consulta Trading 212…',
        'neutral',
        {
          state: 'loading',
          hasPreviousData: true,
          currency: selected.baseCurrency,
          requestedPeriod: 'Comparación de ' + selected.snapshotDate
        }
      );

      positionSnapshotHistoryState.comparisonInFlight = (async () => {
        try {
          const endpoint = '/api/position-snapshots?limit=1&offset=0&snapshotDate=' + encodeURIComponent(selected.snapshotDate) + '&includePrevious=1';
          const response = await fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' });
          let payload = {};
          try { payload = await response.json(); }
          catch (error) { throw new Error('El servidor devolvió una respuesta de comparación no válida.'); }
          if (!response.ok || payload.configured === false) {
            throw new Error(payload.error || 'No se pudo leer la captura anterior (HTTP ' + response.status + ').');
          }
          if (!payload.previousSnapshot) {
            renderPositionSnapshotComparison({ ok: false, reason: 'missing_snapshot' });
            return null;
          }
          const compare = window.comparePositionSnapshots;
          if (typeof compare !== 'function') throw new Error('No se ha podido cargar el módulo de comparación de capturas.');
          const result = compare(
            payload.selectedSnapshot || selected,
            Array.isArray(payload.positions) ? payload.positions : [],
            payload.previousSnapshot,
            Array.isArray(payload.previousPositions) ? payload.previousPositions : []
          );
          positionSnapshotHistoryState.comparison = result;
          renderPositionSnapshotComparison(result);
          return result;
        } catch (error) {
          renderPositionSnapshotComparison({ ok: false, reason: 'request_error' });
          setPositionSnapshotComparisonStatus(error && error.message ? error.message : 'No se pudo comparar el histórico.', 'error');
          return null;
        } finally {
          if (button) { button.disabled = false; button.textContent = 'Comparar con la captura anterior'; }
          if (select) select.disabled = false;
          if (olderButton) olderButton.disabled = false;
          positionSnapshotHistoryState.comparisonInFlight = null;
        }
      })();
      return positionSnapshotHistoryState.comparisonInFlight;
    }

    function renderPositionSnapshotAnalytics(selected, positions) {
      const set = (id, value) => {
        const node = document.getElementById(id);
        if (node) node.textContent = value;
      };
      const currency = selected && selected.baseCurrency ? selected.baseCurrency : '';
      set('position-snapshot-history-analytics-currency', currency || 'Divisa no disponible');
      set('position-snapshot-history-analysis-count',
        selected && selected.positionCount !== null && selected.positionCount !== undefined
          ? String(selected.positionCount)
          : '—');
      set('position-snapshot-history-analysis-top1', '—');
      set('position-snapshot-history-analysis-top5', '—');
      set('position-snapshot-history-analysis-top10', '—');
      set('position-snapshot-history-analysis-effective', '—');
      set('position-snapshot-history-analysis-hhi', '—');
      const topHoldingsContainer = document.getElementById('position-snapshot-history-analysis-top-holdings');
      if (topHoldingsContainer) {
        topHoldingsContainer.innerHTML = '<p class="text-xs text-slate-500">No disponible para esta captura.</p>';
      }

      const setAnalyticsCoverageStatus = (state, summary) => renderDashboardDataStatus(
        'position-snapshot-history-analytics-status',
        {
          state,
          source: 'Histórico de posiciones',
          recordCount: selected &&
            selected.positionCount !== null &&
            selected.positionCount !== undefined &&
            selected.positionCount !== '' &&
            Number.isSafeInteger(Number(selected.positionCount))
              ? Number(selected.positionCount)
              : null,
          recordNoun: 'posición',
          recordNounPlural: 'posiciones',
          requestedPeriod: 'Captura seleccionada',
          hasPreviousData: Boolean(selected),
          summary
        },
        true
      );

      if (!selected) {
        setAnalyticsCoverageStatus(
          'not_requested',
          'Selecciona una captura histórica para calcular concentración y distribución.'
        );
        const unavailable = '<p class="text-xs text-slate-500">Selecciona una captura para ver el análisis.</p>';
        const currencyBreakdown = document.getElementById('position-snapshot-history-analysis-currency');
        const typeBreakdown = document.getElementById('position-snapshot-history-analysis-type');
        if (currencyBreakdown) currencyBreakdown.innerHTML = unavailable;
        if (typeBreakdown) typeBreakdown.innerHTML = unavailable;
        return;
      }

      const partialMessage = 'Captura parcial o errónea: no se publican porcentajes ni métricas de concentración.';
      if (selected.dataStatus !== 'complete') {
        setAnalyticsCoverageStatus(
          selected.dataStatus === 'error' ? 'error' : 'partial',
          partialMessage
        );
        const unavailable = '<p class="text-xs text-slate-500">No disponible en una captura parcial.</p>';
        const currencyBreakdown = document.getElementById('position-snapshot-history-analysis-currency');
        const typeBreakdown = document.getElementById('position-snapshot-history-analysis-type');
        if (currencyBreakdown) currencyBreakdown.innerHTML = unavailable;
        if (typeBreakdown) typeBreakdown.innerHTML = unavailable;
        return;
      }

      const calculate = window.calculatePortfolioComposition;
      if (typeof calculate !== 'function') {
        setAnalyticsCoverageStatus('error', 'No se ha podido cargar el motor analítico histórico.');
        return;
      }

      const result = calculate({
        positions: Array.isArray(positions) ? positions : [],
        baseCurrency: currency,
        reportedInvestedValue: selected.reportedInvestedValue
      });
      if (!result || !result.ok || result.valuationStatus !== 'complete') {
        setAnalyticsCoverageStatus(
          'not_comparable',
          'La captura figura como completa, pero su valoración histórica no es comparable; se ocultan las métricas.'
        );
        const unavailable = '<p class="text-xs text-slate-500">Valoración no comparable.</p>';
        const currencyBreakdown = document.getElementById('position-snapshot-history-analysis-currency');
        const typeBreakdown = document.getElementById('position-snapshot-history-analysis-type');
        if (currencyBreakdown) currencyBreakdown.innerHTML = unavailable;
        if (typeBreakdown) typeBreakdown.innerHTML = unavailable;
        return;
      }

      const concentration = result.concentration;
      set('position-snapshot-history-analysis-top1',
        concentration ? formatPortfolioIntelligencePercent(concentration.top1WeightPct) : '—');
      set('position-snapshot-history-analysis-top5',
        concentration ? formatPortfolioIntelligencePercent(concentration.top5WeightPct) : '—');
      set('position-snapshot-history-analysis-top10',
        concentration ? formatPortfolioIntelligencePercent(concentration.top10WeightPct) : '—');
      set('position-snapshot-history-analysis-effective',
        concentration ? concentration.effectiveHoldings.toFixed(1) : '—');
      set('position-snapshot-history-analysis-hhi',
        concentration ? Math.round(concentration.hhi).toLocaleString('es-ES') : '—');
      if (topHoldingsContainer) {
        const topRows = Array.isArray(result.topHoldings) ? result.topHoldings.slice(0, 10) : [];
        if (!topRows.length) {
          topHoldingsContainer.innerHTML = '<p class="text-xs text-slate-500">No hay posiciones valoradas para ordenar.</p>';
        } else {
          topHoldingsContainer.innerHTML = topRows.map((holding, index) => {
            const name = escapeHtml(holding.name || holding.t212Ticker || 'Instrumento');
            const ticker = escapeHtml(holding.t212Ticker || '');
            const value = formatPortfolioIntelligenceMoney(holding.value, currency);
            const weight = formatPortfolioIntelligencePercent(holding.weightPct);
            return [
              '<div class="flex items-center justify-between gap-3 border-b border-term-border/60 py-2 last:border-b-0">',
              '<div class="min-w-0 flex items-center gap-2">',
              '<span class="w-5 shrink-0 text-[10px] font-mono text-slate-500">' + (index + 1) + '.</span>',
              '<div class="min-w-0"><div class="truncate text-xs font-semibold text-white">' + name + '</div>',
              '<div class="text-[10px] font-mono text-slate-500">' + ticker + '</div></div></div>',
              '<div class="shrink-0 text-right"><div class="text-xs font-mono font-semibold text-amber-300">' + weight + '</div>',
              '<div class="text-[10px] font-mono text-slate-500">' + value + '</div></div>',
              '</div>'
            ].join('');
          }).join('');
        }
      }
      setAnalyticsCoverageStatus(
        concentration ? 'ready' : 'empty',
        concentration
          ? 'Análisis de la captura completa. La concentración se calcula solo sobre las posiciones abiertas; el efectivo queda excluido.'
          : 'Captura completa sin posiciones valoradas; no existe concentración que calcular.'
      );

      renderPortfolioIntelligenceBreakdown(
        'position-snapshot-history-analysis-currency',
        result.exposures && result.exposures.byQuoteCurrency,
        currency
      );
      renderPortfolioIntelligenceBreakdown(
        'position-snapshot-history-analysis-type',
        result.exposures && result.exposures.byAssetType,
        currency
      );
    }

    function renderPositionSnapshotHistory(payload) {
      const content = document.getElementById('position-snapshot-history-content');
      const select = document.getElementById('position-snapshot-history-date');
      const count = document.getElementById('position-snapshot-history-count');
      const summary = document.getElementById('position-snapshot-history-summary');
      const positionsContainer = document.getElementById('position-snapshot-history-positions');
      if (!content || !select || !summary || !positionsContainer) return;

      const pageSnapshots = Array.isArray(payload && payload.snapshots) ? payload.snapshots : [];
      const selected = payload && payload.selectedSnapshot ? payload.selectedSnapshot : (pageSnapshots[0] || null);
      const snapshots = pageSnapshots.slice();
      if (selected && !snapshots.some((row) => row.snapshotDate === selected.snapshotDate)) {
        snapshots.push(selected);
      }
      positionSnapshotHistoryState.snapshots = snapshots;
      positionSnapshotHistoryState.selectedSnapshot = selected;
      positionSnapshotHistoryState.positions = Array.isArray(payload && payload.positions) ? payload.positions : [];
      positionSnapshotHistoryState.hasMore = payload.hasMore === true;
      positionSnapshotHistoryState.comparison = null;
      const comparisonButton = document.getElementById('position-snapshot-history-compare');
      const exportButton = document.getElementById('position-snapshot-history-export');
      const comparisonPanel = document.getElementById('position-snapshot-history-comparison');
      if (comparisonButton) {
        comparisonButton.hidden = !selected || selected.dataStatus === 'error';
        comparisonButton.disabled = false;
        comparisonButton.textContent = 'Comparar con la captura anterior';
      }
      if (comparisonPanel) comparisonPanel.classList.add('hidden');
      if (exportButton) {
        exportButton.hidden = !selected || selected.dataStatus === 'error';
        exportButton.disabled = selected?.dataStatus === 'error';
      }
      const olderButton = document.getElementById('position-snapshot-history-older');
      if (olderButton) olderButton.hidden = !positionSnapshotHistoryState.hasMore;

      if (!selected) {
        content.classList.add('hidden');
        const confirmedEmpty = payload?.configured === true &&
          payload?.ready === true &&
          payload?.stableIdentityConfigured === true &&
          pageSnapshots.length === 0 &&
          payload.hasMore === false;
        const message = confirmedEmpty
          ? 'Neon ha confirmado que todavía no hay capturas diarias guardadas.'
          : 'No hay capturas diarias disponibles para mostrar; la consulta no ha confirmado un histórico vacío.';
        setPositionSnapshotHistoryStatus(
          message,
          confirmedEmpty ? 'neutral' : 'warning',
          {
            state: confirmedEmpty ? 'empty' : 'partial',
            recordCount: confirmedEmpty ? 0 : null,
            recordNoun: 'captura',
            recordNounPlural: 'capturas',
            hasPreviousData: false,
            stableIdentityConfigured: payload?.stableIdentityConfigured === true
          }
        );
        return;
      }

      const statusLabels = { complete: 'Completa', partial: 'Parcial', error: 'Error' };
      const selectRows = snapshots.slice();
      if (!selectRows.some((row) => row.snapshotDate === selected.snapshotDate)) selectRows.unshift(selected);
      select.innerHTML = selectRows.map((row) => {
        const date = escapeHtml(row.snapshotDate || 'Fecha desconocida');
        const status = statusLabels[row.dataStatus] || 'Parcial';
        const number = row.positionCount === null || row.positionCount === undefined ? '—' : String(row.positionCount);
        return '<option value="' + date + '">' + date + ' · ' + status + ' · ' + number + ' posiciones</option>';
      }).join('');
      select.value = String(selected.snapshotDate || '');
      if (count) {
        count.textContent = snapshots.length + ' capturas cargadas' +
          (positionSnapshotHistoryState.hasMore ? ' · hay más antiguas' : '');
      }
      content.classList.remove('hidden');

      const baseCurrency = selected.baseCurrency || '';
      const countLabel = selected.positionCount === null || selected.positionCount === undefined
        ? '—'
        : String(selected.positionCount);
      const capturedAt = Date.parse(String(selected.capturedAt || ''));
      const capturedLabel = Number.isFinite(capturedAt)
        ? new Date(capturedAt).toLocaleString('es-ES', {
            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
          })
        : 'hora desconocida';
      const statusLabel = statusLabels[selected.dataStatus] || 'Parcial';
      const summaryParts = [
        'Captura ' + (selected.snapshotDate || '—') + ' · ' + statusLabel + ' · ' + countLabel + ' posiciones',
        'Registrada: ' + capturedLabel,
        'Invertido según T212: ' + formatPortfolioIntelligenceMoney(selected.reportedInvestedValue, baseCurrency),
        'Suma de posiciones: ' + formatPortfolioIntelligenceMoney(selected.positionsValueSum, baseCurrency),
        'Diferencia: ' + formatPortfolioIntelligenceMoney(selected.reconciliationDifference, baseCurrency)
      ];
      if (selected.errorMessage) summaryParts.push(String(selected.errorMessage));
      summary.textContent = summaryParts.join(' · ');

      renderPositionSnapshotTrend(
        'position-snapshot-history-trend',
        snapshots,
        baseCurrency
      );
      renderPositionSnapshotAnalytics(selected, positionSnapshotHistoryState.positions);

      const rows = positionSnapshotHistoryState.positions;
      if (selected.dataStatus === 'error') {
        positionsContainer.innerHTML = '<p class="text-xs text-rose-300">Esta captura terminó con error. No hay detalle de posiciones válido que mostrar.</p>';
      } else if (!rows.length) {
        positionsContainer.innerHTML = selected.dataStatus === 'complete' && selected.positionCount === 0
          ? '<p class="text-xs text-slate-400">La captura confirma que no había posiciones abiertas ese día.</p>'
          : '<p class="text-xs text-amber-200">Esta captura no contiene posiciones detalladas. Puede estar incompleta o no disponer de datos valorables.</p>';
      } else {
        const body = rows.map((position) => {
          const name = escapeHtml(position.instrumentName || position.t212Ticker || 'Instrumento');
          const ticker = escapeHtml(position.t212Ticker || '');
          const type = escapeHtml(position.instrumentType || position.isin || '');
          const pnl = toOptionalSnapshotNumber(position.unrealizedPnlAccount);
          const pnlClass = pnl === null ? 'text-slate-500' : 'text-slate-300';
          const walletCurrency = typeof position.walletCurrency === 'string'
            ? position.walletCurrency.trim().toUpperCase()
            : '';
          const hasWalletCurrency = /^[A-Z]{3}$/.test(walletCurrency);
          const positionValueLabel = hasWalletCurrency
            ? formatPortfolioIntelligenceMoney(position.positionValueAccount, walletCurrency)
            : '—';
          const positionPnlLabel = hasWalletCurrency
            ? formatPortfolioIntelligenceMoney(position.unrealizedPnlAccount, walletCurrency)
            : '—';
          return [
            '<tr class="border-t border-term-border/70">',
            '<td class="py-2 pr-3"><div class="text-xs font-semibold text-white">' + name + '</div>',
            '<div class="text-[10px] font-mono text-slate-500">' + ticker + (type ? ' · ' + type : '') + '</div></td>',
            '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + formatPositionSnapshotQuantity(position.quantity) + '</td>',
            '<td class="py-2 px-2 text-right text-xs font-mono text-slate-300">' + formatPortfolioIntelligenceMoney(position.currentPrice, position.instrumentCurrency) + '</td>',
            '<td class="py-2 px-2 text-right text-xs font-mono text-white">' + positionValueLabel + '</td>',
            '<td class="py-2 pl-2 text-right text-xs font-mono ' + pnlClass + '">' + positionPnlLabel + '</td>',
            '</tr>'
          ].join('');
        }).join('');
        positionsContainer.innerHTML = [
          '<div class="overflow-x-auto"><table class="w-full min-w-[640px] border-collapse">',
          '<thead><tr class="text-[10px] uppercase tracking-wide text-slate-500">',
          '<th class="pb-2 pr-3 text-left font-semibold">Instrumento</th>',
          '<th class="pb-2 px-2 text-right font-semibold">Cantidad</th>',
          '<th class="pb-2 px-2 text-right font-semibold">Precio</th>',
          '<th class="pb-2 px-2 text-right font-semibold">Valor wallet</th>',
          '<th class="pb-2 pl-2 text-right font-semibold">P&amp;L</th>',
          '</tr></thead><tbody>', body, '</tbody></table></div>'
        ].join('');
      }

      const latestHistoryCaptureMs = snapshots.reduce((latest, row) => {
        const timestamp = Date.parse(String(row?.capturedAt || ''));
        return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
      }, 0);
      const historyCaptureIsStale = latestHistoryCaptureMs > 0 &&
        Date.now() - latestHistoryCaptureMs > 36 * 60 * 60 * 1000;
      const historyHasMore = payload.hasMore === true;
      const stableIdentity = payload.stableIdentityConfigured === true;
      let selectedHistoryState = 'ready';
      let selectedHistoryMessage = 'Captura completa del ' + selected.snapshotDate + '.';
      if (selected.dataStatus === 'error') {
        selectedHistoryState = 'error';
        selectedHistoryMessage = 'La captura ' + selected.snapshotDate + ' terminó con error; no se presenta como una cartera vacía.';
      } else if (selected.reconciliationStatus === 'difference') {
        selectedHistoryState = 'needs_reconciliation';
        selectedHistoryMessage = 'La captura ' + selected.snapshotDate + ' requiere conciliar la suma de posiciones con el resumen de Trading 212.';
      } else if (selected.reconciliationStatus === 'not_comparable') {
        selectedHistoryState = 'not_comparable';
        selectedHistoryMessage = 'La captura existe, pero sus importes no permiten una conciliación comparable.';
      } else if (selected.dataStatus === 'partial') {
        selectedHistoryState = 'partial';
        selectedHistoryMessage = 'La captura ' + selected.snapshotDate + ' es parcial. Los campos ausentes permanecen como no disponibles.';
      } else if (selected.positionCount === 0) {
        selectedHistoryState = 'empty';
        selectedHistoryMessage = 'La captura completa confirma que no había posiciones abiertas el ' + selected.snapshotDate + '.';
      } else if (historyHasMore || !stableIdentity) {
        selectedHistoryState = 'partial';
        selectedHistoryMessage = 'La captura seleccionada es válida, pero el histórico global sigue incompleto: ' +
          (historyHasMore ? 'hay capturas anteriores pendientes de cargar' : 'falta configurar una identidad estable de cuenta') + '.';
      } else if (historyCaptureIsStale) {
        selectedHistoryState = 'stale';
        selectedHistoryMessage = 'Se conserva el histórico diario, pero la última captura supera las 36 horas.';
      }
      setPositionSnapshotHistoryStatus(
        selectedHistoryMessage,
        selectedHistoryState === 'error' ? 'error' :
          ['partial', 'needs_reconciliation', 'not_comparable', 'stale'].includes(selectedHistoryState) ? 'warning' :
            selectedHistoryState === 'ready' ? 'success' : 'neutral',
        {
          state: selectedHistoryState,
          source: 'Neon',
          updatedAt: selected.capturedAt,
          recordCount: selected.positionCount,
          recordNoun: 'posición',
          recordNounPlural: 'posiciones',
          currency: selected.baseCurrency,
          requestedPeriod: 'Captura ' + selected.snapshotDate,
          coveredFrom: snapshots.length
            ? snapshots.reduce((oldest, row) => {
                const timestamp = Date.parse(String(row?.capturedAt || ''));
                return Number.isFinite(timestamp) && (!oldest || timestamp < oldest) ? timestamp : oldest;
              }, 0) || null
            : null,
          coveredTo: latestHistoryCaptureMs > 0 ? new Date(latestHistoryCaptureMs).toISOString() : null,
          hasPreviousData: true,
          isStale: selectedHistoryState === 'stale',
          retryable: ['error', 'partial', 'stale'].includes(selectedHistoryState),
          reasonCodes: [
            ...(selected.dataStatus === 'partial' ? ['snapshot_record_partial'] : []),
            ...(selected.reconciliationStatus === 'difference' ? ['position_reconciliation_difference'] : []),
            ...(historyHasMore ? ['snapshot_history_has_more'] : []),
            ...(!stableIdentity ? ['stable_identity_pending'] : []),
            ...(historyCaptureIsStale ? ['snapshot_history_stale'] : [])
          ]
        }
      );
    }

    async function loadPositionSnapshotHistory(snapshotDate = '', appendOlder = false) {
      if (positionSnapshotHistoryState.inFlight) return positionSnapshotHistoryState.inFlight;
      const button = document.getElementById('position-snapshot-history-load');
      const olderButton = document.getElementById('position-snapshot-history-older');
      const select = document.getElementById('position-snapshot-history-date');
      if (button) { button.disabled = true; button.textContent = 'Consultando histórico…'; }
      if (olderButton && appendOlder) { olderButton.disabled = true; olderButton.textContent = 'Cargando…'; }
      if (select) select.disabled = true;
      positionSnapshotHistoryState.lastError = null;
      setPositionSnapshotHistoryStatus(
        'Consultando las capturas guardadas en Neon. Esta lectura no consulta Trading 212…',
        'neutral',
        {
          state: 'loading',
          hasPreviousData: positionSnapshotHistoryState.snapshots.length > 0,
          recordCount: positionSnapshotHistoryState.snapshots.length || null,
          recordNoun: 'captura',
          recordNounPlural: 'capturas',
          retryable: false
        }
      );

      positionSnapshotHistoryState.inFlight = (async () => {
        try {
          const offset = appendOlder ? positionSnapshotHistoryState.pageOffset : 0;
          const suffix = snapshotDate ? '&snapshotDate=' + encodeURIComponent(snapshotDate) : '';
          const endpoint = '/api/position-snapshots?limit=90&offset=' + offset + suffix;
          const response = await fetch(endpoint, { headers: { Accept: 'application/json' }, cache: 'no-store' });
          let payload = {};
          try { payload = await response.json(); }
          catch (error) { throw new Error('El servidor devolvió una respuesta de histórico no válida.'); }
          if (payload.configured === false) {
            positionSnapshotHistoryState.configured = false;
            positionSnapshotHistoryState.stableIdentityConfigured = false;
            const configurationMessage = payload.error || 'Neon no está configurado para leer el histórico detallado.';
            setPositionSnapshotHistoryStatus(configurationMessage, 'warning', {
              state: 'not_configured',
              hasPreviousData: positionSnapshotHistoryState.snapshots.length > 0,
              recordCount: positionSnapshotHistoryState.snapshots.length || null,
              recordNoun: 'captura',
              recordNounPlural: 'capturas'
            });
            return payload;
          }
          if (!response.ok) {
            throw new Error(payload.error || 'No se pudo leer el histórico (HTTP ' + response.status + ').');
          }
          if (payload.migrationRequired) {
            positionSnapshotHistoryState.configured = true;
            positionSnapshotHistoryState.stableIdentityConfigured = payload.stableIdentityConfigured === true;
            const migrationMessage = 'El histórico detallado aún no está inicializado. La migración SQL es manual y requiere autorización; no se aplica desde la aplicación.';
            if (!positionSnapshotHistoryState.snapshots.length) {
              document.getElementById('position-snapshot-history-content')?.classList.add('hidden');
            }
            setPositionSnapshotHistoryStatus(migrationMessage, 'warning', {
              state: 'not_configured',
              hasPreviousData: positionSnapshotHistoryState.snapshots.length > 0,
              recordCount: positionSnapshotHistoryState.snapshots.length || null,
              recordNoun: 'captura',
              recordNounPlural: 'capturas'
            });
            return payload;
          }
          positionSnapshotHistoryState.configured = payload.configured === true;
          positionSnapshotHistoryState.stableIdentityConfigured = payload.stableIdentityConfigured === true;
          positionSnapshotHistoryState.lastFetchedAt = Date.now();
          positionSnapshotHistoryState.lastError = null;
          if (!Array.isArray(payload.snapshots) || typeof payload.ready !== 'boolean') {
            throw new Error('La respuesta del histórico detallado está incompleta o no es válida.');
          }
          const fetchedPageRows = payload.snapshots;
          if (appendOlder && payload.ready) {
            const previousSelected = positionSnapshotHistoryState.selectedSnapshot;
            const previousPositions = positionSnapshotHistoryState.positions;
            positionSnapshotHistoryState.pageOffset += fetchedPageRows.length;
            const combined = positionSnapshotHistoryState.snapshots.concat(fetchedPageRows);
            const uniqueByDate = new Map();
            combined.forEach((row) => {
              if (row && row.snapshotDate) uniqueByDate.set(row.snapshotDate, row);
            });
            payload.snapshots = Array.from(uniqueByDate.values());
            payload.selectedSnapshot = previousSelected || payload.selectedSnapshot;
            payload.positions = previousSelected ? previousPositions : payload.positions;
          } else {
            positionSnapshotHistoryState.pageOffset = fetchedPageRows.length;
          }
          renderPositionSnapshotHistory(payload);
          return payload;
        } catch (error) {
          const errorMessage = error && error.message
            ? error.message
            : 'No se pudo leer el histórico diario de posiciones.';
          positionSnapshotHistoryState.lastError = String(errorMessage).slice(0, 220);
          setPositionSnapshotHistoryStatus(positionSnapshotHistoryState.lastError, 'error', {
            state: 'error',
            hasPreviousData: positionSnapshotHistoryState.snapshots.length > 0,
            recordCount: positionSnapshotHistoryState.snapshots.length || null,
            recordNoun: 'captura',
            recordNounPlural: 'capturas',
            isStale: positionSnapshotHistoryState.snapshots.length > 0,
            retryable: true
          });
          return null;
        } finally {
          if (button) {
            button.disabled = false;
            button.textContent = positionSnapshotHistoryState.snapshots.length ? 'Actualizar histórico' : 'Cargar histórico diario';
          }
          if (select) select.disabled = false;
          if (olderButton) {
            olderButton.disabled = false;
            olderButton.textContent = 'Cargar capturas más antiguas';
          }
          positionSnapshotHistoryState.inFlight = null;
        }
      })();
      return positionSnapshotHistoryState.inFlight;
    }

    function loadOlderPositionSnapshotHistory() {
      if (!positionSnapshotHistoryState.hasMore || !positionSnapshotHistoryState.selectedSnapshot) return null;
      return loadPositionSnapshotHistory(positionSnapshotHistoryState.selectedSnapshot.snapshotDate, true);
    }


    function renderPortfolioSectionCards(positions, currency) {
      const grid = document.getElementById('portfolio-positions-grid');
      if (!grid) return;

      lastDedupedPositions = Array.isArray(positions) ? positions : [];
      lastAccountCurrency = ensureAccountFxMap(currency);

      if (!lastDedupedPositions.length) {
        const summaryValueLabel = document.getElementById('portfolio-summary-value-label');
        const summaryValue = document.getElementById('portfolio-summary-value');
        const summaryCount = document.getElementById('portfolio-summary-count');
        const summaryCoverage = document.getElementById('portfolio-summary-coverage');
        const summaryCoverageCard = document.getElementById('portfolio-summary-coverage-card');
        if (summaryValueLabel) summaryValueLabel.textContent = 'Valor de cartera';
        if (summaryValue) summaryValue.textContent = '—';
        if (summaryCount) summaryCount.textContent = '0';
        if (summaryCoverage) summaryCoverage.textContent = '0 / 0';
        if (summaryCoverageCard) {
          summaryCoverageCard.classList.remove('portfolio-summary-card-warning');
          summaryCoverageCard.setAttribute('aria-label', 'No hay posiciones abiertas para valorar.');
        }
        grid.innerHTML = `<div class="col-span-full p-3 rounded-xl bg-term-bg border border-term-border text-slate-400">No hay posiciones abiertas en tu cuenta Invest actualmente.</div>`;
        return;
      }

      const positionValuations = lastDedupedPositions.map((position) =>
        detectPositionMetricsSafeVal(position, lastAccountCurrency)
      );
      const valuedCount = positionValuations.filter((value) =>
        value !== null && Number.isFinite(value) && value > 0
      ).length;
      const knownPortfolioValue = positionValuations.reduce((sum, value) =>
        value !== null && Number.isFinite(value) && value > 0 ? sum + value : sum
      , 0);
      const valuationComplete = valuedCount === lastDedupedPositions.length &&
        lastDedupedPositions.length > 0 &&
        Number.isFinite(knownPortfolioValue) &&
        knownPortfolioValue > 0;
      // A partial denominator would turn the valued subset into a false 100% portfolio.
      const totalPortfolioValue = valuationComplete ? knownPortfolioValue : 0;

      const summaryValueLabel = document.getElementById('portfolio-summary-value-label');
      const summaryValue = document.getElementById('portfolio-summary-value');
      const summaryCount = document.getElementById('portfolio-summary-count');
      const summaryCoverage = document.getElementById('portfolio-summary-coverage');
      const summaryCoverageCard = document.getElementById('portfolio-summary-coverage-card');
      if (summaryValueLabel) {
        summaryValueLabel.textContent = valuationComplete ? 'Valor total de cartera' : 'Valor conocido · subtotal';
      }
      if (summaryValue) {
        summaryValue.textContent = knownPortfolioValue > 0
          ? (valuationComplete ? '' : '~') +
            knownPortfolioValue.toLocaleString('es-ES', { maximumFractionDigits: 2 }) +
            ' ' + escapeHtml(lastAccountCurrency || '—')
          : '—';
      }
      if (summaryCount) summaryCount.textContent = String(lastDedupedPositions.length);
      if (summaryCoverage) summaryCoverage.textContent =
        valuedCount + ' / ' + lastDedupedPositions.length;
      if (summaryCoverageCard) {
        summaryCoverageCard.classList.toggle('portfolio-summary-card-warning', !valuationComplete);
        summaryCoverageCard.setAttribute(
          'aria-label',
          valuationComplete
            ? 'Todas las posiciones tienen valoración comparable'
            : valuedCount + ' de ' + lastDedupedPositions.length +
              ' posiciones tienen valoración comparable; los pesos de cartera se ocultan'
        );
      }

      const sortMode = document.getElementById('portfolio-sort-select')?.value || 'WEIGHT_DESC';
      const enriched = lastDedupedPositions.map(p => ({
        raw: p,
        metrics: computePositionMetrics(p, totalPortfolioValue, lastAccountCurrency)
      }));

      enriched.sort((a, b) => {
        if (sortMode === 'PPL_DESC') return b.metrics.ppl - a.metrics.ppl;
        if (sortMode === 'PPL_ASC') return a.metrics.ppl - b.metrics.ppl;
        if (sortMode === 'PCT_DESC') {
          const ap = a.metrics.pct ?? -Infinity;
          const bp = b.metrics.pct ?? -Infinity;
          return bp - ap;
        }
        const aw = a.metrics.weight ?? -1;
        const bw = b.metrics.weight ?? -1;
        return bw - aw;
      });

      const safeCcy = escapeHtml(lastAccountCurrency || '—');
      grid.innerHTML = enriched.map(({ raw: p, metrics: m }) => {
        const idx = quickAssetsList.findIndex(a => a.short === p.short && a.source === 'T212');
        const pSign = m.ppl >= 0 ? '+' : '';
        const pCls = m.ppl >= 0 ? 'text-emerald-400' : 'text-rose-400';
        const returnMarkerPosition = m.pct === null || !Number.isFinite(m.pct)
          ? null
          : Math.round((Math.max(-10, Math.min(10, m.pct)) + 10)) * 5;
        const returnMarkerTone = m.pct !== null && m.pct >= 0
          ? 'position-return-marker-positive'
          : 'position-return-marker-negative';
        const onClickAttr = idx >= 0 ? `data-select-quick-asset-index="${idx}"` : '';
        const safeShort = escapeHtml(p.short);
        const safeLabel = escapeHtml(p.label);
        const safeUnitCcy = escapeHtml(m.unitCcy);
        const unitBadge = safeUnitCcy
          ? `<span class="px-1 rounded text-[11px] font-mono bg-term-bg text-slate-400 border border-term-border">${safeUnitCcy}</span>`
          : '';
        const unitSuffix = safeUnitCcy ? ` ${safeUnitCcy}` : '';
        const isFav = isSymbolFavorite(p.tvSymbol);

        const pplDisplay = m.hasValidValuation ? `${pSign}${m.ppl.toFixed(2)} ${safeCcy}` : '—';
        const pctDisplay = (m.hasValidValuation && m.pct !== null)
          ? `${m.pct >= 0 ? '+' : ''}${m.pct.toFixed(1)}%`
          : '—';
        const valDisplay = (m.hasValidValuation && m.val !== null)
          ? `~${m.val.toFixed(1)} ${safeCcy}`
          : '—';
        const weightDisplay = valuationComplete && m.hasValidValuation && m.weight !== null
          ? `${m.weight.toFixed(1)}%`
          : 'No comparable';
        const barWidth = (valuationComplete && m.hasValidValuation && m.weight !== null)
          ? Math.min(100, Math.max(0, m.weight)).toFixed(1)
          : '0';
        const barWidthClass = Math.round(Number(barWidth));
        const returnTrackHtml = returnMarkerPosition === null
          ? '<div class="position-return-unavailable">Rentabilidad no disponible</div>'
          : '<div class="position-return-track" role="img" aria-label="Variación frente al precio medio: ' +
            escapeHtml(pctDisplay) + '. Escala limitada a menos diez y más diez por ciento.">' +
            '<span class="position-return-zero" aria-hidden="true"></span>' +
            '<span class="position-return-marker ' + returnMarkerTone +
              ' position-return-marker-' + returnMarkerPosition + '" aria-hidden="true"></span>' +
          '</div>';

        const qtyClean = formatCleanQty(m.qty);
        return `
          <div ${onClickAttr} class="p-3 rounded-lg bg-term-card hover:bg-term-elevated border border-term-border cursor-pointer transition flex flex-col justify-between gap-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span class="font-bold text-white truncate">${safeShort}</span>
                ${unitBadge}
                ${getPositionMarketBadgeHtml(p.tvSymbol)}
              </div>
              <span class="font-bold whitespace-nowrap ${m.hasValidValuation ? pCls : 'text-slate-400'} shrink-0">${pplDisplay}</span>
            </div>
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="text-slate-300 truncate">${safeLabel}</span>
              <span class="font-bold whitespace-nowrap ${m.hasValidValuation ? pCls : 'text-slate-400'} shrink-0">${pctDisplay}</span>
            </div>
            <div class="space-y-1 text-xs text-slate-400 pt-1.5 border-t border-term-border/70">
              <div class="flex items-center justify-between gap-2">
                <span class="whitespace-nowrap">${qtyClean} uds</span>
                <span class="whitespace-nowrap">Med ${m.avg > 0 ? m.avg.toFixed(2) : '—'}${unitSuffix}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span>Actual ${m.cur.toFixed(2)}${unitSuffix}</span>
                <span>${valDisplay}</span>
              </div>
            </div>
            <div class="position-return-block">
              ${returnTrackHtml}
            </div>
            <div class="space-y-1 pt-0.5">
              <div class="flex items-center justify-between text-xs text-slate-400">
                <span>${valuationComplete ? 'Peso en cartera' : 'Peso suspendido'}</span>
                <span class="text-amber-300 font-bold whitespace-nowrap">${weightDisplay}</span>
              </div>
              <div class="position-weight-track">
                <div class="position-weight-fill bar-width-${barWidthClass}"></div>
              </div>
            </div>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('[data-select-quick-asset-index]').forEach((card) => {
        card.addEventListener('click', () => {
          selectQuickAssetByIndex(Number(card.getAttribute('data-select-quick-asset-index')));
        });
      });
    }

        async function prefetchPortfolioLiveFxRates(positions, accountCcy = '') {
      const acc = ensureAccountFxMap(accountCcy);
      if (!acc) return;
      const needed = new Set();
      for (const p of (positions || [])) {
        const c = normalizeCurrencyCode(p.currency ?? p.currencyCode ?? '');
        if (c && c !== acc && !(Number(liveFxToAccountMap[c]) > 0)) {
          needed.add(c === 'GBX' ? 'GBP' : c);
        }
      }
      if (!needed.size) return;

      let updated = false;
      await Promise.all(Array.from(needed).map(async (ccy) => {
        try {
          const res = await fetch(`/api/quote?symbol=${encodeURIComponent(`FX:${ccy}${acc}`)}&ticker=${encodeURIComponent(`${ccy}${acc}=X`)}&range=1d&interval=15m`, { cache: 'no-store' });
          if (!res.ok) return;
          const q = await res.json();
          const rate = Number(q.price || 0);
          if (rate > 0) {
            liveFxToAccountMap[ccy] = rate;
            if (ccy === 'GBP') liveFxToAccountMap.GBX = rate / 100;
            updated = true;
          }
        } catch (e) {}
      }));

      if (updated) {
        rerenderPortfolioFromState();
        renderPerformanceDashboard();
        updateActiveAssetDossier();
      }
    }

    async function syncTrading212Account(notify = false) {
      const headers = { 'Content-Type': 'application/json' };
      const updateReadStatus = (state, message, retryable = false) => {
        updateT212StatusUI(Boolean(t212AccountState), lastDedupedPositions.length, {
          state,
          source: 'Trading 212',
          updatedAt: lastT212SummaryAt,
          recordCount: t212AccountState ? lastDedupedPositions.length : null,
          currency: t212AccountState?.currency || null,
          requestedPeriod: 'Cartera actual',
          hasPreviousData: Boolean(t212AccountState),
          isStale: Boolean(t212AccountState) && (state === 'error' || state === 'not_configured'),
          retryable,
          summary: message
        });
      };

      updateReadStatus(
        serverIntegrationStatus.trading212?.configured ? 'loading' : 'not_configured',
        serverIntegrationStatus.trading212?.configured
          ? 'Consultando el estado de la cartera de Trading 212.'
          : 'La integración de Trading 212 no está configurada en el servidor.'
      );

      try {
        // La lectura del resumen de cuenta comparte el límite de T212 con el
        // panel de inteligencia. Coordinar pestañas y llamadas automáticas
        // evita que ambas rutas consulten simultáneamente la misma cuenta.
        const sharedSlot = await reserveT212AccountSummarySlot();
        if (!sharedSlot.allowed) {
          updateReadStatus(
            t212AccountState ? 'loading' : 'not_requested',
            'La consulta se ha aplazado para respetar el intervalo mínimo entre lecturas. Se conservan los datos actuales.'
          );
          if (notify) showToast('Otra consulta de Trading 212 se ha realizado hace poco; se conservan los datos actuales.', 'info');
          return false;
        }

        const t212Endpoint = notify
          ? '/api/t212?section=portfolio&history=0&refresh=1'
          : '/api/t212?section=portfolio&history=0';
        const res = await fetch(t212Endpoint, { headers, cache: 'no-store' });
        const data = await res.json();

        if (!res.ok || !data.connected) {
          const errorMessage = data.error || 'Trading 212 no ha podido completar la lectura.';
          const errorState = /no est[aá] configurad|t212_env/i.test(errorMessage)
            ? 'not_configured'
            : 'error';
          updateReadStatus(errorState, errorMessage, res.status === 429 || res.status >= 500);
          if (notify) showToast(errorMessage, 'info');
          return false;
        }
        if (notify && data.refreshDeferred) {
          showToast('Datos servidos desde caché reciente; espera unos segundos antes de volver a consultar Trading 212.', 'info');
        }

        const accountCurrency = normalizeCurrencyCode(data.currency);
        if (!/^[A-Z]{3}$/.test(accountCurrency)) {
          const errorMessage = 'Trading 212 no ha devuelto una divisa de cuenta válida; se conservan los datos anteriores.';
          updateReadStatus('error', errorMessage, true);
          if (notify) showToast(errorMessage, 'info');
          return false;
        }
        data.currency = accountCurrency;
        if (!Array.isArray(data.positions)) {
          const errorMessage = 'Trading 212 no ha devuelto una lista de posiciones válida. Se conserva la última lectura disponible.';
          updateReadStatus('partial', errorMessage, true);
          if (notify) showToast(errorMessage, 'info');
          return false;
        }

        t212AccountState = data;
        lastT212SummaryAt = new Date().toISOString();
        ingestTrading212HistoryPayload(data);
        const rawPositions = Array.isArray(data.positions) ? data.positions : [];

        // Deduplicar por ticker base (ej. IDRE / IDR -> IDR una sola vez)
        const dedupMap = new Map();
        for (const pos of rawPositions) {
          const key = pos.short;
          if (!dedupMap.has(key)) {
            dedupMap.set(key, pos);
          } else {
            const prev = dedupMap.get(key);
            dedupMap.set(key, {
              ...prev,
              quantity: Number((prev.quantity + pos.quantity).toFixed(6)),
              ppl: Number((prev.ppl + pos.ppl).toFixed(2))
            });
          }
        }
        const positions = Array.from(dedupMap.values());

        refreshPositionsCoverageStatus(positions, data.currency);

        const strip = document.getElementById('t212-portfolio-strip');
        strip.classList.remove('hidden');
        const totalLabel = toOptionalSnapshotNumber(data.cash.total);
        const freeLabel = toOptionalSnapshotNumber(data.cash.free);
        document.getElementById('strip-total-val').textContent = totalLabel === null
          ? '—'
          : `${totalLabel.toFixed(2)} ${data.currency}`;
        document.getElementById('strip-free-cash').textContent = freeLabel === null
          ? '—'
          : `${freeLabel.toFixed(2)} ${data.currency}`;
        recomputeAndRenderTodayPortfolioPnl(positions, data.currency);
        const pplEl = document.getElementById('strip-ppl');
        const hasPpl = data.cash.ppl !== null && data.cash.ppl !== undefined && Number.isFinite(Number(data.cash.ppl));
        const pplValue = hasPpl ? Number(data.cash.ppl) : null;
        const sign = hasPpl && pplValue >= 0 ? '+' : '';
        pplEl.textContent = hasPpl ? `${sign}${pplValue.toFixed(2)} ${data.currency}` : '—';
        pplEl.className = !hasPpl ? 'text-sm sm:text-base font-extrabold text-slate-400 leading-tight whitespace-nowrap' : (pplValue >= 0 ? 'text-sm sm:text-base font-extrabold text-emerald-400 leading-tight whitespace-nowrap' : 'text-sm sm:text-base font-extrabold text-rose-400 leading-tight whitespace-nowrap');

        const timeLabel = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById('portfolio-last-sync').textContent = `· Auto-sync ${timeLabel}`;

        applyCapitalFromSourceMode();

        const t212Assets = positions.map(p => {
          const ov = symbolOverrides[p.tvSymbol] || symbolOverrides[p.short] || {};
          const finalTv = ov.tvSymbol || p.tvSymbol;
          const finalYh = ov.yahooTicker || p.yahooTicker;
          return {
            label: `${p.short}`,
            fullTitle: `${p.label} (${finalTv})`,
            symbol: finalTv,
            yahooTicker: finalYh,
            newsQuery: p.newsQuery,
            short: p.short,
            quoteCcy: data.currency || '—',
            fxToEur: 1.0,
            defaultEntry: p.currentPrice || p.averagePrice || 10,
            averagePrice: p.averagePrice || 0,
            currentPrice: p.currentPrice || 0,
            decimals: 2,
            source: 'T212',
            quantity: p.quantity,
            ppl: p.ppl
          };
        });

        const merged = [...t212Assets];
        for (const def of DEFAULT_QUICK_ASSETS) {
          if (!merged.some(m => m.symbol === def.symbol || m.short === def.short)) {
            merged.push(def);
          }
        }
        quickAssetsList = merged;
        renderQuickAssetsBar();
        renderPortfolioSectionCards(positions, data.currency);
        renderPerformanceDashboard();
        if (lastAutoSnapshotDayKey !== getMadridDayKey()) {
          captureDailyPortfolioSnapshot(false);
        } else {
          renderSnapshotsAndEvolutionChart();
        }
        evaluateAndRenderPriceAlerts();
        updateActiveAssetDossier();
        prefetchPortfolioLiveFxRates(positions, data.currency);
        refreshPortfolioTodayPrevCloses(positions, data.currency, false);

        if (typeof window.syncTopicsWithPortfolio === 'function' && t212Assets.length) {
          window.syncTopicsWithPortfolio(t212Assets.map(a => a.newsQuery));
        }

        if (notify) {
          showToast(`Trading 212 sincronizado (${positions.length} posiciones)`, 'success');
        }
        return true;
      } catch (e) {
        const errorMessage = e?.message || 'Error de red al conectar con Trading 212.';
        updateReadStatus('error', errorMessage, true);
        if (notify) showToast(errorMessage, 'info');
        return false;
      }
    }

    function openApiKeyModal() {
      refreshServerIntegrationStatus();
      const m = document.getElementById('apikey-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }

    function saveApiKeyFromModal() {
      showToast('La clave Gemini se gestiona exclusivamente en las variables privadas de Vercel.', 'info');
    }

    function removeSavedApiKey() {
      showToast('Para retirar Gemini, elimina GEMINI_API_KEY de las variables de entorno de Vercel.', 'info');
    }

    function openChangelogModal() {
      const m = document.getElementById('changelog-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }

    function closeModal(modalId) {
      const m = document.getElementById(modalId);
      m.classList.add('hidden');
      m.classList.remove('flex');
    }

    // -----------------------------------------------------------------------
    // RELOJ MADRID
    // -----------------------------------------------------------------------
    function updateMadridClock() {
      const now = new Date();
      document.getElementById('madrid-clock').textContent = now.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour12: false });

      const madridNow = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }));
      const day = madridNow.getDay();
      const hr = madridNow.getHours() + madridNow.getMinutes() / 60;
      const dot = document.getElementById('market-status-dot');
      const lbl = document.getElementById('market-session-label');

      if (day === 0 || day === 6) {
        dot.className = 'w-2 h-2 rounded-full bg-rose-500';
        lbl.textContent = 'MAD · CERRADO';
      } else if (hr >= 15.5 && hr <= 18.5) {
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
        lbl.textContent = 'MAD · SOLAPE NY/EU';
      } else if (hr >= 9 && hr < 22) {
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
        lbl.textContent = 'MAD · ACTIVO';
      } else {
        dot.className = 'w-2 h-2 rounded-full bg-amber-400';
        lbl.textContent = 'MAD · ASIA';
      }
      renderMarketHoursGrid();
    }

    // -----------------------------------------------------------------------
    // ACTIVOS RÁPIDOS (CON BOTÓN QUITAR PARA ACTIVOS AÑADIDOS)
    // -----------------------------------------------------------------------
    function setQuickAssetsTab(tab) {
      quickAssetsTab = tab;
      ['ALL', 'FAV', 'T212', 'CFD'].forEach(k => {
        const el = document.getElementById(`qtab-${k.toLowerCase()}`);
        if (!el) return;
        el.className = (k === tab)
          ? 'px-2 py-0.5 rounded font-bold bg-amber-500 text-stone-950'
          : 'px-2 py-0.5 rounded font-semibold text-slate-300 hover:text-white';
      });
      renderQuickAssetsBar();
    }

    function toggleQuickBarExpand() {
      quickBarExpanded = !quickBarExpanded;
      const btn = document.getElementById('btn-expand-quick');
      btn.textContent = quickBarExpanded ? 'Compactar fila ▲' : 'Expandir lista ▼';
      renderQuickAssetsBar();
    }

    function removeCustomQuickAsset(idx) {
      const removed = quickAssetsList[idx];
      if (!removed) return;
      quickAssetsList.splice(idx, 1);
      if (appState.activeSymbol === removed.symbol && quickAssetsList.length > 0) {
        selectQuickAssetByIndex(0);
      } else {
        renderQuickAssetsBar();
      }
      showToast(`Quitado ${removed.label}`, 'info');
    }

    function renderQuickAssetsBar() {
      const container = document.getElementById('quick-assets-bar');
      const countEl = document.getElementById('quick-assets-count');
      const filterText = (document.getElementById('quick-filter-input')?.value || '').trim().toLowerCase();

      const filtered = quickAssetsList.filter(a => {
        if (quickAssetsTab === 'FAV' && !isSymbolFavorite(a.symbol)) return false;
        if (quickAssetsTab === 'T212' && a.source !== 'T212') return false;
        if (quickAssetsTab === 'CFD' && a.source === 'T212') return false;
        if (!filterText) return true;
        return (
          (a.label || '').toLowerCase().includes(filterText) ||
          (a.short || '').toLowerCase().includes(filterText) ||
          (a.symbol || '').toLowerCase().includes(filterText) ||
          (a.newsQuery || '').toLowerCase().includes(filterText)
        );
      });

      if (countEl) countEl.textContent = `(${filtered.length}/${quickAssetsList.length})`;

      container.className = quickBarExpanded
        ? 'flex flex-wrap items-center gap-1.5 py-1'
        : 'flex items-center gap-1.5 overflow-x-auto pb-1';

      if (!filtered.length) {
        container.innerHTML = `<div class="quick-empty-box"><span>Sin activos para «${escapeHtml(filterText)}».</span><button type="button" id="btn-clear-quick-filter" class="text-amber-300 underline font-semibold">Limpiar filtro</button></div>`;
        const clearBtn = document.getElementById('btn-clear-quick-filter');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            const inp = document.getElementById('quick-filter-input');
            if (inp) inp.value = '';
            renderQuickAssetsBar();
          });
        }
        return;
      }

      container.innerHTML = filtered.map((a) => {
        const realIdx = quickAssetsList.indexOf(a);
        const isActive = appState.activeSymbol === a.symbol;
        const safeShort = escapeHtml(a.short);
        const safeLabel = escapeHtml(a.label);
        const safeTitle = escapeHtml(a.fullTitle || a.label);
        const favStar = isSymbolFavorite(a.symbol) ? `<span class="${isActive ? 'text-slate-950' : 'text-amber-400'}"></span>` : '';
        const badge = a.source === 'T212'
          ? ''
          : `<span class="px-1 rounded text-[10px] font-mono ${isActive ? 'text-amber-200' : 'text-slate-400'}">${safeShort}</span>`;

        const removeBtn = a.source === 'CUSTOM'
          ? `<button type="button" data-remove-quick-asset-index="${realIdx}" title="Quitar activo" class="ml-0.5 text-rose-400 hover:text-rose-200 font-bold">×</button>`
          : '';

        return `
          <div class="inline-flex items-center rounded-lg text-xs font-semibold whitespace-nowrap transition ${
            isActive
              ? 'bg-amber-500 text-stone-950 font-bold shadow'
              : 'bg-term-card text-slate-200 hover:text-white border border-term-border'
          }">
            <button type="button" data-select-quick-asset-index="${realIdx}" title="${safeTitle}"
              class="inline-flex items-center gap-1 px-2.5 py-1">
              ${favStar}${badge}
              <span>${safeLabel}</span>
            </button>
            ${removeBtn}
          </div>
        `;
      }).join('');
      container.querySelectorAll('[data-select-quick-asset-index]').forEach((button) => {
        button.addEventListener('click', () => {
          selectQuickAssetByIndex(Number(button.getAttribute('data-select-quick-asset-index')));
        });
      });
      container.querySelectorAll('[data-remove-quick-asset-index]').forEach((button) => {
        button.addEventListener('click', () => {
          removeCustomQuickAsset(Number(button.getAttribute('data-remove-quick-asset-index')));
        });
      });
    }

    function selectQuickAssetByIndex(idx) {
      const asset = quickAssetsList[idx];
      if (!asset) return;
      selectActiveAsset(asset.symbol, asset.fullTitle || asset.label, asset);
    }

    async function resolveAssetAuto(queryOrSymbol, nameHint = '') {
      const raw = String(queryOrSymbol || '').trim();
      const upper = raw.toUpperCase();

      // Atajos conocidos y coherentes antes de depender de /api/resolve
      const knownMap = {
        'IBEX': { tvSymbol: 'BME:IBC', yahooTicker: '^IBEX', name: 'IBEX 35', currency: 'EUR' },
        'IBEX 35': { tvSymbol: 'BME:IBC', yahooTicker: '^IBEX', name: 'IBEX 35', currency: 'EUR' },
        'ORO': { tvSymbol: 'OANDA:XAUUSD', yahooTicker: 'GC=F', name: 'Oro XAU/USD', currency: 'USD' },
        'PLATA': { tvSymbol: 'OANDA:XAGUSD', yahooTicker: 'SI=F', name: 'Plata XAG/USD', currency: 'USD' },
        'INDRA': { tvSymbol: 'BME:IDR', yahooTicker: 'IDR.MC', name: 'Indra', currency: 'EUR' },
        'MAP': { tvSymbol: 'BME:MAP', yahooTicker: 'MAP.MC', name: 'Mapfre', currency: 'EUR' },
        'MAPFRE': { tvSymbol: 'BME:MAP', yahooTicker: 'MAP.MC', name: 'Mapfre', currency: 'EUR' },
        'SAN': { tvSymbol: 'BME:SAN', yahooTicker: 'SAN.MC', name: 'Banco Santander', currency: 'EUR' },
        'BBVA': { tvSymbol: 'BME:BBVA', yahooTicker: 'BBVA.MC', name: 'BBVA', currency: 'EUR' },
        'CABK': { tvSymbol: 'BME:CABK', yahooTicker: 'CABK.MC', name: 'CaixaBank', currency: 'EUR' },
        'BKT': { tvSymbol: 'BME:BKT', yahooTicker: 'BKT.MC', name: 'Bankinter', currency: 'EUR' },
        'SAB': { tvSymbol: 'BME:SAB', yahooTicker: 'SAB.MC', name: 'Banco Sabadell', currency: 'EUR' },
        'IDR': { tvSymbol: 'BME:IDR', yahooTicker: 'IDR.MC', name: 'Indra', currency: 'EUR' }
      };

      if (knownMap[upper]) {
        return knownMap[upper];
      }

      try {
        const params = new URLSearchParams({ q: raw });
        if (nameHint) params.set('name', nameHint);
        const res = await fetch(`/api/resolve?${params.toString()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.tvSymbol) return data;
        }
      } catch (e) {}

      return {
        tvSymbol: upper.includes(':') ? upper : `NYSE:${upper}`,
        yahooTicker: upper.includes(':') ? upper.split(':')[1] : upper,
        name: nameHint || raw
      };
    }

    async function handleUniversalSearch(e) {
      e.preventDefault();
      const input = document.getElementById('universal-search-input');
      const rawInput = input.value.trim();
      if (!rawInput) return;
      input.value = '';

      const resolved = await resolveAssetAuto(rawInput, rawInput);
      const tvSym = resolved.tvSymbol;
      const rawResolvedCurrency = typeof resolved.currency === 'string'
        ? resolved.currency.trim().toUpperCase()
        : '';
      const resolvedCurrency = /^[A-Z]{3}$/.test(rawResolvedCurrency)
        ? rawResolvedCurrency
        : null;
      const cleanQuery = rawInput.includes(':') ? rawInput.split(':')[1] : rawInput;

      if (!quickAssetsList.some(a => a.symbol === tvSym)) {
        quickAssetsList.unshift({
          label: cleanQuery.toUpperCase().slice(0, 12),
          fullTitle: `${resolved.name || cleanQuery} (${tvSym})`,
          symbol: tvSym,
          yahooTicker: resolved.yahooTicker || '',
          newsQuery: cleanQuery,
          short: cleanQuery.toUpperCase().slice(0, 8),
          // Never assume EUR or parity for a symbol whose quote currency is unknown.
          // Only a confirmed EUR quote can safely start with a 1:1 conversion.
          quoteCcy: resolvedCurrency || '—',
          fxToEur: resolvedCurrency === 'EUR' ? 1.0 : null,
          defaultEntry: 10,
          decimals: 2,
          source: 'CUSTOM'
        });
        renderQuickAssetsBar();
      }

      selectActiveAsset(tvSym, `${resolved.name || cleanQuery} (${tvSym})`, {
        yahooTicker: resolved.yahooTicker,
        newsQuery: cleanQuery
      });
    }

    function selectActiveAsset(symbol, title, meta = {}) {
      const ov = symbolOverrides[symbol] || {};
      const finalSymbol = normalizeTvSymbolForWidgets(ov.tvSymbol || symbol);
      const preset = quickAssetsList.find(a => a.symbol === finalSymbol || a.symbol === symbol) || {};

      appState.activeSymbol = finalSymbol;
      appState.activeTitle = title || preset.fullTitle || preset.label || finalSymbol;
      appState.activeYahooTicker = ov.yahooTicker || meta.yahooTicker || preset.yahooTicker || '';
      appState.activeNewsQuery = meta.newsQuery || preset.newsQuery || finalSymbol.split(':').pop();
      appState.activeDecimals = meta.decimals || preset.decimals || 2;

      userEditedEntry = false;
      userEditedSL = false;

      document.getElementById('active-chart-title').textContent = appState.activeTitle;
      document.getElementById('active-tv-symbol-badge').textContent = finalSymbol;
      document.getElementById('live-price-pill').textContent = 'Precio: cargando...';

      if (preset.source === 'T212') {
        setAccountMode('INVEST', false);
      } else if (preset.source === 'CFD') {
        setAccountMode('CFD', false);
      }

      renderQuickAssetsBar();
      updateExternalTvLinks(finalSymbol);
      if (forceFallbackChart || isRestrictedInFreeTvEmbed(finalSymbol)) {
        showFallbackChartPanel();
      } else {
        hideFallbackChartPanel();
        loadTradingViewWidget(finalSymbol, appState.timeframe);
      }

      if (preset.defaultEntry) {
        const hasValidPresetFx = Number.isFinite(Number(preset.fxToEur)) && Number(preset.fxToEur) > 0;
        fxRateInvalid = !hasValidPresetFx;
        updateFxWarningBanner();
        document.getElementById('t212-entry').value = preset.defaultEntry;
        document.getElementById('t212-fx').value = hasValidPresetFx ? preset.fxToEur : '';
        document.getElementById('t212-ccy-label').textContent = preset.quoteCcy || 'USD';
        applyAutoStopLossFromEntry(false);
      }

      updateActiveAssetDossier();
      refreshLiveQuoteForActiveAsset(false);

      if (typeof window.focusRadarOnAsset === 'function') {
        window.focusRadarOnAsset(appState.activeNewsQuery, false);
      }
    }

    function setQuoteCoverageStatus(statusInput = {}) {
      const coverage = normalizeDashboardDataStatusForUi(statusInput);
      const status = document.getElementById('quote-sync-status');
      const dot = document.getElementById('quote-sync-dot');
      if (status) {
        status.textContent = coverage.label + ': ' + coverage.summary;
        status.dataset.coverageStatus = coverage.state;
        status.dataset.coverageHasPreviousData = coverage.hasPreviousData ? 'true' : 'false';
        status.title = coverage.label + ': ' + coverage.summary;
        status.setAttribute('aria-label', coverage.label + '. ' + coverage.summary);
        const statusTone = coverage.tone === 'danger'
          ? 'text-rose-300'
          : coverage.tone === 'warning'
            ? 'text-amber-200'
            : coverage.tone === 'success'
              ? 'text-emerald-300'
              : 'text-slate-300';
        status.className = 'font-mono ' + statusTone;
      }
      if (dot) {
        const dotTone = coverage.tone === 'danger'
          ? 'bg-rose-400'
          : coverage.tone === 'success'
            ? 'bg-emerald-400'
            : coverage.tone === 'warning'
              ? 'bg-amber-400'
              : 'bg-slate-400';
        dot.className = 'w-2 h-2 rounded-full ' + dotTone +
          (coverage.state === 'loading' ? ' animate-pulse' : '');
      }
      renderDashboardCoverageSummary();
      return coverage;
    }

    async function refreshLiveQuoteForActiveAsset(forceResetEdits = false) {
      if (forceResetEdits) {
        userEditedEntry = false;
        userEditedSL = false;
      }

      const requestId = ++liveQuoteRequestSequence;
      const requestSymbol = String(appState.activeSymbol || '').trim().toUpperCase();
      const requestTicker = String(appState.activeYahooTicker || '').trim().toUpperCase();
      const tfCfg = getQuoteParamsForTimeframe(appState.timeframe);
      const previousForSymbol = lastValidLiveQuote?.symbol === requestSymbol
        ? lastValidLiveQuote
        : null;
      const previousSourceMs = Date.parse(String(previousForSymbol?.sourceUpdatedAt || ''));
      const previousIsStale = Number.isFinite(previousSourceMs) &&
        Date.now() - previousSourceMs > LIVE_QUOTE_MAX_AGE_MS;

      setQuoteCoverageStatus({
        state: 'loading',
        source: 'Yahoo Finance',
        updatedAt: previousForSymbol?.sourceUpdatedAt || null,
        recordCount: previousForSymbol?.historyCount ?? null,
        recordNoun: 'punto',
        recordNounPlural: 'puntos',
        currency: previousForSymbol?.currency || null,
        requestedPeriod: tfCfg.label,
        hasPreviousData: Boolean(previousForSymbol),
        isStale: previousIsStale,
        summary: previousForSymbol
          ? 'Actualizando ' + requestSymbol + '; se mantiene la última cotización válida mientras responde la fuente.'
          : 'Consultando el precio de ' + requestSymbol + ' en Yahoo Finance.'
      });

      try {
        const params = new URLSearchParams({
          symbol: appState.activeSymbol,
          range: tfCfg.range,
          interval: tfCfg.interval
        });
        if (appState.activeYahooTicker) params.set('ticker', appState.activeYahooTicker);

        const res = await fetch('/api/quote?' + params.toString(), { cache: 'no-store' });
        if (requestId !== liveQuoteRequestSequence ||
            requestSymbol !== String(appState.activeSymbol || '').trim().toUpperCase()) return;

        let q = null;
        try { q = await res.json(); }
        catch (error) {
          throw new Error('El proveedor devolvió una respuesta de cotización no válida.');
        }
        if (requestId !== liveQuoteRequestSequence ||
            requestSymbol !== String(appState.activeSymbol || '').trim().toUpperCase()) return;

        if (!res.ok) {
          const message = String(q?.error || 'No se pudo obtener una cotización del proveedor.').slice(0, 220);
          setQuoteCoverageStatus({
            state: res.status === 404 || res.status === 400 ? 'not_comparable' : 'error',
            source: 'Yahoo Finance',
            updatedAt: previousForSymbol?.sourceUpdatedAt || null,
            recordCount: previousForSymbol?.historyCount ?? null,
            recordNoun: 'punto',
            recordNounPlural: 'puntos',
            currency: previousForSymbol?.currency || null,
            requestedPeriod: tfCfg.label,
            hasPreviousData: Boolean(previousForSymbol),
            isStale: previousIsStale,
            retryable: res.status >= 500 || res.status === 429,
            summary: message + (previousForSymbol ? ' Se conserva la última cotización válida.' : '')
          });
          return;
        }

        const quotePrice = Number(q?.price);
        const quoteCurrency = String(q?.currency || '').trim().toUpperCase();
        if (!Number.isFinite(quotePrice) || quotePrice <= 0 ||
            !/^[A-Z]{3}$/.test(quoteCurrency)) {
          setQuoteCoverageStatus({
            state: 'not_comparable',
            source: 'Yahoo Finance',
            updatedAt: previousForSymbol?.sourceUpdatedAt || null,
            recordCount: previousForSymbol?.historyCount ?? null,
            recordNoun: 'punto',
            recordNounPlural: 'puntos',
            currency: previousForSymbol?.currency || null,
            requestedPeriod: tfCfg.label,
            hasPreviousData: Boolean(previousForSymbol),
            isStale: previousIsStale,
            summary: 'La respuesta no contiene un precio positivo y una divisa ISO válidos. No se sustituye la lectura anterior.'
          });
          return;
        }

        const history = Array.isArray(q.history) ? q.history : [];
        const sourceUpdatedAtMs = Date.parse(String(q.sourceUpdatedAt || ''));
        const sourceUpdatedAt = Number.isFinite(sourceUpdatedAtMs) && sourceUpdatedAtMs > 0
          ? new Date(sourceUpdatedAtMs).toISOString()
          : null;
        const quoteAgeMs = sourceUpdatedAt ? Math.max(0, Date.now() - sourceUpdatedAtMs) : null;
        const quoteIsStale = quoteAgeMs !== null && quoteAgeMs > LIVE_QUOTE_MAX_AGE_MS;
        const fxUnavailable = q.fxFallback === true || q.fxToEur == null ||
          !Number.isFinite(Number(q.fxToEur)) || Number(q.fxToEur) <= 0;

        lastValidLiveQuote = {
          symbol: requestSymbol,
          ticker: requestTicker || String(q.yahooTicker || '').toUpperCase(),
          price: quotePrice,
          currency: quoteCurrency,
          sourceUpdatedAt,
          fetchedAt: Date.now(),
          historyCount: history.length
        };

        if (q.prevClose != null && Number.isFinite(Number(q.prevClose)) && Number(q.prevClose) > 0) {
          const activeYh = getPositionYahooTickerForToday({
            tvSymbol: appState.activeSymbol,
            yahooTicker: appState.activeYahooTicker
          });
          if (activeYh) {
            prevCloseByTickerMap.set(activeYh, Number(q.prevClose));
            if (lastDedupedPositions.length) {
              recomputeAndRenderTodayPortfolioPnl(lastDedupedPositions, lastAccountCurrency);
            }
          }
        }
        if (history.length) {
          lastQuoteHistory = history;
          drawFallbackCanvasChart(lastQuoteHistory);
        }
        const decimals = quotePrice < 5 ? 4 : 2;
        appState.activeDecimals = decimals;

        const hasPct = q.changePct !== null && q.changePct !== undefined &&
          Number.isFinite(Number(q.changePct));
        const pctNum = hasPct ? Number(q.changePct) : 0;
        const sign = pctNum >= 0 ? '+' : '';
        const pillEl = document.getElementById('live-price-pill');
        if (pillEl) {
          pillEl.textContent = hasPct
            ? quotePrice.toFixed(decimals) + ' ' + quoteCurrency + ' (' + sign + pctNum.toFixed(2) + '%)'
            : quotePrice.toFixed(decimals) + ' ' + quoteCurrency;
          pillEl.className = !hasPct
            ? 'px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-term-bg text-amber-300 border border-term-border'
            : (pctNum >= 0
              ? 'px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-emerald-950/50 text-emerald-300 border border-emerald-500/40'
              : 'px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-rose-950/50 text-rose-300 border border-rose-500/40');
        }

        const currencyLabel = document.getElementById('t212-ccy-label');
        if (currencyLabel) currencyLabel.textContent = quoteCurrency;
        const fxInput = document.getElementById('t212-fx');
        if (fxUnavailable) {
          fxRateInvalid = true;
          if (fxInput) fxInput.value = '';
        } else {
          fxRateInvalid = false;
          if (fxInput) fxInput.value = q.fxToEur;
          if (lastDedupedPositions.length) rerenderPortfolioFromState();
        }
        updateFxWarningBanner();

        const priceCanDriveRisk = Boolean(sourceUpdatedAt) && !quoteIsStale;
        if (!userEditedEntry && priceCanDriveRisk) {
          const entryEl = document.getElementById('t212-entry');
          if (entryEl) entryEl.value = quotePrice.toFixed(decimals);
        }
        if (!userEditedSL && priceCanDriveRisk) applyAutoStopLossFromEntry(false);

        calculateT212Risk();
        updateActiveAssetDossier(quotePrice);

        let coverageState = quoteIsStale ? 'stale' : 'ready';
        let coverageSummary = quoteIsStale
          ? 'El último precio comunicado por Yahoo Finance supera las cuatro horas. Se conserva visible, pero no se usa para disparar alertas.'
          : 'Cotización positiva y divisa válida recibidas de Yahoo Finance.';
        if (!sourceUpdatedAt && !quoteIsStale) {
          coverageState = 'partial';
          coverageSummary += ' La fuente no ha facilitado la hora real de mercado, por lo que la cotización no se usa para alertas automáticas.';
        }
        if (fxUnavailable && coverageState === 'ready') {
          coverageState = 'partial';
          coverageSummary += ' La conversión a EUR no está disponible; el precio original se mantiene, pero el cálculo de riesgo dependiente de FX queda limitado.';
        }
        setQuoteCoverageStatus({
          state: coverageState,
          source: 'Yahoo Finance',
          updatedAt: sourceUpdatedAt,
          recordCount: history.length,
          recordNoun: 'punto',
          recordNounPlural: 'puntos',
          currency: quoteCurrency,
          requestedPeriod: tfCfg.label,
          hasPreviousData: true,
          isStale: quoteIsStale,
          retryable: quoteIsStale || fxUnavailable || !sourceUpdatedAt,
          summary: coverageSummary
        });
      } catch (error) {
        if (requestId !== liveQuoteRequestSequence ||
            requestSymbol !== String(appState.activeSymbol || '').trim().toUpperCase()) return;
        const message = String(error?.message || 'Error de red al consultar la cotización.').slice(0, 220);
        const preserved = lastValidLiveQuote?.symbol === requestSymbol ? lastValidLiveQuote : null;
        const preservedTimeMs = Date.parse(String(preserved?.sourceUpdatedAt || ''));
        const preservedStale = Number.isFinite(preservedTimeMs) &&
          Date.now() - preservedTimeMs > LIVE_QUOTE_MAX_AGE_MS;
        setQuoteCoverageStatus({
          state: 'error',
          source: 'Yahoo Finance',
          updatedAt: preserved?.sourceUpdatedAt || null,
          recordCount: preserved?.historyCount ?? null,
          recordNoun: 'punto',
          recordNounPlural: 'puntos',
          currency: preserved?.currency || null,
          requestedPeriod: tfCfg.label,
          hasPreviousData: Boolean(preserved),
          isStale: preservedStale,
          retryable: true,
          summary: message + (preserved ? ' Se conserva el último precio válido.' : '')
        });
      }
    }

    function applyAutoStopLossFromEntry(resetManualFlag = true) {
      if (resetManualFlag) userEditedSL = false;
      const entry = parseFloat(document.getElementById('t212-entry').value) || 0;
      const pct = parseFloat(document.getElementById('auto-sl-pct').value) || 0.006;
      if (entry <= 0) return;
      const sl = entry * (1 - pct);
      document.getElementById('t212-sl').value = sl.toFixed(appState.activeDecimals || 2);
      calculateT212Risk();
    }

    let lastCalcNotionalEur = null;

    function updateCfdMarginEstimate() {
      const panel = document.getElementById('cfd-margin-panel');
      if (!panel) return;
      const isCfd = appState.accountMode === 'CFD';
      panel.classList.toggle('hidden', !isCfd);
      if (!isCfd) return;
      const levEl = document.getElementById('cfd-leverage-select');
      const lev = Math.max(1, Number(levEl ? levEl.value : 5) || 5);
      const notionalEl = document.getElementById('cfd-out-notional');
      const marginEl = document.getElementById('cfd-out-margin');
      if (Number.isFinite(lastCalcNotionalEur) && lastCalcNotionalEur > 0) {
        if (notionalEl) notionalEl.textContent = `${lastCalcNotionalEur.toFixed(2)} €`;
        if (marginEl) marginEl.textContent = `${(lastCalcNotionalEur / lev).toFixed(2)} €`;
      } else {
        if (notionalEl) notionalEl.textContent = '-- €';
        if (marginEl) marginEl.textContent = '-- €';
      }
    }

    function setAccountMode(mode, recalc = true) {
      appState.accountMode = mode;
      const invBtn = document.getElementById('mode-invest-btn');
      const cfdBtn = document.getElementById('mode-cfd-btn');
      const banner = document.getElementById('account-mode-banner');
      const sizeTitle = document.getElementById('t212-size-title');

      if (mode === 'CFD') {
        cfdBtn.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500 text-slate-950 transition';
        invBtn.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold text-slate-400 hover:text-white transition';
        sizeTitle.textContent = 'Contratos / Cantidad CFD';
        banner.className = 'px-3 py-1.5 rounded-lg bg-amber-950/35 border border-amber-500/40 text-[10px] text-amber-200 flex items-center justify-between gap-2';
        banner.innerHTML = '<span><strong>Modo CFD (Control Estricto):</strong> Aunque haya apalancamiento, usa <strong>exactamente esta cantidad</strong> y pon el Stop Loss al abrir para que tu pérdida máxima nunca pase del 1,5 %.</span>';
      } else {
        invBtn.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500 text-slate-950 transition';
        cfdBtn.className = 'px-2 py-0.5 rounded text-[10px] font-mono font-semibold text-slate-400 hover:text-white transition';
        sizeTitle.textContent = 'Acciones a comprar';
        banner.className = 'px-3 py-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 text-[10px] text-emerald-200 flex items-center justify-between gap-2';
        banner.innerHTML = '<span><strong>Modo Invest (Sin apalancamiento):</strong> Limita las acciones a tu saldo disponible y protege la operación con el Stop Loss sugerido.</span>';
      }

      if (recalc) calculateT212Risk();
      updateCfdMarginEstimate();
    }

    function updateFxWarningBanner() {
      const b = document.getElementById('fx-fallback-banner');
      if (!b) return;
      if (fxRateInvalid) b.classList.remove('hidden');
      else b.classList.add('hidden');
    }

    function parseDecimalInput(val) {
      const normalized = String(val ?? '').trim().replace(',', '.');
      if (!normalized) return NaN;
      return Number(normalized);
    }

    function renderCalcErrorState() {
      document.getElementById('t212-out-size').textContent = 'Error de cálculo';
      document.getElementById('t212-out-notional').textContent = 'Error de cálculo';
      document.getElementById('t212-out-risk').textContent = 'Error de cálculo';
      document.getElementById('t212-out-tp').textContent = 'Error de cálculo';
      document.getElementById('t212-out-reward').textContent = 'Error de cálculo';
    }

    function calculateT212Risk() {
      const capital = parseDecimalInput(document.getElementById('t212-capital').value);
      const entry = parseDecimalInput(document.getElementById('t212-entry').value);
      const sl = parseDecimalInput(document.getElementById('t212-sl').value);
      const rawFx = parseDecimalInput(document.getElementById('t212-fx').value);
      const decimals = appState.activeDecimals || 2;

      if (fxRateInvalid || !Number.isFinite(rawFx) || rawFx <= 0) {
        document.getElementById('t212-out-size').textContent = '--';
        document.getElementById('t212-out-notional').textContent = 'Falta tipo de cambio';
        document.getElementById('t212-out-risk').textContent = '-- €';
        document.getElementById('t212-out-tp').textContent = '--';
        document.getElementById('t212-out-reward').textContent = '-- €';
        return;
      }

      const calcFn = (window.AetherCalc && typeof window.AetherCalc.calcPosition === 'function')
        ? window.AetherCalc.calcPosition
        : (typeof calcPosition === 'function' ? calcPosition : null);

      if (!calcFn) {
        renderCalcErrorState();
        return;
      }

      const result = calcFn({ capital, entry, sl, fxToEur: rawFx, mode: appState.accountMode });
      if (!result) {
        renderCalcErrorState();
        return;
      }

      const dirBadge = document.getElementById('t212-dir-badge');
      dirBadge.textContent = result.isLong ? 'COMPRA' : 'VENTA';
      dirBadge.className = result.isLong
        ? 'text-[11px] font-mono font-bold text-emerald-400'
        : 'text-[11px] font-mono font-bold text-rose-400';

      const units = result.units;
      const cappedByCash = result.cappedByCash;
      const notionalEur = result.exposureEur;
      const actualRiskEur = result.actualRiskEur;
      const actualRewardEur = result.actualRewardEur;
      const tpPrice = result.tpPrice;

      const unitsFormatted = units >= 100
        ? units.toFixed(2)
        : units >= 1
          ? units.toFixed(3)
          : units.toFixed(4);

      document.getElementById('t212-out-size').textContent = units > 0 ? unitsFormatted : '0.00';
      document.getElementById('t212-out-notional').textContent = capital <= 0
        ? 'Saldo en 0 € (pon saldo)'
        : (units > 0 ? (cappedByCash ? `Tope saldo: ${notionalEur.toFixed(2)} €` : `Exp.: ~${notionalEur.toFixed(2)} €`) : 'Ajusta SL');
      document.getElementById('t212-out-risk').textContent = `-${actualRiskEur.toFixed(2)} €`;
      document.getElementById('t212-out-tp').textContent = entry > 0 ? tpPrice.toFixed(decimals) : '0.00';
      document.getElementById('t212-out-reward').textContent = `+${actualRewardEur.toFixed(2)} €`;
      lastCalcNotionalEur = Number.isFinite(notionalEur) ? notionalEur : null;
      updateCfdMarginEstimate();
    }

    window.refreshUiTechStatus = function() {
      const box = document.getElementById('ui-prefs-tech-rows');
      if (!box) return;
      const st = serverIntegrationStatus || {};
      const dep = st.deployment || {};
      const t2 = st.trading212 || {};
      const gm = st.gemini || {};
      const rows = [
        ['Entorno', dep.isPreview ? 'PREVIEW (cron bloqueado)' : (dep.environment || 'Sin confirmar')],
        ['Trading 212', t2.configured ? `${String(t2.environment || 'live').toUpperCase()} · SOLO LECTURA` : 'No configurado'],
        ['Gemini IA', gm.configured ? 'Configurado en servidor' : 'No configurado'],
        ['Exportación CSV', t2.exportsEnabled ? 'Habilitada' : 'Bloqueada por defecto'],
        ['Conciliación T-05', 'Parcial (−0,27 EUR · sin ajuste artificial)']
      ];
      box.innerHTML = rows.map(([label, val]) =>
        `<div class="flex items-center justify-between gap-2 py-1 border-b border-term-border/60 last:border-b-0">` +
          `<span class="text-slate-400">${escapeHtml(label)}</span>` +
          `<span class="text-white font-semibold text-right">${escapeHtml(val)}</span>` +
        `</div>`
      ).join('');
    };

    window.openSnapshotPreviewModal = function() {
      const modal = document.getElementById('snapshot-preview-modal');
      const body = document.getElementById('snapshot-preview-body');
      if (!modal || !body) return;
      const srvList = Array.isArray(serverSnapshotsList) ? serverSnapshotsList : [];
      const localList = Array.isArray(dailySnapshotsList) ? dailySnapshotsList : [];
      const latestSrv = srvList.length ? srvList[srvList.length - 1] : null;
      const latestLocal = localList.length ? localList[localList.length - 1] : null;
      const cash = t212AccountState && t212AccountState.cash ? t212AccountState.cash : null;

      if (!latestSrv && !latestLocal && !cash) {
        body.innerHTML = `<div class="p-3 rounded-lg bg-term-bg border border-term-border text-slate-400">Sin snapshot disponible en memoria ni en historial local todavía.</div>`;
      } else {
        const rows = [];
        if (latestSrv) {
          rows.push(['Fecha (Neon)', latestSrv.capturedAt || latestSrv.date || '—']);
          rows.push(['Valor total (Neon)', Number.isFinite(Number(latestSrv.totalValue ?? latestSrv.total)) ? `${Number(latestSrv.totalValue ?? latestSrv.total).toFixed(2)} €` : '—']);
          rows.push(['Estado', latestSrv.dataStatus || latestSrv.data_status || 'complete']);
        } else if (latestLocal) {
          rows.push(['Fecha (local)', latestLocal.date || '—']);
          rows.push(['Valor total', Number.isFinite(Number(latestLocal.total)) ? `${Number(latestLocal.total).toFixed(2)} €` : '—']);
          rows.push(['Efectivo libre', Number.isFinite(Number(latestLocal.free)) ? `${Number(latestLocal.free).toFixed(2)} €` : '—']);
        }
        if (cash) {
          rows.push(['Cuenta actual (total)', Number.isFinite(Number(cash.total)) ? `${Number(cash.total).toFixed(2)} €` : '—']);
          rows.push(['Cuenta actual (libre)', Number.isFinite(Number(cash.free)) ? `${Number(cash.free).toFixed(2)} €` : '—']);
          rows.push(['Posiciones cargadas', String(Array.isArray(lastDedupedPositions) ? lastDedupedPositions.length : 0)]);
        }
        rows.push(['Estado T-05', 'Parcial (−0,27 EUR)']);
        body.innerHTML = rows.map(([k, v]) =>
          `<div class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-term-bg border border-term-border">` +
            `<span class="text-slate-400">${escapeHtml(k)}</span>` +
            `<span class="text-white font-bold">${escapeHtml(v)}</span>` +
          `</div>`
        ).join('');
      }
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    };

    window.closeSnapshotPreviewModal = function() {
      const modal = document.getElementById('snapshot-preview-modal');
      if (!modal) return;
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    };

    function changeTimeframe(tf) {
      appState.timeframe = tf;
      const tfCfg = getQuoteParamsForTimeframe(tf);
      document.querySelectorAll('.tf-btn').forEach(btn => {
        if (btn.getAttribute('data-tf') === tf) {
          btn.className = 'tf-btn px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500 text-stone-950 transition';
        } else {
          btn.className = 'tf-btn px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold text-slate-400 hover:text-white transition';
        }
      });
      if (!forceFallbackChart && !isRestrictedInFreeTvEmbed(appState.activeSymbol)) {
        loadTradingViewWidget(appState.activeSymbol, tfCfg.tvInterval);
      }
      refreshLiveQuoteForActiveAsset(false);
    }

    function loadTradingViewWidget(symbol, interval) {
      const container = document.getElementById('tradingview_widget_container');
      container.innerHTML = '';

      if (typeof TradingView !== 'undefined' && TradingView.widget) {
        new TradingView.widget({
          autosize: true,
          symbol: symbol,
          interval: interval,
          timezone: 'Europe/Madrid',
          theme: 'dark',
          style: '1',
          locale: 'es',
          toolbar_bg: '#181715',
          enable_publishing: false,
          hide_top_toolbar: false,
          hide_legend: false,
          save_image: false,
          container_id: 'tradingview_widget_container',
          backgroundColor: '#121210',
          gridColor: 'rgba(30, 45, 74, 0.35)'
        });
      }
    }

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('universal-search-input').focus();
      }
    });

    // -----------------------------------------------------------------------
    // GLOBO TERRÁQUEO 3D
    // -----------------------------------------------------------------------
    let scene, camera, renderer, globeGroup, earthMesh;
    let globeTopology = null;
    let globeGeoFeatures = null;
    let globeEconomicTexture = null;
    let globeRealisticMaterial = null;
    let globeEconomicMaterial = null;
    let globeBordersLine = null;
    let globeNightMesh = null;
    let globeCloudsMesh = null;
    let globeAtmoMesh = null;
    let globeStarfield = null;
    let globeHubMeshes = [];
    let globeHubPinEls = [];
    let globeSkin = 'realistic';
    let globeFallback2D = false;
    let globeLayers = { news: true, exchanges: true, flows: true, geopolitics: false };
    let globeReducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let globeRafId = null;
    let pinMeshes = [], pulseRings = [], arcLines = [];
    let isDragging = false, prevMouse = { x: 0, y: 0 };
    let targetRotation = { x: 0.45, y: -1.75 };
    let raycaster, mouseVector;
    const globeSunDir = (typeof THREE !== 'undefined') ? new THREE.Vector3(-4.5, 2.6, 3.8) : null;

    function latLngToVector3(lat, lng, radius) {
      const phi = (90 - lat) * (Math.PI / 180);
      const theta = (lng + 180) * (Math.PI / 180);
      return new THREE.Vector3(
        -(radius * Math.sin(phi) * Math.cos(theta)),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
      );
    }

    function renderGeoJsonToTexture(geoJsonFeatures) {
      const canvas = document.createElement('canvas');
      canvas.width = 2048;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#151412';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = 'rgba(239, 234, 224, 0.08)';
      ctx.lineWidth = 1;
      [0.25, 0.5, 0.75].forEach(ratio => {
        ctx.beginPath();
        ctx.moveTo(0, canvas.height * ratio);
        ctx.lineTo(canvas.width, canvas.height * ratio);
        ctx.stroke();
      });

      // Modo de contorno costero monocromo tenue
      ctx.strokeStyle = '#6e685f';
      ctx.lineWidth = 1.25;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const drawRing = (ring) => {
        if (!ring || ring.length < 2) return;
        const W = canvas.width, H = canvas.height;

        const segments = [[]];
        let prevLng = null;
        for (const [lng, lat] of ring) {
          if (prevLng !== null && Math.abs(lng - prevLng) > 180) {
            segments.push([]);
          }
          segments[segments.length - 1].push([lng, lat]);
          prevLng = lng;
        }

        for (const seg of segments) {
          if (seg.length < 2) continue;
          ctx.beginPath();
          seg.forEach(([lng, lat], idx) => {
            const x = ((lng + 180) / 360) * W;
            const y = ((90 - lat) / 180) * H;
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        }
      };

      geoJsonFeatures.forEach(feature => {
        const geom = feature.geometry;
        if (!geom) return;
        if (geom.type === 'Polygon') geom.coordinates.forEach(drawRing);
        else if (geom.type === 'MultiPolygon') geom.coordinates.forEach(p => p.forEach(drawRing));
      });

      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function renderGlobeNewsCoverage(items = globeNewsItems) {
      const rows = Array.isArray(items) ? items : [];
      const newsCoverageElement = document.getElementById('news-feed-coverage-status');
      const rawNewsState = newsCoverageElement?.dataset.coverageStatus || 'not_requested';
      const newsState = DASHBOARD_COVERAGE_STATE_SET.has(rawNewsState)
        ? rawNewsState
        : 'not_requested';
      const newsHasPreviousData = newsCoverageElement?.dataset.coverageHasPreviousData === 'true';
      const hasPreviousNewsData = newsHasPreviousData || rows.length > 0;
      const mappedCount = rows.filter((item) => {
        if (!item || item.lat === null || item.lat === undefined ||
            item.lng === null || item.lng === undefined) return false;
        const lat = Number(item.lat);
        const lng = Number(item.lng);
        return Number.isFinite(lat) && Number.isFinite(lng) &&
          lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
      }).length;
      let state = 'ready';
      let summary = '';

      if (globeRendererCoverage === 'error') {
        state = 'error';
        summary = 'El motor 3D no está disponible en este navegador. Las noticias siguen visibles en la lista.';
      } else if (globeRendererCoverage === 'loading') {
        state = 'loading';
        summary = 'Preparando el globo 3D y sus capas geográficas.';
      } else if (globeCartographyCoverage === 'loading') {
        state = 'loading';
        summary = 'El globo está listo; se están cargando los contornos geográficos.';
      } else if (globeCartographyCoverage === 'error') {
        state = rows.length ? 'partial' : 'error';
        summary = 'Los contornos mundiales no se han podido cargar. Se conserva el globo base' +
          (rows.length ? ' y ' + mappedCount + ' de ' + rows.length + ' noticias con coordenadas.' : '.');
      } else if (newsState === 'not_configured') {
        state = 'not_configured';
        summary = 'La fuente de noticias no está configurada; el globo se mostrará cuando haya una fuente disponible.';
      } else if (newsState === 'not_requested') {
        state = 'not_requested';
        summary = 'Las noticias aún no se han consultado; el mapa mostrará aquí los titulares cuando se carguen.';
      } else if (newsState === 'loading') {
        state = 'loading';
        summary = hasPreviousNewsData
          ? 'Actualizando titulares; se conserva la última lectura geográfica disponible.'
          : 'Esperando los primeros titulares antes de calcular la cobertura geográfica.';
      } else if (newsState === 'error') {
        state = hasPreviousNewsData ? 'stale' : 'error';
        summary = hasPreviousNewsData
          ? 'La actualización de noticias ha fallado. Se conserva la última lectura válida: ' +
            mappedCount + ' de ' + rows.length + ' noticias tienen coordenadas.'
          : 'No se ha podido consultar ninguna fuente de noticias y no hay una lectura anterior para representar.';
      } else if (newsState === 'stale') {
        state = 'stale';
        summary = 'La última lectura de noticias es antigua; el globo conserva los marcadores disponibles.';
      } else if (newsState === 'needs_reconciliation' || newsState === 'not_comparable') {
        state = newsState;
        summary = 'La cobertura de noticias no permite confirmar una representación geográfica completa.';
      } else if (newsState === 'partial') {
        state = 'partial';
        summary = 'La consulta de noticias es parcial. ' + mappedCount + ' de ' + rows.length +
          ' noticias disponibles tienen coordenadas válidas.';
      } else if (newsState === 'empty' || (newsState === 'ready' && !rows.length)) {
        state = 'empty';
        summary = 'La consulta de noticias ha terminado correctamente, pero no hay titulares para representar en el mapa.';
      } else if (!mappedCount) {
        state = 'not_comparable';
        summary = rows.length + ' noticias disponibles, pero ninguna incluye coordenadas geográficas válidas.';
      } else if (mappedCount < rows.length) {
        state = 'partial';
        summary = mappedCount + ' de ' + rows.length + ' noticias tienen coordenadas válidas; el resto se mantiene en la lista.';
      } else {
        state = 'ready';
        summary = mappedCount + ' de ' + rows.length + ' noticias están representadas con coordenadas válidas.';
      }

      const countUnknown = ['not_requested', 'not_configured'].includes(state) ||
        (state === 'loading' && !hasPreviousNewsData) ||
        (state === 'error' && !hasPreviousNewsData);

      return renderDashboardDataStatus('globe-news-coverage-status', {
        state,
        source: 'Noticias · Mapa 3D',
        recordCount: countUnknown ? null : mappedCount,
        recordNoun: 'noticia geolocalizada',
        recordNounPlural: 'noticias geolocalizadas',
        requestedPeriod: 'Mapa mundial',
        hasPreviousData: hasPreviousNewsData,
        retryable: ['error', 'partial', 'loading', 'stale'].includes(state),
        reasonCodes: [
          ...(globeRendererCoverage === 'error' ? ['globe_renderer_unavailable'] : []),
          ...(globeCartographyCoverage === 'error' ? ['world_cartography_unavailable'] : []),
          ...(newsState === 'error' ? ['news_feed_request_failed'] : []),
          ...(newsState === 'partial' ? ['news_feed_partial'] : []),
          ...(state === 'stale' ? ['news_feed_stale'] : []),
          ...(mappedCount < rows.length ? ['news_without_coordinates'] : [])
        ],
        summary
      }, true);
    }

    function getGlobeDualHelper() {
      return window.AetherGlobeDualMode || null;
    }

    function filterActiveGlobeNews(items = globeNewsItems) {
      const rows = Array.isArray(items) ? items : [];
      if (!globeLayers.news && !globeLayers.geopolitics) return [];
      return rows.filter((item) => {
        if (!item) return false;
        const helper = getGlobeDualHelper();
        const valid = helper
          ? helper.isValidCoordinate(item.lat, item.lng)
          : (item.lat !== null && item.lat !== undefined && item.lng !== null && item.lng !== undefined &&
            Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng)));
        if (!valid) return false;
        if (globeLayers.geopolitics && !globeLayers.news) {
          return item.impactLevel === 'critical' || item.impactLevel === 'high';
        }
        return true;
      });
    }

    function renderGlobeFallback2DList() {
      const list = document.getElementById('globe-fallback-2d-list');
      if (!list) return;
      const items = filterActiveGlobeNews(globeNewsItems);
      const hubEntries = globeLayers.exchanges ? Object.entries(FINANCIAL_HUBS) : [];
      const parts = [];

      if (items.length > 0) {
        items.forEach((item) => {
          const badge = item.impactLevel === 'critical' ? 'CRÍTICO' : item.impactLevel === 'high' ? 'ALTO' : 'MEDIA';
          const cls = item.impactLevel === 'critical' ? 'text-rose-300' : item.impactLevel === 'high' ? 'text-amber-300' : 'text-emerald-300';
          parts.push(
            `<button type="button" class="globe-fallback-item" data-fallback-news-id="${escapeHtml(String(item.id || ''))}">` +
              `<div class="min-w-0">` +
                `<div class="text-xs font-bold text-white truncate">${escapeHtml(item.title || '')}</div>` +
                `<div class="text-[10px] font-mono text-slate-400 mt-0.5">${escapeHtml(item.region || 'Sin región')} · ${Number(item.lat).toFixed(1)}, ${Number(item.lng).toFixed(1)}</div>` +
              `</div>` +
              `<span class="text-[10px] font-mono font-bold shrink-0 ${cls}">${badge}</span>` +
            `</button>`
          );
        });
      }

      hubEntries.forEach(([key, hub]) => {
        parts.push(
          `<button type="button" class="globe-fallback-item" data-fallback-hub-key="${escapeHtml(key)}">` +
            `<div class="min-w-0">` +
              `<div class="text-xs font-bold text-amber-300">${escapeHtml(hub.name)}</div>` +
              `<div class="text-[10px] font-mono text-slate-400">Hub financiero real · ${hub.lat.toFixed(2)}, ${hub.lng.toFixed(2)}</div>` +
            `</div>` +
            `<span class="text-[10px] font-mono text-slate-300 shrink-0">HUB</span>` +
          `</button>`
        );
      });

      list.innerHTML = parts.length
        ? parts.join('')
        : `<div class="globe-fallback-empty">Sin elementos geolocalizados activos para las capas seleccionadas.</div>`;

      list.querySelectorAll('[data-fallback-news-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nid = btn.getAttribute('data-fallback-news-id');
          if (nid && typeof window.selectRealNewsItem === 'function') {
            window.selectRealNewsItem(nid, false, true);
          }
        });
      });
      list.querySelectorAll('[data-fallback-hub-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const hkey = btn.getAttribute('data-fallback-hub-key');
          const hub = FINANCIAL_HUBS[hkey];
          if (hub && !globeFallback2D && renderer) {
            focusGlobeOnCoords(hub.lat, hub.lng);
          }
        });
      });
    }

    function syncGlobeControlsUI() {
      const btnReal = document.getElementById('btn-globe-skin-realistic');
      const btnEcon = document.getElementById('btn-globe-skin-economic');
      const btn2d = document.getElementById('btn-globe-fallback-2d');
      const panel2d = document.getElementById('globe-fallback-2d-panel');
      const pinLayer = document.getElementById('globe-hub-pin-layer');
      const canvasEl = document.getElementById('globe-canvas');
      const legendTitle = document.getElementById('globe-legend-title');

      if (btnReal) {
        const active = globeSkin === 'realistic' && !globeFallback2D;
        btnReal.classList.toggle('active', active);
        btnReal.setAttribute('aria-pressed', String(active));
      }
      if (btnEcon) {
        const active = globeSkin === 'economic' && !globeFallback2D;
        btnEcon.classList.toggle('active', active);
        btnEcon.setAttribute('aria-pressed', String(active));
      }
      if (btn2d) {
        btn2d.classList.toggle('active', globeFallback2D);
        btn2d.setAttribute('aria-pressed', String(globeFallback2D));
        btn2d.textContent = globeFallback2D ? 'Globo 3D' : 'Vista 2D';
      }
      if (panel2d) panel2d.classList.toggle('hidden', !globeFallback2D);
      if (pinLayer) pinLayer.classList.toggle('hidden', globeFallback2D);
      if (canvasEl) canvasEl.style.visibility = globeFallback2D ? 'hidden' : 'visible';
      if (legendTitle) {
        legendTitle.textContent = globeSkin === 'economic'
          ? 'Actividad'
          : 'Impacto';
      }

      const layerLabels = {
        news: 'Noticias',
        exchanges: 'Hubs',
        flows: 'Arcos',
        geopolitics: 'Geopolítica'
      };
      Object.keys(layerLabels).forEach((k) => {
        const el = document.getElementById('btn-glayer-' + k);
        if (!el) return;
        const on = Boolean(globeLayers[k]);
        el.classList.toggle('active', on);
        el.setAttribute('aria-pressed', String(on));
        el.textContent = (on ? '✓ ' : '○ ') + layerLabels[k];
      });
    }

    function applyGlobeSkin() {
      const helper = getGlobeDualHelper();
      if (!earthMesh || !scene || !globeGroup || typeof THREE === 'undefined') {
        syncGlobeControlsUI();
        return;
      }

      const isReal = globeSkin === 'realistic';
      if (isReal && helper) {
        if (!globeRealisticMaterial) {
          globeRealisticMaterial = helper.createRealisticMaterial(THREE);
        }
        earthMesh.material = globeRealisticMaterial;
        earthMesh.material.needsUpdate = true;

        if (!globeNightMesh && globeSunDir) {
          globeNightMesh = helper.createNightLightsMesh(THREE, 1.855, globeSunDir);
          globeGroup.add(globeNightMesh);
        }
        if (!globeCloudsMesh) {
          globeCloudsMesh = helper.createCloudsMesh(THREE, 1.878);
          globeGroup.add(globeCloudsMesh);
        }
        if (!globeBordersLine && globeTopology) {
          globeBordersLine = helper.buildBorderLines(THREE, globeTopology, 1.858, latLngToVector3);
          if (globeBordersLine) globeGroup.add(globeBordersLine);
        }
        if (globeNightMesh) globeNightMesh.visible = true;
        if (globeCloudsMesh) globeCloudsMesh.visible = true;
        if (globeBordersLine) globeBordersLine.visible = true;
      } else {
        if (globeGeoFeatures && helper) {
          if (globeEconomicTexture) globeEconomicTexture.dispose();
          const curTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
          globeEconomicTexture = helper.buildEconomicTexture(THREE, globeGeoFeatures, globeNewsItems, { theme: curTheme });
          if (!globeEconomicMaterial) {
            globeEconomicMaterial = new THREE.MeshLambertMaterial({ map: globeEconomicTexture });
          } else {
            globeEconomicMaterial.map = globeEconomicTexture;
            globeEconomicMaterial.needsUpdate = true;
          }
          earthMesh.material = globeEconomicMaterial;
          earthMesh.material.needsUpdate = true;
        }
        if (globeNightMesh) globeNightMesh.visible = false;
        if (globeCloudsMesh) globeCloudsMesh.visible = false;
        if (globeBordersLine) globeBordersLine.visible = false;
      }

      if (globeAtmoMesh) {
        scene.remove(globeAtmoMesh);
        helper?.disposeObject(globeAtmoMesh);
        globeAtmoMesh = null;
      }
      if (helper) {
        globeAtmoMesh = helper.createAtmosphereMesh(THREE, 2.09, isReal);
        scene.add(globeAtmoMesh);
      }

      if (globeStarfield) {
        globeStarfield.visible = document.documentElement.dataset.theme !== 'light';
      }
      syncGlobeControlsUI();
      renderGlobeFrameOnce();
    }

    window.syncGlobeTheme = function(theme) {
      if (globeStarfield) globeStarfield.visible = theme !== 'light';
      if (globeSkin === 'economic' && globeGeoFeatures) {
        applyGlobeSkin();
      } else {
        renderGlobeFrameOnce();
      }
    };

    function setGlobeSkin(skin) {
      globeSkin = skin === 'economic' ? 'economic' : 'realistic';
      globeFallback2D = false;
      applyGlobeSkin();
      renderGlobeFallback2DList();
    }

    function toggleGlobeFallback2D() {
      if (!renderer && globeFallback2D) {
        showToast('WebGL no está disponible en este navegador; permanece en Vista 2D.', 'info');
        return;
      }
      globeFallback2D = !globeFallback2D;
      syncGlobeControlsUI();
      if (globeFallback2D) {
        renderGlobeFallback2DList();
      } else {
        renderGlobeFrameOnce();
      }
    }

    function zoomGlobeBy(delta) {
      if (!camera) return;
      camera.position.z = Math.max(3.2, Math.min(11.5, camera.position.z + delta));
      renderGlobeFrameOnce();
    }

    function toggleGlobeLayer(key) {
      if (!Object.prototype.hasOwnProperty.call(globeLayers, key)) return;
      globeLayers[key] = !globeLayers[key];
      syncGlobeControlsUI();
      rebuildGlobeMarkersAndArcs();
      renderGlobeFallback2DList();
      renderGlobeFrameOnce();
    }

    function rebuildGlobeHubMarkers() {
      const helper = getGlobeDualHelper();
      const pinLayer = document.getElementById('globe-hub-pin-layer');
      globeHubMeshes.forEach((m) => {
        globeGroup?.remove(m);
        helper?.disposeObject(m);
      });
      globeHubMeshes = [];
      globeHubPinEls = [];
      if (pinLayer) pinLayer.innerHTML = '';

      if (!globeGroup || !globeLayers.exchanges || typeof THREE === 'undefined') return;

      const radius = 1.862;
      Object.entries(FINANCIAL_HUBS).forEach(([key, hub]) => {
        const pos = latLngToVector3(hub.lat, hub.lng, radius);
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.026, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xf6d591 })
        );
        dot.position.copy(pos);
        globeGroup.add(dot);
        globeHubMeshes.push(dot);

        if (pinLayer) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'globe-hub-pin';
          btn.textContent = (helper && helper.HUB_SHORT_LABELS[key]) || key.slice(0, 3);
          btn.title = hub.name;
          btn.setAttribute('aria-label', hub.name);
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            focusGlobeOnCoords(hub.lat, hub.lng);
          });
          pinLayer.appendChild(btn);
          globeHubPinEls.push({ id: key, localPos: pos, btn, w: 46, h: 18 });
        }
      });
    }

    function updateGlobeHubPinsOverlay() {
      if (!renderer || !camera || !globeGroup || globeFallback2D || !globeHubPinEls.length) return;
      const helper = getGlobeDualHelper();
      const canvas = renderer.domElement;
      const w = canvas.clientWidth || 420;
      const h = canvas.clientHeight || 480;
      const compact = w < 420;
      const tmpWorld = new THREE.Vector3();
      const tmpProj = new THREE.Vector3();
      const tmpNormal = new THREE.Vector3();
      const tmpCamDir = new THREE.Vector3();

      globeGroup.updateMatrixWorld();
      const candidates = [];

      for (const rec of globeHubPinEls) {
        tmpWorld.copy(rec.localPos).applyMatrix4(globeGroup.matrixWorld);
        tmpNormal.copy(tmpWorld).normalize();
        tmpCamDir.copy(camera.position).sub(tmpWorld).normalize();
        const facing = tmpNormal.dot(tmpCamDir);
        if (facing < 0.12) {
          rec.btn.style.display = 'none';
          continue;
        }
        tmpProj.copy(tmpWorld).project(camera);
        candidates.push({
          id: rec.id,
          rec,
          sx: (tmpProj.x * 0.5 + 0.5) * w,
          sy: (-tmpProj.y * 0.5 + 0.5) * h,
          facing,
          w: rec.btn.offsetWidth || rec.w,
          h: rec.btn.offsetHeight || rec.h,
          priority: facing + (rec.id === 'LONDON' || rec.id === 'NEWYORK' || rec.id === 'FRANKFURT' ? 0.5 : 0)
        });
      }

      const placed = helper
        ? helper.computeDeclutteredPinPositions(candidates, w, h, compact)
        : candidates.map((c) => ({ id: c.id, visible: true, x: c.sx, y: c.sy - 14 }));

      for (const p of placed) {
        const match = candidates.find((c) => c.id === p.id);
        if (!match) continue;
        if (!p.visible) {
          match.rec.btn.style.display = 'none';
          continue;
        }
        match.rec.btn.style.display = 'inline-flex';
        match.rec.btn.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
        match.rec.btn.style.opacity = String(Math.min(1, 0.45 + match.facing * 0.8));
      }
    }

    function renderGlobeFrameOnce() {
      if (!renderer || !scene || !camera || globeFallback2D) return;
      renderer.render(scene, camera);
      updateGlobeHubPinsOverlay();
    }

    async function loadRealWorldCartography() {
      const badge = document.getElementById('globe-loading-badge');
      const helper = getGlobeDualHelper();
      globeCartographyCoverage = 'loading';
      renderGlobeNewsCoverage();
      try {
        const topoUrl = helper ? helper.ASSET_PATHS.countriesTopoJson : './assets/countries-110m.json';
        const res = await fetch(topoUrl);
        if (!res.ok) throw new Error('El proveedor cartográfico local ha respondido HTTP ' + res.status + '.');
        const topology = await res.json();
        if (typeof topojson === 'undefined' || !topology.objects?.countries) {
          throw new Error('La librería cartográfica o la capa de países no está disponible.');
        }
        const geoData = topojson.feature(topology, topology.objects.countries);
        if (!Array.isArray(geoData?.features) || !geoData.features.length) {
          throw new Error('La fuente cartográfica no contiene países para representar.');
        }
        globeTopology = topology;
        globeGeoFeatures = geoData.features;
        applyGlobeSkin();
        globeCartographyCoverage = 'ready';
        if (badge) {
          badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span><span>Cartografía Local (110m · Offline)</span>';
          setTimeout(() => badge.classList.add('opacity-70'), 2500);
        }
      } catch (error) {
        globeCartographyCoverage = 'error';
        if (badge) {
          badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span><span>Cartografía no disponible</span>';
          badge.classList.remove('animate-ping');
        }
      }
      renderGlobeNewsCoverage();
    }


    function initGlobe3D() {
      const container = document.getElementById('globe-container');
      const canvas = document.getElementById('globe-canvas');
      const helper = getGlobeDualHelper();
      syncGlobeControlsUI();
      if (typeof THREE === 'undefined') {
        globeRendererCoverage = 'error';
        globeFallback2D = true;
        syncGlobeControlsUI();
        renderGlobeFallback2DList();
        renderGlobeNewsCoverage();
        return;
      }

      const width = container.clientWidth || 420;
      const height = container.clientHeight || 550;

      scene = new THREE.Scene();
      const initAspect = width / height;
      camera = new THREE.PerspectiveCamera(42, initAspect, 0.1, 1000);
      camera.position.z = helper ? helper.computeBaseCameraDistance(initAspect, 5.7) : 5.7;

      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
        renderer.setSize(width, height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        if (typeof THREE.ACESFilmicToneMapping !== 'undefined') {
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.15;
        }
      } catch (error) {
        renderer = null;
        globeRendererCoverage = 'error';
        globeFallback2D = true;
        syncGlobeControlsUI();
        renderGlobeFallback2DList();
        renderGlobeNewsCoverage();
        return;
      }

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        globeRendererCoverage = 'error';
        globeFallback2D = true;
        syncGlobeControlsUI();
        renderGlobeFallback2DList();
        renderGlobeNewsCoverage();
      }, false);

      globeRendererCoverage = 'ready';
      if (globeReducedMotion) {
        appState.autoRotate = false;
        updateAutoRotateBtnUI();
      }
      renderGlobeNewsCoverage();

      scene.add(new THREE.AmbientLight(0x9ab0cf, 0.56));
      const dirLight = new THREE.DirectionalLight(0xfff7e6, 1.25);
      dirLight.position.set(-4.5, 2.6, 3.8);
      scene.add(dirLight);
      const rimLight = new THREE.DirectionalLight(0x4b8dff, 0.35);
      rimLight.position.set(3.5, -1.5, -3.5);
      scene.add(rimLight);

      if (helper) {
        globeStarfield = helper.createStarfield(THREE);
        scene.add(globeStarfield);
      }

      globeGroup = new THREE.Group();
      scene.add(globeGroup);

      const radius = 1.85;
      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = 64;
      baseCanvas.height = 32;
      const bCtx = baseCanvas.getContext('2d');
      bCtx.fillStyle = '#0e1622';
      bCtx.fillRect(0, 0, 64, 32);

      earthMesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 64, 64),
        new THREE.MeshPhongMaterial({ map: new THREE.CanvasTexture(baseCanvas), shininess: 14, specular: new THREE.Color(0x2d4f73) })
      );
      globeGroup.add(earthMesh);

      raycaster = new THREE.Raycaster();
      mouseVector = new THREE.Vector2();

      applyGlobeSkin();
      rebuildGlobeMarkersAndArcs();
      setupGlobeInteractions(canvas);
      loadRealWorldCartography();

      const syncGlobeViewportSize = () => {
        if (!renderer || !camera) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w > 0 && h > 0) {
          const aspect = w / h;
          camera.aspect = aspect;
          camera.position.z = helper ? helper.computeBaseCameraDistance(aspect, 5.6) : 5.6;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          renderGlobeFrameOnce();
        }
      };

      window.addEventListener('resize', syncGlobeViewportSize);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) renderGlobeFrameOnce();
      });

      if (typeof ResizeObserver !== 'undefined') {
        const globeRo = new ResizeObserver(() => {
          syncGlobeViewportSize();
        });
        globeRo.observe(container);
      }

      syncGlobeViewportSize();
      animateGlobe();
    }

    function buildArcPoints(p0, p1, radius, segments = 48) {
      const a = p0.clone().normalize();
      const b = p1.clone().normalize();
      const angle = a.angleTo(b);
      const lift = radius * (0.04 + 0.22 * (angle / Math.PI));
      const pts = [];

      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const v = a.clone().lerp(b, t);
        if (v.lengthSq() < 1e-8) continue;
        v.normalize().multiplyScalar(radius + lift * Math.sin(Math.PI * t));
        pts.push(v);
      }

      return pts;
    }

    function rebuildGlobeMarkersAndArcs() {
      const helper = getGlobeDualHelper();
      if (!globeGroup) return;
      pinMeshes.forEach(m => { globeGroup.remove(m); helper?.disposeObject(m); });
      pulseRings.forEach(r => { globeGroup.remove(r); helper?.disposeObject(r); });
      arcLines.forEach(a => { globeGroup.remove(a); helper?.disposeObject(a); });
      pinMeshes = [];
      pulseRings = [];
      arcLines = [];

      const radius = 1.868;
      const visibleNews = filterActiveGlobeNews(globeNewsItems);

      visibleNews.forEach(item => {
        const numLat = Number(item.lat);
        const numLng = Number(item.lng);
        const colorHex = item.impactLevel === 'critical' ? 0xc95b5b : item.impactLevel === 'high' ? 0xd49b42 : 0x4da373;
        const pos = latLngToVector3(numLat, numLng, radius);

        const pinMesh = new THREE.Mesh(
          new THREE.SphereGeometry(item.impactLevel === 'critical' ? 0.056 : 0.046, 16, 16),
          new THREE.MeshBasicMaterial({ color: colorHex })
        );
        pinMesh.position.copy(pos);
        pinMesh.userData = { newsId: item.id, newsItem: item };
        globeGroup.add(pinMesh);
        pinMeshes.push(pinMesh);

        const ringMesh = new THREE.Mesh(
          new THREE.RingGeometry(0.068, 0.098, 24),
          new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
        );
        ringMesh.position.copy(pos.clone().multiplyScalar(1.004));
        ringMesh.lookAt(pos.clone().multiplyScalar(2));
        ringMesh.userData = { phase: Math.random() * Math.PI * 2 };
        globeGroup.add(ringMesh);
        pulseRings.push(ringMesh);

        if (globeLayers.flows) {
          const hub = FINANCIAL_HUBS[item.hubKey];
          if (hub) {
            const endPos = latLngToVector3(hub.lat, hub.lng, radius);
            if (pos.distanceTo(endPos) > 0.15) {
              const arcGeometry = new THREE.BufferGeometry().setFromPoints(
                buildArcPoints(pos, endPos, radius)
              );
              const arcMaterial = new THREE.LineBasicMaterial({
                color: colorHex,
                transparent: true,
                opacity: 0.52,
                depthWrite: false
              });
              const arcLine = new THREE.Line(arcGeometry, arcMaterial);
              globeGroup.add(arcLine);
              arcLines.push(arcLine);
            }
          }
        }
      });

      rebuildGlobeHubMarkers();
      if (globeSkin === 'economic' && globeGeoFeatures && helper) {
        if (globeEconomicTexture) globeEconomicTexture.dispose();
        const curTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
        globeEconomicTexture = helper.buildEconomicTexture(THREE, globeGeoFeatures, globeNewsItems, { theme: curTheme });
        if (globeEconomicMaterial) {
          globeEconomicMaterial.map = globeEconomicTexture;
          globeEconomicMaterial.needsUpdate = true;
        }
      }
      renderGlobeFallback2DList();
    }

    function setupGlobeInteractions(canvas) {
      const tooltip = document.getElementById('globe-hover-tooltip');
      let pointerDownPos = { x: 0, y: 0 };

      canvas.addEventListener('pointerdown', (e) => {
        isDragging = true;
        prevMouse = { x: e.clientX, y: e.clientY };
        pointerDownPos = { x: e.clientX, y: e.clientY };
      });

      window.addEventListener('pointerup', (e) => {
        if (isDragging && Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) < 6) {
          const rect = canvas.getBoundingClientRect();
          if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
            mouseVector.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            mouseVector.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            raycaster.setFromCamera(mouseVector, camera);
            const intersects = raycaster.intersectObjects(pinMeshes);
            if (intersects.length > 0) selectRealNewsItem(intersects[0].object.userData.newsItem.id, true, true);
          }
        }
        isDragging = false;
      });

      canvas.addEventListener('pointermove', (e) => {
        const rect = canvas.getBoundingClientRect();
        mouseVector.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouseVector.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        if (isDragging) {
          targetRotation.y += (e.clientX - prevMouse.x) * 0.007;
          targetRotation.x = Math.max(-1.15, Math.min(1.15, targetRotation.x + (e.clientY - prevMouse.y) * 0.007));
          prevMouse = { x: e.clientX, y: e.clientY };
          tooltip.classList.add('hidden');
          return;
        }

        raycaster.setFromCamera(mouseVector, camera);
        const intersects = raycaster.intersectObjects(pinMeshes);
        if (intersects.length > 0) {
          const hit = intersects[0].object.userData.newsItem;
          canvas.style.cursor = 'pointer';
          tooltip.style.left = `${Math.min(rect.width - 235, Math.max(10, e.clientX - rect.left + 12))}px`;
          tooltip.style.top = `${Math.max(12, e.clientY - rect.top - 10)}px`;
          document.getElementById('tooltip-region').textContent = hit.region;
          document.getElementById('tooltip-title').textContent = hit.title;
          document.getElementById('tooltip-assets').textContent = (hit.impacts || []).map(i => i.label).join(' · ');
          tooltip.classList.remove('hidden');
        } else {
          canvas.style.cursor = 'grab';
          tooltip.classList.add('hidden');
        }
      });

      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        camera.position.z = Math.max(3.2, Math.min(11.5, camera.position.z + e.deltaY * 0.004));
      }, { passive: false });

      let pinchStartDist = null;
      canvas.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          if (pinchStartDist !== null) {
            camera.position.z = Math.max(3.2, Math.min(11.5, camera.position.z - (dist - pinchStartDist) * 0.014));
          }
          pinchStartDist = dist;
        }
      }, { passive: true });
      canvas.addEventListener('touchend', () => { pinchStartDist = null; });
    }

    function focusGlobeOnCoords(lat, lng) {
      if (!globeGroup) return;
      appState.autoRotate = false;
      updateAutoRotateBtnUI();

      const targetY = -((lng + 90) * Math.PI) / 180;
      const targetX = (lat * Math.PI) / 180;
      const currentY = globeGroup.rotation.y;
      let diffY = (targetY - currentY) % (Math.PI * 2);
      if (diffY > Math.PI) diffY -= Math.PI * 2;
      if (diffY < -Math.PI) diffY += Math.PI * 2;

      targetRotation.y = currentY + diffY;
      targetRotation.x = Math.max(-1.1, Math.min(1.1, targetX * 0.85));
    }

    function toggleGlobeAutoRotate() {
      appState.autoRotate = !appState.autoRotate;
      updateAutoRotateBtnUI();
    }

    function updateAutoRotateBtnUI() {
      const btn = document.getElementById('btn-autorotate');
      if (!btn) return;
      btn.setAttribute('aria-pressed', String(Boolean(appState.autoRotate)));
      if (appState.autoRotate) {
        btn.textContent = 'Auto';
        btn.className = 'px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] font-mono text-amber-300 transition globe-tool-btn active';
      } else {
        btn.textContent = 'Fijo';
        btn.className = 'px-2.5 py-1.5 rounded-lg bg-term-bg border border-term-border text-[11px] font-mono text-slate-400 transition globe-tool-btn';
      }
    }

    function resetGlobeView() {
      const helper = getGlobeDualHelper();
      appState.autoRotate = !globeReducedMotion;
      updateAutoRotateBtnUI();
      if (camera) {
        camera.position.z = helper ? helper.computeBaseCameraDistance(camera.aspect, 5.3) : 5.3;
      }
      targetRotation.x = 0.45;
      targetRotation.y = -1.75;
      renderGlobeFrameOnce();
    }

    function animateGlobe() {
      globeRafId = requestAnimationFrame(animateGlobe);
      if (document.hidden || globeFallback2D || !renderer || !scene || !camera || !globeGroup) return;

      if (appState.autoRotate && !isDragging && !globeReducedMotion) targetRotation.y += 0.0018;
      globeGroup.rotation.x += (targetRotation.x - globeGroup.rotation.x) * 0.08;
      globeGroup.rotation.y += (targetRotation.y - globeGroup.rotation.y) * 0.08;

      if (globeCloudsMesh && globeCloudsMesh.visible && !globeReducedMotion) {
        globeCloudsMesh.rotation.y += 0.00035;
      }

      if (!globeReducedMotion) {
        const t = Date.now() * 0.0035;
        pulseRings.forEach(ring => {
          const s = 1 + 0.45 * Math.sin(t + ring.userData.phase);
          ring.scale.set(s, s, 1);
          ring.material.opacity = 0.78 - 0.4 * Math.sin(t + ring.userData.phase);
        });
      }

      renderer.render(scene, camera);
      updateGlobeHubPinsOverlay();
    }

    // -----------------------------------------------------------------------
    // PUENTE NOTICIAS REALES <-> GLOBO 3D
    // -----------------------------------------------------------------------
    window.syncGlobeWithRealNews = function(items) {
      globeNewsItems = Array.isArray(items) ? items : [];
      rebuildGlobeMarkersAndArcs();
      renderGlobeNewsCoverage(globeNewsItems);

      if (globeNewsItems.length > 0) {
        selectRealNewsItem(globeNewsItems[0].id, true, false);
      } else {
        document.getElementById('focus-title').textContent = 'Sin titulares recientes para este activo';
        document.getElementById('focus-summary').textContent = 'Prueba a cambiar a "Global" o pulsa Actualizar.';
        document.getElementById('focus-impacts').innerHTML = '';
        document.getElementById('focus-link').classList.add('hidden');
      }
    };

    window.selectRealNewsItem = function(newsId, rotateGlobe = true, scrollCardIntoView = false) {
      const item = globeNewsItems.find(n => n.id === newsId);
      if (!item) return;

      appState.selectedNewsId = newsId;
      if (typeof window.highlightNewsCard === 'function') window.highlightNewsCard(newsId, scrollCardIntoView);
      const hasCoords = item.lat !== null && item.lat !== undefined && item.lng !== null && item.lng !== undefined && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng));
      if (rotateGlobe && hasCoords) focusGlobeOnCoords(Number(item.lat), Number(item.lng));

      const badge = document.getElementById('focus-badge');
      if (item.impactLevel === 'critical') {
        badge.textContent = 'CRÍTICO';
        badge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40';
      } else if (item.impactLevel === 'high') {
        badge.textContent = 'ALTO';
        badge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40';
      } else {
        badge.textContent = 'CONTEXTO';
        badge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold bg-term-elevated text-amber-300 border border-amber-500/40';
      }

      const hub = FINANCIAL_HUBS[item.hubKey] || FINANCIAL_HUBS.LONDON;
      document.getElementById('focus-location').textContent = hasCoords ? (item.region || 'Sin ubicación en el mapa') : 'Sin ubicación en el mapa';
      document.getElementById('focus-hub').textContent = `${hub.name}`;
      document.getElementById('focus-title').textContent = item.title;
      document.getElementById('focus-summary').textContent = item.summary;

      const linkEl = document.getElementById('focus-link');
      if (item.link && item.link !== '#') {
        linkEl.href = item.link;
        linkEl.classList.remove('hidden');
      } else {
        linkEl.classList.add('hidden');
      }

      document.getElementById('focus-impacts').innerHTML = (item.impacts || []).map(imp => {
        const cls = imp.direction === 'up'
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          : imp.direction === 'down'
            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
            : 'bg-slate-800 text-slate-300 border-slate-700';
        return `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${cls}">${escapeHtml(imp.label)}</span>`;
      }).join('');
    };

    function loadFocusedAssetChart() {
      const item = globeNewsItems.find(n => n.id === appState.selectedNewsId);
      if (!item || !item.impacts || item.impacts.length === 0) return;
      const primary = item.impacts[0];
      selectActiveAsset(primary.tvSymbol, `${primary.asset} (${primary.tvSymbol})`);
    }

    // -----------------------------------------------------------------------
    // TOASTS Y ARRANQUE
    // -----------------------------------------------------------------------
    function showToast(msg, type = 'info') {
      const container = document.getElementById('toast-container');
      const el = document.createElement('div');
      const styles = {
        success: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200',
        info: 'bg-term-panel/95 border-amber-500/50 text-amber-200'
      };
      el.className = `px-3.5 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-md transition-all duration-300 pointer-events-auto ${styles[type] || styles.info}`;
      el.textContent = msg;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
      }, 3200);
    }

    
    let activeMobileTab = 'CHART';
    function setMobileTab(tab) {
      activeMobileTab = tab;
      const mapPane = {
        CHART: 'pane-center-col',
        NEWS: 'pane-news-col',
        GLOBE: 'pane-globe-col',
        PORTFOLIO: 'portfolio-section',
        ANALYSIS: 'portfolio-intelligence-section'
      };
      Object.entries(mapPane).forEach(([key, elId]) => {
        const el = document.getElementById(elId);
        if (!el) return;
        el.classList.toggle('mobile-hidden-pane', key !== tab);
      });
      ['CHART', 'NEWS', 'GLOBE', 'PORTFOLIO', 'ANALYSIS'].forEach(key => {
        const btn = document.getElementById(`mtab-${key.toLowerCase()}`);
        if (!btn) return;
        btn.className = (key === tab)
          ? 'px-2.5 py-1.5 rounded text-xs font-semibold bg-term-elevated text-amber-300 border border-amber-500/40 whitespace-nowrap'
          : 'px-2.5 py-1.5 rounded text-xs font-medium text-slate-300 hover:text-white border border-transparent whitespace-nowrap';
      });
      if (tab === 'ANALYSIS') loadPortfolioIntelligence(false);
      if (tab === 'GLOBE' && typeof renderer !== 'undefined' && renderer && camera) {
        const gc = document.getElementById('globe-container');
        if (gc) {
          camera.aspect = Math.max(1, gc.clientWidth) / Math.max(1, gc.clientHeight);
          camera.updateProjectionMatrix();
          renderer.setSize(gc.clientWidth, gc.clientHeight);
        }
      }
    }

    window.addEventListener('DOMContentLoaded', async () => {
      const perfSec = document.getElementById('performance-section');
      if (perfSec) {
        perfSec.addEventListener('click', (event) => {
          // La inspección usa los registros locales: no debe iniciar una nueva
          // sincronización al desplegar sus tablas.
          if (event.target?.closest?.('#perf-transaction-audit')) return;
          fetchTrading212HistoryIfNeeded(false);
        });
      }

      // El inspector es de solo lectura y reutiliza el historial ya almacenado.
      // El evento toggle fuerza una lectura local al abrir el desplegable, sin
      // pedir páginas adicionales al broker.
      const transactionAuditPanel = document.getElementById('perf-transaction-audit');
      if (transactionAuditPanel) {
        const refreshTransactionAuditView = () => {
          transactionAuditLastRenderKey = null;
          const auditCurrency = normalizeCurrencyCode(lastAccountCurrency || t212AccountState?.currency || '');
          const auditTransactions = Array.isArray(t212ActivityState.transactions)
            ? t212ActivityState.transactions
            : [];
          const auditOrders = Array.isArray(t212ActivityState.orders) ? t212ActivityState.orders : [];
           void renderTransactionAuditPanel(auditCurrency, auditTransactions, auditOrders);
        };
        transactionAuditPanel.addEventListener('toggle', () => {
          if (transactionAuditPanel.open) refreshTransactionAuditView();
        });
        // Respaldo para navegadores que restauran el estado abierto del <details>
        // sin emitir toggle después de conectar los listeners.
        if (transactionAuditPanel.open) refreshTransactionAuditView();
      }
      // Exportación oficial CSV de Trading 212. No sincroniza ni modifica la cuenta.
      // El histórico se divide por año natural; cada archivo se solicita y descarga por separado.
      const t212ExportPanel = document.getElementById('perf-t212-export');
      if (t212ExportPanel) {
        const requestButton = document.getElementById('perf-t212-export-request');
        const downloadButton = document.getElementById('perf-t212-export-download');
        const fromInput = document.getElementById('perf-t212-export-from');
        const toInput = document.getElementById('perf-t212-export-to');
        const exportStatus = document.getElementById('perf-t212-export-status');
        const exportHelper = window.AetherTermT212Export;
        const exportStorageKey = 'aetherterm_t212_history_export_v2';
        let exportState = {
          from: '',
          to: '',
          segments: [],
          segmentIndex: 0,
          reportId: null,
          nextRequestAt: 0,
          nextStatusAt: 0
        };
        let exportBusy = false;
        let cooldownTimer = null;

        try {
          const saved = JSON.parse(sessionStorage.getItem(exportStorageKey) || '{}');
          const savedSegments = exportHelper?.splitDateRange?.(saved.from, saved.to) || [];
          const savedIndex = Number(saved.segmentIndex);
          const savedReportId = Number(saved.reportId);
          if (savedSegments.length && Number.isInteger(savedIndex) && savedIndex >= 0 && savedIndex <= savedSegments.length) {
            exportState = {
              from: saved.from,
              to: saved.to,
              segments: savedSegments,
              segmentIndex: savedIndex,
              reportId: Number.isSafeInteger(savedReportId) && savedReportId > 0 ? savedReportId : null,
              nextRequestAt: Number.isFinite(Number(saved.nextRequestAt)) ? Number(saved.nextRequestAt) : 0,
              nextStatusAt: Number.isFinite(Number(saved.nextStatusAt)) ? Number(saved.nextStatusAt) : 0
            };
            if (fromInput) fromInput.value = exportState.from;
            if (toInput) toInput.value = exportState.to;
          }
        } catch (error) {
          exportState.reportId = null;
        }

        const persistExportState = () => {
          try {
            if (exportState.segments.length) {
              sessionStorage.setItem(exportStorageKey, JSON.stringify({
                from: exportState.from,
                to: exportState.to,
                segmentIndex: exportState.segmentIndex,
                reportId: exportState.reportId,
                nextRequestAt: exportState.nextRequestAt,
                nextStatusAt: exportState.nextStatusAt
              }));
            } else {
              sessionStorage.removeItem(exportStorageKey);
            }
          } catch (error) {}
        };
        const exportWaitSeconds = (timestamp) => Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
        const hasActiveBatch = () => exportState.segments.length > 0 && exportState.segmentIndex < exportState.segments.length;
        const currentSegment = () => hasActiveBatch() ? exportState.segments[exportState.segmentIndex] : null;
        const formatDate = (value) => String(value || '').split('-').reverse().join('/');
        const updateExportControls = () => {
          const requestWait = exportWaitSeconds(exportState.nextRequestAt);
          const statusWait = exportWaitSeconds(exportState.nextStatusAt);
          const active = hasActiveBatch();
          if (fromInput) fromInput.disabled = exportBusy || active;
          if (toInput) toInput.disabled = exportBusy || active;
          if (requestButton) {
            requestButton.disabled = exportBusy || requestWait > 0 || Boolean(exportState.reportId);
            if (exportState.reportId) {
              requestButton.textContent = 'Informe en generación';
            } else if (requestWait > 0) {
              requestButton.textContent = 'Solicitar en ' + requestWait + ' s';
            } else if (active && exportState.segmentIndex > 0) {
              requestButton.textContent = 'Solicitar siguiente CSV (' + (exportState.segmentIndex + 1) + '/' + exportState.segments.length + ')';
            } else if (active) {
              requestButton.textContent = 'Solicitar CSV (' + (exportState.segmentIndex + 1) + '/' + exportState.segments.length + ')';
            } else {
              requestButton.textContent = 'Solicitar informe CSV';
            }
          }
          if (downloadButton) {
            downloadButton.disabled = exportBusy || !exportState.reportId || statusWait > 0;
            downloadButton.textContent = statusWait > 0
              ? 'Consultar en ' + statusWait + ' s'
              : 'Consultar estado / Descargar';
          }
          if (!exportBusy && requestWait === 0 && statusWait === 0 && cooldownTimer) {
            clearInterval(cooldownTimer);
            cooldownTimer = null;
          }
        };
        const startExportCooldownTicker = () => {
          updateExportControls();
          if (!cooldownTimer && (exportState.nextRequestAt > Date.now() || exportState.nextStatusAt > Date.now())) {
            cooldownTimer = setInterval(updateExportControls, 1000);
          }
        };
        const setExportStatus = (message) => {
          if (exportStatus) exportStatus.textContent = message;
        };
        const readExportJson = async (response) => {
          try { return await response.json(); }
          catch (error) { return {}; }
        };
        const exportErrorMessage = (data, response) => {
          if (data && typeof data.error === 'string' && data.error.trim()) return data.error;
          return 'No se pudo completar la exportación (HTTP ' + response.status + ').';
        };

        if (exportState.reportId) {
          const segment = currentSegment();
          setExportStatus('Hay un informe pendiente de consultar (ID ' + exportState.reportId + ').' +
            (segment ? ' Periodo ' + (exportState.segmentIndex + 1) + '/' + exportState.segments.length +
              ': ' + formatDate(segment.dateFrom) + '–' + formatDate(segment.dateTo) + '.' : ''));
        } else if (hasActiveBatch() && exportState.segmentIndex > 0) {
          setExportStatus('Ya se han descargado ' + exportState.segmentIndex + ' de ' + exportState.segments.length +
            ' archivos. El siguiente periodo está preparado.');
        } else if (exportState.segments.length && !hasActiveBatch()) {
          setExportStatus('Todos los archivos del intervalo guardado se han descargado correctamente.');
        } else {
          setExportStatus('Cada CSV admite un año natural como máximo. Los intervalos largos se separan por años y se solicitan uno a uno.');
        }
        startExportCooldownTicker();

        requestButton?.addEventListener('click', async () => {
          if (exportBusy || exportState.reportId || Date.now() < exportState.nextRequestAt) return;

          if (!hasActiveBatch()) {
            const fromValue = String(fromInput?.value || '').trim();
            const toValue = String(toInput?.value || '').trim();
            const segments = exportHelper?.splitDateRange?.(fromValue, toValue) || [];
            if (!segments.length) {
              setExportStatus('Selecciona fechas válidas y asegúrate de que la fecha inicial no sea posterior a la final.');
              return;
            }
            exportState = {
              from: fromValue,
              to: toValue,
              segments,
              segmentIndex: 0,
              reportId: null,
              nextRequestAt: exportState.nextRequestAt,
              nextStatusAt: 0
            };
          }

          const segment = currentSegment();
          if (!segment) return;
          const periodLabel = 'Periodo ' + (exportState.segmentIndex + 1) + '/' + exportState.segments.length +
            ' (' + formatDate(segment.dateFrom) + '–' + formatDate(segment.dateTo) + ')';
          exportBusy = true;
          updateExportControls();
          setExportStatus('Solicitando ' + periodLabel + ' a Trading 212…');
          try {
            const response = await fetch('/api/t212', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              cache: 'no-store',
              body: JSON.stringify({ action: 'request', timeFrom: segment.timeFrom, timeTo: segment.timeTo })
            });
            const data = await readExportJson(response);
            if (!response.ok || !data.reportId) {
              const retrySeconds = Number(response.headers.get('Retry-After') || 0);
              if (retrySeconds > 0) exportState.nextRequestAt = Date.now() + retrySeconds * 1000;
              setExportStatus(exportErrorMessage(data, response));
              persistExportState();
              return;
            }
            exportState.reportId = Number(data.reportId);
            exportState.nextRequestAt = Date.now() + 30000;
            exportState.nextStatusAt = 0;
            persistExportState();
            setExportStatus(periodLabel + ' aceptado por Trading 212 (informe ' + exportState.reportId +
              '). La generación es asíncrona; consulta el estado cuando quieras.');
          } catch (error) {
            setExportStatus('No se pudo conectar con el servicio de exportación. No se ha modificado la cuenta.');
          } finally {
            exportBusy = false;
            startExportCooldownTicker();
          }
        });

        downloadButton?.addEventListener('click', async () => {
          if (exportBusy || !exportState.reportId || Date.now() < exportState.nextStatusAt) return;
          const requestedReportId = exportState.reportId;
          const segment = currentSegment();
          const periodLabel = segment
            ? 'Periodo ' + (exportState.segmentIndex + 1) + '/' + exportState.segments.length
            : 'Informe';
          exportBusy = true;
          updateExportControls();
          setExportStatus('Consultando ' + periodLabel.toLowerCase() + ' (' + requestedReportId + ')…');
          try {
            const response = await fetch('/api/t212', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/csv' },
              cache: 'no-store',
              body: JSON.stringify({ action: 'download', reportId: requestedReportId })
            });
            const contentType = String(response.headers.get('Content-Type') || '').toLowerCase();
            if (response.ok && contentType.includes('text/csv')) {
              const blob = await response.blob();
              if (!blob.size) throw new Error('El informe descargado está vacío.');
              const objectUrl = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = objectUrl;
              link.download = 'trading212-history-' + (segment?.dateFrom || requestedReportId) + '-to-' + (segment?.dateTo || requestedReportId) + '.csv';
              document.body.appendChild(link);
              link.click();
              link.remove();
              setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);

              exportState.reportId = null;
              exportState.segmentIndex += 1;
              exportState.nextStatusAt = 0;
              persistExportState();
              if (hasActiveBatch()) {
                const next = currentSegment();
                setExportStatus('CSV ' + exportState.segmentIndex + '/' + exportState.segments.length +
                  ' descargado. Siguiente periodo: ' + formatDate(next.dateFrom) + '–' + formatDate(next.dateTo) +
                  '. Respeta el intervalo antes de solicitarlo.');
              } else {
                setExportStatus('Exportación completada: descargados ' + exportState.segments.length +
                  ' archivos CSV. Conserva los originales para la conciliación; AetherTerm no ha importado ni modificado esos datos.');
              }
              return;
            }

            const responseData = await readExportJson(response);
            if (response.status === 202 || response.status === 429) {
              const retrySeconds = Math.max(60, Number(response.headers.get('Retry-After') || responseData.retryAfterSeconds || 60));
              exportState.nextStatusAt = Date.now() + retrySeconds * 1000;
              persistExportState();
              setExportStatus(responseData.message || 'El informe sigue generándose. Podrás volver a consultar el estado dentro de ' + retrySeconds + ' segundos.');
              return;
            }
            if (response.status === 409 || response.status === 404) {
              exportState.reportId = null;
              exportState.nextStatusAt = 0;
              persistExportState();
            }
            setExportStatus(exportErrorMessage(responseData, response));
          } catch (error) {
            setExportStatus(error?.message || 'No se pudo descargar el informe. El identificador se conserva para volver a intentarlo.');
          } finally {
            exportBusy = false;
            startExportCooldownTicker();
          }
        });

        updateExportControls();
      }

      loadTickerTapeConfig();
      loadAssetExtrasFromStorage();
      loadVigilanceStateFromStorage();
      loadManualDividendEvents();
      refreshVigilancePanel();
      runDividendReinvestSimulation();
      fetchServerSnapshots(activeEvolutionPeriod);
      renderDynamicTickerTape();
      updateApiKeyStatusUI();
      await refreshServerIntegrationStatus();
      updateMadridClock();
      setInterval(updateMadridClock, 1000);

      renderQuickAssetsBar();
      initGlobe3D();

      const synced = Boolean(t212AccountState) || await syncTrading212Account(false);
      if (!synced) {
        selectActiveAsset('OANDA:XAUUSD', 'Oro XAU/USD');
      } else if (quickAssetsList.length > 0) {
        const first = quickAssetsList[0];
        selectActiveAsset(first.symbol, first.fullTitle || first.label, first);
      }

      let quoteIntervalId = null;
      let t212IntervalId = null;

      function startPollingIntervals() {
        if (!quoteIntervalId) {
          quoteIntervalId = setInterval(() => {
            if (!document.hidden) refreshLiveQuoteForActiveAsset(false);
          }, 12000);
        }
        // En Preview se desactiva el polling automático de Trading 212 cada 60 s
        // para no competir por los rate-limits de la cuenta Live; el refresco
        // queda bajo demanda mediante el botón manual "Actualizar".
        if (isPreviewDeployment()) {
          if (t212IntervalId) {
            clearInterval(t212IntervalId);
            t212IntervalId = null;
          }
          return;
        }
        if (!t212IntervalId) {
          t212IntervalId = setInterval(() => {
            if (!document.hidden && (serverIntegrationStatus.trading212?.configured || t212AccountState)) {
              syncTrading212Account(false);
            }
          }, 60000);
        }
      }

      function stopPollingIntervals() {
        if (quoteIntervalId) {
          clearInterval(quoteIntervalId);
          quoteIntervalId = null;
        }
        if (t212IntervalId) {
          clearInterval(t212IntervalId);
          t212IntervalId = null;
        }
      }

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          stopPollingIntervals();
        } else {
          refreshLiveQuoteForActiveAsset(false);
          if (!isPreviewDeployment() && (serverIntegrationStatus.trading212?.configured || t212AccountState)) {
            syncTrading212Account(false);
          }
          startPollingIntervals();
        }
      });

      if (!document.hidden) {
        startPollingIntervals();
      }

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      }
    });
