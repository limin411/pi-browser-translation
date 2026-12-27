import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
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
  CONTENT_MESSAGES,
  DEFAULT_UI_LOCALE,
  getChromeUiMessages,
  getContentMessages,
  matchTargetLangLocale,
  normalizeUiLocale,
  resolveSelectableTargetLang,
  resolveUiLocale,
  SUPPORTED_UI_LOCALES,
  TARGET_LANGUAGE_ENTRIES,
  UI_LOCALES,
} from "./i18n-runtime.js";

export { ERROR_TEMPLATES, formatErrorMessage } from "./i18n-errors.js";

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
