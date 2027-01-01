# 我的工具箱

> 一个仓库，多个小工具。想用哪个，点哪个。

## 工具列表

| 工具 | 路径 | 说明 |
| ---- | ---- | ---- |
| 💌 心语卡牌 | [`heart-talk/`](heart-talk/) | 情侣、朋友、家庭深度对话卡牌，抽一张聊一聊 |
| 🧠 脑筋急转弯 | [`brain-teaser/`](brain-teaser/) | 随机出题考脑洞，答完自动打乱再来一轮 |
| 🎉 破冰游戏 | [`icebreaker/`](icebreaker/) | 话题卡、默契测试、两真一假、你画我猜，外加 132 个经典游戏规则 |
| 🧩 思维模型卡 | [`mental-models/`](mental-models/) | 抽一个思维模型，套到眼前的事上，换角度看问题 |
| 💍 婚前辅导 | [`premarital/`](premarital/) | 多表单填写、双方对照、JSON 导入导出 |
| 📖 圣经金句 | [`bible/`](bible/) | 抽经文、记触动你的话、全本检索、每日灵修 |
| ✨ 属灵恩赐测试 | [`spiritual-gifts/`](spiritual-gifts/) | 125 题测 25 类属灵恩赐，得分排名、雷达图、打印报告 |

## 使用方式

1. 在线访问：https://jialezhouxin.github.io/toolbox/
2. 本地使用：直接双击打开 `index.html`（聚合首页），点卡片进工具。`file://` 下首页卡片会自动改指离线入口：
   婚前辅导、心语卡牌进各自的离线单文件包（`premarital-counseling-offline.html`、`heart-talk-cards-offline.html`），
   其余五个工具进各自的 `index.html`（圣经金句此时用打包版 `src/app.bundle.js`，全本检索、整章上下文与出图需改用网页版）。

## 新增工具

在仓库根目录新建一个文件夹（如 `my-tool/`），把工具页面放进去，然后在根 `index.html` 的工具网格里加一张卡片。

新工具应当自带 PWA 三件套（`sw.js` + `manifest.webmanifest` + `icons/`），
`CACHE_PREFIX` 用工具名，`CACHE` 交由 `scripts/bump_sw_cache.py` 生成；
根目录写一份 `AGENTS.md` 说明本工具的结构与约定。`node scripts/check-pwa.mjs` 会校验这些。

## 心语卡牌（heart-talk/）

- 随机抽取卡牌、按关系类型与难度筛选、本地保存回答历史、一键复制分享
- 纯前端：HTML + CSS + JavaScript，`localStorage` 本地存储；ES modules 加载，入口 `src/main.js`
- PWA：支持安装到手机主屏、离线使用
- 离线单文件包：`heart-talk/heart-talk-cards-offline.html`，可发给朋友直接打开；重建 `python scripts/build_offline_html.py`
- 对话历史使用 `localStorage`，不会上传服务器；对话历史区提供「导出备份」（JSON）与「导入备份」：导入只合并新增记录并跳过重复，本机已有的不同回答不会被覆盖

## 脑筋急转弯（brain-teaser/）

- 随机出题、点击揭晓答案、不重复出题直到答完一轮
- 纯前端单文件，无需构建；PWA 可安装、可离线

## 破冰游戏（icebreaker/）

- 五种模式：话题卡（轻松/深入/搞怪分类）、默契测试（全员投票）、两真一假（抽主题编 2 真 1 假）、你画我猜（抽词、遮住防偷看、分难度）、经典游戏（132 个现成游戏规则，按五大类筛选）
- 经典游戏数据放在 `icebreaker/data/classic-games.js`，首次切到该模式才载入；规则用同一个版式展示，不单独设计每种游戏
- 随机出题、不重复直到一轮答完；纯前端，无需构建；PWA 可安装、可离线
- 经典游戏规则整理自梁廷益《破冰游戏（第一集）》（美国福音证主协会，1998）扫描件，文字由 OCR 识别，个别字词可能有误；原书繁体贴已用 OpenCC（tw→cn）转为简体，`docs/` 下的 OCR 原文仍为繁体

## 思维模型卡（mental-models/）

- 思维模型提示卡：**用一下**（把模型套到眼前的事）/**讲经历**（讲一次相关经历）/**猜模型**（看描述猜模型，点卡片揭晓）
- 25 个模型，来自 16 本书（《思考，快与慢》《穷查理宝典》《影响力》《学会提问》《模型思维》《怎样解题》《六顶思考帽》《水平思考法》《金字塔原理》《麦肯锡结构化战略思维》《系统之美》《第五项修炼》《灰度决策》《黑天鹅》《反脆弱》《创新者的窘境》）
- 卡片显示模型名 + 出处；随机出不重复；纯前端单文件，无需构建；PWA 可安装、可离线
- 由原「优点放大镜」改造，主题词 `mental-models-theme`

## 圣经金句（bible/）

- 今日经文（打开页面随机抽取，本次打开期间不变）、按 7 主题从 1000 条精选金句抽卡、记一节经文（按卷查找 + 全本 31105 节关键词搜索）
- 灵修记录统一列表，可按时间/主题/来源筛选；编辑、删除、导出 JSON、生成分享图
- 分享需选择：默认只分享经文本身，有本人感受时需勾选「附上我的感受」才会附上（预览、复制文本、图片与链接一致）；对方打开分享链接只预览经文与分享者附言，不会自动写入自己的记录
- 数据全在本机浏览器（`localStorage`，`bible*` 前缀，与心语卡牌互不干扰）；PWA 首次成功在线安装时会预缓存全本经文（`bible-full.js`）等离线资源，之后断网也能查整章、检索和抽卡（双击本地 `file://` 打开不注册 Service Worker，不含全本离线包，需网页版）
- 全本检索按需加载 3.3MB 经文，卷名先用轻量索引秒出，不阻塞界面；分享图用的 html2canvas 也是出图时才加载
- 原独立仓库 `bible-verse-cards` 已归档，老网址仍可访问
- 无构建步骤；改动 `bible/src/` 后需 `node bible/scripts/build-bundle.js` 重新生成 `file://` 版本

## 属灵恩赐测试（spiritual-gifts/）

- 125 道题（每类恩赐 5 题，4 级评分）测 25 类属灵恩赐；实时得分预览、雷达图、进度与里程碑
- 4 条事奉反思；可打印/另存 PDF：完整报告、得分排名、作答记录、事奉反思四种导出
- 数据仅存本机浏览器（`localStorage`，`spiritual_gifts_*` 前缀）；深色模式与工具箱共享键 `toolbox-theme`；「数据备份与恢复」区（或「更多」菜单）提供「下载 JSON 备份」（含全部作答与事奉反思）和「从 JSON 恢复」（校验格式并经确认后覆盖当前作答与反思），浏览器存储被禁用时也可下载备份
- 依赖已本地化到 `vendor/`（Tailwind、Vue 3、Chart.js、Geist Sans 字体），PWA 离线可用
- 来源：原独立仓库 `spiritual-gifts-test`（未归档，老网址仍可访问）

## 婚前辅导（premarital/）

- 多表单（婚前关系评估、期望、原生家庭、性生活等 7 张）+ 双方对照 + 打印报告
- 称呼可自定义；填写页「导出我的答案」只导自己那一侧（带身份标记），对照页或首页单表菜单的「导出双方答案」导双方，首页「导出全部（双方）」导出所有表单完整备份
- 数据仅存本机浏览器（localStorage），JSON 导入导出；PWA 可离线
- 课程材料（单元一~七）与构建脚本在 `docs/`、`scripts/`；离线包重建：`python premarital/scripts/build_offline_html.py`
- 原独立仓库 `premarital-counseling-forms` 已归档，老网址仍可访问

## 开发约定

- **全站可离线**：不引用任何外部 CDN / 网络字体。中英文都用系统字体栈，
  需要新字体时把字体文件放进对应工具的 `vendor/`
- **共享交互脚本 `shared/deck.js`**：脑筋急转弯、破冰游戏、思维模型卡共用它做主题切换
  与筛选状态写入 URL；引用它的工具必须在 `sw.js` 的 `ASSETS` 里预缓存该文件
- **共享主题键 `toolbox-theme` 只允许 `dark` / `light`**。各工具自己的键
  （`bibleTheme`、`heart-talk` 的 `heartTalkTheme` 等）才能存第三档配色，
  否则会把别的工具静默打回浅色
- **Service Worker 的 `CACHE` 是内容寻址的**，改完任何被预缓存的文件后必须重跑
  `python scripts/bump_sw_cache.py <工具>/sw.js <工具>`，否则老用户会留在旧缓存里
- 入库的生成产物（`bible/src/app.bundle.js`、`premarital/premarital-counseling-offline.html`、
  `bible/src/data/`、`premarital/data/forms/*.json`）改源码后必须重新生成

## 检查

```bash
node scripts/selfcheck.mjs                    # 婚前辅导纯逻辑
node scripts/selfcheck-heart-talk.mjs         # 心语卡牌纯逻辑
node scripts/selfcheck-offline-bundle.mjs     # 心语卡牌离线包一致性
node scripts/check-spiritual-gifts.mjs        # 属灵恩赐：离线化 + 题库 + 配色 + 可访问性
node scripts/check-pwa.mjs                    # 7 个工具的 PWA 完整性 + 无外部依赖
node scripts/check-ui-chinese.js              # 界面文案不混英文
node bible/scripts/check-context-refs.mjs     # 1000 条经文出处可定位
python3 scripts/bump_sw_cache.py --check <工具>/sw.js <工具>   # 缓存指纹
```

提交前本地跑一遍。
