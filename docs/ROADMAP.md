# Roadmap / Backlog

> [!NOTE]
> This document tracks unscheduled feature ideas and evolution plans (backlog), focusing on **lightweight, high-value, simple-to-build** enhancements that fit the current pure browser extension architecture (direct `@earendil-works/pi-ai` · zero local daemon). When an item is ready for design or implementation, create a dedicated task directory under [`docs/tasks/activate/`](tasks/README.md) with `SPEC.md` / `PLAN.md`.

---

## Near-Term Priorities (High Value · Low Complexity)

- [ ] **Local Persistent Cache (IndexedDB LRU)**
  - Addresses Chrome MV3 Service Worker eviction after ~30 seconds of idle time wiping the in-memory `LRUCache(2000)`. Implement a provider- and model-isolated persistent LRU cache using browser-native IndexedDB (with capacity limit / TTL and a one-click clear button in settings), superseding the earlier local-bridge `bun:sqlite` idea.
- [ ] **Retranslate Current Page (Close the Config-Change Loop)**
  - Add a "Retranslate current page" item to the context menu that clears injected translation nodes on the active page, resets `data-pi-trans-state`, and rescans/retranslates—eliminating the need to manually reload tabs after switching models or target languages.
- [ ] **Selection Context-Menu Translation**
  - Trigger partial translation for selected text via the context menu (`contexts: ["selection"]`), reusing the existing `TRANSLATE_BATCH` pipeline and displaying a lightweight plain-text (`textContent`) popover near the selection for quick sentence/word lookups.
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
- [ ] **Developer-Side Browser Compatibility Smoke Check**
  - Reuse the existing Headless Chrome CDP test suite ([`tests/browser-dom.test.ts`](../tests/browser-dom.test.ts)) to verify packaged artifact loading, DOM rendering, settings UI, and Service Worker behavior when upgrading local browser versions (without adding heavy runtime self-checks inside the extension).

---

## Evolution Sources & Archived References

- Current architecture contract (archived): [`docs/tasks/archive/2026-12-27-direct-pi-ai/SPEC.md`](tasks/archive/2026-12-27-direct-pi-ai/SPEC.md)
- Archived historical design (original local bridge architecture): [`docs/tasks/archive/2026-12-26-init/SPEC.md`](tasks/archive/2026-12-26-init/SPEC.md)
