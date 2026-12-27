# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Slimmer `content.js` bundle & least-privilege content adapter**: isolated Chrome UI strings (`extension/core/i18n-browser-ui.js`), options target-language metadata (`extension/core/i18n.js`), AI/provider/cache/thinking constants (`extension/core/protocol.js`), and a minimal `storage + messaging` content adapter (`extension/adapters/chrome/content-adapter.js`, validated by `assertContentAdapter`), and narrowed `content-app.js` storage reads to `DEFAULT_CONTENT_PREFS` (`targetLang` and `displayMode` only, excluding `apiKey`).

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
