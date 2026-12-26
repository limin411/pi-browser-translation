import { assertBrowserAdapter } from "./adapter.js";
import { createBatchQueue } from "./batch-queue.js";
import { extractCleanText, shouldTranslateElement, splitLongSegment } from "./dom-extractor.js";
import { DEFAULT_CONFIG, MESSAGE_TYPES } from "./protocol.js";
import {
  applyDisplayMode,
  clearErrorBanner,
  injectStyles,
  renderTranslation,
  showErrorBanner,
} from "./renderer.js";

export function initContentApp(adapter, _rootDocument) {
  assertBrowserAdapter(adapter);
  void [
    createBatchQueue,
    extractCleanText,
    shouldTranslateElement,
    splitLongSegment,
    DEFAULT_CONFIG,
    MESSAGE_TYPES,
    applyDisplayMode,
    clearErrorBanner,
    injectStyles,
    renderTranslation,
    showErrorBanner,
  ];
  throw new Error("Not implemented: extension/core/content-app.js#initContentApp");
}
