export const DISPLAY_MODES = Object.freeze({
  BILINGUAL: "bilingual",
  REPLACE: "replace",
});

export const CUSTOM_PROVIDERS = Object.freeze({
  OPENAI: "custom-openai",
  ANTHROPIC: "custom-anthropic",
  GOOGLE: "custom-google",
});

export const CUSTOM_THINKING_MODES = Object.freeze({
  AUTO: "auto",
  DISABLED_DEEPSEEK: "disabled-deepseek",
  DISABLED_ZAI: "disabled-zai",
  DISABLED_QWEN: "disabled-qwen",
  DISABLED_QWEN_CHAT_TEMPLATE: "disabled-qwen-chat-template",
  DISABLED_OPENAI: "disabled-openai",
  DISABLED_OPENROUTER: "disabled-openrouter",
  DISABLED_ANTHROPIC: "disabled-anthropic",
  DISABLED_GOOGLE: "disabled-google",
});

const CUSTOM_THINKING_MODE_VALUES = Object.freeze(
  new Set(Object.values(CUSTOM_THINKING_MODES)),
);

export const DEFAULT_TARGET_LANG = "Simplified Chinese";
export const MAX_TEXTS_PER_BATCH = 30;
export const MAX_SEGMENT_CHARS = 4_000;
export const MAX_BATCH_CHARS = 12_000;
export const DEFAULT_TIMEOUT_MS = 45_000;
export const DEFAULT_MAX_CONCURRENCY = 4;
export const DEFAULT_CACHE_CAPACITY = 2000;
export const DEFAULT_PERSISTENT_CACHE_CAPACITY = 5000;

export const DEFAULT_CONFIG = Object.freeze({
  provider: "",
  model: "",
  apiKey: "",
  baseUrl: "",
  customThinkingMode: CUSTOM_THINKING_MODES.AUTO,
  targetLang: DEFAULT_TARGET_LANG,
  displayMode: DISPLAY_MODES.BILINGUAL,
});

export const MESSAGE_TYPES = Object.freeze({
  TOGGLE_TRANSLATE: "TOGGLE_TRANSLATE",
  SET_DISPLAY_MODE: "SET_DISPLAY_MODE",
  TRANSLATE_BATCH: "TRANSLATE_BATCH",
  CACHE_LOOKUP: "CACHE_LOOKUP",
  GET_CACHE_STATS: "GET_CACHE_STATS",
  CLEAR_CACHE: "CLEAR_CACHE",
  TEST_CONNECTION: "TEST_CONNECTION",
  LIST_MODELS: "LIST_MODELS",
  OPEN_OPTIONS: "OPEN_OPTIONS",
});

export const FETCHED_MODELS_STORAGE_KEY = "fetchedModelsCache";
export const MAX_FETCHED_MODEL_SCOPES = 30;
export const MAX_FETCHED_MODELS_PER_SCOPE = 500;

export const PORT_NAMES = Object.freeze({
  TRANSLATE_STREAM: "pi-trans-stream",
});

export const STREAM_EVENT_TYPES = Object.freeze({
  ITEM: "ITEM",
  DONE: "DONE",
  ERROR: "ERROR",
});

export const FATAL_ERROR_CODES = Object.freeze(
  new Set([
    "MODEL_NOT_CONFIGURED",
    "INVALID_CONFIG",
    "MODEL_NOT_SELECTED",
    "MODEL_UNAVAILABLE",
    "INVALID_MODEL",
    "AUTH_ERROR",
  ]),
);

export const PROVIDERS_REQUIRING_BASE_URL = Object.freeze(
  new Set(["azure", "cloudflare-workers-ai"]),
);

export function isCustomProvider(providerId) {
  return (
    providerId === CUSTOM_PROVIDERS.OPENAI ||
    providerId === CUSTOM_PROVIDERS.ANTHROPIC ||
    providerId === CUSTOM_PROVIDERS.GOOGLE
  );
}

export function providerRequiresBaseUrl(providerId, explicitRequiresBaseUrl) {
  if (typeof explicitRequiresBaseUrl === "boolean") {
    return explicitRequiresBaseUrl;
  }
  return (
    isCustomProvider(providerId) ||
    PROVIDERS_REQUIRING_BASE_URL.has(String(providerId ?? "").trim())
  );
}

export function normalizeCustomThinkingMode(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  return CUSTOM_THINKING_MODE_VALUES.has(value)
    ? value
    : CUSTOM_THINKING_MODES.AUTO;
}

export function normalizeAiConfig(raw) {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    provider: typeof source.provider === "string" ? source.provider.trim() : "",
    model: typeof source.model === "string" ? source.model.trim() : "",
    apiKey: typeof source.apiKey === "string" ? source.apiKey.trim() : "",
    baseUrl: typeof source.baseUrl === "string" ? source.baseUrl.trim() : "",
    customThinkingMode: normalizeCustomThinkingMode(source.customThinkingMode),
  };
}

export function normalizeConfig(rawConfig) {
  const raw =
    rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
      ? rawConfig
      : {};

  const ai = normalizeAiConfig(raw);

  let targetLang = DEFAULT_TARGET_LANG;
  if (typeof raw.targetLang === "string") {
    const trimmed = raw.targetLang.trim();
    if (trimmed.length > 0) targetLang = trimmed;
  }

  const displayMode =
    raw.displayMode === DISPLAY_MODES.REPLACE
      ? DISPLAY_MODES.REPLACE
      : DISPLAY_MODES.BILINGUAL;

  return {
    ...ai,
    targetLang,
    displayMode,
  };
}
