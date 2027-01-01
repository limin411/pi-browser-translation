# Architecture

**Pi Browser Translation** is a pure WebExtension (Chrome, Edge, Firefox, and Safari on macOS; MV3) with **zero local daemon, bridge, or third-party cloud relay**. All translation orchestration runs directly inside the extension background context — an MV3 Service Worker on Chrome, Edge, and Safari, or a module background script on Firefox — using the browser-compatible subpackages of `@earendil-works/pi-ai`.

## 1. High-Level Topology

```mermaid
flowchart LR
  Page["Web Page DOM<br/>(content.js · IIFE)"]
  BG["Extension Background Runtime<br/>(background.js · ESM)<br/>Chrome/Edge/Safari MV3 Service Worker<br/>Firefox module background script"]
  Options["Settings Page<br/>(options.html + options.css + options.js)"]
  Storage["WebExtension storage.local<br/>(Chrome / Edge / Firefox / Safari)<br/>+ IndexedDB L2 Cache"]
  Provider["User-Configured AI Provider<br/>(OpenAI / Anthropic / Gemini / 39 Built-in / Ollama)<br/>+ Optional /v1/audio/speech TTS"]

  Page <-->|"runtime.connect JSONL Stream (single round-trip)"| BG
  Options <-->|"Config, TEST_CONNECTION, TEST_TTS, LIST_MODELS, Cache & Usage Stats"| BG
  Options <-->|"Settings & Fetched Models"| Storage
  BG <-->|"Settings & Persistent LRU Cache"| Storage
  BG -->|"Direct HTTPS / localhost via @earendil-works/pi-ai & TTS fetch"| Provider
```

## 2. Repository & Module Layout

```text
extension/
├── core/                         # Browser-agnostic business logic (ZERO chrome.*/browser.* globals)
│   ├── adapter.js                # BrowserAdapter, ContentBrowserAdapter, OptionsBrowserAdapter & ExtensionPermissions contracts
│   ├── http-utils.js             # Shared AbortSignal combiner (with cleanup) & bounded streaming response readers
│   ├── hash-utils.js             # Shared FNV-1a hashing & text signature helper (reused by dom-extractor, renderer, translator)
│   ├── concurrency.js            # Shared LRUCache, abortable Semaphore & createDeferred helpers
│   ├── protocol-constants.js     # Content-safe constants, DEFAULT_CONTENT_PREFS (incl. site auto-translate lists, ttsEnabled flag, popup size), page statuses, shortcut matching, study/follow-up/TTS limits
│   ├── site-rules.js             # Domain normalization, allow/block list matching & deny-wins auto-translate resolver
│   ├── shortcuts.js              # Reserved browser/OS shortcut detection & 3-way conflict validation
│   ├── output-parsers.js         # Bounded JSON/NDJSON/Study parsers with line resync & preamble recovery
│   ├── protocol.js               # Full MESSAGE_TYPES, AI/TTS validation, prompts, redaction & re-export facade
│   ├── dom-extractor.js          # Visibility/noise filtering, breadcrumb/TOC/sidebar nav extraction, SPA leaf/table/mixed extraction, chunking, text signatures
│   ├── offline-dictionary.js     # Strict EN→zh-CN single-word matcher, TSV/JSON validation & lazy dictionary asset loader
│   ├── protected-terms.js        # Brand/product protected terms, verbatim slot splitting & prompt rule
│   ├── batch-queue.js            # Viewport-prioritized batching, generation tokens, circuit breaker
│   ├── renderer.js               # Non-destructive translation-only rendering, renderTranslationBatch, safe inline cloning (SVG ID remap), Shadow DOM styles & error banner (imports helpers from selection-overlay-utils.js)
│   ├── selection-popover.js      # Draggable/resizable selection popover & study follow-up orchestrator (re-exports overlay helpers & bars)
│   ├── selection-overlay-utils.js # Shared overlay DOM primitives, Escape stack & selection context/rect capture
│   ├── selection-bars.js         # Speech playback bar & indeterminate cancellable translation progress bar
│   ├── selection-chat-view.js    # Study section rows, safe lightweight Markdown, search trace/source cards & thinking state UI
│   ├── selection-popover-styles.js # Popover/bar/progress CSS (content builds use a slim client delivered alongside GET_CONTENT_COPY)
│   ├── audio-player.js           # Shared CSP-safe Web Audio (AudioContext) base64 player (resume/suspend/close)
│   ├── content-app.js            # Thin page-side lifecycle orchestrator (zero idle-page wake-ups, site auto-translate, progress/stop, badge status, shortcuts)
│   ├── content/                  # Modular content subsystems (scan-scheduler.js, selection-actions.js, stream-client.js)
│   ├── catalog-packer.js         # Shared build/runtime catalog packer preserving per-model wire API overrides
│   ├── unsupported-providers.js  # Dependency-free UNSUPPORTED_BROWSER_PROVIDERS list shared by build pruning & catalog audit
│   ├── builtin-providers-source.js # Upstream builtinProviders() source (pruned at background build time)
│   ├── provider-lookup.js        # Zero-snapshot provider metadata lookup for fast background cold starts
│   ├── provider-catalog-source.js # Unslimmed @earendil-works/pi-ai catalog snapshot loader (build-time plugin source)
│   ├── provider-catalog.js       # Catalog facade layered over provider-catalog-source.js + 3 custom endpoints
│   ├── pi-ai-client.js           # Direct @earendil-works/pi-ai multi-protocol execution, thinking clamp & usage
│   ├── web-search.js             # Keyless public web search provider chain (Tavily/TinyFish/Firecrawl/DuckDuckGo), bounded results & `web_search` tool schema
│   ├── tts-client.js             # Standard OpenAI /v1/audio/speech client with fixed speed presets & speed-scoped L1/L2 IndexedDB audio cache
│   ├── usage-tracker.js          # Serialized 7-day local token usage accumulator in WebExtension storage.local
│   ├── model-discovery.js        # On-demand multi-protocol /models fetcher
│   ├── persistent-cache.js       # IndexedDB L2 persistent LRU cache (5,000 entries)
│   ├── translator-service.js     # Thin service facade (offline dictionary fast path, L1/L2 cache, stats/clear)
│   ├── translator/               # Modular translation orchestrators (batch-orchestrator.js, cache-and-dict.js, study-orchestrator.js)
│   ├── background-app.js         # Thin background message router, menu click routing & badge updates
│   ├── background/               # Modular background subsystems (config-and-menus.js, sender-security.js, stream-handler.js)
│   ├── custom-select.js          # Accessible searchable dropdown picker component
│   ├── options-app.js            # Thin settings page orchestrator (per-section unsaved-change guard, optional host-permission banner)
│   ├── options/                  # Modular settings modules (actions.js, custom-select-icons.js, custom-select-view.js, dirty-state.js, dom-helpers.js, event-bindings.js, feedback-view.js, form-drafts.js, model-picker-view.js, option-builders.js, site-rules-view.js)
│   ├── i18n-locales.js           # Shared locale constants & target-language/locale matchers (8 locales)
│   ├── i18n-options.js           # Settings UI dictionary aggregator & selectable target-language metadata (OPTIONS_MESSAGES, TARGET_LANGUAGE_ENTRIES)
│   ├── i18n-runtime.js           # Runtime/content localization & locale matching (8 locales; content builds use a slim client sourced from the background via GET_CONTENT_COPY)
│   ├── i18n-browser-ui.js        # Browser context-menu & action tooltip localization (8 locales)
│   ├── i18n-errors.js            # Localized runtime & API error templates (8 locales)
│   ├── i18n-validation-errors.js # Localized AI/TTS/shortcut validation error formatter (options & background, 8 locales)
│   ├── i18n-study.js             # Localized study-card section labels (background/options only, 8 locales)
│   ├── i18n.js                   # Thin aggregated i18n facade
│   └── locales/*.js              # Modular settings UI dictionaries (en, zh-cn, zh-tw, ja, ko, fr, ru, hi)
├── dictionary/
│   ├── en-zh-cn.tsv              # Curated + ECDICT-filtered EN→Simplified Chinese wordlist source (~80k entries; >= 5,000 required)
│   └── README.md                 # Dictionary scope, editorial rules, provenance & MIT attribution
└── adapters/
    ├── shared/                   # Shared WebExtension adapter & UI layer (single source of truth)
    │   ├── background-adapter.js # Callback (chrome.*) & Promise-native (browser.*) background adapter, assets.fetchText & optional action badge helpers
    │   ├── content-adapter.js    # Lean read-only storage + messaging content adapter & API flavor detection
    │   ├── options-adapter.js    # Settings adapter (storage + sendToBackground + meta + optional permissions)
    │   ├── permissions-helper.js # Optional host-permission domain (requiredOrigins, contains, request, onChanged)
    │   ├── options.html          # Centered single-column 6-tab settings markup (Model / Preferences incl. auto-saved site lists / Read Aloud incl. speed presets / Shortcuts / Usage / Guide & Privacy; per-tab dirty dots and unsaved badges)
    │   ├── options.css           # Settings stylesheet (restrained entrance/hover motion, `prefers-reduced-motion` fallback)
    │   └── _locales/*/messages.json # Manifest localization (8 locales, shared by all targets)
    ├── chrome/                   # Thin Chrome MV3 entrypoints + manifest + compatibility adapter wrappers
    │   ├── manifest.json         # MV3 manifest (version injected at build time; version_name for prereleases)
    │   ├── background.js         # Service Worker entry
    │   ├── content.js            # Content script entry
    │   ├── options.js            # Options page entry
    │   ├── adapter.js            # Chrome wrapper around shared background adapter
    │   ├── content-adapter.js    # Chrome wrapper around shared content adapter
    │   └── options-adapter.js    # Chrome wrapper around shared options adapter
    ├── edge/                     # Thin Edge MV3 entrypoints + manifest (Chromium MV3)
    ├── firefox/                  # Thin Firefox (>= 140) MV3 entrypoints + manifest (background.scripts module event page)
    └── safari/                   # Thin Safari (macOS) MV3 entrypoints + manifest (service_worker)

scripts/
├── build-extension.ts            # 4-target Bun.build bundler, SemVer manifest injector, shared asset/icon copier, --zip packager, --target all
├── build-safari-app.ts           # macOS-only Safari Xcode project generator/builder via safari-web-extension-converter + xcodebuild
├── qa-docker.ts                  # Disposable Firefox/Edge Docker QA orchestrator (headless + VNC, optional remote DOCKER_HOST)
├── publish-cws.ts                # Zero-dependency Chrome Web Store API v2 publisher CLI
├── check-models.ts               # Local & CI catalog parity + npm release audit CLI
└── bench-local.ts                # Local performance benchmark CLI (dictionary load, large-DOM scan, idle IPC, bundle sizes)

docker/
├── Dockerfile.firefox            # Firefox + geckodriver QA image
├── Dockerfile.edge               # Microsoft Edge Stable (linux/amd64) QA image
└── entrypoint.sh                 # Container entrypoint: headless E2E test runner + VNC desktop mode

assets/
├── logo/                         # Brand vector masters and rasterized extension icons (SSOT)
└── screenshots/                  # Documentation screenshots
```

## 3. Core Runtime Pipelines

### 3.1 Page Translation & Progressive Streaming

1. **Context menus, selection popover, Read Aloud & custom shortcuts**:
   - Right-click entries target mutually exclusive contexts: `contexts: ["page", "link"]` → **Translate / Original**; `contexts: ["selection"]` → **Translate Selection** (plus standalone **Read Aloud Selection** when TTS is enabled).
   - **Selection popover (`selection-popover.js`)**: opens a `textContent`-only popover near the selection independently of the whole-page toggle. Its header is draggable (viewport-clamped, position preserved across `loading` → `ready`), the single-card view renders as a single-layer white rounded card (`.pi-s-card-pane` and `.pi-s-chat-pane` share `14px` corners, hidden overflow, and a soft shadow on a transparent popover root) defaulting to `480px` width and `65vh` max height with an internal scroll area, invisible edge/corner resize zones (`.pi-rz`, `pointer-events: none` wrapper with eight direction spans exposing resize cursors and no visible grip) resize from all four edges and corners within viewport bounds (`max-width: calc(100vw - 8px)`, `max-height: calc(100vh - 16px)`), anchoring the opposite edge and updating the popover position for top/left drags (the wrapper is hidden while loading/error), and the chosen `selectionPopupWidth`/`selectionPopupHeight` (and `selectionChatWidth` for the side chat) are remembered in `storage.local` via `SAVE_SELECTION_POPUP_SIZE` and re-applied on reload/page changes; it stays open on outside clicks and closes explicitly via the header's icon **Close** button (`.pi-s-close`, which never starts a header drag) or `Esc`. Under **Preferences → Selection Mode**, **Fast Translate** (default) uses `TRANSLATE_BATCH`, while **Study Mode** routes words, phrases, and single-line sentences (`isStudySelectionCandidate`, `<= 280` chars / `<= 120` no-space CJK) to `TRANSLATE_SELECTION_STUDY` with the containing source sentence captured silently for contextual disambiguation (context-hashed `study:v2` cache key isolation): `classifyStudyKind` picks between balanced vocabulary cards (phonetic/POS + optional `lemma`, 1–2 core senses, two bilingual `examples`, collocations, synonyms/related terms, word parts/usage when helpful) and sentence cards (always structure, key expressions, and usage notes, without echoing the source sentence in the header), localized via `i18n-study.js`; multi-line or longer passages fall back to the chunked fast path. When the non-secret `ttsEnabled` content preference is true, a source-only inline speaker button reuses the configured `/v1/audio/speech` endpoint (loading/playing/stop states inside the card; errors still use the explicit speech bar). Card sections render by `key` (`senses` as a semantic `<ul>`, `example` as quoted source/translation blocks, `collocations`/`related` as chips, everything else as plain text), and any section or sense line that only repeats the main translation is dropped; the footer groups the quiet actions (speak/copy) and a primary **Continue follow-up** toggle that reports `aria-expanded`. Study cards also support follow-ups (`FOLLOW_UP_STUDY`) in an on-demand side chat pane: the compact card keeps a **Continue follow-up** toggle (no quick prompt buttons) that docks a `420px` default chat column beside it (each column scrolls independently, message bubbles, input pinned at the bottom, workspace width expands to `card width + 12px gap + chat width` and clamps to the viewport; the chat width is remembered as `selectionChatWidth` in `storage.local` alongside `selectionPopupWidth`/`selectionPopupHeight` via `SAVE_SELECTION_POPUP_SIZE`, normalized to `300–1200px`). The popover root is a transparent flex row with a `12px` gap, so `.pi-s-card-pane` and `.pi-s-chat-pane` render as independent white rounded cards with their own corners and shadows when side by side. Opening the chat applies `.has-chat` (`min-height: min(60vh, calc(100vh - 24px))`) so short cards still provide usable chat room, and the invisible edge/corner resize zones stay active while docked: left-edge drags resize the card width (anchored right), right-edge drags resize only the chat column, top/bottom drags resize the popover height with the opposite edge fixed, and corners combine both axes. Resizing updates each axis independently (untouched auto/custom width or height stays untouched, and the `.has-custom-height` class only unlocks the taller max-height when a height is explicitly set), measures the rendered card width when the split layout is viewport-clamped, keeps left/top position updates in sync with anchored resizes, and clamps saved dimensions to the same bounds as CSS. On narrow viewports (`<= 920px`, `SELECTION_CHAT_OVERLAY_MAX_VIEWPORT`, raised from 900px to fit the default 912px split width) the chat pane replaces the card as a single full-width white rounded card with its input form and own close button (the card header is hidden), and both layouts collapse back to the card without losing the thread. The latest 3 Q&A rounds stay as bounded context per card, with loading/error/retry states, clearing on a new selection, and usage counting; no follow-up history, position memory for the chat pane, or vocabulary book is persisted. Follow-up chat presentation streams live phases over the shared `TRANSLATE_STREAM` port (`STREAM_EVENT_TYPES.STATUS`: `thinking` / `searching` with the current `query` / `answering`, falling back to one-shot `FOLLOW_UP_STUDY` when ports are unavailable), renders answered rounds with a safe `textContent`-only lightweight Markdown subset (paragraphs, unordered/ordered lists, bold, inline code, fenced code blocks, blockquotes), shows an open-by-default collapsible search trace card with each query and result count, and renders a collapsed-by-default sources `<details>` section (`来源 (N)` / `Sources (N)`) that expands to validated `http`/`https` source cards (title, hostname, bounded snippet, new-tab safe links); no `innerHTML` is used and invalid URLs are skipped. Follow-up completion exposes a `web_search` function tool so the model itself decides when current or externally verifiable facts are needed: `translateStudyFollowUp()` runs a bounded tool loop (up to 2 rounds / 3 searches) using `web-search.js`, which tries keyless public providers in order—Tavily keyless access mode (`X-Tavily-Access-Mode: keyless`), TinyFish keyless MCP (`X-TinyFish-Access-Mode: keyless`), Firecrawl keyless cloud, and DuckDuckGo HTML fallback—with bounded per-provider timeouts (`2.5s` per provider / `8s` total), explicit `WEB_SEARCH_FAILED` errors when all fail, and no E2E search API key configuration. Results are normalized to bounded title/URL/snippet rows, rendered into an escaped `<web_results>` wrapper as untrusted data, and the prompt asks the model to cite source URLs in plain text; usage is summed across all tool-loop completions. The response includes bounded `webSearch.searches` (query, result count, results) and deduplicated `webSearch.sources` for the chat trace/source UI, while progress events stay transient and nothing is persisted. Content builds replace `i18n-runtime.js` and `selection-popover-styles.js` with slim clients and lazily fetch the active locale's copy and popover CSS from the background on the first active trigger (page translation, selection, Read Aloud, auto-translate, progress bar, or error banner) via `GET_CONTENT_COPY` — emitting zero background wake-ups on idle pages — keeping `content.js` under the `100 KB` budget. The popover/chat panes, latest follow-up round, collapsible search/source details, buttons, composer, source cards, and speech/progress bars use restrained CSS motion and transitions, all disabled under `prefers-reduced-motion`; the settings page adds matching entrance, hover, press, switch, and disclosure motion with a reduced-motion fallback.
   - **Standalone Read Aloud (`#tts` tab, `tts-client.js`, `audio-player.js`)**: calls any user-configured OpenAI `/v1/audio/speech` cloud or localhost endpoint (zero browser/OS `speechSynthesis`), supports selections up to `2,000` chars, fixed speaking-speed presets (`0.75× / 1.0× / 1.25× / 1.5×`, default `1.0×`; `speed` sent only when not `1.0` and included in the audio cache key; provider rejection surfaces explicitly without a `1.0×` retry), decodes in memory via Web Audio `AudioContext`, caches up to 150 clips in IndexedDB (`pi-browser-translation-tts-cache`), and renders a compact bottom-right `pi-trans-speech-bar` (`Stop` / `Esc`).
   - **In-page custom shortcuts (`#shortcuts` tab)**: binds `shortcutTogglePage` (`Alt+KeyP`, works with **empty selection** to toggle whole-page translation / 0ms restore), `shortcutTranslateSelection` (`Alt+KeyT`), and `shortcutSpeakSelection` (`Alt+KeyS`), matched via physical `KeyboardEvent.code`, ignoring repeat/IME composition/editable targets, with 3-way conflict prevention and platform-aware reserved browser/OS shortcut rejection.
2. `content-app.js` toggles page state:
   - **Per-site auto-translate**: after reading `DEFAULT_CONTENT_PREFS` (which includes `autoTranslateAllowlist` / `autoTranslateBlocklist`, the non-secret `ttsEnabled` flag, and remembered popup dimensions, but never API keys or TTS secrets), the content script normalizes the page hostname through `site-rules.js` and auto-invokes the normal `start()` path when the site matches the allowlist and not the blocklist (domain + subdomain matching; “Never” wins). The blocklist suppresses only automatic startup; manual context-menu/shortcut actions still work, and missing/invalid AI config still produces the existing explicit fatal error banner.
   - **Toolbar badge & cancellable progress bar**: the content script reports `PAGE_STATUS` (`busy` / `done` / `error` / `idle`) via `REPORT_PAGE_STATUS`; the background resolves `sender.tab.id` and updates per-tab action badges (`…` blue / `✓` green / `!` red / cleared) through the optional `BrowserAdapter.ui.setBadge` adapter method. While translating, a bottom-right `textContent`-only `.pi-trans-progress-bar` renders localized “正在翻译…” text, an indeterminate animated track, and a **Stop** button (no numeric progress and no right-click stop item). Stop cancels pending scans/queue entries, disconnects the stream port to abort upstream requests, leaves already translated nodes visible, clears the badge, and lets the next toggle resume the remaining segments. If translations already exist, pure CSS toggles visibility in `0ms` without re-requesting the model (including synced styles in open Shadow DOM roots).
   - Otherwise, `dom-extractor.js` collects translatable blocks (`p`, `li`, `h1`–`h6`, `blockquote`, `dd`, `dt`, `summary`, `figcaption`, `caption`, `legend`), short headings/table headers (`>= 2` chars with letters), ordinary tables (skipping file-tree/grid tables, filenames, and relative times), SPA leaf `div`/`article`/`section` blocks (`>= 12` chars), short inline `span` labels (`>= 4` chars), standalone content links (including non-navigation footer directory and legal links), visible-text buttons and button-styled actions (`button`/`[role="button"]`/button-like links, `>= 2` chars), Hacker News headlines, wrapped table cells, mixed containers with leading bare text, open Shadow DOM trees, visible `<header>` `<nav>` items (skipping hidden ancestors such as collapsed mobile menus), and **breadcrumbs + in-page TOC/outline/sidebar/documentation navigation** (conservative semantic/attribute + underscore-safe token detection, nested inner `<nav>` inheritance, no setting toggle; labels `>= 2` chars). Protected brand/product terms from `protected-terms.js` are skipped standalone and emitted as verbatim `<cN>` slots inside mixed text (also reinforced in prompts and bypassing the offline dictionary). It intentionally keeps `<footer>` `<nav>`, standalone unrecognized `<nav>`, pagination, menus, toolbars, tablists/tabs, icon-only buttons/controls, code/SVG, visually hidden nodes, and same-script paragraphs skipped to protect layout and save tokens. `MutationObserver` ignores extension-owned nodes, scans dirty subtrees incrementally (prioritized high), and re-translates `done` elements on in-place `characterData`/text changes via `data-pi-trans-src` signatures. Initial and large-tree scans are time-sliced (`<= 50 ms` / `100` items per slice) with idle yields, incremental shadow-root tree-walker discovery, and cheap prefiltering so computed-style/control-clone checks are deferred until an element is observed (`IntersectionObserver`) and evaluated once. Segments `> 3000` characters split losslessly at sentence boundaries (including CJK and Devanagari `।`).
3. `batch-queue.js` schedules viewport-visible nodes ahead of offscreen nodes using adaptive batch sizes (`5` items for the initial visible batch, `10` items / `3000` chars for subsequent batches, up to `3` concurrent in-flight batches per tab).
4. Each batch uses a **single WebExtension round-trip** over `runtime.connect` (`pi-trans-stream`) — the page path no longer sends a separate `CACHE_LOOKUP` preflight. The background runtime runs `translator-service.js`:
   - **Offline dictionary fast path**: when `targetLang` resolves to Simplified Chinese, `dictionaryEnabled` is not `false`, and config validation succeeds, strict standalone English single tokens are matched against the lazily loaded bundled `dict/en-zh-cn.json` asset (built from `extension/dictionary/en-zh-cn.tsv`, ~80k EN→zh-CN entries (validated minimum `>= 5,000`), case-insensitive, surrounding punctuation/whitespace trimmed, no runtime lemmatization with common plurals/inflected forms stored directly). Matches emit `ITEM`/translations immediately with **zero network requests, zero L1/L2 cache reads/writes, and zero token-usage records**; unmatched text falls back to cache/AI, and Study Mode remains AI-only. Tagged blocks with `<cN>`/`<vN/>` or multi-slot inline markup never match; single-wrapper links render via the existing `findWrap` path. Selection fast-translation popovers surface `meta.dictionaryHits > 0` as a localized “Offline dictionary” (`离线词典`) badge; Study Mode never shows the badge.
   - **L1 + L2 cache**: in-memory `LRUCache(2000)` backed by persistent IndexedDB (`5000` entries), strictly isolated by `(provider, model, baseUrl, targetLang, text)`; dictionary hits skip L2 and cache results resolve once per unique batch.
   - **In-flight deduplication**: identical segments requested across concurrent batches/tabs share a single upstream call.
   - **Concurrency limit**: `Semaphore(4)` bounds simultaneous upstream provider requests.
   - **Incremental JSONL rendering**: as the LLM emits translated lines, `pi-ai-client.js` parses items incrementally and streams `ITEM` events back to `renderer.js` for progressive rendering (cached and dictionary hits stream as immediate `ITEM` events).
5. Fatal configuration/auth/model/permission errors (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`, `PERMISSION_REQUIRED`) display a plain-text top-right banner and immediately trip the queue circuit breaker with **zero silent fallback**. `PERMISSION_REQUIRED` is emitted when a network action fails while `permissions.contains` reports that the manifest `host_permissions` origins are not granted (e.g., Firefox temporary add-ons or Safari website-access defaults). Background config normalization/validation is memoized per `configGeneration` (invalidated by relevant `storage.onChanged` events) and preserves TOCTOU guards.

### 3.2 Non-Destructive Translation-Only Rendering

`renderer.js` injects a scoped `<style>` sheet and appends `.pi-trans-node` nodes via pure DOM APIs (`textContent` / `createTextNode` + `cloneNode`, zero `innerHTML`) without moving or removing original DOM nodes (preserving React/Vue/SPA references):

- **Translation-only rendering**: stashes direct text nodes in a `WeakMap` and hides original sibling nodes via pure CSS while preserving native `em` margins, table padding, and CJK typography guardrails (`letter-spacing: normal` and readable `line-height` floor).
- **Inline rich formatting**: single inline wrappers (e.g., `<td><a>...</a></td>`) keep their original element intact, including token-less offline dictionary replacements inside nested single-wrapper chains; mixed inline segments serialize formatting tags (`<iN>`, `<cN>`, `<vN/>`) and reconstruct shallow/deep clones safely without duplicate `id` attributes while keeping `<code>` verbatim; protected-term synthetic `<cN>` text slots reconstruct via `createTextNode`. Style reads are performed before DOM mutations, and detached-host pruning is throttled to a bounded interval.
- **0ms restore**: toggling translation off restores 100% of original text nodes, elements, and links instantly in `0ms` (including open Shadow DOM roots).

### 3.3 Provider Catalog, Lowest Thinking & Live Model Discovery

- **Built-in catalog (`provider-catalog.js`)**: Dynamically pulls all browser-compatible API-key chat providers from `@earendil-works/pi-ai/providers/all` (currently 39 built-in providers / 1,400+ models), explicitly filtering out non-browser, OAuth-only, or non-chat providers via `UNSUPPORTED_BROWSER_PROVIDERS`, plus `custom-openai`, `custom-anthropic`, and `custom-google`.
- **Forced lowest thinking tier**: Built-in models clamp reasoning to `clampThinkingLevel(model, "off")` from `@earendil-works/pi-ai/models`. Custom/unlisted models expose an explicit protocol-aware disable-thinking selector (`auto`, DeepSeek, Z.AI, Qwen, OpenAI, OpenRouter, Anthropic, Google).
- **On-demand live discovery (`model-discovery.js`)**: Clicking **Fetch Models** queries the provider's `/models` endpoint (supporting OpenAI-compatible with versionless fallback, Together arrays, Anthropic Messages, and Google Gemini), caches normalized results per `(provider, baseUrl)` scope in `storage.local`, and surfaces newly discovered models at the top of the searchable picker.

### 3.4 Full-Stack 8-Language Localization

Eight locales (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi`) are kept in lockstep across:
- Settings page UI (`extension/core/locales/*.js`, `extension/core/i18n-options.js`)
- Shared locale constants & target-language matching (`extension/core/i18n-locales.js`)
- Runtime/content banners and selection/speech copy (`extension/core/i18n-runtime.js`)
- Dynamic browser context-menu / action tooltip (`extension/core/i18n-browser-ui.js`)
- Runtime & API error templates (`extension/core/i18n-errors.js`)
- AI/TTS/shortcut validation error formatter (`extension/core/i18n-validation-errors.js`)
- Study-card section labels (`extension/core/i18n-study.js`)
- Manifest localization (`extension/adapters/shared/_locales/*/messages.json`)

## 4. Build Isolation & Enforced Static Boundaries

[`scripts/build-extension.ts`](../scripts/build-extension.ts) compiles three strictly separated bundles from each target directory (`extension/adapters/{chrome,edge,firefox,safari}/`) into `dist/<target>/` — or all four targets with `--target all` / `bun run build:all` — copying shared `options.html`, `options.css`, `_locales/`, and `icons/` from `extension/adapters/shared/` and `assets/logo/`, and validating `extension/dictionary/en-zh-cn.tsv` (`>= 5,000` entries; ~80k currently) to emit the lazy `dict/en-zh-cn.json` asset (~1.9 MB). The dictionary toggle (`dictionaryEnabled`, default `true`) lives in Preferences with 8-language copy. The same bundle boundaries are enforced identically across all four targets:

| Artifact | Format | Bundle Boundary |
| --- | --- | --- |
| `content.js` | IIFE (minified) | `< 100 KB`; zero model SDK, zero `OPTIONS_MESSAGES`, `STUDY_SECTION_LABELS`, `ERROR_TEMPLATES`, `VALIDATION_ERROR_TEMPLATES`, `CHROME_UI_MESSAGES`, `TARGET_LANGUAGE_ENTRIES`, `CUSTOM_THINKING_MODES`, `PROVIDER_CATALOG`, background adapter APIs, `createWebExtensionPermissions`, `permissions.request`, `tabs`, `apiKey`, `ttsApiKey`, `ttsBaseUrl`, `speechSynthesis`, or `SpeechSynthesisUtterance` |
| `options.js` | ESM (minified) | `< 260 KB` via build-time `Bun.build` plugins slimming `provider-catalog-source.js` (via shared `catalog-packer.js`, preserving per-model `api`) and lazy-loading non-default UI locales from `dist/<target>/locales/*.js`; zero runtime inference SDK, zero `speechSynthesis` |
| `background.js` | ESM (minified) | `< 3 MB`; bundles browser-safe `@earendil-works/pi-ai` runtime; zero static/dynamic `node:` imports |
| `options.html` + `options.css` | Static assets | Copied from `extension/adapters/shared/` with zero inline CSS bloat |
| `_locales/*/messages.json` | Manifest locales | Copied from `extension/adapters/shared/_locales/` for all 8 locales |
| `icons/icon-{16,32,48,128}.png` | PNG assets | Copied byte-for-byte from `assets/logo/` SSOT |
| `dict/en-zh-cn.json` | Lazy runtime dictionary asset (~1.9 MB) | Generated deterministically from validated `extension/dictionary/en-zh-cn.tsv` (~80k lowercase ASCII keys including inflected forms, concise zh-CN glosses); identical across all four targets; fetched only in background for Simplified Chinese with dictionary on, never bundled into `content.js` |

### 4.1 Four-Target Manifest Matrix

| Target | Background | Manifest-specific settings | Packaging & notes |
| --- | --- | --- | --- |
| `chrome` | `service_worker: "background.js"`, `type: "module"` | `version_name` populated for SemVer prereleases only | `dist/chrome/`, `pi-browser-translation-chrome-v<version>.zip`; also works in Chromium browsers such as Brave, Arc, and Vivaldi |
| `edge` | `service_worker: "background.js"`, `type: "module"` | Same Chromium MV3 manifest as `chrome` (prerelease `version_name` supported) | `dist/edge/`, `pi-browser-translation-edge-v<version>.zip` |
| `firefox` | `scripts: ["background.js"]`, `type: "module"` (module background script/event page) | `browser_specific_settings.gecko`: `id: "pi-browser-translation@limin411.github.io"`, `strict_min_version: "140.0"`, `data_collection_permissions: { required: ["none"] }`; no `version_name` | `dist/firefox/`, `pi-browser-translation-firefox-v<version>.zip`; audited with AMO `addons-linter` in CI |
| `safari` | `service_worker: "background.js"`, `type: "module"` | No `version_name` and no `browser_specific_settings` | `dist/safari/`, `pi-browser-translation-safari-v<version>.zip`; macOS-only `scripts/build-safari-app.ts` (`bun run build:safari:app -- --build`) runs `safari-web-extension-converter --swift --macos-only` and unsigned `xcodebuild` with Bundle ID `io.github.limin411.pi-browser-translation`; generated `.xcodeproj` lives under `dist/safari-app/` and is never committed |

### 4.2 Optional Permissions Adapter Domain & Fatal Code

- `extension/adapters/shared/permissions-helper.js` builds `createWebExtensionPermissions(api, manifest, ...)` only when the runtime exposes `api.permissions`, returning `{ requiredOrigins, contains, request, onChanged }` (supporting both callback-based `chrome.*` and Promise-native `browser.*` flavors). The options adapter ships this domain so Settings can render the localized **Grant Website Access** banner (`permissions.contains` → `permissions.request` on click) when Firefox or Safari withholds manifest `host_permissions`; the background adapter uses `contains` to translate network failures caused by missing host access into the fatal `PERMISSION_REQUIRED` circuit-breaker code.
- `content.js` stays free of the permissions domain (no `createWebExtensionPermissions` / `permissions.request` in the content bundle).

### 4.3 Disposable Browser QA & CI

- `scripts/qa-docker.ts` (`bun run qa:firefox`, `bun run qa:edge`, plus `:vnc` variants) builds `docker/Dockerfile.{firefox,edge}`, tars the workspace, and runs headless E2E tests or an interactive VNC browser session via `docker/entrypoint.sh`. Remote Docker daemons can be targeted with a standard `DOCKER_HOST` (for example `DOCKER_HOST=ssh://<user>@<remote-host>`).
- CI (`verify-linux` on `ubuntu-latest`) runs Biome, catalog audit, `bun run build:all`, AMO `addons-linter` on `dist/firefox`, `bun test` (Headless Chrome CDP), Headless Edge CDP, and Headless Firefox geckodriver E2E; `verify-safari` on `macos-26-intel` runs `bun run build:safari` and `bun run build:safari:app -- --build`. Releases publish 4 target ZIPs plus 4 `.sha256` checksums.

All architectural invariants, bundle boundaries, XSS sink bans (`innerHTML`/`outerHTML`/`insertAdjacentHTML`), secret/path hygiene, and Markdown link integrity are enforced automatically by [`tests/build.test.ts`](../tests/build.test.ts), with shared adapter behavior covered by [`tests/webextension-adapter.test.ts`](../tests/webextension-adapter.test.ts).

## Related Documents

- [README](../README.md)
- [Privacy Policy](../PRIVACY.md)
- [Contributing Guide](../CONTRIBUTING.md)
- [Roadmap](ROADMAP.md)
- [Logo & Icon Specification](../assets/logo/README.md)
