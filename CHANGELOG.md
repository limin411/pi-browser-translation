# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Direct `@earendil-works/pi-ai` browser architecture (zero local daemon)**: replaced the local Bun HTTP bridge (`bridge/`) and macOS `launchd` generator (`scripts/install-launchd.ts`) with direct `@earendil-works/pi-ai` multi-protocol execution inside the extension Service Worker.
- **Multi-Profile configuration & quick switching**: added full CRUD multi-profile management (provider, explicit model ID or custom model, API key, optional Base URL override) in Settings plus a right-click `Pi 网页翻译 → 切换模型配置` submenu synced via `storage.onChanged`.
- **Browser-safe provider catalog**: bundled 20 built-in `@earendil-works/pi-ai` providers (MiniMax CN/Global, DeepSeek, Moonshot CN/Global, Z.AI CN/Global, Qwen CN, Xiaomi, OpenAI, Anthropic, Google Gemini, OpenRouter, xAI, Groq, Mistral, Together, Fireworks, Cerebras, NVIDIA) plus `custom-openai` / `custom-anthropic` / `custom-google` endpoints with forced lowest-tier thinking (`clampThinkingLevel(model, "off")`).

### Removed

- Removed `bridge/`, `scripts/install-launchd.ts`, and local bridge/launchd test suites.

## [0.1.0] - 2026-12-26

### Added

- Initial browser-agnostic `extension/core/` (`dom-extractor.js`, `batch-queue.js`, `renderer.js`, `content-app.js`), Chrome MV3 thin adapter (`extension/adapters/chrome/`), `Bun.build` SemVer bundler (`scripts/build-extension.ts`), repo-root blue mushroom icon SSOT (`assets/logo/`), and native Headless Chrome CDP verification (`tests/browser-dom.test.ts`).
