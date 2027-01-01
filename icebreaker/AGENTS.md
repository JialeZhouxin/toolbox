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
  美国福音证主协会 1998）。`docs/` 里的原始 OCR 为繁体，而 `classic-games.js`
  里的标题、摘要与规则文本已整理并转为简体，个别字词可能仍有误

## 常用命令

```bash
python -m http.server 8921                                   # 本地预览（PWA 需要 http）
python ../scripts/bump_sw_cache.py icebreaker/sw.js icebreaker      # 重算缓存指纹
python ../scripts/bump_sw_cache.py --check icebreaker/sw.js icebreaker  # 只校验
```

## 加游戏

1. 在 `data/classic-games.js` 的数组里追加一个对象（现有条目就是格式说明）
2. 字段为 `id`（如 `"A1"`）、`cat`（`"A"`–`"E"` 五个阶段之一）、`num`、`title`、
   `page`、`summary`、`time`、`materials`、`rules` 和可选 `note`（注意字段名是 `cat`，
   不是 `category`）。分类中文名在 `index.html` 的 `CATS.classic` 里
3. 重新跑一次 `bump_sw_cache.py`（该文件在预缓存列表里）

### 33 条「带领提示」（`note`）与缺图说明

当前有 33 条经典游戏带 `note`（如 `A5`、`A10`、`A28`、`C24`、`E17` 等），在卡片上显示为
「带领提示（原书第 X 页）」。这些条目在原书扫描中存在步骤残缺、选项对应不明，或缺
原书附图／示意图（如 `A20` 人物插图、`A17`、`A18`、`C24` 的座位或站位图、`A21` 菜品
标签）。`note` 是给带领者看的 1～2 句核实提示，页码由卡片标题自动带出，**写 `note`
时不要重复页码、OCR 乱码或校对过程**；带领者开玩前应备好原书附图或核实缺失步骤。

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
- 当前五种模式都没有文本输入框（内容来自内置题库与 `classic-games.js`），卡牌正文用
  `textContent` 赋值；经典游戏因含排版块拼进 `innerHTML`（`renderClassic`/`formatGameRules`），
  所有文本（含 `note`）必须先经 `esc()` 转义
- CSS 类名 `kebab-case`；尊重 `prefers-reduced-motion`

## 测试

无测试框架。手工冒烟：五种模式各抽一轮（话题卡换分类、你画我猜点「查看词语」）→
经典模式筛选 A–E、展开长规则并查看「带领提示」、断网或阻断 `data/classic-games.js`
时确认出现「无法加载游戏规则」且「重试」按钮可恢复 → 深色模式 → 移动端视口。
（本工具无自由文本输入，无需测试用户输入 `<`、`&`；如以后加输入框再用 `esc()` 并补测。）

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:`。
