import { normalizeCustomThinkingMode } from "../protocol.js";

export const SECTION_KEYS = Object.freeze([
  "ai",
  "preferences",
  "tts",
  "shortcuts",
  "usage",
  "guide",
]);

const SHORTCUT_KEY_LABELS = Object.freeze({
  Space: "Space",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
});

export function formatShortcutLabel(combo, isMac = false) {
  if (!combo || typeof combo !== "string") return "";
  return combo
    .split("+")
    .map((part) => {
      if (part === "Ctrl") return "Ctrl";
      if (part === "Alt") return isMac ? "Option" : "Alt";
      if (part === "Shift") return "Shift";
      if (part === "Meta") return isMac ? "Cmd" : "Meta";
      if (/^Key([A-Z])$/.test(part)) return part.slice(3);
      if (/^Digit([0-9])$/.test(part)) return part.slice(5);
      return SHORTCUT_KEY_LABELS[part] ?? part;
    })
    .join(" + ");
}

export function applyStaticI18n(doc, locale, dict) {
  try {
    doc?.documentElement?.setAttribute?.("lang", locale);
  } catch {
    // Ignore restricted document roots.
  }
  try {
    if (doc && typeof doc === "object" && dict.pageTitle) {
      doc.title = dict.pageTitle;
    }
  } catch {
    // Ignore read-only title implementations.
  }
  for (const el of Array.from(doc?.querySelectorAll?.("[data-i18n]") ?? [])) {
    const key = el.getAttribute?.("data-i18n");
    if (key && typeof dict[key] === "string") {
      el.textContent = dict[key];
    }
  }
  for (const el of Array.from(
    doc?.querySelectorAll?.("[data-i18n-placeholder]") ?? [],
  )) {
    const key = el.getAttribute?.("data-i18n-placeholder");
    if (key && typeof dict[key] === "string") {
      el.setAttribute?.("placeholder", dict[key]);
    }
  }
  for (const el of Array.from(
    doc?.querySelectorAll?.("[data-i18n-aria-label]") ?? [],
  )) {
    const key = el.getAttribute?.("data-i18n-aria-label");
    if (key && typeof dict[key] === "string") {
      el.setAttribute?.("aria-label", dict[key]);
    }
  }
}

export function findById(doc, id) {
  if (!doc) return null;
  if (typeof doc.getElementById === "function") {
    const found = doc.getElementById(id);
    if (found) return found;
  }
  return doc.querySelector?.(`#${id}`) ?? null;
}

export function ensureElement(doc, id, tagName, parent, init) {
  let element = findById(doc, id);
  if (element) return element;
  element = doc.createElement(tagName);
  element.setAttribute("id", id);
  if (init) init(element);
  if (parent) parent.appendChild(element);
  return element;
}

export function setTone(element, tone) {
  if (!element) return;
  if (element.dataset) element.dataset.tone = tone;
  if (tone) element.setAttribute("data-tone", tone);
  else element.removeAttribute?.("data-tone");
}

export function setHidden(element, hidden) {
  if (!element) return;
  if (hidden) {
    element.setAttribute?.("hidden", "");
    element.hidden = true;
  } else {
    element.removeAttribute?.("hidden");
    element.hidden = false;
  }
}

export function extractHost(url) {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function readSectionFromHash(doc) {
  try {
    const raw = String(doc?.defaultView?.location?.hash ?? "").replace(
      /^#/,
      "",
    );
    return SECTION_KEYS.includes(raw) ? raw : "ai";
  } catch {
    return "ai";
  }
}

export function writeSectionHash(doc, sectionId) {
  try {
    const view = doc?.defaultView;
    const loc = view?.location;
    if (!loc) return;
    const targetHash = `#${sectionId}`;
    if (loc.hash === targetHash) return;
    if (typeof view.history?.replaceState === "function") {
      view.history.replaceState(null, "", targetHash);
    } else {
      loc.hash = targetHash;
    }
  } catch {
    // Ignore history API restrictions in stub/sandboxed environments.
  }
}

export function isSameAiConfig(a, b) {
  return (
    a.provider === b.provider &&
    a.model === b.model &&
    a.apiKey === b.apiKey &&
    a.baseUrl === b.baseUrl &&
    normalizeCustomThinkingMode(a.customThinkingMode) ===
      normalizeCustomThinkingMode(b.customThinkingMode)
  );
}

export function formatRelativeTime(timestamp, dict) {
  if (
    typeof timestamp !== "number" ||
    !Number.isFinite(timestamp) ||
    timestamp <= 0
  ) {
    return dict.timeJustNow;
  }
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return dict.timeJustNow;
  if (mins < 60) return dict.timeMinutesAgo(mins);
  const hours = Math.floor(mins / 60);
  if (hours < 24) return dict.timeHoursAgo(hours);
  const days = Math.floor(hours / 24);
  return dict.timeDaysAgo(days);
}

export function collectOptionsDom(doc) {
  const body = doc.body || doc.documentElement;
  const shell = findById(doc, "app") || body;

  const aiSection = ensureElement(doc, "ai-section", "section", shell);
  const prefsSection = ensureElement(
    doc,
    "preferences-section",
    "section",
    shell,
  );
  const ttsSection = ensureElement(doc, "tts-section", "section", shell);
  const shortcutsSection = ensureElement(
    doc,
    "shortcuts-section",
    "section",
    shell,
  );
  const usageSection = ensureElement(doc, "usage-section", "section", shell);
  const guideSection = ensureElement(doc, "guide-section", "section", shell);
  const sectionElements = {
    ai: aiSection,
    preferences: prefsSection,
    tts: ttsSection,
    shortcuts: shortcutsSection,
    usage: usageSection,
    guide: guideSection,
  };

  const versionBadge = ensureElement(doc, "ext-version-badge", "span", shell);
  const aboutVersionValue = findById(doc, "about-version-value");
  const aboutCatalogSep = findById(doc, "about-catalog-sep");
  const aboutCatalogValue = findById(doc, "about-catalog-value");
  const aiStatusPill = ensureElement(
    doc,
    "ai-status-pill",
    "button",
    shell,
    (el) => {
      el.setAttribute("type", "button");
    },
  );
  const aiStatusText = findById(doc, "ai-status-text") || aiStatusPill;
  const dirtyBadge = findById(doc, "config-dirty-badge");

  const providerPickerRoot = ensureElement(
    doc,
    "provider-picker",
    "div",
    aiSection,
  );
  const modelPickerRoot = ensureElement(doc, "model-picker", "div", aiSection);
  const refreshModelsBtn = findById(doc, "refresh-models-btn");
  const refreshModelsLabel =
    findById(doc, "refresh-models-label") || refreshModelsBtn;
  const modelFetchStatus = findById(doc, "model-fetch-status");
  const customModelInput = ensureElement(
    doc,
    "custom-model-input",
    "input",
    aiSection,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const apiKeyRequiredMark = findById(doc, "apikey-req-mark");
  const apiKeyOptionalTag = findById(doc, "apikey-optional-tag");
  const apiKeyInput = ensureElement(
    doc,
    "apikey-input",
    "input",
    aiSection,
    (el) => {
      el.setAttribute("type", "password");
    },
  );
  const toggleApiKeyBtn = ensureElement(
    doc,
    "toggle-apikey-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.setAttribute("aria-label", "显示 API Key");
      el.setAttribute("aria-pressed", "false");
    },
  );
  const apiKeyHint = ensureElement(doc, "apikey-hint", "div", aiSection);

  const baseUrlToggleBtn = findById(doc, "baseurl-toggle-btn");
  const baseUrlToggleMeta = findById(doc, "baseurl-toggle-meta");
  const baseUrlPanel = findById(doc, "baseurl-panel");
  const baseUrlRequiredLabel = findById(doc, "baseurl-required-label");
  const baseUrlInput = ensureElement(
    doc,
    "baseurl-input",
    "input",
    baseUrlPanel || aiSection,
    (el) => {
      el.setAttribute("type", "url");
    },
  );
  const baseUrlHint = findById(doc, "baseurl-hint");

  const thinkingInfo = ensureElement(doc, "thinking-info", "div", aiSection);
  const customThinkingField = findById(doc, "custom-thinking-field");
  const customThinkingPickerRoot = findById(doc, "custom-thinking-picker");
  const configError = ensureElement(doc, "config-error", "div", aiSection);
  const testConnectionBtn = ensureElement(
    doc,
    "test-connection-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "测试连接";
    },
  );
  const testResult = ensureElement(doc, "test-result", "div", aiSection);
  const resetConfigBtn = ensureElement(
    doc,
    "reset-config-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "放弃修改";
    },
  );
  const saveConfigBtn = ensureElement(
    doc,
    "save-config-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存设置";
    },
  );

  const targetLangPickerRoot = ensureElement(
    doc,
    "target-lang-picker",
    "div",
    prefsSection,
  );
  const targetLangError = ensureElement(
    doc,
    "target-lang-error",
    "div",
    prefsSection,
  );
  const selectionModeFast = ensureElement(
    doc,
    "selection-mode-fast",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "selectionMode");
      el.setAttribute("value", "fast");
      el.checked = true;
    },
  );
  const selectionModeStudy = ensureElement(
    doc,
    "selection-mode-study",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "selectionMode");
      el.setAttribute("value", "study");
      el.checked = false;
    },
  );
  const ttsEnabledInput = ensureElement(
    doc,
    "tts-enabled-input",
    "input",
    ttsSection,
    (el) => {
      el.setAttribute("type", "checkbox");
      el.checked = false;
    },
  );
  const ttsPanel = ensureElement(doc, "tts-panel", "div", ttsSection);
  const ttsFillFromAiBtn = findById(doc, "tts-fill-from-ai-btn");
  const ttsBaseUrlInput = ensureElement(
    doc,
    "tts-baseurl-input",
    "input",
    ttsPanel,
    (el) => {
      el.setAttribute("type", "url");
    },
  );
  const ttsApiKeyInput = ensureElement(
    doc,
    "tts-apikey-input",
    "input",
    ttsPanel,
    (el) => {
      el.setAttribute("type", "password");
    },
  );
  const toggleTtsApiKeyBtn = findById(doc, "toggle-tts-apikey-btn");
  const ttsModelInput = ensureElement(
    doc,
    "tts-model-input",
    "input",
    ttsPanel,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const ttsVoiceInput = ensureElement(
    doc,
    "tts-voice-input",
    "input",
    ttsPanel,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const ttsError = ensureElement(doc, "tts-error", "div", ttsPanel);
  const ttsTestBtn = findById(doc, "tts-test-btn");
  const ttsTestResult = findById(doc, "tts-test-result");
  const ttsStatus = ensureElement(doc, "tts-status", "div", ttsSection);
  const saveTtsBtn = ensureElement(
    doc,
    "save-tts-btn",
    "button",
    ttsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存朗读设置";
    },
  );
  const shortcutPageInput = ensureElement(
    doc,
    "shortcut-page-input",
    "input",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "text");
      el.setAttribute("readonly", "");
    },
  );
  const shortcutPageClearBtn = ensureElement(
    doc,
    "shortcut-page-clear-btn",
    "button",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "清空";
    },
  );
  const shortcutTranslateInput = ensureElement(
    doc,
    "shortcut-translate-input",
    "input",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "text");
      el.setAttribute("readonly", "");
    },
  );
  const shortcutTranslateClearBtn = ensureElement(
    doc,
    "shortcut-translate-clear-btn",
    "button",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "清空";
    },
  );
  const shortcutSpeakInput = ensureElement(
    doc,
    "shortcut-speak-input",
    "input",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "text");
      el.setAttribute("readonly", "");
    },
  );
  const shortcutSpeakClearBtn = ensureElement(
    doc,
    "shortcut-speak-clear-btn",
    "button",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "清空";
    },
  );
  const shortcutsError = ensureElement(
    doc,
    "shortcuts-error",
    "div",
    shortcutsSection,
  );
  const shortcutsStatus = ensureElement(
    doc,
    "shortcuts-status",
    "div",
    shortcutsSection,
  );
  const resetShortcutsBtn = ensureElement(
    doc,
    "reset-shortcuts-btn",
    "button",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "恢复默认";
    },
  );
  const saveShortcutsBtn = ensureElement(
    doc,
    "save-shortcuts-btn",
    "button",
    shortcutsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存快捷键";
    },
  );
  const savePrefsBtn = ensureElement(
    doc,
    "save-prefs-btn",
    "button",
    prefsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存偏好";
    },
  );
  const prefsStatus = ensureElement(doc, "prefs-status", "div", prefsSection);
  const cacheStatsMeta = findById(doc, "cache-stats-meta");
  const clearCacheBtn = findById(doc, "clear-cache-btn");
  const cacheStatus = findById(doc, "cache-status");
  const usageTotalTokens = findById(doc, "usage-total-tokens");
  const usageInputTokens = findById(doc, "usage-input-tokens");
  const usageOutputTokens = findById(doc, "usage-output-tokens");
  const usageRequestsCount = findById(doc, "usage-requests-count");
  const usageCacheReadNote = findById(doc, "usage-cache-read-note");
  const usageMissingNote = findById(doc, "usage-missing-note");
  const usageDailyBars = findById(doc, "usage-daily-bars");
  const usageEmptyState = findById(doc, "usage-empty-state");
  const clearUsageBtn = findById(doc, "clear-usage-btn");
  const usageStatus = findById(doc, "usage-status");
  const navButtons = Array.from(
    doc.querySelectorAll?.("[data-nav-target]") ?? [],
  );

  return {
    sectionElements,
    versionBadge,
    aboutVersionValue,
    aboutCatalogSep,
    aboutCatalogValue,
    aiStatusPill,
    aiStatusText,
    dirtyBadge,
    providerPickerRoot,
    modelPickerRoot,
    refreshModelsBtn,
    refreshModelsLabel,
    modelFetchStatus,
    customModelInput,
    apiKeyRequiredMark,
    apiKeyOptionalTag,
    apiKeyInput,
    toggleApiKeyBtn,
    apiKeyHint,
    baseUrlToggleBtn,
    baseUrlToggleMeta,
    baseUrlPanel,
    baseUrlRequiredLabel,
    baseUrlInput,
    baseUrlHint,
    thinkingInfo,
    customThinkingField,
    customThinkingPickerRoot,
    configError,
    testConnectionBtn,
    testResult,
    resetConfigBtn,
    saveConfigBtn,
    targetLangPickerRoot,
    targetLangError,
    selectionModeFast,
    selectionModeStudy,
    ttsEnabledInput,
    ttsPanel,
    ttsFillFromAiBtn,
    ttsBaseUrlInput,
    ttsApiKeyInput,
    toggleTtsApiKeyBtn,
    ttsModelInput,
    ttsVoiceInput,
    ttsError,
    ttsTestBtn,
    ttsTestResult,
    ttsStatus,
    saveTtsBtn,
    shortcutsSection,
    shortcutPageInput,
    shortcutPageClearBtn,
    shortcutTranslateInput,
    shortcutTranslateClearBtn,
    shortcutSpeakInput,
    shortcutSpeakClearBtn,
    shortcutsError,
    shortcutsStatus,
    resetShortcutsBtn,
    saveShortcutsBtn,
    savePrefsBtn,
    prefsStatus,
    cacheStatsMeta,
    clearCacheBtn,
    cacheStatus,
    usageTotalTokens,
    usageInputTokens,
    usageOutputTokens,
    usageRequestsCount,
    usageCacheReadNote,
    usageMissingNote,
    usageDailyBars,
    usageEmptyState,
    clearUsageBtn,
    usageStatus,
    navButtons,
  };
}
