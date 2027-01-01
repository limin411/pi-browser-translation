# Roadmap & Backlog

> [!NOTE]
> This document tracks unscheduled feature ideas and evolution plans focused on **lightweight, high-value, simple-to-maintain** enhancements that fit the pure browser extension architecture (direct `@earendil-works/pi-ai` · zero local daemon). See [ARCHITECTURE.md](ARCHITECTURE.md) for current design boundaries and [CONTRIBUTING.md](../CONTRIBUTING.md) before proposing major changes.

---

## Recently Shipped (`v0.7.0`)

- [x] [v0.7.0 Development Plan](plans/v0.7.0.md) — Performance and architecture refactoring release (zero new features, zero breaking changes): eliminated idle-page background wake-ups (`GET_CONTENT_COPY` / startup `idle` badge), switched DOM collection to incremental single-pass `TreeWalker` with per-pass memoized checks and batched style reads, cut dictionary cold-load time by 51.9%, pruned unsupported providers and `models.generated.js` from `background.js` (`-97.3 KB` raw), tightened keyless web-search failover timeouts (`2.5s` / `8s`), fixed the `renderer.js` layer inversion and duplicated FNV-1a hashing, split all five `> 1,000`-line modules (`options-app.js`, `translator-service.js`, `content-app.js`, `background-app.js`, `custom-select.js`), and added `scripts/bench-local.ts` (`bun run bench`).

### Earlier (`v0.6.0`)

- [x] [v0.6.0 Development Plan](plans/v0.6.0.md) — Implemented Settings-managed per-site auto-translate allow/block lists (domain + subdomain matching, deny wins), per-tab toolbar badge status (`…` / `✓` / `!`), a bottom-right indeterminate progress bar with cancellation that preserves translated content, and fixed read-aloud speed presets (`0.75× / 1.0× / 1.25× / 1.5×`) with explicit provider errors and speed-scoped audio cache.
  - Upgraded Study Mode cards, redesigned the resizable popover (`480px` default, 8-direction invisible edge/corner resize, inline source TTS), and added an on-demand side follow-up chat with streaming progress, lightweight `textContent`-only Markdown, collapsible search traces/sources, and keyless `web_search` provider failover.
  - Added per-section unsaved-change protection in Settings, restrained UI motion across overlays/settings (`prefers-reduced-motion` aware), and automated Chrome Web Store API v2 publishing in `.github/workflows/release.yml`.

### Earlier (`v0.5.0`)

- [x] [v0.5.0 Development Plan](plans/v0.5.0.md) — Implemented the built-in offline English → Simplified Chinese dictionary fast path (79,909 semantically cleaned single-gloss entries including inflected forms, default-on toggle, selection badge), protected brand/product terms, conservative breadcrumb/TOC/sidebar navigation translation, visible button/footer content coverage, and prioritized performance workstreams (single-round-trip batches, time-sliced scans, memoized validation, render/prune optimizations).
  - Hardened Study Mode so every selection path stays AI-only, including non-candidate batch fallbacks (`skipDictionary: true`).
  - Expanded DOM coverage for wrapped table cells, short labels, hyphenated words, standalone content links, and non-navigation footer directory/legal content while keeping primary navigation, menus, toolbars, tabs, and icon-only controls skipped.

### Earlier (`v0.4.0`)

- [x] **Multi-Browser Support: Chrome, Edge, Firefox, and Safari (macOS)**
  - Extracted a shared WebExtension adapter layer (`extension/adapters/shared/`) with thin Chrome, Edge, Firefox, and Safari adapters and a 4-target build/release pipeline (`bun run build:all`, `bun run release:all`, `bun run build:safari:app -- --build`).
  - Added Firefox (`>= 140`) module background script + AMO `addons-linter` audit, macOS Safari app packaging via `safari-web-extension-converter`, and cross-browser optional host-permission fallback UX (`permissions.contains` / `permissions.request`, one-click **Grant Website Access**, and `PERMISSION_REQUIRED`).
  - Fixed `OPTIONS_ONLY_MESSAGE_TYPES` authorization for real tabbed `options.html` senders across all four browsers (restoring Usage Stats, Cache Stats, Test Connection, Model List refresh, and Read Aloud test) and added multi-browser CI and disposable Docker QA (`bun run qa:firefox` / `bun run qa:edge`).
  - _Note: iOS Safari remains out of scope for now because the desktop context-menu and custom-shortcut UX does not map cleanly to iOS._

### Earlier (`v0.3.0`)

- [x] **Selection Context-Menu Translation & Study Mode**
  - Mutually exclusive right-click menu (`contexts: ["selection"]`) with draggable manual-close popover, Copy/Close/`Esc` dismissal, long-text chunking, and optional Study Mode (`<selection_context>` disambiguation, word/phrase & concise sentence analysis).
- [x] **Standalone `/v1/audio/speech` Read Aloud (TTS)**
  - Independent `#tts` settings tab, Web Audio in-memory playback with 64 MB / 150-clip IndexedDB cache, and bottom-right stop/progress bar (zero OS/browser `speechSynthesis`).
- [x] **Custom In-Page Shortcuts & 7-Day Token Usage**
  - Customizable `Alt+P` / `Alt+T` / `Alt+S` shortcuts with conflict & reserved-key checks (`#shortcuts`) and local 7-day rolling token ledger (`#usage`, including `cacheWrite`).
- [x] **Translation-Only Rendering & Open Shadow DOM / SPA Extraction**
  - Removed Bilingual mode in favor of non-destructive translation-only rendering with inline rich formatting, CJK typography guardrails, and open Shadow DOM scanning.

### Earlier (`v0.2.0`)

- [x] **Direct `@earendil-works/pi-ai` Pure Extension Architecture** — Zero local daemon, dynamically syncing all 39 browser-compatible official providers (1,400+ models) plus 3 custom endpoints.
- [x] **Local Persistent Cache (IndexedDB LRU)** — 5,000-entry persistent L2 cache layered behind the 2,000-entry L1 memory cache, strictly isolated by `(provider, model, baseUrl, targetLang, text)` with one-click clearing in settings.
- [x] **Concurrent Streaming & Custom Thinking Disable Modes** — Viewport-prioritized batching with `runtime.connect` JSONL progressive rendering, in-flight deduplication, `Semaphore(4)`, and protocol-aware thinking disable modes for custom/unlisted models.
- [x] **On-Demand Live Model Discovery & 8-Language Full-Stack i18n** — Multi-protocol `/models` fetching with local caching and full localization across `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, and `hi`.

---

## Near-Term Priorities (High Value · Low Complexity)

- [ ] **Retranslate Current Page (Close the Config-Change Loop)**
  - Add a "Retranslate current page" action that clears injected translation nodes on the active page, resets translation state, and rescans/retranslates—eliminating the need to manually reload tabs after switching models or target languages.

---

## Experience Enhancements (Lightweight Additions)

- [ ] **JSON Config Export / Import**
  - Provide local JSON import/export in settings (stripping API keys by default, with an opt-in checkbox for full backups) to restore provider, model, Base URL, and translation preferences easily across devices or reinstalls.
- [ ] **Lightweight Glossary & Translation Visual Presets**
  - Optional short glossary entries in settings (e.g. keeping proper nouns verbatim or enforcing fixed translations, included in the cache key to avoid collisions) plus 2–3 visual presets tailored for light/dark technical documentation.

---

## Engineering & Platform Evolution

- [ ] **Browser Store Distribution: Chrome Web Store, Edge Add-ons, Mozilla AMO & App Store Connect**
  - Publish signed multi-browser releases using [PRIVACY.md](../PRIVACY.md), AMO `addons-linter` output, and automated release packaging (4 target ZIPs + SHA-256 checksums).
  - Status & follow-up checklist (Chrome/Edge/Firefox Environments configured, AMO `v0.7.1` awaiting review, Edge `v0.7.1` draft awaiting Partner Center account verification & **Publish**, `EDGE_API_KEY` rotation due `2027-03-14`): see [STORE_PUBLISHING.md](STORE_PUBLISHING.md).
