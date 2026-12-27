import { matchTargetLangLocale, UI_LOCALES } from "./i18n-runtime.js";

export const BLOCK_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption";

export const TRANSLATE_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption, td, th, div.commtext, span.titleline";

export const NESTED_BOUNDARY_SELECTOR =
  "p, li, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, dd, figcaption, pre, table, div, hr";

export const SKIP_ANCESTOR_SELECTOR =
  "pre, code, script, style, noscript, svg, math, textarea, input, select, button, nav, footer, [role='navigation'], [role='menu'], [contenteditable='true'], [translate='no'], .notranslate, .sr-only, .visually-hidden, .screen-reader-text, .pi-trans-node, .pi-trans-error-banner";

const PROSE_TABLE_ANCESTOR_SELECTOR =
  "article, main, [role='main'], .markdown-body, #mw-content-text, .content-section";

const SKIP_TABLE_ANCESTOR_SELECTOR =
  "[role='grid'], [role='treegrid'], [role='presentation'], [role='none'], [aria-labelledby='folders-and-files']";

const RELATIVE_TIME_RE =
  /^\d+\s+(?:second|minute|hour|day|week|month|year)s?\s+ago$/i;
const FILENAME_RE =
  /^[.\w\-/@]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|md|yml|yaml|toml|css|scss|html|py|go|rs|java|c|cpp|h|txt|sh|lock)$/i;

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
  const overflowClipped =
    computed.overflow === "hidden" ||
    computed.overflow === "clip" ||
    computed.overflowX === "hidden" ||
    computed.overflowY === "hidden" ||
    computed.overflowX === "clip" ||
    computed.overflowY === "clip";
  if (
    overflowClipped &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width <= 2 &&
    height <= 2
  ) {
    return true;
  }
  return false;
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
  "button, [role='button'], a[role='button'], a[type='button'], a[data-component='Button'], summary";

function isControlOnlyListItem(element) {
  if (element?.tagName !== "LI") return false;
  if (element.querySelector?.("a[rel='prev'], a[rel='next']")) {
    return true;
  }
  const cleanText = extractCleanText(element);
  if (/^skip to\s/i.test(cleanText) && element.querySelector?.("a")) {
    return true;
  }
  if (!element.querySelector?.(CONTROL_ITEM_SELECTOR)) {
    return false;
  }
  if (typeof element.cloneNode !== "function") return false;
  const clone = element.cloneNode(true);
  const controls =
    clone.querySelectorAll?.(
      `${CONTROL_ITEM_SELECTOR}, [aria-hidden='true'], [role='tooltip'], .sr-only, .visually-hidden, .screen-reader-text`,
    ) ?? [];
  for (const node of controls) {
    if (typeof node.remove === "function") {
      node.remove();
    } else if (
      node.parentNode &&
      typeof node.parentNode.removeChild === "function"
    ) {
      node.parentNode.removeChild(node);
    }
  }
  const remaining = String(clone.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return remaining.length < MIN_SEGMENT_CHARS;
}

export const MIN_SEGMENT_CHARS = 8;
export const MAX_SEGMENT_CHARS = 3000;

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
    const nodes = clone.querySelectorAll?.(HIDDEN_CHILD_SELECTOR) ?? [];
    for (const node of nodes) {
      if (typeof node.remove === "function") {
        node.remove();
      } else if (
        node.parentNode &&
        typeof node.parentNode.removeChild === "function"
      ) {
        node.parentNode.removeChild(node);
      }
    }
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

function isTranslatableTableCell(element, text) {
  if (!element || (element.tagName !== "TD" && element.tagName !== "TH")) {
    return true;
  }
  if (element.closest?.(SKIP_TABLE_ANCESTOR_SELECTOR)) return false;
  if (!element.closest?.(PROSE_TABLE_ANCESTOR_SELECTOR)) return false;
  if (element.closest?.("tr")?.querySelector?.("relative-time")) return false;
  if (text.length < 20) return false;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 4) return false;
  if (RELATIVE_TIME_RE.test(text) || FILENAME_RE.test(text)) return false;
  return true;
}

const SIMPLIFIED_ONLY_HAN_RE =
  /[这们为国说时会发对经过体动业产来点实进应当开关现与从将还让给无机问题电话语译设显标页测试规则简汉选择编码链错误缓隐换确认检验验证联网络务资档统计仅处运维护权钥凭响节构览键签栏组织终议历记录评论观报独专继续败质软变态优环适稳极轻净断触频长东车书买卖见贝风飞马鸟鱼龙华学爱乐听读写请谢欢难虽离总觉称种单双两万亿张条带帮广层属岁师币吗边达远连逻辑数库图线级细约纯绝绿红蓝个启]/;

const TRADITIONAL_ONLY_HAN_RE =
  /[這們為國說時會發對經過體動業產來點實進應當開關現與從將還讓給無機問題電話語譯設顯標頁測試規則簡漢選擇編碼鏈錯誤緩隱換確認檢驗驗證聯網絡務資檔統計僅處運維護權鑰憑響節構覽鍵簽欄組織終議歷記錄評論觀報獨專繼續敗質軟變態優環適穩極輕淨斷觸頻長東車書買賣見貝風飛馬鳥魚龍華學愛樂聽讀寫請謝歡難雖離總覺稱種單雙兩萬億張條帶幫廣層屬歲師幣嗎邊達遠連邏輯數庫圖線級細約純絕綠紅藍個啟]/;

const NON_RUSSIAN_CYRILLIC_RE = /[іїєґђјљњћџўқғңұүһәө]/i;

function isAlreadyInTargetLanguage(text, targetLang) {
  const targetLocale = matchTargetLangLocale(targetLang);
  if (!targetLocale) return false;
  const nonWs = text.replace(/\s+/g, "");
  if (nonWs.length === 0) return false;

  const latinRatio = (nonWs.match(/[A-Za-z]/g) || []).length / nonWs.length;

  if (targetLocale === UI_LOCALES.ZH_CN || targetLocale === UI_LOCALES.ZH_TW) {
    const kanaCount = (
      nonWs.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []
    ).length;
    if (kanaCount > 0) return false;
    const hanRatio =
      (nonWs.match(/\p{Script=Han}/gu) || []).length / nonWs.length;
    if (hanRatio < 0.6 || latinRatio >= 0.2) return false;
    if (
      targetLocale === UI_LOCALES.ZH_CN &&
      TRADITIONAL_ONLY_HAN_RE.test(nonWs)
    ) {
      return false;
    }
    if (
      targetLocale === UI_LOCALES.ZH_TW &&
      SIMPLIFIED_ONLY_HAN_RE.test(nonWs)
    ) {
      return false;
    }
    return true;
  }

  if (targetLocale === UI_LOCALES.JA) {
    const kanaCount = (
      nonWs.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []
    ).length;
    if (kanaCount < 2) return false;
    const hanCount = (nonWs.match(/\p{Script=Han}/gu) || []).length;
    return (kanaCount + hanCount) / nonWs.length >= 0.6 && latinRatio < 0.2;
  }

  if (targetLocale === UI_LOCALES.KO) {
    const hangulRatio =
      (nonWs.match(/\p{Script=Hangul}/gu) || []).length / nonWs.length;
    return hangulRatio >= 0.5 && latinRatio < 0.25;
  }

  if (targetLocale === UI_LOCALES.RU) {
    if (NON_RUSSIAN_CYRILLIC_RE.test(nonWs)) return false;
    const cyrillicRatio =
      (nonWs.match(/\p{Script=Cyrillic}/gu) || []).length / nonWs.length;
    return cyrillicRatio >= 0.6 && latinRatio < 0.2;
  }

  if (targetLocale === UI_LOCALES.HI) {
    const devanagariRatio =
      (nonWs.match(/\p{Script=Devanagari}/gu) || []).length / nonWs.length;
    return devanagariRatio >= 0.6 && latinRatio < 0.2;
  }

  // English and French share the Latin script with many European languages;
  // leave same-language preservation to the translation prompt to avoid false skips.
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

  if (element.closest?.(SKIP_ANCESTOR_SELECTOR)) return false;
  const hasChildBlock = Boolean(element.querySelector?.(BLOCK_SELECTOR));
  if (hasChildBlock && !findLeadingBlockBoundary(element)) return false;
  if (hasNavListAncestor(element)) return false;
  if (isControlOnlyListItem(element)) return false;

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
  if (text.length < MIN_SEGMENT_CHARS) return false;
  if (/^[\d\s\p{P}\p{S}]+$/u.test(text)) return false;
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
    if (source.length - offset <= maxChars) {
      chunks.push(source.slice(offset));
      break;
    }

    const windowStart = offset;
    const windowEnd = offset + maxChars;
    let cut = -1;

    // Prefer sentence boundaries, keeping boundary punctuation with the
    // preceding chunk. `. `, `! `, `? ` end after the trailing space; newline
    // and CJK sentence punctuation end after one character.
    for (let end = windowEnd; end >= windowStart + minBoundary; end -= 1) {
      if (
        end >= windowStart + 2 &&
        (source[end - 2] === "." ||
          source[end - 2] === "!" ||
          source[end - 2] === "?") &&
        source[end - 1] === " "
      ) {
        cut = end;
        break;
      }
      const last = source[end - 1];
      if (
        last === "\n" ||
        last === "。" ||
        last === "！" ||
        last === "？" ||
        last === "।"
      ) {
        cut = end;
        break;
      }
    }

    if (cut === -1) {
      for (let end = windowEnd; end >= windowStart + 1; end -= 1) {
        const last = source[end - 1];
        if (last === " " || last === "\t") {
          cut = end;
          break;
        }
      }
    }

    if (cut === -1) {
      cut = windowEnd;
    }

    if (cut <= offset) cut = windowEnd;
    chunks.push(source.slice(offset, cut));
    offset = cut;
  }

  return chunks;
}
