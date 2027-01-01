import { extractBlockText, extractCleanText } from "./dom-extractor.js";
import { MAX_STUDY_CONTEXT_CHARS } from "./protocol-constants.js";

export const OWN_SEL =
  ".pi-trans-node,.pi-trans-error-banner,.pi-trans-selection-popover,.pi-trans-speech-bar,.pi-trans-progress-bar,#pi-pure-trans-style,#pi-pure-trans-shadow-state";

const CTX_TAG_RE =
  /^(?:P|LI|H[1-6]|BLOCKQUOTE|DD|DT|SUMMARY|FIGCAPTION|CAPTION|LEGEND|TD|TH|DIV|ARTICLE|SECTION|MAIN|ASIDE)$/;
const ABBR_RE = /(?:^|[\s(])(?:e\.g|i\.e|mr|mrs|ms|dr|vs|etc)$/i;
const CLOSE_Q_RE = /["'”’)\]]/;

const escapeStackByDoc = new WeakMap();

export const removeEl = (n) =>
  n?.remove ? n.remove() : n?.parentNode?.removeChild?.(n);

export const setAttr = (el, k, v) => el?.setAttribute?.(k, v);
export const qs = (el, s) => el?.querySelector?.(s);
export const getSt = (s, k) => s?.getPropertyValue?.(k);
export const setSt = (s, k, v) =>
  v == null ? s?.removeProperty?.(k) : s?.setProperty?.(k, v);
export const addEl = (p, ...cs) => {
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

export function pushEscapeHandler(doc, id, onEscape) {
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

export function removeEscapeHandler(doc, id) {
  const state = escapeStackByDoc.get(doc);
  if (!state) return;
  const idx = state.stack.findIndex((item) => item.id === id);
  if (idx !== -1) state.stack.splice(idx, 1);
  if (state.stack.length === 0) {
    doc.removeEventListener?.("keydown", state.listener);
    escapeStackByDoc.delete(doc);
  }
}

export const initCard = (doc, cls, role, label) => {
  const el = makeEl(doc, "div", cls);
  setAttr(el, "translate", "no");
  setAttr(el, "role", role);
  setAttr(el, "aria-label", label);
  return el;
};

export const safeOpen = (fn) => {
  try {
    fn()?.catch?.(() => {});
  } catch {}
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
