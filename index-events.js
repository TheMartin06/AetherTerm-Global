/* Centralized event bindings for the static application shell.
 * The action registry is generated from the former static HTML handlers.
 * No eval/Function constructor is used.
 */
(function () {
  "use strict";

  const actions = {
  "1": {
    type: "click",
    run: (event) => { syncTickerWithPortfolio() }
  },
  "2": {
    type: "click",
    run: (event) => { openTickerManagerModal() }
  },
  "3": {
    type: "click",
    run: (event) => { syncTrading212Account(true) }
  },
  "4": {
    type: "submit",
    run: (event) => { handleUniversalSearch(event) }
  },
  "5": {
    type: "click",
    run: (event) => { openT212Modal() }
  },
  "6": {
    type: "click",
    run: (event) => { openApiKeyModal() }
  },
  "7": {
    type: "click",
    run: (event) => {
      event?.preventDefault?.();
      fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json" }
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error("logout_failed");
          if (typeof clearSensitiveFinancialLocalStorage === "function") {
            clearSensitiveFinancialLocalStorage();
          } else {
            try {
              localStorage.removeItem("aetherterm_t212_history_progress_v1");
              localStorage.removeItem("aetherterm_daily_snapshots_v1");
            } catch {}
          }
          const target = typeof data.logoutUrl === "string" ? data.logoutUrl : "/logged-out.html";
          const parsed = new URL(target, window.location.origin);
          if (parsed.protocol === "https:" || parsed.origin === window.location.origin) {
            window.location.href = parsed.toString();
          } else {
            window.location.href = "/logged-out.html";
          }
        })
        .catch(() => {
          if (typeof showToast === "function") {
            showToast("No se pudo cerrar la sesión de forma segura. Inténtalo de nuevo.", "error");
          }
        });
    }
  },
  "8": {
    type: "click",
    run: (event) => { openChangelogModal() }
  },
  "9": {
    type: "click",
    run: (event) => { setQuickAssetsTab('ALL') }
  },
  "10": {
    type: "click",
    run: (event) => { setQuickAssetsTab('FAV') }
  },
  "11": {
    type: "click",
    run: (event) => { setQuickAssetsTab('T212') }
  },
  "12": {
    type: "click",
    run: (event) => { setQuickAssetsTab('CFD') }
  },
  "13": {
    type: "input",
    run: (event) => { renderQuickAssetsBar() }
  },
  "14": {
    type: "click",
    run: (event) => { toggleQuickBarExpand() }
  },
  "15": {
    type: "click",
    run: (event) => { setMobileTab('CHART') }
  },
  "16": {
    type: "click",
    run: (event) => { setMobileTab('NEWS') }
  },
  "17": {
    type: "click",
    run: (event) => { setMobileTab('GLOBE') }
  },
  "18": {
    type: "click",
    run: (event) => { setMobileTab('PORTFOLIO') }
  },
  "19": {
    type: "click",
    run: (event) => { toggleGlobeAutoRotate() }
  },
  "20": {
    type: "click",
    run: (event) => { resetGlobeView() }
  },
  "21": {
    type: "click",
    run: (event) => { loadFocusedAssetChart() }
  },
  "22": {
    type: "click",
    run: (event) => { openExchangeFixModal() }
  },
  "23": {
    type: "click",
    run: (event) => { toggleChartRendererMode() }
  },
  "24": {
    type: "click",
    run: (event) => { changeTimeframe('5') }
  },
  "25": {
    type: "click",
    run: (event) => { changeTimeframe('15') }
  },
  "26": {
    type: "click",
    run: (event) => { changeTimeframe('60') }
  },
  "27": {
    type: "click",
    run: (event) => { changeTimeframe('D') }
  },
  "28": {
    type: "click",
    run: (event) => { changeTimeframe('1M') }
  },
  "29": {
    type: "click",
    run: (event) => { changeTimeframe('6M') }
  },
  "30": {
    type: "click",
    run: (event) => { changeTimeframe('YTD') }
  },
  "31": {
    type: "click",
    run: (event) => { changeTimeframe('1Y') }
  },
  "32": {
    type: "click",
    run: (event) => { changeTimeframe('5Y') }
  },
  "33": {
    type: "click",
    run: (event) => { toggleFavoriteActiveAsset() }
  },
  "34": {
    type: "click",
    run: (event) => { addActiveAssetToTickerTape() }
  },
  "35": {
    type: "click",
    run: (event) => { toggleDossierDetails() }
  },
  "36": {
    type: "click",
    run: (event) => { setDossierTab('POS') }
  },
  "37": {
    type: "click",
    run: (event) => { setDossierTab('NOTES') }
  },
  "38": {
    type: "click",
    run: (event) => { setDossierTab('CAT') }
  },
  "39": {
    type: "click",
    run: (event) => { document.getElementById('t212-sl').focus() }
  },
  "40": {
    type: "click",
    run: (event) => { saveActiveAssetNote() }
  },
  "41": {
    type: "click",
    run: (event) => { if (typeof window.focusRadarOnAsset === 'function') window.focusRadarOnAsset(appState.activeNewsQuery, false) }
  },
  "42": {
    type: "click",
    run: (event) => { setAccountMode('INVEST') }
  },
  "43": {
    type: "click",
    run: (event) => { setAccountMode('CFD') }
  },
  "44": {
    type: "change",
    run: (event) => { applyAutoStopLossFromEntry(true) }
  },
  "45": {
    type: "click",
    run: (event) => { refreshLiveQuoteForActiveAsset(true) }
  },
  "46": {
    type: "change",
    run: (event) => { handleCapitalSourceChange() }
  },
  "47": {
    type: "input",
    run: (event) => { handleManualCapitalInput() }
  },
  "48": {
    type: "click",
    run: (event) => { userEditedEntry = false; refreshLiveQuoteForActiveAsset(true) }
  },
  "49": {
    type: "input",
    run: (event) => { userEditedEntry = true; if (!userEditedSL) applyAutoStopLossFromEntry(false); calculateT212Risk(); }
  },
  "50": {
    type: "input",
    run: (event) => { userEditedSL = true; calculateT212Risk(); }
  },
  "51": {
    type: "input",
    run: (event) => { fxRateInvalid = false; updateFxWarningBanner(); calculateT212Risk() }
  },
  "52": {
    type: "change",
    run: (event) => { rerenderPortfolioFromState() }
  },
  "53": {
    type: "click",
    run: (event) => { setPerformanceTab('SUMMARY') }
  },
  "54": {
    type: "click",
    run: (event) => { setPerformanceTab('DIVIDENDS') }
  },
  "55": {
    type: "click",
    run: (event) => { setPerformanceTab('ALLOCATION') }
  },
  "56": {
    type: "click",
    run: (event) => { setPerformanceTab('ORDERS') }
  },
  "57": {
    type: "change",
    run: (event) => { renderDividendsAdvancedModule() }
  },
  "58": {
    type: "click",
    run: (event) => { toggleDividendManualForm() }
  },
  "59": {
    type: "submit",
    run: (event) => { handleAddManualDividendEvent(event) }
  },
  "60": {
    type: "click",
    run: (event) => { prefillDividendCalculatorFromPortfolio() }
  },
  "61": {
    type: "input",
    run: (event) => { runDividendReinvestSimulation() }
  },
  "62": {
    type: "change",
    run: (event) => { runDividendReinvestSimulation() }
  },
  "63": {
    type: "input",
    run: (event) => { renderOrdersDiaryPane() }
  },
  "64": {
    type: "change",
    run: (event) => { renderOrdersDiaryPane() }
  },
  "65": {
    type: "click",
    run: (event) => { captureDailyPortfolioSnapshot(true) }
  },
  "66": {
    type: "click",
    run: (event) => { requestBrowserNotificationsPermission() }
  },
  "67": {
    type: "click",
    run: (event) => { setEvolutionPeriod('1D') }
  },
  "68": {
    type: "click",
    run: (event) => { setEvolutionPeriod('1W') }
  },
  "69": {
    type: "click",
    run: (event) => { setEvolutionPeriod('1M') }
  },
  "70": {
    type: "click",
    run: (event) => { setEvolutionPeriod('3M') }
  },
  "71": {
    type: "click",
    run: (event) => { setEvolutionPeriod('6M') }
  },
  "72": {
    type: "click",
    run: (event) => { setEvolutionPeriod('1Y') }
  },
  "74": {
    type: "click",
    run: (event) => { exportBackupJson() }
  },
  "75": {
    type: "change",
    run: (event) => { handleImportBackupJson(event) }
  },
  "76": {
    type: "click",
    run: (event) => { exportPositionsCsv() }
  },
  "77": {
    type: "click",
    run: (event) => { exportDividendsCsv() }
  },
  "78": {
    type: "click",
    run: (event) => { exportOrdersCsv() }
  },
  "79": {
    type: "click",
    run: (event) => { closeModal('ticker-manager-modal') }
  },
  "80": {
    type: "submit",
    run: (event) => { handleAddTickerItem(event) }
  },
  "81": {
    type: "click",
    run: (event) => { resetDefaultTickerItems() }
  },
  "82": {
    type: "click",
    run: (event) => { closeModal('exchange-fix-modal') }
  },
  "83": {
    type: "click",
    run: (event) => { setPrefixOnFix('NYSE:') }
  },
  "84": {
    type: "click",
    run: (event) => { setPrefixOnFix('NASDAQ:') }
  },
  "85": {
    type: "click",
    run: (event) => { setPrefixOnFix('BME:') }
  },
  "86": {
    type: "click",
    run: (event) => { setPrefixOnFix('LSE:') }
  },
  "87": {
    type: "click",
    run: (event) => { setPrefixOnFix('SIX:') }
  },
  "88": {
    type: "click",
    run: (event) => { setPrefixOnFix('XETR:') }
  },
  "89": {
    type: "click",
    run: (event) => { setPrefixOnFix('TVC:') }
  },
  "90": {
    type: "click",
    run: (event) => { applyExchangeFix() }
  },
  "91": {
    type: "click",
    run: (event) => { closeModal('t212-modal') }
  },
  "92": {
    type: "click",
    run: (event) => { saveAndSyncTrading212() }
  },
  "93": {
    type: "click",
    run: (event) => { closeModal('changelog-modal') }
  },
  "94": {
    type: "click",
    run: (event) => { closeModal('apikey-modal') }
  },
  "95": {
    type: "click",
    run: (event) => { loadPortfolioIntelligence(true) }
  },
  "96": {
    type: "click",
    run: (event) => { setMobileTab('ANALYSIS') }
  },
  "97": {
    type: "click",
    run: (event) => { loadPositionSnapshotHistory('') }
  },
  "98": {
    type: "change",
    run: (event) => { loadPositionSnapshotHistory(event.target.value) }
  },
  "99": {
    type: "click",
    run: (event) => { loadOlderPositionSnapshotHistory() }
  },
  "100": {
    type: "click",
    run: (event) => { loadPositionSnapshotComparison() }
  },
  "101": {
    type: "click",
    run: (event) => { exportSelectedPositionSnapshotCsv() }
  },
  "102": {
    type: "click",
    run: (event) => { exportPositionSnapshotComparisonCsv() }
  },
  "103": {
    type: "click",
    run: () => { if (typeof setGlobeSkin === "function") setGlobeSkin("realistic"); }
  },
  "104": {
    type: "click",
    run: () => { if (typeof setGlobeSkin === "function") setGlobeSkin("economic"); }
  },
  "105": {
    type: "click",
    run: () => { if (typeof toggleGlobeFallback2D === "function") toggleGlobeFallback2D(); }
  },
  "106": {
    type: "click",
    run: () => { if (typeof zoomGlobeBy === "function") zoomGlobeBy(-0.55); }
  },
  "107": {
    type: "click",
    run: () => { if (typeof zoomGlobeBy === "function") zoomGlobeBy(0.55); }
  },
  "108": {
    type: "click",
    run: () => { if (typeof toggleGlobeLayer === "function") toggleGlobeLayer("news"); }
  },
  "109": {
    type: "click",
    run: () => { if (typeof toggleGlobeLayer === "function") toggleGlobeLayer("exchanges"); }
  },
  "110": {
    type: "click",
    run: () => { if (typeof toggleGlobeLayer === "function") toggleGlobeLayer("flows"); }
  },
  "111": {
    type: "click",
    run: () => { if (typeof toggleGlobeLayer === "function") toggleGlobeLayer("geopolitics"); }
  },
  "112": {
    type: "click",
    run: () => { if (typeof toggleUiTheme === "function") toggleUiTheme(); }
  },
  "113": {
    type: "click",
    run: () => { if (typeof openUiPrefsModal === "function") openUiPrefsModal(); }
  },
  "114": {
    type: "click",
    run: () => { if (typeof closeUiPrefsModal === "function") closeUiPrefsModal(); }
  },
  "115": {
    type: "click",
    run: () => { if (typeof setUiFontScale === "function") setUiFontScale("sm"); }
  },
  "116": {
    type: "click",
    run: () => { if (typeof setUiFontScale === "function") setUiFontScale("md"); }
  },
  "117": {
    type: "click",
    run: () => { if (typeof setUiFontScale === "function") setUiFontScale("lg"); }
  },
  "118": {
    type: "click",
    run: () => { if (typeof toggleUiContrast === "function") toggleUiContrast(); }
  },
  "119": {
    type: "click",
    run: () => { if (typeof toggleUiMotion === "function") toggleUiMotion(); }
  },
  "120": {
    type: "change",
    run: () => { if (typeof updateCfdMarginEstimate === "function") updateCfdMarginEstimate(); }
  },
  "122": {
    type: "click",
    run: () => { if (typeof openSnapshotPreviewModal === "function") openSnapshotPreviewModal(); }
  },
  "123": {
    type: "click",
    run: () => { if (typeof closeSnapshotPreviewModal === "function") closeSnapshotPreviewModal(); }
  },
  "124": {
    type: "click",
    run: () => { if (typeof toggleSidebarCollapse === "function") toggleSidebarCollapse(); }
  },
  "125": {
    type: "click",
    run: () => { if (typeof openCmdkModal === "function") openCmdkModal(); }
  },
  "126": {
    type: "click",
    run: () => { if (typeof closeCmdkModal === "function") closeCmdkModal(); }
  },
  "127": {
    type: "click",
    run: () => { if (typeof openMobileMoreSheet === "function") openMobileMoreSheet(); }
  },
  "128": {
    type: "click",
    run: () => { if (typeof closeMobileMoreSheet === "function") closeMobileMoreSheet(); }
  }
  };

  const actionTypes = ["click", "submit", "input", "change"];

  for (const type of actionTypes) {
    document.addEventListener(type, (event) => {
      const path = typeof event.composedPath === "function"
        ? event.composedPath()
        : [event.target];

      for (const node of path) {
        if (!(node instanceof Element)) continue;
        const id = node.getAttribute("data-csp-action");
        if (!id) continue;

        const action = actions[id];
        if (!action || action.type !== type) continue;
        action.run(event);
      }
    });
  }
})();
