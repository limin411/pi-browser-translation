import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  UI_LOCALES,
} from "./i18n-locales.js";

export const STUDY_SECTION_LABELS = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    senses: "核心义",
    structure: "结构",
    expressions: "关键词",
    parts: "构词",
    nuance: "用法",
    collocations: "搭配",
    example: "例句",
    related: "近反义词 / 相关词",
  }),
  [UI_LOCALES.ZH_TW]: Object.freeze({
    senses: "核心義",
    structure: "結構",
    expressions: "關鍵詞",
    parts: "構詞",
    nuance: "用法",
    collocations: "搭配",
    example: "例句",
    related: "近反義詞 / 相關詞",
  }),
  [UI_LOCALES.EN]: Object.freeze({
    senses: "Senses",
    structure: "Structure",
    expressions: "Key Terms",
    parts: "Word Parts",
    nuance: "Usage",
    collocations: "Collocations",
    example: "Example",
    related: "Synonyms & Related",
  }),
  [UI_LOCALES.JA]: Object.freeze({
    senses: "語義",
    structure: "構文",
    expressions: "重要表現",
    parts: "語構成",
    nuance: "用法",
    collocations: "連語",
    example: "例文",
    related: "類義語・関連語",
  }),
  [UI_LOCALES.KO]: Object.freeze({
    senses: "핵심 의미",
    structure: "구조",
    expressions: "핵심 표현",
    parts: "구성",
    nuance: "쓰임",
    collocations: "연어",
    example: "예문",
    related: "유의어·관련어",
  }),
  [UI_LOCALES.FR]: Object.freeze({
    senses: "Sens",
    structure: "Structure",
    expressions: "Expressions",
    parts: "Formation",
    nuance: "Usage",
    collocations: "Collocations",
    example: "Exemple",
    related: "Synonymes et associés",
  }),
  [UI_LOCALES.RU]: Object.freeze({
    senses: "Значения",
    structure: "Структура",
    expressions: "Выражения",
    parts: "Состав",
    nuance: "Употребление",
    collocations: "Сочетания",
    example: "Пример",
    related: "Синонимы и родственные",
  }),
  [UI_LOCALES.HI]: Object.freeze({
    senses: "अर्थ",
    structure: "संरचना",
    expressions: "मुख्य पद",
    parts: "शब्द-रचना",
    nuance: "प्रयोग",
    collocations: "शब्द-युग्म",
    example: "उदाहरण",
    related: "पर्यायवाची और संबंधित",
  }),
});

export function getStudySectionLabels(locale) {
  const resolved = normalizeUiLocale(locale);
  return (
    STUDY_SECTION_LABELS[resolved] ?? STUDY_SECTION_LABELS[DEFAULT_UI_LOCALE]
  );
}
