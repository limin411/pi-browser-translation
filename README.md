<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>Zero-daemon, privacy-first web page translation extension for Chrome, Edge, Firefox, and Safari (macOS) MV3</strong><br />
  Powered directly by <code>@earendil-works/pi-ai</code> · 39+ official providers · forced lowest thinking tier · lossless translation-only reading with 0ms restore
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome, Edge, Firefox & Safari (macOS) MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 Languages" />
</p>

<p align="center">
  English | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## Preview

| Translation-Only Web Reading | Study Mode, Follow-Up Chat & Read Aloud |
| :---: | :---: |
| ![Translation-only web reading preview](assets/screenshots/translation-preview.png) | ![Study mode card with side follow-up chat and read aloud bar](assets/screenshots/study-popover-en.png) |

| 6-Tab Settings — Model | 7-Day Token Usage |
| :---: | :---: |
| ![Pi Browser Translation settings page](assets/screenshots/options-en.png) | ![Local 7-day token usage statistics](assets/screenshots/options-usage-en.png) |

<details>
<summary>More Settings Screenshots: Preferences, Read Aloud (TTS) & Custom Shortcuts</summary>

| Preferences (Offline Dictionary & Site Rules) | Read Aloud (TTS) |
| :---: | :---: |
| ![Preferences settings tab with offline dictionary and per-site auto-translate](assets/screenshots/options-prefs-en.png) | ![Read aloud TTS settings tab](assets/screenshots/options-tts-en.png) |

| Custom Keyboard Shortcuts |
| :---: |
| ![Custom keyboard shortcuts settings tab](assets/screenshots/options-shortcuts-en.png) |

</details>

## Key Features

- **Zero Local Daemon**: No local HTTP bridge, CLI daemon, or `launchd` background service required. The extension's MV3 background runtime (Service Worker on Chrome, Edge, and Safari; module background script on Firefox) bundles browser-compatible `@earendil-works/pi-ai` subpackages directly and works out of the box.
- **Built-in Offline Dictionary & Navigation Translation**: An optional (default-on) bundled English → Simplified Chinese lexicon (79,900+ curated entries, one concise gloss per entry without `；` separators, strict single-word matching, no runtime lemmatization, common plurals and inflected forms included) replaces standalone English words before cache/network with zero cache writes or token usage; unmatched text still uses the configured AI model. Breadcrumbs and in-page table-of-contents / sidebar outline navigation translate by default (conservative detection, no toggle), visible text buttons are translated, and protected brand/product terms (Docker, Docker Hub, Docker Desktop, Kubernetes, GitHub, OpenAI, Anthropic, Linux, macOS, sbx, pi) stay untranslated, while header/footer primary navigation, pagination, menus, toolbars, and icon-only widgets remain skipped.
- **Full Official `@earendil-works/pi-ai` Catalog + On-Demand Live Discovery**: Dynamically syncs all browser-compatible API-key chat providers from `@earendil-works/pi-ai/providers/all` (**39 built-in providers / 1,400+ chat models**) plus `custom-openai`, `custom-anthropic`, and `custom-google` endpoints (Ollama, LM Studio, self-hosted gateways). Click **Fetch Models** in settings to query `/models` on demand, highlight newly discovered models on top, and cache results locally with zero background polling.
- **Slim, Accessible Single-Config UI**: Centered single-column settings with 6 tabs (**Model** / **Preferences** / **Read Aloud** / **Shortcuts** / **Usage** / **Guide & Privacy**), searchable provider/model pickers, a custom non-native target-language dropdown, collapsible Base URL, connection testing, per-section unsaved-change protection (tab dirty dots, **Unsaved changes** badge, **Discard Changes**, and `beforeunload` warning), and explicit model selection (zero silent fallback).
- **Per-Site Auto-Translate, Toolbar Badge & Cancellable Progress**: Manage **Always auto-translate** and **Never auto-translate** domain lists in **Preferences** (domain + subdomain matching, **Never** wins, saved immediately for the next page load, manual actions unaffected). The toolbar icon badge shows per-tab status (`…` translating, `✓` done, `!` error), and an indeterminate bottom-right progress bar offers **Stop** to cancel in-flight work while keeping already translated text visible and resuming remaining segments on the next toggle.
- **Forced Lowest Thinking Tier**: Built-in models clamp via `clampThinkingLevel(model, "off")` (disabling extra reasoning or clamping reasoning-mandatory models to their lowest tier), and custom/unlisted endpoints expose explicit protocol-aware disable-thinking controls.
- **Non-Destructive Translation-Only Mode + Inline Style Preservation**: Replaces visible text in place without removing or moving original nodes across both light DOM and open Shadow DOM — preserving native `em` margins, table padding, CJK typography guardrails, inline formatting (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`), and React/Vue SPAs, with `0ms` restore back to the original page.
- **Selection Translation (Fast & Study Modes, Resizable Popover)**: Right-clicking blank/link areas shows **Translate / Original**, while selecting text offers **Translate Selection** (plus **Read Aloud Selection** when TTS is enabled). Switch between **Fast Translate** (translation only, lowest latency/tokens) and **Study Mode** (balanced study cards: phonetic, part of speech & lemma hint, 1–2 core senses, two bilingual examples, collocations, related terms, and optional word parts/usage for words; structure, key expressions, and usage notes for sentences — simple items stay concise without being reduced to translation only). The plain-text popover starts at up to 480px wide / 65vh tall as a single white rounded card with a soft shadow, can be dragged by its header and resized from any edge or corner via invisible drag zones with resize cursors (no visible grip, size remembered), stays open when clicking elsewhere, and closes explicitly via the header **×** button or `Esc` (with Copy, long-text chunking, and independence from the whole-page toggle). When Read Aloud is configured, a source-only speaker button plays/stops inline; Study cards use a dictionary-style layout (label/value rows, quoted bilingual examples, bulleted senses, chip collocations and related terms). Study Mode offers a **Continue follow-up** button that opens an on-demand side chat pane beside the card (~420px wide by default and remembered, opens with at least 60% screen height even on short cards, stays resizable from all edges and corners (dragging the left edge resizes the card width, the right edge resizes the chat column, top/bottom edges adjust height, opposite edges stay anchored), independent scrolling, input pinned at the bottom, and a full-width card/chat switch on windows ≤920px; when the side chat opens, it becomes two independent white rounded cards with their own corners and shadows separated by a 12px gap, while the narrow overlay chat stays a single white rounded card) with the latest 3 Q&A rounds kept per card. Follow-ups may also invoke a model-decided `web_search` tool backed by keyless public search providers (Tavily keyless mode, TinyFish keyless MCP, Firecrawl keyless cloud, and DuckDuckGo HTML fallback) with no search API key required; the chat pane streams live thinking/searching/answering status, renders a safe lightweight Markdown answer (paragraphs, lists, bold, inline code, fenced code, quotes), displays a collapsible search trace with each query and result count plus a collapsed-by-default sources section with clickable source cards (validated http/https links opening in a new tab), treats search results as untrusted context, and surfaces failures explicitly with retry. Popover, chat, speech/progress bars, and Settings use restrained fade/slide entrance and interaction motion (with all motion disabled under `prefers-reduced-motion`), plus refined card/composer shadows and hover feedback.
- **Standalone Read Aloud (TTS)**: Dedicated **Read Aloud** tab supporting any OpenAI `/v1/audio/speech` cloud or local/self-hosted server (never OS/browser `speechSynthesis`), with one-click copy of current AI Base URL & API Key, fixed speaking-speed presets (`0.75× / 1.0× / 1.25× / 1.5×`, default `1.0×`, speed-scoped cache key, explicit error without silent `1.0×` fallback), live **Test Voice**, in-memory Web Audio playback (`AudioContext`), a 150-clip local IndexedDB audio cache, standalone selection menu **Read Aloud Selection** (up to 2,000 chars), and a compact bottom-right status/stop bar.
- **Custom Keyboard Shortcuts**: Dedicated **Shortcuts** tab lets you record keys directly in Settings for **Page Translate / Original** (default `Alt+P` / macOS `Option+P`, no selection required), **Translate Selection** (default `Alt+T` / macOS `Option+T`), and **Read Aloud Selection** (default `Alt+S` / macOS `Option+S`) to bypass the browser's nested context submenu when Read Aloud is enabled. Matches physical `e.code` (macOS `Option`-safe), ignores inputs/editors and empty selections (for selection actions), blocks duplicate bindings across all three actions, and rejects platform-aware reserved browser/OS shortcuts (e.g., `Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`, `F5/F11/F12`, `Alt+F4`).
- **Local 7-Day Token Usage Stats**: Dedicated **Usage** tab tracks rolling 7-day actual translation token consumption (total, input, output, requests, optional prompt cache-read note, and daily trend bars) strictly in extension local storage (`storage.local`) with one-click reset. Cache hits count as `0` tokens and connection tests are excluded.
- **Concurrent Streaming, Persistent Cache & Lean Bundles**: Combines an in-memory `LRUCache(2000)` with a 5,000-entry IndexedDB persistent cache (isolated by `provider + model + baseUrl + targetLang + text`), cross-batch in-flight deduplication, `Semaphore(4)` concurrency capping, viewport-prioritized batching, JSONL streaming over `runtime.connect`, incremental DOM mutation scanning, background config caching, and enforced lean bundle caps (`content.js < 100 KB` minified IIFE with active locale copy and popover CSS delivered lazily via `GET_CONTENT_COPY`; `options.js < 260 KB` slimmed catalog snapshot with lazy UI locale chunks, down from 1.24 MB).
- **8-Language Full-Stack i18n & Privacy by Construction**: Localized UI, context menus, toolbar tooltips, selection popover, in-page banners, and background errors across `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, and `hi`. API keys stay solely in extension local storage (`storage.local`) and are redacted from errors; all translations and overlays render strictly via `textContent` (zero `innerHTML`). See [PRIVACY.md](PRIVACY.md).

## Quick Start

### Option A: Install from GitHub Releases

1. Download the release package for your browser from [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases):
   - **Chrome / Edge** (and Chromium browsers such as Brave, Arc, and Vivaldi): `pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox (`>= 140`)**: `pi-browser-translation-firefox-v*.zip`
   - **Safari (macOS)**: `pi-browser-translation-safari-v*.zip` (Web Extension source for App Store Connect or `safari-web-extension-converter`)
2. **Chrome / Edge**: Open `chrome://extensions/` or `edge://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the extracted folder.
3. **Firefox**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `manifest.json` in the extracted folder. Mozilla AMO requires signed builds for permanent installation; if host permissions are missing, click **Grant Website Access** in the one-click banner on the Settings page.
4. **Safari (macOS)**: Build or convert the Safari Web Extension with Xcode (see Option B), enable **Develop → Allow Unsigned Extensions** in Safari, run the generated app, and allow website access in **Safari Settings → Extensions**.

### Option B: Build from Source

Prerequisites: [Bun](https://bun.sh/) `>= 1.2.0` (macOS with Xcode for Safari app packaging)

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # or build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # macOS + Xcode only
```

1. **Chrome / Edge**: Open `chrome://extensions/` or `edge://extensions/`, enable **Developer mode**, click **Load unpacked**, and select `dist/chrome/` or `dist/edge/`.
2. **Firefox (`>= 140`)**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `dist/firefox/manifest.json`. If host permissions are missing, open the extension Settings and click **Grant Website Access**.
3. **Safari (macOS)**: Run `bun run build:safari && bun run build:safari:app -- --build`, enable **Develop → Allow Unsigned Extensions** in Safari, open the built app under `dist/safari-app/`, and allow website access in **Safari Settings → Extensions**.
4. After rebuilding or reloading the extension, refresh the extension and **reload any open target tabs** so the updated content script attaches.

### Configure Your AI Model

1. Click the **Pi Browser Translation** icon in the browser toolbar to open Settings (**Model** / **Preferences** / **Read Aloud** / **Shortcuts** / **Usage** / **Guide & Privacy**).
2. Choose a provider and model (click **Fetch Models** to query newly released or local Ollama/gateway models, or enter a custom model ID), then provide your API key (optional for local custom endpoints and public OpenRouter listings).
3. Click **Test Connection** to verify latency and lowest thinking tier, then click **Save Settings**.

## Daily Usage

| Action | Context Menu | Default Shortcut | Notes |
| --- | --- | --- | --- |
| **Page Translate / Original** | **Translate / Original** (page/link) | `Alt+P` / macOS `Option+P` | No selection needed; repeat to restore original in `0ms` while keeping cache |
| **Translate Selection** | **Translate Selection** | `Alt+T` / macOS `Option+T` | Opens draggable plain-text popover (Fast or Study Mode; header **×** or `Esc` to dismiss) |
| **Read Aloud Selection** | **Read Aloud Selection** | `Alt+S` / macOS `Option+S` | Requires OpenAI `/v1/audio/speech` enabled in **Read Aloud**; stop via bottom-right bar or `Esc` |

- **Settings & usage**: Open the settings page from the toolbar icon to pick target language via the custom dropdown, switch Fast/Study mode, customize page and selection shortcuts, clear local cache, or review/reset 7-day token usage.

Built-in protections:
- **Precision DOM extraction & live updates**: Covers prose blocks (`p`, `li`, `h1`–`h6`, `blockquote`, `dd`, `dt`, `summary`, `figcaption`, `caption`, `legend`), short headings/table headers (`>= 2` chars with letters), ordinary tables (skipping file-tree/grid tables, filenames, and relative times), SPA leaf `div`/`span`/`article`/`section` text blocks (`>= 12` chars outside toolbars/nav), Hacker News headlines, mixed containers (`div.commtext`), open Shadow DOM trees, and in-place DOM text mutations (`characterData`). Translates breadcrumbs and in-page table-of-contents / sidebar outline navigation by default (conservative detection, no toggle), now also translates visible-text buttons (including button-styled actions) and preserves protected brand/product terms via verbatim slots, while intentionally skipping header/banner chrome, header/footer `<nav>` navigation, pagination, menus/toolbars, icon-only buttons, tabs/tablists, `pre`/`code`/`svg`, visually hidden nodes (`.sr-only`, `1px` clips), and same-script paragraphs (without blocking Simplified ↔ Traditional Chinese conversion) to preserve layout and save tokens. Segments over `3000` characters split losslessly at sentence boundaries (including CJK and Devanagari `।`).
- **Error banner & circuit breaker**: Fatal errors (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`, `PERMISSION_REQUIRED`) surface a plain-text top-right banner and halt pending batches immediately; transient errors (`TIMEOUT`, `RATE_LIMITED`) display a notice without disturbing already translated paragraphs.

## Keeping `@earendil-works/pi-ai` & Model Catalog Up to Date

```bash
bun run check:models            # includes npm registry version check
bun run check:models -- --offline
```

Included automation: [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), and [`.github/workflows/release.yml`](.github/workflows/release.yml).

## Packaging, Linting & Testing

```bash
bun run check                         # Biome lint & format check
bun run check:models -- --offline     # Verify catalog parity with @earendil-works/pi-ai
bun test                              # Full offline suite + native Headless Chrome CDP verification
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # Opt-in live upstream test (requires PI_LIVE_API_KEY)
bun run build:all                     # Build dist/{chrome,edge,firefox,safari}/
bun run build:safari:app -- --build   # macOS + Xcode only: generate & build Safari macOS app
bun run release:all                   # Package all 4 target ZIPs (release:chrome|edge|firefox|safari)
bun run qa:firefox                    # Disposable Docker QA: headless Firefox E2E
bun run qa:edge                       # Disposable Docker QA: headless Edge CDP
# Optional remote Docker offload:
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
```

## Documentation & Community

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Browser Store Publishing Guide](docs/STORE_PUBLISHING.md)
- [Roadmap & Backlog](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)
- [Privacy Policy](PRIVACY.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Logo & Icon Specification](assets/logo/README.md)

## License

Licensed under the [MIT License](LICENSE).
