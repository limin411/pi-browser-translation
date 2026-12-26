import { assertBrowserAdapter } from "./adapter.js";
import {
  BRIDGE_PROTOCOL_VERSION,
  checkBridgeCompatibility,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  MESSAGE_TYPES,
  normalizeConfig,
} from "./protocol.js";

export function initOptionsApp(adapter, _rootDocument) {
  assertBrowserAdapter(adapter);
  void [
    BRIDGE_PROTOCOL_VERSION,
    checkBridgeCompatibility,
    DEFAULT_CONFIG,
    DISPLAY_MODES,
    MESSAGE_TYPES,
    normalizeConfig,
  ];
  throw new Error("Not implemented: extension/core/options-app.js#initOptionsApp");
}
