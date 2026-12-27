import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  UI_LOCALES,
} from "./i18n-runtime.js";

export const CHROME_UI_MESSAGES = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    contextMenuToggle: "翻译/原文",
    contextMenuTranslateSelection: "翻译选中文本",
    actionTitle: "Pi Browser Translation — 打开设置",
  }),
  [UI_LOCALES.ZH_TW]: Object.freeze({
    contextMenuToggle: "翻譯/原文",
    contextMenuTranslateSelection: "翻譯選取文字",
    actionTitle: "Pi Browser Translation — 開啟設定",
  }),
  [UI_LOCALES.EN]: Object.freeze({
    contextMenuToggle: "Translate / Original",
    contextMenuTranslateSelection: "Translate Selection",
    actionTitle: "Pi Browser Translation — Open Settings",
  }),
  [UI_LOCALES.JA]: Object.freeze({
    contextMenuToggle: "翻訳 / 原文",
    contextMenuTranslateSelection: "選択テキストを翻訳",
    actionTitle: "Pi Browser Translation — 設定を開く",
  }),
  [UI_LOCALES.KO]: Object.freeze({
    contextMenuToggle: "번역 / 원문",
    contextMenuTranslateSelection: "선택한 텍스트 번역",
    actionTitle: "Pi Browser Translation — 설정 열기",
  }),
  [UI_LOCALES.FR]: Object.freeze({
    contextMenuToggle: "Traduire / Original",
    contextMenuTranslateSelection: "Traduire la sélection",
    actionTitle: "Pi Browser Translation — Ouvrir les paramètres",
  }),
  [UI_LOCALES.RU]: Object.freeze({
    contextMenuToggle: "Перевести / Оригинал",
    contextMenuTranslateSelection: "Перевести выделенный текст",
    actionTitle: "Pi Browser Translation — Открыть настройки",
  }),
  [UI_LOCALES.HI]: Object.freeze({
    contextMenuToggle: "अनुवाद / मूल",
    contextMenuTranslateSelection: "चयनित पाठ का अनुवाद करें",
    actionTitle: "Pi Browser Translation — सेटिंग्स खोलें",
  }),
});

export function getChromeUiMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return CHROME_UI_MESSAGES[resolved] ?? CHROME_UI_MESSAGES[DEFAULT_UI_LOCALE];
}
