const CACHE_NAME = "aetherterm-v1.8.0-beta.1b";

const ASSETS = [
  "/",
  "/index.html",
  "/news.js",
  "/calc.js",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png"
];

const CDN_HOSTS = new Set([
  "cdn.tailwindcss.com",
  "cdnjs.cloudflare.com",
  "cdn.jsdelivr.net"
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        ASSETS.map(async (assetUrl) => {
          try {
            const resp = await fetch(assetUrl, { cache: "no-store" });
            if (resp && resp.ok) {
              await cache.put(assetUrl, resp);
            }
          } catch (_) {
            // Ignorar recursos ausentes sin abortar la instalación del SW
          }
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

function isStaleWhileRevalidateTarget(url) {
  if (url.origin === self.location.origin) {
    return (
      url.pathname === "/" ||
      url.pathname === "/index.html" ||
      url.pathname === "/news.js" ||
      url.pathname === "/calc.js" ||
      url.pathname === "/manifest.json" ||
      url.pathname.startsWith("/icons/")
    );
  }
  return CDN_HOSTS.has(url.hostname);
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // Nunca cachear endpoints de API
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) {
    return;
  }

  if (isStaleWhileRevalidateTarget(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedResponse = await cache.match(event.request);
        const networkPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.ok || networkResponse.type === "opaque")) {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);

        return cachedResponse || networkPromise;
      })
    );
  }
});
