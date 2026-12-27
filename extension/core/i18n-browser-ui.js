import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  UI_LOCALES,
} from "./i18n-runtime.js";

export const CHROME_UI_MESSAGES = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    contextMenuToggle: "翻译/原文",
    actionTitle: "Pi Browser Translation — 打开设置",
  }),
  [UI_LOCALES.ZH_TW]: Object.freeze({
    contextMenuToggle: "翻譯/原文",
    actionTitle: "Pi Browser Translation — 開啟設定",
  }),
  [UI_LOCALES.EN]: Object.freeze({
    contextMenuToggle: "Translate / Original",
    actionTitle: "Pi Browser Translation — Open Settings",
  }),
  [UI_LOCALES.JA]: Object.freeze({
    contextMenuToggle: "翻訳 / 原文",
    actionTitle: "Pi Browser Translation — 設定を開く",
  }),
  [UI_LOCALES.KO]: Object.freeze({
    contextMenuToggle: "번역 / 원문",
    actionTitle: "Pi Browser Translation — 설정 열기",
  }),
  [UI_LOCALES.FR]: Object.freeze({
    contextMenuToggle: "Traduire / Original",
    actionTitle: "Pi Browser Translation — Ouvrir les paramètres",
  }),
  [UI_LOCALES.RU]: Object.freeze({
    contextMenuToggle: "Перевести / Оригинал",
    actionTitle: "Pi Browser Translation — Открыть настройки",
  }),
  [UI_LOCALES.HI]: Object.freeze({
    contextMenuToggle: "अनुवाद / मूल",
    actionTitle: "Pi Browser Translation — सेटिंग्स खोलें",
  }),
});

export function getChromeUiMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return CHROME_UI_MESSAGES[resolved] ?? CHROME_UI_MESSAGES[DEFAULT_UI_LOCALE];
}
