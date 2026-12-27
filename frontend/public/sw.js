/* 📦 PWA Service Worker — donatshop
 *
  * Ҳадаф: барнома насбшаванда (installable) + кор дар шабакаи заъиф.
 * Қоидаҳо:
 *   • /api/* + WS + ғайри-GET → ҲЕҶ cache (маълумот ҳамеша зинда);
 *   • navigation (саҳифа) → NETWORK-FIRST: ҳамеша HTML-и тоза (UpdateToast
 *     ва авто-навсозӣ кор мекунанд); танҳо офлайн → cache-и охирин;
 *   • /assets/* (hash-дор) + /face-models/* + /icon-*.png → CACHE-FIRST
 *     (номҳо беназир → бехатар, офлайн низ кор мекунад);
 *   • ҳамаи дигар GET → network, офлайн → cache.
 * ⚠️ cache-и HTML ҳамеша ПАС аз кӯшиши network навишта мешавад →
 *    ҳеҷ гоҳ версияи куҳна ҳангоми пайвастагӣ намерасад.
 */
const CACHE = "donatshop-v46"; // v46: waiting-worker flow + bounded navigation
const NAVIGATION_TIMEOUT_MS = 8000;
// v31 (03.12.2026): BonusCard redesign + game toggle. v1–v19 пок мешаванд
// (activate: ҳамаи калидҳои ғайри CACHE).
const STATIC = [
  /^\/assets\//,
  /^\/face-models\//,
  /^\/splash\//,
  /^\/icons\//,
  // 🖼️ Thumbnail-ҳои бозиҳо — номҳо беназир + сервер `immutable, 1 сол`
  //    медиҳад → CACHE-FIRST = бозгашт ба саҳифа БЕҲЕҶ боркунӣ.
  /^\/thumbs\//,
  /^\/donatshop-D-logo\.png$/,
  /^\/icon-.*\.png$/,
];

self.addEventListener("install", () => {
  // Нав worker қасдан waiting мемонад. UpdateToast танҳо баъди пахши
  // «Ҳозир нав кунед» SKIP_WAITING мефиристад.
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // network only

  if (req.mode === "navigate") {
    // ⚡ NETWORK-FIRST: онлайн ҳамеша HTML-и тоза (навсозии UI фаврӣ),
    //    офлайн → нусхаи охирин аз cache. (Пештар stale-while-revalidate
    //    буд → баъзан HTML-и кӯҳна ва bundle-и кӯҳна нишон медод.)
    e.respondWith(
      (async () => {
        try {
          // A hung connection must not keep the first paint in a permanent
          // loading state. Prefer the fresh network response, but fall back
          // to the last known shell after a bounded timeout.
          const timeout = new Promise((_, reject) => {
            setTimeout(() => reject(new Error("navigation timeout")), NAVIGATION_TIMEOUT_MS);
          });
          const res = await Promise.race([fetch(req), timeout]);
          if (res.ok) {
            const c = await caches.open(CACHE);
            await c.put("/", res.clone()).catch(() => {});
          }
          return res;
        } catch {
          const c = await caches.open(CACHE);
          return (
            (await c.match("/")) || (await c.match(req)) || Response.error()
          );
        }
      })(),
    );
    return;
  }

  if (STATIC.some((re) => re.test(url.pathname))) {
    e.respondWith(
      (async () => {
        const c = await caches.open(CACHE);
        const hit = await c.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          // ҳамон қоида (20.11.2026): навишт то охир — бе waitUntil (iOS!)
          if (res.ok) {
            const c = await caches.open(CACHE);
            await c.put(req, res.clone()).catch(() => {});
          }
          return res;
        } catch {
          return Response.error();
        }
      })(),
    );
    return;
  }

  e.respondWith(
    fetch(req).catch(() =>
      caches.match(req).then((r) => r || Response.error()),
    ),
  );
});
