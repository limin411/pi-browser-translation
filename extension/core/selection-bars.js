import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import {
  addBtn,
  addEl,
  appendErrActs,
  initCard,
  makeEl,
  pushEscapeHandler,
  qs,
  removeByClass,
  removeEscapeHandler,
  setAttr,
  setSt,
} from "./selection-overlay-utils.js";

export const SPEECH_BAR_CLASS = "pi-trans-speech-bar";
export const PROGRESS_BAR_CLASS = "pi-trans-progress-bar";

const speechCleanupByDoc = new WeakMap();

export function clearSpeechBar(doc) {
  if (!doc) return;
  const fn = speechCleanupByDoc.get(doc);
  if (fn) {
    speechCleanupByDoc.delete(doc);
    fn();
  }
  removeEscapeHandler(doc, "speech");
  removeByClass(doc, SPEECH_BAR_CLASS);
}

function syncSpeechBarOffset(doc) {
  try {
    const speech = qs(doc, `.${SPEECH_BAR_CLASS}`);
    if (!speech?.style?.setProperty) return;
    setSt(
      speech.style,
      "bottom",
      qs(doc, `.${PROGRESS_BAR_CLASS}`) ? "68px" : null,
    );
  } catch {}
}

export function clearTranslationProgressBar(doc) {
  if (!doc) return;
  removeByClass(doc, PROGRESS_BAR_CLASS);
  syncSpeechBarOffset(doc);
}

export function showTranslationProgressBar(doc, actions = {}) {
  if (!doc?.createElement) return null;
  clearTranslationProgressBar(doc);
  const copy = getContentMessages(actions.locale ?? DEFAULT_UI_LOCALE);
  const bar = initCard(
    doc,
    PROGRESS_BAR_CLASS,
    "status",
    copy.pageProgressAriaLabel,
  );
  const track = makeEl(doc, "div", "pi-trans-progress-track");
  setAttr(track, "aria-hidden", "true");
  addEl(
    bar,
    makeEl(doc, "span", "pi-trans-progress-text", copy.selLoading),
    track,
  );
  setAttr(
    addBtn(
      doc,
      bar,
      copy.selStop,
      () => actions.onStop?.(),
      "pi-trans-progress-stop",
    ),
    "aria-label",
    copy.selStop,
  );
  (doc.body || doc.documentElement)?.appendChild(bar);
  syncSpeechBarOffset(doc);
  return bar;
}

export function showSpeechBar(doc, payload, actions = {}) {
  if (!doc?.createElement) return null;
  clearSpeechBar(doc);
  const copy = getContentMessages(actions.locale ?? DEFAULT_UI_LOCALE);
  const st = payload?.status || "loading";
  const isErr = st === "error";
  const bar = initCard(
    doc,
    isErr ? `${SPEECH_BAR_CLASS} is-error` : `${SPEECH_BAR_CLASS} is-row`,
    isErr ? "alert" : "status",
    copy.selSpeakTitle,
  );
  const close = (stop) => {
    clearSpeechBar(doc);
    if (stop) actions.onStop?.();
    actions.onDismiss?.();
  };
  if (isErr) {
    addEl(
      bar,
      makeEl(doc, "div", "pi-s-head", copy.selSpeakTitle),
      makeEl(
        doc,
        "div",
        "pi-s-body is-error",
        String(payload?.text ?? "") || copy.errorDefaultMessage,
      ),
      typeof payload?.code === "string" && payload.code
        ? makeEl(doc, "span", "pi-s-code", payload.code)
        : null,
    );
    appendErrActs(doc, bar, copy, actions, () => close(false));
  } else {
    const p = st === "playing";
    addEl(
      bar,
      makeEl(doc, "span", p ? "pi-tts-dot is-playing" : "pi-tts-dot"),
      makeEl(
        doc,
        "span",
        "pi-tts-msg",
        p ? copy.selSpeakPlaying : copy.selSpeakLoading,
      ),
    );
    setAttr(
      addBtn(doc, bar, copy.selStop, () => close(true), "pi-tts-stop"),
      "aria-busy",
      p ? "false" : "true",
    );
  }
  (doc.body || doc.documentElement)?.appendChild(bar);
  syncSpeechBarOffset(doc);
  pushEscapeHandler(doc, "speech", () => close(!isErr));
  speechCleanupByDoc.set(doc, () => {});
  return bar;
}
