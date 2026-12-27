import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  UI_LOCALES,
} from "./i18n-locales.js";

export const STUDY_SECTION_LABELS = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    structure: "结构",
    expressions: "关键词",
    parts: "构词",
    nuance: "用法",
    collocations: "搭配",
    example: "例句",
    related: "相关词",
  }),
  [UI_LOCALES.ZH_TW]: Object.freeze({
    structure: "結構",
    expressions: "關鍵詞",
    parts: "構詞",
    nuance: "用法",
    collocations: "搭配",
    example: "例句",
    related: "相關詞",
  }),
  [UI_LOCALES.EN]: Object.freeze({
    structure: "Structure",
    expressions: "Key Terms",
    parts: "Word Parts",
    nuance: "Usage",
    collocations: "Collocations",
    example: "Example",
    related: "Related",
  }),
  [UI_LOCALES.JA]: Object.freeze({
    structure: "構文",
    expressions: "重要表現",
    parts: "語構成",
    nuance: "用法",
    collocations: "連語",
    example: "例文",
    related: "関連語",
  }),
  [UI_LOCALES.KO]: Object.freeze({
    structure: "구조",
    expressions: "핵심 표현",
    parts: "구성",
    nuance: "쓰임",
    collocations: "연어",
    example: "예문",
    related: "관련어",
  }),
  [UI_LOCALES.FR]: Object.freeze({
    structure: "Structure",
    expressions: "Expressions",
    parts: "Formation",
    nuance: "Usage",
    collocations: "Collocations",
    example: "Exemple",
    related: "Associés",
  }),
  [UI_LOCALES.RU]: Object.freeze({
    structure: "Структура",
    expressions: "Выражения",
    parts: "Состав",
    nuance: "Употребление",
    collocations: "Сочетания",
    example: "Пример",
    related: "Связанные",
  }),
  [UI_LOCALES.HI]: Object.freeze({
    structure: "संरचना",
    expressions: "मुख्य पद",
    parts: "शब्द-रचना",
    nuance: "प्रयोग",
    collocations: "शब्द-युग्म",
    example: "उदाहरण",
    related: "संबंधित",
  }),
});

export function getStudySectionLabels(locale) {
  const resolved = normalizeUiLocale(locale);
  return (
    STUDY_SECTION_LABELS[resolved] ?? STUDY_SECTION_LABELS[DEFAULT_UI_LOCALE]
  );
}
