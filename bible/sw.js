/* 圣经金句 · 灵修记录 —— 离线缓存 */
/* CacheStorage 按 origin 共享，activate 只清理带本前缀的键，
   否则会把同站其它工具（heart-talk / premarital）的缓存一起删掉。 */
const CACHE_PREFIX = "bible-";
const CACHE = "bible-f06cb1a2";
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

function precache() {
  // 强制 cache: "reload" 绕过 max-age=600 的旧 HTTP 缓存，防止升级时旧资源混入新缓存。
  return caches.open(CACHE).then((cache) =>
    cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" })))
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

// 按本 SW 自身完整 ASSETS（含 "./"、全部 JS/CSS/字体/JSON）检查当前 CACHE，不只看 index.html
async function findMissingAssets() {
  const cache = await caches.open(CACHE);
  const missing = [];
  for (const asset of ASSETS) {
    const url = new URL(asset, self.location.href).href;
    const hit = await cache.match(url);
    if (!hit) missing.push(asset);
  }
  return missing;
}

// MessageChannel 定向应答：只回复本次请求携带的 port，不会被其它工具 SW 的广播干扰；
// 失败也在结果里显式回传 ok:false 与 missing/error，不吞异常。
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || (data.type !== "toolbox-cache-check" && data.type !== "toolbox-repair-cache")) return;
  const port = event.ports && event.ports[0];
  if (!port) return;

  event.waitUntil((async () => {
    const isRepair = data.type === "toolbox-repair-cache";
    let reply;
    try {
      if (isRepair) await precache();
      const missing = await findMissingAssets();
      reply = { type: "toolbox-cache-status", v: 1, ok: missing.length === 0, missing, cache: CACHE, scope: self.registration.scope, repaired: isRepair };
    } catch (err) {
      let missing = [];
      try { missing = await findMissingAssets(); } catch (e) {}
      reply = { type: "toolbox-cache-status", v: 1, ok: false, missing, cache: CACHE, scope: self.registration.scope, repaired: isRepair, error: String((err && err.message) || err || "离线资源下载失败") };
    }
    try { port.postMessage(reply); } catch (e) {}
    try { port.close(); } catch (e) {}
  })());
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
          if (event.request.mode === "navigate") return caches.match("./index.html", { cacheName: CACHE });
          return Response.error();
        });
    })
  );
});
