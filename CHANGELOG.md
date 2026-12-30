# Changelog

All notable product changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Automated Chrome Web Store API v2 publishing**: added zero-dependency Bun publisher CLI (`scripts/publish-cws.ts`, `bun run publish:chrome`) using Service Account JWT authentication (`upload`, async `fetchStatus` polling, and `publish` with `DEFAULT_PUBLISH` / `STAGED_PUBLISH`), and wired a decoupled `publish-chrome-web-store` job into `.github/workflows/release.yml` for stable tags (skipping prereleases) and opt-in `workflow_dispatch` runs via the `chrome-web-store` GitHub Environment.

## [0.5.1] - 2026-12-29

### Fixed

- **Active `targetLang` switch race**: switching `targetLang` while page translation is enabled now clears pending dirty markers, disables and re-enables `batchQueue` (bumping the generation), and disconnects the stale stream port before clearing DOM translations and rescanning, preventing in-flight old-language responses from overwriting cleared nodes or showing disconnect banners.
- **Protected-term offline dictionary bypass**: `lookupDictionaryText` in `translator-service.js` now validates the punctuation- and wrapper-stripped `extractDictionaryCandidate(text)` result against `isProtectedTermText` (in addition to raw text), preventing protected terms such as `Docker.`, `pi.`, `<i0>pi</i0>`, or `<i0><i1>Anthropic,</i1></i0>` from hitting common dictionary glosses (`码头工人`, `圆周率`, `人类的`).

### Changed

- **Full minification for `content.js`**: enabled `minify: true` (including identifier minification) for `content.js` in `scripts/build-extension.ts`, dropping the content bundle from `96,404` bytes to `~71.3 KB` (~28.7 KB headroom under the `< 100 KB` budget), and updated architectural docs accordingly.
- **Minor DOM extraction cleanup**: removed the redundant second `isContentAnchorCandidate` call during `extraAnchors` deduplication in `extension/core/dom-extractor.js`.

## [0.5.0] - 2026-12-28

### Added

- **Built-in offline English → Simplified Chinese dictionary fast path**: added `extension/dictionary/en-zh-cn.tsv` (79,909 validated entries: ECDICT corpus/learner-ranked vocabulary + inflected forms + curated UI/navigation/settings/tech overrides, ECDICT MIT attribution) compiled at build time into a lazy `dict/en-zh-cn.json` asset (~1.9 MB, identical across all four targets); strict single-word matching (case-insensitive, surrounding punctuation/whitespace trimmed, no runtime lemmatization, common plurals and inflected forms stored directly) resolves standalone words before cache/network for page and selection-fast translation with zero network/cache/usage work, while unmatched text, non-zh-CN targets, and Study Mode stay AI-powered; added the default-on Preferences toggle (`dictionaryEnabled`) localized across all 8 locales and background asset loading via the shared adapter.
- **Breadcrumb, TOC, outline & sidebar navigation translation**: conservatively extracts breadcrumb trails and in-page table-of-contents/outline/sidebar navigation labels (no setting toggle) with preserved single-wrapper links, while keeping header/banner primary navigation, header/footer `<nav>` navigation, pagination, menus, toolbars, and tablists/tabs skipped.
- **Visible-text buttons & protected brand terms**: visible text buttons and button-styled actions (`button`, `[role="button"]`, header/footer action links) now translate with a 2-character minimum while icon-only buttons and controls inside menus/toolbars/tablists stay skipped; added `extension/core/protected-terms.js` so brand/product terms (Docker family, Kubernetes, GitHub, GitLab, OpenAI, Anthropic, Linux, macOS, sbx, pi) are skipped standalone, bypass the offline dictionary, are preserved as verbatim `<cN>` slots inside mixed text, and are reinforced in the translation prompt.
- **Offline dictionary selection badge**: selection fast-translation popovers display a localized “Offline dictionary” badge (`离线词典`) when the result came from the built-in dictionary (`meta.dictionaryHits > 0`), and clear it when the same popover is reused for AI results; Study Mode remains AI-only with no dictionary badge.

### Changed

- **Selection popover dictionary indicator**: surfaced the background `meta.dictionaryHits` signal in the content selection flow so users can tell at a glance whether a looked-up word was replaced locally without a network request.
- **Single-round-trip streaming & time-sliced scanning**: removed the page-path `CACHE_LOOKUP` preflight (each batch now resolves dictionary/cache once in the background and streams cached/local `ITEM`s immediately), introduced idle-sliced viewport/priority scanning with incremental shadow-root discovery and deferred computed-style/control checks, memoized normalized/validated background config per `configGeneration` with TOCTOU guards, read renderer styles before DOM mutations, and throttled detached-host pruning.

### Fixed

- **Study Mode offline-dictionary bypass**: Study Mode selection requests remain AI-only and non-candidate Study Mode batch fallbacks now explicitly send `skipDictionary: true`, so the background disables the dictionary for every Study Mode path; regression tests assert zero dictionary asset fetches/lookups and zero dictionary hits in both study and fallback requests.
- **Offline dictionary semantic audit**: corrected widespread wrong-sense, artifact, and inflection glosses (for example `management` → `管理`, `running` → `运行中`, `translated` → `已翻译`, `right` → `右边`, `set` → `设置`, `natural` → `自然的`, `pushed` → `已推送`, `platform` → `平台`, `aah` → `啊`, `shoplifted` → `在商店偷窃`); reduced every entry to a single concise Simplified Chinese gloss with no `；`/`;` separator, stripped ECDICT domain/POS/abbreviation markers, parenthetical/grammar fragments, and mixed Latin artifacts; resolved cross-reference variants; and dropped malformed entries (now 79,909 cleaned entries).

- **Wrapped cells, short labels, and standalone content links not translating**: fixed DOM extraction treating a sole nested wrapper (for example `td > div > span` on Docker Hub image-layer tables) as an empty leading-block boundary, lowered inline `span` label matching to 4 characters, stopped treating hyphenated English words such as `Multi-platform` as code identifiers, and added standalone content-link translation (for example `Run this in a sandbox` / `Learn more` links) while keeping header/banner primary navigation, header/footer `<nav>` navigation, tabs/tablists, and menus/toolbars skipped; also skipped hex digest strings and preserved single nested wrapper styling during rendering.

- **Footer directory and legal content translation**: allowed non-navigation footer content (footer directory columns and headings, standalone footer links, and legal/copyright text) to be extracted and translated with links preserved, while continuing to skip header/banner primary navigation, footer `<nav>` navigation, tabs/tablists, and menus/toolbars.

### Performance

- Reduced per-batch IPC from 2 to 1 on the streaming page path, bounded initial scan slices to `<= 50 ms` / `100` items so the first batch dispatches before long-page scanning completes, kept the dictionary lazy on the background side, and added structural tests with no absolute wall-clock CI gates (`content.js` ≈ 96.3 KB, `background.js` ≈ 2.55 MB, `options.js` ≈ 223 KB).

## [0.4.0] - 2026-12-28

### Added

- **Multi-browser WebExtension support (Chrome, Edge, Firefox, and Safari on macOS)**: extracted a shared adapter layer in `extension/adapters/shared/` (`background-adapter.js`, `content-adapter.js`, `options-adapter.js`, `permissions-helper.js`, shared `options.html`/`options.css`/`_locales/`) with thin per-browser entrypoints and manifests for Chrome, Edge, Firefox (`>= 140`, `background.scripts` module event page, `browser_specific_settings.gecko.id: pi-browser-translation@limin411.github.io`, `strict_min_version: "140.0"`, `data_collection_permissions: { required: ["none"] }`), and Safari (macOS), supporting both callback-based `chrome.*` and Promise-native `browser.*` runtimes.
- **Four-target build, packaging & Safari app pipeline**: added `--target chrome|edge|firefox|safari|all` support to `scripts/build-extension.ts`, `bun run build:all`, `bun run release:all`, per-target release ZIPs + SHA-256 checksums, prerelease `version_name` injection scoped to Chrome/Edge, and `scripts/build-safari-app.ts` (`bun run build:safari:app -- --build`) for macOS-only `safari-web-extension-converter` + unsigned `xcodebuild` packaging with Bundle ID `io.github.limin411.pi-browser-translation` (generated `.xcodeproj` stays under `dist/safari-app/` and is never committed).
- **Cross-browser host-permission fallback UX**: added an optional `permissions` adapter domain (`requiredOrigins`, `permissions.contains`, `permissions.request`, `onChanged`), a Settings banner with one-click **Grant Website Access** for Firefox/Safari where host access may be withheld, the fatal `PERMISSION_REQUIRED` error code, and localized runtime/settings copy across all 8 locales.
- **Multi-browser tests, CI & disposable Docker QA**: added `tests/webextension-adapter.test.ts`, Headless Firefox geckodriver E2E (`tests/browser-firefox.test.ts`), an Edge CDP switch (`PI_BROWSER_TARGET=edge` in `tests/browser-dom.test.ts`), four-target build/manifest/Safari/QA assertions in `tests/build.test.ts`, and disposable Docker QA (`scripts/qa-docker.ts`, `bun run qa:firefox` / `bun run qa:edge`, optional `DOCKER_HOST` remote offload, headless + VNC) with `docker/Dockerfile.{firefox,edge}` and `docker/entrypoint.sh`; CI now runs Edge CDP + Firefox E2E + AMO `addons-linter` in `verify-linux` and builds the Safari extension + macOS app in `verify-safari` on `macos-latest`, while releases publish 4 target ZIPs + 4 `.sha256` checksums.
- **Multi-browser documentation sync**: updated all 8 root READMEs, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `AGENTS.md`, `CONTRIBUTING.md`, `PRIVACY.md`, and `package.json` metadata for Chrome, Edge, Firefox, and Safari (macOS).

### Changed

- **Shared adapter & asset layout**: moved the WebExtension adapter implementations, `options.html`, `options.css`, and `_locales/*/messages.json` under `extension/adapters/shared/`; Chrome adapter modules now wrap the shared implementation while preserving their existing exports.
- **Target-specific manifests & build scripts**: manifests now use `background.service_worker` for Chrome/Edge/Safari and a module `background.scripts` event page for Firefox, emit prerelease `version_name` only for Chrome/Edge, and add `build:{edge,firefox,safari,safari:app,all}`, `release:{edge,firefox,safari,all}`, and `qa:{firefox,edge}{,:vnc}` commands plus `edge-extension`, `firefox-addon`, and `safari-extension` package keywords.
- **Privacy & verification documentation**: documented `storage.local` across browsers, Firefox `data_collection_permissions: { required: ["none"] }`, the optional `permissions.contains` / `permissions.request` flow, and four-target build/CI/release verification across all governance docs.

### Fixed

- **Tabbed options-page IPC authorization**: fixed `OPTIONS_ONLY_MESSAGE_TYPES` falsely rejecting `open_in_tab: true` options pages (whose real browser messages include `sender.tab`) by validating trusted options-page senders against extension identity and `options.html` URL instead of blanket-blocking tab senders, restoring Usage Stats, Cache Stats, Test Connection, Model List refresh, and Read Aloud test while preserving strict `FORBIDDEN` enforcement against web-page content scripts.

## [0.3.0] - 2026-12-27

### Added

- **Selection context-menu translation with draggable plain-text popover & adaptive Study Mode**: split context menus into mutually exclusive zero-submenu entries (`contexts: ["page", "link"]` → **Translate / Original**; `contexts: ["selection"]` → **Translate Selection**) and added `extension/core/selection-popover.js` rendering a `textContent`-only popover draggable by its header (viewport-clamped, position preserved across `loading` → `ready`), staying open on outside clicks and dismissing explicitly via **Close** or `Esc` (plus Copy, long-text chunking, stale-request guarding, independent of the whole-page toggle) with full 8-language localization. Added **Preferences → Selection Mode** (`fast` default / `study`): in Study Mode, words, phrases, and single-line sentences (`<= 280` chars / `<= 120` no-space CJK) route to `TRANSLATE_SELECTION_STUDY` with silent containing-sentence context capture (`<selection_context>`, context-hashed cache isolation, and injection-safe redaction) and section labels isolated in `extension/core/i18n-study.js` to keep `content.js` lean, switching between vocabulary notes (including optional inflected-word `lemma` hints merged into the POS pill) and concise sentence analysis (structure/key terms/usage without repeating the source sentence in the header) only when genuinely helpful—keeping simple words/sentences minimal and falling back to chunked `TRANSLATE_BATCH` for multi-line or longer passages.
- **Standalone Read Aloud (TTS) tab & context menu**: added a dedicated `#tts` settings tab supporting any OpenAI `/v1/audio/speech` cloud or localhost endpoint (zero browser/OS `speechSynthesis`), with one-click **Fill from current model**, **Test Voice**, CSP-safe Web Audio `AudioContext` playback (`extension/core/audio-player.js`), 150-clip (64 MB cap) IndexedDB audio cache (`extension/core/tts-client.js`), standalone **Read Aloud Selection** context-menu item (up to `2,000` chars), and compact bottom-right `pi-trans-speech-bar` (`Stop` / `Esc`).
- **Custom in-page keyboard shortcuts (`#shortcuts` tab)**: added a dedicated `#shortcuts` tab for in-page key recording across all 3 actions — **Page Translate / Original** (`Alt+KeyP` / `Alt+P` / macOS `Option+P`, no selection required), **Translate Selection** (`Alt+KeyT` / `Alt+T` / macOS `Option+T`), and **Read Aloud Selection** (`Alt+KeyS` / `Alt+S` / macOS `Option+S`) — matched via physical `KeyboardEvent.code`, ignoring repeat/IME composition/editable targets, blocking 3-way duplicates, and rejecting platform-aware reserved browser/OS shortcuts (`validateShortcutsConfig`, `isReservedBrowserShortcut`).
- **Local 7-day token usage tracking (`Usage` tab)**: added a dedicated settings tab (`#usage`) within the 6-tab settings UI, `extension/core/usage-tracker.js` (rolling 7 local calendar days in `chrome.storage.local` with serialized writes), `usage` forwarding in `pi-ai-client.js`, and `onUsage` hooking in `translator-service.js` counting actual translation requests only (including selection translation; cache hits count as `0`, connection tests excluded), plus missing-usage and prompt cache-read notes and one-click reset.
- **Localized 8-language READMEs & 2× preview gallery**: synchronized all 8 root READMEs (`en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `fr`, `ru`, `hi`) with a unified 8-language switcher bar, scannable Actions & Shortcuts tables, refreshed 2× Retina screenshots (`translation-preview.png`, `study-popover-{en,zh}.png`, `options-{en,zh}.png`, `options-usage-{en,zh}.png`, `options-tts-{en,zh}.png`, `options-shortcuts-{en,zh}.png`, replacing obsolete `bilingual-preview.png`), and relative-link/path-hygiene checks in `tests/build.test.ts`.

### Changed

- **Comprehensive DOM extraction coverage, open Shadow DOM & in-place re-translation**: expanded `BLOCK_SELECTOR`/`TRANSLATE_SELECTOR` with `dt`, `summary`, `caption`, `legend`, and `[data-testid='tweetText']`; lowered heading/label threshold to `>= 2` letter-containing chars and prose threshold to `>= 4` chars; opened ordinary table cells (still excluding `grid`/`treegrid`/`presentation`, file trees, filenames, and relative times); added SPA leaf `div`/`span`/`article`/`section` extraction (`>= 12` chars outside toolbars/nav); added open Shadow DOM discovery with synced hidden/script styles; and enabled `characterData` + `data-pi-trans-src` signature checks to re-translate in-place text updates.
- **Streamlined Translation-Only mode**: removed the Bilingual display mode toggle across core logic, options UI, protocol, all 8 locales, and Chrome `_locales`, keeping non-destructive inline translation-only rendering with preserved `em` layout, CJK typography guardrails, inline rich formatting (`<iN>`, `<cN>`, `<vN/>`), and 0ms restore to original text.
- **Custom non-native target-language dropdown**: replaced the 8-card radio grid in `options.html` with a `createCustomSelect` dropdown (`searchable: false`, zero native `<select>`), keeping UI locale switching gated on **Save Preferences**.
- **Long-lived `develop` branch workflow**: added `develop` to `.github/workflows/ci.yml` push triggers and updated `AGENTS.md` and `CONTRIBUTING.md` to document `develop` → `main` Merge Commit releases.
- **Slimmer `content.js` bundle & least-privilege content adapter**: isolated Chrome UI strings (`extension/core/i18n-browser-ui.js`), options target-language metadata (`extension/core/i18n.js`), modular i18n splits (`extension/core/i18n-locales.js`, `extension/core/i18n-options.js`, `extension/core/i18n-validation-errors.js`), AI/provider/cache/thinking constants (`extension/core/protocol.js`, keeping `protocol-constants.js` strictly content-safe), and a minimal `storage + messaging` content adapter (`extension/adapters/chrome/content-adapter.js`, validated by `assertContentAdapter`), keeping `content.js < 100 KB` (whitespace/syntax-minified IIFE, identifiers preserved) and narrowing `content-app.js` storage reads to `DEFAULT_CONTENT_PREFS` (`targetLang`, `selectionMode`, and the 3 shortcut bindings — strictly excluding `apiKey`, `ttsApiKey`, and `ttsBaseUrl`).

### Fixed

- **6-tab settings navigation truncation**: switched `.segmented-nav` in `extension/adapters/chrome/options.css` to flexible single-row sizing (`display: flex` with `flex: 1 1 auto` tabs; 3-column / 2-column grid on narrow viewports) so longer localized labels (e.g., English `Guide & Privacy`) render without ellipsis truncation.
- **Security, architecture, and reliability hardening**: enforced `sender.tab` `FORBIDDEN` isolation on options-only IPC and `configGeneration` TOCTOU guards in `background-app.js`; extracted shared core modules (`http-utils.js`, `catalog-packer.js`, `provider-lookup.js`, `concurrency.js`, `shortcuts.js`, `output-parsers.js`) and `options-adapter.js`; hardened IndexedDB hashing/byte-quota eviction/non-resurrection and `usage-tracker.js` read-failure protection; separated `onItem` vs final-result tracking in `translator-service.js` to avoid false batch-poisoning flags; fixed `fireworks` `/v1/v1/models` URL duplication, `cloudflare-workers-ai` account parsing, abort vs timeout classification, stale-popover `left` positioning, `renderer.js` `extractBlockText` / `<svg>` ID remapping / inline attribute stripping, and `content.js` entry import path; added comprehensive regression suites (`persistent-cache`, `custom-select`, `audio-tts`, `chrome-adapter`) and real Headless Chrome CDP checks in CI/release workflows.

### Performance

- **Incremental content observers, background config caching & `options.js` catalog slimming**: filtered extension-owned DOM mutations and switched `MutationObserver` to incremental subtree scanning while unobserving handled elements in `IntersectionObserver`; added `storage.onChanged`-invalidated config caching and validation deduplication in `background-app.js`; and extracted `extension/core/provider-catalog-source.js` with a `Bun.build` plugin in `scripts/build-extension.ts` so `dist/chrome/options.js` ships only a compact snapshot of the 39 browser-compatible providers (`< 260 KB`, with non-default UI locales emitted as lazy `locales/*.js` chunks; down from 1.24 MB).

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

[Unreleased]: https://github.com/limin411/pi-browser-translation/compare/v0.5.1...HEAD
[0.5.1]: https://github.com/limin411/pi-browser-translation/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/limin411/pi-browser-translation/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/limin411/pi-browser-translation/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/limin411/pi-browser-translation/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/limin411/pi-browser-translation/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/limin411/pi-browser-translation/releases/tag/v0.1.0
