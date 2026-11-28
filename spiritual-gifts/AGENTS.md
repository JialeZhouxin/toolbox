# 属灵恩赐测试 · 仓库约定

> 本目录（`spiritual-gifts/`）是 toolbox 仓库的子项目。改动前先读本文件。
> 整个仓库共用一个 origin：`localStorage` 与 `CacheStorage` 都是共享的。

## 项目结构

纯静态单文件应用（Vue 3），依赖已本地化，无构建步骤。

- `index.html`：**全部** HTML + CSS + JS；125 题、25 类恩赐、评分与打印逻辑都在这
- `vendor/`
  - `tailwind.js`：Tailwind Play CDN 构建（浏览器内 JIT）
  - `vue.global.prod.js`、`chart.umd.min.js`
  - `fonts/geist-sans-latin-*.woff2`：只含拉丁字形，中文走系统字体
- `sw.js`：离线缓存（含 vendor/ 全部资源）；`CACHE` 由脚本按内容算出，勿手改
- `manifest.webmanifest` / `icons/`：PWA 安装信息
- 本工具**不引用** `../shared/theme.css`：配色通过 Tailwind config 锚定工具箱的
  `--accent #c27a3a` / `--accent-strong #a86428` / `--text-secondary #715740`

## 常用命令

```bash
python -m http.server 8921                                       # 本地预览（PWA 需要 http）
node ../scripts/check-spiritual-gifts.mjs                        # 离线化 + 题库 + 配色 + 可访问性自检
python ../scripts/bump_sw_cache.py spiritual-gifts/sw.js spiritual-gifts      # 重算缓存指纹
python ../scripts/bump_sw_cache.py --check spiritual-gifts/sw.js spiritual-gifts  # 只校验
```

`check-spiritual-gifts.mjs` 会拦住这些回归：外部 CDN 引用、本地资源缺失、
题目/类别数量不对、紫调色值回流、冷色系 utility 回流、选项对比度低于 4.5、
选项缺少 `aria-pressed`、PWA 文件缺失。

## 题库

- 25 类恩赐 × 每类 5 题 = 125 题，改完必须让 `qCount / catCount === 5`
- 4 级评分（3/2/1/0），选项标签「许多 / 有些 / 少少 / 没有」
- 4 条事奉反思单独存 `spiritual_gifts_reflections`

## 主题与存储

- 深色模式开关写 `spiritual_gifts_dark`，同时写共享键 `toolbox-theme`
- **共享键只允许 `dark` / `light`**，写别的值会让其它工具的深色模式静默失效
- 作答数据存 `spiritual_gifts_*` 前缀，不上传

## 可访问性

- 每题选项组必须 `role="group"` + `aria-labelledby` 指向题干
- 每个选项按钮必须 `type="button"` + `aria-pressed`，并有含分值的中文 `aria-label`
- 改配色后重跑 `check-spiritual-gifts.mjs`，对比度门槛是 4.5

## 打印 / 导出

`openPrintWindow()` 用 `document.write` 拼一份独立 HTML 再调 `window.print()`。
所有插进去的用户内容（作答、反思）必须过 `htmlEscape()`。

## 提交约定

简洁祈使句标题，可带前缀：`feat:` / `fix:` / `chore:` / `docs:`。
