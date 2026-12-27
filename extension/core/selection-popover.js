import { extractBlockText, extractCleanText } from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import { MAX_STUDY_CONTEXT_CHARS } from "./protocol-constants.js";

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";
export const SPEECH_BAR_CLASS = "pi-trans-speech-bar";
export const SELECTION_POPOVER_STYLES = `.pi-trans-selection-popover,.pi-trans-speech-bar{position:fixed;z-index:2147483647;padding:12px 14px;border-radius:10px;border:1px solid #0f172a24;background:#fff;color:#0f172a;box-shadow:0 12px 32px #0f172a2e;font:13px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:left;letter-spacing:normal;box-sizing:border-box;& .pi-sel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font:700 12px/1.4 inherit;color:#334155}& .pi-sel-body{max-height:240px;overflow-y:auto;white-space:pre-wrap;word-break:break-word;margin:0 0 8px;&.is-muted{color:#64748b}&.is-error{color:#7f1d1d}}& .pi-sel-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;color:#7f1d1d;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}& .pi-sel-actions{display:flex;gap:8px;justify-content:flex-end}& button{padding:4px 10px;border-radius:6px;border:1px solid #0f172a29;background:#f8fafc;color:#0f172a;font:12px inherit;cursor:pointer}}.pi-trans-selection-popover{width:min(380px,calc(100vw - 24px));& .pi-sel-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;margin:0 0 4px}& .pi-sel-term{font-size:13.5px;font-weight:700}& .pi-sel-phon{font-size:12px;color:#64748b}& .pi-sel-pos,.pi-sel-k{padding:0 6px;border-radius:4px;font-size:11px;font-weight:600}& .pi-sel-pos{background:#eff6ff;color:#1d4ed8}& .pi-sel-study{max-height:220px;overflow-y:auto;margin:0 0 8px;padding-top:8px;border-top:1px solid #0f172a14;display:flex;flex-direction:column;gap:6px}& .pi-sel-sec{display:flex;gap:8px;align-items:baseline;font-size:12.5px;line-height:1.5}& .pi-sel-k{flex-shrink:0;padding:1px 6px;background:#f1f5f9;color:#475569}& .pi-sel-v{flex:1;min-width:0;color:#334155;white-space:pre-wrap;word-break:break-word}}.pi-trans-speech-bar{bottom:16px;right:16px;max-width:min(360px,calc(100vw - 24px));&.is-row{display:flex;align-items:center;gap:10px;padding:8px 12px}&.is-error{border-color:#b91c1c59;background:#fef2f2;color:#7f1d1d}& .pi-tts-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0;background:#94a3b8;&.is-playing{background:#2563eb}}& .pi-tts-msg{font-weight:500;white-space:nowrap}}`;

const OWN_SEL =
  ".pi-trans-node,.pi-trans-error-banner,.pi-trans-selection-popover,.pi-trans-speech-bar,#pi-pure-trans-style";
const CTX_TAG_RE =
  /^(?:P|LI|H[1-6]|BLOCKQUOTE|DD|DT|SUMMARY|FIGCAPTION|CAPTION|LEGEND|TD|TH|DIV|ARTICLE|SECTION|MAIN|ASIDE)$/;
const ABBR_RE = /(?:^|[\s(])(?:e\.g|i\.e|mr|mrs|ms|dr|vs|etc)$/i;
const CLOSE_Q_RE = /["'”’)\]]/;

const cleanupByDoc = new WeakMap();
const speechCleanupByDoc = new WeakMap();
const removeEl = (n) =>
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
const clearUi = (doc, map, cls) => {
  if (!doc) return;
  const fn = map.get(doc);
  if (fn) {
    map.delete(doc);
    fn();
  }
  removeByClass(doc, cls);
};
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
  if (alwaysOpen || typeof actions.onOpenOptions === "function")
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  addBtn(doc, acts, copy.errorBannerClose, close);
  box.appendChild(acts);
  return acts;
};
const safeOpen = (fn) => {
  try {
    fn()?.catch?.(() => {});
  } catch {}
};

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
    const sel = doc?.defaultView?.getSelection?.();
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
      if (t.length > 4000 && full) break;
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
    for (let p = hay.indexOf(ndl); p !== -1; p = hay.indexOf(ndl, p + 1))
      hits.push(p);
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

function positionPopover(doc, el, rect) {
  const st = el.style;
  if (!st?.setProperty) return;
  const v = doc?.defaultView;
  const vw = v?.innerWidth ?? doc?.documentElement?.clientWidth ?? 0;
  const vh = v?.innerHeight ?? doc?.documentElement?.clientHeight ?? 0;
  if (!rect || (!rect.width && !rect.height) || vw <= 0 || vh <= 0) {
    st.setProperty("top", "16px");
    return st.setProperty("right", "16px");
  }
  const w = Math.min(380, Math.max(180, vw - 24));
  const h = el.offsetHeight || 160;
  const below = rect.bottom + 8;
  const above = rect.top - h - 8;
  const top =
    below + h <= vh - 12
      ? below
      : above >= 12
        ? above
        : Math.max(12, Math.min(below, vh - h - 12));
  const left = Math.max(12, Math.min(rect.left, vw - w - 12));
  st.setProperty("left", `${Math.round(left)}px`);
  st.setProperty("top", `${Math.round(top)}px`);
}

export const clearSelectionPopover = (doc) =>
  clearUi(doc, cleanupByDoc, SELECTION_POPOVER_CLASS);

export const clearSpeechBar = (doc) =>
  clearUi(doc, speechCleanupByDoc, SPEECH_BAR_CLASS);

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
    if (typeof payload?.code === "string" && payload.code)
      bar.appendChild(makeEl(doc, "span", "pi-sel-code", payload.code));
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
  const onKey = (e) => e?.key === "Escape" && close(!isErr);
  doc.addEventListener?.("keydown", onKey);
  speechCleanupByDoc.set(doc, () =>
    doc.removeEventListener?.("keydown", onKey),
  );
  return bar;
}

export function captureSelectionRect(doc) {
  try {
    const sel = doc?.defaultView?.getSelection?.();
    const r = sel?.rangeCount
      ? sel.getRangeAt(0)?.getBoundingClientRect?.()
      : 0;
    return r && (r.width || r.height)
      ? {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          width: r.width,
          height: r.height,
        }
      : null;
  } catch {
    return null;
  }
}

export function showSelectionPopover(doc, payload, actions = {}) {
  if (!doc?.createElement) return null;
  clearSelectionPopover(doc);
  const copy = getContentMessages(actions.locale ?? DEFAULT_UI_LOCALE);
  const status = payload?.status || "loading";
  const text = String(payload?.text ?? "");
  const code = typeof payload?.code === "string" ? payload.code : "";
  const study =
    status === "ready" && payload?.study && typeof payload.study === "object"
      ? payload.study
      : null;
  const secs = Array.isArray(study?.sections)
    ? study.sections.filter((s) => s?.label && s?.text)
    : [];
  const mk = (tag, cls, txt) => makeEl(doc, tag, cls, txt);
  const pop = initCard(
    doc,
    SELECTION_POPOVER_CLASS,
    status === "error" ? "alert" : "dialog",
    copy.selTitle,
  );
  pop.appendChild(mk("div", "pi-sel-head", copy.selTitle));
  const showTerm = Boolean(payload.sourceText && !study?.hideTerm);
  if (study && (study.phonetic || study.pos || (secs.length && showTerm))) {
    const meta = mk("div", "pi-sel-meta");
    if (showTerm)
      meta.appendChild(mk("span", "pi-sel-term", payload.sourceText));
    if (study.phonetic)
      meta.appendChild(mk("span", "pi-sel-phon", study.phonetic));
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
  if (status === "error" && code)
    pop.appendChild(mk("span", "pi-sel-code", code));
  const dismiss = () => {
    clearSelectionPopover(doc);
    actions.onDismiss?.();
  };
  let timer = null;
  const acts = mk("div", "pi-sel-actions");
  if (status === "ready" && text) {
    const cp = addBtn(doc, acts, copy.selCopy, () => {
      const done = () => {
        cp.textContent = copy.selCopied;
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => {
          cp.textContent = copy.selCopy;
          timer = null;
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
  if (status === "error" && typeof actions.onOpenOptions === "function")
    addBtn(doc, acts, copy.errorBannerOpenSettings, () =>
      safeOpen(actions.onOpenOptions),
    );
  addBtn(doc, acts, copy.errorBannerClose, dismiss);
  pop.appendChild(acts);
  (doc.body || doc.documentElement)?.appendChild(pop);
  positionPopover(doc, pop, actions.anchorRect ?? null);

  const onKey = (e) => e?.key === "Escape" && dismiss();
  const onDown = (e) => {
    let cur = e?.target;
    if (!cur || pop.contains?.(cur)) return;
    while (cur) {
      if (cur === pop) return;
      cur = cur.parentNode;
    }
    dismiss();
  };
  doc.addEventListener?.("keydown", onKey);
  doc.addEventListener?.("mousedown", onDown);
  cleanupByDoc.set(doc, () => {
    if (timer !== null) clearTimeout(timer);
    doc.removeEventListener?.("keydown", onKey);
    doc.removeEventListener?.("mousedown", onDown);
  });
  return pop;
}
