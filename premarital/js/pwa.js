/** Register service worker for offline / installable app. */
(function () {
  if (location.protocol === "file:" && !window.__EMBED__) {
    // file: 下 fetch JSON 与 ES modules 受 CORS 限制不可用，转到本地离线单文件包。
    // 离线包带 window.__EMBED__ 且构建时已剥离 <script src>，不会循环跳转。
    if (location.href.indexOf("premarital-counseling-offline") === -1) {
      var file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
      var q = location.search.replace(/^\?/, "");
      var params = new URLSearchParams(q);
      var hash = "";
      if (file === "fill.html") {
        hash = "#/fill" + (q ? "?" + q : "");
      } else if (file === "compare.html") {
        hash = "#/compare" + (q ? "?" + q : "");
      } else {
        hash = "#/";
      }
      window.location.replace("./premarital-counseling-offline.html" + hash);
    }
    return;
  }
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      if (location.protocol === "file:") return;
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("SW register failed", err);
      });
      // 顺带注册首页独立 SW，离线时也能回首页切换工具
      navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
    });
  }
})();
