import { matchTargetLangLocale, UI_LOCALES } from "./i18n-runtime.js";

export const BLOCK_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, dt, summary, figcaption, caption, legend";

export const TRANSLATE_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, dt, summary, figcaption, caption, legend, td, th, div.commtext, span.titleline, [data-testid='tweetText']";

export const SPA_CANDIDATE_SELECTOR = "div, article, section, span";

export const NESTED_BOUNDARY_SELECTOR =
  "p, li, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, dd, dt, summary, figcaption, caption, legend, pre, table, div, section, article, hr";

export const SKIP_ANCESTOR_SELECTOR =
  "pre, code, script, style, noscript, svg, math, textarea, input, select, button, nav, footer, [role='navigation'], [role='menu'], [role='toolbar'], [role='tablist'], [role='tab'], [role='menubar'], [role='listbox'], [contenteditable='true'], [translate='no'], .notranslate, .sr-only, .visually-hidden, .screen-reader-text, .pi-trans-node, .pi-trans-error-banner, .pi-trans-selection-popover";

const SKIP_TABLE_ANCESTOR_SELECTOR =
  "[role='grid'], [role='treegrid'], [role='presentation'], [role='none'], [aria-labelledby='folders-and-files']";

const SPA_FORBIDDEN_CHILD_SELECTOR = `${BLOCK_SELECTOR}, table, ul, ol, pre, form, nav, footer, hr`;

const HEADING_LABEL_RE = /^(?:H[1-6]|TH|DT|SUMMARY|FIGCAPTION|CAPTION|LEGEND)$/;
const PHRASING_TAG_RE =
  /^(?:SPAN|A|EM|STRONG|B|I|U|S|MARK|SMALL|SUB|SUP|ABBR|TIME|CODE|BR|WBR)$/;
const ATOMIC_VOID_RE =
  /^(?:BR|WBR|IMG|SVG|MATH|CANVAS|PICTURE|VIDEO|AUDIO|IFRAME|INPUT|BUTTON|SELECT)$/;
const ATOMIC_CODE_RE = /^(?:CODE|KBD|SAMP|VAR)$/;
const INLINE_WRAPPER_RE =
  /^(?:A|STRONG|B|EM|I|U|S|DEL|INS|MARK|SMALL|SUB|SUP|ABBR|Q|CITE|DFN|TIME|SPAN)$/;
const INLINE_SKIP_RE = /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/;
const INLINE_HIDDEN_SEL =
  ".pi-trans-node, [role='tooltip'], .sr-only, .visually-hidden, .screen-reader-text";
const PLACEHOLDER_RE = /<\/?[icv]\d+\s*\/?>/;
const MAX_INLINE_SLOTS = 24;

const RELATIVE_TIME_RE =
  /^\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago$/i;
const FILENAME_RE =
  /^[.\w\-/@]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|md|yml|yaml|toml|css|scss|html|py|go|rs|java|c|cpp|h|txt|sh|lock)$/i;
const VERSION_RE = /^v?\d+(?:\.\d+)+(?:-[\w.-]+)?$/i;
const URL_OR_EMAIL_RE = /^(?:https?:\/\/|mailto:|www\.)\S+$/i;
const HANDLE_RE = /^@[\w.-]+$/;
const DATE_LIKE_RE =
  /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;
const CODE_IDENT_RE = /^[\w$]+(?:[._:/-][\w$]+)+$/;
const LETTER_RE = /\p{L}/u;

export const MIN_HEADING_CHARS = 2;
export const MIN_PROSE_CHARS = 4;
export const MIN_SPA_LEAF_CHARS = 12;
export const MIN_SEGMENT_CHARS = MIN_PROSE_CHARS;
export const MAX_SEGMENT_CHARS = 3000;

export function computeTextSignature(text) {
  const src = String(text ?? "").trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < src.length; i += 1) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${src.length}:${(hash >>> 0).toString(16)}`;
}

function isNonTranslatableToken(text) {
  return (
    /^[\d\s\p{P}\p{S}]+$/u.test(text) ||
    !LETTER_RE.test(text) ||
    VERSION_RE.test(text) ||
    FILENAME_RE.test(text) ||
    RELATIVE_TIME_RE.test(text) ||
    URL_OR_EMAIL_RE.test(text) ||
    HANDLE_RE.test(text) ||
    DATE_LIKE_RE.test(text)
  );
}

function minCharsForElement(element) {
  const tag = element?.tagName;
  if (tag && HEADING_LABEL_RE.test(tag)) return MIN_HEADING_CHARS;
  if (
    tag === "DIV" ||
    tag === "ARTICLE" ||
    tag === "SECTION" ||
    tag === "SPAN"
  ) {
    if (
      typeof element.matches === "function" &&
      element.matches(TRANSLATE_SELECTOR)
    ) {
      return MIN_PROSE_CHARS;
    }
    return MIN_SPA_LEAF_CHARS;
  }
  return MIN_PROSE_CHARS;
}

function removeAll(nodes) {
  for (const node of nodes) {
    if (typeof node.remove === "function") node.remove();
    else node.parentNode?.removeChild?.(node);
  }
}

function isVisuallyHiddenStyle(computed) {
  if (!computed) return false;
  if (computed.display === "none" || computed.visibility === "hidden") {
    return true;
  }
  if (
    typeof computed.clip === "string" &&
    /^rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)$/i.test(
      computed.clip.trim(),
    )
  ) {
    return true;
  }
  if (
    typeof computed.clipPath === "string" &&
    /inset\(\s*(?:50%|100%)/i.test(computed.clipPath)
  ) {
    return true;
  }
  const width = parseFloat(computed.width);
  const height = parseFloat(computed.height);
  const overflowClipped = [
    computed.overflow,
    computed.overflowX,
    computed.overflowY,
  ].some((v) => v === "hidden" || v === "clip");
  return Boolean(
    overflowClipped &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width <= 2 &&
      height <= 2,
  );
}

function hasNavListAncestor(element) {
  let current = element?.parentElement ?? null;
  let depth = 0;
  while (current && depth < 6) {
    const tag = current.tagName;
    if (tag === "OL" || tag === "UL" || tag === "NAV" || tag === "DIV") {
      const cls = current.getAttribute?.("class");
      if (
        typeof cls === "string" &&
        /\b(breadcrumb|breadcrumbs|breadcrumbs-bar|pagination|a11y-menu)\b/i.test(
          cls,
        )
      ) {
        return true;
      }
    }
    if (tag === "OL" || tag === "UL" || tag === "NAV") {
      const label = current.getAttribute?.("aria-label");
      if (
        typeof label === "string" &&
        /\b(breadcrumb|breadcrumbs|pagination|navigation)\b/i.test(label)
      ) {
        return true;
      }
    }
    current = current.parentElement ?? null;
    depth += 1;
  }
  return false;
}

const CONTROL_ITEM_SELECTOR =
  "button, [role='button'], a[role='button'], a[type='button'], a[data-component='Button'], summary, input, select";

function isControlOnlyElement(element, minChars = MIN_PROSE_CHARS) {
  const tag = element?.tagName;
  const isLi = tag === "LI";
  const isSpaContainer =
    tag === "DIV" || tag === "ARTICLE" || tag === "SECTION" || tag === "SPAN";
  if (!isLi && !isSpaContainer) return false;
  if (isLi && element.querySelector?.("a[rel='prev'], a[rel='next']")) {
    return true;
  }
  const cleanText = extractCleanText(element);
  if (isLi && /^skip to\s/i.test(cleanText) && element.querySelector?.("a")) {
    return true;
  }
  if (!element.querySelector?.(CONTROL_ITEM_SELECTOR)) {
    return false;
  }
  if (typeof element.cloneNode !== "function") return false;
  const clone = element.cloneNode(true);
  removeAll(
    clone.querySelectorAll?.(
      `${CONTROL_ITEM_SELECTOR}, [aria-hidden='true'], [role='tooltip'], .sr-only, .visually-hidden, .screen-reader-text`,
    ) ?? [],
  );
  const remaining = String(clone.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return remaining.length < minChars;
}

const HIDDEN_CHILD_SELECTOR =
  ".pi-trans-node, [aria-hidden='true'], [role='tooltip'], .sr-only, .visually-hidden, .screen-reader-text";

export function extractCleanText(element) {
  if (!element) return "";
  let rawText = "";
  const hasHiddenChild = Boolean(
    typeof element.querySelector === "function" &&
      element.querySelector(HIDDEN_CHILD_SELECTOR),
  );
  if (hasHiddenChild && typeof element.cloneNode === "function") {
    const clone = element.cloneNode(true);
    removeAll(clone.querySelectorAll?.(HIDDEN_CHILD_SELECTOR) ?? []);
    rawText = clone.textContent ?? "";
  } else {
    rawText = element.textContent ?? "";
  }
  return String(rawText).replace(/\s+/g, " ").trim();
}

export function findLeadingBlockBoundary(element) {
  if (!element?.childNodes || element.childNodes.length === 0) {
    return null;
  }
  for (const child of element.childNodes) {
    if (
      child &&
      child.nodeType === 1 &&
      typeof child.matches === "function" &&
      child.matches(NESTED_BOUNDARY_SELECTOR)
    ) {
      return child;
    }
  }
  return null;
}

export function extractLeadingText(element) {
  if (!element?.childNodes || element.childNodes.length === 0) {
    return "";
  }
  let buf = "";
  for (const child of element.childNodes) {
    if (!child) continue;
    if (child.nodeType === 3) {
      buf += child.nodeValue ?? "";
      continue;
    }
    if (child.nodeType === 1) {
      if (
        typeof child.matches === "function" &&
        child.matches(NESTED_BOUNDARY_SELECTOR)
      ) {
        break;
      }
      if (
        typeof child.matches === "function" &&
        child.matches(HIDDEN_CHILD_SELECTOR)
      ) {
        continue;
      }
      buf += extractCleanText(child);
    }
  }
  return String(buf).replace(/\s+/g, " ").trim();
}

export function extractBlockText(element) {
  if (!element) return "";
  if (findLeadingBlockBoundary(element)) {
    return extractLeadingText(element);
  }
  return extractCleanText(element);
}

export function extractTaggedBlock(element) {
  const plainText = extractBlockText(element);
  if (
    !plainText ||
    !element?.childNodes?.length ||
    PLACEHOLDER_RE.test(plainText)
  ) {
    return { plainText, sendText: plainText, slots: null, skip: false };
  }
  const slots = [];
  const pushSlot = (kind, node, emitted = true) => {
    const id = slots.length;
    slots.push({ kind, node, emitted });
    return id;
  };
  const walk = (nodes, stopAtBlock) => {
    let out = "";
    for (const node of nodes) {
      if (!node) continue;
      if (node.nodeType === 3) {
        out += node.nodeValue ?? "";
        continue;
      }
      if (node.nodeType !== 1) continue;
      if (stopAtBlock && node.matches?.(NESTED_BOUNDARY_SELECTOR)) break;
      const tag = node.tagName;
      if (
        INLINE_SKIP_RE.test(tag) ||
        node.hidden ||
        node.hasAttribute?.("hidden") ||
        node.matches?.(INLINE_HIDDEN_SEL)
      ) {
        continue;
      }
      if (ATOMIC_VOID_RE.test(tag)) {
        out += `<v${pushSlot("v", node)}/>`;
        continue;
      }
      if (node.getAttribute?.("aria-hidden") === "true") continue;
      if (
        ATOMIC_CODE_RE.test(tag) ||
        node.getAttribute?.("translate") === "no" ||
        node.classList?.contains?.("notranslate")
      ) {
        const raw = extractCleanText(node);
        out += raw
          ? `<c${pushSlot("c", node)}>${raw}</c${slots.length - 1}>`
          : `<v${pushSlot("v", node)}/>`;
        continue;
      }
      if (INLINE_WRAPPER_RE.test(tag)) {
        const hasAttrs =
          (node.attributes?.length ?? node.attributes?.size ?? 0) > 0;
        if (tag === "SPAN" && !hasAttrs) {
          out += walk(node.childNodes ?? [], false);
          continue;
        }
        const id = pushSlot("i", node, false);
        const inner = walk(node.childNodes ?? [], false);
        if (inner.trim() || /<[cv]\d+/.test(inner)) {
          slots[id].emitted = true;
          out += `<i${id}>${inner}</i${id}>`;
        }
        continue;
      }
      out += walk(node.childNodes ?? [], false);
    }
    return out;
  };
  const sendText = walk(element.childNodes, true).replace(/\s+/g, " ").trim();
  const emitted = slots.filter((s) => s.emitted);
  if (
    !emitted.length ||
    slots.length > MAX_INLINE_SLOTS ||
    sendText.length > MAX_SEGMENT_CHARS ||
    (emitted.length === 1 &&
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

function isTranslatableTableCell(element, text) {
  if (!element || (element.tagName !== "TD" && element.tagName !== "TH")) {
    return true;
  }
  if (element.closest?.(SKIP_TABLE_ANCESTOR_SELECTOR)) return false;
  if (element.closest?.("tr")?.querySelector?.("relative-time")) return false;
  const minLen = element.tagName === "TH" ? MIN_HEADING_CHARS : MIN_PROSE_CHARS;
  if (text.length < minLen) return false;
  if (isNonTranslatableToken(text)) return false;
  return true;
}

function isShortHeaderLinkBar(element, text) {
  if (text.length >= 25) return false;
  if (!element.closest?.("header, aside")) return false;
  if (typeof element.cloneNode !== "function") return false;
  const clone = element.cloneNode(true);
  const links = clone.querySelectorAll?.("a") ?? [];
  if (links.length === 0) return false;
  removeAll(links);
  const nonLink = String(clone.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return nonLink.length === 0;
}

function hasTextDescendantContainer(element) {
  const nested = element.querySelectorAll?.("div, article, section") ?? [];
  for (const child of nested) {
    if (extractCleanText(child).length > 0) return true;
  }
  return false;
}

function isInlineOnlyOrDirectText(element) {
  const children = Array.from(element.children ?? []);
  if (children.length === 0) return true;
  if (element.childNodes && element.childNodes.length > 0) {
    for (const node of element.childNodes) {
      if (node && node.nodeType === 3 && String(node.nodeValue ?? "").trim()) {
        return true;
      }
    }
  }
  return children.every(
    (child) => child && PHRASING_TAG_RE.test(child.tagName),
  );
}

function hasSelectedAncestor(element, selectedSet) {
  let cur = element?.parentElement ?? null;
  while (cur) {
    if (selectedSet.has(cur)) return true;
    cur = cur.parentElement ?? null;
  }
  return false;
}

export function isSpaLeafCandidate(element) {
  if (!element) return false;
  const tag = element.tagName;
  if (
    tag !== "DIV" &&
    tag !== "ARTICLE" &&
    tag !== "SECTION" &&
    tag !== "SPAN"
  ) {
    return false;
  }
  if (element.closest?.(SKIP_ANCESTOR_SELECTOR)) return false;
  if (element.parentElement?.closest?.(TRANSLATE_SELECTOR)) return false;
  if (element.querySelector?.(TRANSLATE_SELECTOR)) return false;
  if (element.querySelector?.(SPA_FORBIDDEN_CHILD_SELECTOR)) return false;
  if (hasTextDescendantContainer(element)) return false;
  if (!isInlineOnlyOrDirectText(element)) return false;
  const text = extractCleanText(element);
  if (text.length < MIN_SPA_LEAF_CHARS) return false;
  if (isNonTranslatableToken(text) || CODE_IDENT_RE.test(text)) return false;
  if (isShortHeaderLinkBar(element, text)) return false;
  return true;
}

export function collectTranslatableElements(root) {
  if (!root) return [];
  const combinedSelector = `${TRANSLATE_SELECTOR}, ${SPA_CANDIDATE_SELECTOR}`;
  const rawList = [];
  if (typeof root.matches === "function" && root.matches(combinedSelector)) {
    rawList.push(root);
  }
  if (typeof root.querySelectorAll === "function") {
    for (const el of root.querySelectorAll(combinedSelector)) {
      rawList.push(el);
    }
  }
  const result = [];
  const selectedSet = new Set();
  for (const el of rawList) {
    if (!el || selectedSet.has(el)) continue;
    const isPrimary =
      typeof el.matches === "function" && el.matches(TRANSLATE_SELECTOR);
    if (isPrimary) {
      selectedSet.add(el);
      result.push(el);
      continue;
    }
    if (hasSelectedAncestor(el, selectedSet)) continue;
    if (!isSpaLeafCandidate(el)) continue;
    selectedSet.add(el);
    result.push(el);
  }
  return result;
}

const SIMPLIFIED_ONLY_HAN_RE =
  /[这们为国说时会发对经过体动业产来点实进应当开关现与从将还让给无机问题电话语译设显标页测试规则简汉选择编码链错误缓隐换确认检验验证联网络务资档统计仅处运维护权钥凭响节构览键签栏组织终议历记录评论观报独专继续败质软变态优环适稳极轻净断触频长东车书买卖见贝风飞马鸟鱼龙华学爱乐听读写请谢欢难虽离总觉称种单双两万亿张条带帮广层属岁师币吗边达远连逻辑数库图线级细约纯绝绿红蓝个启]/;

const TRADITIONAL_ONLY_HAN_RE =
  /[這們為國說時會發對經過體動業產來點實進應當開關現與從將還讓給無機問題電話語譯設顯標頁測試規則簡漢選擇編碼鏈錯誤緩隱換確認檢驗驗證聯網絡務資檔統計僅處運維護權鑰憑響節構覽鍵簽欄組織終議歷記錄評論觀報獨專繼續敗質軟變態優環適穩極輕淨斷觸頻長東車書買賣見貝風飛馬鳥魚龍華學愛樂聽讀寫請謝歡難雖離總覺稱種單雙兩萬億張條帶幫廣層屬歲師幣嗎邊達遠連邏輯數庫圖線級細約純絕綠紅藍個啟]/;

const NON_RUSSIAN_CYRILLIC_RE = /[іїєґђјљњћџўқғңұүһәө]/i;

function isAlreadyInTargetLanguage(text, targetLang) {
  const loc = matchTargetLangLocale(targetLang);
  if (!loc) return false;
  const nonWs = text.replace(/\s+/g, "");
  if (!nonWs) return false;
  const ratio = (re) => (nonWs.match(re) || []).length / nonWs.length;
  const count = (re) => (nonWs.match(re) || []).length;
  const latin = ratio(/[A-Za-z]/g);
  const kanaRe = /[\p{Script=Hiragana}\p{Script=Katakana}]/gu;
  if (loc === UI_LOCALES.ZH_CN || loc === UI_LOCALES.ZH_TW) {
    if (count(kanaRe) > 0 || ratio(/\p{Script=Han}/gu) < 0.6 || latin >= 0.2) {
      return false;
    }
    return !(
      (loc === UI_LOCALES.ZH_CN && TRADITIONAL_ONLY_HAN_RE.test(nonWs)) ||
      (loc === UI_LOCALES.ZH_TW && SIMPLIFIED_ONLY_HAN_RE.test(nonWs))
    );
  }
  if (loc === UI_LOCALES.JA) {
    return (
      count(kanaRe) >= 2 &&
      ratio(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu) >=
        0.6 &&
      latin < 0.2
    );
  }
  if (loc === UI_LOCALES.KO) {
    return ratio(/\p{Script=Hangul}/gu) >= 0.5 && latin < 0.25;
  }
  if (loc === UI_LOCALES.RU) {
    return (
      !NON_RUSSIAN_CYRILLIC_RE.test(nonWs) &&
      ratio(/\p{Script=Cyrillic}/gu) >= 0.6 &&
      latin < 0.2
    );
  }
  if (loc === UI_LOCALES.HI) {
    return ratio(/\p{Script=Devanagari}/gu) >= 0.6 && latin < 0.2;
  }
  return false;
}

export function shouldTranslateElement(element, options = {}) {
  if (!element) return false;

  const targetLang = options.targetLang ?? "Simplified Chinese";
  const doc = element.ownerDocument;
  const defaultView = doc?.defaultView;
  const getComputedStyleFn =
    options.getComputedStyle ??
    defaultView?.getComputedStyle ??
    globalThis.getComputedStyle;

  const state = element.getAttribute?.("data-pi-trans-state");
  if (state === "pending" || state === "done") return false;
  if (element.getAttribute?.("data-pi-trans-has-node") === "1") return false;

  if (element.closest?.(SKIP_ANCESTOR_SELECTOR)) return false;
  const hasChildBlock = Boolean(element.querySelector?.(BLOCK_SELECTOR));
  if (hasChildBlock && !findLeadingBlockBoundary(element)) return false;
  if (hasNavListAncestor(element)) return false;
  const minChars = minCharsForElement(element);
  if (isControlOnlyElement(element, minChars)) return false;

  if (
    element.hidden === true ||
    element.hasAttribute?.("hidden") ||
    element.getAttribute?.("aria-hidden") === "true" ||
    element.closest?.("[hidden], [aria-hidden='true']")
  ) {
    return false;
  }

  if (typeof getComputedStyleFn === "function") {
    try {
      const computed = getComputedStyleFn.call(
        defaultView ?? globalThis,
        element,
      );
      if (isVisuallyHiddenStyle(computed)) {
        return false;
      }
    } catch {
      // Missing/incomplete style implementations fall back to visible.
    }
  }

  const text = hasChildBlock
    ? extractLeadingText(element)
    : extractBlockText(element);
  if (text.length < minChars) return false;
  if (isNonTranslatableToken(text)) return false;
  if (
    minChars === MIN_SPA_LEAF_CHARS &&
    (CODE_IDENT_RE.test(text) || isShortHeaderLinkBar(element, text))
  ) {
    return false;
  }
  if (!isTranslatableTableCell(element, text)) return false;

  if (isAlreadyInTargetLanguage(text, targetLang)) {
    return false;
  }

  return true;
}

export function splitLongSegment(text, maxChars = MAX_SEGMENT_CHARS) {
  if (!Number.isInteger(maxChars) || maxChars < 1) {
    throw new RangeError("maxChars must be an integer >= 1");
  }
  const source = typeof text === "string" ? text : String(text ?? "");
  if (source.length <= maxChars) return [source];

  const chunks = [];
  let offset = 0;
  const minBoundary = Math.max(1, Math.floor(maxChars * 0.5));

  while (offset < source.length) {
    const end = offset + maxChars;
    if (end >= source.length) {
      chunks.push(source.slice(offset));
      break;
    }
    let cut = -1;
    for (let i = end; i >= offset + minBoundary; i -= 1) {
      if (
        (i >= offset + 2 &&
          /[.!?]/.test(source[i - 2]) &&
          source[i - 1] === " ") ||
        /[\n。！？।]/.test(source[i - 1])
      ) {
        cut = i;
        break;
      }
    }
    if (cut === -1) {
      for (let i = end; i > offset; i -= 1) {
        if (source[i - 1] === " " || source[i - 1] === "\t") {
          cut = i;
          break;
        }
      }
    }
    cut = cut > offset ? cut : end;
    chunks.push(source.slice(offset, cut));
    offset = cut;
  }

  return chunks;
}
