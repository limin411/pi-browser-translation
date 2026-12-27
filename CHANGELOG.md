# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Selection context-menu translation with plain-text popover & adaptive Study Mode**: split context menus into mutually exclusive zero-submenu entries (`contexts: ["page", "link"]` → **Translate / Original**; `contexts: ["selection"]` → **Translate Selection**) and added `extension/core/selection-popover.js` rendering a `textContent`-only popover near the selection (optional cross-platform OpenAI `/v1/audio/speech` Listen/Stop playback via `extension/core/tts-client.js` + CSP-safe `AudioContext` `extension/core/audio-player.js` for `<= 400`-char selections with dedicated 150-clip IndexedDB caching and zero browser/OS `speechSynthesis`, plus Copy, Close, `Esc`/outside-click dismiss, long-text chunking, stale-request guarding, independent of the whole-page toggle) with full 8-language localization. Added **Preferences → Selection Mode** (`fast` default / `study`) and **Preferences → Read Aloud (TTS)** (optional BYOK cloud or localhost `/v1/audio/speech` configuration with **Fill from current model** and **Test Voice**). In Study Mode, words, phrases, and single-line sentences (`<= 280` chars / `<= 120` no-space CJK) route to `TRANSLATE_SELECTION_STUDY` with silent containing-sentence context capture (`<selection_context>`, context-hashed cache isolation, and injection-safe redaction) and section labels isolated in `extension/core/i18n-study.js` to keep `content.js` lean, switching between vocabulary notes (including optional inflected-word `lemma` hints merged into the POS pill) and concise sentence analysis (structure/key terms/usage without repeating the source sentence in the header) only when genuinely helpful—keeping simple words/sentences minimal and falling back to chunked `TRANSLATE_BATCH` for multi-line or longer passages.
- **Local 7-day token usage tracking (`Usage` tab)**: added a 3rd independent settings tab (`#usage`), `extension/core/usage-tracker.js` (rolling 7 local calendar days in `chrome.storage.local` with serialized writes), `usage` forwarding in `pi-ai-client.js`, and `onUsage` hooking in `translator-service.js` counting actual translation requests only (including selection translation; cache hits count as `0`, connection tests excluded), plus missing-usage and prompt cache-read notes and one-click reset.
- **6 localized root READMEs**: added `README.zh-TW.md`, `README.ja.md`, `README.ko.md`, `README.fr.md`, `README.ru.md`, and `README.hi.md` with a unified 8-language switcher bar across all 8 root READMEs, and included them in `tests/build.test.ts` path-hygiene and relative-link checks.

### Changed

- **Comprehensive DOM extraction coverage, open Shadow DOM & in-place re-translation**: expanded `BLOCK_SELECTOR`/`TRANSLATE_SELECTOR` with `dt`, `summary`, `caption`, `legend`, and `[data-testid='tweetText']`; lowered heading/label threshold to `>= 2` letter-containing chars and prose threshold to `>= 4` chars; opened ordinary table cells (still excluding `grid`/`treegrid`/`presentation`, file trees, filenames, and relative times); added SPA leaf `div`/`span`/`article`/`section` extraction (`>= 12` chars outside toolbars/nav); added open Shadow DOM discovery with synced hidden/script styles; and enabled `characterData` + `data-pi-trans-src` signature checks to re-translate in-place text updates.
- **Streamlined Translation-Only mode**: removed the Bilingual display mode toggle across core logic, options UI, protocol, all 8 locales, and Chrome `_locales`, keeping non-destructive inline translation-only rendering with preserved `em` layout, CJK typography guardrails, inline rich formatting (`<iN>`, `<cN>`, `<vN/>`), and 0ms restore to original text.
- **Custom non-native target-language dropdown**: replaced the 8-card radio grid in `options.html` with a `createCustomSelect` dropdown (`searchable: false`, zero native `<select>`), keeping UI locale switching gated on **Save Preferences**.
- **Long-lived `develop` branch workflow**: added `develop` to `.github/workflows/ci.yml` push triggers and updated `AGENTS.md` and `CONTRIBUTING.md` to document `develop` → `main` Merge Commit releases.
- **Slimmer `content.js` bundle & least-privilege content adapter**: isolated Chrome UI strings (`extension/core/i18n-browser-ui.js`), options target-language metadata (`extension/core/i18n.js`), AI/provider/cache/thinking constants (`extension/core/protocol.js`, keeping `protocol-constants.js` strictly content-safe), and a minimal `storage + messaging` content adapter (`extension/adapters/chrome/content-adapter.js`, validated by `assertContentAdapter`), and narrowed `content-app.js` storage reads to `DEFAULT_CONTENT_PREFS` (`targetLang` only, excluding `apiKey`).

### Performance

- **Incremental content observers, background config caching & `options.js` catalog slimming**: filtered extension-owned DOM mutations and switched `MutationObserver` to incremental subtree scanning while unobserving handled elements in `IntersectionObserver`; added `storage.onChanged`-invalidated config caching and validation deduplication in `background-app.js`; and extracted `extension/core/provider-catalog-source.js` with a `Bun.build` plugin in `scripts/build-extension.ts` so `dist/chrome/options.js` ships only a compact snapshot of the 39 browser-compatible providers (~320 KB, down from 1.24 MB).

## [0.2.0] - 2026-12-27

### Added

- **8-language target translation & full-stack internationalization**: expanded selectable target languages and UI localization to **Simplified Chinese (`zh-CN`), Traditional Chinese (`zh-TW`), English (`en`), Japanese (`ja`), Korean (`ko`), French (`fr`), Russian (`ru`), and Hindi (`hi`)** across modular locale packs (`extension/core/i18n-runtime.js`, `extension/core/i18n-errors.js`, `extension/core/locales/*.js`) and Chrome `_locales/*/messages.json`; saving a target language dynamically synchronizes the settings page, right-click context menu title, toolbar action tooltip, in-page error banner, content-script stream disconnect errors, and background validation/API errors, while keeping `content.js` lightweight via `protocol-constants.js` isolation; added script-aware same-language skipping (including Simplified ↔ Traditional Chinese distinction, Japanese, Korean, Russian, and Hindi) and Devanagari sentence boundary (`।`) splitting.
- **Concurrent streaming, IndexedDB persistent cache & custom thinking disable modes**: added JSONL progressive rendering over `runtime.connect`, viewport-prioritized concurrent batching (`5`-item first batch, `10`-item follow-up batches, `3`-way tab concurrency), cross-batch in-flight deduplication, `Semaphore(4)` concurrency cap, 5,000-entry IndexedDB persistent L2 cache layered behind the 2,000-entry memory LRU cache (clearable in settings), and protocol-aware custom thinking disable options for custom/unlisted endpoints.
- **On-demand live model discovery & catalog freshness tracking**: added multi-protocol `/models` fetching (`extension/core/model-discovery.js`, `LIST_MODELS` background message, and the **Fetch Models** button in `options.html`) supporting OpenAI-compatible (with versionless `/v1/models` fallback and Together array payloads), Anthropic Messages, and Google Gemini endpoints; caches discovered models per `(provider, baseUrl)` scope in `chrome.storage.local`, highlights newly discovered unlisted models on top, enables dropdown model selection for custom endpoints (Ollama/OneAPI/self-hosted gateways), and displays the bundled catalog snapshot date in the settings footer.
- **Maintenance CLI & GitHub automation**: added `bun run check:models` (`scripts/check-models.ts`) to verify `provider-catalog.js` vs `pi-ai-client.js` parity, detect newly added upstream `@earendil-works/pi-ai` providers, and check npm for newer releases, alongside `.github/dependabot.yml`, `.github/workflows/ci.yml`, `.github/workflows/check-pi-ai-updates.yml`, and `.github/workflows/release.yml` (automated Chrome MV3 zip + SHA-256 GitHub Release publishing on `v*` tags).
- **Open-source governance & documentation suite**: added `LICENSE` (MIT), `PRIVACY.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/ARCHITECTURE.md`, GitHub Issue YAML forms / PR template, Biome lint & format checks (`biome.json`, `.editorconfig`), and UI/translation screenshots in both English and Simplified Chinese READMEs.
- **Expanded real-site DOM coverage**: added safe extraction for prose table cells (`td`/`th` inside article/main/markdown containers while skipping file-list grids, filenames, and relative-time rows), Hacker News front-page headlines (`span.titleline`), and mixed containers with leading bare text before child blocks (e.g. `div.commtext` or `li` before `<p>`/`<ul>`) using in-place `insertBefore` rendering that preserves child blocks in `replace` mode.

### Changed

- **Direct `@earendil-works/pi-ai` browser architecture (zero local daemon)**: replaced the local Bun HTTP bridge (`bridge/`) and macOS `launchd` generator (`scripts/install-launchd.ts`) with direct `@earendil-works/pi-ai` multi-protocol execution inside the extension Service Worker.
- **Unified product branding (`Pi Browser Translation`)**: aligned `manifest.json`, all 8 Chrome `_locales`, settings UI titles, toolbar tooltips, and documentation under `Pi Browser Translation`.
- **Single AI configuration, light single-column settings UI & minimal context menu**: simplified configuration to a single global AI provider/model/API key/Base URL setup (removed multi-profile storage and submenu switching), redesigned `options.html` as a light single-column centered layout with top pill navigation (`Model` / `Preferences` / `Guide & Privacy`) and custom searchable pickers, and simplified the context menu to a single Translate / Original toggle button.
- **Full official `@earendil-works/pi-ai` browser provider catalog**: dynamically loads all 39 browser-compatible API-key chat providers (1,400+ chat models) directly from `@earendil-works/pi-ai/providers/all` plus `custom-openai` / `custom-anthropic` / `custom-google` endpoints with forced lowest-tier thinking (`clampThinkingLevel(model, "off")`). Future API-key providers added upstream in `@earendil-works/pi-ai` are picked up automatically on dependency update.
- **Modularized settings UI & test suites**: extracted `extension/adapters/chrome/options.css` from `options.html`, split `extension/core/options-app.js` into focused modules under `extension/core/options/`, and split core offline tests into domain-focused files (`dom-extractor.test.ts`, `translation-pipeline.test.ts`, `background-options.test.ts`, `i18n.test.ts`).

### Fixed

- **Real-site noise filtering & typography polish**: filtered visually hidden screen-reader elements (`.sr-only`, `clip: rect(0,0,0,0)`, `clip-path: inset(50%/100%)`, `<=2px` clipped overflow boxes), navigation/breadcrumb/pagination/skip-link/control-only list items, and stripped `[aria-hidden="true"]` / `[role="tooltip"]` / `.sr-only` child noise during extraction; prevented `flex-direction: row` bilingual side-by-side tearing, softened `h1`–`h6` bilingual font sizing, and added a tight pixel `line-height` floor in `replace` mode.
- **Stream port recovery, batching & persistent cache hardening**: prevented single-item char-limit spillover batches, ensured scrolled viewport items stay prioritized, guarded stale port disconnect races, shared in-flight cancellation cleanly, and hardened IndexedDB clear/onclose recovery.

### Removed

- Removed `bridge/`, `scripts/install-launchd.ts`, local bridge/launchd test suites, and internal `docs/tasks/` draft archives (superseded by `docs/ARCHITECTURE.md`).

## [0.1.0] - 2026-12-26

### Added

- Initial browser-agnostic `extension/core/` (`dom-extractor.js`, `batch-queue.js`, `renderer.js`, `content-app.js`), Chrome MV3 thin adapter (`extension/adapters/chrome/`), `Bun.build` SemVer bundler (`scripts/build-extension.ts`), repo-root blue mushroom icon SSOT (`assets/logo/`), and native Headless Chrome CDP verification (`tests/browser-dom.test.ts`).

[Unreleased]: https://github.com/limin411/pi-browser-translation/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/limin411/pi-browser-translation/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/limin411/pi-browser-translation/releases/tag/v0.1.0
