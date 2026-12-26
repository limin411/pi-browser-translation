import { assertBrowserAdapter } from "./adapter.js";
import {
  BRIDGE_HEADER,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  MESSAGE_TYPES,
} from "./protocol.js";

export const CONTEXT_MENU_IDS = Object.freeze({
  ROOT: "pi-trans-root",
  TOGGLE: "pi-trans-toggle",
  SEP_1: "pi-trans-sep-1",
  MODE_BILINGUAL: "pi-trans-mode-bilingual",
  MODE_REPLACE: "pi-trans-mode-replace",
  SEP_2: "pi-trans-sep-2",
  OPEN_OPTIONS: "pi-trans-open-options",
});

export function initBackgroundApp(adapter) {
  assertBrowserAdapter(adapter);
  void [BRIDGE_HEADER, DEFAULT_CONFIG, DISPLAY_MODES, MESSAGE_TYPES];
  throw new Error("Not implemented: extension/core/background-app.js#initBackgroundApp");
}
