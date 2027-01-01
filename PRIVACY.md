# Privacy Policy

**Effective date:** 2027-01-01

**Pi Browser Translation** is an open-source, local-first browser extension. We do not operate any backend server, cloud relay, analytics service, or tracking infrastructure, and we never collect, sell, or share your personal data.

## 1. Data Stored Locally on Your Device

All extension state stays inside your browser profile:

- **Extension settings (`storage.local`)**: Selected AI provider, model ID, API key (when required by your chosen provider), optional custom Base URL, custom thinking disable mode, target language, selection mode (`fast` or `study`), remembered selection popover and side-chat dimensions (`selectionPopupWidth`, `selectionPopupHeight`, `selectionChatWidth`), offline dictionary preference (`dictionaryEnabled`, default on), per-site auto-translate allow/block domain lists (`autoTranslateAllowlist`, `autoTranslateBlocklist`), Read Aloud TTS settings (`ttsEnabled`, `ttsBaseUrl`, `ttsApiKey`, `ttsModel`, `ttsVoice`, `ttsSpeed`), custom in-page keyboard shortcuts (`shortcutTogglePage`, `shortcutTranslateSelection`, `shortcutSpeakSelection`), and on-demand fetched `/models` metadata cache. Stored via WebExtension `storage.local` across Chrome, Edge, Firefox, and Safari.
- **Bundled offline dictionary asset**: A static read-only English → Simplified Chinese lexicon (`dict/en-zh-cn.json`, generated at build time from the reviewed repository source and shipped inside each extension package). It contains no user data, is loaded locally from the extension package only when translating into Simplified Chinese with `dictionaryEnabled` on, and dictionary hits are never written to translation caches or the token usage ledger.
- **Local 7-day token usage ledger (`storage.local`)**: Daily aggregated token counts (`input`, `output`, `cacheRead`, `cacheWrite`, `totalTokens`, and request counts) stored under `tokenUsageDaily` for the rolling last 7 days only. No translated text or page URLs are recorded in usage stats.
- **Translation cache (`IndexedDB` + in-memory LRU)**: Recently translated text segments keyed by SHA-256 hash of `(provider, model, baseUrl, targetLang, customThinkingMode, origin, text)` (and context hash for Study Mode) to prevent cross-site poisoning and avoid storing cleartext webpage text in IndexedDB keys or indexes (capped at 5,000 persistent entries).
- **TTS audio cache (`IndexedDB` + in-memory LRU)**: Recently synthesized Read Aloud audio clips stored in `pi-browser-translation-tts-cache` (keyed by SHA-256 hash, capped at 150 clips and 64 MB).

Pi Browser Translation is a bring-your-own-key (BYOK), client-only extension with zero developer-operated collection: Firefox's manifest declares `browser_specific_settings.gecko.data_collection_permissions: { required: ["none"] }`, reflecting that no data is collected or transmitted to the extension authors or any third-party analytics service.

## 2. Network Requests & Third-Party Providers

Network requests are initiated only by actions you take or configure:

- **Whole-page translation** (right-click **Translate / Original**, shortcut, or automatically when you open a site you explicitly added to **Settings → Preferences → Always auto-translate**): Extracts visible plain-text segments from the active page and sends them directly from the extension background context (MV3 Service Worker on Chrome, Edge, and Safari; module background script/event page on Firefox) to the AI provider endpoint you configured. When translating into Simplified Chinese with `dictionaryEnabled` on, standalone single English words found in the bundled local lexicon are replaced directly on-device first with **no network request, no translation-cache read/write, and no token usage**; only unmatched segments are sent to your configured AI provider. Sites in the **Never auto-translate** list are excluded from automatic startup.
- **Selection translation / Study Mode** (right-click **Translate Selection** or shortcut): Sends the highlighted text to your configured AI provider, except that Fast Translate can resolve a standalone English word from the bundled local dictionary for Simplified Chinese without a network request. Study Mode is always AI-powered. When **Study Mode** is enabled for a word, phrase, or single-line sentence, the extension also captures the containing source sentence (`<selection_context>`, up to 320 characters) to disambiguate meaning in context.
- **Study Mode follow-up web search** (when the configured model chooses to call the `web_search` tool during a follow-up): sends only the model-generated search query (which may include the selected term or question) directly from the extension background context to a keyless public search provider—Tavily anonymous access mode, TinyFish keyless MCP, Firecrawl keyless cloud, or DuckDuckGo HTML fallback—and returns bounded title/URL/snippet results to the model. No search API key or account is configured or stored. Search results are treated as untrusted context and no follow-up questions or search queries are persisted. Source cards render only validated `http`/`https` links and open them in a new tab with `noopener noreferrer`; clicking a source follows that site's own privacy policy.
- **Read Aloud (TTS)** (right-click **Read Aloud Selection** or shortcut, when enabled): Sends the selected text (up to 2,000 characters) and the configured speaking-speed parameter (when not `1.0×`) directly to the OpenAI-compatible `/v1/audio/speech` endpoint you configured (which may be a separate cloud or local endpoint from your translation model).
- **Testing connection / voice** (clicking **Test Connection** or **Test Voice** in Settings): Sends a minimal single-phrase test request to your configured AI or TTS endpoint.
- **Fetching models** (clicking **Fetch Models** in Settings): Queries your selected provider's `/models` endpoint on demand. There is zero background polling.

Your use of any third-party AI or TTS provider is governed by that provider's own privacy policy and terms of service. For fully offline/local usage, you may configure loopback endpoints such as Ollama (`http://127.0.0.1:11434/v1`), LM Studio, or a local `/v1/audio/speech` server.

## 3. Permissions Rationale

| Permission | Why It Is Needed |
| --- | --- |
| `storage` | Persist your AI/TTS configuration, preferences, shortcuts, 7-day token usage counters, and fetched model list locally in WebExtension `storage.local` across Chrome, Edge, Firefox, and Safari. |
| `activeTab` | Dispatch context-menu translation or Read Aloud actions to the tab you actively invoked them on. |
| `contextMenus` | Register right-click entries: **Translate / Original** (page/link), **Translate Selection**, and **Read Aloud Selection** (selection, only when TTS is enabled). |
| `host_permissions` (`https://*/*`, `http://127.0.0.1/*`, `http://localhost/*`, `http://[::1]/*`) | Allow the extension background context (Service Worker on Chrome/Edge/Safari, event page on Firefox) to connect directly to whichever official, self-hosted HTTPS gateway, or loopback (`localhost` / `127.0.0.1` / `[::1]`) LLM or `/v1/audio/speech` endpoint you configure without routing through a relay server. In Firefox and Safari, host access may need explicit approval: Settings checks `permissions.contains` for the manifest origins and offers a one-click **Grant Website Access** button backed by `permissions.request`. |
| `content_scripts` (`http://*/*`, `https://*/*`) | Attach the lightweight content script so custom in-page keyboard shortcuts can listen via `keydown` (ignoring editable inputs and IME composition), per-site auto-translate can start on allowlisted sites, and context-menu translation and Read Aloud can render non-destructive plain-text translation-only output and decode audio in memory via Web Audio. Translation styles (including the bottom-right cancel progress bar) are injected lazily only after activation; the toolbar badge shows local-only status symbols (`…`, `✓`, `!`) with no extra data collection. |

**Optional host-permission fallback (Firefox & Safari):** On browsers that expose the WebExtension `permissions` API, Settings checks `permissions.contains(...)` for the manifest `host_permissions` origins and, when browser policy or temporary loading withholds them, displays a one-click **Grant Website Access** banner that calls `permissions.request(...)` from the user gesture. Network actions that fail while host permissions are missing report the localized `PERMISSION_REQUIRED` error instead of silently failing.

## 4. Security Safeguards

- API keys (`apiKey`, `ttsApiKey`) are never embedded in page DOM, content scripts, or URLs, and are automatically redacted from error banners and diagnostic messages (including URL-encoded values, query secrets, and common provider key prefixes).
- URLs with embedded credentials (`https://user:pass@host`) are rejected during validation.
- Options-only background endpoints (`TEST_CONNECTION`, `LIST_MODELS`, `TEST_TTS`, cache/usage inspection and clearing) reject messages originating from content-script tabs.
- Translated text, web search snippets, and errors are inserted exclusively via `textContent` (zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`); search-result tags are escaped before being returned as untrusted model context.

## 5. Deleting Your Data

- **Clear translation & TTS caches**: Open **Settings → Preferences** and click **Clear Cache** (clears both the translation cache and the TTS audio cache).
- **Clear usage statistics**: Open **Settings → Usage** and click **Clear Usage**.
- **Delete all local data**: Remove your API keys (`apiKey` / `ttsApiKey`) in Settings or uninstall the extension from your browser's extension management page (e.g., `chrome://extensions/`, `edge://extensions/`, `about:addons`, or Safari Settings → Extensions), which removes all `storage.local` and IndexedDB data managed by the extension.

## 6. Contact & Source Code

Pi Browser Translation is fully open source and auditable at [https://github.com/limin411/pi-browser-translation](https://github.com/limin411/pi-browser-translation). For privacy questions or security concerns, please refer to [SECURITY.md](SECURITY.md) or open an issue on GitHub.
