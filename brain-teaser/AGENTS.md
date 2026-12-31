# 脑筋急转弯 · 仓库约定

> 本目录（`brain-teaser/`）是 toolbox 仓库的子项目。改动前先读本文件。
> 整个仓库共用一个 origin：`localStorage` 与 `CacheStorage` 都是共享的，
> 主题键与 Service Worker 前缀的约定见下文。

## 项目结构

纯静态单文件应用，无构建步骤、无依赖、无框架。

- `index.html`：**全部** HTML + CSS + JS 都在这里（题目、样式、逻辑）；主题切换复用 `../shared/deck.js` 的 `setupDeckTheme`
- `sw.js`：离线缓存；`CACHE` 由脚本按内容算出，勿手改
- `manifest.webmanifest` / `icons/`：PWA 安装信息
- `../shared/theme.css`：基础色板变量（本页只覆盖布局，不改色板）

题目数据直接写在 `index.html` 的 `QUESTIONS` 数组里。加题就改这个数组，
不需要别的文件。

## 常用命令

```bash
python -m http.server 8921                                  # 本地预览（PWA 需要 http）
python ../scripts/bump_sw_cache.py brain-teaser/sw.js brain-teaser   # 改完资源重算缓存指纹
python ../scripts/bump_sw_cache.py --check brain-teaser/sw.js brain-teaser  # 只校验不写
```

## 主题

- 首屏防闪：`<head>` 里的内联脚本只负责设 `data-theme`，不要往里加业务逻辑；实际切换由 `../shared/deck.js` 的 `setupDeckTheme` 完成
- 本工具键 `brain-teaser-theme`，同时写共享键 `toolbox-theme`
- **共享键只允许 `dark` / `light` 两个值**。别的工具读不出第三档，
  写入别的值会让它们的深色模式静默失效

## Service Worker

- `CACHE_PREFIX = "brain-teaser-"`，activate 只删带本前缀的 key
- 新增资源要同步加进 `ASSETS`，否则首次离线打开会 404
- 改完任何被预缓存的文件后必须重跑 `bump_sw_cache.py`，
  否则老用户会永久留在旧缓存里

## 代码风格

- 4 空格缩进，带分号
- JS 标识符 `camelCase`，常量 `UPPER_SNAKE_CASE`
- CSS 类名 `kebab-case`
- 尊重 `prefers-reduced-motion`（本页已有对应媒体查询，别删）

## 测试

无测试框架。手工冒烟：出题 → 揭晓答案 → 下一题 → 答完一轮是否重新洗牌 →
切深色模式 → 刷新后主题是否保持 → 移动端视口。

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:`。
提交信息说明**为什么**改。
