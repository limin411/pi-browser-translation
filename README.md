<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>Zero-daemon, privacy-first bilingual web page translation extension for Chrome MV3</strong><br />
  Powered directly by <code>@earendil-works/pi-ai</code> · 39+ official providers · forced lowest thinking tier · 0ms lossless bilingual / replace switching
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 Languages" />
</p>

<p align="center">
  English | <a href="README.zh-CN.md">简体中文</a>
</p>

---

## Preview

| Bilingual Web Reading | Minimal Single-Column Settings |
| :---: | :---: |
| ![Bilingual web translation preview](assets/screenshots/bilingual-preview.png) | ![Pi Browser Translation settings page](assets/screenshots/options-en.png) |

## Key Features

- **Zero Local Daemon**: No local HTTP bridge, CLI daemon, or `launchd` background service required. The Chrome MV3 Service Worker bundles browser-compatible `@earendil-works/pi-ai` subpackages directly and works out of the box.
- **Full Official `@earendil-works/pi-ai` Catalog + On-Demand Live Discovery**: Dynamically syncs all browser-compatible API-key chat providers from `@earendil-works/pi-ai/providers/all` (currently **39 built-in providers / 1,400+ chat models** across MiniMax, DeepSeek, Moonshot/Kimi, Z.AI, Qwen, Ant Ling, Xiaomi MiMo, OpenAI, Anthropic, Google Gemini, Vertex AI Express, OpenRouter, Vercel AI Gateway, Azure OpenAI, GitHub Copilot, Hugging Face, xAI, Groq, Mistral, Meta, Together, Fireworks, Cerebras, NVIDIA NIM, Baseten, OpenCode, Pi Radius, and Cloudflare Workers AI), plus `custom-openai`, `custom-anthropic`, and `custom-google` endpoints (compatible with Ollama, LM Studio, and self-hosted gateways). Click **Fetch Models** in settings to query `/models` on demand, highlight unlisted releases on top, and cache results locally with zero background polling.
- **Minimal Single-Config UI**: Configure Provider, Model, API Key, and collapsible Base URL through accessible searchable pickers with connection testing, unsaved-change tracking, and explicit model selection (zero silent fallback).
- **Forced Lowest Thinking Tier**: Automatically clamps built-in models via `clampThinkingLevel(model, "off")` from `@earendil-works/pi-ai/models` (disabling extra reasoning or clamping reasoning-mandatory models to their lowest tier), and exposes explicit protocol-aware disable-thinking controls for custom/unlisted endpoints.
- **Non-Destructive Dual Display Modes**: Pure-CSS `0ms` lossless switching between **Bilingual** and **Translation Only (Replace Original)** without removing or moving original DOM nodes, keeping React/Vue SPAs and inline `<a>` links intact.
- **Concurrent Streaming & Persistent Model-Isolated Cache**: Combines an in-memory `LRUCache(2000)` with a 5,000-entry IndexedDB persistent cache (isolated by `provider + model + baseUrl + targetLang + text`), cross-batch in-flight deduplication, `Semaphore(4)` concurrency capping, viewport-prioritized batching, and JSONL streaming progressive rendering over `runtime.connect`.
- **Minimal Context Menu & 8-Language Full-Stack i18n**: Registers zero global `commands` shortcuts and keeps a single right-click **Translate / Original** toggle. Full UI, context menu, toolbar tooltip, in-page banner, and background error localization across **8 languages** (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi`).
- **Privacy & XSS Safety by Construction**: API keys stay solely in local `chrome.storage.local` and are redacted from error messages; requests connect directly to your configured provider with zero third-party relay; every translated segment and error banner writes exclusively via `textContent` (zero `innerHTML`). See [PRIVACY.md](PRIVACY.md).

## Quick Start

### Option A: Install from GitHub Releases

1. Download the latest `pi-browser-translation-chrome-v*.zip` from [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) and extract it.
2. Open `chrome://extensions/` and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

### Option B: Build from Source

Prerequisites: [Bun](https://bun.sh/) `>= 1.2.0`

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select this repository's `dist/chrome/` directory.
3. After rebuilding or reloading the extension, click refresh on `chrome://extensions/` and **reload any open target tabs** so the updated content script attaches.

### Configure Your AI Model

1. Click the **Pi Browser Translation** icon in the Chrome toolbar to open Settings (**Model** / **Preferences** / **Guide & Privacy**).
2. Choose a provider and model (click **Fetch Models** to query newly released or local Ollama/gateway models, or enter a custom model ID), then provide your API key (optional for local custom endpoints and public OpenRouter listings).
3. Click **Test Connection** to verify latency and lowest thinking tier, then click **Save Settings**.

## Daily Usage

Right-click any article or empty area on a page and click **Translate / Original** to toggle translation for the current tab (clicking again restores original text in `0ms` while retaining cached translations). Display mode (`Bilingual` / `Translation Only`), target language, and cache controls live in the settings page opened from the toolbar icon.

Built-in protections:
- **Smart DOM extraction & typography adaptation**: Automatically skips `pre`/`code`/`svg`, visually hidden nodes (`.sr-only`, `1px` clips), breadcrumbs, control-only list items, short fragments, and pure numbers/punctuation, while stripping child `aria-hidden`/`tooltip` noise. Covers prose table cells (skipping file-tree grids), Hacker News headlines, and leading bare text inside mixed containers (such as `div.commtext`). Bilingual mode softens heading sizes and wraps `flex` row containers cleanly; replace mode enforces a readable line-height floor. Same-script paragraphs are automatically skipped (without blocking Simplified ↔ Traditional Chinese conversion), and paragraphs over `3000` characters split losslessly at sentence boundaries (including CJK and Devanagari `।`).
- **Error banner & circuit breaker**: Fatal errors (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`) surface a plain-text top-right banner and halt pending batches immediately; transient errors (`TIMEOUT`, `RATE_LIMITED`) display a notice without disturbing already translated paragraphs.

## Keeping `@earendil-works/pi-ai` & Model Catalog Up to Date

Audit bundled `@earendil-works/pi-ai` version, catalog snapshot date, catalog-vs-runtime parity, upstream providers, and latest npm release:

```bash
bun run check:models            # includes npm registry version check
bun run check:models -- --offline
```

GitHub automation included:
- [`.github/dependabot.yml`](.github/dependabot.yml): weekly npm & monthly GitHub Actions dependency updates.
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): runs Biome lint/format check, offline tests, catalog sync audit, and Chrome MV3 build on every push and PR.
- [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml): weekly check for new `@earendil-works/pi-ai` npm releases with a deduplicated tracking issue.
- [`.github/workflows/release.yml`](.github/workflows/release.yml): builds, verifies, checksums, and publishes Chrome MV3 `.zip` releases automatically on `v*` tag push.

## Packaging, Linting & Testing

```bash
# Lint & format check (Biome)
bun run check

# Full offline suite + native Headless Chrome CDP verification
bun test

# Offline suite only (for environments without Chrome)
PI_SKIP_BROWSER_TEST=1 bun test

# Opt-in live upstream provider test (requires PI_LIVE_API_KEY)
bun run test:live

# Build release zip (dist/pi-browser-translation-chrome-v<version>.zip)
bun run release:chrome
```

## Documentation & Community

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Roadmap & Backlog](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)
- [Privacy Policy](PRIVACY.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Logo & Icon Specification](assets/logo/README.md)

## License

Released under the [MIT License](LICENSE).
