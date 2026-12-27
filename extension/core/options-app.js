import { assertBrowserAdapter } from "./adapter.js";
import { createCustomSelect } from "./custom-select.js";
import {
  formatErrorMessage,
  getOptionsMessages,
  resolveUiLocale,
} from "./i18n.js";
import {
  buildFetchedModelsScopeKey,
  CUSTOM_PROVIDERS,
  CUSTOM_THINKING_MODES,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  FETCHED_MODELS_STORAGE_KEY,
  isCustomProvider,
  MESSAGE_TYPES,
  normalizeAiConfig,
  normalizeConfig,
  normalizeCustomThinkingMode,
  normalizeFetchedModelsCache,
  validateAiConfig,
  validateModelListRequest,
  validateTargetLang,
} from "./protocol.js";
import {
  BUILTIN_CATALOG_DATE,
  formatContextWindow,
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "./provider-catalog.js";

const CUSTOM_MODEL_OPTION = "__custom__";

const SECTION_KEYS = Object.freeze(["ai", "preferences", "guide"]);

const TARGET_LANG_OPTIONS = Object.freeze({
  ZH_CN: "Simplified Chinese",
  EN: "English",
});

function resolveSelectableTargetLang(rawTargetLang) {
  return resolveUiLocale(rawTargetLang) === "en"
    ? TARGET_LANG_OPTIONS.EN
    : TARGET_LANG_OPTIONS.ZH_CN;
}

function applyStaticI18n(doc, locale, dict) {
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

function findById(doc, id) {
  if (!doc) return null;
  if (typeof doc.getElementById === "function") {
    const found = doc.getElementById(id);
    if (found) return found;
  }
  return doc.querySelector?.(`#${id}`) ?? null;
}

function ensureElement(doc, id, tagName, parent, init) {
  let element = findById(doc, id);
  if (element) return element;
  element = doc.createElement(tagName);
  element.setAttribute("id", id);
  if (init) init(element);
  if (parent) parent.appendChild(element);
  return element;
}

function setTone(element, tone) {
  if (!element) return;
  if (element.dataset) element.dataset.tone = tone;
  if (tone) element.setAttribute("data-tone", tone);
  else element.removeAttribute?.("data-tone");
}

function setHidden(element, hidden) {
  if (!element) return;
  if (hidden) {
    element.setAttribute?.("hidden", "");
    element.hidden = true;
  } else {
    element.removeAttribute?.("hidden");
    element.hidden = false;
  }
}

function extractHost(url) {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function readSectionFromHash(doc) {
  try {
    const raw = String(doc?.defaultView?.location?.hash ?? "").replace(/^#/, "");
    return SECTION_KEYS.includes(raw) ? raw : "ai";
  } catch {
    return "ai";
  }
}

function writeSectionHash(doc, sectionId) {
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

function isSameAiConfig(a, b) {
  return (
    a.provider === b.provider &&
    a.model === b.model &&
    a.apiKey === b.apiKey &&
    a.baseUrl === b.baseUrl &&
    normalizeCustomThinkingMode(a.customThinkingMode) ===
      normalizeCustomThinkingMode(b.customThinkingMode)
  );
}

function buildCustomThinkingOptions(providerId, locale) {
  const dict = getOptionsMessages(locale);
  const entry = getProviderCatalogEntry(providerId);
  const api = entry?.defaultApi || "openai-completions";
  let modeKeys;
  if (providerId === CUSTOM_PROVIDERS.ANTHROPIC || api === "anthropic-messages") {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_ANTHROPIC,
    ];
  } else if (
    providerId === CUSTOM_PROVIDERS.GOOGLE ||
    api === "google-generative-ai" ||
    api === "google-vertex"
  ) {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_GOOGLE,
    ];
  } else if (api === "openai-responses" || api === "azure-openai-responses") {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_OPENAI,
    ];
  } else {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_DEEPSEEK,
      CUSTOM_THINKING_MODES.DISABLED_ZAI,
      CUSTOM_THINKING_MODES.DISABLED_QWEN,
      CUSTOM_THINKING_MODES.DISABLED_QWEN_CHAT_TEMPLATE,
      CUSTOM_THINKING_MODES.DISABLED_OPENAI,
      CUSTOM_THINKING_MODES.DISABLED_OPENROUTER,
    ];
  }
  return modeKeys.map((value) => {
    const copy = dict.customThinkingModes[value] || dict.customThinkingModes.auto;
    return {
      value,
      label: copy.label,
      sublabel: copy.sublabel,
      searchText: `${value} ${copy.label} ${copy.sublabel}`,
    };
  });
}

function buildProviderOptions(locale) {
  const dict = getOptionsMessages(locale);
  const order = ["builtin-cn", "builtin-global", "custom"];
  const result = [];
  for (const groupKey of order) {
    const groupMeta = dict.providerGroups[groupKey];
    const entries = PROVIDER_CATALOG.filter((item) => item.group === groupKey);
    for (const entry of entries) {
      const customCopy = dict.customProviders[entry.id];
      const overrideName = dict.providerNameOverrides[entry.id];
      const label = customCopy ? customCopy.label : overrideName || entry.name;
      const sublabel = customCopy ? customCopy.sublabel : "";
      const listTag = customCopy
        ? { text: customCopy.protocolTag, tone: "accent" }
        : { text: dict.providerModelCount(entry.models.length), tone: "neutral" };
      const triggerTag = {
        text: groupMeta.shortTag,
        tone: groupMeta.tagTone,
      };
      result.push({
        value: entry.id,
        label,
        sublabel,
        group: groupKey,
        groupLabel: groupMeta.groupLabel,
        tags: [listTag],
        triggerTags: [triggerTag],
        searchText: [
          entry.id,
          entry.name,
          overrideName || "",
          label,
          sublabel,
          entry.defaultBaseUrl,
          customCopy?.searchExtra || "",
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
  }
  return result;
}

function formatRelativeTime(timestamp, dict) {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) {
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

function buildBuiltinModelOption(model, dict, groupMeta = null) {
  const tags = [];
  const ctx = formatContextWindow(model.contextWindow);
  if (ctx) {
    tags.push({ text: ctx, tone: "neutral" });
  }
  if (!model.reasoning || model.lowestThinkingLevel === "off") {
    tags.push({ text: dict.modelTagNoThinking, tone: "neutral" });
  } else {
    tags.push({
      text: dict.modelTagMinThinking(model.lowestThinkingLevel),
      tone: "accent",
    });
  }
  const distinctName =
    model.name && model.name.trim() && model.name.trim() !== model.id
      ? model.name.trim()
      : "";
  return {
    value: model.id,
    label: model.id,
    sublabel: distinctName,
    ...(groupMeta
      ? { group: groupMeta.group, groupLabel: groupMeta.groupLabel }
      : {}),
    tags,
    triggerTags: tags,
    searchText: `${model.id} ${distinctName}`,
  };
}

function buildLiveModelOption(model, dict, { isNew, group, groupLabel }) {
  const tags = [];
  const ctx = formatContextWindow(model.contextWindow);
  if (ctx) {
    tags.push({ text: ctx, tone: "neutral" });
  }
  tags.push({
    text: isNew ? dict.modelTagLiveNew : dict.modelTagLive,
    tone: "accent",
  });
  const distinctName =
    model.name && model.name.trim() && model.name.trim() !== model.id
      ? model.name.trim()
      : "";
  return {
    value: model.id,
    label: model.id,
    sublabel: distinctName,
    group,
    groupLabel,
    tags,
    triggerTags: tags,
    searchText: `${model.id} ${distinctName}`,
  };
}

function buildModelOptions(entry, locale, liveScope = null) {
  const dict = getOptionsMessages(locale);
  const builtinModels = entry?.models ?? [];
  const liveModels = Array.isArray(liveScope?.models) ? liveScope.models : [];

  if (isCustomProvider(entry?.id)) {
    return liveModels.map((model) =>
      buildLiveModelOption(model, dict, {
        isNew: false,
        group: "live-all",
        groupLabel: dict.modelGroupLiveAll,
      }),
    );
  }

  const builtinIds = new Set(builtinModels.map((model) => model.id));
  const newLiveModels = liveModels.filter((model) => !builtinIds.has(model.id));

  if (newLiveModels.length === 0) {
    return builtinModels.map((model) => buildBuiltinModelOption(model, dict));
  }

  const result = [];
  for (const model of newLiveModels) {
    result.push(
      buildLiveModelOption(model, dict, {
        isNew: true,
        group: "live-new",
        groupLabel: dict.modelGroupLiveNew,
      }),
    );
  }
  const builtinGroup = {
    group: "builtin",
    groupLabel: dict.modelGroupBuiltin,
  };
  for (const model of builtinModels) {
    result.push(buildBuiltinModelOption(model, dict, builtinGroup));
  }
  return result;
}

export function initOptionsApp(adapter, rootDocument) {
  assertBrowserAdapter(adapter);
  const doc = rootDocument;
  const body = doc.body || doc.documentElement;
  const shell = findById(doc, "app") || body;

  const aiSection = ensureElement(doc, "ai-section", "section", shell);
  const prefsSection = ensureElement(
    doc,
    "preferences-section",
    "section",
    shell,
  );
  const guideSection = ensureElement(doc, "guide-section", "section", shell);
  const sectionElements = {
    ai: aiSection,
    preferences: prefsSection,
    guide: guideSection,
  };

  const versionBadge = ensureElement(doc, "ext-version-badge", "span", shell);
  const aboutVersionValue = findById(doc, "about-version-value");
  const aboutCatalogSep = findById(doc, "about-catalog-sep");
  const aboutCatalogValue = findById(doc, "about-catalog-value");
  const aiStatusPill = ensureElement(doc, "ai-status-pill", "button", shell, (el) => {
    el.setAttribute("type", "button");
  });
  const aiStatusText = findById(doc, "ai-status-text") || aiStatusPill;
  const dirtyBadge = findById(doc, "config-dirty-badge");

  const providerPickerRoot = ensureElement(
    doc,
    "provider-picker",
    "div",
    aiSection,
  );
  const modelPickerRoot = ensureElement(
    doc,
    "model-picker",
    "div",
    aiSection,
  );
  const refreshModelsBtn = findById(doc, "refresh-models-btn");
  const refreshModelsLabel = findById(doc, "refresh-models-label") || refreshModelsBtn;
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
  const apiKeyInput = ensureElement(doc, "apikey-input", "input", aiSection, (el) => {
    el.setAttribute("type", "password");
  });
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

  const modeBilingual = ensureElement(
    doc,
    "display-mode-bilingual",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "displayMode");
      el.setAttribute("value", DISPLAY_MODES.BILINGUAL);
    },
  );
  const modeReplace = ensureElement(
    doc,
    "display-mode-replace",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "displayMode");
      el.setAttribute("value", DISPLAY_MODES.REPLACE);
    },
  );
  const targetLangZhCn = ensureElement(
    doc,
    "target-lang-zh-cn",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "targetLang");
      el.setAttribute("value", TARGET_LANG_OPTIONS.ZH_CN);
    },
  );
  const targetLangEn = ensureElement(
    doc,
    "target-lang-en",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "targetLang");
      el.setAttribute("value", TARGET_LANG_OPTIONS.EN);
    },
  );
  const targetLangError = ensureElement(
    doc,
    "target-lang-error",
    "div",
    prefsSection,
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

  const navButtons = Array.from(doc.querySelectorAll?.("[data-nav-target]") ?? []);

  const extensionVersion = String(adapter.meta?.extensionVersion ?? "0.0.0");
  versionBadge.textContent = `v${extensionVersion}`;
  if (aboutVersionValue) aboutVersionValue.textContent = `v${extensionVersion}`;

  let config = normalizeConfig(DEFAULT_CONFIG);
  let currentLocale = resolveUiLocale(config.targetLang);
  let activeSection = readSectionFromHash(doc);
  let selectedProviderId = PROVIDER_CATALOG[0]?.id || "minimax-cn";
  let selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
  let customModelMode = false;
  let baseUrlExpanded = false;
  let apiKeyVisible = false;
  let testing = false;
  let fetchingModels = false;
  let clearingCache = false;
  let dirty = false;
  let destroyed = false;
  let fetchedModelsCache = {};
  let lastModelFetchFeedback = null;
  let lastConfigError = null;
  let lastTestResult = null;
  let lastTargetLangError = null;
  let lastPrefsStatus = null;
  let lastCacheStats = null;
  let lastCacheStatus = null;

  const t = () => getOptionsMessages(currentLocale);

  const initialDict = t();
  const providerPicker = createCustomSelect(doc, providerPickerRoot, {
    idPrefix: "provider-picker",
    labelledBy: findById(doc, "provider-field-label")
      ? "provider-field-label"
      : undefined,
    ariaLabel: initialDict.providerPickerAriaLabel,
    placeholder: initialDict.providerPickerPlaceholder,
    searchPlaceholder: initialDict.providerPickerSearchPlaceholder,
    emptyText: initialDict.providerPickerEmptyText,
    clearLabel: initialDict.modelPickerClearLabel,
    onChange(nextProviderId) {
      handleProviderChanged(nextProviderId);
    },
  });

  const modelPicker = createCustomSelect(doc, modelPickerRoot, {
    idPrefix: "model-picker",
    labelledBy: findById(doc, "model-field-label")
      ? "model-field-label"
      : undefined,
    ariaLabel: initialDict.modelPickerAriaLabel,
    placeholder: initialDict.modelPickerPlaceholder,
    searchPlaceholder: initialDict.modelPickerSearchPlaceholder,
    emptyText: initialDict.modelPickerEmptyText,
    clearLabel: initialDict.modelPickerClearLabel,
    mono: true,
    onChange() {
      customModelMode = false;
      selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
      setHidden(customModelInput, true);
      updateModelFooterAction();
      lastConfigError = null;
      configError.textContent = "";
      updateThinkingInfo();
      updateDirtyState();
    },
    resolveCustomCreate(rawQuery) {
      const trimmed = String(rawQuery ?? "").trim();
      if (!trimmed || /[\s\x00-\x1F\x7F]/.test(trimmed) || trimmed.length > 160) {
        return null;
      }
      return {
        createValue: trimmed,
        label: t().modelPickerCustomCreate(trimmed),
      };
    },
    onCustomCreate(customId) {
      enterCustomModelMode(customId, true);
    },
  });

  const customThinkingPicker = customThinkingPickerRoot
    ? createCustomSelect(doc, customThinkingPickerRoot, {
        idPrefix: "custom-thinking-picker",
        labelledBy: findById(doc, "custom-thinking-field-label")
          ? "custom-thinking-field-label"
          : undefined,
        ariaLabel: initialDict.customThinkingPickerAriaLabel,
        placeholder: initialDict.customThinkingPickerPlaceholder,
        searchPlaceholder: initialDict.customThinkingPickerSearchPlaceholder,
        emptyText: initialDict.modelPickerEmptyText,
        clearLabel: initialDict.modelPickerClearLabel,
        onChange(nextMode) {
          selectedCustomThinkingMode = normalizeCustomThinkingMode(nextMode);
          updateThinkingInfo();
          updateDirtyState();
        },
      })
    : null;

  function applySectionVisibility(sectionId, updateHash = false) {
    const resolved = SECTION_KEYS.includes(sectionId) ? sectionId : "ai";
    activeSection = resolved;

    providerPicker.close(false);
    modelPicker.close(false);
    customThinkingPicker?.close(false);

    for (const key of SECTION_KEYS) {
      const section = sectionElements[key];
      setHidden(section, key !== resolved);
    }

    for (const button of navButtons) {
      const target = button.getAttribute?.("data-nav-target");
      const isCurrent = target === resolved;
      button.classList?.toggle?.("is-active", isCurrent);
      button.setAttribute?.("aria-selected", isCurrent ? "true" : "false");
      if (isCurrent) {
        button.setAttribute?.("aria-current", "page");
      } else {
        button.removeAttribute?.("aria-current");
      }
    }

    if (updateHash) {
      writeSectionHash(doc, resolved);
    }
    if (resolved === "preferences") {
      void refreshCacheStats();
    }
    return resolved;
  }

  function renderCacheStats() {
    if (!cacheStatsMeta) return;
    if (!lastCacheStats) {
      cacheStatsMeta.textContent = "";
      return;
    }
    const dict = t();
    if (lastCacheStats.persistentAvailable) {
      cacheStatsMeta.textContent = dict.cacheStatsText(
        lastCacheStats.persistentCount ?? 0,
        lastCacheStats.persistentCapacity ?? 0,
        lastCacheStats.memoryCount ?? 0,
      );
    } else {
      cacheStatsMeta.textContent = dict.cacheStatsMemoryOnly(
        lastCacheStats.memoryCount ?? 0,
        lastCacheStats.memoryCapacity ?? 2000,
      );
    }
  }

  async function refreshCacheStats() {
    if (destroyed || !cacheStatsMeta) return;
    try {
      const stats = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.GET_CACHE_STATS,
      });
      if (stats && stats.ok && !destroyed) {
        lastCacheStats = stats;
        renderCacheStats();
      }
    } catch {
      // Ignore cache stats failures.
    }
  }

  async function clearCache() {
    if (destroyed || clearingCache) return { ok: false };
    clearingCache = true;
    const dict = t();
    if (clearCacheBtn) {
      clearCacheBtn.disabled = true;
      clearCacheBtn.setAttribute?.("disabled", "");
    }
    lastCacheStatus = { kind: "clearing" };
    renderFeedbackStates();
    try {
      const res = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.CLEAR_CACHE,
      });
      if (res && res.ok) {
        lastCacheStats = {
          ...(lastCacheStats || {}),
          memoryCount: res.memoryCount ?? 0,
          persistentCount: res.persistentCount ?? 0,
          ...(typeof res.memoryCapacity === "number"
            ? { memoryCapacity: res.memoryCapacity }
            : {}),
          ...(typeof res.persistentCapacity === "number"
            ? { persistentCapacity: res.persistentCapacity }
            : {}),
          ...(typeof res.persistentAvailable === "boolean"
            ? { persistentAvailable: res.persistentAvailable }
            : {}),
        };
        renderCacheStats();
        lastCacheStatus = { kind: "cleared" };
        renderFeedbackStates();
        return res;
      }
      const errMsg = res?.error || dict.cacheClearFailed("UNKNOWN");
      lastCacheStatus = { kind: "failed", error: errMsg };
      renderFeedbackStates();
      return res || { ok: false, error: errMsg };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      lastCacheStatus = { kind: "failed", error: errMsg };
      renderFeedbackStates();
      return { ok: false, error: errMsg };
    } finally {
      clearingCache = false;
      if (clearCacheBtn) {
        clearCacheBtn.disabled = false;
        clearCacheBtn.removeAttribute?.("disabled");
      }
    }
  }

  function updateApiKeyToggleLabel() {
    const dict = t();
    toggleApiKeyBtn.setAttribute(
      "aria-label",
      apiKeyVisible ? dict.apiKeyHideLabel : dict.apiKeyShowLabel,
    );
  }

  function renderFeedbackStates() {
    const dict = t();

    if (!lastConfigError) {
      configError.textContent = "";
    } else if (lastConfigError.kind === "aiValidation") {
      const entry = getProviderCatalogEntry(lastConfigError.draft?.provider);
      const check = validateAiConfig(lastConfigError.draft, {
        locale: currentLocale,
        requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
      });
      configError.textContent = check.ok ? "" : check.error;
    }

    if (!lastTestResult) {
      testResult.textContent = "";
      setTone(testResult, "");
    } else if (lastTestResult.kind === "notSaved") {
      const entry = getProviderCatalogEntry(lastTestResult.draft?.provider);
      const check = validateAiConfig(lastTestResult.draft, {
        locale: currentLocale,
        requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
      });
      setTone(testResult, "error");
      testResult.textContent = dict.configNotSaved(check.ok ? "" : check.error);
    } else if (lastTestResult.kind === "saved") {
      setTone(testResult, "ok");
      testResult.textContent = dict.configSaved(
        lastTestResult.provider,
        lastTestResult.model,
      );
    } else if (lastTestResult.kind === "testBlocked") {
      const entry = getProviderCatalogEntry(lastTestResult.draft?.provider);
      const check = validateAiConfig(lastTestResult.draft, {
        locale: currentLocale,
        requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
      });
      setTone(testResult, "error");
      testResult.textContent = dict.testNotStarted(check.ok ? "" : check.error);
    } else if (lastTestResult.kind === "loading") {
      setTone(testResult, "loading");
      testResult.textContent = dict.testLoading;
    } else if (lastTestResult.kind === "fail") {
      const msg = lastTestResult.useDefaultError
        ? formatErrorMessage(currentLocale, "testFailed")
        : lastTestResult.error;
      setTone(testResult, "error");
      testResult.textContent = dict.testFailed(lastTestResult.code, msg);
    } else if (lastTestResult.kind === "success") {
      setTone(testResult, "ok");
      testResult.textContent = dict.testSuccess(
        lastTestResult.latencyMs,
        lastTestResult.thinkingLevel,
        lastTestResult.sample,
      );
    }

    if (!lastTargetLangError) {
      targetLangError.textContent = "";
    } else {
      const check = validateTargetLang(lastTargetLangError.rawValue, {
        locale: currentLocale,
      });
      targetLangError.textContent = check.ok ? "" : check.error;
    }

    if (!lastPrefsStatus) {
      prefsStatus.textContent = "";
      setTone(prefsStatus, "");
    } else if (lastPrefsStatus.kind === "saved") {
      setTone(prefsStatus, "ok");
      prefsStatus.textContent = dict.prefsSaved;
    } else if (lastPrefsStatus.kind === "failed") {
      const check = validateTargetLang(lastPrefsStatus.rawValue, {
        locale: currentLocale,
      });
      setTone(prefsStatus, "error");
      prefsStatus.textContent = dict.prefsSaveFailed(
        check.ok ? "" : check.error,
      );
    }

    if (cacheStatus) {
      if (!lastCacheStatus) {
        cacheStatus.textContent = "";
        setTone(cacheStatus, "");
      } else if (lastCacheStatus.kind === "clearing") {
        setTone(cacheStatus, "muted");
        cacheStatus.textContent = dict.cacheClearing;
      } else if (lastCacheStatus.kind === "cleared") {
        setTone(cacheStatus, "ok");
        cacheStatus.textContent = dict.cacheCleared;
      } else if (lastCacheStatus.kind === "failed") {
        setTone(cacheStatus, "error");
        cacheStatus.textContent = dict.cacheClearFailed(lastCacheStatus.error);
      }
    }

    renderModelFetchStatus();
  }

  function getActiveScopeKey(
    providerId = selectedProviderId,
    rawBaseUrl = baseUrlInput.value,
  ) {
    return buildFetchedModelsScopeKey(providerId, rawBaseUrl);
  }

  function getLiveModelsScope(
    providerId = selectedProviderId,
    rawBaseUrl = baseUrlInput.value,
  ) {
    const scopeKey = getActiveScopeKey(providerId, rawBaseUrl);
    return fetchedModelsCache[scopeKey] ?? null;
  }

  function countNewModelsInScope(providerId, liveScope) {
    if (!liveScope || !Array.isArray(liveScope.models)) return 0;
    if (isCustomProvider(providerId)) return liveScope.models.length;
    let count = 0;
    for (const item of liveScope.models) {
      if (!getCatalogModel(providerId, item.id)) count += 1;
    }
    return count;
  }

  function hasPickerModelsForProvider(
    providerId = selectedProviderId,
    rawBaseUrl = baseUrlInput.value,
  ) {
    if (!isCustomProvider(providerId)) return true;
    const liveScope = getLiveModelsScope(providerId, rawBaseUrl);
    return Boolean(liveScope && liveScope.models.length > 0);
  }

  function renderModelFetchStatus() {
    if (!modelFetchStatus) return;
    const dict = t();
    const activeScopeKey = getActiveScopeKey();

    if (
      lastModelFetchFeedback &&
      (!lastModelFetchFeedback.scopeKey ||
        lastModelFetchFeedback.scopeKey === activeScopeKey)
    ) {
      if (lastModelFetchFeedback.kind === "loading") {
        setTone(modelFetchStatus, "loading");
        modelFetchStatus.textContent = dict.modelFetchLoading;
        return;
      }
      if (lastModelFetchFeedback.kind === "blocked") {
        const entry = getProviderCatalogEntry(lastModelFetchFeedback.draft?.provider);
        const check = validateModelListRequest(lastModelFetchFeedback.draft, {
          locale: currentLocale,
          allowsPublicModelList: lastModelFetchFeedback.allowsPublicModelList,
          requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
        });
        setTone(modelFetchStatus, "error");
        modelFetchStatus.textContent = dict.modelFetchBlocked(
          check.ok ? "" : check.error,
        );
        return;
      }
      if (lastModelFetchFeedback.kind === "fail") {
        const msg = lastModelFetchFeedback.useDefaultError
          ? formatErrorMessage(currentLocale, "modelListFailed", {
              provider: selectedProviderId,
            })
          : lastModelFetchFeedback.error;
        setTone(modelFetchStatus, "error");
        modelFetchStatus.textContent = dict.modelFetchFailed(
          lastModelFetchFeedback.code,
          msg,
        );
        return;
      }
      if (lastModelFetchFeedback.kind === "success") {
        setTone(modelFetchStatus, "ok");
        modelFetchStatus.textContent = isCustomProvider(selectedProviderId)
          ? dict.modelFetchSuccessCustom(lastModelFetchFeedback.totalCount)
          : dict.modelFetchSuccess(
              lastModelFetchFeedback.totalCount,
              lastModelFetchFeedback.newCount,
            );
        return;
      }
    }

    const cachedScope = getLiveModelsScope();
    if (cachedScope && cachedScope.models.length > 0) {
      const timeLabel = formatRelativeTime(cachedScope.fetchedAt, dict);
      setTone(modelFetchStatus, "muted");
      if (isCustomProvider(selectedProviderId)) {
        modelFetchStatus.textContent = dict.modelFetchCachedHintCustom(
          cachedScope.models.length,
          timeLabel,
        );
      } else {
        const newCount = countNewModelsInScope(selectedProviderId, cachedScope);
        modelFetchStatus.textContent = dict.modelFetchCachedHint(
          cachedScope.models.length,
          newCount,
          timeLabel,
        );
      }
      return;
    }

    modelFetchStatus.textContent = "";
    setTone(modelFetchStatus, "");
  }

  function updateRefreshModelsButtonLabel() {
    if (!refreshModelsBtn) return;
    const dict = t();
    if (refreshModelsLabel) {
      refreshModelsLabel.textContent = fetchingModels
        ? dict.refreshModelsLoading
        : dict.refreshModelsBtn;
    }
    refreshModelsBtn.setAttribute?.("aria-label", dict.refreshModelsAriaLabel);
  }

  function updateModelFooterAction() {
    if (!hasPickerModelsForProvider(selectedProviderId)) {
      modelPicker.setFooterAction(null);
      return;
    }
    modelPicker.setFooterAction({
      value: CUSTOM_MODEL_OPTION,
      label: t().modelPickerFooterAction,
      active: customModelMode,
      onTrigger() {
        enterCustomModelMode(customModelInput.value || "", true);
      },
    });
  }

  function enterCustomModelMode(initialValue = "", focusInput = false) {
    const dict = t();
    customModelMode = true;
    const trimmed = String(initialValue ?? "").trim();
    if (hasPickerModelsForProvider(selectedProviderId)) {
      modelPicker.setCustomDisplay({
        value: CUSTOM_MODEL_OPTION,
        label: dict.modelPickerCustomDisplayLabel,
        tags: [{ text: dict.modelPickerCustomDisplayTag, tone: "accent" }],
      });
    }
    customModelInput.value = trimmed;
    setHidden(customModelInput, false);
    updateModelFooterAction();
    lastConfigError = null;
    configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
    if (focusInput && typeof customModelInput.focus === "function") {
      customModelInput.focus();
    }
  }

  function resolveFormModelValue() {
    if (customModelMode || !hasPickerModelsForProvider(selectedProviderId)) {
      return String(customModelInput.value || "").trim();
    }
    return String(modelPicker.getValue() || "").trim();
  }

  function isCurrentModelUnlisted() {
    const modelId = resolveFormModelValue();
    return (
      isCustomProvider(selectedProviderId) ||
      (modelId.length > 0 && !getCatalogModel(selectedProviderId, modelId))
    );
  }

  function readAiDraft() {
    return normalizeAiConfig({
      provider: selectedProviderId,
      model: resolveFormModelValue(),
      apiKey: apiKeyInput.value,
      baseUrl: baseUrlInput.value,
      customThinkingMode: isCurrentModelUnlisted()
        ? selectedCustomThinkingMode
        : CUSTOM_THINKING_MODES.AUTO,
    });
  }

  function updateDirtyState() {
    const saved = normalizeAiConfig(config);
    const draft = readAiDraft();
    dirty = !isSameAiConfig(saved, draft);
    setHidden(dirtyBadge, !dirty);
    if (dirty) {
      resetConfigBtn.removeAttribute?.("disabled");
      resetConfigBtn.disabled = false;
    } else {
      resetConfigBtn.setAttribute?.("disabled", "");
      resetConfigBtn.disabled = true;
    }
  }

  function updateCustomThinkingUi() {
    if (!customThinkingField && !customThinkingPicker) return;
    const isUnlisted = isCurrentModelUnlisted();
    setHidden(customThinkingField, !isUnlisted);
    if (!customThinkingPicker) return;
    const options = buildCustomThinkingOptions(selectedProviderId, currentLocale);
    customThinkingPicker.setOptions(options);
    const allowed = new Set(options.map((opt) => opt.value));
    if (!allowed.has(selectedCustomThinkingMode)) {
      selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
    }
    customThinkingPicker.setValue(selectedCustomThinkingMode, { silent: true });
  }

  function updateThinkingInfo() {
    const dict = t();
    const providerId = selectedProviderId;
    const modelId = resolveFormModelValue();
    updateCustomThinkingUi();
    if (!modelId) {
      setTone(thinkingInfo, "muted");
      thinkingInfo.textContent = dict.thinkingEmpty;
      return;
    }
    const catalogModel = getCatalogModel(providerId, modelId);
    if (!catalogModel) {
      const mode = normalizeCustomThinkingMode(selectedCustomThinkingMode);
      if (mode !== CUSTOM_THINKING_MODES.AUTO) {
        const modeLabel = dict.customThinkingModes[mode]?.label || mode;
        setTone(thinkingInfo, "ok");
        thinkingInfo.textContent = dict.thinkingCustomDisabled(
          modelId,
          modeLabel,
        );
      } else {
        setTone(thinkingInfo, "neutral");
        thinkingInfo.textContent = dict.thinkingCustom(modelId);
      }
      return;
    }
    if (!catalogModel.reasoning || catalogModel.lowestThinkingLevel === "off") {
      setTone(thinkingInfo, "ok");
      thinkingInfo.textContent = dict.thinkingOff;
    } else {
      setTone(thinkingInfo, "accent");
      thinkingInfo.textContent = dict.thinkingClamped(
        catalogModel.lowestThinkingLevel,
      );
    }
  }

  function updateBaseUrlUi(expandedOverride) {
    const dict = t();
    const entry = getProviderCatalogEntry(selectedProviderId);
    const custom = isCustomProvider(selectedProviderId);
    const requiresBaseUrl = custom || Boolean(entry?.requiresBaseUrl);
    const overrideCopy = dict.providerBaseUrlOverrides?.[selectedProviderId];
    const currentUrl = String(baseUrlInput.value || "").trim();

    if (typeof expandedOverride === "boolean") {
      baseUrlExpanded = expandedOverride;
    }
    if (requiresBaseUrl) {
      baseUrlExpanded = true;
    }

    if (requiresBaseUrl) {
      setHidden(baseUrlToggleBtn, true);
      setHidden(baseUrlRequiredLabel, false);
      setHidden(baseUrlPanel, false);
      baseUrlInput.setAttribute(
        "placeholder",
        overrideCopy?.placeholder || dict.baseUrlPlaceholderCustom,
      );
      if (baseUrlHint) {
        baseUrlHint.textContent =
          overrideCopy?.hint ||
          (custom ? dict.baseUrlHintCustom : dict.baseUrlHintRequiredBuiltin);
      }
      return;
    }

    setHidden(baseUrlToggleBtn, false);
    setHidden(baseUrlRequiredLabel, true);
    setHidden(baseUrlPanel, !baseUrlExpanded);
    baseUrlToggleBtn?.setAttribute?.(
      "aria-expanded",
      baseUrlExpanded ? "true" : "false",
    );
    baseUrlToggleBtn?.classList?.toggle?.("is-open", baseUrlExpanded);

    const defaultUrl = entry?.defaultBaseUrl || "";
    baseUrlInput.setAttribute(
      "placeholder",
      overrideCopy?.placeholder ||
        (defaultUrl
          ? dict.baseUrlPlaceholderWithDefault(defaultUrl)
          : dict.baseUrlPlaceholderDefault),
    );

    if (baseUrlToggleMeta) {
      if (currentUrl) {
        baseUrlToggleMeta.textContent = dict.baseUrlMetaCustom;
        setTone(baseUrlToggleMeta, "accent");
      } else if (defaultUrl) {
        baseUrlToggleMeta.textContent = dict.baseUrlMetaDefault(
          extractHost(defaultUrl),
        );
        setTone(baseUrlToggleMeta, "muted");
      } else {
        baseUrlToggleMeta.textContent = "";
        setTone(baseUrlToggleMeta, "");
      }
    }

    if (baseUrlHint) {
      baseUrlHint.textContent =
        overrideCopy?.hint ||
        (defaultUrl
          ? dict.baseUrlHintWithDefault(defaultUrl)
          : dict.baseUrlHintFallback);
    }
  }

  function updateProviderHints(providerId) {
    const dict = t();
    const custom = isCustomProvider(providerId);
    setHidden(apiKeyRequiredMark, custom);
    setHidden(apiKeyOptionalTag, !custom);

    if (custom) {
      apiKeyInput.setAttribute("placeholder", dict.apiKeyPlaceholderCustom);
      apiKeyHint.textContent = dict.apiKeyHintCustom;
    } else {
      apiKeyInput.setAttribute("placeholder", dict.apiKeyPlaceholderBuiltin);
      apiKeyHint.textContent = dict.apiKeyHintBuiltin;
    }
  }

  function populateModelForProvider(providerId, preferredModel = "") {
    const dict = t();
    const entry = getProviderCatalogEntry(providerId);
    const customProvider = isCustomProvider(providerId);
    const liveScope = getLiveModelsScope(providerId, baseUrlInput.value);
    const showPicker = !customProvider || Boolean(liveScope && liveScope.models.length > 0);
    const trimmedPreferred = String(preferredModel || "").trim();

    if (!showPicker) {
      customModelMode = true;
      setHidden(modelPickerRoot, true);
      modelPicker.setOptions([]);
      modelPicker.setValue("", { silent: true });
      modelPicker.setFooterAction(null);
      customModelInput.value = trimmedPreferred;
      customModelInput.setAttribute("placeholder", dict.customModelPlaceholder);
      setHidden(customModelInput, false);
    } else {
      const modelOptions = buildModelOptions(entry, currentLocale, liveScope);
      const knownIds = new Set(modelOptions.map((item) => item.value));
      setHidden(modelPickerRoot, false);
      modelPicker.setOptions(modelOptions);

      if (trimmedPreferred && knownIds.has(trimmedPreferred)) {
        customModelMode = false;
        modelPicker.setValue(trimmedPreferred, { silent: true });
        customModelInput.value = "";
        setHidden(customModelInput, true);
      } else if (trimmedPreferred) {
        customModelMode = true;
        modelPicker.setCustomDisplay({
          value: CUSTOM_MODEL_OPTION,
          label: dict.modelPickerCustomDisplayLabel,
          tags: [{ text: dict.modelPickerCustomDisplayTag, tone: "accent" }],
        });
        customModelInput.value = trimmedPreferred;
        setHidden(customModelInput, false);
      } else {
        customModelMode = false;
        modelPicker.setValue("", { silent: true });
        customModelInput.value = "";
        setHidden(customModelInput, true);
      }
      updateModelFooterAction();
    }

    updateProviderHints(providerId);
    updateThinkingInfo();
    renderModelFetchStatus();
  }

  function handleProviderChanged(nextProviderId) {
    selectedProviderId = String(nextProviderId || "").trim();
    selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
    lastConfigError = null;
    lastTestResult = null;
    lastModelFetchFeedback = null;
    configError.textContent = "";
    testResult.textContent = "";
    setTone(testResult, "");
    populateModelForProvider(selectedProviderId, "");
    const nextEntry = getProviderCatalogEntry(selectedProviderId);
    const shouldExpand =
      isCustomProvider(selectedProviderId) ||
      Boolean(nextEntry?.requiresBaseUrl) ||
      String(baseUrlInput.value || "").trim().length > 0;
    updateBaseUrlUi(shouldExpand);
    updateDirtyState();
  }

  function selectProvider(providerId) {
    const resolved = String(providerId || "").trim();
    providerPicker.setValue(resolved, { silent: true });
    handleProviderChanged(resolved);
  }

  function selectModel(modelId) {
    const trimmed = String(modelId || "").trim();
    const showPicker = hasPickerModelsForProvider(selectedProviderId);
    const liveScope = getLiveModelsScope(selectedProviderId, baseUrlInput.value);
    const isKnownOption =
      Boolean(getCatalogModel(selectedProviderId, trimmed)) ||
      Boolean(liveScope?.models?.some((m) => m.id === trimmed));

    if (!showPicker) {
      customModelMode = true;
      customModelInput.value = trimmed;
      setHidden(customModelInput, false);
    } else if (!trimmed) {
      customModelMode = false;
      selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
      modelPicker.setValue("", { silent: true });
      customModelInput.value = "";
      setHidden(customModelInput, true);
      updateModelFooterAction();
    } else if (isKnownOption) {
      customModelMode = false;
      if (getCatalogModel(selectedProviderId, trimmed)) {
        selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
      }
      modelPicker.setValue(trimmed, { silent: true });
      customModelInput.value = "";
      setHidden(customModelInput, true);
      updateModelFooterAction();
    } else {
      enterCustomModelMode(trimmed, false);
      return;
    }
    lastConfigError = null;
    configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
  }

  function updateStatusViews() {
    const dict = t();
    const entry = getProviderCatalogEntry(config.provider);
    const validation = validateAiConfig(config, {
      locale: currentLocale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (validation.ok) {
      const saved = validation.aiConfig;
      setTone(aiStatusPill, "ok");
      aiStatusText.textContent = dict.statusReady(saved.provider, saved.model);
      aiStatusPill.setAttribute?.(
        "title",
        dict.statusReadyTitle(saved.provider, saved.model),
      );
    } else {
      setTone(aiStatusPill, "warn");
      aiStatusText.textContent = dict.statusUnconfigured;
      aiStatusPill.setAttribute?.("title", dict.statusUnconfiguredTitle);
    }
  }

  function applyConfigToForm() {
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    selectedProviderId = config.provider || defaultProvider;
    selectedCustomThinkingMode = normalizeCustomThinkingMode(
      config.customThinkingMode,
    );
    providerPicker.setValue(selectedProviderId, { silent: true });
    apiKeyInput.value = config.apiKey;
    baseUrlInput.value = config.baseUrl;
    populateModelForProvider(selectedProviderId, config.model);
    const entry = getProviderCatalogEntry(selectedProviderId);
    const shouldExpandBaseUrl =
      isCustomProvider(selectedProviderId) ||
      Boolean(entry?.requiresBaseUrl) ||
      config.baseUrl.length > 0;
    updateBaseUrlUi(shouldExpandBaseUrl);
    lastConfigError = null;
    configError.textContent = "";
    updateDirtyState();
    updateStatusViews();
  }

  function readSelectedTargetLang() {
    return targetLangEn.checked
      ? TARGET_LANG_OPTIONS.EN
      : TARGET_LANG_OPTIONS.ZH_CN;
  }

  function populatePreferences() {
    modeBilingual.checked = config.displayMode !== DISPLAY_MODES.REPLACE;
    modeReplace.checked = config.displayMode === DISPLAY_MODES.REPLACE;
    const selectedLang = resolveSelectableTargetLang(config.targetLang);
    targetLangZhCn.checked = selectedLang === TARGET_LANG_OPTIONS.ZH_CN;
    targetLangEn.checked = selectedLang === TARGET_LANG_OPTIONS.EN;
    lastTargetLangError = null;
    targetLangError.textContent = "";
  }

  function applyLocale(nextLocale) {
    currentLocale = resolveUiLocale(nextLocale);
    const dict = t();
    applyStaticI18n(doc, currentLocale, dict);
    testConnectionBtn.textContent = dict.testConnectionBtn;
    resetConfigBtn.textContent = dict.resetConfigBtn;
    saveConfigBtn.textContent = dict.saveConfigBtn;
    savePrefsBtn.textContent = dict.savePrefsBtn;
    if (clearCacheBtn) clearCacheBtn.textContent = dict.clearCacheBtn;

    customThinkingPicker?.setLabels({
      ariaLabel: dict.customThinkingPickerAriaLabel,
      placeholder: dict.customThinkingPickerPlaceholder,
      searchPlaceholder: dict.customThinkingPickerSearchPlaceholder,
      emptyText: dict.modelPickerEmptyText,
      clearLabel: dict.modelPickerClearLabel,
    });

    providerPicker.setLabels({
      ariaLabel: dict.providerPickerAriaLabel,
      placeholder: dict.providerPickerPlaceholder,
      searchPlaceholder: dict.providerPickerSearchPlaceholder,
      emptyText: dict.providerPickerEmptyText,
      clearLabel: dict.modelPickerClearLabel,
    });
    providerPicker.setOptions(buildProviderOptions(currentLocale));

    modelPicker.setLabels({
      ariaLabel: dict.modelPickerAriaLabel,
      placeholder: dict.modelPickerPlaceholder,
      searchPlaceholder: dict.modelPickerSearchPlaceholder,
      emptyText: dict.modelPickerEmptyText,
      clearLabel: dict.modelPickerClearLabel,
    });
    if (hasPickerModelsForProvider(selectedProviderId)) {
      const entry = getProviderCatalogEntry(selectedProviderId);
      const liveScope = getLiveModelsScope(selectedProviderId, baseUrlInput.value);
      modelPicker.setOptions(buildModelOptions(entry, currentLocale, liveScope));
      if (customModelMode) {
        modelPicker.setCustomDisplay({
          value: CUSTOM_MODEL_OPTION,
          label: dict.modelPickerCustomDisplayLabel,
          tags: [{ text: dict.modelPickerCustomDisplayTag, tone: "accent" }],
        });
      }
    }
    customModelInput.setAttribute("placeholder", dict.customModelPlaceholder);
    updateRefreshModelsButtonLabel();
    if (aboutCatalogValue && BUILTIN_CATALOG_DATE) {
      aboutCatalogValue.textContent = dict.metaCatalogLabel(BUILTIN_CATALOG_DATE);
      setHidden(aboutCatalogValue, false);
      setHidden(aboutCatalogSep, false);
    }
    updateModelFooterAction();
    updateProviderHints(selectedProviderId);
    updateApiKeyToggleLabel();
    updateThinkingInfo();
    updateBaseUrlUi();
    updateStatusViews();
    renderCacheStats();
    renderFeedbackStates();
  }

  async function refreshModels() {
    if (destroyed) {
      return { ok: false, code: "BAD_REQUEST", error: t().destroyedError };
    }
    if (fetchingModels) {
      return { ok: false, code: "BUSY", error: t().modelFetchBusyError };
    }

    const draft = readAiDraft();
    const entry = getProviderCatalogEntry(draft.provider);
    const allowsPublicModelList = Boolean(entry?.allowsPublicModelList);
    const scopeKey = buildFetchedModelsScopeKey(draft.provider, draft.baseUrl);
    const validation = validateModelListRequest(draft, {
      locale: currentLocale,
      allowsPublicModelList,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (!validation.ok) {
      lastModelFetchFeedback = {
        kind: "blocked",
        scopeKey,
        draft,
        allowsPublicModelList,
      };
      renderModelFetchStatus();
      return validation;
    }

    fetchingModels = true;
    if (refreshModelsBtn) {
      refreshModelsBtn.setAttribute?.("disabled", "");
      refreshModelsBtn.disabled = true;
      refreshModelsBtn.setAttribute?.("data-loading", "true");
    }
    updateRefreshModelsButtonLabel();
    lastModelFetchFeedback = { kind: "loading", scopeKey };
    renderModelFetchStatus();

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.LIST_MODELS,
        aiConfig: validation.request,
        targetLang: readSelectedTargetLang(),
        locale: currentLocale,
      });
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? err.message
            : formatErrorMessage(currentLocale, "modelListFailed", {
                provider: validation.request.provider,
              }),
      };
    } finally {
      fetchingModels = false;
      if (refreshModelsBtn) {
        refreshModelsBtn.removeAttribute?.("disabled");
        refreshModelsBtn.disabled = false;
        refreshModelsBtn.removeAttribute?.("data-loading");
      }
      updateRefreshModelsButtonLabel();
    }

    if (destroyed) {
      return { ok: false, code: "BAD_REQUEST", error: t().destroyedError };
    }

    if (!response || !response.ok || !Array.isArray(response.models)) {
      const code = response?.code || "UPSTREAM_ERROR";
      const hasError = Boolean(response?.error);
      const msg = hasError
        ? response.error
        : formatErrorMessage(currentLocale, "modelListFailed", {
            provider: validation.request.provider,
          });
      lastModelFetchFeedback = {
        kind: "fail",
        scopeKey,
        code,
        error: msg,
        useDefaultError: !hasError,
      };
      renderModelFetchStatus();
      return response || { ok: false, code, error: msg };
    }

    const fetchedAt =
      typeof response.fetchedAt === "number" && Number.isFinite(response.fetchedAt)
        ? response.fetchedAt
        : Date.now();
    fetchedModelsCache = normalizeFetchedModelsCache({
      ...fetchedModelsCache,
      [scopeKey]: {
        fetchedAt,
        models: response.models,
      },
    });
    const storedScope = fetchedModelsCache[scopeKey];
    const totalCount = storedScope?.models?.length ?? response.models.length;
    const newCount = countNewModelsInScope(
      validation.request.provider,
      storedScope,
    );
    lastModelFetchFeedback = {
      kind: "success",
      scopeKey,
      totalCount,
      newCount,
    };

    try {
      await adapter.storage.set({
        [FETCHED_MODELS_STORAGE_KEY]: fetchedModelsCache,
      });
    } catch {
      // Keep in-memory fetched list even if storage persistence fails.
    }

    if (getActiveScopeKey() === scopeKey) {
      const preservedModel = resolveFormModelValue();
      populateModelForProvider(selectedProviderId, preservedModel);
      updateDirtyState();
    } else {
      renderModelFetchStatus();
    }

    return {
      ...response,
      totalCount,
      newCount,
    };
  }

  function resetAiFormToSaved() {
    lastModelFetchFeedback = null;
    applyConfigToForm();
    lastTestResult = null;
    testResult.textContent = "";
    setTone(testResult, "");
    renderModelFetchStatus();
    return { ok: true, aiConfig: normalizeAiConfig(config) };
  }

  async function saveConfig() {
    if (destroyed) {
      return { ok: false, code: "BAD_REQUEST", error: t().destroyedError };
    }
    lastConfigError = null;
    configError.textContent = "";

    const draft = readAiDraft();
    const entry = getProviderCatalogEntry(draft.provider);
    const validation = validateAiConfig(draft, {
      locale: currentLocale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (!validation.ok) {
      lastConfigError = { kind: "aiValidation", draft };
      lastTestResult = { kind: "notSaved", draft };
      renderFeedbackStates();
      return validation;
    }

    const saved = validation.aiConfig;
    config = normalizeConfig({ ...config, ...saved });
    await adapter.storage.set({
      provider: saved.provider,
      model: saved.model,
      apiKey: saved.apiKey,
      baseUrl: saved.baseUrl,
      customThinkingMode: saved.customThinkingMode,
    });

    updateDirtyState();
    updateStatusViews();
    updateBaseUrlUi();
    lastTestResult = {
      kind: "saved",
      provider: saved.provider,
      model: saved.model,
    };
    renderFeedbackStates();
    return { ok: true, aiConfig: saved, config };
  }

  async function testConnection() {
    if (destroyed) {
      return { ok: false, code: "BAD_REQUEST", error: t().destroyedError };
    }
    if (testing) {
      return { ok: false, code: "BUSY", error: t().testBusyError };
    }
    lastConfigError = null;
    configError.textContent = "";

    const draft = readAiDraft();
    const entry = getProviderCatalogEntry(draft.provider);
    const validation = validateAiConfig(draft, {
      locale: currentLocale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (!validation.ok) {
      lastConfigError = { kind: "aiValidation", draft };
      lastTestResult = { kind: "testBlocked", draft };
      renderFeedbackStates();
      return validation;
    }

    testing = true;
    testConnectionBtn.setAttribute?.("disabled", "");
    testConnectionBtn.disabled = true;
    testConnectionBtn.setAttribute?.("data-loading", "true");
    lastTestResult = { kind: "loading" };
    renderFeedbackStates();

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TEST_CONNECTION,
        aiConfig: validation.aiConfig,
        targetLang: readSelectedTargetLang(),
        locale: currentLocale,
      });
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? err.message
            : formatErrorMessage(currentLocale, "testFailed"),
      };
    } finally {
      testing = false;
      testConnectionBtn.removeAttribute?.("disabled");
      testConnectionBtn.disabled = false;
      testConnectionBtn.removeAttribute?.("data-loading");
    }

    if (!response || !response.ok) {
      const code = response?.code || "UPSTREAM_ERROR";
      const hasError = Boolean(response?.error);
      const msg = hasError
        ? response.error
        : formatErrorMessage(currentLocale, "testFailed");
      lastTestResult = {
        kind: "fail",
        code,
        error: msg,
        useDefaultError: !hasError,
      };
      renderFeedbackStates();
      return response || { ok: false, code, error: msg };
    }

    lastTestResult = {
      kind: "success",
      latencyMs: response.latencyMs,
      thinkingLevel: response.thinkingLevel,
      sample: response.sample,
    };
    renderFeedbackStates();
    return response;
  }

  async function savePreferences() {
    if (destroyed) {
      return { ok: false, code: "BAD_REQUEST", error: t().destroyedError };
    }
    lastTargetLangError = null;
    lastPrefsStatus = null;
    renderFeedbackStates();

    const rawLang = readSelectedTargetLang();
    const langCheck = validateTargetLang(rawLang, { locale: currentLocale });
    if (!langCheck.ok) {
      lastTargetLangError = { rawValue: rawLang };
      lastPrefsStatus = { kind: "failed", rawValue: rawLang };
      renderFeedbackStates();
      return langCheck;
    }

    const displayMode = modeReplace.checked
      ? DISPLAY_MODES.REPLACE
      : DISPLAY_MODES.BILINGUAL;

    config = normalizeConfig({
      ...config,
      displayMode,
      targetLang: langCheck.targetLang,
    });
    await adapter.storage.set({
      displayMode,
      targetLang: langCheck.targetLang,
    });
    applyLocale(config.targetLang);
    lastPrefsStatus = { kind: "saved" };
    renderFeedbackStates();
    return { ok: true, config };
  }

  applyLocale(config.targetLang);
  applyConfigToForm();
  applySectionVisibility(activeSection, false);

  for (const button of navButtons) {
    button.addEventListener?.("click", () => {
      const target = button.getAttribute?.("data-nav-target");
      if (target) applySectionVisibility(target, true);
    });
  }

  aiStatusPill.addEventListener?.("click", () => {
    if (activeSection !== "ai") {
      applySectionVisibility("ai", true);
    }
  });

  const onHashChange = () => {
    if (destroyed) return;
    applySectionVisibility(readSectionFromHash(doc), false);
  };
  doc.defaultView?.addEventListener?.("hashchange", onHashChange);

  customModelInput.addEventListener?.("input", () => {
    lastConfigError = null;
    configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
  });

  apiKeyInput.addEventListener?.("input", () => {
    lastConfigError = null;
    configError.textContent = "";
    updateDirtyState();
  });

  baseUrlInput.addEventListener?.("input", () => {
    lastConfigError = null;
    lastModelFetchFeedback = null;
    configError.textContent = "";
    const preservedModel = resolveFormModelValue();
    populateModelForProvider(selectedProviderId, preservedModel);
    updateBaseUrlUi();
    updateDirtyState();
  });

  refreshModelsBtn?.addEventListener("click", () => {
    void refreshModels();
  });

  baseUrlToggleBtn?.addEventListener?.("click", () => {
    updateBaseUrlUi(!baseUrlExpanded);
    if (baseUrlExpanded && typeof baseUrlInput.focus === "function") {
      baseUrlInput.focus();
    }
  });

  toggleApiKeyBtn.addEventListener("click", () => {
    apiKeyVisible = !apiKeyVisible;
    apiKeyInput.setAttribute("type", apiKeyVisible ? "text" : "password");
    toggleApiKeyBtn.setAttribute("data-visible", apiKeyVisible ? "true" : "false");
    toggleApiKeyBtn.setAttribute("aria-pressed", apiKeyVisible ? "true" : "false");
    updateApiKeyToggleLabel();
  });

  testConnectionBtn.addEventListener("click", () => {
    void testConnection();
  });
  resetConfigBtn.addEventListener("click", () => {
    resetAiFormToSaved();
  });
  saveConfigBtn.addEventListener("click", () => {
    void saveConfig();
  });
  savePrefsBtn.addEventListener("click", () => {
    void savePreferences();
  });
  clearCacheBtn?.addEventListener("click", () => {
    void clearCache();
  });
  for (const radio of [targetLangZhCn, targetLangEn]) {
    radio.addEventListener?.("change", () => {
      lastTargetLangError = null;
      targetLangError.textContent = "";
    });
  }

  const offStorage =
    typeof adapter.storage.onChanged === "function"
      ? adapter.storage.onChanged((changes) => {
          if (destroyed || !changes || typeof changes !== "object") return;
          const next = { ...config };
          let aiChanged = false;
          let prefsChanged = false;
          let targetLangChanged = false;
          for (const key of [
            "provider",
            "model",
            "apiKey",
            "baseUrl",
            "customThinkingMode",
          ]) {
            if (Object.prototype.hasOwnProperty.call(changes, key)) {
              next[key] = changes[key]?.newValue;
              aiChanged = true;
            }
          }
          if (Object.prototype.hasOwnProperty.call(changes, "displayMode")) {
            next.displayMode = changes.displayMode?.newValue;
            prefsChanged = true;
          }
          if (Object.prototype.hasOwnProperty.call(changes, "targetLang")) {
            next.targetLang = changes.targetLang?.newValue;
            prefsChanged = true;
            targetLangChanged = true;
          }
          if (
            Object.prototype.hasOwnProperty.call(
              changes,
              FETCHED_MODELS_STORAGE_KEY,
            )
          ) {
            fetchedModelsCache = normalizeFetchedModelsCache(
              changes[FETCHED_MODELS_STORAGE_KEY]?.newValue,
            );
            const preservedModel = resolveFormModelValue();
            populateModelForProvider(selectedProviderId, preservedModel);
          }
          config = normalizeConfig(next);
          if (aiChanged) {
            if (!dirty) {
              applyConfigToForm();
            } else {
              updateStatusViews();
              updateDirtyState();
            }
          }
          if (targetLangChanged) {
            applyLocale(config.targetLang);
          }
          if (prefsChanged) populatePreferences();
        })
      : null;

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONFIG);
      config = normalizeConfig(raw);
    } catch {
      config = normalizeConfig(DEFAULT_CONFIG);
    }
    try {
      const rawCache = await adapter.storage.get({
        [FETCHED_MODELS_STORAGE_KEY]: {},
      });
      fetchedModelsCache = normalizeFetchedModelsCache(
        rawCache?.[FETCHED_MODELS_STORAGE_KEY],
      );
    } catch {
      fetchedModelsCache = {};
    }
    applyConfigToForm();
    populatePreferences();
    applyLocale(config.targetLang);
    applySectionVisibility(readSectionFromHash(doc), false);
    void refreshCacheStats();
  })();

  function destroy() {
    destroyed = true;
    providerPicker.destroy();
    modelPicker.destroy();
    customThinkingPicker?.destroy();
    try {
      offStorage?.();
    } catch {
      // Ignore teardown failures.
    }
    try {
      doc.defaultView?.removeEventListener?.("hashchange", onHashChange);
    } catch {
      // Ignore teardown failures.
    }
  }

  return {
    ready,
    saveConfig,
    testConnection,
    resetAiFormToSaved,
    savePreferences,
    switchSection: (sectionId) => applySectionVisibility(sectionId, true),
    getActiveSection: () => activeSection,
    getLocale: () => currentLocale,
    setProvider: (providerId) => selectProvider(providerId),
    setModel: (modelId) => selectModel(modelId),
    isBaseUrlExpanded: () => baseUrlExpanded,
    toggleBaseUrl: () => updateBaseUrlUi(!baseUrlExpanded),
    clearCache,
    refreshCacheStats,
    refreshModels,
    destroy,
  };
}
