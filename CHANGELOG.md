# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **8-language target translation & full-stack internationalization**: expanded selectable target languages and UI localization to **Simplified Chinese (`zh-CN`), Traditional Chinese (`zh-TW`), English (`en`), Japanese (`ja`), Korean (`ko`), French (`fr`), Russian (`ru`), and Hindi (`hi`)** across modular locale packs (`extension/core/i18n-runtime.js`, `extension/core/i18n-errors.js`, `extension/core/locales/*.js`) and Chrome `_locales/*/messages.json`; saving a target language dynamically synchronizes the settings page, right-click context menu title, toolbar action tooltip, in-page error banner, content-script stream disconnect errors, and background validation/API errors, while keeping `content.js` lightweight via `protocol-constants.js` isolation; added script-aware same-language skipping (including Simplified ↔ Traditional Chinese distinction, Japanese, Korean, Russian, and Hindi) and Devanagari sentence boundary (`।`) splitting.
- **On-demand live model discovery & catalog freshness tracking**: added multi-protocol `/models` fetching (`extension/core/model-discovery.js`, `LIST_MODELS` background message, and the **Fetch Models** button in `options.html`) supporting OpenAI-compatible (with versionless `/v1/models` fallback and Together array payloads), Anthropic Messages, and Google Gemini endpoints; caches discovered models per `(provider, baseUrl)` scope in `chrome.storage.local`, highlights newly discovered unlisted models on top, enables dropdown model selection for custom endpoints (Ollama/OneAPI/self-hosted gateways), and displays the bundled catalog snapshot date in the settings footer.
- **Maintenance CLI & GitHub open-source automation**: added `bun run check:models` (`scripts/check-models.ts`) to verify `provider-catalog.js` vs `pi-ai-client.js` parity, detect newly added upstream `@earendil-works/pi-ai` providers, and check npm for newer releases, alongside `.github/dependabot.yml`, `.github/workflows/ci.yml`, and `.github/workflows/check-pi-ai-updates.yml`.
- **Expanded real-site DOM coverage**: added safe extraction for prose table cells (`td`/`th` inside article/main/markdown containers while skipping file-list grids, filenames, and relative-time rows), Hacker News front-page headlines (`span.titleline`), and mixed containers with leading bare text before child blocks (e.g. `div.commtext` or `li` before `<p>`/`<ul>`) using in-place `insertBefore` rendering that preserves child blocks in `replace` mode.

### Changed

- **Direct `@earendil-works/pi-ai` browser architecture (zero local daemon)**: replaced the local Bun HTTP bridge (`bridge/`) and macOS `launchd` generator (`scripts/install-launchd.ts`) with direct `@earendil-works/pi-ai` multi-protocol execution inside the extension Service Worker.
- **Single AI configuration, light single-column settings UI & minimal context menu**: simplified configuration to a single global AI provider/model/API key/Base URL setup (removed multi-profile storage and submenu switching), redesigned `options.html` as a light single-column centered layout with top pill navigation (`模型配置` Model Config / `翻译偏好` Translation Preferences / `使用与隐私` Usage & Privacy) and custom searchable pickers, and simplified the context menu to a single Translate/Original (`翻译/原文`) toggle button.
- **Full official `@earendil-works/pi-ai` browser provider catalog**: dynamically loads all 39 browser-compatible API-key chat providers (1,400+ chat models) directly from `@earendil-works/pi-ai/providers/all` (adding Ant Ling, Azure OpenAI, Baseten, Cloudflare Workers AI, GitHub Copilot, Google Vertex AI Express, Hugging Face, Kimi For Coding, Meta, OpenCode Zen/Go, Qwen Token Plan Global & Individual variants, Pi Radius, Vercel AI Gateway, and Xiaomi Token Plan regional variants; automatically excluding only the 5 non-browser/OAuth-only/classifier-only providers) plus `custom-openai` / `custom-anthropic` / `custom-google` endpoints with forced lowest-tier thinking (`clampThinkingLevel(model, "off")`). Future API-key providers added upstream in `@earendil-works/pi-ai` are picked up automatically on dependency update.

### Fixed

- **Real-site noise filtering & typography polish**: filtered visually hidden screen-reader elements (`.sr-only`, `clip: rect(0,0,0,0)`, `clip-path: inset(50%/100%)`, `<=2px` clipped overflow boxes), navigation/breadcrumb/pagination/skip-link/control-only list items, and stripped `[aria-hidden="true"]` / `[role="tooltip"]` / `.sr-only` child noise during extraction; prevented `flex-direction: row` bilingual side-by-side tearing, softened `h1`–`h6` bilingual font sizing, and added a tight pixel `line-height` floor in `replace` mode.

### Removed

- Removed `bridge/`, `scripts/install-launchd.ts`, and local bridge/launchd test suites.

## [0.1.0] - 2026-12-26

### Added

- Initial browser-agnostic `extension/core/` (`dom-extractor.js`, `batch-queue.js`, `renderer.js`, `content-app.js`), Chrome MV3 thin adapter (`extension/adapters/chrome/`), `Bun.build` SemVer bundler (`scripts/build-extension.ts`), repo-root blue mushroom icon SSOT (`assets/logo/`), and native Headless Chrome CDP verification (`tests/browser-dom.test.ts`).
