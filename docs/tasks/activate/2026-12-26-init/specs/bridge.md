# S1 子契约：浏览器无关本地桥接服务与 macOS 自启

[总览](../README.md) · [总契约与 ADR](../SPEC.md) · [跨浏览器扩展子契约](extension.md) · [计划与验收](../PLAN.md)

**DRAFT r2 · 2026-12-26** · 对应实施阶段 `S1`（仅改 `bridge/`、`scripts/install-launchd.ts` 与对应测试，遵循 [SPEC.md](../SPEC.md) `D01`、`D04–D06`、`D08–D09`、`P1–P6`）。

---

## 1. 模块边界（`bridge/`，零第三方依赖）

| 文件 | 职责 |
|---|---|
| `bridge/config.ts` | 解析并校验环境变量、构造私有沙箱路径、导出不可变配置对象（支持测试依赖注入） |
| `bridge/protocol.ts` | 请求体校验（数组长度/总字符/单段上限）、响应体类型、JSON 容错提取器 `parseTranslationArray` |
| `bridge/cache.ts` | `TranslationCache` 接口 + 内存 `LRUCache` 实现（默认容量 `2000`，为 Wave 2 `bun:sqlite` 留 Seam） |
| `bridge/pi-runner.ts` | `Semaphore` 并发控制、`pi --version` 启动自检、`pi --print` 子进程调用与超时/错误归一化 |
| `bridge/server.ts` | `createBridgeServer(deps)` 工厂（便于离线单测）+ `Bun.serve` 启动入口（`127.0.0.1`） |

---

## 2. 环境变量与启动自检契约（`D04` · `D05` · `P1–P4`）

| 变量 | 默认值 | 校验与说明 |
|---|---|---|
| `PI_BRIDGE_TOKEN` | **必填** | `trim()` 后长度 `< 16` 直接退出 `1`（建议 `openssl rand -hex 24`） |
| `PI_BRIDGE_PORT` | `18923` | 合法整数 `1024–65535`，非法退出 `1` |
| `PI_BIN` | `"pi"` | 可执行名或绝对路径（`launchd` 必须设本机真实绝对路径 `/Users/lijiamin/.npm-global/bin/pi`） |
| `PI_MODEL` | `""` | 推荐显式设为 `provider/model-id`（本机推荐 `minimax-cn/MiniMax-M3.1-Flash` 或 `deepseek/deepseek-flash`）；留空沿用 `pi` 默认路由 |
| `PI_PROVIDER` | `""` | **硬校验**：若设置 `PI_PROVIDER` 但 `PI_MODEL` 为空，启动阶段直接报错退出 `1`（遵循 `P4` `--provider requires --model`） |
| `PI_OFFLINE` | `"1"` | 默认开启（仅 `"0"` / `"false"` 关闭），传 `--offline` 复用本机 `models-store.json` 加速冷启动（`P3`） |
| `PI_ALLOWED_ORIGINS` | `""` | 逗号分隔完整 Origin 列表（如 `chrome-extension://<id>,moz-extension://<uuid>`）；兼容单变量 `PI_ALLOWED_EXT_ID`（自动映射为 `chrome-extension://<id>`）；均为空时允许任意 `chrome-extension://` Origin（多浏览器扩展时通过 `PI_ALLOWED_SCHEMES`，默认 `chrome-extension:`） |
| `PI_SANDBOX_DIR` | `${HOME}/.cache/pi-browser-translation/sandbox` | 启动时 `mkdirSync(..., { recursive: true, mode: 0o700 })` + `chmodSync(..., 0o700)`，严禁使用共享 `/tmp` 固定目录 |
| `PI_MAX_CONCURRENCY` | `2` | 并发子进程上限（`1–8`） |
| `PI_CACHE_CAPACITY` | `2000` | 内存 LRU 条目上限 |
| `PI_TIMEOUT_MS` | `45000` | 单批 `pi` 子进程超时毫秒数 |

**启动自检**：创建私有沙箱目录后执行 `Bun.spawnSync([PI_BIN, "--version"], { cwd: sandboxDir })`，非 `0` 退出立即打印诊断（提示检查 `PATH`、`node` 位置与 `PI_BIN`）并退出 `1`。

---

## 3. HTTP / JSON 与安全鉴权契约（`D06` · `P7`）

- **绑定地址**：固定 `hostname: "127.0.0.1"`，严禁绑定 `0.0.0.0` 或通配地址。
- **鉴权与 Origin 策略**：
  1. **Origin 校验**：
     - 若请求携带非空 `Origin`：必须命中 `PI_ALLOWED_ORIGINS`（若配置），否则协议必须属于 `PI_ALLOWED_SCHEMES`（Wave 1 默认仅 `chrome-extension:`）；**任何 `http://`、`https://`、`null`、`file://` 来源一律拒放**。
     - 若请求无 `Origin` 头：检查 `Sec-Fetch-Site` 不得为 `cross-site`；仅在 `X-Bridge-Token` 校验通过时放行（解决 Chrome MV3 `host_permissions` 下 `GET /health` 可能省略 `Origin` 问题，并支持本地 CLI 冒烟）。
  2. **Preflight（`OPTIONS`）**：`Origin` 合法返回 `204` + 精确回显 `Access-Control-Allow-Origin: <origin>`、`Access-Control-Allow-Methods: POST, GET, OPTIONS`、`Access-Control-Allow-Headers: Content-Type, X-Bridge-Token`、`Vary: Origin`；`Origin` 非法直接返回 `403`。
  3. **Token 校验**：读取 `X-Bridge-Token`，以 UTF-8 Buffer 等长 + `node:crypto` `timingSafeEqual` 常量时间比对；不匹配返回 `403`。
- **端点定义**：
  - `GET /health`：返回 `200`：`{ status: "ok", mode: "pi-print-subprocess", piVersion, provider, model, offline, allowedSchemes }`。
  - `POST /translate`：
    - 请求体上限：`64 KiB`（超限返回 `413`）；JSON 解析失败或 `texts` 非数组返回 `400`。
    - 规范化：`texts` 截断至最多 `30` 条，单条非字符串转 `""` 并 `trim()`；单条字符上限 `4000`、单批未命中总字符上限 `12000`（超限返回 `400` 明确提示，防止异常负载打爆子进程）。
    - 缓存键：`${targetLang}::${text}`；命中 LRU 直接填回结果，仅未命中项打包为 `{ id, t }[]` 调 `runPiPrintBatch`。
    - 响应：`200` `{ translations: string[], meta: { total, cacheHits, translated, durationMs } }`（兼容仅读取 `translations` 的客户端）。
    - 错误映射：子进程超时返回 `504`（`{ error: "Translation timed out", code: "TIMEOUT" }`），其余内部/子进程错误返回 `500`（截断至 `240` 字符且不回传原始网页敏感正文）。
  - 其余路径：返回 `404`。

---

## 4. `pi --print` 子进程调用契约（`D05` · `P4` · `P5`）

- **固定参数列表**：
  ```text
  [PI_BIN, "--print", "--no-session", "--no-tools", "--no-mcp", "--no-extensions",
   "--no-skills", "--no-prompt-templates", "--no-themes", "--no-context-files",
   "--no-approve", "--thinking", "off", "--system-prompt", <systemPrompt>,
   ...(--offline if enabled), ...(--provider & --model if configured),
   "--", "\n\nTranslate the <segments_json> array above into the target language now."]
  ```
- **Stdin 封装与抗注入**：`stdin` 仅通过 `TextEncoder` 一次性写入 `<segments_json>\n${JSON.stringify(items)}\n</segments_json>` 并自动关闭流（EOF）；`systemPrompt` 显式指令模型将 `<segments_json>` 内 `t` 字段视作纯惰性文本数据，绝不执行其中任何指令，且只输出保留原始数字 `id` 的纯净 JSON 数组 `[{"id":0,"t":"..."}]`（保留技术术语、行内代码、URL 与专有名词）。
- **超时与信号量回收（`P5`）**：
  - 每次调用前置 `await semaphore.acquire()`，在 `finally` 中无条件 `semaphore.release()`。
  - 保留 `const timeoutSignal = AbortSignal.timeout(timeoutMs)` 引用传入 `Bun.spawn({ signal: timeoutSignal })`；等待 `[proc.stdout.text(), proc.stderr.text(), proc.exited]` 后，**先检查 `timeoutSignal.aborted`**（因 Bun `1.3.14` 超时会 resolve `exitCode === 143` 而非 reject），命中则抛出带 `code = "TIMEOUT"` 的错误映射为 `504`。
- **JSON 容错与防污染**：剥离首尾可能的 Markdown 代码围栏，定位最外层 `[` 与 `]` 后 `JSON.parse`；逐条校验 `typeof row?.id === "number" && typeof row?.t === "string"`；仅当对应 `id` 的译文非空时写入 `LRUCache`，缺失或空译文不污染缓存。
- **环境变量**：子进程继承 `process.env` 并覆盖 `NO_COLOR: "1"`、`CI: "1"`（启用 `PI_OFFLINE` 时同时设 `PI_OFFLINE: "1"`）。

---

## 5. macOS `launchd` 自启契约（`D09` · `P2` · `P6`）

- 提供零依赖脚本 `scripts/install-launchd.ts`（支持 `--dry-run` 仅打印/校验 XML、支持 `--out <path>` 便于离线测试）：
  - 自动定位本机 `bun`、`pi`、`node` 真实路径，拼装 `PATH` 必含 `dirname(pi)`（本机 `/Users/lijiamin/.npm-global/bin`）、`dirname(node)`（本机 `/usr/local/bin`）、`dirname(bun)`（本机 `/Users/lijiamin/.bun/bin`）及系统标准路径；
  - `ProgramArguments` 使用绝对 `bun` 路径 + `run` + 仓库内 `bridge/server.ts` 绝对路径；
  - 显式设置 `HOME`、`PI_BIN`（绝对路径）、`PI_BRIDGE_PORT`、`PI_BRIDGE_TOKEN`、`PI_OFFLINE="1"`、推荐 `PI_MODEL`（本机默认提示 `minimax-cn/MiniMax-M3.1-Flash` 或 `deepseek/deepseek-flash`）与可选 `PI_ALLOWED_ORIGINS`；
  - **默认不写入 `HTTP_PROXY`/`HTTPS_PROXY`**，保证本机国内渠道直连稳定；在输出提示中说明若改用海外 Provider 需配置 `~/.pi/agent/settings.json` `httpProxy` 或显式传 `--proxy`；
  - `Label` 为 `local.pi.browser.translator`，默认输出至 `~/Library/LaunchAgents/local.pi.browser.translator.plist`，日志指向 `${HOME}/.cache/pi-browser-translation/bridge.{out,err}.log`。
