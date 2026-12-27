import { describe, expect, test } from "bun:test";
import { createChromeAdapter } from "../extension/adapters/chrome/adapter.js";
import {
  BATCH_DELAY_MS,
  BATCH_MAX_CHARS,
  BATCH_MAX_ITEMS,
  createBatchQueue,
  INTERSECTION_ROOT_MARGIN,
  MUTATION_DEBOUNCE_MS,
} from "../extension/core/batch-queue.js";
import {
  CONTEXT_MENU_IDS,
  initBackgroundApp,
} from "../extension/core/background-app.js";
import { initContentApp } from "../extension/core/content-app.js";
import {
  extractCleanText,
  MAX_SEGMENT_CHARS,
  MIN_SEGMENT_CHARS,
  shouldTranslateElement,
  splitLongSegment,
} from "../extension/core/dom-extractor.js";
import {
  CHROME_UI_MESSAGES,
  CONTENT_MESSAGES,
  ERROR_TEMPLATES,
  matchTargetLangLocale,
  OPTIONS_MESSAGES,
  resolveSelectableTargetLang,
  resolveUiLocale,
  SUPPORTED_UI_LOCALES,
  TARGET_LANGUAGE_ENTRIES,
} from "../extension/core/i18n.js";
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  CUSTOM_PROVIDERS,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  FATAL_ERROR_CODES,
  MESSAGE_TYPES,
  normalizeConfig,
  validateAiConfig,
  validateTargetLang,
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
    actionTitles: [],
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
      async setActionTitle(title: string) {
        calls.actionTitles.push(title);
      },
    },
    meta: {
      browserName: "chrome",
      extensionVersion: options.extensionVersion ?? "0.1.0",
    },
  };

  return { adapter, store, calls, listeners };
}

describe("dom-extractor offline tests", () => {
  test("extractCleanText clones and strips existing .pi-trans-node nodes without mutating the element", () => {
    const doc = createDomStub();
    const paragraph = doc.createElement("p");
    paragraph.textContent = "  Clean   original\ttext  ";
    const trans = doc.createElement("span");
    trans.className = TRANS_NODE_CLASS;
    trans.textContent = "已有译文";
    paragraph.appendChild(trans);
    doc.body.appendChild(paragraph);

    expect(extractCleanText(paragraph)).toBe("Clean original text");
    expect(paragraph.querySelector(`.${TRANS_NODE_CLASS}`)).not.toBeNull();
    expect(extractCleanText(null as any)).toBe("");
  });

  test("shouldTranslateElement enforces skip ancestors, leaf blocks, hidden states, length, symbols, and Chinese prefilter", () => {
    const doc = createDomStub();
    const longEn = "This is a sufficiently long English paragraph.";
    expect(MIN_SEGMENT_CHARS).toBe(8);

    const pre = doc.createElement("pre");
    doc.body.appendChild(pre);
    expect(shouldTranslateElement(makeTextElement(doc, longEn, "p", pre))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, longEn, "code"))).toBe(false);

    const notranslate = doc.createElement("div");
    notranslate.className = "notranslate";
    doc.body.appendChild(notranslate);
    expect(shouldTranslateElement(makeTextElement(doc, longEn, "p", notranslate))).toBe(false);

    const quote = doc.createElement("blockquote");
    doc.body.appendChild(quote);
    const innerP = makeTextElement(doc, longEn, "p", quote);
    expect(shouldTranslateElement(quote)).toBe(false);
    expect(shouldTranslateElement(innerP)).toBe(true);

    const hiddenEl = makeTextElement(doc, longEn);
    hiddenEl.setAttribute("aria-hidden", "true");
    expect(shouldTranslateElement(hiddenEl)).toBe(false);

    expect(shouldTranslateElement(makeTextElement(doc, "Short"))).toBe(false);
    expect(shouldTranslateElement(makeTextElement(doc, "12345678"))).toBe(false);

    const pureChinese = makeTextElement(
      doc,
      "这是一个完全由中文组成的段落内容用于测试跳过规则",
    );
    expect(shouldTranslateElement(pureChinese, { targetLang: "Simplified Chinese" })).toBe(false);
    expect(shouldTranslateElement(pureChinese, { targetLang: "French" })).toBe(true);

    // Visually hidden (sr-only / clip / clip-path / 1px overflow hidden)
    const srOnly = makeTextElement(doc, "Repository navigation heading", "h2");
    srOnly.className = "sr-only";
    expect(shouldTranslateElement(srOnly)).toBe(false);

    const clipped = makeTextElement(doc, "Hidden visually clipped heading", "h2");
    expect(
      shouldTranslateElement(clipped, {
        getComputedStyle: () => ({
          display: "block",
          visibility: "visible",
          clip: "rect(0px, 0px, 0px, 0px)",
        }),
      }),
    ).toBe(false);
    expect(
      shouldTranslateElement(clipped, {
        getComputedStyle: () => ({
          display: "block",
          visibility: "visible",
          clipPath: "inset(50%)",
        }),
      }),
    ).toBe(false);
    expect(
      shouldTranslateElement(clipped, {
        getComputedStyle: () => ({
          display: "block",
          visibility: "visible",
          overflow: "hidden",
          width: "1px",
          height: "1px",
        }),
      }),
    ).toBe(false);

    // Navigation / breadcrumb / button-only list items
    const roleNav = doc.createElement("div");
    roleNav.setAttribute("role", "navigation");
    doc.body.appendChild(roleNav);
    expect(shouldTranslateElement(makeTextElement(doc, longEn, "p", roleNav))).toBe(false);

    const breadcrumb = doc.createElement("ol");
    breadcrumb.setAttribute("aria-label", "Breadcrumb");
    doc.body.appendChild(breadcrumb);
    expect(shouldTranslateElement(makeTextElement(doc, "JavaScript Guide", "li", breadcrumb))).toBe(false);

    const prevLi = doc.createElement("li");
    const prevLink = doc.createElement("a");
    prevLink.setAttribute("rel", "prev");
    prevLink.textContent = "Previous Article";
    prevLi.appendChild(prevLink);
    doc.body.appendChild(prevLi);
    expect(shouldTranslateElement(prevLi)).toBe(false);

    const controlLi = doc.createElement("li");
    const btn = doc.createElement("button");
    btn.textContent = "Notifications";
    controlLi.appendChild(btn);
    doc.body.appendChild(controlLi);
    expect(shouldTranslateElement(controlLi)).toBe(false);

    const proseLi = doc.createElement("li");
    proseLi.textContent = "Useful guide explaining browser extension permissions ";
    const inlineBtn = doc.createElement("button");
    inlineBtn.textContent = "Copy";
    proseLi.appendChild(inlineBtn);
    doc.body.appendChild(proseLi);
    expect(shouldTranslateElement(proseLi)).toBe(true);

    // GitHub-style <a type="button" data-component="Button"> action li + tooltip, breadcrumbs-bar, skip-to link
    const ghActionLi = doc.createElement("li");
    const ghBtnLink = doc.createElement("a");
    ghBtnLink.setAttribute("type", "button");
    ghBtnLink.setAttribute("data-component", "Button");
    ghBtnLink.textContent = "Star 15k";
    const tooltip = doc.createElement("span");
    tooltip.setAttribute("role", "tooltip");
    tooltip.setAttribute("aria-hidden", "true");
    tooltip.textContent = "You must be signed in to star a repository";
    ghActionLi.appendChild(ghBtnLink);
    ghActionLi.appendChild(tooltip);
    doc.body.appendChild(ghActionLi);
    expect(shouldTranslateElement(ghActionLi)).toBe(false);

    const breadcrumbsBar = doc.createElement("div");
    breadcrumbsBar.className = "breadcrumbs-bar";
    const crumbList = doc.createElement("ol");
    breadcrumbsBar.appendChild(crumbList);
    doc.body.appendChild(breadcrumbsBar);
    expect(shouldTranslateElement(makeTextElement(doc, "Introduction", "li", crumbList))).toBe(false);

    const skipLi = doc.createElement("li");
    const skipLink = doc.createElement("a");
    skipLink.setAttribute("href", "#content");
    skipLink.textContent = "Skip to main content";
    skipLi.appendChild(skipLink);
    doc.body.appendChild(skipLi);
    expect(shouldTranslateElement(skipLi)).toBe(false);

    // extractCleanText strips aria-hidden / tooltip / sr-only noise
    const headingWithHidden = doc.createElement("h2");
    const labelSpan = doc.createElement("span");
    labelSpan.textContent = "Releases";
    const counterSpan = doc.createElement("span");
    counterSpan.setAttribute("aria-hidden", "true");
    counterSpan.textContent = "170";
    const srCounter = doc.createElement("span");
    srCounter.className = "sr-only";
    srCounter.textContent = "(170)";
    headingWithHidden.appendChild(labelSpan);
    headingWithHidden.appendChild(counterSpan);
    headingWithHidden.appendChild(srCounter);
    expect(extractCleanText(headingWithHidden)).toBe("Releases");

    // Table cells: prose cells inside article/main qualify; short headers, filenames, relative times, and grid/file-list tables skip.
    const article = doc.createElement("article");
    const proseTable = doc.createElement("table");
    const proseRow = doc.createElement("tr");
    const proseTh = makeTextElement(doc, "JavaScript", "th", proseRow);
    const proseTd = makeTextElement(
      doc,
      "Object-oriented with dynamic properties added at runtime.",
      "td",
      proseRow,
    );
    const fileTd = makeTextElement(doc, "tsconfig.build.json", "td", proseRow);
    proseTable.appendChild(proseRow);
    article.appendChild(proseTable);

    const gridTable = doc.createElement("table");
    gridTable.setAttribute("role", "grid");
    const gridRow = doc.createElement("tr");
    const gridTd = makeTextElement(
      doc,
      "Clarify when requests are retried in the docs.",
      "td",
      gridRow,
    );
    gridTable.appendChild(gridRow);
    article.appendChild(gridTable);

    const dirTable = doc.createElement("table");
    const dirRow = doc.createElement("tr");
    const dirTd = makeTextElement(
      doc,
      "Clarify when requests are retried in the docs.",
      "td",
      dirRow,
    );
    const relTime = doc.createElement("relative-time");
    relTime.textContent = "2 weeks ago";
    dirRow.appendChild(relTime);
    dirTable.appendChild(dirRow);
    article.appendChild(dirTable);

    doc.body.appendChild(article);
    expect(shouldTranslateElement(proseTh)).toBe(false);
    expect(shouldTranslateElement(proseTd)).toBe(true);
    expect(shouldTranslateElement(fileTd)).toBe(false);
    expect(shouldTranslateElement(gridTd)).toBe(false);
    expect(shouldTranslateElement(dirTd)).toBe(false);

    // HN titleline outside <main> still qualifies.
    const titleLine = makeTextElement(
      doc,
      "Frontier AI arrives in laptop-sized open models",
      "span",
    );
    titleLine.className = "titleline";
    expect(shouldTranslateElement(titleLine)).toBe(true);
  });

  test("splitLongSegment splits >3000-char paragraphs losslessly at sentence boundaries", () => {
    expect(MAX_SEGMENT_CHARS).toBe(3000);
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
  });
});

describe("batch queue, renderer, single-config background & options offline tests", () => {
  test("protocol normalizes single AI config and rejects invalid values", () => {
    expect(normalizeConfig({})).toEqual({
      provider: "",
      model: "",
      apiKey: "",
      baseUrl: "",
      customThinkingMode: "auto",
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });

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
      targetLang: "Simplified Chinese",
      displayMode: "replace",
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
      (_, index) => `Long paragraph sentence ${index + 1} has enough words for splitting. `,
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
    expect(p.getAttribute("data-pi-trans-flex-row")).toBeNull();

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
    expect(flexLi.getAttribute("data-pi-trans-flex-row")).toBe("1");
    expect(flexLi.style.getPropertyValue("--pi-orig-lh")).toBe("45.76px");

    // Stale response dropped on disable.
    let resolvePending: ((v: any) => void) | null = null;
    const staleEl = makeTextElement(doc, "Stale paragraph should be dropped");
    const staleQueue = createBatchQueue({
      translateBatch: () => new Promise((r) => { resolvePending = r; }),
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
      concurrentQueue.enqueueElement(el, el.textContent, { priority: "normal" });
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
    expect(seenOrder.slice(0, 4).every((t) => t.startsWith("Viewport"))).toBe(true);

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
    await waitFor(() => timeline.includes("cached:缓存命中"), 1000, "cached fast-path render");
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
    await waitFor(() => streamed.includes("流式首段"), 1000, "streamed first item");
    expect(streamed).toEqual(["流式首段"]);
    finishStream?.(undefined);
    await streamFlush;
    expect(streamed).toEqual(["流式首段", "流式二段"]);
  });

  test("renderer measures computed typography before has-node, preserves original nodes, and prevents XSS", () => {
    const doc = createDomStub();
    const style = injectStyles(doc);
    expect(style).toBe(doc.getElementById(STYLE_ELEMENT_ID));
    expect(applyDisplayMode(doc, "replace")).toBe("replace");
    expect(doc.documentElement.getAttribute("data-pi-display-mode")).toBe("replace");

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

    const span = renderTranslation(p, extractCleanText(p), "译文 <img onerror=alert(1)>");
    expect(span?.children.length).toBe(0);
    expect(p.children[0]).toBe(link);
    expect(p.style.getPropertyValue("--pi-orig-fs")).toBe("20px");
    expect(
      doc.styleCalls.filter((c) => c.element === p).every((c) => c.hasNodeAtCall === null),
    ).toBe(true);
    expect(p.getAttribute("data-pi-trans-has-node")).toBe("1");
    expect(p.getAttribute("data-pi-trans-flex-row")).toBeNull();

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
    expect(flexLi.getAttribute("data-pi-trans-flex-row")).toBe("1");
    expect(flexLi.style.getPropertyValue("--pi-orig-lh")).toBe("45.76px");

    const banner = showErrorBanner(doc, {
      code: "MODEL_NOT_CONFIGURED",
      error: '<img src=x onerror=alert(1)>',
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
      makeTextElement(doc, `Paragraph number ${i} long enough to trigger batch.`);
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
      () => doc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null && !ctrl.isEnabled(),
    );
    expect(doc.documentElement.classList.contains(HIDDEN_CLASS)).toBe(false);
    ctrl.destroy();
  });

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
        contexts: ["page", "selection", "link"],
      },
    ]);

    await mock.listeners.menuClicked[0](
      { menuItemId: CONTEXT_MENU_IDS.TOGGLE },
      { id: 42 },
    );
    expect(mock.calls.tabMessages).toEqual([
      { tabId: 42, type: MESSAGE_TYPES.TOGGLE_TRANSLATE },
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
    mock.store.provider = "";
    mock.store.model = "";
    mock.store.apiKey = "";
    mock.store.baseUrl = "";
    const blocked = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Blocked"],
    });
    expect(blocked).toMatchObject({ ok: false, code: "MODEL_NOT_CONFIGURED" });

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
    expect(doc.getElementById("provider-picker")!.getAttribute("data-open")).toBe("true");
    const providerSearch = doc.getElementById("provider-picker-search")!;
    providerSearch.value = "deepseek";
    providerSearch.dispatchEvent({ type: "input" });
    const deepseekOpt = doc.querySelector('#provider-picker [data-option-value="deepseek"]')!;
    expect(deepseekOpt).not.toBeNull();
    deepseekOpt.click();
    expect(doc.getElementById("provider-picker")!.getAttribute("data-value")).toBe("deepseek");
    expect(doc.getElementById("provider-picker")!.getAttribute("data-open")).toBe("false");

    // Open custom model picker, search, and select deepseek-flash via Enter.
    const modelTrigger = doc.getElementById("model-picker-trigger")!;
    modelTrigger.click();
    const modelSearch = doc.getElementById("model-picker-search")!;
    modelSearch.value = "deepseek-flash";
    modelSearch.dispatchEvent({ type: "input" });
    modelSearch.dispatchEvent({ type: "keydown", key: "Enter" } as any);
    expect(doc.getElementById("model-picker")!.getAttribute("data-value")).toBe("deepseek-flash");

    doc.getElementById("apikey-input")!.value = "sk-deepseek-key";

    const testRes = await ctrl.testConnection();
    expect(testRes.ok).toBe(true);
    expect(doc.getElementById("test-result")!.textContent).toContain("你好，世界！");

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
    expect(doc.getElementById("provider-picker")!.getAttribute("data-value")).toBe("deepseek");
    expect(doc.getElementById("model-picker")!.getAttribute("data-value")).toBe("deepseek-flash");
    expect(ctrl.isBaseUrlExpanded()).toBe(false);

    // Inline custom model creation on built-in provider via search.
    modelTrigger.click();
    modelSearch.value = "deepseek-custom-preview";
    modelSearch.dispatchEvent({ type: "input" });
    const createOpt = doc.querySelector('#model-picker [data-custom-create="true"]')!;
    expect(createOpt).not.toBeNull();
    createOpt.click();
    expect(doc.getElementById("custom-model-input")!.hidden).toBe(false);
    expect(doc.getElementById("custom-model-input")!.value).toBe("deepseek-custom-preview");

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

    expect(validateAiConfig({}, { locale: "en" }).error).toContain("configure an AI provider");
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
    expect(doc.getElementById("ai-status-text")?.textContent ?? doc.getElementById("ai-status-pill")!.textContent).toContain("已就绪");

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
    expect(doc.getElementById("test-result")!.textContent).toContain("连接成功");

    // Save preferences -> switches to English immediately.
    const savedEn = await ctrl.savePreferences();
    expect(savedEn.ok).toBe(true);
    expect(ctrl.getLocale()).toBe("en");
    expect(doc.documentElement.getAttribute("lang")).toBe("en");
    expect((doc as any).title).toBe("Pi Pure Translator — Settings");
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("Save Settings");
    expect(doc.getElementById("test-connection-btn")!.textContent).toBe("Test Connection");
    expect(doc.getElementById("reset-config-btn")!.textContent).toBe("Discard Changes");
    expect(doc.getElementById("save-prefs-btn")!.textContent).toBe("Save Preferences");
    expect(doc.getElementById("prefs-status")!.textContent).toBe("Preferences saved");
    expect(doc.getElementById("ai-status-pill")!.textContent).toContain("Ready");
    expect(doc.getElementById("thinking-info")!.textContent).toContain("Lowest thinking level");
    expect(doc.getElementById("apikey-hint")!.textContent).toContain("Stored locally");

    // Provider picker updates label overrides and group labels in English.
    doc.getElementById("provider-picker-trigger")!.click();
    const zaiOpt = doc.querySelector('#provider-picker [data-option-value="zai-coding-cn"]')!;
    expect(zaiOpt.textContent).toContain("Z.AI Coding CN (Zhipu)");
    expect(doc.getElementById("provider-picker-search")!.getAttribute("placeholder")).toContain(
      "Search providers",
    );
    doc.getElementById("provider-picker-trigger")!.click();

    // Test connection sends locale: "en" and displays English error copy.
    await ctrl.testConnection();
    const secondTestMsg = mock.calls.backgroundMessages.at(-1);
    expect(secondTestMsg.locale).toBe("en");
    expect(doc.getElementById("test-result")!.textContent).toContain("Connection failed (AUTH_ERROR)");
    expect(doc.getElementById("test-result")!.textContent).toContain("Authentication failed");

    // Form validation errors render in English.
    doc.getElementById("apikey-input")!.value = "";
    const invalidSave = await ctrl.saveConfig();
    expect(invalidSave.ok).toBe(false);
    expect(invalidSave.error).toContain("Please enter an API Key");
    expect(doc.getElementById("config-error")!.textContent).toContain("Please enter an API Key");
    expect(doc.getElementById("test-result")!.textContent).toContain("Not saved:");

    // Switching back to Simplified Chinese re-localizes active errors.
    langZhRadio.click();
    await ctrl.savePreferences();
    expect(ctrl.getLocale()).toBe("zh-CN");
    expect(doc.documentElement.getAttribute("lang")).toBe("zh-CN");
    expect(doc.getElementById("config-error")!.textContent).toContain("请为服务商");
    expect(doc.getElementById("prefs-status")!.textContent).toBe("翻译偏好已保存");

    // External storage.onChanged sync switches locale automatically across all 8 languages,
    // and unknown legacy values fall back to Simplified Chinese.
    await mock.adapter.storage.set({ targetLang: "English" });
    expect(ctrl.getLocale()).toBe("en");
    expect(langEnRadio.checked).toBe(true);
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("Save Settings");

    await mock.adapter.storage.set({ targetLang: "Japanese" });
    expect(ctrl.getLocale()).toBe("ja");
    expect(doc.getElementById("target-lang-ja")!.checked).toBe(true);
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("設定を保存");

    await mock.adapter.storage.set({ targetLang: "Hindi" });
    expect(ctrl.getLocale()).toBe("hi");
    expect(doc.getElementById("target-lang-hi")!.checked).toBe(true);
    expect(doc.getElementById("save-config-btn")!.textContent).toBe("सेटिंग्स सहेजें");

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
      aiConfig: { provider: "deepseek", model: "deepseek-flash", apiKey: "", baseUrl: "" },
    });
    expect(zhRes.ok).toBe(false);
    expect(zhRes.error).toContain("请为服务商");

    // Explicit locale "en" localizes both validation and translator-service fallback errors.
    const enValidation = await msgHandler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      targetLang: "Simplified Chinese",
      locale: "en",
      aiConfig: { provider: "deepseek", model: "deepseek-flash", apiKey: "", baseUrl: "" },
    });
    expect(enValidation.ok).toBe(false);
    expect(enValidation.error).toContain("Please enter an API Key");

    const enFallback = await msgHandler({
      type: MESSAGE_TYPES.TEST_CONNECTION,
      targetLang: "Simplified Chinese",
      locale: "en",
      aiConfig: { provider: "deepseek", model: "deepseek-flash", apiKey: "sk-x", baseUrl: "" },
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
    doc.querySelector('#custom-thinking-picker [data-option-value="disabled-deepseek"]')!.click();
    const saved = await ctrl.saveConfig();
    expect(saved.ok).toBe(true);
    expect(mock.store.customThinkingMode).toBe("disabled-deepseek");
    expect(doc.getElementById("thinking-info")!.textContent).toContain("禁用思考");

    // Clear cache button resets displayed stats cleanly.
    const cleared = await ctrl.clearCache();
    expect(cleared.ok).toBe(true);
    expect(cacheStatsMeta.textContent).toContain("0 / 5000");
    expect(cacheStatus.textContent).toContain("已清空");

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
      displayMode: "bilingual",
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
        postMessage: (m: any) => clientHandlers.forEach((h) => h(m)),
        onMessage: (h: any) => { serverHandlers.push(h); return () => {}; },
        onDisconnect: (h: any) => { serverDisc.push(h); return () => {}; },
        disconnect: () => clientDisc.forEach((h) => h()),
      };
      const clientPort = {
        name,
        postMessage: (m: any) => serverHandlers.forEach((h) => h(m)),
        onMessage: (h: any) => { clientHandlers.push(h); return () => {}; },
        onDisconnect: (h: any) => { clientDisc.push(h); return () => {}; },
        disconnect: () => serverDisc.forEach((h) => h()),
      };
      connectListeners.forEach((h) => h(serverPort));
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
            items: items.map((item: any) => ({ id: item.id, t: `流译:${item.t}` })),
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

  test("regressions: char-limit spillover avoids 1-item batches, viewport wins after scroll, port recovers without hanging, and options UI handles openai-responses / dirty / clearCache", async () => {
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
      makeTextElement(scrollDoc, `Above viewport offscreen paragraph number ${i}.`),
    );
    const visibleEls = Array.from({ length: 5 }, (_, i) =>
      makeTextElement(scrollDoc, `Visible viewport paragraph right in view ${i}.`),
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
    await waitFor(() => receivedBatches.length >= 2, 1500, "scrolled viewport batches");
    expect(receivedBatches[0].every((t) => t.startsWith("Visible viewport"))).toBe(true);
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
              if (shouldThrow) throw new Error("Attempting to use a disconnected port object");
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
          staleDisconnectFns.forEach((fn) => fn());
          setTimeout(() => {
            activeClientHandlers.forEach((h) => {
              h({ requestId: msg.requestId, type: "ITEM", index: 0, text: "重连成功" });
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
      () => rp.querySelector(`.${TRANS_NODE_CLASS}`)?.textContent === "重连成功",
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
      translator: { async translateItems() { return { ok: true, items: [] }; } },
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

    // 6. options-app: openai (openai-responses) only shows auto + disabled-openai; returning to catalog model clears phantom dirty; early clearCache keeps persistent capacity.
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
    optDoc.querySelector('#custom-thinking-picker [data-option-value="disabled-deepseek"]')!.click();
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
            { id: "deepseek-flash", name: "DeepSeek Flash", contextWindow: 128000, maxTokens: 8192, isNew: false },
            { id: "deepseek-v4-next", name: "DeepSeek V4 Next", contextWindow: 256000, maxTokens: 16384, isNew: true },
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
                  { id: "deepseek-flash", name: "DeepSeek Flash", contextWindow: 128000, maxTokens: 8192 },
                  { id: "deepseek-v4-next", name: "DeepSeek V4 Next", contextWindow: 256000, maxTokens: 16384 },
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
                  { id: "llama3.3:70b", name: "llama3.3:70b", contextWindow: 131072, maxTokens: 0 },
                  { id: "qwen2.5:14b", name: "qwen2.5:14b", contextWindow: 32768, maxTokens: 0 },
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
    expect(options[0].getAttribute("data-option-value")).toBe("deepseek-v4-next");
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
    expect(doc2.getElementById("model-picker")!.getAttribute("data-value")).toBe(
      "qwen2.5:14b",
    );
    expect(fetchStatus2.textContent).toContain("已加载缓存的 2 个在线模型");

    // Built-in provider requiring Base URL (azure) auto-expands Base URL while keeping modelPicker visible and API key required.
    ctrl2.setProvider("azure");
    expect(ctrl2.isBaseUrlExpanded()).toBe(true);
    expect(doc2.getElementById("model-picker")!.hidden).toBe(false);
    doc2.getElementById("apikey-input")!.value = "az-secret";
    doc2.getElementById("baseurl-input")!.value = "";
    ctrl2.setModel("gpt-4o-mini");
    const azureMissingUrl = await ctrl2.saveConfig();
    expect(azureMissingUrl).toMatchObject({ ok: false, code: "INVALID_CONFIG" });
    doc2.getElementById("baseurl-input")!.value =
      "https://my-resource.openai.azure.com";
    const azureOk = await ctrl2.saveConfig();
    expect(azureOk.ok).toBe(true);
    expect(optMock.store.provider).toBe("azure");
    expect(optMock.store.baseUrl).toBe("https://my-resource.openai.azure.com");
    ctrl2.destroy();
  });

  test("8-language i18n parity: all locale tables match keys, align context menus, prefilter scripts cleanly, and localize runtime surfaces", async () => {
    expect(SUPPORTED_UI_LOCALES).toEqual([
      "zh-CN",
      "zh-TW",
      "en",
      "ja",
      "ko",
      "fr",
      "ru",
      "hi",
    ]);
    expect(TARGET_LANGUAGE_ENTRIES.map((entry) => entry.value)).toEqual([
      "Simplified Chinese",
      "Traditional Chinese",
      "English",
      "Japanese",
      "Korean",
      "French",
      "Russian",
      "Hindi",
    ]);

    for (const entry of TARGET_LANGUAGE_ENTRIES) {
      expect(resolveUiLocale(entry.value)).toBe(entry.locale);
      expect(resolveUiLocale(entry.nativeLabel)).toBe(entry.locale);
      expect(resolveSelectableTargetLang(entry.value)).toBe(entry.value);
    }

    const baseErrorKeys = Object.keys(ERROR_TEMPLATES["zh-CN"]).sort();
    const baseContentKeys = Object.keys(CONTENT_MESSAGES["zh-CN"]).sort();
    const baseChromeUiKeys = Object.keys(CHROME_UI_MESSAGES["zh-CN"]).sort();
    const baseOptionsKeys = Object.keys(OPTIONS_MESSAGES["zh-CN"]).sort();
    const baseThinkingModeKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].customThinkingModes,
    ).sort();
    const baseProviderGroupKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].providerGroups,
    ).sort();
    const baseCustomProviderKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].customProviders,
    ).sort();
    const baseUrlOverrideKeys = Object.keys(
      OPTIONS_MESSAGES["zh-CN"].providerBaseUrlOverrides,
    ).sort();

    for (const locale of SUPPORTED_UI_LOCALES) {
      const errors = ERROR_TEMPLATES[locale];
      const content = CONTENT_MESSAGES[locale];
      const chromeUi = CHROME_UI_MESSAGES[locale];
      const opts = OPTIONS_MESSAGES[locale];

      expect(Object.keys(errors).sort()).toEqual(baseErrorKeys);
      for (const fn of Object.values(errors)) {
        const rendered = fn({
          provider: "deepseek",
          label: "deepseek/deepseek-chat",
          detail: "401",
        });
        expect(typeof rendered).toBe("string");
        expect(rendered.trim().length).toBeGreaterThan(0);
      }

      expect(Object.keys(content).sort()).toEqual(baseContentKeys);
      for (const val of Object.values(content)) {
        expect(typeof val).toBe("string");
        expect(val.trim().length).toBeGreaterThan(0);
      }

      expect(Object.keys(chromeUi).sort()).toEqual(baseChromeUiKeys);
      expect(opts.guideMenuItem).toBe(chromeUi.contextMenuToggle);
      expect(opts.guideMockItem).toBe(chromeUi.contextMenuToggle);

      expect(Object.keys(opts).sort()).toEqual(baseOptionsKeys);
      expect(Object.keys(opts.customThinkingModes).sort()).toEqual(
        baseThinkingModeKeys,
      );
      expect(Object.keys(opts.providerGroups).sort()).toEqual(
        baseProviderGroupKeys,
      );
      expect(Object.keys(opts.customProviders).sort()).toEqual(
        baseCustomProviderKeys,
      );
      expect(Object.keys(opts.providerBaseUrlOverrides).sort()).toEqual(
        baseUrlOverrideKeys,
      );

      // Non-CJK locales must not leak Han characters in settings copy (except the English demo source and native language list).
      if (["en", "ko", "fr", "ru", "hi"].includes(locale)) {
        for (const [key, value] of Object.entries(opts)) {
          if (key === "modeBilingualDemoOrig" || key === "targetLangHelp") {
            continue;
          }
          if (typeof value === "string") {
            expect(/[\u4e00-\u9fff]/.test(value)).toBe(false);
          }
        }
      }
    }

    // Multi-script DOM prefilter: distinguishes SC vs TC, Japanese, Korean, Russian, and Hindi cleanly.
    const doc = createDomStub();
    const simpZh = makeTextElement(
      doc,
      "这是一个完全由简体中文组成的段落内容用于测试跳过规则",
    );
    const tradZh = makeTextElement(
      doc,
      "這是一個完全由繁體中文組成的段落內容用於測試跳過規則",
    );
    const jaPara = makeTextElement(
      doc,
      "これは日本語の段落テストです。翻訳を自動的にスキップします。",
    );
    const koPara = makeTextElement(
      doc,
      "이것은 한국어 문단 테스트입니다. 번역을 자동으로 건너뜁니다.",
    );
    const ruPara = makeTextElement(
      doc,
      "Это тестовый абзац на русском языке для проверки фильтра пропуска.",
    );
    const ukPara = makeTextElement(
      doc,
      "Це тестовий абзац українською мовою, який містить специфічні літери.",
    );
    const hiPara = makeTextElement(
      doc,
      "यह हिंदी भाषा का एक परीक्षण अनुच्छेद है जो स्वचालित रूप से छोड़ा जाएगा।",
    );
    const frPara = makeTextElement(
      doc,
      "Ceci est un paragraphe de test en français qui reste géré par le modèle.",
    );

    expect(shouldTranslateElement(simpZh, { targetLang: "Simplified Chinese" })).toBe(false);
    expect(shouldTranslateElement(simpZh, { targetLang: "Traditional Chinese" })).toBe(true);
    expect(shouldTranslateElement(tradZh, { targetLang: "Traditional Chinese" })).toBe(false);
    expect(shouldTranslateElement(tradZh, { targetLang: "Simplified Chinese" })).toBe(true);
    expect(shouldTranslateElement(jaPara, { targetLang: "Japanese" })).toBe(false);
    expect(shouldTranslateElement(jaPara, { targetLang: "Simplified Chinese" })).toBe(true);
    expect(shouldTranslateElement(jaPara, { targetLang: "Traditional Chinese" })).toBe(true);
    expect(shouldTranslateElement(simpZh, { targetLang: "Japanese" })).toBe(true);
    expect(shouldTranslateElement(koPara, { targetLang: "Korean" })).toBe(false);
    expect(shouldTranslateElement(koPara, { targetLang: "English" })).toBe(true);
    expect(shouldTranslateElement(ruPara, { targetLang: "Russian" })).toBe(false);
    expect(shouldTranslateElement(ukPara, { targetLang: "Russian" })).toBe(true);
    expect(shouldTranslateElement(ruPara, { targetLang: "English" })).toBe(true);
    expect(shouldTranslateElement(hiPara, { targetLang: "Hindi" })).toBe(false);
    expect(shouldTranslateElement(hiPara, { targetLang: "English" })).toBe(true);
    expect(shouldTranslateElement(frPara, { targetLang: "French" })).toBe(true);

    // splitLongSegment honors Hindi Devanagari danda sentence boundary.
    const hiSentence = "यह हिंदी का एक लंबा वाक्य है। ";
    const longHi = hiSentence.repeat(140);
    const hiChunks = splitLongSegment(longHi, 3000);
    expect(hiChunks.length).toBeGreaterThan(1);
    expect(hiChunks.join("")).toBe(longHi);
    expect(hiChunks[0].trimEnd().endsWith("।")).toBe(true);

    // Background-app dynamically localizes context menu, action title, and TRANSLATE_BATCH errors.
    const bgMock = createMockAdapter({
      provider: "",
      model: "",
      apiKey: "",
      baseUrl: "",
      targetLang: "Japanese",
      displayMode: "bilingual",
    });
    const bg = initBackgroundApp(bgMock.adapter);
    await bgMock.listeners.installed[0]();
    expect(bgMock.calls.menuSetups[0][0].title).toBe("翻訳 / 原文");
    expect(bgMock.calls.actionTitles[0]).toBe("Pi Pure Translator — 設定を開く");

    const jaErr = await bgMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(jaErr.ok).toBe(false);
    expect(jaErr.code).toBe("MODEL_NOT_CONFIGURED");
    expect(jaErr.error).toContain("プロバイダーとモデル");

    await bgMock.adapter.storage.set({ targetLang: "French" });
    await waitFor(() => bgMock.calls.menuUpdates.length >= 1);
    expect(bgMock.calls.menuUpdates.at(-1)).toEqual({
      id: CONTEXT_MENU_IDS.TOGGLE,
      title: "Traduire / Original",
    });
    expect(bgMock.calls.actionTitles.at(-1)).toBe(
      "Pi Pure Translator — Ouvrir les paramètres",
    );

    const frErr = await bgMock.listeners.message[0]({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(frErr.ok).toBe(false);
    expect(frErr.error).toContain("fournisseur et un modèle IA");
    bg.destroy();

    // Content-app & renderer localize in-page error banner based on configured targetLang.
    const contentDoc = createDomStub();
    makeTextElement(contentDoc, "A long enough English paragraph to trigger translation.");
    const contentMock = createMockAdapter(
      { targetLang: "Korean" },
      {
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TRANSLATE_BATCH) {
            return {
              ok: false,
              code: "MODEL_NOT_CONFIGURED",
              error: ERROR_TEMPLATES.ko.modelNotConfigured(),
            };
          }
          return { ok: true };
        },
      },
    );
    const contentCtrl = initContentApp(contentMock.adapter, contentDoc);
    await contentCtrl.ready;
    contentCtrl.toggle();
    await waitFor(
      () => contentDoc.querySelector(`.${ERROR_BANNER_CLASS}`) !== null,
    );
    const koBannerText = contentDoc.querySelector(`.${ERROR_BANNER_CLASS}`)!.textContent;
    expect(koBannerText).toContain("Pi 웹 번역 일시 중지됨");
    expect(koBannerText).toContain("설정 열기");
    expect(koBannerText).toContain("닫기");
    contentCtrl.destroy();
  });
});
