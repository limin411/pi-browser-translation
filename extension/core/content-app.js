import { assertContentAdapter } from "./adapter.js";
import {
  combineChunkResults,
  createBatchQueue,
  INTERSECTION_ROOT_MARGIN,
  MUTATION_DEBOUNCE_MS,
} from "./batch-queue.js";
import {
  collectTranslatableElements,
  computeTextSignature,
  extractBlockText,
  extractTaggedBlock,
  MAX_SEGMENT_CHARS,
  shouldTranslateElement,
  splitLongSegment,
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
  applyTargetScript,
  clearElementTranslation,
  clearErrorBanner,
  HIDDEN_CLASS,
  injectStyles,
  isStashedTextMutation,
  registerShadowRoot,
  renderTranslation,
  restoreHostDirectText,
  showErrorBanner,
  syncDisplayState,
  syncHostReplaceText,
} from "./renderer.js";
import {
  captureSelectionRect,
  clearSelectionPopover,
  showSelectionPopover,
} from "./selection-popover.js";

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
  const pendingDoneRechecks = new Set();
  const observedShadowRoots = new Map();
  let observedElements = new Set();
  let initSettled = false;

  let streamPort = null;
  let streamSeq = 0;
  let selectionReqSeq = 0;
  const pendingStreams = new Map();

  injectStyles(doc);
  applyDisplayMode(doc, currentConfig.displayMode);
  applyTargetScript(doc, currentTargetLang);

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

  function safeCall(fn) {
    try {
      fn?.();
    } catch {}
  }

  function closeStreamPort() {
    const port = streamPort;
    streamPort = null;
    safeCall(() => port?.disconnect?.());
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
    syncDisplayState(doc);
  }

  function addHiddenClass() {
    doc?.documentElement?.classList?.add?.(HIDDEN_CLASS);
    syncDisplayState(doc);
  }

  function disconnectObservers() {
    if (mutationTimer !== null) {
      clearTimeout(mutationTimer);
      mutationTimer = null;
    }
    pendingMutationRoots.clear();
    pendingDoneRechecks.clear();
    mutationFullScanPending = false;
    safeCall(() => intersectionObserver?.disconnect?.());
    intersectionObserver = null;
    safeCall(() => mutationObserver?.disconnect?.());
    mutationObserver = null;
    for (const observer of observedShadowRoots.values()) {
      safeCall(() => observer?.disconnect?.());
    }
    observedShadowRoots.clear();
    observedElements = new Set();
  }

  function unobserveElement(element) {
    if (!element) return;
    observedElements.delete(element);
    safeCall(() => intersectionObserver?.unobserve?.(element));
  }

  function enqueueBlock(element, priority) {
    const { plainText, sendText, slots, skip } = extractTaggedBlock(element);
    if (skip) {
      element.setAttribute?.("data-pi-trans-state", "done");
      element.setAttribute?.(
        "data-pi-trans-src",
        computeTextSignature(plainText),
      );
      return false;
    }
    if (!sendText) return false;
    return batchQueue.enqueueElement(element, sendText, {
      priority,
      plainText,
      slots,
    });
  }

  function enqueueIfEligible(element, priority = "normal") {
    if (
      !enabled ||
      !element ||
      !shouldTranslateElement(element, { targetLang: currentTargetLang })
    ) {
      return false;
    }
    return enqueueBlock(element, priority);
  }

  function scanElements(elements) {
    if (!enabled || !elements) return;
    const highFallback = [];
    const normalFallback = [];
    for (const element of elements) {
      if (!element || observedElements.has(element)) continue;
      const transState = element.getAttribute?.("data-pi-trans-state");
      if (transState === "pending" || transState === "done") continue;
      if (!shouldTranslateElement(element, { targetLang: currentTargetLang })) {
        continue;
      }
      if (intersectionObserver) {
        observedElements.add(element);
        try {
          intersectionObserver.observe?.(element);
        } catch {
          observedElements.delete(element);
          (isElementInViewport(element, doc)
            ? highFallback
            : normalFallback
          ).push(element);
        }
      } else {
        (isElementInViewport(element, doc)
          ? highFallback
          : normalFallback
        ).push(element);
      }
    }
    for (const element of highFallback) enqueueBlock(element, "high");
    for (const element of normalFallback) enqueueBlock(element, "normal");
  }

  const getCtor = (name) =>
    deps[name] ?? doc?.defaultView?.[name] ?? globalThis[name];

  function observeShadowRoot(shadowRoot) {
    if (!shadowRoot || observedShadowRoots.has(shadowRoot)) return;
    registerShadowRoot(doc, shadowRoot);
    const MO = getCtor("MutationObserver");
    if (typeof MO !== "function") {
      observedShadowRoots.set(shadowRoot, null);
      return;
    }
    try {
      const obs = new MO(handleMutationRecords);
      obs.observe(shadowRoot, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      observedShadowRoots.set(shadowRoot, obs);
    } catch {}
  }

  function discoverShadowRoots(root, visited = new Set()) {
    if (!enabled || !root) return;
    const all =
      typeof root.querySelectorAll === "function"
        ? Array.from(root.querySelectorAll("*"))
        : [];
    if (root.shadowRoot) all.unshift(root);
    for (const el of all) {
      const sr = el?.shadowRoot;
      if (!sr || visited.has(sr) || isExtensionOwnedNode(el)) continue;
      visited.add(sr);
      const isNew = !observedShadowRoots.has(sr);
      observeShadowRoot(sr);
      if (isNew) {
        scanSubtree(sr, visited);
      }
    }
  }

  function scanSubtree(root, visitedShadows = new Set()) {
    if (!enabled || !root) return;
    if (root.isConnected === false) return;
    if (isExtensionOwnedNode(root)) return;
    scanElements(collectTranslatableElements(root));
    discoverShadowRoots(root, visitedShadows);
  }

  function scanDocument() {
    if (!enabled || !doc || typeof doc.querySelectorAll !== "function") return;
    scanSubtree(doc);
  }

  function queueMutationTarget(el) {
    if (!el || isExtensionOwnedNode(el)) return false;
    const doneHost = el.closest?.("[data-pi-trans-state='done']");
    if (doneHost && !isExtensionOwnedNode(doneHost)) {
      pendingDoneRechecks.add(doneHost);
    } else {
      pendingMutationRoots.add(el);
    }
    return true;
  }

  function handleMutationRecords(records) {
    if (!enabled) return;
    if (!Array.isArray(records)) {
      mutationFullScanPending = true;
    } else {
      let sawRelevant = false;
      for (const record of records) {
        if (!record) continue;
        if (record.type === "characterData") {
          if (
            !isStashedTextMutation(record.target) &&
            queueMutationTarget(record.target?.parentElement)
          ) {
            sawRelevant = true;
          }
          continue;
        }
        const added = Array.from(record.addedNodes ?? []);
        const removed = Array.from(record.removedNodes ?? []);
        if (!added.length && !removed.length) continue;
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
        if (
          !hasExternalNode &&
          removed.some((node) => node && !isExtensionOwnedNode(node))
        ) {
          hasExternalNode = true;
        }
        if (hasExternalNode && queueMutationTarget(record.target)) {
          sawRelevant = true;
        }
      }
      if (
        !sawRelevant &&
        !mutationFullScanPending &&
        pendingDoneRechecks.size === 0
      ) {
        return;
      }
    }

    if (mutationTimer !== null) clearTimeout(mutationTimer);
    mutationTimer = setTimeout(() => {
      mutationTimer = null;
      if (!enabled) return;
      const fullScan = mutationFullScanPending;
      const rechecks = Array.from(pendingDoneRechecks);
      const roots = Array.from(pendingMutationRoots);
      mutationFullScanPending = false;
      pendingDoneRechecks.clear();
      pendingMutationRoots.clear();

      for (const host of rechecks) {
        if (!host || host.isConnected === false) continue;
        if (host.getAttribute?.("data-pi-trans-state") !== "done") continue;
        const hadStashed = restoreHostDirectText(host);
        const nextText = extractBlockText(host);
        if (
          computeTextSignature(nextText) !==
          host.getAttribute?.("data-pi-trans-src")
        ) {
          clearElementTranslation(host);
          unobserveElement(host);
          roots.push(host);
        } else if (hadStashed) {
          syncHostReplaceText(doc, host);
        }
      }

      if (fullScan) {
        scanDocument();
      } else {
        for (const root of roots) {
          scanSubtree(root);
        }
      }
    }, MUTATION_DEBOUNCE_MS);
  }

  function startObservers() {
    const IO = getCtor("IntersectionObserver");
    const MO = getCtor("MutationObserver");
    if (!intersectionObserver && typeof IO === "function") {
      try {
        intersectionObserver = new IO(
          (entries) => {
            const vh =
              doc?.defaultView?.innerHeight ??
              doc?.documentElement?.clientHeight ??
              0;
            const high = [];
            const normal = [];
            for (const entry of entries || []) {
              if (!enabled || entry?.isIntersecting === false) continue;
              const target = entry?.target ?? entry;
              if (!target) continue;
              const st = target.getAttribute?.("data-pi-trans-state");
              if (st !== "pending" && st !== "done") {
                const r = entry?.boundingClientRect;
                const inView =
                  r && vh > 0
                    ? r.bottom >= 0 && r.top <= vh
                    : isElementInViewport(target, doc);
                (inView ? high : normal).push(target);
              }
              unobserveElement(target);
            }
            for (const t of high) enqueueIfEligible(t, "high");
            for (const t of normal) enqueueIfEligible(t, "normal");
          },
          { rootMargin: INTERSECTION_ROOT_MARGIN },
        );
      } catch {
        intersectionObserver = null;
      }
    }
    if (!mutationObserver && typeof MO === "function") {
      try {
        mutationObserver = new MO(handleMutationRecords);
        const target = doc?.body || doc?.documentElement;
        if (target) {
          mutationObserver.observe(target, {
            childList: true,
            subtree: true,
            characterData: true,
          });
        }
      } catch {
        mutationObserver = null;
      }
    }
  }

  function openOptions() {
    const result = adapter.messaging.sendToBackground({
      type: MESSAGE_TYPES.OPEN_OPTIONS,
    });
    if (result && typeof result.catch === "function") {
      result.catch(() => {});
    }
    return result;
  }

  async function translateSelection(rawText) {
    const reqId = ++selectionReqSeq;
    const anchorRect = captureSelectionRect(doc);
    const showPop = (payload, extra) =>
      showSelectionPopover(doc, payload, {
        locale: getCurrentLocale(),
        anchorRect,
        ...extra,
      });
    let text = typeof rawText === "string" ? rawText.trim() : "";
    if (!text) {
      try {
        text = String(
          doc?.defaultView?.getSelection?.()?.toString?.() ?? "",
        ).trim();
      } catch {
        text = "";
      }
    }
    if (!text) {
      showPop(
        { status: "error", text: getCopy().selEmpty },
        { onOpenOptions: openOptions },
      );
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    showPop({ status: "loading" });
    let res;
    try {
      res = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TRANSLATE_BATCH,
        texts: splitLongSegment(text, MAX_SEGMENT_CHARS),
      });
    } catch (err) {
      res = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error ? err.message : getCopy().errorDefaultMessage,
      };
    }
    if (reqId !== selectionReqSeq) return { ok: false, code: "STALE" };
    if (!res?.ok) {
      showPop(
        {
          status: "error",
          code: res?.code || "UPSTREAM_ERROR",
          text: res?.error || getCopy().errorDefaultMessage,
        },
        { onOpenOptions: openOptions },
      );
      return res || { ok: false, code: "UPSTREAM_ERROR" };
    }
    const translated =
      combineChunkResults(
        Array.isArray(res.translations) ? res.translations : [],
      ).trim() || text;
    showPop({ status: "ready", text: translated });
    return { ok: true, translation: translated };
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
    onRender: (element, originalText, translatedText, renderOpts) =>
      renderTranslation(element, originalText, translatedText, renderOpts),
    onError: ({ code, error, fatal }) => {
      showErrorBanner(
        doc,
        { code, error, fatal },
        {
          locale: getCurrentLocale(),
          onOpenOptions: openOptions,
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
      applyTargetScript(doc, currentTargetLang);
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
            applyTargetScript(doc, currentTargetLang);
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
          if (type === MESSAGE_TYPES.TRANSLATE_SELECTION) {
            void translateSelection(message?.selectionText);
            return { ok: true };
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
    selectionReqSeq += 1;
    clearSelectionPopover(doc);
    batchQueue.disable();
    disconnectObservers();
    closeStreamPort();
    enabled = false;
    safeCall(offStorage);
    safeCall(offMessage);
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
