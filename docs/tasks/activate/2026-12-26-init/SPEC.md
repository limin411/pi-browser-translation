# Pi Browser Translation 总契约与架构决策（DRAFT · r2）

[总览](README.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [计划与验收](PLAN.md) · [最新修订 r2](changelog/r2.md) · [任务索引](../../README.md)

**2026-12-26 · DRAFT r2（待复核拍板后冻结实施；子模块契约下钻至 [specs/bridge.md](specs/bridge.md) 与 [specs/extension.md](specs/extension.md)，分阶段路线与验收门禁见 [PLAN.md](PLAN.md)）。**

---

## 1. 架构决策（轻量 ADR）

| ID | 决策结论 | 理由（Why）与备选取舍 |
|---|---|---|
| **D01** | **按需 `pi --print` 无状态子进程桥接**：服务层仅用 Bun 原生 API 调用全局 `pi` CLI，单批跑完即退出；不引入 `@earendil-works/*` SDK 或常驻 RPC 进程池 | 零 SDK 版本漂移、闲时零 Agent 内存；本机实测 `pi` 离线冷启动仅 `~0.19s`（`P1`），配合 20 段/3000 字大微批完全满足低频阅读体验（备选 RPC 池可省 200ms 但增加保活、状态漂移与重启复杂度） |
| **D02** | **多浏览器 Core/Adapter 分层，Wave 1 仅交付 Chrome**：扩展拆为浏览器无关 `extension/core/` 与薄适配层 `extension/adapters/<target>/`；本轮仅实现 `adapters/chrome/` | 彻底避免将 `chrome.*` 写死在业务逻辑里导致日后适配 Firefox/Safari 时分叉拷贝；同时严守 YAGNI，不为未实现的浏览器写空壳适配代码 |
| **D03** | **零第三方依赖 `Bun.build` 装配**：`extension/core/` 按 ES Modules 编写（便于 `bun test` 直接单测），由 `scripts/build-extension.ts` 调用本机 Bun 内置 `Bun.build` 装配输出 `dist/chrome/` | MV3 `content_scripts` 不直接支持 ESM `import`（`P7`）；采用内置 `Bun.build` 既保持 `0` 第三方依赖与 `0` 打包框架维护成本，又实现 Core 跨浏览器复用与模块化单测（备选单文件裸写无法优雅解耦多浏览器与单测） |
| **D04** | **本机高速模型路由与默认离线目录**：优先支持 `PI_MODEL="provider/model-id"` 单变量（禁止仅设 `PI_PROVIDER` 不设 `PI_MODEL`），本机默认推荐 `minimax-cn/MiniMax-M3.1-Flash` 或 `deepseek/deepseek-flash`，并默认开启 `PI_OFFLINE=1` | 本机未配置 `google` 凭据且未设默认模型时 `pi` 会落到重型 `deepseek/deepseek-v4-pro`（`P3`）；本机 `models-store.json` 已缓存两渠道目录，开启 `PI_OFFLINE=1` 可避免每次子进程触发远端目录刷新 |
| **D05** | **私有沙箱与完整 Prompt Injection 封锁**：子进程锁定在私有 `0o700` 空目录（默认 `~/.cache/pi-browser-translation/sandbox`），强制开启 10 项隔离标志 + `--thinking off`；网页待译 JSON 仅经 `stdin` XML 围栏传入，命令行以 `--` 分隔固定英文短指令 | 规避共享 `/tmp` 预创建风险、`ARG_MAX`、`ps` 泄露与 `-`/`@`/`/` 误解析；补齐 `r1` 遗漏的 `--no-themes`、`--no-approve` 及 `stdin` 与消息间换行分隔（`P4`） |
| **D06** | **常量时间 Token 鉴权 + 多浏览器 Origin 策略**：仅监听 `127.0.0.1`，所有业务请求强制 `timingSafeEqual` 校验 `>=16` 位 `X-Bridge-Token`；若请求携带 `Origin` 则严格匹配允许的扩展 Origin 白名单（Wave 1 允许 `chrome-extension://`，支持 `PI_ALLOWED_ORIGINS` 锁定 ID），严拒任意 `http://`/`https://` 网页来源；`GET /health` 在 `X-Bridge-Token` 合法且非 `cross-site` 时兼容无 `Origin` | 修正 `r1` 硬编码 `chrome-extension://` 且对 Chrome MV3 `GET /health` 可能省略 `Origin` 误返 `403` 的隐患（`P7`），同时为未来 `moz-extension://` / `safari-web-extension://` 留配置位 |
| **D07** | **大微批聚合 + 预过滤 + 竞态安全渲染**：前端按 `<=20 段` / `<=3000 字符` / `180ms` 窗口打包，新增单段超长保护、隐藏节点与目标语言（如目标简体中文时跳过纯中文段落）预过滤；关闭翻译或切换语言时清空待发队列并丢弃过期在途响应；译文仅用 `textContent` 写入 `.pi-trans-node` | 降低无效子进程拉起与 token 浪费，防止超长单段触发超时/输出截断与关闭后脏写 DOM，全程杜绝 XSS |
| **D08** | **内存 LRU 缓存 + 同步 Seam 预留 SQLite**：Wave 1 采用内存 `LRUCache(2000)` + `Semaphore(2)`，并将缓存操作收口在 `bridge/cache.ts` 接口后 | 零状态文件即开即用；后续若需跨重启持久化缓存，可直接替换为 Bun 原生 `bun:sqlite` 而不改动业务层 |
| **D09** | **本机 `launchd` 路径自动生成与代理分离**：提供 `scripts/install-launchd.ts` 动态探测本机 `bun`、`pi`、`node` 绝对路径生成 plist；`launchd` 默认不注入代理变量 | 彻底根治本机 `pi` 位于 `~/.npm-global/bin` 导致 `launchd` 启动失败（`P2`）；本机直连 `deepseek`/`minimax-cn` 不依赖 Clash，海外模型按需通过 `~/.pi/agent/settings.json` `httpProxy` 或 plist 配置（`P6`） |

---

## 2. 本机环境与平台硬约束（已实测）

以下 8 条约束均核对自本机运行环境与 Pi `1.11.0` 发行包源码，是子契约与离线验收的直接依据：

- **`P1` · 运行时基线与冷启动耗时**：macOS `27.2.1`（`arm64`）、Bun `1.3.14`（`/Users/lijiamin/.bun/bin/bun`）、Node `v24.16.0`（`/usr/local/bin/node`）、Pi `1.11.0`（`/Users/lijiamin/.npm-global/bin/pi`）、Google Chrome `159.0.8154.113`，端口 `18923` 空闲；实测 `pi --version` 为 `0.21s`，全封锁离线模式启动仅 `0.19s`（SDK 初始化 `~26ms`）。
- **`P2` · `launchd` 精简 `PATH` 陷阱**：本机 `pi` 位于 `~/.npm-global/bin/pi` 且 shebang 为 `#!/usr/bin/env node`（依赖 `/usr/local/bin/node`）；macOS `launchd` 默认 `PATH` 仅 `/usr/bin:/bin:/usr/sbin:/sbin`，必须显式包含 `~/.npm-global/bin`、`/usr/local/bin` 与 `~/.bun/bin`（并传绝对 `PI_BIN`）。
- **`P3` · 本机就绪模型渠道与默认路由**：`pi auth check` 实测就绪渠道仅 `deepseek`（`deepseek-flash`、`deepseek-v4-pro`）与 `minimax-cn`（`MiniMax-M3.1-Flash`、`DeepSeek-Flash`、`MiniMax-M4-Highspeed` 等共 7 个），**无 `google` 凭据**；`~/.pi/agent/settings.json` 未设 `defaultModel` 时，实测默认选中重型 `deepseek/deepseek-v4-pro`；本机 `~/.pi/agent/.extensions-config/subagent.json` 已选定 `routineModel: "minimax-cn/MiniMax-M3.1-Flash"`；`models-store.json` 已缓存两渠道目录，支持 `PI_OFFLINE=1`。
- **`P4` · Pi `1.11.0` CLI 解析细节（`dist/main.js` · `dist/cli/args.js` · `dist/cli/initial-message.js`）**：① `--provider` 无 `--model` 直接报错退出（`exit 1`）；② `settings.json` 含 `"defaultProjectTrust": "ask"`，须传 `--no-approve` 与 `--no-themes`；③ `buildInitialMessage` 将 `stdinContent` 与首个位置参数直接 `parts.join("")` 无分隔拼接，且 `--print` 若后接非 `-` 参数会消费为消息，须显式在消息前加 `\n\n` 与 `--` 分隔符；④ `--system-prompt` 经 `resolvePromptInput` 会先 `existsSync` 检查路径，含多行文本可安全按字面处理。
- **`P5` · Bun `1.3.14` 子进程超时信号行为（已实测）**：`Bun.spawn` 传入 `signal: AbortSignal.timeout(ms)` 到期时向子进程发送 `SIGTERM` 并使 `proc.exited` **正常 resolve 为 `143`**（`proc.killed === true`、`proc.signalCode === "SIGTERM"`），**不会抛异常**；超时判断必须检查 `timeoutSignal.aborted` 并返回 HTTP `504`。
- **`P6` · 代理隔离特性（`dist/core/http-dispatcher.js` · `scutil --proxy`）**：本机 Clash Verge 开启系统与终端代理 `127.0.0.1:7890`，`ExceptionsList` 已排除 `127.0.0.1`/`localhost`（Chrome 访问回环桥接不被劫持）；`pi` 基于 `undici.EnvHttpProxyAgent`，仅读 `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` 或 `settings.json` `httpProxy`，不读 macOS 系统代理，`launchd` 不会继承 shell 代理环境变量。
- **`P7` · Chrome MV3 通信与模块加载约束**：网页上下文受 HTTPS Mixed Content 与 Local Network Access / PNA 拦截，必须经扩展 Service Worker + `host_permissions: ["http://127.0.0.1/*"]` 转发；MV3 具备 `host_permissions` 时 `POST` 携带 `Origin: chrome-extension://<id>`，而 `GET` 可能省略 `Origin`；Content Script 不直接支持 ESM `import`，须输出单文件 `iife`。
- **`P8` · 多浏览器协议差异（演进边界）**：Chromium 系（Chrome/Edge/Brave/Arc/`ego lite`）用 `chrome.*` + `chrome-extension://`；Firefox 用 `browser.*` + `moz-extension://` + `browser_specific_settings.gecko`；Safari 用 `safari-web-extension://` + Xcode 原生宿主。全部差异隔离在 `extension/adapters/<target>/` 与 Bridge Origin 白名单。

```mermaid
flowchart LR
    Page["Web Page DOM"] <-->|"extract + textContent inject"| CoreC["extension/core (Content + Batcher)"]
    CoreC <-->|"BrowserAdapter.messaging"| ChromeA["extension/adapters/chrome (MV3)"]
    Opt["Options UI (core + chrome)"] <-->|"BrowserAdapter.storage/messaging"| ChromeA
    ChromeA -->|"HTTP 127.0.0.1:18923 + X-Bridge-Token"| Bridge["bridge/ (Bun Zero-Dep Server)"]
    Bridge -->|"LRU Cache / Semaphore(2)"| Runner["bridge/pi-runner.ts"]
    Runner -->|"stdin JSON + EOF (0o700 sandbox)"| Pi["Local pi 1.11.0 --print"]
```

---

## 3. 全局不变量与子契约入口

1. **零第三方依赖不变量**：仓库不引入任何外部 npm 运行时包或打包框架（无 `node_modules` 即可完成构建、运行与全量 `bun test`）。
2. **Core 零浏览器耦合不变量**：`extension/core/**` 严禁直接引用 `chrome.*` 或 `browser.*` 全局对象，全部宿主能力通过 `BrowserAdapter` 注入。
3. **安全与隐私不变量**：桥接服务仅绑定 `127.0.0.1`；拒绝任意网页 `Origin`；网页文本仅走 `stdin` 管道、严禁拼接进 CLI 参数；前端译文仅用 `textContent` 写入，严禁 `innerHTML`；扩展端不存储任何 LLM API Key。
4. **分阶段子契约（单一真源）**：
   - **S1 · 本地桥接与自启契约** → [specs/bridge.md](specs/bridge.md)
   - **S2 · 跨浏览器 Core 与 Chrome MV3 扩展契约** → [specs/extension.md](specs/extension.md)

---

## 4. 显式非目标与后续阶段边界（Wave 2+）

- **Wave 1 明确不做**：
  - 不实现 Firefox、Safari、Edge 独立适配目录与打包产物（仅在 Core/Adapter 与 Bridge Origin 策略中保持零改造扩展位；注：Chromium 系如 Edge / `ego lite` 理论上可直接加载 `dist/chrome/`，但不作为 Wave 1 验收范围）；
  - 不引入常驻 `pi --mode rpc` 长连接池或 `@earendil-works/*` SDK 依赖；
  - 不引入 `bun:sqlite` 持久化缓存（留到 Wave 2 按需切换 `bridge/cache.ts` 实现）；
  - 不实现整页 HTML 富文本标签保真重写、划词浮窗翻译、PDF/Canvas OCR、快捷键云同步或 Chrome Web Store 上架打包。
- **Wave 2+ 按需演进**：新增 `extension/adapters/firefox/`（`browser.*` Promise 适配 + `moz-extension://` Origin 配置）、Safari Web Extension 包装、`bun:sqlite` 持久化缓存与站点级自动翻译白名单。
