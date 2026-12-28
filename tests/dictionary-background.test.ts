import { describe, expect, test } from "bun:test";
import { initBackgroundApp } from "../extension/core/background-app.js";
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  MESSAGE_TYPES,
  normalizeConfig,
  validateTranslateConfig,
} from "../extension/core/protocol.js";
import { createMockAdapter } from "./fixtures/mock-adapter.ts";
import { createOptionsDomStub } from "./fixtures/options-dom-stub.ts";

const DICTIONARY_JSON = JSON.stringify({
  settings: "设置",
  docs: "文档",
  breadcrumbs: "面包屑导航",
  sidebar: "侧边栏",
  guide: "指南",
  outline: "大纲",
});

function setupBackground(
  options: {
    config?: Record<string, unknown>;
    assetJson?: string;
    deps?: Record<string, unknown>;
  } = {},
) {
  const mock = createMockAdapter({
    provider: "deepseek",
    model: "deepseek-chat",
    apiKey: "sk-test",
    baseUrl: "",
    targetLang: "Simplified Chinese",
    ...(options.config ?? {}),
  });
  const fetchCalls: string[] = [];
  (mock.adapter as any).assets = {
    async fetchText(path: string) {
      fetchCalls.push(path);
      return options.assetJson ?? DICTIONARY_JSON;
    },
  };
  const translatorCalls: any[] = [];
  const studyCalls: any[] = [];
  const usageCalls: any[] = [];
  const persistentReads: string[][] = [];
  const persistentWrites: Array<Array<{ key: string; value: string }>> = [];
  const translator = {
    async translateItems({ items }: any) {
      translatorCalls.push(items);
      return {
        ok: true,
        items: items.map((item: any) => ({
          id: item.id,
          t: `AI:${item.t}`,
        })),
        thinkingLevel: "off",
        usage: { inputTokens: 2, outputTokens: 3, totalTokens: 5, requests: 1 },
      };
    },
    async translateStudy({ text }: any) {
      studyCalls.push(text);
      return {
        ok: true,
        thinkingLevel: "off",
        usage: null,
        study: { t: "学习", p: "/stʌdi/", pos: "n." },
      };
    },
  };
  const persistentCache = {
    available: true,
    capacity: 5000,
    async getMany(keys: string[]) {
      persistentReads.push(keys);
      return new Map();
    },
    async setMany(entries: Array<{ key: string; value: string }>) {
      persistentWrites.push(entries);
    },
    async count() {
      return 0;
    },
    async clear() {},
  };
  const usageTracker = {
    async recordTranslationUsage(usage: any) {
      usageCalls.push(usage);
    },
    async getStats() {
      return { ok: true };
    },
    async clear() {
      return { ok: true };
    },
  };
  const bg = initBackgroundApp(mock.adapter, {
    translator,
    persistentCache,
    usageTracker,
    ...(options.deps ?? {}),
  });
  const send = (message: any, sender?: any) =>
    mock.listeners.message[0](
      message,
      sender ?? { tab: { id: 1, url: "https://example.com/article" } },
    );
  return {
    mock,
    bg,
    send,
    fetchCalls,
    translatorCalls,
    studyCalls,
    usageCalls,
    persistentReads,
    persistentWrites,
  };
}

describe("dictionary background/options integration", () => {
  test("background TRANSLATE_BATCH resolves dictionary hits with zero cache/network/usage work", async () => {
    const h = setupBackground();
    const res = await h.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Settings", "Docs"],
    });
    expect(res.ok).toBe(true);
    expect(res.translations).toEqual(["设置", "文档"]);
    expect(res.meta.dictionaryHits).toBe(2);
    expect(res.meta.cacheHits).toBe(0);
    expect(res.meta.translated).toBe(0);
    expect(h.fetchCalls).toEqual(["dict/en-zh-cn.json"]);
    expect(h.translatorCalls).toEqual([]);
    expect(h.usageCalls).toEqual([]);
    expect(h.persistentReads).toEqual([]);
    expect(h.persistentWrites).toEqual([]);

    // Toggle off via storage change invalidates config and falls back to AI.
    await h.mock.adapter.storage.set({ dictionaryEnabled: false });
    const afterToggle = await h.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Settings"],
    });
    expect(afterToggle.ok).toBe(true);
    expect(afterToggle.translations).toEqual(["AI:Settings"]);
    expect(afterToggle.meta.dictionaryHits).toBe(0);
    expect(h.translatorCalls).toHaveLength(1);
    expect(h.usageCalls).toHaveLength(1);
    h.bg.destroy();
  });

  test("background skips dictionary when disabled, for non-zh-CN targets, and when config is invalid", async () => {
    const disabled = setupBackground({ config: { dictionaryEnabled: false } });
    const resDisabled = await disabled.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Settings"],
    });
    expect(resDisabled.ok).toBe(true);
    expect(resDisabled.translations).toEqual(["AI:Settings"]);
    expect(disabled.fetchCalls).toEqual([]);
    expect(disabled.translatorCalls).toHaveLength(1);
    disabled.bg.destroy();

    const japanese = setupBackground({ config: { targetLang: "Japanese" } });
    const resJapanese = await japanese.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Settings"],
    });
    expect(resJapanese.ok).toBe(true);
    expect(resJapanese.translations).toEqual(["AI:Settings"]);
    expect(japanese.fetchCalls).toEqual([]);
    japanese.bg.destroy();

    const unconfigured = setupBackground({
      config: { provider: "", model: "", apiKey: "", baseUrl: "" },
    });
    const resUnconfigured = await unconfigured.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Settings"],
    });
    expect(resUnconfigured).toMatchObject({
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
    });
    expect(unconfigured.fetchCalls).toEqual([]);
    expect(unconfigured.translatorCalls).toEqual([]);
    unconfigured.bg.destroy();
  });

  test("Study Mode stays AI-only and stream port path uses dictionary fast path", async () => {
    const study = setupBackground();
    const studyRes = await study.send({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY,
      text: "Settings",
    });
    expect(studyRes.ok).toBe(true);
    expect(studyRes.translation).toBe("学习");
    expect(study.fetchCalls).toEqual([]);
    expect(study.studyCalls).toEqual(["Settings"]);
    expect(study.translatorCalls).toEqual([]);
    // Even Study Mode's non-candidate batch fallback must bypass the dictionary.
    const studyFallback = await study.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Settings"],
      skipDictionary: true,
    });
    expect(studyFallback.ok).toBe(true);
    expect(studyFallback.translations).toEqual(["AI:Settings"]);
    expect(studyFallback.meta.dictionaryHits).toBe(0);
    expect(study.fetchCalls).toEqual([]);
    expect(study.translatorCalls).toHaveLength(1);
    study.bg.destroy();

    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "sk-test",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const fetchCalls: string[] = [];
    (mock.adapter as any).assets = {
      async fetchText(path: string) {
        fetchCalls.push(path);
        return DICTIONARY_JSON;
      },
    };
    let connectHandler: ((port: any) => void) | null = null;
    (mock.adapter.messaging as any).onConnect = (handler: any) => {
      connectHandler = handler;
      return () => {};
    };
    const translatorCalls: any[] = [];
    const bg = initBackgroundApp(mock.adapter, {
      persistentCache: null,
      translator: {
        async translateItems({ items }: any) {
          translatorCalls.push(items);
          return {
            ok: true,
            items: items.map((i: any) => ({ id: i.id, t: `AI:${i.t}` })),
            thinkingLevel: "off",
          };
        },
      },
    });
    expect(connectHandler).not.toBeNull();
    const posted: any[] = [];
    let messageHandler: ((message: any) => Promise<void>) | null = null;
    const port = {
      name: "pi-trans-stream",
      postMessage(message: any) {
        posted.push(message);
      },
      onMessage(handler: any) {
        messageHandler = handler;
        return () => {};
      },
      onDisconnect() {
        return () => {};
      },
      disconnect() {},
    };
    connectHandler!(port);
    await messageHandler!({ requestId: "dict-stream", texts: ["Settings"] });
    expect(fetchCalls).toEqual(["dict/en-zh-cn.json"]);
    expect(translatorCalls).toEqual([]);
    expect(posted).toContainEqual({
      requestId: "dict-stream",
      type: "ITEM",
      index: 0,
      text: "设置",
      cacheHit: false,
    });
    const done = posted.find(
      (message) =>
        message.requestId === "dict-stream" && message.type === "DONE",
    );
    expect(done?.meta?.dictionaryHits).toBe(1);
    bg.destroy();
  });

  test("background memoizes normalized/validated translate context per config generation", async () => {
    let normalizeCalls = 0;
    let validateCalls = 0;
    const h = setupBackground({
      deps: {
        normalizeConfig(raw: any) {
          normalizeCalls += 1;
          return normalizeConfig(raw);
        },
        validateTranslateConfig(raw: any, opts: any) {
          validateCalls += 1;
          return validateTranslateConfig(raw, opts);
        },
      },
    });
    for (let i = 0; i < 3; i += 1) {
      const res = await h.send({
        type: MESSAGE_TYPES.TRANSLATE_BATCH,
        texts: [`Sentence number ${i} for validation memoization.`],
      });
      expect(res.ok).toBe(true);
    }
    expect(normalizeCalls).toBe(1);
    expect(validateCalls).toBe(1);

    await h.mock.adapter.storage.set({ apiKey: "sk-fresh" });
    const afterChange = await h.send({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Another sentence after config change."],
    });
    expect(afterChange.ok).toBe(true);
    expect(normalizeCalls).toBe(2);
    expect(validateCalls).toBe(2);
    h.bg.destroy();
  });

  test("options-app loads, persists, reloads, and syncs the dictionary master toggle (default on)", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-chat",
      apiKey: "sk-test",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const doc1 = createOptionsDomStub();
    const ctrl1 = initOptionsApp(mock.adapter, doc1);
    await ctrl1.ready;
    const toggle1 = doc1.getElementById(
      "dictionary-enabled-input",
    ) as HTMLInputElement;
    expect(toggle1).not.toBeNull();
    expect(toggle1.checked).toBe(true);

    toggle1.checked = false;
    const saved = await ctrl1.savePreferences();
    expect(saved.ok).toBe(true);
    expect(mock.store.dictionaryEnabled).toBe(false);
    ctrl1.destroy();

    const doc2 = createOptionsDomStub();
    const ctrl2 = initOptionsApp(mock.adapter, doc2);
    await ctrl2.ready;
    const toggle2 = doc2.getElementById(
      "dictionary-enabled-input",
    ) as HTMLInputElement;
    expect(toggle2.checked).toBe(false);

    await mock.adapter.storage.set({ dictionaryEnabled: true });
    expect(toggle2.checked).toBe(true);
    ctrl2.destroy();
  });
});
