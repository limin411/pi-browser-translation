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

export const CONTENT_MESSAGES = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    errorBannerTitleFatal: "Pi 网页翻译已暂停",
    errorBannerTitleTransient: "Pi 网页翻译出错",
    errorBannerOpenSettings: "打开设置",
    errorBannerClose: "关闭",
    errorDefaultMessage: "翻译请求失败",
    streamDisconnected: "翻译连接已中断",
    streamDisconnectedRetry: "翻译连接已中断，请重试",
    selTitle: "划词翻译",
    selLoading: "正在翻译…",
    selCopy: "复制",
    selCopied: "已复制",
    selEmpty: "未检测到可翻译的选中文本",
  }),
  [UI_LOCALES.ZH_TW]: Object.freeze({
    errorBannerTitleFatal: "Pi 網頁翻譯已暫停",
    errorBannerTitleTransient: "Pi 網頁翻譯發生錯誤",
    errorBannerOpenSettings: "開啟設定",
    errorBannerClose: "關閉",
    errorDefaultMessage: "翻譯請求失敗",
    streamDisconnected: "翻譯連線已中斷",
    streamDisconnectedRetry: "翻譯連線已中斷，請重試",
    selTitle: "劃詞翻譯",
    selLoading: "正在翻譯…",
    selCopy: "複製",
    selCopied: "已複製",
    selEmpty: "未偵測到可翻譯的選取文字",
  }),
  [UI_LOCALES.EN]: Object.freeze({
    errorBannerTitleFatal: "Pi Web Translation Paused",
    errorBannerTitleTransient: "Pi Web Translation Error",
    errorBannerOpenSettings: "Open Settings",
    errorBannerClose: "Close",
    errorDefaultMessage: "Translation request failed.",
    streamDisconnected: "Translation connection interrupted.",
    streamDisconnectedRetry:
      "Translation connection interrupted. Please try again.",
    selTitle: "Selection Translation",
    selLoading: "Translating…",
    selCopy: "Copy",
    selCopied: "Copied",
    selEmpty: "No selected text to translate.",
  }),
  [UI_LOCALES.JA]: Object.freeze({
    errorBannerTitleFatal: "Pi ウェブ翻訳を一時停止しました",
    errorBannerTitleTransient: "Pi ウェブ翻訳エラー",
    errorBannerOpenSettings: "設定を開く",
    errorBannerClose: "閉じる",
    errorDefaultMessage: "翻訳リクエストに失敗しました",
    streamDisconnected: "翻訳接続が中断されました",
    streamDisconnectedRetry: "翻訳接続が中断されました。もう一度お試しください",
    selTitle: "選択翻訳",
    selLoading: "翻訳中…",
    selCopy: "コピー",
    selCopied: "コピー済み",
    selEmpty: "翻訳できる選択テキストがありません",
  }),
  [UI_LOCALES.KO]: Object.freeze({
    errorBannerTitleFatal: "Pi 웹 번역 일시 중지됨",
    errorBannerTitleTransient: "Pi 웹 번역 오류",
    errorBannerOpenSettings: "설정 열기",
    errorBannerClose: "닫기",
    errorDefaultMessage: "번역 요청에 실패했습니다.",
    streamDisconnected: "번역 연결이 중단되었습니다.",
    streamDisconnectedRetry: "번역 연결이 중단되었습니다. 다시 시도해 주세요.",
    selTitle: "선택 번역",
    selLoading: "번역 중…",
    selCopy: "복사",
    selCopied: "복사됨",
    selEmpty: "번역할 선택 텍스트가 없습니다.",
  }),
  [UI_LOCALES.FR]: Object.freeze({
    errorBannerTitleFatal: "Traduction Web Pi en pause",
    errorBannerTitleTransient: "Erreur de traduction Web Pi",
    errorBannerOpenSettings: "Ouvrir les paramètres",
    errorBannerClose: "Fermer",
    errorDefaultMessage: "Échec de la requête de traduction.",
    streamDisconnected: "Connexion de traduction interrompue.",
    streamDisconnectedRetry:
      "Connexion de traduction interrompue. Veuillez réessayer.",
    selTitle: "Traduction de la sélection",
    selLoading: "Traduction…",
    selCopy: "Copier",
    selCopied: "Copié",
    selEmpty: "Aucun texte sélectionné à traduire.",
  }),
  [UI_LOCALES.RU]: Object.freeze({
    errorBannerTitleFatal: "Веб-перевод Pi приостановлен",
    errorBannerTitleTransient: "Ошибка веб-перевода Pi",
    errorBannerOpenSettings: "Открыть настройки",
    errorBannerClose: "Закрыть",
    errorDefaultMessage: "Ошибка запроса перевода.",
    streamDisconnected: "Соединение перевода прервано.",
    streamDisconnectedRetry: "Соединение перевода прервано. Повторите попытку.",
    selTitle: "Перевод выделения",
    selLoading: "Перевод…",
    selCopy: "Копировать",
    selCopied: "Скопировано",
    selEmpty: "Нет выделенного текста для перевода.",
  }),
  [UI_LOCALES.HI]: Object.freeze({
    errorBannerTitleFatal: "Pi वेब अनुवाद रोक दिया गया",
    errorBannerTitleTransient: "Pi वेब अनुवाद त्रुटि",
    errorBannerOpenSettings: "सेटिंग्स खोलें",
    errorBannerClose: "बंद करें",
    errorDefaultMessage: "अनुवाद अनुरोध विफल रहा।",
    streamDisconnected: "अनुवाद कनेक्शन बाधित हो गया।",
    streamDisconnectedRetry: "अनुवाद कनेक्शन बाधित हो गया। कृपया पुनः प्रयास करें।",
    selTitle: "चयन अनुवाद",
    selLoading: "अनुवाद हो रहा है…",
    selCopy: "कॉपी करें",
    selCopied: "कॉपी हो गया",
    selEmpty: "अनुवाद के लिए कोई चयनित पाठ नहीं है।",
  }),
});

export function getContentMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return CONTENT_MESSAGES[resolved] ?? CONTENT_MESSAGES[DEFAULT_UI_LOCALE];
}
