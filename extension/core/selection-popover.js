import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";
export const SELECTION_POPOVER_STYLES = `.pi-trans-selection-popover{position:fixed;z-index:2147483647;width:min(380px,calc(100vw - 24px));padding:12px 14px;border-radius:10px;border:1px solid #0f172a24;background:#fff;color:#0f172a;box-shadow:0 12px 32px #0f172a2e;font:13px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:left;letter-spacing:normal;box-sizing:border-box;& .pi-sel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font:700 12px/1.4 inherit;color:#334155}& .pi-sel-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;margin:0 0 4px}& .pi-sel-term{font-size:13.5px;font-weight:700}& .pi-sel-phon{font-size:12px;color:#64748b}& .pi-sel-pos,.pi-sel-k{padding:0 6px;border-radius:4px;font-size:11px;font-weight:600}& .pi-sel-pos{background:#eff6ff;color:#1d4ed8}& .pi-sel-body{max-height:240px;overflow-y:auto;white-space:pre-wrap;word-break:break-word;margin:0 0 8px;&.is-muted{color:#64748b}&.is-error{color:#7f1d1d}}& .pi-sel-study{max-height:220px;overflow-y:auto;margin:0 0 8px;padding-top:8px;border-top:1px solid #0f172a14;display:flex;flex-direction:column;gap:6px}& .pi-sel-sec{display:flex;gap:8px;align-items:baseline;font-size:12.5px;line-height:1.5}& .pi-sel-k{flex-shrink:0;padding:1px 6px;background:#f1f5f9;color:#475569}& .pi-sel-v{flex:1;min-width:0;color:#334155;white-space:pre-wrap;word-break:break-word}& .pi-sel-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;color:#7f1d1d;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}& .pi-sel-actions{display:flex;gap:8px;justify-content:flex-end}& button{padding:4px 10px;border-radius:6px;border:1px solid #0f172a29;background:#f8fafc;color:#0f172a;font:12px inherit;cursor:pointer}}`;

const cleanupByDoc = new WeakMap();
const removeEl = (n) =>
  n?.remove ? n.remove() : n?.parentNode?.removeChild?.(n);

function positionPopover(doc, el, rect) {
  const st = el.style;
  if (!st?.setProperty) return;
  const vw =
    doc?.defaultView?.innerWidth ?? doc?.documentElement?.clientWidth ?? 0;
  const vh =
    doc?.defaultView?.innerHeight ?? doc?.documentElement?.clientHeight ?? 0;
  if (!rect || (!rect.width && !rect.height) || vw <= 0 || vh <= 0) {
    st.setProperty("top", "16px");
    st.setProperty("right", "16px");
    return;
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
  st.setProperty(
    "left",
    `${Math.round(Math.max(12, Math.min(rect.left, vw - w - 12)))}px`,
  );
  st.setProperty("top", `${Math.round(top)}px`);
}

export function clearSelectionPopover(doc) {
  if (!doc) return;
  const fn = cleanupByDoc.get(doc);
  if (fn) {
    cleanupByDoc.delete(doc);
    fn();
  }
  const list = doc.querySelectorAll?.(`.${SELECTION_POPOVER_CLASS}`);
  if (list) for (const el of Array.from(list)) removeEl(el);
  else removeEl(doc.querySelector?.(`.${SELECTION_POPOVER_CLASS}`));
}

export function captureSelectionRect(doc) {
  try {
    const sel = doc?.defaultView?.getSelection?.();
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0)?.getBoundingClientRect?.();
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
  const mk = (tag, cls, txt) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };
  const pop = mk("div", SELECTION_POPOVER_CLASS);
  pop.setAttribute("translate", "no");
  pop.setAttribute("role", status === "error" ? "alert" : "dialog");
  pop.setAttribute("aria-label", copy.selTitle);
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

  const acts = mk("div", "pi-sel-actions");
  const addBtn = (lbl, fn) => {
    const b = mk("button", "", lbl);
    b.setAttribute("type", "button");
    b.addEventListener("click", fn);
    acts.appendChild(b);
    return b;
  };
  const dismiss = () => {
    clearSelectionPopover(doc);
    actions.onDismiss?.();
  };
  let timer = null;
  if (status === "ready" && text) {
    const cp = addBtn(copy.selCopy, () => {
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
          doc.defaultView?.navigator ?? globalThis.navigator
        )?.clipboard?.writeText?.(text);
        if (p?.then) p.then(done, () => {});
        else done();
      } catch {}
    });
  }
  if (status === "error" && typeof actions.onOpenOptions === "function") {
    addBtn(copy.errorBannerOpenSettings, () => {
      try {
        actions.onOpenOptions()?.catch?.(() => {});
      } catch {}
    });
  }
  addBtn(copy.errorBannerClose, dismiss);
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
