export const EN_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — Settings",
  statusLoading: "Loading…",
  statusReady: (provider, model) => `Ready · ${provider}/${model}`,
  statusReadyTitle: (provider, model) => `Active model: ${provider}/${model}`,
  statusUnconfigured: "Model not configured",
  statusUnconfiguredTitle: "Click to configure an AI model",

  hostPermissionsTitle: "Website Access Permission Required",
  hostPermissionsDesc:
    "This browser has not granted access to websites yet. Grant permission to translate pages and use selection tools on web pages.",
  hostPermissionsDescSafari:
    "Safari requires website access to be allowed in extension settings before pages can be translated or selection tools can be used.",
  hostPermissionsGrantBtn: "Grant Website Access",
  hostPermissionsDenied:
    "Website access permission was not granted. Please try again or enable it manually in your browser's extension settings.",

  navAriaLabel: "Settings sections",
  navAi: "Model",
  navPreferences: "Preferences",
  navTts: "Read Aloud",
  navShortcuts: "Shortcuts",
  navUsage: "Usage",
  navGuide: "Guide & Privacy",

  aiCardTitle: "AI Model Connection",
  aiCardDesc:
    "Choose a provider and model. Your API key stays in local browser storage.",
  dirtyBadge: "Unsaved changes",
  providerLabel: "Provider",
  modelLabel: "Model",
  refreshModelsBtn: "Fetch Models",
  refreshModelsLoading: "Fetching…",
  refreshModelsAriaLabel:
    "Fetch latest available models from the selected provider endpoint",
  modelFetchBusyError: "Already fetching model list",
  modelFetchBlocked: (err) => `Cannot fetch: ${err}`,
  modelFetchLoading: "Fetching latest model list from provider…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `Fetched ${total} live models (${newCount} new unlisted models highlighted on top)`
      : `Fetched ${total} live models (in sync with built-in catalog)`,
  modelFetchSuccessCustom: (total) =>
    `Fetched ${total} available models from custom endpoint`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `Showing ${total} cached live models (${newCount} new · ${timeLabel})`
      : `Showing ${total} cached live models (${timeLabel})`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `Showing ${total} cached live models (${timeLabel})`,
  modelFetchFailed: (code, msg) => `Fetch failed (${code}): ${msg}`,
  modelGroupLiveNew: "Live Discovered · New",
  modelGroupLiveAll: "Live Discovered Models",
  modelGroupBuiltin: "Built-in Catalog",
  modelTagLiveNew: "New",
  modelTagLive: "Live",
  timeJustNow: "just now",
  timeMinutesAgo: (mins) => `${mins}m ago`,
  timeHoursAgo: (hours) => `${hours}h ago`,
  timeDaysAgo: (days) => `${days}d ago`,
  customModelPlaceholder:
    "Enter model ID, e.g. qwen2.5:14b or claude-sonnet-4-5",
  apiKeyOptionalTag: "Optional",
  apiKeyShowLabel: "Show API Key",
  apiKeyHideLabel: "Hide API Key",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom:
    "Optional; fill in only if the server requires authentication",
  apiKeyHintBuiltin:
    "Stored locally in your browser only; the extension connects directly to the selected provider.",
  apiKeyHintCustom:
    "Leave blank for local Ollama / LM Studio; fill in if your self-hosted gateway requires auth.",

  baseUrlToggleLabel: "Custom Proxy / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "Leave empty to use the official default URL",
  baseUrlPlaceholderWithDefault: (url) => `Leave empty for default: ${url}`,
  baseUrlPlaceholderCustom:
    "e.g. http://127.0.0.1:11434/v1 or https://api.example.com/v1",
  baseUrlMetaCustom: "Custom",
  baseUrlMetaDefault: (host) => `Default ${host}`,
  baseUrlHintCustom:
    "Required. Supports local Ollama / LM Studio or self-hosted compatible gateways.",
  baseUrlHintRequiredBuiltin:
    "Required. Enter the dedicated endpoint Base URL provisioned for this provider.",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "e.g. https://<resource>.openai.azure.com or https://<resource>.ai.azure.com",
      hint: "Required. Enter your Azure OpenAI / Foundry resource URL (/openai/v1 is normalized automatically).",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "Required. Replace <ACCOUNT_ID> with your Cloudflare Account ID.",
    }),
    "google-vertex": Object.freeze({
      placeholder: "Leave empty to use Vertex AI Express default endpoint",
      hint: "Leave empty when using a Vertex AI Express API key, or enter a custom proxy / regional endpoint.",
    }),
  }),
  baseUrlHintWithDefault: (url) =>
    `Leave empty to connect directly to the official default URL: ${url}`,
  baseUrlHintFallback:
    "Leave empty to use the provider's default endpoint URL.",

  testConnectionBtn: "Test Connection",
  resetConfigBtn: "Discard Changes",
  saveConfigBtn: "Save Settings",

  thinkingEmpty:
    "Automatically clamps to the lowest thinking level (off or low) for low latency once a model is selected.",
  thinkingCustom: (modelId) =>
    `Custom model ${modelId}: extra thinking is disabled by default (no heavy reasoning).`,
  thinkingCustomDisabled: (modelId, label) =>
    `Custom model ${modelId}: explicitly sends disable-thinking parameter (${label}).`,
  thinkingOff:
    "Lowest thinking level: off (extra thinking disabled for lowest latency and cost)",
  thinkingClamped: (level) =>
    `Lowest thinking level: ${level} (reasoning model clamped to its lowest level)`,

  customThinkingLabel: "Thinking Disable Mode",
  customThinkingHelp:
    "If a custom endpoint serves a hybrid reasoning model that thinks by default, explicitly select its disable protocol to reduce latency.",
  customThinkingPickerAriaLabel: "Select thinking compatibility mode",
  customThinkingPickerPlaceholder: "Auto (send no extra field)",
  customThinkingPickerSearchPlaceholder:
    "Search protocol (e.g. DeepSeek, Qwen, OpenAI)…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "Auto (default, omitted)",
      sublabel: "Standard request; best for non-reasoning models",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / Generic thinking: disabled",
      sublabel: 'Sends thinking: { type: "disabled" }',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: 'Sends thinking: { type: "disabled" } (Z.AI / GLM format)',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "Sends enable_thinking: false",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "Sends chat_template_kwargs.enable_thinking: false",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: 'Sends reasoning_effort: "none"',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: 'Sends reasoning: { effort: "none" }',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "Disables thinking via Anthropic Messages API",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "Disables thinking budget via Gemini API",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "Popular CN Providers",
      shortTag: "CN",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "Global Providers",
      shortTag: "Global",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "Custom Compatible Protocols",
      shortTag: "Custom",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
    "ant-ling": "Ant Ling",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI-Compatible Endpoint",
      sublabel: "Ollama / LM Studio / OneAPI / Self-hosted gateway",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway self-hosted proxy custom",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages-Compatible",
      sublabel:
        "Third-party or proxy endpoint compatible with Anthropic Messages",
      protocolTag: "Anthropic",
      searchExtra: "claude anthropic messages compatible proxy custom",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini-Compatible",
      sublabel: "Custom endpoint compatible with Gemini Generative Language",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible proxy custom",
    }),
  }),
  providerModelCount: (count) => `${count} ${count === 1 ? "model" : "models"}`,
  modelTagNoThinking: "No thinking",
  modelTagMinThinking: (level) => `Min ${level}`,

  providerPickerAriaLabel: "Select provider",
  providerPickerPlaceholder: "Select a provider…",
  providerPickerSearchPlaceholder:
    "Search providers (e.g. DeepSeek, OpenAI, Ollama)…",
  providerPickerEmptyText: "No matching providers",

  modelPickerAriaLabel: "Select model",
  modelPickerPlaceholder: "Select a model…",
  modelPickerSearchPlaceholder: "Search model ID or name, or type a custom ID…",
  modelPickerEmptyText: "No matching models",
  modelPickerClearLabel: "Clear search",
  modelPickerCustomCreate: (id) => `Use custom model “${id}”`,
  modelPickerFooterAction: "Enter custom model ID…",
  modelPickerCustomDisplayLabel: "Custom model ID",
  modelPickerCustomDisplayTag: "Custom",

  destroyedError: "Destroyed",
  testBusyError: "Connection test already in progress",
  configNotSaved: (err) => `Not saved: ${err}`,
  configSaved: (provider, model) => `Saved: ${provider}/${model}`,
  testNotStarted: (err) => `Test not started: ${err}`,
  testLoading: "Testing connection…",
  testFailed: (code, msg) => `Connection failed (${code}): ${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `Connected · ${latencyMs}ms · Thinking ${thinkingLevel} · Sample: “${sample}”`,

  prefsCardTitle: "Translation Preferences",
  prefsCardDesc:
    "Choose the default target language, selection mode, and manage the local cache. Saving syncs the UI and context menu language.",
  targetLangLabel: "Target Language",
  targetLangAside: "Auto-skips same-language paragraphs",
  targetLangPickerAriaLabel: "Select target language",
  targetLangPickerPlaceholder: "Select target language…",
  targetLangHelp:
    "Supports Simplified Chinese, Traditional Chinese, English, Japanese, Korean, French, Russian, and Hindi. Saving updates the interface, context menu, and error language, and applies to newly scanned paragraphs.",
  selectionModeLabel: "Selection Mode",
  selectionModeAside: "Applies only to selection popup",
  selectionModeAriaLabel: "Selection translation mode",
  selectionModeFastTitle: "Fast Translate",
  selectionModeFastDesc:
    "Shows only the translation for the fastest response and lowest token usage.",
  selectionModeStudyTitle: "Study Mode",
  selectionModeStudyDesc:
    "Adds phonetic, word-part, usage, example, or sentence structure and key-term notes only when helpful; simple words and sentences stay minimal.",
  dictionaryEnabledLabel: "Prefer offline dictionary replacements",
  dictionaryEnabledDesc:
    "When translating into Simplified Chinese, replace standalone English words with the built-in offline dictionary first—no network request, cache read/write, or token usage. Unmatched text still uses the configured AI model; Study Mode stays AI-powered.",
  siteRulesTitle: "Per-Site Auto-Translate",
  siteRulesDesc:
    "Automatically translate pages when you open a site in the “Always” list, and never auto-translate sites in the “Never” list. Matching uses the domain and its subdomains (for example docker.com matches docs.docker.com). Changes save immediately and apply on the next page load; “Never” wins over “Always”. Manual right-click and shortcut actions are unaffected.",
  siteRulesAutoSaveHint:
    "List changes save immediately; no need to click Save Preferences.",
  siteRulePlaceholder: "e.g. docs.example.com or example.com",
  siteRuleAddBtn: "Add",
  siteAllowLabel: "Always auto-translate",
  siteAllowEmpty: "No always-auto-translate sites yet.",
  siteAllowListAria: "Always auto-translate sites",
  siteBlockLabel: "Never auto-translate",
  siteBlockEmpty: "No never-auto-translate sites yet.",
  siteBlockListAria: "Never auto-translate sites",
  siteRuleRemove: "Remove",
  siteRuleRemoveAria: (domain) => `Remove ${domain}`,
  siteRuleInvalid: "Enter a valid website domain (for example example.com).",
  siteRuleExists: "This site is already in one of the lists.",
  siteRuleAdded: (domain, listLabel) => `Added ${domain} to ${listLabel}`,
  siteRuleRemoved: (domain) => `Removed ${domain}`,
  ttsCardTitle: "Read Aloud (TTS)",
  ttsCardDesc:
    "Standalone “Read Aloud Selection” context menu action compatible with any OpenAI /v1/audio/speech endpoint.",
  ttsEnableLabel: "Enable right-click Read Aloud",
  ttsEnableDesc:
    "Adds “Read Aloud Selection” to the text-selection context menu using any OpenAI /v1/audio/speech cloud or local server (never OS or browser voices).",
  ttsFillFromAiBtn: "Fill from current model",
  ttsBaseUrlLabel: "TTS Base URL",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 or http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "TTS API Key (optional for localhost)",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "Voice Model",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "Voice",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "Audio is decoded via Web Audio in memory and cached locally (last 150 clips) for instant replay without OS voice packs.",
  ttsSpeedLabel: "Speaking Speed",
  ttsSpeedAriaLabel: "Read aloud speaking speed",
  ttsSpeedHelp:
    "Applied to each read-aloud request. If your TTS service does not support the speed parameter, it reports an error instead of silently falling back to 1.0×.",
  ttsTestBtn: "Test Voice",
  ttsTestLoading: "Synthesizing sample…",
  ttsTestSuccess: (latencyMs) => `Voice ready · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `Voice test failed (${code}): ${msg}`,
  ttsTestBlocked: (err) => `Cannot test voice: ${err}`,
  ttsPlaybackFailed: (err) => `Playback failed: ${err}`,
  ttsApiKeyShowLabel: "Show TTS API Key",
  ttsApiKeyHideLabel: "Hide TTS API Key",
  saveTtsBtn: "Save Read Aloud Settings",
  ttsSaveFailed: (err) => `Save failed: ${err}`,
  ttsSaved: "Read Aloud settings saved",
  shortcutsCardTitle: "Keyboard Shortcuts",
  shortcutsCardDesc:
    "Toggle whole-page translation or trigger selection translation and read aloud directly with custom keys.",
  shortcutTogglePageLabel: "Page Translate / Original",
  shortcutTogglePageDesc:
    "Press anywhere outside inputs (no selection needed) to translate the whole page or restore the original in 0ms.",
  shortcutTranslateLabel: "Translate Selection",
  shortcutTranslateDesc:
    "Press after selecting text to open the translation or study popup.",
  shortcutSpeakLabel: "Read Aloud Selection",
  shortcutSpeakDesc:
    "Press after selecting text to speak it aloud (enable and configure TTS under Read Aloud first).",
  shortcutRecording: "Press shortcut…",
  shortcutUnset: "Not set",
  shortcutClearBtn: "Clear",
  shortcutsHelp:
    "Click a box and press a key combination with Ctrl / Alt / Option / Cmd (or F1–F12). Press Esc to cancel or Backspace to clear. Ignored while typing in inputs or editors.",
  shortcutsInvalidKey:
    "Use a combination with Ctrl / Alt / Cmd, or an F1–F12 function key.",
  shortcutsConflict: "Shortcuts for different actions cannot be identical.",
  shortcutsReserved:
    "This key combination is reserved by the browser or OS. Choose another combo (e.g. Alt / Option + letter).",
  resetShortcutsBtn: "Reset Defaults",
  saveShortcutsBtn: "Save Shortcuts",
  shortcutsSaved: "Shortcuts saved",
  shortcutsSaveFailed: (err) => `Save failed: ${err}`,
  savePrefsBtn: "Save Preferences",
  prefsSaveFailed: (err) => `Save failed: ${err}`,
  prefsSaved: "Preferences saved",

  usageCardTitle: "Last 7 Days Usage",
  usageCardDesc:
    "Stored locally in your browser; rolling 7-day summary of actual translation requests.",
  usageTotalLabel: "Total Tokens",
  usageInputLabel: "Input",
  usageOutputLabel: "Output",
  usageRequestsLabel: "Requests",
  usageCacheReadNote: (count) => `Includes ${count} prompt cache-read tokens.`,
  usageMissingNote: (count) =>
    `${count} request(s) did not return token usage (omitted by some custom or proxy endpoints).`,
  usageDailyTitle: "Daily Trend",
  usageEmptyText: "No translation usage recorded in the last 7 days.",
  usageFootnote:
    "Counts actual translation requests only (including selection translation; excludes connection tests; cache hits count as 0 tokens). Some custom or proxy endpoints may omit token usage.",
  clearUsageBtn: "Reset Stats",
  usageClearing: "Clearing…",
  usageCleared: "Usage stats cleared",
  usageClearFailed: (err) => `Clear failed: ${err}`,

  cacheSectionLabel: "Local Translation Cache",
  cacheSectionHelp:
    "Persists translations in IndexedDB (strictly scoped by provider, model, base URL, and target language) for instant reloads and repeat visits.",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `${persistentCount} / ${persistentCapacity} persisted · ${memoryCount} in memory`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `${memoryCount} / ${memoryCapacity} in memory`,
  clearCacheBtn: "Clear Cache",
  cacheClearing: "Clearing…",
  cacheCleared: "Cache cleared",
  cacheClearFailed: (err) => `Clear failed: ${err}`,

  guideCardTitle: "Context Menu Usage",
  guideCardDesc:
    "Use blank/link right-click or a shortcut for “Translate / Original”; for selected text, use the context menu or custom shortcuts.",
  guideStep1Prefix: "Right-click any webpage and select ",
  guideMenuItem: "Translate / Original",
  guideStep1Suffix: ".",
  guideStep2:
    "Click it again to hide translations and restore the original page in 0ms while keeping the cache.",
  guideStep3:
    "Manage target language and model settings here (click the toolbar icon to open).",
  guideMockItem: "Translate / Original",

  capsCardTitle: "Architecture & Privacy",
  cap1Title: "Smart Filtering & Chunking",
  cap1Desc:
    "Skips code blocks, SVG, hidden nodes, short labels, and symbols. Paragraphs over 3,000 chars are split losslessly at sentence boundaries.",
  cap2Title: "Fatal Error Circuit Breaker",
  cap2Desc:
    "Unconfigured models, auth failures, or unavailable models show a plain-text banner and pause the queue without silently switching models.",
  cap3Title: "Persistent Scoped Cache & Streaming",
  cap3Desc:
    "5,000-entry IndexedDB LRU cache plus 2,000-entry in-memory cache scoped by provider, model, base URL, and target language, with streaming rendering and max concurrency 4.",
  cap4Title: "Local Storage & Safe Rendering",
  cap4Desc:
    "API keys stay in local browser storage with direct provider requests and no proxy. When a follow-up triggers web search, only the search query is sent to keyless public search providers. Translations and errors render as plain text to prevent XSS.",

  metaVersionLabel: "Version",
  metaCatalogLabel: (date) => `Catalog ${date}`,
  metaRuntime: "WebExtension MV3 · Zero local daemon",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "Clear whole-page translate/original shortcut",
  shortcutClearTranslateAria: "Clear translate selection shortcut",
  shortcutClearSpeakAria: "Clear read aloud selection shortcut",
  storageSaveError: (detail) => `Save failed: ${detail}`,
  usageLoadError: "Unable to load usage statistics. Please try again.",
  cacheLoadError: "Unable to load cache status. Please try again.",
});
