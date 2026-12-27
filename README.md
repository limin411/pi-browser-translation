<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>Zero-daemon, privacy-first web page translation extension for Chrome MV3</strong><br />
  Powered directly by <code>@earendil-works/pi-ai</code> · 39+ official providers · forced lowest thinking tier · lossless translation-only reading with 0ms restore
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 Languages" />
</p>

<p align="center">
  English | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## Preview

| Translation-Only Web Reading | Study Mode & Read Aloud |
| :---: | :---: |
| ![Translation-only web reading preview](assets/screenshots/translation-preview.png) | ![Study mode popover and read aloud bar](assets/screenshots/study-popover-en.png) |

| 6-Tab Settings — Model | 7-Day Token Usage |
| :---: | :---: |
| ![Pi Browser Translation settings page](assets/screenshots/options-en.png) | ![Local 7-day token usage statistics](assets/screenshots/options-usage-en.png) |

<details>
<summary>More Settings Screenshots: Read Aloud (TTS) & Custom Shortcuts</summary>

| Read Aloud (TTS) | Custom Keyboard Shortcuts |
| :---: | :---: |
| ![Read aloud TTS settings tab](assets/screenshots/options-tts-en.png) | ![Custom keyboard shortcuts settings tab](assets/screenshots/options-shortcuts-en.png) |

</details>

## Key Features

- **Zero Local Daemon**: No local HTTP bridge, CLI daemon, or `launchd` background service required. The Chrome MV3 Service Worker bundles browser-compatible `@earendil-works/pi-ai` subpackages directly and works out of the box.
- **Full Official `@earendil-works/pi-ai` Catalog + On-Demand Live Discovery**: Dynamically syncs all browser-compatible API-key chat providers from `@earendil-works/pi-ai/providers/all` (**39 built-in providers / 1,400+ chat models**) plus `custom-openai`, `custom-anthropic`, and `custom-google` endpoints (Ollama, LM Studio, self-hosted gateways). Click **Fetch Models** in settings to query `/models` on demand, highlight newly discovered models on top, and cache results locally with zero background polling.
- **Slim, Accessible Single-Config UI**: Centered single-column settings with 6 tabs (**Model** / **Preferences** / **Read Aloud** / **Shortcuts** / **Usage** / **Guide & Privacy**), searchable provider/model pickers, a custom non-native target-language dropdown, collapsible Base URL, connection testing, unsaved-change tracking, and explicit model selection (zero silent fallback).
- **Forced Lowest Thinking Tier**: Built-in models clamp via `clampThinkingLevel(model, "off")` (disabling extra reasoning or clamping reasoning-mandatory models to their lowest tier), and custom/unlisted endpoints expose explicit protocol-aware disable-thinking controls.
- **Non-Destructive Translation-Only Mode + Inline Style Preservation**: Replaces visible text in place without removing or moving original nodes across both light DOM and open Shadow DOM — preserving native `em` margins, table padding, CJK typography guardrails, inline formatting (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`), and React/Vue SPAs, with `0ms` restore back to the original page.
- **Selection Translation (Fast & Study Modes, Draggable Popover)**: Right-clicking blank/link areas shows **Translate / Original**, while selecting text offers **Translate Selection** (plus **Read Aloud Selection** when TTS is enabled). Switch between **Fast Translate** (translation only, lowest latency/tokens) and **Study Mode** (adaptive context-aware notes for words, phrases, and single sentences — phonetic, part of speech & lemma hint, word parts, usage, collocations, examples, or sentence structure & key terms — keeping simple items minimal). The plain-text popover can be dragged by its header bar (viewport-clamped, position kept across `loading` → `ready`), stays open when clicking elsewhere on the page, and closes explicitly via **Close** or `Esc` (with Copy, long-text chunking, and independence from the whole-page toggle).
- **Standalone Read Aloud (TTS)**: Dedicated **Read Aloud** tab supporting any OpenAI `/v1/audio/speech` cloud or local/self-hosted server (never OS/browser `speechSynthesis`), with one-click copy of current AI Base URL & API Key, live **Test Voice**, in-memory Web Audio playback (`AudioContext`), a 150-clip local IndexedDB audio cache, standalone selection menu **Read Aloud Selection** (up to 2,000 chars), and a compact bottom-right status/stop bar.
- **Custom Keyboard Shortcuts**: Dedicated **Shortcuts** tab lets you record keys directly in Settings for **Page Translate / Original** (default `Alt+P` / macOS `Option+P`, no selection required), **Translate Selection** (default `Alt+T` / macOS `Option+T`), and **Read Aloud Selection** (default `Alt+S` / macOS `Option+S`) to bypass Chrome's nested context submenu when Read Aloud is enabled. Matches physical `e.code` (macOS `Option`-safe), ignores inputs/editors and empty selections (for selection actions), blocks duplicate bindings across all three actions, and rejects platform-aware reserved browser/OS shortcuts (e.g., `Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`, `F5/F11/F12`, `Alt+F4`).
- **Local 7-Day Token Usage Stats**: Dedicated **Usage** tab tracks rolling 7-day actual translation token consumption (total, input, output, requests, optional prompt cache-read note, and daily trend bars) strictly in `chrome.storage.local` with one-click reset. Cache hits count as `0` tokens and connection tests are excluded.
- **Concurrent Streaming, Persistent Cache & Lean Bundles**: Combines an in-memory `LRUCache(2000)` with a 5,000-entry IndexedDB persistent cache (isolated by `provider + model + baseUrl + targetLang + text`), cross-batch in-flight deduplication, `Semaphore(4)` concurrency capping, viewport-prioritized batching, JSONL streaming over `runtime.connect`, incremental DOM mutation scanning, background config caching, and enforced lean bundle caps (`content.js < 100 KB` syntax-minified IIFE; `options.js < 260 KB` slimmed catalog snapshot with lazy UI locale chunks, down from 1.24 MB).
- **8-Language Full-Stack i18n & Privacy by Construction**: Localized UI, context menus, toolbar tooltips, selection popover, in-page banners, and background errors across `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, and `hi`. API keys stay solely in `chrome.storage.local` and are redacted from errors; all translations and overlays render strictly via `textContent` (zero `innerHTML`). See [PRIVACY.md](PRIVACY.md).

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

1. Click the **Pi Browser Translation** icon in the Chrome toolbar to open Settings (**Model** / **Preferences** / **Read Aloud** / **Shortcuts** / **Usage** / **Guide & Privacy**).
2. Choose a provider and model (click **Fetch Models** to query newly released or local Ollama/gateway models, or enter a custom model ID), then provide your API key (optional for local custom endpoints and public OpenRouter listings).
3. Click **Test Connection** to verify latency and lowest thinking tier, then click **Save Settings**.

## Daily Usage

| Action | Context Menu | Default Shortcut | Notes |
| --- | --- | --- | --- |
| **Page Translate / Original** | **Translate / Original** (page/link) | `Alt+P` / macOS `Option+P` | No selection needed; repeat to restore original in `0ms` while keeping cache |
| **Translate Selection** | **Translate Selection** | `Alt+T` / macOS `Option+T` | Opens draggable plain-text popover (Fast or Study Mode; **Close** or `Esc` to dismiss) |
| **Read Aloud Selection** | **Read Aloud Selection** | `Alt+S` / macOS `Option+S` | Requires OpenAI `/v1/audio/speech` enabled in **Read Aloud**; stop via bottom-right bar or `Esc` |

- **Settings & usage**: Open the settings page from the toolbar icon to pick target language via the custom dropdown, switch Fast/Study mode, customize page and selection shortcuts, clear local cache, or review/reset 7-day token usage.

Built-in protections:
- **Precision DOM extraction & live updates**: Covers prose blocks (`p`, `li`, `h1`–`h6`, `blockquote`, `dd`, `dt`, `summary`, `figcaption`, `caption`, `legend`), short headings/table headers (`>= 2` chars with letters), ordinary tables (skipping file-tree/grid tables, filenames, and relative times), SPA leaf `div`/`span`/`article`/`section` text blocks (`>= 12` chars outside toolbars/nav), Hacker News headlines, mixed containers (`div.commtext`), open Shadow DOM trees, and in-place DOM text mutations (`characterData`). Intentionally skips navigation bars (`<nav>`), footers (`<footer>`), breadcrumbs/pagination, buttons/controls, `pre`/`code`/`svg`, visually hidden nodes (`.sr-only`, `1px` clips), and same-script paragraphs (without blocking Simplified ↔ Traditional Chinese conversion) to preserve layout and save tokens. Segments over `3000` characters split losslessly at sentence boundaries (including CJK and Devanagari `।`).
- **Error banner & circuit breaker**: Fatal errors (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`) surface a plain-text top-right banner and halt pending batches immediately; transient errors (`TIMEOUT`, `RATE_LIMITED`) display a notice without disturbing already translated paragraphs.

## Keeping `@earendil-works/pi-ai` & Model Catalog Up to Date

```bash
bun run check:models            # includes npm registry version check
bun run check:models -- --offline
```

Included automation: [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), and [`.github/workflows/release.yml`](.github/workflows/release.yml).

## Packaging, Linting & Testing

```bash
bun run check                 # Biome lint & format check
bun test                      # Full offline suite + native Headless Chrome CDP verification
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live             # Opt-in live upstream test (requires PI_LIVE_API_KEY)
bun run release:chrome        # Build dist/pi-browser-translation-chrome-v<version>.zip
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

Licensed under the [MIT License](LICENSE).
