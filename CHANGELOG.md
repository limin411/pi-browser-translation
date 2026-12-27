# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Direct `@earendil-works/pi-ai` browser architecture (zero local daemon)**: replaced the local Bun HTTP bridge (`bridge/`) and macOS `launchd` generator (`scripts/install-launchd.ts`) with direct `@earendil-works/pi-ai` multi-protocol execution inside the extension Service Worker.
- **Single AI configuration & sidebar settings UI**: simplified configuration to a single global AI provider/model/API key/Base URL setup (removed multi-profile storage and submenu switching) and redesigned `options.html` with a layered left-sidebar navigation layout (`模型配置` / `翻译偏好` / `使用与隐私`).
- **Browser-safe provider catalog**: bundled 20 built-in `@earendil-works/pi-ai` providers (MiniMax CN/Global, DeepSeek, Moonshot CN/Global, Z.AI CN/Global, Qwen CN, Xiaomi, OpenAI, Anthropic, Google Gemini, OpenRouter, xAI, Groq, Mistral, Together, Fireworks, Cerebras, NVIDIA) plus `custom-openai` / `custom-anthropic` / `custom-google` endpoints with forced lowest-tier thinking (`clampThinkingLevel(model, "off")`).

### Removed

- Removed `bridge/`, `scripts/install-launchd.ts`, and local bridge/launchd test suites.

## [0.1.0] - 2026-12-26

### Added

- Initial browser-agnostic `extension/core/` (`dom-extractor.js`, `batch-queue.js`, `renderer.js`, `content-app.js`), Chrome MV3 thin adapter (`extension/adapters/chrome/`), `Bun.build` SemVer bundler (`scripts/build-extension.ts`), repo-root blue mushroom icon SSOT (`assets/logo/`), and native Headless Chrome CDP verification (`tests/browser-dom.test.ts`).
