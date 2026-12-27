# Pi Browser Translation · Scheme B: Pure Browser Extension Connecting Directly to `@earendil-works/pi-ai` (Single-Config Architecture)

[Task Index](../../README.md) · [Product README](../../../../README.md) · [Changelog](../../../../CHANGELOG.md) · [Logo Spec](../../../../assets/logo/README.md)

**Status**: Completed and archived (2026-12-27) · Supersedes the historical local bridge design (archived under [2026-12-26-init](../2026-12-26-init/README.md))

---

## 1. Architecture Decisions

1. **Zero Local Components / Zero Daemon**: Completely removes `bridge/`, `scripts/install-launchd.ts`, and bridge test suites. No local HTTP port or `launchd` service is needed; the extension works out of the box upon installation.
2. **Adopt the `@earendil-works/pi-ai` Browser Subpackage**: Inside the Chrome MV3 Service Worker (`background.js`), use `@earendil-works/pi-ai/models` and browser-safe provider factories (built-in DeepSeek, MiniMax CN/Global, OpenAI, Anthropic, Google Gemini, OpenRouter, xAI, Groq, Mistral, Moonshot CN/Global, Z.AI CN/Global, Qwen CN, Xiaomi, Together, Fireworks, Cerebras, NVIDIA, plus `custom-openai` / `custom-anthropic` / `custom-google` custom protocol endpoints) to orchestrate multi-protocol upstream models uniformly without hand-writing per-protocol HTTP adapters.
3. **Single Global AI Configuration and Minimal Settings Page**:
   - Does not maintain multiple profiles. The settings page uses a light, centered single-column layout with top pill navigation (`模型配置` Model Config / `翻译偏好` Translation Preferences / `使用与隐私` Usage & Privacy) and custom searchable dropdown pickers to manage a single "Provider + Model ID + API Key + collapsible Base URL" configuration along with global display mode and target language.
   - **No implicit default model or silent fallback**: Unconfigured returns `MODEL_NOT_CONFIGURED`, upstream auth failure returns `AUTH_ERROR`, and missing/unavailable model returns `MODEL_UNAVAILABLE`. Each displays an in-page error banner and breaks the queue—never silently switching to another model.
4. **Forced Lowest Thinking Level**: Every call uses `clampThinkingLevel(model, "off")` from `@earendil-works/pi-ai/models` to clamp to the model's lowest supported tier (models supporting `off` disable thinking entirely; reasoning-mandatory models clamp to the lowest tier such as `low`).
5. **Preserve All High-Standard Frontend Invariants**:
   - `extension/core/**` must never reference `chrome.*` or `browser.*` globals directly.
   - `content.js` remains a pure lightweight IIFE (does not bundle `@earendil-works/pi-ai`).
   - `options.js` depends only on static model catalog metadata (does not bundle the heavy upstream SDK).
   - Preserves and enhances `dom-extractor.js` (visually hidden/navigation/control-only list filtering, hidden child noise stripping, prose table cells and leading bare text inside mixed containers, pure-Chinese skipping, lossless `>3000`-character chunking), `batch-queue.js` (`20` items / `3000` chars / `180ms` + generation token + fatal error circuit breaker), `renderer.js` (non-destructive `bilingual`/`replace` 0ms CSS switching, `flex` row wrapping, softened heading sizing, tight line-height floor, in-place `insertBefore` rendering for mixed containers, and `textContent` XSS defense), and context-menu-only triggering (zero `commands` global shortcuts).
   - Service Worker includes a model-isolated `LRUCache(2000)`, `Semaphore(2)`, English prompt-injection guardrails, `<segments_json>` fence escaping, and API key redaction.
6. **Permissions and Privacy Boundary**:
   - Chrome MV3 `manifest.json` permissions: `permissions: ["storage", "activeTab", "contextMenus"]`, `host_permissions: ["https://*/*", "http://127.0.0.1/*", "http://localhost/*"]`.
   - API keys are stored only locally in `chrome.storage.local`; the Service Worker connects directly to the provider endpoint selected by the user with zero third-party cloud relay. All error messages redact API keys.
