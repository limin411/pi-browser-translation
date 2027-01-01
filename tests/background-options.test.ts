import { describe, expect, test } from "bun:test";
import {
  CONTEXT_MENU_IDS,
  initBackgroundApp,
} from "../extension/core/background-app.js";
import {
  formatErrorMessage,
  getOptionsMessages,
  matchTargetLangLocale,
  resolveUiLocale,
} from "../extension/core/i18n.js";
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  CUSTOM_PROVIDERS,
  FATAL_ERROR_CODES,
  MESSAGE_TYPES,
  PORT_NAMES,
  STREAM_EVENT_TYPES,
  TOKEN_USAGE_STORAGE_KEY,
  validateAiConfig,
  validateTargetLang,
} from "../extension/core/protocol.js";
import { createUsageTracker } from "../extension/core/usage-tracker.js";
import { createMockAdapter, waitFor } from "./fixtures/mock-adapter.ts";
import { createOptionsDomStub } from "./fixtures/options-dom-stub.ts";

describe("background-app & options-app offline tests", () => {
  test("background-app builds streamlined right-click menu, reads latest AI config per batch, and handles TEST_CONNECTION", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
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
    const countConfigGets = () =>
      mock.calls.storageGet.filter((arg) =>
        Object.hasOwn(arg ?? {}, "provider"),
      ).length;
    const getsBefore = countConfigGets();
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
    expect(countConfigGets() - getsBefore).toBe(1);

    await mock.adapter.storage.set({ model: "deepseek-v3" });
    await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Cache check 3"],
    });
    expect(countConfigGets() - getsBefore).toBe(2);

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

    const doc = createOptionsDomStub();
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

    // Global preferences save (custom target language dropdown, searchable: false; no display-mode radios).
    expect(doc.getElementById("display-mode-bilingual")).toBeNull();
    expect(doc.getElementById("display-mode-replace")).toBeNull();
    expect(doc.getElementById("target-lang-picker-search")).toBeNull();
    doc.getElementById("target-lang-picker-trigger")!.click();
    doc
      .querySelector('#target-lang-picker [data-option-value="English"]')!
      .click();
    const prefsRes = await ctrl.savePreferences();
    expect(prefsRes.ok).toBe(true);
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

    const doc = createOptionsDomStub();
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;

    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(doc.documentElement.getAttribute("lang")).toBe("zh-CN");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("保存设置");
    expect(
      doc.getElementById("ai-status-text")?.textContent ??
        doc.getElementById("ai-status-pill")!.textContent,
    ).toContain("已就绪");

    // Selecting English in custom dropdown without saving preferences must NOT switch the page language yet.
    expect(doc.getElementById("target-lang-input")).toBeNull();
    expect(doc.getElementById("target-lang-picker-search")).toBeNull();
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("Simplified Chinese");
    doc.getElementById("target-lang-picker-trigger")!.click();
    doc
      .querySelector('#target-lang-picker [data-option-value="English"]')!
      .click();
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("English");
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
    doc.getElementById("target-lang-picker-trigger")!.click();
    doc
      .querySelector(
        '#target-lang-picker [data-option-value="Simplified Chinese"]',
      )!
      .click();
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
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("English");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "Save Settings",
    );

    await mock.adapter.storage.set({ targetLang: "Japanese" });
    expect(ctrl.getLocale()).toBe("ja");
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("Japanese");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "設定を保存",
    );

    await mock.adapter.storage.set({ targetLang: "Hindi" });
    expect(ctrl.getLocale()).toBe("hi");
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("Hindi");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe(
      "सेटिंग्स सहेजें",
    );

    await mock.adapter.storage.set({ targetLang: "German" });
    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("Simplified Chinese");

    ctrl.destroy();
  });

  test("background-app TEST_CONNECTION honors explicit locale over unsaved targetLang", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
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

    const doc = createOptionsDomStub();
    const customThinkingField = doc.getElementById("custom-thinking-field")!;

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
    const optDoc = createOptionsDomStub();
    const dirtyBadge = optDoc.getElementById("config-dirty-badge")!;
    const customThinkingField = optDoc.getElementById("custom-thinking-field")!;
    const cacheStatsMeta = optDoc.createElement("span");
    cacheStatsMeta.id = "cache-stats-meta";
    const clearCacheBtn = optDoc.createElement("button");
    clearCacheBtn.id = "clear-cache-btn";
    const cacheStatus = optDoc.createElement("div");
    cacheStatus.id = "cache-status";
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

    const doc = createOptionsDomStub();
    const refreshBtn = doc.createElement("button");
    refreshBtn.id = "refresh-models-btn";
    const refreshLabel = doc.createElement("span");
    refreshLabel.id = "refresh-models-label";
    refreshBtn.appendChild(refreshLabel);
    const fetchStatus = doc.createElement("div");
    fetchStatus.id = "model-fetch-status";
    const customThinkingField = doc.getElementById("custom-thinking-field")!;
    const catalogSep = doc.createElement("span");
    catalogSep.id = "about-catalog-sep";
    catalogSep.hidden = true;
    const catalogValue = doc.createElement("span");
    catalogValue.id = "about-catalog-value";
    catalogValue.hidden = true;
    doc.body.appendChild(refreshBtn);
    doc.body.appendChild(fetchStatus);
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
    const doc2 = createOptionsDomStub();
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

  test("usage-tracker rolls 7 days, serializes concurrent writes, excludes cache hits & TEST_CONNECTION, and drives #usage tab", async () => {
    const fixedNow = new Date(2026, 11, 27, 15, 0, 0).getTime();
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-usage",
      baseUrl: "",
      targetLang: "Simplified Chinese",
      [TOKEN_USAGE_STORAGE_KEY]: {
        version: 1,
        days: {
          "2026-12-19": {
            input: 999,
            output: 1,
            cacheRead: 0,
            totalTokens: 1000,
            requests: 1,
            missingUsageRequests: 0,
          },
          "2026-12-26": {
            input: 40,
            output: 10,
            cacheRead: 5,
            totalTokens: 50,
            requests: 1,
            missingUsageRequests: 0,
          },
        },
      },
    });
    const tracker = createUsageTracker({
      storage: mock.adapter.storage,
      now: () => fixedNow,
    });
    await Promise.all([
      tracker.recordTranslationUsage({
        input: 100,
        output: 20,
        cacheRead: 10,
        totalTokens: 120,
      }),
      tracker.recordTranslationUsage({
        input: 50,
        output: 10,
        cacheRead: 0,
        totalTokens: 60,
      }),
      tracker.recordTranslationUsage(null),
    ]);
    const stats = await tracker.getStats();
    expect(stats.days.length).toBe(7);
    expect(stats.days[0].date).toBe("2026-12-21");
    expect(stats.days[6].date).toBe("2026-12-27");
    expect(stats.totals).toEqual({
      input: 190,
      output: 40,
      cacheRead: 15,
      cacheWrite: 0,
      totalTokens: 230,
      requests: 4,
      missingUsageRequests: 1,
    });

    // background-app: TRANSLATE_BATCH records usage; cache hit & TEST_CONNECTION do NOT.
    const bgMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-usage",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const bgTracker = createUsageTracker({
      storage: bgMock.adapter.storage,
      now: () => fixedNow,
    });
    const bg = initBackgroundApp(bgMock.adapter, {
      usageTracker: bgTracker,
      persistentCache: null,
      translator: {
        async translateItems({ items }) {
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            usage: {
              input: 80,
              output: 20,
              cacheRead: 0,
              cacheWrite: 0,
              totalTokens: 100,
            },
            items: items.map((i) => ({ id: i.id, t: `ZH:${i.t}` })),
          };
        },
      },
    });
    const handler = bgMock.listeners.message[0];
    await handler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello usage"],
    });
    // Cache hit must not increment.
    await handler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello usage"],
    });
    // TEST_CONNECTION must not increment.
    await handler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-usage",
        baseUrl: "",
      },
      targetLang: "Simplified Chinese",
    });
    const bgStats = await handler({ type: MESSAGE_TYPES.GET_USAGE_STATS });
    expect(bgStats.totals.totalTokens).toBe(100);
    expect(bgStats.totals.requests).toBe(1);

    // options-app renders #usage tab & clears stats.
    const doc = createOptionsDomStub();
    const totalEl = doc.createElement("span");
    totalEl.id = "usage-total-tokens";
    const inputEl = doc.createElement("span");
    inputEl.id = "usage-input-tokens";
    const outputEl = doc.createElement("span");
    outputEl.id = "usage-output-tokens";
    const reqEl = doc.createElement("span");
    reqEl.id = "usage-requests-count";
    const cacheNote = doc.createElement("div");
    cacheNote.id = "usage-cache-read-note";
    const missingNote = doc.createElement("div");
    missingNote.id = "usage-missing-note";
    const barsEl = doc.createElement("div");
    barsEl.id = "usage-daily-bars";
    const emptyEl = doc.createElement("div");
    emptyEl.id = "usage-empty-state";
    const clearBtn = doc.createElement("button");
    clearBtn.id = "clear-usage-btn";
    const statusEl = doc.createElement("div");
    statusEl.id = "usage-status";
    for (const el of [
      totalEl,
      inputEl,
      outputEl,
      reqEl,
      cacheNote,
      missingNote,
      barsEl,
      emptyEl,
      clearBtn,
      statusEl,
    ]) {
      doc.body.appendChild(el);
    }
    const optMock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      { sendToBackground: (msg: any) => handler(msg) },
    );
    const ctrl = initOptionsApp(optMock.adapter, doc);
    await ctrl.ready;
    await waitFor(
      () => totalEl.textContent === "100",
      1000,
      "usage stats rendered",
    );
    expect(barsEl.children.length).toBe(7);
    expect(emptyEl.hidden).toBe(true);

    await ctrl.clearUsageStats();
    expect(totalEl.textContent).toBe("0");
    expect(emptyEl.hidden).toBe(false);
    expect(statusEl.textContent).toContain("已清空");
    ctrl.destroy();
    bg.destroy();
  });

  test("background-app routes TRANSLATE_SELECTION_STUDY and options-app persists selectionMode across reload and storage updates", async () => {
    const fixedNow = new Date(2026, 11, 27, 16, 0, 0).getTime();
    const bgMock = createMockAdapter({
      provider: "",
      model: "",
      apiKey: "",
      baseUrl: "",
      targetLang: "Simplified Chinese",
      selectionMode: "fast",
    });
    const bgTracker = createUsageTracker({
      storage: bgMock.adapter.storage,
      now: () => fixedNow,
    });
    const bg = initBackgroundApp(bgMock.adapter, {
      usageTracker: bgTracker,
      persistentCache: null,
      translator: {
        async translateItems({ items }) {
          return {
            ok: true,
            items: items.map((i) => ({ id: i.id, t: `ZH:${i.t}` })),
          };
        },
        async translateStudy({ text }) {
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            usage: { input: 30, output: 20, cacheRead: 0, totalTokens: 50 },
            study: {
              t: text === "apple" ? "苹果" : "无处不在的",
              p: text === "apple" ? "" : "/juːˈbɪkwɪtəs/",
              pos: text === "apple" ? "" : "adj.",
              parts: "",
              nuance: text === "apple" ? "" : "常见于正式写作",
              collocations: [],
              example: "",
              exampleT: "",
              related: [],
            },
          };
        },
      },
    });
    const handler = bgMock.listeners.message[0];

    const unconfigured = await handler({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY,
      text: "ubiquitous",
    });
    expect(unconfigured).toMatchObject({
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
    });

    await bgMock.adapter.storage.set({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-study",
      baseUrl: "",
    });
    const studyRes = await handler({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY,
      text: "ubiquitous",
    });
    expect(studyRes.ok).toBe(true);
    expect(studyRes.translation).toBe("无处不在的");
    expect(studyRes.study?.sections).toEqual([
      { key: "nuance", label: "用法", text: "常见于正式写作" },
    ]);
    const stats = await handler({ type: MESSAGE_TYPES.GET_USAGE_STATS });
    expect(stats.totals.totalTokens).toBe(50);
    expect(stats.totals.requests).toBe(1);
    bg.destroy();

    // options-app persists selectionMode across reload and reflects external storage changes.
    const optMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-study",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const doc1 = createOptionsDomStub();
    const ctrl1 = initOptionsApp(optMock.adapter, doc1);
    await ctrl1.ready;
    const fast1 = doc1.getElementById("selection-mode-fast") as any;
    const study1 = doc1.getElementById("selection-mode-study") as any;
    expect(fast1.checked).toBe(true);
    expect(study1.checked).toBe(false);

    fast1.checked = false;
    study1.checked = true;
    const saved = await ctrl1.savePreferences();
    expect(saved.ok).toBe(true);
    expect(optMock.store.selectionMode).toBe("study");
    ctrl1.destroy();

    const doc2 = createOptionsDomStub();
    const ctrl2 = initOptionsApp(optMock.adapter, doc2);
    await ctrl2.ready;
    expect((doc2.getElementById("selection-mode-fast") as any).checked).toBe(
      false,
    );
    expect((doc2.getElementById("selection-mode-study") as any).checked).toBe(
      true,
    );

    await optMock.adapter.storage.set({ selectionMode: "fast" });
    expect((doc2.getElementById("selection-mode-fast") as any).checked).toBe(
      true,
    );
    expect((doc2.getElementById("selection-mode-study") as any).checked).toBe(
      false,
    );
    ctrl2.destroy();
  });

  test("background-app routes SPEAK_TEXT/TEST_TTS and clears audio cache; options-app validates, fills, saves, and tests TTS", async () => {
    const fakeAudio = btoa("ID3fakeaudio");
    let ttsCleared = 0;
    const synthCalls: any[] = [];
    const bgMock = createMockAdapter({
      provider: "openai",
      model: "gpt-4o-mini",
      apiKey: "sk-ai",
      baseUrl: "https://api.openai.com/v1",
      targetLang: "Simplified Chinese",
      ttsEnabled: true,
      ttsBaseUrl: "https://api.openai.com/v1",
      ttsApiKey: "sk-tts",
      ttsModel: "gpt-4o-mini-tts",
      ttsVoice: "alloy",
    });
    const bg = initBackgroundApp(bgMock.adapter, {
      ttsService: {
        async synthesize(params: any) {
          synthCalls.push(params);
          return {
            ok: true,
            audioBase64: fakeAudio,
            mimeType: "audio/mpeg",
            cacheHit: false,
            latencyMs: 42,
          };
        },
        async clearCache() {
          ttsCleared += 1;
          return { ok: true };
        },
      },
    });
    const handler = bgMock.listeners.message[0];

    const speakRes = await handler({
      type: MESSAGE_TYPES.SPEAK_TEXT,
      text: "Hello world",
    });
    expect(speakRes.ok).toBe(true);
    expect(speakRes.audioBase64).toBe(fakeAudio);
    expect(synthCalls[0].requireEnabled).toBe(true);

    const testRes = await handler({
      type: MESSAGE_TYPES.TEST_TTS,
      locale: "en",
      ttsConfig: {
        ttsEnabled: false,
        ttsBaseUrl: "http://127.0.0.1:8880/v1",
        ttsApiKey: "",
        ttsModel: "kokoro",
        ttsVoice: "af_bella",
      },
    });
    expect(testRes.ok).toBe(true);
    expect(synthCalls[1].requireEnabled).toBe(false);
    expect(synthCalls[1].bypassCache).toBe(true);

    await handler({ type: MESSAGE_TYPES.CLEAR_CACHE });
    expect(ttsCleared).toBe(1);
    bg.destroy();

    // background-app: hides SPEAK_SELECTION by default, adds dynamically when ttsEnabled=true, routes clicks, removes when false.
    const menuMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-tts-menu",
      baseUrl: "",
      targetLang: "Simplified Chinese",
      ttsEnabled: false,
    });
    const menuBg = initBackgroundApp(menuMock.adapter);
    await menuMock.listeners.installed[0]();
    expect(menuMock.calls.menuSetups.at(-1)).toEqual([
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
    await menuMock.adapter.storage.set({ ttsEnabled: true });
    await waitFor(
      () =>
        menuMock.calls.menuSetups.length >= 2 &&
        menuMock.calls.menuSetups.at(-1).length === 3,
      1000,
      "SPEAK_SELECTION added",
    );
    expect(menuMock.calls.menuSetups.at(-1)[2]).toEqual({
      id: CONTEXT_MENU_IDS.SPEAK_SELECTION,
      title: "朗读选中文本",
      contexts: ["selection"],
    });
    await menuMock.listeners.menuClicked[0](
      {
        menuItemId: CONTEXT_MENU_IDS.SPEAK_SELECTION,
        selectionText: "Read this aloud",
      },
      { id: 77 },
    );
    expect(menuMock.calls.tabMessages.at(-1)).toEqual({
      tabId: 77,
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "Read this aloud",
    });
    await menuMock.adapter.storage.set({ ttsEnabled: false });
    await waitFor(
      () =>
        menuMock.calls.menuSetups.length >= 3 &&
        menuMock.calls.menuSetups.at(-1).length === 2,
      1000,
      "SPEAK_SELECTION removed",
    );
    menuBg.destroy();

    // options-app: dedicated tts tab, independent from savePreferences, validation blocking saveTtsConfig, test voice, persistence.
    const optMock = createMockAdapter(
      {
        provider: "custom-openai",
        model: "gpt-4o-mini",
        apiKey: "sk-ai-copy",
        baseUrl: "https://gateway.example/v1",
        targetLang: "Simplified Chinese",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TEST_TTS) {
            return {
              ok: true,
              audioBase64: fakeAudio,
              mimeType: "audio/mpeg",
              latencyMs: 37,
            };
          }
          return { ok: true };
        },
      },
    );
    const doc = createOptionsDomStub() as any;
    let started = 0;
    doc.defaultView.AudioContext = class {
      state = "running";
      destination = {};
      resume() {
        return Promise.resolve();
      }
      decodeAudioData() {
        return Promise.resolve({});
      }
      createBufferSource() {
        return {
          buffer: null,
          onended: null,
          connect() {},
          disconnect() {},
          start() {
            started += 1;
          },
          stop() {},
        };
      }
    };
    const ctrl = initOptionsApp(optMock.adapter, doc);
    await ctrl.ready;

    ctrl.switchSection("tts");
    expect(ctrl.getActiveSection()).toBe("tts");
    expect(doc.getElementById("tts-section")?.hidden).toBe(false);
    expect(doc.getElementById("preferences-section")?.hidden).toBe(true);

    const toggle = doc.getElementById("tts-enabled-input") as any;
    const panel = doc.getElementById("tts-panel") as any;
    expect(toggle.checked).toBe(false);
    expect(panel.hidden).toBe(true);

    toggle.checked = true;
    toggle.dispatchEvent({ type: "change" });
    expect(panel.hidden).toBe(false);

    // Invalid enabled TTS must NOT block savePreferences cleanly.
    const prefsOk = await ctrl.savePreferences();
    expect(prefsOk.ok).toBe(true);

    // Invalid enabled TTS blocks saveTtsConfig cleanly.
    const badSave = await ctrl.saveTtsConfig();
    expect(badSave.ok).toBe(false);
    expect(doc.getElementById("tts-error")?.textContent.length).toBeGreaterThan(
      0,
    );
    expect(
      doc.getElementById("tts-status")?.textContent.length,
    ).toBeGreaterThan(0);

    // Fill fields and test voice playback.
    (doc.getElementById("tts-baseurl-input") as any).value =
      "https://gateway.example/v1";
    (doc.getElementById("tts-apikey-input") as any).value = "sk-ai-copy";
    (doc.getElementById("tts-model-input") as any).value = "tts-1";
    (doc.getElementById("tts-voice-input") as any).value = "alloy";

    const testVoice = await ctrl.testTts();
    expect(testVoice.ok).toBe(true);
    expect(started).toBe(1);

    const okSave = await ctrl.saveTtsConfig();
    expect(okSave.ok).toBe(true);
    expect(optMock.store.ttsEnabled).toBe(true);
    expect(optMock.store.ttsBaseUrl).toBe("https://gateway.example/v1");
    expect(optMock.store.ttsModel).toBe("tts-1");
    expect(optMock.store.ttsVoice).toBe("alloy");
    expect(doc.getElementById("tts-status")?.textContent).toBe(
      "朗读设置已保存",
    );
    ctrl.destroy();
  });

  test("options-app manages #shortcuts tab key recording, validation, conflict check, persistence, and live storage sync", async () => {
    const optMock = createMockAdapter({
      targetLang: "Simplified Chinese",
      shortcutTogglePage: "Alt+KeyP",
      shortcutTranslateSelection: "Alt+KeyT",
      shortcutSpeakSelection: "Alt+KeyS",
    });
    const doc = createOptionsDomStub() as any;
    doc.defaultView.navigator = { platform: "MacIntel" };
    const ctrl = initOptionsApp(optMock.adapter, doc);
    await ctrl.ready;

    ctrl.switchSection("shortcuts");
    expect(ctrl.getActiveSection()).toBe("shortcuts");
    expect(doc.getElementById("shortcuts-section")?.hidden).toBe(false);
    expect(doc.getElementById("tts-section")?.hidden).toBe(true);

    const pageIn = doc.getElementById("shortcut-page-input") as any;
    const pageClear = doc.getElementById("shortcut-page-clear-btn") as any;
    const transIn = doc.getElementById("shortcut-translate-input") as any;
    const speakIn = doc.getElementById("shortcut-speak-input") as any;
    const transClear = doc.getElementById(
      "shortcut-translate-clear-btn",
    ) as any;
    const resetBtn = doc.getElementById("reset-shortcuts-btn") as any;
    const errEl = doc.getElementById("shortcuts-error") as any;
    const statusEl = doc.getElementById("shortcuts-status") as any;

    expect(pageIn.value).toBe("Option + P");
    expect(transIn.value).toBe("Option + T");
    expect(speakIn.value).toBe("Option + S");

    // Enter recording mode, ignore modifier-only key, reject bare key, cancel on Escape.
    transIn.dispatchEvent({ type: "focus" });
    expect(transIn.classList.contains("is-recording")).toBe(true);
    transIn.dispatchEvent({
      type: "keydown",
      code: "AltLeft",
      key: "Alt",
      altKey: true,
    });
    expect(errEl.textContent).toBe("");
    expect(transIn.classList.contains("is-recording")).toBe(true);

    transIn.dispatchEvent({ type: "keydown", code: "KeyK", key: "k" });
    expect(errEl.textContent.length).toBeGreaterThan(0);
    expect(transIn.classList.contains("is-recording")).toBe(true);

    // Reserved browser shortcut (Cmd+C on Mac) is rejected while keeping recording active and draft intact.
    transIn.dispatchEvent({
      type: "keydown",
      code: "KeyC",
      key: "c",
      metaKey: true,
    });
    expect(errEl.textContent).toContain("保留");
    expect(transIn.classList.contains("is-recording")).toBe(true);

    transIn.dispatchEvent({ type: "keydown", code: "Escape", key: "Escape" });
    expect(transIn.classList.contains("is-recording")).toBe(false);
    expect(transIn.value).toBe("Option + T");

    // Record valid macOS Option+Shift+K combo (with altered Option e.key).
    transIn.dispatchEvent({ type: "click" });
    transIn.dispatchEvent({
      type: "keydown",
      code: "KeyK",
      key: "˚",
      altKey: true,
      shiftKey: true,
    });
    expect(transIn.classList.contains("is-recording")).toBe(false);
    expect(transIn.value).toBe("Option + Shift + K");

    // Live 3-way conflict check blocks recording page shortcut identical to translate shortcut.
    pageIn.dispatchEvent({ type: "focus" });
    pageIn.dispatchEvent({
      type: "keydown",
      code: "KeyK",
      key: "˚",
      altKey: true,
      shiftKey: true,
    });
    expect(pageIn.classList.contains("is-recording")).toBe(true);
    expect(errEl.textContent).toContain("不能相同");
    pageIn.dispatchEvent({ type: "keydown", code: "Escape", key: "Escape" });
    expect(pageIn.classList.contains("is-recording")).toBe(false);
    expect(pageIn.value).toBe("Option + P");

    // Reserved browser shortcut (Cmd+C on Mac) is rejected on page shortcut too.
    pageIn.dispatchEvent({ type: "focus" });
    pageIn.dispatchEvent({
      type: "keydown",
      code: "KeyC",
      key: "c",
      metaKey: true,
    });
    expect(errEl.textContent).toContain("保留");
    pageIn.dispatchEvent({ type: "keydown", code: "Escape", key: "Escape" });
    expect(pageIn.value).toBe("Option + P");

    // Record valid page shortcut and live conflict-check speak vs translate.
    pageIn.dispatchEvent({ type: "click" });
    pageIn.dispatchEvent({
      type: "keydown",
      code: "KeyM",
      key: "M",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(pageIn.value).toBe("Ctrl + Shift + M");

    // Live conflict check blocks recording speak shortcut identical to translate shortcut.
    speakIn.dispatchEvent({ type: "focus" });
    speakIn.dispatchEvent({
      type: "keydown",
      code: "KeyK",
      key: "˚",
      altKey: true,
      shiftKey: true,
    });
    expect(speakIn.classList.contains("is-recording")).toBe(true);
    expect(errEl.textContent).toContain("不能相同");
    speakIn.dispatchEvent({ type: "keydown", code: "Escape", key: "Escape" });
    expect(speakIn.value).toBe("Option + S");

    // Backspace clears speak shortcut cleanly, Clear button clears translate and page shortcuts.
    speakIn.dispatchEvent({ type: "focus" });
    speakIn.dispatchEvent({
      type: "keydown",
      code: "Backspace",
      key: "Backspace",
    });
    expect(speakIn.value).toBe("未设置");
    expect(speakIn.classList.contains("is-unset")).toBe(true);

    const okEmptySpeak = await ctrl.saveShortcuts();
    expect(okEmptySpeak.ok).toBe(true);
    expect(optMock.store.shortcutTogglePage).toBe("Ctrl+Shift+KeyM");
    expect(optMock.store.shortcutTranslateSelection).toBe("Alt+Shift+KeyK");
    expect(optMock.store.shortcutSpeakSelection).toBe("");
    expect(statusEl.textContent).toBe("快捷键已保存");

    pageClear.click();
    expect(pageIn.value).toBe("未设置");
    transClear.click();
    expect(transIn.value).toBe("未设置");

    resetBtn.click();
    expect(pageIn.value).toBe("Option + P");
    expect(transIn.value).toBe("Option + T");
    expect(speakIn.value).toBe("Option + S");
    const resetSaved = await ctrl.saveShortcuts();
    expect(resetSaved.ok).toBe(true);

    // Live storage.onChanged syncs inputs cleanly when no draft is dirty.
    await optMock.adapter.storage.set({
      shortcutTogglePage: "F8",
      shortcutTranslateSelection: "Ctrl+KeyJ",
      shortcutSpeakSelection: "F9",
    });
    await waitFor(() => transIn.value === "Ctrl + J");
    expect(pageIn.value).toBe("F8");
    expect(speakIn.value).toBe("F9");

    ctrl.destroy();
  });

  test("regression: background-app blocks options-only endpoints from content tabs and guards cachedRawConfig TOCTOU", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "sk-initial",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const bg = initBackgroundApp(mock.adapter, {
      persistentCache: null,
      translator: {
        async translateItems({ items }) {
          return {
            ok: true,
            items: items.map((i: any) => ({ id: i.id, t: "ok" })),
            thinkingLevel: "off",
          };
        },
      },
    });
    for (const type of [
      MESSAGE_TYPES.TEST_CONNECTION,
      MESSAGE_TYPES.LIST_MODELS,
      MESSAGE_TYPES.GET_CACHE_STATS,
      MESSAGE_TYPES.CLEAR_CACHE,
      MESSAGE_TYPES.GET_USAGE_STATS,
      MESSAGE_TYPES.CLEAR_USAGE_STATS,
      MESSAGE_TYPES.TEST_TTS,
    ]) {
      const res = await mock.listeners.message[0](
        { type },
        { tab: { id: 1, url: "https://example.com" } },
      );
      expect(res.ok).toBe(false);
      expect(res.code).toBe("FORBIDDEN");
    }

    // TOCTOU: slow storage.get resolving with stale config must not overwrite newer storage.onChanged value.
    let resolveSlowGet!: (val: any) => void;
    const baseGet = mock.adapter.storage.get.bind(mock.adapter.storage);
    let interceptOnce = true;
    const toctouMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "sk-old",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const origGet = toctouMock.adapter.storage.get.bind(
      toctouMock.adapter.storage,
    );
    toctouMock.adapter.storage.get = (defaults: any) => {
      if (interceptOnce) {
        interceptOnce = false;
        return new Promise((resolve) => {
          resolveSlowGet = resolve;
        });
      }
      return origGet(defaults);
    };
    const seenKeys: string[] = [];
    const bg2 = initBackgroundApp(toctouMock.adapter, {
      persistentCache: null,
      translator: {
        async translateItems({ aiConfig, items }) {
          seenKeys.push(aiConfig.apiKey);
          return {
            ok: true,
            items: items.map((i: any) => ({ id: i.id, t: "ok" })),
            thinkingLevel: "off",
          };
        },
      },
    });
    const p1 = toctouMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["first"],
    });
    await toctouMock.adapter.storage.set({ apiKey: "sk-fresh" });
    resolveSlowGet({
      ...toctouMock.store,
      apiKey: "sk-old",
    });
    await p1;
    await toctouMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["second"],
    });
    expect(seenKeys.at(-1)).toBe("sk-fresh");
    bg.destroy();
    bg2.destroy();
    void baseGet;
  });

  test("regression: OPTIONS_ONLY_MESSAGE_TYPES accepts real tabbed options page senders and rejects spoofed web, subframe, and mismatched senders", async () => {
    const optionsMessageTypes = [
      MESSAGE_TYPES.TEST_CONNECTION,
      MESSAGE_TYPES.LIST_MODELS,
      MESSAGE_TYPES.TEST_TTS,
      MESSAGE_TYPES.GET_CACHE_STATS,
      MESSAGE_TYPES.CLEAR_CACHE,
      MESSAGE_TYPES.GET_USAGE_STATS,
      MESSAGE_TYPES.CLEAR_USAGE_STATS,
    ];

    const makeBackground = (meta: Record<string, string> = {}) => {
      const mock = createMockAdapter({
        provider: "deepseek",
        model: "deepseek-chat",
        apiKey: "sk-options-sender",
        baseUrl: "",
        targetLang: "Simplified Chinese",
      });
      Object.assign(mock.adapter.meta, meta);
      const bg = initBackgroundApp(mock.adapter, {
        persistentCache: null,
        translatorService: {
          async testConnection() {
            return { ok: true, latencyMs: 1, sample: "ok" };
          },
          async getCacheStats() {
            return {
              ok: true,
              memoryCount: 0,
              memoryCapacity: 2000,
              persistentCount: 0,
              persistentCapacity: 5000,
              persistentAvailable: false,
            };
          },
          async clearCache() {
            return { ok: true, memoryCount: 0, persistentCount: 0 };
          },
        } as any,
        ttsService: {
          async synthesize() {
            return { ok: true };
          },
          async clearCache() {
            return { ok: true };
          },
        } as any,
        listModels: async () => ({ ok: true, models: [] }),
        usageTracker: {
          async getStats() {
            return { ok: true, totals: { requests: 0, totalTokens: 0 } };
          },
          async clear() {
            return { ok: true, totals: { requests: 0, totalTokens: 0 } };
          },
          async recordTranslationUsage() {},
        } as any,
      });
      return {
        handler: mock.listeners.message[0],
        destroy: () => bg.destroy(),
      };
    };

    const expectAllowed = async (
      handler: (message: any, sender?: any) => Promise<any>,
      sender: Record<string, any>,
    ) => {
      for (const type of optionsMessageTypes) {
        const res = await handler({ type }, sender);
        expect(res.code).not.toBe("FORBIDDEN");
      }
    };

    const expectForbidden = async (
      handler: (message: any, sender?: any) => Promise<any>,
      sender: Record<string, any> | undefined,
    ) => {
      for (const type of optionsMessageTypes) {
        const res = await handler({ type }, sender);
        expect(res.ok).toBe(false);
        expect(res.code).toBe("FORBIDDEN");
      }
    };

    // Chrome: open_in_tab options page in a real tab includes sender.tab.
    const chromeId = "abcdefghijklmnopabcdefghijklmnop";
    const chromeOptionsUrl = `chrome-extension://${chromeId}/options.html`;
    const chromeBg = makeBackground({
      extensionId: chromeId,
      optionsUrl: chromeOptionsUrl,
    });
    await expectAllowed(chromeBg.handler, {
      id: chromeId,
      url: `${chromeOptionsUrl}#usage`,
      frameId: 0,
      tab: { id: 11, url: `${chromeOptionsUrl}#usage` },
    });

    // Firefox: moz-extension URL with query/hash still matches options pathname.
    const firefoxUuid = "6b1f4c2a-9d3e-4a7b-8c5d-2e0f1a3b4c5d";
    const firefoxOptionsUrl = `moz-extension://${firefoxUuid}/options.html`;
    const firefoxBg = makeBackground({
      extensionId: firefoxUuid,
      optionsUrl: firefoxOptionsUrl,
    });
    await expectAllowed(firefoxBg.handler, {
      id: firefoxUuid,
      url: `${firefoxOptionsUrl}?a=1#usage`,
      frameId: 0,
      tab: { id: 12, url: `${firefoxOptionsUrl}?a=1#usage` },
    });

    // Safari: case-insensitive extension host and sender.tab.url fallback when sender.url is omitted.
    const safariUuid = "ABCDEF01-2345-6789-ABCD-EF0123456789";
    const safariOptionsUrl = `safari-web-extension://${safariUuid}/options.html`;
    const safariBg = makeBackground({
      extensionId: "safari-extension-id",
      optionsUrl: safariOptionsUrl,
    });
    await expectAllowed(safariBg.handler, {
      id: "safari-extension-id",
      tab: {
        id: 13,
        url: `safari-web-extension://${safariUuid.toLowerCase()}/options.html`,
      },
    });

    const rejectedSenders: Array<{
      name: string;
      sender: Record<string, any>;
    }> = [
      {
        name: "https web page",
        sender: {
          id: chromeId,
          url: "https://example.com/options.html",
          frameId: 0,
          tab: { id: 21, url: "https://example.com/options.html" },
        },
      },
      {
        name: "http localhost page",
        sender: {
          id: chromeId,
          url: "http://localhost/options.html",
          frameId: 0,
          tab: { id: 22, url: "http://localhost/options.html" },
        },
      },
      {
        name: "about:blank",
        sender: {
          id: chromeId,
          url: "about:blank",
          frameId: 0,
          tab: { id: 23, url: "about:blank" },
        },
      },
      {
        name: "blob URL",
        sender: {
          id: chromeId,
          url: "blob:https://example.com/7a6b5c4d",
          frameId: 0,
          tab: { id: 24, url: "blob:https://example.com/7a6b5c4d" },
        },
      },
      {
        name: "different extension host",
        sender: {
          id: chromeId,
          url: "chrome-extension://other-ext/options.html",
          frameId: 0,
          tab: { id: 25, url: "chrome-extension://other-ext/options.html" },
        },
      },
      {
        name: "same extension non-options path",
        sender: {
          id: chromeId,
          url: `chrome-extension://${chromeId}/other.html`,
          frameId: 0,
          tab: { id: 26, url: `chrome-extension://${chromeId}/other.html` },
        },
      },
      {
        name: "subframe",
        sender: {
          id: chromeId,
          url: chromeOptionsUrl,
          frameId: 1,
          tab: { id: 27, url: chromeOptionsUrl },
        },
      },
      {
        name: "mismatched sender.id with tab",
        sender: {
          id: "other-extension-id",
          url: chromeOptionsUrl,
          frameId: 0,
          tab: { id: 28, url: chromeOptionsUrl },
        },
      },
      {
        name: "mismatched sender.id without tab",
        sender: {
          id: "other-extension-id",
          url: chromeOptionsUrl,
          frameId: 0,
        },
      },
      {
        name: "spoofed sender.url with valid tab url",
        sender: {
          id: chromeId,
          url: "https://evil.com",
          frameId: 0,
          tab: { id: 29, url: chromeOptionsUrl },
        },
      },
      {
        name: "non-tab sender with evil sender.url",
        sender: {
          id: chromeId,
          url: "https://evil.com",
          frameId: 0,
        },
      },
    ];

    for (const { sender } of rejectedSenders) {
      await expectForbidden(chromeBg.handler, sender);
    }

    chromeBg.destroy();
    firefoxBg.destroy();
    safariBg.destroy();

    // Tabbed sender must fail closed when the adapter has no optionsUrl identity.
    const missingOptionsUrlBg = makeBackground({ extensionId: chromeId });
    await expectForbidden(missingOptionsUrlBg.handler, {
      id: chromeId,
      url: chromeOptionsUrl,
      frameId: 0,
      tab: { id: 30, url: chromeOptionsUrl },
    });
    missingOptionsUrlBg.destroy();
  });

  test("regression: usage-tracker preserves 7-day history on transient storage read failure and records cacheWrite", async () => {
    const fixedNow = Date.parse("2026-12-27T12:00:00Z");
    const mock = createMockAdapter({});
    let failRead = false;
    const origGet = mock.adapter.storage.get.bind(mock.adapter.storage);
    mock.adapter.storage.get = (keys: any) => {
      if (failRead) return Promise.reject(new Error("storage unavailable"));
      return origGet(keys);
    };
    const tracker = createUsageTracker({
      storage: mock.adapter.storage,
      now: () => fixedNow,
    });
    await tracker.recordTranslationUsage({
      input: 100,
      output: 20,
      cacheRead: 5,
      cacheWrite: 12,
      totalTokens: 137,
    });
    failRead = true;
    await tracker.recordTranslationUsage({
      input: 50,
      output: 10,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 60,
    });
    failRead = false;
    const stats = await tracker.getStats();
    expect(stats.totals.cacheWrite).toBe(12);
    expect(stats.totals.totalTokens).toBe(137);
    expect(stats.totals.requests).toBe(1);
    expect(mock.store[TOKEN_USAGE_STORAGE_KEY]).toBeTruthy();
  });

  test("regression: options-app isolates provider drafts, avoids phantom dirty, normalizes trailing slashes, preserves disabled TTS creds, handles storage.set errors, deduplicates init IPC, and aborts listeners on destroy", async () => {
    const ipcCounts: Record<string, number> = {};
    const mock = createMockAdapter(
      {
        provider: "deepseek",
        model: "deepseek-chat",
        apiKey: "sk-ds",
        baseUrl: "",
        targetLang: "Simplified Chinese",
        ttsEnabled: true,
        ttsBaseUrl: "https://tts.example/v1",
        ttsApiKey: "sk-tts",
        ttsModel: "tts-1",
        ttsVoice: "alloy",
      },
      {
        sendToBackground: async (msg: any) => {
          ipcCounts[msg.type] = (ipcCounts[msg.type] ?? 0) + 1;
          if (msg.type === MESSAGE_TYPES.GET_CACHE_STATS) {
            return {
              ok: true,
              memoryCount: 0,
              memoryCapacity: 1000,
              persistentCount: 0,
              persistentCapacity: 5000,
              persistentAvailable: true,
            };
          }
          if (msg.type === MESSAGE_TYPES.GET_USAGE_STATS) {
            return {
              ok: true,
              days: [],
              totals: {
                input: 0,
                output: 0,
                cacheRead: 0,
                cacheWrite: 0,
                totalTokens: 0,
                requests: 0,
                missingUsageRequests: 0,
              },
            };
          }
          return { ok: true };
        },
      },
    );
    const doc = createOptionsDomStub() as any;
    const cacheStatsMeta = doc.createElement("span");
    cacheStatsMeta.id = "cache-stats-meta";
    doc.body.appendChild(cacheStatsMeta);
    doc.defaultView.navigator = { platform: "MacIntel" };
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    await waitFor(
      () => (ipcCounts[MESSAGE_TYPES.GET_USAGE_STATS] ?? 0) >= 1,
      500,
    );

    // Deduplicated startup stats fetches.
    expect(ipcCounts[MESSAGE_TYPES.GET_USAGE_STATS]).toBe(1);
    expect(ipcCounts[MESSAGE_TYPES.GET_CACHE_STATS]).toBe(1);

    // Fresh load has dirty === false.
    const dirtyBadge = doc.getElementById("config-dirty-badge")!;
    expect(dirtyBadge.hidden).toBe(true);

    // Provider-switch draft isolation & round-trip restore.
    const apiKeyIn = doc.getElementById("apikey-input")!;
    const baseUrlIn = doc.getElementById("baseurl-input")!;
    baseUrlIn.value = "https://ds-proxy.example/v1/";
    baseUrlIn.dispatchEvent({ type: "input" });
    ctrl.setProvider("openai");
    expect(apiKeyIn.value).toBe("");
    apiKeyIn.value = "sk-oa-draft";
    apiKeyIn.dispatchEvent({ type: "input" });
    baseUrlIn.value = "https://oa-proxy.example/v1";
    baseUrlIn.dispatchEvent({ type: "input" });
    ctrl.setProvider("deepseek");
    expect(apiKeyIn.value).toBe("sk-ds");
    expect(baseUrlIn.value).toBe("https://ds-proxy.example/v1/");
    ctrl.setProvider("openai");
    expect(apiKeyIn.value).toBe("sk-oa-draft");
    expect(baseUrlIn.value).toBe("https://oa-proxy.example/v1");
    ctrl.setProvider("deepseek");

    // Trailing slash normalization clears dirty badge once saved.
    const saveSlash = await ctrl.saveConfig();
    expect(saveSlash.ok).toBe(true);
    expect(mock.store.baseUrl).toBe("https://ds-proxy.example/v1");
    expect(baseUrlIn.value).toBe("https://ds-proxy.example/v1");
    expect(dirtyBadge.hidden).toBe(true);

    // Disabling TTS saves only { ttsEnabled: false }, preserving credentials.
    const ttsToggle = doc.getElementById("tts-enabled-input")!;
    ttsToggle.checked = false;
    ttsToggle.dispatchEvent({ type: "change" });
    const ttsDisable = await ctrl.saveTtsConfig();
    expect(ttsDisable.ok).toBe(true);
    expect(mock.store.ttsEnabled).toBe(false);
    expect(mock.store.ttsApiKey).toBe("sk-tts");
    expect(mock.store.ttsBaseUrl).toBe("https://tts.example/v1");

    // storage.set rejection surfaces error without mutating saved store.
    const origSet = mock.adapter.storage.set.bind(mock.adapter.storage);
    mock.adapter.storage.set = () => Promise.reject(new Error("disk full"));
    apiKeyIn.value = "sk-should-not-persist";
    apiKeyIn.dispatchEvent({ type: "input" });
    const failedSave = await ctrl.saveConfig();
    expect(failedSave.ok).toBe(false);
    expect(mock.store.apiKey).toBe("sk-ds");
    expect(
      doc.getElementById("config-error")!.textContent.length,
    ).toBeGreaterThan(0);
    mock.adapter.storage.set = origSet;

    // Shortcut recorder: Mac Cmd+Space & Cmd+Alt+KeyI reserved, repeat/isComposing ignored,
    // Esc clears error, tab switch cancels recording.
    ctrl.switchSection("shortcuts");
    const pageIn = doc.getElementById("shortcut-page-input")!;
    const errEl = doc.getElementById("shortcuts-error")!;
    pageIn.dispatchEvent({ type: "focus" });
    pageIn.dispatchEvent({
      type: "keydown",
      code: "Space",
      key: " ",
      metaKey: true,
    });
    expect(errEl.textContent).toContain("保留");
    pageIn.dispatchEvent({
      type: "keydown",
      code: "KeyI",
      key: "ˆ",
      metaKey: true,
      altKey: true,
    });
    expect(errEl.textContent).toContain("保留");
    pageIn.dispatchEvent({
      type: "keydown",
      code: "KeyM",
      key: "m",
      ctrlKey: true,
      shiftKey: true,
      repeat: true,
    });
    expect(pageIn.classList.contains("is-recording")).toBe(true);
    pageIn.dispatchEvent({
      type: "keydown",
      code: "KeyM",
      key: "m",
      ctrlKey: true,
      shiftKey: true,
      isComposing: true,
    });
    expect(pageIn.classList.contains("is-recording")).toBe(true);
    pageIn.dispatchEvent({ type: "keydown", code: "Escape", key: "Escape" });
    expect(pageIn.classList.contains("is-recording")).toBe(false);
    expect(errEl.textContent).toBe("");
    pageIn.dispatchEvent({ type: "focus" });
    expect(pageIn.classList.contains("is-recording")).toBe(true);
    ctrl.switchSection("ai");
    expect(pageIn.classList.contains("is-recording")).toBe(false);

    // destroy() aborts listeners cleanly.
    ctrl.destroy();
    const callsBefore = ipcCounts[MESSAGE_TYPES.TEST_CONNECTION] ?? 0;
    doc.getElementById("test-connection-btn")!.click();
    await Bun.sleep(10);
    expect(ipcCounts[MESSAGE_TYPES.TEST_CONNECTION] ?? 0).toBe(callsBefore);

    // Fresh install (empty storage) starts with dirty === false.
    const freshMock = createMockAdapter({});
    const freshDoc = createOptionsDomStub() as any;
    freshDoc.defaultView.navigator = { platform: "Win32" };
    const freshCtrl = initOptionsApp(freshMock.adapter, freshDoc);
    await freshCtrl.ready;
    expect(freshDoc.getElementById("config-dirty-badge")!.hidden).toBe(true);

    // Non-Mac Meta+KeyL is rejected as OS-reserved.
    freshCtrl.switchSection("shortcuts");
    const winPageIn = freshDoc.getElementById("shortcut-page-input")!;
    winPageIn.dispatchEvent({ type: "focus" });
    winPageIn.dispatchEvent({
      type: "keydown",
      code: "KeyL",
      key: "l",
      metaKey: true,
    });
    expect(freshDoc.getElementById("shortcuts-error")!.textContent).toContain(
      "保留",
    );
    freshCtrl.destroy();
  });

  test("options-app keeps host permissions banner hidden when permissions API is omitted or host permissions are granted", async () => {
    const legacyMock = createMockAdapter({ targetLang: "Simplified Chinese" });
    const legacyDoc = createOptionsDomStub();
    const legacyCtrl = initOptionsApp(legacyMock.adapter, legacyDoc);
    await legacyCtrl.ready;
    expect(legacyDoc.getElementById("host-permissions-banner")!.hidden).toBe(
      true,
    );
    legacyCtrl.destroy();

    let containsOrigins: string[] | undefined;
    const grantedMock = createMockAdapter({ targetLang: "Simplified Chinese" });
    (grantedMock.adapter as any).permissions = {
      requiredOrigins: ["https://*/*", "http://localhost/*"],
      contains: async (origins: string[]) => {
        containsOrigins = origins;
        return true;
      },
      request: async () => true,
    };
    const grantedDoc = createOptionsDomStub();
    const grantedCtrl = initOptionsApp(grantedMock.adapter, grantedDoc);
    await grantedCtrl.ready;
    expect(containsOrigins).toEqual(["https://*/*", "http://localhost/*"]);
    expect(grantedDoc.getElementById("host-permissions-banner")!.hidden).toBe(
      true,
    );
    grantedCtrl.destroy();
  });

  test("options-app shows the missing host permissions banner, preserves the grant click gesture, handles denial, and syncs locale and permission changes", async () => {
    const zh = getOptionsMessages("zh-CN");
    const en = getOptionsMessages("en");
    const origins = ["https://*/*", "http://localhost/*"];
    let containsResult = false;
    let containsCalls = 0;
    let changeListener: (() => void) | null = null;
    let unsubscribed = false;
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    mock.adapter.meta.browserName = "firefox";
    (mock.adapter as any).permissions = {
      requiredOrigins: origins,
      contains: async (requested?: string[]) => {
        containsCalls += 1;
        expect(requested).toEqual(origins);
        return containsResult;
      },
      request: async () => true,
      onChanged: (callback: () => void) => {
        changeListener = callback;
        return () => {
          unsubscribed = true;
          changeListener = null;
        };
      },
    };
    const doc = createOptionsDomStub();
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;

    const banner = doc.getElementById("host-permissions-banner")!;
    const title = doc.getElementById("host-permissions-title")!;
    const desc = doc.getElementById("host-permissions-desc")!;
    const feedback = doc.getElementById("host-permissions-feedback")!;
    const grantBtn = doc.getElementById("host-permissions-grant-btn") as any;
    expect(banner.hidden).toBe(false);
    expect(containsCalls).toBeGreaterThanOrEqual(1);
    expect(title.textContent).toBe(zh.hostPermissionsTitle);
    expect(desc.textContent).toBe(zh.hostPermissionsDesc);
    expect(grantBtn.textContent).toBe(zh.hostPermissionsGrantBtn);
    expect(feedback.hidden).toBe(true);

    // Clicking Grant invokes permissions.request synchronously before resolving.
    let resolveRequest!: (granted: boolean) => void;
    const requestCalls: Array<string[] | undefined> = [];
    let requestInvoked = false;
    (mock.adapter as any).permissions.request = (requested?: string[]) => {
      requestInvoked = true;
      requestCalls.push(requested);
      return new Promise<boolean>((resolve) => {
        resolveRequest = resolve;
      });
    };
    grantBtn.click();
    expect(requestInvoked).toBe(true);
    expect(requestCalls[0]).toEqual(origins);
    expect(grantBtn.disabled).toBe(true);
    expect(banner.hidden).toBe(false);

    // Denial keeps the banner visible with localized feedback and re-enables the button.
    resolveRequest(false);
    await waitFor(
      () =>
        feedback.hidden === false &&
        feedback.textContent === zh.hostPermissionsDenied &&
        grantBtn.disabled === false,
      1000,
      "denied permission feedback",
    );
    expect(banner.hidden).toBe(false);

    // Locale changes update the visible banner live, including denial feedback.
    await mock.adapter.storage.set({ targetLang: "English" });
    await waitFor(
      () => title.textContent === en.hostPermissionsTitle,
      1000,
      "banner locale refresh",
    );
    expect(desc.textContent).toBe(en.hostPermissionsDesc);
    expect(grantBtn.textContent).toBe(en.hostPermissionsGrantBtn);
    expect(feedback.textContent).toBe(en.hostPermissionsDenied);

    // Successful grant hides the banner and clears denial feedback.
    (mock.adapter as any).permissions.request = async (
      requested?: string[],
    ) => {
      requestCalls.push(requested);
      return true;
    };
    grantBtn.click();
    await waitFor(
      () => banner.hidden === true,
      1000,
      "banner hidden after grant",
    );
    expect(feedback.hidden).toBe(true);
    expect(feedback.textContent).toBe("");

    // Permission change events refresh the banner state live.
    containsResult = false;
    changeListener?.();
    await waitFor(
      () => banner.hidden === false,
      1000,
      "banner shown after permission change",
    );
    expect(title.textContent).toBe(en.hostPermissionsTitle);
    containsResult = true;
    changeListener?.();
    await waitFor(
      () => banner.hidden === true,
      1000,
      "banner hidden after permission restored",
    );

    ctrl.destroy();
    expect(unsubscribed).toBe(true);
  });

  test("options-app renders Safari-specific host permissions description", async () => {
    const zh = getOptionsMessages("zh-CN");
    const mock = createMockAdapter({ targetLang: "Simplified Chinese" });
    mock.adapter.meta.browserName = "safari";
    (mock.adapter as any).permissions = {
      requiredOrigins: ["https://*/*"],
      contains: async () => false,
      request: async () => false,
    };
    const doc = createOptionsDomStub();
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    expect(doc.getElementById("host-permissions-banner")!.hidden).toBe(false);
    expect(doc.getElementById("host-permissions-desc")!.textContent).toBe(
      zh.hostPermissionsDescSafari,
    );
    expect(zh.hostPermissionsDescSafari).not.toBe(zh.hostPermissionsDesc);
    expect(zh.hostPermissionsDescSafari).toContain("Safari");
    ctrl.destroy();
  });

  test("background-app opens options on context menu delivery failure only when host permissions are missing on http(s) pages", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    let missing = true;
    let delivered: boolean | undefined = false;
    let containsCalls = 0;
    (mock.adapter as any).permissions = {
      requiredOrigins: ["https://*/*"],
      contains: async () => {
        containsCalls += 1;
        return !missing;
      },
      request: async () => true,
    };
    (mock.adapter.tabs as any).sendToTab = async (
      tabId: number,
      message: any,
    ) => {
      mock.calls.tabMessages.push({ tabId, ...message });
      return delivered;
    };
    const background = initBackgroundApp(mock.adapter);
    const click = mock.listeners.menuClicked[0];

    await click(
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 7, url: "https://example.com/article" },
    );
    expect(mock.calls.openOptions).toBe(1);
    expect(containsCalls).toBeGreaterThanOrEqual(1);

    await click(
      {
        menuItemId: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
        selectionText: "Hello",
      },
      { id: 7, url: "http://example.com/article" },
    );
    expect(mock.calls.openOptions).toBe(2);
    expect(mock.calls.tabMessages.length).toBe(2);

    await click(
      {
        menuItemId: CONTEXT_MENU_IDS.SPEAK_SELECTION,
        selectionText: "Hello",
      },
      { id: 7, url: "https://example.com/article" },
    );
    expect(mock.calls.openOptions).toBe(3);

    // Granted permissions, non-http(s) URLs, and legacy undefined delivery do not open options.
    missing = false;
    await click(
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 7, url: "https://example.com/article" },
    );
    expect(mock.calls.openOptions).toBe(3);

    missing = true;
    await click(
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 7, url: "file:///tmp/page.html" },
    );
    await click(
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 7, url: "chrome://extensions" },
    );
    await click({ menuItemId: CONTEXT_MENU_IDS.TOGGLE }, { id: 7 });
    expect(mock.calls.openOptions).toBe(3);

    delivered = true;
    await click(
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 7, url: "https://example.com/article" },
    );
    expect(mock.calls.openOptions).toBe(3);

    delivered = undefined;
    await click(
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 7, url: "https://example.com/article" },
    );
    expect(mock.calls.openOptions).toBe(3);

    background.destroy();
  });

  test("background-app surfaces PERMISSION_REQUIRED for upstream/network failures when host permissions are missing", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "English",
      ttsEnabled: true,
      ttsBaseUrl: "https://api.openai.com/v1",
      ttsApiKey: "sk-tts",
      ttsModel: "gpt-4o-mini-tts",
      ttsVoice: "alloy",
    });
    let missing = true;
    (mock.adapter as any).permissions = {
      requiredOrigins: ["https://*/*"],
      contains: async () => !missing,
      request: async () => true,
    };
    let translateMode: "upstream" | "throw" = "upstream";
    const translator = {
      async translateItems() {
        if (translateMode === "throw") {
          throw new TypeError("Failed to fetch");
        }
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: "network down via upstream",
        };
      },
      async translateStudy() {
        return {
          ok: false,
          code: "NETWORK_ERROR",
          error: "network down via study",
        };
      },
    };
    const ttsService = {
      async synthesize() {
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: "network down via tts",
        };
      },
      async clearCache() {
        return { ok: true };
      },
    };
    const listModels = async () => ({
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "network down via models",
    });
    let onConnectHandler: any = null;
    (mock.adapter.messaging as any).onConnect = (handler: any) => {
      onConnectHandler = handler;
      return () => {
        onConnectHandler = null;
      };
    };
    const background = initBackgroundApp(mock.adapter, {
      translator,
      ttsService,
      listModels,
      persistentCache: null,
    });
    const handler = mock.listeners.message[0];
    const localized = formatErrorMessage("en", "hostPermissionMissing");
    expect(FATAL_ERROR_CODES.has("PERMISSION_REQUIRED")).toBe(true);

    const batch = await handler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello"],
    });
    expect(batch).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    const study = await handler({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY,
      text: "ubiquitous",
    });
    expect(study).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    const testConnection = await handler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-a",
        baseUrl: "",
      },
      targetLang: "English",
    });
    expect(testConnection).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    const models = await handler({
      type: MESSAGE_TYPES.LIST_MODELS,
      locale: "en",
      aiConfig: {
        provider: "deepseek",
        apiKey: "sk-a",
        baseUrl: "",
      },
    });
    expect(models).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    const speak = await handler({
      type: MESSAGE_TYPES.SPEAK_TEXT,
      text: "Hello",
    });
    expect(speak).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    const testTts = await handler({
      type: MESSAGE_TYPES.TEST_TTS,
      locale: "en",
      ttsConfig: {
        ttsEnabled: true,
        ttsBaseUrl: "https://api.openai.com/v1",
        ttsApiKey: "sk-tts",
        ttsModel: "gpt-4o-mini-tts",
        ttsVoice: "alloy",
      },
    });
    expect(testTts).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    // Caught TypeError (failed fetch) also maps to PERMISSION_REQUIRED on missing permissions.
    translateMode = "throw";
    const thrown = await handler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      aiConfig: {
        provider: "deepseek",
        model: "deepseek-flash",
        apiKey: "sk-a",
        baseUrl: "",
      },
      targetLang: "English",
    });
    expect(thrown).toEqual({
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    // Stream port failures map to STREAM_EVENT_TYPES.ERROR with PERMISSION_REQUIRED.
    expect(typeof onConnectHandler).toBe("function");
    const posted: any[] = [];
    let onPortMessage: any = null;
    onConnectHandler({
      name: PORT_NAMES.TRANSLATE_STREAM,
      sender: { tab: { url: "https://example.com" } },
      postMessage: (message: any) => posted.push(message),
      onMessage: (fn: any) => {
        onPortMessage = fn;
        return () => {};
      },
      onDisconnect: () => () => {},
      disconnect() {},
    });
    await onPortMessage({ requestId: "req-1", texts: ["Hello"] });
    expect(posted.at(-1)).toEqual({
      requestId: "req-1",
      type: STREAM_EVENT_TYPES.ERROR,
      code: "PERMISSION_REQUIRED",
      error: localized,
    });

    // When permissions are granted, failures pass through untouched.
    translateMode = "upstream";
    missing = false;
    const granted = await handler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello"],
    });
    expect(granted).toMatchObject({
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "network down via upstream",
    });

    // Works without an optional permissions domain (fail-safe legacy behavior).
    const legacyMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "English",
    });
    const legacyBackground = initBackgroundApp(legacyMock.adapter, {
      translator,
      persistentCache: null,
    });
    translateMode = "upstream";
    const legacyResult = await legacyMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello"],
    });
    expect(legacyResult).toMatchObject({
      ok: false,
      code: "UPSTREAM_ERROR",
    });

    legacyBackground.destroy();
    background.destroy();
  });
});
