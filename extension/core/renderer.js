import {
  computeTextSignature,
  findLeadingBlockBoundary,
} from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";

export const STYLE_ELEMENT_ID = "pi-pure-trans-style";
const SHADOW_STATE_STYLE_ID = "pi-pure-trans-shadow-state";
export const TRANS_NODE_CLASS = "pi-trans-node";
export const ERROR_BANNER_CLASS = "pi-trans-error-banner";
export const HIDDEN_CLASS = "pi-trans-hidden";

const BASE_NODE_STYLES = `
.pi-trans-node {
  display: block;
  margin-top: 4px;
  margin-bottom: 6px;
  opacity: 0.86;
  font-size: 0.95em;
  line-height: 1.6;
  border-left: 2px solid rgba(100, 149, 237, 0.6);
  padding-left: 8px;
  font-weight: normal;
}
:is(h1, h2, h3, h4, h5, h6) > .pi-trans-node {
  font-size: clamp(13px, 0.72em, 20px);
  font-weight: 400;
  line-height: 1.45;
}
`;

const SHADOW_REPLACE_STYLES = `
[data-pi-trans-has-node="1"] {
  font-size: 0 !important;
  line-height: 0 !important;
}
[data-pi-trans-has-node="1"] > :not(.pi-trans-node) {
  display: none !important;
}
[data-pi-trans-has-node="1"] > .pi-trans-node {
  display: inline !important;
  font-size: var(--pi-orig-fs, 1rem) !important;
  line-height: var(--pi-orig-lh, 1.6) !important;
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  opacity: 1 !important;
  font-weight: inherit;
}
li[data-pi-trans-has-node="1"]::marker {
  font-size: var(--pi-orig-fs, 1rem);
}
`;

const SHADOW_HIDDEN_STYLES = ".pi-trans-node { display: none !important; }";

const SHADOW_FLEX_STYLES = `
[data-pi-trans-flex-row="1"] {
  flex-wrap: wrap !important;
}
[data-pi-trans-flex-row="1"] > .pi-trans-node {
  flex: 0 0 100%;
  width: 100%;
  box-sizing: border-box;
}
`;

const STYLES = `${BASE_NODE_STYLES}
html:not([data-pi-display-mode="replace"]):not(.pi-trans-hidden) [data-pi-trans-flex-row="1"] {
  flex-wrap: wrap !important;
}
html:not([data-pi-display-mode="replace"]):not(.pi-trans-hidden) [data-pi-trans-flex-row="1"] > .pi-trans-node {
  flex: 0 0 100%;
  width: 100%;
  box-sizing: border-box;
}
html[data-pi-display-mode="replace"]:not(.pi-trans-hidden) [data-pi-trans-has-node="1"] {
  font-size: 0 !important;
  line-height: 0 !important;
}
html[data-pi-display-mode="replace"]:not(.pi-trans-hidden) [data-pi-trans-has-node="1"] > :not(.pi-trans-node) {
  display: none !important;
}
html[data-pi-display-mode="replace"]:not(.pi-trans-hidden) [data-pi-trans-has-node="1"] > .pi-trans-node {
  display: inline !important;
  font-size: var(--pi-orig-fs, 1rem) !important;
  line-height: var(--pi-orig-lh, 1.6) !important;
  margin: 0 !important;
  padding: 0 !important;
  border: none !important;
  opacity: 1 !important;
  font-weight: inherit;
}
html[data-pi-display-mode="replace"]:not(.pi-trans-hidden) li[data-pi-trans-has-node="1"]::marker {
  font-size: var(--pi-orig-fs, 1rem);
}
.pi-trans-hidden .pi-trans-node {
  display: none !important;
}
.pi-trans-error-banner {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 2147483647;
  max-width: 360px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid rgba(185, 28, 28, 0.35);
  background: #fef2f2;
  color: #7f1d1d;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.2);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1.5;
}
.pi-trans-error-banner .pi-trans-error-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 700;
}
.pi-trans-error-banner .pi-trans-error-message {
  margin: 0 0 8px;
  word-break: break-word;
}
.pi-trans-error-banner .pi-trans-error-code {
  display: inline-block;
  margin-bottom: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(185, 28, 28, 0.12);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}
.pi-trans-error-banner .pi-trans-error-actions {
  display: flex;
  gap: 8px;
}
.pi-trans-error-banner button {
  padding: 4px 10px;
  border-radius: 5px;
  border: 1px solid rgba(185, 28, 28, 0.35);
  background: #ffffff;
  color: #7f1d1d;
  font: inherit;
  cursor: pointer;
}
`;
void STYLES;

export function injectStyles(doc) {
  if (!doc) return null;
  const existing =
    typeof doc.getElementById === "function"
      ? doc.getElementById(STYLE_ELEMENT_ID)
      : doc.querySelector?.(`#${STYLE_ELEMENT_ID}`);
  if (existing) return existing;

  const style = doc.createElement("style");
  style.setAttribute("id", STYLE_ELEMENT_ID);
  style.textContent = STYLES;
  const parent = doc.head || doc.documentElement;
  if (parent) parent.appendChild(style);
  return style;
}

const shadowRootsByDoc = new WeakMap();

function findStyleInRoot(root, id) {
  if (typeof root.getElementById === "function") {
    const found = root.getElementById(id);
    if (found) return found;
  }
  return root.querySelector?.(`#${id}`) ?? null;
}

function getShadowStateCss(doc) {
  const root = doc?.documentElement;
  const hidden = Boolean(root?.classList?.contains?.(HIDDEN_CLASS));
  if (hidden) return SHADOW_HIDDEN_STYLES;
  const mode = root?.getAttribute?.("data-pi-display-mode");
  if (mode === "replace") return SHADOW_REPLACE_STYLES;
  return SHADOW_FLEX_STYLES;
}

export function syncShadowStyles(doc) {
  if (!doc) return;
  const set = shadowRootsByDoc.get(doc);
  if (!set || set.size === 0) return;
  const css = getShadowStateCss(doc);
  for (const sr of Array.from(set)) {
    if (sr.host?.isConnected === false) {
      set.delete(sr);
      continue;
    }
    let stateStyle = findStyleInRoot(sr, SHADOW_STATE_STYLE_ID);
    if (!stateStyle && typeof doc.createElement === "function") {
      stateStyle = doc.createElement("style");
      stateStyle.setAttribute("id", SHADOW_STATE_STYLE_ID);
      sr.appendChild?.(stateStyle);
    }
    if (stateStyle) stateStyle.textContent = css;
  }
}

export function registerShadowRoot(doc, shadowRoot) {
  if (!doc || !shadowRoot) return;
  let set = shadowRootsByDoc.get(doc);
  if (!set) {
    set = new Set();
    shadowRootsByDoc.set(doc, set);
  }
  set.add(shadowRoot);
  if (
    !findStyleInRoot(shadowRoot, STYLE_ELEMENT_ID) &&
    typeof doc.createElement === "function"
  ) {
    const style = doc.createElement("style");
    style.setAttribute("id", STYLE_ELEMENT_ID);
    style.textContent = BASE_NODE_STYLES;
    shadowRoot.appendChild?.(style);
  }
  syncShadowStyles(doc);
}

export function clearElementTranslation(element) {
  if (!element) return;
  const children = Array.from(element.children ?? []);
  for (const child of children) {
    if (isTransNode(child)) removeNode(child);
  }
  element.removeAttribute?.("data-pi-trans-state");
  element.removeAttribute?.("data-pi-trans-has-node");
  element.removeAttribute?.("data-pi-trans-src");
  element.removeAttribute?.("data-pi-trans-flex-row");
  element.style?.removeProperty?.("--pi-orig-fs");
  element.style?.removeProperty?.("--pi-orig-lh");
}

export function applyDisplayMode(doc, displayMode) {
  if (!doc?.documentElement) return "bilingual";
  const mode = displayMode === "replace" ? "replace" : "bilingual";
  const root = doc.documentElement;
  if (root.dataset) root.dataset.piDisplayMode = mode;
  root.setAttribute("data-pi-display-mode", mode);
  syncShadowStyles(doc);
  return mode;
}

function removeNode(node) {
  if (typeof node.remove === "function") {
    node.remove();
  } else if (
    node.parentNode &&
    typeof node.parentNode.removeChild === "function"
  ) {
    node.parentNode.removeChild(node);
  }
}

function isTransNode(child) {
  if (!child) return false;
  if (child.classList?.contains?.(TRANS_NODE_CLASS)) return true;
  if (child.getAttribute?.("class")) {
    return String(child.getAttribute("class"))
      .split(/\s+/)
      .includes(TRANS_NODE_CLASS);
  }
  return false;
}

export function renderTranslation(
  element,
  originalText,
  translatedText,
  options = {},
) {
  if (!element) return null;

  const original = String(originalText ?? "").trim();
  const translated = String(translatedText ?? "").trim();

  if (!translated || translated === original) {
    element.setAttribute("data-pi-trans-state", "done");
    element.setAttribute("data-pi-trans-src", computeTextSignature(original));
    return null;
  }

  // CRITICAL: measure computed typography BEFORE setting
  // data-pi-trans-has-node="1" (replace mode would otherwise measure 0px).
  const doc = element.ownerDocument;
  const defaultView = doc?.defaultView;
  const getComputedStyleFn =
    options.getComputedStyle ??
    defaultView?.getComputedStyle ??
    globalThis.getComputedStyle;

  let fontSize = "1rem";
  let lineHeight = "1.6";
  let isFlexRow = false;
  if (typeof getComputedStyleFn === "function") {
    try {
      const computed = getComputedStyleFn.call(
        defaultView ?? globalThis,
        element,
      );
      if (
        computed &&
        typeof computed.fontSize === "string" &&
        computed.fontSize &&
        computed.fontSize !== "0px" &&
        computed.fontSize !== "0"
      ) {
        fontSize = computed.fontSize;
      }
      if (
        computed &&
        typeof computed.lineHeight === "string" &&
        computed.lineHeight &&
        computed.lineHeight !== "0px" &&
        computed.lineHeight !== "0"
      ) {
        lineHeight = computed.lineHeight;
      }
      if (
        computed &&
        (computed.display === "flex" || computed.display === "inline-flex") &&
        (!computed.flexDirection ||
          String(computed.flexDirection).startsWith("row"))
      ) {
        isFlexRow = true;
      }
    } catch {
      // Keep safe fallbacks in minimal/offline environments.
    }
  }

  const fsNum = parseFloat(fontSize);
  const lhNum = parseFloat(lineHeight);
  if (
    Number.isFinite(fsNum) &&
    fsNum > 0 &&
    Number.isFinite(lhNum) &&
    lhNum > 0 &&
    /px$/i.test(fontSize.trim()) &&
    /px$/i.test(lineHeight.trim()) &&
    lhNum < fsNum * 1.15
  ) {
    lineHeight = `${Math.round(fsNum * 1.3 * 100) / 100}px`;
  }

  element.style?.setProperty?.("--pi-orig-fs", fontSize);
  element.style?.setProperty?.("--pi-orig-lh", lineHeight);
  if (isFlexRow) {
    element.setAttribute("data-pi-trans-flex-row", "1");
  } else {
    element.removeAttribute?.("data-pi-trans-flex-row");
  }

  if (!doc || typeof doc.createElement !== "function") return null;
  const span = doc.createElement("span");
  span.className = TRANS_NODE_CLASS;
  span.setAttribute("class", TRANS_NODE_CLASS);
  span.setAttribute("translate", "no");
  span.textContent = translated;

  // Remove only stale translation nodes owned directly by this element.
  const children = Array.from(element.children ?? []);
  for (const child of children) {
    if (isTransNode(child)) removeNode(child);
  }

  // Mixed containers (e.g. HN div.commtext or li with leading bare text before
  // child <p>/<ul>) insert the translation right before the first block child
  // and omit data-pi-trans-has-node so replace mode never hides child blocks.
  const boundary = findLeadingBlockBoundary(element);
  if (boundary && typeof element.insertBefore === "function") {
    element.insertBefore(span, boundary);
    element.setAttribute("data-pi-trans-state", "done");
    element.setAttribute("data-pi-trans-src", computeTextSignature(original));
    element.removeAttribute?.("data-pi-trans-has-node");
    return span;
  }

  element.appendChild(span);
  element.setAttribute("data-pi-trans-state", "done");
  element.setAttribute("data-pi-trans-src", computeTextSignature(original));
  element.setAttribute("data-pi-trans-has-node", "1");
  return span;
}

export function clearErrorBanner(doc) {
  if (!doc) return;
  if (typeof doc.querySelectorAll === "function") {
    const banners = doc.querySelectorAll(`.${ERROR_BANNER_CLASS}`);
    for (const banner of Array.from(banners)) {
      removeNode(banner);
    }
    return;
  }
  if (typeof doc.querySelector === "function") {
    let banner = doc.querySelector(`.${ERROR_BANNER_CLASS}`);
    while (banner) {
      removeNode(banner);
      banner = doc.querySelector(`.${ERROR_BANNER_CLASS}`);
    }
  }
}

export function showErrorBanner(doc, payload, actions = {}) {
  if (!doc) return null;
  clearErrorBanner(doc);

  const isStringPayload = typeof payload === "string";
  const locale =
    actions?.locale ??
    (!isStringPayload ? payload?.locale : undefined) ??
    DEFAULT_UI_LOCALE;
  const copy = getContentMessages(locale);
  const code =
    !isStringPayload && typeof payload?.code === "string" ? payload.code : "";
  const message = isStringPayload
    ? payload
    : String(payload?.error ?? payload?.message ?? copy.errorDefaultMessage);
  const fatal = !isStringPayload && payload?.fatal === true;

  const banner = doc.createElement("div");
  banner.className = ERROR_BANNER_CLASS;
  banner.setAttribute("class", ERROR_BANNER_CLASS);
  banner.setAttribute("translate", "no");
  banner.setAttribute("role", "alert");

  const title = doc.createElement("p");
  title.className = "pi-trans-error-title";
  title.textContent = fatal
    ? copy.errorBannerTitleFatal
    : copy.errorBannerTitleTransient;
  banner.appendChild(title);

  const messageEl = doc.createElement("p");
  messageEl.className = "pi-trans-error-message";
  messageEl.textContent = message;
  banner.appendChild(messageEl);

  if (code) {
    const codeEl = doc.createElement("span");
    codeEl.className = "pi-trans-error-code";
    codeEl.textContent = code;
    banner.appendChild(codeEl);
  }

  const actionsEl = doc.createElement("div");
  actionsEl.className = "pi-trans-error-actions";

  const openBtn = doc.createElement("button");
  openBtn.setAttribute("type", "button");
  openBtn.textContent = copy.errorBannerOpenSettings;
  openBtn.addEventListener("click", () => {
    try {
      const result = actions.onOpenOptions?.();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } catch {
      // Ignore host UI failures.
    }
  });
  actionsEl.appendChild(openBtn);

  const closeBtn = doc.createElement("button");
  closeBtn.setAttribute("type", "button");
  closeBtn.textContent = copy.errorBannerClose;
  closeBtn.addEventListener("click", () => {
    clearErrorBanner(doc);
    try {
      actions.onDismiss?.();
    } catch {
      // Ignore dismiss callback failures.
    }
  });
  actionsEl.appendChild(closeBtn);

  banner.appendChild(actionsEl);
  const parent = doc.body || doc.documentElement;
  if (parent) parent.appendChild(banner);
  return banner;
}
