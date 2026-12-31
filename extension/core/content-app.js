import { assertContentAdapter } from "./adapter.js";
import {
  closeAudioContext,
  playBase64Audio,
  unlockAudioContext,
} from "./audio-player.js";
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
  isPotentialTranslationCandidate,
  MAX_SEGMENT_CHARS,
  shouldTranslateElement,
  splitLongSegment,
} from "./dom-extractor.js";
import {
  getContentMessages,
  resolveUiLocale,
  setContentMessages,
} from "./i18n-runtime.js";
import {
  DEFAULT_CONTENT_PREFS,
  isStudySelectionCandidate,
  MESSAGE_TYPES,
  matchesShortcut,
  normalizeContentPrefs,
  PAGE_STATUS,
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
  pruneDisconnectedHosts,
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
  clearTranslationProgressBar,
  showSelectionPopover,
  showSpeechBar,
  showTranslationProgressBar,
} from "./selection-popover.js";
import { resolveSiteAutoTranslate } from "./site-rules.js";

const OWN_SEL =
  ".pi-trans-node, .pi-trans-error-banner, .pi-trans-selection-popover, .pi-trans-speech-bar, .pi-trans-progress-bar, #pi-pure-trans-style, #pi-pure-trans-shadow-state";
const OBS_CFG = { childList: true, subtree: true, characterData: true };
const MUTATION_MAX_WAIT_MS = 1500;
const SCAN_SLICE_BUDGET_MS = 50;
const SCAN_SLICE_MAX_ITEMS = 100;
const HOST_PRUNE_INTERVAL_MS = 15_000;
const isFn = (v) => typeof v === "function";
const toArr = (v) => Array.from(v ?? []);
const has = Object.hasOwn;
const normPref = (k, v) => normalizeContentPrefs({ [k]: v })[k];
const attr = (el, k) => el?.getAttribute?.(k);
const setAttr = (el, k, v) => el?.setAttribute?.(k, v);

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

function dedupeRoots(roots) {
  if (roots.length <= 1) return roots;
  const set = new Set(roots);
  return roots.filter((el) => {
    for (let cur = el?.parentElement; cur; cur = cur.parentElement) {
      if (set.has(cur)) return false;
    }
    return true;
  });
}

export function initContentApp(adapter, rootDocument, deps = {}) {
  assertContentAdapter(adapter);
  const doc = rootDocument;

  const sendBg = (m) => adapter.messaging.sendToBackground(m);
  const initialPrefs = normalizeContentPrefs(DEFAULT_CONTENT_PREFS);
  let targetLang = initialPrefs.targetLang;
  let selMode = initialPrefs.selectionMode;
  let keyPage = initialPrefs.shortcutTogglePage;
  let keyTrans = initialPrefs.shortcutTranslateSelection;
  let keySpeak = initialPrefs.shortcutSpeakSelection;
  let ttsEnabled = initialPrefs.ttsEnabled;
  let popupWidth = initialPrefs.selectionPopupWidth;
  let popupHeight = initialPrefs.selectionPopupHeight;
  let popupChatWidth = initialPrefs.selectionChatWidth;
  let autoTranslateAllowlist = initialPrefs.autoTranslateAllowlist;
  let autoTranslateBlocklist = initialPrefs.autoTranslateBlocklist;
  const loc = () => resolveUiLocale(targetLang);
  const getCopy = () => getContentMessages(loc());
  let enabled = false;
  let hasActivated = false;
  let uiInjected = false;
  let destroyed = false;

  let io = null;
  let mo = null;
  let mutTimer = null;
  let mutFirstAt = 0;
  let fullScan = false;
  const mutRoots = new Set();
  const rechecks = new Set();
  let pendingDirty = new WeakSet();
  const shadowObs = new Map();
  let obsEls = new WeakSet();
  let initSettled = false;
  const scanSliceBudgetMs =
    typeof deps.scanSliceBudgetMs === "number" && deps.scanSliceBudgetMs > 0
      ? deps.scanSliceBudgetMs
      : SCAN_SLICE_BUDGET_MS;
  let scanJobs = [];
  let scanScheduled = false;
  let scanRunning = false;
  let scanIdleHandle = null;
  let scanEpoch = 0;
  let lastHostPruneAt = 0;
  const storageUpdatedKeys = new Set();

  let streamPort = null;
  let streamSeq = 0;
  let selSeq = 0;
  let ttsSeq = 0;
  let stopTts = null;
  let speechStateCallback = null;
  const streams = new Map();
  let progressShown = false;
  let pageErrorInPass = false;
  let finishTimer = null;
  let lastReportedStatus = null;

  function reportPageStatus(status) {
    if (status === lastReportedStatus) return;
    lastReportedStatus = status;
    try {
      const pending = sendBg({
        type: MESSAGE_TYPES.REPORT_PAGE_STATUS,
        status,
      });
      pending?.catch?.(() => {});
    } catch {}
  }

  function clearFinishTimer() {
    if (finishTimer !== null) clearTimeout(finishTimer);
    finishTimer = null;
  }

  function showProgressBar() {
    if (progressShown) return;
    progressShown = true;
    ensureUiInjected();
    showTranslationProgressBar(doc, {
      locale: loc(),
      onStop: () => {
        stopTranslation();
      },
    });
  }

  function hideProgressBar() {
    if (!progressShown) return;
    progressShown = false;
    clearTranslationProgressBar(doc);
  }

  function beginPassUi() {
    clearFinishTimer();
    pageErrorInPass = false;
    showProgressBar();
    reportPageStatus(PAGE_STATUS.BUSY);
  }

  function finishPassUi() {
    clearFinishTimer();
    hideProgressBar();
    if (enabled && !pageErrorInPass) {
      reportPageStatus(PAGE_STATUS.DONE);
    } else if (pageErrorInPass) {
      reportPageStatus(PAGE_STATUS.ERROR);
    }
  }

  function recordPassError(fatal = false) {
    pageErrorInPass = true;
    reportPageStatus(PAGE_STATUS.ERROR);
    if (fatal) {
      clearFinishTimer();
      hideProgressBar();
    }
  }

  function scheduleFinishCheck() {
    if (!enabled) return;
    clearFinishTimer();
    finishTimer = setTimeout(() => {
      finishTimer = null;
      if (!enabled) return;
      if (scanRunning || scanScheduled || scanJobs.length > 0) return;
      if (typeof batchQueue.isIdle === "function" && !batchQueue.isIdle()) {
        return;
      }
      finishPassUi();
    }, 120);
  }

  function ensureUiInjected() {
    if (uiInjected) return;
    uiInjected = true;
    injectStyles(doc);
    applyTargetScript(doc, targetLang);
  }

  const failStreams = (pred, error) => {
    for (const [id, e] of toArr(streams.entries())) {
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
      if (m.type === STREAM_EVENT_TYPES.STATUS) {
        e.onStatus?.({ phase: m.phase, query: m.query });
      } else if (m.type === STREAM_EVENT_TYPES.ITEM) {
        if (
          Array.isArray(e.translations) &&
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
        e.resolve(
          e.followUp
            ? {
                ok: true,
                answer: m.answer,
                webSearch: m.webSearch ?? null,
              }
            : { ok: true, translations: e.translations, meta: m.meta },
        );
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
    const p = new Promise((r) => {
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
      return p;
    } catch {
      streams.delete(requestId);
      if (streamPort === port) streamPort = null;
      safeCall(() => port.disconnect?.());
      return null;
    }
  }

  function streamBatch(texts, { onItem } = {}) {
    for (let i = 0; i < 2; i += 1) {
      const port = getPort();
      if (!port) break;
      const p = postPort(port, texts, onItem);
      if (p) return p;
    }
    return sendBg({ type: MESSAGE_TYPES.TRANSLATE_BATCH, texts });
  }

  function postFollowUp(port, message, onProgress) {
    const requestId = `fu-${++streamSeq}`;
    let resolve;
    const p = new Promise((r) => {
      resolve = r;
    });
    streams.set(requestId, {
      port,
      followUp: true,
      onStatus: onProgress,
      resolve,
    });
    try {
      port.postMessage({ ...message, requestId });
      return p;
    } catch {
      streams.delete(requestId);
      if (streamPort === port) streamPort = null;
      safeCall(() => port.disconnect?.());
      return null;
    }
  }

  function streamFollowUp(message, onProgress) {
    for (let i = 0; i < 2; i += 1) {
      const port = getPort();
      if (!port) break;
      const p = postFollowUp(port, message, onProgress);
      if (p) return p;
    }
    return sendBg(message);
  }

  const setHidden = (hide) => {
    doc?.documentElement?.classList?.[hide ? "add" : "remove"]?.(HIDDEN_CLASS);
    syncDisplayState(doc);
  };

  function stopObs() {
    if (mutTimer !== null) clearTimeout(mutTimer);
    mutTimer = null;
    mutFirstAt = 0;
    mutRoots.clear();
    rechecks.clear();
    pendingDirty = new WeakSet();
    fullScan = false;
    cancelPendingScans();
    safeCall(() => io?.disconnect?.());
    safeCall(() => mo?.disconnect?.());
    io = mo = null;
    for (const o of shadowObs.values()) safeCall(() => o?.disconnect?.());
    shadowObs.clear();
    obsEls = new WeakSet();
  }

  function unobs(el) {
    if (!el) return;
    obsEls.delete(el);
    safeCall(() => io?.unobserve?.(el));
  }

  function enqBlock(el, priority) {
    const { plainText, sendText, slots, skip } = extractTaggedBlock(el);
    if (skip) {
      setAttr(el, "data-pi-trans-state", "done");
      setAttr(el, "data-pi-trans-src", computeTextSignature(plainText));
      return false;
    }
    return sendText
      ? batchQueue.enqueueElement(el, sendText, { priority, plainText, slots })
      : false;
  }

  const tryEnq = (el, priority = "normal") =>
    !enabled || !el || !shouldTranslateElement(el, { targetLang })
      ? false
      : enqBlock(el, priority);

  const getCtor = (n) => deps[n] ?? doc?.defaultView?.[n] ?? globalThis[n];

  function processScanCandidate(el, epoch) {
    if (!enabled || epoch !== scanEpoch) return;
    if (!el || obsEls.has(el)) return;
    const st = attr(el, "data-pi-trans-state");
    if (st === "pending" || st === "done") return;
    if (io) {
      if (!isPotentialTranslationCandidate(el, { targetLang })) return;
      obsEls.add(el);
      try {
        io.observe?.(el);
        return;
      } catch {
        obsEls.delete(el);
      }
    }
    if (!shouldTranslateElement(el, { targetLang })) return;
    enqBlock(el, isInView(el, doc) ? "high" : "normal");
  }

  function requestScanIdle(cb) {
    const win = doc?.defaultView;
    const ric =
      deps.requestIdleCallback ??
      win?.requestIdleCallback ??
      globalThis.requestIdleCallback;
    if (isFn(ric)) {
      try {
        return { kind: "idle", id: ric(cb, { timeout: 50 }) };
      } catch {}
    }
    const setT = deps.setTimeout ?? globalThis.setTimeout;
    return { kind: "timeout", id: setT(cb, 0) };
  }

  function cancelScanIdle(handle) {
    if (!handle) return;
    if (handle.kind === "idle") {
      const win = doc?.defaultView;
      const cic =
        deps.cancelIdleCallback ??
        win?.cancelIdleCallback ??
        globalThis.cancelIdleCallback;
      try {
        cic?.(handle.id);
      } catch {}
    } else {
      const clearT = deps.clearTimeout ?? globalThis.clearTimeout;
      try {
        clearT?.(handle.id);
      } catch {}
    }
  }

  function cancelPendingScans() {
    scanEpoch += 1;
    scanJobs = [];
    scanScheduled = false;
    if (scanIdleHandle) {
      cancelScanIdle(scanIdleHandle);
      scanIdleHandle = null;
    }
  }

  function obsShadow(sr) {
    if (!sr || shadowObs.has(sr)) return;
    registerShadowRoot(doc, sr);
    const MO = getCtor("MutationObserver");
    if (!isFn(MO)) {
      shadowObs.set(sr, null);
      return;
    }
    try {
      const obs = new MO(onMut);
      obs.observe(sr, OBS_CFG);
      shadowObs.set(sr, obs);
    } catch {}
  }

  function visitShadowHost(el, seen, epoch) {
    if (!enabled || epoch !== scanEpoch) return;
    const sr = el?.shadowRoot;
    if (!sr || seen.has(sr) || isOwn(el)) return;
    seen.add(sr);
    const isNew = !shadowObs.has(sr);
    obsShadow(sr);
    if (isNew) enqueueScanRoot(sr, seen, epoch);
  }

  function runScanJobs() {
    if (!enabled || scanRunning) return;
    const epoch = scanEpoch;
    scanRunning = true;
    const startedAt = Date.now();
    let processed = 0;
    let yielded = false;
    try {
      while (enabled && epoch === scanEpoch && scanJobs.length) {
        const job = scanJobs[0];
        if (!job || job.epoch !== scanEpoch) {
          scanJobs.shift();
          continue;
        }
        if (job.type === "candidates") {
          while (job.index < job.items.length) {
            processScanCandidate(job.items[job.index++], epoch);
            processed += 1;
            if (
              processed >= SCAN_SLICE_MAX_ITEMS ||
              Date.now() - startedAt >= scanSliceBudgetMs
            ) {
              yielded = true;
              break;
            }
          }
          if (yielded) break;
          scanJobs.shift();
          continue;
        }
        if (job.type === "shadowWalker") {
          let cur = null;
          try {
            cur = job.walker.nextNode();
          } catch {
            cur = null;
          }
          if (!cur) {
            scanJobs.shift();
            continue;
          }
          visitShadowHost(cur, job.seenSr, epoch);
          processed += 1;
          if (
            processed >= SCAN_SLICE_MAX_ITEMS ||
            Date.now() - startedAt >= scanSliceBudgetMs
          ) {
            yielded = true;
            break;
          }
          continue;
        }
        if (job.type === "shadowList") {
          while (job.index < job.items.length) {
            const cur = job.items[job.index++];
            if (cur?.shadowRoot) visitShadowHost(cur, job.seenSr, epoch);
            processed += 1;
            if (
              processed >= SCAN_SLICE_MAX_ITEMS ||
              Date.now() - startedAt >= scanSliceBudgetMs
            ) {
              yielded = true;
              break;
            }
          }
          if (yielded) break;
          scanJobs.shift();
          continue;
        }
        scanJobs.shift();
      }
    } finally {
      scanRunning = false;
    }
    if (yielded && enabled && epoch === scanEpoch && scanJobs.length > 0) {
      requestScanSlice(epoch);
    } else if (enabled && epoch === scanEpoch) {
      scheduleFinishCheck();
    }
  }

  function requestScanSlice(epoch = scanEpoch) {
    if (!enabled || scanScheduled || scanRunning || scanJobs.length === 0) {
      return;
    }
    scanScheduled = true;
    scanIdleHandle = requestScanIdle(() => {
      scanScheduled = false;
      scanIdleHandle = null;
      if (!enabled || epoch !== scanEpoch) return;
      runScanJobs();
    });
  }

  function enqueueScanRoot(
    root,
    seenSr = new Set(),
    epoch = scanEpoch,
    priority = "normal",
  ) {
    if (
      !enabled ||
      epoch !== scanEpoch ||
      !root ||
      root.isConnected === false ||
      isOwn(root)
    ) {
      return;
    }
    const jobs = [];
    const candidates = collectTranslatableElements(root);
    if (candidates.length > 0) {
      jobs.push({ type: "candidates", items: candidates, index: 0, epoch });
    }
    const rootShadow = root.shadowRoot;
    if (rootShadow && !seenSr.has(rootShadow) && !isOwn(root)) {
      seenSr.add(rootShadow);
      const isNew = !shadowObs.has(rootShadow);
      obsShadow(rootShadow);
      if (isNew) enqueueScanRoot(rootShadow, seenSr, epoch, priority);
    }
    let walker = null;
    if (isFn(doc?.createTreeWalker)) {
      try {
        walker = doc.createTreeWalker(root, 1 /* SHOW_ELEMENT */);
      } catch {
        walker = null;
      }
    }
    if (walker) {
      jobs.push({ type: "shadowWalker", walker, seenSr, epoch });
    } else if (isFn(root.querySelectorAll)) {
      jobs.push({
        type: "shadowList",
        items: toArr(root.querySelectorAll("*")),
        index: 0,
        seenSr,
        epoch,
      });
    }
    if (jobs.length > 0) {
      if (priority === "high") scanJobs.unshift(...jobs);
      else scanJobs.push(...jobs);
    }
    if (!scanRunning) runScanJobs();
  }

  function scanTree(root, seenSr = new Set(), priority = "normal") {
    enqueueScanRoot(root, seenSr, scanEpoch, priority);
  }

  const scanDoc = () => enabled && isFn(doc?.querySelectorAll) && scanTree(doc);

  function clearAllTranslations() {
    const clearIn = (root) => {
      if (!isFn(root?.querySelectorAll)) return;
      for (const el of toArr(root.querySelectorAll("[data-pi-trans-state]"))) {
        clearElementTranslation(el);
        unobs(el);
      }
    };
    clearIn(doc);
    for (const sr of shadowObs.keys()) clearIn(sr);
  }

  function qMut(el) {
    if (!el || isOwn(el)) return false;
    const doneHost = el.closest?.("[data-pi-trans-state='done']");
    if (doneHost && !isOwn(doneHost)) {
      rechecks.add(doneHost);
      return true;
    }
    const pendingHost = el.closest?.("[data-pi-trans-state='pending']");
    if (pendingHost && !isOwn(pendingHost)) {
      pendingDirty.add(pendingHost);
      return true;
    }
    mutRoots.add(el);
    return true;
  }

  function flushMutations() {
    mutTimer = null;
    mutFirstAt = 0;
    if (!enabled) return;

    const fs = fullScan;
    const now = Date.now();
    // Periodically prune detached shadow observers and replaced hosts on long-lived SPAs.
    if (fs || now - lastHostPruneAt >= HOST_PRUNE_INTERVAL_MS) {
      lastHostPruneAt = now;
      for (const [sr, obs] of toArr(shadowObs.entries())) {
        if (sr.host?.isConnected === false) {
          safeCall(() => obs?.disconnect?.());
          shadowObs.delete(sr);
        }
      }
      pruneDisconnectedHosts(doc);
    }
    const rc = toArr(rechecks);
    const rt = toArr(mutRoots);
    fullScan = false;
    rechecks.clear();
    mutRoots.clear();
    for (const h of rc) {
      if (
        !h ||
        h.isConnected === false ||
        attr(h, "data-pi-trans-state") !== "done"
      ) {
        continue;
      }
      const had = restoreHostDirectText(h);
      if (
        computeTextSignature(extractBlockText(h)) !==
        attr(h, "data-pi-trans-src")
      ) {
        clearElementTranslation(h);
        unobs(h);
        rt.push(h);
      } else if (had) {
        syncHostReplaceText(doc, h);
      }
    }
    if (fs) scanDoc();
    else {
      for (const root of dedupeRoots(rt)) scanTree(root, new Set(), "high");
    }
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
        const add = toArr(r.addedNodes);
        const rem = toArr(r.removedNodes);
        if (!add.length && !rem.length) continue;
        let ext = false;
        for (const n of add) {
          if (!n || isOwn(n)) continue;
          ext = true;
          if (n.nodeType === 3) {
            if (r.target && !isOwn(r.target)) qMut(r.target);
          } else if (n.nodeType !== 8) {
            qMut(n);
          }
        }
        if (!ext && rem.some((n) => n && !isOwn(n))) ext = true;
        if (ext && qMut(r.target)) rel = true;
      }
      if (!rel && !fullScan && !rechecks.size) return;
    }
    const now = Date.now();
    if (mutFirstAt === 0) mutFirstAt = now;
    const elapsed = now - mutFirstAt;
    if (mutTimer !== null) clearTimeout(mutTimer);
    if (elapsed >= MUTATION_MAX_WAIT_MS) {
      flushMutations();
      return;
    }
    const delay = Math.min(
      MUTATION_DEBOUNCE_MS,
      Math.max(0, MUTATION_MAX_WAIT_MS - elapsed),
    );
    mutTimer = setTimeout(flushMutations, delay);
  }

  function startObs() {
    const IO = getCtor("IntersectionObserver");
    const MO = getCtor("MutationObserver");
    if (!io && isFn(IO)) {
      try {
        io = new IO(
          (entries) => {
            const vh =
              doc?.defaultView?.innerHeight ??
              doc?.documentElement?.clientHeight ??
              0;
            const hi = [];
            const lo = [];
            for (const en of entries || []) {
              if (!enabled || en?.isIntersecting === false) continue;
              const t = en?.target ?? en;
              if (!t) continue;
              const st = attr(t, "data-pi-trans-state");
              if (st !== "pending" && st !== "done") {
                const r = en?.boundingClientRect;
                ((r && vh > 0 ? r.bottom >= 0 && r.top <= vh : isInView(t, doc))
                  ? hi
                  : lo
                ).push(t);
              }
              unobs(t);
            }
            for (const t of hi) tryEnq(t, "high");
            for (const t of lo) tryEnq(t, "normal");
          },
          { rootMargin: INTERSECTION_ROOT_MARGIN },
        );
      } catch {
        io = null;
      }
    }
    if (!mo && isFn(MO)) {
      try {
        mo = new MO(onMut);
        const target = doc?.body || doc?.documentElement;
        if (target) mo.observe(target, OBS_CFG);
      } catch {
        mo = null;
      }
    }
  }

  function openOpts() {
    const r = sendBg({ type: MESSAGE_TYPES.OPEN_OPTIONS });
    r?.catch?.(() => {});
    return r;
  }

  const openOpt = { onOpenOptions: openOpts };
  const toErrPayload = (r) => ({
    status: "error",
    code: r?.code || "UPSTREAM_ERROR",
    text: r?.error || getCopy().errorDefaultMessage,
  });
  const readSelText = (rawText) => {
    let t = typeof rawText === "string" ? rawText.trim() : "";
    if (!t) {
      try {
        let root = doc;
        let active = doc?.activeElement;
        for (let d = 0; d < 6 && active?.shadowRoot; d += 1) {
          root = active.shadowRoot;
          active = root.activeElement;
        }
        const shadowSel =
          root !== doc && isFn(root?.getSelection) ? root.getSelection() : null;
        t = String(
          shadowSel?.toString?.() ||
            doc?.defaultView?.getSelection?.()?.toString?.() ||
            "",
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
    const cb = speechStateCallback;
    speechStateCallback = null;
    if (cb) {
      try {
        cb("idle");
      } catch {}
    }
  }

  async function speakSel(rawText, opts = {}) {
    ensureUiInjected();
    const inline = opts?.inline === true;
    const onState = typeof opts?.onState === "function" ? opts.onState : null;
    stopSpeech();
    const id = ttsSeq;
    const win = doc?.defaultView ?? globalThis;
    const bar = (p, extra) =>
      showSpeechBar(doc, p, {
        locale: loc(),
        onStop: stopSpeech,
        ...extra,
      });
    const notifyState = (state) => {
      if (!inline || !onState) return;
      try {
        onState(state);
      } catch {}
    };
    const finishInline = () => {
      if (id !== ttsSeq) return;
      if (speechStateCallback === onState) speechStateCallback = null;
      notifyState("idle");
    };
    if (inline) {
      speechStateCallback = onState;
      notifyState("loading");
    }
    const text = readSelText(rawText);
    if (!initSettled) {
      await ready;
      if (id !== ttsSeq) return { ok: false, code: "STALE" };
    }
    if (!text) {
      finishInline();
      bar({ status: "error", text: getCopy().selSpeakEmpty }, openOpt);
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    const ctx = unlockAudioContext(win);
    if (!inline) bar({ status: "loading" });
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
      finishInline();
      bar(toErrPayload(err), openOpt);
      return err;
    }
    try {
      let ended = false;
      let stop = null;
      stop = await playBase64Audio(win, r.audioBase64, {
        ctx,
        isAborted: () => id !== ttsSeq,
        onEnded: () => {
          ended = true;
          if (id === ttsSeq) {
            stopTts = null;
            clearSpeechBar(doc);
            const cb = speechStateCallback;
            speechStateCallback = null;
            if (cb) {
              try {
                cb("idle");
              } catch {}
            }
          }
        },
      });
      if (id !== ttsSeq) {
        safeCall(stop);
        return { ok: false, code: "STALE" };
      }
      if (!ended) {
        stopTts = stop;
        if (inline) notifyState("playing");
        else bar({ status: "playing" });
      }
      return { ok: true };
    } catch (e) {
      if (id !== ttsSeq) return { ok: false, code: "STALE" };
      finishInline();
      const msg = errOf(e);
      bar({ status: "error", code: "PLAYBACK_ERROR", text: msg }, openOpt);
      return { ok: false, code: "PLAYBACK_ERROR", error: msg };
    }
  }

  async function transSel(rawText) {
    ensureUiInjected();
    if (speechStateCallback) stopSpeech();
    const reqId = ++selSeq;
    const anchorRect = captureSelectionRect(doc);
    const pos = {};
    const popBaseActions = {
      locale: loc(),
      anchorRect,
      pos,
      popupSize: { width: popupWidth, height: popupHeight },
      chatWidth: popupChatWidth,
      onResizeEnd: (size) => {
        const next = normalizeContentPrefs({
          selectionPopupWidth: size.width,
          selectionPopupHeight: size.height,
          selectionChatWidth: size.chatWidth ?? popupChatWidth,
        });
        popupWidth = next.selectionPopupWidth;
        popupHeight = next.selectionPopupHeight;
        popupChatWidth = next.selectionChatWidth;
        const r = sendBg({
          type: MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE,
          width: popupWidth,
          height: popupHeight,
          chatWidth: popupChatWidth,
        });
        r?.catch?.(() => {});
      },
      onDismiss: () => {
        if (reqId === selSeq) selSeq += 1;
        if (speechStateCallback) stopSpeech();
      },
    };
    const showPop = (payload, extra) =>
      showSelectionPopover(doc, payload, {
        ...popBaseActions,
        ...extra,
      });
    const text = readSelText(rawText);
    const cand = text ? isStudySelectionCandidate(text) : false;
    const ctx = cand ? captureSelectionContext(doc, text) : "";
    if (!initSettled) {
      await ready;
      if (reqId !== selSeq) return { ok: false, code: "STALE" };
    }
    if (!text) {
      showPop({ status: "error", text: getCopy().selEmpty }, openOpt);
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    showPop({ status: "loading" });
    const isSt = selMode === SELECTION_MODES.STUDY && cand;
    let res;
    try {
      res = await sendBg(
        isSt
          ? {
              type: MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY,
              text,
              ...(ctx ? { context: ctx } : {}),
            }
          : {
              type: MESSAGE_TYPES.TRANSLATE_BATCH,
              texts: splitLongSegment(text, MAX_SEGMENT_CHARS),
              ...(selMode === SELECTION_MODES.STUDY
                ? { skipDictionary: true }
                : {}),
            },
      );
    } catch (e) {
      res = { ok: false, code: "UPSTREAM_ERROR", error: errOf(e) };
    }
    if (reqId !== selSeq) return { ok: false, code: "STALE" };
    if (!res?.ok) {
      const err = res || { ok: false, code: "UPSTREAM_ERROR" };
      showPop(toErrPayload(err), openOpt);
      return err;
    }
    const study = isSt ? (res.study ?? null) : null;
    const out =
      (isSt
        ? String(res.translation ?? "")
        : combineChunkResults(
            Array.isArray(res.translations) ? res.translations : [],
          )
      ).trim() || text;
    const fromDictionary = !isSt && Number(res?.meta?.dictionaryHits) > 0;
    showPop(
      {
        status: "ready",
        text: out,
        sourceText: text,
        ...(isSt ? { study } : {}),
        ...(fromDictionary ? { dictionary: true } : {}),
      },
      {
        ...(ttsEnabled
          ? {
              onSpeak: (speakOpts) =>
                speakSel(text, {
                  inline: true,
                  onState: speakOpts?.onState,
                }),
              onStopSpeak: stopSpeech,
            }
          : {}),
        ...(isSt
          ? {
              onFollowUp: async ({ question, history, onProgress }) => {
                let r;
                try {
                  r = await streamFollowUp(
                    {
                      type: MESSAGE_TYPES.FOLLOW_UP_STUDY,
                      text,
                      ...(ctx ? { context: ctx } : {}),
                      translation: out,
                      ...(study ? { study } : {}),
                      question,
                      history,
                    },
                    onProgress,
                  );
                } catch (e) {
                  r = { ok: false, code: "UPSTREAM_ERROR", error: errOf(e) };
                }
                if (!r?.ok) {
                  return {
                    ok: false,
                    code: r?.code || "UPSTREAM_ERROR",
                    error: r?.error || getCopy().errorDefaultMessage,
                  };
                }
                const answer =
                  typeof r.answer === "string" ? r.answer.trim() : "";
                if (!answer) {
                  return {
                    ok: false,
                    code: "UPSTREAM_ERROR",
                    error: getCopy().errorDefaultMessage,
                  };
                }
                return {
                  ok: true,
                  answer,
                  ...(r.webSearch && typeof r.webSearch === "object"
                    ? { webSearch: r.webSearch }
                    : {}),
                };
              },
            }
          : {}),
      },
    );
    return isSt
      ? { ok: true, translation: out, study }
      : { ok: true, translation: out };
  }

  const batchQueue = createBatchQueue({
    translateBatch: (texts) =>
      sendBg({ type: MESSAGE_TYPES.TRANSLATE_BATCH, texts }),
    translateBatchStream: isFn(adapter.messaging.openPort) ? streamBatch : null,
    getLocale: loc,
    onRender: (el, orig, tr, opts) => {
      if (!el || el.isConnected === false) return null;
      if (pendingDirty.has(el)) {
        pendingDirty.delete(el);
        el.removeAttribute?.("data-pi-trans-state");
        unobs(el);
        if (enabled) tryEnq(el, "normal");
        return null;
      }
      const rendered = renderTranslation(el, orig, tr, {
        ...opts,
        verifyLiveText: true,
      });
      if (
        rendered === null &&
        enabled &&
        !attr(el, "data-pi-trans-state") &&
        el.isConnected !== false
      ) {
        unobs(el);
        tryEnq(el, "normal");
      }
      return rendered;
    },
    onError: (e) => {
      ensureUiInjected();
      showErrorBanner(doc, e, { locale: loc(), ...openOpt });
      recordPassError(Boolean(e?.fatal));
    },
    onCircuitBreak: () => {
      stopObs();
      closePort();
      enabled = false;
      clearFinishTimer();
      hideProgressBar();
      reportPageStatus(PAGE_STATUS.ERROR);
    },
    onBusy: () => {
      if (!enabled) return;
      showProgressBar();
      reportPageStatus(PAGE_STATUS.BUSY);
    },
    onIdle: () => {
      if (!enabled) return;
      scheduleFinishCheck();
    },
  });

  const start = () => {
    ensureUiInjected();
    clearErrorBanner(doc);
    setHidden(false);
    beginPassUi();
    if (!enabled) {
      enabled = true;
      batchQueue.enable();
    }
    hasActivated = true;
    startObs();
    if (initSettled) {
      scanDoc();
    } else {
      void ready.then(() => {
        if (enabled) scanDoc();
      });
    }
    scheduleFinishCheck();
    return true;
  };

  function stopTranslation() {
    enabled = false;
    clearFinishTimer();
    cancelPendingScans();
    pendingDirty = new WeakSet();
    batchQueue.disable();
    stopObs();
    closePort();
    hideProgressBar();
    reportPageStatus(PAGE_STATUS.IDLE);
    return true;
  }

  const hide = (keep = false) => {
    clearFinishTimer();
    batchQueue.disable();
    stopObs();
    closePort();
    enabled = false;
    hideProgressBar();
    reportPageStatus(PAGE_STATUS.IDLE);
    if (!keep) setHidden(true);
    return false;
  };
  const toggle = () => (enabled ? hide() : start());
  const applyPrefs = (c) => {
    if (!storageUpdatedKeys.has("targetLang")) {
      targetLang = c.targetLang;
      if (uiInjected) applyTargetScript(doc, targetLang);
    }
    if (!storageUpdatedKeys.has("selectionMode")) selMode = c.selectionMode;
    if (!storageUpdatedKeys.has("shortcutTogglePage"))
      keyPage = c.shortcutTogglePage;
    if (!storageUpdatedKeys.has("shortcutTranslateSelection"))
      keyTrans = c.shortcutTranslateSelection;
    if (!storageUpdatedKeys.has("shortcutSpeakSelection"))
      keySpeak = c.shortcutSpeakSelection;
    if (!storageUpdatedKeys.has("ttsEnabled")) ttsEnabled = c.ttsEnabled;
    if (!storageUpdatedKeys.has("selectionPopupWidth"))
      popupWidth = c.selectionPopupWidth;
    if (!storageUpdatedKeys.has("selectionPopupHeight"))
      popupHeight = c.selectionPopupHeight;
    if (!storageUpdatedKeys.has("selectionChatWidth"))
      popupChatWidth = c.selectionChatWidth;
    if (!storageUpdatedKeys.has("autoTranslateAllowlist"))
      autoTranslateAllowlist = c.autoTranslateAllowlist;
    if (!storageUpdatedKeys.has("autoTranslateBlocklist"))
      autoTranslateBlocklist = c.autoTranslateBlocklist;
  };

  function pageHostname() {
    try {
      const loc = doc?.defaultView?.location;
      const host = loc?.hostname || loc?.host || "";
      return typeof host === "string" ? host : "";
    } catch {
      return "";
    }
  }

  function shouldAutoTranslatePage() {
    return resolveSiteAutoTranslate(pageHostname(), {
      allow: autoTranslateAllowlist,
      block: autoTranslateBlocklist,
    });
  }

  const loadCopy = async () => {
    const wanted = loc();
    try {
      const res = await sendBg({
        type: MESSAGE_TYPES.GET_CONTENT_COPY,
        locale: wanted,
      });
      if (res?.ok && res.messages && typeof res.messages === "object") {
        setContentMessages(wanted, res.messages);
      }
    } catch {
      // Fall back to any previously loaded or fallback copy.
    }
  };

  const ready = (async () => {
    try {
      applyPrefs(
        normalizeContentPrefs(await adapter.storage.get(DEFAULT_CONTENT_PREFS)),
      );
      await loadCopy();
    } catch {
      // Keep default prefs if storage read fails.
    } finally {
      initSettled = true;
    }
    if (!destroyed) reportPageStatus(PAGE_STATUS.IDLE);
    if (!destroyed && !enabled && shouldAutoTranslatePage()) {
      start();
    }
  })();

  const isEditable = (n) =>
    Boolean(
      n &&
        (n.nodeType === undefined || n.nodeType === 1) &&
        (n.isContentEditable ||
          /^(?:INPUT|TEXTAREA|SELECT)$/.test(n.tagName || "") ||
          n.closest?.("[contenteditable]:not([contenteditable='false'])")),
    );
  const onKey = (e) => {
    if (
      !e ||
      e.defaultPrevented ||
      e.repeat ||
      e.isComposing ||
      e.key === "Dead" ||
      e.key === "Process" ||
      e.keyCode === 229
    ) {
      return;
    }
    const path = isFn(e.composedPath) ? e.composedPath() : [e.target];
    if (path.some(isEditable)) return;
    const isAltGr = Boolean(e.getModifierState?.("AltGraph"));
    const match = (combo) => {
      if (!combo) return false;
      if (isAltGr && combo.includes("Ctrl+Alt+")) return false;
      return matchesShortcut(e, combo);
    };
    if (match(keyPage)) {
      e.preventDefault?.();
      toggle();
      return;
    }
    const hT = match(keyTrans);
    const hS = !hT && match(keySpeak);
    if (!hT && !hS) return;
    const text = readSelText();
    if (!text) return;
    e.preventDefault?.();
    if (hT) void transSel(text);
    else void speakSel(text);
  };
  doc.addEventListener?.("keydown", onKey);

  const offStorage = adapter.storage.onChanged?.((ch) => {
    if (!ch || typeof ch !== "object") return;
    const g = (k) => normPref(k, ch[k]?.newValue);
    if (has(ch, "targetLang")) {
      const nextLang = g("targetLang");
      storageUpdatedKeys.add("targetLang");
      if (nextLang !== targetLang) {
        targetLang = nextLang;
        void loadCopy();
        if (uiInjected) applyTargetScript(doc, targetLang);
        cancelPendingScans();
        pendingDirty = new WeakSet();
        batchQueue.disable();
        closePort();
        clearAllTranslations();
        if (enabled) {
          batchQueue.enable();
          beginPassUi();
          scanDoc();
          scheduleFinishCheck();
        }
      }
    }
    if (has(ch, "selectionMode")) {
      storageUpdatedKeys.add("selectionMode");
      selMode = g("selectionMode");
    }
    if (has(ch, "shortcutTogglePage")) {
      storageUpdatedKeys.add("shortcutTogglePage");
      keyPage = g("shortcutTogglePage");
    }
    if (has(ch, "shortcutTranslateSelection")) {
      storageUpdatedKeys.add("shortcutTranslateSelection");
      keyTrans = g("shortcutTranslateSelection");
    }
    if (has(ch, "shortcutSpeakSelection")) {
      storageUpdatedKeys.add("shortcutSpeakSelection");
      keySpeak = g("shortcutSpeakSelection");
    }
    if (has(ch, "ttsEnabled")) {
      storageUpdatedKeys.add("ttsEnabled");
      ttsEnabled = g("ttsEnabled");
    }
    if (has(ch, "selectionPopupWidth")) {
      storageUpdatedKeys.add("selectionPopupWidth");
      popupWidth = g("selectionPopupWidth");
    }
    if (has(ch, "selectionPopupHeight")) {
      storageUpdatedKeys.add("selectionPopupHeight");
      popupHeight = g("selectionPopupHeight");
    }
    if (has(ch, "selectionChatWidth")) {
      storageUpdatedKeys.add("selectionChatWidth");
      popupChatWidth = g("selectionChatWidth");
    }
    if (has(ch, "autoTranslateAllowlist")) {
      storageUpdatedKeys.add("autoTranslateAllowlist");
      autoTranslateAllowlist = g("autoTranslateAllowlist");
    }
    if (has(ch, "autoTranslateBlocklist")) {
      storageUpdatedKeys.add("autoTranslateBlocklist");
      autoTranslateBlocklist = g("autoTranslateBlocklist");
    }
  });
  const offMessage = adapter.messaging.onMessage?.((m) => {
    const t = m?.type;
    if (t === MESSAGE_TYPES.TOGGLE_TRANSLATE)
      return { ok: true, enabled: toggle() };
    if (t === MESSAGE_TYPES.TRANSLATE_SELECTION) {
      void transSel(m.selectionText);
      return { ok: true };
    }
    if (t === MESSAGE_TYPES.SPEAK_SELECTION) {
      void speakSel(m.selectionText);
      return { ok: true };
    }
    return undefined;
  });

  function destroy() {
    destroyed = true;
    selSeq += 1;
    clearFinishTimer();
    hideProgressBar();
    clearSelectionPopover(doc);
    clearErrorBanner(doc);
    stopSpeech();
    closeAudioContext(doc?.defaultView ?? globalThis);
    hide(true);
    doc.removeEventListener?.("keydown", onKey);
    safeCall(offStorage);
    safeCall(offMessage);
  }

  return {
    toggle,
    stopTranslation,
    isEnabled: () => enabled,
    hasActivated: () => hasActivated,
    ready,
    destroy,
  };
}
