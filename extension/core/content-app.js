import { assertBrowserAdapter } from "./adapter.js";
import {
  createBatchQueue,
  INTERSECTION_ROOT_MARGIN,
  MUTATION_DEBOUNCE_MS,
} from "./batch-queue.js";
import {
  extractBlockText,
  shouldTranslateElement,
  TRANSLATE_SELECTOR,
} from "./dom-extractor.js";
import {
  DEFAULT_CONFIG,
  MESSAGE_TYPES,
  normalizeConfig,
} from "./protocol.js";
import {
  applyDisplayMode,
  clearErrorBanner,
  HIDDEN_CLASS,
  injectStyles,
  renderTranslation,
  showErrorBanner,
} from "./renderer.js";

export function initContentApp(adapter, rootDocument, deps = {}) {
  assertBrowserAdapter(adapter);
  const doc = rootDocument;

  let currentConfig = normalizeConfig(DEFAULT_CONFIG);
  let currentTargetLang = currentConfig.targetLang;
  let enabled = false;
  let hasActivated = false;
  let displayModeTouched = false;

  let intersectionObserver = null;
  let mutationObserver = null;
  let mutationTimer = null;
  let observedElements = new Set();
  let initSettled = false;

  injectStyles(doc);
  applyDisplayMode(doc, currentConfig.displayMode);

  function removeHiddenClass() {
    doc?.documentElement?.classList?.remove?.(HIDDEN_CLASS);
  }

  function addHiddenClass() {
    doc?.documentElement?.classList?.add?.(HIDDEN_CLASS);
  }

  function disconnectObservers() {
    if (mutationTimer !== null) {
      clearTimeout(mutationTimer);
      mutationTimer = null;
    }
    if (intersectionObserver) {
      try {
        intersectionObserver.disconnect?.();
      } catch {
        // Ignore observer teardown failures.
      }
      intersectionObserver = null;
    }
    if (mutationObserver) {
      try {
        mutationObserver.disconnect?.();
      } catch {
        // Ignore observer teardown failures.
      }
      mutationObserver = null;
    }
    observedElements = new Set();
  }

  function enqueueIfEligible(element) {
    if (!enabled || !element) return false;
    if (
      !shouldTranslateElement(element, {
        targetLang: currentTargetLang,
      })
    ) {
      return false;
    }
    const text = extractBlockText(element);
    if (!text) return false;
    return batchQueue.enqueueElement(element, text);
  }

  function scanDocument() {
    if (!enabled || !doc || typeof doc.querySelectorAll !== "function") return;
    const elements = doc.querySelectorAll(TRANSLATE_SELECTOR);
    for (const element of elements) {
      if (!element) continue;
      if (
        !shouldTranslateElement(element, {
          targetLang: currentTargetLang,
        })
      ) {
        continue;
      }
      if (intersectionObserver) {
        if (!observedElements.has(element)) {
          observedElements.add(element);
          try {
            intersectionObserver.observe?.(element);
          } catch {
            // Fall back to immediate enqueue if observing fails.
            batchQueue.enqueueElement(element, extractBlockText(element));
          }
        }
      } else {
        batchQueue.enqueueElement(element, extractBlockText(element));
      }
    }
  }

  function startObservers() {
    const view = doc?.defaultView ?? {};
    const IntersectionObserverCtor =
      deps.IntersectionObserver ??
      view.IntersectionObserver ??
      globalThis.IntersectionObserver;
    const MutationObserverCtor =
      deps.MutationObserver ??
      view.MutationObserver ??
      globalThis.MutationObserver;

    if (
      !intersectionObserver &&
      typeof IntersectionObserverCtor === "function"
    ) {
      try {
        intersectionObserver = new IntersectionObserverCtor(
          (entries) => {
            for (const entry of entries || []) {
              if (entry && entry.isIntersecting === false) continue;
              const target = entry?.target ?? entry;
              enqueueIfEligible(target);
            }
          },
          { rootMargin: INTERSECTION_ROOT_MARGIN },
        );
      } catch {
        intersectionObserver = null;
      }
    }

    if (!mutationObserver && typeof MutationObserverCtor === "function") {
      try {
        mutationObserver = new MutationObserverCtor(() => {
          if (!enabled) return;
          if (mutationTimer !== null) clearTimeout(mutationTimer);
          mutationTimer = setTimeout(() => {
            mutationTimer = null;
            if (enabled) scanDocument();
          }, MUTATION_DEBOUNCE_MS);
        });
        const target = doc?.body || doc?.documentElement;
        if (target) {
          mutationObserver.observe(target, {
            childList: true,
            subtree: true,
          });
        }
      } catch {
        mutationObserver = null;
      }
    }
  }

  const batchQueue = createBatchQueue({
    translateBatch: (texts) =>
      adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TRANSLATE_BATCH,
        texts,
      }),
    onRender: (element, originalText, translatedText) =>
      renderTranslation(element, originalText, translatedText),
    onError: ({ code, error, fatal }) => {
      showErrorBanner(
        doc,
        { code, error, fatal },
        {
          onOpenOptions: () => {
            const result = adapter.messaging.sendToBackground({
              type: MESSAGE_TYPES.OPEN_OPTIONS,
            });
            if (result && typeof result.catch === "function") {
              result.catch(() => {});
            }
            return result;
          },
        },
      );
    },
    onCircuitBreak: () => {
      disconnectObservers();
      enabled = false;
    },
  });

  function startTranslation() {
    clearErrorBanner(doc);
    removeHiddenClass();
    if (!enabled) {
      enabled = true;
      batchQueue.enable();
    }
    hasActivated = true;
    startObservers();
    scanDocument();
    if (!initSettled) {
      void ready.then(() => {
        if (enabled) scanDocument();
      });
    }
    return true;
  }

  function hideTranslation() {
    batchQueue.disable();
    disconnectObservers();
    enabled = false;
    addHiddenClass();
    return false;
  }

  function toggle() {
    if (enabled) return hideTranslation();
    return startTranslation();
  }

  function setDisplayMode(displayMode, options = {}) {
    let mode = displayMode;
    let opts = options;
    if (displayMode && typeof displayMode === "object") {
      opts = displayMode;
      mode = opts.displayMode;
    }
    displayModeTouched = true;
    const applied = applyDisplayMode(doc, mode);
    currentConfig = {
      ...currentConfig,
      displayMode: applied,
    };
    if (opts?.ensureEnabled && !enabled) {
      startTranslation();
    }
    return applied;
  }

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONFIG);
      const config = normalizeConfig(raw);
      currentConfig = {
        ...config,
        displayMode: displayModeTouched
          ? currentConfig.displayMode
          : config.displayMode,
      };
      currentTargetLang = config.targetLang;
      if (!displayModeTouched) {
        applyDisplayMode(doc, config.displayMode);
      }
    } catch {
      // Keep defaults if storage initialization fails.
    } finally {
      initSettled = true;
    }
    if (enabled) scanDocument();
  })();

  const offStorage =
    typeof adapter.storage.onChanged === "function"
      ? adapter.storage.onChanged((changes) => {
          if (!changes || typeof changes !== "object") return;
          if (
            Object.prototype.hasOwnProperty.call(changes, "displayMode")
          ) {
            displayModeTouched = true;
            const applied = applyDisplayMode(
              doc,
              changes.displayMode?.newValue,
            );
            currentConfig = { ...currentConfig, displayMode: applied };
          }
          if (
            Object.prototype.hasOwnProperty.call(changes, "targetLang")
          ) {
            currentTargetLang = normalizeConfig({
              targetLang: changes.targetLang?.newValue,
            }).targetLang;
          }
        })
      : null;

  const offMessage =
    typeof adapter.messaging.onMessage === "function"
      ? adapter.messaging.onMessage((message) => {
          const type = message?.type;
          if (type === MESSAGE_TYPES.TOGGLE_TRANSLATE) {
            const nowEnabled = toggle();
            return { ok: true, enabled: nowEnabled };
          }
          if (type === MESSAGE_TYPES.SET_DISPLAY_MODE) {
            setDisplayMode(message?.displayMode, {
              ensureEnabled: Boolean(message?.ensureEnabled),
            });
            return { ok: true };
          }
          return { ok: true };
        })
      : null;

  function destroy() {
    batchQueue.disable();
    disconnectObservers();
    enabled = false;
    try {
      offStorage?.();
    } catch {
      // Ignore teardown failures.
    }
    try {
      offMessage?.();
    } catch {
      // Ignore teardown failures.
    }
  }

  return {
    toggle,
    setDisplayMode,
    isEnabled: () => enabled,
    hasActivated: () => hasActivated,
    ready,
    destroy,
  };
}
