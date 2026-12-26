# Pi Browser Translation

轻量网页纯文本双语翻译浏览器扩展（Chrome MV3 首发 · 扩展内直连 `@earendil-works/pi-ai` 多协议模型 · **零本地常驻服务** · 多 Profile 一键切换 · 最低强制思考 · 双语 / 仅译文 0ms 无损切换 · 纯右键菜单）。

> 当前架构：纯浏览器扩展方案（参见 [2026-12-27-direct-pi-ai 方案说明](docs/tasks/activate/2026-12-27-direct-pi-ai/SPEC.md)）；早期本地桥接设计已归档至 [2026-12-26-init](docs/tasks/archive/2026-12-26-init/README.md)。

## 核心特性

- **彻底零本地常驻服务**：无需运行任何本机 HTTP 桥接端口、`pi` CLI 或 `launchd` 后台进程；Chrome MV3 Service Worker 内直接打包 `@earendil-works/pi-ai` 浏览器子包，开箱即用。
- **多协议内置服务商 + 自定义端点**：内置 20 个浏览器安全 Provider（MiniMax CN/Global、DeepSeek、Moonshot CN/Global、Z.AI CN/Global、Qwen CN、Xiaomi、OpenAI、Anthropic、Google Gemini、OpenRouter、xAI、Groq、Mistral、Together、Fireworks、Cerebras、NVIDIA），并支持 `custom-openai` / `custom-anthropic` / `custom-google` 自定义 Base URL（兼容 Ollama / LM Studio / 自建网关）。
- **多 Profile 管理与一键切换**：支持在设置页保存多套「服务商 + 模型 + API Key + 可选 Base URL」配置方案，既可在设置页一键切换，也可直接在网页右键菜单 `Pi 网页翻译 → 切换模型配置` 中热切；坚持显式选模、零静默回退。
- **最低强制思考强度**：通过 `@earendil-works/pi-ai/models` 的 `clampThinkingLevel(model, "off")` 自动将每次翻译收敛至该模型最低支持档位（支持 `off` 的模型彻底关闭思考，强制推理模型自动钳位至 `low` 等最低档）。
- **非破坏性双显示模式**：支持「双语对照」与「仅译文（覆盖原文）」，纯 CSS 0ms 无损切换，不移动或删除原始 DOM 节点，兼容 React / Vue 等 SPA 页面并自动还原原字号行高。
- **纯右键菜单触发，零全局快捷键**：不注册任何 `commands` 全局快捷键，全部页面操作收口于网页右键菜单 `Pi 网页翻译`，点击工具栏图标直达设置页。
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

### 3. 添加并测试模型配置（Profile）

1. 点击 Chrome 工具栏中的扩展图标，直达设置页；
2. 在「新建模型配置」表单填写配置名称、选择服务商与具体模型（或切换为自定义模型 ID）、填写 API Key（自定义本机 Ollama 端点可留空）；
3. 点击「测试此配置」验证连通性、延迟与最低思考档位，再点击「保存并启用」；
4. 如需多模型/多渠道备用，点击「+ 新建配置」继续添加更多 Profile。

## 日常使用

在任意网页正文或空白处点击右键，打开 `Pi 网页翻译`：

- `开启 / 隐藏当前页翻译`：启停当前页翻译（隐藏时 0ms 还原原文并保留已译缓存）；
- `双语对照` / `仅译文（覆盖原文）`：0ms 无损切换显示模式（纯文本替换期间段内 `<a>` 链接随原文隐藏，切回双语对照或隐藏翻译后 100% 恢复）；
- `切换模型配置`：在已保存的多套 Profile 间直接一键切换，并与设置页实时同步；
- `打开翻译设置…`：跳转扩展设置页。

内置保护机制：
- **智能过滤与拆块**：自动跳过 `pre`/`code`/`svg`/隐藏节点/短文本/纯数字标点；目标语言为中文时自动跳过纯中文段落；超过 `3000` 字符的长段落自动按句末无损拆块并在翻译完成后重组为单个译文节点。
- **报错条与熔断**：当未配置 Profile（`PROFILE_NOT_CONFIGURED`）、鉴权失败（`AUTH_ERROR`）或模型不可用（`MODEL_UNAVAILABLE`）时，页面右上角弹出纯文本报错条并立即熔断后续队列；瞬态错误（如 `TIMEOUT`、`RATE_LIMITED`）弹出报错条而不破坏已译内容。
- **Profile 隔离缓存与并发控制**：Service Worker 内置 `LRUCache(2000)`（按 `profileId + provider/model + baseUrl + targetLang + text` 严格隔离，切换 Profile 不串缓存）与 `Semaphore(2)` 并发上限。

## 打包发布与版本管理

- 根 [package.json](package.json) 为版本号唯一真源（SSOT），产品发版记录在 [CHANGELOG.md](CHANGELOG.md)；
- 打包发布归档（生成 `dist/pi-browser-translation-chrome-v<version>.zip`，已由 `.gitignore` 忽略）：

```bash
bun run release:chrome
```

## 测试与验证

运行全量离线测试套件（含 `@earendil-works/pi-ai` 本地模拟 HTTP 协议测试、多 Profile 核心单测、构建/静态边界/断链检查以及 Headless Chrome 原生 CDP 真实引擎验证）：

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

- [当前纯扩展直连方案契约](docs/tasks/activate/2026-12-27-direct-pi-ai/SPEC.md)
- [产品 Logo 与图标规范](assets/logo/README.md)
- [变更日志](CHANGELOG.md)
- [后续路线与功能备忘](docs/ROADMAP.md)
- [任务索引](docs/tasks/README.md)
