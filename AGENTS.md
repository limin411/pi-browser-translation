# Repository Agent Guidelines

Concise operating rules for AI coding agents working on **Pi Browser Translation** (a zero-daemon multi-browser WebExtension powered directly by `@earendil-works/pi-ai` for Chrome, Edge, Firefox, and Safari (macOS) MV3).

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [CONTRIBUTING.md](CONTRIBUTING.md) before making structural or workflow changes.

## Repository Map

- `extension/core/` — Browser-agnostic translation, offline dictionary fast path (`offline-dictionary.js`), protected brand/product terms (`protected-terms.js`), DOM extraction (including breadcrumbs/TOC/sidebar navigation and visible-text buttons), caching, i18n, and settings logic.
- `extension/dictionary/` — Curated + ECDICT-filtered English → Simplified Chinese source wordlist (`en-zh-cn.tsv`, ~80k entries; validated minimum ≥ 5,000), editorial rules, and ECDICT MIT provenance/attribution (`README.md`); compiled at build time into each target's lazy `dict/en-zh-cn.json` asset.
- `extension/adapters/shared/` — Shared WebExtension adapter layer (`background-adapter.js`, `content-adapter.js`, `options-adapter.js`, `permissions-helper.js`), shared `options.html`, `options.css`, and `_locales/`.
- `extension/adapters/{chrome,edge,firefox,safari}/` — Thin per-browser entrypoints (`background.js`, `content.js`, `options.js`), per-target `manifest.json`, and Chrome compatibility adapter wrappers.
- `scripts/` — 4-target Bun build/packaging CLI ([scripts/build-extension.ts](scripts/build-extension.ts)), macOS Safari app packager ([scripts/build-safari-app.ts](scripts/build-safari-app.ts)), store publishers for Chrome Web Store API v2 ([scripts/publish-cws.ts](scripts/publish-cws.ts)), Microsoft Edge Add-ons API v1.1 ([scripts/publish-edge.ts](scripts/publish-edge.ts)), and Mozilla AMO API v5 ([scripts/publish-amo.ts](scripts/publish-amo.ts)), disposable Firefox/Edge Docker QA runner ([scripts/qa-docker.ts](scripts/qa-docker.ts)), provider catalog audit ([scripts/check-models.ts](scripts/check-models.ts)), and local benchmark CLI ([scripts/bench-local.ts](scripts/bench-local.ts)).
- `docker/` — Disposable Firefox/Edge QA images (`Dockerfile.firefox`, `Dockerfile.edge`) and `entrypoint.sh` (headless tests + VNC mode).
- `tests/` — Domain unit tests, WebExtension adapter tests ([tests/webextension-adapter.test.ts](tests/webextension-adapter.test.ts)), Headless Chrome/Edge CDP integration tests ([tests/browser-dom.test.ts](tests/browser-dom.test.ts)), Headless Firefox geckodriver E2E tests ([tests/browser-firefox.test.ts](tests/browser-firefox.test.ts)), static boundary checks ([tests/build.test.ts](tests/build.test.ts)), and opt-in live tests ([tests/live-pi-ai.test.ts](tests/live-pi-ai.test.ts)).
- `assets/logo/` — Single source of truth for extension icons (copied into `dist/` at build time).
- **Never edit `dist/`** — it is generated build output.

## Git & Release Workflow

- **Two long-lived branches**:
  - `main` is the protected release branch and must stay green and releasable.
  - `develop` is the long-lived integration/development branch where routine changes are committed sequentially (or via topic branches merged into `develop`).
- Use Conventional prefixes (`feat/<topic>`, `fix/<topic>`, `refactor/<topic>`, `docs/<topic>`, `chore/<topic>`) when creating topic branches from `develop`, and Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- **Never** force-push, rewrite pushed history, or overwrite/delete `v*` release tags.
- **Releases**: [package.json](package.json) `version` is the single source of truth (`build-extension.ts` injects it into each target `manifest.json` and emits prerelease `version_name` for Chrome/Edge only). Archive `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), bump `package.json`, open a PR from `develop` → `main` once CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) passes, merge via **Merge Commit** (not squash, so `develop` and `main` keep shared ancestry and do not diverge), and push an annotated SemVer tag (`vX.Y.Z` or prerelease `vX.Y.Z-rc.1`) on `main` to trigger [.github/workflows/release.yml](.github/workflows/release.yml), which verifies, builds all four targets (including the Safari macOS app), and publishes 4 ZIPs + 4 `.sha256` files.
- **Hotfixes**: Only if an already-shipped release needs a patch while `develop` has unreleased changes, branch temporarily from the release tag (`release/vX.Y`), cherry-pick the fix into `main` & `develop`, and tag `vX.Y.(Z+1)`.

## Required Pre-PR Verification

Run the full verification suite before opening or updating a PR:

```bash
bun run check                      # Biome lint, import order, and formatting (use `bun run check:fix` to auto-fix)
bun run check:models -- --offline  # Verify built-in provider catalog parity with @earendil-works/pi-ai
bun test                           # Offline unit suites + native Headless Chrome CDP test
bun run build:all                  # Build dist/{chrome,edge,firefox,safari}/
```

- In environments without local Chrome, run `PI_SKIP_BROWSER_TEST=1 bun test`.
- Optional local performance benchmark (no CI wall-clock gates): `bun run bench`.
- Optional macOS Safari app packaging (requires Xcode): `bun run build:safari:app -- --build`.
- Optional disposable Docker QA: `bun run qa:firefox` / `bun run qa:edge` (headless E2E; optional `DOCKER_HOST=ssh://<user>@<remote-host>` offload to a remote Docker host).
- Never run `bun run test:live` without explicit user confirmation and an explicit `PI_LIVE_API_KEY`.

## Architectural & Hygiene Invariants

Most rules below are enforced automatically in [tests/build.test.ts](tests/build.test.ts) and [tests/i18n.test.ts](tests/i18n.test.ts):

1. **Zero platform globals in `extension/core/**`**: Never reference `chrome.*` or `browser.*` directly; route browser APIs through `BrowserAdapter` (including the optional `permissions` domain).
2. **XSS-safe plain-text DOM rendering**: Never use `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `extension/` or `scripts/`. Render translations and banners with `textContent` only.
3. **Strict bundle boundaries (enforced identically across all 4 targets)**:
   - `content.js`: minified IIFE `< 100 KB` (active locale copy from `i18n-runtime.js` and popover CSS from `selection-popover-styles.js` are delivered lazily via `GET_CONTENT_COPY`), zero model SDK, zero `OPTIONS_MESSAGES`, `STUDY_SECTION_LABELS`, `ERROR_TEMPLATES`, `VALIDATION_ERROR_TEMPLATES`, `CHROME_UI_MESSAGES`, `TARGET_LANGUAGE_ENTRIES`, `CUSTOM_THINKING_MODES`, `PROVIDER_CATALOG`, background adapter APIs, `createWebExtensionPermissions`, `permissions.request`, `tabs`, `apiKey`, `ttsApiKey`, `ttsBaseUrl`, `speechSynthesis`, `SpeechSynthesisUtterance`, or `@keyframes pi-s-spin`.
   - `options.js`: static slimmed catalog metadata + UI only (`< 260 KB`, with non-default UI locales emitted as lazy `locales/*.js` chunks; zero runtime inference SDK, zero `speechSynthesis`).
   - `background.js`: `< 3 MB`, zero static/dynamic `node:` imports, build-time pruned of `UNSUPPORTED_BROWSER_PROVIDERS` and `models.generated.js` (`IMAGE_MODELS`, `CLASSIFIER_MODELS`, `bedrock-converse-stream`).
   - Per-target manifests: Chrome/Edge use `background.service_worker` plus prerelease `version_name`; Firefox uses `background.scripts` with `browser_specific_settings.gecko` (`id: pi-browser-translation@limin411.github.io`, `strict_min_version: "140.0"`, `data_collection_permissions: { required: ["none"] }`); Safari uses `background.service_worker` with Bundle ID `io.github.limin411.pi-browser-translation` and no committed `.xcodeproj`.
4. **No silent model fallback**: Surface config, auth, missing-model, and missing host-permission (`PERMISSION_REQUIRED`) errors explicitly and trip the fatal error circuit breaker.
5. **8-language i18n parity**: Any new user-facing copy must be added across all 8 locales (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `fr`, `ru`, `hi`) in `extension/core/locales/`, `extension/core/i18n-locales.js`, `extension/core/i18n-options.js`, `extension/core/i18n-runtime.js`, `extension/core/i18n-browser-ui.js`, `extension/core/i18n-errors.js`, `extension/core/i18n-validation-errors.js`, `extension/core/i18n-study.js`, and/or `extension/adapters/shared/_locales/*/messages.json`.
6. **Public-repo privacy & branding**: Keep the brand name unified as **Pi Browser Translation**. Never commit local filesystem/home paths, personal email addresses, private/LAN hostnames or IPs, or API keys.
7. **Offline dictionary fast path**: The built-in dictionary is English → Simplified Chinese only (`dictionaryEnabled`, default `true`), strictly single-token (case-insensitive, surrounding punctuation/whitespace trimmed, no runtime lemmatization; common plurals and inflected forms stored in the wordlist; each value is a single concise Simplified Chinese gloss without `；`/`;` separators), lazy-loaded from `dict/en-zh-cn.json` in the background only, and checked before cache/network after config validation; hits perform zero network/cache/usage work and Study Mode stays AI-only (including batch fallbacks with `skipDictionary: true`). Never bundle the dictionary into `content.js`; `scripts/build-extension.ts` validates `extension/dictionary/en-zh-cn.tsv` (≥ 5,000 entries) and emits the asset for all four targets.
8. **Protected terms & button extraction**: Keep protected brand/product terms centralized in `extension/core/protected-terms.js` (skip standalone terms, wrap occurrences in mixed text as verbatim `<cN>` slots, bypass the offline dictionary for protected terms, and include the prompt rule). Visible-text `button`/`[role="button"]`/button-styled actions translate with `>= 2` chars, `<header>` `<nav>` translates visible items (skipping hidden ancestors), and recognized breadcrumbs/TOC/sidebar/docs `<nav>` translate including nested inner `<nav>` containers; icon-only buttons, tabs/tablists, menus/toolbars, pagination, standalone unrecognized `<nav>`, and `<footer>` `<nav>` stay skipped.

## CI & Release Pipeline

- **`verify-linux` on `ubuntu-latest`**: `bun run check`, `bun run check:models -- --offline`, `bun run build:all`, AMO `addons-linter` on `dist/firefox`, `bun test` (Headless Chrome CDP), Headless Edge CDP (`PI_BROWSER_TARGET=edge`), and Headless Firefox geckodriver E2E (`tests/browser-firefox.test.ts`).
- **`verify-safari` on `macos-26-intel`**: `bun run build:safari` and `bun run build:safari:app -- --build`.
- **Release artifacts (`v*` tags)**: `bun run release:all` packages 4 target ZIPs (`pi-browser-translation-{chrome,edge,firefox,safari}-v<version>.zip`) plus 4 `.sha256` checksums, and `verify-linux` generates a clean `git archive` source ZIP (`pi-browser-translation-source-v<version>.zip`) in the workflow artifact for AMO review. For non-prerelease tags (and opt-in `workflow_dispatch` runs), decoupled jobs publish to Chrome Web Store (`publish-chrome-web-store`, `chrome-web-store` Environment: `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`, `CWS_SERVICE_ACCOUNT_KEY`), Microsoft Edge Add-ons (`publish-edge-addons`, `edge-addons` Environment: `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY`), and Mozilla AMO (`publish-firefox-amo`, `firefox-amo` Environment: `AMO_ADDON_ID`, `AMO_JWT_ISSUER`, `AMO_JWT_SECRET`, submitting the Firefox ZIP plus source archive); unconfigured environments skip gracefully on tag pushes and fail explicitly on manual `workflow_dispatch` runs. See [docs/STORE_PUBLISHING.md](docs/STORE_PUBLISHING.md).

## Updating `@earendil-works/pi-ai` & Provider Catalog

When updating `@earendil-works/pi-ai`, run `bun update @earendil-works/pi-ai` followed by `bun run check:models -- --offline`, `bun test`, and `bun run build:all`. Classify any new non-browser, OAuth-only, or non-chat upstream provider in `UNSUPPORTED_BROWSER_PROVIDERS` inside [extension/core/unsupported-providers.js](extension/core/unsupported-providers.js) (re-exported by [extension/core/provider-catalog-source.js](extension/core/provider-catalog-source.js)).

## Keeping This File Current

Whenever a PR changes scripts, CI checks, architectural invariants, or branching/release workflows, update `AGENTS.md` alongside [CONTRIBUTING.md](CONTRIBUTING.md) in the same PR.
