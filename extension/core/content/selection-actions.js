import { playBase64Audio, unlockAudioContext } from "../audio-player.js";
import { combineChunkResults } from "../batch-queue.js";
import { MAX_SEGMENT_CHARS, splitLongSegment } from "../dom-extractor.js";
import { getContentMessages } from "../i18n-runtime.js";
import {
  isStudySelectionCandidate,
  MESSAGE_TYPES,
  normalizeContentPrefs,
  SELECTION_MODES,
} from "../protocol-constants.js";
import {
  captureSelectionContext,
  captureSelectionRect,
  clearSpeechBar,
  showSelectionPopover,
  showSpeechBar,
} from "../selection-popover.js";

const isFn = (v) => typeof v === "function";
const safeCall = (fn) => {
  try {
    fn?.();
  } catch {}
};

export function createSelectionActions({
  doc,
  prefs,
  getLocale,
  isInitSettled,
  waitReady,
  ensureCopyLoaded,
  ensureUiInjected,
  sendBg,
  streamFollowUp,
  openOpt,
}) {
  const getCopy = () => getContentMessages(getLocale());
  const errOf = (e) =>
    e instanceof Error ? e.message : getCopy().errorDefaultMessage;
  const toErrPayload = (r) => ({
    status: "error",
    code: r?.code || "UPSTREAM_ERROR",
    text: r?.error || getCopy().errorDefaultMessage,
  });

  let selSeq = 0;
  let ttsSeq = 0;
  let stopTts = null;
  let speechStateCallback = null;

  function readSelText(rawText) {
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
  }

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
    const inline = opts?.inline === true;
    const onState = typeof opts?.onState === "function" ? opts.onState : null;
    stopSpeech();
    const id = ttsSeq;
    const win = doc?.defaultView ?? globalThis;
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
    const copyReady = ensureCopyLoaded();
    if (!isInitSettled()) {
      await waitReady();
      if (id !== ttsSeq) return { ok: false, code: "STALE" };
    }
    ensureUiInjected();
    const bar = (p, extra) =>
      showSpeechBar(doc, p, {
        locale: getLocale(),
        onStop: stopSpeech,
        ...extra,
      });
    if (!text) {
      await copyReady;
      if (id !== ttsSeq) return { ok: false, code: "STALE" };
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
    await copyReady;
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
    if (speechStateCallback) stopSpeech();
    const reqId = ++selSeq;
    const anchorRect = captureSelectionRect(doc);
    const pos = {};
    const text = readSelText(rawText);
    const cand = text ? isStudySelectionCandidate(text) : false;
    const ctx = cand ? captureSelectionContext(doc, text) : "";
    const copyReady = ensureCopyLoaded();
    if (!isInitSettled()) {
      await waitReady();
      if (reqId !== selSeq) return { ok: false, code: "STALE" };
    }
    ensureUiInjected();
    const popBaseActions = {
      locale: getLocale(),
      anchorRect,
      pos,
      popupSize: {
        width: prefs.selectionPopupWidth,
        height: prefs.selectionPopupHeight,
      },
      chatWidth: prefs.selectionChatWidth,
      onResizeEnd: (size) => {
        const next = normalizeContentPrefs({
          selectionPopupWidth: size.width,
          selectionPopupHeight: size.height,
          selectionChatWidth: size.chatWidth ?? prefs.selectionChatWidth,
        });
        prefs.selectionPopupWidth = next.selectionPopupWidth;
        prefs.selectionPopupHeight = next.selectionPopupHeight;
        prefs.selectionChatWidth = next.selectionChatWidth;
        const r = sendBg({
          type: MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE,
          width: prefs.selectionPopupWidth,
          height: prefs.selectionPopupHeight,
          chatWidth: prefs.selectionChatWidth,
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
    if (!text) {
      await copyReady;
      if (reqId !== selSeq) return { ok: false, code: "STALE" };
      showPop({ status: "error", text: getCopy().selEmpty }, openOpt);
      return { ok: false, code: "EMPTY_SELECTION" };
    }
    showPop({ status: "loading" });
    const isSt = prefs.selectionMode === SELECTION_MODES.STUDY && cand;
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
              ...(prefs.selectionMode === SELECTION_MODES.STUDY
                ? { skipDictionary: true }
                : {}),
            },
      );
    } catch (e) {
      res = { ok: false, code: "UPSTREAM_ERROR", error: errOf(e) };
    }
    await copyReady;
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
        ...(prefs.ttsEnabled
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

  return {
    readSelText,
    stopSpeech,
    speakSel,
    transSel,
    cancelSelection: () => {
      selSeq += 1;
    },
  };
}
