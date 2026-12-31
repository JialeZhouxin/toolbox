# 破冰游戏 · 仓库约定

> 本目录（`icebreaker/`）是 toolbox 仓库的子项目。改动前先读本文件。
> 整个仓库共用一个 origin：`localStorage` 与 `CacheStorage` 都是共享的。

## 项目结构

纯静态，无构建步骤、无依赖、无框架。

- `index.html`：五种模式的界面与逻辑（话题卡 / 默契测试 / 两真一假 / 你画我猜 / 经典游戏）；主题切换与模式/分类的 URL 状态复用 `../shared/deck.js`
- `data/classic-games.js`：132 个经典游戏规则。**体积大，首次切到经典模式才载入**，
  不要改成 `<script src>` 直接放 `<head>` —— 会拖慢首屏
- `sw.js`：离线缓存；`CACHE` 由脚本按内容算出，勿手改
- `manifest.webmanifest` / `icons/`：PWA 安装信息
- `../shared/theme.css`：基础色板变量
- 原始 OCR 文本在仓库根 `docs/破冰游戏-第1集-*.md`（整理自梁廷益《破冰游戏（第一集）》，
  美国福音证主协会 1998）。**原文为繁体，书籍引用保留原书用字**；
  `classic-games.js` 里的规则文本来自这批 OCR，个别字词可能有误

## 常用命令

```bash
python -m http.server 8921                                   # 本地预览（PWA 需要 http）
python ../scripts/bump_sw_cache.py icebreaker/sw.js icebreaker      # 重算缓存指纹
python ../scripts/bump_sw_cache.py --check icebreaker/sw.js icebreaker  # 只校验
```

## 加游戏

1. 在 `data/classic-games.js` 的数组里追加一个对象（现有条目就是格式说明）
2. `category` 用 `A`–`E` 五个阶段之一，`CLASSIC_CAT_NAMES` 里有对应中文名
3. 重新跑一次 `bump_sw_cache.py`（该文件在预缓存列表里）

## 主题

- 首屏防闪的内联脚本只设 `data-theme`；切换由 `../shared/deck.js` 的 `setupDeckTheme` 负责
- 本工具键 `icebreaker-theme`，同时写共享键 `toolbox-theme`
- **共享键只允许 `dark` / `light`**，写别的值会让其它工具的深色模式静默失效

## Service Worker

- `CACHE_PREFIX = "icebreaker-"`，activate 只删带本前缀的 key
- 新增资源同步加进 `ASSETS`
- 改完预缓存文件后必须重跑 `bump_sw_cache.py`

## 代码风格

- 4 空格缩进，带分号
- 用户输入渲染前必须走 `esc()` 转义 —— 两真一假/你画我猜的输入会回到 DOM
- CSS 类名 `kebab-case`；尊重 `prefers-reduced-motion`

## 测试

无测试框架。手工冒烟：五种模式各走一轮 → 经典模式筛选 A–E →
两真一假输入含 `<` `&` 的字样是否原样显示 → 深色模式 → 移动端视口。

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:`。
