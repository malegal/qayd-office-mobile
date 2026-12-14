/*
 * Service Worker — قشرة تطبيق «قيد».
 */
const CACHE = "qayd-shell-v4";
const INDEX_URL = new URL("index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(INDEX_URL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res && res.status === 200) return res;
        } catch {
          // تجاهل الأخطاء وانتقل إلى القشرة المخزّنة.
        }
        const cache = await caches.open(CACHE);
        const cached = await cache.match(INDEX_URL);
        if (cached) return cached;
        return fetch(INDEX_URL);
      })(),
    );
  }
});
