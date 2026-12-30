/* Donatshop service worker: bounded cache, fresh HTML and safe updates. */
const CACHE = "donatshop-v49";
const NAVIGATION_TIMEOUT_MS = 8000;
const IMMUTABLE = [/^\/assets\//, /^\/face-models\//, /^\/splash\//, /^\/icons\//, /^\/thumbs\//, /^\/donatshop-D-logo\.png$/, /^\/icon-.*\.png$/];
const FRESH = new Set(["/", "/index.html", "/sw.js", "/version.json", "/manifest.json", "/manifest.webmanifest"]);
const KILL = new URL(self.location.href).searchParams.get("kill") === "1";

async function removeCachesAndUnregister() {
  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
  if (self.registration) await self.registration.unregister();
}

self.addEventListener("install", (event) => {
  if (KILL) event.waitUntil(removeCachesAndUnregister());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "DISABLE_SW") event.waitUntil?.(removeCachesAndUnregister());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    if (KILL) { await removeCachesAndUnregister(); return; }
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkWithTimeout(request) {
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("navigation timeout")), NAVIGATION_TIMEOUT_MS));
  return Promise.race([fetch(request), timeout]);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (FRESH.has(url.pathname)) {
    event.respondWith((async () => {
      try { return await fetch(request, { cache: "no-store" }); }
      catch { return (await caches.match(request)) || Response.error(); }
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await networkWithTimeout(request);
        if (response.ok) (await caches.open(CACHE)).put("/", response.clone()).catch(() => {});
        return response;
      } catch {
        return (await caches.match("/")) || (await caches.match(request)) || Response.error();
      }
    })());
    return;
  }

  if (IMMUTABLE.some((pattern) => pattern.test(url.pathname))) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch { return Response.error(); }
    })());
    return;
  }

  event.respondWith(fetch(request).catch(() => caches.match(request).then((hit) => hit || Response.error())));
});
