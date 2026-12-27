# Roadmap & Backlog

> [!NOTE]
> This document tracks unscheduled feature ideas and evolution plans focused on **lightweight, high-value, simple-to-maintain** enhancements that fit the pure browser extension architecture (direct `@earendil-works/pi-ai` · zero local daemon). See [ARCHITECTURE.md](ARCHITECTURE.md) for current design boundaries and [CONTRIBUTING.md](../CONTRIBUTING.md) before proposing major changes.

---

## Recently Shipped (`v0.2.0`)

- [x] **Direct `@earendil-works/pi-ai` Pure Extension Architecture** — Zero local daemon, dynamically syncing all 39 browser-compatible official providers (1,400+ models) plus 3 custom endpoints.
- [x] **Local Persistent Cache (IndexedDB LRU)** — 5,000-entry persistent L2 cache layered behind the 2,000-entry L1 memory cache, strictly isolated by `(provider, model, baseUrl, targetLang, text)` with one-click clearing in settings.
- [x] **Concurrent Streaming & Custom Thinking Disable Modes** — Viewport-prioritized batching with `runtime.connect` JSONL progressive rendering, in-flight deduplication, `Semaphore(4)`, and protocol-aware thinking disable modes for custom/unlisted models.
- [x] **On-Demand Live Model Discovery & 8-Language Full-Stack i18n** — Multi-protocol `/models` fetching with local caching and full localization across `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, and `hi`.

---

## Near-Term Priorities (High Value · Low Complexity)

- [ ] **Retranslate Current Page (Close the Config-Change Loop)**
  - Add a "Retranslate current page" action that clears injected translation nodes on the active page, resets translation state, and rescans/retranslates—eliminating the need to manually reload tabs after switching models or target languages.
- [x] **Selection Context-Menu Translation & Study Mode** _(implemented on `develop`, targeting `v0.3.0`)_
  - Mutually exclusive right-click menu (`contexts: ["selection"]`) with draggable manual-close popover, Copy/Close/`Esc` dismissal, long-text chunking, and optional Study Mode (`<selection_context>` disambiguation, word/phrase & concise sentence analysis).
- [x] **Standalone `/v1/audio/speech` Read Aloud (TTS)** _(implemented on `develop`, targeting `v0.3.0`)_
  - Independent `#tts` settings tab, Web Audio in-memory playback with 64 MB / 150-clip IndexedDB cache, and bottom-right stop/progress bar (zero OS/browser `speechSynthesis`).
- [x] **Custom In-Page Shortcuts & 7-Day Token Usage** _(implemented on `develop`, targeting `v0.3.0`)_
  - Customizable `Alt+P` / `Alt+T` / `Alt+S` shortcuts with conflict & reserved-key checks (`#shortcuts`) and local 7-day rolling token ledger (`#usage`, including `cacheWrite`).
- [x] **Translation-Only Rendering & Open Shadow DOM / SPA Extraction** _(implemented on `develop`, targeting `v0.3.0`)_
  - Removed Bilingual mode in favor of non-destructive translation-only rendering with inline rich formatting, CJK typography guardrails, and open Shadow DOM scanning.
- [ ] **Lightweight Status Indicator (Extension Icon Badge)**
  - Show zero-DOM-intrusion status feedback on the active tab's extension badge (e.g. `…` translating / `ON` enabled / `!` error) so users do not mistake slow upstream responses for ignored clicks.
- [ ] **Per-Site Auto-Translate Allowlist**
  - Allow toggling "Always auto-translate this site" from the context menu and managing allowlisted hostnames in settings, automatically enabling translation on page load for matching domains.

---

## Experience Enhancements (Lightweight Additions)

- [ ] **JSON Config Export / Import**
  - Provide local JSON import/export in settings (stripping API keys by default, with an opt-in checkbox for full backups) to restore provider, model, Base URL, and translation preferences easily across devices or reinstalls.
- [ ] **Lightweight Glossary & Translation Visual Presets**
  - Optional short glossary entries in settings (e.g. keeping proper nouns verbatim or enforcing fixed translations, included in the cache key to avoid collisions) plus 2–3 visual presets tailored for light/dark technical documentation.

---

## Engineering & Platform Evolution

- [ ] **Multi-Browser Support: Firefox**
  - Leverage the zero-platform-coupling `extension/core/**` architecture by adding `extension/adapters/firefox/` (`browser.*` Promise adapter + `browser_specific_settings.gecko`) and a `--target firefox` build target. Chromium-based browsers such as Edge, Brave, and Arc reuse the Chrome artifact with zero changes.
  - _Note: Safari Web Extension is deferred for now because maintaining an Xcode native host app and Apple signing adds disproportionate complexity._
- [ ] **Chrome Web Store Publication**
  - Publish signed releases alongside GitHub Releases using [PRIVACY.md](../PRIVACY.md) and automated release packaging.
