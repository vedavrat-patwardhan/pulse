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
 * Web Push: `push` shows a notification (one tag per kind, so newer ones replace older ones) and
 * `notificationclick` focuses an open PULSE window or opens the target page.
 * Updates wait until the page posts { type: "SKIP_WAITING" } so a workout is never interrupted.
 */
const CACHE_VERSION = "v3";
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
  } else if (url.pathname.startsWith("/gym/assets/") || url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
  }
});

function safeUrl(value) {
  // Same-origin paths only.
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/today";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title ? data.title : "PULSE";
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: typeof data.tag === "string" && data.tag ? data.tag : "pulse-reminder",
    data: { url: safeUrl(data.url) },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        if ("navigate" in client) {
          try {
            await client.navigate(target);
          } catch {
            // Fall through: focusing is enough.
          }
        }
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
