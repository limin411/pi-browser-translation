import {
  containsProtectedElement,
  extractBlockText,
  extractCleanText,
  findLeadingBlockBoundary,
  INLINE_HIDDEN_SEL,
  isInlineSkipTag,
  isProtectedElement,
  isVoidVisualTag,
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
const CONTENTS_ATTR = "data-pi-trans-contents";
const FLEX_GRID_DISPLAY_RE = /^(?:inline-)?(?:flex|grid)$/;
const BASE_NODE_STYLES = `.pi-trans-node{display:inline;font-size:inherit;line-height:var(--pi-orig-lh,inherit);font-weight:inherit;font-style:inherit;text-decoration:inherit;color:inherit;overflow-wrap:break-word;animation:pi-n-in .16s ease-out}@keyframes pi-n-in{from{opacity:0}to{opacity:1}}@media(prefers-reduced-motion:reduce){.pi-trans-node{animation:none}}`;
const CJK_NODE_STYLES = ".pi-trans-node{letter-spacing:normal}";
const ACTIVE_HIDE_ORIG_STYLES = `[${ORIG_ATTR}="1"]{display:none!important}`;
const CONTENTS_STYLES = `.pi-trans-node[${CONTENTS_ATTR}="1"]{display:contents}`;
const SHADOW_HIDDEN_STYLES = ".pi-trans-node{display:none!important}";
const BASE_STYLES = `${BASE_NODE_STYLES}html[data-pi-target-script="cjk"] ${CJK_NODE_STYLES}html:not(.pi-trans-hidden) [${ORIG_ATTR}="1"]{display:none!important}html:not(.pi-trans-hidden) ${CONTENTS_STYLES}.pi-trans-hidden .pi-trans-node{display:none!important}.pi-trans-error-banner{top:16px;right:16px;max-width:360px;padding:12px 14px;border-radius:10px;border:1px solid #b91c1c59;background:#fef2f2;color:#7f1d1d;box-shadow:0 12px 28px -8px #0f172a38;.pi-trans-error-title{margin:0 0 4px;font-size:13px;font-weight:700}.pi-trans-error-message{margin:0 0 8px;word-break:break-word}.pi-trans-error-code{display:inline-block;margin-bottom:8px;padding:1px 6px;border-radius:4px;background:#b91c1c1f;font:11px monospace}.pi-trans-error-actions{display:flex;gap:8px}button{padding:4px 10px;border-radius:6px;border:1px solid #b91c1c59;background:#fff;color:#7f1d1d;font:inherit;cursor:pointer;transition:.16s;&:hover{background:#fee2e2}&:active{transform:scale(.96)}}}`;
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
const stashParentsByHost = new WeakMap();
const stashedSet = new WeakSet();
const boundByHost = new WeakMap();

const isCjkTargetLang = (targetLang) =>
  /^(?:zh-|ja|ko)/.test(matchTargetLangLocale(targetLang) || "");

const isActive = (doc) =>
  Boolean(
    doc?.documentElement &&
      !doc.documentElement.classList?.contains?.(HIDDEN_CLASS),
  );

function stashTextInParent(host, root, bound = undefined) {
  if (!root?.childNodes || typeof root.childNodes.length !== "number")
    return null;
  let activeStop =
    root === host
      ? bound !== undefined
        ? bound
        : boundByHost.get(host)
      : null;
  if (root === host && activeStop && activeStop.parentNode !== host) {
    boundByHost.delete(host);
    activeStop = findLeadingBlockBoundary(host);
    if (activeStop) boundByHost.set(host, activeStop);
    else return null;
  }
  let list = stashByHost.get(host);
  let firstNode = null;
  for (const n of toArr(root.childNodes)) {
    if (activeStop && n === activeStop) break;
    const val = n?.nodeType === 3 ? n.nodeValue : "";
    if (typeof val !== "string" || !val) continue;
    if (!firstNode && val.trim()) firstNode = n;
    if (!list) {
      list = [];
      stashByHost.set(host, list);
    }
    const ex = list.find((it) => it.node === n);
    if (ex) ex.text = val;
    else list.push({ node: n, text: val, parent: root });
    stashedSet.add(n);
    n.nodeValue = "";
  }
  return firstNode;
}

function stashText(host) {
  const parents = stashParentsByHost.get(host);
  if (parents?.size) {
    for (const p of parents) stashTextInParent(host, p);
  } else {
    stashTextInParent(host, host);
  }
}

export function restoreHostDirectText(element) {
  if (!element) return false;
  const host = hostByEl.get(element) ?? element;
  const list = stashByHost.get(host);
  if (!list?.length) return false;
  stashByHost.delete(host);
  for (const { node, text, parent } of list) {
    stashedSet.delete(node);
    if (node.parentNode === (parent ?? host) && node.nodeValue === "")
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
    ? `${ACTIVE_HIDE_ORIG_STYLES}${CONTENTS_STYLES}${CJK_NODE_STYLES}`
    : `${ACTIVE_HIDE_ORIG_STYLES}${CONTENTS_STYLES}`;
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
  const parents = stashParentsByHost.get(el);
  const targets = parents?.size ? parents : [el];
  for (const p of targets) {
    for (const c of toArr(p?.children)) if (isTransNode(c)) removeEl(c);
  }
};
const clearAttrs = (el) => {
  stripNodes(el);
  el.removeAttribute?.(HAS_NODE_ATTR);
  el.style?.removeProperty?.("--pi-orig-lh");
};
const clearOrig = (el) => {
  const parents = stashParentsByHost.get(el);
  const targets = parents?.size ? new Set([el, ...parents]) : [el];
  for (const p of targets) {
    for (const c of toArr(p?.children)) c?.removeAttribute?.(ORIG_ATTR);
  }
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
  if (host !== element) {
    clearOrig(host);
    clearAttrs(element);
  }
  stashParentsByHost.delete(host);
  stashParentsByHost.delete(element);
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

const isSkippedChild = (c) =>
  !c ||
  isInlineSkipTag(c.tagName) ||
  c.hidden ||
  c.hasAttribute?.("hidden") ||
  c.getAttribute?.("aria-hidden") === "true" ||
  Boolean(c.matches?.(INLINE_HIDDEN_SEL));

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
    const kids = toArr(cur.children).filter(
      (c) => !isTransNode(c) && !isSkippedChild(c),
    );
    const cand = kids.length === 1 ? kids[0] : null;
    if (
      !cand ||
      !SINGLE_WRAPPER_RE.test(cand.tagName) ||
      isProtectedElement(cand) ||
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

function hasAbsorbedText(node) {
  if (!node) return false;
  if (node.nodeType === 3) return Boolean(String(node.nodeValue ?? "").trim());
  if (node.nodeType !== 1) return false;
  if (
    isTransNode(node) ||
    isSkippedChild(node) ||
    isVoidVisualTag(node.tagName) ||
    containsProtectedElement(node)
  ) {
    return false;
  }
  if (node.childNodes?.length > 0) {
    for (const c of toArr(node.childNodes)) {
      if (hasAbsorbedText(c)) return true;
    }
    return false;
  }
  return Boolean(extractCleanText(node, true));
}

function hasKeptVisualOrCloned(node, clonedNodes) {
  if (!node?.children?.length) return false;
  for (const c of toArr(node.children)) {
    if (!c || isTransNode(c)) continue;
    if (clonedNodes?.has(c)) return true;
    if (isSkippedChild(c)) continue;
    if (isVoidVisualTag(c.tagName)) return true;
    if (containsProtectedElement(c)) return true;
    if (hasKeptVisualOrCloned(c, clonedNodes)) return true;
  }
  return false;
}

function buildTransResult(doc, tr, slots) {
  const mkSpan = () => {
    const s = doc.createElement("span");
    s.className = TRANS_NODE_CLASS;
    s.setAttribute("translate", "no");
    return s;
  };
  const expectedKeep = [];
  if (slots?.length) {
    for (const s of slots) {
      if (s?.emitted && s.keep && s.node) expectedKeep.push(s.node);
    }
  }
  const hasInline = Boolean(slots?.length && HAS_INLINE_TOKEN_RE.test(tr));
  if (!hasInline || typeof doc.createTextNode !== "function") {
    const span = mkSpan();
    span.textContent = stripTags(tr);
    return { span, segments: null, clonedNodes: null, expectedKeep };
  }
  const segments = [];
  let root = doc.createElement("span");
  const st = [{ el: root, kind: "", id: -1 }];
  const used = new Set();
  const clonedNodes = new Set();
  const seenKeep = [];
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
    if (slot.keep) {
      if (st.length !== 1 || !slot.node) {
        bad = true;
        break;
      }
      segments.push({ root, keepNode: slot.node });
      seenKeep.push(slot.node);
      root = doc.createElement("span");
      st[0].el = root;
      continue;
    }
    const el =
      typeof slot.text === "string"
        ? doc.createTextNode(slot.text)
        : cloneInl(slot.node, kind !== "i");
    if (typeof slot.text !== "string" && slot.node) clonedNodes.add(slot.node);
    top.el.appendChild(el);
    if (kind === "i") st.push({ el, kind, id });
    else if (kind === "c") {
      st.push({ el: null, kind, id });
      skip += 1;
    }
  }
  if (!bad && !skip && st.length === 1 && last < tr.length)
    root.appendChild(doc.createTextNode(tr.slice(last)));
  const keepOrderOk =
    seenKeep.length === expectedKeep.length &&
    seenKeep.every((node, i) => node === expectedKeep[i]);
  if (
    !bad &&
    !skip &&
    st.length === 1 &&
    used.size &&
    keepOrderOk &&
    slots.every((s, i) => !s?.emitted || s.kind === "i" || used.has(i))
  ) {
    if (expectedKeep.length > 0) {
      segments.push({ root, keepNode: null });
      const out = [];
      for (const seg of segments) {
        if (seg.root.childNodes?.length) {
          const s = mkSpan();
          for (const c of toArr(seg.root.childNodes)) s.appendChild(c);
          out.push({ span: s, keepNode: seg.keepNode });
        } else if (seg.keepNode) {
          out.push({ span: null, keepNode: seg.keepNode });
        }
      }
      return { span: null, segments: out, clonedNodes, expectedKeep };
    }
    const span = mkSpan();
    for (const c of toArr(root.childNodes)) span.appendChild(c);
    return { span, segments: null, clonedNodes, expectedKeep };
  }
  const span = mkSpan();
  span.textContent = stripTags(tr);
  return { span, segments: null, clonedNodes: null, expectedKeep };
}

function markOrigChildren(
  host,
  container,
  stopNode,
  clonedNodes,
  keptSet,
  parents,
) {
  let firstAnchor = null;
  const noteAnchor = (node) => {
    if (!firstAnchor && node) firstAnchor = node;
  };
  const nodes = container?.childNodes?.length
    ? toArr(container.childNodes)
    : toArr(container?.children);
  for (const c of nodes) {
    if (stopNode && c === stopNode) break;
    if (!c) continue;
    if (c.nodeType === 3) {
      if (String(c.nodeValue ?? "").trim()) noteAnchor(c);
      continue;
    }
    if (c.nodeType !== 1 && !(c.nodeType === undefined && c.tagName)) continue;
    if (isTransNode(c) || keptSet.has(c) || containsProtectedElement(c)) {
      continue;
    }
    if (clonedNodes?.has(c)) {
      c.setAttribute?.(ORIG_ATTR, "1");
      noteAnchor(c);
      continue;
    }
    if (isSkippedChild(c)) continue;
    if (isVoidVisualTag(c.tagName)) continue;
    if (!hasAbsorbedText(c) && !hasKeptVisualOrCloned(c, clonedNodes)) {
      continue;
    }
    if (hasKeptVisualOrCloned(c, clonedNodes)) {
      parents.add(c);
      const nested = markOrigChildren(
        host,
        c,
        null,
        clonedNodes,
        keptSet,
        parents,
      );
      if (!firstAnchor && nested) {
        firstAnchor = nested.inChild
          ? nested
          : { node: nested, parent: c, inChild: true };
      }
      continue;
    }
    c.setAttribute?.(ORIG_ATTR, "1");
    noteAnchor(c);
  }
  return firstAnchor;
}

function hasKeptSiblingAfter(container, anchor, stopNode, keptSet) {
  if (!anchor || !container?.childNodes?.length) return false;
  let seen = false;
  for (const c of toArr(container.childNodes)) {
    if (stopNode && c === stopNode) break;
    if (c === anchor) {
      seen = true;
      continue;
    }
    if (!seen || !c) continue;
    if (c.nodeType !== 1 && !(c.nodeType === undefined && c.tagName)) continue;
    if (isTransNode(c) || c.getAttribute?.(ORIG_ATTR) === "1") continue;
    if (
      keptSet.has(c) ||
      isSkippedChild(c) ||
      isVoidVisualTag(c.tagName) ||
      containsProtectedElement(c) ||
      !hasAbsorbedText(c)
    ) {
      return true;
    }
  }
  return false;
}

function insertSpanBefore(parent, span, anchor) {
  if (
    anchor &&
    anchor.parentNode === parent &&
    typeof parent.insertBefore === "function"
  ) {
    parent.insertBefore(span, anchor);
  } else {
    parent.appendChild?.(span);
  }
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
  const hasKeep = Boolean(slots?.some((s) => s?.keep));
  const effectiveSlots =
    slots && (HAS_INLINE_TOKEN_RE.test(tr) || hasKeep) ? slots : null;
  const plain = stripTags(tr).trim();
  const origSig = computeTextSignature(orig);
  if (
    options?.verifyLiveText === true &&
    element.getAttribute?.(STATE_ATTR) === "pending" &&
    computeTextSignature(extractBlockText(element, true)) !== origSig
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
  if (prevHost || stashByHost.has(element) || stashParentsByHost.has(element)) {
    restoreHostDirectText(element);
    clearOrig(element);
    if (prevHost && prevHost !== element) {
      clearOrig(prevHost);
      stripNodes(prevHost);
      stashParentsByHost.delete(prevHost);
    }
    stripNodes(element);
    stashParentsByHost.delete(element);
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
  const { span, segments, clonedNodes, expectedKeep } = buildTransResult(
    doc,
    tr,
    effectiveSlots,
  );
  const keptSet = new Set(expectedKeep);
  const targetHost = bound ? element : host;
  const useContents = Boolean(
    effectiveSlots && FLEX_GRID_DISPLAY_RE.test(readCssProp(hs, "display", "")),
  );
  const parents = new Set([targetHost]);
  const firstAnchor = markOrigChildren(
    targetHost,
    targetHost,
    bound ?? null,
    clonedNodes,
    keptSet,
    parents,
  );
  stashParentsByHost.set(targetHost, parents);
  if (segments?.length && typeof targetHost.insertBefore === "function") {
    let firstSpan = null;
    let lastKeep = null;
    for (const seg of segments) {
      if (seg.span) {
        if (useContents) seg.span.setAttribute(CONTENTS_ATTR, "1");
        if (!firstSpan) firstSpan = seg.span;
        if (seg.keepNode && seg.keepNode.parentNode === targetHost) {
          insertSpanBefore(targetHost, seg.span, seg.keepNode);
        } else if (lastKeep && lastKeep.parentNode === targetHost) {
          insertSpanBefore(targetHost, seg.span, lastKeep.nextSibling ?? bound);
        } else {
          insertSpanBefore(targetHost, seg.span, bound);
        }
      }
      if (seg.keepNode) lastKeep = seg.keepNode;
    }
    if (bound) {
      hostByEl.delete(element);
      markDone();
      element.removeAttribute?.(HAS_NODE_ATTR);
      boundByHost.set(element, bound);
      addHost(doc, element);
    } else {
      boundByHost.delete(element);
      markDone();
      host.setAttribute(HAS_NODE_ATTR, "1");
      hostByEl.set(element, host);
      addHost(doc, host);
    }
    return firstSpan;
  }
  const singleSpan = span ?? segments?.find((seg) => seg.span)?.span ?? null;
  if (!singleSpan) return null;
  if (useContents) singleSpan.setAttribute(CONTENTS_ATTR, "1");
  if (bound && typeof element.insertBefore === "function") {
    hostByEl.delete(element);
    if (firstAnchor?.inChild) {
      const insertAt = hasKeptSiblingAfter(
        firstAnchor.parent,
        firstAnchor.node,
        null,
        keptSet,
      )
        ? firstAnchor.node
        : null;
      insertSpanBefore(firstAnchor.parent, singleSpan, insertAt);
    } else {
      const insertAt =
        firstAnchor && hasKeptSiblingAfter(element, firstAnchor, bound, keptSet)
          ? firstAnchor
          : bound;
      insertSpanBefore(element, singleSpan, insertAt);
    }
    markDone();
    element.removeAttribute?.(HAS_NODE_ATTR);
    boundByHost.set(element, bound);
    addHost(doc, element);
    return singleSpan;
  }
  boundByHost.delete(element);
  if (firstAnchor?.inChild) {
    const insertAt = hasKeptSiblingAfter(
      firstAnchor.parent,
      firstAnchor.node,
      null,
      keptSet,
    )
      ? firstAnchor.node
      : null;
    insertSpanBefore(firstAnchor.parent, singleSpan, insertAt);
  } else if (
    firstAnchor &&
    hasKeptSiblingAfter(host, firstAnchor, null, keptSet)
  ) {
    insertSpanBefore(host, singleSpan, firstAnchor);
  } else {
    host.appendChild(singleSpan);
  }
  markDone();
  host.setAttribute(HAS_NODE_ATTR, "1");
  hostByEl.set(element, host);
  addHost(doc, host);
  return singleSpan;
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
