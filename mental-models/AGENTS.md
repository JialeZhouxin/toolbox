# 思维模型卡 · 仓库约定

> 本目录（`mental-models/`）是 toolbox 仓库的子项目。改动前先读本文件。
> 整个仓库共用一个 origin：`localStorage` 与 `CacheStorage` 都是共享的。

## 项目结构

纯静态单文件应用，无构建步骤、无依赖、无框架。

- `index.html`：**全部** HTML + CSS + JS 都在这里（主题切换与 `?mode=` 状态复用 `../shared/deck.js`）；25 个模型的数据写在
  `MODELS` 数组里，三种用法（用一下 / 讲经历 / 猜模型）共用同一份数据
- `sw.js`：离线缓存；`CACHE` 由脚本按内容算出，勿手改
- `manifest.webmanifest` / `icons/`：PWA 安装信息
- `../shared/theme.css`：基础色板变量

由原「优点放大镜」改造而来，主题键沿用 `mental-models-theme`。

## 常用命令

```bash
python -m http.server 8921                                      # 本地预览（PWA 需要 http）
python ../scripts/bump_sw_cache.py mental-models/sw.js mental-models      # 重算缓存指纹
python ../scripts/bump_sw_cache.py --check mental-models/sw.js mental-models  # 只校验
```

## 加模型

在 `MODELS` 数组追加对象：模型名、出处书名、一句话定义、示例场景。
出处要写真实书名（现有 25 个来自 16 本书），不要编造引用。

## 主题

- 首屏防闪的内联脚本只设 `data-theme`；切换由 `../shared/deck.js` 的 `setupDeckTheme` 负责
- 本工具键 `mental-models-theme`，同时写共享键 `toolbox-theme`
- **共享键只允许 `dark` / `light`**，写别的值会让其它工具的深色模式静默失效

## Service Worker

- `CACHE_PREFIX = "mental-models-"`，activate 只删带本前缀的 key
- 新增资源同步加进 `ASSETS`
- 改完预缓存文件后必须重跑 `bump_sw_cache.py`

## 代码风格

- 4 空格缩进，带分号
- CSS 类名 `kebab-case`；尊重 `prefers-reduced-motion`
- 单文件已经很大，新逻辑优先抽函数而不是继续堆在事件回调里

## 测试

无测试框架。手工冒烟：三种模式各抽几张 → 猜模型揭晓是否正确 →
卡片出处是否与该模型匹配 → 深色模式 → 移动端视口。

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:`。
