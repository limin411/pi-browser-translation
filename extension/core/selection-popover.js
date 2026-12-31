import { extractBlockText, extractCleanText } from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import {
  DEFAULT_SELECTION_CHAT_WIDTH,
  MAX_STUDY_CONTEXT_CHARS,
  MIN_SELECTION_CHAT_WIDTH,
  normalizeSelectionChatWidth,
} from "./protocol-constants.js";

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";
export const SPEECH_BAR_CLASS = "pi-trans-speech-bar";
export const PROGRESS_BAR_CLASS = "pi-trans-progress-bar";
const SELECTION_POPOVER_BASE_STYLES = `.pi-trans-selection-popover,.pi-trans-speech-bar,.pi-trans-progress-bar{position:fixed;z-index:2147483647;padding:12px 14px;border-radius:10px;border:1px solid #0f172a24;background:#fff;color:#0f172a;box-shadow:0 12px 32px #0f172a2e;font:13px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:left;letter-spacing:normal;direction:ltr;text-transform:none;font-style:normal;font-weight:400;text-shadow:none;box-sizing:border-box;& .pi-sel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font-weight:700;font-size:12px;line-height:1.4;font-family:inherit;color:#334155}& .pi-sel-body{max-height:240px;overflow-y:auto;white-space:pre-wrap;word-break:break-word;margin:0 0 8px;&.is-muted{color:#64748b}&.is-error{color:#7f1d1d}}& .pi-sel-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;color:#7f1d1d;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}& .pi-sel-actions{display:flex;gap:8px;justify-content:flex-end}& button{padding:4px 10px;border-radius:6px;border:1px solid #0f172a29;background:#f8fafc;color:#0f172a;font-size:12px;font-family:inherit;cursor:pointer}}.pi-trans-speech-bar{bottom:16px;right:16px;max-width:min(360px,calc(100vw - 24px));&.is-row{display:flex;align-items:center;gap:10px;padding:8px 12px}&.is-error{border-color:#b91c1c59;background:#fef2f2;color:#7f1d1d}& .pi-tts-dot{width:8px;height:8px;border-radius:50%;flex:none;background:#94a3b8;&.is-playing{background:#2563eb}}& .pi-tts-msg{font-weight:500;white-space:nowrap}}.pi-trans-progress-bar{bottom:16px;right:16px;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;max-width:min(330px,calc(100vw - 24px));& .pi-trans-progress-text{font-weight:500;white-space:nowrap}& .pi-trans-progress-track{position:relative;flex:none;width:64px;height:4px;border-radius:999px;background:#e2e8f0;overflow:hidden;&::after{content:"";position:absolute;top:0;bottom:0;left:0;width:40%;border-radius:999px;background:#2563eb;animation:pi-trans-progress-slide 1.1s ease-in-out infinite}}}@keyframes pi-trans-progress-slide{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}`;

export const SELECTION_CHAT_PANE_WIDTH = DEFAULT_SELECTION_CHAT_WIDTH;
export const SELECTION_CHAT_OVERLAY_MAX_VIEWPORT = 920;
export const SELECTION_POPOVER_STYLES = `${SELECTION_POPOVER_BASE_STYLES}
.pi-trans-selection-popover{width:min(480px,calc(100vw - 24px));max-width:calc(100vw - 8px);max-height:min(65vh,calc(100vh - 24px));display:flex;flex-direction:row;gap:12px;padding:0;border:0;background:none;box-shadow:none;line-height:1.6;&.has-custom-height{max-height:calc(100vh - 16px)}&.has-chat{min-height:min(60vh,calc(100vh - 24px))}&.is-dragging,&.is-resizing{user-select:none}
&>.pi-sel-card-pane,&>.pi-sel-chat-pane{background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 16px 40px -12px #0f172a3d}
& .pi-sel-card-pane{display:flex;flex-direction:column;flex:auto;min-width:0;min-height:0}
& .pi-sel-head{flex:none;gap:8px;padding:10px 10px 2px 16px;cursor:grab;user-select:none;touch-action:none;color:#64748b;font-size:11.5px;font-weight:600}&.is-dragging .pi-sel-head{cursor:grabbing}
& .pi-sel-head::before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:linear-gradient(135deg,#60a5fa,#2563eb)}& .pi-sel-head-grip{margin-left:auto;flex:none;width:10px;height:14px;background-image:radial-gradient(circle,#cbd5e1 1px,transparent 1.4px);background-size:5px 5px}
& .pi-sel-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:8px;background:none;color:#94a3b8;font-size:13px;line-height:1}& .pi-sel-close:hover{background:#f1f5f9;color:#334155}& .pi-sel-chat-close{display:none}&.is-chat-overlay .pi-sel-chat-close{display:inline-flex}
& .pi-sel-scroll{flex:auto;min-height:0;overflow-y:auto;padding:4px 16px 12px}
& .pi-sel-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin:2px 0 0}& .pi-sel-term{font-size:19px;font-weight:700;line-height:1.35}& .pi-sel-phon{font-size:13px;color:#64748b}
& .pi-sel-pos,& .pi-sel-dict{display:inline-flex;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:600}& .pi-sel-pos{background:#eff6ff;color:#1d4ed8}& .pi-sel-dict{background:#ecfdf5;color:#047857}
& .pi-sel-body{max-height:none;overflow:visible;margin:8px 0 0;font-size:15px;font-weight:600;line-height:1.55}
& .pi-sel-body.is-muted{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:400}& .pi-sel-body.is-error{font-size:13px;font-weight:500;color:#b91c1c}
& .pi-sel-body.is-muted::before,& .pi-sel-followup-loading::before{content:"";flex:none;width:12px;height:12px;border-radius:50%;border:2px solid #dbe3ee;border-top-color:#2563eb;animation:pi-sel-spin .8s linear infinite}
& .pi-sel-code{margin:8px 0 0;padding:2px 8px;border-radius:6px;background:#fef2f2;color:#b91c1c}
& .pi-sel-study{margin:12px 0 0;padding:12px 0 0;border-top:1px solid #eef2f7;display:flex;flex-direction:column;gap:10px}
& .pi-sel-sec{display:grid;grid-template-columns:minmax(48px,96px) minmax(0,1fr);gap:12px;align-items:baseline}& .pi-sel-k{color:#94a3b8;font-size:11.5px;font-weight:600}& .pi-sel-v{min-width:0;color:#334155;white-space:pre-wrap;word-break:break-word}
& .pi-sel-list{margin:0;padding-left:18px;list-style:disc}& .pi-sel-li{display:list-item}& .pi-sel-li::marker{color:#cbd5e1}& .pi-sel-li+.pi-sel-li{margin-top:3px}
& .pi-sel-chips{display:flex;flex-wrap:wrap;gap:6px}& .pi-sel-chip{display:inline-flex;padding:1px 9px;border-radius:8px;background:#f1f5f9;color:#334155;font-size:12.5px}
& .pi-sel-examples{display:flex;flex-direction:column;gap:8px}& .pi-sel-example{padding:8px 10px;border-radius:4px 10px 10px;background:#f8fafc;border-left:2px solid #bfdbfe}& .pi-sel-example-t{margin-top:2px;color:#64748b;font-size:12.5px}
& .pi-sel-followup-quick{flex:none;display:flex;flex-wrap:wrap;gap:8px;padding:10px 16px 12px;border-top:1px solid #eef2f7}& .pi-sel-card-pane:has(>.pi-sel-followup-quick)>.pi-sel-actions{border-top:0;padding-top:2px}
& .pi-sel-followup-quick-btn{padding:5px 12px;border-radius:999px;border:1px solid #dbe3ee;background:#fff;color:#1d4ed8;font-size:12.5px;font-weight:600}& .pi-sel-followup-quick-btn:hover:not(:disabled){background:#eff6ff;border-color:#bfdbfe}
& .pi-sel-actions{flex:none;flex-wrap:wrap;align-items:center;padding:10px 20px 14px 16px;border-top:1px solid #eef2f7}& .pi-sel-actions>button:last-child{margin-left:auto}
& .pi-sel-actions button{padding:6px 12px;border-radius:9px;border:1px solid #e2e8f0;background:#fff;color:#334155;font-size:12.5px;font-weight:600}& .pi-sel-actions button:hover:not(:disabled){background:#f8fafc;border-color:#cbd5e1;color:#0f172a}
& .pi-sel-actions .pi-sel-followup-toggle{border-color:transparent;background:linear-gradient(180deg,#3b82f6,#2563eb);color:#fff;box-shadow:0 1px 2px #2563eb59}& .pi-sel-actions .pi-sel-followup-toggle:hover:not(:disabled){background:linear-gradient(180deg,#2563eb,#1d4ed8);border-color:transparent;color:#fff}& .pi-sel-actions .pi-sel-followup-toggle[aria-expanded="true"]{background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe;box-shadow:none}
& button:disabled{opacity:.55;cursor:default}& button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
& .pi-sel-chat-pane{display:flex;flex-direction:column;flex:none;width:${SELECTION_CHAT_PANE_WIDTH}px;min-height:0}& .pi-sel-chat-pane[hidden]{display:none}&.is-chat-overlay .pi-sel-card-pane{display:none}&.is-chat-overlay .pi-sel-chat-pane{flex:auto;width:100%}
& .pi-sel-chat-head{flex:none;display:flex;align-items:center;gap:8px;padding:10px 12px 10px 16px;border-bottom:1px solid #e8edf4}& .pi-sel-chat-title{flex:none;font-size:13px;font-weight:700}
& .pi-sel-chat-term{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 9px;border-radius:999px;background:#f1f5f9;color:#64748b;font-size:11.5px}
& .pi-sel-chat-collapse{flex:none;margin-left:auto;padding:4px 10px;border-radius:8px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12px;font-weight:600}& .pi-sel-chat-collapse:hover{background:#f8fafc;color:#0f172a}
& .pi-sel-chat-scroll{flex:auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;padding:14px 16px}& .pi-sel-followup-thread{display:flex;flex-direction:column;gap:14px}& .pi-sel-followup-round{display:flex;flex-direction:column;gap:8px}
& .pi-sel-followup-q{align-self:flex-end;max-width:85%;padding:7px 12px;border-radius:14px 14px 4px;background:linear-gradient(180deg,#3b82f6,#2563eb);color:#fff;font-size:13px;font-weight:500;white-space:pre-wrap;word-break:break-word;box-shadow:0 1px 2px #2563eb40}
& .pi-sel-followup-a{padding:10px 12px;border-radius:4px 14px 14px;border:1px solid #e8edf4;color:#1e293b;font-size:13px;line-height:1.65;white-space:pre-wrap;word-break:break-word;box-shadow:0 1px 2px #0f172a0d}
& .pi-sel-followup-loading{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;padding:10px 12px;border-radius:4px 14px 14px;border:1px solid #e8edf4;color:#64748b;font-size:12.5px}
& .pi-sel-followup-error{padding:9px 12px;border-radius:4px 14px 14px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:12.5px;white-space:pre-wrap;word-break:break-word}& .pi-sel-followup-retry{align-self:flex-start;padding:4px 10px;border-radius:8px;border:1px solid #fecaca;background:#fff;color:#b91c1c;font-size:12px;font-weight:600}& .pi-sel-followup-retry:hover{background:#fef2f2}
& .pi-sel-followup-empty{margin:auto 0;padding:20px 16px;text-align:center;font-size:12.5px;color:#94a3b8;border:1px dashed #dbe3ee;border-radius:12px}
& .pi-sel-followup-controls{flex:none;display:flex;flex-direction:column;gap:8px;padding:10px 12px 12px;border-top:1px solid #e8edf4}& .pi-sel-followup-controls .pi-sel-followup-quick{padding:0;border-top:0}& .pi-sel-followup-form{display:flex;gap:8px}
& .pi-sel-followup-input{flex:1;min-width:0;padding:8px 12px;border-radius:10px;border:1px solid #dbe3ee;background:#fff;color:#0f172a;font:inherit;font-size:13px;line-height:1.5;outline:none}& .pi-sel-followup-input:focus{border-color:#2563eb;box-shadow:0 0 0 3px #2563eb26}
& .pi-sel-followup-send{padding:8px 16px;border-radius:10px;border:1px solid #0000;background:linear-gradient(180deg,#3b82f6,#2563eb);color:#fff;font-size:13px;font-weight:600;line-height:1.5}& .pi-sel-followup-send:hover:not(:disabled){background:linear-gradient(180deg,#2563eb,#1d4ed8)}
& .pi-sel-resize{position:absolute;right:0;bottom:0;width:18px;height:18px;cursor:nwse-resize;touch-action:none}& .pi-sel-resize::before,& .pi-sel-resize::after{content:"";position:absolute;border-right:1.5px solid #cbd5e1;border-bottom:1.5px solid #cbd5e1}& .pi-sel-resize::after{right:6px;bottom:6px;width:8px;height:8px}& .pi-sel-resize::before{right:10px;bottom:10px;width:4px;height:4px}& .pi-sel-resize:hover::before,& .pi-sel-resize:hover::after{border-color:#94a3b8}& .pi-sel-resize[hidden]{display:none}}
@keyframes pi-sel-spin{to{transform:rotate(360deg)}}
`;

const OWN_SEL =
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
  const inlineW = parseFloat(el.style?.getPropertyValue?.("width"));
  const w =
    r?.width ||
    el.offsetWidth ||
    (Number.isFinite(inlineW) ? inlineW : 0) ||
    Math.min(480, Math.max(180, vw - 24));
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
      !okXY(e) ||
      e?.target?.closest?.("button")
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

const normalizePopupSize = (size) => ({
  width: Math.max(0, Math.round(Number(size?.width) || 0)),
  height: Math.max(0, Math.round(Number(size?.height) || 0)),
});

function applyPopupSize(pop, size, state) {
  const st = pop?.style;
  if (!st?.setProperty) return;
  const next = normalizePopupSize(size);
  const chatOpen = Boolean(state?.chatOpen);
  const overlay = Boolean(state?.chatOverlay);
  const chatWidth = state?.chatWidth || SELECTION_CHAT_PANE_WIDTH;
  const chatSt = state?.chatPane?.style;
  if (chatOpen && !overlay) {
    const cardWidth = state?.dcw || (next.width > 0 ? next.width : 480);
    st.setProperty("width", `${cardWidth + chatWidth + 12}px`);
    chatSt?.setProperty?.("width", `${chatWidth}px`);
  } else {
    chatSt?.removeProperty?.("width");
    if (next.width > 0) st.setProperty("width", `${next.width}px`);
    else st.removeProperty?.("width");
  }
  if (next.height > 0) st.setProperty("height", `${next.height}px`);
  else st.removeProperty?.("height");
  pop.classList?.toggle?.("has-custom-height", next.height > 0);
}

function bindResize(doc, pop, handle, state) {
  const win = doc?.defaultView;
  let drag = null;
  const cap = (m, id) => {
    try {
      if (id != null) handle[m]?.(id);
    } catch {}
  };
  const okXY = (e) =>
    Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY);
  const wrongId = (e) =>
    e?.pointerId != null && drag?.id != null && e.pointerId !== drag.id;
  const parsePx = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  };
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
    if (!drag || (e && wrongId(e))) return;
    const { id, changed, cw, chatMode } = drag;
    drag = null;
    state.dcw = 0;
    pop.classList?.remove?.("is-resizing");
    cap("releasePointerCapture", id);
    toggle(false);
    if (changed) {
      try {
        state.actions?.onResizeEnd?.(
          chatMode
            ? {
                width: state.size.width,
                height: state.size.height,
                chatWidth: normalizeSelectionChatWidth(cw),
              }
            : { width: state.size.width, height: state.size.height },
        );
      } catch {}
    }
  };
  const move = (e) => {
    if (!drag || wrongId(e) || !okXY(e)) return;
    e.preventDefault?.();
    const [vw, vh] = getViewSize(doc);
    const dx = e.clientX - drag.sx;
    const dy = e.clientY - drag.sy;
    const maxW = vw > 0 ? Math.max(160, drag.startW, vw - drag.left - 8) : null;
    const maxH = vh > 0 ? Math.max(120, drag.sh, vh - drag.top - 8) : null;
    const baseMinH =
      state.chatOpen && vh > 0 ? Math.max(180, Math.round(vh * 0.6)) : 180;
    const minH = Math.min(baseMinH, maxH ?? baseMinH);
    let h = drag.sh + dy;
    h = maxH === null ? Math.max(h, minH) : Math.min(Math.max(h, minH), maxH);
    h = Math.round(h);
    let heightChanged = false;
    if (h !== drag.h) {
      drag.h = h;
      heightChanged = true;
      drag.changed = true;
      state.size = {
        ...state.size,
        height: h === drag.sh ? drag.origH : h,
      };
    }
    if (drag.chatMode) {
      const maxChatW =
        maxW === null
          ? null
          : Math.max(
              MIN_SELECTION_CHAT_WIDTH,
              drag.sw,
              maxW - drag.cardWidth - 12,
            );
      let cw = drag.sw + dx;
      cw =
        maxChatW === null
          ? Math.max(cw, MIN_SELECTION_CHAT_WIDTH)
          : Math.min(Math.max(cw, MIN_SELECTION_CHAT_WIDTH), maxChatW);
      cw = Math.round(cw);
      let chatChanged = false;
      if (cw !== drag.cw) {
        drag.cw = cw;
        chatChanged = true;
        drag.changed = true;
        state.chatWidth = normalizeSelectionChatWidth(
          cw === drag.sw ? drag.origC : cw,
        );
      }
      if (chatChanged || heightChanged) {
        applyPopupSize(pop, state.size, state);
      }
      return;
    }
    const minW = Math.min(320, maxW ?? 320);
    let w = drag.sw + dx;
    w = maxW === null ? Math.max(w, minW) : Math.min(Math.max(w, minW), maxW);
    w = Math.round(w);
    let widthChanged = false;
    if (w !== drag.w) {
      drag.w = w;
      widthChanged = true;
      drag.changed = true;
      state.size = {
        ...state.size,
        width: w === drag.startW ? drag.origW : w,
      };
    }
    if (widthChanged || heightChanged) {
      applyPopupSize(pop, state.size, state);
    }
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
    e.stopPropagation?.();
    end();
    const r = pop.getBoundingClientRect?.();
    const [vw] = getViewSize(doc);
    const st = pop.style;
    const startW = Math.round(
      parsePx(r?.width) ??
        parsePx(st?.getPropertyValue?.("width")) ??
        (vw > 0 ? Math.min(480, Math.max(180, vw - 24)) : 480),
    );
    const startH = Math.round(
      parsePx(r?.height) ?? parsePx(st?.getPropertyValue?.("height")) ?? 360,
    );
    const left =
      parsePx(r?.left) ?? parsePx(st?.getPropertyValue?.("left")) ?? 0;
    const top = parsePx(r?.top) ?? parsePx(st?.getPropertyValue?.("top")) ?? 0;
    const chatMode = Boolean(state.chatOpen && !state.chatOverlay);
    const savedW = state.size.width > 0 ? state.size.width : 480;
    const renderedCardW = chatMode
      ? Math.round(state.cardPane?.getBoundingClientRect?.().width || 0)
      : 0;
    const cardWidth = chatMode ? renderedCardW || savedW : savedW;
    state.dcw = chatMode ? cardWidth : 0;
    const startChat = normalizeSelectionChatWidth(state.chatWidth);
    drag = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      sw: chatMode ? startChat : startW,
      cw: chatMode ? startChat : 0,
      sh: startH,
      startW,
      w: startW,
      h: startH,
      origW: state.size.width,
      origH: state.size.height,
      origC: state.chatWidth,
      left,
      top,
      changed: false,
      chatMode,
      cardWidth,
    };
    pop.classList?.add?.("is-resizing");
    cap("setPointerCapture", e.pointerId);
    toggle(true);
  };
  handle.addEventListener?.("pointerdown", onDown);
  return () => {
    end();
    handle.removeEventListener?.("pointerdown", onDown);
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

const normalizeSectionText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(SECTION_COMPARE_RE, "");

const buildSectionRow = (doc, section, bodyKey = "") => {
  const key =
    typeof section.key === "string" && SECTION_KEYS.has(section.key)
      ? section.key
      : "";
  const row = makeEl(doc, "div", key ? `pi-sel-sec is-${key}` : "pi-sel-sec");
  if (key) row.setAttribute("data-key", key);
  row.appendChild(makeEl(doc, "span", "pi-sel-k", section.label));
  const value = makeEl(doc, "div", "pi-sel-v");
  const raw = String(section.text ?? "");
  if (key === "example") {
    const wrap = makeEl(doc, "div", "pi-sel-examples");
    for (const block of raw.split(/\n{2,}/)) {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (!lines.length) continue;
      const item = makeEl(doc, "div", "pi-sel-example");
      item.appendChild(makeEl(doc, "div", "pi-sel-example-s", lines[0]));
      if (lines.length > 1) {
        item.appendChild(
          makeEl(doc, "div", "pi-sel-example-t", lines.slice(1).join("\n")),
        );
      }
      wrap.appendChild(item);
    }
    value.appendChild(wrap);
  } else if (key === "senses") {
    const list = makeEl(doc, "ul", "pi-sel-list");
    for (const line of raw.split("\n")) {
      const text = line.trim();
      if (!text || (bodyKey && normalizeSectionText(text) === bodyKey)) {
        continue;
      }
      list.appendChild(makeEl(doc, "li", "pi-sel-li", text));
    }
    value.appendChild(list);
  } else if (key === "collocations" || key === "related") {
    const chips = makeEl(doc, "div", "pi-sel-chips");
    for (const part of raw.split(/\s*·\s*|\n/)) {
      const text = part.trim();
      if (text) chips.appendChild(makeEl(doc, "span", "pi-sel-chip", text));
    }
    value.appendChild(chips);
  } else {
    value.textContent = raw;
  }
  row.appendChild(value);
  return row;
};

const moveNodeTo = (node, parent) => {
  if (!node || !parent) return;
  if (node.parentNode) node.parentNode.removeChild?.(node);
  parent.appendChild(node);
};

const isChatOverlayViewport = (doc) => {
  const [vw] = getViewSize(doc);
  return vw > 0 && vw <= SELECTION_CHAT_OVERLAY_MAX_VIEWPORT;
};

const clampPopoverPosition = (doc, pop, state) => {
  const st = pop?.style;
  const left = parseFloat(st?.getPropertyValue?.("left"));
  const top = parseFloat(st?.getPropertyValue?.("top"));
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
    if (disabled) {
      btn.setAttribute("disabled", "");
      btn.disabled = true;
    } else {
      btn.removeAttribute("disabled");
      btn.disabled = false;
    }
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
    pop.setAttribute("role", status === "error" ? "alert" : "dialog");
    pop.setAttribute("aria-label", copy.selTitle);
    state.pos = actions.pos;
    state.actions = actions;
    state.chatOpen = false;
    state.chatOverlay = false;
    state.chatPane = null;
    pop.classList?.remove?.("has-chat", "is-chat-overlay");
    // Remove previous content nodes while keeping the header, card shell and resize grip.
    const existingChildren =
      pop.childNodes?.length > 0 ? pop.childNodes : (pop.children ?? []);
    for (const child of Array.from(existingChildren)) {
      if (child !== cardPane && child !== handle) removeEl(child);
    }
    const cardChildren =
      cardPane.childNodes?.length > 0
        ? cardPane.childNodes
        : (cardPane.children ?? []);
    for (const child of Array.from(cardChildren)) {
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
    handle = mk("div", "pi-sel-resize");
    handle.setAttribute("aria-hidden", "true");
    cardPane = mk("div", "pi-sel-card-pane");
    cardPane.appendChild(head);
    pop.appendChild(cardPane);
    pop.appendChild(handle);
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
  applyPopupSize(pop, state.size, state);
  handle.hidden = status !== "ready";
  handle.setAttribute("aria-hidden", "true");

  // Header doubles as the drag surface: title, grip, and an icon close button.
  head.textContent = copy.selTitle;
  const grip = mk("span", "pi-sel-head-grip");
  grip.setAttribute("aria-hidden", "true");
  head.appendChild(grip);
  const closeBtn = addBtn(doc, head, "✕", dismiss, "pi-sel-close");
  closeBtn.setAttribute("aria-label", copy.errorBannerClose);
  closeBtn.setAttribute("title", copy.errorBannerClose);

  const scroll = mk("div", "pi-sel-scroll");

  if (fromDictionary) {
    const meta = mk("div", "pi-sel-meta");
    meta.appendChild(mk("span", "pi-sel-dict", copy.selDictionaryBadge));
    scroll.appendChild(meta);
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
    scroll.appendChild(meta);
  }

  const bodyCls =
    status === "loading" ? "is-muted" : status === "error" ? "is-error" : "";
  scroll.appendChild(
    mk(
      "div",
      bodyCls ? `pi-sel-body ${bodyCls}` : "pi-sel-body",
      status === "loading"
        ? copy.selLoading
        : text || (status === "error" ? copy.errorDefaultMessage : ""),
    ),
  );
  // Sections that only repeat the main translation add noise without value.
  const bodyKey = normalizeSectionText(text);
  const visibleSecs = bodyKey
    ? secs.filter((s) => normalizeSectionText(s.text) !== bodyKey)
    : secs;
  if (visibleSecs.length) {
    const list = mk("div", "pi-sel-study");
    for (const s of visibleSecs) {
      list.appendChild(buildSectionRow(doc, s, bodyKey));
    }
    scroll.appendChild(list);
  }
  if (status === "error" && code) {
    scroll.appendChild(mk("span", "pi-sel-code", code));
  }

  let followQuick = null;
  let chatPane = null;
  let actionsBar = null;
  let followToggle = null;
  let actionCount = 0;
  let setChatOpen = () => {};
  const followState =
    status === "ready" && typeof actions.onFollowUp === "function"
      ? { history: [], pending: null, error: null }
      : null;
  if (followState) {
    state.followUp = followState;

    // Quick prompts stay on the visible card footer.
    const quick = mk("div", "pi-sel-followup-quick");
    const quickButtons = [];
    for (const label of [
      copy.selFollowUpExamples,
      copy.selFollowUpExplain,
      copy.selFollowUpRephrase,
    ]) {
      const btn = addBtn(
        doc,
        quick,
        label,
        () => {
          setChatOpen(true);
          void askFollowUp(label);
        },
        "pi-sel-followup-quick-btn",
      );
      quickButtons.push(btn);
    }
    followQuick = quick;

    // Side chat pane opens on demand beside the card.
    chatPane = mk("div", "pi-sel-chat-pane");
    chatPane.hidden = true;
    state.chatPane = chatPane;
    const chatHead = mk("div", "pi-sel-chat-head");
    chatHead.appendChild(
      mk("span", "pi-sel-chat-title", copy.selFollowUpTitle),
    );
    const sourceLabel = String(payload?.sourceText ?? "").trim();
    if (sourceLabel) {
      const termEl = mk("span", "pi-sel-chat-term", sourceLabel);
      termEl.setAttribute("title", sourceLabel);
      chatHead.appendChild(termEl);
    }
    addBtn(
      doc,
      chatHead,
      copy.selFollowUpCollapse,
      () => setChatOpen(false),
      "pi-sel-chat-collapse",
    );
    // Overlay mode hides the card header, so the chat header keeps a close affordance.
    const chatClose = addBtn(
      doc,
      chatHead,
      "✕",
      dismiss,
      "pi-sel-close pi-sel-chat-close",
    );
    chatClose.setAttribute("aria-label", copy.errorBannerClose);
    chatClose.setAttribute("title", copy.errorBannerClose);
    const chatScroll = mk("div", "pi-sel-chat-scroll");
    const emptyHint = mk("div", "pi-sel-followup-empty", copy.selFollowUpEmpty);
    chatScroll.appendChild(emptyHint);
    const thread = mk("div", "pi-sel-followup-thread");
    thread.setAttribute("aria-live", "polite");
    chatScroll.appendChild(thread);
    const controls = mk("div", "pi-sel-followup-controls");
    const input = mk("input", "pi-sel-followup-input");
    input.setAttribute("type", "text");
    input.setAttribute("maxlength", "500");
    input.setAttribute("placeholder", copy.selFollowUpPlaceholder);
    input.setAttribute("aria-label", copy.selFollowUpPlaceholder);
    const form = mk("div", "pi-sel-followup-form");
    form.appendChild(input);
    const sendBtn = addBtn(
      doc,
      form,
      copy.selFollowUpSend,
      () => {
        void askFollowUp(input.value);
      },
      "pi-sel-followup-send",
    );
    controls.appendChild(form);
    chatPane.appendChild(chatHead);
    chatPane.appendChild(chatScroll);
    chatPane.appendChild(controls);

    setChatOpen = (open, focusChat = false) => {
      if (!state.chatPane) return;
      const nextOpen = Boolean(open);
      const overlay = nextOpen && isChatOverlayViewport(doc);
      state.chatOpen = nextOpen;
      state.chatOverlay = overlay;
      pop.classList?.toggle?.("has-chat", nextOpen);
      pop.classList?.toggle?.("is-chat-overlay", overlay);
      state.chatPane.hidden = !nextOpen;
      followToggle?.setAttribute?.(
        "aria-expanded",
        nextOpen ? "true" : "false",
      );
      applyPopupSize(pop, state.size, state);
      handle.hidden = status !== "ready";
      if (nextOpen && overlay) {
        moveNodeTo(quick, controls);
        moveNodeTo(form, controls);
      } else if (quick.parentNode !== cardPane) {
        moveNodeTo(quick, cardPane);
        if (actionCount) moveNodeTo(actionsBar, cardPane);
      }
      clampPopoverPosition(doc, pop, state);
      if (nextOpen) {
        chatScroll.scrollTop = chatScroll.scrollHeight || 0;
        if (focusChat) {
          try {
            input.focus?.();
          } catch {}
        }
      }
    };

    function syncFollowControls() {
      const pending = Boolean(followState.pending);
      setBtnDisabled(input, pending);
      setBtnDisabled(sendBtn, pending);
      for (const btn of quickButtons) setBtnDisabled(btn, pending);
    }

    function renderFollowThread() {
      const hasContent =
        followState.history.length > 0 ||
        Boolean(followState.pending) ||
        Boolean(followState.error);
      emptyHint.hidden = hasContent;
      thread.textContent = "";
      for (const round of followState.history) {
        const row = mk("div", "pi-sel-followup-round");
        row.appendChild(mk("div", "pi-sel-followup-q", round.q));
        row.appendChild(mk("div", "pi-sel-followup-a", round.a));
        thread.appendChild(row);
      }
      if (followState.pending) {
        const row = mk("div", "pi-sel-followup-round");
        row.appendChild(
          mk("div", "pi-sel-followup-q", followState.pending.question),
        );
        row.appendChild(
          mk("div", "pi-sel-followup-loading", copy.selFollowUpLoading),
        );
        thread.appendChild(row);
      }
      if (followState.error) {
        const row = mk("div", "pi-sel-followup-round");
        row.appendChild(
          mk("div", "pi-sel-followup-q", followState.error.question),
        );
        row.appendChild(
          mk("div", "pi-sel-followup-error", followState.error.message),
        );
        addBtn(
          doc,
          row,
          copy.selFollowUpRetry,
          () => {
            void askFollowUp(followState.error.question);
          },
          "pi-sel-followup-retry",
        );
        thread.appendChild(row);
      }
      syncFollowControls();
      if (hasContent) chatScroll.scrollTop = chatScroll.scrollHeight || 0;
      if (state.chatOpen) clampPopoverPosition(doc, pop, state);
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
      followState.pending = { question };
      renderFollowThread();
      let result;
      try {
        result = await actions.onFollowUp({ question, history });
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
        followState.history.push({ q: question, a: result.answer.trim() });
        if (followState.history.length > 3) {
          followState.history.splice(0, followState.history.length - 3);
        }
        input.value = "";
        renderFollowThread();
      } else {
        followState.error = {
          question,
          message:
            typeof result?.error === "string" && result.error.trim()
              ? result.error.trim()
              : copy.errorDefaultMessage,
        };
        renderFollowThread();
      }
    }

    input.addEventListener?.("keydown", (e) => {
      if (e?.key !== "Enter" || e.isComposing) return;
      e.preventDefault?.();
      e.stopPropagation?.();
      void askFollowUp(input.value);
    });
    renderFollowThread();
  }

  cardPane.appendChild(scroll);
  if (followQuick) cardPane.appendChild(followQuick);
  if (chatPane) pop.appendChild(chatPane);

  const acts = mk("div", "pi-sel-actions");
  actionsBar = acts;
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
      if (speakState === "loading") {
        speakBtn.setAttribute("aria-busy", "true");
      } else {
        speakBtn.removeAttribute("aria-busy");
      }
      if (speakState === "playing") {
        speakBtn.setAttribute("aria-pressed", "true");
      } else {
        speakBtn.removeAttribute("aria-pressed");
      }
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
      "pi-sel-speak",
    );
    renderSpeak();
  }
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
  if (followState) {
    followToggle = addBtn(
      doc,
      acts,
      copy.selFollowUpTitle,
      () => setChatOpen(true, true),
      "pi-sel-followup-toggle",
    );
    followToggle.setAttribute("aria-expanded", "false");
  }
  if (status === "error" && typeof actions.onOpenOptions === "function") {
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  }
  actionCount = (acts.children ?? acts.childNodes ?? []).length;
  if (actionCount) cardPane.appendChild(acts);

  positionPopover(doc, pop, actions.anchorRect ?? null, actions.pos);
  pushEscapeHandler(doc, "popover", dismiss);
  return pop;
}
