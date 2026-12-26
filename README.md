# Pi Browser Translation

轻量网页纯文本双语翻译系统（零第三方 npm 依赖 · 免密钥本地回环桥接 · 显式选模 / 最低强制思考 · 双语 / 仅译文 0ms 无损切换 · 纯右键菜单 · Chrome MV3 首发）。

> 当前状态：Wave 1（Chrome MV3）核心能力与离线门禁 `W01–W11` 已完成；验收与后续阶段状态见 [初始化任务总览](docs/tasks/activate/2026-12-26-init/README.md)。

## 核心特性

- **零第三方 npm 依赖**：根 `package.json` 的 `dependencies` / `devDependencies` 为空，无需 `node_modules` 即可运行桥接、构建扩展与执行全部离线测试；仅依赖本机 Bun 原生能力与全局 `pi` CLI。
- **免密钥本地回环安全边界**：桥接仅监听 `127.0.0.1`，通过严格 `Host` 校验 + 固定请求头 `X-Pi-Bridge: 1` + 扩展 `Origin` 白名单（四层防护）拦截恶意网页、CSRF 与 DNS Rebinding，无需配置共享密钥。
- **显式选模 + 最低强制思考**：设置页从本机 `pi --list-models` 已认证模型列表中由用户**显式选择任意可用模型**（无预选默认模型、无静默回退）；桥接固定传入 `--thinking off`，支持 `off` 的模型彻底关闭思考，强制推理模型由本机 Pi 自动收敛至最低支持档位。
- **非破坏性双显示模式**：支持「双语对照」与「仅译文（覆盖原文）」，通过纯 CSS 0ms 无损切换，不移动或删除原始 DOM 节点，兼容 React / Vue 等 SPA 页面，并自动还原原始字号与行高。
- **纯右键菜单触发，零全局快捷键**：不注册任何 `commands` 全局快捷键，页面翻译启停与显示模式切换统一收口在网页右键菜单 `Pi 网页翻译`；点击工具栏扩展图标直接打开设置页。
- **Chrome MV3 Wave 1 首发**：共享 `extension/core/` 为浏览器无关实现，通过薄适配层接入 Chrome MV3；当前仅交付 Chrome。

## 环境要求

- macOS（`launchd` 后台自启仅支持 macOS）
- Bun `1.3+`
- Node.js（全局 `pi` CLI 的 shebang 依赖 `node`）
- 全局安装的 `pi` CLI，且已配置至少一个已认证的 Provider 凭据（`pi --list-models` 能列出可用模型）
- Google Chrome（用于加载未打包的 Chrome MV3 扩展）

## 快速开始

### 1. 启动本地桥接服务

```bash
bun run bridge
```

默认监听 `http://127.0.0.1:18923`（可用环境变量 `PI_BRIDGE_PORT` 覆盖，范围 `1024–65535`）。

若本机开启 Clash 等代理且使用国内模型渠道，建议清除代理环境变量后启动，避免回环或国内渠道异常：

```bash
env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY bun run bridge
```

### 2. 构建 Chrome MV3 扩展

```bash
bun run build:chrome
```

产物输出至 `dist/chrome/`（包含 `manifest.json`、`background.js`、`content.js`、`options.html`、`options.js` 与 `icons/`，可直接作为未打包扩展加载）。

### 3. 在 Chrome 中加载未打包扩展

1. 打开 `chrome://extensions/` 并开启「开发者模式」；
2. 点击「加载已解压的扩展程序」，选择仓库的 `dist/chrome/` 目录；
3. 若之前已加载过扩展或重新构建过产物，请在 `chrome://extensions/` 点击刷新，并**刷新已打开的网页标签页**使新的 Content Script 生效。

### 4. 配置模型与显示模式

1. 点击 Chrome 工具栏中的扩展图标，直接打开设置页；
2. 在「诊断与版本协同」卡片确认连接正常，核对 `extensionVersion`（扩展版本）、`bridgeVersion`、`protocolVersion: 1` 与 `piVersion`（本机 Pi 版本）等信息；
3. 在「翻译模型」下拉框中**显式选择任意一个本机 `pi --list-models` 已认证的可用模型**（不会预选默认模型；模型不可用时直接报错，不会静默切换其他模型）；
4. 选择显示模式：`双语对照` 或 `仅译文（覆盖原文）`，按需调整目标语言；
5. 点击「保存设置」。

## 日常使用

在任意网页正文或空白处点击右键，进入父级菜单 `Pi 网页翻译`：

- `开启 / 隐藏当前页翻译`：按当前设置开启或隐藏当前页翻译；
- `双语对照`：原文下方追加带左边框的译文（默认模式）；
- `仅译文（覆盖原文）`：纯 CSS 隐藏原文、仅显示译文，0ms 实时切换且不重新请求翻译；
- `打开翻译设置…`：跳转到扩展设置页。

说明：

- **`仅译文（覆盖原文）` 的纯文本权衡**：该模式通过纯 CSS 隐藏原文，不移动、不删除任何原始节点。启用期间，段落内的行内 `<a>` 链接会随原文一起被隐藏；切回 `双语对照` 或使用 `开启 / 隐藏当前页翻译` 隐藏翻译后，原始内容与链接将 100% 完整恢复。
- **报错条与熔断**：任何错误都会在页面右上角显示纯文本报错条（含「打开设置」入口）。其中致命错误（模型未选、模型不可用、模型无效、鉴权失败、来源被拒、桥接不可达）会立即熔断当前标签页的后续队列并复位未完成节点，避免刷屏与无效重试风暴；瞬态错误（请求超时、上游错误）仅清理该失败批次的 `pending` 状态，不熔断队列、不丢弃已译内容。按提示切换到可用模型后重新触发翻译即可恢复。
- **跳过规则**：代码块、行内代码及 `pre` / `code` 等默认不翻译；目标语言为中文时纯中文段落自动跳过，避免无效模型调用。

## macOS `launchd` 后台自启（可选）

```bash
bun run install:launchd
```

脚本会自动探测当前机器上 `bun`、`pi`、`node` 的绝对路径并生成 `launchd` plist（默认输出至 `~/Library/LaunchAgents/local.pi.browser.translator.plist`），在 `PATH` 中补全 `pi`（如 `~/.npm-global/bin`）、`node`（如 `/usr/local/bin`）与 `bun`（如 `~/.bun/bin`）所在目录，解决 `launchd` 精简 `PATH` 导致找不到 `pi` 的问题。plist 中不包含任何密钥、API Key 或预置模型，默认直连（不注入代理环境变量）。

常用参数：

- `--dry-run`：仅打印或校验生成的 plist，不写入真实 LaunchAgents 目录；
- `--out <path>`：指定输出路径（常与 `--dry-run` 配合离线校验）；
- `--port <port>`：覆盖桥接监听端口（默认 `18923`）；
- `--allowed-origins <origins>`：写入本机 `PI_ALLOWED_ORIGINS` 以锁定扩展 Origin / ID；
- `--proxy <url>`：为海外模型 Provider 写入 `HTTP_PROXY` / `HTTPS_PROXY`（国内渠道建议保持默认直连；也可改用 `~/.pi/agent/settings.json` 的 `httpProxy` 配置）。

加载、重启与卸载：

```bash
# 加载并启动（RunAtLoad）
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.pi.browser.translator.plist

# 修改配置或更新代码后重启
launchctl kickstart -k gui/$(id -u)/local.pi.browser.translator

# 卸载
launchctl bootout gui/$(id -u)/local.pi.browser.translator
```

日志写入 `~/.cache/pi-browser-translation/bridge.out.log` 与 `~/.cache/pi-browser-translation/bridge.err.log`。生成的 `*.plist` 已被 `.gitignore` 忽略，不会入库。

## 安全与按机锁定扩展 ID

桥接固定仅绑定 `127.0.0.1`，所有业务请求必须同时满足：

- `Host` 严格等于 `127.0.0.1:<port>`（防 DNS Rebinding）；
- 携带固定非秘密自定义头 `X-Pi-Bridge: 1`（非 CORS 简单请求，强制预检）；
- `Origin` 命中扩展白名单：默认仅允许 `chrome-extension:` 来源，`http://`、`https://`、`file:` 与 `null` 一律拒绝；
- `POST /translate` 必须携带合法扩展 `Origin` 且 `Content-Type: application/json`；无 `Origin` 的本地 `GET` 须携带 `X-Pi-Bridge: 1` 且 `Sec-Fetch-Site` 不为 `cross-site` / `same-site`。

扩展端不存储任何 LLM API Key，网页正文仅经 `stdin` 传入私有 `0o700` 沙箱中的 `pi --print` 子进程；译文与报错信息仅通过 `textContent` 写入。

若需在单台机器上进一步锁定唯一 Chrome 扩展 ID（未打包扩展的 ID 可能因机器或加载路径不同而变化，请以 `chrome://extensions/` 显示的 ID 为准）：

```bash
# 直接运行桥接时锁定单个扩展 ID（自动映射为 chrome-extension://<id>）
PI_ALLOWED_EXT_ID=<chrome-extension-id> bun run bridge

# 或使用完整 Origin（支持逗号分隔多个）
PI_ALLOWED_ORIGINS=chrome-extension://<chrome-extension-id> bun run bridge

# 生成 launchd plist 时按本机锁定
bun run install:launchd --allowed-origins chrome-extension://<chrome-extension-id>
```

> 扩展 ID、`PI_ALLOWED_ORIGINS` 与生成的 `*.plist` 均属本机配置，**不要提交到 Git**。

## 跨设备私有 Git 维护与升级流程

仓库通过私有 Git 在多台个人 Mac 之间维护，每台机器独立生成 plist 并加载本机扩展：

1. `git pull` 拉取最新代码；
2. 运行 `bun run build:chrome` 重新构建 `dist/chrome/`；
3. 打开 `chrome://extensions/` 刷新/重新加载未打包扩展，并刷新已打开的目标网页；
4. 若设置页诊断卡片提示 `bridgeVersion` 版本漂移（同协议版本）或 `protocolVersion` 不匹配，重启 `launchd` 后台桥接（`launchctl kickstart -k gui/$(id -u)/local.pi.browser.translator`）；如仓库路径或工具路径变化，重新执行 `bun run install:launchd`。

设置页会自动对比扩展与桥接的版本/协议：同协议版本下的版本漂移给出非阻塞提醒，`protocolVersion` 不匹配给出明确不兼容告警，避免「扩展已更新但后台桥接未重启」的静默兼容问题。

## 版本管理与发版流程

- 根 `package.json`（`private: true`、零 `dependencies` / `devDependencies`）是 SemVer 版本号唯一真源（SSOT）；
- 构建时 `scripts/build-extension.ts` 自动将版本注入 `dist/chrome/manifest.json`：核心 `MAJOR.MINOR.PATCH` 写入 `version`，预发版完整 SemVer 写入 `version_name`；
- 产品发版日志记录在 [CHANGELOG.md](CHANGELOG.md)（遵循 Keep a Changelog），独立于任务设计修订记录 `docs/tasks/activate/2026-12-26-init/changelog/`；
- 打包发布归档：

```bash
bun run release:chrome
```

会在构建 `dist/chrome/` 的同时生成 `dist/pi-browser-translation-chrome-v<version>.zip`（`dist/` 与 `*.zip` 已被 `.gitignore` 忽略，不入库）。

- 验收完成后使用带注释的 Git Tag 标记版本：

```bash
git tag -a v<version> -m "v<version>: Chrome MV3 release"
```

## 测试与验证

全离线门禁测试（`W01–W11`，零联网、零模型费用、零 `node_modules`）：

```bash
bun test
```

如需跳过 `W11` 的本机 Headless Chrome CDP 测试（例如当前环境未安装 Chrome）：

```bash
PI_SKIP_BROWSER_TEST=1 bun test
```

按需真机 `pi --print` 联调测试（默认在 `bun test` 中自动跳过；会调用真实模型并可能产生费用；建议清除代理变量后执行）：

```bash
bun run test:live
```

## 相关文档

- [产品 Logo 与图标规范](assets/logo/README.md)
- [变更日志](CHANGELOG.md)
- [后续路线与功能备忘](docs/ROADMAP.md)
- [任务索引](docs/tasks/README.md)
- [初始化任务总览与契约](docs/tasks/activate/2026-12-26-init/README.md)
