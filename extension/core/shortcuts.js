/**
 * Reserved browser/OS shortcut detection and 3-way conflict validation
 * (options & background only; lightweight runtime matching lives in
 * `protocol-constants.js`).
 */
import {
  DEFAULT_SHORTCUT_TOGGLE_PAGE,
  normalizeShortcut,
} from "./protocol-constants.js";

const RESERVED_PRIMARY_KEYS = new Set([
  "KeyC",
  "KeyV",
  "KeyX",
  "KeyA",
  "KeyZ",
  "KeyY",
  "KeyT",
  "KeyW",
  "KeyN",
  "KeyQ",
  "KeyR",
  "KeyL",
  "KeyF",
  "KeyP",
  "KeyS",
  "KeyO",
  "KeyH",
  "KeyM",
  "KeyD",
  "KeyG",
  "KeyU",
  "KeyJ",
  "KeyK",
  "KeyE",
  "Equal",
  "Minus",
  "Digit0",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
  "Digit7",
  "Digit8",
  "Digit9",
]);

const RESERVED_MAC_PRIMARY_KEYS = new Set([
  "BracketLeft",
  "BracketRight",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "Comma",
  "Backquote",
]);

const RESERVED_PRIMARY_SHIFT_KEYS = new Set([
  "KeyT",
  "KeyW",
  "KeyN",
  "KeyR",
  "KeyZ",
  "KeyV",
  "KeyQ",
  "KeyI",
  "KeyJ",
  "KeyC",
]);

const RESERVED_MAC_PRIMARY_ALT_KEYS = new Set(["KeyI", "KeyJ", "KeyC"]);

const RESERVED_BARE_FUNCTION_KEYS = new Set([
  "F1",
  "F3",
  "F5",
  "F6",
  "F11",
  "F12",
]);

export function isReservedBrowserShortcut(rawCombo, { isMac = false } = {}) {
  const combo = normalizeShortcut(rawCombo, "");
  if (!combo) return false;
  const parts = combo.split("+");
  const code = parts.pop();
  const mods = new Set(parts);
  const ctrl = mods.has("Ctrl");
  const alt = mods.has("Alt");
  const shift = mods.has("Shift");
  const meta = mods.has("Meta");

  if (!ctrl && !alt && !shift && !meta) {
    return RESERVED_BARE_FUNCTION_KEYS.has(code);
  }
  if (!isMac && meta) {
    // Windows / Linux Super/Win key combinations belong to the OS shell.
    return true;
  }
  if (!ctrl && alt && !shift && !meta) {
    if (code === "F4") return true;
    if (!isMac && (code === "ArrowLeft" || code === "ArrowRight")) return true;
  }
  if (ctrl && !alt && !meta && code === "F5") return true;

  const prim = isMac ? meta : ctrl;
  const other = isMac ? ctrl : meta;
  if (prim && !other) {
    if (alt) {
      return isMac && !shift && RESERVED_MAC_PRIMARY_ALT_KEYS.has(code);
    }
    if (!shift) {
      return (
        RESERVED_PRIMARY_KEYS.has(code) ||
        (isMac && RESERVED_MAC_PRIMARY_KEYS.has(code))
      );
    }
    return RESERVED_PRIMARY_SHIFT_KEYS.has(code);
  }
  return false;
}

export function validateShortcutsConfig(raw, options = {}) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const isMac = Boolean(options?.isMac);
  const p =
    src.shortcutTogglePage === undefined
      ? DEFAULT_SHORTCUT_TOGGLE_PAGE
      : normalizeShortcut(src.shortcutTogglePage, null);
  const t =
    src.shortcutTranslateSelection === undefined
      ? ""
      : normalizeShortcut(src.shortcutTranslateSelection, null);
  const s =
    src.shortcutSpeakSelection === undefined
      ? ""
      : normalizeShortcut(src.shortcutSpeakSelection, null);

  if (p === null || t === null || s === null) {
    return { ok: false, code: "INVALID_CONFIG", reason: "invalid" };
  }
  const list = [p, t, s];
  if (list.some((c) => isReservedBrowserShortcut(c, { isMac }))) {
    return { ok: false, code: "INVALID_CONFIG", reason: "reserved" };
  }
  const seen = new Set();
  for (const c of list) {
    if (!c) continue;
    if (seen.has(c)) {
      return { ok: false, code: "INVALID_CONFIG", reason: "conflict" };
    }
    seen.add(c);
  }
  return {
    ok: true,
    shortcuts: {
      shortcutTogglePage: p,
      shortcutTranslateSelection: t,
      shortcutSpeakSelection: s,
    },
  };
}
