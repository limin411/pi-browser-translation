import { describe, expect, test } from "bun:test";
import { lookupDictionary } from "../extension/core/offline-dictionary.js";
import { renderTranslation } from "../extension/core/renderer.js";
import { createTranslatorService } from "../extension/core/translator-service.js";
import { createDomStub } from "./fixtures/dom-stub.ts";

function makeHarness(dictionary?: any) {
  const translatorCalls: any[] = [];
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
        usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7, requests: 1 },
      };
    },
    async translateStudy() {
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
  const service = createTranslatorService({
    translator,
    persistentCache,
    dictionary,
    onUsage: (usage: any) => usageCalls.push(usage),
  });
  return {
    service,
    translatorCalls,
    usageCalls,
    persistentReads,
    persistentWrites,
  };
}

const aiConfig = {
  provider: "deepseek",
  model: "deepseek-chat",
  apiKey: "sk-test-key",
  baseUrl: "",
  customThinkingMode: "auto",
};

describe("translator-service offline dictionary integration", () => {
  test("returns dictionary hits before cache/network with zero cache reads/writes and zero usage", async () => {
    const lookups: string[] = [];
    const dictionaryMap = new Map([["settings", "设置"]]);
    const dictionary = {
      async lookup(text: string) {
        lookups.push(text);
        return lookupDictionary(text, dictionaryMap);
      },
    };
    const {
      service,
      translatorCalls,
      usageCalls,
      persistentReads,
      persistentWrites,
    } = makeHarness(dictionary);
    const emitted: any[] = [];
    const result = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Settings,", "<i0>Settings</i0>"],
      dictionaryEnabled: true,
      onItem: (item: any) => emitted.push(item),
    });
    expect(result.ok).toBe(true);
    expect(result.translations).toEqual(["设置", "设置"]);
    expect(result.meta.dictionaryHits).toBe(2);
    expect(result.meta.cacheHits).toBe(0);
    expect(result.meta.translated).toBe(0);
    expect(emitted).toEqual([
      { index: 0, text: "设置", cacheHit: false },
      { index: 1, text: "设置", cacheHit: false },
    ]);
    expect(lookups).toEqual(["Settings,", "<i0>Settings</i0>"]);
    expect(translatorCalls).toEqual([]);
    expect(usageCalls).toEqual([]);
    expect(persistentReads).toEqual([]);
    expect(persistentWrites).toEqual([]);
  });

  test("falls back to cache/AI only for dictionary misses in mixed batches", async () => {
    const dictionary = {
      async lookup(text: string) {
        return text.trim() === "Settings" ? "设置" : null;
      },
    };
    const { service, translatorCalls, usageCalls, persistentReads } =
      makeHarness(dictionary);
    const result = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Settings", "This sentence needs the model."],
      dictionaryEnabled: true,
    });
    expect(result.ok).toBe(true);
    expect(result.translations).toEqual([
      "设置",
      "AI:This sentence needs the model.",
    ]);
    expect(result.meta.dictionaryHits).toBe(1);
    expect(result.meta.translated).toBe(1);
    expect(result.meta.cacheHits).toBe(0);
    expect(persistentReads).toHaveLength(1);
    expect(persistentReads[0]).toHaveLength(1);
    expect(translatorCalls).toHaveLength(1);
    expect(translatorCalls[0]).toEqual([
      { id: 1, t: "This sentence needs the model." },
    ]);
    expect(usageCalls).toHaveLength(1);
  });

  test("bypasses protected brand and product terms so they fall through to AI", async () => {
    const lookups: string[] = [];
    const dictionaryMap = new Map([
      ["docker", "码头工人"],
      ["pi", "圆周率"],
      ["anthropic", "人类的"],
    ]);
    const dictionary = {
      async lookup(text: string) {
        lookups.push(text);
        return lookupDictionary(text, dictionaryMap);
      },
    };
    const { service, translatorCalls } = makeHarness(dictionary);
    const result = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: [
        "Docker",
        "Docker.",
        "Docker Hub",
        "pi.",
        "<i0>pi</i0>",
        "<i0><i1>Anthropic,</i1></i0>",
        "Settings",
      ],
      dictionaryEnabled: true,
    });
    expect(result.ok).toBe(true);
    expect(result.translations).toEqual([
      "AI:Docker",
      "AI:Docker.",
      "AI:Docker Hub",
      "AI:pi.",
      "AI:<i0>pi</i0>",
      "AI:<i0><i1>Anthropic,</i1></i0>",
      "AI:Settings",
    ]);
    expect(result.meta.dictionaryHits).toBe(0);
    expect(lookups).toEqual(["Settings"]);
    expect(translatorCalls).toHaveLength(1);
    expect(translatorCalls[0]).toEqual([
      { id: 0, t: "Docker" },
      { id: 1, t: "Docker." },
      { id: 2, t: "Docker Hub" },
      { id: 3, t: "pi." },
      { id: 4, t: "<i0>pi</i0>" },
      { id: 5, t: "<i0><i1>Anthropic,</i1></i0>" },
      { id: 6, t: "Settings" },
    ]);
  });

  test("respects dictionaryEnabled=false, non-zh-CN targets, and never uses dictionary in Study Mode", async () => {
    let dictionaryLookups = 0;
    const dictionary = {
      async lookup() {
        dictionaryLookups += 1;
        return "设置";
      },
    };
    const { service, translatorCalls } = makeHarness(dictionary);

    const disabled = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Settings"],
      dictionaryEnabled: false,
    });
    expect(disabled.ok).toBe(true);
    expect(disabled.meta.dictionaryHits).toBe(0);
    expect(disabled.translations).toEqual(["AI:Settings"]);
    expect(dictionaryLookups).toBe(0);

    const otherTarget = await service.translateBatch({
      aiConfig,
      targetLang: "Japanese",
      texts: ["Settings"],
      dictionaryEnabled: true,
    });
    expect(otherTarget.ok).toBe(true);
    expect(otherTarget.meta.dictionaryHits).toBe(0);
    expect(otherTarget.translations).toEqual(["AI:Settings"]);
    expect(dictionaryLookups).toBe(0);
    expect(translatorCalls).toHaveLength(2);

    const study = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "settings",
      dictionaryEnabled: true,
    });
    expect(study.ok).toBe(true);
    expect(dictionaryLookups).toBe(0);
  });

  test("dictionary lookup errors fall back to the AI path without failing the batch", async () => {
    const dictionary = {
      async lookup() {
        throw new Error("asset unavailable");
      },
    };
    const { service, translatorCalls } = makeHarness(dictionary);
    const result = await service.translateBatch({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Settings"],
      dictionaryEnabled: true,
    });
    expect(result.ok).toBe(true);
    expect(result.meta.dictionaryHits).toBe(0);
    expect(result.translations).toEqual(["AI:Settings"]);
    expect(translatorCalls).toHaveLength(1);
  });

  test("lookupCache includes dictionary hits without reading persistent cache for them", async () => {
    const dictionary = {
      async lookup(text: string) {
        return text === "Settings" ? "设置" : null;
      },
    };
    const { service, persistentReads } = makeHarness(dictionary);
    const result = await service.lookupCache({
      aiConfig,
      targetLang: "Simplified Chinese",
      texts: ["Settings", "Longer sentence for cache lookup"],
      dictionaryEnabled: true,
    });
    expect(result.ok).toBe(true);
    expect(result.hits[0]).toBe("设置");
    expect(result.dictionaryHits).toBe(1);
    expect(result.cacheHits).toBe(0);
    expect(persistentReads).toHaveLength(1);
    expect(persistentReads[0]).toHaveLength(1);
  });

  test("token-less dictionary translations preserve nested single-wrapper links without using slots reconstruction", () => {
    const doc = createDomStub();
    const li = doc.createElement("li") as any;
    const link = doc.createElement("a") as any;
    link.setAttribute("href", "/docs");
    const strong = doc.createElement("strong") as any;
    const textNode = { nodeType: 3, nodeValue: "Docs", parentNode: strong };
    strong.appendChild(doc.createElement("b")); // ensure a real children array exists
    strong.children.length = 0;
    Object.defineProperty(strong, "childNodes", {
      value: [textNode],
      configurable: true,
    });
    Object.defineProperty(strong, "textContent", {
      get: () => textNode.nodeValue,
      configurable: true,
    });
    link.appendChild(strong);
    Object.defineProperty(link, "childNodes", {
      value: [strong],
      configurable: true,
    });
    Object.defineProperty(link, "textContent", {
      get: () => strong.textContent,
      configurable: true,
    });
    li.appendChild(link);
    Object.defineProperty(li, "childNodes", {
      value: [link],
      configurable: true,
    });
    Object.defineProperty(li, "textContent", {
      get: () => link.textContent,
      configurable: true,
    });
    doc.body.appendChild(li);
    const span = renderTranslation(li, "Docs", "文档", {
      slots: [
        { kind: "i", node: strong, emitted: true },
        { kind: "i", node: link, emitted: true },
      ],
    });
    expect(span).not.toBeNull();
    expect(link.getAttribute("href")).toBe("/docs");
    expect(strong.querySelector(".pi-trans-node")).toBe(span);
    expect(span?.textContent).toBe("文档");
  });
});
