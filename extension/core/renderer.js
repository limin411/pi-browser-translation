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
import {
  appendErrActs,
  makeEl,
  removeByClass,
  SELECTION_POPOVER_STYLES,
} from "./selection-popover.js";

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

const shadowDocs = new WeakMap();
const replaceDocs = new WeakMap();
const hostByEl = new WeakMap();
const stashByHost = new WeakMap();
const stashedSet = new WeakSet();
const boundByHost = new WeakMap();

export const isCjkTargetLang = (targetLang) =>
  /^(?:zh-|ja|ko)/.test(matchTargetLangLocale(targetLang) || "");

const isActive = (doc) =>
  Boolean(
    doc?.documentElement &&
      !doc.documentElement.classList?.contains?.(HIDDEN_CLASS),
  );

function stashText(host) {
  if (!host?.childNodes || typeof host.childNodes.length !== "number") return;
  const bound = boundByHost.get(host);
  let list = stashByHost.get(host);
  for (const n of Array.from(host.childNodes)) {
    if (bound && n === bound) break;
    const val = n?.nodeType === 3 ? n.nodeValue : "";
    if (typeof val !== "string" || !val) continue;
    if (!list) {
      list = [];
      stashByHost.set(host, list);
    }
    const ex = list.find((it) => it.node === n);
    if (ex) ex.text = val;
    else list.push({ node: n, text: val });
    stashedSet.add(n);
    n.nodeValue = "";
  }
}

export function restoreHostDirectText(element) {
  if (!element) return false;
  const host = hostByEl.get(element) ?? element;
  const list = stashByHost.get(host);
  if (!list?.length) return false;
  stashByHost.delete(host);
  for (const { node, text } of list) {
    stashedSet.delete(node);
    if (node.parentNode === host && node.nodeValue === "")
      node.nodeValue = text;
  }
  return true;
}

const applyStash = (h, on) => (on ? stashText(h) : restoreHostDirectText(h));

export const syncHostReplaceText = (doc, el) =>
  el && applyStash(hostByEl.get(el) ?? el, isActive(doc));

export const isStashedTextMutation = (n) =>
  Boolean(n && stashedSet.has(n) && n.nodeValue === "");

const addHost = (doc, host) => {
  let hosts = replaceDocs.get(doc);
  if (!hosts) {
    hosts = new Set();
    replaceDocs.set(doc, hosts);
  }
  hosts.add(host);
  if (isActive(doc)) stashText(host);
};

const findStyle = (root, id) =>
  root.getElementById?.(id) ?? root.querySelector?.(`#${id}`) ?? null;

function shadowCss(doc) {
  const root = doc?.documentElement;
  if (root?.classList?.contains?.(HIDDEN_CLASS)) return SHADOW_HIDDEN_STYLES;
  return root?.getAttribute?.("data-pi-target-script") === "cjk"
    ? `${ACTIVE_HIDE_ORIG_STYLES}${CJK_NODE_STYLES}`
    : ACTIVE_HIDE_ORIG_STYLES;
}

export function syncShadowStyles(doc) {
  if (!doc) return;
  const set = shadowDocs.get(doc);
  if (!set?.size) return;
  const css = shadowCss(doc);
  for (const sr of Array.from(set)) {
    if (sr.host?.isConnected === false) {
      set.delete(sr);
      continue;
    }
    let st = findStyle(sr, SHADOW_STATE_STYLE_ID);
    if (!st && typeof doc.createElement === "function") {
      st = doc.createElement("style");
      st.setAttribute("id", SHADOW_STATE_STYLE_ID);
      sr.appendChild?.(st);
    }
    if (st) st.textContent = css;
  }
}

export function syncDisplayState(doc) {
  if (!doc) return;
  syncShadowStyles(doc);
  const hosts = replaceDocs.get(doc);
  if (!hosts?.size) return;
  const on = isActive(doc);
  for (const h of Array.from(hosts)) {
    if (h.isConnected === false) {
      hosts.delete(h);
      restoreHostDirectText(h);
      continue;
    }
    applyStash(h, on);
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
  let set = shadowDocs.get(doc);
  if (!set) {
    set = new Set();
    shadowDocs.set(doc, set);
  }
  set.add(shadowRoot);
  if (
    !findStyle(shadowRoot, STYLE_ELEMENT_ID) &&
    typeof doc.createElement === "function"
  ) {
    const style = doc.createElement("style");
    style.setAttribute("id", STYLE_ELEMENT_ID);
    style.textContent = BASE_NODE_STYLES;
    shadowRoot.appendChild?.(style);
  }
  syncShadowStyles(doc);
}

const stripNodes = (el) => {
  for (const c of Array.from(el?.children ?? []))
    if (isTransNode(c)) removeNode(c);
};
const clearAttrs = (el) => {
  stripNodes(el);
  el.removeAttribute?.("data-pi-trans-has-node");
  el.style?.removeProperty?.("--pi-orig-lh");
};
const clearOrig = (el) => {
  for (const c of Array.from(el?.children ?? []))
    c?.removeAttribute?.("data-pi-trans-orig");
};

export function clearElementTranslation(element) {
  if (!element) return;
  restoreHostDirectText(element);
  const host = hostByEl.get(element) ?? element;
  replaceDocs.get(element.ownerDocument)?.delete(host);
  hostByEl.delete(element);
  boundByHost.delete(element);
  clearOrig(element);
  clearAttrs(host);
  if (host !== element) clearAttrs(element);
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

function findWrap(el, getCS, view) {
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

const stripTags = (s) => String(s).replace(INLINE_TAG_RE, "");

function cloneInl(n, deep) {
  const c = n.cloneNode(deep);
  c.removeAttribute?.("id");
  if (deep && typeof c.querySelectorAll === "function")
    for (const el of c.querySelectorAll("[id]")) el.removeAttribute?.("id");
  return c;
}

function fillSpan(doc, span, tr, slots) {
  if (!slots?.length || typeof doc.createTextNode !== "function") {
    span.textContent = stripTags(tr);
    return;
  }
  const root = doc.createElement("span");
  const st = [{ el: root, kind: "", id: -1 }];
  const used = new Set();
  let skip = 0;
  let bad = false;
  let last = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  for (let m = INLINE_TOKEN_RE.exec(tr); m; m = INLINE_TOKEN_RE.exec(tr)) {
    const top = st[st.length - 1];
    if (!skip && m.index > last)
      top.el.appendChild(doc.createTextNode(tr.slice(last, m.index)));
    last = m.index + m[0].length;
    if (m[3]) {
      if (st.length <= 1 || top.kind !== m[3] || top.id !== Number(m[4])) {
        bad = true;
        break;
      }
      st.pop();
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
    const el = cloneInl(slot.node, kind !== "i");
    top.el.appendChild(el);
    if (kind === "i") st.push({ el, kind, id });
    else if (kind === "c") {
      st.push({ el: null, kind, id });
      skip += 1;
    }
  }
  if (!bad && !skip && last < tr.length)
    root.appendChild(doc.createTextNode(tr.slice(last)));
  if (
    !bad &&
    !skip &&
    used.size &&
    slots.every((s, i) => !s?.emitted || s.kind === "i" || used.has(i))
  ) {
    for (const c of Array.from(root.childNodes ?? [])) span.appendChild(c);
  } else span.textContent = stripTags(tr);
}

export function renderTranslation(
  element,
  originalText,
  translatedText,
  options = {},
) {
  if (!element) return null;
  const orig = String(originalText ?? "").trim();
  const tr = String(translatedText ?? "").trim();
  const slots = options?.slots?.length ? options.slots : null;
  const plain = stripTags(tr).trim();
  const markDone = () => {
    element.setAttribute("data-pi-trans-state", "done");
    element.setAttribute("data-pi-trans-src", computeTextSignature(orig));
  };
  if (!plain || plain === orig) {
    markDone();
    return null;
  }

  const doc = element.ownerDocument;
  const view = doc?.defaultView;
  const getCS =
    options.getComputedStyle ??
    view?.getComputedStyle ??
    globalThis.getComputedStyle;
  const prevHost = hostByEl.get(element);
  restoreHostDirectText(element);
  if (prevHost && prevHost !== element) stripNodes(prevHost);
  stripNodes(element);

  const elSt = readStyle(getCS, view, element);
  const bound = findLeadingBlockBoundary(element);
  const host = !bound && !slots ? findWrap(element, getCS, view) : element;

  if (prevHost && prevHost !== host) {
    clearAttrs(prevHost);
    replaceDocs.get(doc)?.delete(prevHost);
  }
  const hs = host !== element ? (readStyle(getCS, view, host) ?? elSt) : elSt;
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
  if (guardedLh) host.style?.setProperty?.("--pi-orig-lh", guardedLh);
  else host.style?.removeProperty?.("--pi-orig-lh");
  if (!doc?.createElement) return null;
  const span = doc.createElement("span");
  span.className = TRANS_NODE_CLASS;
  span.setAttribute("translate", "no");
  fillSpan(doc, span, tr, slots);

  if (bound && typeof element.insertBefore === "function") {
    hostByEl.delete(element);
    clearOrig(element);
    for (const c of Array.from(element.childNodes ?? [])) {
      if (c === bound) break;
      if (c?.nodeType === 1 && !isTransNode(c))
        c.setAttribute?.("data-pi-trans-orig", "1");
    }
    element.insertBefore(span, bound);
    markDone();
    element.removeAttribute?.("data-pi-trans-has-node");
    boundByHost.set(element, bound);
    addHost(doc, element);
    return span;
  }
  boundByHost.delete(element);
  clearOrig(element);
  host.appendChild(span);
  markDone();
  host.setAttribute("data-pi-trans-has-node", "1");
  hostByEl.set(element, host);
  addHost(doc, host);
  return span;
}

export const clearErrorBanner = (doc) =>
  doc && removeByClass(doc, ERROR_BANNER_CLASS);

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
  const msg = isStr
    ? payload
    : String(payload?.error ?? payload?.message ?? copy.errorDefaultMessage);
  const banner = makeEl(doc, "div", ERROR_BANNER_CLASS);
  banner.setAttribute("translate", "no");
  banner.setAttribute("role", "alert");
  banner.appendChild(
    makeEl(
      doc,
      "p",
      "pi-trans-error-title",
      !isStr && payload?.fatal === true
        ? copy.errorBannerTitleFatal
        : copy.errorBannerTitleTransient,
    ),
  );
  banner.appendChild(makeEl(doc, "p", "pi-trans-error-message", msg));
  if (code)
    banner.appendChild(makeEl(doc, "span", "pi-trans-error-code", code));
  appendErrActs(
    doc,
    banner,
    copy,
    actions,
    () => {
      clearErrorBanner(doc);
      try {
        actions.onDismiss?.();
      } catch {}
    },
    "pi-trans-error-actions",
    true,
  );
  (doc.body || doc.documentElement)?.appendChild(banner);
  return banner;
}
