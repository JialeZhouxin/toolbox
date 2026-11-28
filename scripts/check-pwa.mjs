// PWA 完整性自检 —— 运行：node scripts/check-pwa.mjs
//
// 每个工具都应该能被安装、能离线打开。历史上只有 3 个工具有 SW+manifest，
// 另外 4 个（brain-teaser / icebreaker / mental-models / spiritual-gifts）
// 只能在线用。本脚本把它们钉在 CI 里，避免再漏。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TOOLS = [
  "bible",
  "brain-teaser",
  "heart-talk",
  "icebreaker",
  "mental-models",
  "premarital",
  "spiritual-gifts",
];

for (const tool of TOOLS) {
  const dir = path.join(root, tool);
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");

  // ---- 1. 三件套齐全 ----
  for (const f of ["sw.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png"]) {
    assert.ok(fs.existsSync(path.join(dir, f)), `${tool}: 缺少 ${f}`);
  }

  // ---- 2. manifest 指向本工具的图标与 index ----
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.start_url, "./index.html", `${tool}: manifest start_url 应为 ./index.html`);
  assert.equal(manifest.scope, "./", `${tool}: manifest scope 应为 ./`);
  assert.ok(manifest.name && manifest.short_name, `${tool}: manifest 缺 name/short_name`);
  for (const icon of manifest.icons) {
    assert.ok(
      fs.existsSync(path.join(dir, icon.src)),
      `${tool}: manifest 图标缺失 ${icon.src}`
    );
  }

  // ---- 3. 页面真的接上了 manifest 与 SW ----
  // SW 注册可以在 index.html 内联，也可以在独立的 pwa.js / main.js 里
  // （heart-talk 走 src/pwa.js，premarital 走 js/pwa.js）。
  assert.ok(html.includes('rel="manifest"'), `${tool}: index.html 未声明 manifest`);
  const jsFiles = [];
  for (const sub of ["", "src", "js"]) {
    const d = path.join(dir, sub);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (f.endsWith(".js")) jsFiles.push(fs.readFileSync(path.join(d, f), "utf8"));
    }
  }
  assert.ok(
    [html, ...jsFiles].some((src) =>
      /serviceWorker\s*\.\s*register\(\s*["']\.\/sw\.js["']/.test(src)
    ),
    `${tool}: 没有任何入口注册 ./sw.js`
  );

  // ---- 4. SW 用内容寻址指纹，且只清自己的前缀 ----
  const sw = fs.readFileSync(path.join(dir, "sw.js"), "utf8");
  const prefix = sw.match(/const\s+CACHE_PREFIX\s*=\s*"([^"]*)"/);
  const cache = sw.match(/const\s+CACHE\s*=\s*"([^"]*)"/);
  assert.ok(prefix, `${tool}: sw.js 缺少 CACHE_PREFIX`);
  assert.ok(cache, `${tool}: sw.js 缺少 CACHE`);
  assert.ok(
    cache[1].startsWith(prefix[1]),
    `${tool}: CACHE "${cache[1]}" 未带前缀 "${prefix[1]}"`
  );
  assert.notEqual(
    cache[1].slice(prefix[1].length),
    "00000000",
    `${tool}: CACHE 指纹还是占位值，跑 bump_sw_cache.py`
  );
  assert.ok(
    /startsWith\(\s*CACHE_PREFIX\s*\)/.test(sw),
    `${tool}: activate 未按 CACHE_PREFIX 过滤，会删掉同站其它工具的缓存`
  );

  // ---- 5. 预缓存列表里的文件真实存在 ----
  const block = sw.split("ASSETS = [")[1].split("]")[0];
  const assets = [...block.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
  assert.ok(assets.length >= 5, `${tool}: ASSETS 过少 (${assets.length})`);
  for (const a of assets) {
    const rel = a === "./" ? "index.html" : a;
    assert.ok(
      fs.existsSync(path.resolve(dir, rel)),
      `${tool}: ASSETS 里的 ${a} 不存在（bump 会静默跳过它，等于没预缓存）`
    );
  }
}

// ---- 6. 每个工具的页面都声明 rel="icon" ----
// 浏览器会主动请求 /favicon.ico；页面不声明就会一直 404（曾经如此）。
assert.ok(fs.existsSync(path.join(root, "favicon.ico")), "根目录缺 favicon.ico");
assert.ok(
  /rel="icon"/.test(fs.readFileSync(path.join(root, "index.html"), "utf8")),
  "根 index.html 未声明 rel=\"icon\""
);
for (const tool of TOOLS) {
  const html = fs.readFileSync(path.join(root, tool, "index.html"), "utf8");
  assert.ok(/rel="icon"/.test(html), `${tool}: index.html 未声明 rel="icon"`);

  // 该工具的所有页面都要有，否则从 fill.html 进来仍是 404
  for (const f of fs.readdirSync(path.join(root, tool))) {
    if (!f.endsWith(".html") || f.includes("offline")) continue;
    const page = fs.readFileSync(path.join(root, tool, f), "utf8");
    assert.ok(/rel="icon"/.test(page), `${tool}/${f}: 未声明 rel="icon"`);
  }
}

// ---- 7. 不许有外部字体/CDN 依赖：断网也要能看 ----
for (const tool of [...TOOLS, ""]) {
  const dir = tool ? path.join(root, tool) : root;
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const external = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    external,
    [],
    `${tool || "根首页"}: 仍有外部依赖 ${external.join(", ")}（与「可离线」承诺冲突）`
  );
}

console.log(`selfcheck ok: ${TOOLS.length} 个工具 PWA 齐全、无外部依赖、预缓存无死链`);
