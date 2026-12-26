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

export function validateTranslatePayload(_raw: unknown): TranslateRequestPayload {
  throw new Error("Not implemented: bridge/protocol.ts#validateTranslatePayload");
}

export function parseTranslationArray(_rawOutput: string): TranslatedItem[] {
  throw new Error("Not implemented: bridge/protocol.ts#parseTranslationArray");
}
