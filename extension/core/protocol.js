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

const MODEL_ID_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._/@-]+$/;
const TARGET_LANG_PATTERN = /^[\p{L}\p{N} ()/_-]{1,64}$/u;

export function normalizeConfig(rawConfig) {
  const raw =
    rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
      ? rawConfig
      : {};

  let port = DEFAULT_CONFIG.port;
  if (raw.port !== undefined && raw.port !== null && raw.port !== "") {
    const numericPort = typeof raw.port === "number" ? raw.port : Number(raw.port);
    if (
      Number.isInteger(numericPort) &&
      numericPort >= 1024 &&
      numericPort <= 65535
    ) {
      port = numericPort;
    }
  }

  let model = DEFAULT_CONFIG.model;
  if (typeof raw.model === "string") {
    model = raw.model.trim();
  }

  let targetLang = DEFAULT_CONFIG.targetLang;
  if (typeof raw.targetLang === "string") {
    const trimmed = raw.targetLang.trim();
    if (trimmed.length > 0) targetLang = trimmed;
  }

  const displayMode =
    raw.displayMode === DISPLAY_MODES.REPLACE
      ? DISPLAY_MODES.REPLACE
      : DISPLAY_MODES.BILINGUAL;

  return {
    port,
    model,
    targetLang,
    displayMode,
  };
}

export function validateTranslateConfig(config) {
  const raw =
    config && typeof config === "object" && !Array.isArray(config)
      ? config
      : {};

  if (
    !Number.isInteger(raw.port) ||
    raw.port < 1024 ||
    raw.port > 65535
  ) {
    return {
      ok: false,
      code: "BAD_REQUEST",
      error: "本地端口必须在 1024–65535 之间",
    };
  }
  const port = raw.port;

  const model = typeof raw.model === "string" ? raw.model.trim() : "";
  if (!model) {
    return {
      ok: false,
      code: "MODEL_NOT_SELECTED",
      error: "请先在扩展设置页选择翻译模型",
    };
  }
  if (/[\s\x00-\x1F\x7F]/.test(model) || model.includes(":")) {
    return {
      ok: false,
      code: "INVALID_MODEL",
      error: '模型 ID 非法：不得包含空白、控制字符或 ":" 思考后缀',
    };
  }
  const slashIndex = model.indexOf("/");
  if (slashIndex <= 0 || slashIndex === model.length - 1) {
    return {
      ok: false,
      code: "INVALID_MODEL",
      error: '模型 ID 非法：必须为 "provider/model" 格式',
    };
  }
  const modelSegments = model.split("/");
  if (
    model.startsWith("-") ||
    modelSegments.some(
      (segment) => segment.length === 0 || segment.startsWith("-"),
    )
  ) {
    return {
      ok: false,
      code: "INVALID_MODEL",
      error: '模型 ID 非法：provider 与 model 均不得以 "-" 开头',
    };
  }
  if (!MODEL_ID_PATTERN.test(model)) {
    return {
      ok: false,
      code: "INVALID_MODEL",
      error: '模型 ID 非法：必须匹配 "provider/model" 允许的字符集',
    };
  }

  if (typeof raw.targetLang !== "string") {
    return {
      ok: false,
      code: "BAD_REQUEST",
      error: "目标语言格式无效",
    };
  }
  if (/[\r\n\x00-\x1F\x7F]/.test(raw.targetLang)) {
    return {
      ok: false,
      code: "BAD_REQUEST",
      error: "目标语言格式无效",
    };
  }
  const targetLang = raw.targetLang.trim();
  if (!targetLang || !TARGET_LANG_PATTERN.test(targetLang)) {
    return {
      ok: false,
      code: "BAD_REQUEST",
      error: "目标语言格式无效",
    };
  }

  const displayMode =
    raw.displayMode === DISPLAY_MODES.REPLACE
      ? DISPLAY_MODES.REPLACE
      : DISPLAY_MODES.BILINGUAL;

  return {
    ok: true,
    config: {
      port,
      model,
      targetLang,
      displayMode,
    },
  };
}

export function checkBridgeCompatibility(health, extensionVersion) {
  const isObject =
    health !== null && typeof health === "object" && !Array.isArray(health);
  const bridgeVersion =
    isObject && typeof health.bridgeVersion === "string"
      ? health.bridgeVersion
      : "";
  const protocolVersion =
    isObject && typeof health.protocolVersion === "number"
      ? health.protocolVersion
      : null;

  if (!isObject || health.protocolVersion !== BRIDGE_PROTOCOL_VERSION) {
    return {
      compatible: false,
      status: "protocol-mismatch",
      severity: "error",
      message:
        `桥接协议版本不兼容（扩展需要 v${BRIDGE_PROTOCOL_VERSION}，当前桥接为 ${
          protocolVersion === null ? "缺失" : `v${protocolVersion}`
        }）。请更新代码并重启 launchd 桥接服务。`,
      bridgeVersion,
      protocolVersion,
    };
  }

  if (
    typeof extensionVersion === "string" &&
    extensionVersion &&
    bridgeVersion &&
    bridgeVersion !== extensionVersion
  ) {
    return {
      compatible: true,
      status: "version-drift",
      severity: "warn",
      message:
        `扩展版本 v${extensionVersion} 与本机桥接版本 v${bridgeVersion} 不一致，` +
        "建议重启 launchd 桥接服务以对齐版本。",
      bridgeVersion,
      protocolVersion,
    };
  }

  return {
    compatible: true,
    status: "ok",
    severity: "none",
    message: "",
    bridgeVersion,
    protocolVersion,
  };
}
