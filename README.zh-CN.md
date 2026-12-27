# Pi Browser Translation

[English](README.md) | 简体中文

轻量网页纯文本双语翻译浏览器扩展（Chrome MV3 首发 · 扩展内直连 `@earendil-works/pi-ai` 多协议模型 · **零本地常驻服务** · 最低强制思考 · 双语 / 仅译文 0ms 无损切换 · 纯右键菜单）。

> 当前架构：纯浏览器扩展方案（参见 [2026-12-27-direct-pi-ai 方案说明（已归档）](docs/tasks/archive/2026-12-27-direct-pi-ai/SPEC.md)）；早期本地桥接设计已归档至 [2026-12-26-init](docs/tasks/archive/2026-12-26-init/README.md)。

## 核心特性

- **彻底零本地常驻服务**：无需运行任何本机 HTTP 桥接端口、`pi` CLI 或 `launchd` 后台进程；Chrome MV3 Service Worker 内直接打包 `@earendil-works/pi-ai` 浏览器子包，开箱即用。
- **完整同步官方 `@earendil-works/pi-ai` 供应商目录 + 按需拉取最新模型**：直接从 `@earendil-works/pi-ai/providers/all` 动态加载全部浏览器可用的 API Key 对话服务商（当前共 **39 个内置服务商** / **1400+ 模型**，涵盖 MiniMax CN/Global、DeepSeek、Moonshot CN/Global、Kimi For Coding、Z.AI CN/Global、Qwen Token Plan 团队/个人及国内/国际版、蚂蚁百灵 Ant Ling、Xiaomi MiMo 及各区 Token Plan、OpenAI、Anthropic、Google Gemini、Google Vertex AI Express、OpenRouter、Vercel AI Gateway、Azure OpenAI、GitHub Copilot、Hugging Face、xAI、Groq、Mistral、Meta、Together、Fireworks、Cerebras、NVIDIA NIM、Baseten、OpenCode Zen/Go、Pi Radius、Cloudflare Workers AI），并支持 `custom-openai` / `custom-anthropic` / `custom-google` 自定义 Base URL（兼容 Ollama / LM Studio / 自建网关）。在设置页点击「拉取最新模型」即可直接请求所选厂商的 `/models` 接口，置顶高亮新发布的未收录模型，并缓存至本机 `chrome.storage.local`（零后台静默轮询）。
- **单套简洁 AI 配置**：在居中单栏设置页中通过自定义可搜索下拉选择器直接配置「服务商 + 模型 + API Key + 可折叠 Base URL」，支持连接测试与未保存变更提示；坚持显式选模、零静默回退。
- **最低强制思考强度**：通过 `@earendil-works/pi-ai/models` 的 `clampThinkingLevel(model, "off")` 自动将每次翻译收敛至该模型最低支持档位（支持 `off` 的模型彻底关闭思考，强制推理模型自动钳位至 `low` 等最低档）。
- **非破坏性双显示模式**：支持「双语对照」与「仅译文（覆盖原文）」，纯 CSS 0ms 无损切换，不移动或删除原始 DOM 节点，兼容 React / Vue 等 SPA 页面并自动还原原字号行高。
- **极简右键菜单与 8 语言全链路国际化**：不注册任何 `commands` 全局快捷键，网页右键菜单仅保留一键切换按钮；支持 **8 种目标翻译语言**（简体中文、繁體中文、English、日本語、한국어、Français、Русский、हिन्दी），保存目标语言后同步切换设置页界面、右键菜单、工具栏提示、网页端报错浮层及后台错误信息语言，并内置 Chrome 原生 `_locales` 资源。
- **隐私与安全**：API Key 仅保存在本机浏览器 `chrome.storage.local`，由 Service Worker 直连用户配置的服务商端点，零第三方云端中转；译文与报错信息全程经 `textContent` 写入（零 `innerHTML`），错误回显自动对 API Key 脱敏。

## 快速开始

### 1. 安装依赖并构建 Chrome MV3 扩展

```bash
bun install
bun run build:chrome
```

构建产物输出至 `dist/chrome/`（`content.js` 保持纯轻量 IIFE 不含模型 SDK，`options.js` 仅含轻量模型目录数据，`background.js` 打包 `@earendil-works/pi-ai` 浏览器运行时）。

### 2. 在 Chrome 中加载未打包扩展

1. 打开 `chrome://extensions/` 并开启「开发者模式」；
2. 点击「加载已解压的扩展程序」，选择仓库的 `dist/chrome/` 目录；
3. 若后续重新构建或重载了扩展，请在 `chrome://extensions/` 点击刷新，并**刷新已打开的目标网页标签页**使 Content Script 生效。

### 3. 配置并测试 AI 模型

1. 点击 Chrome 工具栏中的扩展图标，直达设置页（顶部胶囊导航：`模型配置` / `翻译偏好` / `使用与隐私`）；
2. 在「模型配置」选择服务商与具体模型（可点击「拉取最新模型」直接从当前接口获取最新或本机模型，或手动输入自定义模型 ID）、填写 API Key（自定义本机 Ollama 端点及 OpenRouter 公开拉取模型列表可留空）；
3. 点击「测试连接」验证连通性、延迟与最低思考档位，再点击「保存设置」生效。

## 日常使用

在任意网页正文或空白处点击右键，点击 **`翻译/原文`** 即可启停当前页翻译（再次点击时 0ms 还原原文并保留已译缓存）。显示模式（`双语对照` / `仅译文（覆盖原文）`）、目标语言及模型配置全部通过工具栏图标打开的设置页统一管理（纯文本替换期间段内 `<a>` 链接随原文隐藏，切回双语对照或隐藏翻译后 100% 恢复）。

内置保护机制：
- **智能过滤、扩展覆盖与排版适配**：自动跳过 `pre`/`code`/`svg`/视觉裁剪隐藏节点（`.sr-only`、`1px` 裁剪等）/面包屑与纯按钮列表项/短文本/纯数字标点，并清理子级 `aria-hidden`/`tooltip` 计数噪声；同时覆盖正文表格单元格（跳过文件目录树表格）、Hacker News 首页标题及 `div.commtext` 等混合容器首段裸文本（就地插入，不破坏子段）；双语模式自动收敛标题字号并对 `flex` 横向容器安全换行，替换模式兜底紧凑行高；对简/繁中文（不阻碍简繁互译）、日语、韩语、俄语及印地语自动跳过同语种段落；超过 `3000` 字符的长段落自动按句末无损拆块（含中文与印地语句号 `।`）并在翻译完成后重组为单个译文节点。
- **报错条与熔断**：当未配置模型（`MODEL_NOT_CONFIGURED`）、鉴权失败（`AUTH_ERROR`）或模型不可用（`MODEL_UNAVAILABLE`）时，页面右上角弹出纯文本报错条并立即熔断后续队列；瞬态错误（如 `TIMEOUT`、`RATE_LIMITED`）弹出报错条而不破坏已译内容。
- **模型隔离持久化缓存、流式与并发控制**：Service Worker 内置内存 `LRUCache(2000)` 与 IndexedDB 持久化 LRU 缓存（`5000` 条，可在设置页一键清空），按 `provider/model + baseUrl + targetLang + text` 严格隔离；支持跨批次在途去重、`Semaphore(4)` 并发上限、视口优先并发分批（首包 `5` 条、后续 `10` 条、单页 `3` 路并行）与基于 `runtime.connect` 的 JSONL 流式逐段渲染；自定义/未收录模型支持显式选择禁用思考兼容协议。

## 模型目录与 `@earendil-works/pi-ai` 更新追踪

- **本地 / CI 目录巡检**：检查当前已安装的 `@earendil-works/pi-ai` 版本、内置目录快照日期、前后端 Provider 清单一致性、上游新增 Provider 以及 npm 最新版本：

```bash
bun run check:models            # 含 npm 最新版本检查
bun run check:models -- --offline
```

- **GitHub 自动化工作流**：
  - [`.github/dependabot.yml`](.github/dependabot.yml)：每周自动检查 npm 依赖与 GitHub Actions 更新；
  - [`.github/workflows/ci.yml`](.github/workflows/ci.yml)：每次 push 与 PR 自动执行离线测试、模型目录一致性巡检与 Chrome MV3 构建；
  - [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)：每周定时检测 `@earendil-works/pi-ai` 新版本，发现更新时自动创建或更新唯一追踪 Issue 并附带同步命令。

## 打包发布与版本管理

- 根 [package.json](package.json) 为版本号唯一真源（SSOT），产品发版记录在 [CHANGELOG.md](CHANGELOG.md)；
- 打包发布归档（生成 `dist/pi-browser-translation-chrome-v<version>.zip`，已由 `.gitignore` 忽略）：

```bash
bun run release:chrome
```

## 测试与验证

运行全量离线测试套件（含 `@earendil-works/pi-ai` 本地模拟 HTTP 协议测试、核心单测、构建/静态边界/断链检查以及 Headless Chrome 原生 CDP 真实引擎验证）：

```bash
bun test
```

跳过本机 Headless Chrome CDP 测试（无 Chrome 环境）：

```bash
PI_SKIP_BROWSER_TEST=1 bun test
```

按需执行真实上游 `@earendil-works/pi-ai` 联调测试（默认在 `bun test` 中跳过；需设置 `PI_LIVE_API_KEY` 或本机已有 `~/.pi/agent/auth.json`）：

```bash
env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY bun run test:live
```

## 相关文档

- [当前纯扩展直连方案契约（已归档）](docs/tasks/archive/2026-12-27-direct-pi-ai/SPEC.md)
- [产品 Logo 与图标规范](assets/logo/README.md)
- [变更日志](CHANGELOG.md)
- [后续路线与功能备忘](docs/ROADMAP.md)
- [任务索引](docs/tasks/README.md)
