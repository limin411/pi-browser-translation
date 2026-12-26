# S2 子契约：跨浏览器 Core 抽象与 Chromium MV3 扩展（Chrome + `ego lite`）

[总览](../README.md) · [总契约与 ADR](../SPEC.md) · [本地桥接子契约](bridge.md) · [计划与验收](../PLAN.md)

**DRAFT r8 · 2026-12-26** · 对应实施阶段 `S2`（仅改 `extension/core/`、`extension/adapters/chrome/`、`scripts/build-extension.ts` 与对应测试，遵循 [SPEC.md](../SPEC.md) `D02–D05`、`D07–D09`、`P7–P8` 与 [Logo 规范](../assets/logo/README.md)）。

---

## 1. 分层边界与零耦合铁律（`D02` · `P8`）

- **`extension/core/`（100% 浏览器无关）**：仅可使用标准 ECMAScript、DOM API（`document`、`getComputedStyle`、`IntersectionObserver`、`MutationObserver`）与 `fetch`；**严禁出现任何 `chrome.` 或 `browser.` 标识符**（由离线静态测试 `W05` 门禁锁定）。
- **`extension/adapters/chrome/`（Wave 1 共享 Chromium MV3 适配层，同时服务 Google Chrome `159` 与 `ego lite` `0.6.5.39` / Chromium `158`）**：只做 `BrowserAdapter` 实现、Chromium MV3 `manifest.json`、薄入口装配与选项页壳子，不承载翻译队列、模型选择校验、右键菜单业务逻辑、报错熔断或 DOM 采集逻辑；**不另建重复的 `extension/adapters/ego/` 目录**。
- **未来多浏览器演进**：新增 Firefox / Safari 等非 Chromium 内核时仅需在 `extension/adapters/<target>/` 实现同一 `BrowserAdapter` 契约与目标 `manifest.json`，并在 `scripts/build-extension.ts` 注册目标配置，无需改写 `extension/core/`。

---

## 2. `BrowserAdapter` 抽象接口契约（`extension/core/adapter.js`）

以 JSDoc 类型契约定义跨浏览器最小宿主能力面（**不含任何快捷键 `commands` 钩子**）：

| 域 | 方法签名 | 语义与 Chromium MV3 映射（Chrome + `ego lite`） |
|---|---|---|
| `storage` | `get(defaults): Promise<Config>` / `set(partial): Promise<void>` / `onChanged(cb): () => void` | 读写扩展本地配置并订阅跨页面实时变更（映射 `chrome.storage.local` + `chrome.storage.onChanged`；Chrome 与 `ego lite` 各自隔离存储） |
| `messaging` | `sendToBackground(msg): Promise<any>` / `onMessage(handler): () => void` | Content/Options ↔ Background 异步请求响应（封装 `chrome.runtime.{sendMessage,onMessage}`，`handler` 返回 Promise 自动 `return true` 保活通道） |
| `tabs` | `sendToTab(tabId, msg): Promise<void>` | Background 通知指定标签页切换翻译/显示模式（映射 `chrome.tabs.sendMessage`，静默吞掉内置页/未注入页报错） |
| `contextMenus` | `setup(items): Promise<void>` / `update(id, props): Promise<void>` / `onClicked(cb): () => void` | 注册/更新网页右键菜单与响应点击（映射 `chrome.contextMenus.{removeAll,create,update,onClicked}`，Firefox/Safari 原生通用） |
| `triggers` | `onActionClicked(cb): () => void` / `onInstalledOrStartup(cb): () => void` | 监听工具栏图标点击（打开设置页）与扩展安装/启动初始化右键菜单 |
| `ui` | `openOptionsPage(): Promise<void>` | 打开扩展设置页（供报错条、右键菜单与工具栏图标调用，映射 `chrome.runtime.openOptionsPage()`） |
| `meta` | `browserName: string` | 标识当前宿主内核（共享适配器固定取 `"chromium"`；因实测 `ego lite` 伪装 `Chrome/158` UA 且 `userAgentData` 为 `null`，运行时不可靠区分二者，避免在 `ego lite` 误显 `"chrome"`） |

---

## 3. `extension/core/` 业务模块契约（`D04` · `D05` · `D07–D09`）

### 3.1 协议、配置与显式模型校验（`protocol.js`）

- `DEFAULT_CONFIG`: `{ port: 18923, model: "", targetLang: "Simplified Chinese", displayMode: "bilingual" }`（`displayMode` 枚举限定 `"bilingual" | "replace"`，非法值归一化为 `"bilingual"`）。
- 请求固定头：`BRIDGE_HEADER = { "X-Pi-Bridge": "1" }`（所有发往桥接的 `GET`/`POST` 必带，用于防网页简单请求绕过预检）。
- 消息常量：`TOGGLE_TRANSLATE`、`SET_DISPLAY_MODE`、`TRANSLATE_BATCH`、`CHECK_HEALTH`、`LIST_MODELS`、`OPEN_OPTIONS`。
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
  - 若 `code` 属于 `FATAL_ERROR_CODES`：**立即熔断暂停当前标签页翻译**（置 `enabled = false`、停止继续入队、清空 `pendingQueue` 并复位未完成节点的 `pending` 状态，但保留已成功译文与报错条），防止滚动刷屏报错；
  - 若为瞬态错误（`TIMEOUT`、`UPSTREAM_ERROR`）：展示页面报错条，仅清理该失败批次的 `pending` 状态，不破坏已译内容。

### 3.4 非破坏性双显示模式渲染与页面报错条（`renderer.js`，`D08`）

- **注入样式（`<style id="pi-pure-trans-style">`）**：
  - **双语对照模式（`bilingual`，默认固定左边框样式）**：`.pi-trans-node` 块级展示（`margin-top: 4px; margin-bottom: 6px; opacity: 0.86; font-size: 0.95em; line-height: 1.6; border-left: 2px solid rgba(100, 149, 237, 0.6); padding-left: 8px; font-weight: normal;`）。
  - **仅译文 / 覆盖原文模式（`replace`，原始节点零移动、零 React/Vue 崩溃）**：
    - 仅在 `html[data-pi-display-mode="replace"]:not(.pi-trans-hidden)` 且元素具备 `data-pi-trans-has-node="1"` 时生效（未翻译/排队中/翻译失败的段落保持原文可见，绝不白屏）；
    - 隐藏原始裸文本与原行内子节点：`[data-pi-trans-has-node="1"] { font-size: 0 !important; line-height: 0 !important; }` 与 `[data-pi-trans-has-node="1"] > :not(.pi-trans-node) { display: none !important; }`；
    - 精确还原原元素排版：`[data-pi-trans-has-node="1"] > .pi-trans-node { display: inline !important; font-size: var(--pi-orig-fs, 1rem) !important; line-height: var(--pi-orig-lh, 1.6) !important; margin: 0 !important; padding: 0 !important; border: none !important; opacity: 1 !important; font-weight: inherit; }`（用 `inline` 而非 `block`，确保 `<li>` 的 `::marker` 与译文首行完美同行对齐）；
    - 保留列表项目符号/序号：`li[data-pi-trans-has-node="1"]::marker { font-size: var(--pi-orig-fs, 1rem); }`。
  - **隐藏态**：`.pi-trans-hidden .pi-trans-node { display: none !important; }`（同时因 `:not(.pi-trans-hidden)` 自动还原 `replace` 模式被隐藏的原文与链接）。
- **译文写入流程**：
  - 译文为空或与原文完全一致时仅标 `data-pi-trans-state="done"`（**不打 `data-pi-trans-has-node="1"`**），不插空节点；
  - 写入前调用 `getComputedStyle(el)` 读取 `fontSize` / `lineHeight` 写入 `el.style.setProperty("--pi-orig-fs", ...)` 与 `--pi-orig-lh`（离线单测环境无样式时提供安全回退）；
  - 创建 `<span class="pi-trans-node" translate="no">`，**全程仅用 `textContent` 赋值**（严禁 `innerHTML`/`insertAdjacentHTML`），追加至 `el` 末尾并标 `data-pi-trans-has-node="1"`。
- **页面报错条（`showErrorBanner` / `clearErrorBanner`）**：
  - 固定视口右上角 `.pi-trans-error-banner`（`z-index: 2147483647`，`translate="no"`，不受 `.pi-trans-hidden` 隐藏影响），单实例覆盖更新；
  - 正文与标题全走 `textContent`（零 XSS）；内置「打开设置」（发 `OPEN_OPTIONS`）与「关闭」按钮；重新开启翻译时自动清除旧报错条。

### 3.5 右键菜单编排与极简设置页（`background-app.js`、`content-app.js`、`options-app.js`，`D09`）

- **右键菜单结构（在 `onInstalledOrStartup` 注册，挂在单一父级项下不污染浏览器菜单）**：
  - 父级：`Pi 网页翻译`（`id: "pi-trans-root"`，`contexts: ["page", "selection", "link"]`）
    1. `开启 / 隐藏当前页翻译`（`id: "pi-trans-toggle"`）→ 向当前标签页发送 `TOGGLE_TRANSLATE`
    2. 分隔线（`id: "pi-trans-sep-1"`）
    3. `双语对照`（`id: "pi-trans-mode-bilingual"`，`type: "radio"`，选中态同步 `displayMode`）
    4. `仅译文（覆盖原文）`（`id: "pi-trans-mode-replace"`，`type: "radio"`，选中态同步 `displayMode`）
    5. 分隔线（`id: "pi-trans-sep-2"`）
    6. `打开翻译设置…`（`id: "pi-trans-open-options"`）→ 调用 `adapter.ui.openOptionsPage()`
  - 点击任一显示模式 radio 项：写入 `storage.local.displayMode` 并向当前标签页发送 `{ type: "SET_DISPLAY_MODE", displayMode, ensureEnabled: true }`（已开启翻译则 0ms 无损切换，未开启则直接按该模式开启当前页翻译）。
  - 监听 `adapter.storage.onChanged`：设置页修改 `displayMode` 时自动同步更新右键菜单 radio 勾选态，各已打开标签页同步更新 `document.documentElement.dataset.piDisplayMode`。
- **`background-app.js`**：
  - 统一经 `fetch("http://127.0.0.1:<port>/...")` 请求本地桥接并附带 `X-Pi-Bridge: 1`；网络异常归一化为 `BRIDGE_UNREACHABLE`；
  - 处理消息：`CHECK_HEALTH`、`LIST_MODELS`、`TRANSLATE_BATCH`（先校验显式 `model` 再发请求，原样透传 `{ code, error }`）、`OPEN_OPTIONS`；
  - 点击扩展工具栏图标（`onActionClicked`）直接调用 `adapter.ui.openOptionsPage()` 打开设置页。
- **`content-app.js`**：初始化读取 `displayMode` 写入 `document.documentElement.dataset.piDisplayMode`，订阅 `adapter.storage.onChanged` 实时同步 `displayMode`，响应 `TOGGLE_TRANSLATE` 与 `SET_DISPLAY_MODE`。
- **`options-app.js`（极简零密钥设置页，交互见 [prototype/v1](../prototype/v1/README.md)）**：
  - 配置项仅 4 项：`本地端口 (port)`、`翻译模型 (model)`（必填下拉框 +「刷新模型列表」按钮）、`显示模式 (displayMode)`（`双语对照` / `仅译文（覆盖原文）` 二选一，附纯文本模式隐藏原行内链接提示）、`目标语言 (targetLang)`，以及只读说明项（思考强度强制最低档位、免密钥本地防护、右键菜单触发说明，**无任何快捷键提示**）；
  - 页面加载后自动连桥接拉取 `LIST_MODELS`；未选或失活模型阻断保存并标红提示。

---

## 4. 共享 Chromium MV3 适配层契约（`extension/adapters/chrome/`，`P7–P8`）

- **兼容基线**：同时适配 **Google Chrome `159`** 与 **`ego lite` `0.6.5.39`（Chromium `158`）**；禁止依赖 Chrome `159` 独有扩展 API（若声明 `minimum_chrome_version` 须 `<= "158"`）。
- **`manifest.json`（最小权限、零快捷键）**：
  - `manifest_version: 3`、`name: "Pi Pure Translator"`、`version: "0.1.0"`；
  - `permissions: ["storage", "activeTab", "contextMenus"]`，`host_permissions: ["http://127.0.0.1/*"]`；
  - `background: { service_worker: "background.js", type: "module" }`；
  - `icons: { "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" }`（资产母版与配色见 [assets/logo](../assets/logo/README.md)）；
  - `action: { default_title: "Pi Pure Translator — 打开设置", default_icon: { "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" } }`；
  - **严禁声明 `commands` 字段**；
  - `options_ui: { page: "options.html", open_in_tab: true }`；
  - `content_scripts`: `matches: ["http://*/*", "https://*/*"]`，`js: ["content.js"]`，`run_at: "document_idle"`。
- **薄入口文件**：`adapter.js` 实现 `BrowserAdapter`（含 `contextMenus`、`storage.onChanged`、`ui.openOptionsPage`、`meta.browserName = "chromium"`）；`background.js`、`content.js`、`options.js` 各自不超过 ~25 行，仅将 `chromiumAdapter` 传入 `core/*-app.js` 启动。
- **宿主加载入口（已实测）**：Google Chrome 与 `ego lite` 均通过 **`chrome://extensions/`** 开启开发者模式加载已解压目录（`ego lite` 不识别 `ego://extensions/`）。

---

## 5. 零依赖构建装配契约（`scripts/build-extension.ts`，`D03`）

- 用法：`bun run scripts/build-extension.ts --target chrome` 或 `--target ego`（支持 `--out <dir>` 覆盖输出目录便于测试；**`chrome` 与 `ego` 在 Wave 1 共享 `extension/adapters/chrome/` 源目录，分别输出至 `dist/chrome/` 与 `dist/ego/`**——单一目录亦可同时被两个浏览器加载，独立目录便于双端分开管理或锁定版本；未知 target 明确报错退出 `1`）。
- 打包规则（基于本机 Bun `1.3.14` 原生 `Bun.build`，零第三方依赖）：
  - `content.js`：`format: "iife"`、`target: "browser"`（确保产出无顶层 `import`/`export`，直接适配 Chrome / `ego lite` MV3 `content_scripts`）；
  - `background.js` & `options.js`：`format: "esm"`、`target: "browser"`；
  - 原样复制 `extension/adapters/chrome/manifest.json`、`options.html` 与 `icons/icon-{16,32,48,128}.png`（源母版见 [assets/logo](../assets/logo/README.md)）至目标输出目录（`dist/chrome/` 或 `dist/ego/`）。
- 输出目录可直接在 Google Chrome `159` 与 `ego lite` `0.6.5.39` 的 `chrome://extensions/` 中点击「加载已解压的扩展程序」加载，无需任何额外构建工具。
