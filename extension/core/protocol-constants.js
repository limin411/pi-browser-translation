import { normalizeSiteRuleList } from "./site-rules.js";

export const DEFAULT_TARGET_LANG = "Simplified Chinese";

export const SELECTION_MODES = Object.freeze({
  FAST: "fast",
  STUDY: "study",
});

export const DEFAULT_SELECTION_MODE = SELECTION_MODES.FAST;
export const DEFAULT_SHORTCUT_TOGGLE_PAGE = "Alt+KeyP";
export const DEFAULT_SHORTCUT_TRANSLATE_SELECTION = "Alt+KeyT";
export const DEFAULT_SHORTCUT_SPEAK_SELECTION = "Alt+KeyS";
const CODE_RE =
  /^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2])|Space|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote|Arrow(?:Up|Down|Left|Right))$/;
const F_RE = /^F(?:[1-9]|1[0-2])$/;
const fmtKey = (c, a, s, m, code) =>
  !code || !(c || a || m || F_RE.test(code))
    ? ""
    : [c && "Ctrl", a && "Alt", s && "Shift", m && "Meta", code]
        .filter(Boolean)
        .join("+");

export function normalizeShortcut(raw, fb = "") {
  if (typeof raw !== "string") return fb;
  const s = raw.trim();
  if (!s) return "";
  let c = 0;
  let a = 0;
  let sh = 0;
  let m = 0;
  let code = "";
  for (const p of s.split("+")) {
    const t = p.trim();
    const l = t.toLowerCase();
    if (l === "ctrl") c = 1;
    else if (l === "alt") a = 1;
    else if (l === "shift") sh = 1;
    else if (l === "meta") m = 1;
    else if (!code && CODE_RE.test(t)) code = t;
    else return fb;
  }
  return fmtKey(c, a, sh, m, code) || fb;
}

export function eventToShortcut(e) {
  let code = typeof e?.code === "string" ? e.code : "";
  const k = !code && typeof e?.key === "string" ? e.key : "";
  if (k)
    code = /^[a-z]$/i.test(k)
      ? `Key${k.toUpperCase()}`
      : /^[0-9]$/.test(k)
        ? `Digit${k}`
        : F_RE.test(k.toUpperCase())
          ? k.toUpperCase()
          : "";
  return CODE_RE.test(code)
    ? fmtKey(e.ctrlKey, e.altKey, e.shiftKey, e.metaKey, code)
    : "";
}

export const matchesShortcut = (e, combo) =>
  Boolean(
    combo && e && !e.repeat && !e.isComposing && eventToShortcut(e) === combo,
  );

export function normalizeSelectionMode(raw) {
  return typeof raw === "string" && raw.trim() === SELECTION_MODES.STUDY
    ? SELECTION_MODES.STUDY
    : DEFAULT_SELECTION_MODE;
}

export const DEFAULT_SELECTION_POPUP_WIDTH = 0;
export const DEFAULT_SELECTION_POPUP_HEIGHT = 0;
export const MAX_SELECTION_POPUP_WIDTH = 1600;
export const MAX_SELECTION_POPUP_HEIGHT = 2000;
export const DEFAULT_SELECTION_CHAT_WIDTH = 420;
export const MIN_SELECTION_CHAT_WIDTH = 300;
export const MAX_SELECTION_CHAT_WIDTH = 1200;

export const DEFAULT_CONTENT_PREFS = Object.freeze({
  targetLang: DEFAULT_TARGET_LANG,
  selectionMode: DEFAULT_SELECTION_MODE,
  shortcutTogglePage: DEFAULT_SHORTCUT_TOGGLE_PAGE,
  shortcutTranslateSelection: DEFAULT_SHORTCUT_TRANSLATE_SELECTION,
  shortcutSpeakSelection: DEFAULT_SHORTCUT_SPEAK_SELECTION,
  ttsEnabled: false,
  selectionPopupWidth: DEFAULT_SELECTION_POPUP_WIDTH,
  selectionPopupHeight: DEFAULT_SELECTION_POPUP_HEIGHT,
  selectionChatWidth: DEFAULT_SELECTION_CHAT_WIDTH,
  autoTranslateAllowlist: Object.freeze([]),
  autoTranslateBlocklist: Object.freeze([]),
});

export const CONTENT_MESSAGE_TYPES = Object.freeze({
  TOGGLE_TRANSLATE: "TOGGLE_TRANSLATE",
  TRANSLATE_SELECTION: "TRANSLATE_SELECTION",
  TRANSLATE_SELECTION_STUDY: "TRANSLATE_SELECTION_STUDY",
  TRANSLATE_BATCH: "TRANSLATE_BATCH",
  SPEAK_SELECTION: "SPEAK_SELECTION",
  SPEAK_TEXT: "SPEAK_TEXT",
  CACHE_LOOKUP: "CACHE_LOOKUP",
  OPEN_OPTIONS: "OPEN_OPTIONS",
  REPORT_PAGE_STATUS: "REPORT_PAGE_STATUS",
  SAVE_SELECTION_POPUP_SIZE: "SAVE_SELECTION_POPUP_SIZE",
  FOLLOW_UP_STUDY: "FOLLOW_UP_STUDY",
  GET_CONTENT_COPY: "GET_CONTENT_COPY",
});

export const PAGE_STATUS = Object.freeze({
  BUSY: "busy",
  DONE: "done",
  ERROR: "error",
  IDLE: "idle",
});

export const MESSAGE_TYPES = CONTENT_MESSAGE_TYPES;

export const PORT_NAMES = Object.freeze({
  TRANSLATE_STREAM: "pi-trans-stream",
});

export const STREAM_EVENT_TYPES = Object.freeze({
  ITEM: "ITEM",
  STATUS: "STATUS",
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
    "PERMISSION_REQUIRED",
  ]),
);

export const MAX_STUDY_SELECTION_CHARS = 280;
export const MAX_STUDY_CONTEXT_CHARS = 320;
export const MAX_STUDY_FOLLOWUP_QUESTION_CHARS = 500;
export const MAX_STUDY_FOLLOWUP_ANSWER_CHARS = 4000;
export const MAX_STUDY_FOLLOWUP_HISTORY_ROUNDS = 3;

export const MAX_TTS_TEXT_CHARS = 2000;

function normalizePopupDimension(raw, max) {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.max(1, Math.round(n)));
}

export const normalizeSelectionChatWidth = (raw) =>
  Math.min(
    MAX_SELECTION_CHAT_WIDTH,
    Math.max(
      MIN_SELECTION_CHAT_WIDTH,
      normalizePopupDimension(raw, MAX_SELECTION_CHAT_WIDTH) ||
        DEFAULT_SELECTION_CHAT_WIDTH,
    ),
  );

export function normalizeStudyFollowUpHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const q =
      typeof item.q === "string"
        ? item.q.trim().slice(0, MAX_STUDY_FOLLOWUP_QUESTION_CHARS)
        : "";
    const a =
      typeof item.a === "string"
        ? item.a.trim().slice(0, MAX_STUDY_FOLLOWUP_ANSWER_CHARS)
        : "";
    if (!q || !a) continue;
    out.push({ q, a });
  }
  return out.slice(-MAX_STUDY_FOLLOWUP_HISTORY_ROUNDS);
}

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

export function normalizeContentPrefs(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const t = typeof r.targetLang === "string" ? r.targetLang.trim() : "";
  return {
    targetLang: t || DEFAULT_TARGET_LANG,
    selectionMode: normalizeSelectionMode(r.selectionMode),
    shortcutTogglePage: normalizeShortcut(
      r.shortcutTogglePage,
      DEFAULT_SHORTCUT_TOGGLE_PAGE,
    ),
    shortcutTranslateSelection: normalizeShortcut(
      r.shortcutTranslateSelection,
      DEFAULT_SHORTCUT_TRANSLATE_SELECTION,
    ),
    shortcutSpeakSelection: normalizeShortcut(
      r.shortcutSpeakSelection,
      DEFAULT_SHORTCUT_SPEAK_SELECTION,
    ),
    ttsEnabled: Boolean(r.ttsEnabled),
    selectionPopupWidth: normalizePopupDimension(
      r.selectionPopupWidth,
      MAX_SELECTION_POPUP_WIDTH,
    ),
    selectionPopupHeight: normalizePopupDimension(
      r.selectionPopupHeight,
      MAX_SELECTION_POPUP_HEIGHT,
    ),
    selectionChatWidth: normalizeSelectionChatWidth(r.selectionChatWidth),
    autoTranslateAllowlist: normalizeSiteRuleList(r.autoTranslateAllowlist),
    autoTranslateBlocklist: normalizeSiteRuleList(r.autoTranslateBlocklist),
  };
}
