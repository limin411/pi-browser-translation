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
  isStudySelectionCandidate,
  MESSAGE_TYPES,
  normalizeContentPrefs,
  PORT_NAMES,
  SELECTION_MODES,
  STREAM_EVENT_TYPES,
} from "./protocol-constants.js";
import {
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
  captureSelectionContext,
  captureSelectionRect,
  clearSelectionPopover,
  showSelectionPopover,
} from "./selection-popover.js";

const EXTENSION_OWNED_SELECTOR =
  ".pi-trans-node, .pi-trans-error-banner, .pi-trans-selection-popover, #pi-pure-trans-style";

const isExtensionOwnedNode = (node) => {
  const el = node?.nodeType === 3 ? node.parentElement : node;
  return Boolean(
    el?.matches?.(EXTENSION_OWNED_SELECTOR) ||
      el?.closest?.(EXTENSION_OWNED_SELECTOR),
  );
};

function isInView(el, doc) {
  try {
    const r = el?.getBoundingClientRect?.();
    const vh =
      doc?.defaultView?.innerHeight ?? doc?.documentElement?.clientHeight ?? 0;
    return Boolean(r && vh > 0 && r.bottom >= 0 && r.top <= vh);
  } catch {
    return false;
  }
}

export function initContentApp(adapter, rootDocument, deps = {}) {
  assertContentAdapter(adapter);
  const doc = rootDocument;

  const initialPrefs = normalizeContentPrefs(DEFAULT_CONTENT_PREFS);
  let currentTargetLang = initialPrefs.targetLang;
  let currentSelectionMode = initialPrefs.selectionMode;
  let currentTtsEnabled = initialPrefs.ttsEnabled;
  const getCurrentLocale = () => resolveUiLocale(currentTargetLang);
  const getCopy = () => getContentMessages(getCurrentLocale());
  let enabled = false;
  let hasActivated = false;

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
  applyTargetScript(doc, currentTargetLang);

  const rejectPendingStreams = (pred, error) => {
    for (const [id, e] of Array.from(pendingStreams.entries())) {
      if (pred(e)) {
        pendingStreams.delete(id);
        e.resolve({ ok: false, code: "UPSTREAM_ERROR", error });
      }
    }
  };
  const safeCall = (fn) => {
    try {
      fn?.();
    } catch {}
  };
  const closeStreamPort = () => {
    const port = streamPort;
    streamPort = null;
    safeCall(() => port?.disconnect?.());
    rejectPendingStreams(() => true, getCopy().streamDisconnected);
  };

  function ensureStreamPort() {
    if (streamPort) return streamPort;
    const port = adapter.messaging.openPort?.(PORT_NAMES.TRANSLATE_STREAM);
    if (!port) return null;
    port.onMessage?.((m) => {
      const e = m && pendingStreams.get(m.requestId);
      if (!e || e.port !== port) return;
      if (m.type === STREAM_EVENT_TYPES.ITEM) {
        if (
          typeof m.index === "number" &&
          typeof m.text === "string" &&
          m.index >= 0 &&
          m.index < e.translations.length
        ) {
          e.translations[m.index] = m.text;
          e.onItem?.({
            index: m.index,
            text: m.text,
            cacheHit: Boolean(m.cacheHit),
          });
        }
      } else if (m.type === STREAM_EVENT_TYPES.DONE) {
        pendingStreams.delete(m.requestId);
        e.resolve({ ok: true, translations: e.translations, meta: m.meta });
      } else if (m.type === STREAM_EVENT_TYPES.ERROR) {
        pendingStreams.delete(m.requestId);
        e.resolve({
          ok: false,
          code: m.code || "UPSTREAM_ERROR",
          error: m.error || getCopy().errorDefaultMessage,
        });
      }
    });
    port.onDisconnect?.(() => {
      if (streamPort === port) streamPort = null;
      rejectPendingStreams(
        (e) => e.port === port,
        getCopy().streamDisconnectedRetry,
      );
    });
    streamPort = port;
    return port;
  }

  function tryPostOnPort(port, texts, onItem) {
    const requestId = `req-${++streamSeq}`;
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    pendingStreams.set(requestId, {
      port,
      translations: new Array(texts.length).fill(""),
      onItem,
      resolve,
    });
    try {
      port.postMessage({ requestId, texts });
      return promise;
    } catch {
      pendingStreams.delete(requestId);
      if (streamPort === port) streamPort = null;
      safeCall(() => port.disconnect?.());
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

  const setHidden = (hide) => {
    doc?.documentElement?.classList?.[hide ? "add" : "remove"]?.(HIDDEN_CLASS);
    syncDisplayState(doc);
  };

  function disconnectObservers() {
    if (mutationTimer !== null) clearTimeout(mutationTimer);
    mutationTimer = null;
    pendingMutationRoots.clear();
    pendingDoneRechecks.clear();
    mutationFullScanPending = false;
    safeCall(() => intersectionObserver?.disconnect?.());
    safeCall(() => mutationObserver?.disconnect?.());
    intersectionObserver = mutationObserver = null;
    for (const o of observedShadowRoots.values())
      safeCall(() => o?.disconnect?.());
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
    for (const el of elements) {
      if (!el || observedElements.has(el)) continue;
      const st = el.getAttribute?.("data-pi-trans-state");
      if (st === "pending" || st === "done") continue;
      if (!shouldTranslateElement(el, { targetLang: currentTargetLang }))
        continue;
      if (intersectionObserver) {
        observedElements.add(el);
        try {
          intersectionObserver.observe?.(el);
          continue;
        } catch {
          observedElements.delete(el);
        }
      }
      enqueueBlock(el, isInView(el, doc) ? "high" : "normal");
    }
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
    if (!Array.isArray(records)) mutationFullScanPending = true;
    else {
      let rel = false;
      for (const r of records) {
        if (!r) continue;
        if (r.type === "characterData") {
          if (
            !isStashedTextMutation(r.target) &&
            queueMutationTarget(r.target?.parentElement)
          )
            rel = true;
          continue;
        }
        const added = Array.from(r.addedNodes ?? []);
        const removed = Array.from(r.removedNodes ?? []);
        if (!added.length && !removed.length) continue;
        let ext = false;
        for (const n of added) {
          if (!n || isExtensionOwnedNode(n)) continue;
          ext = true;
          if (n.nodeType === 3) {
            if (r.target && !isExtensionOwnedNode(r.target))
              pendingMutationRoots.add(r.target);
          } else if (n.nodeType !== 8) pendingMutationRoots.add(n);
        }
        if (!ext && removed.some((n) => n && !isExtensionOwnedNode(n)))
          ext = true;
        if (ext && queueMutationTarget(r.target)) rel = true;
      }
      if (!rel && !mutationFullScanPending && !pendingDoneRechecks.size) return;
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
        if (
          !host ||
          host.isConnected === false ||
          host.getAttribute?.("data-pi-trans-state") !== "done"
        )
          continue;
        const had = restoreHostDirectText(host);
        if (
          computeTextSignature(extractBlockText(host)) !==
          host.getAttribute?.("data-pi-trans-src")
        ) {
          clearElementTranslation(host);
          unobserveElement(host);
          roots.push(host);
        } else if (had) syncHostReplaceText(doc, host);
      }
      if (fullScan) scanDocument();
      else for (const root of roots) scanSubtree(root);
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
              const t = entry?.target ?? entry;
              if (!t) continue;
              const st = t.getAttribute?.("data-pi-trans-state");
              if (st !== "pending" && st !== "done") {
                const r = entry?.boundingClientRect;
                const inV =
                  r && vh > 0 ? r.bottom >= 0 && r.top <= vh : isInView(t, doc);
                (inV ? high : normal).push(t);
              }
              unobserveElement(t);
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
        if (target)
          mutationObserver.observe(target, {
            childList: true,
            subtree: true,
            characterData: true,
          });
      } catch {
        mutationObserver = null;
      }
    }
  }

  function openOptions() {
    const r = adapter.messaging.sendToBackground({
      type: MESSAGE_TYPES.OPEN_OPTIONS,
    });
    r?.catch?.(() => {});
    return r;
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
      } catch {}
    }
    if (!text) {
      showPop(
        { status: "error", text: getCopy().selEmpty },
        { onOpenOptions: openOptions },
      );
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    const useStudyCand = isStudySelectionCandidate(text);
    const context = useStudyCand ? captureSelectionContext(doc, text) : "";
    if (!initSettled) {
      await ready;
      if (reqId !== selectionReqSeq) return { ok: false, code: "STALE" };
    }
    showPop({ status: "loading" });
    const useStudy =
      currentSelectionMode === SELECTION_MODES.STUDY && useStudyCand;
    let res;
    try {
      res = await adapter.messaging.sendToBackground(
        useStudy
          ? {
              type: MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY,
              text,
              ...(context ? { context } : {}),
            }
          : {
              type: MESSAGE_TYPES.TRANSLATE_BATCH,
              texts: splitLongSegment(text, MAX_SEGMENT_CHARS),
            },
      );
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
      const err = res || { ok: false, code: "UPSTREAM_ERROR" };
      showPop(
        {
          status: "error",
          code: err.code || "UPSTREAM_ERROR",
          text: err.error || getCopy().errorDefaultMessage,
        },
        { onOpenOptions: openOptions },
      );
      return err;
    }
    const study = useStudy ? (res.study ?? null) : null;
    const translated =
      (useStudy
        ? String(res.translation ?? "")
        : combineChunkResults(
            Array.isArray(res.translations) ? res.translations : [],
          )
      ).trim() || text;
    showPop(
      {
        status: "ready",
        text: translated,
        sourceText: text,
        ...(useStudy ? { study } : {}),
      },
      currentTtsEnabled
        ? {
            onSpeak: (t) =>
              adapter.messaging.sendToBackground({
                type: MESSAGE_TYPES.SPEAK_TEXT,
                text: t,
              }),
          }
        : undefined,
    );
    return useStudy
      ? { ok: true, translation: translated, study }
      : { ok: true, translation: translated };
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
    setHidden(false);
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
    setHidden(true);
    return false;
  }

  function toggle() {
    if (enabled) return hideTranslation();
    return startTranslation();
  }

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONTENT_PREFS);
      const config = normalizeContentPrefs(raw);
      currentTargetLang = config.targetLang;
      currentSelectionMode = config.selectionMode;
      currentTtsEnabled = config.ttsEnabled;
      applyTargetScript(doc, currentTargetLang);
    } catch {
      // Keep defaults if storage initialization fails.
    } finally {
      initSettled = true;
    }
    if (enabled) scanDocument();
  })();

  const offStorage = adapter.storage.onChanged?.((changes) => {
    if (!changes || typeof changes !== "object") return;
    if (Object.hasOwn(changes, "targetLang")) {
      currentTargetLang = normalizeContentPrefs({
        targetLang: changes.targetLang?.newValue,
      }).targetLang;
      applyTargetScript(doc, currentTargetLang);
    }
    if (Object.hasOwn(changes, "selectionMode")) {
      currentSelectionMode = normalizeContentPrefs({
        selectionMode: changes.selectionMode?.newValue,
      }).selectionMode;
    }
    if (Object.hasOwn(changes, "ttsEnabled")) {
      currentTtsEnabled = normalizeContentPrefs({
        ttsEnabled: changes.ttsEnabled?.newValue,
      }).ttsEnabled;
    }
  });
  const offMessage = adapter.messaging.onMessage?.((message) => {
    if (message?.type === MESSAGE_TYPES.TOGGLE_TRANSLATE)
      return { ok: true, enabled: toggle() };
    if (message?.type === MESSAGE_TYPES.TRANSLATE_SELECTION)
      void translateSelection(message?.selectionText);
    return { ok: true };
  });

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
    isEnabled: () => enabled,
    hasActivated: () => hasActivated,
    ready,
    destroy,
  };
}
