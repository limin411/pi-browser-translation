export const UI_LOCALES = Object.freeze({
  ZH_CN: "zh-CN",
  ZH_TW: "zh-TW",
  EN: "en",
  JA: "ja",
  KO: "ko",
  FR: "fr",
  RU: "ru",
  HI: "hi",
});

export const DEFAULT_UI_LOCALE = UI_LOCALES.ZH_CN;

export const SUPPORTED_UI_LOCALES = Object.freeze(Object.values(UI_LOCALES));

const SUPPORTED_LOCALE_SET = new Set(SUPPORTED_UI_LOCALES);

const LOCALE_MATCHERS = Object.freeze([
  // Check Traditional Chinese before Simplified/generic Chinese.
  [
    UI_LOCALES.ZH_TW,
    /^(?:zh[-_](?:tw|hk|mo|hant)(?:[-_][a-z0-9]+)?|.*(?:traditional\s*chinese|chinese\s*\(\s*traditional\s*\)).*|.*(?:繁體|繁体|正體|正体).*)$/i,
  ],
  [
    UI_LOCALES.EN,
    /^(?:en(?:[-_][a-z]{2,4})?|.*english.*|.*(?:英文|英语|英語).*)$/i,
  ],
  [
    UI_LOCALES.JA,
    /^(?:ja(?:[-_][a-z]{2,4})?|jp|.*japanese.*|.*(?:日本語|日语|日文|日語).*)$/i,
  ],
  [
    UI_LOCALES.KO,
    /^(?:ko(?:[-_][a-z]{2,4})?|kr|.*korean.*|.*(?:한국어|한국말|한글|韩语|韩文|韓語|韓文).*)$/i,
  ],
  [
    UI_LOCALES.FR,
    /^(?:fr(?:[-_][a-z]{2,4})?|.*(?:french|fran[çc]ais).*|.*(?:法语|法文|法語).*)$/i,
  ],
  [
    UI_LOCALES.RU,
    /^(?:ru(?:[-_][a-z]{2,4})?|.*(?:russian|русский).*|.*(?:俄语|俄文|俄語).*)$/i,
  ],
  [
    UI_LOCALES.HI,
    /^(?:hi(?:[-_][a-z]{2,4})?|.*hindi.*|.*(?:हिन्दी|हिंदी|印地语|印地語|印度语|印度語).*)$/i,
  ],
  [
    UI_LOCALES.ZH_CN,
    /^(?:zh(?:[-_](?:cn|sg|hans)(?:[-_][a-z0-9]+)?)?|chinese|.*(?:simplified\s*chinese|chinese\s*\(\s*simplified\s*\)).*|.*(?:简体|簡體|中文|汉语|漢語).*)$/i,
  ],
]);

/**
 * Strictly matches a targetLang string to one of the 8 supported UI locales,
 * or returns null when it does not match any known language.
 *
 * @param {unknown} rawTargetLang
 * @returns {"zh-CN" | "zh-TW" | "en" | "ja" | "ko" | "fr" | "ru" | "hi" | null}
 */
export function matchTargetLangLocale(rawTargetLang) {
  if (typeof rawTargetLang !== "string") return null;
  const trimmed = rawTargetLang.trim();
  if (!trimmed) return null;
  for (const [locale, pattern] of LOCALE_MATCHERS) {
    if (pattern.test(trimmed)) return locale;
  }
  return null;
}

/**
 * Maps a user-configured targetLang string to one of the 8 supported UI
 * locales. Unknown or empty values fall back to Simplified Chinese ("zh-CN").
 *
 * @param {unknown} rawTargetLang
 * @returns {"zh-CN" | "zh-TW" | "en" | "ja" | "ko" | "fr" | "ru" | "hi"}
 */
export function resolveUiLocale(rawTargetLang) {
  return matchTargetLangLocale(rawTargetLang) ?? DEFAULT_UI_LOCALE;
}

/**
 * Normalizes an explicit locale argument; defaults to "zh-CN".
 *
 * @param {unknown} rawLocale
 * @returns {"zh-CN" | "zh-TW" | "en" | "ja" | "ko" | "fr" | "ru" | "hi"}
 */
export function normalizeUiLocale(rawLocale) {
  if (typeof rawLocale === "string" && SUPPORTED_LOCALE_SET.has(rawLocale)) {
    return rawLocale;
  }
  return resolveUiLocale(rawLocale);
}
