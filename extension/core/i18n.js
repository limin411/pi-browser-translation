import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  resolveUiLocale,
  UI_LOCALES,
} from "./i18n-runtime.js";
import { EN_OPTIONS_MESSAGES } from "./locales/en.js";
import { FR_OPTIONS_MESSAGES } from "./locales/fr.js";
import { HI_OPTIONS_MESSAGES } from "./locales/hi.js";
import { JA_OPTIONS_MESSAGES } from "./locales/ja.js";
import { KO_OPTIONS_MESSAGES } from "./locales/ko.js";
import { RU_OPTIONS_MESSAGES } from "./locales/ru.js";
import { ZH_CN_OPTIONS_MESSAGES } from "./locales/zh-cn.js";
import { ZH_TW_OPTIONS_MESSAGES } from "./locales/zh-tw.js";

export {
  CHROME_UI_MESSAGES,
  getChromeUiMessages,
} from "./i18n-browser-ui.js";
export { ERROR_TEMPLATES, formatErrorMessage } from "./i18n-errors.js";
export {
  CONTENT_MESSAGES,
  DEFAULT_UI_LOCALE,
  getContentMessages,
  matchTargetLangLocale,
  normalizeUiLocale,
  resolveUiLocale,
  SUPPORTED_UI_LOCALES,
  UI_LOCALES,
} from "./i18n-runtime.js";
export {
  getStudySectionLabels,
  STUDY_SECTION_LABELS,
} from "./i18n-study.js";

export const TARGET_LANGUAGE_ENTRIES = Object.freeze([
  Object.freeze({
    locale: UI_LOCALES.ZH_CN,
    value: "Simplified Chinese",
    id: "target-lang-zh-cn",
    nativeLabel: "简体中文",
  }),
  Object.freeze({
    locale: UI_LOCALES.ZH_TW,
    value: "Traditional Chinese",
    id: "target-lang-zh-tw",
    nativeLabel: "繁體中文",
  }),
  Object.freeze({
    locale: UI_LOCALES.EN,
    value: "English",
    id: "target-lang-en",
    nativeLabel: "English",
  }),
  Object.freeze({
    locale: UI_LOCALES.JA,
    value: "Japanese",
    id: "target-lang-ja",
    nativeLabel: "日本語",
  }),
  Object.freeze({
    locale: UI_LOCALES.KO,
    value: "Korean",
    id: "target-lang-ko",
    nativeLabel: "한국어",
  }),
  Object.freeze({
    locale: UI_LOCALES.FR,
    value: "French",
    id: "target-lang-fr",
    nativeLabel: "Français",
  }),
  Object.freeze({
    locale: UI_LOCALES.RU,
    value: "Russian",
    id: "target-lang-ru",
    nativeLabel: "Русский",
  }),
  Object.freeze({
    locale: UI_LOCALES.HI,
    value: "Hindi",
    id: "target-lang-hi",
    nativeLabel: "हिन्दी",
  }),
]);

const TARGET_LANG_BY_LOCALE = Object.freeze(
  Object.fromEntries(
    TARGET_LANGUAGE_ENTRIES.map((entry) => [entry.locale, entry.value]),
  ),
);

/**
 * Maps any targetLang string to one of the 8 canonical selectable targetLang
 * names. Unknown values fall back to "Simplified Chinese".
 *
 * @param {unknown} rawTargetLang
 * @returns {string}
 */
export function resolveSelectableTargetLang(rawTargetLang) {
  const locale = resolveUiLocale(rawTargetLang);
  return (
    TARGET_LANG_BY_LOCALE[locale] ?? TARGET_LANG_BY_LOCALE[DEFAULT_UI_LOCALE]
  );
}

export const OPTIONS_MESSAGES = Object.freeze({
  [UI_LOCALES.ZH_CN]: ZH_CN_OPTIONS_MESSAGES,
  [UI_LOCALES.ZH_TW]: ZH_TW_OPTIONS_MESSAGES,
  [UI_LOCALES.EN]: EN_OPTIONS_MESSAGES,
  [UI_LOCALES.JA]: JA_OPTIONS_MESSAGES,
  [UI_LOCALES.KO]: KO_OPTIONS_MESSAGES,
  [UI_LOCALES.FR]: FR_OPTIONS_MESSAGES,
  [UI_LOCALES.RU]: RU_OPTIONS_MESSAGES,
  [UI_LOCALES.HI]: HI_OPTIONS_MESSAGES,
});

export function getOptionsMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return OPTIONS_MESSAGES[resolved] ?? OPTIONS_MESSAGES[DEFAULT_UI_LOCALE];
}
