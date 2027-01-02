/* AetherTerm GLOBAL v1.16 — Phase 4 Navigation Shell (Collapsible Sidebar, Mobile Bottom Nav & Ctrl+K Palette)
 * Strictly additive: preserves ALL existing IDs, section anchors, financial logic and CSP rules.
 * Zero inline handlers, zero network requests, zero fictitious assets.
 */
(function () {
  "use strict";

  const NAV_SECTIONS = [
    { id: "pane-center-col", label: "Mercado", code: "01", tab: "CHART" },
    { id: "pane-globe-col", label: "Mapa 3D", code: "02", tab: "GLOBE" },
    { id: "pane-news-col", label: "Noticias", code: "03", tab: "NEWS" },
    { id: "portfolio-intelligence-section", label: "Inteligencia", code: "04", tab: "ANALYSIS" },
    { id: "portfolio-section", label: "Posiciones", code: "05", tab: "PORTFOLIO" },
    { id: "performance-section", label: "Rendimiento", code: "06", tab: "PORTFOLIO" },
    { id: "vigilance-section", label: "Vigilancia", code: "07", tab: "PORTFOLIO" },
    { id: "closing-section", label: "Herramientas", code: "08", tab: "PORTFOLIO" }
  ];

  function jumpToSection(sectionId, mobileTab) {
    if (window.AetherWorkspace && window.AetherWorkspace.getShellMode?.() === "workspace") {
      const wsMap = {
        "pane-center-col": "overview",
        "portfolio-section": "portfolio",
        "portfolio-intelligence-section": "analytics",
        "performance-section": "dividends",
        "pane-globe-col": "markets",
        "closing-section": "tools",
        "vigilance-section": "history",
        "pane-news-col": "settings"
      };
      if (wsMap[sectionId]) {
        window.AetherWorkspace.navigate(wsMap[sectionId]);
        return;
      }
    }
    if (mobileTab && typeof window.setMobileTab === "function" && window.innerWidth < 1024) {
      try { window.setMobileTab(mobileTab); } catch {}
    }
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduced" ? "auto" : "smooth", block: "start" });
    }
  }

  function toggleSidebarCollapse() {
    if (!window.AetherUiPrefs) return;
    const cur = window.AetherUiPrefs.getPrefs();
    window.AetherUiPrefs.setUiPref({ sidebarCollapsed: !cur.sidebarCollapsed });
    syncSidebarToggleLabel();
  }

  function syncSidebarToggleLabel() {
    const lbl = document.getElementById("v116-sidebar-collapse-label");
    const btn = document.getElementById("v116-sidebar-collapse-btn");
    const collapsed = document.body.classList.contains("sidebar-collapsed");
    if (lbl) lbl.textContent = collapsed ? "Expandir" : "Contraer menú";
    if (btn) btn.setAttribute("aria-expanded", String(!collapsed));
  }

  function openMobileMoreSheet() {
    const sheet = document.getElementById("v116-more-sheet");
    if (!sheet) return;
    sheet.classList.remove("hidden");
    sheet.classList.add("flex");
  }

  function closeMobileMoreSheet() {
    const sheet = document.getElementById("v116-more-sheet");
    if (!sheet) return;
    sheet.classList.add("hidden");
    sheet.classList.remove("flex");
  }

  function getRealCommandItems(query) {
    const q = String(query || "").trim().toLowerCase();
    const items = [];

    // 1. Real sections (matches active shell mode labels 1:1!)
    if (window.AetherWorkspace && window.AetherWorkspace.getShellMode?.() === "workspace" && Array.isArray(window.AetherWorkspace.VIEWS)) {
      for (const v of window.AetherWorkspace.VIEWS) {
        items.push({
          group: "Sección",
          title: `${v.code} · ${v.label}`,
          badge: "IR",
          run: () => window.AetherWorkspace.navigate(v.id)
        });
      }
    } else {
      for (const s of NAV_SECTIONS) {
        items.push({
          group: "Sección",
          title: `${s.code} · ${s.label}`,
          badge: "IR",
          run: () => jumpToSection(s.id, s.tab)
        });
      }
    }

    // 1b. Recently visited assets from shared AetherContext (session-only, generic for any asset)
    const recents = window.AetherContext?.getRecentAssets?.() || [];
    for (const tk of recents) {
      items.push({
        group: "Reciente",
        title: `${tk} · Abrir ficha`,
        badge: "REC",
        run: () => {
          if (window.AetherWorkspace?.openAsset) {
            window.AetherWorkspace.openAsset(tk, "summary");
          }
        }
      });
    }

    // 2. Real quick assets already loaded in the app (never fictitious prototype assets)
    if (typeof quickAssetsList !== "undefined" && Array.isArray(quickAssetsList)) {
      quickAssetsList.forEach((asset, idx) => {
        if (!asset || !asset.label) return;
        items.push({
          group: "Activo",
          title: `${asset.short ? asset.short + " · " : ""}${asset.label}`,
          badge: asset.source === "T212" ? "T212" : "REF",
          run: () => {
            if (window.AetherWorkspace?.openAsset && asset.source === "T212") {
              window.AetherWorkspace.openAsset(asset.short || asset.label, "chart");
              return;
            }
            if (typeof selectQuickAssetByIndex === "function") selectQuickAssetByIndex(idx);
            jumpToSection("pane-center-col", "CHART");
          }
        });
      });
    }

    // 3. Real UI & Globe actions
    items.push(
      { group: "Acción", title: "Alternar tema Oscuro / Claro", badge: "UI", run: () => window.toggleUiTheme?.() },
      { group: "Acción", title: "Abrir Preferencias y Estado Técnico", badge: "UI", run: () => window.openUiPrefsModal?.() },
      { group: "Acción", title: "Globo 3D: modo Terrestre", badge: "3D", run: () => { window.setGlobeSkin?.("realistic"); jumpToSection("pane-globe-col", "GLOBE"); } },
      { group: "Acción", title: "Globo 3D: modo Económico", badge: "3D", run: () => { window.setGlobeSkin?.("economic"); jumpToSection("pane-globe-col", "GLOBE"); } },
      { group: "Acción", title: "Globo 3D: alternar Vista 2D accesible", badge: "2D", run: () => { window.toggleGlobeFallback2D?.(); jumpToSection("pane-globe-col", "GLOBE"); } },
      { group: "Acción", title: "Ver último snapshot (solo lectura)", badge: "DATA", run: () => window.openSnapshotPreviewModal?.() },
      { group: "Acción", title: "Abrir Trading 212 (credenciales / estado)", badge: "T212", run: () => typeof openT212Modal === "function" && openT212Modal() },
      { group: "Acción", title: "Abrir Gemini IA (estado servidor)", badge: "IA", run: () => typeof openApiKeyModal === "function" && openApiKeyModal() }
    );

    if (!q) return items.slice(0, 18);
    return items.filter((it) => it.title.toLowerCase().includes(q) || it.group.toLowerCase().includes(q) || it.badge.toLowerCase().includes(q)).slice(0, 18);
  }

  function renderCmdkResults(query) {
    const list = document.getElementById("cmdk-results");
    if (!list) return;
    const items = getRealCommandItems(query);
    if (!items.length) {
      list.innerHTML = `<div class="cmdk-empty">Sin coincidencias para «${escapeHtmlLocal(query)}».</div>`;
      return;
    }
    list.innerHTML = "";
    items.forEach((it) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmdk-row";
      const left = document.createElement("span");
      left.className = "cmdk-row-title";
      left.textContent = it.title;
      const right = document.createElement("span");
      right.className = "cmdk-row-badge";
      right.textContent = it.badge;
      btn.appendChild(left);
      btn.appendChild(right);
      btn.addEventListener("click", () => {
        closeCmdkModal();
        it.run();
      });
      list.appendChild(btn);
    });
  }

  function escapeHtmlLocal(s) {
    return String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }

  function openCmdkModal() {
    const modal = document.getElementById("cmdk-modal");
    const inp = document.getElementById("cmdk-input");
    if (!modal || !inp) return;
    closeMobileMoreSheet();
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    inp.value = "";
    renderCmdkResults("");
    setTimeout(() => inp.focus(), 20);
  }

  function closeCmdkModal() {
    const modal = document.getElementById("cmdk-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  function initScrollSpy() {
    if (typeof IntersectionObserver === "undefined") return;
    const links = document.querySelectorAll("#v116-sidebar [data-side-target]");
    if (!links.length) return;
    const obs = new IntersectionObserver((entries) => {
      if (window.AetherWorkspace && window.AetherWorkspace.getShellMode?.() === "workspace") return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = entry.target.id;
        links.forEach((lnk) => lnk.classList.toggle("active", lnk.getAttribute("data-side-target") === id));
      }
    }, { rootMargin: "-25% 0px -65% 0px", threshold: 0.01 });

    NAV_SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    });
  }

  function bindNavEvents() {
    document.querySelectorAll("[data-side-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-side-target");
        const tab = btn.getAttribute("data-side-tab");
        closeMobileMoreSheet();
        if (targetId) jumpToSection(targetId, tab);
      });
    });

    const cmdkInp = document.getElementById("cmdk-input");
    if (cmdkInp) {
      cmdkInp.addEventListener("input", (e) => renderCmdkResults(e.target.value));
    }

    const cmdkBackdrop = document.getElementById("cmdk-modal");
    if (cmdkBackdrop) {
      cmdkBackdrop.addEventListener("click", (e) => { if (e.target === cmdkBackdrop) closeCmdkModal(); });
    }
    const moreBackdrop = document.getElementById("v116-more-sheet");
    if (moreBackdrop) {
      moreBackdrop.addEventListener("click", (e) => { if (e.target === moreBackdrop) closeMobileMoreSheet(); });
    }

    // Intercept Ctrl+K / Cmd+K cleanly (capture phase so it opens the Command Palette instead of just focusing header)
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopPropagation();
        const modal = document.getElementById("cmdk-modal");
        if (modal && !modal.classList.contains("hidden")) closeCmdkModal();
        else openCmdkModal();
      } else if (e.key === "Escape") {
        closeCmdkModal();
        closeMobileMoreSheet();
        window.closeUiPrefsModal?.();
        window.closeSnapshotPreviewModal?.();
      }
    }, true);

    syncSidebarToggleLabel();
    initScrollSpy();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindNavEvents);
  } else {
    bindNavEvents();
  }

  window.AetherNavV116 = {
    NAV_SECTIONS,
    jumpToSection,
    toggleSidebarCollapse,
    openMobileMoreSheet,
    closeMobileMoreSheet,
    openCmdkModal,
    closeCmdkModal,
    getRealCommandItems
  };

  window.toggleSidebarCollapse = toggleSidebarCollapse;
  window.openMobileMoreSheet = openMobileMoreSheet;
  window.closeMobileMoreSheet = closeMobileMoreSheet;
  window.openCmdkModal = openCmdkModal;
  window.closeCmdkModal = closeCmdkModal;
})();
