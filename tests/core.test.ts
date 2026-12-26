import { describe, expect, test } from "bun:test";
import {
  BATCH_DELAY_MS,
  BATCH_MAX_CHARS,
  BATCH_MAX_ITEMS,
  createBatchQueue,
  INTERSECTION_ROOT_MARGIN,
  MUTATION_DEBOUNCE_MS,
} from "../extension/core/batch-queue.js";
import { initBackgroundApp, CONTEXT_MENU_IDS } from "../extension/core/background-app.js";
import { initContentApp } from "../extension/core/content-app.js";
import {
  extractCleanText,
  MAX_SEGMENT_CHARS,
  MIN_SEGMENT_CHARS,
  shouldTranslateElement,
  splitLongSegment,
} from "../extension/core/dom-extractor.js";
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  BRIDGE_HEADER,
  BRIDGE_PROTOCOL_VERSION,
  checkBridgeCompatibility,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  FATAL_ERROR_CODES,
  MESSAGE_TYPES,
  normalizeConfig,
  validateTranslateConfig,
} from "../extension/core/protocol.js";
import {
  applyDisplayMode,
  clearErrorBanner,
  ERROR_BANNER_CLASS,
  HIDDEN_CLASS,
  injectStyles,
  renderTranslation,
  showErrorBanner,
  STYLE_ELEMENT_ID,
  TRANS_NODE_CLASS,
} from "../extension/core/renderer.js";
import { createDomStub, type StubDocument } from "./fixtures/dom-stub.ts";

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 1500,
  label = "condition",
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await Bun.sleep(5);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function makeTextElement(
  doc: StubDocument,
  text: string,
  tag = "p",
  parent: any = doc.body,
) {
  const element = doc.createElement(tag);
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

function jsonResponse(
  data: unknown,
  options: { ok?: boolean; status?: number } = {},
) {
  const ok = options.ok ?? true;
  const status = options.status ?? (ok ? 200 : 500);
  const text = JSON.stringify(data);
  return {
    ok,
    status,
    async text() {
      return text;
    },
    async json() {
      return JSON.parse(text);
    },
  };
}

interface MockAdapterOptions {
  extensionVersion?: string;
  sendToBackground?: (message: any) => Promise<any>;
}

function createMockAdapter(
  initialConfig: Record<string, unknown> = {},
  options: MockAdapterOptions = {},
) {
  const store: Record<string, any> = {
    ...DEFAULT_CONFIG,
    ...initialConfig,
  };
  const calls: Record<string, any[]> & { openOptions: number } = {
    storageGet: [],
    storageSet: [],
    backgroundMessages: [],
    tabMessages: [],
    menuSetups: [],
    menuUpdates: [],
    openOptions: 0,
  };
  const listeners: Record<string, Array<(...args: any[]) => any>> = {
    storage: [],
    message: [],
    menuClicked: [],
    installed: [],
    action: [],
  };

  const adapter = {
    storage: {
      async get(defaults: any) {
        calls.storageGet.push(defaults);
        return { ...defaults, ...store };
      },
      async set(partial: any) {
        const old = { ...store };
        Object.assign(store, partial);
        calls.storageSet.push(partial);
        const changes: Record<string, any> = {};
        for (const key of Object.keys(partial)) {
          changes[key] = { oldValue: old[key], newValue: store[key] };
        }
        for (const listener of [...listeners.storage]) {
          listener(changes);
        }
      },
      onChanged(callback: any) {
        listeners.storage.push(callback);
        return () => {
          const index = listeners.storage.indexOf(callback);
          if (index !== -1) listeners.storage.splice(index, 1);
        };
      },
    },
    messaging: {
      async sendToBackground(message: any) {
        calls.backgroundMessages.push(message);
        if (options.sendToBackground) {
          return options.sendToBackground(message);
        }
        return { ok: true };
      },
      onMessage(handler: any) {
        listeners.message.push(handler);
        return () => {
          const index = listeners.message.indexOf(handler);
          if (index !== -1) listeners.message.splice(index, 1);
        };
      },
    },
    tabs: {
      async sendToTab(tabId: number, message: any) {
        calls.tabMessages.push({ tabId, ...message });
      },
    },
    contextMenus: {
      async setup(items: any[]) {
        calls.menuSetups.push(items);
      },
      async update(id: string, props: any) {
        calls.menuUpdates.push({ id, ...props });
      },
      onClicked(callback: any) {
        listeners.menuClicked.push(callback);
        return () => {
          const index = listeners.menuClicked.indexOf(callback);
          if (index !== -1) listeners.menuClicked.splice(index, 1);
        };
      },
    },
    triggers: {
      onActionClicked(callback: any) {
        listeners.action.push(callback);
        return () => {
          const index = listeners.action.indexOf(callback);
          if (index !== -1) listeners.action.splice(index, 1);
        };
      },
      onInstalledOrStartup(callback: any) {
        listeners.installed.push(callback);
        return () => {
          const index = listeners.installed.indexOf(callback);
          if (index !== -1) listeners.installed.splice(index, 1);
        };
      },
    },
    ui: {
      async openOptionsPage() {
        calls.openOptions += 1;
      },
    },
    meta: {
      browserName: "chrome",
      extensionVersion: options.extensionVersion ?? "0.2.0",
    },
  };

  return { adapter, store, calls, listeners };
}

describe("W06: dom-extractor offline tests", () => {
  test("extractCleanText clones and strips existing .pi-trans-node nodes without mutating the element", () => {
    const doc = createDomStub();
    const paragraph = doc.createElement("p");
    paragraph.textContent = "  Clean   original\ttext  ";
    const trans = doc.createElement("span");
    trans.className = TRANS_NODE_CLASS;
    trans.textContent = "已有译文";
    paragraph.appendChild(trans);
    doc.body.appendChild(paragraph);

    const clean = extractCleanText(paragraph);
    expect(clean).toBe("Clean original text");
    // The live element must remain untouched for non-destructive rendering.
    expect(paragraph.querySelector(`.${TRANS_NODE_CLASS}`)).not.toBeNull();
    expect(extractCleanText(null as any)).toBe("");
  });

  test("shouldTranslateElement enforces skip ancestors, leaf blocks, hidden states, length, symbols, and Chinese prefilter", () => {
    const doc = createDomStub();
    const longEn = "This is a sufficiently long English paragraph.";
    expect(MIN_SEGMENT_CHARS).toBe(8);

    // Skip ancestors and themselves.
    const skipCases: Array<[string, any]> = [];
    const pre = doc.createElement("pre");
    doc.body.appendChild(pre);
    skipCases.push(["pre parent", makeTextElement(doc, longEn, "p", pre)]);

    const code = makeTextElement(doc, longEn, "code");
    skipCases.push(["code self", code]);

    const svg = doc.createElement("svg");
    doc.body.appendChild(svg);
    skipCases.push(["svg parent", makeTextElement(doc, longEn, "p", svg)]);

    const notranslate = doc.createElement("div");
    notranslate.className = "notranslate";
    doc.body.appendChild(notranslate);
    skipCases.push([
      "notranslate parent",
      makeTextElement(doc, longEn, "p", notranslate),
    ]);

    const transNodeWrapper = doc.createElement("div");
    transNodeWrapper.className = TRANS_NODE_CLASS;
    doc.body.appendChild(transNodeWrapper);
    skipCases.push([
      "pi-trans-node parent",
      makeTextElement(doc, longEn, "p", transNodeWrapper),
    ]);

    const bannerWrapper = doc.createElement("div");
    bannerWrapper.className = ERROR_BANNER_CLASS;
    doc.body.appendChild(bannerWrapper);
    skipCases.push([
      "error banner parent",
      makeTextElement(doc, longEn, "p", bannerWrapper),
    ]);

    const editable = doc.createElement("div");
    editable.setAttribute("contenteditable", "true");
    doc.body.appendChild(editable);
    skipCases.push([
      "contenteditable parent",
      makeTextElement(doc, longEn, "p", editable),
    ]);

    const nav = doc.createElement("nav");
    doc.body.appendChild(nav);
    skipCases.push(["nav parent", makeTextElement(doc, longEn, "p", nav)]);

    for (const [label, element] of skipCases) {
      expect(shouldTranslateElement(element), label).toBe(false);
    }

    // Nested block parents are skipped; the leaf block is accepted.
    const quote = doc.createElement("blockquote");
    doc.body.appendChild(quote);
    const innerP = makeTextElement(doc, longEn, "p", quote);
    expect(shouldTranslateElement(quote)).toBe(false);
    expect(shouldTranslateElement(innerP)).toBe(true);

    const listItem = doc.createElement("li");
    listItem.textContent = "List item with nested block";
    doc.body.appendChild(listItem);
    const nestedP = makeTextElement(doc, longEn, "p", listItem);
    expect(shouldTranslateElement(listItem)).toBe(false);
    expect(shouldTranslateElement(nestedP)).toBe(true);

    // State guards.
    const pendingEl = makeTextElement(doc, longEn);
    pendingEl.setAttribute("data-pi-trans-state", "pending");
    expect(shouldTranslateElement(pendingEl)).toBe(false);
    const doneEl = makeTextElement(doc, longEn);
    doneEl.setAttribute("data-pi-trans-state", "done");
    expect(shouldTranslateElement(doneEl)).toBe(false);

    // Hidden attribute/ARIA variants.
    const hiddenEl = makeTextElement(doc, longEn);
    hiddenEl.hidden = true;
    expect(shouldTranslateElement(hiddenEl)).toBe(false);
    const hiddenAttr = makeTextElement(doc, longEn);
    hiddenAttr.setAttribute("hidden", "");
    expect(shouldTranslateElement(hiddenAttr)).toBe(false);
    const ariaHidden = makeTextElement(doc, longEn);
    ariaHidden.setAttribute("aria-hidden", "true");
    expect(shouldTranslateElement(ariaHidden)).toBe(false);
    const hiddenParent = doc.createElement("div");
    hiddenParent.setAttribute("aria-hidden", "true");
    doc.body.appendChild(hiddenParent);
    const childOfHidden = makeTextElement(doc, longEn, "p", hiddenParent);
    expect(shouldTranslateElement(childOfHidden)).toBe(false);

    // Computed style hidden variants.
    const displayNone = makeTextElement(doc, longEn);
    const visibilityHidden = makeTextElement(doc, longEn);
    const visible = makeTextElement(doc, longEn);
    doc.defaultView.getComputedStyle = (element: any) => {
      if (element === displayNone) {
        return { display: "none", visibility: "visible" };
      }
      if (element === visibilityHidden) {
        return { display: "block", visibility: "hidden" };
      }
      return { display: "block", visibility: "visible" };
    };
    expect(shouldTranslateElement(displayNone)).toBe(false);
    expect(shouldTranslateElement(visibilityHidden)).toBe(false);
    expect(shouldTranslateElement(visible)).toBe(true);

    // Length and symbol-only filters.
    expect(shouldTranslateElement(makeTextElement(doc, "Short"))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, "1234567"))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, "12345678"))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, "!!! ... ???"))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, "± × ÷ = $€¥ 123"))).toBe(false);

    // Chinese target prefilter.
    const chineseDoc = createDomStub();
    const pureChinese = makeTextElement(
      chineseDoc,
      "这是一个完全由中文组成的段落内容用于测试跳过规则",
    );
    expect(
      shouldTranslateElement(pureChinese, { targetLang: "Simplified Chinese" }),
    ).toBe(false);
    expect(shouldTranslateElement(pureChinese, { targetLang: "中文" })).toBe(false);
    expect(shouldTranslateElement(pureChinese, { targetLang: "French" })).toBe(true);
    const mixed = makeTextElement(
      chineseDoc,
      "这是一个包含大量 English technical terms and plenty of Latin letters 的混合段落",
    );
    expect(
      shouldTranslateElement(mixed, { targetLang: "Simplified Chinese" }),
    ).toBe(true);
  });

  test("splitLongSegment splits >3000-char paragraphs losslessly at sentence boundaries and fallbacks", () => {
    expect(MAX_SEGMENT_CHARS).toBe(3000);
    expect(() => splitLongSegment("abc", 0)).toThrow();

    const short = "Short paragraph";
    expect(splitLongSegment(short, 3000)).toEqual([short]);

    const sentences = Array.from(
      { length: 150 },
      (_, index) =>
        `Sentence number ${index + 1} contains enough words for lossless splitting. `,
    ).join("");
    expect(sentences.length).toBeGreaterThan(3000);
    const chunks = splitLongSegment(sentences, 3000);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(sentences);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
      expect(chunk.length).toBeLessThanOrEqual(3000);
    }
    for (let i = 0; i < chunks.length - 1; i += 1) {
      expect(chunks[i].trimEnd().endsWith(".")).toBe(true);
    }
    const reassembled = chunks
      .map((chunk) => chunk.trim())
      .join(" ")
      .replace(/\s+/g, " ");
    expect(reassembled).toBe(sentences.replace(/\s+/g, " ").trim());

    // Small sentence-boundary example.
    const small = "First sentence here. Second sentence here. Third sentence here.";
    const smallChunks = splitLongSegment(small, 30);
    expect(smallChunks.length).toBeGreaterThan(1);
    expect(smallChunks.join("")).toBe(small);
    for (const chunk of smallChunks) {
      expect(chunk.length).toBeLessThanOrEqual(30);
      expect(chunk.length).toBeGreaterThan(0);
    }
    expect(smallChunks[0].trimEnd().endsWith(".")).toBe(true);

    // CJK punctuation boundary.
    const cjk = "第一句话内容比较长适合测试分割。第二句话内容也比较长适合测试。第三句话收尾。";
    const cjkChunks = splitLongSegment(cjk, 20);
    expect(cjkChunks.join("")).toBe(cjk);
    for (const chunk of cjkChunks) {
      expect(chunk.length).toBeLessThanOrEqual(20);
      expect(chunk.length).toBeGreaterThan(0);
    }

    // Whitespace fallback and hard cut.
    const words = "word ".repeat(40);
    const wordChunks = splitLongSegment(words, 30);
    expect(wordChunks.join("")).toBe(words);
    for (const chunk of wordChunks) expect(chunk.length).toBeLessThanOrEqual(30);

    const unbroken = "a".repeat(95);
    const hardChunks = splitLongSegment(unbroken, 30);
    expect(hardChunks.map((chunk) => chunk.length)).toEqual([30, 30, 30, 5]);
    expect(hardChunks.join("")).toBe(unbroken);
  });
});

describe("W07: batch queue, renderer, background, content, and options offline tests", () => {
  test("W07: protocol normalization, validation, and compatibility helpers", () => {
    expect(normalizeConfig({})).toEqual(DEFAULT_CONFIG);
    expect(
      normalizeConfig({
        port: 80,
        model: "  mock/model-a  ",
        targetLang: "  French  ",
        displayMode: "invalid",
      }),
    ).toEqual({
      port: 18923,
      model: "mock/model-a",
      targetLang: "French",
      displayMode: "bilingual",
    });
    expect(normalizeConfig({ port: 2048, displayMode: "replace" })).toEqual({
      port: 2048,
      model: "",
      targetLang: "Simplified Chinese",
      displayMode: "replace",
    });

    const valid = validateTranslateConfig({
      port: 18923,
      model: " mock/model-a ",
      targetLang: "French",
      displayMode: "replace",
    });
    expect(valid.ok).toBe(true);
    expect(valid.config).toEqual({
      port: 18923,
      model: "mock/model-a",
      targetLang: "French",
      displayMode: "replace",
    });
    expect(
      validateTranslateConfig({
        port: 1023,
        model: "mock/model-a",
        targetLang: "French",
      }),
    ).toEqual({
      ok: false,
      code: "BAD_REQUEST",
      error: "本地端口必须在 1024–65535 之间",
    });
    expect(
      validateTranslateConfig({ port: 18923, model: "  ", targetLang: "French" }),
    ).toEqual({
      ok: false,
      code: "MODEL_NOT_SELECTED",
      error: "请先在扩展设置页选择翻译模型",
    });
    for (const badModel of [
      "mock/model-a:high",
      "mock/model a",
      "mock/-model-a",
      "-mock/model-a",
      "no-slash",
      "mock/model with space",
    ]) {
      const result = validateTranslateConfig({
        port: 18923,
        model: badModel,
        targetLang: "French",
      });
      expect(result.ok, badModel).toBe(false);
      expect(result.code, badModel).toBe("INVALID_MODEL");
    }
    for (const badLang of ["", "   ", "Bad\nLang", "a".repeat(65), "Bad<Lang>"]) {
      const result = validateTranslateConfig({
        port: 18923,
        model: "mock/model-a",
        targetLang: badLang,
      });
      expect(result.ok, JSON.stringify(badLang)).toBe(false);
      expect(result.code).toBe("BAD_REQUEST");
      expect(result.error).toBe("目标语言格式无效");
    }

    const mismatch = checkBridgeCompatibility(
      { bridgeVersion: "0.2.0", protocolVersion: 2 },
      "0.2.0",
    );
    expect(mismatch.compatible).toBe(false);
    expect(mismatch.status).toBe("protocol-mismatch");
    expect(mismatch.severity).toBe("error");
    expect(mismatch.protocolVersion).toBe(2);
    expect(mismatch.message).toContain("不兼容");
    expect(mismatch.message).toContain("launchd");
    expect(
      checkBridgeCompatibility({ bridgeVersion: "0.2.0", protocolVersion: 1 }, "0.2.0"),
    ).toMatchObject({
      compatible: true,
      status: "ok",
      severity: "none",
      message: "",
      bridgeVersion: "0.2.0",
      protocolVersion: 1,
    });
    const drift = checkBridgeCompatibility(
      { bridgeVersion: "0.1.0", protocolVersion: 1 },
      "0.2.0",
    );
    expect(drift.compatible).toBe(true);
    expect(drift.status).toBe("version-drift");
    expect(drift.severity).toBe("warn");
    expect(drift.message).toContain("launchd");
  });

  test("W07: batch queue aggregates 20 items / 3000 chars / 180ms and generation guards stale responses", async () => {
    expect(BATCH_MAX_ITEMS).toBe(20);
    expect(BATCH_MAX_CHARS).toBe(3000);
    expect(BATCH_DELAY_MS).toBe(180);
    expect(INTERSECTION_ROOT_MARGIN).toBe("450px 0px");
    expect(MUTATION_DEBOUNCE_MS).toBe(450);
    expect(FATAL_ERROR_CODES.has("MODEL_UNAVAILABLE")).toBe(true);
    expect(FATAL_ERROR_CODES.has("BRIDGE_UNREACHABLE")).toBe(true);
    expect(FATAL_ERROR_CODES.has("TIMEOUT")).toBe(false);

    const doc = createDomStub();

    // 180ms debounce (shortened for test speed; default constant verified above).
    const timerBatches: string[][] = [];
    const timerQueue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        timerBatches.push(texts);
        return { ok: true, translations: texts.map((text) => `T:${text}`) };
      },
      batchDelayMs: 25,
    });
    timerQueue.enable();
    const a = makeTextElement(doc, "Timer paragraph one is long enough");
    const b = makeTextElement(doc, "Timer paragraph two is long enough");
    timerQueue.enqueueElement(a, extractCleanText(a));
    timerQueue.enqueueElement(b, extractCleanText(b));
    expect(timerBatches.length).toBe(0);
    await Bun.sleep(8);
    expect(timerBatches.length).toBe(0);
    await Bun.sleep(35);
    expect(timerBatches.length).toBe(1);
    expect(timerBatches[0].length).toBe(2);
    await timerQueue.flush();

    // 20 item cap (and continuation of remaining items).
    const itemBatches: string[][] = [];
    const rendered: Array<{ element: any; translated: string }> = [];
    const itemQueue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        itemBatches.push(texts);
        return { ok: true, translations: texts.map((text) => `ZH ${text}`) };
      },
      onRender: (element: any, _original: string, translated: string) => {
        rendered.push({ element, translated });
      },
      batchDelayMs: 1000,
    });
    itemQueue.enable();
    const itemElements = [];
    for (let i = 0; i < 20; i += 1) {
      const p = makeTextElement(doc, `Batch item number ${i} long enough`);
      itemElements.push(p);
      itemQueue.enqueueElement(p, extractCleanText(p));
    }
    expect(itemBatches.length).toBe(1);
    expect(itemBatches[0].length).toBe(20);
    await itemQueue.flush();
    expect(rendered.length).toBe(20);
    expect(itemElements.every((p) => p.getAttribute("data-pi-trans-state") === "pending")).toBe(true);

    const manyBatches: string[][] = [];
    const manyQueue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        manyBatches.push(texts);
        return { ok: true, translations: texts.map((text) => `ZH ${text}`) };
      },
      batchDelayMs: 1000,
    });
    manyQueue.enable();
    for (let i = 0; i < 25; i += 1) {
      const p = makeTextElement(doc, `Many item number ${i} long enough`);
      manyQueue.enqueueElement(p, extractCleanText(p));
    }
    await manyQueue.flush();
    expect(manyBatches.length).toBe(2);
    expect(manyBatches[0].length).toBe(20);
    expect(manyBatches[1].length).toBe(5);
    expect(
      manyBatches.every(
        (batch) => batch.reduce((sum, text) => sum + text.length, 0) <= 3000,
      ),
    ).toBe(true);

    // 3000 character cap slicing.
    const charBatches: string[][] = [];
    const charQueue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        charBatches.push(texts);
        return { ok: true, translations: texts.map((text) => `ZH ${text.slice(0, 4)}`) };
      },
      batchDelayMs: 1000,
    });
    charQueue.enable();
    const longA = makeTextElement(doc, "A".repeat(2000));
    const longB = makeTextElement(doc, "B".repeat(2000));
    charQueue.enqueueElement(longA, extractCleanText(longA));
    charQueue.enqueueElement(longB, extractCleanText(longB));
    await charQueue.flush();
    expect(charBatches.length).toBe(2);
    expect(charBatches[0]).toEqual(["A".repeat(2000)]);
    expect(charBatches[1]).toEqual(["B".repeat(2000)]);
    expect(
      charBatches.every(
        (batch) => batch.reduce((sum, text) => sum + text.length, 0) <= 3000,
      ),
    ).toBe(true);

    // Disable clears pending queue and discards stale in-flight response.
    let resolveStale: ((value: any) => void) | null = null;
    let translateCalls = 0;
    const staleRendered: any[] = [];
    const staleQueue = createBatchQueue({
      translateBatch: (texts: string[]) => {
        translateCalls += 1;
        void texts;
        return new Promise((resolve) => {
          resolveStale = resolve;
        });
      },
      onRender: (...args: any[]) => {
        staleRendered.push(args);
      },
      batchDelayMs: 1000,
    });
    staleQueue.enable();
    const staleEl = makeTextElement(doc, "Stale paragraph should not render");
    staleQueue.enqueueElement(staleEl, extractCleanText(staleEl));
    const flushPromise = staleQueue.flush();
    expect(translateCalls).toBe(1);
    expect(staleEl.getAttribute("data-pi-trans-state")).toBe("pending");
    const generationBefore = staleQueue.getGeneration();
    staleQueue.disable();
    expect(staleQueue.isEnabled()).toBe(false);
    expect(staleQueue.getGeneration()).toBe(generationBefore + 1);
    expect(staleEl.getAttribute("data-pi-trans-state")).toBeNull();
    staleQueue.enable();
    expect(staleQueue.getGeneration()).toBe(generationBefore + 2);
    resolveStale?.({
      ok: true,
      translations: ["Stale translation must be dropped"],
    });
    await flushPromise;
    await Promise.resolve();
    expect(staleRendered.length).toBe(0);
    expect(staleEl.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
    expect(staleEl.getAttribute("data-pi-trans-has-node")).toBeNull();

    const clearBatches: string[][] = [];
    const clearQueue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        clearBatches.push(texts);
        return { ok: true, translations: texts.map(() => "x") };
      },
      batchDelayMs: 1000,
    });
    clearQueue.enable();
    const queuedEl = makeTextElement(doc, "Queued paragraph must be cleared");
    clearQueue.enqueueElement(queuedEl, extractCleanText(queuedEl));
    expect(queuedEl.getAttribute("data-pi-trans-state")).toBe("pending");
    clearQueue.disable();
    expect(queuedEl.getAttribute("data-pi-trans-state")).toBeNull();
    await clearQueue.flush();
    expect(clearBatches.length).toBe(0);
  });

  test("W07: >3000-char segments reassemble in order into a single node and failed chunks never mark has-node", async () => {
    const doc = createDomStub();
    const longText = Array.from(
      { length: 100 },
      (_, index) =>
        `Long paragraph sentence ${index + 1} has enough words for splitting. `,
    ).join("");
    expect(longText.length).toBeGreaterThan(3000);

    const p = makeTextElement(doc, longText);
    const original = extractCleanText(p);
    const calls: string[][] = [];
    const queue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        calls.push(texts);
        const batchIndex = calls.length;
        return {
          ok: true,
          translations: texts.map(
            (text, chunkIndex) => `<B${batchIndex}C${chunkIndex}> ${text.slice(0, 10)}`,
          ),
        };
      },
      batchDelayMs: 0,
    });
    queue.enable();
    queue.enqueueElement(p, original);
    await queue.flush();

    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const batch of calls) {
      expect(
        batch.reduce((sum, text) => sum + text.length, 0),
      ).toBeLessThanOrEqual(3000);
    }
    const nodes = p.querySelectorAll(`.${TRANS_NODE_CLASS}`);
    expect(nodes.length).toBe(1);
    expect(nodes[0].parentNode).toBe(p);
    expect(nodes[0].textContent).toContain("<B1C0>");
    expect(nodes[0].textContent).toContain("<B2C0>");
    expect(nodes[0].textContent.indexOf("<B1C0>")).toBeLessThan(
      nodes[0].textContent.indexOf("<B2C0>"),
    );
    expect(p.getAttribute("data-pi-trans-has-node")).toBe("1");
    expect(p.getAttribute("data-pi-trans-state")).toBe("done");

    // One chunk returns empty -> whole segment fails without has-node or pending.
    const doc2 = createDomStub();
    const p2 = makeTextElement(doc2, longText);
    const origin2 = extractCleanText(p2);
    let batchNumber = 0;
    const queue2 = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        batchNumber += 1;
        const current = batchNumber;
        return {
          ok: true,
          translations: texts.map((_text, index) =>
            current === 2 ? "" : `valid ${current} ${index}`,
          ),
        };
      },
      batchDelayMs: 0,
    });
    queue2.enable();
    queue2.enqueueElement(p2, origin2);
    await queue2.flush();
    expect(p2.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
    expect(p2.getAttribute("data-pi-trans-has-node")).toBeNull();
    expect(p2.getAttribute("data-pi-trans-state")).toBeNull();

    // Non-string chunk translation also fails cleanly.
    const doc3 = createDomStub();
    const p3 = makeTextElement(doc3, "A single paragraph long enough to queue");
    const queue3 = createBatchQueue({
      translateBatch: async () => ({
        ok: true,
        translations: [null as any],
      }),
      batchDelayMs: 0,
    });
    queue3.enable();
    queue3.enqueueElement(p3, extractCleanText(p3));
    await queue3.flush();
    expect(p3.getAttribute("data-pi-trans-has-node")).toBeNull();
    expect(p3.getAttribute("data-pi-trans-state")).toBeNull();
    expect(p3.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
  });

  test("W07: renderer injects idempotent CSS, preserves original children, measures before has-node, and writes XSS payloads via textContent", () => {
    const doc = createDomStub();
    const style = injectStyles(doc);
    expect(style).toBeTruthy();
    expect(injectStyles(doc)).toBe(style);
    expect(doc.getElementById(STYLE_ELEMENT_ID)).toBe(style);
    const css = style.textContent;
    expect(css).toContain(".pi-trans-node");
    expect(css).toContain("display: block");
    expect(css).toContain("border-left: 2px solid rgba(100, 149, 237, 0.6)");
    expect(css).toContain('html[data-pi-display-mode="replace"]:not(.pi-trans-hidden)');
    expect(css).toContain("font-size: 0 !important");
    expect(css).toContain("--pi-orig-fs");
    expect(css).toContain("--pi-orig-lh");
    expect(css).toContain(".pi-trans-hidden .pi-trans-node");
    expect(css).toContain("z-index: 2147483647");

    expect(applyDisplayMode(doc, "replace")).toBe("replace");
    expect(doc.documentElement.dataset.piDisplayMode).toBe("replace");
    expect(doc.documentElement.getAttribute("data-pi-display-mode")).toBe("replace");
    expect(applyDisplayMode(doc, "nonsense")).toBe("bilingual");
    expect(doc.documentElement.dataset.piDisplayMode).toBe("bilingual");

    // Non-destructive replacement and measurement order invariant.
    const p = doc.createElement("p");
    p.textContent = "Original text with link ";
    doc.body.appendChild(p);
    const link = doc.createElement("a");
    link.setAttribute("href", "https://example.com/doc");
    link.textContent = "click here";
    p.appendChild(link);
    const originalText = extractCleanText(p);

    doc.defaultView.getComputedStyle = () => ({
      fontSize: "22px",
      lineHeight: "34px",
      display: "block",
      visibility: "visible",
    });

    const span = renderTranslation(p, originalText, "翻译后的文本 <img onerror=alert(1)>");
    expect(span).not.toBeNull();
    expect(span?.textContent).toBe("翻译后的文本 <img onerror=alert(1)>");
    expect(span?.children.length).toBe(0);
    expect(p.children[0]).toBe(link);
    expect(link.parentNode).toBe(p);
    expect(p.children.length).toBe(2);
    expect(p.children[1]).toBe(span);
    expect(p.style.getPropertyValue("--pi-orig-fs")).toBe("22px");
    expect(p.style.getPropertyValue("--pi-orig-lh")).toBe("34px");
    const callsForP = doc.styleCalls.filter((call) => call.element === p);
    expect(callsForP.length).toBeGreaterThan(0);
    expect(callsForP.every((call) => call.hasNodeAtCall === null)).toBe(true);
    expect(p.getAttribute("data-pi-trans-has-node")).toBe("1");
    expect(p.getAttribute("data-pi-trans-state")).toBe("done");

    // Updating replaces only the stale translation node.
    renderTranslation(p, originalText, "Updated translation");
    expect(p.querySelectorAll(`.${TRANS_NODE_CLASS}`).length).toBe(1);
    expect(p.children[0]).toBe(link);
    expect(p.children.length).toBe(2);
    expect(p.children[1].textContent).toBe("Updated translation");

    // Empty/unchanged translation marks done without has-node or node insertion.
    const unchanged = makeTextElement(doc, "Unchanged original paragraph");
    const beforeUnchangedCalls = doc.styleCalls.filter(
      (call) => call.element === unchanged,
    ).length;
    expect(renderTranslation(unchanged, "Unchanged original paragraph", "   ")).toBeNull();
    expect(unchanged.getAttribute("data-pi-trans-state")).toBe("done");
    expect(unchanged.getAttribute("data-pi-trans-has-node")).toBeNull();
    expect(unchanged.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
    expect(
      doc.styleCalls.filter((call) => call.element === unchanged).length,
    ).toBe(beforeUnchangedCalls);
    const identical = makeTextElement(doc, "Identical original paragraph");
    expect(
      renderTranslation(
        identical,
        "Identical original paragraph",
        "Identical original paragraph",
      ),
    ).toBeNull();
    expect(identical.getAttribute("data-pi-trans-has-node")).toBeNull();
    expect(identical.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();

    // Safe fallback values for 0px computed styles.
    const fallback = makeTextElement(doc, "Fallback style paragraph");
    doc.defaultView.getComputedStyle = () => ({
      fontSize: "0px",
      lineHeight: "0px",
      display: "block",
      visibility: "visible",
    });
    renderTranslation(fallback, "Fallback style paragraph", "Fallback translation");
    expect(fallback.style.getPropertyValue("--pi-orig-fs")).toBe("1rem");
    expect(fallback.style.getPropertyValue("--pi-orig-lh")).toBe("1.6");

    // XSS payloads in error banner are plain text and single-instance.
    const payload = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    let opened = 0;
    let dismissed = 0;
    const banner = showErrorBanner(
      doc,
      { code: "MODEL_UNAVAILABLE", error: payload, fatal: true },
      {
        onOpenOptions: () => {
          opened += 1;
        },
        onDismiss: () => {
          dismissed += 1;
        },
      },
    );
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain(payload);
    expect(banner!.textContent).toContain("MODEL_UNAVAILABLE");
    expect(banner!.getAttribute("role")).toBe("alert");
    expect(banner!.getAttribute("translate")).toBe("no");
    expect(doc.querySelectorAll("img").length).toBe(0);
    expect(doc.querySelectorAll("script").length).toBe(0);
    const buttons = banner!.querySelectorAll("button");
    const openButton = buttons.find((button) => button.textContent === "打开设置");
    const closeButton = buttons.find((button) => button.textContent === "关闭");
    expect(openButton).toBeTruthy();
    expect(closeButton).toBeTruthy();
    openButton!.click();
    expect(opened).toBe(1);
    closeButton!.click();
    expect(dismissed).toBe(1);
    expect(doc.querySelectorAll(`.${ERROR_BANNER_CLASS}`).length).toBe(0);

    showErrorBanner(doc, { code: "FIRST", error: "first error" });
    showErrorBanner(doc, { code: "SECOND", error: "second error" });
    expect(doc.querySelectorAll(`.${ERROR_BANNER_CLASS}`).length).toBe(1);
    const currentBanner = doc.querySelector(`.${ERROR_BANNER_CLASS}`)!;
    expect(currentBanner.textContent).toContain("second error");
    expect(currentBanner.textContent).not.toContain("first error");
    clearErrorBanner(doc);
    expect(doc.querySelector(`.${ERROR_BANNER_CLASS}`)).toBeNull();
  });

  test("W07: fatal errors render the error banner and circuit-break while transient errors keep translation enabled", async () => {
    const fatalDoc = createDomStub();
    const existing = makeTextElement(fatalDoc, "Already translated paragraph");
    renderTranslation(existing, "Already translated paragraph", "Preserved translation");
    const paragraphs = [];
    for (let i = 0; i < 20; i += 1) {
      paragraphs.push(
        makeTextElement(fatalDoc, `Pending paragraph number ${i} has enough text.`),
      );
    }
    const fatalMock = createMockAdapter(
      {},
      {
        sendToBackground: async (message: any) => {
          if (message.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: false,
              code: "MODEL_UNAVAILABLE",
              error: "所选模型当前不可用",
            };
          }
          return { ok: true };
        },
      },
    );
    const fatalController = initContentApp(fatalMock.adapter, fatalDoc);
    await fatalController.ready;
    expect(fatalController.toggle()).toBe(true);
    expect(fatalController.isEnabled()).toBe(true);
    await waitFor(
      () =>
        fatalDoc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null &&
        !fatalController.isEnabled(),
    );
    const banner = fatalDoc.querySelector(`.${ERROR_BANNER_CLASS}`)!;
    expect(banner.textContent).toContain("所选模型当前不可用");
    expect(banner.textContent).toContain("MODEL_UNAVAILABLE");
    const openButton = banner
      .querySelectorAll("button")
      .find((button) => button.textContent === "打开设置");
    expect(openButton).toBeTruthy();
    openButton!.click();
    await Bun.sleep(0);
    expect(
      fatalMock.calls.backgroundMessages.some(
        (message) => message.type === MESSAGE_TYPES.OPEN_OPTIONS,
      ),
    ).toBe(true);
    expect(fatalController.isEnabled()).toBe(false);
    expect(fatalDoc.documentElement.classList.contains(HIDDEN_CLASS)).toBe(false);
    for (const paragraph of paragraphs) {
      expect(paragraph.getAttribute("data-pi-trans-state")).not.toBe("pending");
      expect(paragraph.getAttribute("data-pi-trans-has-node")).toBeNull();
    }
    expect(existing.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent).toBe(
      "Preserved translation",
    );
    fatalController.destroy();

    const transientDoc = createDomStub();
    const transientParagraphs = [];
    for (let i = 0; i < 20; i += 1) {
      transientParagraphs.push(
        makeTextElement(
          transientDoc,
          `Transient paragraph number ${i} has enough text.`,
        ),
      );
    }
    const transientMock = createMockAdapter(
      {},
      {
        sendToBackground: async (message: any) => {
          if (message.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return { ok: false, code: "TIMEOUT", error: "翻译请求超时" };
          }
          return { ok: true };
        },
      },
    );
    const transientController = initContentApp(transientMock.adapter, transientDoc);
    await transientController.ready;
    transientController.toggle();
    await waitFor(
      () => transientDoc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null,
    );
    expect(transientController.isEnabled()).toBe(true);
    expect(transientDoc.documentElement.classList.contains(HIDDEN_CLASS)).toBe(false);
    const transientBanner = transientDoc.querySelector(
      `.${ERROR_BANNER_CLASS}`,
    )!;
    expect(transientBanner.textContent).toContain("翻译请求超时");
    for (const paragraph of transientParagraphs) {
      expect(paragraph.getAttribute("data-pi-trans-state")).not.toBe("pending");
    }
    transientController.destroy();
  });

  test("W07: background context menus, clicks, storage sync, and latest-config reads", async () => {
    const mock = createMockAdapter({
      port: 19001,
      model: "mock/model-a",
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });
    const fetchCalls: Array<{ url: string; init: any }> = [];
    let errorResponse: { status: number; body: any } | null = null;
    let throwNetwork = false;
    const fetchMock = async (url: string, init: any) => {
      fetchCalls.push({ url, init });
      if (throwNetwork) throw new Error("offline");
      if (errorResponse) {
        const response = errorResponse;
        errorResponse = null;
        return jsonResponse(response.body, { ok: false, status: response.status });
      }
      if (url.endsWith("/health")) {
        return jsonResponse({
          status: "ok",
          bridgeVersion: "0.2.0",
          protocolVersion: BRIDGE_PROTOCOL_VERSION,
          piVersion: "1.11.0",
          modelCount: 2,
        });
      }
      if (url.includes("/models")) {
        return jsonResponse({
          models: [
            { id: "mock/model-a", context: "128k", thinking: false },
            { id: "mock/model-b", context: "1M", thinking: true },
          ],
        });
      }
      if (url.endsWith("/translate")) {
        const body = JSON.parse(init.body);
        return jsonResponse({
          translations: body.texts.map((text: string) => `[${body.model}] ${text}`),
          meta: { translated: body.texts.length },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const background = initBackgroundApp(mock.adapter, { fetch: fetchMock });

    // onInstalledOrStartup setup with current config.
    expect(mock.listeners.installed.length).toBe(1);
    await mock.listeners.installed[0]();
    expect(mock.calls.menuSetups.length).toBe(1);
    const items = mock.calls.menuSetups[0];
    expect(items.map((item: any) => item.id)).toEqual([
      CONTEXT_MENU_IDS.ROOT,
      CONTEXT_MENU_IDS.TOGGLE,
      CONTEXT_MENU_IDS.SEP_1,
      CONTEXT_MENU_IDS.MODE_BILINGUAL,
      CONTEXT_MENU_IDS.MODE_REPLACE,
      CONTEXT_MENU_IDS.SEP_2,
      CONTEXT_MENU_IDS.OPEN_OPTIONS,
    ]);
    expect(items[0].title).toBe("Pi 网页翻译");
    expect(items[0].contexts).toEqual(["page", "selection", "link"]);
    expect(items[1].parentId).toBe(CONTEXT_MENU_IDS.ROOT);
    expect(items[1].title).toBe("开启 / 隐藏当前页翻译");
    expect(items[2].type).toBe("separator");
    const bilingualItem = items.find(
      (item: any) => item.id === CONTEXT_MENU_IDS.MODE_BILINGUAL,
    );
    const replaceItem = items.find(
      (item: any) => item.id === CONTEXT_MENU_IDS.MODE_REPLACE,
    );
    expect(bilingualItem.type).toBe("radio");
    expect(bilingualItem.title).toBe("双语对照");
    expect(bilingualItem.checked).toBe(true);
    expect(replaceItem.title).toBe("仅译文（覆盖原文）");
    expect(replaceItem.checked).toBe(false);
    expect(
      items.find((item: any) => item.id === CONTEXT_MENU_IDS.OPEN_OPTIONS).title,
    ).toBe("打开翻译设置…");

    const menuClick = mock.listeners.menuClicked[0];
    await menuClick({ menuItemId: CONTEXT_MENU_IDS.TOGGLE }, { id: 42 });
    expect(mock.calls.tabMessages.at(-1)).toEqual({
      tabId: 42,
      type: MESSAGE_TYPES.TOGGLE_TRANSLATE,
    });

    await menuClick({ menuItemId: CONTEXT_MENU_IDS.MODE_REPLACE }, { id: 42 });
    expect(mock.store.displayMode).toBe(DISPLAY_MODES.REPLACE);
    expect(mock.calls.storageSet.at(-1)).toEqual({
      displayMode: DISPLAY_MODES.REPLACE,
    });
    expect(mock.calls.tabMessages.at(-1)).toEqual({
      tabId: 42,
      type: MESSAGE_TYPES.SET_DISPLAY_MODE,
      displayMode: DISPLAY_MODES.REPLACE,
      ensureEnabled: true,
    });
    expect(
      mock.calls.menuUpdates.some(
        (update) =>
          update.id === CONTEXT_MENU_IDS.MODE_REPLACE && update.checked === true,
      ),
    ).toBe(true);
    expect(
      mock.calls.menuUpdates.some(
        (update) =>
          update.id === CONTEXT_MENU_IDS.MODE_BILINGUAL && update.checked === false,
      ),
    ).toBe(true);

    await menuClick({ menuItemId: CONTEXT_MENU_IDS.MODE_BILINGUAL }, { id: 42 });
    expect(mock.store.displayMode).toBe(DISPLAY_MODES.BILINGUAL);
    expect(mock.calls.tabMessages.at(-1)).toEqual({
      tabId: 42,
      type: MESSAGE_TYPES.SET_DISPLAY_MODE,
      displayMode: DISPLAY_MODES.BILINGUAL,
      ensureEnabled: true,
    });

    const openBefore = mock.calls.openOptions;
    await menuClick({ menuItemId: CONTEXT_MENU_IDS.OPEN_OPTIONS }, { id: 42 });
    expect(mock.calls.openOptions).toBe(openBefore + 1);

    expect(mock.listeners.action.length).toBe(1);
    await mock.listeners.action[0]();
    expect(mock.calls.openOptions).toBe(openBefore + 2);

    // storage.onChanged bidirectional sync updates both radio menu items.
    const updatesBefore = mock.calls.menuUpdates.length;
    await mock.listeners.storage[0]({
      displayMode: { oldValue: "bilingual", newValue: "replace" },
    });
    const syncUpdates = mock.calls.menuUpdates.slice(updatesBefore);
    expect(
      syncUpdates.some(
        (update) =>
          update.id === CONTEXT_MENU_IDS.MODE_REPLACE && update.checked === true,
      ),
    ).toBe(true);
    expect(
      syncUpdates.some(
        (update) =>
          update.id === CONTEXT_MENU_IDS.MODE_BILINGUAL && update.checked === false,
      ),
    ).toBe(true);

    // Message handler always reads latest storage config.
    const messageHandler = mock.listeners.message[0];
    const healthResult = await messageHandler({ type: MESSAGE_TYPES.CHECK_HEALTH });
    expect(healthResult).toEqual({
      ok: true,
      data: expect.objectContaining({
        bridgeVersion: "0.2.0",
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
      }),
    });
    expect(fetchCalls.at(-1)!.url).toBe("http://127.0.0.1:19001/health");
    expect(fetchCalls.at(-1)!.init.headers).toEqual({ ...BRIDGE_HEADER });

    await messageHandler({ type: MESSAGE_TYPES.CHECK_HEALTH, port: 19999 });
    expect(fetchCalls.at(-1)!.url).toBe("http://127.0.0.1:19999/health");
    await messageHandler({ type: MESSAGE_TYPES.CHECK_HEALTH, port: 80 });
    expect(fetchCalls.at(-1)!.url).toBe("http://127.0.0.1:19001/health");

    mock.store.port = 19002;
    const modelsResult = await messageHandler({
      type: MESSAGE_TYPES.LIST_MODELS,
      refresh: true,
    });
    expect(modelsResult.ok).toBe(true);
    expect(fetchCalls.at(-1)!.url).toBe("http://127.0.0.1:19002/models?refresh=1");
    expect(fetchCalls.at(-1)!.init.headers).toEqual({ ...BRIDGE_HEADER });

    mock.store.model = "mock/model-a";
    mock.store.targetLang = "French";
    const translateResult = await messageHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello there"],
    });
    expect(translateResult).toEqual({
      ok: true,
      translations: ["[mock/model-a] Hello there"],
      meta: { translated: 1 },
    });
    const translateCall = fetchCalls.at(-1)!;
    expect(translateCall.url).toBe("http://127.0.0.1:19002/translate");
    expect(translateCall.init.method).toBe("POST");
    expect(translateCall.init.headers).toEqual({
      "Content-Type": "application/json",
      ...BRIDGE_HEADER,
    });
    expect(JSON.parse(translateCall.init.body)).toEqual({
      model: "mock/model-a",
      targetLang: "French",
      texts: ["Hello there"],
    });

    // Switching model in storage is picked up without stale module cache.
    mock.store.model = "mock/model-b";
    await messageHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Second request"],
    });
    expect(JSON.parse(fetchCalls.at(-1)!.init.body).model).toBe("mock/model-b");

    // Invalid config blocks fetch entirely.
    const fetchBeforeInvalid = fetchCalls.length;
    mock.store.model = "";
    const missingModel = await messageHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["No model"],
    });
    expect(missingModel.ok).toBe(false);
    expect(missingModel.code).toBe("MODEL_NOT_SELECTED");
    expect(fetchCalls.length).toBe(fetchBeforeInvalid);

    mock.store.model = "mock/model:high";
    const invalidModel = await messageHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Bad model"],
    });
    expect(invalidModel.code).toBe("INVALID_MODEL");
    expect(fetchCalls.length).toBe(fetchBeforeInvalid);

    // Passthrough HTTP error and network normalization.
    mock.store.model = "mock/model-a";
    errorResponse = {
      status: 422,
      body: { code: "MODEL_UNAVAILABLE", error: "模型 mock/model-a 不可用" },
    };
    const passthrough = await messageHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Gone"],
    });
    expect(passthrough).toEqual({
      ok: false,
      status: 422,
      code: "MODEL_UNAVAILABLE",
      error: "模型 mock/model-a 不可用",
    });

    throwNetwork = true;
    const unreachable = await messageHandler({ type: MESSAGE_TYPES.CHECK_HEALTH });
    expect(unreachable.ok).toBe(false);
    expect(unreachable.code).toBe("BRIDGE_UNREACHABLE");
    throwNetwork = false;

    const openBeforeHandler = mock.calls.openOptions;
    const openResult = await messageHandler({ type: MESSAGE_TYPES.OPEN_OPTIONS });
    expect(openResult).toEqual({ ok: true });
    expect(mock.calls.openOptions).toBe(openBeforeHandler + 1);

    background.destroy();
  });

  test("W07: options page blocks empty and unavailable models, marks unavailable option, and saves valid config", async () => {
    const models = [
      {
        id: "mock/model-a",
        provider: "mock",
        model: "model-a",
        context: "128k",
        maxOut: "32k",
        thinking: false,
        images: false,
      },
      {
        id: "mock/model-b",
        provider: "mock",
        model: "model-b",
        context: "1M",
        maxOut: "393K",
        thinking: true,
        images: true,
      },
    ];
    const health = {
      status: "ok",
      bridgeVersion: "0.2.0",
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      piVersion: "1.11.0",
      modelCount: 2,
    };

    const mock = createMockAdapter(
      {
        port: 18923,
        model: "",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        extensionVersion: "0.2.0",
        sendToBackground: async (message: any) => {
          if (message.type === MESSAGE_TYPES.CHECK_HEALTH) {
            return { ok: true, data: health };
          }
          if (message.type === MESSAGE_TYPES.LIST_MODELS) {
            return { ok: true, data: { models } };
          }
          return { ok: true };
        },
      },
    );

    const doc = createDomStub();
    const controller = initOptionsApp(mock.adapter, doc);
    await controller.ready;

    expect(doc.getElementById("ext-version-badge")!.textContent).toBe("v0.2.0");
    const modelSelect = doc.getElementById("model-select")!;
    expect(modelSelect.options.length).toBe(3);
    expect(modelSelect.options[0].value).toBe("");
    expect(modelSelect.options[0].textContent).toContain("请选择本地 Pi 模型");
    expect(modelSelect.options[1].value).toBe("mock/model-a");
    expect(modelSelect.options[1].textContent).toContain("mock/model-a");
    expect(modelSelect.options[2].value).toBe("mock/model-b");
    expect(modelSelect.value).toBe("");

    const saveButton = doc.getElementById("save-btn")!;
    const modelError = doc.getElementById("model-error")!;
    const saveStatus = doc.getElementById("save-status")!;
    const portInput = doc.getElementById("port-input")!;
    const portError = doc.getElementById("port-error")!;

    // Empty model blocks saving.
    const emptySave = await controller.save();
    expect(emptySave.ok).toBe(false);
    expect(emptySave.code).toBe("MODEL_NOT_SELECTED");
    expect(mock.calls.storageSet.length).toBe(0);
    expect(modelError.textContent).toContain("请选择翻译模型");
    expect(modelSelect.getAttribute("aria-invalid")).toBe("true");

    // Invalid port blocks saving.
    portInput.value = "80";
    const invalidPortSave = await controller.save();
    expect(invalidPortSave.ok).toBe(false);
    expect(invalidPortSave.code).toBe("BAD_REQUEST");
    expect(portError.textContent).toContain("1024–65535");
    expect(mock.calls.storageSet.length).toBe(0);
    portInput.value = "18923";

    // Selecting an available model allows save.
    modelSelect.value = "mock/model-a";
    const saved = await controller.save();
    expect(saved.ok).toBe(true);
    expect(mock.calls.storageSet.length).toBe(1);
    expect(mock.calls.storageSet[0]).toEqual({
      port: 18923,
      model: "mock/model-a",
      displayMode: "bilingual",
      targetLang: "Simplified Chinese",
    });
    expect(saveStatus.textContent).toContain("已保存");
    expect(modelError.textContent).toBe("");
    expect(modelSelect.getAttribute("aria-invalid")).toBe("false");

    // Save button click also persists config.
    saveButton.click();
    await waitFor(() => mock.calls.storageSet.length === 2, 1000, "save click");
    controller.destroy();

    // Unavailable saved model is preserved, marked, warned, and save is blocked.
    const unavailableMock = createMockAdapter(
      {
        port: 18923,
        model: "missing/gone-model",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        extensionVersion: "0.2.0",
        sendToBackground: async (message: any) => {
          if (message.type === MESSAGE_TYPES.CHECK_HEALTH) {
            return { ok: true, data: health };
          }
          if (message.type === MESSAGE_TYPES.LIST_MODELS) {
            return { ok: true, data: { models } };
          }
          return { ok: true };
        },
      },
    );
    const unavailableDoc = createDomStub();
    const unavailableController = initOptionsApp(
      unavailableMock.adapter,
      unavailableDoc,
    );
    await unavailableController.ready;
    const select = unavailableDoc.getElementById("model-select")!;
    const warning = unavailableDoc.getElementById("model-warning")!;
    const errorEl = unavailableDoc.getElementById("model-error")!;
    const unavailableOption = select.options.find(
      (option) => option.value === "missing/gone-model",
    );
    expect(unavailableOption).toBeTruthy();
    expect(unavailableOption!.getAttribute("data-unavailable")).toBe("true");
    expect(unavailableOption!.textContent).toContain("（当前不可用）");
    expect(select.value).toBe("missing/gone-model");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(warning.textContent).toContain("（当前不可用）");

    const blocked = await unavailableController.save();
    expect(blocked.ok).toBe(false);
    expect(blocked.code).toBe("MODEL_UNAVAILABLE");
    expect(unavailableMock.calls.storageSet.length).toBe(0);
    expect(errorEl.textContent).toContain("当前所选模型不可用，请切换到可用模型");
    expect(warning.textContent).toContain("（当前不可用）");

    select.value = "mock/model-a";
    const recovered = await unavailableController.save();
    expect(recovered.ok).toBe(true);
    expect(unavailableMock.calls.storageSet.length).toBe(1);
    expect(unavailableMock.calls.storageSet[0].model).toBe("mock/model-a");
    expect(warning.textContent).toBe("");
    expect(select.getAttribute("aria-invalid")).toBe("false");
    unavailableController.destroy();
  });

  test("W07: options diagnostics show versions, version-drift warning, protocol mismatch error, and safe transport errors", async () => {
    const models = [
      {
        id: "mock/model-a",
        provider: "mock",
        model: "model-a",
        context: "128k",
        maxOut: "32k",
        thinking: false,
        images: false,
      },
    ];

    async function createOptionsWithHealth(
      extensionVersion: string,
      healthResponse: any,
      modelsResponse: any = { ok: true, data: { models } },
    ) {
      const mock = createMockAdapter(
        {
          port: 18923,
          model: "mock/model-a",
          targetLang: "Simplified Chinese",
          displayMode: "bilingual",
        },
        {
          extensionVersion,
          sendToBackground: async (message: any) => {
            if (message.type === MESSAGE_TYPES.CHECK_HEALTH) {
              return healthResponse;
            }
            if (message.type === MESSAGE_TYPES.LIST_MODELS) {
              return modelsResponse;
            }
            return { ok: true };
          },
        },
      );
      const doc = createDomStub();
      const controller = initOptionsApp(mock.adapter, doc);
      await controller.ready;
      return { mock, doc, controller };
    }

    // Version drift: same protocol v1, warning only, not blocking.
    const drift = await createOptionsWithHealth("0.2.0", {
      ok: true,
      data: {
        status: "ok",
        bridgeVersion: "0.1.9",
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        piVersion: "1.11.0",
        modelCount: 1,
      },
    });
    expect(drift.doc.getElementById("diag-ext-version")!.textContent).toBe("0.2.0");
    expect(drift.doc.getElementById("diag-bridge-version")!.textContent).toBe("0.1.9");
    expect(drift.doc.getElementById("diag-protocol-version")!.textContent).toBe("1");
    expect(drift.doc.getElementById("diag-pi-version")!.textContent).toBe("1.11.0");
    expect(drift.doc.getElementById("diag-model-count")!.textContent).toBe("1");
    const driftAlert = drift.doc.getElementById("diag-compat-alert")!;
    expect(driftAlert.getAttribute("data-severity")).toBe("warn");
    expect(driftAlert.textContent).toContain("0.1.9");
    expect(driftAlert.textContent).toContain("0.2.0");
    expect(driftAlert.textContent).toContain("launchd");
    expect(drift.doc.getElementById("conn-status-pill")!.dataset.tone).toBe("warn");
    expect(drift.doc.getElementById("diag-error")!.textContent).toBe("");
    drift.controller.destroy();

    // Protocol mismatch: blocking error alert.
    const mismatch = await createOptionsWithHealth("0.2.0", {
      ok: true,
      data: {
        status: "ok",
        bridgeVersion: "0.2.0",
        protocolVersion: 2,
        piVersion: "1.11.0",
        modelCount: 1,
      },
    });
    const mismatchAlert = mismatch.doc.getElementById("diag-compat-alert")!;
    expect(mismatchAlert.getAttribute("data-severity")).toBe("error");
    expect(mismatchAlert.textContent).toContain("不兼容");
    expect(mismatchAlert.textContent).toContain("更新");
    expect(mismatchAlert.textContent).toContain("launchd");
    expect(mismatch.doc.getElementById("conn-status-pill")!.dataset.tone).toBe("error");
    expect(mismatch.doc.getElementById("diag-protocol-version")!.textContent).toBe("2");
    mismatch.controller.destroy();

    // Transport error: sanitized textContent only, error tone, no HTML injection.
    const errorText = '无法连接桥接 <img src=x onerror=alert(1)>';
    const failure = await createOptionsWithHealth(
      "0.2.0",
      { ok: false, code: "BRIDGE_UNREACHABLE", error: errorText },
      { ok: true, data: { models } },
    );
    const diagError = failure.doc.getElementById("diag-error")!;
    expect(diagError.textContent).toContain("无法连接桥接");
    expect(diagError.textContent).toContain("BRIDGE_UNREACHABLE");
    expect(failure.doc.getElementById("conn-status-pill")!.dataset.tone).toBe("error");
    expect(failure.doc.querySelectorAll("img").length).toBe(0);
    expect(
      failure.doc.getElementById("diag-compat-alert")!.getAttribute("data-severity"),
    ).toBe("none");
    failure.controller.destroy();
  });

  test("W07: options page test connection, model refresh, storage.onChanged display-mode sync, and endpoint preview", async () => {
    const models = [
      {
        id: "mock/model-a",
        provider: "mock",
        model: "model-a",
        context: "128k",
        maxOut: "32k",
        thinking: false,
        images: false,
      },
    ];
    const health = {
      status: "ok",
      bridgeVersion: "0.2.0",
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      piVersion: "1.11.0",
      modelCount: 1,
    };
    const mock = createMockAdapter(
      {
        port: 18923,
        model: "mock/model-a",
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        extensionVersion: "0.2.0",
        sendToBackground: async (message: any) => {
          if (message.type === MESSAGE_TYPES.CHECK_HEALTH) {
            return { ok: true, data: health };
          }
          if (message.type === MESSAGE_TYPES.LIST_MODELS) {
            return { ok: true, data: { models } };
          }
          return { ok: true };
        },
      },
    );
    const doc = createDomStub();
    const controller = initOptionsApp(mock.adapter, doc);
    await controller.ready;

    expect(
      mock.calls.backgroundMessages.slice(0, 2).map((message) => message.type),
    ).toEqual([MESSAGE_TYPES.CHECK_HEALTH, MESSAGE_TYPES.LIST_MODELS]);
    expect(doc.getElementById("endpoint-preview")!.textContent).toBe(
      "http://127.0.0.1:18923",
    );

    const portInput = doc.getElementById("port-input")!;
    portInput.value = "19999";

    const messagesBefore = mock.calls.backgroundMessages.length;
    await controller.testConnection();
    const connectionMessages = mock.calls.backgroundMessages.slice(messagesBefore);
    expect(connectionMessages).toContainEqual({
      type: MESSAGE_TYPES.CHECK_HEALTH,
      port: 19999,
    });
    expect(connectionMessages).toContainEqual({
      type: MESSAGE_TYPES.LIST_MODELS,
      port: 19999,
    });
    expect(doc.getElementById("endpoint-preview")!.textContent).toBe(
      "http://127.0.0.1:19999",
    );

    const refreshBefore = mock.calls.backgroundMessages.length;
    await controller.refreshModels();
    expect(mock.calls.backgroundMessages.slice(refreshBefore).at(-1)).toEqual({
      type: MESSAGE_TYPES.LIST_MODELS,
      refresh: true,
      port: 19999,
    });
    expect(doc.getElementById("model-meta")!.textContent).toContain("1");

    const bilingual = doc.getElementById("display-mode-bilingual")!;
    const replace = doc.getElementById("display-mode-replace")!;
    expect(bilingual.checked).toBe(true);
    expect(replace.checked).toBe(false);
    const storageListener = mock.listeners.storage[0];
    storageListener({
      displayMode: { oldValue: "bilingual", newValue: "replace" },
    });
    expect(bilingual.checked).toBe(false);
    expect(replace.checked).toBe(true);
    storageListener({
      displayMode: { oldValue: "replace", newValue: "bilingual" },
    });
    expect(bilingual.checked).toBe(true);
    expect(replace.checked).toBe(false);

    controller.destroy();
  });
});
