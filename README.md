# Pi Browser Translation

English | [简体中文](README.zh-CN.md)

Lightweight plain-text bilingual web page translation browser extension (Chrome MV3 first · connects directly to `@earendil-works/pi-ai` multi-protocol models inside the extension · **zero local daemon** · forced lowest thinking tier · lossless 0ms bilingual / translation-only switching · context-menu only).

> Current architecture: pure browser extension (see [2026-12-27-direct-pi-ai specification (archived)](docs/tasks/archive/2026-12-27-direct-pi-ai/SPEC.md)); the earlier local bridge design is archived under [2026-12-26-init](docs/tasks/archive/2026-12-26-init/README.md).

## Key Features

- **Zero Local Daemon**: No local HTTP bridge port, `pi` CLI, or `launchd` background process required; the Chrome MV3 Service Worker bundles the `@earendil-works/pi-ai` browser subpackage directly and works out of the box.
- **Full Official `@earendil-works/pi-ai` Provider Catalog + On-Demand Live Model Fetching**: Automatically pulls all browser-compatible API-key chat providers directly from `@earendil-works/pi-ai/providers/all` (currently **39 built-in providers** / **1,400+ chat models**, including MiniMax CN/Global, DeepSeek, Moonshot CN/Global, Kimi For Coding, Z.AI CN/Global, Qwen Token Plan CN/Global/Individual, Ant Ling, Xiaomi MiMo & Token Plans, OpenAI, Anthropic, Google Gemini, Google Vertex AI Express, OpenRouter, Vercel AI Gateway, Azure OpenAI, GitHub Copilot, Hugging Face, xAI, Groq, Mistral, Meta, Together, Fireworks, Cerebras, NVIDIA NIM, Baseten, OpenCode Zen/Go, Pi Radius, and Cloudflare Workers AI), plus `custom-openai` / `custom-anthropic` / `custom-google` custom Base URLs (compatible with Ollama, LM Studio, and self-hosted gateways). Click **Fetch Models** (`拉取最新模型`) in settings to query the selected provider's `/models` endpoint directly on demand, highlight newly released unlisted models on top, and cache results locally in `chrome.storage.local` with zero background polling.
- **Single Minimal AI Configuration**: Configure "Provider + Model + API Key + collapsible Base URL" via custom searchable dropdown pickers on a centered single-column settings page, with connection testing and unsaved-changes alerts; enforces explicit model selection with zero silent fallback.
- **Forced Lowest Thinking Level**: Uses `clampThinkingLevel(model, "off")` from `@earendil-works/pi-ai/models` to automatically clamp every translation call to the model's lowest supported tier (models supporting `off` disable thinking completely; reasoning-mandatory models clamp to the lowest tier such as `low`).
- **Non-Destructive Dual Display Modes**: Supports **Bilingual** and **Translation Only (Replace Original)** with pure-CSS 0ms lossless switching; never moves or removes original DOM nodes, stays compatible with React/Vue SPAs, and restores original font sizes and line heights automatically.
- **Minimal Context Menu & 8-Language Full-Stack i18n**: Registers no `commands` global shortcuts; the page context menu keeps a single toggle button that automatically localizes alongside the settings UI, toolbar tooltip, in-page error banner, and background error messages across **8 target languages** (`Simplified Chinese`, `Traditional Chinese`, `English`, `Japanese`, `Korean`, `French`, `Russian`, `Hindi`), plus Chrome `_locales` manifest localization.
- **Privacy & Security**: API keys are stored solely in local `chrome.storage.local`; the Service Worker connects directly to the provider endpoint you configure with zero third-party cloud relay; all translations and error messages are written exclusively via `textContent` (zero `innerHTML`), and API keys are automatically redacted from error output.

## Quick Start

### 1. Install Dependencies and Build the Chrome MV3 Extension

```bash
bun install
bun run build:chrome
```

Build artifacts are written to `dist/chrome/` (`content.js` remains a lightweight IIFE without any model SDK, `options.js` includes only static model catalog metadata, and `background.js` bundles the `@earendil-works/pi-ai` browser runtime).

### 2. Load the Unpacked Extension in Chrome

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select this repository's `dist/chrome/` directory.
3. After rebuilding or reloading the extension, click refresh on `chrome://extensions/` and **reload any open target web page tabs** so the content script takes effect.

### 3. Configure and Test the AI Model

1. Click the extension icon in the Chrome toolbar to open the settings page (top pill navigation: Model Config `模型配置` / Translation Preferences `翻译偏好` / Usage & Privacy `使用与隐私`).
2. Under Model Config, choose a provider and specific model (click **Fetch Models** `拉取最新模型` to pull newly released or self-hosted models directly from the configured endpoint, or switch to a custom model ID), then enter your API key (optional for local custom Ollama endpoints and public OpenRouter model listing).
3. Click Test Connection (`测试连接`) to verify connectivity, latency, and lowest thinking tier, then click Save Settings (`保存设置`) to apply.

## Daily Usage

Right-click any article body or empty area on a web page and click **Translate/Original** (`翻译/原文`) to toggle translation for the current tab (clicking again restores the original text in 0ms while keeping cached translations). Display mode (`双语对照` bilingual / `仅译文（覆盖原文）` translation-only), target language, and model configuration are all managed on the settings page opened from the toolbar icon (in replace mode, inline `<a>` links are hidden along with the original text and restored 100% when switching back to bilingual or hiding translations).

Built-in protections:
- **Smart filtering, extended coverage, and typography adaptation**: Automatically skips `pre`/`code`/`svg`, visually clipped/hidden elements (`.sr-only`, `1px` clips, etc.), breadcrumbs, control-only list items, short strings, and pure numbers/punctuation, while stripping child `aria-hidden`/`tooltip` counter noise. Also covers prose table cells (skipping file-tree tables), Hacker News front-page headlines, and leading bare text inside mixed containers such as `div.commtext` (inserted in place without breaking child blocks). Bilingual mode softens heading font sizes and wraps `flex` row containers safely; replace mode enforces a tight line-height floor. Same-language paragraphs are automatically skipped for distinctive scripts (Simplified Chinese, Traditional Chinese without blocking SC↔TC conversion, Japanese, Korean, Russian, and Hindi). Paragraphs exceeding `3000` characters are split losslessly at sentence boundaries (including CJK and Devanagari `।`) and reassembled into a single translation node once completed.
- **Error banner and circuit breaker**: When no model is configured (`MODEL_NOT_CONFIGURED`), authentication fails (`AUTH_ERROR`), or the model is unavailable (`MODEL_UNAVAILABLE`), a plain-text error banner appears in the top-right corner and immediately breaks the queue; transient errors (such as `TIMEOUT` or `RATE_LIMITED`) display the banner without disturbing already translated content.
- **Model-isolated persistent cache, streaming, and concurrency**: The Service Worker combines an in-memory `LRUCache(2000)` with a persistent IndexedDB LRU cache (`5000` entries, clearable in settings), strictly isolated by `provider/model + baseUrl + targetLang + text`, plus cross-batch in-flight deduplication, a `Semaphore(4)` concurrency cap, viewport-prioritized concurrent batching (adaptive `5`-item first batch, `10`-item follow-up batches, `3`-way tab concurrency), and JSONL streaming progressive rendering over `runtime.connect`. Custom/unlisted endpoints also expose an explicit disable-thinking protocol selector.

## Keeping Model Catalog & `@earendil-works/pi-ai` Up to Date

- **Local / CI catalog audit**: Verify bundled `@earendil-works/pi-ai` version, catalog snapshot date, catalog-vs-runtime provider parity, newly added upstream providers, and latest npm release:

```bash
bun run check:models            # includes npm registry version check
bun run check:models -- --offline
```

- **GitHub automation**:
  - [`.github/dependabot.yml`](.github/dependabot.yml) checks npm & GitHub Actions dependencies weekly.
  - [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs offline tests, catalog sync audit, and Chrome MV3 build on every push and PR.
  - [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml) checks weekly for newer `@earendil-works/pi-ai` releases and opens or updates a single deduplicated tracking issue with sync instructions.

## Packaging & Versioning

- The root [package.json](package.json) is the single source of truth (SSOT) for versioning; product releases are recorded in [CHANGELOG.md](CHANGELOG.md).
- Build a release archive (outputs `dist/pi-browser-translation-chrome-v<version>.zip`, ignored by `.gitignore`):

```bash
bun run release:chrome
```

## Testing & Verification

Run the full offline test suite (includes local mock HTTP protocol tests for `@earendil-works/pi-ai`, core unit tests, build/static-boundary/link checks, and native Headless Chrome CDP engine verification):

```bash
bun test
```

Skip local Headless Chrome CDP tests (for environments without Chrome):

```bash
PI_SKIP_BROWSER_TEST=1 bun test
```

Run live upstream `@earendil-works/pi-ai` integration tests on demand (skipped by default in `bun test`; requires `PI_LIVE_API_KEY` or local `~/.pi/agent/auth.json`):

```bash
env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY bun run test:live
```

## Related Documentation

- [Current Direct-Extension Contract (Archived)](docs/tasks/archive/2026-12-27-direct-pi-ai/SPEC.md)
- [Product Logo & Icon Specification](assets/logo/README.md)
- [Changelog](CHANGELOG.md)
- [Roadmap & Backlog](docs/ROADMAP.md)
- [Task Index](docs/tasks/README.md)
