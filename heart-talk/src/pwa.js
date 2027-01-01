/** Register service worker for offline / installable app. */
if (location.protocol === "file:" && !window.__EMBED__) {
  // file: 下 ES modules 受浏览器 CORS 限制无法运行，直接转到同目录离线包并保留筛选参数。
  // 离线包内嵌了 __EMBED__ 且构建时已剥离本文件，不会再次跳转。
  var offlineTarget = "./heart-talk-cards-offline.html" + location.search + location.hash;
  if (location.href.indexOf("heart-talk-cards-offline") === -1) {
    window.location.replace(offlineTarget);
  }
} else if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // SW only works over http(s), not file://
    if (location.protocol === "file:") return;
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW register failed", err);
    });
    // 顺带注册首页独立 SW，离线时也能回首页切换工具
    navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
  });
}
