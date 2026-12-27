export const DISPLAY_MODES = Object.freeze({
  BILINGUAL: "bilingual",
  REPLACE: "replace",
});

export const DEFAULT_TARGET_LANG = "Simplified Chinese";

export const DEFAULT_CONTENT_PREFS = Object.freeze({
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

export function normalizeContentPrefs(rawConfig) {
  const raw =
    rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
      ? rawConfig
      : {};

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
    targetLang,
    displayMode,
  };
}
