# Architecture

**Pi Browser Translation** is a pure browser extension (Chrome MV3 initial target) with **zero local daemon, bridge, or third-party cloud relay**. All translation orchestration runs directly inside the extension Service Worker using the browser-compatible subpackages of `@earendil-works/pi-ai`.

## 1. High-Level Topology

```mermaid
flowchart LR
  Page["Web Page DOM<br/>(content.js · IIFE)"]
  BG["MV3 Service Worker<br/>(background.js · ESM)"]
  Options["Settings Page<br/>(options.html + options.css + options.js)"]
  Storage["chrome.storage.local<br/>+ IndexedDB L2 Cache"]
  Provider["User-Configured AI Provider<br/>(OpenAI / Anthropic / Gemini / 39 Built-in / Ollama)"]

  Page <-->|"CACHE_LOOKUP + runtime.connect JSONL Stream"| BG
  Options <-->|"Config, TEST_CONNECTION, LIST_MODELS, Cache Stats"| BG
  Options <-->|"Settings & Fetched Models"| Storage
  BG <-->|"Settings & Persistent LRU Cache"| Storage
  BG -->|"Direct HTTPS / localhost via @earendil-works/pi-ai"| Provider
```

## 2. Repository & Module Layout

```text
extension/
├── core/                         # Browser-agnostic business logic (ZERO chrome.*/browser.* globals)
│   ├── adapter.js                # BrowserAdapter & ContentBrowserAdapter contract assertions
│   ├── protocol-constants.js     # Content-safe message/event constants & preference normalizer
│   ├── protocol.js               # Full MESSAGE_TYPES, config validation, JSON/JSONL parsing, redaction
│   ├── dom-extractor.js          # Visibility/noise filtering, SPA leaf/table/mixed extraction, chunking, text signatures
│   ├── batch-queue.js            # Viewport-prioritized batching, generation tokens, circuit breaker
│   ├── renderer.js               # Non-destructive translation-only rendering, inline formatting preservation, Shadow DOM styles & error banner
│   ├── selection-popover.js      # Lightweight plain-text selection translation popover (Listen/Copy/Close/Esc)
│   ├── audio-player.js           # Shared CSP-safe Web Audio (AudioContext) base64 player
│   ├── content-app.js            # Page-side lifecycle, incremental observers, Shadow DOM & selection handling
│   ├── provider-catalog-source.js # Unslimmed @earendil-works/pi-ai catalog snapshot loader (build-time plugin source)
│   ├── provider-catalog.js       # Catalog facade layered over provider-catalog-source.js + 3 custom endpoints
│   ├── pi-ai-client.js           # Direct @earendil-works/pi-ai multi-protocol execution, thinking clamp & usage
│   ├── tts-client.js             # Standard OpenAI /v1/audio/speech client with L1/L2 IndexedDB audio cache
│   ├── usage-tracker.js          # Serialized 7-day local token usage accumulator in chrome.storage.local
│   ├── model-discovery.js        # On-demand multi-protocol /models fetcher
│   ├── persistent-cache.js       # IndexedDB L2 persistent LRU cache (5,000 entries)
│   ├── translator-service.js     # L1 memory LRU(2000) + L2 IndexedDB, in-flight dedup, Semaphore(4), onUsage hook
│   ├── background-app.js         # Mutually exclusive context menus, cached config, message/port routing
│   ├── custom-select.js          # Accessible searchable dropdown picker component
│   ├── options-app.js            # Settings page orchestrator
│   ├── options/                  # Modular settings helpers, option builders, views, and async actions
│   ├── i18n-runtime.js           # Lightweight runtime/content localization & locale matching (8 locales)
│   ├── i18n-browser-ui.js        # Chrome context-menu & action tooltip localization (8 locales)
│   ├── i18n-errors.js            # Localized validation & API error templates (8 locales)
│   ├── i18n-study.js             # Localized study-card section labels (background/options only, 8 locales)
│   ├── i18n.js                   # Aggregated options + runtime i18n facade
│   └── locales/*.js              # Modular settings UI dictionaries (en, zh-cn, zh-tw, ja, ko, fr, ru, hi)
└── adapters/
    └── chrome/                   # Thin Chrome MV3 platform adapter
        ├── manifest.json         # MV3 manifest (version injected from root package.json at build time)
        ├── adapter.js            # Full chrome.* -> BrowserAdapter implementation (background/options)
        ├── content-adapter.js    # Lean chrome.* -> ContentBrowserAdapter (storage + messaging only)
        ├── background.js         # Service Worker entry (4-line bootstrap)
        ├── content.js            # Content script entry (4-line bootstrap)
        ├── options.html          # Centered single-column settings markup
        ├── options.css           # Settings stylesheet
        ├── options.js            # Options page entry (4-line bootstrap)
        └── _locales/*/messages.json

scripts/
├── build-extension.ts            # Bun.build bundler, SemVer manifest injector, icon copier, --zip packager
└── check-models.ts               # Local & CI catalog parity + npm release audit CLI

assets/
├── logo/                         # Brand vector masters and rasterized extension icons (SSOT)
└── screenshots/                  # Documentation screenshots
```

## 3. Core Runtime Pipelines

### 3.1 Page Translation & Progressive Streaming

1. Right-click menus stay mutually exclusive with zero submenus: blank/link areas show **Translate / Original** (`contexts: ["page", "link"]`), while selected text shows **Translate Selection** (`contexts: ["selection"]`), opening a lightweight plain-text popover positioned near the selection independently of the whole-page toggle (with optional cross-platform **OpenAI `/v1/audio/speech`** Read Aloud playback decoded in memory via `AudioContext` for selections `<= 400` chars, zero OS/browser `speechSynthesis`, and a dedicated 150-clip IndexedDB audio cache). Under **Preferences → Selection Mode**, **Fast Translate** (default) uses `TRANSLATE_BATCH`, while **Study Mode** routes words, phrases, and single-line sentences (`isStudySelectionCandidate`, `<= 280` chars / `<= 120` no-space CJK) to `TRANSLATE_SELECTION_STUDY` with the containing source sentence captured silently for contextual disambiguation (context-hashed cache key isolation): `classifyStudyKind` picks between vocabulary notes (phonetic/POS+optional lemma/word-part/usage/collocation/example/related) and concise sentence analysis (structure/key terms/usage, without echoing the source sentence in the header), localized via `i18n-study.js` while staying minimal for simple words or sentences. Multi-line or longer passages always fall back to the chunked fast path.
2. `content-app.js` toggles page state:
   - If translations already exist, pure CSS toggles visibility in `0ms` without re-requesting the model (including synced styles in open Shadow DOM roots).
   - Otherwise, `dom-extractor.js` collects translatable blocks (`p`, `li`, `h1`–`h6`, `blockquote`, `dd`, `dt`, `summary`, `figcaption`, `caption`, `legend`), short headings/table headers (`>= 2` chars with letters), ordinary tables (skipping file-tree/grid tables, filenames, and relative times), SPA leaf `div`/`span`/`article`/`section` blocks (`>= 12` chars), Hacker News headlines, mixed containers with leading bare text, and open Shadow DOM trees. `MutationObserver` ignores extension-owned nodes, scans dirty subtrees incrementally, and re-translates `done` elements on in-place `characterData`/text changes via `data-pi-trans-src` signatures. Segments `> 3000` characters split losslessly at sentence boundaries (including CJK and Devanagari `।`).
3. `batch-queue.js` schedules viewport-visible nodes ahead of offscreen nodes using adaptive batch sizes (`5` items for the initial visible batch, `10` items / `3000` chars for subsequent batches, up to `3` concurrent in-flight batches per tab).
4. Before streaming a batch, `content-app.js` runs a fast `CACHE_LOOKUP` against the Service Worker so cached paragraphs render immediately.
5. Uncached segments stream over a `chrome.runtime.connect` port (`pi-trans-stream`). The Service Worker runs `translator-service.js`:
   - **L1 + L2 cache**: in-memory `LRUCache(2000)` backed by persistent IndexedDB (`5000` entries), strictly isolated by `(provider, model, baseUrl, targetLang, text)`.
   - **In-flight deduplication**: identical segments requested across concurrent batches/tabs share a single upstream call.
   - **Concurrency limit**: `Semaphore(4)` bounds simultaneous upstream provider requests.
   - **Incremental JSONL rendering**: as the LLM emits translated lines, `pi-ai-client.js` parses items incrementally and streams `ITEM` events back to `renderer.js` for progressive rendering.
6. Fatal configuration/auth/model errors (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`) display a plain-text top-right banner and immediately trip the queue circuit breaker with **zero silent fallback**.

### 3.2 Non-Destructive Translation-Only Rendering

`renderer.js` injects a scoped `<style>` sheet and appends `.pi-trans-node` nodes via pure DOM APIs (`textContent` / `createTextNode` + `cloneNode`, zero `innerHTML`) without moving or removing original DOM nodes (preserving React/Vue/SPA references):

- **Translation-only rendering**: stashes direct text nodes in a `WeakMap` and hides original sibling nodes via pure CSS while preserving native `em` margins, table padding, and CJK typography guardrails (`letter-spacing: normal` and readable `line-height` floor).
- **Inline rich formatting**: single inline wrappers (e.g., `<td><a>...</a></td>`) keep their original element intact; mixed inline segments serialize formatting tags (`<iN>`, `<cN>`, `<vN/>`) and reconstruct shallow/deep clones safely without duplicate `id` attributes while keeping `<code>` verbatim.
- **0ms restore**: toggling translation off restores 100% of original text nodes, elements, and links instantly in `0ms` (including open Shadow DOM roots).

### 3.3 Provider Catalog, Lowest Thinking & Live Model Discovery

- **Built-in catalog (`provider-catalog.js`)**: Dynamically pulls all browser-compatible API-key chat providers from `@earendil-works/pi-ai/providers/all` (currently 39 built-in providers / 1,400+ models), explicitly filtering out non-browser, OAuth-only, or non-chat providers via `UNSUPPORTED_BROWSER_PROVIDERS`, plus `custom-openai`, `custom-anthropic`, and `custom-google`.
- **Forced lowest thinking tier**: Built-in models clamp reasoning to `clampThinkingLevel(model, "off")` from `@earendil-works/pi-ai/models`. Custom/unlisted models expose an explicit protocol-aware disable-thinking selector (`auto`, DeepSeek, Z.AI, Qwen, OpenAI, OpenRouter, Anthropic, Google).
- **On-demand live discovery (`model-discovery.js`)**: Clicking **Fetch Models** queries the provider's `/models` endpoint (supporting OpenAI-compatible with versionless fallback, Together arrays, Anthropic Messages, and Google Gemini), caches normalized results per `(provider, baseUrl)` scope in `chrome.storage.local`, and surfaces newly discovered models at the top of the searchable picker.

### 3.4 Full-Stack 8-Language Localization

Eight locales (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi`) are kept in lockstep across:
- Settings page UI (`extension/core/locales/*.js`)
- Runtime/content banners and locale matching (`extension/core/i18n-runtime.js`)
- Dynamic Chrome context-menu / action tooltip (`extension/core/i18n-browser-ui.js`)
- Validation & API error templates (`extension/core/i18n-errors.js`)
- Chrome manifest localization (`extension/adapters/chrome/_locales/*/messages.json`)

## 4. Build Isolation & Enforced Static Boundaries

[`scripts/build-extension.ts`](../scripts/build-extension.ts) compiles three strictly separated bundles from `extension/adapters/chrome/` into `dist/chrome/`:

| Artifact | Format | Bundle Boundary |
| --- | --- | --- |
| `content.js` | IIFE (unminified) | `< 100 KB`; zero model SDK, zero `OPTIONS_MESSAGES`, `ERROR_TEMPLATES`, `CHROME_UI_MESSAGES`, `TARGET_LANGUAGE_ENTRIES`, `CUSTOM_THINKING_MODES`, background adapter APIs, or `apiKey` |
| `options.js` | ESM (minified) | `< 350 KB` via build-time `Bun.build` plugin slimming `provider-catalog-source.js` (excludes unsupported providers, pricing, and image/classifier catalogs); zero runtime inference SDK |
| `background.js` | ESM (minified) | Bundles browser-safe `@earendil-works/pi-ai` runtime; zero static `node:` imports |
| `options.html` + `options.css` | Static assets | Copied directly with zero inline CSS bloat |
| `icons/icon-{16,32,48,128}.png` | PNG assets | Copied byte-for-byte from `assets/logo/` SSOT |

All architectural invariants, bundle boundaries, XSS sink bans (`innerHTML`/`outerHTML`/`insertAdjacentHTML`), secret/path hygiene, and Markdown link integrity are enforced automatically by [`tests/build.test.ts`](../tests/build.test.ts).

## Related Documents

- [README](../README.md)
- [Privacy Policy](../PRIVACY.md)
- [Contributing Guide](../CONTRIBUTING.md)
- [Roadmap](ROADMAP.md)
- [Logo & Icon Specification](../assets/logo/README.md)
