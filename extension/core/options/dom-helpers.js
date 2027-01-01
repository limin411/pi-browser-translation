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
      if (part === "Meta") return isMac ? "Cmd" : "Win";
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
    return doc.getElementById(id) ?? null;
  }
  return doc.querySelector?.(`#${id}`) ?? null;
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
    const raw = String(doc?.defaultView?.location?.hash ?? "")
      .replace(/^#/, "")
      .trim()
      .toLowerCase();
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
  const aiSection = findById(doc, "ai-section");
  const prefsSection = findById(doc, "preferences-section");
  const ttsSection = findById(doc, "tts-section");
  const shortcutsSection = findById(doc, "shortcuts-section");
  const usageSection = findById(doc, "usage-section");
  const guideSection = findById(doc, "guide-section");
  const sectionElements = {
    ai: aiSection,
    preferences: prefsSection,
    tts: ttsSection,
    shortcuts: shortcutsSection,
    usage: usageSection,
    guide: guideSection,
  };

  const aiStatusPill = findById(doc, "ai-status-pill");
  const refreshModelsBtn = findById(doc, "refresh-models-btn");

  return {
    sectionElements,
    hostPermissionsBanner: findById(doc, "host-permissions-banner"),
    hostPermissionsTitle: findById(doc, "host-permissions-title"),
    hostPermissionsDesc: findById(doc, "host-permissions-desc"),
    hostPermissionsFeedback: findById(doc, "host-permissions-feedback"),
    hostPermissionsGrantBtn: findById(doc, "host-permissions-grant-btn"),
    versionBadge: findById(doc, "ext-version-badge"),
    aboutVersionValue: findById(doc, "about-version-value"),
    aboutCatalogSep: findById(doc, "about-catalog-sep"),
    aboutCatalogValue: findById(doc, "about-catalog-value"),
    aiStatusPill,
    aiStatusText: findById(doc, "ai-status-text") || aiStatusPill,
    dirtyBadge: findById(doc, "config-dirty-badge"),
    dirtyBadges: {
      ai: findById(doc, "config-dirty-badge"),
      preferences: findById(doc, "prefs-dirty-badge"),
      tts: findById(doc, "tts-dirty-badge"),
      shortcuts: findById(doc, "shortcuts-dirty-badge"),
    },
    navDirtyDots: {
      ai: findById(doc, "tab-ai-dirty-dot"),
      preferences: findById(doc, "tab-preferences-dirty-dot"),
      tts: findById(doc, "tab-tts-dirty-dot"),
      shortcuts: findById(doc, "tab-shortcuts-dirty-dot"),
    },
    providerPickerRoot: findById(doc, "provider-picker"),
    modelPickerRoot: findById(doc, "model-picker"),
    refreshModelsBtn,
    refreshModelsLabel:
      findById(doc, "refresh-models-label") || refreshModelsBtn,
    modelFetchStatus: findById(doc, "model-fetch-status"),
    customModelInput: findById(doc, "custom-model-input"),
    apiKeyRequiredMark: findById(doc, "apikey-req-mark"),
    apiKeyOptionalTag: findById(doc, "apikey-optional-tag"),
    apiKeyInput: findById(doc, "apikey-input"),
    toggleApiKeyBtn: findById(doc, "toggle-apikey-btn"),
    apiKeyHint: findById(doc, "apikey-hint"),
    baseUrlToggleBtn: findById(doc, "baseurl-toggle-btn"),
    baseUrlToggleMeta: findById(doc, "baseurl-toggle-meta"),
    baseUrlPanel: findById(doc, "baseurl-panel"),
    baseUrlRequiredLabel: findById(doc, "baseurl-required-label"),
    baseUrlInput: findById(doc, "baseurl-input"),
    baseUrlHint: findById(doc, "baseurl-hint"),
    thinkingInfo: findById(doc, "thinking-info"),
    customThinkingField: findById(doc, "custom-thinking-field"),
    customThinkingPickerRoot: findById(doc, "custom-thinking-picker"),
    configError: findById(doc, "config-error"),
    testConnectionBtn: findById(doc, "test-connection-btn"),
    testResult: findById(doc, "test-result"),
    resetConfigBtn: findById(doc, "reset-config-btn"),
    saveConfigBtn: findById(doc, "save-config-btn"),
    targetLangPickerRoot: findById(doc, "target-lang-picker"),
    targetLangError: findById(doc, "target-lang-error"),
    selectionModeFast: findById(doc, "selection-mode-fast"),
    selectionModeStudy: findById(doc, "selection-mode-study"),
    dictionaryEnabledInput: findById(doc, "dictionary-enabled-input"),
    siteAllowInput: findById(doc, "site-allow-input"),
    siteAllowAddBtn: findById(doc, "site-allow-add-btn"),
    siteAllowList: findById(doc, "site-allow-list"),
    siteAllowEmpty: findById(doc, "site-allow-empty"),
    siteBlockInput: findById(doc, "site-block-input"),
    siteBlockAddBtn: findById(doc, "site-block-add-btn"),
    siteBlockList: findById(doc, "site-block-list"),
    siteBlockEmpty: findById(doc, "site-block-empty"),
    siteRulesAutoSaveHint: findById(doc, "site-rules-autosave-hint"),
    siteRulesStatus: findById(doc, "site-rules-status"),
    ttsEnabledInput: findById(doc, "tts-enabled-input"),
    ttsPanel: findById(doc, "tts-panel"),
    ttsFillFromAiBtn: findById(doc, "tts-fill-from-ai-btn"),
    ttsBaseUrlInput: findById(doc, "tts-baseurl-input"),
    ttsApiKeyInput: findById(doc, "tts-apikey-input"),
    toggleTtsApiKeyBtn: findById(doc, "toggle-tts-apikey-btn"),
    ttsModelInput: findById(doc, "tts-model-input"),
    ttsVoiceInput: findById(doc, "tts-voice-input"),
    ttsSpeedInputs: ["075", "100", "125", "150"]
      .map((suffix) => findById(doc, `tts-speed-${suffix}`))
      .filter(Boolean),
    ttsError: findById(doc, "tts-error"),
    ttsTestBtn: findById(doc, "tts-test-btn"),
    ttsTestResult: findById(doc, "tts-test-result"),
    ttsStatus: findById(doc, "tts-status"),
    resetTtsBtn: findById(doc, "reset-tts-btn"),
    saveTtsBtn: findById(doc, "save-tts-btn"),
    shortcutPageInput: findById(doc, "shortcut-page-input"),
    shortcutPageClearBtn: findById(doc, "shortcut-page-clear-btn"),
    shortcutTranslateInput: findById(doc, "shortcut-translate-input"),
    shortcutTranslateClearBtn: findById(doc, "shortcut-translate-clear-btn"),
    shortcutSpeakInput: findById(doc, "shortcut-speak-input"),
    shortcutSpeakClearBtn: findById(doc, "shortcut-speak-clear-btn"),
    shortcutsError: findById(doc, "shortcuts-error"),
    shortcutsStatus: findById(doc, "shortcuts-status"),
    resetShortcutsBtn: findById(doc, "reset-shortcuts-btn"),
    saveShortcutsBtn: findById(doc, "save-shortcuts-btn"),
    resetPrefsBtn: findById(doc, "reset-prefs-btn"),
    savePrefsBtn: findById(doc, "save-prefs-btn"),
    prefsStatus: findById(doc, "prefs-status"),
    cacheStatsMeta: findById(doc, "cache-stats-meta"),
    clearCacheBtn: findById(doc, "clear-cache-btn"),
    cacheStatus: findById(doc, "cache-status"),
    usageTotalTokens: findById(doc, "usage-total-tokens"),
    usageInputTokens: findById(doc, "usage-input-tokens"),
    usageOutputTokens: findById(doc, "usage-output-tokens"),
    usageRequestsCount: findById(doc, "usage-requests-count"),
    usageCacheReadNote: findById(doc, "usage-cache-read-note"),
    usageMissingNote: findById(doc, "usage-missing-note"),
    usageDailyBars: findById(doc, "usage-daily-bars"),
    usageEmptyState: findById(doc, "usage-empty-state"),
    clearUsageBtn: findById(doc, "clear-usage-btn"),
    usageStatus: findById(doc, "usage-status"),
    navButtons: Array.from(doc.querySelectorAll?.("[data-nav-target]") ?? []),
  };
}
