export const STYLE_ELEMENT_ID = "pi-pure-trans-style";
export const TRANS_NODE_CLASS = "pi-trans-node";
export const ERROR_BANNER_CLASS = "pi-trans-error-banner";
export const HIDDEN_CLASS = "pi-trans-hidden";

export function injectStyles(_doc) {
  throw new Error("Not implemented: extension/core/renderer.js#injectStyles");
}

export function applyDisplayMode(_doc, _displayMode) {
  throw new Error("Not implemented: extension/core/renderer.js#applyDisplayMode");
}

export function renderTranslation(_element, _originalText, _translatedText, _options) {
  throw new Error("Not implemented: extension/core/renderer.js#renderTranslation");
}

export function showErrorBanner(_doc, _payload, _actions) {
  throw new Error("Not implemented: extension/core/renderer.js#showErrorBanner");
}

export function clearErrorBanner(_doc) {
  throw new Error("Not implemented: extension/core/renderer.js#clearErrorBanner");
}
