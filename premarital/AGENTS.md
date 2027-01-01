# 婚前辅导 · 仓库约定

> 本目录（`premarital/`）是 toolbox 仓库的子项目。改动前先读本文件。
> 整个仓库共用一个 origin：`localStorage` 与 `CacheStorage` 都是共享的。

## 项目结构

纯静态多页应用，无构建步骤、无依赖、无框架。ES modules 加载。

- `index.html`：首页（表单目录）
- `fill.html`：填写页，`?person=a|b` 区分双方
- `compare.html`：双方对照页
- `js/`
  - `storage.js` 本工具 localStorage 读写
  - `form-logic.js` 作答状态（纯函数，可单测）
  - `compare.js` 逐题差异（纯函数，可单测）
  - `compare-page.js` 对照页渲染
  - `fill.js` 填写页渲染
  - `data-loader.js` 读 `data/forms.json` 与 `data/forms/*.json`；
    离线单文件包下改读 `window.__EMBED__`
  - `import-export-core.js` JSON 导入导出
  - `theme.js` 主题；`pwa.js` 注册 SW
- `data/forms.json`：表单目录，每项的 `file` 指向下面 `data/forms/*.json` 之一
- `data/forms/*.json`：**全部由脚本生成，勿手改**
  - `assessment.json` ← `scripts/build_assessment_json.py`
  - 其余 6 张 ← `scripts/build_other_forms.py`
- `docs/单元一~七-*.md`：课程材料（原始整理稿，人工维护）
- `docs/婚前关系评估.md`、`docs/婚前关系评估-对照.md`：评估题库的 OCR 源
- `scripts/build_offline_html.py`：生成 `premarital-counseling-offline.html`
- `premarital-counseling-offline.html`：**自动生成，勿手改**
- `sw.js` / `manifest.webmanifest` / `icons/`：PWA

## 常用命令

```bash
python -m http.server 8921                                            # 本地预览
python scripts/build_assessment_json.py                               # 评估题库 -> data/forms/assessment.json
python scripts/build_other_forms.py                                   # 其余 6 张 -> data/forms/
python scripts/build_offline_html.py                                  # 重建离线单文件包（含 bump 指纹）
node ../scripts/selfcheck.mjs                                         # compare.js + form-logic.js 断言
python ../scripts/bump_sw_cache.py premarital/sw.js premarital         # 重算缓存指纹
python ../scripts/bump_sw_cache.py --check premarital/sw.js premarital # 只校验
```

**改题库走脚本，不要手改 JSON。** 改 OCR 源 markdown → 重跑对应的 build 脚本 →
重跑 `build_offline_html.py`。历史上有过一份 `data/assessment.json` 的死副本
（没人引用、内容重复），已删除；生成脚本现在直接写 `data/forms/assessment.json`。

## 题库注意

- OCR 源里有繁体转简体的错字，已批量修正（聪明才智 / 欣赏 / 条件 / 冲刺 / 期待 / 比较）。
  再发现新的，改源 markdown 而不是生成的 JSON
- `单元六-夫妻角色.md` 量表现为 29 道，按原卷 1～29 题对应 `roles_l1`～`roles_l29`
  （第 7 题是「丈夫的责任在外工作，太太的责任是照顾家务和儿女」，并未删除；早期 OCR
  误重复的第 7 题已按原卷校订），另有 10 道「角色讨论提纲」开放题。题 ID 与顺序
  不要改动或重排，否则会让已填数据的题号对不上，改动前先想清楚

## 主题与存储

- 首屏防闪在三个页面的 `<head>` 内联脚本里
- 本工具键 `premarital-theme`，同时写共享键 `toolbox-theme`
- **共享键只允许 `dark` / `light`**，写别的值会让其它工具的深色模式静默失效
- 作答数据只在本机 `localStorage`，JSON 导入导出；填写页「导出我的答案」只导自己那一侧
  （首页单表菜单与对照页「导出双方答案」导双方，首页「导出全部（双方）」导全部）

## Service Worker

- `CACHE_PREFIX = "premarital-"`，activate 只删带本前缀的 key
- 新增资源同步加进 `ASSETS`（含 `data/forms/*.json`）
- 改完预缓存文件后必须重跑 `bump_sw_cache.py`

## 代码风格

- 2 空格缩进，带分号（与本工具现有 JS 一致；`bible/` 是 4 空格）
- 渲染用户内容一律走 textContent 或转义，不要直接拼 `innerHTML`
- 主题按钮用 `document` 事件委托：离线包的三个视图共用一个 document，
  每次路由都会重建 DOM，按 id 绑按钮会失效

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:`。
