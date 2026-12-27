<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation Logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>零本地常驻服务、隐私优先的 Chrome MV3 网页仅译文翻译扩展</strong><br />
  扩展内直连 <code>@earendil-works/pi-ai</code> · 39+ 官方服务商 · 最低强制思考档位 · 保留原排版与行内样式 · 0ms 无损还原原文
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 种语言" />
</p>

<p align="center">
  <a href="README.md">English</a> | 简体中文 | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## 效果预览

| 网页仅译文阅读 | 极简单栏设置页 |
| :---: | :---: |
| ![网页翻译效果预览](assets/screenshots/bilingual-preview.png) | ![Pi Browser Translation 设置页](assets/screenshots/options-zh.png) |

## 核心特性

- **彻底零本地常驻服务**：无需本机 HTTP 桥接端口、`pi` CLI 或后台守护进程；Chrome MV3 Service Worker 直接打包 `@earendil-works/pi-ai` 浏览器子包，安装即用。
- **完整同步官方 `@earendil-works/pi-ai` 目录 + 按需拉取最新模型**：动态加载全部浏览器可用的 API Key 对话服务商（**39 个内置服务商 / 1,400+ 模型**），并支持 `custom-openai` / `custom-anthropic` / `custom-google` 自定义端点（Ollama / LM Studio / 自建网关）。点击「拉取最新模型」即可按需请求 `/models`，置顶高亮新模型并缓存至本地（零后台轮询）。
- **精简单套设置与自定义下拉框**：居中单栏 4 页签（`模型配置` / `翻译偏好` / `用量统计` / `使用与隐私`），服务商与模型采用可搜索下拉选择器，目标语言采用无原生 `<select>` 的自定义下拉框，支持可折叠 Base URL、连接测试与未保存提醒，坚持显式选模、零静默回退。
- **最低强制思考强度**：内置模型通过 `clampThinkingLevel(model, "off")` 自动收敛至最低思考档位；自定义/未收录端点提供显式的禁用思考兼容协议选择器。
- **非破坏性仅译文模式 + 行内样式保真**：覆盖主文档与开放 Shadow DOM，不移动或删除原始 DOM 节点，保留原站 `em` 间距、表格内边距、CJK 排版护栏及行内富文本样式（`<a>`、`<strong>`、`<code>`、`<br>`、`<svg>`），随时 0ms 无损还原原文。
- **互斥右键划词翻译**：保持零二级菜单——空白/链接处右键仅显示 **翻译/原文**，划词后仅显示 **翻译选中文本**，在选区附近弹出纯文本浮层（支持复制、关闭、`Esc`/点击外部关闭、长文拆块，且独立于整页翻译开关）。
- **本地近 7 天 Token 用量统计**：独立的「用量统计」页签按自然日滚动统计最近 7 天实际翻译消耗（总 Token、输入、输出、调用次数、缓存读取提示与每日趋势条），仅存 `chrome.storage.local` 并支持一键清零（缓存命中计 0，不含测试连接）。
- **并发流式、持久化缓存与精简构建**：结合内存 `LRUCache(2000)` 与 5,000 条 IndexedDB 持久化缓存（按 `provider + model + baseUrl + targetLang + text` 隔离）、在途去重、`Semaphore(4)` 并发上限、视口优先分批、JSONL 流式逐段渲染、增量 Mutation 扫描、后台配置内存缓存与构建期目录瘦身（`options.js` 从 1.24 MB 降至 ~320 KB）。
- **8 语言全链路国际化与隐私安全**：完整本地化设置页、右键菜单、工具栏提示、划词浮层、网页报错条与后台错误（`zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`fr`、`ru`、`hi`）；API Key 仅保存在本机并自动脱敏，全程通过 `textContent` 安全渲染（零 `innerHTML`）。详见 [PRIVACY.md](PRIVACY.md)。

## 快速开始

### 方式一：下载 GitHub Releases 发行包

1. 前往 [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) 下载最新 `pi-browser-translation-chrome-v*.zip` 并解压；
2. 打开 `chrome://extensions/` 并开启「开发者模式」；
3. 点击「加载已解压的扩展程序」，选择解压后的目录。

### 方式二：从源码构建

前置依赖：[Bun](https://bun.sh/) `>= 1.2.0`

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

1. 打开 `chrome://extensions/` 并开启「开发者模式」；
2. 点击「加载已解压的扩展程序」，选择仓库的 `dist/chrome/` 目录；
3. 重新构建或重载扩展后，请刷新扩展并**刷新已打开的目标网页标签页**。

### 配置并测试 AI 模型

1. 点击 Chrome 工具栏中的 **Pi Browser Translation** 图标进入设置页（`模型配置` / `翻译偏好` / `用量统计` / `使用与隐私`）；
2. 选择服务商与模型（可点击「拉取最新模型」获取最新上线或本地模型），填写 API Key（本机 Ollama 及 OpenRouter 公开模型拉取可留空）；
3. 点击「测试连接」验证延迟与最低思考档位，再点击「保存设置」。

## 日常使用

- **整页翻译开关**：在空白或链接处右键点击 **`翻译/原文`**（再次点击 0ms 还原原文并保留缓存）。
- **划词右键翻译**：选中任意单词、句子或长段落后右键点击 **`翻译选中文本`**，即可在选区附近弹出轻量纯文本译文卡片。
- **偏好与统计**：通过工具栏图标打开设置页，通过自定义下拉框选择目标语言、清空本地缓存或查看/清零近 7 天 Token 用量。

内置保护机制：
- **精准 DOM 提取与动态更新**：覆盖常规正文（`p`/`li`/`h1`–`h6`/`blockquote`/`dd`/`dt`/`summary`/`figcaption`/`caption`/`legend`）、短标题与表头（含字母且 `>= 2` 字符）、普通表格（排除文件树/网格/文件名/相对时间）、SPA 正文叶子 `div`/`span`/`article`/`section`（`>= 12` 字符，排除工具栏与导航）、Hacker News 标题、`div.commtext` 混合容器、开放 Shadow DOM 及原地文本变更（`characterData`）。自动跳过代码块/SVG、视觉隐藏节点、面包屑、纯控件项及同语种段落（不阻碍简繁互译），超 `3000` 字符按句末无损拆块（含中文与印地语 `।`）。
- **报错条与熔断**：致命错误（`MODEL_NOT_CONFIGURED`、`AUTH_ERROR`、`MODEL_UNAVAILABLE`）在右上角弹出纯文本报错条并立即熔断后续队列；瞬态错误（`TIMEOUT`、`RATE_LIMITED`）提示用户而不破坏已译段落。

## 模型目录与更新追踪

```bash
bun run check:models            # 含 npm 最新版本检查
bun run check:models -- --offline
```

自动化工作流：[`.github/dependabot.yml`](.github/dependabot.yml)、[`.github/workflows/ci.yml`](.github/workflows/ci.yml)、[`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)、[`.github/workflows/release.yml`](.github/workflows/release.yml)。

## 打包、代码检查与测试

```bash
bun run check                 # Biome Lint 与格式检查
bun test                      # 全量离线单测 + Headless Chrome 原生 CDP 验证
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live             # 按需联调真实上游模型（需 PI_LIVE_API_KEY）
bun run release:chrome        # 打包 dist/pi-browser-translation-chrome-v<version>.zip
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
