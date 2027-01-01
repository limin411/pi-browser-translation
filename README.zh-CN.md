<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation Logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>零本地常驻服务、隐私优先的 Chrome / Edge / Firefox / Safari（macOS）MV3 网页仅译文翻译扩展</strong><br />
  扩展内直连 <code>@earendil-works/pi-ai</code> · 39+ 官方服务商 · 最低强制思考档位 · 保留原排版与行内样式 · 0ms 无损还原原文
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome、Edge、Firefox 与 Safari（macOS）MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 种语言" />
</p>

<p align="center">
  <a href="README.md">English</a> | 简体中文 | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## 效果预览

| 网页仅译文阅读 | 学习模式、追问与朗读 |
| :---: | :---: |
| ![网页仅译文阅读效果预览](assets/screenshots/translation-preview.png) | ![学习模式卡片、侧边追问栏与朗读状态条](assets/screenshots/study-popover-zh.png) |

| 6 页签设置页 · 模型配置 | 近 7 天用量统计 |
| :---: | :---: |
| ![Pi Browser Translation 设置页](assets/screenshots/options-zh.png) | ![本地近 7 天 Token 用量统计](assets/screenshots/options-usage-zh.png) |

<details>
<summary>展开更多设置页截图：翻译偏好、划词朗读（TTS）与自定义快捷键</summary>

| 翻译偏好（离线词典与按网站自动翻译） | 划词朗读（TTS） |
| :---: | :---: |
| ![翻译偏好设置页签（离线词典与按网站自动翻译）](assets/screenshots/options-prefs-zh.png) | ![划词朗读 TTS 设置页签](assets/screenshots/options-tts-zh.png) |

| 自定义快捷键 |
| :---: |
| ![自定义快捷键设置页签](assets/screenshots/options-shortcuts-zh.png) |

</details>

## 核心特性

- **彻底零本地常驻服务**：无需本机 HTTP 桥接端口、`pi` CLI 或后台守护进程；扩展的 MV3 后台环境（Chrome / Edge / Safari 使用 Service Worker，Firefox 使用模块化后台脚本）直接打包 `@earendil-works/pi-ai` 浏览器子包，安装即用。
- **内置离线词典与导航区域翻译**：内置英语→简体中文精选离线词表（79,900+ 条，单条仅保留一个简洁义项、不含 `；` 分隔符，严格单词匹配、不做运行时词形还原并收录常见复数与词形变化，默认开启可在偏好中关闭），翻译为简体中文时优先替换独立英文单词，零网络请求、零缓存读写、零 Token 消耗；未命中内容仍走已配置的 AI 模型。面包屑与页内目录/侧栏大纲导航默认翻译（保守识别、无开关），可见文本按钮默认翻译，Docker、Docker Hub、Docker Desktop、Kubernetes、GitHub、OpenAI、Anthropic、Linux、macOS、sbx、pi 等品牌/产品词保持原文；页眉/页脚主导航、分页、菜单、工具栏与纯图标控件继续跳过。
- **完整同步官方 `@earendil-works/pi-ai` 目录 + 按需拉取最新模型**：动态加载全部浏览器可用的 API Key 对话服务商（**39 个内置服务商 / 1,400+ 模型**），并支持 `custom-openai` / `custom-anthropic` / `custom-google` 自定义端点（Ollama / LM Studio / 自建网关）。点击「拉取最新模型」即可按需请求 `/models`，置顶高亮新模型并缓存至本地（零后台轮询）。
- **精简单套设置与自定义下拉框**：居中单栏 6 页签（`模型配置` / `翻译偏好` / `划词朗读` / `快捷键` / `用量统计` / `使用与隐私`），服务商与模型采用可搜索下拉选择器，目标语言采用无原生 `<select>` 的自定义下拉框，支持可折叠 Base URL、连接测试与按分区未保存修改保护（页签圆点、`未保存修改` 角标、`放弃修改` 与离开页面 `beforeunload` 提醒），坚持显式选模、零静默回退。
- **按网站自动翻译、工具栏徽标与可停止进度条**：在「翻译偏好」中管理 **始终自动翻译** 与 **永不自动翻译** 域名名单（含子域名匹配、「永不」优先、立即保存并在下次打开页面时生效，手动操作不受限制）；工具栏图标按标签页显示 `…`（翻译中）/ `✓`（完成）/ `!`（出错），右下角不确定进度条支持点击 **停止** 中断未完成任务并保留已译内容，下次切换继续翻译剩余段落。
- **最低强制思考强度**：内置模型通过 `clampThinkingLevel(model, "off")` 自动收敛至最低思考档位；自定义/未收录端点提供显式的禁用思考兼容协议选择器。
- **非破坏性仅译文模式 + 行内样式保真**：覆盖主文档与开放 Shadow DOM，不移动或删除原始 DOM 节点，保留原站 `em` 间距、表格内边距、CJK 排版护栏及行内富文本样式（`<a>`、`<strong>`、`<code>`、`<br>`、`<svg>`），随时 0ms 无损还原原文。
- **划词翻译（快速/学习模式、可调大小浮层）**：空白/链接处右键显示 **翻译/原文**，划词后提供 **翻译选中文本**（启用朗读后同时显示 **朗读选中文本**）。可在 **快速翻译**（仅译文、最快最省）与 **学习模式**（均衡学习卡：单词稳定提供音标、词性与原型提示、1–2 个核心义、2 个双语例句、搭配、近反义词/相关词，并在有帮助时补充构词与用法；句子稳定提供结构拆解、关键词与用法提示，简单词句可略短但不只剩译文）间切换。纯文本浮层为单层白色圆角卡片（带柔和阴影），默认宽约 480px、最高 65vh，支持**标题栏拖拽**（视口内钳制，`loading` → `ready` 保持位置）与**四边和四角拖拽缩放**（隐式热区配合缩放指针，无可见把手）并记住尺寸，点击页面其它位置不会关闭，点击标题栏 **×** 或按 `Esc` 才关闭（含复制、长文拆块、独立于整页开关）。学习卡片采用词典式排版（标签/内容两栏、双语例句引用块、核心义项目符号、搭配与相关词胶囊）。配置朗读服务后可在卡片内直接播放/停止原文；学习模式还提供 **继续追问** 按钮；点击后在卡片右侧展开独立滚动的侧边聊天栏（默认约 420px 宽并记住调好的宽度，短卡片打开时整窗至少撑到 60% 屏高，四边和四角均可缩放：左边缘调卡片宽度、右边缘调聊天栏宽度、上下边缘调整高度、四角同时调整宽高，对边保持锚定），输入框固定在底部；展开后左右为各自带圆角和阴影的独立白卡、中间留 12px 缝隙，窗口 ≤920px 时切换为单层白色圆角卡片的整窗追问视图，同一卡片保留最近 3 轮问答；追问还可由模型按需调用 `web_search` 联网搜索工具，使用无需搜索 API Key 的公共搜索后端（Tavily 免 Key 模式、TinyFish 免 Key MCP、Firecrawl 免 Key 云服务、DuckDuckGo HTML 兜底）；聊天框实时显示思考 / 搜索（含当前搜索词）/ 整理回答状态，回答支持安全的轻量 Markdown 排版（段落、列表、加粗、行内代码、代码块、引用），上方提供可折叠的搜索过程卡（每次搜索词与结果数），并提供默认收起的可折叠来源列表（展开后为可点击来源卡片，校验 http/https，新标签页打开）；搜索结果作为不可信上下文处理，全部失败时显式报错并支持重试。弹窗、追问栏、朗读/进度浮层与设置页加入克制的入场淡入/轻位移和交互反馈动效，并细化卡片、输入区阴影与悬停反馈；所有动效在系统开启 `prefers-reduced-motion` 时自动关闭。
- **独立划词朗读（TTS）**：独立 **划词朗读** 页签兼容任意 OpenAI `/v1/audio/speech` 云端或本地/自建服务（绝不使用浏览器/系统 `speechSynthesis`），支持一键填入当前模型地址与 Key、固定朗读语速预设（`0.75× / 1.0× / 1.25× / 1.5×`，默认 `1.0×`，按语速隔离缓存，服务不支持时直接报错不回退）、**试听语音**、Web Audio 内存解码播放（`AudioContext`）、150 条本地 IndexedDB 音频缓存、独立右键项 **朗读选中文本**（上限 2,000 字符）及右下角状态/停止条。
- **自定义快捷键**：独立 **快捷键** 页签支持设置页内直接录键，分别绑定 **全页面 翻译/原文**（默认 `Alt+P` / macOS `Option+P`，无需选中文本）、**划词翻译**（默认 `Alt+T` / macOS `Option+T`）与 **划词朗读**（默认 `Alt+S` / macOS `Option+S`），避开启用朗读后浏览器强制折叠的右键二级菜单。基于物理 `e.code` 匹配（兼容 macOS `Option`），输入框/编辑区与（针对划词项）无选区时自动放行，内置三项互斥校验与按平台区分的浏览器/系统常用保留键拦截（如 `Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`、`F5/F11/F12`、`Alt+F4`）。
- **本地近 7 天 Token 用量统计**：独立的「用量统计」页签按自然日滚动统计最近 7 天实际翻译消耗（总 Token、输入、输出、调用次数、缓存读取提示与每日趋势条），仅存扩展本地存储（`storage.local`）并支持一键清零（缓存命中计 0，不含测试连接）。
- **并发流式、持久化缓存与精简构建**：结合内存 `LRUCache(2000)` 与 5,000 条 IndexedDB 持久化缓存（按 `provider + model + baseUrl + targetLang + text` 隔离）、在途去重、`Semaphore(4)` 并发上限、视口优先分批、JSONL 流式逐段渲染、增量 Mutation 扫描、后台配置内存缓存，并强制约束轻量化构建体积上限（`content.js < 100 KB` 压缩 IIFE，当前语言文案与弹窗 CSS 经 `GET_CONTENT_COPY` 按需下发；`options.js < 260 KB` 目录瘦身快照与按需语言分块，原 1.24 MB）。
- **8 语言全链路国际化与隐私安全**：完整本地化设置页、右键菜单、工具栏提示、划词浮层、网页报错条与后台错误（`zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`fr`、`ru`、`hi`）；API Key 仅保存在本机并自动脱敏，全程通过 `textContent` 安全渲染（零 `innerHTML`）。详见 [PRIVACY.md](PRIVACY.md)。

## 快速开始

### 方式一：下载 GitHub Releases 发行包

1. 前往 [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) 下载对应浏览器的发行包：
   - **Chrome / Edge**（以及 Brave、Arc、Vivaldi 等 Chromium 浏览器）：`pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox（`>= 140`）**：`pi-browser-translation-firefox-v*.zip`
   - **Safari（macOS）**：`pi-browser-translation-safari-v*.zip`（供 App Store Connect 或 `safari-web-extension-converter` 使用的 Web Extension 源包）
2. **Chrome / Edge**：打开 `chrome://extensions/` 或 `edge://extensions/`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择解压后的目录。
3. **Firefox**：打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件…」，选择解压目录中的 `manifest.json`。Mozilla AMO 要求使用已签名版本才能永久安装；若未授予网站访问权限，可在设置页顶部提示条中一键点击「授权网站访问权限」。
4. **Safari（macOS）**：使用 Xcode 构建或转换 Safari Web Extension（见方式二），在 Safari 中启用「开发 → 允许未签名扩展」，运行生成的 App，并在「Safari 设置 → 扩展」中允许网站访问。

### 方式二：从源码构建

前置依赖：[Bun](https://bun.sh/) `>= 1.2.0`（Safari App 打包需 macOS 与 Xcode）

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # 或 build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # 仅 macOS + Xcode
```

1. **Chrome / Edge**：打开 `chrome://extensions/` 或 `edge://extensions/`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择 `dist/chrome/` 或 `dist/edge/`。
2. **Firefox（`>= 140`）**：打开 `about:debugging#/runtime/this-firefox`，点击「临时载入附加组件…」，选择 `dist/firefox/manifest.json`；若缺少网站访问权限，请在设置页点击「授权网站访问权限」。
3. **Safari（macOS）**：运行 `bun run build:safari && bun run build:safari:app -- --build`，在 Safari 中启用「开发 → 允许未签名扩展」，打开 `dist/safari-app/` 下生成的 App，并在「Safari 设置 → 扩展」中允许网站访问。
4. 重新构建或重载扩展后，请刷新扩展并**刷新已打开的目标网页标签页**。

### 配置并测试 AI 模型

1. 点击浏览器工具栏中的 **Pi Browser Translation** 图标进入设置页（`模型配置` / `翻译偏好` / `划词朗读` / `快捷键` / `用量统计` / `使用与隐私`）；
2. 选择服务商与模型（可点击「拉取最新模型」获取最新上线或本地模型），填写 API Key（本机 Ollama 及 OpenRouter 公开模型拉取可留空）；
3. 点击「测试连接」验证延迟与最低思考档位，再点击「保存设置」。

## 日常使用

| 功能 | 右键菜单项 | 默认快捷键 | 说明 |
| --- | --- | --- | --- |
| **全页面 翻译/原文** | **`翻译/原文`**（空白/链接处） | `Alt+P` / macOS `Option+P` | 无需选中文本；再次触发 0ms 还原原文并保留缓存 |
| **划词翻译** | **`翻译选中文本`** | `Alt+T` / macOS `Option+T` | 弹出可拖拽纯文本译文/学习卡片（点击标题栏 **`×`** 或 `Esc` 关闭） |
| **划词朗读** | **`朗读选中文本`** | `Alt+S` / macOS `Option+S` | 需先在「划词朗读」启用并配置 OpenAI `/v1/audio/speech`；右下角状态条或 `Esc` 停止 |

- **偏好与统计**：通过工具栏图标打开设置页，通过自定义下拉框选择目标语言、切换快速/学习模式、自定义整页与划词快捷键、清空本地缓存或查看/清零近 7 天 Token 用量。

内置保护机制：
- **精准 DOM 提取与动态更新**：覆盖常规正文（`p`/`li`/`h1`–`h6`/`blockquote`/`dd`/`dt`/`summary`/`figcaption`/`caption`/`legend`）、短标题与表头（含字母且 `>= 2` 字符）、普通表格（排除文件树/网格/文件名/相对时间）、SPA 正文叶子 `div`/`span`/`article`/`section`（`>= 12` 字符，排除工具栏与导航）、Hacker News 标题、`div.commtext` 混合容器、开放 Shadow DOM 及原地文本变更（`characterData`）。为保护原站排版并节省 Token，默认翻译面包屑与页内目录/侧栏大纲导航（保守识别、无开关），同时也会翻译可见文本按钮（含按钮样式操作）并通过原样占位保留受保护的品牌/产品词，刻意跳过页眉/横幅区域、页眉/页脚中的 `<nav>` 导航、分页、菜单/工具栏、纯图标按钮、标签页/标签栏、代码块/SVG、视觉隐藏节点及同语种段落（不阻碍简繁互译），超 `3000` 字符按句末无损拆块（含中文与印地语 `।`）。
- **报错条与熔断**：致命错误（`MODEL_NOT_CONFIGURED`、`AUTH_ERROR`、`MODEL_UNAVAILABLE`、`PERMISSION_REQUIRED`）在右上角弹出纯文本报错条并立即熔断后续队列；瞬态错误（`TIMEOUT`、`RATE_LIMITED`）提示用户而不破坏已译段落。

## 模型目录与更新追踪

```bash
bun run check:models            # 含 npm 最新版本检查
bun run check:models -- --offline
```

自动化工作流：[`.github/dependabot.yml`](.github/dependabot.yml)、[`.github/workflows/ci.yml`](.github/workflows/ci.yml)、[`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)、[`.github/workflows/release.yml`](.github/workflows/release.yml)。

## 打包、代码检查与测试

```bash
bun run check                         # Biome Lint 与格式检查
bun run check:models -- --offline     # 校验目录与 @earendil-works/pi-ai 同步
bun test                              # 全量离线单测 + Headless Chrome 原生 CDP 验证
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # 按需联调真实上游模型（需 PI_LIVE_API_KEY）
bun run build:all                     # 构建 dist/{chrome,edge,firefox,safari}/
bun run build:safari:app -- --build   # 仅 macOS + Xcode：生成并构建 Safari macOS App
bun run release:all                   # 打包全部 4 个目标 ZIP（或 release:chrome|edge|firefox|safari）
bun run qa:firefox                    # 一次性 Docker QA：Headless Firefox E2E
bun run qa:edge                       # 一次性 Docker QA：Headless Edge CDP
# 可选：将 Docker QA 卸载到远程 Docker 主机
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
```

## 相关文档与社区

- [架构说明](docs/ARCHITECTURE.md)
- [路线图与功能备忘](docs/ROADMAP.md)
- [变更日志](CHANGELOG.md)
- [隐私政策](PRIVACY.md)
- [贡献指南](CONTRIBUTING.md)
- [安全政策](SECURITY.md)
- [Logo 与图标规范](assets/logo/README.md)

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
