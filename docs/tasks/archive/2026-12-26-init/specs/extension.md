# S2 Sub-Contract: Cross-Browser Core Abstraction & Chrome MV3 Extension

[Overview](../README.md) · [Master Contract & ADRs](../SPEC.md) · [Local Bridge Sub-Contract](bridge.md) · [Plan & Verification](../PLAN.md)

**DRAFT r12 · 2026-12-26** · Covers implementation stage `S2` (touches only `extension/core/`, `extension/adapters/chrome/`, `scripts/build-extension.ts`, and corresponding tests, per [SPEC.md](../SPEC.md) `D02–D05`, `D07–D09`, `D12`, `P7–P8`, and [Logo Spec](../../../../../assets/logo/README.md)).

---

## 1. Layering Boundary & Zero-Coupling Rule (`D02` · `P8`)

- **`extension/core/` (100% browser-agnostic)**: May use only standard ECMAScript, DOM APIs (`document`, `getComputedStyle`, `IntersectionObserver`, `MutationObserver`), and `fetch`; **must never contain any `chrome.` or `browser.` identifier** (enforced by offline static test `W05`).
- **`extension/adapters/chrome/` (only host adapter in Wave 1)**: Implements `BrowserAdapter`, Chrome MV3 `manifest.json`, thin entry scripts, and the options page shell—no translation queues, model validation, context-menu business logic, error circuit breaking, or DOM extraction.
- **Future multi-browser evolution**: Supporting Firefox or Safari requires only implementing the same `BrowserAdapter` contract and target `manifest.json` under `extension/adapters/<target>/` plus registering the build target in `scripts/build-extension.ts`, without modifying `extension/core/`.

---

## 2. `BrowserAdapter` Abstract Interface (`extension/core/adapter.js`)

Defines the minimal cross-browser host surface via JSDoc types (**no shortcut `commands` hooks**):

| Domain | Method Signature | Semantics & Chrome MV3 Mapping |
|---|---|---|
| `storage` | `get(defaults): Promise<Config>` / `set(partial): Promise<void>` / `onChanged(cb): () => void` | Reads/writes local extension settings and subscribes to live cross-page updates (`chrome.storage.local` + `chrome.storage.onChanged`) |
| `messaging` | `sendToBackground(msg): Promise<any>` / `onMessage(handler): () => void` | Async Content/Options ↔ Background RPC (`chrome.runtime.{sendMessage,onMessage}`; returns `true` when handler returns a Promise; **wrapped in `try/catch` so rejections still invoke `sendResponse` with a normalized error** instead of leaving `45s` calls permanently `pending`) |
| `tabs` | `sendToTab(tabId, msg): Promise<void>` | Background notifies a tab to toggle translation or display mode (`chrome.tabs.sendMessage`, silently swallowing errors on internal/uninjected pages) |
| `contextMenus` | `setup(items): Promise<void>` / `update(id, props): Promise<void>` / `onClicked(cb): () => void` | Registers/updates context menu items and handles clicks (`chrome.contextMenus.{removeAll,create,update,onClicked}`; **`setup` must serialize execution and ignore expected duplicate-ID `lastError`** to avoid MV3 Service Worker wake races; natively standard on Firefox/Safari) |
| `triggers` | `onActionClicked(cb): () => void` / `onInstalledOrStartup(cb): () => void` | Toolbar icon click handler (opens settings) and install/startup menu initialization |
| `ui` | `openOptionsPage(): Promise<void>` | Opens extension settings (called from error banner, context menu, and toolbar icon; maps to `chrome.runtime.openOptionsPage()`) |
| `meta` | `{ browserName: string, extensionVersion: string }` | Identifies host and extension version (`browserName: "chrome"`, `extensionVersion: chrome.runtime.getManifest().version_name \|\| chrome.runtime.getManifest().version`) for diagnostics and bridge version coordination |

---

## 3. `extension/core/` Business Module Contracts (`D04` · `D05` · `D07–D09`)

### 3.1 Protocol, Config, and Explicit Model Validation (`protocol.js`)

- `DEFAULT_CONFIG`: `{ port: 18923, model: "", targetLang: "Simplified Chinese", displayMode: "bilingual" }` (`displayMode` limited to `"bilingual" | "replace"`; invalid values normalize to `"bilingual"`).
- Fixed request header: `BRIDGE_HEADER = { "X-Pi-Bridge": "1" }` (sent on every `GET`/`POST` to the bridge to defeat simple-request preflight bypass).
- Protocol version & compatibility check: `BRIDGE_PROTOCOL_VERSION = 1` (matches `GET /health` `protocolVersion`). Pure helper distinguishes two cases:
  - **Protocol mismatch** (`health.protocolVersion !== BRIDGE_PROTOCOL_VERSION` or missing): blocking alert instructing user to update and restart `launchd`.
  - **Same-protocol version drift** (`protocolVersion` matches, `health.bridgeVersion !== adapter.meta.extensionVersion`): non-blocking reminder suggesting a `launchd` restart.
- Message constants: `TOGGLE_TRANSLATE`, `SET_DISPLAY_MODE`, `TRANSLATE_BATCH`, `CHECK_HEALTH`, `LIST_MODELS`, `OPEN_OPTIONS`.
- `FATAL_ERROR_CODES`: `MODEL_NOT_SELECTED`, `MODEL_UNAVAILABLE`, `INVALID_MODEL`, `AUTH_ERROR`, `ORIGIN_DENIED`, `BRIDGE_UNREACHABLE`.
- Pre-flight validation:
  - `port` restricted to `1024–65535`.
  - Empty `model` immediately returns `{ ok: false, code: "MODEL_NOT_SELECTED", error: "请先在扩展设置页选择翻译模型" }` (**never dispatches without a model**).

### 3.2 Plain-Text Extraction & Pre-Filtering (`dom-extractor.js`)

- **Candidate block selector**: `p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption`.
- **Skip ancestor selector**: `pre, code, script, style, noscript, svg, math, textarea, input, select, button, nav, footer, [contenteditable='true'], [translate='no'], .notranslate, .pi-trans-node, .pi-trans-error-banner`.
- **Duplicate-free extraction**: `extractCleanText(el)` checks for existing `.pi-trans-node`; if present, clones the element, strips `.pi-trans-node` descendants, and normalizes whitespace.
- **Filter rules (`shouldTranslateElement`)**:
  1. Skip elements marked `pending`/`done`, matching `SKIP_ANCESTOR`, or containing nested `BLOCK_SELECTOR` elements (translate leaf blocks only to avoid duplication).
  2. Skip hidden elements (`aria-hidden="true"`, `hidden`, or non-visible styles).
  3. Skip text shorter than `8` chars or consisting purely of digits/whitespace/punctuation/symbols (`/^[\d\s\p{P}\p{S}]+$/u`).
  4. **Target-language heuristic (save quota)**: When `targetLang` is Chinese (`/chinese|中文|zh/i`), skip text with `>= 60%` CJK characters and `< 20%` Latin letters.
  5. **Long-paragraph guard (lossless split & single-node reassembly)**: Paragraphs exceeding `MAX_SEGMENT_CHARS = 3000` split losslessly at sentence boundaries (`. ` / `! ` / `? ` / `\n`, hard-cut fallback) into ordered chunks (`<= 3000` chars each) so server `4000`-char limits and output truncation are avoided. `batch-queue.js` joins all translated chunks in order into a **single** `.pi-trans-node`; if any chunk fails or returns empty, `data-pi-trans-has-node="1"` is omitted so `replace` mode never loses the tail of the original paragraph.

### 3.3 Micro-Batch Queue, Race Protection & Fatal Circuit Breaker (`batch-queue.js`)

- **Batch parameters**: `BATCH_MAX_ITEMS = 20`, `BATCH_MAX_CHARS = 3000`, `BATCH_DELAY_MS = 180`, `INTERSECTION_ROOT_MARGIN = "450px 0px"`, `MUTATION_DEBOUNCE_MS = 450`.
- **Generation token & shutdown cleanup**:
  - Increment `generation` on every enable, disable, or circuit break. On disable/break, immediately `clearTimeout`, empty `pendingQueue`, and reset unsent `pending` markers.
  - When async replies arrive while `!enabled` or `reqGeneration !== currentGeneration`, discard them—**never write stale translations to the DOM**.
- **Tiered error handling (`D08`)**:
  - On `{ ok: false, code, error }`, invoke `onError({ code, error, fatal })` to show the in-page banner.
  - If `code` is in `FATAL_ERROR_CODES`: **break the circuit immediately** (`enabled = false`, halt enqueueing, clear `pendingQueue`, reset unfinished `pending` markers, keep existing translations and error banner) to prevent scroll-triggered error spam.
  - If transient (`TIMEOUT`, `UPSTREAM_ERROR`): show the banner and clear only the failed batch's `pending` markers without touching existing translations.

### 3.4 Non-Destructive Dual-Mode Rendering & Error Banner (`renderer.js`, `D08`)

- **Injected stylesheet (`<style id="pi-pure-trans-style">`)**:
  - **Bilingual mode (`bilingual`, default fixed left-border style)**: `.pi-trans-node` uses `display: block; margin-top: 4px; margin-bottom: 6px; opacity: 0.86; font-size: 0.95em; line-height: 1.6; border-left: 2px solid rgba(100, 149, 237, 0.6); padding-left: 8px; font-weight: normal;`.
  - **Translation-only mode (`replace`, zero node moves, safe for React/Vue)**:
    - Applies only under `html[data-pi-display-mode="replace"]:not(.pi-trans-hidden)` on elements carrying `data-pi-trans-has-node="1"` (untranslated/pending/failed paragraphs remain visible—never blank screens).
    - Hides original bare text and inline children: `[data-pi-trans-has-node="1"] { font-size: 0 !important; line-height: 0 !important; }` and `[data-pi-trans-has-node="1"] > :not(.pi-trans-node) { display: none !important; }`.
    - Restores original typography: `[data-pi-trans-has-node="1"] > .pi-trans-node { display: inline !important; font-size: var(--pi-orig-fs, 1rem) !important; line-height: var(--pi-orig-lh, 1.6) !important; margin: 0 !important; padding: 0 !important; border: none !important; opacity: 1 !important; font-weight: inherit; }` (`inline` keeps `<li>` `::marker` aligned on the first line).
    - Preserves list markers: `li[data-pi-trans-has-node="1"]::marker { font-size: var(--pi-orig-fs, 1rem); }`.
  - **Hidden state**: `.pi-trans-hidden .pi-trans-node { display: none !important; }` (and `:not(.pi-trans-hidden)` automatically restores hidden original text and links in `replace` mode).
- **Render sequence & measurement-order invariant**:
  - Empty translations or text identical to the source mark `data-pi-trans-state="done"` only (**never set `data-pi-trans-has-node="1"`**) and insert no empty node.
  - **Measurement-order rule**: **Before** setting `data-pi-trans-has-node="1"`, call `getComputedStyle(el)` to capture `fontSize` / `lineHeight` into `--pi-orig-fs` / `--pi-orig-lh` (with safe fallbacks in stub environments), and **only afterward** append `<span class="pi-trans-node" translate="no">` and set `data-pi-trans-has-node="1"`—preventing `0px` capture when already in `replace` mode.
  - Create `<span class="pi-trans-node" translate="no">` and write **exclusively via `textContent`** (never `innerHTML`/`insertAdjacentHTML`).
- **Error banner (`showErrorBanner` / `clearErrorBanner`)**:
  - Fixed top-right `.pi-trans-error-banner` (`z-index: 2147483647`, `translate="no"`, unaffected by `.pi-trans-hidden`), single instance overwritten on update.
  - Title and body written strictly via `textContent` (zero XSS); includes "Open settings" (`OPEN_OPTIONS`) and "Close" buttons; automatically cleared when translation is re-enabled.

### 3.5 Context Menu Orchestration & Minimal Settings Page (`background-app.js`, `content-app.js`, `options-app.js`, `D09`)

- **Context menu tree (registered on `onInstalledOrStartup` under a single parent item)**:
  - Parent: `Pi 网页翻译` (`id: "pi-trans-root"`, `contexts: ["page", "selection", "link"]`)
    1. Toggle page translation (`开启 / 隐藏当前页翻译`, `id: "pi-trans-toggle"`) → sends `TOGGLE_TRANSLATE` to active tab
    2. Separator (`id: "pi-trans-sep-1"`)
    3. Bilingual (`双语对照`, `id: "pi-trans-mode-bilingual"`, `type: "radio"`, synced with `displayMode`)
    4. Translation only (`仅译文（覆盖原文）`, `id: "pi-trans-mode-replace"`, `type: "radio"`, synced with `displayMode`)
    5. Separator (`id: "pi-trans-sep-2"`)
    6. Open settings (`打开翻译设置…`, `id: "pi-trans-open-options"`) → calls `adapter.ui.openOptionsPage()`
  - Clicking either radio item writes `storage.local.displayMode` and sends `{ type: "SET_DISPLAY_MODE", displayMode, ensureEnabled: true }` to the active tab (0ms switch if already enabled; enables immediately in that mode if not).
  - Subscribing to `adapter.storage.onChanged` keeps context-menu radio state and open tabs' `document.documentElement.dataset.piDisplayMode` synchronized when settings change.
- **`background-app.js`**:
  - Routes requests via `fetch("http://127.0.0.1:<port>/...")` with `X-Pi-Bridge: 1`; normalizes network errors to `BRIDGE_UNREACHABLE`.
  - **Reads fresh config from `adapter.storage.get(DEFAULT_CONFIG)` on every `CHECK_HEALTH` / `LIST_MODELS` / `TRANSLATE_BATCH`** (never caches stale `port`/`model`/`targetLang` in volatile Service Worker memory).
  - Handles `CHECK_HEALTH`, `LIST_MODELS`, `TRANSLATE_BATCH` (validates explicit `model` first, forwards `{ code, error }` verbatim), and `OPEN_OPTIONS`.
  - Clicking the toolbar icon (`onActionClicked`) opens settings directly via `adapter.ui.openOptionsPage()`.
- **`content-app.js`**: Initializes `document.documentElement.dataset.piDisplayMode` from storage, listens to `adapter.storage.onChanged`, and handles `TOGGLE_TRANSLATE` and `SET_DISPLAY_MODE`. *Expected Wave 1 behavior*: After changing `model`/`targetLang` on an already translated page, newly queued paragraphs use the new settings immediately while already-`done` paragraphs stay untouched until reload. Loading or reloading an unpacked extension in Chrome requires refreshing open tabs to inject the new content script.
- **`options-app.js` (minimal keyless settings page; see [prototype/v1](../prototype/v1/README.md))**:
  - Header version badge dynamically displays `v${adapter.meta.extensionVersion}`.
  - Exposes only 4 fields: local port (`port`), required translation model dropdown + refresh (`model`), display mode radio cards (`displayMode`, noting inline links hide in plain-text replace mode), and target language (`targetLang`), plus read-only notes (lowest forced thinking, keyless local guard, context-menu usage, **zero shortcut hints**).
  - Diagnostics card displays extension version, bridge version, protocol version, and local Pi version; alerts prominently on `health.protocolVersion !== BRIDGE_PROTOCOL_VERSION` (or missing) and shows a non-blocking restart reminder when only `health.bridgeVersion !== adapter.meta.extensionVersion`.
  - Automatically fetches `LIST_MODELS` on load; blocks saving and highlights in red if no model is selected or the saved model is unavailable.

---

## 4. Chrome MV3 Adapter Contract (`extension/adapters/chrome/`, `P7`)

- **`manifest.json` (least-privilege, zero shortcuts)**:
  - `manifest_version: 3`, `name: "Pi Pure Translator"`, `version` injected from root `package.json` at build time (core `MAJOR.MINOR.PATCH` in `version`, full SemVer in `version_name` for prereleases).
  - `permissions: ["storage", "activeTab", "contextMenus"]`, `host_permissions: ["http://127.0.0.1/*"]`.
  - `background: { service_worker: "background.js", type: "module" }`.
  - `icons: { "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" }` (copied directly from repo-root SSOT [assets/logo](../../../../../assets/logo/README.md); no duplicate copy stored under the adapter directory).
  - `action: { default_title: "Pi Pure Translator — 打开设置", default_icon: { "16": "icons/icon-16.png", "32": "icons/icon-32.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" } }`.
  - **Must not declare `commands`**.
  - `options_ui: { page: "options.html", open_in_tab: true }`.
  - `content_scripts`: `matches: ["http://*/*", "https://*/*"]`, `js: ["content.js"]`, `run_at: "document_idle"`.
- **Thin entry files**: `adapter.js` implements `BrowserAdapter` (including `contextMenus`, `storage.onChanged`, `ui.openOptionsPage`, `meta: { browserName: "chrome", extensionVersion: chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version }`). `background.js`, `content.js`, and `options.js` stay `<= ~25` lines each, solely passing `chromeAdapter` into `core/*-app.js`.

---

## 5. Zero-Dependency Build Assembly Contract

- Usage: `bun run scripts/build-extension.ts --target chrome` (supports `--out <dir>` for tests and `--zip` to package a release archive with macOS `zip`; unknown target exits `1`).
- Bundling rules (native Bun `1.3.14` `Bun.build`, zero third-party deps):
  - Read and SemVer-validate `version` from root `package.json` (`MAJOR.MINOR.PATCH` plus optional `-prerelease`), writing the numeric core version to `dist/chrome/manifest.json` `version` (and full SemVer to `version_name` if prerelease).
  - `content.js`: `format: "iife"`, `target: "browser"` (no top-level `import`/`export`, directly compatible with MV3 `content_scripts`).
  - `background.js` & `options.js`: `format: "esm"`, `target: "browser"`.
  - Copy `extension/adapters/chrome/options.html` and copy `icon-{16,32,48,128}.png` directly from repo root [assets/logo](../../../../../assets/logo/README.md) into `dist/chrome/icons/`.
  - With `--zip`, use system `zip` to package `dist/chrome/` into `dist/pi-browser-translation-chrome-v<version>.zip` (ignored by Git, for private internal distribution or backups).
- Output directory `dist/chrome/` loads directly in Chrome `159` via `chrome://extensions/` → **Load unpacked** with no extra tooling.
