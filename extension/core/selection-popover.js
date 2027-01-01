import { extractBlockText, extractCleanText } from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import {
  MAX_STUDY_CONTEXT_CHARS,
  MIN_SELECTION_CHAT_WIDTH,
  normalizeSelectionChatWidth,
} from "./protocol-constants.js";
import {
  SELECTION_CHAT_OVERLAY_MAX_VIEWPORT,
  SELECTION_CHAT_PANE_WIDTH,
  SELECTION_POPOVER_STYLES,
} from "./selection-popover-styles.js";

export {
  SELECTION_CHAT_OVERLAY_MAX_VIEWPORT,
  SELECTION_CHAT_PANE_WIDTH,
  SELECTION_POPOVER_STYLES,
};

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";
export const SPEECH_BAR_CLASS = "pi-trans-speech-bar";
export const PROGRESS_BAR_CLASS = "pi-trans-progress-bar";

export const OWN_SEL =
  ".pi-trans-node,.pi-trans-error-banner,.pi-trans-selection-popover,.pi-trans-speech-bar,.pi-trans-progress-bar,#pi-pure-trans-style,#pi-pure-trans-shadow-state";
const CTX_TAG_RE =
  /^(?:P|LI|H[1-6]|BLOCKQUOTE|DD|DT|SUMMARY|FIGCAPTION|CAPTION|LEGEND|TD|TH|DIV|ARTICLE|SECTION|MAIN|ASIDE)$/;
const ABBR_RE = /(?:^|[\s(])(?:e\.g|i\.e|mr|mrs|ms|dr|vs|etc)$/i;
const CLOSE_Q_RE = /["'”’)\]]/;
const SECTION_KEYS = new Set([
  "senses",
  "structure",
  "expressions",
  "parts",
  "nuance",
  "collocations",
  "example",
  "related",
]);
const SECTION_COMPARE_RE = /[\s;；,，、·]/g;

const popoverStateByDoc = new WeakMap();
const speechCleanupByDoc = new WeakMap();
const escapeStackByDoc = new WeakMap();

export const removeEl = (n) =>
  n?.remove ? n.remove() : n?.parentNode?.removeChild?.(n);

const setAttr = (el, k, v) => el?.setAttribute?.(k, v);
const qs = (el, s) => el?.querySelector?.(s);
const getSt = (s, k) => s?.getPropertyValue?.(k);
const setSt = (s, k, v) =>
  v == null ? s?.removeProperty?.(k) : s?.setProperty?.(k, v);
const addEl = (p, ...cs) => {
  for (const c of cs) if (c) p.appendChild(c);
  return p;
};

export const makeEl = (doc, tag, cls, txt) => {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
};

export const addBtn = (doc, p, lbl, fn, cls) => {
  const b = makeEl(doc, "button", cls, lbl);
  setAttr(b, "type", "button");
  b.addEventListener("click", fn);
  p.appendChild(b);
  return b;
};

export const removeByClass = (doc, cls) => {
  const q = `.${cls}`;
  const list = doc.querySelectorAll?.(q);
  if (list) for (const el of Array.from(list)) removeEl(el);
  else removeEl(doc.querySelector?.(q));
};

function pushEscapeHandler(doc, id, onEscape) {
  let state = escapeStackByDoc.get(doc);
  if (!state) {
    const stack = [];
    const listener = (e) => {
      if (e?.key !== "Escape" || stack.length === 0) return;
      const top = stack[stack.length - 1];
      e.preventDefault?.();
      e.stopPropagation?.();
      top.onEscape();
    };
    state = { stack, listener };
    escapeStackByDoc.set(doc, state);
    doc.addEventListener?.("keydown", listener);
  }
  const existingIdx = state.stack.findIndex((item) => item.id === id);
  if (existingIdx !== -1) state.stack.splice(existingIdx, 1);
  state.stack.push({ id, onEscape });
}

function removeEscapeHandler(doc, id) {
  const state = escapeStackByDoc.get(doc);
  if (!state) return;
  const idx = state.stack.findIndex((item) => item.id === id);
  if (idx !== -1) state.stack.splice(idx, 1);
  if (state.stack.length === 0) {
    doc.removeEventListener?.("keydown", state.listener);
    escapeStackByDoc.delete(doc);
  }
}

const initCard = (doc, cls, role, label) => {
  const el = makeEl(doc, "div", cls);
  setAttr(el, "translate", "no");
  setAttr(el, "role", role);
  setAttr(el, "aria-label", label);
  return el;
};

export const appendErrActs = (
  doc,
  box,
  copy,
  actions,
  close,
  cls = "pi-s-actions",
  alwaysOpen = false,
) => {
  const acts = makeEl(doc, "div", cls);
  if (alwaysOpen || typeof actions.onOpenOptions === "function") {
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  }
  addBtn(doc, acts, copy.errorBannerClose, close);
  box.appendChild(acts);
  return acts;
};

const safeOpen = (fn) => {
  try {
    fn()?.catch?.(() => {});
  } catch {}
};

function resolveActiveSelection(doc) {
  let root = doc;
  let active = doc?.activeElement;
  for (let d = 0; d < 6 && active?.shadowRoot; d += 1) {
    root = active.shadowRoot;
    active = root.activeElement;
  }
  const shadowSel =
    root !== doc && typeof root?.getSelection === "function"
      ? root.getSelection()
      : null;
  if (shadowSel && shadowSel.rangeCount > 0) return shadowSel;
  return doc?.defaultView?.getSelection?.() ?? null;
}

const isSentEnd = (s, i) => {
  const ch = s[i];
  if (/[。！？।]/.test(ch)) return true;
  if (!/[.!?]/.test(ch)) return false;
  let j = i + 1;
  while (j < s.length && CLOSE_Q_RE.test(s[j])) j += 1;
  if (j < s.length && !/\s/.test(s[j])) return false;
  return ch !== "." || !ABBR_RE.test(s.slice(Math.max(0, i - 6), i));
};

const sliceCtx = (full, q, idx) => {
  let st = 0;
  for (let i = idx - 1; i >= 0; i -= 1) {
    if (isSentEnd(full, i)) {
      st = i + 1;
      while (st < idx && /[\s"'”’)\]]/.test(full[st])) st += 1;
      break;
    }
  }
  let en = full.length;
  for (let i = Math.max(idx, idx + q.length - 1); i < full.length; i += 1) {
    if (isSentEnd(full, i)) {
      en = i + 1;
      while (en < full.length && CLOSE_Q_RE.test(full[en])) en += 1;
      break;
    }
  }
  const s = full.slice(st, en).trim();
  const cap = MAX_STUDY_CONTEXT_CHARS - 2;
  if (s.length <= MAX_STUDY_CONTEXT_CHARS) return s;
  const rel = Math.max(0, Math.min(s.length - q.length, idx - st));
  let ws = Math.max(0, rel - Math.max(0, ((cap - q.length) / 2) | 0));
  let we = Math.min(s.length, ws + cap);
  if (we === s.length) ws = Math.max(0, we - cap);
  const ls = ws > 0 ? s.indexOf(" ", ws) : -1;
  if (ls !== -1 && ls < rel) ws = ls + 1;
  const rs = we < s.length ? s.lastIndexOf(" ", we) : -1;
  if (rs > rel + q.length) we = rs;
  return `${ws > 0 ? "…" : ""}${s.slice(ws, we).trim()}${we < s.length ? "…" : ""}`;
};

export function captureSelectionContext(doc, selectedText) {
  try {
    const sel = resolveActiveSelection(doc);
    const q = String(selectedText ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
    let cur = range?.commonAncestorContainer;
    if (cur?.nodeType === 3) cur = cur.parentElement ?? cur.parentNode;
    if (!q || !cur || cur.closest?.(OWN_SEL)) return "";
    const lq = q.toLowerCase();
    let box = null;
    let full = "";
    for (let d = 0; d < 6 && cur; d += 1, cur = cur.parentElement) {
      if (cur.nodeType !== 1 || /^(?:BODY|HTML)$/.test(cur.tagName)) break;
      if (cur.matches?.(OWN_SEL)) return "";
      if (!CTX_TAG_RE.test(cur.tagName)) continue;
      const blk = extractBlockText(cur);
      const t = blk.toLowerCase().includes(lq) ? blk : extractCleanText(cur);
      if (t.length > q.length + 4) {
        box = cur;
        full = t;
        break;
      }
    }
    if (!full) return "";
    const hay = full.includes(q) ? full : full.toLowerCase();
    const ndl = hay === full ? q : lq;
    const hits = [];
    for (let p = hay.indexOf(ndl); p !== -1; p = hay.indexOf(ndl, p + 1)) {
      hits.push(p);
    }
    if (!hits.length) return "";
    let idx = hits[0];
    if (hits.length > 1 && doc.createRange) {
      try {
        const pre = doc.createRange();
        pre.selectNodeContents(box);
        pre.setEnd(range.startContainer, range.startOffset);
        const off = pre.toString().replace(/\s+/g, " ").trimStart().length;
        idx = hits.reduce((b, h) =>
          Math.abs(h - off) < Math.abs(b - off) ? h : b,
        );
      } catch {}
    }
    const s = sliceCtx(full, q, idx);
    return s.length > q.length + 4 && s.toLowerCase() !== lq ? s : "";
  } catch {
    return "";
  }
}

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

export function captureSelectionRect(doc) {
  const pick = (r) =>
    r && (r.width || r.height)
      ? {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          width: r.width,
          height: r.height,
        }
      : null;
  try {
    const sel = resolveActiveSelection(doc);
    const direct = pick(
      sel?.rangeCount ? sel.getRangeAt(0)?.getBoundingClientRect?.() : null,
    );
    if (direct) return direct;
    const first = sel?.getComposedRanges?.()?.[0];
    if (first && doc.createRange) {
      const cr = doc.createRange();
      cr.setStart(first.startContainer, first.startOffset);
      cr.setEnd(first.endContainer, first.endOffset);
      return pick(cr.getBoundingClientRect?.());
    }
    return null;
  } catch {
    return null;
  }
}

const normalizeSectionText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(SECTION_COMPARE_RE, "");

const buildSectionRow = (doc, section, bodyKey = "") => {
  const key =
    typeof section.key === "string" && SECTION_KEYS.has(section.key)
      ? section.key
      : "";
  const row = makeEl(doc, "div", key ? `pi-s-sec is-${key}` : "pi-s-sec");
  if (key) setAttr(row, "data-key", key);
  const value = makeEl(doc, "div", "pi-s-v");
  const raw = String(section.text ?? "");
  if (key === "example") {
    const wrap = makeEl(doc, "div", "pi-s-examples");
    for (const block of raw.split(/\n{2,}/)) {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (!lines.length) continue;
      addEl(
        wrap,
        addEl(
          makeEl(doc, "div", "pi-s-example"),
          makeEl(doc, "div", "pi-s-example-s", lines[0]),
          lines.length > 1
            ? makeEl(doc, "div", "pi-s-example-t", lines.slice(1).join("\n"))
            : null,
        ),
      );
    }
    addEl(value, wrap);
  } else if (key === "senses") {
    const list = makeEl(doc, "ul", "pi-s-list");
    for (const line of raw.split("\n")) {
      const text = line.trim();
      if (text && (!bodyKey || normalizeSectionText(text) !== bodyKey)) {
        addEl(list, makeEl(doc, "li", "pi-s-li", text));
      }
    }
    addEl(value, list);
  } else if (key === "collocations" || key === "related") {
    const chips = makeEl(doc, "div", "pi-s-chips");
    for (const part of raw.split(/\s*·\s*|\n/)) {
      const text = part.trim();
      if (text) addEl(chips, makeEl(doc, "span", "pi-s-chip", text));
    }
    addEl(value, chips);
  } else {
    value.textContent = raw;
  }
  return addEl(row, makeEl(doc, "span", "pi-s-k", section.label), value);
};

const formatCount = (template, count) =>
  String(template ?? "").replace("{n}", String(count));

function appendInlineText(doc, parent, text) {
  for (const part of String(text ?? "").split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)) {
    if (!part) continue;
    addEl(
      parent,
      part.length > 4 && part.startsWith("**") && part.endsWith("**")
        ? makeEl(doc, "strong", null, part.slice(2, -2))
        : part.length > 2 && part.startsWith("`") && part.endsWith("`")
          ? makeEl(doc, "code", "pi-s-md-code", part.slice(1, -1))
          : doc.createTextNode
            ? doc.createTextNode(part)
            : makeEl(doc, "span", null, part),
    );
  }
}

function renderRichAnswer(doc, container, raw) {
  const lines = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const listMatch = (line) => /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(line);
  const isQuote = (line) => /^\s*>\s?/.test(line);
  const isFence = (line) => /^\s*```/.test(line);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (isFence(line)) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !isFence(lines[i])) codeLines.push(lines[i++]);
      if (i < lines.length) i += 1;
      addEl(
        container,
        addEl(
          makeEl(doc, "pre", "pi-s-md-pre"),
          makeEl(doc, "code", null, codeLines.join("\n")),
        ),
      );
      continue;
    }
    if (isQuote(line)) {
      const quote = makeEl(doc, "blockquote", "pi-s-md-quote");
      for (let first = true; i < lines.length && isQuote(lines[i]); i += 1) {
        if (!first) addEl(quote, doc.createElement("br"));
        appendInlineText(doc, quote, lines[i].replace(/^\s*>\s?/, ""));
        first = false;
      }
      addEl(container, quote);
      continue;
    }
    const listStart = listMatch(line);
    if (listStart) {
      const ordered = /^\d/.test(listStart[1]);
      const list = makeEl(doc, ordered ? "ol" : "ul", "pi-s-md-list");
      while (i < lines.length) {
        const item = listMatch(lines[i]);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        const li = makeEl(doc, "li");
        appendInlineText(doc, li, item[2]);
        addEl(list, li);
        i += 1;
      }
      addEl(container, list);
      continue;
    }
    const p = makeEl(doc, "p");
    let first = true;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isFence(lines[i]) &&
      !isQuote(lines[i]) &&
      !listMatch(lines[i])
    ) {
      if (!first) addEl(p, doc.createElement("br"));
      appendInlineText(doc, p, lines[i]);
      first = false;
      i += 1;
    }
    if (!first) addEl(container, p);
    else i += 1;
  }
}

function buildSearchTrace(doc, webSearch, copy) {
  const searches = Array.isArray(webSearch?.searches)
    ? webSearch.searches.filter(
        (row) => row && typeof row.query === "string" && row.query.trim(),
      )
    : [];
  if (!searches.length) return null;
  const details = makeEl(doc, "details", "pi-s-search");
  setAttr(details, "open", "");
  const steps = makeEl(doc, "div", "pi-s-search-steps");
  for (const search of searches) {
    const count = Number.isFinite(search.resultCount)
      ? search.resultCount
      : Array.isArray(search.results)
        ? search.results.length
        : 0;
    addEl(
      steps,
      addEl(
        makeEl(doc, "div", "pi-s-search-step"),
        makeEl(doc, "span", "pi-s-search-q", search.query.trim()),
        makeEl(
          doc,
          "span",
          "pi-s-search-n",
          formatCount(copy.selFollowUpResultCount, count),
        ),
      ),
    );
  }
  return addEl(
    details,
    addEl(
      makeEl(doc, "summary", "pi-s-search-head"),
      makeEl(
        doc,
        "span",
        "pi-s-search-title",
        formatCount(copy.selFollowUpSearched, searches.length),
      ),
    ),
    steps,
  );
}

function buildSourceCards(doc, webSearch, copy) {
  const rows = Array.isArray(webSearch?.sources) ? webSearch.sources : [];
  const cards = [];
  const seen = new Set();
  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
    if (!rawUrl || seen.has(rawUrl)) continue;
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    seen.add(rawUrl);
    const card = makeEl(doc, "a", "pi-s-source");
    setAttr(card, "href", rawUrl);
    setAttr(card, "target", "_blank");
    setAttr(card, "rel", "noopener noreferrer");
    const snippet = String(item.snippet ?? "").trim();
    addEl(
      card,
      addEl(
        makeEl(doc, "div", "pi-s-source-top"),
        makeEl(
          doc,
          "span",
          "pi-s-source-title",
          String(item.title ?? "").trim() || parsed.hostname,
        ),
        makeEl(
          doc,
          "span",
          "pi-s-source-host",
          parsed.hostname.replace(/^www\./, ""),
        ),
      ),
      snippet ? makeEl(doc, "span", "pi-s-source-snippet", snippet) : null,
    );
    cards.push(card);
  }
  if (!cards.length) return null;
  const list = addEl(makeEl(doc, "div", "pi-s-search-steps"), ...cards);
  return addEl(
    makeEl(doc, "details", "pi-s-search pi-s-sources"),
    addEl(
      makeEl(doc, "summary", "pi-s-search-head"),
      makeEl(
        doc,
        "span",
        "pi-s-search-title",
        `${copy.selFollowUpSources} (${cards.length})`,
      ),
    ),
    list,
  );
}

function updateFollowLoading(doc, el, copy, pending, swap) {
  const p = pending?.progress;
  const phase =
    p?.phase === "searching" || p?.phase === "answering" ? p.phase : "thinking";
  const label =
    phase === "searching"
      ? copy.selFollowUpSearching
      : phase === "answering"
        ? copy.selFollowUpAnswering
        : copy.selFollowUpLoading;
  const query =
    phase === "searching" && typeof p?.query === "string" ? p.query.trim() : "";
  setAttr(el, "data-phase", phase);
  const hd = qs(el, ".pi-th");
  if (!hd) return;
  const prevT = qs(hd, ".pi-tt");
  const prevQ = qs(hd, ".pi-s-followup-query");
  if (!prevT || prevT.textContent !== label) {
    removeEl(prevT);
    const txt = makeEl(doc, "span", swap ? "pi-tt is-swap" : "pi-tt", label);
    if (prevQ && hd.insertBefore) hd.insertBefore(txt, prevQ);
    else {
      removeEl(prevQ);
      addEl(
        hd,
        txt,
        query ? makeEl(doc, "span", "pi-s-followup-query", query) : null,
      );
      return;
    }
  }
  if (query) {
    if (!prevQ || prevQ.textContent !== query) {
      removeEl(prevQ);
      addEl(hd, makeEl(doc, "span", "pi-s-followup-query", query));
    }
  } else removeEl(prevQ);
}

function buildFollowLoading(doc, copy, pending) {
  const bars = addEl(
    makeEl(doc, "div", "pi-tb"),
    makeEl(doc, "i"),
    makeEl(doc, "i"),
  );
  setAttr(bars, "aria-hidden", "true");
  const el = addEl(
    makeEl(doc, "div", "pi-s-followup-loading"),
    makeEl(doc, "span", "pi-th"),
    bars,
  );
  updateFollowLoading(doc, el, copy, pending, false);
  return el;
}

function scrollChatBottom(doc, el, smooth) {
  const top = el?.scrollHeight || 0;
  if (
    smooth &&
    el?.scrollTo &&
    !doc?.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  ) {
    try {
      el.scrollTo({ top, behavior: "smooth" });
      return;
    } catch {}
  }
  el.scrollTop = top;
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
