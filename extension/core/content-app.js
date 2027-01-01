import { assertContentAdapter } from "./adapter.js";
import { closeAudioContext } from "./audio-player.js";
import { createBatchQueue, INTERSECTION_ROOT_MARGIN } from "./batch-queue.js";
import { createScanScheduler } from "./content/scan-scheduler.js";
import { createSelectionActions } from "./content/selection-actions.js";
import { createContentStreamClient } from "./content/stream-client.js";
import { resolveUiLocale } from "./i18n-runtime.js";
import {
  DEFAULT_CONTENT_PREFS,
  MESSAGE_TYPES,
  matchesShortcut,
  normalizeContentPrefs,
  PAGE_STATUS,
} from "./protocol-constants.js";
import {
  applyTargetScript,
  clearErrorBanner,
  HIDDEN_CLASS,
  injectStyles,
  renderTranslation,
  showErrorBanner,
  syncDisplayState,
} from "./renderer.js";
import {
  clearSelectionPopover,
  clearTranslationProgressBar,
  showTranslationProgressBar,
} from "./selection-popover.js";
import { resolveSiteAutoTranslate } from "./site-rules.js";

const STATE_ATTR = "data-pi-trans-state";
const isFn = (v) => typeof v === "function";
const has = Object.hasOwn;
const normPref = (k, v) => normalizeContentPrefs({ [k]: v })[k];
const attr = (el, k) => el?.getAttribute?.(k);
const safeCall = (fn) => {
  try {
    fn?.();
  } catch {}
};

export function initContentApp(adapter, rootDocument, deps = {}) {
  assertContentAdapter(adapter);
  const doc = rootDocument;

  const prefs = normalizeContentPrefs(DEFAULT_CONTENT_PREFS);
  const loc = () => resolveUiLocale(prefs.targetLang);
  let enabled = false;
  let hasActivated = false;
  let uiInjected = false;
  let destroyed = false;
  let initSettled = false;
  const storageUpdatedKeys = new Set();
  let progressShown = false;
  let pageErrorInPass = false;
  let finishTimer = null;
  let lastReportedStatus = null;
  let hasReportedNonIdle = false;

  const streamClient = createContentStreamClient({
    adapter,
    getLocale: loc,
    onStylesUpdated: () => {
      if (uiInjected) injectStyles(doc, true);
    },
  });
  const { sendBg, streamBatch, streamFollowUp, closePort, ensureCopyLoaded } =
    streamClient;

  function reportPageStatus(status) {
    if (status === PAGE_STATUS.IDLE && !hasReportedNonIdle) return;
    if (status === lastReportedStatus) return;
    if (status !== PAGE_STATUS.IDLE) hasReportedNonIdle = true;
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

  function ensureUiInjected() {
    if (uiInjected) return;
    uiInjected = true;
    injectStyles(doc);
    applyTargetScript(doc, prefs.targetLang);
  }

  function showProgressBar() {
    if (progressShown) return;
    progressShown = true;
    const render = () => {
      if (!progressShown || destroyed || !enabled) return;
      ensureUiInjected();
      showTranslationProgressBar(doc, {
        locale: loc(),
        onStop: () => {
          stopTranslation();
        },
      });
    };
    if (streamClient.hasCopyForCurrentLocale()) render();
    else void ensureCopyLoaded().then(render);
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
      if (scheduler.isBusy()) return;
      if (typeof batchQueue.isIdle === "function" && !batchQueue.isIdle()) {
        return;
      }
      finishPassUi();
    }, 120);
  }

  const setHidden = (hide) => {
    doc?.documentElement?.classList?.[hide ? "add" : "remove"]?.(HIDDEN_CLASS);
    syncDisplayState(doc);
  };

  const openOpt = {
    onOpenOptions: () => {
      const r = sendBg({ type: MESSAGE_TYPES.OPEN_OPTIONS });
      r?.catch?.(() => {});
      return r;
    },
  };

  const batchQueue = createBatchQueue({
    translateBatch: (texts) =>
      sendBg({ type: MESSAGE_TYPES.TRANSLATE_BATCH, texts }),
    translateBatchStream: isFn(adapter.messaging.openPort) ? streamBatch : null,
    getLocale: loc,
    onRender: (el, orig, tr, opts) => {
      if (!el || el.isConnected === false) return null;
      if (scheduler.isPendingDirty(el)) {
        scheduler.clearPendingDirty(el);
        el.removeAttribute?.(STATE_ATTR);
        scheduler.unobs(el);
        if (enabled) scheduler.tryEnq(el, "normal");
        return null;
      }
      const rendered = renderTranslation(el, orig, tr, {
        ...opts,
        verifyLiveText: true,
      });
      if (
        rendered === null &&
        enabled &&
        !attr(el, STATE_ATTR) &&
        el.isConnected !== false
      ) {
        scheduler.unobs(el);
        scheduler.tryEnq(el, "normal");
      }
      return rendered;
    },
    onError: (e) => {
      const display = () => {
        if (destroyed) return;
        ensureUiInjected();
        showErrorBanner(doc, e, { locale: loc(), ...openOpt });
      };
      if (streamClient.hasCopyForCurrentLocale()) display();
      else void ensureCopyLoaded().then(display);
      recordPassError(Boolean(e?.fatal));
    },
    onCircuitBreak: () => {
      scheduler.stopObs();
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

  const scheduler = createScanScheduler({
    doc,
    deps,
    batchQueue,
    isEnabled: () => enabled,
    getTargetLang: () => prefs.targetLang,
    intersectionRootMargin: INTERSECTION_ROOT_MARGIN,
    onSettled: scheduleFinishCheck,
  });

  const start = () => {
    void ensureCopyLoaded().then(() => {
      if (!destroyed && enabled) ensureUiInjected();
    });
    ensureUiInjected();
    clearErrorBanner(doc);
    setHidden(false);
    beginPassUi();
    if (!enabled) {
      enabled = true;
      batchQueue.enable();
    }
    hasActivated = true;
    scheduler.startObs();
    if (initSettled) {
      scheduler.scanDoc();
    } else {
      void ready.then(() => {
        if (enabled) scheduler.scanDoc();
      });
    }
    scheduleFinishCheck();
    return true;
  };

  function stopTranslation() {
    enabled = false;
    clearFinishTimer();
    scheduler.cancelPendingScans();
    scheduler.resetPendingDirty();
    batchQueue.disable();
    scheduler.stopObs();
    closePort();
    hideProgressBar();
    reportPageStatus(PAGE_STATUS.IDLE);
    return true;
  }

  const hide = (keep = false) => {
    clearFinishTimer();
    batchQueue.disable();
    scheduler.stopObs();
    closePort();
    enabled = false;
    hideProgressBar();
    reportPageStatus(PAGE_STATUS.IDLE);
    if (!keep) setHidden(true);
    return false;
  };
  const toggle = () => (enabled ? hide() : start());
  const applyPrefs = (c) => {
    for (const k of Object.keys(DEFAULT_CONTENT_PREFS)) {
      if (storageUpdatedKeys.has(k)) continue;
      prefs[k] = c[k];
      if (k === "targetLang" && uiInjected) {
        applyTargetScript(doc, prefs.targetLang);
      }
    }
  };

  function shouldAutoTranslatePage() {
    let host = "";
    try {
      const location = doc?.defaultView?.location;
      const raw = location?.hostname || location?.host || "";
      host = typeof raw === "string" ? raw : "";
    } catch {}
    return resolveSiteAutoTranslate(host, {
      allow: prefs.autoTranslateAllowlist,
      block: prefs.autoTranslateBlocklist,
    });
  }

  const ready = (async () => {
    try {
      applyPrefs(
        normalizeContentPrefs(await adapter.storage.get(DEFAULT_CONTENT_PREFS)),
      );
    } catch {
      // Keep default prefs if storage read fails.
    } finally {
      initSettled = true;
    }
    if (!destroyed && !enabled && shouldAutoTranslatePage()) {
      start();
    }
  })();

  const selectionActions = createSelectionActions({
    doc,
    prefs,
    getLocale: loc,
    isInitSettled: () => initSettled,
    waitReady: () => ready,
    ensureCopyLoaded,
    ensureUiInjected,
    sendBg,
    streamFollowUp,
    openOpt,
  });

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
    if (match(prefs.shortcutTogglePage)) {
      e.preventDefault?.();
      toggle();
      return;
    }
    const hT = match(prefs.shortcutTranslateSelection);
    const hS = !hT && match(prefs.shortcutSpeakSelection);
    if (!hT && !hS) return;
    const text = selectionActions.readSelText();
    if (!text) return;
    e.preventDefault?.();
    if (hT) void selectionActions.transSel(text);
    else void selectionActions.speakSel(text);
  };
  doc.addEventListener?.("keydown", onKey);

  const offStorage = adapter.storage.onChanged?.((ch) => {
    if (!ch || typeof ch !== "object") return;
    for (const k of Object.keys(DEFAULT_CONTENT_PREFS)) {
      if (!has(ch, k)) continue;
      const next = normPref(k, ch[k]?.newValue);
      storageUpdatedKeys.add(k);
      if (k !== "targetLang") {
        prefs[k] = next;
        continue;
      }
      if (next !== prefs.targetLang) {
        prefs.targetLang = next;
        if (uiInjected || enabled) {
          void ensureCopyLoaded(true);
        } else {
          streamClient.invalidateCopy();
        }
        if (uiInjected) applyTargetScript(doc, prefs.targetLang);
        scheduler.cancelPendingScans();
        scheduler.resetPendingDirty();
        batchQueue.disable();
        closePort();
        scheduler.clearAllTranslations();
        if (enabled) {
          batchQueue.enable();
          beginPassUi();
          scheduler.scanDoc();
          scheduleFinishCheck();
        }
      }
    }
  });
  const offMessage = adapter.messaging.onMessage?.((m) => {
    const t = m?.type;
    if (t === MESSAGE_TYPES.TOGGLE_TRANSLATE)
      return { ok: true, enabled: toggle() };
    if (t === MESSAGE_TYPES.TRANSLATE_SELECTION) {
      void selectionActions.transSel(m.selectionText);
      return { ok: true };
    }
    if (t === MESSAGE_TYPES.SPEAK_SELECTION) {
      void selectionActions.speakSel(m.selectionText);
      return { ok: true };
    }
    return undefined;
  });

  function destroy() {
    destroyed = true;
    selectionActions.cancelSelection();
    clearFinishTimer();
    hideProgressBar();
    clearSelectionPopover(doc);
    clearErrorBanner(doc);
    selectionActions.stopSpeech();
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
