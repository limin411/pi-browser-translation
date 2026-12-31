import { extractBlockText, extractCleanText } from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import { MAX_STUDY_CONTEXT_CHARS } from "./protocol-constants.js";

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";
export const SPEECH_BAR_CLASS = "pi-trans-speech-bar";
export const PROGRESS_BAR_CLASS = "pi-trans-progress-bar";
export const SELECTION_POPOVER_STYLES = `.pi-trans-selection-popover,.pi-trans-speech-bar,.pi-trans-progress-bar{position:fixed;z-index:2147483647;padding:12px 14px;border-radius:10px;border:1px solid #0f172a24;background:#fff;color:#0f172a;box-shadow:0 12px 32px #0f172a2e;font:13px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:left;letter-spacing:normal;direction:ltr;text-transform:none;font-style:normal;font-weight:400;text-shadow:none;box-sizing:border-box;& .pi-sel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font-weight:700;font-size:12px;line-height:1.4;font-family:inherit;color:#334155}& .pi-sel-body{max-height:240px;overflow-y:auto;white-space:pre-wrap;word-break:break-word;margin:0 0 8px;&.is-muted{color:#64748b}&.is-error{color:#7f1d1d}}& .pi-sel-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;color:#7f1d1d;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}& .pi-sel-actions{display:flex;gap:8px;justify-content:flex-end}& button{padding:4px 10px;border-radius:6px;border:1px solid #0f172a29;background:#f8fafc;color:#0f172a;font-size:12px;font-family:inherit;cursor:pointer}}.pi-trans-selection-popover{width:min(380px,calc(100vw - 24px));& .pi-sel-head{margin:-12px -14px 6px;padding:10px 14px 4px;cursor:grab;user-select:none;touch-action:none;&::after{content:"⋮⋮";color:#94a3b8;font-weight:400;letter-spacing:1px}}&.is-dragging{user-select:none;& .pi-sel-head{cursor:grabbing}}& .pi-sel-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;margin:0 0 4px}& .pi-sel-term{font-size:13.5px;font-weight:700}& .pi-sel-phon{font-size:12px;color:#64748b}& .pi-sel-pos,.pi-sel-k{padding:0 6px;border-radius:4px;font-size:11px;font-weight:600}& .pi-sel-pos{background:#eff6ff;color:#1d4ed8}& .pi-sel-dict{padding:0 6px;border-radius:4px;font-size:11px;font-weight:600;background:#ecfdf5;color:#047857}& .pi-sel-study{max-height:220px;overflow-y:auto;margin:0 0 8px;padding-top:8px;border-top:1px solid #0f172a14;display:flex;flex-direction:column;gap:6px}& .pi-sel-sec{display:flex;gap:8px;align-items:baseline;font-size:12.5px;line-height:1.5}& .pi-sel-k{flex-shrink:0;padding:1px 6px;background:#f1f5f9;color:#475569}& .pi-sel-v{flex:1;min-width:0;color:#334155;white-space:pre-wrap;word-break:break-word}}.pi-trans-speech-bar{bottom:16px;right:16px;max-width:min(360px,calc(100vw - 24px));&.is-row{display:flex;align-items:center;gap:10px;padding:8px 12px}&.is-error{border-color:#b91c1c59;background:#fef2f2;color:#7f1d1d}& .pi-tts-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0;background:#94a3b8;&.is-playing{background:#2563eb}}& .pi-tts-msg{font-weight:500;white-space:nowrap}}.pi-trans-progress-bar{bottom:16px;right:16px;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;max-width:min(330px,calc(100vw - 24px));& .pi-trans-progress-text{font-weight:500;white-space:nowrap}& .pi-trans-progress-track{position:relative;flex-shrink:0;width:64px;height:4px;border-radius:999px;background:#e2e8f0;overflow:hidden;&::after{content:"";position:absolute;top:0;bottom:0;left:0;width:40%;border-radius:999px;background:#2563eb;animation:pi-trans-progress-slide 1.1s ease-in-out infinite}}& button{padding:4px 10px;border-radius:6px;border:1px solid #0f172a29;background:#f8fafc;color:#0f172a;font-size:12px;font-family:inherit;cursor:pointer}}@keyframes pi-trans-progress-slide{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}`;

const OWN_SEL =
  ".pi-trans-node,.pi-trans-error-banner,.pi-trans-selection-popover,.pi-trans-speech-bar,.pi-trans-progress-bar,#pi-pure-trans-style,#pi-pure-trans-shadow-state";
const CTX_TAG_RE =
  /^(?:P|LI|H[1-6]|BLOCKQUOTE|DD|DT|SUMMARY|FIGCAPTION|CAPTION|LEGEND|TD|TH|DIV|ARTICLE|SECTION|MAIN|ASIDE)$/;
const ABBR_RE = /(?:^|[\s(])(?:e\.g|i\.e|mr|mrs|ms|dr|vs|etc)$/i;
const CLOSE_Q_RE = /["'”’)\]]/;

const popoverStateByDoc = new WeakMap();
const speechCleanupByDoc = new WeakMap();
const escapeStackByDoc = new WeakMap();

export const removeEl = (n) =>
  n?.remove ? n.remove() : n?.parentNode?.removeChild?.(n);

export const makeEl = (doc, tag, cls, txt) => {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
};

export const addBtn = (doc, p, lbl, fn, cls) => {
  const b = makeEl(doc, "button", cls, lbl);
  b.setAttribute("type", "button");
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
  el.setAttribute("translate", "no");
  el.setAttribute("role", role);
  el.setAttribute("aria-label", label);
  return el;
};

export const appendErrActs = (
  doc,
  box,
  copy,
  actions,
  close,
  cls = "pi-sel-actions",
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
  const w = r?.width || el.offsetWidth || Math.min(380, Math.max(180, vw - 24));
  const h = r?.height || el.offsetHeight || 160;
  const x = clamp(left, vw > 0 ? vw - w : null, pad);
  const y = clamp(top, vh > 0 ? vh - h : null, pad);
  st.removeProperty?.("right");
  st.setProperty("left", `${x}px`);
  st.setProperty("top", `${y}px`);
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
    st.removeProperty?.("left");
    st.setProperty("top", "16px");
    return st.setProperty("right", "16px");
  }
  const h = el.offsetHeight || 160;
  const below = rect.bottom + 8;
  const above = rect.top - h - 8;
  const top = below + h <= vh - 12 ? below : above >= 12 ? above : below;
  setPopPos(doc, el, rect.left, top, 12);
}

function bindDrag(doc, pop, head, getPos) {
  const win = doc?.defaultView;
  let drag = null;
  const cap = (m, id) => {
    try {
      if (id != null) head[m]?.(id);
    } catch {}
  };
  const wrongId = (e) =>
    e?.pointerId != null && drag.id != null && e.pointerId !== drag.id;
  const okXY = (e) =>
    Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY);
  const coord = (r, st, k) =>
    Number.isFinite(r?.[k]) ? r[k] : parseFloat(st?.getPropertyValue?.(k)) || 0;
  const toggle = (on) => {
    const m = on ? "addEventListener" : "removeEventListener";
    for (const [ev, fn] of [
      ["pointermove", move],
      ["pointerup", end],
      ["pointercancel", end],
    ]) {
      doc[m]?.(ev, fn);
    }
    win?.[m]?.("blur", end);
  };
  const end = (e) => {
    if (!drag || wrongId(e)) return;
    const { id } = drag;
    drag = null;
    pop.classList?.remove?.("is-dragging");
    cap("releasePointerCapture", id);
    toggle(false);
  };
  const move = (e) => {
    if (!drag || wrongId(e) || !okXY(e)) return;
    const p = setPopPos(doc, pop, e.clientX + drag.ox, e.clientY + drag.oy);
    const pos = getPos();
    if (p && pos) Object.assign(pos, p);
  };
  const onDown = (e) => {
    if (
      (e?.button !== undefined && e.button !== 0) ||
      e?.isPrimary === false ||
      !okXY(e)
    ) {
      return;
    }
    e.preventDefault?.();
    end();
    const r = pop.getBoundingClientRect?.();
    drag = {
      id: e.pointerId,
      ox: coord(r, pop.style, "left") - e.clientX,
      oy: coord(r, pop.style, "top") - e.clientY,
    };
    pop.classList?.add?.("is-dragging");
    cap("setPointerCapture", e.pointerId);
    toggle(true);
  };
  head.addEventListener?.("pointerdown", onDown);
  return () => {
    end();
    head.removeEventListener?.("pointerdown", onDown);
  };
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
    const hasProgress = Boolean(doc?.querySelector?.(`.${PROGRESS_BAR_CLASS}`));
    const speech = doc?.querySelector?.(`.${SPEECH_BAR_CLASS}`);
    if (!speech?.style?.setProperty) return;
    if (hasProgress) speech.style.setProperty("bottom", "68px");
    else speech.style.removeProperty?.("bottom");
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
  bar.appendChild(
    makeEl(doc, "span", "pi-trans-progress-text", copy.selLoading),
  );
  const track = makeEl(doc, "div", "pi-trans-progress-track");
  track.setAttribute("aria-hidden", "true");
  bar.appendChild(track);
  const stop = addBtn(
    doc,
    bar,
    copy.selStop,
    () => actions.onStop?.(),
    "pi-trans-progress-stop",
  );
  stop.setAttribute("aria-label", copy.selStop);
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
    bar.appendChild(makeEl(doc, "div", "pi-sel-head", copy.selSpeakTitle));
    bar.appendChild(
      makeEl(
        doc,
        "div",
        "pi-sel-body is-error",
        String(payload?.text ?? "") || copy.errorDefaultMessage,
      ),
    );
    if (typeof payload?.code === "string" && payload.code) {
      bar.appendChild(makeEl(doc, "span", "pi-sel-code", payload.code));
    }
    appendErrActs(doc, bar, copy, actions, () => close(false));
  } else {
    const p = st === "playing";
    bar.appendChild(
      makeEl(doc, "span", p ? "pi-tts-dot is-playing" : "pi-tts-dot"),
    );
    bar.appendChild(
      makeEl(
        doc,
        "span",
        "pi-tts-msg",
        p ? copy.selSpeakPlaying : copy.selSpeakLoading,
      ),
    );
    addBtn(
      doc,
      bar,
      copy.selStop,
      () => close(true),
      "pi-tts-stop",
    ).setAttribute("aria-busy", p ? "false" : "true");
  }
  (doc.body || doc.documentElement)?.appendChild(bar);
  syncSpeechBarOffset(doc);
  pushEscapeHandler(doc, "speech", () => close(!isErr));
  speechCleanupByDoc.set(doc, () => {});
  return bar;
}

export function captureSelectionRect(doc) {
  try {
    const sel = resolveActiveSelection(doc);
    const r = sel?.rangeCount
      ? sel.getRangeAt(0)?.getBoundingClientRect?.()
      : null;
    if (r && (r.width || r.height)) {
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        width: r.width,
        height: r.height,
      };
    }
    if (typeof sel?.getComposedRanges === "function") {
      const ranges = sel.getComposedRanges();
      const first = ranges?.[0];
      if (first && doc.createRange) {
        const cr = doc.createRange();
        cr.setStart(first.startContainer, first.startOffset);
        cr.setEnd(first.endContainer, first.endOffset);
        const crRect = cr.getBoundingClientRect?.();
        if (crRect && (crRect.width || crRect.height)) {
          return {
            top: crRect.top,
            bottom: crRect.bottom,
            left: crRect.left,
            width: crRect.width,
            height: crRect.height,
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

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
  let state;
  if (canReuse) {
    state = existing;
    pop = state.pop;
    head = state.head;
    if (state.copyTimer !== null) {
      clearTimeout(state.copyTimer);
      state.copyTimer = null;
    }
    pop.setAttribute("role", status === "error" ? "alert" : "dialog");
    pop.setAttribute("aria-label", copy.selTitle);
    head.textContent = copy.selTitle;
    state.pos = actions.pos;
    // Remove previous content nodes while keeping `head` intact.
    const existingChildren =
      pop.childNodes?.length > 0 ? pop.childNodes : (pop.children ?? []);
    for (const child of Array.from(existingChildren)) {
      if (child !== head) removeEl(child);
    }
  } else {
    pop = initCard(
      doc,
      SELECTION_POPOVER_CLASS,
      status === "error" ? "alert" : "dialog",
      copy.selTitle,
    );
    head = mk("div", "pi-sel-head", copy.selTitle);
    pop.appendChild(head);
    state = {
      pop,
      head,
      pos: actions.pos,
      copyTimer: null,
      endDrag: null,
      cleanup() {
        state.endDrag?.();
        if (state.copyTimer !== null) {
          clearTimeout(state.copyTimer);
          state.copyTimer = null;
        }
      },
    };
    (doc.body || doc.documentElement)?.appendChild(pop);
    state.endDrag = bindDrag(doc, pop, head, () => state.pos);
    popoverStateByDoc.set(doc, state);
  }

  if (fromDictionary) {
    const meta = mk("div", "pi-sel-meta");
    meta.appendChild(mk("span", "pi-sel-dict", copy.selDictionaryBadge));
    pop.appendChild(meta);
  }

  const showTerm = Boolean(payload?.sourceText && !study?.hideTerm);
  if (study && (study.phonetic || study.pos || (secs.length && showTerm))) {
    const meta = mk("div", "pi-sel-meta");
    if (showTerm) {
      meta.appendChild(mk("span", "pi-sel-term", payload.sourceText));
    }
    if (study.phonetic) {
      meta.appendChild(mk("span", "pi-sel-phon", study.phonetic));
    }
    if (study.pos) meta.appendChild(mk("span", "pi-sel-pos", study.pos));
    pop.appendChild(meta);
  }

  const bodyCls =
    status === "loading" ? "is-muted" : status === "error" ? "is-error" : "";
  pop.appendChild(
    mk(
      "div",
      bodyCls ? `pi-sel-body ${bodyCls}` : "pi-sel-body",
      status === "loading"
        ? copy.selLoading
        : text || (status === "error" ? copy.errorDefaultMessage : ""),
    ),
  );
  if (secs.length) {
    const list = mk("div", "pi-sel-study");
    for (const s of secs) {
      const row = mk("div", "pi-sel-sec");
      row.appendChild(mk("span", "pi-sel-k", s.label));
      row.appendChild(mk("span", "pi-sel-v", s.text));
      list.appendChild(row);
    }
    pop.appendChild(list);
  }
  if (status === "error" && code) {
    pop.appendChild(mk("span", "pi-sel-code", code));
  }

  const dismiss = () => {
    clearSelectionPopover(doc);
    actions.onDismiss?.();
  };
  const acts = mk("div", "pi-sel-actions");
  if (status === "ready" && text) {
    const cp = addBtn(doc, acts, copy.selCopy, () => {
      const done = () => {
        cp.textContent = copy.selCopied;
        if (state.copyTimer !== null) clearTimeout(state.copyTimer);
        state.copyTimer = setTimeout(() => {
          cp.textContent = copy.selCopy;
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
  if (status === "error" && typeof actions.onOpenOptions === "function") {
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  }
  addBtn(doc, acts, copy.errorBannerClose, dismiss);
  pop.appendChild(acts);

  positionPopover(doc, pop, actions.anchorRect ?? null, actions.pos);
  pushEscapeHandler(doc, "popover", dismiss);
  return pop;
}
