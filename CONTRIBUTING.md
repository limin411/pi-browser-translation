# Contributing to Pi Browser Translation

Thank you for your interest in contributing to **Pi Browser Translation**! This project is a lightweight, privacy-first multi-browser WebExtension (Chrome, Edge, Firefox, and Safari on macOS; MV3) powered directly by [`@earendil-works/pi-ai`](https://www.npmjs.com/package/@earendil-works/pi-ai) with zero local daemon.

## Prerequisites

- [Bun](https://bun.sh/) `>= 1.2.0`
- Google Chrome or another Chromium-based browser (required for manual loading and optional Headless Chrome/Edge CDP integration tests)
- Optional:
  - Firefox `>= 140` + `geckodriver` for the Headless Firefox E2E suite ([`tests/browser-firefox.test.ts`](tests/browser-firefox.test.ts))
  - macOS with Xcode for Safari app packaging (`bun run build:safari:app -- --build`)
  - Docker for disposable Firefox/Edge QA (`bun run qa:firefox`, `bun run qa:edge`)

## Getting Started

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all
```

- **Chrome / Edge**: Load `dist/chrome/` via `chrome://extensions/` or `dist/edge/` via `edge://extensions/` (**Developer mode** → **Load unpacked**). Other Chromium browsers such as Brave, Arc, and Vivaldi can load the Chrome artifact.
- **Firefox (`>= 140`)**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and select `dist/firefox/manifest.json` (Mozilla AMO requires signed builds for permanent installation). If host permissions are missing, open Settings and click **Grant Website Access**.
- **Safari (macOS)**: Run `bun run build:safari && bun run build:safari:app -- --build`, enable **Develop → Allow Unsigned Extensions** in Safari, open the generated app under `dist/safari-app/`, and allow website access in **Safari Settings → Extensions**.
- After rebuilding, refresh the extension and reload any open target tabs so the updated content script attaches.

## Useful Commands

| Command | Purpose |
| --- | --- |
| `bun run build:all` | Build all four targets into `dist/{chrome,edge,firefox,safari}/` |
| `bun run build:chrome` | Build the unpacked Chrome MV3 extension into `dist/chrome/` |
| `bun run build:edge` | Build the unpacked Edge MV3 extension into `dist/edge/` |
| `bun run build:firefox` | Build the unpacked Firefox (`>= 140`) MV3 extension into `dist/firefox/` |
| `bun run build:safari` | Build the unpacked Safari (macOS) MV3 extension into `dist/safari/` |
| `bun run build:safari:app -- --build` | macOS + Xcode only: generate the Xcode project and build the unsigned Safari macOS app under `dist/safari-app/` (Bundle ID `io.github.limin411.pi-browser-translation`) |
| `bun run release:all` | Build and package all four target ZIPs (`release:chrome`, `release:edge`, `release:firefox`, `release:safari` individually) |
| `bun run publish:chrome` | Upload/publish a Chrome ZIP (or inspect status via `--status`) using Chrome Web Store API v2 (`scripts/publish-cws.ts`) |
| `bun run publish:edge` | Upload/publish an Edge ZIP (or inspect operation status via `--status --operation-id <id>`) using Microsoft Edge Add-ons API v1.1 (`scripts/publish-edge.ts`) |
| `bun run publish:firefox` | Upload/validate/publish a Firefox ZIP + clean source archive (or inspect add-on status via `--status`) using Mozilla AMO API v5 (`scripts/publish-amo.ts`) |
| `bun run qa:firefox` | Disposable Docker QA: build `docker/Dockerfile.firefox` and run Headless Firefox E2E (optional `DOCKER_HOST=ssh://<user>@<remote-host>` offload; `qa:firefox:vnc` for interactive VNC) |
| `bun run qa:edge` | Disposable Docker QA: build `docker/Dockerfile.edge` and run Headless Edge CDP (optional `DOCKER_HOST=ssh://<user>@<remote-host>` offload; `qa:edge:vnc` for interactive VNC) |
| `bun run check` | Run Biome lint, import sorting, and formatting checks |
| `bun run check:fix` | Auto-format and apply safe Biome fixes |
| `bun test` | Run the full offline unit suite plus native Headless Chrome CDP tests (Firefox E2E runs when Firefox + geckodriver are available) |
| `PI_SKIP_BROWSER_TEST=1 bun test` | Run offline tests without requiring a local Chrome binary |
| `bun run check:models -- --offline` | Verify built-in provider catalog parity with `@earendil-works/pi-ai` |
| `bun run bench` | Run local performance benchmarks (dictionary load, synthetic large-DOM scan, idle startup IPC, bundle sizes; not a CI gate) |
| `bun run test:live` | Run opt-in live upstream provider tests (`PI_LIVE_API_KEY` required) |

## Architectural Invariants

Please read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before making structural changes. All pull requests must preserve these core invariants (enforced automatically in [`tests/build.test.ts`](tests/build.test.ts)):

1. **Zero platform globals in `extension/core/**`**: Never reference `chrome.*` or `browser.*` directly inside `extension/core/`. Route all browser APIs through the `BrowserAdapter` interface (including the optional `permissions` domain).
2. **XSS-safe plain-text rendering**: Never use `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `extension/` or `scripts/`. Render translations and error banners exclusively with `textContent`.
3. **Bundle isolation (identical across all 4 targets)**:
   - `content.js` must stay a lightweight IIFE (`< 100 KB`, minified; active locale copy and popover CSS are delivered lazily via `GET_CONTENT_COPY`) with zero model SDK, options/study/error/browser-UI dictionary bloat, background adapter APIs, `createWebExtensionPermissions`, `permissions.request`, `tabs`, `apiKey`, `ttsApiKey`, `ttsBaseUrl`, `speechSynthesis`, or `@keyframes pi-s-spin`.
   - `options.js` (`< 260 KB`, non-default locales emitted as lazy `locales/*.js` chunks) must depend only on static slimmed catalog metadata and UI code.
   - `background.js` (`< 3 MB`) bundles the browser-compatible `@earendil-works/pi-ai` runtime (pruned at build time of `UNSUPPORTED_BROWSER_PROVIDERS` and `models.generated.js`) with zero static/dynamic `node:` imports.
   - Per-target manifests: Chrome/Edge use `background.service_worker` plus prerelease `version_name`; Firefox uses `background.scripts` with `browser_specific_settings.gecko` (`id: pi-browser-translation@limin411.github.io`, `strict_min_version: "140.0"`, `data_collection_permissions: { required: ["none"] }`); Safari uses `background.service_worker` with Bundle ID `io.github.limin411.pi-browser-translation` and no committed `.xcodeproj` (generated projects live under `dist/safari-app/`).
4. **No silent model fallback**: Configuration, auth, missing-model, and missing host-permission (`PERMISSION_REQUIRED`) errors must surface clearly and trip the fatal error circuit breaker rather than silently switching models.
5. **Full-stack 8-language i18n parity**: Any new user-facing string in `extension/core/locales/`, `extension/core/i18n-locales.js`, `extension/core/i18n-options.js`, `extension/core/i18n-runtime.js`, `extension/core/i18n-browser-ui.js`, `extension/core/i18n-errors.js`, `extension/core/i18n-validation-errors.js`, `extension/core/i18n-study.js`, or `extension/adapters/shared/_locales/` must be added across all 8 locales (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `fr`, `ru`, `hi`) so `tests/i18n.test.ts` stays green.
6. **Offline dictionary asset boundaries**: Keep the curated/ECDICT-filtered EN→zh-CN source in `extension/dictionary/en-zh-cn.tsv` (~80k unique lowercase entries including inflected forms; validated minimum ≥ 5,000, with provenance/attribution documented in `extension/dictionary/README.md`); `scripts/build-extension.ts` validates it and emits the lazy `dict/en-zh-cn.json` asset for all four targets. The dictionary stays out of `content.js` and is only fetched lazily by the background for Simplified Chinese with `dictionaryEnabled` on; dictionary hits never read/write translation caches or emit usage records, and Study Mode stays AI-only (including selection batch fallbacks).
7. **Protected terms & button extraction**: Keep protected brand/product terms centralized in `extension/core/protected-terms.js` (skip standalone terms, wrap occurrences in mixed text as verbatim `<cN>` slots, bypass the offline dictionary, and reinforce in prompts). Visible-text buttons/button-style actions translate with a 2-character minimum, `<header>` `<nav>` translates visible items (skipping hidden ancestors), and recognized breadcrumbs/TOC/sidebar/docs `<nav>` translate including nested inner `<nav>` containers; icon-only buttons, tabs/tablists, menus/toolbars, pagination, standalone unrecognized `<nav>`, and `<footer>` `<nav>` stay skipped.

## Updating the Provider Catalog

Built-in browser-compatible API-key providers are pulled dynamically from `@earendil-works/pi-ai/providers/all`. When updating `@earendil-works/pi-ai`:

```bash
bun update @earendil-works/pi-ai
bun run check:models -- --offline
bun test
bun run build:all
```

If upstream adds a non-browser, OAuth-only, or non-chat provider, classify it explicitly in `UNSUPPORTED_BROWSER_PROVIDERS` inside [`extension/core/unsupported-providers.js`](extension/core/unsupported-providers.js) (re-exported by [`extension/core/provider-catalog-source.js`](extension/core/provider-catalog-source.js)) and explain why.

## Branching & Release Workflow

This repository uses two long-lived branches (`main` and `develop`) with tag-driven releases:

- **`main`** is the protected release branch and must stay green and releasable at all times.
- **`develop`** is the long-lived integration/development branch where routine changes are committed sequentially (or via short-lived topic branches merged into `develop`).
- **Topic branches** (when used): Create a focused branch from `develop` using Conventional prefixes:
  - `feat/<topic>` (e.g. `feat/retranslate-page`, `feat/site-allowlist`)
  - `fix/<topic>` (e.g. `fix/hn-table-filter`)
  - `refactor/<topic>`, `docs/<topic>`, `chore/<topic>`
- **Release flow (Merge Commit)**: Open a pull request from `develop` → `main` once CI passes — `verify-linux` (`Lint, Test, Catalog Audit & Build`, covering Biome, catalog audit, all-target builds, AMO `addons-linter`, Chrome/Edge CDP, and Headless Firefox geckodriver E2E) and `verify-safari` (`Build Safari Web Extension & macOS App` on `macos-26-intel`) — and merge via **Merge Commit** (not squash) so `develop` and `main` maintain shared ancestry and do not diverge.
- **Tag-driven releases**: Releases are cut from `main` via annotated SemVer tags (`vX.Y.Z` or prereleases like `vX.Y.Z-rc.1`), which trigger [`.github/workflows/release.yml`](.github/workflows/release.yml) to verify, package, checksum, and publish the GitHub Release with 4 target ZIPs (`chrome`, `edge`, `firefox`, `safari`) plus 4 `.sha256` checksums (along with a `git archive` source ZIP in the workflow artifact for AMO review). Non-prerelease tags (as well as manual `workflow_dispatch` runs with `publish_chrome_web_store=true`, `publish_edge_addons=true`, or `publish_firefox_amo=true`) also run decoupled jobs for Chrome Web Store (`chrome-web-store` Environment: `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`, `CWS_SERVICE_ACCOUNT_KEY`), Microsoft Edge Add-ons (`edge-addons` Environment: `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY`), and Mozilla AMO (`firefox-amo` Environment: `AMO_ADDON_ID`, `AMO_JWT_ISSUER`, `AMO_JWT_SECRET`). See [docs/STORE_PUBLISHING.md](docs/STORE_PUBLISHING.md).
- **On-demand hotfix branches**: Only if a shipped version needs a patch while `develop` has moved on to unreleased features, branch temporarily from the release tag (`release/vX.Y`), cherry-pick the fix into `main` & `develop`, and tag `vX.Y.(Z+1)`.

## Submitting a Pull Request

1. Fork the repository and create a focused branch from `develop` (e.g. `feat/...` or `fix/...`).
2. Keep changes scoped and add or update unit/CDP/Firefox E2E tests for new behavior or bug fixes.
3. Run the verification suite locally before opening your PR:
   ```bash
   bun run check
   bun run check:models -- --offline
   bun test
   bun run build:all
   ```
   Optional platform checks: `bun run build:safari:app -- --build` (macOS + Xcode) and disposable Docker QA `bun run qa:firefox` / `bun run qa:edge` (add `DOCKER_HOST=ssh://<user>@<remote-host>` to offload to a remote Docker host).
4. Use clear commit messages (Conventional Commits style such as `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).
5. Fill out the PR template and link any related issue.
