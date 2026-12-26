# Pi Browser Translation 总契约与架构决策（DRAFT · r9）

[总览](README.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [计划与验收](PLAN.md) · [Logo 规范](assets/logo/README.md) · [交互原型 v1](prototype/v1/README.md) · [最新修订 r9](changelog/r9.md) · [任务索引](../../README.md)

**2026-12-26 · DRAFT r9（首版 Wave 1 同时适配 Google Chrome `159` 与 `ego lite` `0.6.5.39` / Chromium `158`；待复核拍板后冻结实施；子模块契约下钻至 [specs/bridge.md](specs/bridge.md) 与 [specs/extension.md](specs/extension.md)，分阶段路线、授权测试模型与验收门禁见 [PLAN.md](PLAN.md)）。**

---

## 1. 架构决策（轻量 ADR）

| ID | 决策结论 | 理由（Why）与备选取舍 |
|---|---|---|
| **D01** | **按需 `pi --print` 无状态子进程桥接**：服务层仅用 Bun 原生 API 调用全局 `pi` CLI，单批跑完即退出；不引入 `@earendil-works/*` SDK 或常驻 RPC 进程池 | 零 SDK 版本漂移、闲时零 Agent 内存；本机实测 `pi` 离线冷启动仅 `~0.19s`（`P1`），配合 20 段/3000 字大微批满足低频阅读体验 |
| **D02** | **多浏览器 Core/Adapter 分层，Wave 1 共享 Chromium MV3 适配层同时交付 Chrome 与 `ego lite`**：扩展拆为浏览器无关 `extension/core/` 与薄适配层 `extension/adapters/<target>/`；本轮以单一 `extension/adapters/chrome/` 共享适配 **Google Chrome `159` 与 `ego lite` `0.6.5.39`（Chromium `158`）**（`--target chrome` 与 `--target ego` 共用同一份适配源码，不复制冗余 `adapters/ego/` 目录） | 避免将 `chrome.*` 写死在业务逻辑里导致日后适配 Firefox/Safari 时分叉拷贝；同时遵循 DRY / YAGNI，两者同属 Chromium MV3（`chrome.*` + `chrome-extension://` + `chrome://extensions/`），无需双份维护代码，仅在构建别名、基线版本与双浏览器真机验收中显式覆盖 `ego lite` 差异 |
| **D03** | **零第三方依赖 `Bun.build` 装配**：`extension/core/` 按 ES Modules 编写（便于 `bun test` 直接单测），由 `scripts/build-extension.ts` 调用本机 Bun 内置 `Bun.build` 装配输出 `dist/chrome/` | MV3 `content_scripts` 不直接支持 ESM `import`（`P7`）；采用内置 `Bun.build` 既保持 `0` 第三方依赖，又实现 Core 跨浏览器复用与模块化单测 |
| **D04** | **设置页强制显式选定具体模型，严禁隐式默认与静默回退**：桥接新增 `GET /models` 返回本机 `pi --list-models` 已认证模型；`POST /translate` **必须携带具体 `model`（`provider/model-id`）**，无服务端隐式默认模型；模型未选或不可用时直返结构化错误码，**绝不静默切换其他模型**；默认开启 `PI_OFFLINE=1` 复用已缓存目录 | 避免误落入重型默认推理模型（如本机默认 `deepseek/deepseek-v4-pro`，`P3`）造成高耗与慢响应；让用户可在设置页无重启自由切换模型，并对故障有明确预期 |
| **D05** | **思考强度强制锁定最低支持档位**：桥接每次调用 `pi --print` 固定传入 `--thinking off`，不向扩展开放思考档位配置，并拒绝请求 `model` 包含 `:` 思考后缀 | 本机全量 9 个可用模型实测确认（`P3`）：Pi `1.11.0` 通过 `clampThinkingLevel` 将 `--thinking off` 自动收敛至各模型最低支持档位（支持 `off` 则关思考，强制推理模型则自动钳位至 `low`），兼顾全模型兼容与最低延迟/成本 |
| **D06** | **私有沙箱与完整 Prompt Injection 封锁**：子进程锁定在私有 `0o700` 空目录（默认 `~/.cache/pi-browser-translation/sandbox`），强制开启 10 项隔离标志 + `--provider <p> --model <m> --thinking off`；网页正文仅经 `stdin` XML 围栏传入（转义 `<segments_json` / `</segments_json`），`targetLang` 单行白名单校验后拼入定稿英文 `--system-prompt`（见 [specs/bridge.md §4](specs/bridge.md#4-pi---print-子进程调用契约d05--d06--p3p5)），命令行以 `--` 分隔固定英文短指令 | 规避共享 `/tmp` 预创建风险、`ARG_MAX`、`ps` 泄露与 `-`/`@`/`/` 误解析；精确拆分 `--provider` 与 `--model` 同时消除模糊匹配与模型 ID 含 `/` 的歧义（`P4`） |
| **D07** | **免共享密钥的零配置回环安全边界（`Host` + `X-Pi-Bridge: 1` + 扩展 `Origin` 白名单）**：仅监听 `127.0.0.1`；所有业务请求必须携带固定非秘密头 `X-Pi-Bridge: 1` 且 `Host` 严格等于 `127.0.0.1:<port>`；`POST` 必带合法扩展 `Origin` 且 `Content-Type: application/json`，`GET` 带 `Origin` 必严校、无 `Origin` 时须 `Sec-Fetch-Site` 非 `cross-site`/`same-site`；可选 `PI_ALLOWED_ORIGINS` 锁定扩展 ID | 个人单用户 Mac 上同用户本地进程原本就能直调 `pi` 与读 `~/.pi/agent/auth.json`，手工复制共享密钥对本地进程无增量安全性却大幅增加配置摩擦；针对真正的恶意网页/CSRF/DNS Rebinding 风险，固定自定义头触发强制 CORS 预检 + 不可伪造 `Origin` + `Host` 锁死已提供等价防护 |
| **D08** | **极简双显示模式（非破坏性 CSS 无损覆盖）+ 报错条熔断**：支持 `bilingual`（双语对照，默认固定左边框样式）与 `replace`（仅译文覆盖原文）；**严禁破坏性覆盖或移动原节点**（防 React/Vue `removeChild` 崩溃），仅在元素末位追加 `.pi-trans-node`、记录原始计算字号/行高（`--pi-orig-fs`/`--pi-orig-lh`），由 `html[data-pi-display-mode]` 纯 CSS 控制显隐并通过 `storage.onChanged` 0ms 无损热切；致命错误弹出右上角纯 `textContent` 报错条并立即熔断队列 | 兼顾精读对照与快速扫读；在保持纯文本低成本/零 XSS 架构的同时避免 SPA 白屏；纯文本权衡（`replace` 模式下段内 `<a>` 随原文隐藏，切回双语或关闭翻译 100% 恢复）透明可逆 |
| **D09** | **纯右键菜单交互，不注册任何全局快捷键**：移除 `manifest.json` 的 `commands` 声明；页面翻译启停与「双语对照 / 仅译文」切换统一收口在网页右键菜单父级项 `Pi 网页翻译` 下，点击工具栏扩展图标直接打开设置页 | 彻底消除 macOS 快捷键（如 `Option+T` 死键 `†`）与系统/网页编辑冲突；`contextMenus` 为 Chrome / Firefox / Safari 通用原生 WebExtension API，契合多浏览器演进 |
| **D10** | **模型隔离内存 LRU 缓存 + 同步 Seam 预留 SQLite**：Wave 1 采用内存 `LRUCache(2000)` + `Semaphore(2)`，缓存键严格包含 `model`（`${modelId}::${targetLang}::${text}`），收口于 `bridge/cache.ts` | 防止在设置页切换模型后错误命中旧模型缓存；后续可零依赖切换至 Bun 内置 `bun:sqlite` 而不改动业务层 |
| **D11** | **本机 `launchd` 路径自动生成与零密钥自启**：`scripts/install-launchd.ts` 动态探测本机 `bun`/`pi`/`node` 绝对路径生成 plist，无需配置模型或密钥变量；默认不注代理 | 彻底根治本机 `pi` 位于 `~/.npm-global/bin` 导致自启失败（`P2`），开箱即用；国内渠道直连更稳，海外模型按需走 `settings.json` `httpProxy`（`P6`） |

---

## 2. 本机环境与平台硬约束（已实测）

以下 8 条约束均核对自本机运行环境与 Pi `1.11.0` 发行包源码，是子契约与离线验收的直接依据：

- **`P1` · 运行时基线与冷启动耗时**：macOS `27.2.1`（`arm64`）、Bun `1.3.14`（`/Users/lijiamin/.bun/bin/bun`）、Node `v24.16.0`（`/usr/local/bin/node`）、Pi `1.11.0`（`/Users/lijiamin/.npm-global/bin/pi`）、Google Chrome `159.0.8154.113`、`ego lite` `0.6.5.39`（`com.citrolabs.ego.lite`，`arm64`，修订 `f850e695c1669b09ecc7179b4e104f9acd7296b2`，内核 **Chromium `158`** / `V8 15.8.62.31`），端口 `18923` 空闲；实测 `pi --version` 为 `0.21s`，全封锁离线模式启动仅 `0.19s`（SDK 初始化 `~26ms`）。
- **`P2` · `launchd` 精简 `PATH` 陷阱**：本机 `pi` 位于 `~/.npm-global/bin/pi` 且 shebang 为 `#!/usr/bin/env node`（依赖 `/usr/local/bin/node`）；macOS `launchd` 默认 `PATH` 仅 `/usr/bin:/bin:/usr/sbin:/sbin`，必须显式包含 `~/.npm-global/bin`、`/usr/local/bin` 与 `~/.bun/bin`（并传绝对 `PI_BIN`）。
- **`P3` · 本机就绪模型与思考强度实测**：`pi --list-models` 仅输出已配置凭据的可用模型（本机为 `deepseek` 2 个 + `minimax-cn` 7 个，共 9 个，无 `google`）；全量实测 `--thinking off` 经 Pi `clampThinkingLevel` 自动收敛到最低档位：`deepseek/{deepseek-flash,deepseek-v4-pro}` 与 `minimax-cn/{MiniMax-M2.7,MiniMax-M2.7-highspeed,MiniMax-M3}` 生效为 `off`，`minimax-cn/{DeepSeek-Flash,MiniMax-M3.1-Flash,MiniMax-M4,MiniMax-M4-Highspeed}` 自动钳位为 `low`（零报错）；`models-store.json` 已缓存两渠道目录，支持 `PI_OFFLINE=1`。*注（`r6` 测试验证授权）*：用户已授权测试验证阶段不限预算调用 `minimax-cn/MiniMax-M3.1-Flash`（仅限测试验证，不改变 `D04` 无生产默认模型契约；范围与记录要求见 [PLAN.md §4](PLAN.md#4-真机冒烟s01s06与验收记录模板)）。
- **`P4` · Pi `1.11.0` CLI 解析与零回退实测（`dist/main.js` · `args.js` · `initial-message.js` · `list-models.js`）**：① 显式传入不存在或无凭据的 `--model` 直接 `exit 1`，**不会静默回退**到其他模型；② `--provider` 须与 `--model` 成对使用，且 `--provider <p> --model <m>` 可精确解析含 `/` 的模型 ID；③ `settings.json` 含 `"defaultProjectTrust": "ask"`，须传 `--no-approve` 与 `--no-themes`；④ `buildInitialMessage` 将 `stdinContent` 与首个位置参数直接 `parts.join("")` 无分隔拼接，须显式加 `\n\n` 与 `--` 分隔符。
- **`P5` · Bun `1.3.14` 子进程超时信号行为（已实测）**：`Bun.spawn` 传入 `signal: AbortSignal.timeout(ms)` 到期时向子进程发送 `SIGTERM` 并使 `proc.exited` **正常 resolve 为 `143`**（`proc.killed === true`、`proc.signalCode === "SIGTERM"`），**不会抛异常**；超时判断必须检查 `timeoutSignal.aborted` 并返回 HTTP `504`。
- **`P6` · 代理隔离特性（`dist/core/http-dispatcher.js` · `scutil --proxy`）**：本机 Clash Verge 开启系统与终端代理 `127.0.0.1:7890`，`ExceptionsList` 已排除 `127.0.0.1`/`localhost`（Chrome / `ego lite` 访问回环桥接不被劫持）；`pi` 基于 `undici.EnvHttpProxyAgent`，仅读环境变量或 `settings.json` `httpProxy`，不读 macOS 系统代理，`launchd` 不继承 shell 代理。
- **`P7` · Chromium MV3 通信与模块加载约束（Chrome `159` + `ego lite` `0.6.5.39`）**：网页上下文受 HTTPS Mixed Content 与 Local Network Access / PNA 拦截，必须经扩展 Service Worker + `host_permissions: ["http://127.0.0.1/*"]` 转发；MV3 具备 `host_permissions` 时 `POST` 携带 `Origin: chrome-extension://<id>`，而 `GET` 可能省略 `Origin`；Content Script 不直接支持 ESM `import`，须输出单文件 `iife`。**兼容基线**：因 `ego lite` 内核为 **Chromium `158`**（落后 Chrome `159` 一个主版本），不得依赖 Chrome `159` 独有 API（若声明 `minimum_chrome_version` 须 `<= "158"`）。
- **`P8` · `ego lite` 实测宿主行为与多浏览器协议边界**：
  - **`ego lite` `0.6.5.39`（已实测）**：① 内部 WebUI 仍走 **`chrome://version/` 与 `chrome://extensions/`**（`ego://version`、`ego://extensions` 均报 `net::ERR_UNKNOWN_URL_SCHEME`）；② `navigator.userAgent` 伪装标准 `Chrome/158.0.0.0`（不含 `ego` 标识）且 `navigator.userAgentData` 为 `null`，运行时不可靠 UA 区分 Chrome 与 `ego lite`（故 `adapter.meta.browserName` 诚实取 `"chromium"`）；③ 两个浏览器各自维护独立 `storage.local`，且加载未签名扩展时可能生成**不同 `chrome-extension://<id>`**——同时锁定双端 ID 必须使用逗号分隔的 `PI_ALLOWED_ORIGINS`，不可仅设单值 `PI_ALLOWED_EXT_ID`；④ `ego lite` 的工具栏图标点击、右键菜单渲染、Service Worker `Origin` 与 PNA 行为须在 `S4` 真机冒烟逐项实测确认。
  - **跨内核演进边界**：Chromium 系（Chrome/`ego lite`/Edge/Brave/Arc）用 `chrome.*` + `chrome-extension://`；Firefox 用 `browser.*` + `moz-extension://` + `browser_specific_settings.gecko`；Safari 用 `safari-web-extension://` + Xcode 原生宿主。全部差异（含 `contextMenus`）隔离在 `extension/adapters/<target>/` 与 Bridge Origin 白名单。

```mermaid
flowchart LR
    Page["Web Page DOM (Bilingual / Replace + Error Banner)"] <-->|"extract / non-destructive CSS / circuit-break"| CoreC["extension/core (Content + Batcher)"]
    Menu["Right-Click Context Menu"] -->|"toggle / bilingual / replace / options"| ChromeA["extension/adapters/chrome (Chrome + ego MV3)"]
    CoreC <-->|"BrowserAdapter.messaging + storage.onChanged"| ChromeA
    Opt["Settings UI (Port + Model + Display Mode)"] <-->|"GET /models & storage"| ChromeA
    ChromeA -->|"127.0.0.1:18923 + Host/Origin/X-Pi-Bridge"| Bridge["bridge/ (Bun Zero-Dep Server)"]
    Bridge -->|"GET /models (cached list-models)"| Models["bridge/models.ts"]
    Bridge -->|"Model-Scoped LRU / Semaphore(2)"| Runner["bridge/pi-runner.ts"]
    Runner -->|"--provider p --model m --thinking off (0o700)"| Pi["Local pi 1.11.0 --print"]
```

---

## 3. 全局不变量与子契约入口

1. **零第三方依赖不变量**：仓库不引入任何外部 npm 运行时包或打包框架（无 `node_modules` 即可完成构建、运行与全量 `bun test`）。
2. **Core 零浏览器耦合不变量**：`extension/core/**` 严禁直接引用 `chrome.*` 或 `browser.*` 全局对象，全部宿主能力通过 `BrowserAdapter` 注入。
3. **显式模型与最低思考不变量**：翻译链路不存在隐式默认模型或静默回退；任何请求均必须指定明确模型且强制锁定 `--thinking off` 最低支持档位；模型不可用时必须向当前网页呈现可见报错并阻断无效重试风暴。
4. **DOM 非破坏性与零快捷键不变量**：严禁覆写或移动网页原始子节点（`replace` 模式仅经纯 CSS 无损隐藏，未译/失败段落始终保留原文）；不声明任何 `commands` 全局快捷键。
5. **安全与隐私不变量**：桥接服务仅绑定 `127.0.0.1`（面向个人单用户本机使用）；严格校验 `Host`、`X-Pi-Bridge: 1` 与扩展 `Origin`，拒绝任意网页来源；网页文本仅走 `stdin` 管道、严禁拼接进 CLI 参数；前端译文与报错条仅用 `textContent` 写入，严禁 `innerHTML`；扩展端不存储任何 LLM API Key。
6. **分阶段子契约（单一真源）**：
   - **S1 · 本地桥接与自启契约** → [specs/bridge.md](specs/bridge.md)
   - **S2 · 跨浏览器 Core 与 Chromium MV3（Chrome + `ego lite`）扩展契约** → [specs/extension.md](specs/extension.md)

---

## 4. 显式非目标与后续阶段边界（Wave 2+）

- **Wave 1 明确不做**：
  - 不注册任何全局快捷键（`commands`），仅用网页右键菜单与工具栏图标入口；
  - 不提供多套译文视觉样式/调色盘/自定义 CSS（双语模式固定左边框样式，聚焦极简双显示模式）；
  - 不面向多人共享主机或局域网/远程暴露服务（故不引入手工共享密钥机制）；
  - 不实现 Firefox、Safari、Edge 独立适配目录与打包产物（Wave 1 覆盖 Chrome 与 `ego lite`，保持 Core/Adapter 与 Bridge Origin 零改造扩展位）；
  - 不开放自定义思考强度选项，不提供模型失败自动降级/多模型轮询；
  - 不引入常驻 `pi --mode rpc` 长连接池、`@earendil-works/*` SDK 依赖或 `bun:sqlite` 持久化缓存；
  - 不实现整页 HTML 富文本标签保真重写、划词浮窗翻译、站点黑白名单自动翻译或 Chrome Web Store 上架打包。
- **Wave 2+ 按需演进**：新增 `extension/adapters/firefox/`（`browser.*` Promise 适配 + `moz-extension://` Origin 配置）、Safari Web Extension 包装、`bun:sqlite` 持久化缓存与站点级自动翻译白名单。
