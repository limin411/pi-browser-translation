import { describe, expect, test } from "bun:test";
import { getOptionsMessages } from "../extension/core/i18n-options.js";
import { initOptionsApp } from "../extension/core/options-app.js";
import { createMockAdapter, waitFor } from "./fixtures/mock-adapter.ts";
import { createOptionsDomStub } from "./fixtures/options-dom-stub.ts";

const zh = getOptionsMessages("zh-CN");
const en = getOptionsMessages("en");

function baseConfig(overrides: Record<string, unknown> = {}) {
  return {
    provider: "deepseek",
    model: "deepseek-flash",
    apiKey: "sk-test",
    baseUrl: "",
    targetLang: "Simplified Chinese",
    ttsEnabled: true,
    ttsBaseUrl: "https://tts.example/v1",
    ttsApiKey: "sk-tts",
    ttsModel: "tts-1",
    ttsVoice: "alloy",
    ttsSpeed: 1,
    ...overrides,
  };
}

function dispatchBeforeUnload(doc: any) {
  const event: any = {
    type: "beforeunload",
    defaultPrevented: false,
  };
  const result = doc.defaultView.dispatchEvent(event);
  return { event, result };
}

function setSelectionMode(doc: any, mode: "fast" | "study") {
  const fast = doc.getElementById("selection-mode-fast") as any;
  const study = doc.getElementById("selection-mode-study") as any;
  fast.checked = mode === "fast";
  study.checked = mode === "study";
  const target = mode === "fast" ? fast : study;
  target.dispatchEvent({ type: "change", bubbles: true });
}

function setTtsSpeed(doc: any, value: "0.75" | "1" | "1.25" | "1.5") {
  const values = ["0.75", "1", "1.25", "1.5"] as const;
  const prefixes = ["075", "100", "125", "150"] as const;
  let changed: any = null;
  for (let i = 0; i < values.length; i += 1) {
    const input = doc.getElementById(`tts-speed-${prefixes[i]}`) as any;
    input.checked = values[i] === value;
    if (values[i] === value) changed = input;
  }
  changed.dispatchEvent({ type: "change", bubbles: true });
}

function selectTargetLang(doc: any, value: string) {
  doc.getElementById("target-lang-picker-trigger").click();
  const option = doc.querySelector(
    `#target-lang-picker [data-option-value="${value}"]`,
  ) as any;
  expect(option).not.toBeNull();
  option.click();
}

function recordShortcut(
  input: any,
  init: {
    code: string;
    key: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
  },
) {
  input.click();
  input.dispatchEvent({
    type: "keydown",
    bubbles: true,
    ...init,
  });
}

function allDirtyIndicators(doc: any) {
  return {
    badges: {
      ai: doc.getElementById("config-dirty-badge") as any,
      preferences: doc.getElementById("prefs-dirty-badge") as any,
      tts: doc.getElementById("tts-dirty-badge") as any,
      shortcuts: doc.getElementById("shortcuts-dirty-badge") as any,
    },
    dots: {
      ai: doc.getElementById("tab-ai-dirty-dot") as any,
      preferences: doc.getElementById("tab-preferences-dirty-dot") as any,
      tts: doc.getElementById("tab-tts-dirty-dot") as any,
      shortcuts: doc.getElementById("tab-shortcuts-dirty-dot") as any,
    },
  };
}

function expectClean(
  doc: any,
  sections: Array<"ai" | "preferences" | "tts" | "shortcuts">,
) {
  const { badges, dots } = allDirtyIndicators(doc);
  for (const section of sections) {
    expect(badges[section].hidden).toBe(true);
    expect(dots[section].hidden).toBe(true);
    const tab = doc.getElementById(`tab-${section}`) as any;
    expect(tab.getAttribute("aria-label")).toBeNull();
  }
}

describe("options-app unsaved settings protection", () => {
  test("tracks preferences dirty state, renders badges/dots, discards changes, and guards beforeunload", async () => {
    const mock = createMockAdapter(baseConfig());
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;

    const prefsBadge = doc.getElementById("prefs-dirty-badge") as any;
    const prefsDot = doc.getElementById("tab-preferences-dirty-dot") as any;
    const resetPrefsBtn = doc.getElementById("reset-prefs-btn") as any;
    const study = doc.getElementById("selection-mode-study") as any;
    const dictionary = doc.getElementById("dictionary-enabled-input") as any;

    expectClean(doc, ["ai", "preferences", "tts", "shortcuts"]);
    expect(ctrl.hasUnsavedChanges()).toBe(false);
    expect(ctrl.getDirtySections()).toEqual({
      ai: false,
      preferences: false,
      tts: false,
      shortcuts: false,
    });
    expect(resetPrefsBtn.disabled).toBe(true);
    expect(doc.getElementById("prefs-dirty-badge")!.textContent).toBe(
      zh.dirtyBadge,
    );
    expect(doc.getElementById("site-rules-autosave-hint")!.textContent).toBe(
      zh.siteRulesAutoSaveHint,
    );
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    ctrl.switchSection("preferences");
    setSelectionMode(doc, "study");
    expect(prefsBadge.hidden).toBe(false);
    expect(prefsDot.hidden).toBe(false);
    expect(resetPrefsBtn.disabled).toBe(false);
    expect(ctrl.hasUnsavedChanges()).toBe(true);
    expect(ctrl.getDirtySections()).toEqual({
      ai: false,
      preferences: true,
      tts: false,
      shortcuts: false,
    });
    expect(
      doc.getElementById("tab-preferences")!.getAttribute("aria-label"),
    ).toBe(`${zh.navPreferences} — ${zh.dirtyBadge}`);
    expectClean(doc, ["ai", "tts", "shortcuts"]);
    const unload = dispatchBeforeUnload(doc);
    expect(unload.event.defaultPrevented).toBe(true);
    expect(unload.event.returnValue).toBe("");
    expect(unload.result).toBe(false);

    // Switching tabs preserves drafts and does not clear the dirty indicator.
    ctrl.switchSection("tts");
    expect(prefsBadge.hidden).toBe(false);
    expect(study.checked).toBe(true);

    // Reverting the edit clears the dirty state and unload guard again.
    setSelectionMode(doc, "fast");
    expect(prefsBadge.hidden).toBe(true);
    expect(prefsDot.hidden).toBe(true);
    expect(resetPrefsBtn.disabled).toBe(true);
    expect(ctrl.hasUnsavedChanges()).toBe(false);
    expect(
      doc.getElementById("tab-preferences")!.getAttribute("aria-label"),
    ).toBeNull();
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Dictionary toggle and target language both participate in dirty tracking;
    // "Discard Changes" restores the saved values and clears feedback.
    dictionary.checked = false;
    dictionary.dispatchEvent({ type: "change", bubbles: true });
    expect(prefsBadge.hidden).toBe(false);
    resetPrefsBtn.click();
    expect(dictionary.checked).toBe(true);
    expect(prefsBadge.hidden).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    selectTargetLang(doc, "English");
    expect(prefsBadge.hidden).toBe(false);
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("English");
    resetPrefsBtn.click();
    expect(
      doc.getElementById("target-lang-picker")!.getAttribute("data-value"),
    ).toBe("Simplified Chinese");
    expect(prefsBadge.hidden).toBe(true);

    // Saving clears the dirty state, persists, and re-renders localized indicators.
    selectTargetLang(doc, "English");
    expect(prefsBadge.hidden).toBe(false);
    const saveRes = await ctrl.savePreferences();
    expect(saveRes.ok).toBe(true);
    expect(mock.store.targetLang).toBe("English");
    await waitFor(
      () => doc.documentElement.getAttribute("lang") === "en",
      500,
      "options locale switch",
    );
    expectClean(doc, ["preferences"]);
    expect(resetPrefsBtn.disabled).toBe(true);
    expect(doc.getElementById("prefs-dirty-badge")!.textContent).toBe(
      en.dirtyBadge,
    );
    expect(doc.getElementById("site-rules-autosave-hint")!.textContent).toBe(
      en.siteRulesAutoSaveHint,
    );
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Localized dirty tab labels update immediately when editing again.
    setSelectionMode(doc, "study");
    expect(
      doc.getElementById("tab-preferences")!.getAttribute("aria-label"),
    ).toBe(`${en.navPreferences} — ${en.dirtyBadge}`);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);

    // Destroying the app removes the beforeunload guard.
    ctrl.destroy();
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();
  });

  test("keeps per-site rule lists immediately saved and outside the unsaved-preferences state", async () => {
    const mock = createMockAdapter(
      baseConfig({ autoTranslateAllowlist: [], autoTranslateBlocklist: [] }),
    );
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.switchSection("preferences");

    const prefsBadge = doc.getElementById("prefs-dirty-badge") as any;
    const prefsDot = doc.getElementById("tab-preferences-dirty-dot") as any;
    const resetPrefsBtn = doc.getElementById("reset-prefs-btn") as any;
    const allowInput = doc.getElementById("site-allow-input") as any;
    const allowBtn = doc.getElementById("site-allow-add-btn") as any;
    const blockInput = doc.getElementById("site-block-input") as any;
    const blockBtn = doc.getElementById("site-block-add-btn") as any;
    const study = doc.getElementById("selection-mode-study") as any;
    const fast = doc.getElementById("selection-mode-fast") as any;
    const dictionary = doc.getElementById("dictionary-enabled-input") as any;

    // Adding a rule auto-saves without creating unsaved preference state.
    allowInput.value = "https://docs.example.com/path";
    allowBtn.click();
    await waitFor(
      () =>
        (mock.store.autoTranslateAllowlist ?? []).includes("docs.example.com"),
      500,
      "allow rule auto-save",
    );
    expect(prefsBadge.hidden).toBe(true);
    expect(prefsDot.hidden).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Adding a block rule while preferences are dirty keeps the dirty state,
    // and discarding preferences must not discard the auto-saved rule lists.
    setSelectionMode(doc, "study");
    expect(prefsBadge.hidden).toBe(false);
    blockInput.value = "never.example.org";
    blockBtn.click();
    await waitFor(
      () =>
        (mock.store.autoTranslateBlocklist ?? []).includes("never.example.org"),
      500,
      "block rule auto-save",
    );
    expect(prefsBadge.hidden).toBe(false);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);

    resetPrefsBtn.click();
    expect(study.checked).toBe(false);
    expect(fast.checked).toBe(true);
    expect(prefsBadge.hidden).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();
    expect(doc.getElementById("site-allow-list")!.textContent).toContain(
      "docs.example.com",
    );
    expect(doc.getElementById("site-block-list")!.textContent).toContain(
      "never.example.org",
    );
    expect(mock.store.autoTranslateAllowlist).toContain("docs.example.com");
    expect(mock.store.autoTranslateBlocklist).toContain("never.example.org");

    // External rule-list updates refresh the lists even while preferences are dirty.
    setSelectionMode(doc, "study");
    await mock.adapter.storage.set({
      autoTranslateAllowlist: ["external.example.com"],
    });
    await waitFor(
      () =>
        doc
          .getElementById("site-allow-list")!
          .textContent.includes("external.example.com"),
      500,
      "external site rule refresh",
    );
    expect(study.checked).toBe(true);
    expect(prefsBadge.hidden).toBe(false);

    resetPrefsBtn.click();
    expect(prefsBadge.hidden).toBe(true);

    // Clean preferences follow external core updates.
    await mock.adapter.storage.set({
      selectionMode: "study",
      dictionaryEnabled: false,
    });
    await waitFor(
      () => study.checked === true && dictionary.checked === false,
      500,
      "external preferences sync",
    );
    expect(prefsBadge.hidden).toBe(true);

    // Dirty preferences are not overwritten by external core updates.
    setSelectionMode(doc, "fast");
    dictionary.checked = true;
    dictionary.dispatchEvent({ type: "change", bubbles: true });
    expect(prefsBadge.hidden).toBe(false);
    await mock.adapter.storage.set({
      selectionMode: "study",
      dictionaryEnabled: false,
    });
    expect(fast.checked).toBe(true);
    expect(study.checked).toBe(false);
    expect(dictionary.checked).toBe(true);
    expect(prefsBadge.hidden).toBe(false);

    // External target language change still updates UI locale without replacing drafts.
    await mock.adapter.storage.set({ targetLang: "English" });
    await waitFor(
      () => doc.documentElement.getAttribute("lang") === "en",
      500,
      "external locale update",
    );
    expect(fast.checked).toBe(true);
    expect(prefsBadge.hidden).toBe(false);
    expect(
      doc.getElementById("tab-preferences")!.getAttribute("aria-label"),
    ).toBe(`${en.navPreferences} — ${en.dirtyBadge}`);

    resetPrefsBtn.click();
    expect(fast.checked).toBe(false);
    expect(study.checked).toBe(true);
    expect(dictionary.checked).toBe(false);
    expect(prefsBadge.hidden).toBe(true);

    ctrl.destroy();
  });

  test("tracks TTS unsaved changes, supports discard/save, and preserves dirty drafts against external updates", async () => {
    const mock = createMockAdapter(baseConfig());
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.switchSection("tts");

    const badge = doc.getElementById("tts-dirty-badge") as any;
    const dot = doc.getElementById("tab-tts-dirty-dot") as any;
    const resetBtn = doc.getElementById("reset-tts-btn") as any;
    const voice = doc.getElementById("tts-voice-input") as any;
    const model = doc.getElementById("tts-model-input") as any;
    const enabled = doc.getElementById("tts-enabled-input") as any;
    const panel = doc.getElementById("tts-panel") as any;
    const status = doc.getElementById("tts-status") as any;

    expectClean(doc, ["tts"]);
    expect(resetBtn.disabled).toBe(true);

    // Speed change marks TTS dirty; discard restores the saved preset.
    setTtsSpeed(doc, "1.25");
    expect(badge.hidden).toBe(false);
    expect(dot.hidden).toBe(false);
    expect(resetBtn.disabled).toBe(false);
    expect(doc.getElementById("tab-tts")!.getAttribute("aria-label")).toBe(
      `${zh.navTts} — ${zh.dirtyBadge}`,
    );
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);

    resetBtn.click();
    expect((doc.getElementById("tts-speed-100") as any).checked).toBe(true);
    expect((doc.getElementById("tts-speed-125") as any).checked).toBe(false);
    expect(badge.hidden).toBe(true);
    expect(dot.hidden).toBe(true);
    expect(resetBtn.disabled).toBe(true);
    expect(status.textContent).toBe("");
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Fill-from-AI edits fields and marks dirty.
    doc.getElementById("tts-fill-from-ai-btn").click();
    expect(doc.getElementById("tts-apikey-input").value).toBe("sk-test");
    expect(badge.hidden).toBe(false);
    resetBtn.click();
    expect(voice.value).toBe("alloy");
    expect(badge.hidden).toBe(true);

    // External TTS updates must not overwrite a dirty draft.
    voice.value = "nova";
    voice.dispatchEvent({ type: "input", bubbles: true });
    expect(badge.hidden).toBe(false);
    await mock.adapter.storage.set({
      ttsVoice: "external-voice",
      ttsModel: "external-model",
      ttsSpeed: 1.5,
    });
    expect(voice.value).toBe("nova");
    expect(model.value).toBe("tts-1");
    expect((doc.getElementById("tts-speed-100") as any).checked).toBe(true);
    expect(badge.hidden).toBe(false);

    // Saving normalizes the draft and clears dirty state.
    const saveRes = await ctrl.saveTtsConfig();
    expect(saveRes.ok).toBe(true);
    expect(mock.store.ttsVoice).toBe("nova");
    expect(mock.store.ttsModel).toBe("tts-1");
    expect(mock.store.ttsSpeed).toBe(1);
    expect(badge.hidden).toBe(true);
    expect(dot.hidden).toBe(true);
    expect(resetBtn.disabled).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Toggling disabled while hidden endpoint fields were edited: saving the
    // disabled state preserves stored credentials and clears dirty state.
    voice.value = "hidden-edit";
    voice.dispatchEvent({ type: "input", bubbles: true });
    expect(badge.hidden).toBe(false);
    enabled.checked = false;
    enabled.dispatchEvent({ type: "change", bubbles: true });
    expect(panel.hidden).toBe(true);
    expect(badge.hidden).toBe(false);
    const offRes = await ctrl.saveTtsConfig();
    expect(offRes.ok).toBe(true);
    expect(mock.store.ttsEnabled).toBe(false);
    expect(mock.store.ttsVoice).toBe("nova");
    expect(badge.hidden).toBe(true);
    expect(dot.hidden).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Clean TTS state follows external updates.
    await mock.adapter.storage.set({
      ttsEnabled: true,
      ttsVoice: "external-voice",
      ttsSpeed: 1.5,
    });
    await waitFor(
      () => voice.value === "external-voice",
      500,
      "clean TTS external sync",
    );
    expect((doc.getElementById("tts-speed-150") as any).checked).toBe(true);
    expect(badge.hidden).toBe(true);

    // Discarding dirty edits restores the latest externally saved values.
    voice.value = "draft-voice";
    voice.dispatchEvent({ type: "input", bubbles: true });
    expect(badge.hidden).toBe(false);
    await mock.adapter.storage.set({
      ttsVoice: "second-external",
      ttsSpeed: 0.75,
    });
    expect(voice.value).toBe("draft-voice");
    expect(badge.hidden).toBe(false);
    resetBtn.click();
    expect(voice.value).toBe("second-external");
    expect((doc.getElementById("tts-speed-075") as any).checked).toBe(true);
    expect(badge.hidden).toBe(true);
    expect(dot.hidden).toBe(true);
    expect(resetBtn.disabled).toBe(true);

    ctrl.destroy();
  });

  test("tracks shortcuts draft changes, resets/saves cleanly, and protects dirty drafts from external updates", async () => {
    const mock = createMockAdapter(baseConfig());
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;
    ctrl.switchSection("shortcuts");

    const badge = doc.getElementById("shortcuts-dirty-badge") as any;
    const dot = doc.getElementById("tab-shortcuts-dirty-dot") as any;
    const resetBtn = doc.getElementById("reset-shortcuts-btn") as any;
    const pageInput = doc.getElementById("shortcut-page-input") as any;
    const transInput = doc.getElementById("shortcut-translate-input") as any;
    const speakInput = doc.getElementById("shortcut-speak-input") as any;
    const transClear = doc.getElementById(
      "shortcut-translate-clear-btn",
    ) as any;

    expectClean(doc, ["shortcuts"]);
    expect(pageInput.value).toBe("Alt + P");

    recordShortcut(pageInput, {
      code: "KeyM",
      key: "m",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(pageInput.value).toBe("Ctrl + Shift + M");
    expect(badge.hidden).toBe(false);
    expect(dot.hidden).toBe(false);
    expect(
      doc.getElementById("tab-shortcuts")!.getAttribute("aria-label"),
    ).toBe(`${zh.navShortcuts} — ${zh.dirtyBadge}`);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);

    resetBtn.click();
    expect(pageInput.value).toBe("Alt + P");
    expect(badge.hidden).toBe(true);
    expect(dot.hidden).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    recordShortcut(transInput, {
      code: "KeyK",
      key: "k",
      altKey: true,
      shiftKey: true,
    });
    expect(transInput.value).toBe("Alt + Shift + K");
    expect(badge.hidden).toBe(false);

    // External shortcut changes do not overwrite a dirty draft.
    await mock.adapter.storage.set({
      shortcutTogglePage: "F8",
      shortcutSpeakSelection: "F9",
    });
    expect(pageInput.value).toBe("Alt + P");
    expect(speakInput.value).toBe("Alt + S");
    expect(transInput.value).toBe("Alt + Shift + K");
    expect(badge.hidden).toBe(false);

    // Saving persists the draft and clears dirty indicators.
    const saveRes = await ctrl.saveShortcuts();
    expect(saveRes.ok).toBe(true);
    expect(mock.store.shortcutTogglePage).toBe("Alt+KeyP");
    expect(mock.store.shortcutTranslateSelection).toBe("Alt+Shift+KeyK");
    expect(mock.store.shortcutSpeakSelection).toBe("Alt+KeyS");
    expect(badge.hidden).toBe(true);
    expect(dot.hidden).toBe(true);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    // Clean shortcut state follows external updates.
    await mock.adapter.storage.set({ shortcutTogglePage: "F8" });
    await waitFor(
      () => pageInput.value === "F8",
      500,
      "clean shortcuts external sync",
    );
    expect(badge.hidden).toBe(true);

    // Clearing a shortcut marks dirty; external updates still preserve the draft.
    transClear.click();
    expect(transInput.value).toBe("未设置");
    expect(badge.hidden).toBe(false);
    await mock.adapter.storage.set({ shortcutSpeakSelection: "F9" });
    expect(speakInput.value).toBe("Alt + S");
    expect(transInput.value).toBe("未设置");
    expect(badge.hidden).toBe(false);

    ctrl.destroy();
  });

  test("integrates AI dirty state with per-section indicators and protects one section's draft while saving another", async () => {
    const mock = createMockAdapter(baseConfig());
    const doc = createOptionsDomStub() as any;
    const ctrl = initOptionsApp(mock.adapter, doc);
    await ctrl.ready;

    const aiBadge = doc.getElementById("config-dirty-badge") as any;
    const aiDot = doc.getElementById("tab-ai-dirty-dot") as any;
    const resetConfigBtn = doc.getElementById("reset-config-btn") as any;
    const apiKeyInput = doc.getElementById("apikey-input") as any;

    expectClean(doc, ["ai"]);
    expect(resetConfigBtn.disabled).toBe(true);

    apiKeyInput.value = "sk-changed";
    apiKeyInput.dispatchEvent({ type: "input", bubbles: true });
    expect(aiBadge.hidden).toBe(false);
    expect(aiDot.hidden).toBe(false);
    expect(resetConfigBtn.disabled).toBe(false);
    expect(doc.getElementById("tab-ai")!.getAttribute("aria-label")).toBe(
      `${zh.navAi} — ${zh.dirtyBadge}`,
    );
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);

    // Saving preferences clears only preferences; AI stays dirty.
    ctrl.switchSection("preferences");
    setSelectionMode(doc, "study");
    expect(doc.getElementById("prefs-dirty-badge")!.hidden).toBe(false);
    const prefsRes = await ctrl.savePreferences();
    expect(prefsRes.ok).toBe(true);
    expect(doc.getElementById("prefs-dirty-badge")!.hidden).toBe(true);
    expect(doc.getElementById("tab-preferences-dirty-dot")!.hidden).toBe(true);
    expect(aiBadge.hidden).toBe(false);
    expect(aiDot.hidden).toBe(false);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);

    // External AI updates do not overwrite the dirty draft; discarding restores
    // the latest saved credentials and clears the final guard.
    await mock.adapter.storage.set({ apiKey: "sk-external" });
    expect(apiKeyInput.value).toBe("sk-changed");
    expect(aiBadge.hidden).toBe(false);
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBe(true);
    resetConfigBtn.click();
    expect(apiKeyInput.value).toBe("sk-external");
    expect(aiBadge.hidden).toBe(true);
    expect(aiDot.hidden).toBe(true);
    expect(resetConfigBtn.disabled).toBe(true);
    expect(doc.getElementById("tab-ai")!.getAttribute("aria-label")).toBeNull();
    expect(dispatchBeforeUnload(doc).event.defaultPrevented).toBeFalsy();

    ctrl.destroy();
  });
});
