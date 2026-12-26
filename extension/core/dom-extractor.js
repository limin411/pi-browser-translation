export const BLOCK_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption";

export const SKIP_ANCESTOR_SELECTOR =
  "pre, code, script, style, noscript, svg, math, textarea, input, select, button, nav, footer, [contenteditable='true'], [translate='no'], .notranslate, .pi-trans-node, .pi-trans-error-banner";

export const MIN_SEGMENT_CHARS = 8;
export const MAX_SEGMENT_CHARS = 3000;

export function extractCleanText(_element) {
  throw new Error("Not implemented: extension/core/dom-extractor.js#extractCleanText");
}

export function shouldTranslateElement(_element, _options) {
  throw new Error("Not implemented: extension/core/dom-extractor.js#shouldTranslateElement");
}

export function splitLongSegment(_text, _maxChars = MAX_SEGMENT_CHARS) {
  throw new Error("Not implemented: extension/core/dom-extractor.js#splitLongSegment");
}
