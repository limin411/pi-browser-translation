import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import {
  MIN_SELECTION_CHAT_WIDTH,
  normalizeSelectionChatWidth,
} from "./protocol-constants.js";
import {
  clearSpeechBar,
  clearTranslationProgressBar,
  PROGRESS_BAR_CLASS,
  SPEECH_BAR_CLASS,
  showSpeechBar,
  showTranslationProgressBar,
} from "./selection-bars.js";
import {
  buildFollowLoading,
  buildSearchTrace,
  buildSectionRow,
  buildSourceCards,
  normalizeSectionText,
  renderRichAnswer,
  scrollChatBottom,
  updateFollowLoading,
} from "./selection-chat-view.js";
import {
  addBtn,
  addEl,
  appendErrActs,
  captureSelectionContext,
  captureSelectionRect,
  getSt,
  initCard,
  makeEl,
  OWN_SEL,
  pushEscapeHandler,
  qs,
  removeByClass,
  removeEl,
  removeEscapeHandler,
  safeOpen,
  setAttr,
  setSt,
} from "./selection-overlay-utils.js";
import {
  SELECTION_CHAT_OVERLAY_MAX_VIEWPORT,
  SELECTION_CHAT_PANE_WIDTH,
  SELECTION_POPOVER_STYLES,
} from "./selection-popover-styles.js";

export {
  addBtn,
  appendErrActs,
  captureSelectionContext,
  captureSelectionRect,
  clearSpeechBar,
  clearTranslationProgressBar,
  makeEl,
  OWN_SEL,
  PROGRESS_BAR_CLASS,
  removeByClass,
  removeEl,
  SELECTION_CHAT_OVERLAY_MAX_VIEWPORT,
  SELECTION_CHAT_PANE_WIDTH,
  SELECTION_POPOVER_STYLES,
  SPEECH_BAR_CLASS,
  showSpeechBar,
  showTranslationProgressBar,
};

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";

const popoverStateByDoc = new WeakMap();

const getViewSize = (doc) => {
  const v = doc?.defaultView;
  return [
    v?.innerWidth ?? doc?.documentElement?.clientWidth ?? 0,
    v?.innerHeight ?? doc?.documentElement?.clientHeight ?? 0,
  ];
};

const clamp = (v, max, p) =>
  max === null
    ? Math.round(v)
    : Math.max(p, Math.min(Math.round(v), Math.floor(max - p)));

const setPopPos = (doc, el, left, top, pad = 8) => {
  const st = el.style;
  if (!st?.setProperty) return null;
  const [vw, vh] = getViewSize(doc);
  const r = el.getBoundingClientRect?.();
  const inlineW = parseFloat(getSt(st, "width"));
  const w =
    r?.width ||
    el.offsetWidth ||
    (Number.isFinite(inlineW) ? inlineW : 0) ||
    Math.min(480, Math.max(180, vw - 24));
  const h = r?.height || el.offsetHeight || 160;
  const x = clamp(left, vw > 0 ? vw - w : null, pad);
  const y = clamp(top, vh > 0 ? vh - h : null, pad);
  setSt(st, "right", null);
  setSt(st, "left", `${x}px`);
  setSt(st, "top", `${y}px`);
  return { left: x, top: y };
};

function positionPopover(doc, el, rect, pos) {
  const st = el.style;
  if (!st?.setProperty) return;
  if (typeof pos?.left === "number" && typeof pos?.top === "number") {
    const p = setPopPos(doc, el, pos.left, pos.top);
    if (p) Object.assign(pos, p);
    return;
  }
  const [vw, vh] = getViewSize(doc);
  if (!rect || (!rect.width && !rect.height) || vw <= 0 || vh <= 0) {
    setSt(st, "left", null);
    setSt(st, "top", "16px");
    return setSt(st, "right", "16px");
  }
  const h = el.offsetHeight || 160;
  const below = rect.bottom + 8;
  const above = rect.top - h - 8;
  const top = below + h <= vh - 12 ? below : above >= 12 ? above : below;
  setPopPos(doc, el, rect.left, top, 12);
}

const okXY = (e) => Number.isFinite(e.clientX) && Number.isFinite(e.clientY);
const parsePx = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

function bindPointer(doc, target, pop, cls, onStart, onMove, onFinish) {
  const win = doc.defaultView;
  let drag = null;
  const cap = (m, id) => {
    try {
      if (id != null) target[m](id);
    } catch {}
  };
  const wrongId = (e) =>
    e?.pointerId != null && drag?.id != null && e.pointerId !== drag.id;
  const toggle = (on) => {
    const m = on ? "addEventListener" : "removeEventListener";
    for (const [ev, fn] of [
      ["pointermove", move],
      ["pointerup", end],
      ["pointercancel", end],
    ])
      doc[m](ev, fn);
    win[m]("blur", end);
  };
  const end = (e) => {
    if (!drag || (e && wrongId(e))) return;
    const prev = drag;
    drag = null;
    pop.classList.remove(cls);
    cap("releasePointerCapture", prev.id);
    toggle(false);
    onFinish?.(prev);
  };
  const move = (e) => {
    if (drag && !wrongId(e) && okXY(e)) onMove(drag, e);
  };
  const onDown = (e) => {
    if (
      (e.button !== undefined && e.button !== 0) ||
      e.isPrimary === false ||
      !okXY(e)
    )
      return;
    const next = onStart(e, end);
    if (!next) return;
    drag = { id: e.pointerId, ...next };
    pop.classList.add(cls);
    cap("setPointerCapture", e.pointerId);
    toggle(true);
  };
  target.addEventListener("pointerdown", onDown);
  return () => {
    end();
    target.removeEventListener("pointerdown", onDown);
  };
}

function bindDrag(doc, pop, head, getPos) {
  const coord = (r, st, k) =>
    Number.isFinite(r?.[k]) ? r[k] : parseFloat(st?.getPropertyValue?.(k)) || 0;
  return bindPointer(
    doc,
    head,
    pop,
    "is-dragging",
    (e, end) => {
      if (e?.target?.closest?.("button")) return null;
      e.preventDefault?.();
      end();
      const r = pop.getBoundingClientRect?.();
      return {
        ox: coord(r, pop.style, "left") - e.clientX,
        oy: coord(r, pop.style, "top") - e.clientY,
      };
    },
    (drag, e) => {
      const p = setPopPos(doc, pop, e.clientX + drag.ox, e.clientY + drag.oy);
      const pos = getPos();
      if (p && pos) Object.assign(pos, p);
    },
  );
}

const normalizePopupSize = (size) => ({
  width: Math.max(0, Math.round(Number(size?.width) || 0)),
  height: Math.max(0, Math.round(Number(size?.height) || 0)),
});

function applyPopupSize(pop, size, state) {
  const st = pop.style;
  const next = normalizePopupSize(size);
  const chatWidth = state.chatWidth || SELECTION_CHAT_PANE_WIDTH;
  const chatSt = state.chatPane?.style;
  if (state.chatOpen && !state.chatOverlay) {
    const cardWidth = state.dcw || (next.width > 0 ? next.width : 480);
    setSt(st, "width", `${cardWidth + chatWidth + 12}px`);
    setSt(chatSt, "width", `${chatWidth}px`);
  } else {
    setSt(chatSt, "width", null);
    setSt(st, "width", next.width > 0 ? `${next.width}px` : null);
  }
  setSt(st, "height", next.height > 0 ? `${next.height}px` : null);
  pop.classList.toggle("has-custom-height", next.height > 0);
}

function bindResize(doc, pop, handle, state) {
  const clampN = (v, min, max) =>
    max === null ? Math.max(v, min) : Math.min(Math.max(v, min), max);
  return bindPointer(
    doc,
    handle,
    pop,
    "is-resizing",
    (e, end) => {
      const dir = e.target.className || "";
      if (!dir || dir.length > 2) return null;
      e.preventDefault?.();
      e.stopPropagation?.();
      end();
      const r = pop.getBoundingClientRect?.();
      const [vw] = getViewSize(doc);
      const st = pop.style;
      const dim = (k, fb) => parsePx(r?.[k]) ?? parsePx(getSt(st, k)) ?? fb;
      const startW = Math.round(
        dim("width", vw > 0 ? Math.min(480, Math.max(180, vw - 24)) : 480),
      );
      const startH = Math.round(dim("height", 360));
      const left = dim("left", 0);
      const top = dim("top", 0);
      const chatMode = Boolean(state.chatOpen && !state.chatOverlay);
      const savedW = state.size.width > 0 ? state.size.width : 480;
      const renderedCardW = chatMode
        ? Math.round(state.cardPane?.getBoundingClientRect?.().width || 0)
        : 0;
      const cardWidth = chatMode ? renderedCardW || savedW : savedW;
      state.dcw = chatMode ? cardWidth : 0;
      return {
        dir,
        sx: e.clientX,
        sy: e.clientY,
        sl: left,
        st: top,
        sr: left + startW,
        sb: top + startH,
        rw: startW,
        rh: startH,
        sc: chatMode ? normalizeSelectionChatWidth(state.chatWidth) : 0,
        card: cardWidth,
        ow: state.size.width,
        oh: state.size.height,
        oc: state.chatWidth,
        chatMode,
        changed: false,
      };
    },
    (drag, e) => {
      e.preventDefault?.();
      const [vw, vh] = getViewSize(doc);
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      const { dir, chatMode } = drag;
      const W = dir.includes("w");
      const E = dir.includes("e");
      const N = dir.includes("n");
      const S = dir.includes("s");
      let left = drag.sl;
      let top = drag.st;
      let moved = false;
      if (W) {
        const maxRoot = Math.max(0, drag.sr - 8);
        const minRoot = chatMode
          ? Math.min(320, Math.max(0, maxRoot - drag.sc - 12)) + drag.sc + 12
          : Math.min(320, maxRoot);
        const rootW = Math.round(clampN(drag.rw - dx, minRoot, maxRoot));
        left = Math.round(drag.sr - rootW);
        const cardW = chatMode ? Math.max(0, rootW - drag.sc - 12) : rootW;
        if (chatMode) state.dcw = cardW;
        state.size = {
          ...state.size,
          width: rootW === drag.rw ? drag.ow : cardW,
        };
        if (rootW !== drag.rw) moved = true;
      } else if (E) {
        const minD = chatMode ? MIN_SELECTION_CHAT_WIDTH : 320;
        const startD = chatMode ? drag.sc : drag.rw;
        const maxD =
          vw > 0
            ? Math.max(
                chatMode ? minD : 160,
                startD,
                vw - drag.sl - 8 - (chatMode ? drag.card + 12 : 0),
              )
            : null;
        const d = Math.round(
          clampN(startD + dx, Math.min(minD, maxD ?? minD), maxD),
        );
        if (chatMode) {
          state.chatWidth = normalizeSelectionChatWidth(
            d === drag.sc ? drag.oc : d,
          );
        } else {
          state.size = {
            ...state.size,
            width: d === drag.rw ? drag.ow : d,
          };
        }
        if (d !== startD) moved = true;
      }
      if (N || S) {
        const baseMinH =
          state.chatOpen && vh > 0 ? Math.max(180, Math.round(vh * 0.6)) : 180;
        const maxH =
          vh > 0
            ? Math.max(120, drag.rh, (N ? drag.sb : vh - drag.st) - 8)
            : null;
        const minH = Math.min(baseMinH, maxH ?? baseMinH);
        const rootH = Math.round(
          clampN(N ? drag.rh - dy : drag.rh + dy, minH, maxH),
        );
        if (N) top = Math.round(drag.sb - rootH);
        state.size = {
          ...state.size,
          height: rootH === drag.rh ? drag.oh : rootH,
        };
        if (rootH !== drag.rh) moved = true;
      }
      if (moved) drag.changed = true;
      if (W || N) {
        setSt(pop.style, "left", `${left}px`);
        setSt(pop.style, "top", `${top}px`);
        setSt(pop.style, "right", null);
        if (state.pos) {
          state.pos.left = left;
          state.pos.top = top;
        }
      }
      applyPopupSize(pop, state.size, state);
    },
    (prev) => {
      state.dcw = 0;
      if (!prev.changed) return;
      try {
        state.actions?.onResizeEnd?.(
          prev.chatMode
            ? {
                width: state.size.width,
                height: state.size.height,
                chatWidth: normalizeSelectionChatWidth(state.chatWidth),
              }
            : { width: state.size.width, height: state.size.height },
        );
      } catch {}
    },
  );
}

export function clearSelectionPopover(doc) {
  if (!doc) return;
  const state = popoverStateByDoc.get(doc);
  if (state) {
    popoverStateByDoc.delete(doc);
    state.cleanup();
  }
  removeEscapeHandler(doc, "popover");
  removeByClass(doc, SELECTION_POPOVER_CLASS);
}

const isChatOverlayViewport = (doc) => {
  const [vw] = getViewSize(doc);
  return vw > 0 && vw <= SELECTION_CHAT_OVERLAY_MAX_VIEWPORT;
};

const clampPopoverPosition = (doc, pop, state) => {
  const st = pop?.style;
  const left = parseFloat(getSt(st, "left"));
  const top = parseFloat(getSt(st, "top"));
  if (!Number.isFinite(left) || !Number.isFinite(top)) return;
  const p = setPopPos(doc, pop, left, top);
  if (p && state?.pos) Object.assign(state.pos, p);
};

export function showSelectionPopover(doc, payload, actions = {}) {
  if (!doc?.createElement) return null;
  const copy = getContentMessages(actions.locale ?? DEFAULT_UI_LOCALE);
  const status = payload?.status || "loading";
  const text = String(payload?.text ?? "");
  const code = typeof payload?.code === "string" ? payload.code : "";
  const study =
    status === "ready" && payload?.study && typeof payload.study === "object"
      ? payload.study
      : null;
  const fromDictionary = status === "ready" && payload?.dictionary === true;
  const secs = Array.isArray(study?.sections)
    ? study.sections.filter((s) => s?.label && s?.text)
    : [];
  const mk = (tag, cls, txt) => makeEl(doc, tag, cls, txt);
  const setBtnDisabled = (btn, disabled) => {
    if (!btn) return;
    if (disabled) setAttr(btn, "disabled", "");
    else btn.removeAttribute("disabled");
    btn.disabled = Boolean(disabled);
  };
  const dismiss = () => {
    clearSelectionPopover(doc);
    actions.onDismiss?.();
  };

  // Reuse an existing live popover element when updating `loading` -> `ready`/`error`
  // so an in-progress header drag is never interrupted.
  let existing = popoverStateByDoc.get(doc);
  const canReuse = Boolean(
    existing &&
      existing.pop?.isConnected !== false &&
      existing.head &&
      existing.pop?.parentNode,
  );
  if (existing && !canReuse) {
    clearSelectionPopover(doc);
    existing = null;
  }

  let pop;
  let head;
  let handle;
  let cardPane;
  let state;
  if (canReuse) {
    state = existing;
    pop = state.pop;
    head = state.head;
    handle = state.handle;
    cardPane = state.cardPane;
    if (state.copyTimer !== null) {
      clearTimeout(state.copyTimer);
      state.copyTimer = null;
    }
    setAttr(pop, "role", status === "error" ? "alert" : "dialog");
    setAttr(pop, "aria-label", copy.selTitle);
    state.pos = actions.pos;
    state.actions = actions;
    state.chatOpen = false;
    state.chatOverlay = false;
    state.chatPane = null;
    pop.classList.remove("has-chat", "is-chat-overlay");
    // Remove previous content nodes while keeping the header, card shell and resize grip.
    const kids = (el) =>
      Array.from(
        el.childNodes?.length > 0 ? el.childNodes : (el.children ?? []),
      );
    for (const child of kids(pop)) {
      if (child !== cardPane && child !== handle) removeEl(child);
    }
    for (const child of kids(cardPane)) {
      if (child !== head) removeEl(child);
    }
  } else {
    pop = initCard(
      doc,
      SELECTION_POPOVER_CLASS,
      status === "error" ? "alert" : "dialog",
      copy.selTitle,
    );
    head = mk("div", "pi-s-head", copy.selTitle);
    handle = mk("div", "pi-rz");
    setAttr(handle, "aria-hidden", "true");
    for (const d of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
      handle.appendChild(mk("span", d));
    }
    cardPane = addEl(mk("div", "pi-s-card-pane"), head);
    addEl(pop, cardPane, handle);
    state = {
      pop,
      head,
      handle,
      cardPane,
      chatPane: null,
      chatOpen: false,
      chatOverlay: false,
      actions,
      pos: actions.pos,
      copyTimer: null,
      endDrag: null,
      endResize: null,
      version: 0,
      size: { width: 0, height: 0 },
      chatWidth: 0,
      followUp: null,
      cleanup() {
        state.endDrag?.();
        state.endResize?.();
        if (state.copyTimer !== null) {
          clearTimeout(state.copyTimer);
          state.copyTimer = null;
        }
      },
    };
    (doc.body || doc.documentElement)?.appendChild(pop);
    state.endDrag = bindDrag(doc, pop, head, () => state.pos);
    state.endResize = bindResize(doc, pop, handle, state);
    popoverStateByDoc.set(doc, state);
  }

  state.version += 1;
  const viewVersion = state.version;
  state.actions = actions;
  state.size = normalizePopupSize(actions.popupSize ?? state.size);
  state.chatWidth = actions.chatWidth ?? state.chatWidth;
  setAttr(pop, "data-status", status);
  applyPopupSize(pop, state.size, state);
  handle.hidden = status !== "ready";
  setAttr(handle, "aria-hidden", "true");

  // Header doubles as the drag surface: title, grip, and an icon close button.
  head.textContent = copy.selTitle;
  const grip = mk("span", "pi-s-head-grip");
  setAttr(grip, "aria-hidden", "true");
  head.appendChild(grip);
  const closeBtn = addBtn(doc, head, "✕", dismiss, "pi-s-close");
  setAttr(closeBtn, "aria-label", copy.errorBannerClose);
  setAttr(closeBtn, "title", copy.errorBannerClose);

  const scroll = mk("div", "pi-s-scroll");

  if (fromDictionary) {
    scroll.appendChild(
      addEl(
        mk("div", "pi-s-meta"),
        mk("span", "pi-s-dict", copy.selDictionaryBadge),
      ),
    );
  }

  const showTerm = Boolean(payload?.sourceText && !study?.hideTerm);
  if (study && (study.phonetic || study.pos || (secs.length && showTerm))) {
    scroll.appendChild(
      addEl(
        mk("div", "pi-s-meta"),
        showTerm ? mk("span", "pi-s-term", payload.sourceText) : null,
        study.phonetic ? mk("span", "pi-s-phon", study.phonetic) : null,
        study.pos ? mk("span", "pi-s-pos", study.pos) : null,
      ),
    );
  }

  const bodyCls =
    status === "loading" ? "is-muted" : status === "error" ? "is-error" : "";
  const bodyEl = mk("div", bodyCls ? `pi-s-body ${bodyCls}` : "pi-s-body");
  if (status === "loading") {
    bodyEl.appendChild(mk("span", "pi-tt", copy.selLoading));
  } else {
    bodyEl.textContent =
      text || (status === "error" ? copy.errorDefaultMessage : "");
  }
  scroll.appendChild(bodyEl);
  if (status === "loading") {
    const skel = addEl(mk("div", "pi-sk"), mk("i"), mk("i"));
    setAttr(skel, "aria-hidden", "true");
    scroll.appendChild(skel);
  }
  // Sections that only repeat the main translation add noise without value.
  const bodyKey = normalizeSectionText(text);
  const visibleSecs = bodyKey
    ? secs.filter((s) => normalizeSectionText(s.text) !== bodyKey)
    : secs;
  if (visibleSecs.length) {
    const list = mk("div", "pi-s-study");
    for (const s of visibleSecs) {
      list.appendChild(buildSectionRow(doc, s, bodyKey));
    }
    scroll.appendChild(list);
  }
  if (status === "error" && code) {
    scroll.appendChild(mk("span", "pi-s-code", code));
  }

  let chatPane = null;
  let followToggle = null;
  let setChatOpen = () => {};
  const followState =
    status === "ready" && typeof actions.onFollowUp === "function"
      ? { history: [], pending: null, error: null }
      : null;
  if (followState) {
    state.followUp = followState;

    // Side chat pane opens on demand beside the card.
    chatPane = mk("div", "pi-s-chat-pane");
    chatPane.hidden = true;
    state.chatPane = chatPane;
    const chatHead = addEl(
      mk("div", "pi-s-chat-head"),
      mk("span", "pi-s-chat-title", copy.selFollowUpTitle),
    );
    const sourceLabel = String(payload?.sourceText ?? "").trim();
    if (sourceLabel) {
      const termEl = mk("span", "pi-s-chat-term", sourceLabel);
      setAttr(termEl, "title", sourceLabel);
      chatHead.appendChild(termEl);
    }
    addBtn(
      doc,
      chatHead,
      copy.selFollowUpCollapse,
      () => setChatOpen(false),
      "pi-s-chat-collapse",
    );
    // Overlay mode hides the card header, so the chat header keeps a close affordance.
    const chatClose = addBtn(
      doc,
      chatHead,
      "✕",
      dismiss,
      "pi-s-close pi-s-chat-close",
    );
    setAttr(chatClose, "aria-label", copy.errorBannerClose);
    setAttr(chatClose, "title", copy.errorBannerClose);
    const emptyHint = mk("div", "pi-s-followup-empty", copy.selFollowUpEmpty);
    const thread = mk("div", "pi-s-followup-thread");
    setAttr(thread, "aria-live", "polite");
    const chatScroll = addEl(mk("div", "pi-s-chat-scroll"), emptyHint, thread);
    const input = mk("input", "pi-s-followup-input");
    setAttr(input, "type", "text");
    setAttr(input, "maxlength", "500");
    setAttr(input, "placeholder", copy.selFollowUpPlaceholder);
    setAttr(input, "aria-label", copy.selFollowUpPlaceholder);
    const form = addEl(mk("div", "pi-s-followup-form"), input);
    const sendBtn = addBtn(
      doc,
      form,
      copy.selFollowUpSend,
      () => void askFollowUp(input.value),
      "pi-s-followup-send",
    );
    addEl(
      chatPane,
      chatHead,
      chatScroll,
      addEl(mk("div", "pi-s-followup-controls"), form),
    );

    setChatOpen = (open, focusChat = false) => {
      if (!state.chatPane) return;
      const nextOpen = Boolean(open);
      const overlay = nextOpen && isChatOverlayViewport(doc);
      state.chatOpen = nextOpen;
      state.chatOverlay = overlay;
      pop.classList.toggle("has-chat", nextOpen);
      pop.classList.toggle("is-chat-overlay", overlay);
      state.chatPane.hidden = !nextOpen;
      followToggle?.setAttribute?.(
        "aria-expanded",
        nextOpen ? "true" : "false",
      );
      applyPopupSize(pop, state.size, state);
      handle.hidden = status !== "ready";
      clampPopoverPosition(doc, pop, state);
      if (nextOpen) {
        scrollChatBottom(doc, chatScroll, false);
        if (focusChat) {
          try {
            input.focus?.();
          } catch {}
        }
      }
    };

    const historyRows = [];
    let pendingRow = null;
    let pendingLoading = null;
    let errorRow = null;

    function syncChat(scroll = false) {
      const pending = Boolean(followState.pending);
      const hasContent =
        followState.history.length > 0 || pending || Boolean(followState.error);
      emptyHint.hidden = hasContent;
      setBtnDisabled(input, pending);
      setBtnDisabled(sendBtn, pending);
      if (pending) setAttr(form, "data-busy", "true");
      else form.removeAttribute?.("data-busy");
      if (scroll && hasContent) scrollChatBottom(doc, chatScroll, true);
      if (state.chatOpen) clampPopoverPosition(doc, pop, state);
    }

    function beginPendingRow(question) {
      if (errorRow) {
        if (qs(errorRow, ".pi-s-followup-q")?.textContent === question) {
          removeEl(qs(errorRow, ".pi-s-followup-error"));
          removeEl(qs(errorRow, ".pi-s-followup-retry"));
          errorRow.classList?.remove?.("is-error");
          errorRow.classList?.add?.("is-pending");
          pendingRow = errorRow;
          errorRow = null;
        } else {
          removeEl(errorRow);
          errorRow = null;
        }
      }
      if (!pendingRow) {
        pendingRow = addEl(
          mk("div", "pi-s-followup-round is-pending"),
          mk("div", "pi-s-followup-q", question),
        );
        addEl(thread, pendingRow);
      }
      pendingLoading = buildFollowLoading(doc, copy, followState.pending);
      addEl(pendingRow, pendingLoading);
      syncChat(true);
    }

    function settlePending(err, round) {
      if (!err) while (historyRows.length >= 3) removeEl(historyRows.shift());
      const row =
        pendingRow ??
        addEl(
          thread,
          addEl(
            mk("div", "pi-s-followup-round"),
            mk("div", "pi-s-followup-q", err ? err.question : round.q),
          ),
        ).lastChild;
      if (pendingRow) {
        row.classList?.remove?.("is-pending");
        removeEl(pendingLoading);
      }
      pendingRow = pendingLoading = null;
      if (err) {
        row.classList?.add?.("is-error");
        row.appendChild(mk("div", "pi-s-followup-error", err.message));
        addBtn(
          doc,
          row,
          copy.selFollowUpRetry,
          () => void askFollowUp(err.question),
          "pi-s-followup-retry",
        );
        errorRow = row;
      } else {
        const answer = mk("div", "pi-s-followup-a");
        renderRichAnswer(doc, answer, round.a);
        addEl(
          row,
          buildSearchTrace(doc, round.webSearch, copy),
          answer,
          buildSourceCards(doc, round.webSearch, copy),
        );
        historyRows.push(row);
      }
      syncChat(true);
    }

    async function askFollowUp(rawQuestion) {
      if (followState.pending) return;
      const question = String(rawQuestion ?? "")
        .trim()
        .slice(0, 500);
      if (!question) return;
      const history = followState.history
        .slice(-3)
        .map(({ q, a }) => ({ q, a }));
      followState.error = null;
      followState.pending = { question, progress: { phase: "thinking" } };
      beginPendingRow(question);
      let result;
      try {
        result = await actions.onFollowUp({
          question,
          history,
          onProgress: (event) => {
            if (
              popoverStateByDoc.get(doc) !== state ||
              state.version !== viewVersion ||
              state.followUp !== followState ||
              !followState.pending
            ) {
              return;
            }
            const phase =
              event?.phase === "searching" || event?.phase === "answering"
                ? event.phase
                : "thinking";
            followState.pending = {
              question: followState.pending.question,
              progress: {
                phase,
                ...(phase === "searching" &&
                typeof event?.query === "string" &&
                event.query.trim()
                  ? { query: event.query.trim().slice(0, 300) }
                  : {}),
              },
            };
            if (pendingLoading) {
              updateFollowLoading(
                doc,
                pendingLoading,
                copy,
                followState.pending,
                true,
              );
              syncChat(true);
            }
          },
        });
      } catch {
        result = { ok: false, error: copy.errorDefaultMessage };
      }
      if (
        popoverStateByDoc.get(doc) !== state ||
        state.version !== viewVersion ||
        state.followUp !== followState
      ) {
        return;
      }
      followState.pending = null;
      if (
        result?.ok &&
        typeof result.answer === "string" &&
        result.answer.trim()
      ) {
        const webSearch =
          result.webSearch && typeof result.webSearch === "object"
            ? result.webSearch
            : null;
        const round = {
          q: question,
          a: result.answer.trim(),
          ...(webSearch ? { webSearch } : {}),
        };
        followState.history.push(round);
        if (followState.history.length > 3) {
          followState.history.splice(0, followState.history.length - 3);
        }
        input.value = "";
        settlePending(null, round);
      } else {
        followState.error = {
          question,
          message:
            typeof result?.error === "string" && result.error.trim()
              ? result.error.trim()
              : copy.errorDefaultMessage,
        };
        settlePending(followState.error, null);
      }
    }

    input.addEventListener?.("keydown", (e) => {
      if (e?.key !== "Enter" || e.isComposing) return;
      e.preventDefault?.();
      e.stopPropagation?.();
      void askFollowUp(input.value);
    });
    syncChat(false);
  }

  addEl(cardPane, scroll);
  addEl(pop, chatPane);

  const acts = mk("div", "pi-s-actions");
  if (status === "ready" && text && typeof actions.onSpeak === "function") {
    let speakState = "idle";
    let speakBtn = null;
    const renderSpeak = () => {
      if (!speakBtn) return;
      speakBtn.textContent =
        speakState === "loading"
          ? copy.selSpeakLoading
          : speakState === "playing"
            ? copy.selStop
            : copy.selSpeakSource;
      if (speakState === "loading") setAttr(speakBtn, "aria-busy", "true");
      else speakBtn.removeAttribute("aria-busy");
      if (speakState === "playing") setAttr(speakBtn, "aria-pressed", "true");
      else speakBtn.removeAttribute("aria-pressed");
    };
    speakBtn = addBtn(
      doc,
      acts,
      copy.selSpeakSource,
      () => {
        if (speakState === "playing" || speakState === "loading") {
          actions.onStopSpeak?.();
          return;
        }
        speakState = "loading";
        renderSpeak();
        try {
          const pending = actions.onSpeak({
            onState: (next) => {
              if (
                popoverStateByDoc.get(doc) !== state ||
                state.version !== viewVersion
              ) {
                return;
              }
              if (next === "loading" || next === "playing" || next === "idle") {
                speakState = next;
                renderSpeak();
              }
            },
          });
          pending?.catch?.(() => {
            if (speakState !== "idle") {
              speakState = "idle";
              renderSpeak();
            }
          });
        } catch {
          speakState = "idle";
          renderSpeak();
        }
      },
      "pi-s-speak",
    );
    renderSpeak();
  }
  if (status === "ready" && text) {
    const cp = addBtn(doc, acts, copy.selCopy, () => {
      const done = () => {
        cp.textContent = copy.selCopied;
        cp.classList?.add?.("is-copied");
        if (state.copyTimer !== null) clearTimeout(state.copyTimer);
        state.copyTimer = setTimeout(() => {
          cp.textContent = copy.selCopy;
          cp.classList?.remove?.("is-copied");
          state.copyTimer = null;
        }, 1200);
      };
      try {
        const p = (
          doc.defaultView ?? globalThis
        )?.navigator?.clipboard?.writeText?.(text);
        if (p?.then) p.then(done, () => {});
        else done();
      } catch {}
    });
  }
  if (followState) {
    followToggle = addBtn(
      doc,
      acts,
      copy.selFollowUpTitle,
      () => setChatOpen(true, true),
      "pi-s-followup-toggle",
    );
    setAttr(followToggle, "aria-expanded", "false");
  }
  if (status === "error" && typeof actions.onOpenOptions === "function") {
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  }
  if ((acts.children ?? acts.childNodes ?? []).length) addEl(cardPane, acts);

  positionPopover(doc, pop, actions.anchorRect ?? null, actions.pos);
  pushEscapeHandler(doc, "popover", dismiss);
  return pop;
}
