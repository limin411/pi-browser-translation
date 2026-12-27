# Repository Agent Guidelines

Concise operating rules for AI coding agents working on **Pi Browser Translation** (a zero-daemon Chrome MV3 browser extension powered directly by `@earendil-works/pi-ai`).

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [CONTRIBUTING.md](CONTRIBUTING.md) before making structural or workflow changes.

## Repository Map

- `extension/core/` — Browser-agnostic translation, DOM extraction, caching, i18n, and settings logic.
- `extension/adapters/chrome/` — Thin Chrome MV3 adapter (`manifest.json`, `adapter.js`, `content-adapter.js`, entrypoints, `options.html`, `options.css`, `_locales/`).
- `scripts/` — Bun build/packaging CLI ([scripts/build-extension.ts](scripts/build-extension.ts)) and provider catalog audit ([scripts/check-models.ts](scripts/check-models.ts)).
- `tests/` — Domain unit tests, Headless Chrome CDP integration tests (`browser-dom.test.ts`), static boundary checks ([tests/build.test.ts](tests/build.test.ts)), and opt-in live tests (`live-pi-ai.test.ts`).
- `assets/logo/` — Single source of truth for extension icons (copied into `dist/` at build time).
- **Never edit `dist/`** — it is generated build output.

## Git & Release Workflow

- **Two long-lived branches**:
  - `main` is the protected release branch and must stay green and releasable.
  - `develop` is the long-lived integration/development branch where routine changes are committed sequentially (or via topic branches merged into `develop`).
- Use Conventional prefixes (`feat/<topic>`, `fix/<topic>`, `refactor/<topic>`, `docs/<topic>`, `chore/<topic>`) when creating topic branches from `develop`, and Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- **Never** force-push, rewrite pushed history, or overwrite/delete `v*` release tags.
- **Releases**: [package.json](package.json) `version` is the single source of truth (`build-extension.ts` injects it into `manifest.json`). Archive `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), bump `package.json`, open a PR from `develop` → `main` once CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) passes, merge via **Merge Commit** (not squash, so `develop` and `main` keep shared ancestry and do not diverge), and push an annotated SemVer tag (`vX.Y.Z` or prerelease `vX.Y.Z-rc.1`) on `main` to trigger [.github/workflows/release.yml](.github/workflows/release.yml).
- **Hotfixes**: Only if an already-shipped release needs a patch while `develop` has unreleased changes, branch temporarily from the release tag (`release/vX.Y`), cherry-pick the fix into `main` & `develop`, and tag `vX.Y.(Z+1)`.

## Required Pre-PR Verification

Run the full verification suite before opening or updating a PR:

```bash
bun run check                      # Biome lint, import order, and formatting (use `bun run check:fix` to auto-fix)
bun run check:models -- --offline  # Verify built-in provider catalog parity with @earendil-works/pi-ai
bun test                           # Offline unit suites + native Headless Chrome CDP test
bun run build:chrome               # Build dist/chrome/
```

- In environments without local Chrome, run `PI_SKIP_BROWSER_TEST=1 bun test`.
- Never run `bun run test:live` without explicit user confirmation and an explicit `PI_LIVE_API_KEY`.

## Architectural & Hygiene Invariants

Most rules below are enforced automatically in [tests/build.test.ts](tests/build.test.ts) and [tests/i18n.test.ts](tests/i18n.test.ts):

1. **Zero platform globals in `extension/core/**`**: Never reference `chrome.*` or `browser.*` directly; route browser APIs through `BrowserAdapter`.
2. **XSS-safe plain-text DOM rendering**: Never use `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `extension/` or `scripts/`. Render translations and banners with `textContent` only.
3. **Strict bundle boundaries**:
   - `content.js`: whitespace/syntax-minified IIFE (identifiers preserved) `< 100 KB`, zero model SDK, zero `OPTIONS_MESSAGES`, `STUDY_SECTION_LABELS`, `ERROR_TEMPLATES`, `VALIDATION_ERROR_TEMPLATES`, `CHROME_UI_MESSAGES`, `TARGET_LANGUAGE_ENTRIES`, `CUSTOM_THINKING_MODES`, `PROVIDER_CATALOG`, background adapter APIs, `apiKey`, `ttsApiKey`, `ttsBaseUrl`, `speechSynthesis`, or `SpeechSynthesisUtterance`.
   - `options.js`: static slimmed catalog metadata + UI only (`< 260 KB`, with non-default UI locales emitted as lazy `locales/*.js` chunks; zero runtime inference SDK, zero `speechSynthesis`).
   - `background.js`: `< 3 MB`, zero static/dynamic `node:` imports.
4. **No silent model fallback**: Surface config, auth, and missing-model errors explicitly and trip the fatal error circuit breaker.
5. **8-language i18n parity**: Any new user-facing copy must be added across all 8 locales (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `fr`, `ru`, `hi`) in `extension/core/locales/`, `extension/core/i18n-locales.js`, `extension/core/i18n-options.js`, `extension/core/i18n-runtime.js`, `extension/core/i18n-browser-ui.js`, `extension/core/i18n-errors.js`, `extension/core/i18n-validation-errors.js`, `extension/core/i18n-study.js`, and/or `extension/adapters/chrome/_locales/*/messages.json`.
6. **Public-repo privacy & branding**: Keep the brand name unified as **Pi Browser Translation**. Never commit local filesystem/home paths, personal email addresses, private/LAN hostnames or IPs, or API keys.

## Updating `@earendil-works/pi-ai` & Provider Catalog

When updating `@earendil-works/pi-ai`, run `bun update @earendil-works/pi-ai` followed by `bun run check:models -- --offline`, `bun test`, and `bun run build:chrome`. Classify any new non-browser, OAuth-only, or non-chat upstream provider in `UNSUPPORTED_BROWSER_PROVIDERS` inside [extension/core/provider-catalog-source.js](extension/core/provider-catalog-source.js).

## Keeping This File Current

Whenever a PR changes scripts, CI checks, architectural invariants, or branching/release workflows, update `AGENTS.md` alongside [CONTRIBUTING.md](CONTRIBUTING.md) in the same PR.
