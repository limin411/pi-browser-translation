# Privacy Policy

**Effective date:** 2026-12-27

**Pi Browser Translation** is an open-source, local-first browser extension. We do not operate any backend server, cloud relay, analytics service, or tracking infrastructure, and we never collect, sell, or share your personal data.

## 1. Data Stored Locally on Your Device

All extension state stays inside your browser profile:

- **Extension settings (`chrome.storage.local`)**: Selected AI provider, model ID, API key (when required by your chosen provider), optional custom Base URL, custom thinking disable mode, display mode (`bilingual` or `replace`), target language, and on-demand fetched `/models` metadata cache.
- **Translation cache (`IndexedDB` + in-memory LRU)**: Recently translated text segments keyed strictly by `provider`, `model`, `baseUrl`, `targetLang`, and source text to avoid duplicate API requests across tabs and Service Worker restarts (capped at 5,000 persistent entries).

None of this data is ever transmitted to the extension authors or any third-party analytics service.

## 2. Network Requests & Third-Party AI Providers

Network requests are initiated **only** when you explicitly trigger an action:

- **Translating a page** (via the right-click context menu): Extracts visible plain-text segments from the active page and sends them directly from the Chrome MV3 Service Worker to the AI provider endpoint you configured (for example OpenAI, Anthropic, Google Gemini, DeepSeek, MiniMax, OpenRouter, or a local Ollama / LM Studio server).
- **Testing connection** (clicking **Test Connection** in Settings): Sends a minimal single-phrase test translation to your configured provider endpoint.
- **Fetching models** (clicking **Fetch Models** in Settings): Queries your selected provider's `/models` endpoint on demand. There is zero background polling.

Your use of any third-party AI provider is governed by that provider's own privacy policy and terms of service. For fully offline/local translation, you may configure a local endpoint such as Ollama (`http://127.0.0.1:11434/v1`) or LM Studio.

## 3. Permissions Rationale

| Permission | Why It Is Needed |
| --- | --- |
| `storage` | Persist your AI configuration, translation preferences, and fetched model list locally in `chrome.storage.local`. |
| `activeTab` | Dispatch the context-menu translate toggle to the tab you actively invoked it on. |
| `contextMenus` | Register the single right-click **Translate / Original** toggle item. |
| `host_permissions` (`https://*/*`, `http://127.0.0.1/*`, `http://localhost/*`) | Allow the Service Worker to connect directly to whichever official, self-hosted HTTPS gateway, or local (`localhost` / `127.0.0.1`) LLM endpoint you configure without routing through a relay server. |
| `content_scripts` (`http://*/*`, `https://*/*`) | Attach the lightweight content script so toggling translation from the context menu works on standard web pages and renders bilingual/replace output non-destructively. It remains idle until you trigger translation. |

## 4. Security Safeguards

- API keys are never embedded in page DOM, content scripts, or URLs, and are automatically redacted from error banners and diagnostic messages.
- Translated text and errors are inserted exclusively via `textContent` (zero `innerHTML`).

## 5. Deleting Your Data

- **Clear translation cache**: Open **Settings → Preferences** and click **Clear Cache**.
- **Delete all local data**: Remove your API key in Settings or uninstall the extension from `chrome://extensions/`, which removes all `chrome.storage.local` and IndexedDB data managed by the extension.

## 6. Contact & Source Code

Pi Browser Translation is fully open source and auditable at [https://github.com/limin411/pi-browser-translation](https://github.com/limin411/pi-browser-translation). For privacy questions or security concerns, please refer to [SECURITY.md](SECURITY.md) or open an issue on GitHub.
