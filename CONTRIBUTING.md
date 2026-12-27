# Contributing to Pi Browser Translation

Thank you for your interest in contributing to **Pi Browser Translation**! This project is a lightweight, privacy-first browser extension powered directly by [`@earendil-works/pi-ai`](https://www.npmjs.com/package/@earendil-works/pi-ai) with zero local daemon.

## Prerequisites

- [Bun](https://bun.sh/) `>= 1.2.0`
- Google Chrome or another Chromium-based browser (required for manual loading and optional Headless Chrome CDP integration tests)

## Getting Started

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

Load `dist/chrome/` via `chrome://extensions/` (**Developer mode** → **Load unpacked**). After rebuilding, refresh the extension and reload any open tabs so the updated content script attaches.

## Useful Commands

| Command | Purpose |
| --- | --- |
| `bun run build:chrome` | Build the unpacked Chrome MV3 extension into `dist/chrome/` |
| `bun run release:chrome` | Build the extension and package `dist/pi-browser-translation-chrome-v<version>.zip` |
| `bun run check` | Run Biome lint, import sorting, and formatting checks |
| `bun run check:fix` | Auto-format and apply safe Biome fixes |
| `bun test` | Run the full offline unit suite plus native Headless Chrome CDP tests |
| `PI_SKIP_BROWSER_TEST=1 bun test` | Run offline tests without requiring a local Chrome binary |
| `bun run check:models -- --offline` | Verify built-in provider catalog parity with `@earendil-works/pi-ai` |
| `bun run test:live` | Run opt-in live upstream provider tests (`PI_LIVE_API_KEY` required) |

## Architectural Invariants

Please read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before making structural changes. All pull requests must preserve these core invariants (enforced automatically in [`tests/build.test.ts`](tests/build.test.ts)):

1. **Zero platform globals in `extension/core/**`**: Never reference `chrome.*` or `browser.*` directly inside `extension/core/`. Route all browser APIs through the `BrowserAdapter` interface.
2. **XSS-safe plain-text rendering**: Never use `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `extension/` or `scripts/`. Render translations and error banners exclusively with `textContent`.
3. **Bundle isolation**:
   - `content.js` must stay a lightweight IIFE (`< 100 KB`, whitespace/syntax-minified with identifiers preserved) with zero model SDK, options/study/error/browser-UI dictionary bloat, background adapter APIs, `apiKey`, `ttsApiKey`, `ttsBaseUrl`, or `speechSynthesis`.
   - `options.js` (`< 260 KB`, non-default locales emitted as lazy `locales/*.js` chunks) must depend only on static slimmed catalog metadata and UI code.
   - `background.js` (`< 3 MB`) bundles the browser-compatible `@earendil-works/pi-ai` runtime with zero static/dynamic `node:` imports.
4. **No silent model fallback**: Configuration, auth, and missing-model errors must surface clearly and trip the fatal error circuit breaker rather than silently switching models.
5. **Full-stack 8-language i18n parity**: Any new user-facing string in `extension/core/locales/`, `extension/core/i18n-locales.js`, `extension/core/i18n-options.js`, `extension/core/i18n-runtime.js`, `extension/core/i18n-browser-ui.js`, `extension/core/i18n-errors.js`, `extension/core/i18n-validation-errors.js`, `extension/core/i18n-study.js`, or `extension/adapters/chrome/_locales/` must be added across all 8 locales (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `fr`, `ru`, `hi`) so `tests/i18n.test.ts` stays green.

## Updating the Provider Catalog

Built-in browser-compatible API-key providers are pulled dynamically from `@earendil-works/pi-ai/providers/all`. When updating `@earendil-works/pi-ai`:

```bash
bun update @earendil-works/pi-ai
bun run check:models -- --offline
bun test
bun run build:chrome
```

If upstream adds a non-browser, OAuth-only, or non-chat provider, classify it explicitly in `UNSUPPORTED_BROWSER_PROVIDERS` inside [`extension/core/provider-catalog-source.js`](extension/core/provider-catalog-source.js) and explain why.

## Branching & Release Workflow

This repository uses two long-lived branches (`main` and `develop`) with tag-driven releases:

- **`main`** is the protected release branch and must stay green and releasable at all times.
- **`develop`** is the long-lived integration/development branch where routine changes are committed sequentially (or via short-lived topic branches merged into `develop`).
- **Topic branches** (when used): Create a focused branch from `develop` using Conventional prefixes:
  - `feat/<topic>` (e.g. `feat/retranslate-page`, `feat/firefox-adapter`)
  - `fix/<topic>` (e.g. `fix/hn-table-filter`)
  - `refactor/<topic>`, `docs/<topic>`, `chore/<topic>`
- **Release flow (Merge Commit)**: Open a pull request from `develop` → `main` once CI (`Lint, Test, Catalog Audit & Build`) passes, and merge via **Merge Commit** (not squash) so `develop` and `main` maintain shared ancestry and do not diverge.
- **Tag-driven releases**: Releases are cut from `main` via annotated SemVer tags (`vX.Y.Z` or prereleases like `vX.Y.Z-rc.1`), which trigger [`.github/workflows/release.yml`](.github/workflows/release.yml) to verify, package, checksum, and publish the GitHub Release.
- **On-demand hotfix branches**: Only if a shipped version needs a patch while `develop` has moved on to unreleased features, branch temporarily from the release tag (`release/vX.Y`), cherry-pick the fix into `main` & `develop`, and tag `vX.Y.(Z+1)`.

## Submitting a Pull Request

1. Fork the repository and create a focused branch from `develop` (e.g. `feat/...` or `fix/...`).
2. Keep changes scoped and add or update unit/CDP tests for new behavior or bug fixes.
3. Run the verification suite locally before opening your PR:
   ```bash
   bun run check
   bun run check:models -- --offline
   bun test
   bun run build:chrome
   ```
4. Use clear commit messages (Conventional Commits style such as `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).
5. Fill out the PR template and link any related issue.
