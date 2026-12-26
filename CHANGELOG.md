# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> Note: Design proposal revisions live under `docs/tasks/activate/2026-12-26-init/changelog/`.

## [Unreleased]

_No unreleased changes yet._

## [0.1.0] - 2026-12-26

### Added

- **Local Bun bridge (`bridge/`)**: zero-dependency, loopback-only (`127.0.0.1:18923`) HTTP bridge with 4-layer zero-token security (`Host` validation, strict CORS preflight, required `X-Pi-Bridge: 1` header, and per-method extension `Origin` allowlist); `GET /health` exposing `bridgeVersion` and `protocolVersion: 1`; `GET /models` backed by `pi --list-models`; `POST /translate` requiring an explicit user-selected model with zero silent fallback and forced lowest-tier `--thinking off`; private `0o700` sandbox with stdin-only `<segments_json>` fencing; model-scoped in-memory LRU cache; `Semaphore(2)` concurrency limit; 64 KiB streaming UTF-8 request body limit; `504 TIMEOUT` mapping; and graceful `SIGINT`/`SIGTERM` shutdown with active `pi` child cleanup.
- **macOS `launchd` plist generator (`scripts/install-launchd.ts`)**: zero-dependency generator that dynamically discovers the machine's `bun` / `pi` / `node` absolute paths (fixing launchd's minimal `PATH`), emits a zero-secret / zero-model plist, defaults to direct connections with optional `--proxy`, and supports `--dry-run`, `--out`, `--port`, and `--allowed-origins`.
- **Browser-agnostic extension core (`extension/core/`)**: `BrowserAdapter` seam with `contextMenus`, `storage.onChanged`, `openOptionsPage`, and `meta.extensionVersion`; lossless chunking for paragraphs over 3000 characters with ordered single-node reassembly; non-destructive `bilingual` / `replace` CSS-only 0ms switching that preserves original DOM and computed typography; XSS-safe `textContent` error banner with fatal-error circuit breaker; pure right-click context menu (`Pi 网页翻译`) with zero global shortcuts; explicit model picker and version drift / protocol mismatch diagnostics in Settings.
- **Chrome MV3 adapter & zero-dependency build pipeline**: thin `extension/adapters/chrome/` MV3 adapter with minimal permissions and no `commands` shortcuts; zero-dependency `Bun.build` bundler (`scripts/build-extension.ts`) with SemVer manifest injection (`version` / `version_name`), icons copied from root `assets/logo/` SSOT, and optional `--zip` release archive (`dist/pi-browser-translation-chrome-v<version>.zip`).
- **Offline test suite (`W01–W11`)**: full offline `bun test` coverage for bridge startup/security/models/cache/timeout, core DOM/batch/renderer/background/options behavior, static boundaries, build artifacts, launchd plist generation, and relative Markdown link verification (`W10`), plus native Headless Chrome CDP verification for real Blink/V8 DOM/CSS/XSS and Settings UI (`W11`).
