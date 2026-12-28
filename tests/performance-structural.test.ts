import { describe, expect, test } from "bun:test";
import { createBatchQueue } from "../extension/core/batch-queue.js";
import { initContentApp } from "../extension/core/content-app.js";
import { MESSAGE_TYPES } from "../extension/core/protocol.js";
import { TRANS_NODE_CLASS } from "../extension/core/renderer.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import {
  createMockAdapter,
  makeTextElement,
  waitFor,
} from "./fixtures/mock-adapter.ts";

describe("v0.5.0 performance structural invariants", () => {
  test("streaming batch queue ignores duplicate lookupCache hook and uses one stream call", async () => {
    const doc = createDomStub();
    const p = makeTextElement(
      doc,
      "Single roundtrip streaming paragraph content.",
    );
    let lookupCalls = 0;
    let streamCalls = 0;
    const queue = createBatchQueue({
      batchDelayMs: 0,
      lookupCache: async () => {
        lookupCalls += 1;
        return { ok: true, hits: [null] };
      },
      translateBatchStream: async (texts: string[], { onItem }: any) => {
        streamCalls += 1;
        onItem?.({ index: 0, text: "单次往返译文" });
        return {
          ok: true,
          translations: texts.map(() => "单次往返译文"),
        };
      },
    });
    queue.enable();
    queue.enqueueElement(p, p.textContent);
    await queue.flush();
    expect(lookupCalls).toBe(0);
    expect(streamCalls).toBe(1);
    expect(p.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent).toBe(
      "单次往返译文",
    );
  });

  test("content-app omits CACHE_LOOKUP and starts first batch before the full long-page scan finishes", async () => {
    const doc = createDomStub();
    for (let i = 0; i < 250; i += 1) {
      makeTextElement(
        doc,
        `Long page paragraph item ${i} with enough words to translate.`,
      );
    }
    const batches: string[][] = [];
    const mock = createMockAdapter(
      {
        provider: "deepseek",
        model: "deepseek-chat",
        apiKey: "sk-test",
        targetLang: "Simplified Chinese",
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            batches.push([...msg.texts]);
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `ZH:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );
    const idleCallbacks: Array<(deadline?: any) => void> = [];
    const ctrl = initContentApp(mock.adapter, doc, {
      requestIdleCallback: (cb: (deadline?: any) => void) => {
        idleCallbacks.push(cb);
        return idleCallbacks.length;
      },
      cancelIdleCallback: () => {},
      scanSliceBudgetMs: 50,
    });
    await ctrl.ready;
    ctrl.toggle();

    await waitFor(
      () =>
        batches.length > 0 &&
        doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length > 0,
      1500,
      "first translation batch before full scan",
    );
    expect(
      mock.calls.backgroundMessages.some(
        (msg) => msg.type === MESSAGE_TYPES.CACHE_LOOKUP,
      ),
    ).toBe(false);
    expect(idleCallbacks.length).toBeGreaterThan(0);
    const renderedBeforeFullScan = doc.querySelectorAll(
      `.${TRANS_NODE_CLASS}`,
    ).length;
    expect(renderedBeforeFullScan).toBeGreaterThan(0);
    expect(renderedBeforeFullScan).toBeLessThan(250);
    expect(batches.flat().some((text) => text.includes("item 249"))).toBe(
      false,
    );

    let guard = 0;
    while (idleCallbacks.length > 0 && guard < 50) {
      const cb = idleCallbacks.shift();
      cb?.({ didTimeout: false, timeRemaining: () => 16 });
      await Bun.sleep(0);
      guard += 1;
    }
    await waitFor(
      () => doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length === 250,
      2500,
      "all long-page paragraphs translated after scan slices",
    );
    expect(
      mock.calls.backgroundMessages.some(
        (msg) => msg.type === MESSAGE_TYPES.CACHE_LOOKUP,
      ),
    ).toBe(false);
    ctrl.destroy();
  });

  test("observed candidates defer computed-style checks and run shouldTranslateElement once per candidate", async () => {
    const doc = createDomStub();
    const styleCalls: any[] = [];
    doc.defaultView.getComputedStyle = (el: any) => {
      styleCalls.push(el);
      return {
        display: "block",
        visibility: "visible",
        fontSize: "16px",
        lineHeight: "24px",
      };
    };
    const paragraphs = Array.from({ length: 3 }, (_, i) =>
      makeTextElement(
        doc,
        `Observed deferred style candidate paragraph ${i} content.`,
      ),
    );
    const observed: any[] = [];
    let ioCallback: ((entries: any[]) => void) | null = null;
    class MockIO {
      constructor(cb: (entries: any[]) => void) {
        ioCallback = cb;
      }
      observe(target: any) {
        observed.push(target);
      }
      disconnect() {}
    }
    const mock = createMockAdapter(
      {
        provider: "deepseek",
        model: "deepseek-chat",
        apiKey: "sk-test",
        targetLang: "Simplified Chinese",
      },
      {
        sendToBackground: async (msg: any) => {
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
      IntersectionObserver: MockIO,
    });
    await ctrl.ready;
    ctrl.toggle();
    await waitFor(
      () => observed.length === paragraphs.length,
      1000,
      "candidates observed without style reads",
    );
    expect(styleCalls.length).toBe(0);

    ioCallback!(
      observed.map((target) => ({
        target,
        isIntersecting: true,
        boundingClientRect: { top: 20, bottom: 80 },
      })),
    );
    // Exactly one shouldTranslateElement evaluation per observed candidate.
    expect(styleCalls.length).toBe(paragraphs.length);
    await waitFor(
      () => doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length === 3,
      1500,
      "observed candidates translated",
    );
    expect(observed.map((el) => el.textContent?.slice(0, 8))).toEqual([
      "Observed",
      "Observed",
      "Observed",
    ]);
    ctrl.destroy();
  });
});
