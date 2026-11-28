/** Register service worker for offline / installable app. */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    // SW only works over http(s), not file:// — 与 heart-talk/src/pwa.js 一致
    if (location.protocol === "file:") return;
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW register failed", err);
    });
  });
}
