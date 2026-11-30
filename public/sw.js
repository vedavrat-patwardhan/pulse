/* PULSE service worker (hand-written, no plugin).
 *
 * Strategy
 *  - Navigations: network-first; on failure serve the last cached copy of that page, then /offline.
 *  - /_next/static/** and /icons/**: cache-first (content-hashed / immutable).
 *  - Never cached: non-GET, cross-origin, /api/**, /auth/**, Cache-Control: no-store,
 *    non-200 or opaque responses.
 *
 * Deliberate choice: authenticated HTML is only kept as the network-first fallback copy of the
 * last visit. It is NOT an offline data store. Real offline data (reads + the write queue) comes
 * from IndexedDB (Dexie) in Phase 7. Bump CACHE_VERSION to invalidate everything.
 * Updates wait until the page posts { type: "SKIP_WAITING" } so a workout is never interrupted.
 */
const CACHE_VERSION = "v1";
const STATIC_CACHE = `pulse-static-${CACHE_VERSION}`;
const PAGE_CACHE = `pulse-pages-${CACHE_VERSION}`;
const PRECACHE = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // Per-URL so one failing asset does not abort the whole install.
      Promise.all(
        PRECACHE.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => undefined),
        ),
      ),
    ),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [STATIC_CACHE, PAGE_CACHE];
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("pulse-") && !keep.includes(k)).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

function isCacheable(response) {
  if (!response || response.status !== 200 || response.type !== "basic") return false;
  const cc = response.headers.get("Cache-Control") || "";
  return !/no-store/i.test(cc);
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (isCacheable(response)) await cache.put(request, response.clone());
  return response;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) await cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    const offline = await caches.match("/offline");
    return offline || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  } else if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
  }
});
