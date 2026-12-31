import { describe, expect, test } from "bun:test";
import { initContentApp } from "../extension/core/content-app.js";
import { MESSAGE_TYPES } from "../extension/core/protocol-constants.js";
import {
  ERROR_BANNER_CLASS,
  TRANS_NODE_CLASS,
} from "../extension/core/renderer.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import {
  createMockAdapter,
  makeTextElement,
  waitFor,
} from "./fixtures/mock-adapter.ts";

function withLocation(doc: any, hostname: string, protocol = "https:") {
  doc.defaultView.location = {
    hostname,
    protocol,
    href: `${protocol}//${hostname}/`,
  };
  return doc;
}

describe("per-site auto-translate content behavior", () => {
  test("auto-starts page translation on an allowlisted domain (including subdomains)", async () => {
    const doc = withLocation(createDomStub(), "docs.docker.com");
    const p = makeTextElement(doc, "Docker documentation paragraph content.");
    const batches: string[][] = [];
    const mock = createMockAdapter(
      {
        targetLang: "Simplified Chinese",
        autoTranslateAllowlist: ["Docker.com"],
        autoTranslateBlocklist: [],
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            batches.push(msg.texts);
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `译:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    expect(ctrl.isEnabled()).toBe(true);
    await waitFor(
      () => p.querySelector(`.${TRANS_NODE_CLASS}`) !== null,
      1500,
      "auto translated paragraph",
    );
    expect(batches.length).toBeGreaterThanOrEqual(1);
    expect(p.querySelector(`.${TRANS_NODE_CLASS}`)!.textContent).toContain(
      "译:Docker documentation paragraph content.",
    );
    ctrl.destroy();
  });

  test("never-auto-translate blocklist wins; manual toggle still works", async () => {
    const doc = withLocation(createDomStub(), "docs.example.com");
    const p = makeTextElement(doc, "Blocked site paragraph content.");
    const batches: string[][] = [];
    const mock = createMockAdapter(
      {
        autoTranslateAllowlist: ["example.com"],
        autoTranslateBlocklist: ["docs.example.com"],
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            batches.push(msg.texts);
            return {
              ok: true,
              translations: msg.texts.map((t: string) => `译:${t}`),
            };
          }
          return { ok: true };
        },
      },
    );
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    await Bun.sleep(80);
    expect(ctrl.isEnabled()).toBe(false);
    expect(batches.length).toBe(0);

    ctrl.toggle();
    await waitFor(
      () => p.querySelector(`.${TRANS_NODE_CLASS}`) !== null,
      1500,
      "manual translate on blocked site",
    );
    ctrl.destroy();
  });

  test("auto-start on an allowlisted site with missing model shows fatal error banner", async () => {
    const doc = withLocation(createDomStub(), "example.com");
    makeTextElement(doc, "Auto translate with invalid config.");
    const mock = createMockAdapter(
      { autoTranslateAllowlist: ["example.com"] },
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
    await waitFor(
      () =>
        doc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null &&
        !ctrl.isEnabled(),
      1500,
      "fatal banner on auto-start",
    );
    expect(ctrl.isEnabled()).toBe(false);
    ctrl.destroy();
  });

  test("unmatched or missing-location pages do not auto-start", async () => {
    const noLoc = createDomStub();
    makeTextElement(noLoc, "No location stub paragraph content.");
    const mockA = createMockAdapter({
      autoTranslateAllowlist: ["example.com"],
    });
    const ctrlA = initContentApp(mockA.adapter, noLoc);
    await ctrlA.ready;
    expect(ctrlA.isEnabled()).toBe(false);
    ctrlA.destroy();

    const other = withLocation(createDomStub(), "other.org");
    makeTextElement(other, "Unrelated site paragraph content.");
    const mockB = createMockAdapter({
      autoTranslateAllowlist: ["example.com"],
    });
    const ctrlB = initContentApp(mockB.adapter, other);
    await ctrlB.ready;
    expect(ctrlB.isEnabled()).toBe(false);
    ctrlB.destroy();
  });
});
