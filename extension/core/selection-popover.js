import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";

export const SELECTION_POPOVER_CLASS = "pi-trans-selection-popover";

export const SELECTION_POPOVER_STYLES = `.pi-trans-selection-popover{position:fixed;z-index:2147483647;width:min(380px,calc(100vw - 24px));padding:12px 14px;border-radius:10px;border:1px solid rgba(15,23,42,.14);background:#fff;color:#0f172a;box-shadow:0 12px 32px rgba(15,23,42,.18);font:13px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-sizing:border-box}.pi-trans-selection-popover .pi-sel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;font-size:12px;font-weight:700;color:#334155}.pi-trans-selection-popover .pi-sel-body{max-height:240px;overflow-y:auto;white-space:pre-wrap;word-break:break-word;margin:0 0 8px}.pi-trans-selection-popover .pi-sel-body.is-muted{color:#64748b}.pi-trans-selection-popover .pi-sel-body.is-error{color:#7f1d1d}.pi-trans-selection-popover .pi-sel-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:rgba(185,28,28,.12);color:#7f1d1d;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}.pi-trans-selection-popover .pi-sel-actions{display:flex;gap:8px;justify-content:flex-end}.pi-trans-selection-popover button{padding:4px 10px;border-radius:6px;border:1px solid rgba(15,23,42,.16);background:#f8fafc;color:#0f172a;font:12px inherit;cursor:pointer}`;

const cleanupByDoc = new WeakMap();

function removeEl(node) {
  if (!node) return;
  if (typeof node.remove === "function") node.remove();
  else node.parentNode?.removeChild?.(node);
}

function positionPopover(doc, el, rect) {
  const view = doc?.defaultView ?? {};
  const vw = view.innerWidth ?? doc?.documentElement?.clientWidth ?? 0;
  const vh = view.innerHeight ?? doc?.documentElement?.clientHeight ?? 0;
  if (
    !rect ||
    (!rect.width && !rect.height) ||
    vw <= 0 ||
    vh <= 0 ||
    !el.style?.setProperty
  ) {
    el.style?.setProperty?.("top", "16px");
    el.style?.setProperty?.("right", "16px");
    return;
  }
  const width = Math.min(380, Math.max(180, vw - 24));
  const estHeight = 160;
  const left = Math.max(12, Math.min(rect.left, vw - width - 12));
  const belowTop = rect.bottom + 8;
  const top =
    belowTop + estHeight <= vh - 12
      ? belowTop
      : Math.max(12, rect.top - estHeight - 8);
  el.style.setProperty("left", `${Math.round(left)}px`);
  el.style.setProperty("top", `${Math.round(top)}px`);
}

export function clearSelectionPopover(doc) {
  if (!doc) return;
  const cleanup = cleanupByDoc.get(doc);
  if (cleanup) {
    cleanupByDoc.delete(doc);
    cleanup();
  }
  if (typeof doc.querySelectorAll === "function") {
    for (const el of Array.from(
      doc.querySelectorAll(`.${SELECTION_POPOVER_CLASS}`),
    )) {
      removeEl(el);
    }
  } else {
    const el = doc.querySelector?.(`.${SELECTION_POPOVER_CLASS}`);
    if (el) removeEl(el);
  }
}

export function captureSelectionRect(doc) {
  try {
    const sel = doc?.defaultView?.getSelection?.();
    if (!sel || sel.rangeCount === 0) return null;
    const rect = sel.getRangeAt(0)?.getBoundingClientRect?.();
    if (!rect || (!rect.width && !rect.height)) return null;
    return {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };
  } catch {
    return null;
  }
}

export function showSelectionPopover(doc, payload, actions = {}) {
  if (!doc || typeof doc.createElement !== "function") return null;
  clearSelectionPopover(doc);

  const locale = actions.locale ?? DEFAULT_UI_LOCALE;
  const copy = getContentMessages(locale);
  const status = payload?.status || "loading";
  const text = String(payload?.text ?? "");
  const code = typeof payload?.code === "string" ? payload.code : "";

  const popover = doc.createElement("div");
  popover.className = SELECTION_POPOVER_CLASS;
  popover.setAttribute("class", SELECTION_POPOVER_CLASS);
  popover.setAttribute("translate", "no");
  popover.setAttribute("role", status === "error" ? "alert" : "dialog");
  popover.setAttribute("aria-label", copy.selTitle);

  const head = doc.createElement("div");
  head.className = "pi-sel-head";
  head.textContent = copy.selTitle;
  popover.appendChild(head);

  const body = doc.createElement("div");
  body.className =
    status === "loading"
      ? "pi-sel-body is-muted"
      : status === "error"
        ? "pi-sel-body is-error"
        : "pi-sel-body";
  body.textContent =
    status === "loading"
      ? copy.selLoading
      : text || (status === "error" ? copy.errorDefaultMessage : "");
  popover.appendChild(body);

  if (status === "error" && code) {
    const codeEl = doc.createElement("span");
    codeEl.className = "pi-sel-code";
    codeEl.textContent = code;
    popover.appendChild(codeEl);
  }

  const actionsEl = doc.createElement("div");
  actionsEl.className = "pi-sel-actions";

  let resetCopyTimer = null;
  if (status === "ready" && text) {
    const copyBtn = doc.createElement("button");
    copyBtn.setAttribute("type", "button");
    copyBtn.textContent = copy.selCopy;
    copyBtn.addEventListener("click", () => {
      const done = () => {
        copyBtn.textContent = copy.selCopied;
        if (resetCopyTimer !== null) clearTimeout(resetCopyTimer);
        resetCopyTimer = setTimeout(() => {
          copyBtn.textContent = copy.selCopy;
          resetCopyTimer = null;
        }, 1200);
      };
      try {
        const nav = doc.defaultView?.navigator ?? globalThis.navigator;
        const p = nav?.clipboard?.writeText?.(text);
        if (p && typeof p.then === "function") {
          p.then(done, () => {});
        } else {
          done();
        }
      } catch {
        // Ignore clipboard permission failures.
      }
    });
    actionsEl.appendChild(copyBtn);
  }

  if (status === "error" && typeof actions.onOpenOptions === "function") {
    const optBtn = doc.createElement("button");
    optBtn.setAttribute("type", "button");
    optBtn.textContent = copy.errorBannerOpenSettings;
    optBtn.addEventListener("click", () => {
      try {
        const r = actions.onOpenOptions();
        if (r && typeof r.catch === "function") r.catch(() => {});
      } catch {
        // Ignore host UI failures.
      }
    });
    actionsEl.appendChild(optBtn);
  }

  const closeBtn = doc.createElement("button");
  closeBtn.setAttribute("type", "button");
  closeBtn.textContent = copy.errorBannerClose;
  closeBtn.addEventListener("click", () => {
    clearSelectionPopover(doc);
    actions.onDismiss?.();
  });
  actionsEl.appendChild(closeBtn);
  popover.appendChild(actionsEl);

  positionPopover(doc, popover, actions.anchorRect ?? null);
  const parent = doc.body || doc.documentElement;
  if (parent) parent.appendChild(popover);

  const onKeyDown = (event) => {
    if (event?.key === "Escape") {
      clearSelectionPopover(doc);
      actions.onDismiss?.();
    }
  };
  const onMouseDown = (event) => {
    const target = event?.target;
    if (!target) return;
    if (typeof popover.contains === "function" && popover.contains(target)) {
      return;
    }
    let cur = target;
    while (cur) {
      if (cur === popover) return;
      cur = cur.parentNode;
    }
    clearSelectionPopover(doc);
    actions.onDismiss?.();
  };

  doc.addEventListener?.("keydown", onKeyDown);
  doc.addEventListener?.("mousedown", onMouseDown);
  cleanupByDoc.set(doc, () => {
    if (resetCopyTimer !== null) clearTimeout(resetCopyTimer);
    doc.removeEventListener?.("keydown", onKeyDown);
    doc.removeEventListener?.("mousedown", onMouseDown);
  });

  return popover;
}
