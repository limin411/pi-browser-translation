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
const SELECTION_POPOVER_BASE_STYLES = `.pi-trans-selection-popover,.pi-trans-speech-bar,.pi-trans-progress-bar{position:fixed;z-index:2147483647;padding:12px 14px;border-radius:10px;border:1px solid #0f172a24;background:#fff;color:#0f172a;box-shadow:0 12px 32px #0f172a2e;font:13px/1.55 system-ui,sans-serif;text-align:left;letter-spacing:normal;direction:ltr;text-transform:none;font-style:normal;font-weight:400;text-shadow:none;box-sizing:border-box;& .pi-s-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font-weight:700;font-size:12px;line-height:1.4;font-family:inherit;color:#334155}& .pi-s-body{white-space:pre-wrap;word-break:break-word;&.is-muted{color:#64748b}}& .pi-s-code{display:inline-block;margin:8px 0 0;padding:2px 8px;border-radius:6px;background:#fef2f2;color:#b91c1c;font:11px monospace}& .pi-s-actions{display:flex;gap:8px}& button{padding:4px 10px;border-radius:6px;border:1px solid #0f172a29;background:#f8fafc;color:#0f172a;font-size:12px;font-family:inherit;cursor:pointer;transition:.16s}}.pi-trans-speech-bar{bottom:16px;right:16px;max-width:min(360px,calc(100vw - 24px));animation:pi-s-in .18s ease-out;&.is-row{display:flex;align-items:center;gap:10px;padding:8px 12px}&.is-error{border-color:#b91c1c59;background:#fef2f2;color:#7f1d1d}& .pi-tts-dot{width:8px;height:8px;border-radius:50%;flex:none;background:#94a3b8;&.is-playing{background:#2563eb;box-shadow:0 0 0 4px #2563eb26}}& .pi-tts-msg{font-weight:500;white-space:nowrap}}.pi-trans-progress-bar{bottom:16px;right:16px;animation:pi-s-in .18s ease-out;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;max-width:min(330px,calc(100vw - 24px));& .pi-trans-progress-text{font-weight:500;white-space:nowrap}& .pi-trans-progress-track{position:relative;flex:none;width:64px;height:4px;border-radius:999px;background:#e2e8f0;overflow:hidden;&::after{content:"";position:absolute;top:0;bottom:0;left:0;width:40%;border-radius:999px;background:linear-gradient(90deg,#60a5fa,#2563eb);animation:pi-trans-progress-slide 1.1s ease-in-out infinite}}@media (prefers-reduced-motion:reduce){&,& *,& *::before,& *::after{animation:none!important;transition:none!important}}}@keyframes pi-trans-progress-slide{0%{transform:translateX(-120%)}100%{transform:translateX(320%)}}`;

export const SELECTION_CHAT_PANE_WIDTH = DEFAULT_SELECTION_CHAT_WIDTH;
export const SELECTION_CHAT_OVERLAY_MAX_VIEWPORT = 920;
export const SELECTION_POPOVER_STYLES = `${SELECTION_POPOVER_BASE_STYLES}.pi-trans-selection-popover{--g:linear-gradient(180deg,#3b82f6,#2563eb);--gh:linear-gradient(180deg,#2563eb,#1d4ed8);width:min(480px,calc(100vw - 24px));max-width:calc(100vw - 8px);max-height:min(65vh,calc(100vh - 24px));display:flex;flex-direction:row;gap:12px;padding:0;border:0;background:none;box-shadow:none;line-height:1.6;&.has-custom-height{max-height:calc(100vh - 16px)}&.has-chat{min-height:min(60vh,calc(100vh - 24px))}&.is-dragging,&.is-resizing{user-select:none}&>.pi-s-card-pane,&>.pi-s-chat-pane{background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 16px 40px -12px #0f172a3d;animation:pi-s-in .22s cubic-bezier(.2,.8,.2,1)}& .pi-s-card-pane{display:flex;flex-direction:column;flex:auto;min-width:0;min-height:0}& .pi-s-head{flex:none;gap:8px;padding:10px 10px 2px 16px;cursor:grab;user-select:none;touch-action:none;color:#64748b;font-size:11.5px;font-weight:600}&.is-dragging .pi-s-head{cursor:grabbing}& .pi-s-head::before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:linear-gradient(135deg,#60a5fa,#2563eb)}& .pi-s-head-grip{margin-left:auto;flex:none;width:10px;height:14px;background-image:radial-gradient(circle,#cbd5e1 1px,transparent 1.4px);background-size:5px 5px}& .pi-s-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:8px;background:none;color:#94a3b8;font-size:13px;line-height:1}& .pi-s-close:hover{background:#f1f5f9;color:#334155}& .pi-s-chat-close{display:none}&.is-chat-overlay .pi-s-chat-close{display:inline-flex}& .pi-s-scroll{flex:auto;min-height:0;overflow-y:auto;padding:4px 16px 12px}& .pi-s-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin:2px 0 0}& .pi-s-term{font-size:19px;font-weight:700;line-height:1.35}& .pi-s-phon{font-size:13px;color:#64748b}& .pi-s-pos,& .pi-s-dict{display:inline-flex;padding:1px 9px;border-radius:999px;font-size:11.5px;font-weight:600}& .pi-s-pos{background:#eff6ff;color:#1d4ed8}& .pi-s-dict{background:#ecfdf5;color:#047857}& .pi-s-body{max-height:none;overflow:visible;margin:8px 0 0;font-size:15px;font-weight:600;line-height:1.55}& .pi-s-body.is-muted{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:400}& .pi-s-body.is-error{font-size:13px;font-weight:500;color:#b91c1c}& .pi-s-body.is-muted::before,& .pi-s-followup-loading::before{content:"";flex:none;width:14px;height:14px;border-radius:50%;border:2px solid #dbeafe;border-top-color:#2563eb;border-right-color:#60a5fa;box-shadow:0 0 0 3px #eff6ff;animation:pi-s-spin .7s linear infinite}& .pi-s-study{margin:12px 0 0;padding:12px 0 0;border-top:1px solid #eef2f7;display:flex;flex-direction:column;gap:10px}& .pi-s-sec{display:grid;grid-template-columns:minmax(48px,96px) minmax(0,1fr);gap:12px;align-items:baseline}& .pi-s-k{color:#94a3b8;font-size:11.5px;font-weight:600}& .pi-s-v{min-width:0;color:#334155;white-space:pre-wrap;word-break:break-word}& .pi-s-list{margin:0;padding-left:18px;list-style:disc}& .pi-s-li{display:list-item}& .pi-s-li::marker{color:#cbd5e1}& .pi-s-li+.pi-s-li{margin-top:3px}& .pi-s-chips{display:flex;flex-wrap:wrap;gap:6px}& .pi-s-chip{display:inline-flex;padding:1px 9px;border-radius:8px;background:#f1f5f9;color:#334155;font-size:12.5px}& .pi-s-examples{display:flex;flex-direction:column;gap:8px}& .pi-s-example{padding:8px 10px;border-radius:4px 10px 10px;background:#f8fafc;border-left:2px solid #bfdbfe}& .pi-s-example-t{margin-top:2px;color:#64748b;font-size:12.5px}& .pi-s-actions{flex:none;flex-wrap:wrap;align-items:center;padding:10px 20px 14px 16px}& .pi-s-actions>button:last-child{margin-left:auto}& .pi-s-actions button{padding:6px 12px;border-radius:9px;border:1px solid #e2e8f0;background:#fff;color:#334155;font-size:12.5px;font-weight:600}& .pi-s-actions button:hover:not(:disabled){background:#f8fafc;border-color:#cbd5e1;color:#0f172a}& .pi-s-actions .pi-s-followup-toggle{border-color:transparent;background:var(--g);color:#fff;box-shadow:0 1px 2px #2563eb59}& .pi-s-actions .pi-s-followup-toggle:hover:not(:disabled){background:var(--gh);border-color:transparent;color:#fff}& .pi-s-actions .pi-s-followup-toggle[aria-expanded="true"]{background:#eff6ff;color:#1d4ed8;border-color:#bfdbfe;box-shadow:none}& button:disabled{opacity:.55;cursor:default}& button:active:not(:disabled){transform:scale(.97)}& button:focus-visible,summary:focus-visible{outline:2px solid #2563eb;outline-offset:2px}& .pi-s-chat-pane{display:flex;flex-direction:column;flex:none;width:${SELECTION_CHAT_PANE_WIDTH}px;min-height:0}& .pi-s-chat-pane[hidden]{display:none}&.is-chat-overlay .pi-s-card-pane{display:none}&.is-chat-overlay .pi-s-chat-pane{flex:auto;width:100%}& .pi-s-chat-head{flex:none;display:flex;align-items:center;gap:8px;margin:0 12px 0 16px;padding:10px 0;border-bottom:1px solid #e8edf4}& .pi-s-chat-title{flex:none;font-size:13px;font-weight:700}& .pi-s-chat-term{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 9px;border-radius:999px;background:#f1f5f9;color:#64748b;font-size:11.5px}& .pi-s-chat-collapse{flex:none;margin-left:auto;padding:4px 10px;border-radius:8px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12px;font-weight:600}& .pi-s-chat-collapse:hover{background:#f8fafc;color:#0f172a}& .pi-s-chat-scroll{flex:auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;padding:14px 16px}& .pi-s-followup-thread{display:flex;flex-direction:column;gap:14px}& .pi-s-followup-round{display:flex;flex-direction:column;gap:8px}& .pi-s-followup-round:last-child{animation:pi-s-in .2s ease-out}& .pi-s-followup-q{align-self:flex-end;max-width:85%;padding:7px 12px;border-radius:14px 14px 4px;background:var(--g);color:#fff;font-size:13px;font-weight:500;white-space:pre-wrap;word-break:break-word}& .pi-s-followup-a{padding:10px 12px;border-radius:4px 14px 14px;border:1px solid #e8edf4;color:#1e293b;font-size:13px;line-height:1.65;word-break:break-word;}& .pi-s-followup-a p{margin:0 0 7px}& .pi-s-followup-a>:last-child{margin-bottom:0}& .pi-s-followup-a strong{font-weight:700;color:#0f172a}& .pi-s-md-list{margin:4px 0 8px;padding-left:18px}& .pi-s-md-list li+li{margin-top:2px}& .pi-s-md-code{padding:1px 5px;border-radius:5px;background:#f1f5f9;color:#0f172a;font:12px monospace}& .pi-s-md-pre{margin:6px 0 8px;padding:8px 10px;border-radius:8px;background:#0f172a;color:#e2e8f0;overflow-x:auto;white-space:pre;font:12px/1.5 monospace}& .pi-s-md-pre code{padding:0;background:none;color:inherit;font:inherit}& .pi-s-md-quote{margin:6px 0 8px;padding:2px 0 2px 10px;border-left:2px solid #bfdbfe;color:#475569}& .pi-s-search{border:1px solid #e2e8f0;background:#f8fafc;border-radius:10px;padding:8px 10px;font-size:12px;color:#475569}& .pi-s-search-head{display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600;color:#1d4ed8;list-style:none;transition:color .16s}& .pi-s-search-head:hover{color:#1e40af}& .pi-s-search-head::after{content:"▾";margin-left:auto;color:#94a3b8;font-size:10px;transition:transform .18s}& .pi-s-search:not([open]) .pi-s-search-head::after{transform:rotate(-90deg)}& .pi-s-search[open] .pi-s-search-steps{animation:pi-s-in .18s ease-out}& .pi-s-search-steps{display:flex;flex-direction:column;gap:5px;margin-top:8px;padding-top:8px;border-top:1px solid #e8edf4}& .pi-s-search-step{display:flex;align-items:baseline;gap:8px}& .pi-s-search-q{flex:1;min-width:0;color:#334155;overflow-wrap:anywhere}& .pi-s-search-n{flex:none;color:#64748b;font-size:11px;white-space:nowrap}& .pi-s-source{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border:1px solid #e2e8f0;border-radius:9px;background:#fff;color:#1e293b;text-decoration:none;transition:.16s}& .pi-s-source:hover{border-color:#bfdbfe;background:#f8fbff;box-shadow:0 3px 10px -4px #2563eb38;transform:translateY(-1px)}& .pi-s-source-top{display:flex;align-items:baseline;gap:6px}& .pi-s-source-title{min-width:0;font-size:12.5px;font-weight:600;color:#1d4ed8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}& .pi-s-source-host{flex:none;margin-left:auto;color:#94a3b8;font-size:10.5px;white-space:nowrap}& .pi-s-source-snippet{max-height:34px;overflow:hidden;color:#64748b;font-size:11.5px;line-height:1.45}& .pi-s-followup-loading{align-self:flex-start;display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;padding:10px 12px;border-radius:4px 14px 14px;border:1px solid #dbe7ff;background:#f8fbff;color:#64748b;font-size:12.5px}& .pi-s-followup-query{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 8px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:11.5px}& .pi-s-followup-error{padding:9px 12px;border-radius:4px 14px 14px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:12.5px;white-space:pre-wrap;word-break:break-word}& .pi-s-followup-retry{align-self:flex-start;padding:4px 10px;border-radius:8px;border:1px solid #fecaca;background:#fff;color:#b91c1c;font-size:12px;font-weight:600}& .pi-s-followup-retry:hover{background:#fef2f2}& .pi-s-followup-empty{margin:auto 0;padding:20px 16px;text-align:center;font-size:12.5px;color:#94a3b8;border:1px dashed #dbe3ee;border-radius:12px}& .pi-s-followup-controls{flex:none;display:flex;flex-direction:column;gap:8px;padding:8px 12px 12px}& .pi-s-followup-form{display:flex;align-items:center;gap:6px;padding:4px 4px 4px 12px;border-radius:999px;border:1px solid #e2e8f0;background:#f1f5f9;transition:.16s}& .pi-s-followup-form:focus-within{border-color:#2563eb;background:#fff;box-shadow:0 0 0 3px #2563eb26}& .pi-s-followup-input{flex:1;min-width:0;padding:6px 0;border:0;background:none;color:#0f172a;font:inherit;font-size:13px;line-height:1.5;outline:none}& .pi-s-followup-send{flex:none;padding:7px 15px;border-radius:999px;border:0;background:var(--g);color:#fff;font-size:13px;font-weight:600;line-height:1.5}& .pi-s-followup-send:hover:not(:disabled){background:var(--gh)}& .pi-rz{position:absolute;inset:0;pointer-events:none;z-index:1;&>span{position:absolute;pointer-events:auto;touch-action:none}&>.n,&>.s{left:0;right:0;height:8px;cursor:ns-resize}&>.e,&>.w{top:0;bottom:0;width:8px;cursor:ew-resize}&>.n{top:0}&>.s{bottom:0}&>.e{right:0}&>.w{left:0}&>.nw,&>.ne,&>.sw,&>.se{width:10px;height:10px}&>.nw{top:0;left:0;cursor:nwse-resize}&>.se{bottom:0;right:0;cursor:nwse-resize}&>.ne{top:0;right:0;cursor:nesw-resize}&>.sw{bottom:0;left:0;cursor:nesw-resize}&[hidden]{display:none}}@keyframes pi-s-spin{to{transform:rotate(360deg)}}@keyframes pi-s-in{0%{opacity:0;transform:translateY(4px)}to{opacity:1}}`;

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
  const inlineW = parseFloat(el.style?.getPropertyValue?.("width"));
  const w =
    r?.width ||
    el.offsetWidth ||
    (Number.isFinite(inlineW) ? inlineW : 0) ||
    Math.min(480, Math.max(180, vw - 24));
  const h = r?.height || el.offsetHeight || 160;
  const x = clamp(left, vw > 0 ? vw - w : null, pad);
  const y = clamp(top, vh > 0 ? vh - h : null, pad);
  st.removeProperty("right");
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
  const win = doc.defaultView;
  let drag = null;
  const cap = (m, id) => {
    try {
      if (id != null) head[m](id);
    } catch {}
  };
  const wrongId = (e) =>
    e?.pointerId != null && drag.id != null && e.pointerId !== drag.id;
  const okXY = (e) => Number.isFinite(e.clientX) && Number.isFinite(e.clientY);
  const coord = (r, st, k) =>
    Number.isFinite(r?.[k]) ? r[k] : parseFloat(st?.getPropertyValue?.(k)) || 0;
  const toggle = (on) => {
    const m = on ? "addEventListener" : "removeEventListener";
    for (const [ev, fn] of [
      ["pointermove", move],
      ["pointerup", end],
      ["pointercancel", end],
    ]) {
      doc[m](ev, fn);
    }
    win[m]("blur", end);
  };
  const end = (e) => {
    if (!drag || wrongId(e)) return;
    const { id } = drag;
    drag = null;
    pop.classList.remove("is-dragging");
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
      (e.button !== undefined && e.button !== 0) ||
      e.isPrimary === false ||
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
    pop.classList.add("is-dragging");
    cap("setPointerCapture", e.pointerId);
    toggle(true);
  };
  head.addEventListener("pointerdown", onDown);
  return () => {
    end();
    head.removeEventListener("pointerdown", onDown);
  };
}

const normalizePopupSize = (size) => ({
  width: Math.max(0, Math.round(Number(size?.width) || 0)),
  height: Math.max(0, Math.round(Number(size?.height) || 0)),
});

function applyPopupSize(pop, size, state) {
  const st = pop.style;
  const next = normalizePopupSize(size);
  const chatOpen = state.chatOpen;
  const overlay = state.chatOverlay;
  const chatWidth = state.chatWidth || SELECTION_CHAT_PANE_WIDTH;
  const chatSt = state.chatPane?.style;
  if (chatOpen && !overlay) {
    const cardWidth = state.dcw || (next.width > 0 ? next.width : 480);
    st.setProperty("width", `${cardWidth + chatWidth + 12}px`);
    chatSt?.setProperty("width", `${chatWidth}px`);
  } else {
    chatSt?.removeProperty("width");
    if (next.width > 0) st.setProperty("width", `${next.width}px`);
    else st.removeProperty("width");
  }
  if (next.height > 0) st.setProperty("height", `${next.height}px`);
  else st.removeProperty("height");
  pop.classList.toggle("has-custom-height", next.height > 0);
}

function bindResize(doc, pop, handle, state) {
  const win = doc.defaultView;
  let drag = null;
  const cap = (m, id) => {
    try {
      if (id != null) handle[m](id);
    } catch {}
  };
  const okXY = (e) => Number.isFinite(e.clientX) && Number.isFinite(e.clientY);
  const wrongId = (e) =>
    e?.pointerId != null && drag?.id != null && e.pointerId !== drag.id;
  const parsePx = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  };
  const clampN = (v, min, max) =>
    max === null ? Math.max(v, min) : Math.min(Math.max(v, min), max);
  const toggle = (on) => {
    const m = on ? "addEventListener" : "removeEventListener";
    for (const [ev, fn] of [
      ["pointermove", move],
      ["pointerup", end],
      ["pointercancel", end],
    ]) {
      doc[m](ev, fn);
    }
    win[m]("blur", end);
  };
  const end = (e) => {
    if (!drag || (e && wrongId(e))) return;
    const { id, changed, chatMode } = drag;
    drag = null;
    state.dcw = 0;
    pop.classList.remove("is-resizing");
    cap("releasePointerCapture", id);
    toggle(false);
    if (changed) {
      try {
        state.actions?.onResizeEnd?.(
          chatMode
            ? {
                width: state.size.width,
                height: state.size.height,
                chatWidth: normalizeSelectionChatWidth(state.chatWidth),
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
    const dir = drag.dir;
    const W = dir.includes("w");
    const E = dir.includes("e");
    const N = dir.includes("n");
    const S = dir.includes("s");
    const chatMode = drag.chatMode;
    let left = drag.sl;
    let top = drag.st;
    let rootW = drag.rw;
    let rootH = drag.rh;
    let moved = false;
    if (W) {
      const maxRoot = Math.max(0, drag.sr - 8);
      const minRoot = chatMode
        ? Math.min(320, Math.max(0, maxRoot - drag.sc - 12)) + drag.sc + 12
        : Math.min(320, maxRoot);
      rootW = Math.round(clampN(drag.rw - dx, minRoot, maxRoot));
      left = Math.round(drag.sr - rootW);
      if (chatMode) {
        const cardW = Math.max(0, rootW - drag.sc - 12);
        state.dcw = cardW;
        state.size = {
          ...state.size,
          width: rootW === drag.rw ? drag.ow : cardW,
        };
      } else {
        state.size = {
          ...state.size,
          width: rootW === drag.rw ? drag.ow : rootW,
        };
      }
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
      rootH = Math.round(clampN(N ? drag.rh - dy : drag.rh + dy, minH, maxH));
      if (N) top = Math.round(drag.sb - rootH);
      state.size = {
        ...state.size,
        height: rootH === drag.rh ? drag.oh : rootH,
      };
      if (rootH !== drag.rh) moved = true;
    }
    if (moved) drag.changed = true;
    if (W || N) {
      pop.style.setProperty("left", `${left}px`);
      pop.style.setProperty("top", `${top}px`);
      pop.style.removeProperty?.("right");
      if (state.pos) {
        state.pos.left = left;
        state.pos.top = top;
      }
    }
    applyPopupSize(pop, state.size, state);
  };
  const onDown = (e) => {
    const dir = e.target.className || "";
    if (
      !dir ||
      dir.length > 2 ||
      (e.button !== undefined && e.button !== 0) ||
      e.isPrimary === false ||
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
      dir,
      sx: e.clientX,
      sy: e.clientY,
      sl: left,
      st: top,
      sr: left + startW,
      sb: top + startH,
      rw: startW,
      rh: startH,
      sc: chatMode ? startChat : 0,
      card: cardWidth,
      ow: state.size.width,
      oh: state.size.height,
      oc: state.chatWidth,
      chatMode,
      changed: false,
    };
    pop.classList.add("is-resizing");
    cap("setPointerCapture", e.pointerId);
    toggle(true);
  };
  handle.addEventListener("pointerdown", onDown);
  return () => {
    end();
    handle.removeEventListener("pointerdown", onDown);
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
    bar.appendChild(makeEl(doc, "div", "pi-s-head", copy.selSpeakTitle));
    bar.appendChild(
      makeEl(
        doc,
        "div",
        "pi-s-body is-error",
        String(payload?.text ?? "") || copy.errorDefaultMessage,
      ),
    );
    if (typeof payload?.code === "string" && payload.code) {
      bar.appendChild(makeEl(doc, "span", "pi-s-code", payload.code));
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
  const row = makeEl(doc, "div", key ? `pi-s-sec is-${key}` : "pi-s-sec");
  if (key) row.setAttribute("data-key", key);
  row.appendChild(makeEl(doc, "span", "pi-s-k", section.label));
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
      const item = makeEl(doc, "div", "pi-s-example");
      item.appendChild(makeEl(doc, "div", "pi-s-example-s", lines[0]));
      if (lines.length > 1) {
        item.appendChild(
          makeEl(doc, "div", "pi-s-example-t", lines.slice(1).join("\n")),
        );
      }
      wrap.appendChild(item);
    }
    value.appendChild(wrap);
  } else if (key === "senses") {
    const list = makeEl(doc, "ul", "pi-s-list");
    for (const line of raw.split("\n")) {
      const text = line.trim();
      if (!text || (bodyKey && normalizeSectionText(text) === bodyKey)) {
        continue;
      }
      list.appendChild(makeEl(doc, "li", "pi-s-li", text));
    }
    value.appendChild(list);
  } else if (key === "collocations" || key === "related") {
    const chips = makeEl(doc, "div", "pi-s-chips");
    for (const part of raw.split(/\s*·\s*|\n/)) {
      const text = part.trim();
      if (text) chips.appendChild(makeEl(doc, "span", "pi-s-chip", text));
    }
    value.appendChild(chips);
  } else {
    value.textContent = raw;
  }
  row.appendChild(value);
  return row;
};

const formatCount = (template, count) =>
  String(template ?? "").replace("{n}", String(count));

function appendInlineText(doc, parent, text) {
  const parts = String(text ?? "").split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
  for (const part of parts) {
    if (!part) continue;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
      parent.appendChild(makeEl(doc, "strong", null, part.slice(2, -2)));
    } else if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      parent.appendChild(
        makeEl(doc, "code", "pi-s-md-code", part.slice(1, -1)),
      );
    } else if (typeof doc.createTextNode === "function") {
      parent.appendChild(doc.createTextNode(part));
    } else {
      parent.appendChild(makeEl(doc, "span", null, part));
    }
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
      const pre = makeEl(doc, "pre", "pi-s-md-pre");
      pre.appendChild(makeEl(doc, "code", null, codeLines.join("\n")));
      container.appendChild(pre);
      continue;
    }
    if (isQuote(line)) {
      const quote = makeEl(doc, "blockquote", "pi-s-md-quote");
      let first = true;
      while (i < lines.length && isQuote(lines[i])) {
        if (!first) quote.appendChild(doc.createElement("br"));
        appendInlineText(doc, quote, lines[i].replace(/^\s*>\s?/, ""));
        first = false;
        i += 1;
      }
      container.appendChild(quote);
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
        list.appendChild(li);
        i += 1;
      }
      container.appendChild(list);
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
      if (!first) p.appendChild(doc.createElement("br"));
      appendInlineText(doc, p, lines[i]);
      first = false;
      i += 1;
    }
    if (!first) container.appendChild(p);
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
  const details = doc.createElement("details");
  details.className = "pi-s-search";
  details.setAttribute("open", "");
  const summary = makeEl(doc, "summary", "pi-s-search-head");
  summary.appendChild(
    makeEl(
      doc,
      "span",
      "pi-s-search-title",
      formatCount(copy.selFollowUpSearched, searches.length),
    ),
  );
  details.appendChild(summary);
  const steps = makeEl(doc, "div", "pi-s-search-steps");
  for (const search of searches) {
    const row = makeEl(doc, "div", "pi-s-search-step");
    row.appendChild(makeEl(doc, "span", "pi-s-search-q", search.query.trim()));
    const count = Number.isFinite(search.resultCount)
      ? search.resultCount
      : Array.isArray(search.results)
        ? search.results.length
        : 0;
    row.appendChild(
      makeEl(
        doc,
        "span",
        "pi-s-search-n",
        formatCount(copy.selFollowUpResultCount, count),
      ),
    );
    steps.appendChild(row);
  }
  details.appendChild(steps);
  return details;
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
    const card = doc.createElement("a");
    card.className = "pi-s-source";
    card.setAttribute("href", rawUrl);
    card.setAttribute("target", "_blank");
    card.setAttribute("rel", "noopener noreferrer");
    const top = makeEl(doc, "div", "pi-s-source-top");
    const title = String(item.title ?? "").trim() || parsed.hostname;
    top.appendChild(makeEl(doc, "span", "pi-s-source-title", title));
    top.appendChild(
      makeEl(
        doc,
        "span",
        "pi-s-source-host",
        parsed.hostname.replace(/^www\./, ""),
      ),
    );
    card.appendChild(top);
    const snippet = String(item.snippet ?? "").trim();
    if (snippet) {
      card.appendChild(makeEl(doc, "span", "pi-s-source-snippet", snippet));
    }
    cards.push(card);
  }
  if (!cards.length) return null;
  const box = doc.createElement("details");
  box.className = "pi-s-search pi-s-sources";
  const summary = makeEl(doc, "summary", "pi-s-search-head");
  summary.appendChild(
    makeEl(
      doc,
      "span",
      "pi-s-search-title",
      `${copy.selFollowUpSources} (${cards.length})`,
    ),
  );
  box.appendChild(summary);
  const list = makeEl(doc, "div", "pi-s-search-steps");
  for (const card of cards) list.appendChild(card);
  box.appendChild(list);
  return box;
}

function buildFollowLoading(doc, copy, pending) {
  const progress = pending?.progress;
  const phase =
    progress?.phase === "searching"
      ? "searching"
      : progress?.phase === "answering"
        ? "answering"
        : "thinking";
  const el = makeEl(doc, "div", "pi-s-followup-loading");
  const label =
    phase === "searching"
      ? copy.selFollowUpSearching
      : phase === "answering"
        ? copy.selFollowUpAnswering
        : copy.selFollowUpLoading;
  el.appendChild(makeEl(doc, "span", null, label));
  const query =
    phase === "searching" && typeof progress?.query === "string"
      ? progress.query.trim()
      : "";
  if (query) {
    el.appendChild(makeEl(doc, "span", "pi-s-followup-query", query));
  }
  return el;
}

const isChatOverlayViewport = (doc) => {
  const [vw] = getViewSize(doc);
  return vw > 0 && vw <= SELECTION_CHAT_OVERLAY_MAX_VIEWPORT;
};

const clampPopoverPosition = (doc, pop, state) => {
  const st = pop?.style;
  const left = parseFloat(st.getPropertyValue("left"));
  const top = parseFloat(st.getPropertyValue("top"));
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
    pop.classList.remove("has-chat", "is-chat-overlay");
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
    head = mk("div", "pi-s-head", copy.selTitle);
    handle = mk("div", "pi-rz");
    handle.setAttribute("aria-hidden", "true");
    for (const d of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
      handle.appendChild(mk("span", d));
    }
    cardPane = mk("div", "pi-s-card-pane");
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
  const grip = mk("span", "pi-s-head-grip");
  grip.setAttribute("aria-hidden", "true");
  head.appendChild(grip);
  const closeBtn = addBtn(doc, head, "✕", dismiss, "pi-s-close");
  closeBtn.setAttribute("aria-label", copy.errorBannerClose);
  closeBtn.setAttribute("title", copy.errorBannerClose);

  const scroll = mk("div", "pi-s-scroll");

  if (fromDictionary) {
    const meta = mk("div", "pi-s-meta");
    meta.appendChild(mk("span", "pi-s-dict", copy.selDictionaryBadge));
    scroll.appendChild(meta);
  }

  const showTerm = Boolean(payload?.sourceText && !study?.hideTerm);
  if (study && (study.phonetic || study.pos || (secs.length && showTerm))) {
    const meta = mk("div", "pi-s-meta");
    if (showTerm) {
      meta.appendChild(mk("span", "pi-s-term", payload.sourceText));
    }
    if (study.phonetic) {
      meta.appendChild(mk("span", "pi-s-phon", study.phonetic));
    }
    if (study.pos) meta.appendChild(mk("span", "pi-s-pos", study.pos));
    scroll.appendChild(meta);
  }

  const bodyCls =
    status === "loading" ? "is-muted" : status === "error" ? "is-error" : "";
  scroll.appendChild(
    mk(
      "div",
      bodyCls ? `pi-s-body ${bodyCls}` : "pi-s-body",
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
    const chatHead = mk("div", "pi-s-chat-head");
    chatHead.appendChild(mk("span", "pi-s-chat-title", copy.selFollowUpTitle));
    const sourceLabel = String(payload?.sourceText ?? "").trim();
    if (sourceLabel) {
      const termEl = mk("span", "pi-s-chat-term", sourceLabel);
      termEl.setAttribute("title", sourceLabel);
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
    chatClose.setAttribute("aria-label", copy.errorBannerClose);
    chatClose.setAttribute("title", copy.errorBannerClose);
    const chatScroll = mk("div", "pi-s-chat-scroll");
    const emptyHint = mk("div", "pi-s-followup-empty", copy.selFollowUpEmpty);
    chatScroll.appendChild(emptyHint);
    const thread = mk("div", "pi-s-followup-thread");
    thread.setAttribute("aria-live", "polite");
    chatScroll.appendChild(thread);
    const controls = mk("div", "pi-s-followup-controls");
    const input = mk("input", "pi-s-followup-input");
    input.setAttribute("type", "text");
    input.setAttribute("maxlength", "500");
    input.setAttribute("placeholder", copy.selFollowUpPlaceholder);
    input.setAttribute("aria-label", copy.selFollowUpPlaceholder);
    const form = mk("div", "pi-s-followup-form");
    form.appendChild(input);
    const sendBtn = addBtn(
      doc,
      form,
      copy.selFollowUpSend,
      () => {
        void askFollowUp(input.value);
      },
      "pi-s-followup-send",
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
    }

    function renderFollowThread() {
      const hasContent =
        followState.history.length > 0 ||
        Boolean(followState.pending) ||
        Boolean(followState.error);
      emptyHint.hidden = hasContent;
      thread.textContent = "";
      for (const round of followState.history) {
        const row = mk("div", "pi-s-followup-round");
        row.appendChild(mk("div", "pi-s-followup-q", round.q));
        const trace = buildSearchTrace(doc, round.webSearch, copy);
        if (trace) row.appendChild(trace);
        const answer = mk("div", "pi-s-followup-a");
        renderRichAnswer(doc, answer, round.a);
        row.appendChild(answer);
        const sources = buildSourceCards(doc, round.webSearch, copy);
        if (sources) row.appendChild(sources);
        thread.appendChild(row);
      }
      if (followState.pending) {
        const row = mk("div", "pi-s-followup-round");
        row.appendChild(
          mk("div", "pi-s-followup-q", followState.pending.question),
        );
        row.appendChild(buildFollowLoading(doc, copy, followState.pending));
        thread.appendChild(row);
      }
      if (followState.error) {
        const row = mk("div", "pi-s-followup-round");
        row.appendChild(
          mk("div", "pi-s-followup-q", followState.error.question),
        );
        row.appendChild(
          mk("div", "pi-s-followup-error", followState.error.message),
        );
        addBtn(
          doc,
          row,
          copy.selFollowUpRetry,
          () => {
            void askFollowUp(followState.error.question);
          },
          "pi-s-followup-retry",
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
      followState.pending = { question, progress: { phase: "thinking" } };
      renderFollowThread();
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
            renderFollowThread();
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
        followState.history.push({
          q: question,
          a: result.answer.trim(),
          ...(webSearch ? { webSearch } : {}),
        });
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
  if (chatPane) pop.appendChild(chatPane);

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
      "pi-s-speak",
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
      "pi-s-followup-toggle",
    );
    followToggle.setAttribute("aria-expanded", "false");
  }
  if (status === "error" && typeof actions.onOpenOptions === "function") {
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  }
  if ((acts.children ?? acts.childNodes ?? []).length)
    cardPane.appendChild(acts);

  positionPopover(doc, pop, actions.anchorRect ?? null, actions.pos);
  pushEscapeHandler(doc, "popover", dismiss);
  return pop;
}
