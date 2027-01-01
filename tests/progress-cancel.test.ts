import { describe, expect, test } from "bun:test";
import { initBackgroundApp } from "../extension/core/background-app.js";
import { createBatchQueue } from "../extension/core/batch-queue.js";
import { initContentApp } from "../extension/core/content-app.js";
import {
  MESSAGE_TYPES,
  PAGE_STATUS,
} from "../extension/core/protocol-constants.js";
import { TRANS_NODE_CLASS } from "../extension/core/renderer.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import {
  createMockAdapter,
  makeTextElement,
  waitFor,
} from "./fixtures/mock-adapter.ts";

describe("batch queue busy/idle signaling", () => {
  test("emits onBusy once per active period, onIdle when drained, and exposes isIdle", async () => {
    const doc = createDomStub();
    const el = makeTextElement(doc, "Queued paragraph content for busy state.");
    let release: (() => void) | null = null;
    let busyCount = 0;
    let idleCount = 0;
    const queue = createBatchQueue({
      batchDelayMs: 0,
      translateBatch: (texts: string[]) =>
        new Promise((resolve) => {
          release = () =>
            resolve({
              ok: true,
              translations: texts.map((_, i) => `T${i}`),
            });
        }),
      onBusy: () => {
        busyCount += 1;
      },
      onIdle: () => {
        idleCount += 1;
      },
    });
    expect(queue.isIdle()).toBe(true);
    queue.enable();
    expect(busyCount).toBe(0);
    expect(idleCount).toBe(0);

    queue.enqueueElement(el, el.textContent);
    expect(queue.isIdle()).toBe(false);
    expect(busyCount).toBe(1);

    await waitFor(() => release !== null, 500, "batch started");
    const flushed = queue.flush();
    release!();
    await flushed;
    expect(queue.isIdle()).toBe(true);
    expect(busyCount).toBe(1);
    expect(idleCount).toBe(1);
    queue.disable();
  });
});

describe("translation progress bar and cancellation", () => {
  test("shows bottom-right progress bar, stop keeps translated parts, clears badge, and toggle resumes remaining", async () => {
    const doc = createDomStub();
    const paragraphs = Array.from({ length: 8 }, (_, i) =>
      makeTextElement(doc, `Paragraph number ${i} long enough for batching.`),
    );
    const batchCalls: string[][] = [];
    const statuses: string[] = [];
    let releaseSecond: (() => void) | null = null;
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.REPORT_PAGE_STATUS) {
            statuses.push(msg.status);
            return { ok: true };
          }
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            batchCalls.push([...msg.texts]);
            if (batchCalls.length === 1) {
              return {
                ok: true,
                translations: msg.texts.map((t: string) => `译1:${t}`),
              };
            }
            if (batchCalls.length === 2) {
              return await new Promise((resolve) => {
                releaseSecond = () =>
                  resolve({
                    ok: true,
                    translations: msg.texts.map((t: string) => `译2:${t}`),
                  });
              });
            }
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `译3:${t}`),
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
        doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length === 5 &&
        batchCalls.length >= 2,
      2500,
      "first batch rendered and second pending",
    );
    const bar = doc.querySelector(".pi-trans-progress-bar");
    expect(bar).not.toBeNull();
    expect(bar!.textContent).toContain("正在翻译…");
    expect(bar!.textContent).toContain("停止");
    expect(bar!.textContent).not.toMatch(/\d+\s*\/\s*\d+/);

    // Click Stop while the second batch is still pending.
    (doc.querySelector(".pi-trans-progress-stop") as any).click();
    expect(doc.querySelector(".pi-trans-progress-bar")).toBeNull();
    expect(ctrl.isEnabled()).toBe(false);
    expect(statuses.at(-1)).toBe(PAGE_STATUS.IDLE);
    expect(statuses).not.toContain(PAGE_STATUS.DONE);
    const kept = doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length;
    expect(kept).toBe(5);
    expect(
      paragraphs.filter((p) => p.querySelector(`.${TRANS_NODE_CLASS}`)).length,
    ).toBe(5);

    // Late response for the cancelled batch is ignored and partial translations stay visible.
    releaseSecond?.();
    await Bun.sleep(30);
    expect(doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length).toBe(5);
    expect(doc.documentElement.className).not.toContain("pi-trans-hidden");

    // Toggling again resumes only the remaining paragraphs and reports done.
    ctrl.toggle();
    await waitFor(
      () => doc.querySelectorAll(`.${TRANS_NODE_CLASS}`).length === 8,
      2500,
      "remaining paragraphs resumed",
    );
    await waitFor(
      () => statuses.at(-1) === PAGE_STATUS.DONE,
      1000,
      "done status after resume",
    );
    expect(doc.querySelector(".pi-trans-progress-bar")).toBeNull();
    const resumedTexts = batchCalls.slice(2).flat();
    expect(resumedTexts.length).toBe(3);
    expect(resumedTexts.some((t) => t.includes("Paragraph number 0"))).toBe(
      false,
    );
    expect(statuses).toContain(PAGE_STATUS.BUSY);

    // Turning translation off hides translations and clears the badge status.
    ctrl.toggle();
    await waitFor(
      () => statuses.at(-1) === PAGE_STATUS.IDLE,
      500,
      "idle status after toggle off",
    );
    ctrl.destroy();
  });

  test("reports error status and hides progress bar on fatal translation failures", async () => {
    const doc = createDomStub();
    makeTextElement(doc, "Paragraph that fails with invalid model config.");
    const statuses: string[] = [];
    const mock = createMockAdapter(
      { targetLang: "Simplified Chinese" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.REPORT_PAGE_STATUS) {
            statuses.push(msg.status);
            return { ok: true };
          }
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: false,
              code: "MODEL_NOT_CONFIGURED",
              error: "configure a model",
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
      () => statuses.at(-1) === PAGE_STATUS.ERROR,
      1000,
      "error status reported",
    );
    expect(doc.querySelector(".pi-trans-progress-bar")).toBeNull();
    expect(ctrl.isEnabled()).toBe(false);
    ctrl.destroy();
  });

  test("emits zero background wake-ups on idle page init and inactive targetLang changes", async () => {
    const doc = createDomStub();
    doc.defaultView.location = { hostname: "docs.example.com" };
    const sent: string[] = [];
    const mock = createMockAdapter(
      {
        targetLang: "Simplified Chinese",
        autoTranslateAllowlist: [],
        autoTranslateBlocklist: ["example.com"],
      },
      {
        sendToBackground: async (msg: any) => {
          sent.push(String(msg?.type ?? ""));
          if (msg?.type === MESSAGE_TYPES.GET_CONTENT_COPY) {
            return { ok: true, messages: {}, styles: "" };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    expect(sent).toEqual([]);

    // Changing targetLang while inactive must not wake the background either.
    await mock.adapter.storage.set({ targetLang: "English" });
    await Bun.sleep(10);
    expect(sent).toEqual([]);

    // Activating translation lazily fetches copy exactly once.
    ctrl.toggle();
    await waitFor(
      () => sent.includes(MESSAGE_TYPES.GET_CONTENT_COPY),
      500,
      "lazy GET_CONTENT_COPY on first toggle",
    );
    expect(
      sent.filter((type) => type === MESSAGE_TYPES.GET_CONTENT_COPY).length,
    ).toBe(1);
    ctrl.destroy();
  });
});

describe("background badge status handler", () => {
  test("maps REPORT_PAGE_STATUS to per-tab action badges and ignores messages without a tab", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
    });
    const bg = initBackgroundApp(mock.adapter, {
      translator: {
        async translateItems() {
          return { ok: true, items: [] };
        },
      },
      persistentCache: null,
    });
    const handler = mock.listeners.message[0];
    const sender = { tab: { id: 7 } };

    await handler(
      { type: MESSAGE_TYPES.REPORT_PAGE_STATUS, status: PAGE_STATUS.BUSY },
      sender,
    );
    expect(mock.calls.badgeCalls.at(-1)).toEqual({
      tabId: 7,
      text: "…",
      color: "#2563eb",
    });

    await handler(
      { type: MESSAGE_TYPES.REPORT_PAGE_STATUS, status: PAGE_STATUS.DONE },
      sender,
    );
    expect(mock.calls.badgeCalls.at(-1)).toEqual({
      tabId: 7,
      text: "✓",
      color: "#16a34a",
    });

    await handler(
      { type: MESSAGE_TYPES.REPORT_PAGE_STATUS, status: PAGE_STATUS.ERROR },
      { tab: { id: 9 } },
    );
    expect(mock.calls.badgeCalls.at(-1)).toEqual({
      tabId: 9,
      text: "!",
      color: "#dc2626",
    });

    await handler(
      { type: MESSAGE_TYPES.REPORT_PAGE_STATUS, status: PAGE_STATUS.IDLE },
      sender,
    );
    expect(mock.calls.badgeCalls.at(-1)).toEqual({ tabId: 7, text: "" });

    // Unknown status is normalized to idle (clear), and no sender tab means no badge call.
    await handler(
      { type: MESSAGE_TYPES.REPORT_PAGE_STATUS, status: "bogus" },
      sender,
    );
    expect(mock.calls.badgeCalls.at(-1)).toEqual({ tabId: 7, text: "" });
    const before = mock.calls.badgeCalls.length;
    await handler(
      { type: MESSAGE_TYPES.REPORT_PAGE_STATUS, status: PAGE_STATUS.BUSY },
      {},
    );
    expect(mock.calls.badgeCalls.length).toBe(before);
    bg.destroy();
  });
});
