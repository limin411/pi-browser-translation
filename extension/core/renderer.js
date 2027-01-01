import {
  extractBlockText,
  extractCleanText,
  findLeadingBlockBoundary,
  TRANSLATE_SELECTOR,
} from "./dom-extractor.js";
import { computeTextSignature } from "./hash-utils.js";
import {
  DEFAULT_UI_LOCALE,
  getContentMessages,
  matchTargetLangLocale,
} from "./i18n-runtime.js";
import {
  appendErrActs,
  makeEl,
  removeByClass,
  removeEl,
} from "./selection-overlay-utils.js";
import { getSelectionPopoverStyles } from "./selection-popover-styles.js";

export const STYLE_ELEMENT_ID = "pi-pure-trans-style";
const SHADOW_STATE_STYLE_ID = "pi-pure-trans-shadow-state";
export const TRANS_NODE_CLASS = "pi-trans-node";
export const ERROR_BANNER_CLASS = "pi-trans-error-banner";
export const HIDDEN_CLASS = "pi-trans-hidden";
const SINGLE_WRAPPER_RE = /^(?:A|STRONG|B|EM|I|U|S|MARK|SMALL|SPAN|DIV)$/;

const STATE_ATTR = "data-pi-trans-state";
const SRC_ATTR = "data-pi-trans-src";
const HAS_NODE_ATTR = "data-pi-trans-has-node";
const ORIG_ATTR = "data-pi-trans-orig";
const BASE_NODE_STYLES = `.pi-trans-node{display:inline;font-size:inherit;line-height:var(--pi-orig-lh,inherit);font-weight:inherit;font-style:inherit;text-decoration:inherit;color:inherit;overflow-wrap:break-word;animation:pi-n-in .16s ease-out}@keyframes pi-n-in{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:reduce){.pi-trans-node{animation:none}}`;
const CJK_NODE_STYLES = ".pi-trans-node{letter-spacing:normal}";
const ACTIVE_HIDE_ORIG_STYLES = `[${HAS_NODE_ATTR}="1"]>:not(.pi-trans-node),[${ORIG_ATTR}="1"]{display:none!important}`;
const SHADOW_HIDDEN_STYLES = ".pi-trans-node{display:none!important}";
const BASE_STYLES = `${BASE_NODE_STYLES}html[data-pi-target-script="cjk"] ${CJK_NODE_STYLES}html:not(.pi-trans-hidden) [${HAS_NODE_ATTR}="1"]>:not(.pi-trans-node),html:not(.pi-trans-hidden) [${ORIG_ATTR}="1"]{display:none!important}.pi-trans-hidden .pi-trans-node{display:none!important}.pi-trans-error-banner{top:16px;right:16px;max-width:360px;padding:12px 14px;border-radius:10px;border:1px solid #b91c1c59;background:#fef2f2;color:#7f1d1d;box-shadow:0 12px 28px -8px #0f172a38;.pi-trans-error-title{margin:0 0 4px;font-size:13px;font-weight:700}.pi-trans-error-message{margin:0 0 8px;word-break:break-word}.pi-trans-error-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;font:11px monospace}.pi-trans-error-actions{display:flex;gap:8px}button{padding:4px 10px;border-radius:6px;border:1px solid #b91c1c59;background:#fff;color:#7f1d1d;font:inherit;cursor:pointer;transition:.16s;&:hover{background:#fee2e2}&:active{transform:scale(.96)}}}`;
const buildStyles = () => `${BASE_STYLES}${getSelectionPopoverStyles()}`;

const toArr = (v) => Array.from(v ?? []);
const findStyle = (root, id) =>
  root.getElementById?.(id) ?? root.querySelector?.(`#${id}`) ?? null;
function upsertStyle(doc, root, id, css, overwrite = true) {
  let st = findStyle(root, id);
  if (!st && typeof doc.createElement === "function") {
    st = doc.createElement("style");
    st.setAttribute("id", id);
    st.textContent = css;
    (root.head || root.documentElement || root).appendChild?.(st);
  } else if (st && overwrite) st.textContent = css;
  return st;
}

export function injectStyles(doc, overwrite = false) {
  return doc
    ? upsertStyle(doc, doc, STYLE_ELEMENT_ID, buildStyles(), overwrite)
    : null;
}

const shadowDocs = new WeakMap();
const replaceDocs = new WeakMap();
const hostByEl = new WeakMap();
const stashByHost = new WeakMap();
const stashedSet = new WeakSet();
const boundByHost = new WeakMap();

const isCjkTargetLang = (targetLang) =>
  /^(?:zh-|ja|ko)/.test(matchTargetLangLocale(targetLang) || "");

const isActive = (doc) =>
  Boolean(
    doc?.documentElement &&
      !doc.documentElement.classList?.contains?.(HIDDEN_CLASS),
  );

function stashText(host) {
  if (!host?.childNodes || typeof host.childNodes.length !== "number") return;
  let bound = boundByHost.get(host);
  if (bound && bound.parentNode !== host) {
    boundByHost.delete(host);
    bound = findLeadingBlockBoundary(host);
    if (bound) boundByHost.set(host, bound);
    else return;
  }
  let list = stashByHost.get(host);
  for (const n of toArr(host.childNodes)) {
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

function shadowCss(doc) {
  const root = doc?.documentElement;
  if (root?.classList?.contains?.(HIDDEN_CLASS)) return SHADOW_HIDDEN_STYLES;
  return root?.getAttribute?.("data-pi-target-script") === "cjk"
    ? `${ACTIVE_HIDE_ORIG_STYLES}${CJK_NODE_STYLES}`
    : ACTIVE_HIDE_ORIG_STYLES;
}

function syncShadowStyles(doc) {
  if (!doc) return;
  const set = shadowDocs.get(doc);
  if (!set?.size) return;
  const css = shadowCss(doc);
  for (const sr of toArr(set)) {
    if (sr.host?.isConnected === false) {
      set.delete(sr);
      continue;
    }
    upsertStyle(doc, sr, SHADOW_STATE_STYLE_ID, css);
  }
}

export function syncDisplayState(doc) {
  if (!doc) return;
  syncShadowStyles(doc);
  const hosts = replaceDocs.get(doc);
  if (!hosts?.size) return;
  const on = isActive(doc);
  for (const h of toArr(hosts)) {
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

export function pruneDisconnectedHosts(doc) {
  if (!doc) return;
  const srSet = shadowDocs.get(doc);
  if (srSet?.size) {
    for (const sr of toArr(srSet)) {
      if (sr.host?.isConnected === false) srSet.delete(sr);
    }
  }
  const hosts = replaceDocs.get(doc);
  if (hosts?.size) {
    for (const h of toArr(hosts)) {
      if (h.isConnected === false) {
        hosts.delete(h);
        restoreHostDirectText(h);
      }
    }
  }
}

export function registerShadowRoot(doc, shadowRoot) {
  if (!doc || !shadowRoot) return;
  let set = shadowDocs.get(doc);
  if (!set) {
    set = new Set();
    shadowDocs.set(doc, set);
  }
  set.add(shadowRoot);
  upsertStyle(doc, shadowRoot, STYLE_ELEMENT_ID, BASE_NODE_STYLES, false);
  // Update only the newly registered shadow root to avoid O(N^2) style invalidations.
  upsertStyle(doc, shadowRoot, SHADOW_STATE_STYLE_ID, shadowCss(doc));
}

const stripNodes = (el) => {
  for (const c of toArr(el?.children)) if (isTransNode(c)) removeEl(c);
};
const clearAttrs = (el) => {
  stripNodes(el);
  el.removeAttribute?.(HAS_NODE_ATTR);
  el.style?.removeProperty?.("--pi-orig-lh");
};
const clearOrig = (el) => {
  for (const c of toArr(el?.children)) c?.removeAttribute?.(ORIG_ATTR);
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
  element.removeAttribute?.(STATE_ATTR);
  element.removeAttribute?.(SRC_ATTR);
}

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

function findWrap(el, getCS, view, elSt) {
  let cur = el;
  let curStyle = elSt;
  let curText = null;
  for (let d = 0; d < 4; d += 1) {
    if (
      !cur?.childNodes?.length ||
      toArr(cur.childNodes).some(
        (n) => n?.nodeType === 3 && String(n.nodeValue ?? "").trim(),
      )
    )
      break;
    const kids = toArr(cur.children).filter((c) => !isTransNode(c));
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
      findLeadingBlockBoundary(cand)
    )
      break;
    if (curText === null) curText = extractCleanText(cur);
    const candText = extractCleanText(cand);
    if (candText !== curText) break;
    const c = readStyle(getCS, view, cand);
    if (c && (c.display === "none" || c.visibility === "hidden")) break;
    cur = cand;
    curStyle = c ?? curStyle;
    curText = candText;
  }
  return [cur, curStyle];
}

const INLINE_TAG_RE = /<\/?[icv]\d+\s*\/?>/g;
const HAS_INLINE_TOKEN_RE = /<\/?[icv]\d+\s*\/?>/;
const INLINE_TOKEN_RE = /<(i|c)(\d+)>|<\/(i|c)(\d+)>|<v(\d+)\s*\/?>/g;
const UNSAFE_CLONE_ATTR_RE =
  /^(?:on|autofocus$|autoplay$|accesskey$|name$|form$)/i;
let svgIdSeq = 0;

const stripTags = (s) => String(s).replace(INLINE_TAG_RE, "");

function stripUnsafeAttrs(el) {
  const attrs = el?.attributes;
  if (!attrs) return;
  const list = Array.from(attrs);
  for (const attr of list) {
    const attrName = attr?.name;
    if (attrName && UNSAFE_CLONE_ATTR_RE.test(attrName)) {
      el.removeAttribute?.(attrName);
    }
  }
}

function remapSvgIds(svgEl) {
  if (typeof svgEl?.querySelectorAll !== "function") return;
  const prefix = `pi-svg-${++svgIdSeq}-`;
  const idMap = new Map();
  const idEls = Array.from(svgEl.querySelectorAll("[id]"));
  if (svgEl.getAttribute?.("id")) idEls.unshift(svgEl);
  for (const el of idEls) {
    const oldId = el.getAttribute?.("id");
    if (!oldId) continue;
    const nextId = `${prefix}${oldId}`;
    idMap.set(oldId, nextId);
    el.setAttribute?.("id", nextId);
  }
  if (!idMap.size) return;
  const all = [svgEl, ...Array.from(svgEl.querySelectorAll("*"))];
  for (const el of all) {
    if (!el?.attributes) continue;
    for (const attr of Array.from(el.attributes)) {
      const name = attr?.name;
      const val = attr?.value;
      if (!name || typeof val !== "string") continue;
      let next = val;
      if ((name === "href" || name === "xlink:href") && val.startsWith("#")) {
        const mapped = idMap.get(val.slice(1));
        if (mapped) next = `#${mapped}`;
      } else if (val.includes("url(#")) {
        next = val.replace(/url\(#([^)\s]+)\)/g, (full, ref) =>
          idMap.has(ref) ? `url(#${idMap.get(ref)})` : full,
        );
      }
      if (next !== val) el.setAttribute?.(name, next);
    }
  }
}

function cloneInl(n, deep) {
  const c = n.cloneNode(deep);
  const tag = String(c.tagName || "").toUpperCase();
  const isSvg = tag === "SVG";
  stripUnsafeAttrs(c);
  if (!isSvg) c.removeAttribute?.("id");
  if (deep && typeof c.querySelectorAll === "function") {
    const nestedSvgs = isSvg ? [c] : Array.from(c.querySelectorAll("svg"));
    for (const svg of nestedSvgs) remapSvgIds(svg);
    for (const el of c.querySelectorAll("*")) {
      stripUnsafeAttrs(el);
      if (el.getAttribute?.("id") && !el.closest?.("svg")) {
        el.removeAttribute?.("id");
      }
    }
    if (!isSvg) {
      for (const el of c.querySelectorAll("[id]")) {
        if (!el.closest?.("svg")) el.removeAttribute?.("id");
      }
    }
  }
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
    const el =
      typeof slot.text === "string"
        ? typeof doc.createTextNode === "function"
          ? doc.createTextNode(slot.text)
          : doc.createElement("span")
        : cloneInl(slot.node, kind !== "i");
    if (
      typeof slot.text === "string" &&
      typeof doc.createTextNode !== "function"
    ) {
      el.textContent = slot.text;
    }
    top.el.appendChild(el);
    if (kind === "i") st.push({ el, kind, id });
    else if (kind === "c") {
      st.push({ el: null, kind, id });
      skip += 1;
    }
  }
  if (!bad && !skip && st.length === 1 && last < tr.length)
    root.appendChild(doc.createTextNode(tr.slice(last)));
  if (
    !bad &&
    !skip &&
    st.length === 1 &&
    used.size &&
    slots.every((s, i) => !s?.emitted || s.kind === "i" || used.has(i))
  ) {
    for (const c of toArr(root.childNodes)) span.appendChild(c);
  } else span.textContent = stripTags(tr);
}

function prepareRenderPlan(
  element,
  originalText,
  translatedText,
  options = {},
) {
  if (!element || element.isConnected === false) return null;
  const orig = String(originalText ?? "").trim();
  const tr = String(translatedText ?? "").trim();
  const slots = options?.slots?.length ? options.slots : null;
  const effectiveSlots = slots && HAS_INLINE_TOKEN_RE.test(tr) ? slots : null;
  const plain = stripTags(tr).trim();
  const origSig = computeTextSignature(orig);
  if (
    options?.verifyLiveText === true &&
    element.getAttribute?.(STATE_ATTR) === "pending" &&
    computeTextSignature(extractBlockText(element)) !== origSig
  ) {
    return { element, kind: "stale" };
  }
  if (!plain || plain === orig) {
    return { element, origSig, kind: "noop" };
  }

  const doc = element.ownerDocument;
  const view = doc?.defaultView;
  const getCS =
    options.getComputedStyle ??
    view?.getComputedStyle ??
    globalThis.getComputedStyle;
  const elSt = readStyle(getCS, view, element);
  const prevHost = hostByEl.get(element);
  const bound = findLeadingBlockBoundary(element);
  const [host, hs] =
    !bound && !effectiveSlots
      ? findWrap(element, getCS, view, elSt)
      : [element, elSt];
  return {
    element,
    doc,
    tr,
    effectiveSlots,
    origSig,
    prevHost,
    bound,
    host,
    hs,
    kind: "write",
  };
}

function applyRenderPlan(plan) {
  if (!plan) return null;
  const { element, origSig } = plan;
  if (plan.kind === "stale") {
    element.removeAttribute?.(STATE_ATTR);
    return null;
  }
  const markDone = () => {
    element.setAttribute(STATE_ATTR, "done");
    element.setAttribute(SRC_ATTR, origSig);
  };
  if (plan.kind === "noop") {
    markDone();
    return null;
  }
  const { doc, tr, effectiveSlots, prevHost, bound, host, hs } = plan;
  if (prevHost || stashByHost.has(element)) {
    restoreHostDirectText(element);
    if (prevHost && prevHost !== element) stripNodes(prevHost);
    stripNodes(element);
  }
  if (prevHost && prevHost !== host) {
    clearAttrs(prevHost);
    replaceDocs.get(doc)?.delete(prevHost);
  }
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
  fillSpan(doc, span, tr, effectiveSlots);

  if (bound && typeof element.insertBefore === "function") {
    hostByEl.delete(element);
    clearOrig(element);
    for (const c of toArr(element.childNodes)) {
      if (c === bound) break;
      if (c?.nodeType === 1 && !isTransNode(c))
        c.setAttribute?.(ORIG_ATTR, "1");
    }
    element.insertBefore(span, bound);
    markDone();
    element.removeAttribute?.(HAS_NODE_ATTR);
    boundByHost.set(element, bound);
    addHost(doc, element);
    return span;
  }
  boundByHost.delete(element);
  clearOrig(element);
  host.appendChild(span);
  markDone();
  host.setAttribute(HAS_NODE_ATTR, "1");
  hostByEl.set(element, host);
  addHost(doc, host);
  return span;
}

export function renderTranslation(
  element,
  originalText,
  translatedText,
  options = {},
) {
  return applyRenderPlan(
    prepareRenderPlan(element, originalText, translatedText, options),
  );
}

/**
 * Reads computed styles for every entry before applying DOM writes so bursts of
 * cached/dictionary translations avoid interleaved forced layouts.
 */
export function renderTranslationBatch(entries, options = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const plans = entries.map((entry) =>
    prepareRenderPlan(
      entry?.element,
      entry?.originalText,
      entry?.translatedText,
      entry?.options ?? options,
    ),
  );
  return plans.map((plan) => applyRenderPlan(plan));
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
