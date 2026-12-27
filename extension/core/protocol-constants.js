export const DEFAULT_TARGET_LANG = "Simplified Chinese";

export const SELECTION_MODES = Object.freeze({
  FAST: "fast",
  STUDY: "study",
});

export const DEFAULT_SELECTION_MODE = SELECTION_MODES.FAST;

export function normalizeSelectionMode(raw) {
  return typeof raw === "string" && raw.trim() === SELECTION_MODES.STUDY
    ? SELECTION_MODES.STUDY
    : DEFAULT_SELECTION_MODE;
}

export const DEFAULT_CONTENT_PREFS = Object.freeze({
  targetLang: DEFAULT_TARGET_LANG,
  selectionMode: DEFAULT_SELECTION_MODE,
  ttsEnabled: false,
});

export const CONTENT_MESSAGE_TYPES = Object.freeze({
  TOGGLE_TRANSLATE: "TOGGLE_TRANSLATE",
  TRANSLATE_SELECTION: "TRANSLATE_SELECTION",
  TRANSLATE_SELECTION_STUDY: "TRANSLATE_SELECTION_STUDY",
  TRANSLATE_BATCH: "TRANSLATE_BATCH",
  SPEAK_TEXT: "SPEAK_TEXT",
  CACHE_LOOKUP: "CACHE_LOOKUP",
  OPEN_OPTIONS: "OPEN_OPTIONS",
});

export const MESSAGE_TYPES = CONTENT_MESSAGE_TYPES;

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

export const MAX_STUDY_SELECTION_CHARS = 280;
export const MAX_STUDY_CONTEXT_CHARS = 320;
export const MAX_TTS_TEXT_CHARS = 400;

export function isStudySelectionCandidate(rawText) {
  const t = typeof rawText === "string" ? rawText.trim() : "";
  if (
    !t ||
    t.length > MAX_STUDY_SELECTION_CHARS ||
    /[\r\n]/.test(t) ||
    /^https?:\/\//i.test(t) ||
    !/\p{L}/u.test(t)
  ) {
    return false;
  }
  if (!/\s/.test(t) && /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(t)) {
    return t.length <= 120;
  }
  return true;
}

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

  return {
    targetLang,
    selectionMode: normalizeSelectionMode(raw.selectionMode),
    ttsEnabled: Boolean(raw.ttsEnabled),
  };
}
