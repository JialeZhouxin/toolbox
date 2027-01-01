/* 工具箱首页 · 离线缓存 */
/* CacheStorage 按 origin 共享：只清理带 "toolbox-home-" 前缀的旧缓存，
   绝不触碰七个子工具（bible- / heart-talk- 等）的离线缓存。 */
const CACHE_PREFIX = "toolbox-home-";
/* 由 scripts/bump_sw_cache.py sw.js . 按 ASSETS 内容算出。 */
const CACHE = "toolbox-home-21830dbf";
const ASSETS = [
  "./",
  "./index.html",
  "./404.html",
  "./favicon.ico",
  "./icon-192.png",
  "./icon-512.png",
  "./shared/theme.css",
];

function precache() {
  // 强制绕过浏览器 HTTP 缓存（GitHub Pages max-age=600）重新取资源，避免旧版本污染新缓存。
  // addAll 失败则整个预缓存失败，不改动原有可用缓存。
  return caches.open(CACHE).then((cache) =>
    cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" })))
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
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

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // 只接管首页自身必需资源；子工具路径、深链一律不拦截，交给各自工具 SW 或网络。
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;
  const rel = url.pathname.slice(scopePath.length);
  if (ASSETS.indexOf(rel ? "./" + rel : "./") === -1) return;

  event.respondWith(
    caches.match(event.request, { cacheName: CACHE, ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((res) => {
          if (res && res.status === 200 && res.type !== "opaque") {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => {
          if (event.request.mode === "navigate") return caches.match("./index.html", { cacheName: CACHE });
          return Response.error();
        });
    })
  );
});
