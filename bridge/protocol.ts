export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export const BRIDGE_HEADER_NAME = "x-pi-bridge";
export const BRIDGE_HEADER_VALUE = "1";
export const MAX_BODY_BYTES = 65_536;
export const MAX_TEXTS_PER_BATCH = 30;
export const MAX_SEGMENT_CHARS = 4_000;
export const MAX_BATCH_CHARS = 12_000;
export const DEFAULT_TARGET_LANG = "Simplified Chinese";
export const MODEL_ID_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._/@-]+$/;
export const TARGET_LANG_PATTERN = /^[\p{L}\p{N} ()/_-]{1,64}$/u;

export type BridgeErrorCode =
  | "ORIGIN_DENIED"
  | "PAYLOAD_TOO_LARGE"
  | "BAD_REQUEST"
  | "MODEL_NOT_SELECTED"
  | "INVALID_MODEL"
  | "MODEL_UNAVAILABLE"
  | "AUTH_ERROR"
  | "TIMEOUT"
  | "UPSTREAM_ERROR"
  | "INTERNAL_ERROR";

export interface TranslateRequestPayload {
  readonly model: string;
  readonly targetLang: string;
  readonly texts: readonly string[];
}

export interface TranslatedItem {
  readonly id: number;
  readonly t: string;
}

export interface BridgeErrorBody {
  readonly code: BridgeErrorCode;
  readonly error: string;
}

export class BridgeHttpError extends Error {
  readonly status: number;
  readonly code: BridgeErrorCode;

  constructor(status: number, code: BridgeErrorCode, message: string) {
    super(message);
    this.name = "BridgeHttpError";
    this.status = status;
    this.code = code;
  }
}

export function validateTranslatePayload(raw: unknown): TranslateRequestPayload {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new BridgeHttpError(
      400,
      "BAD_REQUEST",
      "Invalid request payload: expected a JSON object",
    );
  }
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.texts)) {
    throw new BridgeHttpError(
      400,
      "BAD_REQUEST",
      "Invalid request payload: texts must be an array",
    );
  }

  const rawModel = record.model;
  if (typeof rawModel !== "string" || rawModel.trim().length === 0) {
    throw new BridgeHttpError(
      400,
      "MODEL_NOT_SELECTED",
      "请先在扩展设置页选择翻译模型",
    );
  }
  const model = rawModel;
  if (/[\s\x00-\x1F\x7F]/.test(model) || model.includes(":")) {
    throw new BridgeHttpError(
      400,
      "INVALID_MODEL",
      '模型 ID 非法：不得包含空白、控制字符或 ":" 思考后缀',
    );
  }
  const slashIndex = model.indexOf("/");
  if (slashIndex <= 0 || slashIndex === model.length - 1) {
    throw new BridgeHttpError(
      400,
      "INVALID_MODEL",
      '模型 ID 非法：必须为 "provider/model" 格式',
    );
  }
  const modelSegments = model.split("/");
  if (
    model.startsWith("-") ||
    modelSegments.some((segment) => segment.length === 0 || segment.startsWith("-"))
  ) {
    throw new BridgeHttpError(
      400,
      "INVALID_MODEL",
      '模型 ID 非法：provider 与 model 均不得以 "-" 开头',
    );
  }
  if (!MODEL_ID_PATTERN.test(model)) {
    throw new BridgeHttpError(
      400,
      "INVALID_MODEL",
      '模型 ID 非法：必须匹配 "provider/model" 允许的字符集',
    );
  }

  const rawTargetLang = record.targetLang;
  let targetLang: string;
  if (rawTargetLang === undefined || rawTargetLang === null) {
    targetLang = DEFAULT_TARGET_LANG;
  } else {
    if (typeof rawTargetLang !== "string") {
      throw new BridgeHttpError(400, "BAD_REQUEST", "Invalid targetLang");
    }
    // Reject line breaks / ASCII control characters BEFORE trimming so a
    // trailing newline cannot be silently normalized away.
    if (/[\r\n\x00-\x1F\x7F]/.test(rawTargetLang)) {
      throw new BridgeHttpError(400, "BAD_REQUEST", "Invalid targetLang");
    }
    targetLang = rawTargetLang.trim();
    if (!TARGET_LANG_PATTERN.test(targetLang)) {
      throw new BridgeHttpError(400, "BAD_REQUEST", "Invalid targetLang");
    }
  }

  const rawTexts = record.texts as unknown[];
  const sliced = rawTexts.slice(0, MAX_TEXTS_PER_BATCH);
  const texts = sliced.map((value) =>
    typeof value === "string" ? value.trim() : ""
  );
  for (const text of texts) {
    if (text.length > MAX_SEGMENT_CHARS) {
      throw new BridgeHttpError(
        400,
        "BAD_REQUEST",
        `Single text segment exceeds ${MAX_SEGMENT_CHARS} characters`,
      );
    }
  }

  return { model, targetLang, texts };
}

export function parseTranslationArray(rawOutput: string): TranslatedItem[] {
  let text = rawOutput.trim();

  // Strip optional surrounding Markdown code fences.
  if (text.startsWith("```")) {
    const firstNewline = text.indexOf("\n");
    if (firstNewline === -1) {
      text = text
        .replace(/^```[A-Za-z0-9_-]*\s*/, "")
        .replace(/\s*```$/, "")
        .trim();
    } else {
      text = text.slice(firstNewline + 1).trim();
      if (text.endsWith("```")) {
        text = text.slice(0, -3).trim();
      }
    }
  }

  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1 || end < start) {
    throw new Error("Model output does not contain a JSON array");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("Model output is not valid JSON");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("Model output is not a JSON array");
  }

  const items: TranslatedItem[] = [];
  for (const row of parsed) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) continue;
    const record = row as Record<string, unknown>;
    if (
      typeof record.id === "number" &&
      Number.isInteger(record.id) &&
      typeof record.t === "string"
    ) {
      items.push({ id: record.id, t: record.t });
    }
  }
  return items;
}
