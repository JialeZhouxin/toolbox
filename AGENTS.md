# 我的工具箱

> 一个仓库，多个纯静态小工具，全部可离线。想用哪个，点哪个。

## 这个仓库的形态

7 个互不依赖的前端工具共用一个 GitHub Pages 源，**没有任何构建系统**：
每个工具都是能直接打开的 HTML + CSS + JS（部分用 ES modules）。
仓库根 `index.html` 是聚合首页。

- 在线：https://jialezhouxin.github.io/toolbox/
- 本地：直接打开根 `index.html`（部分功能如分享图/PWA 需要 http）

各工具的技术约定写在各自的 `AGENTS.md` 里，**改动某个工具前先读那一份**：

| 工具 | 目录 | 约定 |
| ---- | ---- | ---- |
| 心语卡牌 | `heart-talk/` | [`AGENTS.md`](heart-talk/AGENTS.md) |
| 脑筋急转弯 | `brain-teaser/` | [`AGENTS.md`](brain-teaser/AGENTS.md) |
| 破冰游戏 | `icebreaker/` | [`AGENTS.md`](icebreaker/AGENTS.md) |
| 思维模型卡 | `mental-models/` | [`AGENTS.md`](mental-models/AGENTS.md) |
| 婚前辅导 | `premarital/` | [`AGENTS.md`](premarital/AGENTS.md) |
| 圣经金句 | `bible/` | [`AGENTS.md`](bible/AGENTS.md) |
| 属灵恩赐测试 | `spiritual-gifts/` | [`AGENTS.md`](spiritual-gifts/AGENTS.md) |

## 跨工具的硬约束

这几条是全局的，改哪个工具都适用。历史上有过违反它们的事故。

### 1. 全站可离线，不引外部资源

没有 CDN、没有 Google Fonts。中文用系统字体栈
（`'Noto Sans SC', 'Microsoft YaHei', sans-serif`，标题另加 `'Songti SC', serif`）。
第三方库一律放进对应工具的 `vendor/`。

`scripts/check-pwa.mjs` 会拦外部引用。

### 2. `toolbox-theme` 只允许 `dark` / `light`

origin 级的 `localStorage` 是所有工具共享的。共享键 `toolbox-theme` 只承载
「亮/暗」这一个维度；某个工具想要第三档配色（如 bible 的 `forest` / `warm`），
必须存在自己的键（`bibleTheme`）里。违反这条会让别的工具静默打回浅色。

### 3. Service Worker 前缀隔离 + 内容寻址指纹

`CacheStorage` 按 origin 共享，不受 SW scope 限制。每个 `sw.js`：

```js
const CACHE_PREFIX = "<工具名>-";
const CACHE = "<工具名>-<8位内容哈希>";   // 由脚本生成
```

activate 只删**带本前缀**的 key，否则任一工具激活会清掉其它工具的缓存。
改完任何被预缓存的文件后必须重跑：

```bash
python scripts/bump_sw_cache.py <工具>/sw.js <工具>
```

### 4. 入库的生成产物必须与源码同步

这些文件是构建产物，但故意入库（为了 GitHub Pages 直接可用）：
`bible/src/app.bundle.js`、`bible/src/data/bible-full.js`、
`bible/src/data/book-names.js`、`premarital/data/forms/*.json`（除手工维护的目录）、
`premarital/premarital-counseling-offline.html`、`heart-talk/heart-talk-cards-offline.html`。

改源码后要重新生成，CI 的 `git diff --exit-code` 会拦。

## 检查

```bash
node scripts/selfcheck.mjs                    # 婚前辅导纯逻辑
node scripts/selfcheck-heart-talk.mjs         # 心语卡牌纯逻辑
node scripts/selfcheck-offline-bundle.mjs     # 心语卡牌离线包一致性
node scripts/check-spiritual-gifts.mjs        # 属灵恩赐：离线化 + 题库 + 配色 + 可访问性
node scripts/check-pwa.mjs                    # 7 个工具的 PWA 完整性 + 无外部依赖
node scripts/check-ui-chinese.js              # 界面文案不混英文
node bible/scripts/check-context-refs.mjs     # 1000 条经文出处可定位
python scripts/bump_sw_cache.py --check <工具>/sw.js <工具>
```

全部由 `.github/workflows/check.yml` 在 push / PR 时跑；提交前本地跑一遍更快。

## 新增工具

1. 建目录，放 `index.html`（可直接打开的完整页面）
2. 自带 PWA 三件套：`sw.js` + `manifest.webmanifest` + `icons/icon-{192,512}.png`
3. 写一份该目录的 `AGENTS.md`
4. 在根 `index.html` 的工具网格加卡片，在本文件与 `README.md` 的表格里加一行
5. 跑 `node scripts/check-pwa.mjs`

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:` / `style:` / `refactor:`。
提交信息说明**为什么**改，不只是改了什么。PR 需含：目的与范围、影响的路径、
验证步骤与结果；可见 UI 变化附截图。

## 其它

- Issue 与 spec 走 GitHub issues，用 `gh` CLI，见 `docs/agents/issue-tracker.md`
- 三分类标签见 `docs/agents/triage-labels.md`
- 领域文档约定见 `docs/agents/domain.md`（本仓库暂无 `CONTEXT.md` / `docs/adr/`，
  有真实决策时再按该文件惰性创建）
- 不提交任何密钥；所有数据都在用户本机的 `localStorage`，不上传服务器
