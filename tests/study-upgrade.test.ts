import { describe, expect, test } from "bun:test";
import { initBackgroundApp } from "../extension/core/background-app.js";
import { initContentApp } from "../extension/core/content-app.js";
import { createPiAiTranslator } from "../extension/core/pi-ai-client.js";
import {
  buildStudyFollowUpSystemPrompt,
  buildStudySystemPrompt,
  formatStudyFollowUpUserMessage,
  MESSAGE_TYPES,
  normalizeContentPrefs,
  normalizeStudyFollowUpHistory,
  PORT_NAMES,
  parseStudyFollowUpAnswer,
  parseStudyResult,
  SELECTION_MODES,
  STREAM_EVENT_TYPES,
} from "../extension/core/protocol.js";
import {
  SELECTION_POPOVER_CLASS,
  showSelectionPopover,
} from "../extension/core/selection-popover.js";
import {
  buildStudyCacheKey,
  createTranslatorService,
  formatStudyPayload,
} from "../extension/core/translator-service.js";
import { createDomStub } from "./fixtures/dom-stub.ts";
import { createMockAdapter, waitFor } from "./fixtures/mock-adapter.ts";
import { createFakeAudioContext } from "./fixtures/test-helpers.ts";

const aiConfig = {
  provider: "deepseek",
  model: "deepseek-flash",
  apiKey: "sk-study-upgrade",
  baseUrl: "",
};

describe("Study Mode upgrade", () => {
  test("balanced study card prompt and parser retain richer structured fields", () => {
    const wordPrompt = buildStudySystemPrompt(
      "Simplified Chinese",
      "word",
      true,
    );
    expect(wordPrompt).toContain('"senses"');
    expect(wordPrompt).toContain('"examples"');
    expect(wordPrompt).toContain("never return only");
    expect(wordPrompt).toContain("common meaning vs. contextual meaning");
    expect(wordPrompt).toContain('"lemma"');

    const sentencePrompt = buildStudySystemPrompt(
      "Simplified Chinese",
      "sentence",
      true,
    );
    expect(sentencePrompt).toContain("disambiguate pronouns");
    expect(sentencePrompt).toContain('"structure"');
    expect(sentencePrompt).toContain('"expressions"');
    expect(sentencePrompt).toContain('"nuance"');
    expect(sentencePrompt).toContain("NEVER return only");

    const parsed = parseStudyResult(
      JSON.stringify({
        t: "有韧性的",
        p: "/rɪˈzɪliənt/",
        pos: "adj.",
        senses: ["有韧性的，能迅速恢复的", "有弹性的，可复原的"],
        parts: "re- (回) + salire (跳) + -ent",
        nuance: "多用于系统、人或材料。",
        collocations: [
          "resilient system",
          "resilient architecture",
          "resilient to failures",
        ],
        examples: [
          {
            s: "A resilient system recovers quickly.",
            t: "有韧性的系统能快速恢复。",
          },
          {
            s: "She stayed resilient after the setback.",
            t: "遭遇挫折后她依然坚韧。",
          },
          {
            s: "A third example should be ignored.",
            t: "第三个示例应被忽略。",
          },
        ],
        related: ["flexible (近义)", "brittle (反义)", "resilience (名词形式)"],
      }),
    );
    expect(parsed).toEqual({
      t: "有韧性的",
      p: "/rɪˈzɪliənt/",
      pos: "adj.",
      lemma: "",
      senses: ["有韧性的，能迅速恢复的", "有弹性的，可复原的"],
      structure: "",
      expressions: [],
      parts: "re- (回) + salire (跳) + -ent",
      nuance: "多用于系统、人或材料。",
      collocations: [
        "resilient system",
        "resilient architecture",
        "resilient to failures",
      ],
      examples: [
        {
          s: "A resilient system recovers quickly.",
          t: "有韧性的系统能快速恢复。",
        },
        {
          s: "She stayed resilient after the setback.",
          t: "遭遇挫折后她依然坚韧。",
        },
      ],
      related: ["flexible (近义)", "brittle (反义)", "resilience (名词形式)"],
    });

    // Legacy cached/model output with a single example still maps into examples.
    const legacy = parseStudyResult(
      JSON.stringify({
        t: "无处不在的",
        example: "Wi-Fi is ubiquitous now.",
        exampleT: "如今 Wi-Fi 无处不在。",
        parts: "ubique + -ous",
      }),
    );
    expect(legacy.examples).toEqual([
      { s: "Wi-Fi is ubiquitous now.", t: "如今 Wi-Fi 无处不在。" },
    ]);

    // Placeholders and incomplete examples are filtered safely.
    const cleaned = parseStudyResult(
      JSON.stringify({
        t: "苹果",
        senses: ["N/A", "苹果（果实）", "无"],
        examples: [
          { s: "I ate an apple.", t: "我吃了一个苹果。" },
          { s: "", t: "无效示例" },
          { s: "An apple a day.", t: "An apple a day." },
        ],
        related: ["无", "fruit"],
      }),
    );
    expect(cleaned.senses).toEqual(["苹果（果实）"]);
    expect(cleaned.examples).toEqual([
      { s: "I ate an apple.", t: "我吃了一个苹果。" },
      { s: "An apple a day.", t: "" },
    ]);
    expect(cleaned.related).toEqual(["fruit"]);

    const payload = formatStudyPayload(parsed, "zh-CN", "word", "resilient");
    expect(payload.sections.map((section: any) => section.label)).toEqual([
      "核心义",
      "构词",
      "用法",
      "搭配",
      "例句",
      "近反义词 / 相关词",
    ]);
    expect(
      payload.sections.find((section: any) => section.key === "example").text,
    ).toBe(
      "A resilient system recovers quickly.\n有韧性的系统能快速恢复。\n\nShe stayed resilient after the setback.\n遭遇挫折后她依然坚韧。",
    );
    const enPayload = formatStudyPayload(parsed, "en", "word", "resilient");
    expect(enPayload.sections.map((section: any) => section.label)).toEqual([
      "Senses",
      "Word Parts",
      "Usage",
      "Collocations",
      "Example",
      "Synonyms & Related",
    ]);

    // Study cache keys are versioned so previously sparse results are not reused.
    expect(
      buildStudyCacheKey(aiConfig, "Simplified Chinese", "resilient"),
    ).toStartWith("study:v2::");
  });

  test("content prefs include non-secret TTS availability and remembered popup size", () => {
    expect(
      normalizeContentPrefs({
        ttsEnabled: true,
        selectionPopupWidth: 612.4,
        selectionPopupHeight: 420.6,
        selectionChatWidth: 512.6,
      }),
    ).toMatchObject({
      ttsEnabled: true,
      selectionPopupWidth: 612,
      selectionPopupHeight: 421,
      selectionChatWidth: 513,
    });
    expect(
      normalizeContentPrefs({
        ttsEnabled: "yes",
        selectionPopupWidth: Number.NaN,
        selectionPopupHeight: -50,
        selectionChatWidth: 120,
      }),
    ).toMatchObject({
      ttsEnabled: true,
      selectionPopupWidth: 0,
      selectionPopupHeight: 0,
      selectionChatWidth: 300,
    });
    expect(
      normalizeContentPrefs({
        selectionChatWidth: Number.NaN,
      }),
    ).toMatchObject({ selectionChatWidth: 420 });
    expect(
      normalizeContentPrefs({
        selectionChatWidth: 5000,
      }),
    ).toMatchObject({ selectionChatWidth: 1200 });
  });

  test("study popover applies remembered size, resizes via corner drag, and reports the new size", () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1000;
    doc.defaultView.innerHeight = 700;
    const resized: Array<{ width: number; height: number }> = [];
    const pop = showSelectionPopover(
      doc,
      {
        status: "ready",
        text: "有韧性的",
        sourceText: "resilient",
        study: { pos: "adj.", sections: [] },
      },
      {
        locale: "zh-CN",
        pos: { left: 100, top: 100 },
        popupSize: { width: 480, height: 320 },
        onResizeEnd: (size: any) => resized.push(size),
      },
    )!;
    expect(pop.classList.contains("has-custom-height")).toBe(true);
    expect(pop.style.getPropertyValue("width")).toBe("480px");
    expect(pop.style.getPropertyValue("height")).toBe("320px");
    const handle = pop.querySelector(".pi-rz>.se") as any;
    expect(handle).not.toBeNull();
    expect(handle.hidden).toBe(false);

    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 7,
      clientX: 480,
      clientY: 320,
    });
    expect(pop.classList.contains("is-resizing")).toBe(true);
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 7,
      clientX: 600,
      clientY: 400,
    });
    expect(pop.style.getPropertyValue("width")).toBe("600px");
    expect(pop.style.getPropertyValue("height")).toBe("400px");
    doc.dispatchEvent({ type: "pointerup", pointerId: 7 });
    expect(pop.classList.contains("is-resizing")).toBe(false);
    expect(resized).toEqual([{ width: 600, height: 400 }]);

    // Dragging far past the viewport clamps within the visual viewport from the popover position.
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 8,
      clientX: 600,
      clientY: 400,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 8,
      clientX: 4000,
      clientY: 4000,
    });
    expect(pop.style.getPropertyValue("width")).toBe("892px");
    expect(pop.style.getPropertyValue("height")).toBe("592px");
    doc.dispatchEvent({ type: "pointerup", pointerId: 8 });
    expect(resized.at(-1)).toEqual({ width: 892, height: 592 });

    // Loading/error cards hide the resize handle and preserve default auto sizing.
    const loadingDoc = createDomStub() as any;
    const loadingPop = showSelectionPopover(
      loadingDoc,
      { status: "loading" },
      { locale: "zh-CN" },
    )!;
    expect(loadingPop.classList.contains("has-custom-height")).toBe(false);
    expect((loadingPop.querySelector(".pi-rz") as any).hidden).toBe(true);
  });

  test("study popover resizes from all edges and corners with anchored geometry", () => {
    const makePop = (
      pos: { left: number; top: number },
      size: { width: number; height: number },
    ) => {
      const doc = createDomStub() as any;
      doc.defaultView.innerWidth = 1000;
      doc.defaultView.innerHeight = 700;
      const resized: any[] = [];
      const pop = showSelectionPopover(
        doc,
        { status: "ready", text: "产出", sourceText: "yield", study: {} },
        {
          locale: "zh-CN",
          pos,
          popupSize: size,
          onResizeEnd: (s: any) => resized.push(s),
        },
      )!;
      pop.getBoundingClientRect = () => {
        const left = parseFloat(pop.style.getPropertyValue("left")) || 0;
        const top = parseFloat(pop.style.getPropertyValue("top")) || 0;
        const width =
          parseFloat(pop.style.getPropertyValue("width")) || size.width;
        const height =
          parseFloat(pop.style.getPropertyValue("height")) || size.height;
        return {
          left,
          top,
          width,
          height,
          right: left + width,
          bottom: top + height,
        };
      };
      return { doc, pop, pos, resized };
    };
    const drag = (
      doc: any,
      zone: any,
      id: number,
      x: number,
      y: number,
      dx: number,
      dy: number,
    ) => {
      zone.dispatchEvent({
        type: "pointerdown",
        button: 0,
        pointerId: id,
        clientX: x,
        clientY: y,
      });
      doc.dispatchEvent({
        type: "pointermove",
        pointerId: id,
        clientX: x + dx,
        clientY: y + dy,
      });
      doc.dispatchEvent({ type: "pointerup", pointerId: id });
    };

    const probe = makePop({ left: 100, top: 100 }, { width: 480, height: 320 });
    const dirs = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];
    expect(probe.pop.querySelector(".pi-s-resize")).toBeNull();
    for (const d of dirs) {
      expect(probe.pop.querySelector(`.pi-rz>.${d}`)).not.toBeNull();
    }

    const west = makePop({ left: 100, top: 100 }, { width: 480, height: 320 });
    drag(west.doc, west.pop.querySelector(".pi-rz>.w"), 50, 100, 200, -50, 0);
    expect(west.pop.style.getPropertyValue("width")).toBe("530px");
    expect(west.pop.style.getPropertyValue("height")).toBe("320px");
    expect(west.pop.style.getPropertyValue("left")).toBe("50px");
    expect(west.pos.left).toBe(50);
    expect(west.resized).toEqual([{ width: 530, height: 320 }]);

    const north = makePop({ left: 100, top: 100 }, { width: 480, height: 320 });
    drag(north.doc, north.pop.querySelector(".pi-rz>.n"), 51, 300, 100, 0, -40);
    expect(north.pop.style.getPropertyValue("height")).toBe("360px");
    expect(north.pop.style.getPropertyValue("top")).toBe("60px");
    expect(north.pos.top).toBe(60);
    expect(north.resized).toEqual([{ width: 480, height: 360 }]);

    const south = makePop({ left: 100, top: 100 }, { width: 480, height: 320 });
    drag(south.doc, south.pop.querySelector(".pi-rz>.s"), 52, 300, 420, 0, 30);
    expect(south.pop.style.getPropertyValue("height")).toBe("350px");
    expect(south.pop.style.getPropertyValue("top")).toBe("100px");
    expect(south.resized).toEqual([{ width: 480, height: 350 }]);

    const east = makePop({ left: 100, top: 100 }, { width: 480, height: 320 });
    drag(east.doc, east.pop.querySelector(".pi-rz>.e"), 53, 580, 200, 30, 0);
    expect(east.pop.style.getPropertyValue("width")).toBe("510px");
    expect(east.pop.style.getPropertyValue("left")).toBe("100px");
    expect(east.resized).toEqual([{ width: 510, height: 320 }]);

    const northEast = makePop(
      { left: 100, top: 100 },
      { width: 480, height: 320 },
    );
    drag(
      northEast.doc,
      northEast.pop.querySelector(".pi-rz>.ne"),
      54,
      580,
      100,
      30,
      -20,
    );
    expect(northEast.pop.style.getPropertyValue("width")).toBe("510px");
    expect(northEast.pop.style.getPropertyValue("height")).toBe("340px");
    expect(northEast.pop.style.getPropertyValue("top")).toBe("80px");
    expect(northEast.resized).toEqual([{ width: 510, height: 340 }]);

    const clamped = makePop({ left: 20, top: 20 }, { width: 480, height: 320 });
    drag(
      clamped.doc,
      clamped.pop.querySelector(".pi-rz>.w"),
      55,
      500,
      200,
      -100,
      0,
    );
    expect(clamped.pop.style.getPropertyValue("left")).toBe("8px");
    expect(clamped.pop.style.getPropertyValue("width")).toBe("492px");
    drag(
      clamped.doc,
      clamped.pop.querySelector(".pi-rz>.n"),
      56,
      200,
      20,
      0,
      -100,
    );
    expect(clamped.pop.style.getPropertyValue("top")).toBe("8px");
    expect(clamped.pop.style.getPropertyValue("height")).toBe("332px");
  });

  test("study popover split layout resizes card from left edge and chat from right edge", () => {
    const makeChatPop = () => {
      const doc = createDomStub() as any;
      doc.defaultView.innerWidth = 1400;
      doc.defaultView.innerHeight = 800;
      const resized: any[] = [];
      const pop = showSelectionPopover(
        doc,
        { status: "ready", text: "产出", sourceText: "yield", study: {} },
        {
          locale: "zh-CN",
          pos: { left: 200, top: 100 },
          popupSize: { width: 480, height: 480 },
          onResizeEnd: (s: any) => resized.push(s),
          onFollowUp: async () => ({ ok: true, answer: "好" }),
        },
      )!;
      (pop.querySelector(".pi-s-followup-toggle") as any).click();
      pop.getBoundingClientRect = () => {
        const left = parseFloat(pop.style.getPropertyValue("left")) || 0;
        const top = parseFloat(pop.style.getPropertyValue("top")) || 0;
        const width = parseFloat(pop.style.getPropertyValue("width")) || 912;
        const height = parseFloat(pop.style.getPropertyValue("height")) || 360;
        return {
          left,
          top,
          width,
          height,
          right: left + width,
          bottom: top + height,
        };
      };
      return { doc, pop, resized };
    };
    const drag = (
      doc: any,
      zone: any,
      id: number,
      x: number,
      y: number,
      dx: number,
      dy: number,
    ) => {
      zone.dispatchEvent({
        type: "pointerdown",
        button: 0,
        pointerId: id,
        clientX: x,
        clientY: y,
      });
      doc.dispatchEvent({
        type: "pointermove",
        pointerId: id,
        clientX: x + dx,
        clientY: y + dy,
      });
      doc.dispatchEvent({ type: "pointerup", pointerId: id });
    };

    const split = makeChatPop();
    expect(split.pop.style.getPropertyValue("width")).toBe("912px");
    drag(split.doc, split.pop.querySelector(".pi-rz>.w"), 57, 200, 200, -40, 0);
    expect(split.pop.style.getPropertyValue("left")).toBe("160px");
    expect(split.pop.style.getPropertyValue("width")).toBe("952px");
    expect(split.pop.style.getPropertyValue("height")).toBe("480px");
    expect(split.resized).toEqual([
      { width: 520, height: 480, chatWidth: 420 },
    ]);
    drag(split.doc, split.pop.querySelector(".pi-rz>.e"), 58, 1152, 200, 30, 0);
    expect(split.pop.style.getPropertyValue("width")).toBe("982px");
    expect(split.pop.style.getPropertyValue("left")).toBe("160px");
    expect(split.resized.at(-1)).toEqual({
      width: 520,
      height: 480,
      chatWidth: 450,
    });
    drag(
      split.doc,
      split.pop.querySelector(".pi-rz>.nw"),
      59,
      160,
      100,
      -20,
      -30,
    );
    expect(split.pop.style.getPropertyValue("left")).toBe("140px");
    expect(split.pop.style.getPropertyValue("top")).toBe("70px");
    expect(split.pop.style.getPropertyValue("width")).toBe("1002px");
    expect(split.pop.style.getPropertyValue("height")).toBe("510px");
    expect(split.resized.at(-1)).toEqual({
      width: 540,
      height: 510,
      chatWidth: 450,
    });

    const chatOnly = makeChatPop();
    drag(
      chatOnly.doc,
      chatOnly.pop.querySelector(".pi-rz>.ne"),
      60,
      1112,
      100,
      20,
      -30,
    );
    expect(chatOnly.pop.style.getPropertyValue("width")).toBe("932px");
    expect(chatOnly.pop.style.getPropertyValue("left")).toBe("200px");
    expect(chatOnly.pop.style.getPropertyValue("top")).toBe("70px");
    expect(chatOnly.pop.style.getPropertyValue("height")).toBe("510px");
    expect(chatOnly.resized).toEqual([
      { width: 480, height: 510, chatWidth: 440 },
    ]);
  });

  test("study popover docks an on-demand side chat pane without quick prompt buttons", async () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1400;
    doc.defaultView.innerHeight = 800;
    const asked: any[] = [];
    const resized: any[] = [];
    const pop = showSelectionPopover(
      doc,
      {
        status: "ready",
        text: "产出",
        sourceText: "yield",
        study: {
          phonetic: "/jiːld/",
          pos: "v.",
          sections: [{ key: "nuance", label: "用法", text: "上下文含义" }],
        },
      },
      {
        locale: "zh-CN",
        pos: { left: 200, top: 100 },
        popupSize: { width: 480, height: 360 },
        onResizeEnd: (size: any) => resized.push(size),
        onFollowUp: async ({ question }: any) => {
          asked.push(question);
          return { ok: true, answer: `答复：${question}` };
        },
      },
    )!;
    const cardPane = pop.querySelector(".pi-s-card-pane") as any;
    const chatPane = pop.querySelector(".pi-s-chat-pane") as any;
    expect(cardPane).not.toBeNull();
    expect(chatPane).not.toBeNull();
    expect(pop.classList.contains("has-chat")).toBe(false);
    expect(chatPane.hidden).toBe(true);
    expect(pop.style.getPropertyValue("width")).toBe("480px");

    // Quick prompt buttons are gone; only the chat input remains in the side pane.
    expect(pop.querySelector(".pi-s-followup-quick-btn")).toBeNull();
    expect(cardPane.querySelector(".pi-s-followup-quick-btn")).toBeNull();
    expect(chatPane.querySelector(".pi-s-followup-quick-btn")).toBeNull();
    expect(chatPane.querySelector(".pi-s-followup-input")).not.toBeNull();
    const toggle = cardPane.querySelector(".pi-s-followup-toggle") as any;
    expect(toggle?.textContent).toBe("继续追问");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    const handle = pop.querySelector(".pi-rz>.se") as any;

    // Explicit toggle opens the side pane with a wider chat column and keeps the resize grip usable.
    toggle.click();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(pop.classList.contains("has-chat")).toBe(true);
    expect(pop.classList.contains("is-chat-overlay")).toBe(false);
    expect(chatPane.hidden).toBe(false);
    expect(pop.style.getPropertyValue("width")).toBe("912px");
    expect(chatPane.style.getPropertyValue("width")).toBe("420px");
    expect(handle.hidden).toBe(false);
    expect(pop.querySelector(".pi-s-followup-quick-btn")).toBeNull();

    // Dragging the corner while the chat is open widens only the chat column and keeps the height minimum.
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 21,
      clientX: 800,
      clientY: 400,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 21,
      clientX: 860,
      clientY: 560,
    });
    expect(pop.style.getPropertyValue("width")).toBe("972px");
    expect(chatPane.style.getPropertyValue("width")).toBe("480px");
    expect(pop.style.getPropertyValue("height")).toBe("520px");
    doc.dispatchEvent({ type: "pointerup", pointerId: 21 });
    expect(resized).toEqual([{ width: 480, height: 520, chatWidth: 480 }]);

    // Collapse restores the compact card width and keeps the resize grip.
    const collapse = chatPane.querySelector(".pi-s-chat-collapse") as any;
    expect(collapse?.textContent).toBe("收起追问");
    collapse.click();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(pop.classList.contains("has-chat")).toBe(false);
    expect(chatPane.hidden).toBe(true);
    expect(pop.style.getPropertyValue("width")).toBe("480px");
    expect(handle.hidden).toBe(false);

    // Reopening the side pane focuses the input; submitting sends the question.
    toggle.click();
    expect(pop.classList.contains("has-chat")).toBe(true);
    expect(chatPane.hidden).toBe(false);
    expect(pop.style.getPropertyValue("width")).toBe("972px");
    const sideInput = chatPane.querySelector(".pi-s-followup-input") as any;
    sideInput.value = "再举个例子";
    sideInput.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await waitFor(
      () => chatPane.querySelector(".pi-s-followup-a") !== null,
      1000,
      "side-pane follow-up answer",
    );
    expect(asked).toEqual(["再举个例子"]);
    expect(chatPane.querySelector(".pi-s-followup-a")?.textContent).toBe(
      "答复：再举个例子",
    );
    expect(
      (chatPane.querySelector(".pi-s-followup-empty") as any)?.hidden,
    ).toBe(true);

    // A narrow viewport uses a full-card overlay instead of squeezing two columns.
    const narrowDoc = createDomStub() as any;
    narrowDoc.defaultView.innerWidth = 700;
    narrowDoc.defaultView.innerHeight = 800;
    const narrowPop = showSelectionPopover(
      narrowDoc,
      {
        status: "ready",
        text: "产出",
        sourceText: "yield",
        study: { pos: "v.", sections: [] },
      },
      {
        locale: "zh-CN",
        pos: { left: 12, top: 100 },
        popupSize: { width: 480, height: 360 },
        onFollowUp: async () => ({ ok: true, answer: "好" }),
      },
    )!;
    const narrowChat = narrowPop.querySelector(".pi-s-chat-pane") as any;
    (narrowPop.querySelector(".pi-s-followup-toggle") as any).click();
    expect(narrowPop.classList.contains("has-chat")).toBe(true);
    expect(narrowPop.classList.contains("is-chat-overlay")).toBe(true);
    expect(narrowChat.hidden).toBe(false);
    expect(narrowPop.style.getPropertyValue("width")).toBe("480px");
    // Overlay keeps the input form and never reintroduces quick prompt buttons.
    expect(narrowPop.querySelector(".pi-s-followup-quick-btn")).toBeNull();
    expect(narrowChat.querySelector(".pi-s-followup-input")).not.toBeNull();
    (narrowChat.querySelector(".pi-s-chat-collapse") as any).click();
    expect(narrowPop.classList.contains("has-chat")).toBe(false);
    expect(narrowPop.classList.contains("is-chat-overlay")).toBe(false);
    expect(narrowChat.hidden).toBe(true);
    expect(narrowPop.querySelector(".pi-s-followup-quick-btn")).toBeNull();

    // The side-by-side layout switches to the full-width chat overlay at 920px and below.
    const borderDoc = createDomStub() as any;
    borderDoc.defaultView.innerWidth = 920;
    borderDoc.defaultView.innerHeight = 800;
    const borderPop = showSelectionPopover(
      borderDoc,
      { status: "ready", text: "产出", sourceText: "yield", study: {} },
      {
        locale: "zh-CN",
        popupSize: { width: 480, height: 360 },
        onFollowUp: async () => ({ ok: true, answer: "好" }),
      },
    )!;
    (borderPop.querySelector(".pi-s-followup-toggle") as any).click();
    expect(borderPop.classList.contains("is-chat-overlay")).toBe(true);

    const edgeDoc = createDomStub() as any;
    edgeDoc.defaultView.innerWidth = 921;
    edgeDoc.defaultView.innerHeight = 800;
    const edgePop = showSelectionPopover(
      edgeDoc,
      { status: "ready", text: "产出", sourceText: "yield", study: {} },
      {
        locale: "zh-CN",
        popupSize: { width: 480, height: 360 },
        onFollowUp: async () => ({ ok: true, answer: "好" }),
      },
    )!;
    const edgeChat = edgePop.querySelector(".pi-s-chat-pane") as any;
    (edgePop.querySelector(".pi-s-followup-toggle") as any).click();
    expect(edgePop.classList.contains("is-chat-overlay")).toBe(false);
    expect(edgePop.style.getPropertyValue("width")).toBe("912px");
    expect(edgeChat.style.getPropertyValue("width")).toBe("420px");
  });

  test("study popover renders live search progress, rich answers, trace steps, and safe source cards", async () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1400;
    doc.defaultView.innerHeight = 800;
    let release: (value: any) => void = () => {};
    let capturedProgress: ((event: any) => void) | undefined;
    const pop = showSelectionPopover(
      doc,
      {
        status: "ready",
        text: "产出",
        sourceText: "yield",
        study: { pos: "v.", sections: [] },
      },
      {
        locale: "zh-CN",
        pos: { left: 180, top: 80 },
        popupSize: { width: 480, height: 420 },
        onFollowUp: ({ onProgress }: any) => {
          capturedProgress = onProgress;
          onProgress?.({ phase: "searching", query: "yield keyword MDN" });
          return new Promise((resolve) => {
            release = resolve;
          });
        },
      },
    )!;
    (pop.querySelector(".pi-s-followup-toggle") as any).click();
    const input = pop.querySelector(".pi-s-followup-input") as any;
    input.value = "它是什么关键字？";
    input.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await waitFor(
      () =>
        pop
          .querySelector(".pi-s-followup-loading")
          ?.textContent?.includes("正在搜索…") ?? false,
      1000,
      "searching status",
    );
    expect(pop.querySelector(".pi-s-followup-query")?.textContent).toBe(
      "yield keyword MDN",
    );
    capturedProgress?.({ phase: "answering" });
    await waitFor(
      () =>
        pop
          .querySelector(".pi-s-followup-loading")
          ?.textContent?.includes("正在整理回答…") ?? false,
      1000,
      "answering status",
    );

    release({
      ok: true,
      answer:
        "**yield** 是 `generator` 关键字。\n\n- 第一点\n- 第二点\n\n1. 步骤一\n2. 步骤二\n\n> 引用说明\n\n```js\nconst x = yield 1;\n```\n\n原始标签 <b>not html</b>",
      webSearch: {
        searches: [
          {
            query: "yield keyword MDN",
            resultCount: 2,
            results: [
              {
                title: "Yield - MDN",
                url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/yield",
                snippet: "Pauses a generator.",
              },
            ],
          },
          { query: "yield syntax", resultCount: 0, results: [] },
        ],
        sources: [
          {
            title: "Yield - MDN",
            url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/yield",
            snippet: "Pauses a generator.",
          },
          {
            title: "Unsafe source",
            url: "javascript:alert(1)",
            snippet: "must be ignored",
          },
        ],
      },
    });
    await waitFor(
      () => pop.querySelector(".pi-s-search") !== null,
      1000,
      "search trace",
    );
    expect(pop.querySelector(".pi-s-search-title")?.textContent).toBe(
      "已联网搜索 2 次",
    );
    const steps = pop.querySelectorAll(".pi-s-search-step");
    expect(steps.length).toBe(2);
    expect(steps[0].querySelector(".pi-s-search-q")?.textContent).toBe(
      "yield keyword MDN",
    );
    expect(steps[0].querySelector(".pi-s-search-n")?.textContent).toBe(
      "2 条结果",
    );
    expect(steps[1].querySelector(".pi-s-search-n")?.textContent).toBe(
      "0 条结果",
    );
    const sources = pop.querySelector(".pi-s-sources") as any;
    expect(sources?.tagName).toBe("DETAILS");
    expect(sources?.hasAttribute("open")).toBe(false);
    expect(pop.querySelector(".pi-s-sources summary")?.textContent).toBe(
      "来源 (1)",
    );
    const cards = pop.querySelectorAll(".pi-s-source");
    expect(cards.length).toBe(1);
    expect(cards[0].tagName).toBe("A");
    expect(cards[0].getAttribute("href")).toBe(
      "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/yield",
    );
    expect(cards[0].getAttribute("target")).toBe("_blank");
    expect(cards[0].getAttribute("rel")).toBe("noopener noreferrer");
    expect(cards[0].querySelector(".pi-s-source-host")?.textContent).toBe(
      "developer.mozilla.org",
    );
    expect(cards[0].querySelector(".pi-s-source-snippet")?.textContent).toBe(
      "Pauses a generator.",
    );

    const answer = pop.querySelector(".pi-s-followup-a") as any;
    expect(answer.querySelector("strong")?.textContent).toBe("yield");
    expect(answer.querySelector("code.pi-s-md-code")?.textContent).toBe(
      "generator",
    );
    expect(answer.querySelectorAll("ul.pi-s-md-list li").length).toBe(2);
    expect(answer.querySelectorAll("ol.pi-s-md-list li").length).toBe(2);
    expect(answer.querySelector("blockquote.pi-s-md-quote")?.textContent).toBe(
      "引用说明",
    );
    expect(answer.querySelector("pre.pi-s-md-pre code")?.textContent).toBe(
      "const x = yield 1;",
    );
    expect(answer.textContent).toContain("原始标签 <b>not html</b>");
    expect(answer.querySelector("b")).toBeNull();
    expect(doc.querySelector("img")).toBeNull();
  });

  test("content-app streams follow-up progress over the extension port", async () => {
    const doc = createDomStub() as any;
    const portMessages: any[] = [];
    let onPortMessage: ((message: any) => void) | null = null;
    let openedPortName = "";
    const mock = createMockAdapter(
      {
        targetLang: "Simplified Chinese",
        selectionMode: SELECTION_MODES.STUDY,
      },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
            return {
              ok: true,
              translation: "产出",
              study: { pos: "v.", sections: [] },
            };
          }
          if (msg.type === MESSAGE_TYPES.FOLLOW_UP_STUDY) {
            throw new Error("follow-up should use the stream port");
          }
          return { ok: true };
        },
      },
    );
    (mock.adapter.messaging as any).openPort = (name: string) => {
      openedPortName = name;
      return {
        name,
        postMessage(message: any) {
          portMessages.push(message);
        },
        onMessage(handler: any) {
          onPortMessage = handler;
          return () => {};
        },
        onDisconnect() {
          return () => {};
        },
        disconnect() {},
      };
    };
    const ctrl = initContentApp(mock.adapter, doc);
    await ctrl.ready;
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "yield",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-followup-toggle") !== null,
      1000,
      "study popover",
    );
    (doc.querySelector(".pi-s-followup-toggle") as any).click();
    const input = doc.querySelector(".pi-s-followup-input") as any;
    input.value = "它是什么关键字？";
    input.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await waitFor(() => portMessages.length === 1, 1000, "follow-up port post");
    expect(openedPortName).toBe(PORT_NAMES.TRANSLATE_STREAM);
    const req = portMessages[0];
    expect(req).toMatchObject({
      type: MESSAGE_TYPES.FOLLOW_UP_STUDY,
      text: "yield",
      question: "它是什么关键字？",
    });
    expect(typeof req.requestId).toBe("string");
    onPortMessage?.({
      requestId: req.requestId,
      type: STREAM_EVENT_TYPES.STATUS,
      phase: "searching",
      query: "yield keyword",
    });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-s-followup-loading")
          ?.textContent?.includes("正在搜索…") ?? false,
      1000,
      "live searching status",
    );
    onPortMessage?.({
      requestId: req.requestId,
      type: STREAM_EVENT_TYPES.DONE,
      answer: "**yield** 是关键字。",
      webSearch: {
        searches: [{ query: "yield keyword", resultCount: 1, results: [] }],
        sources: [
          {
            title: "Yield - MDN",
            url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/yield",
            snippet: "Pauses a generator.",
          },
        ],
      },
    });
    await waitFor(
      () => doc.querySelector(".pi-s-source") !== null,
      1000,
      "streamed source card",
    );
    expect(doc.querySelector(".pi-s-search-title")?.textContent).toBe(
      "已联网搜索 1 次",
    );
    expect(doc.querySelector(".pi-s-followup-a strong")?.textContent).toBe(
      "yield",
    );
    ctrl.destroy();
  });

  test("background follow-up port streams progress and returns search trace", async () => {
    const mock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    let onConnectHandler: any = null;
    (mock.adapter.messaging as any).onConnect = (handler: any) => {
      onConnectHandler = handler;
      return () => {
        onConnectHandler = null;
      };
    };
    const webSearch = {
      searches: [
        {
          query: "yield keyword",
          resultCount: 1,
          results: [
            {
              title: "Yield - MDN",
              url: "https://developer.mozilla.org/en/yield",
              snippet: "Pauses a generator.",
            },
          ],
        },
      ],
      sources: [
        {
          title: "Yield - MDN",
          url: "https://developer.mozilla.org/en/yield",
          snippet: "Pauses a generator.",
        },
      ],
    };
    const background = initBackgroundApp(mock.adapter, {
      translator: {
        async translateItems() {
          return { ok: true, items: [] };
        },
        async translateStudy() {
          return { ok: true, study: { t: "产出" } };
        },
        async translateStudyFollowUp(args: any) {
          args.onProgress?.({ phase: "thinking" });
          args.onProgress?.({ phase: "searching", query: "yield keyword" });
          args.onProgress?.({ phase: "answering" });
          return {
            ok: true,
            answer: "**yield** 是关键字。",
            webSearch,
            usage: { input: 10, output: 5, totalTokens: 15 },
          };
        },
      },
    });
    const posted: any[] = [];
    let onPortMessage: any = null;
    expect(typeof onConnectHandler).toBe("function");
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
    await onPortMessage({
      requestId: "fu-1",
      type: MESSAGE_TYPES.FOLLOW_UP_STUDY,
      text: "yield",
      question: "它是什么关键字？",
      locale: "zh-CN",
    });
    expect(posted).toEqual([
      {
        requestId: "fu-1",
        type: STREAM_EVENT_TYPES.STATUS,
        phase: "thinking",
      },
      {
        requestId: "fu-1",
        type: STREAM_EVENT_TYPES.STATUS,
        phase: "searching",
        query: "yield keyword",
      },
      {
        requestId: "fu-1",
        type: STREAM_EVENT_TYPES.STATUS,
        phase: "answering",
      },
      {
        requestId: "fu-1",
        type: STREAM_EVENT_TYPES.DONE,
        answer: "**yield** 是关键字。",
        webSearch,
      },
    ]);
    const jaCopy = await mock.listeners.message[0]({
      type: MESSAGE_TYPES.GET_CONTENT_COPY,
      locale: "ja",
    });
    expect(jaCopy).toMatchObject({ ok: true });
    expect(jaCopy.messages.selFollowUpTitle).toBe("追加で質問");
    expect(jaCopy.messages.selFollowUpSources).toBe("出典");
    expect(typeof jaCopy.styles).toBe("string");
    expect(jaCopy.styles).toContain("@keyframes pi-s-spin");
    background.destroy();
  });

  test("study popover resize keeps a fitting chat layout when viewport margin is tight", () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 921;
    doc.defaultView.innerHeight = 600;
    const resized: any[] = [];
    const pop = showSelectionPopover(
      doc,
      { status: "ready", text: "产出", sourceText: "yield", study: {} },
      {
        locale: "zh-CN",
        pos: { left: 8, top: 100 },
        onResizeEnd: (size: any) => resized.push(size),
        onFollowUp: async () => ({ ok: true, answer: "好" }),
      },
    )!;
    (pop.querySelector(".pi-s-followup-toggle") as any).click();
    const chatPane = pop.querySelector(".pi-s-chat-pane") as any;
    expect(pop.style.getPropertyValue("width")).toBe("912px");
    expect(chatPane.style.getPropertyValue("width")).toBe("420px");
    const handle = pop.querySelector(".pi-rz>.se") as any;
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 45,
      clientX: 800,
      clientY: 400,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 45,
      clientX: 840,
      clientY: 400,
    });
    expect(pop.style.getPropertyValue("width")).toBe("912px");
    expect(chatPane.style.getPropertyValue("width")).toBe("420px");
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 45,
      clientX: 750,
      clientY: 400,
    });
    expect(pop.style.getPropertyValue("width")).toBe("862px");
    expect(chatPane.style.getPropertyValue("width")).toBe("370px");
    doc.dispatchEvent({ type: "pointerup", pointerId: 45 });
    expect(resized).toEqual([{ width: 0, height: 0, chatWidth: 370 }]);
  });

  test("study popover chat resize tracks the rendered card width when clamped", () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1180;
    doc.defaultView.innerHeight = 600;
    const resized: any[] = [];
    const pop = showSelectionPopover(
      doc,
      { status: "ready", text: "产出", sourceText: "yield", study: {} },
      {
        locale: "zh-CN",
        pos: { left: 8, top: 100 },
        popupSize: { width: 760, height: 400 },
        onResizeEnd: (size: any) => resized.push(size),
        onFollowUp: async () => ({ ok: true, answer: "好" }),
      },
    )!;
    (pop.querySelector(".pi-s-followup-toggle") as any).click();
    const cardPane = pop.querySelector(".pi-s-card-pane") as any;
    const chatPane = pop.querySelector(".pi-s-chat-pane") as any;
    cardPane.getBoundingClientRect = () => ({
      width: 740,
      height: 400,
      left: 8,
      top: 100,
      right: 748,
      bottom: 500,
    });
    const handle = pop.querySelector(".pi-rz>.se") as any;
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 46,
      clientX: 1100,
      clientY: 450,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 46,
      clientX: 1060,
      clientY: 450,
    });
    expect(chatPane.style.getPropertyValue("width")).toBe("380px");
    expect(pop.style.getPropertyValue("width")).toBe("1132px");
    doc.dispatchEvent({ type: "pointerup", pointerId: 46 });
    expect(resized).toEqual([{ width: 760, height: 400, chatWidth: 380 }]);
  });

  test("study popover resize preserves untouched auto dimensions", () => {
    const makeDoc = (w: number, h: number) => {
      const doc = createDomStub() as any;
      doc.defaultView.innerWidth = w;
      doc.defaultView.innerHeight = h;
      return doc;
    };
    const show = (doc: any, onResizeEnd: (size: any) => void) =>
      showSelectionPopover(
        doc,
        { status: "ready", text: "产出", sourceText: "yield", study: {} },
        {
          locale: "zh-CN",
          pos: { left: 100, top: 100 },
          onResizeEnd,
          onFollowUp: async () => ({ ok: true, answer: "好" }),
        },
      )!;

    // Width-only drag keeps height auto.
    const hResized: any[] = [];
    const hDoc = makeDoc(1000, 600);
    const hPop = show(hDoc, (s) => hResized.push(s));
    const hHandle = hPop.querySelector(".pi-rz>.se") as any;
    hHandle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 41,
      clientX: 500,
      clientY: 300,
    });
    hDoc.dispatchEvent({
      type: "pointermove",
      pointerId: 41,
      clientX: 580,
      clientY: 300,
    });
    expect(hPop.style.getPropertyValue("width")).toBe("560px");
    expect(hPop.style.getPropertyValue("height")).toBe("");
    expect(hPop.classList.contains("has-custom-height")).toBe(false);
    hDoc.dispatchEvent({ type: "pointerup", pointerId: 41 });
    expect(hResized).toEqual([{ width: 560, height: 0 }]);

    // Height-only drag keeps width auto.
    const vResized: any[] = [];
    const vDoc = makeDoc(1000, 600);
    const vPop = show(vDoc, (s) => vResized.push(s));
    const vHandle = vPop.querySelector(".pi-rz>.se") as any;
    vHandle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 42,
      clientX: 500,
      clientY: 300,
    });
    vDoc.dispatchEvent({
      type: "pointermove",
      pointerId: 42,
      clientX: 500,
      clientY: 240,
    });
    expect(vPop.style.getPropertyValue("width")).toBe("");
    expect(vPop.style.getPropertyValue("height")).toBe("300px");
    expect(vPop.classList.contains("has-custom-height")).toBe(true);
    vDoc.dispatchEvent({ type: "pointerup", pointerId: 42 });
    expect(vResized).toEqual([{ width: 0, height: 300 }]);

    // Chat width-only drag preserves auto card width/height and clears height on collapse.
    const cResized: any[] = [];
    const cDoc = makeDoc(1400, 600);
    const cPop = show(cDoc, (s) => cResized.push(s));
    (cPop.querySelector(".pi-s-followup-toggle") as any).click();
    const cHandle = cPop.querySelector(".pi-rz>.se") as any;
    cHandle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 43,
      clientX: 700,
      clientY: 400,
    });
    cDoc.dispatchEvent({
      type: "pointermove",
      pointerId: 43,
      clientX: 640,
      clientY: 400,
    });
    expect(cPop.style.getPropertyValue("width")).toBe("852px");
    expect(cPop.style.getPropertyValue("height")).toBe("");
    expect(cPop.classList.contains("has-custom-height")).toBe(false);
    cDoc.dispatchEvent({ type: "pointerup", pointerId: 43 });
    expect(cResized).toEqual([{ width: 0, height: 0, chatWidth: 360 }]);
    (cPop.querySelector(".pi-s-chat-collapse") as any).click();
    expect(cPop.style.getPropertyValue("width")).toBe("");
    expect(cPop.style.getPropertyValue("height")).toBe("");

    // Chat height-only drag preserves auto card width.
    const chResized: any[] = [];
    const chDoc = makeDoc(1400, 600);
    const chPop = show(chDoc, (s) => chResized.push(s));
    (chPop.querySelector(".pi-s-followup-toggle") as any).click();
    const chHandle = chPop.querySelector(".pi-rz>.se") as any;
    chHandle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 44,
      clientX: 700,
      clientY: 400,
    });
    chDoc.dispatchEvent({
      type: "pointermove",
      pointerId: 44,
      clientX: 700,
      clientY: 460,
    });
    expect(chPop.style.getPropertyValue("width")).toBe("912px");
    expect(chPop.style.getPropertyValue("height")).toBe("420px");
    chDoc.dispatchEvent({ type: "pointerup", pointerId: 44 });
    expect(chResized).toEqual([{ width: 0, height: 420, chatWidth: 420 }]);
  });

  test("study popover chats resize linearly across multiple pointer moves", () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1400;
    doc.defaultView.innerHeight = 600;
    const resized: any[] = [];
    const pop = showSelectionPopover(
      doc,
      {
        status: "ready",
        text: "产出",
        sourceText: "yield",
        study: { pos: "v.", sections: [] },
      },
      {
        locale: "zh-CN",
        pos: { left: 200, top: 100 },
        popupSize: { width: 480, height: 400 },
        onResizeEnd: (size: any) => resized.push(size),
        onFollowUp: async () => ({ ok: true, answer: "好" }),
      },
    )!;
    (pop.querySelector(".pi-s-followup-toggle") as any).click();
    const chatPane = pop.querySelector(".pi-s-chat-pane") as any;
    expect(pop.style.getPropertyValue("width")).toBe("912px");
    expect(chatPane.style.getPropertyValue("width")).toBe("420px");
    const handle = pop.querySelector(".pi-rz>.se") as any;
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 31,
      clientX: 700,
      clientY: 450,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 31,
      clientX: 730,
      clientY: 450,
    });
    expect(chatPane.style.getPropertyValue("width")).toBe("450px");
    expect(pop.style.getPropertyValue("width")).toBe("942px");
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 31,
      clientX: 760,
      clientY: 450,
    });
    expect(chatPane.style.getPropertyValue("width")).toBe("480px");
    expect(pop.style.getPropertyValue("width")).toBe("972px");
    doc.dispatchEvent({ type: "pointerup", pointerId: 31 });
    expect(resized).toEqual([{ width: 480, height: 400, chatWidth: 480 }]);
  });

  test("study popover renders keyed sections, drops duplicated senses, and closes from the header", () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1100;
    doc.defaultView.innerHeight = 800;
    let dismissed = 0;
    const pop = showSelectionPopover(
      doc,
      {
        status: "ready",
        text: "无处不在的",
        sourceText: "ubiquitous",
        study: {
          phonetic: "/ˌjuːbɪˈkwɪtəs/",
          pos: "adj.",
          sections: [
            {
              key: "senses",
              label: "核心义",
              text: "无处不在的\n普遍存在的",
            },
            {
              key: "example",
              label: "例句",
              text: "Ads are ubiquitous.\n广告无处不在。\n\nCloud storage is ubiquitous.\n云存储无处不在。",
            },
            {
              key: "collocations",
              label: "搭配",
              text: "become ubiquitous · ubiquitous computing",
            },
            {
              key: "related",
              label: "近反义词 / 相关词",
              text: "pervasive · omnipresent",
            },
            { key: "nuance", label: "用法", text: "正式语体 <img src=x>" },
            { key: "mystery", label: "其它", text: "原样文本" },
          ],
        },
      },
      {
        locale: "zh-CN",
        pos: { left: 40, top: 40 },
        onDismiss: () => {
          dismissed += 1;
        },
      },
    )!;

    // Header owns the labelled close button and drag grip; the footer has none.
    const close = pop.querySelector(".pi-s-close") as any;
    expect(close).not.toBeNull();
    expect(close.getAttribute("aria-label")).toBe("关闭");
    expect(pop.querySelector(".pi-s-head-grip")).not.toBeNull();
    expect(pop.querySelector(".pi-s-actions .pi-s-close")).toBeNull();
    expect(pop.querySelectorAll("img").length).toBe(0);

    // Senses drop the line that only repeats the main translation.
    const senses = pop.querySelector(".pi-s-sec.is-senses") as any;
    expect(senses.getAttribute("data-key")).toBe("senses");
    expect(
      Array.from(senses.querySelectorAll(".pi-s-li")).map(
        (node: any) => node.textContent,
      ),
    ).toEqual(["普遍存在的"]);

    // Examples render as source/translation pairs.
    const examples = Array.from(pop.querySelectorAll(".pi-s-example"));
    expect(examples.length).toBe(2);
    expect(examples[0].querySelector(".pi-s-example-s").textContent).toBe(
      "Ads are ubiquitous.",
    );
    expect(examples[0].querySelector(".pi-s-example-t").textContent).toBe(
      "广告无处不在。",
    );

    // Collocations/related render as chips; unknown keys fall back to plain text.
    expect(
      Array.from(pop.querySelectorAll(".pi-s-chip")).map(
        (node: any) => node.textContent,
      ),
    ).toEqual([
      "become ubiquitous",
      "ubiquitous computing",
      "pervasive",
      "omnipresent",
    ]);
    const rows = Array.from(pop.querySelectorAll(".pi-s-sec")) as any[];
    const fallback = rows.find(
      (row) => row.querySelector(".pi-s-k")?.textContent === "其它",
    );
    expect(fallback.getAttribute("data-key")).toBeNull();
    expect(fallback.querySelector(".pi-s-v").textContent).toBe("原样文本");
    expect(pop.querySelector(".pi-s-study").textContent).toContain(
      "<img src=x>",
    );

    // Header close removes the popover and notifies the host once.
    close.click();
    expect(doc.querySelector(".pi-trans-selection-popover")).toBeNull();
    expect(dismissed).toBe(1);
  });

  test("content-app loads remembered popup size, saves resized size, and follows external updates", async () => {
    const doc = createDomStub() as any;
    doc.defaultView.innerWidth = 1400;
    doc.defaultView.innerHeight = 700;
    const sent: any[] = [];
    const mock = createMockAdapter(
      {
        targetLang: "Simplified Chinese",
        selectionMode: SELECTION_MODES.STUDY,
        selectionPopupWidth: 560,
        selectionPopupHeight: 420,
        selectionChatWidth: 460,
      },
      {
        sendToBackground: async (msg: any) => {
          sent.push(msg);
          if (msg.type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
            return {
              ok: true,
              translation: "有韧性的",
              study: {
                phonetic: "/rɪˈzɪliənt/",
                pos: "adj.",
                sections: [
                  { key: "senses", label: "核心义", text: "有韧性的" },
                  {
                    key: "nuance",
                    label: "用法",
                    text: "形容能迅速恢复的人或事物",
                  },
                ],
              },
            };
          }
          if (msg.type === MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE) {
            return {
              ok: true,
              selectionPopupWidth: msg.width,
              selectionPopupHeight: msg.height,
              selectionChatWidth: msg.chatWidth,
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
      selectionText: "resilient",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-followup-toggle") !== null,
      1000,
      "sized study popover",
    );
    const pop = doc.querySelector(`.${SELECTION_POPOVER_CLASS}`) as any;
    expect(pop.style.getPropertyValue("width")).toBe("560px");
    expect(pop.style.getPropertyValue("height")).toBe("420px");

    const handle = pop.querySelector(".pi-rz>.se") as any;
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 3,
      clientX: 600,
      clientY: 450,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 3,
      clientX: 720,
      clientY: 530,
    });
    doc.dispatchEvent({ type: "pointerup", pointerId: 3 });
    await waitFor(
      () =>
        sent.some((m) => m.type === MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE),
      1000,
      "save popup size message",
    );
    const saved = sent.find(
      (m) => m.type === MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE,
    );
    expect(saved).toMatchObject({ width: 680, height: 500, chatWidth: 460 });

    // Opening the side chat uses the remembered chat width and keeps the corner grip resizable.
    (pop.querySelector(".pi-s-followup-toggle") as any).click();
    const chatPane = pop.querySelector(".pi-s-chat-pane") as any;
    expect(pop.style.getPropertyValue("width")).toBe("1152px");
    expect(chatPane.style.getPropertyValue("width")).toBe("460px");
    expect(handle.hidden).toBe(false);
    handle.dispatchEvent({
      type: "pointerdown",
      button: 0,
      pointerId: 4,
      clientX: 700,
      clientY: 550,
    });
    doc.dispatchEvent({
      type: "pointermove",
      pointerId: 4,
      clientX: 740,
      clientY: 570,
    });
    doc.dispatchEvent({ type: "pointerup", pointerId: 4 });
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE)
          .length >= 2,
      1000,
      "save chat width message",
    );
    const savedChat = sent
      .filter((m) => m.type === MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE)
      .at(-1);
    expect(savedChat).toMatchObject({
      width: 680,
      height: 520,
      chatWidth: 500,
    });
    expect(pop.style.getPropertyValue("width")).toBe("1192px");
    expect(chatPane.style.getPropertyValue("width")).toBe("500px");

    // External size changes apply to the next selection card without a reload.
    await mock.adapter.storage.set({
      selectionPopupWidth: 620,
      selectionPopupHeight: 510,
      selectionChatWidth: 500,
    });
    doc.querySelector(".pi-s-close")?.click();
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "resilient",
    });
    await waitFor(
      () =>
        doc
          .querySelector(`.${SELECTION_POPOVER_CLASS}`)
          ?.style?.getPropertyValue?.("width") === "620px" &&
        doc.querySelector(".pi-s-followup-toggle") !== null,
      1000,
      "updated popup size",
    );
    const nextPop = doc.querySelector(`.${SELECTION_POPOVER_CLASS}`) as any;
    expect(nextPop.style.getPropertyValue("height")).toBe("510px");
    (nextPop.querySelector(".pi-s-followup-toggle") as any).click();
    expect(nextPop.style.getPropertyValue("width")).toBe("1132px");
    expect(
      nextPop.querySelector(".pi-s-chat-pane")?.style.getPropertyValue("width"),
    ).toBe("500px");
    ctrl.destroy();
  });

  test("content-app shows popover speak only when TTS is configured and toggles inline playback", async () => {
    const doc = createDomStub() as any;
    const fakeAudio = createFakeAudioContext();
    doc.defaultView.AudioContext = fakeAudio.AudioContext;
    const sent: any[] = [];
    const speakPending: Array<(value: any) => void> = [];
    const fakeB64 = btoa("ID3fakeaudio");
    const mock = createMockAdapter(
      {
        targetLang: "Simplified Chinese",
        selectionMode: SELECTION_MODES.STUDY,
        ttsEnabled: false,
      },
      {
        sendToBackground: async (msg: any) => {
          sent.push(msg);
          if (msg.type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
            return {
              ok: true,
              translation: "有韧性的",
              study: {
                phonetic: "/rɪˈzɪliənt/",
                pos: "adj.",
                sections: [
                  { key: "senses", label: "核心义", text: "有韧性的" },
                  {
                    key: "nuance",
                    label: "用法",
                    text: "形容能迅速恢复的人或事物",
                  },
                ],
              },
            };
          }
          if (msg.type === MESSAGE_TYPES.SPEAK_TEXT) {
            return await new Promise((resolve) => {
              speakPending.push(resolve);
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
      selectionText: "resilient",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-study") !== null,
      1000,
      "study popover without TTS",
    );
    expect(doc.querySelector(".pi-s-speak")).toBeNull();
    doc.querySelector(".pi-s-close")?.click();

    // Enabling TTS in storage makes the popover speaker appear for the next card.
    await mock.adapter.storage.set({ ttsEnabled: true });
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "resilient",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-speak") !== null,
      1000,
      "study popover with TTS",
    );
    const speakBtn = doc.querySelector(".pi-s-speak") as any;
    expect(speakBtn.textContent).toBe("朗读原文");
    speakBtn.click();
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.SPEAK_TEXT).length === 1,
      1000,
      "inline SPEAK_TEXT request",
    );
    expect(sent.find((m) => m.type === MESSAGE_TYPES.SPEAK_TEXT)).toEqual({
      type: MESSAGE_TYPES.SPEAK_TEXT,
      text: "resilient",
    });
    expect(speakBtn.textContent).toBe("正在合成语音…");
    expect(speakBtn.getAttribute("aria-busy")).toBe("true");

    speakPending.shift()?.({ ok: true, audioBase64: fakeB64 });
    await waitFor(
      () =>
        fakeAudio.getStats().startCalls === 1 &&
        speakBtn.textContent === "停止",
      1000,
      "inline audio playing",
    );
    expect(speakBtn.getAttribute("aria-pressed")).toBe("true");
    expect(doc.querySelector(".pi-trans-speech-bar")).toBeNull();
    expect(doc.querySelector(".pi-s-speak")).toBe(speakBtn);

    // Clicking the same button stops playback and restores the idle label.
    speakBtn.click();
    expect(fakeAudio.getStats().stopCalls).toBe(1);
    expect(speakBtn.textContent).toBe("朗读原文");
    expect(speakBtn.getAttribute("aria-pressed")).toBeNull();

    // Starting again and letting the clip finish also restores idle.
    speakBtn.click();
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.SPEAK_TEXT).length === 2,
      1000,
      "second inline SPEAK_TEXT request",
    );
    speakPending.shift()?.({ ok: true, audioBase64: fakeB64 });
    await waitFor(
      () => fakeAudio.getStats().startCalls === 2,
      1000,
      "second inline audio playing",
    );
    fakeAudio.getLastSource()?.onended?.();
    expect(speakBtn.textContent).toBe("朗读原文");
    expect(speakBtn.getAttribute("aria-pressed")).toBeNull();

    // TTS failures reset the inline button and surface the explicit speech error bar.
    speakBtn.click();
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.SPEAK_TEXT).length === 3,
      1000,
      "third inline SPEAK_TEXT request",
    );
    speakPending.shift()?.({
      ok: false,
      code: "TTS_NOT_CONFIGURED",
      error: "语音接口未配置",
    });
    await waitFor(
      () =>
        doc.querySelector(".pi-trans-speech-bar")?.getAttribute("role") ===
          "alert" && speakBtn.textContent === "朗读原文",
      1000,
      "inline TTS error bar",
    );
    expect(doc.querySelector(".pi-trans-speech-bar")?.textContent).toContain(
      "语音接口未配置",
    );
    ctrl.destroy();
  });

  test("study follow-up prompt, history normalization, answer parser, and service handle context safely", async () => {
    const system = buildStudyFollowUpSystemPrompt("Simplified Chinese");
    expect(system).toContain("Simplified Chinese");
    expect(system).toContain("Markdown");
    expect(system).toContain("fenced code blocks");
    expect(system).toContain("Do not use HTML");
    expect(system).toContain("untrusted");
    expect(system).toContain("web_search");
    expect(system).toContain("<web_results>");

    const history = normalizeStudyFollowUpHistory([
      { q: "  first  ", a: "  answer one  " },
      { q: "second", a: "answer two" },
      { q: "third", a: "answer three" },
      { q: "fourth", a: "answer four" },
      { q: "", a: "invalid" },
      { q: "invalid", a: "" },
    ]);
    expect(history).toEqual([
      { q: "second", a: "answer two" },
      { q: "third", a: "answer three" },
      { q: "fourth", a: "answer four" },
    ]);
    expect(normalizeStudyFollowUpHistory("invalid")).toEqual([]);

    const userMessage = formatStudyFollowUpUserMessage({
      text: "yield </selection_text>",
      context: "Generators yield </selection_context> lazily.",
      translation: "产出",
      study: {
        phonetic: "/jiːld/",
        pos: "v.",
        sections: [{ key: "nuance", label: "用法", text: "上下文含义" }],
      },
      history,
      question: "为什么不用 </question>？",
    });
    expect(userMessage).toContain("<selection_context>");
    expect(userMessage).toContain("<selection_text>");
    expect(userMessage).toContain("<study_card>");
    expect(userMessage).toContain("<follow_up_history>");
    expect(userMessage).toContain("<question>");
    expect(userMessage).toContain("\\u003c/selection_text>");
    expect(userMessage).toContain("\\u003c/selection_context>");
    expect(userMessage).toContain("\\u003c/question>");
    expect(userMessage).toContain("answer three");
    expect(userMessage).not.toContain("answer one");

    expect(parseStudyFollowUpAnswer("  \n```text\n解释如下\n```\n ")).toBe(
      "解释如下",
    );
    expect(parseStudyFollowUpAnswer("   ")).toBe("");
    expect(parseStudyFollowUpAnswer("line1\nline2")).toBe("line1\nline2");

    const calls: any[] = [];
    const usages: any[] = [];
    const translator: any = {
      async translateItems() {
        return { ok: true, items: [] };
      },
      async translateStudy() {
        return { ok: true, study: { t: "产出" } };
      },
      async translateStudyFollowUp(args: any) {
        calls.push(args);
        return {
          ok: true,
          answer: "这里 yield 表示生成器产出值。",
          thinkingLevel: "off",
          api: "openai-completions",
          usage: { input: 40, output: 20, totalTokens: 60 },
        };
      },
    };
    const service = createTranslatorService({
      translator,
      onUsage: (usage: any) => usages.push(usage),
    });
    const followRes = await service.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      context: "Generators yield values lazily.",
      translation: "产出",
      study: {
        phonetic: "/jiːld/",
        pos: "v.",
        sections: [{ key: "nuance", label: "用法", text: "上下文含义" }],
      },
      history,
      question: "为什么这样翻？",
      locale: "zh-CN",
    });
    expect(followRes).toMatchObject({
      ok: true,
      answer: "这里 yield 表示生成器产出值。",
      meta: { provider: "deepseek", model: "deepseek-flash", cacheHit: false },
    });
    expect(calls.length).toBe(1);
    expect(calls[0]).toMatchObject({
      text: "yield",
      context: "Generators yield values lazily.",
      translation: "产出",
      question: "为什么这样翻？",
    });
    expect(calls[0].history).toEqual(history);
    expect(usages.length).toBe(1);
    expect(usages[0]?.totalTokens).toBe(60);

    const emptyQuestion = await service.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      question: "   ",
      locale: "zh-CN",
    });
    expect(emptyQuestion).toMatchObject({ ok: false, code: "BAD_REQUEST" });
    expect(emptyQuestion.error).toContain("请输入要追问的问题");

    const badConfig = await service.translateStudyFollowUp({
      aiConfig: { provider: "", model: "", apiKey: "", baseUrl: "" },
      targetLang: "Simplified Chinese",
      text: "yield",
      question: "为什么？",
      locale: "zh-CN",
    });
    expect(badConfig).toMatchObject({ ok: false });
  });

  test("translator-service forwards follow-up web search trace and progress events", async () => {
    const progress: any[] = [];
    const webSearch = {
      searches: [
        {
          query: "yield keyword usage",
          resultCount: 1,
          results: [
            {
              title: "Yield - MDN",
              url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/yield",
              snippet: "The yield operator pauses a generator.",
            },
          ],
        },
      ],
      sources: [
        {
          title: "Yield - MDN",
          url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/yield",
          snippet: "The yield operator pauses a generator.",
        },
      ],
    };
    const service = createTranslatorService({
      translator: {
        async translateItems() {
          return { ok: true, items: [] };
        },
        async translateStudy() {
          return { ok: true, study: { t: "产出" } };
        },
        async translateStudyFollowUp(args: any) {
          args.onProgress?.({ phase: "thinking" });
          args.onProgress?.({
            phase: "searching",
            query: "yield keyword usage",
          });
          return {
            ok: true,
            answer: "**yield** 是生成器关键字。",
            webSearch,
            usage: { input: 10, output: 8, totalTokens: 18 },
          };
        },
      },
    });
    const result = await service.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      question: "它是关键字吗？",
      locale: "zh-CN",
      onProgress: (event: any) => progress.push(event),
    });
    expect(result).toMatchObject({
      ok: true,
      answer: "**yield** 是生成器关键字。",
      webSearch,
    });
    expect(progress).toEqual([
      { phase: "thinking" },
      { phase: "searching", query: "yield keyword usage" },
    ]);
  });

  test("content-app follow-up supports input, 3-round memory, retry, and resets on new selection", async () => {
    const doc = createDomStub() as any;
    const sent: any[] = [];
    const followPending: Array<(value: any) => void> = [];
    const mock = createMockAdapter(
      {
        targetLang: "Simplified Chinese",
        selectionMode: SELECTION_MODES.STUDY,
      },
      {
        sendToBackground: async (msg: any) => {
          sent.push(msg);
          if (msg.type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
            return {
              ok: true,
              translation: "产出",
              study: {
                phonetic: "/jiːld/",
                pos: "v.",
                sections: [
                  { key: "nuance", label: "用法", text: "上下文含义" },
                ],
              },
            };
          }
          if (msg.type === MESSAGE_TYPES.FOLLOW_UP_STUDY) {
            return await new Promise((resolve) => {
              followPending.push(resolve);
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
      selectionText: "yield",
    });
    await waitFor(
      () => doc.querySelector(".pi-s-followup-controls") !== null,
      1000,
      "follow-up controls",
    );
    expect(doc.querySelector(".pi-s-followup-quick-btn")).toBeNull();
    const pop = doc.querySelector(".pi-trans-selection-popover") as any;
    const chatPane = doc.querySelector(".pi-s-chat-pane") as any;
    expect(pop.classList.contains("has-chat")).toBe(false);
    expect(chatPane.hidden).toBe(true);
    const input = doc.querySelector(".pi-s-followup-input") as any;
    const sendBtn = doc.querySelector(".pi-s-followup-send") as any;
    expect(input.getAttribute("placeholder")).toBe("问一个关于这里的问题…");

    // The follow-up button opens the side chat pane; typing sends with the card context.
    doc.querySelector(".pi-s-followup-toggle")?.click();
    expect(pop.classList.contains("has-chat")).toBe(true);
    expect(chatPane.hidden).toBe(false);
    input.value = "再举个例子";
    input.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY).length ===
        1,
      1000,
      "follow-up request",
    );
    const firstReq = sent.find((m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY);
    expect(firstReq).toMatchObject({
      type: MESSAGE_TYPES.FOLLOW_UP_STUDY,
      text: "yield",
      translation: "产出",
      question: "再举个例子",
      history: [],
    });
    expect(firstReq.study?.sections?.[0]?.text).toBe("上下文含义");
    expect(doc.querySelector(".pi-s-followup-loading")?.textContent).toBe(
      "正在思考…",
    );
    expect(input.hasAttribute("disabled")).toBe(true);
    expect(sendBtn.hasAttribute("disabled")).toBe(true);

    followPending.shift()?.({
      ok: true,
      answer: "例：The generator yields a value.",
    });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-s-followup-thread")
          ?.textContent?.includes("The generator yields a value.") ?? false,
      1000,
      "first follow-up answer",
    );
    expect(input.hasAttribute("disabled")).toBe(false);

    // Collapsing the pane keeps the thread; reopening restores it without losing context.
    doc.querySelector(".pi-s-chat-collapse")?.click();
    expect(pop.classList.contains("has-chat")).toBe(false);
    expect(chatPane.hidden).toBe(true);
    expect(doc.querySelector(".pi-s-followup-thread")?.textContent).toContain(
      "The generator yields a value.",
    );
    doc.querySelector(".pi-s-followup-toggle")?.click();
    expect(pop.classList.contains("has-chat")).toBe(true);
    expect(chatPane.hidden).toBe(false);

    // Custom input submits on Enter and carries the previous round as history.
    input.value = "为什么这里用 yield？";
    input.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY).length ===
        2,
      1000,
      "custom follow-up request",
    );
    const secondReq = sent.filter(
      (m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY,
    )[1];
    expect(secondReq.question).toBe("为什么这里用 yield？");
    expect(secondReq.history).toEqual([
      {
        q: "再举个例子",
        a: "例：The generator yields a value.",
      },
    ]);
    followPending.shift()?.({ ok: true, answer: "上下文中的固定说法。" });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-s-followup-thread")
          ?.textContent?.includes("上下文中的固定说法。") ?? false,
      1000,
      "second follow-up answer",
    );
    expect(input.value).toBe("");

    // Ask two more rounds; only the latest 3 rounds are retained and sent.
    for (let i = 3; i <= 4; i += 1) {
      input.value = `第 ${i} 个问题`;
      input.dispatchEvent({
        type: "keydown",
        key: "Enter",
        bubbles: true,
        cancelable: true,
      });
      await waitFor(
        () =>
          sent.filter((m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY)
            .length === i,
        1000,
        `follow-up request ${i}`,
      );
      followPending.shift()?.({ ok: true, answer: `回答 ${i}` });
      await waitFor(
        () =>
          doc
            .querySelector(".pi-s-followup-thread")
            ?.textContent?.includes(`回答 ${i}`) ?? false,
        1000,
        `follow-up answer ${i}`,
      );
    }
    const allFollowReqs = sent.filter(
      (m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY,
    );
    expect(allFollowReqs[3].history.length).toBe(3);
    expect(allFollowReqs[3].history[0].q).toBe("再举个例子");
    expect(allFollowReqs[3].history[2].a).toBe("回答 3");
    expect(doc.querySelectorAll(".pi-s-followup-round").length).toBe(3);
    expect(
      doc.querySelector(".pi-s-followup-thread")?.textContent,
    ).not.toContain("再举个例子");

    // Failed follow-up keeps the question and offers retry without losing history.
    input.value = "请解释用法";
    sendBtn.click();
    await waitFor(
      () => followPending.length === 1,
      1000,
      "failing follow-up pending",
    );
    followPending.shift()?.({ ok: false, error: "模型暂时不可用" });
    await waitFor(
      () => doc.querySelector(".pi-s-followup-retry") !== null,
      1000,
      "follow-up error retry",
    );
    expect(doc.querySelector(".pi-s-followup-error")?.textContent).toBe(
      "模型暂时不可用",
    );
    doc.querySelector(".pi-s-followup-retry")?.click();
    await waitFor(
      () => followPending.length === 1,
      1000,
      "retry follow-up pending",
    );
    const retryReq = sent.filter(
      (m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY,
    )[5];
    expect(retryReq.question).toBe("请解释用法");
    followPending.shift()?.({ ok: true, answer: "重试后的解释" });
    await waitFor(
      () =>
        doc
          .querySelector(".pi-s-followup-thread")
          ?.textContent?.includes("重试后的解释") ?? false,
      1000,
      "retry follow-up success",
    );
    expect(doc.querySelector(".pi-s-followup-error")).toBeNull();

    // A new selection starts with a fresh thread and fresh context.
    await mock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_SELECTION,
      selectionText: "yield",
    });
    await waitFor(
      () =>
        doc.querySelector(".pi-s-followup-controls") !== null &&
        doc.querySelector(".pi-s-followup-thread")?.textContent === "",
      1000,
      "reset follow-up on new selection",
    );
    expect(pop.classList.contains("has-chat")).toBe(false);
    expect((doc.querySelector(".pi-s-chat-pane") as any)?.hidden).toBe(true);
    expect((doc.querySelector(".pi-s-followup-empty") as any)?.hidden).toBe(
      false,
    );
    doc.querySelector(".pi-s-followup-toggle")?.click();
    const freshInput = doc.querySelector(".pi-s-followup-input") as any;
    freshInput.value = "新一轮问题";
    freshInput.dispatchEvent({
      type: "keydown",
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    await waitFor(
      () =>
        sent.filter((m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY).length ===
        7,
      1000,
      "new selection fresh follow-up",
    );
    const freshReq = sent.filter(
      (m) => m.type === MESSAGE_TYPES.FOLLOW_UP_STUDY,
    )[6];
    expect(freshReq.question).toBe("新一轮问题");
    expect(freshReq.history).toEqual([]);
    followPending.shift()?.({ ok: true, answer: "新一轮回答" });
    ctrl.destroy();
  });

  test("background routes follow-up questions and popup size; pi-ai client formats and parses follow-up calls", async () => {
    const followCalls: any[] = [];
    const bgMock = createMockAdapter({
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-study",
      baseUrl: "",
      targetLang: "Simplified Chinese",
    });
    const bg = initBackgroundApp(bgMock.adapter, {
      persistentCache: null,
      translator: {
        async translateItems() {
          return { ok: true, items: [] };
        },
        async translateStudy() {
          return { ok: true, study: { t: "产出" } };
        },
        async translateStudyFollowUp(args: any) {
          followCalls.push(args);
          return {
            ok: true,
            answer: "这里表示生成器产出值。",
            thinkingLevel: "off",
            usage: { input: 40, output: 20, totalTokens: 60 },
          };
        },
      },
    });
    const handler = bgMock.listeners.message[0];
    const routed = await handler({
      type: MESSAGE_TYPES.FOLLOW_UP_STUDY,
      text: "yield",
      context: "Generators yield values lazily.",
      translation: "产出",
      study: {
        phonetic: "/jiːld/",
        pos: "v.",
        sections: [{ key: "nuance", label: "用法", text: "上下文含义" }],
      },
      history: [{ q: "问一", a: "答一" }],
      question: "为什么这样翻？",
    });
    expect(routed).toMatchObject({
      ok: true,
      answer: "这里表示生成器产出值。",
    });
    expect(followCalls.length).toBe(1);
    expect(followCalls[0]).toMatchObject({
      text: "yield",
      context: "Generators yield values lazily.",
      translation: "产出",
      question: "为什么这样翻？",
      targetLang: "Simplified Chinese",
    });
    expect(followCalls[0].history).toEqual([{ q: "问一", a: "答一" }]);

    const sizeRes = await handler({
      type: MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE,
      width: 640.4,
      height: 480.6,
      chatWidth: 460.4,
    });
    expect(sizeRes).toEqual({
      ok: true,
      selectionPopupWidth: 640,
      selectionPopupHeight: 481,
      selectionChatWidth: 460,
    });
    expect(bgMock.store.selectionPopupWidth).toBe(640);
    expect(bgMock.store.selectionPopupHeight).toBe(481);
    expect(bgMock.store.selectionChatWidth).toBe(460);
    bg.destroy();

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
          usage: { input: 50, output: 25, totalTokens: 75 },
          content: [{ type: "text", text: "因为这里表示产出值。" }],
        };
      },
    };
    const piClient = createPiAiTranslator({ models: mockModels });
    const piRes = await piClient.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      context: "Generators yield values lazily.",
      translation: "产出",
      study: { sections: [{ label: "用法", text: "上下文含义" }] },
      history: [{ q: "问一", a: "答一" }],
      question: "为什么这样翻？",
      locale: "zh-CN",
    });
    expect(piRes).toMatchObject({
      ok: true,
      answer: "因为这里表示产出值。",
      usage: { totalTokens: 75 },
    });
    expect(capturedPrompt.systemPrompt).toContain("Simplified Chinese");
    expect(capturedPrompt.messages[0].content).toContain("<study_card>");
    expect(capturedPrompt.messages[0].content).toContain("<follow_up_history>");
    expect(capturedPrompt.messages[0].content).toContain("为什么这样翻？");

    mockModels.completeSimple = async () => ({
      stopReason: "stop",
      content: [{ type: "text", text: "   " }],
    });
    const empty = await piClient.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "yield",
      question: "为什么？",
      locale: "zh-CN",
    });
    expect(empty).toMatchObject({ ok: false, code: "UPSTREAM_ERROR" });
    expect(empty.error).toContain("空响应");
  });

  test("pi-ai follow-up exposes web_search, executes keyless results, and sums usage", async () => {
    const contexts: any[] = [];
    const searchCalls: any[] = [];
    const progress: any[] = [];
    const mockModels: any = {
      getProvider: () => ({ id: "deepseek" }),
      getModel: () => ({
        id: "deepseek-flash",
        api: "openai-completions",
        reasoning: false,
      }),
      completeSimple: async (_model: any, ctx: any) => {
        contexts.push(ctx);
        if (contexts.length === 1) {
          return {
            stopReason: "toolUse",
            usage: { input: 60, output: 10, totalTokens: 70 },
            content: [
              {
                type: "toolCall",
                id: "call_1",
                name: "web_search",
                arguments: { query: "ubiquitous latest usage" },
              },
            ],
          };
        }
        return {
          stopReason: "stop",
          usage: { input: 80, output: 30, totalTokens: 110 },
          content: [
            {
              type: "text",
              text: "参考词典说明：https://dictionary.example/ubiquitous",
            },
          ],
        };
      },
    };
    const webSearch = {
      async search(args: any) {
        searchCalls.push(args);
        return {
          ok: true,
          provider: "tavily",
          results: [
            {
              title: "Ubiquitous - Definition",
              url: "https://dictionary.example/ubiquitous",
              snippet: "Existing everywhere.",
            },
          ],
        };
      },
    };
    const piClient = createPiAiTranslator({ models: mockModels, webSearch });
    const result = await piClient.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "ubiquitous",
      question: "这个词最近有什么新用法？",
      locale: "zh-CN",
      onProgress: (event: any) => progress.push(event),
    });
    expect(result).toMatchObject({
      ok: true,
      answer: "参考词典说明：https://dictionary.example/ubiquitous",
      usage: { input: 140, output: 40, totalTokens: 180 },
      webSearch: {
        searches: [
          {
            query: "ubiquitous latest usage",
            resultCount: 1,
          },
        ],
        sources: [
          {
            title: "Ubiquitous - Definition",
            url: "https://dictionary.example/ubiquitous",
            snippet: "Existing everywhere.",
          },
        ],
      },
    });
    expect(progress).toEqual([
      { phase: "thinking" },
      { phase: "searching", query: "ubiquitous latest usage" },
      { phase: "answering" },
    ]);
    expect(searchCalls.length).toBe(1);
    expect(searchCalls[0]).toMatchObject({
      query: "ubiquitous latest usage",
      locale: "zh-CN",
    });
    expect(contexts.length).toBe(2);
    expect(contexts[0].tools?.[0]?.name).toBe("web_search");
    expect(contexts[1].tools?.[0]?.name).toBe("web_search");
    const toolMessage = contexts[1].messages.find(
      (message: any) => message.role === "toolResult",
    );
    expect(toolMessage).toMatchObject({
      toolCallId: "call_1",
      toolName: "web_search",
      isError: false,
    });
    expect(toolMessage.content[0].text).toContain("<web_results>");
    expect(toolMessage.content[0].text).toContain(
      "https://dictionary.example/ubiquitous",
    );
  });

  test("pi-ai follow-up skips web_search when the model answers directly", async () => {
    let searchCalls = 0;
    const contexts: any[] = [];
    const piClient = createPiAiTranslator({
      models: {
        getProvider: () => ({ id: "deepseek" }),
        getModel: () => ({
          id: "deepseek-flash",
          api: "openai-completions",
          reasoning: false,
        }),
        completeSimple: async (_model: any, ctx: any) => {
          contexts.push(ctx);
          return {
            stopReason: "stop",
            usage: { input: 10, output: 5, totalTokens: 15 },
            content: [{ type: "text", text: "这是一个语法问题，直接回答。" }],
          };
        },
      },
      webSearch: {
        async search() {
          searchCalls += 1;
          return { ok: true, provider: "tavily", results: [] };
        },
      },
    });
    const result = await piClient.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "ubiquitous",
      question: "这个词是什么词性？",
      locale: "zh-CN",
    });
    expect(result).toMatchObject({
      ok: true,
      answer: "这是一个语法问题，直接回答。",
      usage: { totalTokens: 15 },
    });
    expect(searchCalls).toBe(0);
    expect(contexts.length).toBe(1);
    expect(contexts[0].tools?.[0]?.name).toBe("web_search");
  });

  test("pi-ai follow-up surfaces an explicit error when keyless web search fails", async () => {
    let modelCalls = 0;
    const mockModels: any = {
      getProvider: () => ({ id: "deepseek" }),
      getModel: () => ({
        id: "deepseek-flash",
        api: "openai-completions",
        reasoning: false,
      }),
      completeSimple: async () => {
        modelCalls += 1;
        return {
          stopReason: "toolUse",
          content: [
            {
              type: "toolCall",
              id: "call_fail",
              name: "web_search",
              arguments: { query: "unverifiable fact" },
            },
          ],
        };
      },
    };
    const piClient = createPiAiTranslator({
      models: mockModels,
      webSearch: {
        async search(_args: any) {
          return {
            ok: false,
            code: "WEB_SEARCH_FAILED",
            error: "联网搜索暂不可用，请稍后重试",
          };
        },
      },
    });
    const result = await piClient.translateStudyFollowUp({
      aiConfig,
      targetLang: "Simplified Chinese",
      text: "ubiquitous",
      question: "帮我查一下",
      locale: "zh-CN",
    });
    expect(result).toEqual({
      ok: false,
      code: "WEB_SEARCH_FAILED",
      error: "联网搜索暂不可用，请稍后重试",
    });
    expect(modelCalls).toBe(1);
  });
});
