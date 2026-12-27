import { assertContentAdapter } from "./adapter.js";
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
import { getContentMessages, resolveUiLocale } from "./i18n-runtime.js";
import {
  DEFAULT_CONTENT_PREFS,
  MESSAGE_TYPES,
  normalizeContentPrefs,
  PORT_NAMES,
  STREAM_EVENT_TYPES,
} from "./protocol-constants.js";
import {
  applyDisplayMode,
  clearErrorBanner,
  HIDDEN_CLASS,
  injectStyles,
  renderTranslation,
  showErrorBanner,
} from "./renderer.js";

const EXTENSION_OWNED_SELECTOR =
  ".pi-trans-node, .pi-trans-error-banner, .pi-trans-selection-popover, #pi-pure-trans-style";

function isExtensionOwnedNode(node) {
  if (!node) return false;
  const el = node.nodeType === 3 ? node.parentElement : node;
  if (!el) return false;
  if (
    typeof el.matches === "function" &&
    el.matches(EXTENSION_OWNED_SELECTOR)
  ) {
    return true;
  }
  if (
    typeof el.closest === "function" &&
    el.closest(EXTENSION_OWNED_SELECTOR)
  ) {
    return true;
  }
  return false;
}

function isElementInViewport(element, doc) {
  if (!element || typeof element.getBoundingClientRect !== "function") {
    return false;
  }
  try {
    const rect = element.getBoundingClientRect();
    const viewHeight =
      doc?.defaultView?.innerHeight ?? doc?.documentElement?.clientHeight ?? 0;
    if (!rect || viewHeight <= 0) return false;
    return rect.bottom >= 0 && rect.top <= viewHeight;
  } catch {
    return false;
  }
}

export function initContentApp(adapter, rootDocument, deps = {}) {
  assertContentAdapter(adapter);
  const doc = rootDocument;

  let currentConfig = normalizeContentPrefs(DEFAULT_CONTENT_PREFS);
  let currentTargetLang = currentConfig.targetLang;
  const getCurrentLocale = () => resolveUiLocale(currentTargetLang);
  const getCopy = () => getContentMessages(getCurrentLocale());
  let enabled = false;
  let hasActivated = false;
  let displayModeTouched = false;

  let intersectionObserver = null;
  let mutationObserver = null;
  let mutationTimer = null;
  let mutationFullScanPending = false;
  const pendingMutationRoots = new Set();
  let observedElements = new Set();
  let initSettled = false;

  let streamPort = null;
  let streamSeq = 0;
  const pendingStreams = new Map();

  injectStyles(doc);
  applyDisplayMode(doc, currentConfig.displayMode);

  function rejectPendingStreams(predicate, errorMessage) {
    for (const [requestId, entry] of Array.from(pendingStreams.entries())) {
      if (predicate(entry)) {
        pendingStreams.delete(requestId);
        entry.resolve({
          ok: false,
          code: "UPSTREAM_ERROR",
          error: errorMessage,
        });
      }
    }
  }

  function closeStreamPort() {
    const port = streamPort;
    streamPort = null;
    if (port) {
      try {
        port.disconnect?.();
      } catch {
        // Ignore disconnect failures.
      }
    }
    rejectPendingStreams(() => true, getCopy().streamDisconnected);
  }

  function ensureStreamPort() {
    if (streamPort) return streamPort;
    if (typeof adapter.messaging.openPort !== "function") return null;
    const port = adapter.messaging.openPort(PORT_NAMES.TRANSLATE_STREAM);
    if (!port) return null;

    port.onMessage?.((message) => {
      if (!message) return;
      const entry = pendingStreams.get(message.requestId);
      if (!entry || entry.port !== port) return;

      if (message.type === STREAM_EVENT_TYPES.ITEM) {
        if (
          typeof message.index === "number" &&
          message.index >= 0 &&
          message.index < entry.translations.length &&
          typeof message.text === "string"
        ) {
          entry.translations[message.index] = message.text;
          entry.onItem?.({
            index: message.index,
            text: message.text,
            cacheHit: Boolean(message.cacheHit),
          });
        }
        return;
      }

      if (message.type === STREAM_EVENT_TYPES.DONE) {
        pendingStreams.delete(message.requestId);
        entry.resolve({
          ok: true,
          translations: entry.translations,
          meta: message.meta,
        });
        return;
      }

      if (message.type === STREAM_EVENT_TYPES.ERROR) {
        pendingStreams.delete(message.requestId);
        entry.resolve({
          ok: false,
          code: message.code || "UPSTREAM_ERROR",
          error: message.error || getCopy().errorDefaultMessage,
        });
      }
    });

    port.onDisconnect?.(() => {
      if (streamPort === port) streamPort = null;
      rejectPendingStreams(
        (entry) => entry.port === port,
        getCopy().streamDisconnectedRetry,
      );
    });

    streamPort = port;
    return port;
  }

  function tryPostOnPort(port, texts, onItem) {
    const requestId = `req-${++streamSeq}`;
    let resolvePromise;
    const promise = new Promise((resolve) => {
      resolvePromise = resolve;
    });
    pendingStreams.set(requestId, {
      port,
      translations: new Array(texts.length).fill(""),
      onItem,
      resolve: resolvePromise,
    });
    try {
      port.postMessage({ requestId, texts });
      return promise;
    } catch {
      pendingStreams.delete(requestId);
      if (streamPort === port) streamPort = null;
      try {
        port.disconnect?.();
      } catch {
        // Ignore disconnect failures on broken port.
      }
      return null;
    }
  }

  function translateBatchStream(texts, { onItem } = {}) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const port = ensureStreamPort();
      if (!port) break;
      const promise = tryPostOnPort(port, texts, onItem);
      if (promise) return promise;
    }
    return adapter.messaging.sendToBackground({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts,
    });
  }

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
    pendingMutationRoots.clear();
    mutationFullScanPending = false;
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

  function unobserveElement(element) {
    if (!element) return;
    observedElements.delete(element);
    try {
      intersectionObserver?.unobserve?.(element);
    } catch {
      // Ignore unobserve failures.
    }
  }

  function enqueueIfEligible(element, priority = "normal") {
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
    return batchQueue.enqueueElement(element, text, { priority });
  }

  function scanElements(elements) {
    if (!enabled || !elements) return;
    const highFallback = [];
    const normalFallback = [];
    for (const element of elements) {
      if (!element) continue;
      if (observedElements.has(element)) continue;
      const transState = element.getAttribute?.("data-pi-trans-state");
      if (transState === "pending" || transState === "done") continue;
      if (
        !shouldTranslateElement(element, {
          targetLang: currentTargetLang,
        })
      ) {
        continue;
      }
      if (intersectionObserver) {
        observedElements.add(element);
        try {
          intersectionObserver.observe?.(element);
        } catch {
          observedElements.delete(element);
          // Fall back to immediate enqueue if observing fails.
          if (isElementInViewport(element, doc)) highFallback.push(element);
          else normalFallback.push(element);
        }
      } else {
        if (isElementInViewport(element, doc)) highFallback.push(element);
        else normalFallback.push(element);
      }
    }
    for (const element of highFallback) {
      batchQueue.enqueueElement(element, extractBlockText(element), {
        priority: "high",
      });
    }
    for (const element of normalFallback) {
      batchQueue.enqueueElement(element, extractBlockText(element), {
        priority: "normal",
      });
    }
  }

  function scanSubtree(root) {
    if (!enabled || !root) return;
    if (root.isConnected === false) return;
    if (isExtensionOwnedNode(root)) return;
    const candidates = [];
    if (
      typeof root.matches === "function" &&
      root.matches(TRANSLATE_SELECTOR)
    ) {
      candidates.push(root);
    }
    if (typeof root.querySelectorAll === "function") {
      for (const el of root.querySelectorAll(TRANSLATE_SELECTOR)) {
        candidates.push(el);
      }
    }
    scanElements(candidates);
  }

  function scanDocument() {
    if (!enabled || !doc || typeof doc.querySelectorAll !== "function") return;
    scanElements(doc.querySelectorAll(TRANSLATE_SELECTOR));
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
            const viewHeight =
              doc?.defaultView?.innerHeight ??
              doc?.documentElement?.clientHeight ??
              0;
            const highTargets = [];
            const normalTargets = [];
            for (const entry of entries || []) {
              if (entry && entry.isIntersecting === false) continue;
              const target = entry?.target ?? entry;
              if (!target) continue;
              if (!enabled) continue;
              const transState = target.getAttribute?.("data-pi-trans-state");
              if (transState === "pending" || transState === "done") {
                unobserveElement(target);
                continue;
              }
              const rect = entry?.boundingClientRect;
              const inViewport =
                rect && viewHeight > 0
                  ? rect.bottom >= 0 && rect.top <= viewHeight
                  : isElementInViewport(target, doc);
              if (inViewport) highTargets.push(target);
              else normalTargets.push(target);
            }
            for (const target of highTargets) {
              enqueueIfEligible(target, "high");
              unobserveElement(target);
            }
            for (const target of normalTargets) {
              enqueueIfEligible(target, "normal");
              unobserveElement(target);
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
        mutationObserver = new MutationObserverCtor((records) => {
          if (!enabled) return;
          if (!Array.isArray(records)) {
            mutationFullScanPending = true;
          } else {
            let sawRelevant = false;
            for (const record of records) {
              if (!record) continue;
              if (record.type === "characterData") {
                if (
                  !isExtensionOwnedNode(record.target) &&
                  record.target?.parentElement
                ) {
                  pendingMutationRoots.add(record.target.parentElement);
                  sawRelevant = true;
                }
                continue;
              }
              const added = Array.from(record.addedNodes ?? []);
              const removed = Array.from(record.removedNodes ?? []);
              if (added.length === 0 && removed.length === 0) continue;
              let hasExternalNode = false;
              for (const node of added) {
                if (!node || isExtensionOwnedNode(node)) continue;
                hasExternalNode = true;
                if (node.nodeType === 3) {
                  if (record.target && !isExtensionOwnedNode(record.target)) {
                    pendingMutationRoots.add(record.target);
                  }
                } else if (node.nodeType !== 8) {
                  pendingMutationRoots.add(node);
                }
              }
              if (!hasExternalNode) {
                for (const node of removed) {
                  if (node && !isExtensionOwnedNode(node)) {
                    hasExternalNode = true;
                    break;
                  }
                }
              }
              if (hasExternalNode) {
                sawRelevant = true;
                if (record.target && !isExtensionOwnedNode(record.target)) {
                  pendingMutationRoots.add(record.target);
                }
              }
            }
            if (!sawRelevant && !mutationFullScanPending) return;
          }

          if (mutationTimer !== null) clearTimeout(mutationTimer);
          mutationTimer = setTimeout(() => {
            mutationTimer = null;
            if (!enabled) return;
            const fullScan = mutationFullScanPending;
            const roots = Array.from(pendingMutationRoots);
            mutationFullScanPending = false;
            pendingMutationRoots.clear();
            if (fullScan) {
              scanDocument();
            } else {
              for (const root of roots) {
                scanSubtree(root);
              }
            }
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
    lookupCache: (texts) =>
      adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.CACHE_LOOKUP,
        texts,
      }),
    translateBatch: (texts) =>
      adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TRANSLATE_BATCH,
        texts,
      }),
    translateBatchStream:
      typeof adapter.messaging.openPort === "function"
        ? translateBatchStream
        : null,
    getLocale: getCurrentLocale,
    onRender: (element, originalText, translatedText) =>
      renderTranslation(element, originalText, translatedText),
    onError: ({ code, error, fatal }) => {
      showErrorBanner(
        doc,
        { code, error, fatal },
        {
          locale: getCurrentLocale(),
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
      closeStreamPort();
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
    closeStreamPort();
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
      const raw = await adapter.storage.get(DEFAULT_CONTENT_PREFS);
      const config = normalizeContentPrefs(raw);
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
          if (Object.hasOwn(changes, "displayMode")) {
            displayModeTouched = true;
            const applied = applyDisplayMode(
              doc,
              changes.displayMode?.newValue,
            );
            currentConfig = { ...currentConfig, displayMode: applied };
          }
          if (Object.hasOwn(changes, "targetLang")) {
            currentTargetLang = normalizeContentPrefs({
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
    closeStreamPort();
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
