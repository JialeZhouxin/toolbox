/* 破冰游戏 · 离线缓存 */
/* CacheStorage 按 origin 共享：activate 只清理带本前缀的键，
   否则会把同站其它工具（bible / heart-talk / premarital）的缓存一起删掉。 */
const CACHE_PREFIX = "icebreaker-";
/* 由 scripts/bump_sw_cache.py 按 ASSETS 内容算出，勿手改。 */
const CACHE = "icebreaker-525340c6";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "../shared/theme.css",
  "../shared/deck.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./data/classic-games.js",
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
