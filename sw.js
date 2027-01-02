const CACHE_NAME = "aetherterm-v1.15.1-v116p10";
const ASSETS_TO_CACHE = [
  "./tailwind.css",
  "./news-context-service.js",
  "./styles.css",
  "./theme-tokens.css",
  "./v116-workspace.css",
  "./theme-init-browser.js",
  "./navigation-v116-browser.js",
  "./v116-workspace-browser.js",
  "./t212-export-browser.js?v=1.15.1",
  "./globe-dual-mode-browser.js?v=1.15.1-globe1",
  "./app.js?v=1.15.1",
  "./performance-summary.js",
  "./xirr.js",
  "./lib/performance-ledger.js",
  "./lib/modified-dietz.js",
  "./lib/performance-attribution.js",
  "./lib/transaction-audit.js",
  "./dashboard-data-status-browser.js",
  "./lib/dashboard-data-status.js",
  "./market-hours-browser.js",
  "./lib/market-hours.js",
  "./dividend-history-browser.js",
  "./lib/dividend-history.js",
  "./allocation-donut-browser.js",
  "./lib/allocation-donut.js",
  "./position-snapshot-trend-browser.js",
  "./lib/position-snapshot-trend.js",
  "./lib/position-snapshot-comparison.js",
  "./lib/portfolio-analytics.js",
  "./lib/backup-import.js",
  "./calc.js",
  "./news.js",
  "./index-events.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(ASSETS_TO_CACHE.map((u) => cache.add(u))))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function isCacheableStaticAsset(request, url) {
  // Nunca guardar documentos HTML: pueden estar protegidos por sesión.
  if (request.mode === "navigate" || request.destination === "document") return false;

  if (["script", "style", "image", "font"].includes(request.destination)) {
    return true;
  }

  // El manifiesto suele tener destination vacío en algunos navegadores.
  return url.pathname === "/manifest.json" || url.pathname.endsWith("/manifest.json");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Nunca cachear documentos, respuestas de API ni peticiones externas.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    !isCacheableStaticAsset(req, url)
  ) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
