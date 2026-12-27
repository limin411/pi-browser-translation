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

const BASE_NODE_STYLES = `.pi-trans-node{display:inline;font-size:inherit;line-height:var(--pi-orig-lh,inherit);font-weight:inherit;font-style:inherit;text-decoration:inherit;color:inherit;overflow-wrap:break-word}`;
const CJK_NODE_STYLES = ".pi-trans-node{letter-spacing:normal}";
const ACTIVE_HIDE_ORIG_STYLES = `[data-pi-trans-has-node="1"]>:not(.pi-trans-node),[data-pi-trans-orig="1"]{display:none!important}`;
const SHADOW_HIDDEN_STYLES = ".pi-trans-node{display:none!important}";
const STYLES = `${BASE_NODE_STYLES}html[data-pi-target-script="cjk"] ${CJK_NODE_STYLES}html:not(.pi-trans-hidden) [data-pi-trans-has-node="1"]>:not(.pi-trans-node),html:not(.pi-trans-hidden) [data-pi-trans-orig="1"]{display:none!important}.pi-trans-hidden .pi-trans-node{display:none!important}.pi-trans-error-banner{position:fixed;top:16px;right:16px;z-index:2147483647;max-width:360px;padding:12px 14px;border-radius:8px;border:1px solid #b91c1c59;background:#fef2f2;color:#7f1d1d;box-shadow:0 8px 24px #0f172a33;font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;& .pi-trans-error-title{margin:0 0 4px;font-size:13px;font-weight:700}& .pi-trans-error-message{margin:0 0 8px;word-break:break-word}& .pi-trans-error-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;font:11px ui-monospace,SFMono-Regular,Menlo,monospace}& .pi-trans-error-actions{display:flex;gap:8px}& button{padding:4px 10px;border-radius:5px;border:1px solid #b91c1c59;background:#fff;color:#7f1d1d;font:inherit;cursor:pointer}}${SELECTION_POPOVER_STYLES}`;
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
const boundaryByHost = new WeakMap();

export function isCjkTargetLang(targetLang) {
  return /^(?:zh-|ja|ko)/.test(matchTargetLangLocale(targetLang) || "");
}

function isTranslationActive(doc) {
  const root = doc?.documentElement;
  return Boolean(root && !root.classList?.contains?.(HIDDEN_CLASS));
}

function stashHostDirectText(host) {
  if (!host?.childNodes || typeof host.childNodes.length !== "number") return;
  const boundary = boundaryByHost.get(host);
  let entries = stashedEntriesByHost.get(host);
  for (const node of Array.from(host.childNodes)) {
    if (boundary && node === boundary) break;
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
      isTranslationActive(doc),
    );
  }
}

export function isStashedTextMutation(node) {
  return Boolean(node && stashedTextNodeSet.has(node) && node.nodeValue === "");
}

const addReplaceHost = (doc, host) => {
  let hosts = replaceHostsByDoc.get(doc);
  if (!hosts) {
    hosts = new Set();
    replaceHostsByDoc.set(doc, hosts);
  }
  hosts.add(host);
  if (isTranslationActive(doc)) stashHostDirectText(host);
};

const findStyleInRoot = (root, id) =>
  root.getElementById?.(id) ?? root.querySelector?.(`#${id}`) ?? null;

function getShadowStateCss(doc) {
  const root = doc?.documentElement;
  if (root?.classList?.contains?.(HIDDEN_CLASS)) return SHADOW_HIDDEN_STYLES;
  return root?.getAttribute?.("data-pi-target-script") === "cjk"
    ? `${ACTIVE_HIDE_ORIG_STYLES}${CJK_NODE_STYLES}`
    : ACTIVE_HIDE_ORIG_STYLES;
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
  const active = isTranslationActive(doc);
  for (const host of Array.from(hosts)) {
    if (host.isConnected === false) {
      hosts.delete(host);
      restoreHostDirectText(host);
      continue;
    }
    applyHostStash(host, active);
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

function clearOrigMarks(el) {
  for (const child of Array.from(el?.children ?? [])) {
    child?.removeAttribute?.("data-pi-trans-orig");
  }
}

export function clearElementTranslation(element) {
  if (!element) return;
  restoreHostDirectText(element);
  const host = renderHostByElement.get(element) ?? element;
  replaceHostsByDoc.get(element.ownerDocument)?.delete(host);
  renderHostByElement.delete(element);
  boundaryByHost.delete(element);
  clearOrigMarks(element);
  clearHostAttrs(host);
  if (host !== element) clearHostAttrs(element);
  element.removeAttribute?.("data-pi-trans-state");
  element.removeAttribute?.("data-pi-trans-src");
}

const removeNode = (n) =>
  n?.remove ? n.remove() : n?.parentNode?.removeChild?.(n);

const readStyle = (fn, view, el) => {
  try {
    return typeof fn === "function" ? fn.call(view ?? globalThis, el) : null;
  } catch {
    return null;
  }
};

const readCssProp = (s, k, fb) =>
  typeof s?.[k] === "string" && s[k] && s[k] !== "0px" && s[k] !== "0"
    ? s[k]
    : fb;

const isTransNode = (c) =>
  Boolean(
    c?.classList?.contains?.(TRANS_NODE_CLASS) ||
      String(c?.getAttribute?.("class") || "")
        .split(/\s+/)
        .includes(TRANS_NODE_CLASS),
  );

function findSingleInlineWrapper(el, getCS, view) {
  let cur = el;
  for (let d = 0; d < 4; d += 1) {
    if (
      !cur?.childNodes?.length ||
      Array.from(cur.childNodes).some(
        (n) => n?.nodeType === 3 && String(n.nodeValue ?? "").trim(),
      )
    )
      break;
    const kids = Array.from(cur.children ?? []).filter((c) => !isTransNode(c));
    const cand = kids.length === 1 ? kids[0] : null;
    if (
      !cand ||
      !SINGLE_WRAPPER_RE.test(cand.tagName) ||
      cand.hidden ||
      cand.hasAttribute?.("hidden") ||
      cand.getAttribute?.("aria-hidden") === "true" ||
      cand.getAttribute?.("translate") === "no" ||
      cand.classList?.contains?.("notranslate") ||
      cand.matches?.(TRANSLATE_SELECTOR) ||
      findLeadingBlockBoundary(cand) ||
      extractCleanText(cand) !== extractCleanText(cur)
    )
      break;
    const c = readStyle(getCS, view, cand);
    if (c && (c.display === "none" || c.visibility === "hidden")) break;
    cur = cand;
  }
  return cur;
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
  let skip = 0;
  let bad = false;
  let last = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  for (
    let m = INLINE_TOKEN_RE.exec(translated);
    m;
    m = INLINE_TOKEN_RE.exec(translated)
  ) {
    const top = stack[stack.length - 1];
    if (!skip && m.index > last)
      top.el.appendChild(doc.createTextNode(translated.slice(last, m.index)));
    last = m.index + m[0].length;
    if (m[3]) {
      if (stack.length <= 1 || top.kind !== m[3] || top.id !== Number(m[4])) {
        bad = true;
        break;
      }
      stack.pop();
      if (m[3] === "c") skip -= 1;
      continue;
    }
    const kind = m[1] || "v";
    const id = Number(m[2] ?? m[5]);
    const slot = slots[id];
    if (skip || !slot?.emitted || slot.kind !== kind || used.has(id)) {
      bad = true;
      break;
    }
    used.add(id);
    const el = cloneInlineNode(slot.node, kind !== "i");
    top.el.appendChild(el);
    if (kind === "i") stack.push({ el, kind, id });
    else if (kind === "c") {
      stack.push({ el: null, kind, id });
      skip += 1;
    }
  }
  if (!bad && !skip && last < translated.length)
    root.appendChild(doc.createTextNode(translated.slice(last)));
  if (
    !bad &&
    !skip &&
    used.size &&
    slots.every((s, i) => !s?.emitted || s.kind === "i" || used.has(i))
  ) {
    for (const c of Array.from(root.childNodes ?? [])) span.appendChild(c);
  } else span.textContent = stripInlineTags(translated);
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
  const boundary = findLeadingBlockBoundary(element);
  const renderHost =
    !boundary && !slots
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
  if (!doc?.createElement) return null;
  const span = doc.createElement("span");
  span.className = TRANS_NODE_CLASS;
  span.setAttribute("translate", "no");
  populateTransSpan(doc, span, translated, slots);

  if (boundary && typeof element.insertBefore === "function") {
    renderHostByElement.delete(element);
    clearOrigMarks(element);
    for (const child of Array.from(element.childNodes ?? [])) {
      if (child === boundary) break;
      if (child?.nodeType === 1 && !isTransNode(child)) {
        child.setAttribute?.("data-pi-trans-orig", "1");
      }
    }
    element.insertBefore(span, boundary);
    markDone();
    element.removeAttribute?.("data-pi-trans-has-node");
    boundaryByHost.set(element, boundary);
    addReplaceHost(doc, element);
    return span;
  }
  boundaryByHost.delete(element);
  clearOrigMarks(element);
  renderHost.appendChild(span);
  markDone();
  renderHost.setAttribute("data-pi-trans-has-node", "1");
  renderHostByElement.set(element, renderHost);
  addReplaceHost(doc, renderHost);
  return span;
}

export function clearErrorBanner(doc) {
  if (!doc) return;
  const list = doc.querySelectorAll?.(`.${ERROR_BANNER_CLASS}`);
  if (list) for (const b of Array.from(list)) removeNode(b);
  else removeNode(doc.querySelector?.(`.${ERROR_BANNER_CLASS}`));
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

  const st =
    !isStr && payload?.fatal === true
      ? copy.errorBannerTitleFatal
      : copy.errorBannerTitleTransient;
  const banner = mk("div", ERROR_BANNER_CLASS);
  banner.setAttribute("translate", "no");
  banner.setAttribute("role", "alert");
  banner.appendChild(mk("p", "pi-trans-error-title", st));
  banner.appendChild(mk("p", "pi-trans-error-message", message));
  if (code) banner.appendChild(mk("span", "pi-trans-error-code", code));

  const actionsEl = mk("div", "pi-trans-error-actions");
  const addBtn = (lbl, fn) => {
    const b = mk("button", "", lbl);
    b.setAttribute("type", "button");
    b.addEventListener("click", fn);
    actionsEl.appendChild(b);
  };
  addBtn(copy.errorBannerOpenSettings, () => {
    try {
      actions.onOpenOptions?.()?.catch?.(() => {});
    } catch {}
  });
  addBtn(copy.errorBannerClose, () => {
    clearErrorBanner(doc);
    try {
      actions.onDismiss?.();
    } catch {}
  });
  banner.appendChild(actionsEl);
  (doc.body || doc.documentElement)?.appendChild(banner);
  return banner;
}
