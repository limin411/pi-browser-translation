import {
  computeTextSignature,
  extractCleanText,
  findLeadingBlockBoundary,
  TRANSLATE_SELECTOR,
} from "./dom-extractor.js";
import {
  DEFAULT_UI_LOCALE,
  getContentMessages,
  matchTargetLangLocale,
} from "./i18n-runtime.js";
import { SELECTION_POPOVER_STYLES } from "./selection-popover.js";

export const STYLE_ELEMENT_ID = "pi-pure-trans-style";
const SHADOW_STATE_STYLE_ID = "pi-pure-trans-shadow-state";
export const TRANS_NODE_CLASS = "pi-trans-node";
export const ERROR_BANNER_CLASS = "pi-trans-error-banner";
export const HIDDEN_CLASS = "pi-trans-hidden";
const SINGLE_WRAPPER_RE = /^(?:A|STRONG|B|EM|I|U|S|MARK|SMALL|SPAN)$/;

function buildFlexStyles(prefix) {
  return `${prefix}[data-pi-trans-flex-row="1"]{flex-wrap:wrap!important}${prefix}[data-pi-trans-flex-row="1"]>.pi-trans-node{flex:0 0 100%;width:100%;box-sizing:border-box}`;
}
function buildReplaceStyles(prefix) {
  return `${prefix}[data-pi-trans-has-node="1"]>:not(.pi-trans-node){display:none!important}${prefix}[data-pi-trans-has-node="1"]>.pi-trans-node{display:inline!important;font-size:inherit!important;line-height:var(--pi-orig-lh,inherit)!important;margin:0!important;padding:0!important;border:none!important;opacity:1!important;font-weight:inherit!important;font-style:inherit!important;text-decoration:inherit!important;color:inherit!important}`;
}
const BASE_NODE_STYLES = `.pi-trans-node{display:block;margin-top:4px;margin-bottom:6px;opacity:.88;font-size:max(13px,.96em);line-height:1.62;border-left:2px solid color-mix(in srgb,currentColor 28%,transparent);padding-left:8px;font-weight:normal;text-decoration:none;overflow-wrap:break-word}:is(h1,h2,h3,h4,h5,h6) .pi-trans-node{font-size:clamp(14px,.82em,26px);font-weight:500;line-height:1.42}:is(td,th) .pi-trans-node{margin-top:3px;margin-bottom:2px;border-left:none;padding-left:0}`;
const CJK_NODE_STYLES = ".pi-trans-node{letter-spacing:normal}";
const SHADOW_REPLACE_STYLES = buildReplaceStyles("");
const SHADOW_HIDDEN_STYLES = ".pi-trans-node{display:none!important}";
const SHADOW_FLEX_STYLES = buildFlexStyles("");
const STYLES = `${BASE_NODE_STYLES}html[data-pi-target-script="cjk"] ${CJK_NODE_STYLES}${buildFlexStyles('html:not([data-pi-display-mode="replace"]):not(.pi-trans-hidden) ')}${buildReplaceStyles('html[data-pi-display-mode="replace"]:not(.pi-trans-hidden) ')}.pi-trans-hidden .pi-trans-node{display:none!important}.pi-trans-error-banner{position:fixed;top:16px;right:16px;z-index:2147483647;max-width:360px;padding:12px 14px;border-radius:8px;border:1px solid rgba(185,28,28,.35);background:#fef2f2;color:#7f1d1d;box-shadow:0 8px 24px rgba(15,23,42,.2);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;& .pi-trans-error-title{margin:0 0 4px;font-size:13px;font-weight:700}& .pi-trans-error-message{margin:0 0 8px;word-break:break-word}& .pi-trans-error-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:rgba(185,28,28,.12);font:11px ui-monospace,SFMono-Regular,Menlo,monospace}& .pi-trans-error-actions{display:flex;gap:8px}& button{padding:4px 10px;border-radius:5px;border:1px solid rgba(185,28,28,.35);background:#fff;color:#7f1d1d;font:inherit;cursor:pointer}}${SELECTION_POPOVER_STYLES}`;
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
const replaceHostsByDoc = new WeakMap();
const renderHostByElement = new WeakMap();
const stashedEntriesByHost = new WeakMap();
const stashedTextNodeSet = new WeakSet();

export function isCjkTargetLang(targetLang) {
  return /^(?:zh-|ja|ko)/.test(matchTargetLangLocale(targetLang) || "");
}

function isReplaceModeActive(doc) {
  const root = doc?.documentElement;
  return Boolean(
    root &&
      !root.classList?.contains?.(HIDDEN_CLASS) &&
      root.getAttribute?.("data-pi-display-mode") === "replace",
  );
}

function stashHostDirectText(host) {
  if (!host?.childNodes || typeof host.childNodes.length !== "number") return;
  let entries = stashedEntriesByHost.get(host);
  for (const node of Array.from(host.childNodes)) {
    const val = node?.nodeType === 3 ? node.nodeValue : "";
    if (typeof val !== "string" || !val) continue;
    if (!entries) {
      entries = [];
      stashedEntriesByHost.set(host, entries);
    }
    const existing = entries.find((item) => item.node === node);
    if (existing) existing.text = val;
    else entries.push({ node, text: val });
    stashedTextNodeSet.add(node);
    node.nodeValue = "";
  }
}

export function restoreHostDirectText(element) {
  if (!element) return false;
  const host = renderHostByElement.get(element) ?? element;
  const entries = stashedEntriesByHost.get(host);
  if (!entries?.length) return false;
  stashedEntriesByHost.delete(host);
  for (const { node, text } of entries) {
    stashedTextNodeSet.delete(node);
    if (node.parentNode === host && node.nodeValue === "") {
      node.nodeValue = text;
    }
  }
  return true;
}

function applyHostStash(host, active) {
  if (active) stashHostDirectText(host);
  else restoreHostDirectText(host);
}

export function syncHostReplaceText(doc, element) {
  if (element) {
    applyHostStash(
      renderHostByElement.get(element) ?? element,
      isReplaceModeActive(doc),
    );
  }
}

export function isStashedTextMutation(node) {
  return Boolean(node && stashedTextNodeSet.has(node) && node.nodeValue === "");
}

function findStyleInRoot(root, id) {
  if (typeof root.getElementById === "function") {
    const found = root.getElementById(id);
    if (found) return found;
  }
  return root.querySelector?.(`#${id}`) ?? null;
}

function getShadowStateCss(doc) {
  const root = doc?.documentElement;
  if (root?.classList?.contains?.(HIDDEN_CLASS)) return SHADOW_HIDDEN_STYLES;
  const mode = root?.getAttribute?.("data-pi-display-mode");
  const base = mode === "replace" ? SHADOW_REPLACE_STYLES : SHADOW_FLEX_STYLES;
  return root?.getAttribute?.("data-pi-target-script") === "cjk"
    ? `${base}${CJK_NODE_STYLES}`
    : base;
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

export function syncDisplayState(doc) {
  if (!doc) return;
  syncShadowStyles(doc);
  const hosts = replaceHostsByDoc.get(doc);
  if (!hosts?.size) return;
  const replaceActive = isReplaceModeActive(doc);
  for (const host of Array.from(hosts)) {
    if (host.isConnected === false) {
      hosts.delete(host);
      restoreHostDirectText(host);
      continue;
    }
    applyHostStash(host, replaceActive);
  }
}

export function applyTargetScript(doc, targetLang) {
  const root = doc?.documentElement;
  if (!root) return;
  if (isCjkTargetLang(targetLang)) {
    root.setAttribute("data-pi-target-script", "cjk");
  } else {
    root.removeAttribute?.("data-pi-target-script");
  }
  syncShadowStyles(doc);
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

function stripTransNodes(el) {
  for (const child of Array.from(el?.children ?? [])) {
    if (isTransNode(child)) removeNode(child);
  }
}

function clearHostAttrs(el) {
  stripTransNodes(el);
  el.removeAttribute?.("data-pi-trans-has-node");
  el.style?.removeProperty?.("--pi-orig-lh");
}

export function clearElementTranslation(element) {
  if (!element) return;
  restoreHostDirectText(element);
  const host = renderHostByElement.get(element) ?? element;
  replaceHostsByDoc.get(element.ownerDocument)?.delete(host);
  renderHostByElement.delete(element);
  clearHostAttrs(host);
  if (host !== element) clearHostAttrs(element);
  element.removeAttribute?.("data-pi-trans-state");
  element.removeAttribute?.("data-pi-trans-src");
  element.removeAttribute?.("data-pi-trans-flex-row");
  element.style?.removeProperty?.("--pi-orig-fs");
}

export function applyDisplayMode(doc, displayMode) {
  if (!doc?.documentElement) return "bilingual";
  const mode = displayMode === "replace" ? "replace" : "bilingual";
  const root = doc.documentElement;
  if (root.dataset) root.dataset.piDisplayMode = mode;
  root.setAttribute("data-pi-display-mode", mode);
  syncDisplayState(doc);
  return mode;
}

function removeNode(node) {
  if (typeof node?.remove === "function") node.remove();
  else node?.parentNode?.removeChild?.(node);
}

function readStyle(fn, view, el) {
  if (typeof fn !== "function") return null;
  try {
    return fn.call(view ?? globalThis, el);
  } catch {
    return null;
  }
}

function readCssProp(style, key, fallback) {
  const v = style?.[key];
  return typeof v === "string" && v && v !== "0px" && v !== "0" ? v : fallback;
}

function isTransNode(child) {
  if (!child) return false;
  if (child.classList?.contains?.(TRANS_NODE_CLASS)) return true;
  const cls = child.getAttribute?.("class");
  return cls ? String(cls).split(/\s+/).includes(TRANS_NODE_CLASS) : false;
}

function isFlexRowComputed(c) {
  return Boolean(
    c &&
      (c.display === "flex" || c.display === "inline-flex") &&
      (!c.flexDirection || String(c.flexDirection).startsWith("row")),
  );
}

function findSingleInlineWrapper(element, getComputedStyleFn, defaultView) {
  let current = element;
  for (let depth = 0; depth < 4; depth += 1) {
    const nodes = current?.childNodes;
    if (!nodes || typeof nodes.length !== "number") break;
    if (
      Array.from(nodes).some(
        (n) => n?.nodeType === 3 && String(n.nodeValue ?? "").trim(),
      )
    ) {
      break;
    }
    const kids = Array.from(current.children ?? []).filter(
      (c) => !isTransNode(c),
    );
    if (kids.length !== 1) break;
    const candidate = kids[0];
    if (
      !candidate ||
      !SINGLE_WRAPPER_RE.test(candidate.tagName) ||
      candidate.hidden ||
      candidate.hasAttribute?.("hidden") ||
      candidate.getAttribute?.("aria-hidden") === "true" ||
      candidate.getAttribute?.("translate") === "no" ||
      candidate.classList?.contains?.("notranslate") ||
      candidate.matches?.(TRANSLATE_SELECTOR) ||
      findLeadingBlockBoundary(candidate) ||
      extractCleanText(candidate) !== extractCleanText(current)
    ) {
      break;
    }
    const c = readStyle(getComputedStyleFn, defaultView, candidate);
    if (
      c &&
      (c.display === "none" ||
        c.visibility === "hidden" ||
        isFlexRowComputed(c))
    ) {
      break;
    }
    current = candidate;
  }
  return current;
}

const INLINE_TAG_RE = /<\/?[icv]\d+\s*\/?>/g;
const INLINE_TOKEN_RE = /<(i|c)(\d+)>|<\/(i|c)(\d+)>|<v(\d+)\s*\/?>/g;

function stripInlineTags(text) {
  return String(text).replace(INLINE_TAG_RE, "");
}

function cloneInlineNode(node, deep) {
  const clone = node.cloneNode(deep);
  clone.removeAttribute?.("id");
  if (deep && typeof clone.querySelectorAll === "function") {
    for (const el of clone.querySelectorAll("[id]")) {
      el.removeAttribute?.("id");
    }
  }
  return clone;
}

function populateTransSpan(doc, span, translated, slots) {
  if (!slots?.length || typeof doc.createTextNode !== "function") {
    span.textContent = stripInlineTags(translated);
    return;
  }
  const root = doc.createElement("span");
  const stack = [{ el: root, kind: "", id: -1 }];
  const used = new Set();
  let skipDepth = 0;
  let malformed = false;
  let lastIdx = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  for (
    let m = INLINE_TOKEN_RE.exec(translated);
    m;
    m = INLINE_TOKEN_RE.exec(translated)
  ) {
    const top = stack[stack.length - 1];
    if (!skipDepth && m.index > lastIdx) {
      top.el.appendChild(
        doc.createTextNode(translated.slice(lastIdx, m.index)),
      );
    }
    lastIdx = m.index + m[0].length;
    if (m[3]) {
      if (stack.length <= 1 || top.kind !== m[3] || top.id !== Number(m[4])) {
        malformed = true;
        break;
      }
      stack.pop();
      if (m[3] === "c") skipDepth -= 1;
      continue;
    }
    const openKind = m[1] || "v";
    const openId = Number(m[2] ?? m[5]);
    const slot = slots[openId];
    if (
      skipDepth ||
      !slot?.emitted ||
      slot.kind !== openKind ||
      used.has(openId)
    ) {
      malformed = true;
      break;
    }
    used.add(openId);
    const el = cloneInlineNode(slot.node, openKind !== "i");
    top.el.appendChild(el);
    if (openKind === "i") stack.push({ el, kind: "i", id: openId });
    else if (openKind === "c") {
      stack.push({ el: null, kind: "c", id: openId });
      skipDepth += 1;
    }
  }
  if (!malformed && !skipDepth && lastIdx < translated.length) {
    root.appendChild(doc.createTextNode(translated.slice(lastIdx)));
  }
  const ok =
    !malformed &&
    !skipDepth &&
    used.size > 0 &&
    slots.every((s, i) => !s?.emitted || s.kind === "i" || used.has(i));
  if (ok) {
    for (const child of Array.from(root.childNodes ?? [])) {
      span.appendChild(child);
    }
  } else {
    span.textContent = stripInlineTags(translated);
  }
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
  const slots = options?.slots?.length ? options.slots : null;
  const plain = stripInlineTags(translated).trim();
  const markDone = () => {
    element.setAttribute("data-pi-trans-state", "done");
    element.setAttribute("data-pi-trans-src", computeTextSignature(original));
  };
  if (!plain || plain === original) {
    markDone();
    return null;
  }

  const doc = element.ownerDocument;
  const defaultView = doc?.defaultView;
  const getCS =
    options.getComputedStyle ??
    defaultView?.getComputedStyle ??
    globalThis.getComputedStyle;
  const prevHost = renderHostByElement.get(element);
  restoreHostDirectText(element);
  if (prevHost && prevHost !== element) stripTransNodes(prevHost);
  stripTransNodes(element);

  const elStyle = readStyle(getCS, defaultView, element);
  const isFlexRow = isFlexRowComputed(elStyle);
  const boundary = findLeadingBlockBoundary(element);
  const renderHost =
    !isFlexRow && !boundary && !slots
      ? findSingleInlineWrapper(element, getCS, defaultView)
      : element;

  if (prevHost && prevHost !== renderHost) {
    clearHostAttrs(prevHost);
    replaceHostsByDoc.get(doc)?.delete(prevHost);
  }
  const hs =
    renderHost !== element
      ? (readStyle(getCS, defaultView, renderHost) ?? elStyle)
      : elStyle;
  const fontSize = readCssProp(hs, "fontSize", "1rem");
  const lineHeight = readCssProp(hs, "lineHeight", "normal");
  const isCjk =
    doc?.documentElement?.getAttribute?.("data-pi-target-script") === "cjk";
  const isH = /^H[1-6]$/.test(element.tagName ?? "");
  const minR = isCjk ? (isH ? 1.35 : 1.48) : 1.15;
  const tgtR = isCjk ? (isH ? 1.42 : 1.6) : 1.3;
  const fs = parseFloat(fontSize);
  const lh = parseFloat(lineHeight);
  const guardedLh =
    isCjk && lineHeight === "normal"
      ? String(tgtR)
      : fs > 0 &&
          lh > 0 &&
          /px$/i.test(fontSize.trim()) &&
          /px$/i.test(lineHeight.trim()) &&
          lh < fs * minR
        ? `${Math.round(fs * tgtR * 100) / 100}px`
        : "";
  if (guardedLh) renderHost.style?.setProperty?.("--pi-orig-lh", guardedLh);
  else renderHost.style?.removeProperty?.("--pi-orig-lh");
  if (isFlexRow) element.setAttribute("data-pi-trans-flex-row", "1");
  else element.removeAttribute?.("data-pi-trans-flex-row");

  if (!doc || typeof doc.createElement !== "function") return null;
  const span = doc.createElement("span");
  span.className = TRANS_NODE_CLASS;
  span.setAttribute("translate", "no");
  populateTransSpan(doc, span, translated, slots);

  if (boundary && typeof element.insertBefore === "function") {
    renderHostByElement.delete(element);
    element.insertBefore(span, boundary);
    markDone();
    element.removeAttribute?.("data-pi-trans-has-node");
    return span;
  }
  renderHost.appendChild(span);
  markDone();
  renderHost.setAttribute("data-pi-trans-has-node", "1");
  renderHostByElement.set(element, renderHost);
  let hosts = replaceHostsByDoc.get(doc);
  if (!hosts) {
    hosts = new Set();
    replaceHostsByDoc.set(doc, hosts);
  }
  hosts.add(renderHost);
  if (isReplaceModeActive(doc)) stashHostDirectText(renderHost);
  return span;
}

export function clearErrorBanner(doc) {
  if (!doc) return;
  const list =
    typeof doc.querySelectorAll === "function"
      ? doc.querySelectorAll(`.${ERROR_BANNER_CLASS}`)
      : null;
  if (list) {
    for (const banner of Array.from(list)) removeNode(banner);
    return;
  }
  let banner = doc.querySelector?.(`.${ERROR_BANNER_CLASS}`);
  while (banner) {
    removeNode(banner);
    banner = doc.querySelector(`.${ERROR_BANNER_CLASS}`);
  }
}

export function showErrorBanner(doc, payload, actions = {}) {
  if (!doc) return null;
  clearErrorBanner(doc);

  const isStr = typeof payload === "string";
  const copy = getContentMessages(
    actions?.locale ??
      (!isStr ? payload?.locale : undefined) ??
      DEFAULT_UI_LOCALE,
  );
  const code = !isStr && typeof payload?.code === "string" ? payload.code : "";
  const message = isStr
    ? payload
    : String(payload?.error ?? payload?.message ?? copy.errorDefaultMessage);
  const mk = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  const banner = mk("div", ERROR_BANNER_CLASS);
  banner.setAttribute("translate", "no");
  banner.setAttribute("role", "alert");
  banner.appendChild(
    mk(
      "p",
      "pi-trans-error-title",
      !isStr && payload?.fatal === true
        ? copy.errorBannerTitleFatal
        : copy.errorBannerTitleTransient,
    ),
  );
  banner.appendChild(mk("p", "pi-trans-error-message", message));
  if (code) banner.appendChild(mk("span", "pi-trans-error-code", code));

  const actionsEl = mk("div", "pi-trans-error-actions");
  const openBtn = mk("button", "", copy.errorBannerOpenSettings);
  openBtn.setAttribute("type", "button");
  openBtn.addEventListener("click", () => {
    try {
      actions.onOpenOptions?.()?.catch?.(() => {});
    } catch {}
  });
  const closeBtn = mk("button", "", copy.errorBannerClose);
  closeBtn.setAttribute("type", "button");
  closeBtn.addEventListener("click", () => {
    clearErrorBanner(doc);
    try {
      actions.onDismiss?.();
    } catch {}
  });
  actionsEl.appendChild(openBtn);
  actionsEl.appendChild(closeBtn);
  banner.appendChild(actionsEl);
  (doc.body || doc.documentElement)?.appendChild(banner);
  return banner;
}
