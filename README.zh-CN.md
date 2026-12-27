<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation Logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>零本地常驻服务、隐私优先的 Chrome MV3 网页双语翻译扩展</strong><br />
  扩展内直连 <code>@earendil-works/pi-ai</code> · 39+ 官方服务商 · 最低强制思考档位 · 0ms 双语 / 仅译文无损切换
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 种语言" />
</p>

<p align="center">
  <a href="README.md">English</a> | 简体中文
</p>

---

## 效果预览

| 双语网页阅读 | 极简单栏设置页 |
| :---: | :---: |
| ![网页双语翻译效果预览](assets/screenshots/bilingual-preview.png) | ![Pi Browser Translation 设置页](assets/screenshots/options-zh.png) |

## 核心特性

- **彻底零本地常驻服务**：无需运行任何本机 HTTP 桥接端口、`pi` CLI 或后台守护进程；Chrome MV3 Service Worker 内直接打包 `@earendil-works/pi-ai` 浏览器子包，安装即用。
- **完整同步官方 `@earendil-works/pi-ai` 目录 + 按需拉取最新模型**：直接从 `@earendil-works/pi-ai/providers/all` 动态加载全部浏览器可用的 API Key 对话服务商（当前 **39 个内置服务商 / 1,400+ 模型**，涵盖 MiniMax、DeepSeek、Moonshot / Kimi、Z.AI、Qwen、蚂蚁百灵 Ant Ling、Xiaomi MiMo、OpenAI、Anthropic、Google Gemini、Vertex AI Express、OpenRouter、Vercel AI Gateway、Azure OpenAI、GitHub Copilot、Hugging Face、xAI、Groq、Mistral、Meta、Together、Fireworks、Cerebras、NVIDIA NIM、Baseten、OpenCode、Pi Radius、Cloudflare Workers AI），并支持 `custom-openai` / `custom-anthropic` / `custom-google` 自定义端点（兼容 Ollama / LM Studio / 自建网关）。点击「拉取最新模型」即可按需请求 `/models`，置顶高亮未收录新模型并缓存至本地（零后台轮询）。
- **单套简洁 AI 配置**：居中单栏设置页配合可搜索下拉选择器管理「服务商 + 模型 + API Key + 可折叠 Base URL」，支持连接测试与未保存变更提醒；坚持显式选模、零静默回退。
- **最低强制思考强度**：内置模型通过 `@earendil-works/pi-ai/models` 的 `clampThinkingLevel(model, "off")` 自动收敛至最低思考档位（支持 `off` 的直接关闭思考，强制推理模型钳位至 `low` 等最低档）；自定义/未收录端点提供显式的禁用思考兼容协议选择器。
- **非破坏性双显示模式**：支持「双语对照」与「仅译文（覆盖原文）」，纯 CSS 0ms 无损切换，不移动或删除原始 DOM 节点，兼容 React / Vue 等现代 SPA 并完整保留行内 `<a>` 链接。
- **并发流式渲染与模型隔离持久化缓存**：结合内存 `LRUCache(2000)` 与 5,000 条 IndexedDB 持久化缓存（按 `provider + model + baseUrl + targetLang + text` 严格隔离，支持设置页一键清空）、跨批次在途去重、`Semaphore(4)` 并发上限、视口优先分批与基于 `runtime.connect` 的 JSONL 流式逐段渲染。
- **极简右键菜单与 8 语言全链路国际化**：不注册全局 `commands` 快捷键，网页右键仅保留一键 **翻译/原文** 切换按钮；支持 **8 种语言**（简体中文、繁體中文、English、日本語、한국어、Français、Русский、हिन्दी）同步本地化设置页、右键菜单、工具栏提示、网页报错条与后台错误消息。
- **隐私与 XSS 安全**：API Key 仅保存在本机 `chrome.storage.local` 并在报错信息中自动脱敏；Service Worker 直连用户配置的服务商端点，零第三方云端中转；译文与错误浮层全程通过 `textContent` 写入（零 `innerHTML`）。详见 [PRIVACY.md](PRIVACY.md)。

## 快速开始

### 方式一：直接下载 GitHub Releases 发行包

1. 前往 [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) 下载最新 `pi-browser-translation-chrome-v*.zip` 并解压；
2. 打开 `chrome://extensions/` 并开启「开发者模式」；
3. 点击「加载已解压的扩展程序」，选择解压后的目录即可。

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
3. 后续重新构建或重载扩展后，请在 `chrome://extensions/` 点击刷新，并**刷新已打开的目标网页标签页**使 Content Script 生效。

### 配置并测试 AI 模型

1. 点击 Chrome 工具栏中的 **Pi Browser Translation** 图标进入设置页（顶部胶囊导航：`模型配置` / `翻译偏好` / `使用与隐私`）；
2. 选择服务商与模型（可点击「拉取最新模型」获取最新上线或本地 Ollama / 自建网关模型，或手动指定模型 ID），填写 API Key（本机 Ollama 及 OpenRouter 公开模型拉取可留空）；
3. 点击「测试连接」验证延迟与最低思考档位，确认后点击「保存设置」。

## 日常使用

在任意网页正文或空白处点击右键，选择 **`翻译/原文`** 即可启停当前标签页翻译（再次点击 0ms 还原原文并保留已译缓存）。显示模式（`双语对照` / `仅译文`）、目标语言与缓存管理均位于工具栏图标打开的设置页。

内置保护机制：
- **智能 DOM 提取与排版适配**：自动跳过 `pre`/`code`/`svg`、视觉隐藏节点（`.sr-only`、`1px` 裁剪等）、面包屑、纯按钮列表项、短文本与纯数字标点，并清理子级 `aria-hidden`/`tooltip` 计数噪声；支持正文表格单元格（跳过文件目录树）、Hacker News 首页标题及 `div.commtext` 等混合容器首段裸文本；双语模式自动收敛标题字号并对 `flex` 横向容器安全换行，替换模式兜底紧凑行高；对同语种段落自动跳过（不阻碍简繁中文互译），超过 `3000` 字符的长段落自动按句末无损拆块（含中文与印地语句号 `।`）并重组。
- **报错条与熔断**：未配置模型（`MODEL_NOT_CONFIGURED`）、鉴权失败（`AUTH_ERROR`）或模型不可用（`MODEL_UNAVAILABLE`）时，右上角弹出纯文本报错条并立即熔断后续队列；瞬态错误（如 `TIMEOUT`、`RATE_LIMITED`）弹出提示而不破坏已译段落。

## 模型目录与 `@earendil-works/pi-ai` 更新追踪

本地与 CI 均可执行目录巡检，核对 `@earendil-works/pi-ai` 版本、内置快照日期、前后端 Provider 一致性及 npm 最新版本：

```bash
bun run check:models            # 含 npm 最新版本检查
bun run check:models -- --offline
```

内置 GitHub 自动化工作流：
- [`.github/dependabot.yml`](.github/dependabot.yml)：定期检查 npm 依赖与 GitHub Actions 更新；
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml)：每次 push 与 PR 自动执行 Biome 检查、离线单测、目录巡检与 Chrome MV3 构建；
- [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)：每周检测 `@earendil-works/pi-ai` 新版本并维护唯一追踪 Issue；
- [`.github/workflows/release.yml`](.github/workflows/release.yml)：推送 `v*` tag 时自动校验、打包 zip 与 SHA-256 校验文件并发布 GitHub Release。

## 打包、代码检查与测试

```bash
# Biome Lint 与格式检查
bun run check

# 全量离线单测 + Headless Chrome 原生 CDP 真实引擎验证
bun test

# 仅离线单测（无本机 Chrome 环境）
PI_SKIP_BROWSER_TEST=1 bun test

# 按需运行真实上游模型联调测试（需设置 PI_LIVE_API_KEY）
bun run test:live

# 打包发布归档（生成 dist/pi-browser-translation-chrome-v<version>.zip）
bun run release:chrome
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
