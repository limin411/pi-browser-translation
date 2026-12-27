import { describe, expect, test } from "bun:test";
import {
  CONTEXT_MENU_IDS,
  initBackgroundApp,
} from "../extension/core/background-app.js";
import {
  matchTargetLangLocale,
  resolveUiLocale,
} from "../extension/core/i18n.js";
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  CUSTOM_PROVIDERS,
  DISPLAY_MODES,
  MESSAGE_TYPES,
  validateAiConfig,
  validateTargetLang,
} from "../extension/core/protocol.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import { createMockAdapter, waitFor } from "./fixtures/mock-adapter.ts";

describe("background-app & options-app offline tests", () => {
  test("background-app builds streamlined right-click menu, reads latest AI config per batch, and handles TEST_CONNECTION", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });

    const seenConfigs: string[] = [];
    const background = initBackgroundApp(mock.adapter, {
      translator: {
        async translateItems({ aiConfig, items }) {
          seenConfigs.push(`${aiConfig.provider}/${aiConfig.model}`);
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            items: items.map((item) => ({
              id: item.id,
              t: `[${aiConfig.model}] ${item.t}`,
            })),
          };
        },
      },
    });

    await mock.listeners.installed[0]();
    expect(mock.calls.menuSetups[0]).toEqual([
      {
        id: CONTEXT_MENU_IDS.TOGGLE,
        title: "翻译/原文",
        contexts: ["page", "link"],
      },
      {
        id: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
        title: "翻译选中文本",
        contexts: ["selection"],
      },
    ]);

    await mock.listeners.menuClicked[0](
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 42 },
    );
    await mock.listeners.menuClicked[0](
      {
        menuItemId: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
        selectionText: "Selected word",
      },
      { id: 42 },
    );
    expect(mock.calls.tabMessages).toEqual([
      { tabId: 42, type: MESSAGE_TYPES.TOGGLE_TRANSLATE },
      {
        tabId: 42,
        type: MESSAGE_TYPES.TRANSLATE_SELECTION,
        selectionText: "Selected word",
      },
    ]);

    const msgHandler = mock.listeners.message[0];
    const resA = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(resA.ok).toBe(true);
    expect(resA.translations).toEqual(["[deepseek-flash] Hello world"]);

    // Updating AI config immediately takes effect on the next batch.
    await mock.adapter.storage.set({
      provider: CUSTOM_PROVIDERS.OPENAI,
      model: "qwen2.5:14b",
      apiKey: "",
      baseUrl: "http://127.0.0.1:11434/v1",
    });

    const resB = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(resB.ok).toBe(true);
    expect(resB.translations).toEqual(["[qwen2.5:14b] Hello world"]);
    expect(seenConfigs).toEqual([
      "deepseek/deepseek-flash",
      "custom-openai/qwen2.5:14b",
    ]);

    // Updating displayMode does not touch context menus (configured solely in options page).
    await mock.adapter.storage.set({ displayMode: DISPLAY_MODES.REPLACE });
    expect(mock.calls.menuUpdates).toEqual([]);

    // TEST_CONNECTION runs connectivity test cleanly.
    const ping = await msgHandler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-test",
        baseUrl: "",
      },
      targetLang: "Simplified Chinese",
    });
    expect(ping.ok).toBe(true);
    expect(ping.sample).toBe("[deepseek-flash] Hello, world!");

    // Clearing config blocks translation with MODEL_NOT_CONFIGURED.
    await mock.adapter.storage.set({
      provider: "",
      model: "",
      apiKey: "",
      baseUrl: "",
    });
    const blocked = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Blocked"],
    });
    expect(blocked).toMatchObject({ ok: false, code: "MODEL_NOT_CONFIGURED" });

    // Consecutive reads reuse cached config until storage.onChanged fires.
    await mock.adapter.storage.set({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-cached",
      baseUrl: "",
    });
    const getsBefore = mock.calls.storageGet.length;
    await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Cache check 1"],
    });
    await msgHandler({
      type: MESSAGE_TYPES.CACHE_LOOKUP,
      texts: ["Cache check 1"],
    });
    await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Cache check 2"],
    });
    expect(mock.calls.storageGet.length - getsBefore).toBe(1);

    await mock.adapter.storage.set({ model: "deepseek-v3" });
    await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Cache check 3"],
    });
    expect(mock.calls.storageGet.length - getsBefore).toBe(2);

    background.destroy();
  });

  test("options-app manages single AI config via custom searchable pickers, collapsible baseUrl, tab nav, testing, and preference sync", async () => {
    const mock = createMockAdapter(
      {
        provider: "",
        model: "",
        apiKey: "",
        baseUrl: "",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        extensionVersion: "0.1.0",
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TEST_CONNECTION) {
            return {
              ok: true,
              latencyMs: 120,
              sample: "你好，世界！",
              thinkingLevel: "off",
            };
          }
          return { ok: true };
        },
      },
    );

    const doc = createDomStub();
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;

    expect(doc.querySelectorAll("select").length).toBe(0);
    expect(doc.getElementById("ext-version-badge")!.textContent).toBe("v0.1.0");
    expect(doc.getElementById("ai-status-pill")!.dataset.tone).toBe("warn");
    expect(ctrl.getActiveSection()).toBe("ai");
    expect(doc.getElementById("ai-section")!.hidden).toBe(false);
    expect(doc.getElementById("preferences-section")!.hidden).toBe(true);
    expect(doc.getElementById("guide-section")!.hidden).toBe(true);
    expect(ctrl.isBaseUrlExpanded()).toBe(false);

    // Top segmented navigation switches visible section cleanly.
    ctrl.switchSection("preferences");
    expect(ctrl.getActiveSection()).toBe("preferences");
    expect(doc.getElementById("ai-section")!.hidden).toBe(true);
    expect(doc.getElementById("preferences-section")!.hidden).toBe(false);

    ctrl.switchSection("guide");
    expect(ctrl.getActiveSection()).toBe("guide");
    expect(doc.getElementById("guide-section")!.hidden).toBe(false);

    ctrl.switchSection("ai");
    expect(doc.getElementById("ai-section")!.hidden).toBe(false);

    // Save blocked when fields missing.
    const badSave = await ctrl.saveConfig();
    expect(badSave.ok).toBe(false);

    // Open custom provider picker, search, and select DeepSeek.
    const providerTrigger = doc.getElementById("provider-picker-trigger")!;
    providerTrigger.click();
    expect(
      doc.getElementById("provider-picker")!.getAttribute("data-open"),
    ).toBe("true");
    const providerSearch = doc.getElementById("provider-picker-search")!;
    providerSearch.value = "deepseek";
    providerSearch.dispatchEvent({ type: "input" });
    const deepseekOpt = doc.querySelector(
      '#provider-picker [data-option-value="deepseek"]',
    )!;
    expect(deepseekOpt).not.toBeNull();
    deepseekOpt.click();
    expect(
      doc.getElementById("provider-picker")!.getAttribute("data-value"),
    ).toBe("deepseek");
    expect(
      doc.getElementById("provider-picker")!.getAttribute("data-open"),
    ).toBe("false");

    // Open custom model picker, search, and select deepseek-flash via Enter.
    const modelTrigger = doc.getElementById("model-picker-trigger")!;
    modelTrigger.click();
    const modelSearch = doc.getElementById("model-picker-search")!;
    modelSearch.value = "deepseek-flash";
    modelSearch.dispatchEvent({ type: "input" });
    modelSearch.dispatchEvent({ type: "keydown", key: "Enter" } as any);
    expect(doc.getElementById("model-picker")!.getAttribute("data-value")).toBe(
      "deepseek-flash",
    );

    doc.getElementById("apikey-input")!.value = "sk-deepseek-key";

    const testRes = await ctrl.testConnection();
    expect(testRes.ok).toBe(true);
    expect(doc.getElementById("test-result")!.textContent).toContain(
      "你好，世界！",
    );

    const saved1 = await ctrl.saveConfig();
    expect(saved1.ok).toBe(true);
    expect(mock.store.provider).toBe("deepseek");
    expect(mock.store.model).toBe("deepseek-flash");
    expect(doc.getElementById("ai-status-pill")!.dataset.tone).toBe("ok");

    // Edit unsaved draft then revert to saved values.
    ctrl.setProvider(CUSTOM_PROVIDERS.OPENAI);
    expect(ctrl.isBaseUrlExpanded()).toBe(true);
    expect(doc.getElementById("model-picker")!.hidden).toBe(true);
    expect(doc.getElementById("custom-model-input")!.hidden).toBe(false);
    doc.getElementById("custom-model-input")!.value = "qwen2.5:14b";
    ctrl.resetAiFormToSaved();
    expect(
      doc.getElementById("provider-picker")!.getAttribute("data-value"),
    ).toBe("deepseek");
    expect(doc.getElementById("model-picker")!.getAttribute("data-value")).toBe(
      "deepseek-flash",
    );
    expect(ctrl.isBaseUrlExpanded()).toBe(false);

    // Inline custom model creation on built-in provider via search.
    modelTrigger.click();
    modelSearch.value = "deepseek-custom-preview";
    modelSearch.dispatchEvent({ type: "input" });
    const createOpt = doc.querySelector(
      '#model-picker [data-custom-create="true"]',
    )!;
    expect(createOpt).not.toBeNull();
    createOpt.click();
    expect(doc.getElementById("custom-model-input")!.hidden).toBe(false);
    expect(doc.getElementById("custom-model-input")!.value).toBe(
      "deepseek-custom-preview",
    );

    // Save custom keyless Ollama endpoint.
    ctrl.setProvider(CUSTOM_PROVIDERS.OPENAI);
    doc.getElementById("custom-model-input")!.value = "qwen2.5:14b";
    doc.getElementById("apikey-input")!.value = "";
    doc.getElementById("baseurl-input")!.value = "http://127.0.0.1:11434/v1";
    const saved2 = await ctrl.saveConfig();
    expect(saved2.ok).toBe(true);
    expect(mock.store.provider).toBe(CUSTOM_PROVIDERS.OPENAI);
    expect(mock.store.model).toBe("qwen2.5:14b");
    expect(mock.store.baseUrl).toBe("http://127.0.0.1:11434/v1");

    // Global preferences save (strict binary target language selector).
    doc.getElementById("display-mode-replace")!.checked = true;
    doc.getElementById("display-mode-bilingual")!.checked = false;
    doc.getElementById("target-lang-en")!.checked = true;
    const prefsRes = await ctrl.savePreferences();
    expect(prefsRes.ok).toBe(true);
    expect(mock.store.displayMode).toBe(DISPLAY_MODES.REPLACE);
    expect(mock.store.targetLang).toBe("English");

    ctrl.destroy();
  });

  test("options-app switches UI locale only after saving preferences and localizes validation and TEST_CONNECTION errors", async () => {
    expect(resolveUiLocale("Simplified Chinese")).toBe("zh-CN");
    expect(resolveUiLocale("简体中文")).toBe("zh-CN");
    expect(resolveUiLocale("zh-CN")).toBe("zh-CN");
    expect(resolveUiLocale("Traditional Chinese")).toBe("zh-TW");
    expect(resolveUiLocale("繁體中文")).toBe("zh-TW");
    expect(resolveUiLocale("zh-HK")).toBe("zh-TW");
    expect(resolveUiLocale("Japanese")).toBe("ja");
    expect(resolveUiLocale("日本語")).toBe("ja");
    expect(resolveUiLocale("Korean")).toBe("ko");
    expect(resolveUiLocale("한국어")).toBe("ko");
    expect(resolveUiLocale("French")).toBe("fr");
    expect(resolveUiLocale("Français")).toBe("fr");
    expect(resolveUiLocale("Russian")).toBe("ru");
    expect(resolveUiLocale("Русский")).toBe("ru");
    expect(resolveUiLocale("Hindi")).toBe("hi");
    expect(resolveUiLocale("हिन्दी")).toBe("hi");
    expect(resolveUiLocale("印地语")).toBe("hi");
    expect(resolveUiLocale("印度语")).toBe("hi");
    expect(resolveUiLocale("German")).toBe("zh-CN");
    expect(matchTargetLangLocale("German")).toBeNull();
    expect(resolveUiLocale("")).toBe("zh-CN");
    expect(resolveUiLocale(undefined)).toBe("zh-CN");
    expect(resolveUiLocale("English")).toBe("en");
    expect(resolveUiLocale("english")).toBe("en");
    expect(resolveUiLocale("English (US)")).toBe("en");
    expect(resolveUiLocale("en")).toBe("en");
    expect(resolveUiLocale("en-US")).toBe("en");
    expect(resolveUiLocale("英文")).toBe("en");
    expect(resolveUiLocale("英语")).toBe("en");

    expect(validateAiConfig({}, { locale: "en" }).error).toContain(
      "configure an AI provider",
    );
    expect(validateTargetLang("bad\nlang", { locale: "en" }).error).toContain(
      "Invalid target language",
    );

    const mock = createMockAdapter(
      {
        provider: "minimax-cn",
        model: "MiniMax-M3.1-Flash",
        apiKey: "sk-key",
        baseUrl: "",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TEST_CONNECTION) {
            return {
              ok: msg.locale !== "en",
              code: msg.locale === "en" ? "AUTH_ERROR" : undefined,
              latencyMs: 88,
              thinkingLevel: "low",
              sample: msg.locale === "en" ? undefined : "你好",
              error:
                msg.locale === "en"
                  ? "Authentication failed for model minimax-cn/MiniMax-M3.1-Flash."
                  : undefined,
            };
          }
          return { ok: true };
        },
      },
    );

    const doc = createDomStub();
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;

    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(doc.documentElement.getAttribute("lang")).toBe("zh-CN");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("保存设置");
    expect(
      doc.getElementById("ai-status-text")?.textContent ??
        doc.getElementById("ai-status-pill")!.textContent,
    ).toContain("已就绪");

    // Selecting English radio without saving preferences must NOT switch the page language yet.
    expect(doc.getElementById("target-lang-input")).toBeNull();
    const langZhRadio = doc.getElementById("target-lang-zh-cn")!;
    const langEnRadio = doc.getElementById("target-lang-en")!;
    expect(langZhRadio.checked).toBe(true);
    expect(langEnRadio.checked).toBe(false);
    langEnRadio.click();
    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("保存设置");

    // Test connection before saving preferences sends the active saved locale (zh-CN).
    await ctrl.testConnection();
    const firstTestMsg = mock.calls.backgroundMessages.at(-1);
    expect(firstTestMsg.locale).toBe("zh-CN");
    expect(doc.getElementById("test-result")!.textContent).toContain(
      "连接成功",
    );

    // Save preferences -> switches to English immediately.
    const savedEn = await ctrl.savePreferences();
    expect(savedEn.ok).toBe(true);
    expect(ctrl.getLocale()).toBe("en");
    expect(doc.documentElement.getAttribute("lang")).toBe("en");
    expect((doc as any).title).toBe("Pi Browser Translation — Settings");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "Save Settings",
    );
    expect(doc.getElementById("test-connection-btn")!.textContent).toBe(
      "Test Connection",
    );
    expect(doc.getElementById("reset-config-btn")!.textContent).toBe(
      "Discard Changes",
    );
    expect(doc.getElementById("save-prefs-btn")!.textContent).toBe(
      "Save Preferences",
    );
    expect(doc.getElementById("prefs-status")!.textContent).toBe(
      "Preferences saved",
    );
    expect(doc.getElementById("ai-status-pill")!.textContent).toContain(
      "Ready",
    );
    expect(doc.getElementById("thinking-info")!.textContent).toContain(
      "Lowest thinking level",
    );
    expect(doc.getElementById("apikey-hint")!.textContent).toContain(
      "Stored locally",
    );

    // Provider picker updates label overrides and group labels in English.
    doc.getElementById("provider-picker-trigger")!.click();
    const zaiOpt = doc.querySelector(
      '#provider-picker [data-option-value="zai-coding-cn"]',
    )!;
    expect(zaiOpt.textContent).toContain("Z.AI Coding CN (Zhipu)");
    expect(
      doc.getElementById("provider-picker-search")!.getAttribute("placeholder"),
    ).toContain("Search providers");
    doc.getElementById("provider-picker-trigger")!.click();

    // Test connection sends locale: "en" and displays English error copy.
    await ctrl.testConnection();
    const secondTestMsg = mock.calls.backgroundMessages.at(-1);
    expect(secondTestMsg.locale).toBe("en");
    expect(doc.getElementById("test-result")!.textContent).toContain(
      "Connection failed (AUTH_ERROR)",
    );
    expect(doc.getElementById("test-result")!.textContent).toContain(
      "Authentication failed",
    );

    // Form validation errors render in English.
    doc.getElementById("apikey-input")!.value = "";
    const invalidSave = await ctrl.saveConfig();
    expect(invalidSave.ok).toBe(false);
    expect(invalidSave.error).toContain("Please enter an API Key");
    expect(doc.getElementById("config-error")!.textContent).toContain(
      "Please enter an API Key",
    );
    expect(doc.getElementById("test-result")!.textContent).toContain(
      "Not saved:",
    );

    // Switching back to Simplified Chinese re-localizes active errors.
    langZhRadio.click();
    await ctrl.savePreferences();
    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(doc.documentElement.getAttribute("lang")).toBe("zh-CN");
    expect(doc.getElementById("config-error")!.textContent).toContain(
      "请为服务商",
    );
    expect(doc.getElementById("prefs-status")!.textContent).toBe(
      "翻译偏好已保存",
    );

    // External storage.onChanged sync switches locale automatically across all 8 languages,
    // and unknown legacy values fall back to Simplified Chinese.
    await mock.adapter.storage.set({ targetLang: "English" });
    expect(ctrl.getLocale()).toBe("en");
    expect(langEnRadio.checked).toBe(true);
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "Save Settings",
    );

    await mock.adapter.storage.set({ targetLang: "Japanese" });
    expect(ctrl.getLocale()).toBe("ja");
    expect(doc.getElementById("target-lang-ja")!.checked).toBe(true);
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "設定を保存",
    );

    await mock.adapter.storage.set({ targetLang: "Hindi" });
    expect(ctrl.getLocale()).toBe("hi");
    expect(doc.getElementById("target-lang-hi")!.checked).toBe(true);
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "सेटिंग्स सहेजें",
    );

    await mock.adapter.storage.set({ targetLang: "German" });
    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(langZhRadio.checked).toBe(true);

    ctrl.destroy();
  });

  test("background-app TEST_CONNECTION honors explicit locale over unsaved targetLang", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });

    const seenLocales: string[] = [];
    const background = initBackgroundApp(mock.adapter, {
      translator: {
        async translateItems({ locale }) {
          seenLocales.push(locale);
          return { ok: false, code: "AUTH_ERROR", error: undefined };
        },
      },
    });

    const msgHandler = mock.listeners.message[0];

    // Explicit locale "zh-CN" wins even when unsaved targetLang is "English".
    const zhRes = await msgHandler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      targetLang: "English",
      locale: "zh-CN",
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "",
        baseUrl: "",
      },
    });
    expect(zhRes.ok).toBe(false);
    expect(zhRes.error).toContain("请为服务商");

    // Explicit locale "en" localizes both validation and translator-service fallback errors.
    const enValidation = await msgHandler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      targetLang: "Simplified Chinese",
      locale: "en",
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "",
        baseUrl: "",
      },
    });
    expect(enValidation.ok).toBe(false);
    expect(enValidation.error).toContain("Please enter an API Key");

    const enFallback = await msgHandler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      targetLang: "Simplified Chinese",
      locale: "en",
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-x",
        baseUrl: "",
      },
    });
    expect(enFallback.ok).toBe(false);
    expect(enFallback.error).toBe("Connection test failed.");
    expect(seenLocales).toEqual(["en"]);

    background.destroy();
  });

  test("options-app exposes custom thinking disable selector on custom/unlisted models and cache stats/clear controls", async () => {
    const mock = createMockAdapter(
      {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-key",
        baseUrl: "",
        customThinkingMode: "auto",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.GET_CACHE_STATS) {
            return {
              ok: true,
              memoryCount: 12,
              memoryCapacity: 2000,
              persistentCount: 48,
              persistentCapacity: 5000,
              persistentAvailable: true,
            };
          }
          if (msg.type === MESSAGE_TYPES.CLEAR_CACHE) {
            return { ok: true, memoryCount: 0, persistentCount: 0 };
          }
          return { ok: true };
        },
      },
    );

    const doc = createDomStub();
    const customThinkingField = doc.createElement("div");
    customThinkingField.id = "custom-thinking-field";
    customThinkingField.hidden = true;
    const customThinkingPicker = doc.createElement("div");
    customThinkingPicker.id = "custom-thinking-picker";
    customThinkingField.appendChild(customThinkingPicker);
    doc.body.appendChild(customThinkingField);

    const cacheStatsMeta = doc.createElement("span");
    cacheStatsMeta.id = "cache-stats-meta";
    const clearCacheBtn = doc.createElement("button");
    clearCacheBtn.id = "clear-cache-btn";
    const cacheStatus = doc.createElement("div");
    cacheStatus.id = "cache-status";
    doc.body.appendChild(cacheStatsMeta);
    doc.body.appendChild(clearCacheBtn);
    doc.body.appendChild(cacheStatus);

    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    await waitFor(
      () => cacheStatsMeta.textContent.includes("48 / 5000"),
      1000,
      "initial cache stats loaded",
    );

    // Built-in catalog model hides custom thinking compatibility picker.
    expect(customThinkingField.hidden).toBe(true);
    expect(cacheStatsMeta.textContent).toContain("48 / 5000");

    // Switching to custom OpenAI provider reveals custom thinking picker and saves mode.
    ctrl.setProvider(CUSTOM_PROVIDERS.OPENAI);
    expect(customThinkingField.hidden).toBe(false);
    doc.getElementById("custom-model-input")!.value = "deepseek-r1-local";
    doc.getElementById("baseurl-input")!.value = "http://127.0.0.1:11434/v1";
    doc.getElementById("custom-thinking-picker-trigger")!.click();
    doc
      .querySelector(
        '#custom-thinking-picker [data-option-value="disabled-deepseek"]',
      )!
      .click();
    const saved = await ctrl.saveConfig();
    expect(saved.ok).toBe(true);
    expect(mock.store.customThinkingMode).toBe("disabled-deepseek");
    expect(doc.getElementById("thinking-info")!.textContent).toContain(
      "禁用思考",
    );

    // Clear cache button resets displayed stats cleanly.
    const cleared = await ctrl.clearCache();
    expect(cleared.ok).toBe(true);
    expect(cacheStatsMeta.textContent).toContain("0 / 5000");
    expect(cacheStatus.textContent).toContain("已清空");

    ctrl.destroy();
  });

  test("regressions: options UI handles openai-responses thinking options, phantom dirty reset, and early clearCache", async () => {
    // options-app: openai (openai-responses) only shows auto + disabled-openai; returning to catalog model clears phantom dirty; early clearCache keeps persistent capacity.
    let resolveStats: ((v: any) => void) | null = null;
    const optMock = createMockAdapter(
      {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-key",
        baseUrl: "",
        customThinkingMode: "auto",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.GET_CACHE_STATS) {
            return await new Promise((resolve) => {
              resolveStats = resolve;
            });
          }
          if (msg.type === MESSAGE_TYPES.CLEAR_CACHE) {
            return {
              ok: true,
              memoryCount: 0,
              memoryCapacity: 2000,
              persistentCount: 0,
              persistentCapacity: 5000,
              persistentAvailable: true,
            };
          }
          return { ok: true };
        },
      },
    );
    const optDoc = createDomStub();
    const dirtyBadge = optDoc.createElement("span");
    dirtyBadge.id = "config-dirty-badge";
    dirtyBadge.hidden = true;
    const customThinkingField = optDoc.createElement("div");
    customThinkingField.id = "custom-thinking-field";
    customThinkingField.hidden = true;
    const customThinkingPicker = optDoc.createElement("div");
    customThinkingPicker.id = "custom-thinking-picker";
    customThinkingField.appendChild(customThinkingPicker);
    const cacheStatsMeta = optDoc.createElement("span");
    cacheStatsMeta.id = "cache-stats-meta";
    const clearCacheBtn = optDoc.createElement("button");
    clearCacheBtn.id = "clear-cache-btn";
    const cacheStatus = optDoc.createElement("div");
    cacheStatus.id = "cache-status";
    optDoc.body.appendChild(dirtyBadge);
    optDoc.body.appendChild(customThinkingField);
    optDoc.body.appendChild(cacheStatsMeta);
    optDoc.body.appendChild(clearCacheBtn);
    optDoc.body.appendChild(cacheStatus);

    const optCtrl = initOptionsApp(optMock.adapter, optDoc);
    await optCtrl.ready;

    // Early clearCache before GET_CACHE_STATS resolves must still display persisted capacity.
    const earlyClear = await optCtrl.clearCache();
    expect(earlyClear.ok).toBe(true);
    expect(cacheStatsMeta.textContent).toContain("0 / 5000");
    resolveStats?.({
      ok: true,
      memoryCount: 0,
      memoryCapacity: 2000,
      persistentCount: 0,
      persistentCapacity: 5000,
      persistentAvailable: true,
    });

    // Built-in openai + unlisted model must only offer auto and disabled-openai.
    optCtrl.setProvider("openai");
    optCtrl.setModel("gpt-unlisted-next");
    expect(customThinkingField.hidden).toBe(false);
    optDoc.getElementById("custom-thinking-picker-trigger")!.click();
    const openaiThinkingValues = Array.from(
      optDoc.querySelectorAll('#custom-thinking-picker [role="option"]'),
    ).map((el: any) => el.getAttribute("data-option-value"));
    expect(openaiThinkingValues).toEqual(["auto", "disabled-openai"]);
    optDoc.getElementById("custom-thinking-picker-trigger")!.click();

    // Switching from custom model (with non-auto thinking mode) back to saved catalog model must clear dirty state.
    optCtrl.setProvider("deepseek");
    optCtrl.setModel("my-custom-deepseek");
    optDoc.getElementById("custom-thinking-picker-trigger")!.click();
    optDoc
      .querySelector(
        '#custom-thinking-picker [data-option-value="disabled-deepseek"]',
      )!
      .click();
    expect(dirtyBadge.hidden).toBe(false);
    optCtrl.setModel("deepseek-flash");
    expect(customThinkingField.hidden).toBe(true);
    expect(dirtyBadge.hidden).toBe(true);

    optCtrl.destroy();
  });

  test("background-app and options-app support on-demand live model fetching, caching, new-model highlighting, and custom provider picker reveal", async () => {
    // 1. background-app dispatches LIST_MODELS with explicit locale
    const bgMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-bg",
      baseUrl: "",
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });
    const seenListCalls: any[] = [];
    const background = initBackgroundApp(bgMock.adapter, {
      translator: {
        async translateItems() {
          return { ok: true, items: [] };
        },
      },
      listModels: async (params: any) => {
        seenListCalls.push(params);
        return {
          ok: true,
          provider: params.aiConfig.provider,
          baseUrl: params.aiConfig.baseUrl || "",
          fetchedAt: Date.now(),
          models: [
            {
              id: "deepseek-flash",
              name: "DeepSeek Flash",
              contextWindow: 128000,
              maxTokens: 8192,
              isNew: false,
            },
            {
              id: "deepseek-v4-next",
              name: "DeepSeek V4 Next",
              contextWindow: 256000,
              maxTokens: 16384,
              isNew: true,
            },
          ],
          totalCount: 2,
          newCount: 1,
        };
      },
    });
    const bgHandler = bgMock.listeners.message[0];
    const listRes = await bgHandler({
      type: MESSAGE_TYPES.LIST_MODELS,
      locale: "en",
      aiConfig: { provider: "deepseek", apiKey: "sk-bg", baseUrl: "" },
    });
    expect(listRes.ok).toBe(true);
    expect(listRes.newCount).toBe(1);
    expect(seenListCalls[0].locale).toBe("en");
    background.destroy();

    // 2. options-app fetches live models on built-in provider, persists cache, highlights new model, and reveals picker on custom provider
    const optMock = createMockAdapter(
      {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-live-key",
        baseUrl: "",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.LIST_MODELS) {
            if (msg.aiConfig.provider === "deepseek") {
              return {
                ok: true,
                provider: "deepseek",
                baseUrl: "",
                fetchedAt: Date.now(),
                models: [
                  {
                    id: "deepseek-flash",
                    name: "DeepSeek Flash",
                    contextWindow: 128000,
                    maxTokens: 8192,
                  },
                  {
                    id: "deepseek-v4-next",
                    name: "DeepSeek V4 Next",
                    contextWindow: 256000,
                    maxTokens: 16384,
                  },
                ],
              };
            }
            if (msg.aiConfig.provider === CUSTOM_PROVIDERS.OPENAI) {
              return {
                ok: true,
                provider: CUSTOM_PROVIDERS.OPENAI,
                baseUrl: msg.aiConfig.baseUrl,
                fetchedAt: Date.now(),
                models: [
                  {
                    id: "llama3.3:70b",
                    name: "llama3.3:70b",
                    contextWindow: 131072,
                    maxTokens: 0,
                  },
                  {
                    id: "qwen2.5:14b",
                    name: "qwen2.5:14b",
                    contextWindow: 32768,
                    maxTokens: 0,
                  },
                ],
              };
            }
          }
          return { ok: true };
        },
      },
    );

    const doc = createDomStub();
    const refreshBtn = doc.createElement("button");
    refreshBtn.id = "refresh-models-btn";
    const refreshLabel = doc.createElement("span");
    refreshLabel.id = "refresh-models-label";
    refreshBtn.appendChild(refreshLabel);
    const fetchStatus = doc.createElement("div");
    fetchStatus.id = "model-fetch-status";
    const customThinkingField = doc.createElement("div");
    customThinkingField.id = "custom-thinking-field";
    customThinkingField.hidden = true;
    const customThinkingPicker = doc.createElement("div");
    customThinkingPicker.id = "custom-thinking-picker";
    customThinkingField.appendChild(customThinkingPicker);
    const catalogSep = doc.createElement("span");
    catalogSep.id = "about-catalog-sep";
    catalogSep.hidden = true;
    const catalogValue = doc.createElement("span");
    catalogValue.id = "about-catalog-value";
    catalogValue.hidden = true;
    doc.body.appendChild(refreshBtn);
    doc.body.appendChild(fetchStatus);
    doc.body.appendChild(customThinkingField);
    doc.body.appendChild(catalogSep);
    doc.body.appendChild(catalogValue);

    const ctrl = initOptionsApp(optMock.adapter, doc);
    await ctrl.ready;

    expect(catalogValue.hidden).toBe(false);
    expect(catalogValue.textContent).toContain("内置目录");

    // Fetch live models for built-in DeepSeek provider
    const dsRefresh = await ctrl.refreshModels();
    expect(dsRefresh.ok).toBe(true);
    expect(dsRefresh.newCount).toBe(1);
    expect(fetchStatus.textContent).toContain("发现 1 个未收录新模型");

    // Open model picker: newly discovered live model appears first with "新模型" tag
    doc.getElementById("model-picker-trigger")!.click();
    const options = Array.from(
      doc.querySelectorAll('#model-picker [role="option"]'),
    );
    expect(options[0].getAttribute("data-option-value")).toBe(
      "deepseek-v4-next",
    );
    expect(options[0].textContent).toContain("新模型");

    // Selecting the live-discovered unlisted model exposes customThinkingField
    options[0].click();
    expect(doc.getElementById("model-picker")!.getAttribute("data-value")).toBe(
      "deepseek-v4-next",
    );
    expect(customThinkingField.hidden).toBe(false);

    // Custom provider initially hides model picker; fetching live models reveals it
    ctrl.setProvider(CUSTOM_PROVIDERS.OPENAI);
    expect(doc.getElementById("model-picker")!.hidden).toBe(true);
    doc.getElementById("baseurl-input")!.value = "http://127.0.0.1:11434/v1";
    const ollamaRefresh = await ctrl.refreshModels();
    expect(ollamaRefresh.ok).toBe(true);
    expect(doc.getElementById("model-picker")!.hidden).toBe(false);
    doc.getElementById("model-picker-trigger")!.click();
    const ollamaOpt = doc.querySelector(
      '#model-picker [data-option-value="qwen2.5:14b"]',
    )!;
    expect(ollamaOpt).not.toBeNull();
    ollamaOpt.click();
    const savedCustom = await ctrl.saveConfig();
    expect(savedCustom.ok).toBe(true);
    expect(optMock.store.model).toBe("qwen2.5:14b");
    ctrl.destroy();

    // Re-opening options page restores cached live models from storage automatically
    const doc2 = createDomStub();
    const fetchStatus2 = doc2.createElement("div");
    fetchStatus2.id = "model-fetch-status";
    doc2.body.appendChild(fetchStatus2);
    const ctrl2 = initOptionsApp(optMock.adapter, doc2);
    await ctrl2.ready;
    expect(doc2.getElementById("model-picker")!.hidden).toBe(false);
    expect(
      doc2.getElementById("model-picker")!.getAttribute("data-value"),
    ).toBe("qwen2.5:14b");
    expect(fetchStatus2.textContent).toContain("已加载缓存的 2 个在线模型");

    // Built-in provider requiring Base URL (azure) auto-expands Base URL while keeping modelPicker visible and API key required.
    ctrl2.setProvider("azure");
    expect(ctrl2.isBaseUrlExpanded()).toBe(true);
    expect(doc2.getElementById("model-picker")!.hidden).toBe(false);
    doc2.getElementById("apikey-input")!.value = "az-secret";
    doc2.getElementById("baseurl-input")!.value = "";
    ctrl2.setModel("gpt-4o-mini");
    const azureMissingUrl = await ctrl2.saveConfig();
    expect(azureMissingUrl).toMatchObject({
      ok: false,
      code: "INVALID_CONFIG",
    });
    doc2.getElementById("baseurl-input")!.value =
      "https://my-resource.openai.azure.com";
    const azureOk = await ctrl2.saveConfig();
    expect(azureOk.ok).toBe(true);
    expect(optMock.store.provider).toBe("azure");
    expect(optMock.store.baseUrl).toBe("https://my-resource.openai.azure.com");
    ctrl2.destroy();
  });
});
