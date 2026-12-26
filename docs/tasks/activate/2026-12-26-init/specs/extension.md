# S2 子契约：跨浏览器 Core 抽象与 Chrome MV3 扩展

[总览](../README.md) · [总契约与 ADR](../SPEC.md) · [本地桥接子契约](bridge.md) · [计划与验收](../PLAN.md)

**DRAFT r2 · 2026-12-26** · 对应实施阶段 `S2`（仅改 `extension/core/`、`extension/adapters/chrome/`、`scripts/build-extension.ts` 与对应测试，遵循 [SPEC.md](../SPEC.md) `D02–D03`、`D07`、`P7–P8`）。

---

## 1. 分层边界与零耦合铁律（`D02` · `P8`）

- **`extension/core/`（100% 浏览器无关）**：仅可使用标准 ECMAScript、DOM API（`document`、`IntersectionObserver`、`MutationObserver`）与 `fetch`；**严禁出现任何 `chrome.` 或 `browser.` 标识符**（由离线静态测试 `W05` 门禁锁定）。
- **`extension/adapters/chrome/`（Wave 1 唯一实现的宿主适配层）**：只做 `BrowserAdapter` 实现、Chrome MV3 `manifest.json`、薄入口装配与选项页壳子，不承载翻译队列、DOM 采集或语言过滤业务逻辑。
- **未来多浏览器演进**：新增 Firefox / Safari 时仅需在 `extension/adapters/<target>/` 实现同一 `BrowserAdapter` 契约与目标 `manifest.json`，并在 `scripts/build-extension.ts` 注册目标配置，无需改写 `extension/core/`。

---

## 2. `BrowserAdapter` 抽象接口契约（`extension/core/adapter.js`）

以 JSDoc 类型契约（或纯 TS 类型，零运行时开销）定义跨浏览器最小宿主能力面：

| 域 | 方法签名 | 语义与 Chrome MV3 映射 |
|---|---|---|
| `storage` | `get(defaults): Promise<Config>` / `set(partial): Promise<void>` | 读写扩展本地配置（Chrome 映射 `chrome.storage.local`） |
| `messaging` | `sendToBackground(msg): Promise<any>` / `onMessage(handler): () => void` | Content/Options ↔ Background 异步请求响应（Chrome 封装 `chrome.runtime.{sendMessage,onMessage}`，`handler` 返回 Promise 自动 `return true` 保活通道） |
| `tabs` | `sendToTab(tabId, msg): Promise<void>` | Background 通知指定标签页切换翻译（Chrome 映射 `chrome.tabs.sendMessage`，静默吞掉内置页/未注入页报错） |
| `triggers` | `onActionClicked(cb)` / `onCommand(cb)` | 监听扩展图标点击与快捷键触发（Chrome 映射 `chrome.action.onClicked`、`chrome.commands.onCommand`） |
| `meta` | `browserName: string` | 标识当前宿主（Chrome 为 `"chrome"`），用于选项页诊断展示 |

---

## 3. `extension/core/` 业务模块契约（`D07`）

### 3.1 协议与配置（`protocol.js`）

- `DEFAULT_CONFIG`: `{ port: 18923, token: "", targetLang: "Simplified Chinese" }`。
- 消息常量：`TOGGLE_TRANSLATE`、`TRANSLATE_BATCH`、`CHECK_HEALTH`。
- 配置校验：`port` 限定 `1024–65535`，`token` 为空时在发起网络请求前直接抛明确中文提示（`"请先在扩展选项页配置 X-Bridge-Token"`）。

### 3.2 纯文本采集与预过滤（`dom-extractor.js`）

- **候选块选择器**：`p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption`。
- **跳过祖先选择器**：`pre, code, script, style, noscript, svg, math, textarea, input, select, button, nav, footer, [contenteditable='true'], [translate='no'], .notranslate, .pi-trans-node`。
- **防二次混入提取**：`extractCleanText(el)` 检测是否存在 `.pi-trans-node`；存在时克隆节点移除所有 `.pi-trans-node` 后再规范化空白提取文本，避免把旧译文再次拼回原文。
- **过滤规则（`shouldTranslateElement`）**：
  1. 跳过状态为 `pending` / `done`、命中 `SKIP_ANCESTOR`、内部仍包含嵌套 `BLOCK_SELECTOR`（只翻叶子块级元素防重复）的节点；
  2. 跳过隐藏节点（`aria-hidden="true"`、`hidden` 属性或不可见样式）；
  3. 跳过长度 `< 8` 字符及纯数字/空白/标点/符号文本（`/^[\d\s\p{P}\p{S}]+$/u`）；
  4. **目标语言预判（节省额度）**：当 `targetLang` 为中文（匹配 `/chinese|中文|zh/i`）且文本中汉字占比 `>= 60%` 且拉丁字母占比 `< 20%` 时直接跳过，避免在中文网页误按快捷键白耗模型请求；
  5. **单段超长护栏**：单段超过 `MAX_SEGMENT_CHARS = 3000` 时截断或按句末标点拆为不超过 `3000` 字符的展示段/跳过，防止单段打爆服务端 `4000` 字符校验或触发模型输出截断。

### 3.3 大微批队列与竞态保护（`batch-queue.js`）

- **聚合参数**：`BATCH_MAX_ITEMS = 20`、`BATCH_MAX_CHARS = 3000`、`BATCH_DELAY_MS = 180`、`INTERSECTION_ROOT_MARGIN = "450px 0px"`、`MUTATION_DEBOUNCE_MS = 450`。
- **代际令牌（Generation Token）与关闭清理**：
  - 每次开启/关闭翻译递增 `generation`；关闭翻译时立即 `clearTimeout`、清空 `pendingQueue` 并复位所有尚未发出的 `pending` 状态标记；
  - 异步请求返回时若 `!enabled` 或 `reqGeneration !== currentGeneration`，直接丢弃结果，**严禁向 DOM 脏写过期译文**；
  - 某批次失败（网络/桥接错误）时仅清理该批节点的 `pending` 状态，保留已成功译文不破坏页面。

### 3.4 安全 DOM 渲染（`renderer.js`）

- 注入一次性 `<style id="pi-pure-trans-style">`，定义 `.pi-trans-node` 轻量左边框双语样式及 `.pi-trans-hidden .pi-trans-node { display: none !important; }`（显隐切换瞬间生效，不丢已翻译节点）。
- 译文节点固定创建 `<span class="pi-trans-node" translate="no">`，**全程仅允许使用 `textContent` 赋值**（严禁 `innerHTML`/`insertAdjacentHTML`）；译文为空或与原文完全一致时仅标 `done` 不插空节点。

### 3.5 应用编排（`background-app.js`、`content-app.js`、`options-app.js`）

- `background-app.js`：统一经 `fetch("http://127.0.0.1:<port>/...")` 请求本地桥接并附带 `X-Bridge-Token`；响应 `TOGGLE_TRANSLATE` 转发、`TRANSLATE_BATCH` 与 `CHECK_HEALTH`。
- `content-app.js`：串联 `IntersectionObserver`、`MutationObserver`、`batch-queue` 与 `renderer`，响应 `TOGGLE_TRANSLATE` 切换显隐与按需扫描。
- `options-app.js`：读取/保存 `port`、`token`、`targetLang`，提供“测试本地连接”按钮展示桥接状态、Pi 版本、模型路由与当前宿主标识。

---

## 4. Chrome MV3 适配层契约（`extension/adapters/chrome/`，`P7`）

- **`manifest.json`（最小权限原则）**：
  - `manifest_version: 3`、`name: "Pi Pure Translator"`、`version: "0.1.0"`；
  - `permissions: ["storage", "activeTab"]`，`host_permissions: ["http://127.0.0.1/*"]`；
  - `background: { service_worker: "background.js", type: "module" }`；
  - `action: { default_title: "切换双语翻译 (Alt+T)" }`；
  - `commands["toggle-translate"]`: `suggested_key: { default: "Alt+T", mac: "Alt+T" }`（文档提示用户若在 macOS 编辑框与 `Option+T` 冲突，可在 `chrome://extensions/shortcuts` 自定义）；
  - `options_ui: { page: "options.html", open_in_tab: true }`（跨浏览器兼容性优于单独 `options_page`）；
  - `content_scripts`: `matches: ["http://*/*", "https://*/*"]`，`js: ["content.js"]`，`run_at: "document_idle"`。
- **薄入口文件**：`adapter.js` 实现 `BrowserAdapter`；`background.js`、`content.js`、`options.js` 各自不超过 ~25 行，仅将 `chromeAdapter` 传入 `core/*-app.js` 启动。

---

## 5. 零依赖构建装配契约（`scripts/build-extension.ts`，`D03`）

- 用法：`bun run scripts/build-extension.ts --target chrome`（支持 `--out <dir>` 覆盖输出目录便于测试；未知 target 明确报错退出 `1`）。
- 打包规则（基于本机 Bun `1.3.14` 原生 `Bun.build`，零第三方依赖）：
  - `content.js`：`format: "iife"`、`target: "browser"`（确保产出无顶层 `import`/`export`，直接适配 Chrome MV3 `content_scripts`）；
  - `background.js` & `options.js`：`format: "esm"`、`target: "browser"`；
  - 原样复制 `extension/adapters/chrome/manifest.json` 与 `options.html`（及后续图标资源）至 `dist/chrome/`。
- 输出目录 `dist/chrome/` 可直接在 Chrome `159` 的 `chrome://extensions/` 中点击「加载已解压的扩展程序」加载，无需任何额外构建工具。
