# Privacy Policy

**Effective date:** 2026-12-27

**Pi Browser Translation** is an open-source, local-first browser extension. We do not operate any backend server, cloud relay, analytics service, or tracking infrastructure, and we never collect, sell, or share your personal data.

## 1. Data Stored Locally on Your Device

All extension state stays inside your browser profile:

- **Extension settings (`chrome.storage.local`)**: Selected AI provider, model ID, API key (when required by your chosen provider), optional custom Base URL, custom thinking disable mode, target language, selection mode (`fast` or `study`), Read Aloud TTS settings (`ttsEnabled`, `ttsBaseUrl`, `ttsApiKey`, `ttsModel`, `ttsVoice`), custom in-page keyboard shortcuts (`shortcutTogglePage`, `shortcutTranslateSelection`, `shortcutSpeakSelection`), and on-demand fetched `/models` metadata cache.
- **Local 7-day token usage ledger (`chrome.storage.local`)**: Daily aggregated token counts (`input`, `output`, `cacheRead`, `cacheWrite`, `totalTokens`, and request counts) stored under `tokenUsageDaily` for the rolling last 7 days only. No translated text or page URLs are recorded in usage stats.
- **Translation cache (`IndexedDB` + in-memory LRU)**: Recently translated text segments keyed by SHA-256 hash of `(provider, model, baseUrl, targetLang, customThinkingMode, origin, text)` (and context hash for Study Mode) to prevent cross-site poisoning and avoid storing cleartext webpage text in IndexedDB keys or indexes (capped at 5,000 persistent entries).
- **TTS audio cache (`IndexedDB` + in-memory LRU)**: Recently synthesized Read Aloud audio clips stored in `pi-browser-translation-tts-cache` (keyed by SHA-256 hash, capped at 150 clips and 64 MB).

None of this data is ever transmitted to the extension authors or any third-party analytics service.

## 2. Network Requests & Third-Party Providers

Network requests are initiated **only** when you explicitly trigger an action:

- **Whole-page translation** (right-click **Translate / Original** or shortcut): Extracts visible plain-text segments from the active page and sends them directly from the Chrome MV3 Service Worker to the AI provider endpoint you configured.
- **Selection translation / Study Mode** (right-click **Translate Selection** or shortcut): Sends the highlighted text to your configured AI provider. When **Study Mode** is enabled for a word, phrase, or single-line sentence, the extension also captures the containing source sentence (`<selection_context>`, up to 320 characters) to disambiguate meaning in context.
- **Read Aloud (TTS)** (right-click **Read Aloud Selection** or shortcut, when enabled): Sends the selected text (up to 2,000 characters) directly to the OpenAI-compatible `/v1/audio/speech` endpoint you configured (which may be a separate cloud or local endpoint from your translation model).
- **Testing connection / voice** (clicking **Test Connection** or **Test Voice** in Settings): Sends a minimal single-phrase test request to your configured AI or TTS endpoint.
- **Fetching models** (clicking **Fetch Models** in Settings): Queries your selected provider's `/models` endpoint on demand. There is zero background polling.

Your use of any third-party AI or TTS provider is governed by that provider's own privacy policy and terms of service. For fully offline/local usage, you may configure loopback endpoints such as Ollama (`http://127.0.0.1:11434/v1`), LM Studio, or a local `/v1/audio/speech` server.

## 3. Permissions Rationale

| Permission | Why It Is Needed |
| --- | --- |
| `storage` | Persist your AI/TTS configuration, preferences, shortcuts, 7-day token usage counters, and fetched model list locally in `chrome.storage.local`. |
| `activeTab` | Dispatch context-menu translation or Read Aloud actions to the tab you actively invoked them on. |
| `contextMenus` | Register right-click entries: **Translate / Original** (page/link), **Translate Selection**, and **Read Aloud Selection** (selection, only when TTS is enabled). |
| `host_permissions` (`https://*/*`, `http://127.0.0.1/*`, `http://localhost/*`, `http://[::1]/*`) | Allow the Service Worker to connect directly to whichever official, self-hosted HTTPS gateway, or loopback (`localhost` / `127.0.0.1` / `[::1]`) LLM or `/v1/audio/speech` endpoint you configure without routing through a relay server. |
| `content_scripts` (`http://*/*`, `https://*/*`) | Attach the lightweight content script so custom in-page keyboard shortcuts can listen via `keydown` (ignoring editable inputs and IME composition), and so context-menu translation and Read Aloud can render non-destructive plain-text translation-only output and decode audio in memory via Web Audio. Translation styles are injected lazily only after activation. |

## 4. Security Safeguards

- API keys (`apiKey`, `ttsApiKey`) are never embedded in page DOM, content scripts, or URLs, and are automatically redacted from error banners and diagnostic messages (including URL-encoded values, query secrets, and common provider key prefixes).
- URLs with embedded credentials (`https://user:pass@host`) are rejected during validation.
- Options-only background endpoints (`TEST_CONNECTION`, `LIST_MODELS`, `TEST_TTS`, cache/usage inspection and clearing) reject messages originating from content-script tabs.
- Translated text and errors are inserted exclusively via `textContent` (zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`).

## 5. Deleting Your Data

- **Clear translation & TTS caches**: Open **Settings → Preferences** and click **Clear Cache** (clears both the translation cache and the TTS audio cache).
- **Clear usage statistics**: Open **Settings → Usage** and click **Clear Usage**.
- **Delete all local data**: Remove your API keys (`apiKey` / `ttsApiKey`) in Settings or uninstall the extension from `chrome://extensions/`, which removes all `chrome.storage.local` and IndexedDB data managed by the extension.

## 6. Contact & Source Code

Pi Browser Translation is fully open source and auditable at [https://github.com/limin411/pi-browser-translation](https://github.com/limin411/pi-browser-translation). For privacy questions or security concerns, please refer to [SECURITY.md](SECURITY.md) or open an issue on GitHub.
