import { describe, expect, test } from "bun:test";
import {
  CONTEXT_MENU_IDS,
  initBackgroundApp,
} from "../extension/core/background-app.js";
import { initContentApp } from "../extension/core/content-app.js";
import {
  shouldTranslateElement,
  splitLongSegment,
} from "../extension/core/dom-extractor.js";
import {
  CHROME_UI_MESSAGES,
  CONTENT_MESSAGES,
  ERROR_TEMPLATES,
  OPTIONS_MESSAGES,
  resolveSelectableTargetLang,
  resolveUiLocale,
  STUDY_SECTION_LABELS,
  SUPPORTED_UI_LOCALES,
  TARGET_LANGUAGE_ENTRIES,
} from "../extension/core/i18n.js";
import { MESSAGE_TYPES } from "../extension/core/protocol.js";
import { ERROR_BANNER_CLASS } from "../extension/core/renderer.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import {
  createMockAdapter,
  makeTextElement,
  waitFor,
} from "./fixtures/mock-adapter.ts";

describe("8-language full-stack i18n offline tests", () => {
  test("8-language i18n parity: all locale tables match keys, align context menus, prefilter scripts cleanly, and localize runtime surfaces", async () => {
    expect(SUPPORTED_UI_LOCALES).toEqual([
      "zh-CN",
      "zh-TW",
      "en",
      "ja",
      "ko",
      "fr",
      "ru",
      "hi",
    ]);
    expect(TARGET_LANGUAGE_ENTRIES.map((entry) => entry.value)).toEqual([
      "Simplified Chinese",
      "Traditional Chinese",
      "English",
      "Japanese",
      "Korean",
      "French",
      "Russian",
      "Hindi",
    ]);

    for (const entry of TARGET_LANGUAGE_ENTRIES) {
      expect(resolveUiLocale(entry.value)).toBe(entry.locale);
      expect(resolveUiLocale(entry.nativeLabel)).toBe(entry.locale);
      expect(resolveSelectableTargetLang(entry.value)).toBe(entry.value);
    }

    const baseErrorKeys = Object.keys(ERROR_TEMPLATES["zh-CN"]).sort();
    const baseContentKeys = Object.keys(CONTENT_MESSAGES["zh-CN"]).sort();
    const baseStudyLabelKeys = Object.keys(
      STUDY_SECTION_LABELS["zh-CN"],
    ).sort();
    const baseChromeUiKeys = Object.keys(CHROME_UI_MESSAGES["zh-CN"]).sort();
    const baseOptionsKeys = Object.keys(OPTIONS_MESSAGES["zh-CN"]).sort();
    const baseThinkingModeKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].customThinkingModes,
    ).sort();
    const baseProviderGroupKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].providerGroups,
    ).sort();
    const baseCustomProviderKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].customProviders,
    ).sort();
    const baseUrlOverrideKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].providerBaseUrlOverrides,
    ).sort();

    for (const locale of SUPPORTED_UI_LOCALES) {
      const errors = ERROR_TEMPLATES[locale];
      const content = CONTENT_MESSAGES[locale];
      const chromeUi = CHROME_UI_MESSAGES[locale];
      const opts = OPTIONS_MESSAGES[locale];

      expect(Object.keys(errors).sort()).toEqual(baseErrorKeys);
      for (const fn of Object.values(errors)) {
        const rendered = fn({
          provider: "deepseek",
          label: "deepseek/deepseek-chat",
          detail: "401",
          max: 2000,
        });
        expect(typeof rendered).toBe("string");
        expect(rendered.trim().length).toBeGreaterThan(0);
        expect(rendered).not.toContain("undefined");
      }

      expect(Object.keys(content).sort()).toEqual(baseContentKeys);
      for (const val of Object.values(content)) {
        expect(typeof val).toBe("string");
        expect(val.trim().length).toBeGreaterThan(0);
      }

      const studyLabels = STUDY_SECTION_LABELS[locale];
      expect(Object.keys(studyLabels).sort()).toEqual(baseStudyLabelKeys);
      for (const val of Object.values(studyLabels)) {
        expect(typeof val).toBe("string");
        expect(val.trim().length).toBeGreaterThan(0);
        if (["en", "ko", "fr", "ru", "hi"].includes(locale)) {
          expect(/[\u4e00-\u9fff]/.test(val)).toBe(false);
        }
      }

      expect(Object.keys(chromeUi).sort()).toEqual(baseChromeUiKeys);
      expect(typeof chromeUi.contextMenuSpeakSelection).toBe("string");
      expect(chromeUi.contextMenuSpeakSelection.trim().length).toBeGreaterThan(
        0,
      );
      if (["en", "ko", "fr", "ru", "hi"].includes(locale)) {
        expect(/[\u4e00-\u9fff]/.test(chromeUi.contextMenuSpeakSelection)).toBe(
          false,
        );
      }
      expect(opts.guideMenuItem).toBe(chromeUi.contextMenuToggle);
      expect(opts.guideMockItem).toBe(chromeUi.contextMenuToggle);

      expect(Object.keys(opts).sort()).toEqual(baseOptionsKeys);
      expect(Object.keys(opts.customThinkingModes).sort()).toEqual(
        baseThinkingModeKeys,
      );
      expect(Object.keys(opts.providerGroups).sort()).toEqual(
        baseProviderGroupKeys,
      );
      expect(Object.keys(opts.customProviders).sort()).toEqual(
        baseCustomProviderKeys,
      );
      expect(Object.keys(opts.providerBaseUrlOverrides).sort()).toEqual(
        baseUrlOverrideKeys,
      );

      // Non-CJK locales must not leak Han characters across strings, template functions, or nested objects.
      if (["en", "ko", "fr", "ru", "hi"].includes(locale)) {
        const checkNoHan = (val: unknown, label: string) => {
          if (typeof val === "string") {
            expect(/[\u4e00-\u9fff]/.test(val), `${locale}.${label}`).toBe(
              false,
            );
          } else if (typeof val === "function") {
            const sample = String(val("A", "B", "C", "D"));
            expect(/[\u4e00-\u9fff]/.test(sample), `${locale}.${label}()`).toBe(
              false,
            );
          } else if (val && typeof val === "object") {
            for (const [subKey, subVal] of Object.entries(val)) {
              checkNoHan(subVal, `${label}.${subKey}`);
            }
          }
        };
        for (const [key, value] of Object.entries(opts)) {
          if (key === "targetLangHelp") {
            continue;
          }
          checkNoHan(value, key);
        }
      }

      // Verify Chrome MV3 `_locales/*/messages.json` parity with `CHROME_UI_MESSAGES`.
      const chromeLocDir = locale.replace("-", "_");
      const manifestMsgFile = new URL(
        `../extension/adapters/chrome/_locales/${chromeLocDir}/messages.json`,
        import.meta.url,
      );
      const manifestMessages = await Bun.file(manifestMsgFile).json();
      expect(manifestMessages.actionTitle?.message).toBe(chromeUi.actionTitle);
      expect(
        manifestMessages.extDescription?.message?.trim().length,
      ).toBeGreaterThan(0);
      if (["en", "ko", "fr", "ru", "hi"].includes(locale)) {
        expect(
          /[\u4e00-\u9fff]/.test(manifestMessages.actionTitle.message),
        ).toBe(false);
        expect(
          /[\u4e00-\u9fff]/.test(manifestMessages.extDescription.message),
        ).toBe(false);
      }
    }

    // Multi-script DOM prefilter: distinguishes SC vs TC, Japanese, Korean, Russian, and Hindi cleanly.
    const doc = createDomStub();
    const simpZh = makeTextElement(
      doc,
      "这是一个完全由简体中文组成的段落内容用于测试跳过规则",
    );
    const tradZh = makeTextElement(
      doc,
      "這是一個完全由繁體中文組成的段落內容用於測試跳過規則",
    );
    const jaPara = makeTextElement(
      doc,
      "これは日本語の段落テストです。翻訳を自動的にスキップします。",
    );
    const koPara = makeTextElement(
      doc,
      "이것은 한국어 문단 테스트입니다. 번역을 자동으로 건너뜁니다.",
    );
    const ruPara = makeTextElement(
      doc,
      "Это тестовый абзац на русском языке для проверки фильтра пропуска.",
    );
    const ukPara = makeTextElement(
      doc,
      "Це тестовий абзац українською мовою, який містить специфічні літери.",
    );
    const hiPara = makeTextElement(
      doc,
      "यह हिंदी भाषा का एक परीक्षण अनुच्छेद है जो स्वचालित रूप से छोड़ा जाएगा।",
    );
    const frPara = makeTextElement(
      doc,
      "Ceci est un paragraphe de test en français qui reste géré par le modèle.",
    );

    expect(
      shouldTranslateElement(simpZh, { targetLang: "Simplified Chinese" }),
    ).toBe(false);
    expect(
      shouldTranslateElement(simpZh, { targetLang: "Traditional Chinese" }),
    ).toBe(true);
    expect(
      shouldTranslateElement(tradZh, { targetLang: "Traditional Chinese" }),
    ).toBe(false);
    expect(
      shouldTranslateElement(tradZh, { targetLang: "Simplified Chinese" }),
    ).toBe(true);
    expect(shouldTranslateElement(jaPara, { targetLang: "Japanese" })).toBe(
      false,
    );
    expect(
      shouldTranslateElement(jaPara, { targetLang: "Simplified Chinese" }),
    ).toBe(true);
    expect(
      shouldTranslateElement(jaPara, { targetLang: "Traditional Chinese" }),
    ).toBe(true);
    expect(shouldTranslateElement(simpZh, { targetLang: "Japanese" })).toBe(
      true,
    );
    expect(shouldTranslateElement(koPara, { targetLang: "Korean" })).toBe(
      false,
    );
    expect(shouldTranslateElement(koPara, { targetLang: "English" })).toBe(
      true,
    );
    expect(shouldTranslateElement(ruPara, { targetLang: "Russian" })).toBe(
      false,
    );
    expect(shouldTranslateElement(ukPara, { targetLang: "Russian" })).toBe(
      true,
    );
    expect(shouldTranslateElement(ruPara, { targetLang: "English" })).toBe(
      true,
    );
    expect(shouldTranslateElement(hiPara, { targetLang: "Hindi" })).toBe(false);
    expect(shouldTranslateElement(hiPara, { targetLang: "English" })).toBe(
      true,
    );
    expect(shouldTranslateElement(frPara, { targetLang: "French" })).toBe(true);

    // splitLongSegment honors Hindi Devanagari danda sentence boundary.
    const hiSentence = "यह हिंदी का एक लंबा वाक्य है। ";
    const longHi = hiSentence.repeat(140);
    const hiChunks = splitLongSegment(longHi, 3000);
    expect(hiChunks.length).toBeGreaterThan(1);
    expect(hiChunks.join("")).toBe(longHi);
    expect(hiChunks[0].trimEnd().endsWith("।")).toBe(true);

    // Background-app dynamically localizes context menu, action title, and TRANSLATE_BATCH errors.
    const bgMock = createMockAdapter({
      provider: "",
      model: "",
      apiKey: "",
      baseUrl: "",
      targetLang: "Japanese",
    });
    const bg = initBackgroundApp(bgMock.adapter);
    await bgMock.listeners.installed[0]();
    expect(bgMock.calls.menuSetups[0][0].title).toBe("翻訳 / 原文");
    expect(bgMock.calls.actionTitles[0]).toBe(
      "Pi Browser Translation — 設定を開く",
    );

    const jaErr = await bgMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(jaErr.ok).toBe(false);
    expect(jaErr.code).toBe("MODEL_NOT_CONFIGURED");
    expect(jaErr.error).toContain("プロバイダーとモデル");

    await bgMock.adapter.storage.set({ targetLang: "French" });
    await waitFor(() => bgMock.calls.menuUpdates.length >= 2);
    expect(bgMock.calls.menuUpdates.slice(-2)).toEqual([
      {
        id: CONTEXT_MENU_IDS.TOGGLE,
        title: "Traduire / Original",
      },
      {
        id: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
        title: "Traduire la sélection",
      },
    ]);
    expect(bgMock.calls.actionTitles.at(-1)).toBe(
      "Pi Browser Translation — Ouvrir les paramètres",
    );

    // Enabling TTS includes SPEAK_SELECTION and updates its title on locale switch.
    await bgMock.adapter.storage.set({ ttsEnabled: true });
    await waitFor(
      () =>
        bgMock.calls.menuSetups.length >= 2 &&
        bgMock.calls.menuSetups.at(-1).length === 3,
    );
    expect(bgMock.calls.menuSetups.at(-1)[2]).toEqual({
      id: CONTEXT_MENU_IDS.SPEAK_SELECTION,
      title: "Lire la sélection",
      contexts: ["selection"],
    });
    const updatesBeforeRu = bgMock.calls.menuUpdates.length;
    await bgMock.adapter.storage.set({ targetLang: "Russian" });
    await waitFor(() => bgMock.calls.menuUpdates.length >= updatesBeforeRu + 3);
    expect(bgMock.calls.menuUpdates.slice(-3)).toEqual([
      {
        id: CONTEXT_MENU_IDS.TOGGLE,
        title: "Перевести / Оригинал",
      },
      {
        id: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
        title: "Перевести выделенный текст",
      },
      {
        id: CONTEXT_MENU_IDS.SPEAK_SELECTION,
        title: "Озвучить выделенный текст",
      },
    ]);
    await bgMock.adapter.storage.set({ targetLang: "French" });
    await waitFor(() => bgMock.calls.menuUpdates.length >= updatesBeforeRu + 6);

    const frErr = await bgMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(frErr.ok).toBe(false);
    expect(frErr.error).toContain("fournisseur et un modèle IA");
    bg.destroy();

    // Content-app & renderer localize in-page error banner based on configured targetLang.
    const contentDoc = createDomStub();
    makeTextElement(
      contentDoc,
      "A long enough English paragraph to trigger translation.",
    );
    const contentMock = createMockAdapter(
      { targetLang: "Korean" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: false,
              code: "MODEL_NOT_CONFIGURED",
              error: ERROR_TEMPLATES.ko.modelNotConfigured(),
            };
          }
          return { ok: true };
        },
      },
    );
    const contentCtrl = initContentApp(contentMock.adapter, contentDoc);
    await contentCtrl.ready;
    contentCtrl.toggle();
    await waitFor(
      () => contentDoc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null,
    );
    const koBannerText = contentDoc.querySelector(
      `.${ERROR_BANNER_CLASS}`,
    )!.textContent;
    expect(koBannerText).toContain("Pi 웹 번역 일시 중지됨");
    expect(koBannerText).toContain("설정 열기");
    expect(koBannerText).toContain("닫기");
    contentCtrl.destroy();
  });
});
