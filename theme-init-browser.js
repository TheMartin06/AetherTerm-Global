/* AetherTerm GLOBAL v1.16 — Phase 2 UI Preferences & Theme Initializer
 * Stores ONLY non-financial visual preferences (theme, fontScale, contrast, motion, sidebarCollapsed).
 * Zero financial data, zero API calls, zero inline handlers.
 */
(function () {
  "use strict";

  const PREFS_KEY = "aetherterm_ui_prefs_v1";
  const DEFAULTS = {
    theme: "dark",
    fontScale: "md",
    contrast: "normal",
    motion: "normal",
    sidebarCollapsed: false
  };

  function sanitizePrefs(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
      theme: src.theme === "light" ? "light" : "dark",
      fontScale: ["sm", "md", "lg"].includes(src.fontScale) ? src.fontScale : "md",
      contrast: src.contrast === "high" ? "high" : "normal",
      motion: src.motion === "reduced" ? "reduced" : "normal",
      sidebarCollapsed: Boolean(src.sidebarCollapsed)
    };
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      return raw ? sanitizePrefs(JSON.parse(raw)) : { ...DEFAULTS };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(sanitizePrefs(prefs)));
    } catch {}
  }

  let currentPrefs = loadPrefs();

  function applyPrefs() {
    const root = document.documentElement;
    root.dataset.theme = currentPrefs.theme;
    root.dataset.fontScale = currentPrefs.fontScale;
    root.dataset.contrast = currentPrefs.contrast;
    root.dataset.motion = currentPrefs.motion;
    root.classList.toggle("dark", currentPrefs.theme === "dark");

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", currentPrefs.theme === "light" ? "#f4f1ea" : "#121210");
    }

    // Update header theme toggle button if mounted
    const themeBtn = document.getElementById("btn-theme-toggle-label");
    if (themeBtn) {
      themeBtn.textContent = currentPrefs.theme === "dark" ? "Claro" : "Oscuro";
    }
    const themeBtnOuter = document.getElementById("btn-theme-toggle");
    if (themeBtnOuter) {
      themeBtnOuter.setAttribute("aria-pressed", String(currentPrefs.theme === "light"));
    }

    // Sync Preferences modal pills if present
    ["sm", "md", "lg"].forEach((sc) => {
      const el = document.getElementById("pref-scale-" + sc);
      if (el) {
        el.classList.toggle("active", currentPrefs.fontScale === sc);
        el.setAttribute("aria-pressed", String(currentPrefs.fontScale === sc));
      }
    });
    const contrastBtn = document.getElementById("pref-contrast-toggle");
    if (contrastBtn) {
      contrastBtn.classList.toggle("active", currentPrefs.contrast === "high");
      contrastBtn.setAttribute("aria-pressed", String(currentPrefs.contrast === "high"));
      contrastBtn.textContent = currentPrefs.contrast === "high" ? "Alto contraste: ON" : "Alto contraste: OFF";
    }
    const motionBtn = document.getElementById("pref-motion-toggle");
    if (motionBtn) {
      motionBtn.classList.toggle("active", currentPrefs.motion === "reduced");
      motionBtn.setAttribute("aria-pressed", String(currentPrefs.motion === "reduced"));
      motionBtn.textContent = currentPrefs.motion === "reduced" ? "Movimiento reducido: ON" : "Movimiento reducido: OFF";
    }

    // Sync collapsible sidebar if mounted (Phase 4)
    const shell = document.getElementById("v116-sidebar");
    if (shell) {
      shell.classList.toggle("collapsed", currentPrefs.sidebarCollapsed);
      document.body.classList.toggle("sidebar-collapsed", currentPrefs.sidebarCollapsed);
    }

    if (typeof window.syncGlobeTheme === "function") {
      try { window.syncGlobeTheme(currentPrefs.theme); } catch {}
    }
  }

  function setUiPref(patch) {
    currentPrefs = sanitizePrefs({ ...currentPrefs, ...(patch || {}) });
    savePrefs(currentPrefs);
    applyPrefs();
    return { ...currentPrefs };
  }

  function toggleUiTheme() {
    return setUiPref({ theme: currentPrefs.theme === "dark" ? "light" : "dark" });
  }

  function openUiPrefsModal() {
    const modal = document.getElementById("ui-prefs-modal");
    if (!modal) return;
    applyPrefs();
    if (typeof window.refreshUiTechStatus === "function") {
      try { window.refreshUiTechStatus(); } catch {}
    }
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  }

  function closeUiPrefsModal() {
    const modal = document.getElementById("ui-prefs-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  // Apply immediately in <head> to prevent theme flash
  applyPrefs();
  document.addEventListener("DOMContentLoaded", applyPrefs);

  window.AetherUiPrefs = {
    PREFS_KEY,
    getPrefs: () => ({ ...currentPrefs }),
    setUiPref,
    toggleUiTheme,
    openUiPrefsModal,
    closeUiPrefsModal,
    applyPrefs
  };

  window.toggleUiTheme = toggleUiTheme;
  window.setUiFontScale = (scale) => setUiPref({ fontScale: scale });
  window.toggleUiContrast = () => setUiPref({ contrast: currentPrefs.contrast === "high" ? "normal" : "high" });
  window.toggleUiMotion = () => setUiPref({ motion: currentPrefs.motion === "reduced" ? "normal" : "reduced" });
  window.openUiPrefsModal = openUiPrefsModal;
  window.closeUiPrefsModal = closeUiPrefsModal;
})();
