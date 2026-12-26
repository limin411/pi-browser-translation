# S2 子契约：跨浏览器 Core 抽象与 Chrome MV3 扩展

[总览](../README.md) · [总契约与 ADR](../SPEC.md) · [本地桥接子契约](bridge.md) · [计划与验收](../PLAN.md)

**DRAFT r4 · 2026-12-26** · 对应实施阶段 `S2`（仅改 `extension/core/`、`extension/adapters/chrome/`、`scripts/build-extension.ts` 与对应测试，遵循 [SPEC.md](../SPEC.md) `D02–D05`、`D07–D08`、`P7–P8`）。

---

## 1. 分层边界与零耦合铁律（`D02` · `P8`）

- **`extension/core/`（100% 浏览器无关）**：仅可使用标准 ECMAScript、DOM API（`document`、`IntersectionObserver`、`MutationObserver`）与 `fetch`；**严禁出现任何 `chrome.` 或 `browser.` 标识符**（由离线静态测试 `W05` 门禁锁定）。
- **`extension/adapters/chrome/`（Wave 1 唯一实现的宿主适配层）**：只做 `BrowserAdapter` 实现、Chrome MV3 `manifest.json`、薄入口装配与选项页壳子，不承载翻译队列、模型选择校验、报错熔断或 DOM 采集业务逻辑。
- **未来多浏览器演进**：新增 Firefox / Safari 时仅需在 `extension/adapters/<target>/` 实现同一 `BrowserAdapter` 契约与目标 `manifest.json`，并在 `scripts/build-extension.ts` 注册目标配置，无需改写 `extension/core/`。

---

## 2. `BrowserAdapter` 抽象接口契约（`extension/core/adapter.js`）

以 JSDoc 类型契约定义跨浏览器最小宿主能力面：

| 域 | 方法签名 | 语义与 Chrome MV3 映射 |
|---|---|---|
| `storage` | `get(defaults): Promise<Config>` / `set(partial): Promise<void>` | 读写扩展本地配置（Chrome 映射 `chrome.storage.local`） |
| `messaging` | `sendToBackground(msg): Promise<any>` / `onMessage(handler): () => void` | Content/Options ↔ Background 异步请求响应（Chrome 封装 `chrome.runtime.{sendMessage,onMessage}`，`handler` 返回 Promise 自动 `return true` 保活通道） |
| `tabs` | `sendToTab(tabId, msg): Promise<void>` | Background 通知指定标签页切换翻译（Chrome 映射 `chrome.tabs.sendMessage`，静默吞掉内置页/未注入页报错） |
| `triggers` | `onActionClicked(cb)` / `onCommand(cb)` | 监听扩展图标点击与快捷键触发（Chrome 映射 `chrome.action.onClicked`、`chrome.commands.onCommand`） |
| `ui` | `openOptionsPage(): Promise<void>` | 从页面报错条一键打开扩展设置页（Chrome 映射 `chrome.runtime.openOptionsPage()`，Firefox/Safari 均原生支持） |
| `meta` | `browserName: string` | 标识当前宿主（Chrome 为 `"chrome"`），用于选项页诊断展示 |

---

## 3. `extension/core/` 业务模块契约（`D04` · `D05` · `D07` · `D08`）

### 3.1 协议、配置与显式模型校验（`protocol.js`）

- `DEFAULT_CONFIG`: `{ port: 18923, model: "", targetLang: "Simplified Chinese" }`（零密钥极简配置）。
- 请求固定头：`BRIDGE_HEADER = { "X-Pi-Bridge": "1" }`（所有发往桥接的 `GET`/`POST` 必带，用于防网页简单请求绕过预检）。
- 消息常量：`TOGGLE_TRANSLATE`、`TRANSLATE_BATCH`、`CHECK_HEALTH`、`LIST_MODELS`、`OPEN_OPTIONS`。
- 结构化致命错误码集合 `FATAL_ERROR_CODES`: `MODEL_NOT_SELECTED`、`MODEL_UNAVAILABLE`、`INVALID_MODEL`、`AUTH_ERROR`、`ORIGIN_DENIED`、`BRIDGE_UNREACHABLE`。
- 请求前置校验：
  - `port` 限定 `1024–65535`；
  - `model` 为空直接返回 `{ ok: false, code: "MODEL_NOT_SELECTED", error: "请先在扩展设置页选择翻译模型" }`（**禁止无模型发车**）。

### 3.2 纯文本采集与预过滤（`dom-extractor.js`）

- **候选块选择器**：`p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption`。
- **跳过祖先选择器**：`pre, code, script, style, noscript, svg, math, textarea, input, select, button, nav, footer, [contenteditable='true'], [translate='no'], .notranslate, .pi-trans-node, .pi-trans-error-banner`。
- **防二次混入提取**：`extractCleanText(el)` 检测是否存在 `.pi-trans-node`；存在时克隆节点移除所有 `.pi-trans-node` 后再规范化空白提取文本。
- **过滤规则（`shouldTranslateElement`）**：
  1. 跳过状态为 `pending` / `done`、命中 `SKIP_ANCESTOR`、内部仍包含嵌套 `BLOCK_SELECTOR`（只翻叶子块级元素防重复）的节点；
  2. 跳过隐藏节点（`aria-hidden="true"`、`hidden` 属性或不可见样式）；
  3. 跳过长度 `< 8` 字符及纯数字/空白/标点/符号文本（`/^[\d\s\p{P}\p{S}]+$/u`）；
  4. **目标语言预判（节省额度）**：当 `targetLang` 为中文（匹配 `/chinese|中文|zh/i`）且文本中汉字占比 `>= 60%` 且拉丁字母占比 `< 20%` 时直接跳过；
  5. **单段超长护栏**：单段超过 `MAX_SEGMENT_CHARS = 3000` 时按句末标点截断/拆分至不超过 `3000` 字符，防止单段打爆服务端 `4000` 字符校验或触发模型输出截断。

### 3.3 大微批队列、竞态保护与致命错误熔断（`batch-queue.js`）

- **聚合参数**：`BATCH_MAX_ITEMS = 20`、`BATCH_MAX_CHARS = 3000`、`BATCH_DELAY_MS = 180`、`INTERSECTION_ROOT_MARGIN = "450px 0px"`、`MUTATION_DEBOUNCE_MS = 450`。
- **代际令牌（Generation Token）与关闭清理**：
  - 每次开启/关闭/熔断递增 `generation`；关闭或熔断时立即 `clearTimeout`、清空 `pendingQueue` 并复位所有尚未发出的 `pending` 状态标记；
  - 异步请求返回时若 `!enabled` 或 `reqGeneration !== currentGeneration`，直接丢弃结果，**严禁向 DOM 脏写过期译文**。
- **错误响应分级处理（`D08`）**：
  - 收到 `{ ok: false, code, error }` 时立即回调 `onError({ code, error, fatal })` 触发页面报错条；
  - 若 `code` 属于 `FATAL_ERROR_CODES`（模型未选、模型不可用、上游凭据失败、来源被拒、桥接不可达等）：**立即熔断暂停当前标签页翻译**（置 `enabled = false`、停止继续入队、清空 `pendingQueue` 并复位未完成节点的 `pending` 状态，但保留已成功译文与报错条），防止用户滚动网页反复触发必败 `pi` 子进程与报错刷屏；
  - 若为瞬态错误（`TIMEOUT`、`UPSTREAM_ERROR`）：展示页面报错条，仅清理该失败批次的 `pending` 状态，不破坏已译内容。

### 3.4 安全 DOM 渲染与页面悬浮报错条（`renderer.js`）

- 注入一次性 `<style id="pi-pure-trans-style">`，定义 `.pi-trans-node` 双语样式、`.pi-trans-hidden .pi-trans-node { display: none !important; }` 以及独立定位的 `.pi-trans-error-banner`（固定视口右上角、`z-index: 2147483647`、高对比度浅红底/深红边框，不受 `.pi-trans-hidden` 隐藏影响）。
- **译文注入**：固定创建 `<span class="pi-trans-node" translate="no">`，**全程仅允许 `textContent` 赋值**（严禁 `innerHTML`/`insertAdjacentHTML`）；译文为空或与原文一致时仅标 `done` 不插空节点。
- **页面报错条（`showErrorBanner` / `clearErrorBanner`）**：
  - 单实例复用/覆盖更新（不堆叠多个浮窗），属性标 `translate="no"`；
  - 报错正文与标题全部通过 `textContent` 写入（杜绝错误信息 XSS）；
  - 内置两个按钮：**「打开设置」**（调用 `onOpenOptions()` 发送 `OPEN_OPTIONS` 打开设置页切模）与**「关闭」**（移除报错条）；用户再次按 `Alt+T` 重新开启翻译时自动清除旧报错条。

### 3.5 应用编排与极简设置页（`background-app.js`、`content-app.js`、`options-app.js`）

- **`background-app.js`**：
  - 统一经 `fetch("http://127.0.0.1:<port>/...")` 请求本地桥接并附带 `X-Pi-Bridge: 1`；网络异常归一化为 `{ ok: false, code: "BRIDGE_UNREACHABLE", error: "..." }`；
  - 处理 4 类消息：`CHECK_HEALTH`（`GET /health`）、`LIST_MODELS`（`GET /models` 支持 `refresh: true` → `?refresh=1`）、`TRANSLATE_BATCH`（先校验显式 `model`，再 `POST /translate` 携带 `Content-Type: application/json` 与 `{ texts, targetLang, model }`，并将桥接返回的结构化 `{ code, error }` 原样透传给 Content）、`OPEN_OPTIONS`（调用 `adapter.ui.openOptionsPage()`）；
  - 响应扩展图标与 `toggle-translate` 快捷键发送 `TOGGLE_TRANSLATE` 至当前活动标签页。
- **`content-app.js`**：串联 `IntersectionObserver`、`MutationObserver`、`batch-queue`、`renderer`（含报错条与「打开设置」回传），响应 `TOGGLE_TRANSLATE`。
- **`options-app.js`（极简零密钥设置页，交互见 [prototype/v1](../prototype/v1/README.md)）**：
  - 配置项仅 3 项：`本地端口 (port)`、`翻译模型 (model)`（必填下拉框 +「刷新模型列表」按钮）、`目标语言 (targetLang)`，以及只读说明项**「思考强度：强制锁定所选模型最低档位（不可调）」**与只读安全说明（回环 + `Host`/`Origin`/`X-Pi-Bridge` 防护）；
  - 页面加载后自动检测本地桥接并拉取 `LIST_MODELS` 填充 `<select>`（**不提供“默认/自动”选项**，未选时显示禁用占位项 `-- 请选择翻译模型 --`），首次打开只需选一个模型点保存即可使用；
  - 若已保存的 `cfg.model` 不在最新 `GET /models` 清单中，仍回显该选项并标注 `（当前不可用）` 且在状态区标红提示切换；
  - 点击「保存配置」时校验端口合法且已选定非空可用模型（未选或不可用时阻断保存并标红提示）；「测试本地连接」同时校验 `/health` 并刷新可用模型列表。

---

## 4. Chrome MV3 适配层契约（`extension/adapters/chrome/`，`P7`）

- **`manifest.json`（最小权限原则）**：
  - `manifest_version: 3`、`name: "Pi Pure Translator"`、`version: "0.1.0"`；
  - `permissions: ["storage", "activeTab"]`，`host_permissions: ["http://127.0.0.1/*"]`；
  - `background: { service_worker: "background.js", type: "module" }`；
  - `action: { default_title: "切换双语翻译 (Alt+T)" }`；
  - `commands["toggle-translate"]`: `suggested_key: { default: "Alt+T", mac: "Alt+T" }`（提示用户若在 macOS 编辑框与 `Option+T` 冲突，可在 `chrome://extensions/shortcuts` 自定义）；
  - `options_ui: { page: "options.html", open_in_tab: true }`（跨浏览器兼容性优于单独 `options_page`）；
  - `content_scripts`: `matches: ["http://*/*", "https://*/*"]`，`js: ["content.js"]`，`run_at: "document_idle"`。
- **薄入口文件**：`adapter.js` 实现 `BrowserAdapter`（含 `ui.openOptionsPage`）；`background.js`、`content.js`、`options.js` 各自不超过 ~25 行，仅将 `chromeAdapter` 传入 `core/*-app.js` 启动。

---

## 5. 零依赖构建装配契约（`scripts/build-extension.ts`，`D03`）

- 用法：`bun run scripts/build-extension.ts --target chrome`（支持 `--out <dir>` 覆盖输出目录便于测试；未知 target 明确报错退出 `1`）。
- 打包规则（基于本机 Bun `1.3.14` 原生 `Bun.build`，零第三方依赖）：
  - `content.js`：`format: "iife"`、`target: "browser"`（确保产出无顶层 `import`/`export`，直接适配 Chrome MV3 `content_scripts`）；
  - `background.js` & `options.js`：`format: "esm"`、`target: "browser"`；
  - 原样复制 `extension/adapters/chrome/manifest.json` 与 `options.html`（及后续图标资源）至 `dist/chrome/`。
- 输出目录 `dist/chrome/` 可直接在 Chrome `159` 的 `chrome://extensions/` 中点击「加载已解压的扩展程序」加载，无需任何额外构建工具。
