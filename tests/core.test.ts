import { describe, expect, test } from "bun:test";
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
import { initOptionsApp } from "../extension/core/options-app.js";
import {
  CUSTOM_PROVIDERS,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  FATAL_ERROR_CODES,
  MESSAGE_TYPES,
  normalizeConfig,
  validateProfile,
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
    profiles: [],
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

describe("batch queue, renderer, multi-profile background & options offline tests", () => {
  test("protocol normalizes multi-profile config and rejects invalid profiles", () => {
    expect(normalizeConfig({})).toEqual({
      activeProfileId: "",
      profiles: [],
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });

    const normalized = normalizeConfig({
      activeProfileId: "missing-id",
      profiles: [
        {
          id: "p1",
          name: "DeepSeek",
          provider: "deepseek",
          model: "deepseek-flash",
          apiKey: "sk-1",
          baseUrl: "",
        },
      ],
      displayMode: "replace",
    });
    expect(normalized.activeProfileId).toBe("");
    expect(normalized.profiles.length).toBe(1);
    expect(normalized.displayMode).toBe("replace");

    expect(validateTranslateConfig(normalized)).toMatchObject({
      ok: false,
      code: "PROFILE_NOT_CONFIGURED",
    });
    expect(
      validateTranslateConfig({ ...normalized, activeProfileId: "p1" }).ok,
    ).toBe(true);
    expect(
      validateProfile({
        id: "p2",
        name: "Bad URL",
        provider: CUSTOM_PROVIDERS.OPENAI,
        model: "m1",
        apiKey: "",
        baseUrl: "ftp://invalid",
      }),
    ).toMatchObject({ ok: false, code: "INVALID_PROFILE" });
  });

  test("batch queue aggregates 20 items / 3000 chars / 180ms, reassembles >3000-char chunks, and guards stale responses", async () => {
    expect(BATCH_MAX_ITEMS).toBe(20);
    expect(BATCH_MAX_CHARS).toBe(3000);
    expect(BATCH_DELAY_MS).toBe(180);
    expect(INTERSECTION_ROOT_MARGIN).toBe("450px 0px");
    expect(MUTATION_DEBOUNCE_MS).toBe(450);
    expect(FATAL_ERROR_CODES.has("PROFILE_NOT_CONFIGURED")).toBe(true);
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

    const banner = showErrorBanner(doc, {
      code: "PROFILE_NOT_CONFIGURED",
      error: '<img src=x onerror=alert(1)>',
      fatal: true,
    });
    expect(banner?.textContent).toContain("PROFILE_NOT_CONFIGURED");
    expect(doc.querySelectorAll("img").length).toBe(0);
    clearErrorBanner(doc);
    expect(doc.querySelector(`.${ERROR_BANNER_CLASS}`)).toBeNull();
  });

  test("content-app circuit-breaks on fatal PROFILE_NOT_CONFIGURED and preserves translated text", async () => {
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
              code: "PROFILE_NOT_CONFIGURED",
              error: "请先在扩展设置页添加并选择一个翻译配置（Profile）",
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

  test("background-app builds right-click profile switcher, switches activeProfileId, and reads latest profile per batch", async () => {
    const profileA = {
      id: "prof-a",
      name: "DeepSeek Fast",
      provider: "deepseek",
      model: "deepseek-flash",
      apiKey: "sk-a",
      baseUrl: "",
    };
    const profileB = {
      id: "prof-b",
      name: "Custom Local",
      provider: CUSTOM_PROVIDERS.OPENAI,
      model: "qwen2.5:14b",
      apiKey: "",
      baseUrl: "http://127.0.0.1:11434/v1",
    };

    const mock = createMockAdapter({
      activeProfileId: "prof-a",
      profiles: [profileA, profileB],
      targetLang: "Simplified Chinese",
      displayMode: "bilingual",
    });

    const seenProfiles: string[] = [];
    const background = initBackgroundApp(mock.adapter, {
      translator: {
        async translateItems({ profile, items }) {
          seenProfiles.push(`${profile.id}:${profile.provider}/${profile.model}`);
          return {
            ok: true,
            thinkingLevel: "off",
            api: "openai-completions",
            items: items.map((item) => ({ id: item.id, t: `[${profile.name}] ${item.t}` })),
          };
        },
      },
    });

    await mock.listeners.installed[0]();
    const menuIds = mock.calls.menuSetups[0].map((item: any) => item.id);
    expect(menuIds).toContain(CONTEXT_MENU_IDS.PROFILES_ROOT);
    expect(menuIds).toContain(`${CONTEXT_MENU_IDS.PROFILE_PREFIX}prof-a`);
    expect(menuIds).toContain(`${CONTEXT_MENU_IDS.PROFILE_PREFIX}prof-b`);

    // Translate with Profile A.
    const msgHandler = mock.listeners.message[0];
    const resA = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(resA.ok).toBe(true);
    expect(resA.translations).toEqual(["[DeepSeek Fast] Hello world"]);

    // Switch profile via right-click context menu!
    const setupsBefore = mock.calls.menuSetups.length;
    await mock.listeners.menuClicked[0](
      { menuItemId: `${CONTEXT_MENU_IDS.PROFILE_PREFIX}prof-b` },
      { id: 10 },
    );
    expect(mock.store.activeProfileId).toBe("prof-b");
    expect(mock.calls.menuSetups.length).toBeGreaterThan(setupsBefore);

    // Next batch immediately picks up Profile B!
    const resB = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Hello world"],
    });
    expect(resB.ok).toBe(true);
    expect(resB.translations).toEqual(["[Custom Local] Hello world"]);
    expect(seenProfiles).toEqual([
      "prof-a:deepseek/deepseek-flash",
      "prof-b:custom-openai/qwen2.5:14b",
    ]);

    // TEST_PROFILE runs live connectivity test cleanly.
    const ping = await msgHandler({
      type: MESSAGE_TYPES.TEST_PROFILE,
      profile: profileA,
      targetLang: "Simplified Chinese",
    });
    expect(ping.ok).toBe(true);
    expect(ping.sample).toBe("[DeepSeek Fast] Hello, world!");

    // Clearing active profile blocks translation with PROFILE_NOT_CONFIGURED.
    mock.store.activeProfileId = "";
    const blocked = await msgHandler({
      type: MESSAGE_TYPES.TRANSLATE_BATCH,
      texts: ["Blocked"],
    });
    expect(blocked).toMatchObject({ ok: false, code: "PROFILE_NOT_CONFIGURED" });

    background.destroy();
  });

  test("options-app manages multi-profile CRUD, activation, testing, and preference sync", async () => {
    const mock = createMockAdapter(
      {
        activeProfileId: "",
        profiles: [],
        targetLang: "Simplified Chinese",
        displayMode: "bilingual",
      },
      {
        extensionVersion: "0.1.0",
        sendToBackground: async (msg: any) => {
          if (msg.type === MESSAGE_TYPES.TEST_PROFILE) {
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

    expect(doc.getElementById("ext-version-badge")!.textContent).toBe("v0.1.0");
    expect(doc.getElementById("active-profile-pill")!.dataset.tone).toBe("warn");

    // Save blocked when fields missing.
    const badSave = await ctrl.saveProfile();
    expect(badSave.ok).toBe(false);

    // Create Profile 1 (DeepSeek).
    doc.getElementById("profile-name-input")!.value = "DeepSeek 主力";
    doc.getElementById("profile-provider-select")!.value = "deepseek";
    doc.getElementById("profile-provider-select")!.dispatchEvent({ type: "change" });
    doc.getElementById("profile-model-select")!.value = "deepseek-flash";
    doc.getElementById("profile-apikey-input")!.value = "sk-deepseek-key";

    const testRes = await ctrl.testProfile();
    expect(testRes.ok).toBe(true);
    expect(doc.getElementById("test-profile-result")!.textContent).toContain("你好，世界！");

    const saved1 = await ctrl.saveProfile();
    expect(saved1.ok).toBe(true);
    expect(mock.store.profiles.length).toBe(1);
    expect(mock.store.activeProfileId).toBe(saved1.profile.id);
    expect(doc.getElementById("active-profile-pill")!.dataset.tone).toBe("ok");

    // Create Profile 2 (Custom Ollama, keyless).
    ctrl.resetEditorToNew();
    doc.getElementById("profile-name-input")!.value = "Local Ollama";
    doc.getElementById("profile-provider-select")!.value = CUSTOM_PROVIDERS.OPENAI;
    doc.getElementById("profile-provider-select")!.dispatchEvent({ type: "change" });
    doc.getElementById("profile-custom-model-input")!.value = "qwen2.5:14b";
    doc.getElementById("profile-baseurl-input")!.value = "http://127.0.0.1:11434/v1";
    const saved2 = await ctrl.saveProfile();
    expect(saved2.ok).toBe(true);
    expect(mock.store.profiles.length).toBe(2);
    expect(mock.store.activeProfileId).toBe(saved2.profile.id);

    // Switch back to Profile 1.
    await ctrl.activateProfile(saved1.profile.id);
    expect(mock.store.activeProfileId).toBe(saved1.profile.id);

    // Deleting active Profile 1 clears activeProfileId (no silent switch to Profile 2!).
    await ctrl.deleteProfile(saved1.profile.id);
    expect(mock.store.profiles.length).toBe(1);
    expect(mock.store.activeProfileId).toBe("");
    expect(doc.getElementById("active-profile-pill")!.dataset.tone).toBe("warn");

    // Global preferences save.
    doc.getElementById("display-mode-replace")!.checked = true;
    doc.getElementById("display-mode-bilingual")!.checked = false;
    doc.getElementById("target-lang-input")!.value = "Japanese";
    const prefsRes = await ctrl.savePreferences();
    expect(prefsRes.ok).toBe(true);
    expect(mock.store.displayMode).toBe(DISPLAY_MODES.REPLACE);
    expect(mock.store.targetLang).toBe("Japanese");

    ctrl.destroy();
  });
});
