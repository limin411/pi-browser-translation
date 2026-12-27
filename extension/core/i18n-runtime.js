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

const CONTENT_MSG_KEYS = [
  "errorBannerTitleFatal",
  "errorBannerTitleTransient",
  "errorBannerOpenSettings",
  "errorBannerClose",
  "errorDefaultMessage",
  "streamDisconnected",
  "streamDisconnectedRetry",
  "selTitle",
  "selLoading",
  "selCopy",
  "selCopied",
  "selEmpty",
  "selSpeakTitle",
  "selSpeakLoading",
  "selSpeakPlaying",
  "selStop",
  "selSpeakEmpty",
];

const CONTENT_MSG_ROWS = {
  [UI_LOCALES.ZH_CN]: [
    "Pi 网页翻译已暂停",
    "Pi 网页翻译出错",
    "打开设置",
    "关闭",
    "翻译请求失败",
    "翻译连接已中断",
    "翻译连接已中断，请重试",
    "划词翻译",
    "正在翻译…",
    "复制",
    "已复制",
    "未检测到可翻译的选中文本",
    "划词朗读",
    "正在合成语音…",
    "正在朗读…",
    "停止",
    "未检测到可朗读的选中文本",
  ],
  [UI_LOCALES.ZH_TW]: [
    "Pi 網頁翻譯已暫停",
    "Pi 網頁翻譯發生錯誤",
    "開啟設定",
    "關閉",
    "翻譯請求失敗",
    "翻譯連線已中斷",
    "翻譯連線已中斷，請重試",
    "劃詞翻譯",
    "正在翻譯…",
    "複製",
    "已複製",
    "未偵測到可翻譯的選取文字",
    "劃詞朗讀",
    "正在合成語音…",
    "正在朗讀…",
    "停止",
    "未偵測到可朗讀的選取文字",
  ],
  [UI_LOCALES.EN]: [
    "Pi Web Translation Paused",
    "Pi Web Translation Error",
    "Open Settings",
    "Close",
    "Translation request failed.",
    "Translation connection interrupted.",
    "Translation connection interrupted. Please try again.",
    "Selection Translation",
    "Translating…",
    "Copy",
    "Copied",
    "No selected text to translate.",
    "Read Aloud",
    "Synthesizing speech…",
    "Reading aloud…",
    "Stop",
    "No selected text to read aloud.",
  ],
  [UI_LOCALES.JA]: [
    "Pi ウェブ翻訳を一時停止しました",
    "Pi ウェブ翻訳エラー",
    "設定を開く",
    "閉じる",
    "翻訳リクエストに失敗しました",
    "翻訳接続が中断されました",
    "翻訳接続が中断されました。もう一度お試しください",
    "選択翻訳",
    "翻訳中…",
    "コピー",
    "コピー済み",
    "翻訳できる選択テキストがありません",
    "選択読み上げ",
    "音声を合成中…",
    "読み上げ中…",
    "停止",
    "読み上げる選択テキストがありません",
  ],
  [UI_LOCALES.KO]: [
    "Pi 웹 번역 일시 중지됨",
    "Pi 웹 번역 오류",
    "설정 열기",
    "닫기",
    "번역 요청에 실패했습니다.",
    "번역 연결이 중단되었습니다.",
    "번역 연결이 중단되었습니다. 다시 시도해 주세요.",
    "선택 번역",
    "번역 중…",
    "복사",
    "복사됨",
    "번역할 선택 텍스트가 없습니다.",
    "선택 읽기",
    "음성 합성 중…",
    "읽는 중…",
    "중지",
    "읽을 선택 텍스트가 없습니다.",
  ],
  [UI_LOCALES.FR]: [
    "Traduction Web Pi en pause",
    "Erreur de traduction Web Pi",
    "Ouvrir les paramètres",
    "Fermer",
    "Échec de la requête de traduction.",
    "Connexion de traduction interrompue.",
    "Connexion de traduction interrompue. Veuillez réessayer.",
    "Traduction de la sélection",
    "Traduction…",
    "Copier",
    "Copié",
    "Aucun texte sélectionné à traduire.",
    "Lecture audio",
    "Synthèse vocale…",
    "Lecture en cours…",
    "Arrêter",
    "Aucun texte sélectionné à lire.",
  ],
  [UI_LOCALES.RU]: [
    "Веб-перевод Pi приостановлен",
    "Ошибка веб-перевода Pi",
    "Открыть настройки",
    "Закрыть",
    "Ошибка запроса перевода.",
    "Соединение перевода прервано.",
    "Соединение перевода прервано. Повторите попытку.",
    "Перевод выделения",
    "Перевод…",
    "Копировать",
    "Скопировано",
    "Нет выделенного текста для перевода.",
    "Озвучивание",
    "Синтез речи…",
    "Воспроизведение…",
    "Стоп",
    "Нет выделенного текста для озвучивания.",
  ],
  [UI_LOCALES.HI]: [
    "Pi वेब अनुवाद रोक दिया गया",
    "Pi वेब अनुवाद त्रुटि",
    "सेटिंग्स खोलें",
    "बंद करें",
    "अनुवाद अनुरोध विफल रहा।",
    "अनुवाद कनेक्शन बाधित हो गया।",
    "अनुवाद कनेक्शन बाधित हो गया। कृपया पुनः प्रयास करें।",
    "चयन अनुवाद",
    "अनुवाद हो रहा है…",
    "कॉपी करें",
    "कॉपी हो गया",
    "अनुवाद के लिए कोई चयनित पाठ नहीं है।",
    "पाठ वाचन",
    "आवाज़ तैयार हो रही है…",
    "पढ़ा जा रहा है…",
    "रोकें",
    "सुनने के लिए कोई चयनित पाठ नहीं है।",
  ],
};

export const CONTENT_MESSAGES = Object.freeze(
  Object.fromEntries(
    Object.entries(CONTENT_MSG_ROWS).map(([loc, vals]) => [
      loc,
      Object.freeze(
        Object.fromEntries(CONTENT_MSG_KEYS.map((k, i) => [k, vals[i]])),
      ),
    ]),
  ),
);

export function getContentMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return CONTENT_MESSAGES[resolved] ?? CONTENT_MESSAGES[DEFAULT_UI_LOCALE];
}
