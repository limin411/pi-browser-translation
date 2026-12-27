import { assertContentAdapter } from "./adapter.js";
import { playBase64Audio, unlockAudioContext } from "./audio-player.js";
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
  clearSpeechBar,
  showSelectionPopover,
  showSpeechBar,
} from "./selection-popover.js";

const OWN_SEL =
  ".pi-trans-node, .pi-trans-error-banner, .pi-trans-selection-popover, .pi-trans-speech-bar, #pi-pure-trans-style";

const isOwn = (node) => {
  const el = node?.nodeType === 3 ? node.parentElement : node;
  return Boolean(el?.matches?.(OWN_SEL) || el?.closest?.(OWN_SEL));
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

  const sendBg = (m) => adapter.messaging.sendToBackground(m);
  const initialPrefs = normalizeContentPrefs(DEFAULT_CONTENT_PREFS);
  let targetLang = initialPrefs.targetLang;
  let selMode = initialPrefs.selectionMode;
  const loc = () => resolveUiLocale(targetLang);
  const getCopy = () => getContentMessages(loc());
  let enabled = false;
  let hasActivated = false;

  let io = null;
  let mo = null;
  let mutTimer = null;
  let fullScan = false;
  const mutRoots = new Set();
  const rechecks = new Set();
  const shadowObs = new Map();
  let obsEls = new Set();
  let initSettled = false;

  let streamPort = null;
  let streamSeq = 0;
  let selSeq = 0;
  let ttsSeq = 0;
  let stopTts = null;
  const streams = new Map();

  injectStyles(doc);
  applyTargetScript(doc, targetLang);

  const failStreams = (pred, error) => {
    for (const [id, e] of Array.from(streams.entries())) {
      if (pred(e)) {
        streams.delete(id);
        e.resolve({ ok: false, code: "UPSTREAM_ERROR", error });
      }
    }
  };
  const safeCall = (fn) => {
    try {
      fn?.();
    } catch {}
  };
  const closePort = () => {
    const port = streamPort;
    streamPort = null;
    safeCall(() => port?.disconnect?.());
    failStreams(() => true, getCopy().streamDisconnected);
  };

  function getPort() {
    if (streamPort) return streamPort;
    const port = adapter.messaging.openPort?.(PORT_NAMES.TRANSLATE_STREAM);
    if (!port) return null;
    port.onMessage?.((m) => {
      const e = m && streams.get(m.requestId);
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
        streams.delete(m.requestId);
        e.resolve({ ok: true, translations: e.translations, meta: m.meta });
      } else if (m.type === STREAM_EVENT_TYPES.ERROR) {
        streams.delete(m.requestId);
        e.resolve({
          ok: false,
          code: m.code || "UPSTREAM_ERROR",
          error: m.error || getCopy().errorDefaultMessage,
        });
      }
    });
    port.onDisconnect?.(() => {
      if (streamPort === port) streamPort = null;
      failStreams((e) => e.port === port, getCopy().streamDisconnectedRetry);
    });
    streamPort = port;
    return port;
  }

  function postPort(port, texts, onItem) {
    const requestId = `req-${++streamSeq}`;
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    streams.set(requestId, {
      port,
      translations: new Array(texts.length).fill(""),
      onItem,
      resolve,
    });
    try {
      port.postMessage({ requestId, texts });
      return promise;
    } catch {
      streams.delete(requestId);
      if (streamPort === port) streamPort = null;
      safeCall(() => port.disconnect?.());
      return null;
    }
  }

  function streamBatch(texts, { onItem } = {}) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const port = getPort();
      if (!port) break;
      const promise = postPort(port, texts, onItem);
      if (promise) return promise;
    }
    return sendBg({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts,
    });
  }

  const setHidden = (hide) => {
    doc?.documentElement?.classList?.[hide ? "add" : "remove"]?.(HIDDEN_CLASS);
    syncDisplayState(doc);
  };

  function stopObs() {
    if (mutTimer !== null) clearTimeout(mutTimer);
    mutTimer = null;
    mutRoots.clear();
    rechecks.clear();
    fullScan = false;
    safeCall(() => io?.disconnect?.());
    safeCall(() => mo?.disconnect?.());
    io = mo = null;
    for (const o of shadowObs.values()) safeCall(() => o?.disconnect?.());
    shadowObs.clear();
    obsEls = new Set();
  }

  function unobs(element) {
    if (!element) return;
    obsEls.delete(element);
    safeCall(() => io?.unobserve?.(element));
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

  function tryEnq(element, priority = "normal") {
    if (
      !enabled ||
      !element ||
      !shouldTranslateElement(element, { targetLang })
    ) {
      return false;
    }
    return enqueueBlock(element, priority);
  }

  function scanElements(elements) {
    if (!enabled || !elements) return;
    for (const el of elements) {
      if (!el || obsEls.has(el)) continue;
      const st = el.getAttribute?.("data-pi-trans-state");
      if (st === "pending" || st === "done") continue;
      if (!shouldTranslateElement(el, { targetLang })) continue;
      if (io) {
        obsEls.add(el);
        try {
          io.observe?.(el);
          continue;
        } catch {
          obsEls.delete(el);
        }
      }
      enqueueBlock(el, isInView(el, doc) ? "high" : "normal");
    }
  }

  const getCtor = (name) =>
    deps[name] ?? doc?.defaultView?.[name] ?? globalThis[name];

  function obsShadow(shadowRoot) {
    if (!shadowRoot || shadowObs.has(shadowRoot)) return;
    registerShadowRoot(doc, shadowRoot);
    const MO = getCtor("MutationObserver");
    if (typeof MO !== "function") {
      shadowObs.set(shadowRoot, null);
      return;
    }
    try {
      const obs = new MO(onMut);
      obs.observe(shadowRoot, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      shadowObs.set(shadowRoot, obs);
    } catch {}
  }

  function findShadows(root, visited = new Set()) {
    if (!enabled || !root) return;
    const all =
      typeof root.querySelectorAll === "function"
        ? Array.from(root.querySelectorAll("*"))
        : [];
    if (root.shadowRoot) all.unshift(root);
    for (const el of all) {
      const sr = el?.shadowRoot;
      if (!sr || visited.has(sr) || isOwn(el)) continue;
      visited.add(sr);
      const isNew = !shadowObs.has(sr);
      obsShadow(sr);
      if (isNew) {
        scanSubtree(sr, visited);
      }
    }
  }

  function scanSubtree(root, visitedShadows = new Set()) {
    if (!enabled || !root) return;
    if (root.isConnected === false) return;
    if (isOwn(root)) return;
    scanElements(collectTranslatableElements(root));
    findShadows(root, visitedShadows);
  }

  function scanDocument() {
    if (!enabled || !doc || typeof doc.querySelectorAll !== "function") return;
    scanSubtree(doc);
  }

  function qMut(el) {
    if (!el || isOwn(el)) return false;
    const doneHost = el.closest?.("[data-pi-trans-state='done']");
    if (doneHost && !isOwn(doneHost)) {
      rechecks.add(doneHost);
    } else {
      mutRoots.add(el);
    }
    return true;
  }

  function onMut(records) {
    if (!enabled) return;
    if (!Array.isArray(records)) fullScan = true;
    else {
      let rel = false;
      for (const r of records) {
        if (!r) continue;
        if (r.type === "characterData") {
          if (!isStashedTextMutation(r.target) && qMut(r.target?.parentElement))
            rel = true;
          continue;
        }
        const added = Array.from(r.addedNodes ?? []);
        const removed = Array.from(r.removedNodes ?? []);
        if (!added.length && !removed.length) continue;
        let ext = false;
        for (const n of added) {
          if (!n || isOwn(n)) continue;
          ext = true;
          if (n.nodeType === 3) {
            if (r.target && !isOwn(r.target)) mutRoots.add(r.target);
          } else if (n.nodeType !== 8) mutRoots.add(n);
        }
        if (!ext && removed.some((n) => n && !isOwn(n))) ext = true;
        if (ext && qMut(r.target)) rel = true;
      }
      if (!rel && !fullScan && !rechecks.size) return;
    }
    if (mutTimer !== null) clearTimeout(mutTimer);
    mutTimer = setTimeout(() => {
      mutTimer = null;
      if (!enabled) return;
      const fs = fullScan;
      const rc = Array.from(rechecks);
      const rt = Array.from(mutRoots);
      fullScan = false;
      rechecks.clear();
      mutRoots.clear();
      for (const host of rc) {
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
          unobs(host);
          rt.push(host);
        } else if (had) syncHostReplaceText(doc, host);
      }
      if (fs) scanDocument();
      else for (const root of rt) scanSubtree(root);
    }, MUTATION_DEBOUNCE_MS);
  }

  function startObservers() {
    const IO = getCtor("IntersectionObserver");
    const MO = getCtor("MutationObserver");
    if (!io && typeof IO === "function") {
      try {
        io = new IO(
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
              unobs(t);
            }
            for (const t of high) tryEnq(t, "high");
            for (const t of normal) tryEnq(t, "normal");
          },
          { rootMargin: INTERSECTION_ROOT_MARGIN },
        );
      } catch {
        io = null;
      }
    }
    if (!mo && typeof MO === "function") {
      try {
        mo = new MO(onMut);
        const target = doc?.body || doc?.documentElement;
        if (target)
          mo.observe(target, {
            childList: true,
            subtree: true,
            characterData: true,
          });
      } catch {
        mo = null;
      }
    }
  }

  function openOptions() {
    const r = sendBg({ type: MESSAGE_TYPES.OPEN_OPTIONS });
    r?.catch?.(() => {});
    return r;
  }

  const openOpt = { onOpenOptions: openOptions };
  const toErrPayload = (r) => ({
    status: "error",
    code: r?.code || "UPSTREAM_ERROR",
    text: r?.error || getCopy().errorDefaultMessage,
  });
  const readSelText = (rawText) => {
    let t = typeof rawText === "string" ? rawText.trim() : "";
    if (!t) {
      try {
        t = String(
          doc?.defaultView?.getSelection?.()?.toString?.() ?? "",
        ).trim();
      } catch {}
    }
    return t;
  };
  const errOf = (e) =>
    e instanceof Error ? e.message : getCopy().errorDefaultMessage;
  function stopSpeech() {
    ttsSeq += 1;
    const stop = stopTts;
    stopTts = null;
    safeCall(stop);
    clearSpeechBar(doc);
  }
  async function speakSelection(rawText) {
    stopSpeech();
    const id = ttsSeq;
    const win = doc?.defaultView ?? globalThis;
    const ctx = unlockAudioContext(win);
    const bar = (p, extra) =>
      showSpeechBar(doc, p, {
        locale: loc(),
        onStop: stopSpeech,
        ...extra,
      });
    const text = readSelText(rawText);
    if (!initSettled) {
      await ready;
      if (id !== ttsSeq) return { ok: false, code: "STALE" };
    }
    if (!text) {
      bar({ status: "error", text: getCopy().selSpeakEmpty }, openOpt);
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    bar({ status: "loading" });
    let r;
    try {
      r = await sendBg({
        type: MESSAGE_TYPES.SPEAK_TEXT,
        text,
      });
    } catch (e) {
      r = { ok: false, code: "UPSTREAM_ERROR", error: errOf(e) };
    }
    if (id !== ttsSeq) return { ok: false, code: "STALE" };
    if (!r?.ok || !r.audioBase64) {
      const err = r || { ok: false, code: "UPSTREAM_ERROR" };
      bar(toErrPayload(err), openOpt);
      return err;
    }
    try {
      let ended = false;
      let stop = null;
      stop = await playBase64Audio(win, r.audioBase64, {
        ctx,
        onEnded: () => {
          ended = true;
          if (id === ttsSeq) {
            stopTts = null;
            clearSpeechBar(doc);
          }
        },
      });
      if (id !== ttsSeq) {
        safeCall(stop);
        return { ok: false, code: "STALE" };
      }
      if (!ended) {
        stopTts = stop;
        bar({ status: "playing" });
      }
      return { ok: true };
    } catch (e) {
      if (id !== ttsSeq) return { ok: false, code: "STALE" };
      const msg = errOf(e);
      bar({ status: "error", code: "PLAYBACK_ERROR", text: msg }, openOpt);
      return { ok: false, code: "PLAYBACK_ERROR", error: msg };
    }
  }

  async function translateSelection(rawText) {
    const reqId = ++selSeq;
    const anchorRect = captureSelectionRect(doc);
    const pos = {};
    const showPop = (payload, extra) =>
      showSelectionPopover(doc, payload, {
        locale: loc(),
        anchorRect,
        pos,
        onDismiss: () => {
          if (reqId === selSeq) selSeq += 1;
        },
        ...extra,
      });
    const text = readSelText(rawText);
    if (!text) {
      showPop({ status: "error", text: getCopy().selEmpty }, openOpt);
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    const useStudyCand = isStudySelectionCandidate(text);
    const context = useStudyCand ? captureSelectionContext(doc, text) : "";
    if (!initSettled) {
      await ready;
      if (reqId !== selSeq) return { ok: false, code: "STALE" };
    }
    showPop({ status: "loading" });
    const useStudy = selMode === SELECTION_MODES.STUDY && useStudyCand;
    let res;
    try {
      res = await sendBg(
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
        error: errOf(err),
      };
    }
    if (reqId !== selSeq) return { ok: false, code: "STALE" };
    if (!res?.ok) {
      const err = res || { ok: false, code: "UPSTREAM_ERROR" };
      showPop(toErrPayload(err), openOpt);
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
    showPop({
      status: "ready",
      text: translated,
      sourceText: text,
      ...(useStudy ? { study } : {}),
    });
    return useStudy
      ? { ok: true, translation: translated, study }
      : { ok: true, translation: translated };
  }

  const batchQueue = createBatchQueue({
    lookupCache: (texts) => sendBg({ type: MESSAGE_TYPES.CACHE_LOOKUP, texts }),
    translateBatch: (texts) =>
      sendBg({ type: MESSAGE_TYPES.TRANSLATE_BATCH, texts }),
    translateBatchStream:
      typeof adapter.messaging.openPort === "function" ? streamBatch : null,
    getLocale: loc,
    onRender: (element, originalText, translatedText, renderOpts) =>
      renderTranslation(element, originalText, translatedText, renderOpts),
    onError: ({ code, error, fatal }) => {
      showErrorBanner(
        doc,
        { code, error, fatal },
        {
          locale: loc(),
          onOpenOptions: openOptions,
        },
      );
    },
    onCircuitBreak: () => {
      stopObs();
      closePort();
      enabled = false;
    },
  });

  function start() {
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

  function hide() {
    batchQueue.disable();
    stopObs();
    closePort();
    enabled = false;
    setHidden(true);
    return false;
  }

  function toggle() {
    if (enabled) return hide();
    return start();
  }

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONTENT_PREFS);
      const config = normalizeContentPrefs(raw);
      targetLang = config.targetLang;
      selMode = config.selectionMode;
      applyTargetScript(doc, targetLang);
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
      targetLang = normalizeContentPrefs({
        targetLang: changes.targetLang?.newValue,
      }).targetLang;
      applyTargetScript(doc, targetLang);
    }
    if (Object.hasOwn(changes, "selectionMode")) {
      selMode = normalizeContentPrefs({
        selectionMode: changes.selectionMode?.newValue,
      }).selectionMode;
    }
  });
  const offMessage = adapter.messaging.onMessage?.((message) => {
    if (message?.type === MESSAGE_TYPES.TOGGLE_TRANSLATE)
      return { ok: true, enabled: toggle() };
    if (message?.type === MESSAGE_TYPES.TRANSLATE_SELECTION)
      void translateSelection(message?.selectionText);
    if (message?.type === MESSAGE_TYPES.SPEAK_SELECTION)
      void speakSelection(message?.selectionText);
    return { ok: true };
  });

  function destroy() {
    selSeq += 1;
    clearSelectionPopover(doc);
    stopSpeech();
    batchQueue.disable();
    stopObs();
    closePort();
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
