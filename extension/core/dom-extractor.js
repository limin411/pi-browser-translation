import { computeTextSignature } from "./hash-utils.js";
import { matchTargetLangLocale, UI_LOCALES } from "./i18n-runtime.js";
import { isProtectedTermText, splitProtectedTerms } from "./protected-terms.js";

export { computeTextSignature };

const SR_SEL = ".sr-only, .visually-hidden, .screen-reader-text";
const SPA_TAG_RE = /^(?:DIV|ARTICLE|SECTION|SPAN)$/;

export const BLOCK_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, dt, summary, figcaption, caption, legend";

export const TRANSLATE_SELECTOR = `${BLOCK_SELECTOR}, td, th, button, div.commtext, span.titleline, [data-testid='tweetText']`;

export const SPA_CANDIDATE_SELECTOR = "div, article, section, span";

export const NESTED_BOUNDARY_SELECTOR = `${BLOCK_SELECTOR}, ul, ol, pre, table, div, section, article, hr`;

const HARD_SKIP_ANCESTOR_SELECTOR = `pre, code, script, style, noscript, svg, math, textarea, input, select, [role='menu'], [role='toolbar'], [role='tablist'], [role='tab'], [role='menubar'], [role='listbox'], [contenteditable]:not([contenteditable='false']), [translate='no'], .notranslate, ${SR_SEL}, .pi-trans-node, .pi-trans-error-banner, .pi-trans-selection-popover, .pi-trans-speech-bar, .pi-trans-progress-bar`;

export const SKIP_ANCESTOR_SELECTOR = `${HARD_SKIP_ANCESTOR_SELECTOR}, nav, [role='navigation']`;

const SKIP_TBL_SEL =
  "[role='grid'], [role='treegrid'], [role='presentation'], [role='none'], [aria-labelledby='folders-and-files']";

const SPA_FORBID_SEL = `${BLOCK_SELECTOR}, table, ul, ol, pre, form, nav, footer, hr`;

const HEADING_LABEL_RE = /^(?:H[1-6]|TH|DT|SUMMARY|FIGCAPTION|CAPTION|LEGEND)$/;
const PHRASING_TAG_RE =
  /^(?:SPAN|A|EM|STRONG|B|I|U|S|MARK|SMALL|SUB|SUP|ABBR|TIME|CODE|BR|WBR)$/;
const ATOMIC_VOID_RE = /^(?:BR|WBR|IMG|SVG|MATH|PICTURE)$/;
const UNSAFE_EMBED_RE =
  /^(?:IFRAME|VIDEO|AUDIO|CANVAS|INPUT|BUTTON|SELECT|TEXTAREA|OBJECT|EMBED|PROGRESS|METER|SLOT)$/;
const PROTECTED_ROLE_SEL =
  "[role='button'], [role='checkbox'], [role='switch'], [role='radio'], [role='slider'], [role='combobox'], [role='menu'], [role='toolbar'], [role='tablist'], [role='tab'], [role='menubar'], [role='listbox'], [contenteditable]:not([contenteditable='false'])";
const PROTECTED_CHILD_SEL = `iframe, video, audio, canvas, input, button, select, textarea, object, embed, progress, meter, slot, ${PROTECTED_ROLE_SEL}`;
const ATOMIC_CODE_RE = /^(?:CODE|KBD|SAMP|VAR)$/;
const INLINE_WRAPPER_RE =
  /^(?:A|STRONG|B|EM|I|U|S|DEL|INS|MARK|SMALL|SUB|SUP|ABBR|Q|CITE|DFN|TIME|SPAN)$/;
const INLINE_SKIP_RE = /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/;
const INLINE_HIDDEN_SEL = `.pi-trans-node, [role='tooltip'], ${SR_SEL}`;
const PLACEHOLDER_RE = /<\/?[icv]\d+\s*\/?>/;
const MAX_INLINE_SLOTS = 24;

export const isVoidVisualTag = (tag) =>
  ATOMIC_VOID_RE.test(String(tag || "").toUpperCase());
export const isInlineSkipTag = (tag) =>
  INLINE_SKIP_RE.test(String(tag || "").toUpperCase());
export { INLINE_HIDDEN_SEL };

const isElementLike = (node) =>
  Boolean(
    node &&
      (node.nodeType === 1 || (node.nodeType === undefined && node.tagName)),
  );

export function isProtectedElement(node) {
  if (!isElementLike(node)) return false;
  const tag = String(node.tagName || "").toUpperCase();
  return (
    UNSAFE_EMBED_RE.test(tag) ||
    tag.includes("-") ||
    Boolean(node.matches?.(PROTECTED_ROLE_SEL))
  );
}

export function containsProtectedElement(node) {
  if (isProtectedElement(node)) return true;
  if (!isElementLike(node)) return false;
  if (node.querySelector?.(PROTECTED_CHILD_SEL)) return true;
  const kids = node.children?.length ? node.children : node.childNodes;
  if (!kids?.length) return false;
  for (let i = 0; i < kids.length; i += 1) {
    const child = kids[i];
    if (isElementLike(child) && containsProtectedElement(child)) return true;
  }
  return false;
}

function hasProtectedDescendant(node) {
  if (!isElementLike(node)) return false;
  const kids = node.children?.length ? node.children : node.childNodes;
  if (!kids?.length) return false;
  if (node.querySelector?.(PROTECTED_CHILD_SEL)) return true;
  for (let i = 0; i < kids.length; i += 1) {
    const child = kids[i];
    if (isElementLike(child) && containsProtectedElement(child)) return true;
  }
  return false;
}

function removeProtectedChildren(root) {
  if (!root?.children?.length) return;
  for (const child of Array.from(root.children)) {
    if (containsProtectedElement(child)) {
      removeAll([child]);
    }
  }
}

const RELATIVE_TIME_RE =
  /^\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago$/i;
const FILENAME_RE =
  /^[.\w\-/@]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|md|yml|yaml|toml|css|scss|html|py|go|rs|java|c|cpp|h|txt|sh|lock)$/i;
const VERSION_RE = /^v?\d+(?:\.\d+)+(?:-[\w.-]+)?$/i;
const URL_OR_EMAIL_RE = /^(?:https?:\/\/|mailto:|www\.)\S+$/i;
const HANDLE_RE = /^@[\w.-]+$/;
const DATE_LIKE_RE =
  /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;
const CODE_IDENT_RE = /^(?=[^._/:$]*[._/:$])[\w$]+(?:[._:/-][\w$]+)+$/;
const HASH_DIGEST_RE = /^(?:sha(?:1|224|256|384|512):)?[a-f0-9]{32,}$/i;
const LETTER_RE = /\p{L}/u;

export const MIN_HEADING_CHARS = 2;
export const MIN_NAV_LABEL_CHARS = 2;
export const MIN_PROSE_CHARS = 4;
export const MIN_SPA_LEAF_CHARS = 12;
export const MIN_SEGMENT_CHARS = MIN_PROSE_CHARS;
export const MAX_SEGMENT_CHARS = 3000;

export function createScanCache() {
  return {
    navKind: new WeakMap(),
    navCtx: new WeakMap(),
    blocked: new WeakMap(),
    inNav: new WeakMap(),
  };
}

function isNonTrans(text) {
  return (
    /^[\d\s\p{P}\p{S}]+$/u.test(text) ||
    !LETTER_RE.test(text) ||
    VERSION_RE.test(text) ||
    FILENAME_RE.test(text) ||
    RELATIVE_TIME_RE.test(text) ||
    URL_OR_EMAIL_RE.test(text) ||
    HANDLE_RE.test(text) ||
    DATE_LIKE_RE.test(text) ||
    HASH_DIGEST_RE.test(text)
  );
}

const BREADCRUMB_TOKEN_RE = /\bbreadcrumbs?\b/i;
const TOC_TOKEN_RE =
  /\b(?:toc|table[\s_-]*of[\s_-]*contents|outline|on[\s_-]*this[\s_-]*page)\b/i;
const SIDEBAR_NAV_TOKEN_RE =
  /(?:^|[^a-z0-9])(?:sidebar[\s_-]*(?:nav|navigation|outline|toc|tree)|side[\s_-]*nav|sidenav|docs?[\s_-]*(?:nav|navigation|sidebar)|nav[\s_-]*sidebar)(?:$|[^a-z0-9])/i;
const SEMANTIC_SIDEBAR_RE =
  /(?:^|[^a-z0-9])(?:sidebar|documentation|docs?)(?:$|[^a-z0-9])/i;
const NAV_ANCHOR_FORBID_SEL = `${BLOCK_SELECTOR}, table, ul, ol, pre, form, nav, footer, hr`;
const CONTENT_ANCHOR_FORBID_SEL = `${NAV_ANCHOR_FORBID_SEL}, header, footer, article, section, div, button, input, select, textarea`;

function navAttrText(el) {
  const cls =
    el?.getAttribute?.("class") ??
    (typeof el?.className === "string" ? el.className : "");
  const aria = el?.getAttribute?.("aria-label") ?? "";
  const id = el?.getAttribute?.("id") ?? "";
  const testId = el?.getAttribute?.("data-testid") ?? "";
  return `${cls} ${aria} ${id} ${testId}`;
}

export function getRecognizedNavKind(el, cache = null) {
  if (!el?.tagName) return "";
  const map = cache?.navKind;
  if (map?.has(el)) return map.get(el);
  let kind = "";
  const tag = String(el.tagName).toUpperCase();
  const isNavEl =
    tag === "NAV" ||
    String(el.getAttribute?.("role") || "").toLowerCase() === "navigation";
  if (isNavEl || /^(?:ASIDE|DIV|SECTION|OL|UL)$/.test(tag)) {
    const attrs = navAttrText(el);
    if (BREADCRUMB_TOKEN_RE.test(attrs)) kind = "breadcrumb";
    else if (isNavEl && el.closest?.("header") && !el.closest?.("footer")) {
      kind = "header";
    } else if (TOC_TOKEN_RE.test(attrs)) kind = "toc";
    else if (SIDEBAR_NAV_TOKEN_RE.test(attrs)) kind = "sidebar";
    else if ((isNavEl || tag === "ASIDE") && SEMANTIC_SIDEBAR_RE.test(attrs)) {
      kind = "sidebar";
    }
  }
  if (map) map.set(el, kind);
  return kind;
}

export function getRecognizedNavContext(el, cache = null) {
  if (!el) return null;
  const map = cache?.navCtx;
  if (map?.has(el)) return map.get(el);
  let result = null;
  for (
    let cur = el?.parentElement, depth = 0;
    cur && depth < 10;
    cur = cur.parentElement, depth += 1
  ) {
    const kind = getRecognizedNavKind(cur, cache);
    if (kind) {
      result = { kind, container: cur };
      break;
    }
  }
  if (map) map.set(el, result);
  return result;
}

function minChars(el, cache = null) {
  if (getRecognizedNavContext(el, cache)) return MIN_NAV_LABEL_CHARS;
  const tag = el?.tagName;
  if (tag && (HEADING_LABEL_RE.test(tag) || tag === "BUTTON")) {
    return MIN_HEADING_CHARS;
  }
  if (tag === "SPAN") return MIN_PROSE_CHARS;
  return tag && SPA_TAG_RE.test(tag) && !el.matches?.(TRANSLATE_SELECTOR)
    ? MIN_SPA_LEAF_CHARS
    : MIN_PROSE_CHARS;
}

const removeAll = (nodes) => {
  for (const n of nodes) n.remove ? n.remove() : n.parentNode?.removeChild?.(n);
};

function isVisHidden(c) {
  if (!c) return false;
  if (c.display === "none" || c.visibility === "hidden") return true;
  if (
    /^rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)$/i.test(
      String(c.clip ?? "").trim(),
    ) ||
    /inset\(\s*(?:50%|100%)/i.test(String(c.clipPath ?? ""))
  ) {
    return true;
  }
  const w = parseFloat(c.width);
  const h = parseFloat(c.height);
  return (
    [c.overflow, c.overflowX, c.overflowY].some(
      (v) => v === "hidden" || v === "clip",
    ) &&
    Number.isFinite(w) &&
    Number.isFinite(h) &&
    w <= 2 &&
    h <= 2
  );
}

function hasHiddenAncestor(el, view, getCS) {
  if (typeof getCS !== "function") return false;
  for (
    let cur = el?.parentElement;
    cur && cur.tagName !== "BODY" && cur.tagName !== "HTML";
    cur = cur.parentElement
  ) {
    try {
      if (isVisHidden(getCS.call(view ?? globalThis, cur))) return true;
    } catch {}
    if (cur.tagName === "HEADER") break;
  }
  return false;
}

function inNavList(el, cache = null) {
  if (!el) return false;
  const map = cache?.inNav;
  if (map?.has(el)) return map.get(el);
  let blocked = false;
  for (
    let cur = el?.parentElement, d = 0;
    cur && d < 8;
    cur = cur.parentElement, d += 1
  ) {
    const tag = cur.tagName;
    const cls = cur.getAttribute?.("class") || "";
    const label = cur.getAttribute?.("aria-label") || "";
    const id = cur.getAttribute?.("id") || "";
    if (
      /\b(?:pagination|pager|paging|a11y-menu)\b/i.test(`${cls} ${id} ${label}`)
    ) {
      blocked = true;
      break;
    }
    if (
      /^(?:OL|UL|NAV)$/.test(tag) &&
      /\b(?:breadcrumbs?|navigation)\b/i.test(label) &&
      !getRecognizedNavKind(cur, cache) &&
      !getRecognizedNavContext(cur, cache)
    ) {
      blocked = true;
      break;
    }
  }
  if (map) map.set(el, blocked);
  return blocked;
}

function isBlockedElementContext(el, cache = null) {
  if (!el) return false;
  const map = cache?.blocked;
  if (map?.has(el)) return map.get(el);
  let blocked = false;
  const navCtx = getRecognizedNavContext(el, cache);
  if (
    navCtx &&
    navCtx.kind !== "breadcrumb" &&
    navCtx.kind !== "header" &&
    el.closest?.("header")
  ) {
    blocked = true;
  } else if (navCtx && el.closest?.("footer")) {
    blocked = true;
  } else {
    for (let cur = el; cur; cur = cur.parentElement) {
      if (map && cur !== el && map.has(cur)) {
        if (map.get(cur)) blocked = true;
        break;
      }
      if (cur.matches?.(HARD_SKIP_ANCESTOR_SELECTOR)) {
        blocked = true;
        break;
      }
      if (
        cur.matches?.("nav, [role='navigation']") &&
        !getRecognizedNavKind(cur, cache) &&
        !getRecognizedNavContext(cur, cache)
      ) {
        blocked = true;
        break;
      }
    }
  }
  if (map) map.set(el, blocked);
  return blocked;
}

const CTRL_SEL =
  "button, [role='button'], a[role='button'], a[type='button'], a[data-component='Button'], summary, input, select";

function isCtrlOnly(el, min = MIN_PROSE_CHARS) {
  const tag = el?.tagName;
  const isLi = tag === "LI";
  if (!isLi && !SPA_TAG_RE.test(tag || "")) return false;
  if (
    isLi &&
    (el.querySelector?.("a[rel='prev'], a[rel='next']") ||
      (/^skip to\s/i.test(extractCleanText(el)) && el.querySelector?.("a")))
  ) {
    return true;
  }
  if (!el.querySelector?.(CTRL_SEL) || !el.cloneNode) return false;
  const clone = el.cloneNode(true);
  removeAll(
    clone.querySelectorAll?.(
      `${CTRL_SEL}, [aria-hidden='true'], [role='tooltip'], ${SR_SEL}`,
    ) ?? [],
  );
  return (
    String(clone.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim().length < min
  );
}

const HIDE_CHILD_SEL = `.pi-trans-node, [aria-hidden='true'], [role='tooltip'], ${SR_SEL}`;

function walkCleanText(node, skipProtected = false, isRoot = true) {
  if (!node) return "";
  if (node.nodeType === 3) return node.nodeValue ?? "";
  if (node.nodeType !== 1) return "";
  if (node.matches?.(HIDE_CHILD_SEL)) return "";
  if (skipProtected && !isRoot && containsProtectedElement(node)) return "";
  const children = node.childNodes;
  if (
    !children ||
    typeof children.length !== "number" ||
    children.length === 0
  ) {
    return node.textContent ?? "";
  }
  let buf = "";
  for (let i = 0; i < children.length; i += 1) {
    buf += walkCleanText(children[i], skipProtected, false);
  }
  return buf;
}

export function extractCleanText(el, skipProtected = false) {
  if (!el) return "";
  let raw;
  const checkProtected = skipProtected && hasProtectedDescendant(el);
  if (el.querySelector?.(HIDE_CHILD_SEL) || checkProtected) {
    if (el.childNodes?.length > 0) {
      raw = walkCleanText(el, skipProtected, true);
    } else if (typeof el.cloneNode === "function") {
      const clone = el.cloneNode(true);
      removeAll(clone.querySelectorAll?.(HIDE_CHILD_SEL) ?? []);
      if (checkProtected) removeProtectedChildren(clone);
      raw = clone.textContent ?? "";
    } else {
      raw = el.textContent ?? "";
    }
  } else {
    raw = el.textContent ?? "";
  }
  return String(raw).replace(/\s+/g, " ").trim();
}

export function findLeadingBlockBoundary(element) {
  if (!element?.childNodes || element.childNodes.length === 0) {
    return null;
  }
  let sawContent = false;
  for (const child of element.childNodes) {
    if (!child) continue;
    if (child.nodeType === 3) {
      if (String(child.nodeValue ?? "").trim()) sawContent = true;
      continue;
    }
    if (child.nodeType !== 1) continue;
    if (
      typeof child.matches === "function" &&
      child.matches(NESTED_BOUNDARY_SELECTOR)
    ) {
      return sawContent ? child : null;
    }
    if (child.matches?.(HIDE_CHILD_SEL)) continue;
    if (extractCleanText(child)) sawContent = true;
  }
  return null;
}

export function extractLeadingText(el, skipProtected = false) {
  let buf = "";
  for (const c of el?.childNodes ?? []) {
    if (!c) continue;
    if (c.nodeType === 3) buf += c.nodeValue ?? "";
    else if (c.nodeType === 1) {
      if (c.matches?.(NESTED_BOUNDARY_SELECTOR)) break;
      if (c.matches?.(HIDE_CHILD_SEL)) continue;
      if (skipProtected && containsProtectedElement(c)) continue;
      buf += extractCleanText(c, skipProtected);
    }
  }
  return buf.replace(/\s+/g, " ").trim();
}

export const extractBlockText = (el, skipProtected = false) =>
  !el
    ? ""
    : findLeadingBlockBoundary(el)
      ? extractLeadingText(el, skipProtected)
      : extractCleanText(el, skipProtected);

export function extractTaggedBlock(element) {
  const boundary = findLeadingBlockBoundary(element);
  const plainText = extractBlockText(element, true);
  if (
    !plainText ||
    !element?.childNodes?.length ||
    PLACEHOLDER_RE.test(plainText)
  ) {
    return { plainText, sendText: plainText, slots: null, skip: false };
  }
  const slots = [];
  let hasKeep = false;
  const push = (kind, node, emitted = true, text = null, keep = false) => {
    if (keep) hasKeep = true;
    return (
      slots.push({
        kind,
        node,
        emitted,
        ...(text === null ? {} : { text }),
        ...(keep ? { keep: true } : {}),
      }) - 1
    );
  };
  const walk = (nodes, stopAtBlock, isTopLevel) => {
    let out = "";
    for (const n of nodes) {
      if (!n) continue;
      if (n.nodeType === 3) {
        const value = n.nodeValue ?? "";
        const parts = splitProtectedTerms(value);
        if (parts.length === 1 && !parts[0].protected) {
          out += value;
          continue;
        }
        for (const part of parts) {
          if (!part.text) continue;
          if (part.protected) {
            const id = push("c", null, true, part.text);
            out += `<c${id}>${part.text}</c${id}>`;
          } else {
            out += part.text;
          }
        }
        continue;
      }
      if (n.nodeType !== 1) continue;
      if (stopAtBlock && n.matches?.(NESTED_BOUNDARY_SELECTOR)) break;
      const tag = String(n.tagName || "").toUpperCase();
      if (
        INLINE_SKIP_RE.test(tag) ||
        n.hidden ||
        n.hasAttribute?.("hidden") ||
        n.matches?.(INLINE_HIDDEN_SEL)
      ) {
        continue;
      }
      if (n.getAttribute?.("aria-hidden") === "true") {
        if (ATOMIC_VOID_RE.test(tag) && !containsProtectedElement(n)) {
          out += `<v${push("v", n)}/>`;
        }
        continue;
      }
      if (containsProtectedElement(n)) {
        if (isTopLevel) {
          out += `<v${push("v", n, true, null, true)}/>`;
        }
        continue;
      }
      if (ATOMIC_VOID_RE.test(tag)) {
        out += `<v${push("v", n)}/>`;
        continue;
      }
      if (
        ATOMIC_CODE_RE.test(tag) ||
        n.getAttribute?.("translate") === "no" ||
        n.classList?.contains?.("notranslate")
      ) {
        const raw = extractCleanText(n);
        out += raw
          ? `<c${push("c", n)}>${raw}</c${slots.length - 1}>`
          : `<v${push("v", n)}/>`;
        continue;
      }
      if (INLINE_WRAPPER_RE.test(tag)) {
        if (tag === "SPAN" && !(n.attributes?.length ?? n.attributes?.size)) {
          out += walk(n.childNodes ?? [], false, false);
          continue;
        }
        const id = push("i", n, false);
        const inner = walk(n.childNodes ?? [], false, false);
        if (inner.trim() || /<[cv]\d+/.test(inner)) {
          slots[id].emitted = true;
          out += `<i${id}>${inner}</i${id}>`;
        }
        continue;
      }
      out += walk(n.childNodes ?? [], false, false);
    }
    return out;
  };
  const sendText = walk(element.childNodes, Boolean(boundary), true)
    .replace(/\s+/g, " ")
    .trim();
  const emitted = slots.filter((s) => s.emitted);
  if (
    !emitted.length ||
    slots.length > MAX_INLINE_SLOTS ||
    sendText.length > MAX_SEGMENT_CHARS ||
    (!hasKeep &&
      emitted.length === 1 &&
      emitted[0].kind === "i" &&
      sendText.startsWith("<i0>") &&
      sendText.endsWith("</i0>"))
  ) {
    return { plainText, sendText: plainText, slots: null, skip: false };
  }
  const translatable = sendText
    .replace(/<c\d+>[\s\S]*?<\/c\d+>/g, "")
    .replace(/<\/?[iv]\d+\s*\/?>/g, "");
  return LETTER_RE.test(translatable)
    ? { plainText, sendText, slots, skip: false }
    : { plainText, sendText: "", slots: null, skip: true };
}

function isTransCell(el, text) {
  if (el?.tagName !== "TD" && el?.tagName !== "TH") return true;
  if (
    el.closest?.(SKIP_TBL_SEL) ||
    el.closest?.("tr")?.querySelector?.("relative-time")
  ) {
    return false;
  }
  return (
    text.length >=
      (el.tagName === "TH" ? MIN_HEADING_CHARS : MIN_PROSE_CHARS) &&
    !isNonTrans(text)
  );
}

function isShortLinkBar(el, text, cache = null) {
  if (getRecognizedNavContext(el, cache)) return false;
  if (text.length >= 25 || !el.closest?.("header, aside") || !el.cloneNode)
    return false;
  const clone = el.cloneNode(true);
  const links = clone.querySelectorAll?.("a") ?? [];
  if (!links.length) return false;
  removeAll(links);
  return !String(clone.textContent ?? "").trim();
}

const hasTextBox = (el) => {
  const boxes = el.querySelectorAll?.("div, article, section");
  if (!boxes?.length) return false;
  for (let i = 0; i < boxes.length; i += 1) {
    if (extractCleanText(boxes[i]).length > 0) return true;
  }
  return false;
};

function isInlineLeaf(el) {
  const ch = el.children;
  if (!ch || ch.length === 0) return true;
  const nodes = el.childNodes;
  if (nodes) {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n?.nodeType === 3 && String(n.nodeValue ?? "").trim()) return true;
    }
  }
  for (let i = 0; i < ch.length; i += 1) {
    const c = ch[i];
    if (!c || !PHRASING_TAG_RE.test(c.tagName)) return false;
  }
  return true;
}

function hasSelAnc(el, set) {
  for (let cur = el?.parentElement; cur; cur = cur.parentElement)
    if (set.has(cur)) return true;
  return false;
}

function isAnchorOnlyLeaf(el, precomputedText = null) {
  const anchors = el?.querySelectorAll?.("a") ?? [];
  if (anchors.length !== 1) return false;
  const anchor = anchors[0];
  if (!anchor || anchor.closest?.("a") !== anchor) return false;
  const nodes = el.childNodes;
  if (nodes) {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n?.nodeType === 3 && String(n.nodeValue ?? "").trim()) return false;
    }
  }
  const elText =
    precomputedText !== null ? precomputedText : extractCleanText(el);
  return Boolean(elText) && elText === extractCleanText(anchor);
}

export function isSpaLeafCandidate(el, cache = null) {
  if (!el || !SPA_TAG_RE.test(el.tagName || "")) return false;
  if (getRecognizedNavKind(el, cache)) return false;
  const navCtx = getRecognizedNavContext(el, cache);
  if (navCtx && el.closest?.("a")) return false;
  if (
    isBlockedElementContext(el, cache) ||
    inNavList(el, cache) ||
    el.parentElement?.closest?.(TRANSLATE_SELECTOR) ||
    el.querySelector?.(TRANSLATE_SELECTOR) ||
    el.querySelector?.(SPA_FORBID_SEL) ||
    hasTextBox(el) ||
    !isInlineLeaf(el)
  ) {
    return false;
  }
  const text = extractCleanText(el, true);
  if (isAnchorOnlyLeaf(el, text)) return false;
  const min = minChars(el, cache);
  return (
    text.length >= min &&
    !isNonTrans(text) &&
    !CODE_IDENT_RE.test(text) &&
    !(isShortLinkBar(el, text, cache) && !navCtx)
  );
}

function isNavAnchorCandidate(el, cache = null) {
  if (!el || String(el.tagName).toUpperCase() !== "A") return false;
  if (getRecognizedNavKind(el, cache) || !getRecognizedNavContext(el, cache))
    return false;
  if (el.closest?.("a") !== el) return false;
  if (el.querySelector?.(NAV_ANCHOR_FORBID_SEL)) return false;
  if (isBlockedElementContext(el, cache) || inNavList(el, cache)) return false;
  if (el.matches?.("a[rel='prev'], a[rel='next']")) return false;
  return true;
}

function isContentAnchorCandidate(el, cache = null) {
  if (!el || String(el.tagName).toUpperCase() !== "A") return false;
  if (getRecognizedNavContext(el, cache))
    return isNavAnchorCandidate(el, cache);
  if (el.closest?.("a") !== el) return false;
  if (isBlockedElementContext(el, cache) || inNavList(el, cache)) return false;
  if (el.matches?.("a[rel='prev'], a[rel='next']")) return false;
  if (el.querySelector?.(CONTENT_ANCHOR_FORBID_SEL)) return false;
  return true;
}

export function isCollectedElementCandidate(el, seen, cache = null) {
  if (!el || seen?.has(el)) return false;
  if (el.matches?.(TRANSLATE_SELECTOR)) {
    seen?.add(el);
    return true;
  }
  if (seen && hasSelAnc(el, seen)) return false;
  const tag = el.tagName ? String(el.tagName).toUpperCase() : "";
  if (tag === "A") {
    if (isContentAnchorCandidate(el, cache)) {
      seen?.add(el);
      return true;
    }
    return false;
  }
  if (SPA_TAG_RE.test(tag) && isSpaLeafCandidate(el, cache)) {
    seen?.add(el);
    return true;
  }
  return false;
}

const COLLECT_SELECTOR = `${TRANSLATE_SELECTOR}, ${SPA_CANDIDATE_SELECTOR}, a`;

export function collectTranslatableElements(root, options = {}) {
  if (!root) return [];
  const cache = options?.cache ?? createScanCache();
  const seen = new Set();
  const out = [];
  if (isCollectedElementCandidate(root, seen, cache)) {
    out.push(root);
  }
  if (root.querySelectorAll) {
    const list = root.querySelectorAll(COLLECT_SELECTOR);
    for (let i = 0; i < list.length; i += 1) {
      const el = list[i];
      if (isCollectedElementCandidate(el, seen, cache)) {
        out.push(el);
      }
    }
  }
  return out;
}

const SIMP_HAN_RE =
  /[这们为国说时会发对经过体动业产来点实进应当开关现与从将还让给无机问题电话语译设显标页测试规则简汉选择编码链错误缓隐换确认检验验证联网络务资档统计仅处运维护权钥凭响节构览键签栏组织终议历记录评论观报独专继续败质软变态优环适稳极轻净断触频长东车书买卖见贝风飞马鸟鱼龙华学爱乐听读写请谢欢难虽离总觉称种单双两万亿张条带帮广层属岁师币吗边达远连逻辑数库图线级细约纯绝绿红蓝个启]/;

const TRAD_HAN_RE =
  /[這們為國說時會發對經過體動業產來點實進應當開關現與從將還讓給無機問題電話語譯設顯標頁測試規則簡漢選擇編碼鏈錯誤緩隱換確認檢驗驗證聯網絡務資檔統計僅處運維護權鑰憑響節構覽鍵簽欄組織終議歷記錄評論觀報獨專繼續敗質軟變態優環適穩極輕淨斷觸頻長東車書買賣見貝風飛馬鳥魚龍華學愛樂聽讀寫請謝歡難雖離總覺稱種單雙兩萬億張條帶幫廣層屬歲師幣嗎邊達遠連邏輯數庫圖線級細約純絕綠紅藍個啟]/;

const NON_RU_RE = /[іїєґђјљњћџўқғңұүһәө]/i;

function isTargetLang(text, targetLang) {
  const loc = matchTargetLangLocale(targetLang);
  const s = loc ? text.replace(/\s+/g, "") : "";
  if (!s) return false;
  const cnt = (re) => (s.match(re) || []).length;
  const rat = (re) => cnt(re) / s.length;
  const lat = rat(/[A-Za-z]/g);
  const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
  if (loc === UI_LOCALES.ZH_CN || loc === UI_LOCALES.ZH_TW)
    return (
      !cnt(kana) &&
      rat(/\p{Script=Han}/gu) >= 0.6 &&
      lat < 0.2 &&
      !(loc === UI_LOCALES.ZH_CN ? TRAD_HAN_RE : SIMP_HAN_RE).test(s)
    );
  if (loc === UI_LOCALES.JA)
    return (
      cnt(kana) >= 2 &&
      rat(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu) >= 0.6 &&
      lat < 0.2
    );
  if (loc === UI_LOCALES.KO)
    return rat(/\p{Script=Hangul}/gu) >= 0.5 && lat < 0.25;
  if (loc === UI_LOCALES.RU)
    return (
      !NON_RU_RE.test(s) && rat(/\p{Script=Cyrillic}/gu) >= 0.6 && lat < 0.2
    );
  return (
    loc === UI_LOCALES.HI && rat(/\p{Script=Devanagari}/gu) >= 0.6 && lat < 0.2
  );
}

function prepareTranslationCandidate(el, options = {}) {
  if (!el) return null;
  const cache = options.cache ?? null;
  if (getRecognizedNavKind(el, cache)) return null;
  const targetLang = options.targetLang ?? "Simplified Chinese";
  const st = el.getAttribute?.("data-pi-trans-state");
  if (
    st === "pending" ||
    st === "done" ||
    el.isContentEditable ||
    el.getAttribute?.("data-pi-trans-has-node") === "1" ||
    isBlockedElementContext(el, cache) ||
    inNavList(el, cache) ||
    el.matches?.("a[rel='prev'], a[rel='next']")
  ) {
    return null;
  }
  const hasBlk = Boolean(el.querySelector?.(BLOCK_SELECTOR));
  if (hasBlk && !findLeadingBlockBoundary(el)) return null;
  const min = minChars(el, cache);
  if (
    el.hidden ||
    el.hasAttribute?.("hidden") ||
    el.getAttribute?.("aria-hidden") === "true" ||
    el.closest?.("[hidden], [aria-hidden='true']")
  ) {
    return null;
  }
  const text = hasBlk
    ? extractLeadingText(el, true)
    : extractBlockText(el, true);
  const navCtx = getRecognizedNavContext(el, cache);
  if (
    isProtectedTermText(text) ||
    text.length < min ||
    isNonTrans(text) ||
    (/^skip to\s/i.test(text) &&
      (String(el.tagName).toUpperCase() === "A" ||
        Boolean(el.querySelector?.("a")))) ||
    (((SPA_TAG_RE.test(String(el.tagName || "")) &&
      !el.matches?.(TRANSLATE_SELECTOR)) ||
      navCtx) &&
      CODE_IDENT_RE.test(text)) ||
    !isTransCell(el, text) ||
    isTargetLang(text, targetLang)
  ) {
    return null;
  }
  return { min, view: el.ownerDocument?.defaultView, text, cache, navCtx };
}

export function isPotentialTranslationCandidate(el, options = {}) {
  return Boolean(prepareTranslationCandidate(el, options));
}

export function shouldTranslateElement(el, options = {}) {
  const prepared = prepareTranslationCandidate(el, options);
  if (!prepared) return false;
  if (
    prepared.min === MIN_SPA_LEAF_CHARS &&
    isShortLinkBar(el, prepared.text, prepared.cache)
  ) {
    return false;
  }
  if (isCtrlOnly(el, prepared.min)) return false;
  const view = prepared.view;
  const getCS =
    options.getComputedStyle ??
    view?.getComputedStyle ??
    globalThis.getComputedStyle;
  if (typeof getCS === "function") {
    try {
      if (isVisHidden(getCS.call(view ?? globalThis, el))) return false;
    } catch {}
    if (
      prepared.navCtx?.kind === "header" &&
      hasHiddenAncestor(el, view, getCS)
    ) {
      return false;
    }
  }
  return true;
}

export function splitLongSegment(text, maxChars = MAX_SEGMENT_CHARS) {
  if (!Number.isInteger(maxChars) || maxChars < 1)
    throw new RangeError("maxChars must be an integer >= 1");
  const src = String(text ?? "");
  if (src.length <= maxChars) return [src];
  const chunks = [];
  const minB = Math.max(1, Math.floor(maxChars * 0.5));
  for (let off = 0; off < src.length; ) {
    const end = off + maxChars;
    if (end >= src.length) {
      chunks.push(src.slice(off));
      break;
    }
    let cut = -1;
    for (let i = end; i >= off + minB; i -= 1) {
      if (
        (i >= off + 2 && /[.!?]/.test(src[i - 2]) && src[i - 1] === " ") ||
        /[\n。！？।]/.test(src[i - 1])
      ) {
        cut = i;
        break;
      }
    }
    if (cut === -1) {
      for (let i = end; i > off; i -= 1) {
        if (src[i - 1] === " " || src[i - 1] === "\t") {
          cut = i;
          break;
        }
      }
    }
    cut = cut > off ? cut : end;
    // Never split a UTF-16 surrogate pair into lone surrogates.
    if (cut > off && cut < src.length) {
      const prevCode = src.charCodeAt(cut - 1);
      if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
        cut = cut - 1 > off ? cut - 1 : Math.min(src.length, cut + 1);
      }
    }
    chunks.push(src.slice(off, cut));
    off = cut;
  }
  return chunks;
}
