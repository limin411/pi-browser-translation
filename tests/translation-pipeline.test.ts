import { describe, expect, test } from "bun:test";
import { createChromeAdapter } from "../extension/adapters/chrome/adapter.js";
import { createChromeContentAdapter } from "../extension/adapters/chrome/content-adapter.js";
import {
  assertBrowserAdapter,
  assertContentAdapter,
} from "../extension/core/adapter.js";
import { initBackgroundApp } from "../extension/core/background-app.js";
import {
  BATCH_DELAY_MS,
  BATCH_MAX_CHARS,
  BATCH_MAX_ITEMS,
  createBatchQueue,
  INTERSECTION_ROOT_MARGIN,
  MUTATION_DEBOUNCE_MS,
} from "../extension/core/batch-queue.js";
import { initContentApp } from "../extension/core/content-app.js";
import { extractCleanText } from "../extension/core/dom-extractor.js";
import { createPiAiTranslator } from "../extension/core/pi-ai-client.js";
import {
  buildStudySystemPrompt,
  CUSTOM_PROVIDERS,
  classifyStudyKind,
  DEFAULT_CONTENT_PREFS,
  eventToShortcut,
  FATAL_ERROR_CODES,
  formatStudyUserMessage,
  isReservedBrowserShortcut,
  isStudySelectionCandidate,
  MAX_STUDY_CONTEXT_CHARS,
  MAX_TTS_TEXT_CHARS,
  MESSAGE_TYPES,
  matchesShortcut,
  normalizeConfig,
  normalizeSelectionMode,
  normalizeShortcut,
  normalizeStudyContext,
  parseStudyResult,
  SELECTION_MODES,
  validateAiConfig,
  validateShortcutsConfig,
  validateTranslateConfig,
  validateTtsConfig,
} from "../extension/core/protocol.js";
import {
  applyTargetScript,
  clearElementTranslation,
  clearErrorBanner,
  ERROR_BANNER_CLASS,
  HIDDEN_CLASS,
  injectStyles,
  isStashedTextMutation,
  renderTranslation,
  renderTranslationBatch,
  restoreHostDirectText,
  STYLE_ELEMENT_ID,
  showErrorBanner,
  TRANS_NODE_CLASS,
} from "../extension/core/renderer.js";
import {
  captureSelectionContext,
  SPEECH_BAR_CLASS,
  showSelectionPopover,
  showSpeechBar,
} from "../extension/core/selection-popover.js";
import {
  buildStudyCacheKey,
  createTranslatorService,
  formatStudyPayload,
} from "../extension/core/translator-service.js";
import {
  buildTtsCacheKey,
  createTtsService,
  encodeBytesToBase64,
  resolveTtsSpeechUrl,
} from "../extension/core/tts-client.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import {
  createMockAdapter,
  makeTextElement,
  waitFor,
} from "./fixtures/mock-adapter.ts";

describe("protocol, batch queue, renderer & content pipeline offline tests", () => {
  test("protocol normalizes single AI config and rejects invalid values", () => {
    expect(normalizeConfig({})).toEqual({
      provider: "",
      model: "",
      apiKey: "",
      baseUrl: "",
      customThinkingMode: "auto",
      ttsEnabled: false,
      ttsBaseUrl: "",
      ttsApiKey: "",
      ttsModel: "",
      ttsVoice: "",
      ttsSpeed: 1,
      targetLang: "Simplified Chinese",
      selectionMode: "fast",
      selectionPopupWidth: 0,
      selectionPopupHeight: 0,
      selectionChatWidth: 420,
      shortcutTogglePage: "Alt+KeyP",
      shortcutTranslateSelection: "Alt+KeyT",
      shortcutSpeakSelection: "Alt+KeyS",
      autoTranslateAllowlist: [],
      autoTranslateBlocklist: [],
      dictionaryEnabled: true,
    });
    expect(normalizeSelectionMode("study")).toBe(SELECTION_MODES.STUDY);
    expect(normalizeSelectionMode("unknown")).toBe(SELECTION_MODES.FAST);

    const normalized = normalizeConfig({
      provider: " deepseek ",
      model: " deepseek-flash ",
      apiKey: " sk-1 ",
      baseUrl: "",
      displayMode: "replace",
    });
    expect(normalized).toEqual({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-1",
      baseUrl: "",
      customThinkingMode: "auto",
      ttsEnabled: false,
      ttsBaseUrl: "",
      ttsApiKey: "",
      ttsModel: "",
      ttsVoice: "",
      ttsSpeed: 1,
      targetLang: "Simplified Chinese",
      selectionMode: "fast",
      selectionPopupWidth: 0,
      selectionPopupHeight: 0,
      selectionChatWidth: 420,
      shortcutTogglePage: "Alt+KeyP",
      shortcutTranslateSelection: "Alt+KeyT",
      shortcutSpeakSelection: "Alt+KeyS",
      autoTranslateAllowlist: [],
      autoTranslateBlocklist: [],
      dictionaryEnabled: true,
    });

    expect(validateTranslateConfig({})).toMatchObject({
      ok: false,
      code: "MODEL_NOT_CONFIGURED",
    });
    expect(validateTranslateConfig(normalized).ok).toBe(true);
    expect(
      validateAiConfig({
        provider: CUSTOM_PROVIDERS.OPENAI,
        model: "m1",
        apiKey: "",
        baseUrl: "ftp://invalid",
      }),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG" });
  });

  test("batch queue aggregates 10 items / 3000 chars / 180ms, reassembles >3000-char chunks, and guards stale responses", async () => {
    expect(BATCH_MAX_ITEMS).toBe(10);
    expect(BATCH_MAX_CHARS).toBe(3000);
    expect(BATCH_DELAY_MS).toBe(180);
    expect(INTERSECTION_ROOT_MARGIN).toBe("450px 0px");
    expect(MUTATION_DEBOUNCE_MS).toBe(450);
    expect(FATAL_ERROR_CODES.has("MODEL_NOT_CONFIGURED")).toBe(true);
    expect(FATAL_ERROR_CODES.has("AUTH_ERROR")).toBe(true);
    expect(FATAL_ERROR_CODES.has("TIMEOUT")).toBe(false);

    const doc = createDomStub();
    const longText = Array.from(
      { length: 100 },
      (_, index) =>
        `Long paragraph sentence ${index + 1} has enough words for splitting. `,
    ).join("");
    const p = makeTextElement(doc, longText);
    const batches: string[][] = [];
    const queue = createBatchQueue({
      translateBatch: async (texts: string[]) => {
        batches.push(texts);
        return {
          ok: true,
          translations: texts.map((_, i) => `块${batches.length}-${i}`),
        };
      },
      batchDelayMs: 0,
    });
    queue.enable();
    queue.enqueueElement(p, extractCleanText(p));
    await queue.flush();
    expect(batches.length).toBeGreaterThanOrEqual(2);
    expect(p.querySelectorAll(`.${TRANS_NODE_CLASS}`).length).toBe(1);
    expect(p.getAttribute("data-pi-trans-has-node")).toBe("1");

    const flexLi = doc.createElement("li");
    flexLi.textContent = "Sponsor entry with flexible layout text.";
    doc.body.appendChild(flexLi);
    renderTranslation(flexLi, flexLi.textContent, "赞助商条目", {
      getComputedStyle: () => ({
        display: "flex",
        flexDirection: "row",
        fontSize: "35.2px",
        lineHeight: "28.8px",
      }),
    });
    expect(flexLi.style.getPropertyValue("--pi-orig-lh")).toBe("45.76px");

    // Stale response dropped on disable.
    let resolvePending: ((v: any) => void) | null = null;
    const staleEl = makeTextElement(doc, "Stale paragraph should be dropped");
    const staleQueue = createBatchQueue({
      translateBatch: () =>
        new Promise((r) => {
          resolvePending = r;
        }),
      batchDelayMs: 1000,
    });
    staleQueue.enable();
    staleQueue.enqueueElement(staleEl, extractCleanText(staleEl));
    const flushPromise = staleQueue.flush();
    staleQueue.disable();
    resolvePending?.({ ok: true, translations: ["Dropped"] });
    await flushPromise;
    expect(staleEl.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
  });

  test("batch queue runs concurrent batches, prioritizes viewport items, separates cache fast-path, and renders streamed items progressively", async () => {
    const doc = createDomStub();

    // 1. Concurrent batches + adaptive first batch (5 items first)
    let active = 0;
    let peak = 0;
    const batchSizes: number[] = [];
    const concurrentQueue = createBatchQueue({
      concurrency: 3,
      firstBatchMaxItems: 5,
      firstBatchMaxChars: 800,
      batchMaxItems: 6,
      batchMaxChars: 3000,
      batchDelayMs: 20,
      firstBatchDelayMs: 20,
      translateBatch: async (texts: string[]) => {
        batchSizes.push(texts.length);
        active += 1;
        peak = Math.max(peak, active);
        await Bun.sleep(40);
        active -= 1;
        return { ok: true, translations: texts.map((t) => `ZH:${t}`) };
      },
    });
    concurrentQueue.enable();
    for (let i = 0; i < 12; i += 1) {
      const el = makeTextElement(doc, `Concurrent item ${i} text content`);
      concurrentQueue.enqueueElement(el, el.textContent, {
        priority: "normal",
      });
    }
    await concurrentQueue.flush();
    expect(peak).toBeGreaterThanOrEqual(2);
    expect(batchSizes[0]).toBe(5);

    // 1b. High-priority viewport items jump ahead of already-queued normal items.
    const seenOrder: string[] = [];
    const priorityQueue = createBatchQueue({
      concurrency: 1,
      firstBatchMaxItems: 10,
      firstBatchMaxChars: 3000,
      firstBatchDelayMs: 200,
      batchMaxItems: 10,
      batchMaxChars: 3000,
      batchDelayMs: 200,
      translateBatch: async (texts: string[]) => {
        seenOrder.push(...texts);
        return { ok: true, translations: texts.map((t) => `ZH:${t}`) };
      },
    });
    priorityQueue.enable();
    for (let i = 0; i < 4; i += 1) {
      const el = makeTextElement(doc, `Normal item ${i} text content`);
      priorityQueue.enqueueElement(el, el.textContent, { priority: "normal" });
    }
    for (let i = 0; i < 4; i += 1) {
      const el = makeTextElement(doc, `Viewport item ${i} text content`);
      priorityQueue.enqueueElement(el, el.textContent, { priority: "high" });
    }
    await priorityQueue.flush();
    expect(seenOrder.slice(0, 4).every((t) => t.startsWith("Viewport"))).toBe(
      true,
    );

    // 2. Cache fast-path renders hits BEFORE slow uncached LLM call resolves
    const cachedEl = makeTextElement(doc, "Already cached paragraph");
    const missEl = makeTextElement(doc, "Needs upstream LLM paragraph");
    const timeline: string[] = [];
    let releaseMiss: ((v: any) => void) | null = null;
    const fastPathQueue = createBatchQueue({
      batchDelayMs: 0,
      lookupCache: async (texts: string[]) => ({
        ok: true,
        hits: texts.map((t) => (t.includes("cached") ? "缓存命中" : null)),
      }),
      translateBatch: () =>
        new Promise((resolve) => {
          releaseMiss = resolve;
        }),
      onRender: (el: any, _orig: string, trans: string) => {
        timeline.push(`${el === cachedEl ? "cached" : "miss"}:${trans}`);
      },
    });
    fastPathQueue.enable();
    fastPathQueue.enqueueElement(cachedEl, cachedEl.textContent);
    fastPathQueue.enqueueElement(missEl, missEl.textContent);
    const fastFlush = fastPathQueue.flush();
    await waitFor(
      () => timeline.includes("cached:缓存命中"),
      1000,
      "cached fast-path render",
    );
    expect(timeline).toEqual(["cached:缓存命中"]);
    releaseMiss?.({ ok: true, translations: ["上游译文"] });
    await fastFlush;
    expect(timeline).toEqual(["cached:缓存命中", "miss:上游译文"]);

    // 3. Streaming renders item 0 BEFORE stream completes for item 1
    const s1 = makeTextElement(doc, "Stream paragraph one content");
    const s2 = makeTextElement(doc, "Stream paragraph two content");
    const streamed: string[] = [];
    let finishStream: ((v: any) => void) | null = null;
    const streamQueue = createBatchQueue({
      batchDelayMs: 200,
      firstBatchDelayMs: 200,
      translateBatchStream: async (_texts: string[], { onItem }: any) => {
        onItem({ index: 0, text: "流式首段" });
        await new Promise((resolve) => {
          finishStream = resolve;
        });
        onItem({ index: 1, text: "流式二段" });
        return { ok: true, translations: ["流式首段", "流式二段"] };
      },
      onRender: (_el: any, _orig: string, trans: string) => {
        streamed.push(trans);
      },
    });
    streamQueue.enable();
    streamQueue.enqueueElement(s1, s1.textContent);
    streamQueue.enqueueElement(s2, s2.textContent);
    const streamFlush = streamQueue.flush();
    await waitFor(
      () => streamed.includes("流式首段"),
      1000,
      "streamed first item",
    );
    expect(streamed).toEqual(["流式首段"]);
    finishStream?.(undefined);
    await streamFlush;
    expect(streamed).toEqual(["流式首段", "流式二段"]);
  });

  test("renderer measures computed typography before has-node, preserves original nodes, and prevents XSS", () => {
    const doc = createDomStub();
    const style = injectStyles(doc);
    expect(style).toBe(doc.getElementById(STYLE_ELEMENT_ID));
    expect(style?.textContent).toContain("display:none!important");

    const p = doc.createElement("p");
    p.textContent = "Original paragraph with ";
    doc.body.appendChild(p);
    const link = doc.createElement("a");
    link.textContent = "link";
    p.appendChild(link);

    doc.defaultView.getComputedStyle = () => ({
      fontSize: "20px",
      lineHeight: "30px",
      display: "block",
      visibility: "visible",
    });

    const span = renderTranslation(
      p,
      extractCleanText(p),
      "译文 <img onerror=alert(1)>",
    );
    expect(span?.children.length).toBe(0);
    expect(p.children[0]).toBe(link);
    expect(p.style.getPropertyValue("--pi-orig-lh")).toBe("");
    expect(
      doc.styleCalls
        .filter((c) => c.element === p)
        .every((c) => c.hasNodeAtCall === null),
    ).toBe(true);
    expect(p.getAttribute("data-pi-trans-has-node")).toBe("1");

    const flexLi = doc.createElement("li");
    flexLi.textContent = "Sponsor entry with flexible layout text.";
    doc.body.appendChild(flexLi);
    renderTranslation(flexLi, flexLi.textContent, "赞助商条目", {
      getComputedStyle: () => ({
        display: "flex",
        flexDirection: "row",
        fontSize: "35.2px",
        lineHeight: "28.8px",
      }),
    });
    expect(flexLi.style.getPropertyValue("--pi-orig-lh")).toBe("45.76px");

    applyTargetScript(doc, "Simplified Chinese");
    expect(doc.documentElement.getAttribute("data-pi-target-script")).toBe(
      "cjk",
    );
    const cjkPara = doc.createElement("p");
    cjkPara.textContent = "Normal line height paragraph.";
    doc.body.appendChild(cjkPara);
    renderTranslation(cjkPara, cjkPara.textContent, "默认行高中文译文", {
      getComputedStyle: () => ({
        display: "block",
        fontSize: "16px",
        lineHeight: "normal",
      }),
    });
    expect(cjkPara.style.getPropertyValue("--pi-orig-lh")).toBe("1.6");
    applyTargetScript(doc, "English");
    expect(
      doc.documentElement.getAttribute("data-pi-target-script"),
    ).toBeNull();

    const banner = showErrorBanner(doc, {
      code: "MODEL_NOT_CONFIGURED",
      error: "<img src=x onerror=alert(1)>",
      fatal: true,
    });
    expect(banner?.textContent).toContain("MODEL_NOT_CONFIGURED");
    expect(doc.querySelectorAll("img").length).toBe(0);
    clearErrorBanner(doc);
    expect(doc.querySelector(`.${ERROR_BANNER_CLASS}`)).toBeNull();
  });

  test("content-app circuit-breaks on fatal MODEL_NOT_CONFIGURED and preserves translated text", async () => {
    const doc = createDomStub();
    for (let i = 0; i < 20; i += 1) {
      makeTextElement(
        doc,
        `Paragraph number ${i} long enough to trigger batch.`,
      );
    }
    const mock = createMockAdapter(
      {},
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: false,
              code: "MODEL_NOT_CONFIGURED",
              error: "请先在扩展设置页配置 AI 服务商与模型",
            };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.toggle();
    await waitFor(
      () =>
        doc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null &&
        !ctrl.isEnabled(),
    );
    expect(doc.documentElement.classList.contains(HIDDEN_CLASS)).toBe(false);
    ctrl.destroy();
  });

  test("content-app and background-app stream translations over port end-to-end", async () => {
    const doc = createDomStub();
    const p1 = makeTextElement(doc, "First streamed sentence over port.");
    const p2 = makeTextElement(doc, "Second streamed sentence over port.");

    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-stream",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });

    // Wire virtual in-memory port pair between adapter.messaging.openPort and onConnect.
    const connectListeners: Array<(port: any) => void> = [];
    (mock.adapter.messaging as any).onConnect = (handler: any) => {
      connectListeners.push(handler);
      return () => {
        const idx = connectListeners.indexOf(handler);
        if (idx !== -1) connectListeners.splice(idx, 1);
      };
    };
    (mock.adapter.messaging as any).openPort = (name: string) => {
      const clientHandlers: Array<(m: any) => void> = [];
      const serverHandlers: Array<(m: any) => void> = [];
      const clientDisc: Array<() => void> = [];
      const serverDisc: Array<() => void> = [];
      const serverPort = {
        name,
        postMessage: (m: any) => {
          for (const h of clientHandlers) h(m);
        },
        onMessage: (h: any) => {
          serverHandlers.push(h);
          return () => {};
        },
        onDisconnect: (h: any) => {
          serverDisc.push(h);
          return () => {};
        },
        disconnect: () => {
          for (const h of clientDisc) h();
        },
      };
      const clientPort = {
        name,
        postMessage: (m: any) => {
          for (const h of serverHandlers) h(m);
        },
        onMessage: (h: any) => {
          clientHandlers.push(h);
          return () => {};
        },
        onDisconnect: (h: any) => {
          clientDisc.push(h);
          return () => {};
        },
        disconnect: () => {
          for (const h of serverDisc) h();
        },
      };
      for (const h of connectListeners) h(serverPort);
      return clientPort;
    };

    const background = initBackgroundApp(mock.adapter, {
      translator: {
        async translateItems({ items, onItem }: any) {
          for (const item of items) {
            onItem?.({ id: item.id, t: `流译:${item.t}` });
            await Bun.sleep(10);
          }
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            items: items.map((item: any) => ({
              id: item.id,
              t: `流译:${item.t}`,
            })),
          };
        },
      },
      persistentCache: null,
    });

    const content = initContentApp(mock.adapter, doc);
    await content.ready;
    content.toggle();
    await waitFor(
      () =>
        p1.querySelector(`.${TRANS_NODE_CLASS}`) !== null &&
        p2.querySelector(`.${TRANS_NODE_CLASS}`) !== null,
      2000,
      "streamed translations over port",
    );
    expect(p1.querySelector(`.${TRANS_NODE_CLASS}`)!.textContent).toBe(
      "流译:First streamed sentence over port.",
    );
    expect(p2.querySelector(`.${TRANS_NODE_CLASS}`)!.textContent).toBe(
      "流译:Second streamed sentence over port.",
    );

    content.destroy();
    background.destroy();
  });

  test("regressions: char-limit spillover avoids 1-item batches, viewport wins after scroll, and port recovers without hanging", async () => {
    const doc = createDomStub();

    // 1. Char-limit overflow must NOT immediately dispatch the 1 overflowing item alone.
    const spilloverSizes: number[] = [];
    const spilloverQueue = createBatchQueue({
      concurrency: 3,
      firstBatchMaxItems: 5,
      firstBatchMaxChars: 800,
      firstBatchDelayMs: 60,
      batchMaxItems: 10,
      batchMaxChars: 3000,
      batchDelayMs: 180,
      translateBatch: async (texts: string[]) => {
        spilloverSizes.push(texts.length);
        await Bun.sleep(20);
        return { ok: true, translations: texts.map((_, i) => `T${i}`) };
      },
    });
    spilloverQueue.enable();
    for (let i = 0; i < 4; i += 1) {
      const text = `${`Paragraph ${i} content `.repeat(15)}end.`; // ~300 chars each
      const el = makeTextElement(doc, text);
      spilloverQueue.enqueueElement(el, text);
    }
    await spilloverQueue.flush();
    expect(spilloverSizes).toEqual([2, 2]);

    // 2. Scrolled page: IntersectionObserver entries above viewport must NOT steal first batch from visible viewport entries.
    const scrollDoc = createDomStub();
    scrollDoc.defaultView.innerHeight = 800;
    const aboveEls = Array.from({ length: 5 }, (_, i) =>
      makeTextElement(
        scrollDoc,
        `Above viewport offscreen paragraph number ${i}.`,
      ),
    );
    const visibleEls = Array.from({ length: 5 }, (_, i) =>
      makeTextElement(
        scrollDoc,
        `Visible viewport paragraph right in view ${i}.`,
      ),
    );

    let ioCallback: ((entries: any[]) => void) | null = null;
    class MockScrolledIO {
      constructor(cb: (entries: any[]) => void) {
        ioCallback = cb;
      }
      observe() {}
      disconnect() {}
    }

    const receivedBatches: string[][] = [];
    const scrollMock = createMockAdapter(
      {},
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.CACHE_LOOKUP) {
            return { ok: true, hits: msg.texts.map(() => null), cacheHits: 0 };
          }
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            receivedBatches.push([...msg.texts]);
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `ZH:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );
    const scrollCtrl = initContentApp(scrollMock.adapter, scrollDoc, {
      IntersectionObserver: MockScrolledIO,
    });
    await scrollCtrl.ready;
    scrollCtrl.toggle();
    expect(ioCallback).not.toBeNull();
    ioCallback!([
      ...aboveEls.map((target) => ({
        target,
        isIntersecting: true,
        boundingClientRect: { top: -300, bottom: -120 },
      })),
      ...visibleEls.map((target) => ({
        target,
        isIntersecting: true,
        boundingClientRect: { top: 60, bottom: 140 },
      })),
    ]);
    await waitFor(
      () => receivedBatches.length >= 2,
      1500,
      "scrolled viewport batches",
    );
    expect(
      receivedBatches[0].every((t) => t.startsWith("Visible viewport")),
    ).toBe(true);
    scrollCtrl.destroy();

    // 3. Chrome adapter wrapChromePort throws on postMessage after disconnect or underlying throw.
    const prevChrome = (globalThis as any).chrome;
    try {
      const disconnectListeners: Array<() => void> = [];
      let shouldThrow = true;
      (globalThis as any).chrome = {
        runtime: {
          getManifest: () => ({ version: "0.1.0" }),
          connect: ({ name }: { name: string }) => ({
            name,
            postMessage: () => {
              if (shouldThrow)
                throw new Error("Attempting to use a disconnected port object");
            },
            onMessage: { addListener: () => {}, removeListener: () => {} },
            onDisconnect: {
              addListener: (fn: () => void) => disconnectListeners.push(fn),
              removeListener: () => {},
            },
            disconnect: () => {},
          }),
        },
      };
      const chromeAdapter = createChromeAdapter();
      const port = chromeAdapter.messaging.openPort("pi-trans-stream")!;
      expect(() => port.postMessage({ requestId: "1", texts: ["hi"] })).toThrow(
        "disconnected port",
      );
      // Subsequent send on marked-disconnected port also throws instead of hanging silently.
      shouldThrow = false;
      expect(() => port.postMessage({ requestId: "2", texts: ["hi"] })).toThrow(
        "disconnected",
      );
    } finally {
      (globalThis as any).chrome = prevChrome;
    }

    // 4. content-app recovers when first port's postMessage throws AND ignores stale old-port onDisconnect.
    const recoverDoc = createDomStub();
    const rp = makeTextElement(recoverDoc, "Port recovery paragraph content.");
    let openedPorts = 0;
    const staleDisconnectFns: Array<() => void> = [];
    const activeClientHandlers: Array<(m: any) => void> = [];
    const recoverMock = createMockAdapter({});
    (recoverMock.adapter.messaging as any).openPort = (name: string) => {
      openedPorts += 1;
      const portIndex = openedPorts;
      if (portIndex === 1) {
        return {
          name,
          postMessage: () => {
            throw new Error("stale port");
          },
          onMessage: () => () => {},
          onDisconnect: (fn: () => void) => {
            staleDisconnectFns.push(fn);
            return () => {};
          },
          disconnect: () => {},
        };
      }
      return {
        name,
        postMessage: (msg: any) => {
          // Fire stale port #1's delayed onDisconnect while port #2 has an in-flight request.
          for (const fn of staleDisconnectFns) fn();
          setTimeout(() => {
            activeClientHandlers.forEach((h) => {
              h({
                requestId: msg.requestId,
                type: "ITEM",
                index: 0,
                text: "重连成功",
              });
              h({ requestId: msg.requestId, type: "DONE", meta: {} });
            });
          }, 15);
        },
        onMessage: (h: any) => {
          activeClientHandlers.push(h);
          return () => {};
        },
        onDisconnect: () => () => {},
        disconnect: () => {},
      };
    };
    const recoverCtrl = initContentApp(recoverMock.adapter, recoverDoc);
    await recoverCtrl.ready;
    recoverCtrl.toggle();
    await waitFor(
      () =>
        rp.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent === "重连成功",
      1500,
      "recovered port translation",
    );
    expect(openedPorts).toBe(2);
    recoverCtrl.destroy();

    // 5. background-app cleans up port message & disconnect listeners on idle disconnect.
    let unsubMsgCount = 0;
    let unsubDiscCount = 0;
    let triggerIdleDisconnect: (() => void) | null = null;
    const bgMock = createMockAdapter({});
    let connectCb: ((port: any) => void) | null = null;
    (bgMock.adapter.messaging as any).onConnect = (cb: any) => {
      connectCb = cb;
      return () => {};
    };
    const bg = initBackgroundApp(bgMock.adapter, {
      translator: {
        async translateItems() {
          return { ok: true, items: [] };
        },
      },
      persistentCache: null,
    });
    connectCb!({
      name: "pi-trans-stream",
      postMessage: () => {},
      onMessage: () => () => {
        unsubMsgCount += 1;
      },
      onDisconnect: (fn: () => void) => {
        triggerIdleDisconnect = fn;
        return () => {
          unsubDiscCount += 1;
        };
      },
    });
    triggerIdleDisconnect!();
    expect(unsubMsgCount).toBe(1);
    expect(unsubDiscCount).toBe(1);
    bg.destroy();
  });

  test("content adapter contract, least-privilege storage read, and full adapter compatibility", async () => {
    // assertContentAdapter accepts minimal { storage, messaging } and rejects missing domains.
    const minimalAdapter = { storage: {}, messaging: {} } as any;
    expect(assertContentAdapter(minimalAdapter)).toBe(minimalAdapter);
    expect(() => assertContentAdapter(null as any)).toThrow(TypeError);
    expect(() => assertContentAdapter({ storage: {} } as any)).toThrow(
      TypeError,
    );
    expect(() => assertContentAdapter({ messaging: {} } as any)).toThrow(
      TypeError,
    );

    const prevChrome = (globalThis as any).chrome;
    try {
      let shouldThrow = true;
      (globalThis as any).chrome = {
        runtime: {
          getManifest: () => ({ version: "0.2.0" }),
          connect: ({ name }: { name: string }) => ({
            name,
            postMessage: () => {
              if (shouldThrow) {
                throw new Error("Attempting to use a disconnected port object");
              }
            },
            onMessage: { addListener: () => {}, removeListener: () => {} },
            onDisconnect: { addListener: () => {}, removeListener: () => {} },
            disconnect: () => {},
          }),
          onConnect: { addListener: () => {}, removeListener: () => {} },
          onMessage: { addListener: () => {}, removeListener: () => {} },
          sendMessage: (_msg: any, cb: any) => cb({ ok: true }),
        },
        storage: {
          local: {
            get: (defaults: any, cb: any) => cb({ ...defaults }),
            set: (_partial: any, cb: any) => cb(),
          },
          onChanged: { addListener: () => {}, removeListener: () => {} },
        },
      };

      const contentAdapter = createChromeContentAdapter() as any;
      expect(Object.keys(contentAdapter).sort()).toEqual([
        "messaging",
        "storage",
      ]);
      expect(contentAdapter.messaging.onConnect).toBeUndefined();
      expect(contentAdapter.tabs).toBeUndefined();
      expect(contentAdapter.contextMenus).toBeUndefined();
      expect(contentAdapter.triggers).toBeUndefined();
      expect(contentAdapter.ui).toBeUndefined();
      expect(contentAdapter.meta).toBeUndefined();
      expect(assertContentAdapter(contentAdapter)).toBe(contentAdapter);

      const contentPort = contentAdapter.messaging.openPort("pi-trans-stream");
      expect(() =>
        contentPort.postMessage({ requestId: "c1", texts: ["hi"] }),
      ).toThrow("disconnected port");
      shouldThrow = false;
      expect(() =>
        contentPort.postMessage({ requestId: "c2", texts: ["hi"] }),
      ).toThrow("disconnected");

      const contentDoc = createDomStub();
      const contentCtrl = initContentApp(contentAdapter, contentDoc);
      await contentCtrl.ready;
      contentCtrl.destroy();

      const fullAdapter = createChromeAdapter() as any;
      expect(assertBrowserAdapter(fullAdapter)).toBe(fullAdapter);
      expect(typeof fullAdapter.messaging.onConnect).toBe("function");
      expect(Object.keys(fullAdapter).sort()).toEqual([
        "assets",
        "contextMenus",
        "messaging",
        "meta",
        "storage",
        "tabs",
        "triggers",
        "ui",
      ]);
    } finally {
      (globalThis as any).chrome = prevChrome;
    }

    // initContentApp reads only DEFAULT_CONTENT_PREFS (never apiKey or AI config fields).
    const mock = createMockAdapter({
      provider: "openai",
      model: "gpt-4o-mini",
      apiKey: "secret-key",
      targetLang: "English",
    });
    const doc = createDomStub();
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    expect(mock.calls.storageGet).toEqual([DEFAULT_CONTENT_PREFS]);
    expect(Object.keys(mock.calls.storageGet[0])).toEqual([
      "targetLang",
      "selectionMode",
      "shortcutTogglePage",
      "shortcutTranslateSelection",
      "shortcutSpeakSelection",
      "ttsEnabled",
      "selectionPopupWidth",
      "selectionPopupHeight",
      "selectionChatWidth",
      "autoTranslateAllowlist",
      "autoTranslateBlocklist",
    ]);
    expect("apiKey" in mock.calls.storageGet[0]).toBe(false);
    expect("ttsApiKey" in mock.calls.storageGet[0]).toBe(false);
    ctrl.destroy();
  });

  test("in-place text mutation re-translates done elements and open Shadow DOM roots sync styles", async () => {
    const doc = createDomStub();
    const para = makeTextElement(doc, "Initial dynamic paragraph text.");
    const host = doc.createElement("div");
    const shadowRoot = doc.createElement("div") as any;
    shadowRoot.host = host;
    const shadowPara = makeTextElement(
      doc,
      "Text inside an open shadow root.",
      "p",
      shadowRoot,
    );
    (host as any).shadowRoot = shadowRoot;
    doc.body.appendChild(host);

    let moCallback: ((records: any[]) => void) | null = null;
    class MockMO {
      constructor(cb: (records: any[]) => void) {
        if (!moCallback) moCallback = cb;
      }
      observe() {}
      disconnect() {}
    }

    const mock = createMockAdapter(
      {},
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.CACHE_LOOKUP) {
            return { ok: true, hits: msg.texts.map(() => null), cacheHits: 0 };
          }
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `ZH:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );

    const ctrl = initContentApp(mock.adapter, doc, {
      MutationObserver: MockMO,
    });
    await ctrl.ready;
    ctrl.toggle();

    await waitFor(
      () =>
        para.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent ===
          "ZH:Initial dynamic paragraph text." &&
        shadowPara.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent ===
          "ZH:Text inside an open shadow root.",
      1500,
      "initial light & shadow translations",
    );

    // Shadow root received injected translation-only state style synced with hidden state.
    const stateStyle = shadowRoot.querySelector("#pi-pure-trans-shadow-state");
    expect(stateStyle).not.toBeNull();
    expect(stateStyle!.textContent).toContain(
      '[data-pi-trans-orig="1"]{display:none!important}',
    );
    expect(stateStyle!.textContent).not.toContain(">:not(.pi-trans-node)");
    expect(stateStyle!.textContent).not.toContain("font-size:0");

    ctrl.toggle();
    expect(stateStyle!.textContent).toContain(
      ".pi-trans-node{display:none!important}",
    );
    ctrl.toggle();
    expect(stateStyle!.textContent).toContain(
      '[data-pi-trans-orig="1"]{display:none!important}',
    );
    expect(stateStyle!.textContent).not.toContain(">:not(.pi-trans-node)");
    expect(stateStyle!.textContent).not.toContain("font-size:0");

    // In-place text change inside a done element triggers clear + re-translation.
    para.textContent = "Updated dynamic paragraph text.";
    moCallback!([
      {
        type: "characterData",
        target: { parentElement: para },
        addedNodes: [],
        removedNodes: [],
      },
    ]);

    await waitFor(
      () =>
        para.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent ===
        "ZH:Updated dynamic paragraph text.",
      2000,
      "in-place re-translation",
    );
    ctrl.destroy();
  });

  test("selection context-menu translation works independently of page toggle, chunks long text, guards stale responses, and escapes HTML", async () => {
    const doc = createDomStub();
    const sentBatches: string[][] = [];
    const resolvers: Array<(value: any) => void> = [];
    let failNext = false;
    let openedOptions = false;
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.OPEN_OPTIONS) {
            openedOptions = true;
            return { ok: true };
          }
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            sentBatches.push([...msg.texts]);
            if (failNext) {
              return {
                ok: false,
                code: "AUTH_ERROR",
                error: "Bad key <img src=x onerror=alert(1)>",
              };
            }
            if (sentBatches.length === 1) {
              return await new Promise((resolve) => resolvers.push(resolve));
            }
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `ZH:${t} <img src=x>`),
            };
          }
          return { ok: true };
        },
      },
    );

    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    expect(ctrl.isEnabled()).toBe(false);

    // Trigger first slow request (single short word) while whole-page translation is OFF.
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "OK",
    });
    expect(doc.querySelector(".pi-trans-selection-popover")).not.toBeNull();
    expect(
      doc.querySelector(".pi-trans-selection-popover")!.textContent,
    ).toContain("正在翻译");

    // Trigger second long request (>3000 chars) superseding the first.
    const longSel = "Long sentence for selection chunking. ".repeat(95);
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: longSel,
    });
    expect(sentBatches[1].length).toBeGreaterThan(1);

    await waitFor(
      () =>
        doc
          .querySelector(".pi-trans-selection-popover")
          ?.textContent.includes("ZH:Long sentence") ?? false,
      1500,
      "selection popover ready",
    );
    const readyPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(readyPop.querySelectorAll("img").length).toBe(0);
    expect(readyPop.textContent).toContain("<img src=x>");
    expect(ctrl.isEnabled()).toBe(false);

    // Resolve stale first request -> must NOT overwrite the newer result.
    resolvers[0]({ ok: true, translations: ["STALE_RESULT"] });
    await Bun.sleep(20);
    expect(readyPop.textContent).not.toContain("STALE_RESULT");

    // Error state shows Open Settings button & code pill.
    failNext = true;
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "Fail me",
    });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-trans-selection-popover")
          ?.textContent.includes("AUTH_ERROR") ?? false,
      1500,
      "selection popover error",
    );
    const errPop = doc.querySelector(".pi-trans-selection-popover")!;
    errPop.querySelector(".pi-s-actions button")!.click();
    expect(openedOptions).toBe(true);

    // Clicking the header Close button removes the popover cleanly.
    errPop.querySelector(".pi-s-close")!.click();
    expect(doc.querySelector(".pi-trans-selection-popover")).toBeNull();
    ctrl.destroy();
  });

  test("selection popover labels offline dictionary hits and clears the badge for AI results", async () => {
    const doc = createDomStub();
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese", selectionMode: "fast" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            if (msg.texts.length === 1 && msg.texts[0] === "Settings") {
              return {
                ok: true,
                translations: ["设置"],
                meta: {
                  dictionaryHits: 1,
                  cacheHits: 0,
                  translated: 0,
                  total: 1,
                },
              };
            }
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `AI:${t}`),
              meta: {
                dictionaryHits: 0,
                cacheHits: 0,
                translated: 1,
                total: 1,
              },
            };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;

    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "Settings",
    });
    await waitFor(
      () =>
        doc.querySelector(".pi-trans-selection-popover .pi-s-body")
          ?.textContent === "设置",
      1000,
      "dictionary popover ready",
    );
    const dictPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(dictPop.querySelector(".pi-s-dict")?.textContent).toBe("离线词典");
    expect(dictPop.querySelector(".pi-s-body")?.textContent).toBe("设置");

    // Reusing the popover for an AI result must clear the stale dictionary badge.
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "Settings page",
    });
    await waitFor(
      () =>
        doc.querySelector(".pi-trans-selection-popover .pi-s-body")
          ?.textContent === "AI:Settings page",
      1000,
      "AI popover ready",
    );
    const aiPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(aiPop.querySelector(".pi-s-dict")).toBeNull();
    ctrl.destroy();

    // The badge is localized with the content UI locale.
    const enDoc = createDomStub();
    showSelectionPopover(
      enDoc,
      { status: "ready", text: "设置", dictionary: true },
      { locale: "en" },
    );
    expect(enDoc.querySelector(".pi-s-dict")?.textContent).toBe(
      "Offline dictionary",
    );
  });

  test("translation-only mode stashes direct text nodes without overwriting SPA updates and descends into single inline wrappers", () => {
    const doc = createDomStub();

    // Single inline wrapper <td><a>text</a></td> mounts translation inside <a>.
    const td = doc.createElement("td") as any;
    const link = doc.createElement("a") as any;
    const linkTextNode = {
      nodeType: 3,
      nodeValue: "Scattered Pebbles",
      parentNode: link,
    };
    Object.defineProperty(link, "childNodes", {
      value: [linkTextNode],
      configurable: true,
    });
    Object.defineProperty(td, "childNodes", {
      value: [link],
      configurable: true,
    });
    td.appendChild(link);
    doc.body.appendChild(td);

    // Keep clean text matching real DOM when text lives in childNodes.
    Object.defineProperty(link, "textContent", {
      get: () => linkTextNode.nodeValue,
      configurable: true,
    });
    Object.defineProperty(td, "textContent", {
      get: () => link.textContent,
      configurable: true,
    });

    const span = renderTranslation(td, "Scattered Pebbles", "散落的鹅卵石");
    expect(span).not.toBeNull();
    expect(link.querySelector(`.${TRANS_NODE_CLASS}`)).toBe(span);
    expect(td.getAttribute("data-pi-trans-has-node")).toBeNull();
    expect(link.getAttribute("data-pi-trans-has-node")).toBe("1");
    expect(linkTextNode.nodeValue).toBe("");
    expect(isStashedTextMutation(linkTextNode)).toBe(true);

    // Clear restores stashed text and removes markers from both td and nested <a>.
    clearElementTranslation(td);
    expect(linkTextNode.nodeValue).toBe("Scattered Pebbles");
    expect(isStashedTextMutation(linkTextNode)).toBe(false);
    expect(link.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
    expect(link.getAttribute("data-pi-trans-has-node")).toBeNull();
    expect(td.getAttribute("data-pi-trans-state")).toBeNull();

    // SPA writing new text while stashed must NOT be overwritten by restoreHostDirectText.
    renderTranslation(td, "Scattered Pebbles", "散落的鹅卵石");
    expect(linkTextNode.nodeValue).toBe("");
    linkTextNode.nodeValue = "Updated Pebbles";
    expect(isStashedTextMutation(linkTextNode)).toBe(false);
    expect(restoreHostDirectText(td)).toBe(true);
    expect(linkTextNode.nodeValue).toBe("Updated Pebbles");
  });

  test("renderTranslation reconstructs inline slots safely, keeps verbatim code, strips IDs, escapes XSS, and falls back on malformed tags", () => {
    const doc = createDomStub() as any;
    doc.createTextNode = (text: string) => ({
      nodeType: 3,
      nodeValue: String(text),
      textContent: String(text),
    });
    const origCreateElement = doc.createElement.bind(doc);
    const enhance = (el: any, nodes: any[] = []) => {
      const origAppend = el.appendChild.bind(el);
      const origClone = el.cloneNode.bind(el);
      el.nodeType = 1;
      Object.defineProperty(el, "childNodes", {
        get: () => nodes,
        configurable: true,
      });
      el.appendChild = (child: any) => {
        nodes.push(child);
        return child?.nodeType === 3 ? child : origAppend(child);
      };
      el.cloneNode = (deep?: boolean) => {
        const cloned = origClone(deep) as any;
        const clonedNodes = deep
          ? nodes.map((n) =>
              n.nodeType === 3
                ? doc.createTextNode(n.nodeValue)
                : n.cloneNode(true),
            )
          : [];
        return enhance(cloned, clonedNodes);
      };
      Object.defineProperty(el, "textContent", {
        get: () =>
          nodes.map((n) => n.textContent ?? n.nodeValue ?? "").join(""),
        set: (value: string) => {
          nodes.length = 0;
          el.children.length = 0;
          if (value !== "") nodes.push(doc.createTextNode(String(value)));
        },
        configurable: true,
      });
      return el;
    };
    doc.createElement = (tagName: string) =>
      enhance(origCreateElement(tagName));

    const p = doc.createElement("p");
    const link = doc.createElement("a");
    link.setAttribute("id", "dup-id");
    link.setAttribute("href", "https://example.com/guide");
    link.setAttribute("class", "doc-link");
    link.textContent = "docs";
    const code = doc.createElement("code");
    code.setAttribute("id", "code-id");
    code.setAttribute("class", "hl-code");
    code.textContent = "pebbles";
    const br = doc.createElement("br");
    p.appendChild(link);
    p.appendChild(code);
    p.appendChild(br);
    doc.body.appendChild(p);

    const slots = [
      { kind: "i", node: link, emitted: true },
      { kind: "c", node: code, emitted: true },
      { kind: "v", node: br, emitted: true },
    ];

    const span = renderTranslation(
      p,
      "Check docs with pebbles",
      "查看 <i0>文档</i0> 配合 <c1>被改写的代码</c1><v2/> <img src=x onerror=alert(1)>",
      { slots },
    );
    expect(span).not.toBeNull();
    const clonedLink = span!.querySelector("a");
    const clonedCode = span!.querySelector("code");
    expect(clonedLink?.getAttribute("href")).toBe("https://example.com/guide");
    expect(clonedLink?.getAttribute("class")).toBe("doc-link");
    expect(clonedLink?.getAttribute("id")).toBeNull();
    expect(clonedLink?.textContent).toBe("文档");
    expect(clonedCode?.getAttribute("id")).toBeNull();
    expect(clonedCode?.getAttribute("class")).toBe("hl-code");
    expect(clonedCode?.textContent).toBe("pebbles");
    expect(span!.querySelector("br")).not.toBeNull();
    expect(span!.querySelectorAll("img").length).toBe(0);
    expect(span!.textContent).toContain("<img src=x onerror=alert(1)>");

    // Malformed / dropped tags fall back cleanly to stripped plain text.
    const fallbackSpan = renderTranslation(
      p,
      "Check docs with pebbles",
      "查看 <i0>文档 配合 pebbles",
      { slots },
    );
    expect(fallbackSpan?.children.length).toBe(0);
    expect(fallbackSpan?.textContent).toBe("查看 文档 配合 pebbles");
  });

  test("renderTranslation preserves interactive buttons, icons, uncloned SVGs, and verifyLiveText across keep-slot splits", () => {
    const doc = createDomStub() as any;
    const makeText = (text: string, parent: any = null) => ({
      nodeType: 3,
      nodeValue: String(text),
      parentNode: parent,
      get nextSibling() {
        if (!parent?.childNodes) return null;
        const idx = parent.childNodes.indexOf(this);
        return idx >= 0 ? (parent.childNodes[idx + 1] ?? null) : null;
      },
      get textContent() {
        return this.nodeValue;
      },
    });
    doc.createTextNode = (text: string) => makeText(text);
    const origCreateElement = doc.createElement.bind(doc);
    const enhance = (el: any) => {
      const nodes: any[] = [];
      const syncParent = () => {
        for (const n of nodes) n.parentNode = el;
      };
      const origAppend = el.appendChild.bind(el);
      const origClone = el.cloneNode.bind(el);
      el.nodeType = 1;
      Object.defineProperty(el, "childNodes", {
        get: () => nodes,
        configurable: true,
      });
      Object.defineProperty(el, "nextSibling", {
        get: () => {
          const p = el.parentNode;
          if (!p?.childNodes) return null;
          const idx = p.childNodes.indexOf(el);
          return idx >= 0 ? (p.childNodes[idx + 1] ?? null) : null;
        },
        configurable: true,
      });
      el.appendChild = (child: any) => {
        nodes.push(child);
        if (child?.nodeType === 3) {
          child.parentNode = el;
          return child;
        }
        origAppend(child);
        child.parentNode = el;
        return child;
      };
      el.insertBefore = (child: any, ref: any) => {
        const prevIdx = nodes.indexOf(child);
        if (prevIdx !== -1) nodes.splice(prevIdx, 1);
        const idx = ref ? nodes.indexOf(ref) : -1;
        if (idx === -1) nodes.push(child);
        else nodes.splice(idx, 0, child);
        child.parentNode = el;
        if (child?.nodeType !== 3) {
          const cIdx = el.children.indexOf(child);
          if (cIdx !== -1) el.children.splice(cIdx, 1);
          const refElIdx = ref
            ? el.children.findIndex((c: any) => c === ref)
            : -1;
          if (refElIdx !== -1) {
            el.children.splice(refElIdx, 0, child);
          } else {
            const after = ref ? nodes.slice(nodes.indexOf(ref)) : [];
            const nextEl = after.find((n: any) => n?.nodeType !== 3);
            const nextElIdx = nextEl ? el.children.indexOf(nextEl) : -1;
            if (nextElIdx !== -1) el.children.splice(nextElIdx, 0, child);
            else el.children.push(child);
          }
        }
        syncParent();
        return child;
      };
      el.removeChild = (child: any) => {
        const idx = nodes.indexOf(child);
        if (idx !== -1) nodes.splice(idx, 1);
        const cIdx = el.children.indexOf(child);
        if (cIdx !== -1) el.children.splice(cIdx, 1);
        if (child) child.parentNode = null;
        return child;
      };
      el.remove = () => {
        el.parentNode?.removeChild?.(el);
      };
      el.cloneNode = (deep?: boolean) => {
        const cloned = enhance(origClone(deep));
        if (deep) {
          for (const n of nodes) {
            cloned.appendChild(
              n.nodeType === 3
                ? doc.createTextNode(n.nodeValue)
                : n.cloneNode(true),
            );
          }
        }
        return cloned;
      };
      Object.defineProperty(el, "textContent", {
        get: () =>
          nodes.map((n) => n.textContent ?? n.nodeValue ?? "").join(""),
        set: (value: string) => {
          nodes.length = 0;
          el.children.length = 0;
          if (value !== "") el.appendChild(doc.createTextNode(String(value)));
        },
        configurable: true,
      });
      return el;
    };
    doc.createElement = (tagName: string) =>
      enhance(origCreateElement(tagName));

    // 1. Live <button> inside <p> splits translation around the exact original button node.
    const p = doc.createElement("p");
    const tBefore = makeText("Click ");
    const btn = doc.createElement("button");
    btn.textContent = "Save";
    const tAfter = makeText(" to apply changes.");
    p.appendChild(tBefore);
    p.appendChild(btn);
    p.appendChild(tAfter);
    doc.body.appendChild(p);
    // Simulate <button> finishing translation first so verifyLiveText still passes for <p>.
    p.setAttribute("data-pi-trans-state", "pending");
    renderTranslation(btn, "Save", "保存");
    const firstSeg = renderTranslation(
      p,
      "Click to apply changes.",
      "点击 <v0/> 以应用更改。",
      {
        slots: [{ kind: "v", node: btn, emitted: true, keep: true }],
        verifyLiveText: true,
      },
    );
    expect(firstSeg).not.toBeNull();
    expect(btn.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(tBefore.nodeValue).toBe("");
    expect(tAfter.nodeValue).toBe("");
    expect(p.childNodes.indexOf(firstSeg)).toBeLessThan(
      p.childNodes.indexOf(btn),
    );
    expect(p.querySelectorAll(`.${TRANS_NODE_CLASS}`).length).toBe(3); // 2 segments + button's own node
    expect(p.textContent).toBe("点击 保存 以应用更改。");

    // Clear restores original text nodes and removes only <p>'s segments (leaving <button>'s node intact).
    clearElementTranslation(p);
    expect(tBefore.nodeValue).toBe("Click ");
    expect(tAfter.nodeValue).toBe(" to apply changes.");
    expect(btn.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent).toBe("保存");

    // 2. Dropped <v0/> keep slot still leaves <button> completely visible (no data-pi-trans-orig).
    renderTranslation(p, "Click to apply changes.", "点击以应用更改。", {
      slots: [{ kind: "v", node: btn, emitted: true, keep: true }],
    });
    expect(btn.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(tBefore.nodeValue).toBe("");
    expect(tAfter.nodeValue).toBe("");

    // 3. Button with aria-hidden icon, empty CSS icon span, and uncloned <svg> preserves all three icons.
    const iconBtn = doc.createElement("button");
    const faIcon = doc.createElement("i");
    faIcon.setAttribute("aria-hidden", "true");
    faIcon.className = "fa fa-save";
    const cssIcon = doc.createElement("span");
    cssIcon.className = "codicon codicon-save";
    const svg = doc.createElement("svg");
    const labelSpan = doc.createElement("span");
    labelSpan.className = "label";
    labelSpan.textContent = "Download";
    iconBtn.appendChild(faIcon);
    iconBtn.appendChild(cssIcon);
    iconBtn.appendChild(svg);
    iconBtn.appendChild(labelSpan);
    doc.body.appendChild(iconBtn);

    renderTranslation(iconBtn, "Download", "下载", {
      slots: [
        { kind: "v", node: svg, emitted: true },
        { kind: "i", node: labelSpan, emitted: true },
      ],
    });
    expect(faIcon.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(cssIcon.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(svg.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(labelSpan.getAttribute("data-pi-trans-orig")).toBe("1");
    expect(iconBtn.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent).toBe(
      "下载",
    );

    // 4. Wrapper containing an uncloned <svg> + inner text keeps the wrapper and <svg> visible.
    const wrapBtn = doc.createElement("button");
    const iconWrap = doc.createElement("span");
    iconWrap.className = "icon-wrap";
    const wrapSvg = doc.createElement("svg");
    const wrapText = makeText("Upload");
    iconWrap.appendChild(wrapSvg);
    iconWrap.appendChild(wrapText);
    wrapBtn.appendChild(iconWrap);
    doc.body.appendChild(wrapBtn);

    renderTranslation(wrapBtn, "Upload", "上传", {
      slots: [{ kind: "i", node: iconWrap, emitted: true }],
    });
    expect(iconWrap.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(wrapSvg.getAttribute("data-pi-trans-orig")).toBeNull();
    expect(wrapText.nodeValue).toBe("");
    expect(iconWrap.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent).toBe(
      "上传",
    );
    clearElementTranslation(wrapBtn);
    expect(wrapText.nodeValue).toBe("Upload");
    expect(iconWrap.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();
  });

  test("study mode eligibility, prompt JSON parsing, service caching/usage, and pi-ai translateStudy work cleanly", async () => {
    expect(isStudySelectionCandidate("ubiquitous")).toBe(true);
    expect(isStudySelectionCandidate("break the ice")).toBe(true);
    expect(isStudySelectionCandidate("一石二鸟")).toBe(true);
    expect(
      isStudySelectionCandidate(
        "Not only did the team ship on time, they also cut latency in half while keeping memory flat.",
      ),
    ).toBe(true);
    expect(
      isStudySelectionCandidate(
        "这是一段非常长且超过二十个汉字但仍在一百二十字以内的普通中文句子。",
      ),
    ).toBe(true);
    expect(isStudySelectionCandidate("")).toBe(false);
    expect(isStudySelectionCandidate("12345")).toBe(false);
    expect(isStudySelectionCandidate("https://example.com/a")).toBe(false);
    expect(isStudySelectionCandidate("line one\nline two")).toBe(false);
    expect(isStudySelectionCandidate("word ".repeat(60))).toBe(false);
    expect(isStudySelectionCandidate("汉".repeat(121))).toBe(false);

    // classifyStudyKind distinguishes words/phrases from single sentences.
    expect(classifyStudyKind("ubiquitous")).toBe("word");
    expect(classifyStudyKind("break the ice")).toBe("word");
    expect(classifyStudyKind("一石二鸟")).toBe("word");
    expect(classifyStudyKind("Click Save now.")).toBe("word");
    expect(classifyStudyKind("Click Save to apply.")).toBe("sentence");
    expect(
      classifyStudyKind(
        "Not only did the team ship on time, they also cut latency in half.",
      ),
    ).toBe("sentence");
    expect(classifyStudyKind("这个功能虽然简单，但非常实用。")).toBe(
      "sentence",
    );
    expect(classifyStudyKind("e.g. ubiquitous computing")).toBe("word");

    // Minimal simple word omits extra fields cleanly.
    expect(parseStudyResult('{"t":"苹果"}')).toEqual({
      t: "苹果",
      p: "",
      pos: "",
      lemma: "",
      senses: [],
      structure: "",
      expressions: [],
      parts: "",
      nuance: "",
      collocations: [],
      examples: [],
      related: [],
    });

    // Fenced JSON with wrapper prose, placeholders, string lists, and duplicate exampleT.
    expect(
      parseStudyResult(
        'Here you go:\n```json\n{"t":"无处不在的","p":"/juːˈbɪkwɪtəs/","pos":"adj.","lemma":"N/A","parts":"ubique (到处) + -ous","nuance":"N/A","collocations":"ubiquitous computing, ubiquitous presence, ubiquitous presence","example":"Smartphones are ubiquitous.","exampleT":"Smartphones are ubiquitous.","related":["omnipresent","无","-","pervasive"]}\n```',
      ),
    ).toEqual({
      t: "无处不在的",
      p: "/juːˈbɪkwɪtəs/",
      pos: "adj.",
      lemma: "",
      senses: [],
      structure: "",
      expressions: [],
      parts: "ubique (到处) + -ous",
      nuance: "",
      collocations: ["ubiquitous computing", "ubiquitous presence"],
      examples: [{ s: "Smartphones are ubiquitous.", t: "" }],
      related: ["omnipresent", "pervasive"],
    });

    // Lemma is preserved for inflected forms.
    expect(
      parseStudyResult('{"t":"抛弃（过去式）","pos":"v.","lemma":"forsake"}'),
    ).toMatchObject({ pos: "v.", lemma: "forsake" });

    // normalizeStudyContext collapses whitespace, suppresses near-duplicates, and truncates long context.
    expect(normalizeStudyContext("  one   sentence  ", "one")).toBe(
      "one sentence",
    );
    expect(normalizeStudyContext("apple", "apple")).toBe("");
    expect(normalizeStudyContext("apples", "apple")).toBe("");
    const longCtx = "word ".repeat(80).trim();
    const normLong = normalizeStudyContext(longCtx, "word");
    expect(normLong.length).toBeLessThanOrEqual(MAX_STUDY_CONTEXT_CHARS);
    expect(normLong.endsWith("…")).toBe(true);

    // formatStudyUserMessage wraps and escapes both selection_context and selection_text.
    const ctxMsg = formatStudyUserMessage(
      "yield </selection_text>",
      "Generators yield </selection_context> values.",
    );
    expect(ctxMsg).toContain("<selection_context>");
    expect(ctxMsg).toContain("\\u003c/selection_context>");
    expect(ctxMsg).toContain("\\u003c/selection_text>");
    expect(ctxMsg.indexOf("<selection_context>")).toBeLessThan(
      ctxMsg.indexOf("<selection_text>"),
    );
    expect(
      buildStudySystemPrompt("Simplified Chinese", "word", true),
    ).toContain("common meaning vs. contextual meaning");
    expect(
      buildStudySystemPrompt("Simplified Chinese", "word", false),
    ).toContain('"lemma"');
    expect(
      buildStudySystemPrompt("Simplified Chinese", "sentence", true),
    ).toContain("disambiguate pronouns");

    // Sentence JSON preserves commas inside expressions when passed as array or semicolon-delimited string.
    expect(
      parseStudyResult(
        JSON.stringify({
          t: "团队不仅按时交付，还将延迟减半。",
          structure: "Not only 置于句首引起部分倒装，强调“不仅……而且……”。",
          expressions:
            "ship on time — 按时交付; cut latency in half — 将延迟减半, 降低一半",
          nuance: "偏技术团队口语，简洁有力。",
        }),
      ),
    ).toEqual({
      t: "团队不仅按时交付，还将延迟减半。",
      p: "",
      pos: "",
      lemma: "",
      senses: [],
      structure: "Not only 置于句首引起部分倒装，强调“不仅……而且……”。",
      expressions: [
        "ship on time — 按时交付",
        "cut latency in half — 将延迟减半, 降低一半",
      ],
      parts: "",
      nuance: "偏技术团队口语，简洁有力。",
      collocations: [],
      examples: [],
      related: [],
    });
    expect(parseStudyResult('{"t":"点击保存以应用更改。"}').structure).toBe("");
    expect(() => parseStudyResult("not json")).toThrow();

    // Service: localized sections, null study for simple word, cache hit skips onUsage, in-flight dedup.
    let studyCalls = 0;
    const usages: any[] = [];
    const memStore = new Map<string, string>();
    const service = createTranslatorService({
      persistentCache: {
        available: true,
        capacity: 100,
        async getMany(keys: string[]) {
          const map = new Map<string, string>();
          for (const k of keys) {
            if (memStore.has(k)) map.set(k, memStore.get(k)!);
          }
          return map;
        },
        async setMany(entries: Array<{ key: string; value: string }>) {
          for (const e of entries) memStore.set(e.key, e.value);
        },
        async count() {
          return memStore.size;
        },
        async clear() {
          memStore.clear();
        },
      },
      onUsage: (u: any) => usages.push(u),
      translator: {
        async translateItems({ items }: any) {
          return {
            ok: true,
            items: items.map((i: any) => ({ id: i.id, t: i.t })),
          };
        },
        async translateStudy({ text, kind, context }: any) {
          studyCalls += 1;
          await Bun.sleep(10);
          if (text === "apple") {
            return {
              ok: true,
              thinkingLevel: "off",
              api: "openai-completions",
              usage: { input: 20, output: 5, cacheRead: 0, totalTokens: 25 },
              study: parseStudyResult('{"t":"苹果","lang":"en"}'),
            };
          }
          if (text === "forsook") {
            return {
              ok: true,
              thinkingLevel: "off",
              api: "openai-completions",
              usage: { input: 30, output: 15, cacheRead: 0, totalTokens: 45 },
              study: parseStudyResult(
                '{"t":"抛弃","lang":"en","pos":"v.","lemma":"forsake"}',
              ),
            };
          }
          if (text === "yield") {
            const isGen = String(context || "").includes("generator");
            return {
              ok: true,
              thinkingLevel: "off",
              api: "openai-completions",
              usage: { input: 35, output: 20, cacheRead: 0, totalTokens: 55 },
              study: parseStudyResult(
                JSON.stringify({
                  t: isGen ? "产出" : "让行",
                  lang: "en",
                  nuance: isGen
                    ? "常见义为屈服，此处指生成器产出值。"
                    : "交通场景指让行。",
                }),
              ),
            };
          }
          if (kind === "sentence") {
            if (text === "Click Save to apply your changes.") {
              return {
                ok: true,
                thinkingLevel: "off",
                api: "openai-completions",
                usage: { input: 25, output: 10, cacheRead: 0, totalTokens: 35 },
                study: parseStudyResult('{"t":"点击保存以应用更改。"}'),
              };
            }
            return {
              ok: true,
              thinkingLevel: "off",
              api: "openai-completions",
              usage: { input: 60, output: 45, cacheRead: 0, totalTokens: 105 },
              study: parseStudyResult(
                JSON.stringify({
                  t: "团队不仅按时交付，还将延迟减半。",
                  structure: "Not only 句首倒装连接两个并列动作。",
                  expressions: [
                    "ship on time — 按时交付",
                    "cut latency in half — 将延迟减半",
                  ],
                  nuance: "工程场景常用表达。",
                }),
              ),
            };
          }
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            usage: { input: 50, output: 30, cacheRead: 0, totalTokens: 80 },
            study: parseStudyResult(
              '{"t":"无处不在的","p":"/juːˈbɪkwɪtəs/","pos":"adj.","parts":"ubique + -ous","nuance":"正式书面语常见","collocations":["ubiquitous presence"],"example":"Wi-Fi is ubiquitous now.","exampleT":"如今 Wi-Fi 无处不在。","related":["omnipresent"]}',
            ),
          };
        },
      },
    });
    const aiConfig = {
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-study-test",
      baseUrl: "",
    };

    const [r1, r2] = await Promise.all([
      service.translateStudy({
        aiConfig,
        targetLang: "Simplified Chinese",
        text: "ubiquitous",
        locale: "zh-CN",
      }),
      service.translateStudy({
        aiConfig,
        targetLang: "Simplified Chinese",
        text: "ubiquitous",
        locale: "zh-CN",
      }),
    ]);
    expect(studyCalls).toBe(1);
    expect(usages.length).toBe(1);
    expect(r1.ok).toBe(true);
    expect(r1.meta.cacheHit).toBe(false);
    expect(r2.meta.cacheHit).toBe(true);
    expect(r1.study?.phonetic).toBe("/juːˈbɪkwɪtəs/");
    expect(r1.study?.pos).toBe("adj.");
    expect(r1.study?.sections.map((s: any) => s.label)).toEqual([
      "构词",
      "用法",
      "搭配",
      "例句",
      "近反义词 / 相关词",
    ]);

    // Same cache key rendered in English locale returns localized labels with zero extra upstream call.
    const rEn = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "ubiquitous",
      locale: "en",
    });
    expect(studyCalls).toBe(1);
    expect(usages.length).toBe(1);
    expect(rEn.study?.sections.map((s: any) => s.label)).toEqual([
      "Word Parts",
      "Usage",
      "Collocations",
      "Example",
      "Synonyms & Related",
    ]);

    // Simple word yields study: null.
    const simpleRes = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "apple",
      locale: "zh-CN",
    });
    expect(simpleRes.ok).toBe(true);
    expect(simpleRes.translation).toBe("苹果");
    expect(simpleRes.study).toBeNull();

    // Lemma formats into pos badge when distinct from source, and is omitted when equal.
    const lemmaRes = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "forsook",
      locale: "zh-CN",
    });
    expect(lemmaRes.ok).toBe(true);
    expect(lemmaRes.study?.pos).toBe("v. → forsake");
    expect(
      formatStudyPayload(
        parseStudyResult('{"t":"抛弃","pos":"v.","lemma":"Forsake"}'),
        "zh-CN",
        "word",
        "forsake",
      )?.pos,
    ).toBe("v.");

    // Context-isolated cache: same word in two sentences misses cache separately; repeat hits cache.
    const callsBeforeCtx = studyCalls;
    const usagesBeforeCtx = usages.length;
    const y1 = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      context: "The generator functions yield one value at a time.",
      locale: "zh-CN",
    });
    const y2 = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      context: "Drivers must yield to pedestrians at crosswalks.",
      locale: "zh-CN",
    });
    const y1Repeat = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      context: "The generator functions yield one value at a time.",
      locale: "zh-CN",
    });
    expect(studyCalls - callsBeforeCtx).toBe(2);
    expect(usages.length - usagesBeforeCtx).toBe(2);
    expect(y1.translation).toBe("产出");
    expect(y2.translation).toBe("让行");
    expect(y1Repeat.meta.cacheHit).toBe(true);
    expect(
      buildStudyCacheKey(aiConfig, "Simplified Chinese", "yield"),
    ).not.toBe(
      buildStudyCacheKey(
        aiConfig,
        "Simplified Chinese",
        "yield",
        "The generator functions yield one value at a time.",
      ),
    );

    // Complex sentence returns hideTerm: true with structure, expressions, and nuance sections.
    const complexSentence =
      "Not only did the team ship on time, they also cut latency in half.";
    const sentRes = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: complexSentence,
      locale: "zh-CN",
    });
    expect(sentRes.ok).toBe(true);
    expect(sentRes.study?.hideTerm).toBe(true);
    expect(sentRes.study?.sections.map((s: any) => s.label)).toEqual([
      "结构",
      "关键词",
      "用法",
    ]);
    expect(sentRes.study?.sections[1].text).toBe(
      "ship on time — 按时交付\ncut latency in half — 将延迟减半",
    );

    // Simple sentence yields study: null.
    const simpleSentRes = await service.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "Click Save to apply your changes.",
      locale: "zh-CN",
    });
    expect(simpleSentRes.ok).toBe(true);
    expect(simpleSentRes.study).toBeNull();

    // pi-ai client translateStudy handles completeSimple, context forwarding, error redaction, and invalid JSON.
    let capturedPrompt: any = null;
    const mockModels: any = {
      getProvider: () => ({ id: "deepseek" }),
      getModel: () => ({
        id: "deepseek-flash",
        api: "openai-completions",
        reasoning: false,
      }),
      completeSimple: async (_model: any, ctx: any) => {
        capturedPrompt = ctx;
        return {
          stopReason: "stop",
          usage: { input: 10, output: 8, totalTokens: 18 },
          content: [{ type: "text", text: '{"t":"苹果","lang":"en"}' }],
        };
      },
    };
    const piClient = createPiAiTranslator({ models: mockModels });
    const piOk = await piClient.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "apple",
      context: "I ate a red apple this morning.",
      locale: "zh-CN",
    });
    expect(piOk.ok).toBe(true);
    expect(piOk.study?.t).toBe("苹果");
    expect(piOk.usage?.totalTokens).toBe(18);
    expect(capturedPrompt.messages[0].content).toContain("<selection_context>");
    expect(capturedPrompt.messages[0].content).toContain(
      "I ate a red apple this morning.",
    );

    mockModels.completeSimple = async () => ({
      stopReason: "error",
      errorMessage:
        "Unauthorized sk-study-test on secretword and Here is secretcontext around the term.",
    });
    const piErr = await piClient.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "secretword",
      context: "Here is secretcontext around the term.",
      locale: "en",
    });
    expect(piErr.ok).toBe(false);
    expect(piErr.code).toBe("AUTH_ERROR");
    expect(piErr.error).not.toContain("sk-study-test");
    expect(piErr.error).not.toContain("secretword");
    expect(piErr.error).not.toContain("secretcontext");

    mockModels.completeSimple = async () => ({
      stopReason: "stop",
      content: [{ type: "text", text: "plain non-json text" }],
    });
    const piBadJson = await piClient.translateStudy({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "apple",
      locale: "en",
    });
    expect(piBadJson.ok).toBe(false);
    expect(piBadJson.code).toBe("UPSTREAM_ERROR");
  });

  test("content-app routes selection between study and fast modes, stays minimal for simple words, and updates dynamically", async () => {
    const doc = createDomStub();
    const sent: any[] = [];
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese", selectionMode: "study" },
      {
        sendToBackground: async (msg: any) => {
          sent.push(msg);
          if (msg.type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
            if (msg.text === "apple") {
              return { ok: true, translation: "苹果", study: null };
            }
            if (msg.text.includes("ship on time")) {
              return {
                ok: true,
                translation: "团队不仅按时交付，还将延迟减半。",
                study: {
                  hideTerm: true,
                  sections: [
                    {
                      key: "structure",
                      label: "结构",
                      text: "Not only 句首倒装连接两个并列动作。",
                    },
                    {
                      key: "expressions",
                      label: "关键词",
                      text: "ship on time — 按时交付",
                    },
                  ],
                },
              };
            }
            return {
              ok: true,
              translation: "无处不在的",
              study: {
                phonetic: "/juːˈbɪkwɪtəs/",
                pos: "adj.",
                sections: [
                  {
                    key: "parts",
                    label: "构词",
                    text: "ubique + -ous <img src=x>",
                  },
                ],
              },
            };
          }
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `FAST:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );

    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;

    // 1. Rich study word -> TRANSLATE_SELECTION_STUDY with meta + sections + XSS escaped.
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "ubiquitous",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-study") !== null,
      1000,
      "study popover rendered",
    );
    const richPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(richPop.querySelector(".pi-s-term")?.textContent).toBe("ubiquitous");
    expect(richPop.querySelector(".pi-s-phon")?.textContent).toBe(
      "/juːˈbɪkwɪtəs/",
    );
    expect(richPop.querySelector(".pi-s-pos")?.textContent).toBe("adj.");
    expect(richPop.querySelector(".pi-s-body")?.textContent).toBe("无处不在的");
    expect(richPop.querySelectorAll("img").length).toBe(0);
    expect(richPop.querySelector(".pi-s-study")?.textContent).toContain(
      "<img src=x>",
    );

    // 2. Simple word (study: null) -> minimal popover with zero meta or study divider.
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "apple",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-body")?.textContent === "苹果",
      1000,
      "simple study popover rendered",
    );
    const simplePop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(simplePop.querySelector(".pi-s-meta")).toBeNull();
    expect(simplePop.querySelector(".pi-s-study")).toBeNull();

    // 3. Complex single-line sentence in study mode -> TRANSLATE_SELECTION_STUDY without echoing term.
    const complexSent =
      "Not only did the team ship on time, they also cut latency in half.";
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: complexSent,
    });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-s-study")
          ?.textContent?.includes("Not only 句首倒装") ?? false,
      1000,
      "sentence study popover rendered",
    );
    expect(sent.at(-1).type).toBe(MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY);
    const sentPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(sentPop.querySelector(".pi-s-meta")).toBeNull();
    expect(sentPop.querySelector(".pi-s-body")?.textContent).toBe(
      "团队不仅按时交付，还将延迟减半。",
    );

    // 4. Long (>280 chars) or multi-line selection in study mode -> falls back to TRANSLATE_BATCH.
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "First line here\nSecond line here",
    });
    await waitFor(
      () =>
        doc.querySelector(".pi-s-body")?.textContent?.startsWith("FAST:") ??
        false,
      1000,
      "multi-line fallback rendered",
    );
    expect(sent.at(-1).type).toBe(MESSAGE_TYPES.TRANSLATE_BATCH);
    expect(sent.at(-1).skipDictionary).toBe(true);

    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "word ".repeat(60).trim(),
    });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-s-body")
          ?.textContent?.startsWith("FAST:word word") ?? false,
      1000,
      "long single-line fallback rendered",
    );
    expect(sent.at(-1).type).toBe(MESSAGE_TYPES.TRANSLATE_BATCH);

    // 5. Switching storage to fast mode immediately routes short word to TRANSLATE_BATCH.
    await mock.adapter.storage.set({ selectionMode: "fast" });
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "ubiquitous",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-body")?.textContent === "FAST:ubiquitous",
      1000,
      "fast mode switch applied",
    );
    expect(sent.at(-1).type).toBe(MESSAGE_TYPES.TRANSLATE_BATCH);
    expect(sent.at(-1).skipDictionary).toBeUndefined();
    ctrl.destroy();
  });

  test("captureSelectionContext strips injected translations, popover renders speak button when wired, and SPEAK_SELECTION drives standalone speech bar", async () => {
    // Context extraction slices containing sentence and strips .pi-trans-node noise.
    const doc = createDomStub() as any;
    const docListeners = new Map<string, Set<(e: any) => void>>();
    doc.addEventListener = (t: string, fn: (e: any) => void) => {
      if (!docListeners.has(t)) docListeners.set(t, new Set());
      docListeners.get(t)!.add(fn);
    };
    doc.removeEventListener = (t: string, fn: (e: any) => void) => {
      docListeners.get(t)?.delete(fn);
    };
    doc.dispatchEvent = (e: any) => {
      for (const fn of Array.from(docListeners.get(e?.type) ?? [])) fn(e);
      return true;
    };
    const p = doc.createElement("p");
    p.nodeType = 1;
    p.textContent =
      "First sentence here. Generators yield values lazily. Last sentence.";
    const trans = doc.createElement("span");
    trans.className = TRANS_NODE_CLASS;
    trans.textContent = "多余译文";
    p.appendChild(trans);
    doc.body.appendChild(p);

    const sources: any[] = [];
    let resumed = 0;
    class FakeAudioContext {
      state = "suspended";
      destination = {};
      resume() {
        resumed += 1;
        this.state = "running";
        return Promise.resolve();
      }
      decodeAudioData() {
        return Promise.resolve({ duration: 0.25 });
      }
      createBufferSource() {
        const src = {
          buffer: null,
          onended: null as (() => void) | null,
          started: false,
          stopped: false,
          connect() {},
          disconnect() {},
          start() {
            src.started = true;
          },
          stop() {
            src.stopped = true;
          },
        };
        sources.push(src);
        return src;
      }
    }
    doc.defaultView = {
      AudioContext: FakeAudioContext,
      getSelection: () => ({
        rangeCount: 1,
        getRangeAt: () => ({ commonAncestorContainer: p }),
        toString: () => "",
      }),
    };
    expect(captureSelectionContext(doc, "yield")).toBe(
      "Generators yield values lazily.",
    );

    // Selection translation popover renders a speak button when onSpeak is provided.
    const fakeB64 = encodeBytesToBase64(new Uint8Array([1, 2, 3, 4]));
    const pop = showSelectionPopover(
      doc,
      { status: "ready", text: "产出", sourceText: "yield" },
      {
        locale: "zh-CN",
        onSpeak: async () => ({ ok: true, audioBase64: fakeB64 }),
      },
    )!;
    const speakBtn = pop.querySelector(".pi-s-speak") as any;
    expect(speakBtn).not.toBeNull();
    expect(speakBtn.textContent).toBe("朗读原文");
    pop.querySelector(".pi-s-close")?.click();

    // Standalone SPEAK_SELECTION via content-app: loading -> playing -> auto-dismiss onended,
    // Stop button & Escape stop playback, re-trigger cancels stale response, empty & error bars show XSS-safe alert + Open Settings.
    const speakResolvers: Array<(v: any) => void> = [];
    let openedOptions = 0;
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.OPEN_OPTIONS) {
            openedOptions += 1;
            return { ok: true };
          }
          if (msg.type === MESSAGE_TYPES.SPEAK_TEXT) {
            return await new Promise((resolve) => {
              speakResolvers.push(resolve);
            });
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;

    // 1. Loading -> playing -> onended auto-dismiss
    void mock.listeners.message[0]({
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "Generators yield values lazily.",
    });
    await waitFor(
      () => speakResolvers.length === 1,
      500,
      "first SPEAK_TEXT sent",
    );
    expect(resumed).toBeGreaterThanOrEqual(1);
    const loadingBar = doc.querySelector(`.${SPEECH_BAR_CLASS}`)!;
    expect(loadingBar.textContent).toContain("正在合成语音…");
    expect(
      loadingBar.querySelector(".pi-tts-stop")?.getAttribute("aria-busy"),
    ).toBe("true");

    speakResolvers[0]({
      ok: true,
      audioBase64: fakeB64,
      mimeType: "audio/mpeg",
    });
    await waitFor(
      () =>
        doc
          .querySelector(`.${SPEECH_BAR_CLASS}`)
          ?.textContent?.includes("正在朗读…") ?? false,
      500,
      "playing speech bar shown",
    );
    expect(sources.length).toBe(1);
    expect(sources[0].started).toBe(true);
    sources[0].onended?.();
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)).toBeNull();

    // 2. Re-trigger cancels stale response; Stop button halts active playback
    void mock.listeners.message[0]({
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "Stale request",
    });
    await waitFor(() => speakResolvers.length === 2, 500, "second sent");
    void mock.listeners.message[0]({
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "Latest request",
    });
    await waitFor(() => speakResolvers.length === 3, 500, "third sent");
    speakResolvers[1]({ ok: true, audioBase64: fakeB64 });
    await Bun.sleep(15);
    expect(sources.length).toBe(1);
    speakResolvers[2]({ ok: true, audioBase64: fakeB64 });
    await waitFor(() => sources.length === 2, 500, "latest audio started");
    doc.querySelector(`.${SPEECH_BAR_CLASS} .pi-tts-stop`)?.click();
    expect(sources[1].stopped).toBe(true);
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)).toBeNull();

    // 3. Escape stops active playback
    void mock.listeners.message[0]({
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "Escape test",
    });
    await waitFor(() => speakResolvers.length === 4, 500, "fourth sent");
    speakResolvers[3]({ ok: true, audioBase64: fakeB64 });
    await waitFor(() => sources.length === 3, 500, "escape audio started");
    doc.dispatchEvent({ type: "keydown", key: "Escape" });
    expect(sources[2].stopped).toBe(true);
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)).toBeNull();

    // 4. Empty selection shows error speech bar cleanly
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "",
    });
    await waitFor(
      () =>
        doc.querySelector(`.${SPEECH_BAR_CLASS}`)?.getAttribute("role") ===
        "alert",
      500,
      "empty error bar shown",
    );
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)?.textContent).toContain(
      "未检测到可朗读的选中文本",
    );
    doc.querySelector(`.${SPEECH_BAR_CLASS} button`)?.click();
    expect(openedOptions).toBe(1);

    // 5. Upstream error shows XSS-safe error bar with code and Close button
    void mock.listeners.message[0]({
      type: MESSAGE_TYPES.SPEAK_SELECTION,
      selectionText: "Error test",
    });
    await waitFor(() => speakResolvers.length === 5, 500, "fifth sent");
    speakResolvers[4]({
      ok: false,
      code: "TTS_NOT_CONFIGURED",
      error: '请配置 TTS <img src=x onerror="window.__xss=1">',
    });
    await waitFor(
      () =>
        doc
          .querySelector(`.${SPEECH_BAR_CLASS}`)
          ?.textContent?.includes("TTS_NOT_CONFIGURED") ?? false,
      500,
      "upstream error bar shown",
    );
    const errBar = doc.querySelector(`.${SPEECH_BAR_CLASS}`)!;
    expect(errBar.querySelectorAll("img").length).toBe(0);
    expect(errBar.textContent).toContain("<img src=x");
    errBar.querySelectorAll("button").at(-1)?.click();
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)).toBeNull();

    ctrl.destroy();
  });

  test("tts-client resolves URLs, validates config, caches L1/L2, deduplicates in-flight calls, and redacts errors", async () => {
    expect(resolveTtsSpeechUrl("https://api.openai.com")).toBe(
      "https://api.openai.com/v1/audio/speech",
    );
    expect(resolveTtsSpeechUrl("https://api.openai.com/v1/")).toBe(
      "https://api.openai.com/v1/audio/speech",
    );
    expect(resolveTtsSpeechUrl("http://127.0.0.1:8880/v1/audio/speech")).toBe(
      "http://127.0.0.1:8880/v1/audio/speech",
    );
    expect(
      resolveTtsSpeechUrl(
        "https://proxy.example.com/v1?api-version=2025-03-01",
      ),
    ).toBe("https://proxy.example.com/v1/audio/speech?api-version=2025-03-01");
    expect(
      resolveTtsSpeechUrl(
        "https://proxy.example.com/openai/deployments/tts/audio/speech?api-version=2025-03-01",
      ),
    ).toBe(
      "https://proxy.example.com/openai/deployments/tts/audio/speech?api-version=2025-03-01",
    );
    expect(validateTtsConfig({}, { locale: "en" })).toMatchObject({
      ok: false,
      code: "TTS_NOT_CONFIGURED",
    });
    expect(
      validateTtsConfig(
        {
          ttsEnabled: true,
          ttsBaseUrl: "http://127.0.0.1:8880/v1",
          ttsApiKey: "",
          ttsModel: "kokoro",
          ttsVoice: "af_bella",
        },
        { locale: "en" },
      ).ok,
    ).toBe(true);

    const calls: Array<{ url: string; headers: any; body: any }> = [];
    const l2 = new Map<string, string>();
    let mode: "ok" | "json200" | "401" = "ok";
    const tts = createTtsService({
      persistentCache: {
        available: true,
        capacity: 50,
        async getMany(keys: string[]) {
          const m = new Map<string, string>();
          for (const k of keys) if (l2.has(k)) m.set(k, l2.get(k)!);
          return m;
        },
        async setMany(entries: Array<{ key: string; value: string }>) {
          for (const e of entries) l2.set(e.key, e.value);
        },
        async count() {
          return l2.size;
        },
        async clear() {
          l2.clear();
        },
      },
      fetch: async (url: string, init: any) => {
        calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
        await Bun.sleep(10);
        if (mode === "401") {
          return new Response("Bad key sk-tts-secret for secretphrase", {
            status: 401,
          });
        }
        if (mode === "json200") {
          return new Response('{"error":"bad"}', {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(new Uint8Array([0x49, 0x44, 0x33, 0x03]), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        });
      },
    });
    const cfg = {
      ttsEnabled: true,
      ttsBaseUrl: "https://api.openai.com/v1",
      ttsApiKey: "sk-tts-secret",
      ttsModel: "gpt-4o-mini-tts",
      ttsVoice: "alloy",
    };

    const [a, b] = await Promise.all([
      tts.synthesize({ ttsConfig: cfg, text: "Hello", locale: "en" }),
      tts.synthesize({ ttsConfig: cfg, text: "Hello", locale: "en" }),
    ]);
    expect(calls.length).toBe(1);
    expect(calls[0].url).toBe("https://api.openai.com/v1/audio/speech");
    expect(calls[0].headers.Authorization).toBe("Bearer sk-tts-secret");
    expect(calls[0].body).toEqual({
      model: "gpt-4o-mini-tts",
      input: "Hello",
      voice: "alloy",
      response_format: "mp3",
    });
    expect(a.ok && b.ok).toBe(true);
    expect(a.cacheHit).toBe(false);
    expect(b.cacheHit).toBe(true);
    expect(l2.has(buildTtsCacheKey(cfg, "Hello"))).toBe(true);

    // Localhost without API key omits Authorization header.
    const localCfg = {
      ttsEnabled: true,
      ttsBaseUrl: "http://127.0.0.1:8880/v1",
      ttsApiKey: "",
      ttsModel: "kokoro",
      ttsVoice: "af_bella",
    };
    const localRes = await tts.synthesize({
      ttsConfig: localCfg,
      text: "Local test",
      locale: "en",
    });
    expect(localRes.ok).toBe(true);
    expect(calls[1].headers.Authorization).toBeUndefined();

    // HTTP 401 redacts both key and input text.
    mode = "401";
    const authErr = await tts.synthesize({
      ttsConfig: cfg,
      text: "secretphrase",
      locale: "en",
    });
    expect(authErr.ok).toBe(false);
    expect(authErr.code).toBe("AUTH_ERROR");
    expect(authErr.error).not.toContain("sk-tts-secret");
    expect(authErr.error).not.toContain("secretphrase");

    // HTTP 200 returning JSON is rejected as invalid audio.
    mode = "json200";
    const badAudio = await tts.synthesize({
      ttsConfig: cfg,
      text: "Bad audio",
      locale: "en",
    });
    expect(badAudio.ok).toBe(false);
    expect(badAudio.code).toBe("UPSTREAM_ERROR");

    // Empty and oversized (>MAX_TTS_TEXT_CHARS) inputs return localized errors.
    const emptyErr = await tts.synthesize({
      ttsConfig: cfg,
      text: "   ",
      locale: "zh-CN",
    });
    expect(emptyErr).toMatchObject({
      ok: false,
      code: "BAD_REQUEST",
      error: "未检测到可朗读的选中文本",
    });
    const tooLongErr = await tts.synthesize({
      ttsConfig: cfg,
      text: "a".repeat(MAX_TTS_TEXT_CHARS + 1),
      locale: "en",
    });
    expect(tooLongErr).toMatchObject({
      ok: false,
      code: "BAD_REQUEST",
    });
    expect(tooLongErr.error).toContain(String(MAX_TTS_TEXT_CHARS));

    await tts.clearCache();
    expect(l2.size).toBe(0);
  });

  test("selection popover is draggable by its header, clamps to viewport, ignores body/right-click, and preserves position only within the same request", async () => {
    const mkEmitter = () => {
      const map = new Map<string, Set<(e: any) => void>>();
      return {
        map,
        addEventListener: (t: string, fn: (e: any) => void) => {
          if (!map.has(t)) map.set(t, new Set());
          map.get(t)!.add(fn);
        },
        removeEventListener: (t: string, fn: (e: any) => void) => {
          map.get(t)?.delete(fn);
        },
        dispatchEvent: (e: any) => {
          for (const fn of Array.from(map.get(e?.type) ?? [])) fn(e);
          return true;
        },
      };
    };
    const doc = createDomStub() as any;
    const docEm = mkEmitter();
    const winEm = mkEmitter();
    doc.addEventListener = docEm.addEventListener;
    doc.removeEventListener = docEm.removeEventListener;
    doc.dispatchEvent = docEm.dispatchEvent;
    doc.defaultView = {
      innerWidth: 1000,
      innerHeight: 700,
      addEventListener: winEm.addEventListener,
      removeEventListener: winEm.removeEventListener,
      dispatchEvent: winEm.dispatchEvent,
    };
    const origCreate = doc.createElement.bind(doc);
    let nextPopHeight = 140;
    doc.createElement = (tag: string) => {
      const el = origCreate(tag) as any;
      el.offsetWidth = 380;
      el.offsetHeight = nextPopHeight;
      el.getBoundingClientRect = () => {
        const l = el.style.getPropertyValue("left");
        const r = el.style.getPropertyValue("right");
        const t = el.style.getPropertyValue("top");
        const left = l
          ? parseFloat(l)
          : r
            ? 1000 - parseFloat(r) - el.offsetWidth
            : 0;
        const top = t ? parseFloat(t) : 0;
        return { left, top, width: el.offsetWidth, height: el.offsetHeight };
      };
      return el;
    };

    const pop = showSelectionPopover(
      doc,
      { status: "ready", text: "译文" },
      { locale: "zh-CN" },
    )!;
    const head = pop.querySelector(".pi-s-head")!;
    const body = pop.querySelector(".pi-s-body")!;
    expect(pop.style.getPropertyValue("top")).toBe("16px");
    expect(pop.style.getPropertyValue("right")).toBe("16px");

    // Pointerdown on body or non-primary button on header must not start dragging.
    body.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 1,
      clientX: 700,
      clientY: 60,
    });
    expect(pop.classList.contains("is-dragging")).toBe(false);
    expect(docEm.map.get("pointermove")?.size ?? 0).toBe(0);

    head.dispatchEvent({
      type: "pointerdown",
      button: 2,
      pointerId: 1,
      clientX: 700,
      clientY: 30,
    });
    expect(pop.classList.contains("is-dragging")).toBe(false);
    expect(docEm.map.get("pointermove")?.size ?? 0).toBe(0);

    // Drag from fallback top/right position -> removes right, updates left/top, clamps to viewport.
    head.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 1,
      clientX: 700,
      clientY: 30,
    });
    expect(pop.classList.contains("is-dragging")).toBe(true);
    expect(docEm.map.get("pointermove")?.size).toBe(1);
    expect(winEm.map.get("blur")?.size).toBe(1);

    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 1,
      clientX: 500,
      clientY: 130,
    });
    expect(pop.style.getPropertyValue("right")).toBe("");
    expect(pop.style.getPropertyValue("left")).toBe("404px");
    expect(pop.style.getPropertyValue("top")).toBe("116px");

    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 1,
      clientX: -500,
      clientY: -500,
    });
    expect(pop.style.getPropertyValue("left")).toBe("8px");
    expect(pop.style.getPropertyValue("top")).toBe("8px");

    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 1,
      clientX: 2000,
      clientY: 2000,
    });
    expect(pop.style.getPropertyValue("left")).toBe("612px");
    expect(pop.style.getPropertyValue("top")).toBe("552px");

    doc.dispatchEvent({ type: "pointerup", pointerId: 1 });
    expect(pop.classList.contains("is-dragging")).toBe(false);
    expect(docEm.map.get("pointermove")?.size ?? 0).toBe(0);
    expect(docEm.map.get("pointerup")?.size ?? 0).toBe(0);
    expect(docEm.map.get("pointercancel")?.size ?? 0).toBe(0);
    expect(winEm.map.get("blur")?.size ?? 0).toBe(0);

    // Clicking outside the popover must NOT close it.
    doc.dispatchEvent({ type: "mousedown", target: doc.body });
    expect(docEm.map.get("mousedown")?.size ?? 0).toBe(0);
    expect(doc.querySelector(".pi-trans-selection-popover")).not.toBeNull();

    // Pressing Escape mid-drag closes popover and cleans up drag listeners.
    head.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 2,
      clientX: 700,
      clientY: 570,
    });
    expect(docEm.map.get("pointermove")?.size).toBe(1);
    doc.dispatchEvent({ type: "keydown", key: "Escape" });
    expect(doc.querySelector(".pi-trans-selection-popover")).toBeNull();
    expect(docEm.map.get("pointermove")?.size ?? 0).toBe(0);
    expect(winEm.map.get("blur")?.size ?? 0).toBe(0);

    // Inside content-app: dragging during loading keeps position on ready (re-clamped if taller);
    // the next selection request resets to fresh placement.
    const resolvers: Array<(v: any) => void> = [];
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese", selectionMode: "fast" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return await new Promise((resolve) => {
              resolvers.push(resolve);
            });
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;

    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "drag me",
    });
    const loadPop = doc.querySelector(".pi-trans-selection-popover")!;
    const loadHead = loadPop.querySelector(".pi-s-head")!;
    loadHead.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 3,
      clientX: 700,
      clientY: 30,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 3,
      clientX: 500,
      clientY: 630,
    });
    doc.dispatchEvent({ type: "pointerup", pointerId: 3 });
    expect(loadPop.style.getPropertyValue("left")).toBe("404px");
    expect(loadPop.style.getPropertyValue("top")).toBe("552px");

    // Ready popover is taller -> reuses node in place, keeps left, and clamps top inside viewport.
    loadPop.offsetHeight = 260;
    resolvers[0]({ ok: true, translations: ["拖拽后的译文"] });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-trans-selection-popover .pi-s-body")
          ?.textContent.includes("拖拽后的译文") ?? false,
      1000,
      "dragged ready popover",
    );
    const readyPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(readyPop).toBe(loadPop);
    expect(readyPop.style.getPropertyValue("right")).toBe("");
    expect(readyPop.style.getPropertyValue("left")).toBe("404px");
    expect(readyPop.style.getPropertyValue("top")).toBe("432px");

    // New selection request opens fresh at default fallback position.
    nextPopHeight = 140;
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "fresh request",
    });
    const freshPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(freshPop.style.getPropertyValue("left")).toBe("");
    expect(freshPop.style.getPropertyValue("top")).toBe("16px");
    expect(freshPop.style.getPropertyValue("right")).toBe("16px");

    // Clicking Close removes popover, detaches popover keydown listener (keeping content-app's 1 shortcut listener), and cancels late loading response.
    freshPop.querySelector(".pi-s-close")!.click();
    expect(doc.querySelector(".pi-trans-selection-popover")).toBeNull();
    expect(docEm.map.get("keydown")?.size ?? 0).toBe(1);
    resolvers[1]({ ok: true, translations: ["不应重新弹出"] });
    await Bun.sleep(20);
    expect(doc.querySelector(".pi-trans-selection-popover")).toBeNull();
    ctrl.destroy();
    expect(docEm.map.get("keydown")?.size ?? 0).toBe(0);
  });

  test("shortcut helpers normalize/match reliably and content-app triggers translate/speak on keydown", async () => {
    expect(normalizeShortcut(undefined, "Alt+KeyT")).toBe("Alt+KeyT");
    expect(normalizeShortcut("", "Alt+KeyT")).toBe("");
    expect(normalizeShortcut("shift+alt+KeyT", "fallback")).toBe(
      "Alt+Shift+KeyT",
    );
    expect(normalizeShortcut("KeyT", "fallback")).toBe("fallback");
    expect(normalizeShortcut("F8", "fallback")).toBe("F8");

    // macOS Option produces special e.key ("†") while e.code stays "KeyT".
    expect(eventToShortcut({ code: "KeyT", key: "†", altKey: true })).toBe(
      "Alt+KeyT",
    );
    expect(
      matchesShortcut({ code: "KeyT", key: "†", altKey: true }, "Alt+KeyT"),
    ).toBe(true);
    expect(
      matchesShortcut(
        { code: "KeyT", key: "†", altKey: true, repeat: true },
        "Alt+KeyT",
      ),
    ).toBe(false);
    expect(eventToShortcut({ code: "KeyK", key: "k" })).toBe("");
    expect(eventToShortcut({ code: "F7", key: "F7" })).toBe("F7");

    // Platform-aware reserved browser/OS shortcut conflict checks.
    for (const combo of [
      "Meta+KeyC",
      "Meta+KeyT",
      "Meta+Shift+KeyW",
      "Meta+Digit1",
      "Meta+BracketLeft",
      "F5",
      "F11",
      "F12",
    ]) {
      expect(isReservedBrowserShortcut(combo, { isMac: true })).toBe(true);
    }
    for (const combo of [
      "Alt+KeyP",
      "Alt+KeyT",
      "Alt+KeyS",
      "Ctrl+Shift+KeyK",
      "F9",
    ]) {
      expect(isReservedBrowserShortcut(combo, { isMac: true })).toBe(false);
    }
    for (const combo of [
      "Ctrl+KeyC",
      "Ctrl+KeyT",
      "Ctrl+Shift+KeyI",
      "Alt+F4",
      "Alt+ArrowLeft",
      "F5",
    ]) {
      expect(isReservedBrowserShortcut(combo, { isMac: false })).toBe(true);
    }
    for (const combo of [
      "Alt+KeyP",
      "Alt+KeyT",
      "Alt+KeyS",
      "Ctrl+Shift+KeyL",
    ]) {
      expect(isReservedBrowserShortcut(combo, { isMac: false })).toBe(false);
    }
    expect(
      validateShortcutsConfig(
        {
          shortcutTogglePage: "Alt+KeyP",
          shortcutTranslateSelection: "Meta+KeyC",
          shortcutSpeakSelection: "Alt+KeyS",
        },
        { isMac: true },
      ),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG", reason: "reserved" });
    expect(
      validateShortcutsConfig(
        {
          shortcutTogglePage: "Meta+KeyT",
          shortcutTranslateSelection: "Alt+KeyT",
          shortcutSpeakSelection: "Alt+KeyS",
        },
        { isMac: true },
      ),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG", reason: "reserved" });
    expect(
      validateShortcutsConfig(
        {
          shortcutTogglePage: "KeyP",
          shortcutTranslateSelection: "Alt+KeyT",
          shortcutSpeakSelection: "Alt+KeyS",
        },
        { isMac: true },
      ),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG", reason: "invalid" });
    expect(
      validateShortcutsConfig(
        {
          shortcutTogglePage: "Alt+KeyT",
          shortcutTranslateSelection: "Alt+KeyT",
          shortcutSpeakSelection: "Alt+KeyS",
        },
        { isMac: false },
      ),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG", reason: "conflict" });
    expect(
      validateShortcutsConfig(
        {
          shortcutTogglePage: "Alt+KeyS",
          shortcutTranslateSelection: "Alt+KeyT",
          shortcutSpeakSelection: "Alt+KeyS",
        },
        { isMac: false },
      ),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG", reason: "conflict" });
    expect(
      validateShortcutsConfig(
        {
          shortcutTogglePage: "",
          shortcutTranslateSelection: "Alt+KeyT",
          shortcutSpeakSelection: "",
        },
        { isMac: false },
      ),
    ).toEqual({
      ok: true,
      shortcuts: {
        shortcutTogglePage: "",
        shortcutTranslateSelection: "Alt+KeyT",
        shortcutSpeakSelection: "",
      },
    });
    expect(
      validateShortcutsConfig(
        {
          shortcutTranslateSelection: "Ctrl+KeyC",
          shortcutSpeakSelection: "Alt+KeyS",
        },
        { isMac: false },
      ),
    ).toMatchObject({ ok: false, code: "INVALID_CONFIG", reason: "reserved" });

    const doc = createDomStub() as any;
    const pagePara = makeTextElement(
      doc,
      "This English paragraph should be translated by the page toggle shortcut.",
    );
    const listeners = new Map<string, Set<(e: any) => void>>();
    doc.addEventListener = (t: string, fn: (e: any) => void) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)!.add(fn);
    };
    doc.removeEventListener = (t: string, fn: (e: any) => void) => {
      listeners.get(t)?.delete(fn);
    };
    doc.dispatchEvent = (e: any) => {
      for (const fn of Array.from(listeners.get(e?.type) ?? [])) fn(e);
      return true;
    };

    let selected = "";
    const sent: any[] = [];
    const fakeAudio = encodeBytesToBase64(new Uint8Array([1, 2, 3, 4]));
    doc.defaultView = {
      getSelection: () => ({ toString: () => selected, rangeCount: 0 }),
      AudioContext: class {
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
            start() {},
            stop() {},
          };
        }
      },
    };
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          sent.push(msg);
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return { ok: true, translations: ["你好"] };
          }
          if (msg.type === MESSAGE_TYPES.SPEAK_TEXT) {
            return { ok: true, audioBase64: fakeAudio };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    sent.length = 0;

    // Empty selection does nothing for selection shortcuts and must not preventDefault.
    let prevented = false;
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyT",
      key: "†",
      altKey: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(sent.length).toBe(0);

    // Editable targets and repeat events are ignored for page toggle shortcut too.
    const inp = doc.createElement("input");
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyP",
      key: "π",
      altKey: true,
      target: inp,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(ctrl.isEnabled()).toBe(false);

    doc.dispatchEvent({
      type: "keydown",
      code: "KeyP",
      key: "π",
      altKey: true,
      repeat: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(ctrl.isEnabled()).toBe(false);

    // Default Alt+KeyP toggles full-page translation ON even with EMPTY selection.
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyP",
      key: "π",
      altKey: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
    expect(ctrl.isEnabled()).toBe(true);
    await waitFor(
      () =>
        pagePara.getAttribute("data-pi-trans-state") === "done" &&
        sent.some((m) => m.type === MESSAGE_TYPES.TRANSLATE_BATCH),
    );

    // Second Alt+KeyP toggles OFF and hides translations cleanly.
    prevented = false;
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyP",
      key: "π",
      altKey: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
    expect(ctrl.isEnabled()).toBe(false);
    expect(doc.documentElement.classList.contains("pi-trans-hidden")).toBe(
      true,
    );

    // Live rebinding of shortcutTogglePage via storage works, and "" disables it.
    await mock.adapter.storage.set({ shortcutTogglePage: "Ctrl+Shift+KeyM" });
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyP",
      key: "π",
      altKey: true,
    });
    expect(ctrl.isEnabled()).toBe(false);
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyM",
      key: "M",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(ctrl.isEnabled()).toBe(true);
    await mock.adapter.storage.set({ shortcutTogglePage: "" });
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyM",
      key: "M",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(ctrl.isEnabled()).toBe(true);
    ctrl.toggle();
    expect(ctrl.isEnabled()).toBe(false);
    sent.length = 0;

    // Editable targets are ignored even with selected text.
    selected = "hello";
    prevented = false;
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyT",
      key: "†",
      altKey: true,
      target: inp,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(sent.length).toBe(0);

    // Repeat events are ignored.
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyT",
      key: "†",
      altKey: true,
      repeat: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(false);
    expect(sent.length).toBe(0);

    // Default Alt+KeyT triggers TRANSLATE_SELECTION.
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyT",
      key: "†",
      altKey: true,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
    await waitFor(
      () =>
        sent.some((m) => m.type === MESSAGE_TYPES.TRANSLATE_BATCH) &&
        doc.querySelector(".pi-trans-selection-popover .pi-s-body")
          ?.textContent === "你好",
    );

    // Rebinding shortcutSpeakSelection via storage takes effect live; "" disables translate shortcut.
    await mock.adapter.storage.set({
      shortcutTranslateSelection: "",
      shortcutSpeakSelection: "Ctrl+Shift+KeyL",
    });
    sent.length = 0;
    doc.dispatchEvent({
      type: "keydown",
      code: "KeyT",
      key: "†",
      altKey: true,
    });
    await Bun.sleep(20);
    expect(sent.length).toBe(0);

    doc.dispatchEvent({
      type: "keydown",
      code: "KeyL",
      key: "L",
      ctrlKey: true,
      shiftKey: true,
    });
    await waitFor(() => sent.some((m) => m.type === MESSAGE_TYPES.SPEAK_TEXT));
    expect(sent.at(-1).text).toBe("hello");

    // Teardown detaches keydown listener.
    ctrl.destroy();
    expect(listeners.get("keydown")?.size ?? 0).toBe(0);
  });

  test("regression: renderTranslation unclosed tag fallback, unsafe attr stripping, SVG ID remapping, and detached stashed-host safety", () => {
    const doc = createDomStub() as any;
    doc.createTextNode = (value: string) => ({
      nodeType: 3,
      nodeValue: value,
      textContent: value,
    });
    const origCreate = doc.createElement.bind(doc);
    doc.createElement = (tag: string) => {
      const el = origCreate(tag) as any;
      Object.defineProperty(el, "childNodes", {
        get() {
          return el.children;
        },
        configurable: true,
      });
      return el;
    };

    const makeNamedAttrNode = (
      tag: string,
      attrs: Record<string, string>,
      children: any[] = [],
      text = "",
    ) => {
      const el = doc.createElement(tag) as any;
      el.nodeType = 1;
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      const attrArr = () =>
        Array.from(el.attributes.entries()).map(([name, value]: any) => ({
          name,
          value,
        }));
      const wrapClone = (deep: boolean): any => {
        const cloneAttrs: Record<string, string> = {};
        for (const [k, v] of el.attributes.entries()) cloneAttrs[k] = v;
        const clonedChildren = deep
          ? children.map((c: any) =>
              typeof c.cloneNode === "function" ? c.cloneNode(true) : { ...c },
            )
          : [];
        return makeNamedAttrNode(tag, cloneAttrs, clonedChildren, text);
      };
      const node: any = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        attributes: {
          [Symbol.iterator]() {
            return attrArr()[Symbol.iterator]();
          },
          get length() {
            return el.attributes.size;
          },
        },
        getAttribute: (k: string) => el.getAttribute(k),
        setAttribute: (k: string, v: string) => el.setAttribute(k, v),
        removeAttribute: (k: string) => el.removeAttribute(k),
        hasAttribute: (k: string) => el.hasAttribute(k),
        appendChild(c: any) {
          el.appendChild(c);
          return c;
        },
        cloneNode: wrapClone,
        get childNodes() {
          return children;
        },
        get textContent() {
          return (
            text ||
            children
              .map((c: any) => c.textContent ?? c.nodeValue ?? "")
              .join("")
          );
        },
        closest(sel: string) {
          let cur: any = node;
          while (cur) {
            if (sel === "svg" && cur.tagName === "SVG") return cur;
            cur = cur.parentNode;
          }
          return null;
        },
        querySelectorAll(sel: string) {
          const out: any[] = [];
          const walk = (arr: any[]) => {
            for (const c of arr) {
              if (c?.nodeType !== 1) continue;
              if (
                sel === "*" ||
                (sel === "[id]" && c.getAttribute?.("id")) ||
                (sel === "svg" && c.tagName === "SVG")
              ) {
                out.push(c);
              }
              if (Array.isArray(c.childNodes)) walk(c.childNodes);
            }
          };
          walk(children);
          return out;
        },
      };
      for (const c of children) {
        if (c && typeof c === "object") c.parentNode = node;
      }
      return node;
    };

    // Unclosed <i0> falls back to plain text without swallowing or crashing.
    const hostUnclosed = doc.createElement("p");
    hostUnclosed.textContent = "Original lead text";
    const strongNode = makeNamedAttrNode("strong", {
      onclick: "alert(1)",
      autofocus: "",
      name: "dup",
      form: "evil",
    });
    const spanUnclosed = renderTranslation(
      hostUnclosed,
      "Original lead text",
      "Lead <i0>unclosed text",
      {
        slots: [{ kind: "i", node: strongNode, emitted: true }],
      },
    );
    expect(spanUnclosed?.textContent).toBe("Lead unclosed text");

    // Closed <i0> strips on*/autofocus/name/form and <v1/> remaps SVG internal IDs & url(#...).
    const defsGrad = makeNamedAttrNode("linearGradient", { id: "g1" });
    const rectShape = makeNamedAttrNode("rect", { fill: "url(#g1)" });
    const useEl = makeNamedAttrNode("use", { href: "#g1" });
    const svgEl = makeNamedAttrNode("svg", { id: "icon-1" }, [
      defsGrad,
      rectShape,
      useEl,
    ]);
    const hostSafe = doc.createElement("p");
    hostSafe.textContent = "Click here";
    const spanSafe = renderTranslation(
      hostSafe,
      "Click here",
      "<i0>点击</i0><v1/>",
      {
        slots: [
          { kind: "i", node: strongNode, emitted: true },
          { kind: "v", node: svgEl, emitted: true },
        ],
      },
    );
    expect(spanSafe).not.toBeNull();
    const clonedStrong = spanSafe!.children[0] as any;
    expect(clonedStrong.getAttribute("onclick")).toBeNull();
    expect(clonedStrong.getAttribute("autofocus")).toBeNull();
    expect(clonedStrong.getAttribute("name")).toBeNull();
    expect(clonedStrong.getAttribute("form")).toBeNull();
    const clonedSvg = spanSafe!.children[1] as any;
    const remappedSvgId = clonedSvg.getAttribute("id");
    expect(remappedSvgId).not.toBe("icon-1");
    expect(remappedSvgId).toMatch(/^pi-svg-\d+-icon-1$/);
    const clonedGrad = clonedSvg.childNodes[0];
    const clonedRect = clonedSvg.childNodes[1];
    const clonedUse = clonedSvg.childNodes[2];
    const newGradId = clonedGrad.getAttribute("id");
    expect(newGradId).not.toBe("g1");
    expect(clonedRect.getAttribute("fill")).toBe(`url(#${newGradId})`);
    expect(clonedUse.getAttribute("href")).toBe(`#${newGradId}`);

    // Detached stashed-host safety: restoring or checking unrelated text nodes never throws.
    const hostDetached = doc.createElement("p");
    hostDetached.textContent = "Hello world";
    expect(isStashedTextMutation({ parentElement: hostDetached } as any)).toBe(
      false,
    );
    restoreHostDirectText(hostDetached);
  });

  test("regression: Shadow DOM editable composedPath blocks shortcuts, single Escape closes overlays LIFO, and loading->ready reuses popover node", async () => {
    const doc = createDomStub() as any;
    const docListeners = new Map<string, Set<(e: any) => void>>();
    doc.addEventListener = (t: string, fn: (e: any) => void) => {
      if (!docListeners.has(t)) docListeners.set(t, new Set());
      docListeners.get(t)!.add(fn);
    };
    doc.removeEventListener = (t: string, fn: (e: any) => void) => {
      docListeners.get(t)?.delete(fn);
    };
    doc.dispatchEvent = (e: any) => {
      for (const fn of Array.from(docListeners.get(e.type) ?? [])) fn(e);
    };
    doc.defaultView = {
      innerWidth: 1000,
      innerHeight: 700,
      getSelection: () => ({ toString: () => "selected term", rangeCount: 0 }),
    };

    const sent: any[] = [];
    let resolveBatch!: (v: any) => void;
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese", selectionMode: "fast" },
      {
        sendToBackground: async (msg: any) => {
          sent.push(msg);
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return await new Promise((resolve) => {
              resolveBatch = resolve;
            });
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    sent.length = 0;

    // Shadow DOM <input> or contenteditable="" / plaintext-only inside composedPath blocks shortcut.
    const shadowInput = doc.createElement("input");
    const shadowEditor = doc.createElement("div");
    shadowEditor.setAttribute("contenteditable", "");
    shadowEditor.isContentEditable = true;
    const shadowPlain = doc.createElement("div");
    shadowPlain.setAttribute("contenteditable", "plaintext-only");
    shadowPlain.isContentEditable = true;
    for (const target of [shadowInput, shadowEditor, shadowPlain]) {
      let prevented = false;
      doc.dispatchEvent({
        type: "keydown",
        code: "KeyT",
        key: "†",
        altKey: true,
        target: doc.body,
        composedPath: () => [target, doc.body],
        preventDefault: () => {
          prevented = true;
        },
      });
      expect(prevented).toBe(false);
    }
    expect(sent.length).toBe(0);

    // Loading -> ready reuses popover node in place.
    const pMsg = mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "hello",
    });
    const loadPop = doc.querySelector(".pi-trans-selection-popover")!;
    expect(loadPop).not.toBeNull();
    resolveBatch({ ok: true, translations: ["你好"] });
    await pMsg;
    await waitFor(
      () =>
        doc.querySelector(".pi-trans-selection-popover .pi-s-body")
          ?.textContent === "你好",
    );
    expect(doc.querySelector(".pi-trans-selection-popover")).toBe(loadPop);

    // Single Escape stack closes speech bar first, then popover on second Escape.
    showSpeechBar(doc, { status: "loading" }, { locale: "zh-CN" });
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)).not.toBeNull();
    expect(doc.querySelector(".pi-trans-selection-popover")).not.toBeNull();
    doc.dispatchEvent({ type: "keydown", key: "Escape" });
    expect(doc.querySelector(`.${SPEECH_BAR_CLASS}`)).toBeNull();
    expect(doc.querySelector(".pi-trans-selection-popover")).not.toBeNull();
    doc.dispatchEvent({ type: "keydown", key: "Escape" });
    expect(doc.querySelector(".pi-trans-selection-popover")).toBeNull();
    ctrl.destroy();
  });

  test("regression: batch-queue survives onRender throw and rapid reset/restart; targetLang switch clears stale translations; MutationObserver respects maxWait cap", async () => {
    // batch-queue: onRender throw must not kill the worker; disable/enable clears queued work cleanly.
    const qDoc = createDomStub();
    const el1 = makeTextElement(qDoc, "first paragraph", "p");
    const el2 = makeTextElement(qDoc, "second paragraph", "p");
    const el3 = makeTextElement(qDoc, "third paragraph", "p");
    const rendered: string[] = [];
    let threw = false;
    const queue = createBatchQueue({
      batchMaxItems: 1,
      batchDelayMs: 1,
      concurrency: 1,
      translateBatch: async (texts: string[]) => ({
        ok: true,
        translations: texts.map((t) => `T:${t}`),
      }),
      onRender: (_el: any, orig: string, text: string) => {
        if (!threw) {
          threw = true;
          throw new Error("render boom");
        }
        rendered.push(`${orig}=${text}`);
      },
    });
    queue.enable();
    queue.enqueueElement(el1, "first paragraph");
    queue.enqueueElement(el2, "second paragraph");
    await queue.flush();
    expect(rendered).toContain("second paragraph=T:second paragraph");
    queue.disable();
    queue.enable();
    queue.enqueueElement(el3, "third paragraph");
    await queue.flush();
    expect(rendered).toContain("third paragraph=T:third paragraph");
    queue.disable();

    // targetLang switch clears stale translations; pending mutation stale-render guard & detached skip.
    const doc = createDomStub() as any;
    const p1 = makeTextElement(doc, "Alpha paragraph to translate.", "p");
    p1.isConnected = true;
    (p1 as any).getBoundingClientRect = () => ({
      top: 10,
      bottom: 30,
      left: 0,
      width: 400,
      height: 20,
    });
    doc.body.appendChild(p1);

    // verifyLiveText skips rendering and clears pending when live text mutated in flight.
    const mutatedPending = makeTextElement(doc, "New mutated content.", "p");
    mutatedPending.isConnected = true;
    mutatedPending.setAttribute("data-pi-trans-state", "pending");
    doc.body.appendChild(mutatedPending);
    expect(
      renderTranslation(mutatedPending, "Original content.", "旧译文", {
        verifyLiveText: true,
      }),
    ).toBeNull();
    expect(mutatedPending.getAttribute("data-pi-trans-state")).toBeNull();

    // Detached element is skipped cleanly.
    const detached = makeTextElement(doc, "Detached paragraph.", "p");
    detached.isConnected = false;
    expect(
      renderTranslation(detached, "Detached paragraph.", "译文"),
    ).toBeNull();

    let mutCb: ((records: any[]) => void) | null = null;
    doc.defaultView.innerWidth = 1000;
    doc.defaultView.innerHeight = 800;
    doc.defaultView.MutationObserver = class {
      constructor(cb: (records: any[]) => void) {
        mutCb = cb;
      }
      observe() {}
      disconnect() {}
    };
    let currentTag = "ZH";
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `${currentTag}:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    await mock.listeners.message[0]({ type: MESSAGE_TYPES.TOGGLE_TRANSLATE });
    await waitFor(
      () =>
        p1
          .querySelector(`.${TRANS_NODE_CLASS}`)
          ?.textContent.startsWith("ZH:") ?? false,
      1000,
    );

    // Toggle OFF, switch targetLang -> stale translation nodes cleared deterministically.
    await mock.listeners.message[0]({ type: MESSAGE_TYPES.TOGGLE_TRANSLATE });
    currentTag = "JA";
    await mock.adapter.storage.set({ targetLang: "Japanese" });
    await waitFor(
      () => p1.querySelector(`.${TRANS_NODE_CLASS}`) === null,
      1000,
    );

    // Toggle back ON -> re-translates under new targetLang.
    await mock.listeners.message[0]({ type: MESSAGE_TYPES.TOGGLE_TRANSLATE });
    await waitFor(
      () =>
        p1
          .querySelector(`.${TRANS_NODE_CLASS}`)
          ?.textContent.startsWith("JA:") ?? false,
      1000,
    );

    // Continuous mutations still flush within MUTATION_MAX_WAIT_MS (1500ms).
    let batchCountAfterMut = 0;
    const origSend = mock.adapter.messaging.sendToBackground;
    mock.adapter.messaging.sendToBackground = async (msg: any) => {
      if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) batchCountAfterMut += 1;
      return origSend(msg);
    };
    const p2 = makeTextElement(
      doc,
      "Fresh dynamic sentence to translate.",
      "p",
    );
    p2.isConnected = true;
    (p2 as any).getBoundingClientRect = () => ({
      top: 40,
      bottom: 60,
      left: 0,
      width: 400,
      height: 20,
    });
    doc.body.appendChild(p2);
    const interval = setInterval(() => {
      mutCb?.([{ type: "childList", target: doc.body, addedNodes: [p2] }]);
    }, 100);
    try {
      await waitFor(() => batchCountAfterMut > 0, 2500, "maxWait flush");
    } finally {
      clearInterval(interval);
    }
    ctrl.destroy();
  });

  test("regression: switching targetLang while enabled cancels in-flight batch and disconnects stale port without stale writes or error banners", async () => {
    const doc = createDomStub() as any;
    const p1 = makeTextElement(
      doc,
      "In-flight paragraph across language switch.",
      "p",
    );
    p1.isConnected = true;

    const batchResolvers: Array<(value: any) => void> = [];
    const ports: Array<{
      disconnected: boolean;
      requests: string[];
      onMessage?: (msg: any) => void;
      onDisconnect?: () => void;
    }> = [];
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return await new Promise((resolve) => {
              batchResolvers.push(resolve);
            });
          }
          return { ok: true };
        },
      },
    );
    (mock.adapter.messaging as any).openPort = () => {
      const state = {
        disconnected: false,
        requests: [] as string[],
        onMessage: undefined as ((msg: any) => void) | undefined,
        onDisconnect: undefined as (() => void) | undefined,
      };
      ports.push(state);
      return {
        postMessage(msg: any) {
          state.requests.push(msg.requestId);
        },
        disconnect() {
          state.disconnected = true;
        },
        onMessage(cb: (msg: any) => void) {
          state.onMessage = cb;
          return () => {};
        },
        onDisconnect(cb: () => void) {
          state.onDisconnect = cb;
          return () => {};
        },
      };
    };

    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.toggle();
    await waitFor(
      () => ports.length === 1 && ports[0].requests.length === 1,
      1000,
      "first in-flight stream request",
    );

    // Switch targetLang while enabled and while the first stream request is still pending.
    await mock.adapter.storage.set({ targetLang: "Japanese" });
    await waitFor(
      () =>
        ports[0].disconnected &&
        ports.length === 2 &&
        ports[1].requests.length === 1,
      1000,
      "stale port disconnected and new port request sent",
    );

    // Late response from the old language port must be ignored without overwriting or showing an error.
    ports[0].onMessage?.({
      requestId: ports[0].requests[0],
      type: "ITEM",
      index: 0,
      text: "ZH:旧语言译文",
    });
    ports[0].onMessage?.({
      requestId: ports[0].requests[0],
      type: "DONE",
      meta: {},
    });
    ports[1].onMessage?.({
      requestId: ports[1].requests[0],
      type: "ITEM",
      index: 0,
      text: "JA:新しい言語訳",
    });
    ports[1].onMessage?.({
      requestId: ports[1].requests[0],
      type: "DONE",
      meta: {},
    });
    await waitFor(
      () =>
        p1.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent ===
        "JA:新しい言語訳",
      1000,
      "new targetLang translation rendered",
    );
    expect(doc.querySelector(`.${ERROR_BANNER_CLASS}`)).toBeNull();
    ctrl.destroy();

    // Non-streaming fallback path: late response after targetLang switch must not render stale text.
    const doc2 = createDomStub() as any;
    const p2 = makeTextElement(
      doc2,
      "Non-streaming paragraph across language switch.",
      "p",
    );
    p2.isConnected = true;
    const resolvers: Array<(value: any) => void> = [];
    const fallbackMock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return await new Promise((resolve) => {
              resolvers.push(resolve);
            });
          }
          return { ok: true };
        },
      },
    );
    const ctrl2 = initContentApp(fallbackMock.adapter, doc2);
    await ctrl2.ready;
    ctrl2.toggle();
    await waitFor(() => resolvers.length === 1, 1000, "first batch in flight");

    await fallbackMock.adapter.storage.set({ targetLang: "Japanese" });
    await waitFor(() => resolvers.length === 2, 1000, "second batch in flight");

    // Resolve stale first batch before second batch.
    resolvers[0]({
      ok: true,
      translations: ["ZH:Stale text"],
    });
    await Bun.sleep(20);
    expect(p2.querySelector(`.${TRANS_NODE_CLASS}`)).toBeNull();

    resolvers[1]({
      ok: true,
      translations: ["JA:Fresh text"],
    });
    await waitFor(
      () =>
        p2.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent ===
        "JA:Fresh text",
      1000,
      "fresh targetLang batch rendered",
    );
    expect(doc2.querySelector(`.${ERROR_BANNER_CLASS}`)).toBeNull();
    expect(batchResolvers).toHaveLength(0);
    ctrl2.destroy();
  });

  test("renderTranslationBatch reads all computed styles before performing any DOM writes", () => {
    const events: string[] = [];
    const doc = createDomStub({
      getComputedStyle: (el) => {
        events.push(`read:${el.textContent}`);
        return { fontSize: "16px", lineHeight: "20px" };
      },
    });
    const p1 = makeTextElement(doc, "First paragraph text.");
    const p2 = makeTextElement(doc, "Second paragraph text.");
    for (const el of [p1, p2]) {
      const origSet = el.setAttribute.bind(el);
      el.setAttribute = (name: string, value: string) => {
        events.push(`write:${name}`);
        origSet(name, value);
      };
    }

    const spans = renderTranslationBatch([
      { element: p1, originalText: p1.textContent, translatedText: "第一段。" },
      { element: p2, originalText: p2.textContent, translatedText: "第二段。" },
    ]);
    expect(spans).toHaveLength(2);
    expect(events.slice(0, 2)).toEqual([
      "read:First paragraph text.",
      "read:Second paragraph text.",
    ]);
    expect(events.slice(2).every((entry) => entry.startsWith("write:"))).toBe(
      true,
    );
  });
});
