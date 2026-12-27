# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Expanded real-site DOM coverage**: added safe extraction for prose table cells (`td`/`th` inside article/main/markdown containers while skipping file-list grids, filenames, and relative-time rows), Hacker News front-page headlines (`span.titleline`), and mixed containers with leading bare text before child blocks (e.g. `div.commtext` or `li` before `<p>`/`<ul>`) using in-place `insertBefore` rendering that preserves child blocks in `replace` mode.

### Changed

- **Direct `@earendil-works/pi-ai` browser architecture (zero local daemon)**: replaced the local Bun HTTP bridge (`bridge/`) and macOS `launchd` generator (`scripts/install-launchd.ts`) with direct `@earendil-works/pi-ai` multi-protocol execution inside the extension Service Worker.
- **Single AI configuration, light single-column settings UI & minimal context menu**: simplified configuration to a single global AI provider/model/API key/Base URL setup (removed multi-profile storage and submenu switching), redesigned `options.html` as a light single-column centered layout with top pill navigation (`模型配置` Model Config / `翻译偏好` Translation Preferences / `使用与隐私` Usage & Privacy) and custom searchable pickers, and simplified the context menu to a single Translate/Original (`翻译/原文`) toggle button.
- **Browser-safe provider catalog**: bundled 20 built-in `@earendil-works/pi-ai` providers (MiniMax CN/Global, DeepSeek, Moonshot CN/Global, Z.AI CN/Global, Qwen CN, Xiaomi, OpenAI, Anthropic, Google Gemini, OpenRouter, xAI, Groq, Mistral, Together, Fireworks, Cerebras, NVIDIA) plus `custom-openai` / `custom-anthropic` / `custom-google` endpoints with forced lowest-tier thinking (`clampThinkingLevel(model, "off")`).

### Fixed

- **Real-site noise filtering & typography polish**: filtered visually hidden screen-reader elements (`.sr-only`, `clip: rect(0,0,0,0)`, `clip-path: inset(50%/100%)`, `<=2px` clipped overflow boxes), navigation/breadcrumb/pagination/skip-link/control-only list items, and stripped `[aria-hidden="true"]` / `[role="tooltip"]` / `.sr-only` child noise during extraction; prevented `flex-direction: row` bilingual side-by-side tearing, softened `h1`–`h6` bilingual font sizing, and added a tight pixel `line-height` floor in `replace` mode.

### Removed

- Removed `bridge/`, `scripts/install-launchd.ts`, and local bridge/launchd test suites.

## [0.1.0] - 2026-12-26

### Added

- Initial browser-agnostic `extension/core/` (`dom-extractor.js`, `batch-queue.js`, `renderer.js`, `content-app.js`), Chrome MV3 thin adapter (`extension/adapters/chrome/`), `Bun.build` SemVer bundler (`scripts/build-extension.ts`), repo-root blue mushroom icon SSOT (`assets/logo/`), and native Headless Chrome CDP verification (`tests/browser-dom.test.ts`).
