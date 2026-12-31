/* 属灵恩赐测试 · 离线缓存 */
/* CacheStorage 按 origin 共享：activate 只清理带本前缀的键，
   否则会把同站其它工具（bible / heart-talk / premarital）的缓存一起删掉。 */
const CACHE_PREFIX = "spiritual-gifts-";
/* 由 scripts/bump_sw_cache.py 按 ASSETS 内容算出，勿手改。 */
const CACHE = "spiritual-gifts-8a5a79c2";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./vendor/tailwind.js",
  "./vendor/vue.global.prod.js",
  "./vendor/chart.umd.min.js",
  "./vendor/fonts/geist-sans-latin-400-normal.woff2",
  "./vendor/fonts/geist-sans-latin-600-normal.woff2",
  "./vendor/fonts/geist-sans-latin-700-normal.woff2",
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
