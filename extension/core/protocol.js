export const BRIDGE_PROTOCOL_VERSION = 1;

export const DISPLAY_MODES = Object.freeze({
  BILINGUAL: "bilingual",
  REPLACE: "replace",
});

export const DEFAULT_CONFIG = Object.freeze({
  port: 18923,
  model: "",
  targetLang: "Simplified Chinese",
  displayMode: DISPLAY_MODES.BILINGUAL,
});

export const BRIDGE_HEADER = Object.freeze({
  "X-Pi-Bridge": "1",
});

export const MESSAGE_TYPES = Object.freeze({
  TOGGLE_TRANSLATE: "TOGGLE_TRANSLATE",
  SET_DISPLAY_MODE: "SET_DISPLAY_MODE",
  TRANSLATE_BATCH: "TRANSLATE_BATCH",
  CHECK_HEALTH: "CHECK_HEALTH",
  LIST_MODELS: "LIST_MODELS",
  OPEN_OPTIONS: "OPEN_OPTIONS",
});

export const FATAL_ERROR_CODES = Object.freeze(
  new Set([
    "MODEL_NOT_SELECTED",
    "MODEL_UNAVAILABLE",
    "INVALID_MODEL",
    "AUTH_ERROR",
    "ORIGIN_DENIED",
    "BRIDGE_UNREACHABLE",
  ]),
);

export function normalizeConfig(_rawConfig) {
  throw new Error("Not implemented: extension/core/protocol.js#normalizeConfig");
}

export function validateTranslateConfig(_config) {
  throw new Error("Not implemented: extension/core/protocol.js#validateTranslateConfig");
}

export function checkBridgeCompatibility(_health, _extensionVersion) {
  throw new Error("Not implemented: extension/core/protocol.js#checkBridgeCompatibility");
}
