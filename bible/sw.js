/* 圣经金句 · 灵修记录 —— 离线缓存 */
/* CacheStorage 按 origin 共享，activate 只清理带本前缀的键，
   否则会把同站其它工具（heart-talk / premarital）的缓存一起删掉。 */
const CACHE_PREFIX = "bible-";
const CACHE = "bible-9777c50d";
const ASSETS = [
  "./",
  "./index.html",
  "../shared/theme.css",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./src/styles.css",
  "./src/main.js",
  "./src/data/cards.js",
  "./src/data/book-names.js",
  "./src/data/bible-full.js",
  "./src/core/card-service.js",
  "./src/core/date-utils.js",
  "./src/core/history-store.js",
  "./src/core/history-filter.js",
  "./src/core/history-import.js",
  "./src/core/history-export.js",
  "./src/core/check-in.js",
  "./src/core/stats.js",
  "./src/core/storage-migration.js",
  "./src/core/daily-verse-service.js",
  "./src/core/verse-search-service.js",
  "./src/core/verse-text.js",
  "./src/core/reference-utils.js",
  "./src/core/verse-context-service.js",
  "./src/core/voice-service.js",
  "./src/core/html2canvas-loader.js",
  "./src/ui/render.js",
  "./src/ui/stats-render.js",
  "./src/ui/daily-verse-render.js",
  "./src/ui/verse-context-render.js",
  "./src/ui/verse-note-render.js",
  "./src/ui/voice-render.js",
  "./vendor/html2canvas.min.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request, { cacheName: CACHE, ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((res) => {
          if (!res || res.status !== 200 || res.type === "opaque") return res;
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          return res;
        })
        .catch(() => {
          // 只有导航请求才回退到 index.html（见 heart-talk/sw.js 同款说明）
          if (event.request.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        });
    })
  );
});
