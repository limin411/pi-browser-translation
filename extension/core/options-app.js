import { assertOptionsAdapter } from "./adapter.js";
import { closeAudioContext } from "./audio-player.js";
import { createCustomSelect } from "./custom-select.js";
import { resolveUiLocale } from "./i18n-locales.js";
import {
  getOptionsMessages,
  loadOptionsMessages,
  resolveSelectableTargetLang,
} from "./i18n-options.js";
import { createOptionsActions } from "./options/actions.js";
import {
  applyStaticI18n,
  collectOptionsDom,
  findById,
  formatShortcutLabel,
  isSameAiConfig,
  readSectionFromHash,
  SECTION_KEYS,
  setHidden,
  setTone,
  writeSectionHash,
} from "./options/dom-helpers.js";
import {
  renderBaseUrlView,
  renderCacheStatsView,
  renderFeedbackStatesView,
  renderModelFetchStatusView,
  renderProviderHintsView,
  renderStatusViews,
  renderThinkingInfoView,
  renderUsageStatsView,
} from "./options/feedback-view.js";
import {
  buildCustomThinkingOptions,
  buildModelOptions,
  buildProviderOptions,
  buildTargetLangOptions,
  CUSTOM_MODEL_OPTION,
} from "./options/option-builders.js";
import {
  buildFetchedModelsScopeKey,
  CUSTOM_THINKING_MODES,
  DEFAULT_CONFIG,
  DEFAULT_SHORTCUT_SPEAK_SELECTION,
  DEFAULT_SHORTCUT_TOGGLE_PAGE,
  DEFAULT_SHORTCUT_TRANSLATE_SELECTION,
  eventToShortcut,
  FETCHED_MODELS_STORAGE_KEY,
  isCustomProvider,
  isReservedBrowserShortcut,
  MODIFIER_KEY_RE,
  normalizeAiConfig,
  normalizeConfig,
  normalizeCustomThinkingMode,
  normalizeFetchedModelsCache,
  normalizeShortcut,
  normalizeTtsConfig,
  normalizeTtsSpeed,
  SELECTION_MODES,
  TOKEN_USAGE_STORAGE_KEY,
} from "./protocol.js";
import {
  BUILTIN_CATALOG_DATE,
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "./provider-catalog.js";
import { normalizeSiteDomain } from "./site-rules.js";

export function initOptionsApp(adapter, rootDocument) {
  assertOptionsAdapter(adapter);
  const doc = rootDocument;
  const dom = collectOptionsDom(doc);
  const listenerAbort = new AbortController();
  const listenerOpt = { signal: listenerAbort.signal };
  const providerDrafts = new Map();
  let initDone = false;

  const extensionVersion = String(adapter.meta?.extensionVersion ?? "0.0.0");
  dom.versionBadge.textContent = `v${extensionVersion}`;
  if (dom.aboutVersionValue) {
    dom.aboutVersionValue.textContent = `v${extensionVersion}`;
  }

  const initialConfig = normalizeConfig(DEFAULT_CONFIG);
  const state = {
    config: initialConfig,
    currentLocale: resolveUiLocale(initialConfig.targetLang),
    activeSection: readSectionFromHash(doc),
    selectedProviderId: PROVIDER_CATALOG[0]?.id || "minimax-cn",
    selectedCustomThinkingMode: CUSTOM_THINKING_MODES.AUTO,
    selectedTargetLang: resolveSelectableTargetLang(initialConfig.targetLang),
    customModelMode: false,
    baseUrlExpanded: false,
    apiKeyVisible: false,
    ttsApiKeyVisible: false,
    testing: false,
    testingTts: false,
    fetchingModels: false,
    clearingCache: false,
    clearingUsage: false,
    dirty: false,
    dirtySections: {
      ai: false,
      preferences: false,
      tts: false,
      shortcuts: false,
    },
    destroyed: false,
    fetchedModelsCache: {},
    lastModelFetchFeedback: null,
    lastConfigError: null,
    lastTestResult: null,
    lastTargetLangError: null,
    lastTtsError: null,
    lastTtsTestResult: null,
    lastTtsStatus: null,
    shortcutDraft: {
      shortcutTogglePage: initialConfig.shortcutTogglePage,
      shortcutTranslateSelection: initialConfig.shortcutTranslateSelection,
      shortcutSpeakSelection: initialConfig.shortcutSpeakSelection,
    },
    recordingShortcut: null,
    lastShortcutsError: null,
    lastShortcutsStatus: null,
    lastPrefsStatus: null,
    lastSiteRulesStatus: null,
    lastCacheStats: null,
    lastCacheStatus: null,
    lastUsageStats: null,
    lastUsageStatus: null,
    hostPermissionsMissing: false,
    hostPermissionsDenied: false,
    requestingHostPermissions: false,
  };
  let stopTtsAudioFn = null;

  const t = () => getOptionsMessages(state.currentLocale);

  const initialDict = t();
  const providerPicker = createCustomSelect(doc, dom.providerPickerRoot, {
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

  const modelPicker = createCustomSelect(doc, dom.modelPickerRoot, {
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
      state.customModelMode = false;
      state.selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
      setHidden(dom.customModelInput, true);
      updateModelFooterAction();
      state.lastConfigError = null;
      dom.configError.textContent = "";
      updateThinkingInfo();
      updateDirtyState();
    },
    resolveCustomCreate(rawQuery) {
      const trimmed = String(rawQuery ?? "").trim();
      if (
        !trimmed ||
        // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally rejects whitespace and control characters in custom model IDs
        /[\s\x00-\x1F\x7F]/.test(trimmed) ||
        trimmed.length > 160
      ) {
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

  const customThinkingPicker = dom.customThinkingPickerRoot
    ? createCustomSelect(doc, dom.customThinkingPickerRoot, {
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
          state.selectedCustomThinkingMode =
            normalizeCustomThinkingMode(nextMode);
          updateThinkingInfo();
          updateDirtyState();
        },
      })
    : null;

  const targetLangPicker = createCustomSelect(doc, dom.targetLangPickerRoot, {
    idPrefix: "target-lang-picker",
    searchable: false,
    labelledBy: findById(doc, "target-lang-field-label")
      ? "target-lang-field-label"
      : undefined,
    ariaLabel: initialDict.targetLangPickerAriaLabel,
    placeholder: initialDict.targetLangPickerPlaceholder,
    onChange(nextLang) {
      state.selectedTargetLang = resolveSelectableTargetLang(nextLang);
      state.lastTargetLangError = null;
      state.lastPrefsStatus = null;
      dom.targetLangError.textContent = "";
      renderFeedbackStates();
      updateDirtyState();
    },
  });

  function getActiveScopeKey(
    providerId = state.selectedProviderId,
    rawBaseUrl = dom.baseUrlInput.value,
  ) {
    return buildFetchedModelsScopeKey(providerId, rawBaseUrl);
  }

  function getLiveModelsScope(
    providerId = state.selectedProviderId,
    rawBaseUrl = dom.baseUrlInput.value,
  ) {
    const scopeKey = getActiveScopeKey(providerId, rawBaseUrl);
    return state.fetchedModelsCache[scopeKey] ?? null;
  }

  function hasPickerModelsForProvider(
    providerId = state.selectedProviderId,
    rawBaseUrl = dom.baseUrlInput.value,
  ) {
    if (isCustomProvider(providerId)) {
      const liveScope = getLiveModelsScope(providerId, rawBaseUrl);
      return Boolean(liveScope && liveScope.models.length > 0);
    }
    return Boolean(getProviderCatalogEntry(providerId));
  }

  function renderUsageStats() {
    renderUsageStatsView(
      doc,
      dom,
      t(),
      state.currentLocale,
      state.lastUsageStats,
    );
  }

  function renderCacheStats() {
    renderCacheStatsView(dom, t(), state.lastCacheStats);
  }

  function renderModelFetchStatus() {
    renderModelFetchStatusView({
      dom,
      dict: t(),
      locale: state.currentLocale,
      providerId: state.selectedProviderId,
      activeScopeKey: getActiveScopeKey(),
      lastModelFetchFeedback: state.lastModelFetchFeedback,
      cachedScope: getLiveModelsScope(),
    });
  }

  function renderFeedbackStates() {
    renderFeedbackStatesView({
      dom,
      dict: t(),
      locale: state.currentLocale,
      lastConfigError: state.lastConfigError,
      lastTestResult: state.lastTestResult,
      lastTargetLangError: state.lastTargetLangError,
      lastTtsError: state.lastTtsError,
      lastTtsTestResult: state.lastTtsTestResult,
      lastTtsStatus: state.lastTtsStatus,
      lastShortcutsError: state.lastShortcutsError,
      lastShortcutsStatus: state.lastShortcutsStatus,
      lastPrefsStatus: state.lastPrefsStatus,
      lastCacheStatus: state.lastCacheStatus,
      lastUsageStatus: state.lastUsageStatus,
    });
    renderModelFetchStatus();
  }

  function renderHostPermissionsBanner() {
    if (!dom.hostPermissionsBanner) return;
    if (!state.hostPermissionsMissing) {
      if (dom.hostPermissionsFeedback) {
        dom.hostPermissionsFeedback.textContent = "";
        setHidden(dom.hostPermissionsFeedback, true);
      }
      if (dom.hostPermissionsGrantBtn) {
        dom.hostPermissionsGrantBtn.disabled = false;
        dom.hostPermissionsGrantBtn.removeAttribute?.("disabled");
      }
      setHidden(dom.hostPermissionsBanner, true);
      return;
    }
    const dict = t();
    setHidden(dom.hostPermissionsBanner, false);
    if (dom.hostPermissionsTitle) {
      dom.hostPermissionsTitle.textContent = dict.hostPermissionsTitle;
    }
    if (dom.hostPermissionsDesc) {
      dom.hostPermissionsDesc.textContent =
        adapter.meta?.browserName === "safari"
          ? dict.hostPermissionsDescSafari
          : dict.hostPermissionsDesc;
    }
    if (dom.hostPermissionsGrantBtn) {
      dom.hostPermissionsGrantBtn.textContent = dict.hostPermissionsGrantBtn;
      dom.hostPermissionsGrantBtn.disabled = state.requestingHostPermissions;
      if (state.requestingHostPermissions) {
        dom.hostPermissionsGrantBtn.setAttribute?.("disabled", "");
      } else {
        dom.hostPermissionsGrantBtn.removeAttribute?.("disabled");
      }
    }
    if (dom.hostPermissionsFeedback) {
      dom.hostPermissionsFeedback.textContent = state.hostPermissionsDenied
        ? dict.hostPermissionsDenied
        : "";
      setHidden(dom.hostPermissionsFeedback, !state.hostPermissionsDenied);
    }
  }

  async function refreshHostPermissions() {
    const permissions = adapter.permissions;
    if (!permissions || typeof permissions.contains !== "function") {
      state.hostPermissionsMissing = false;
      state.hostPermissionsDenied = false;
      renderHostPermissionsBanner();
      return;
    }
    const origins = permissions.requiredOrigins;
    if (!Array.isArray(origins) || origins.length === 0) {
      state.hostPermissionsMissing = false;
      state.hostPermissionsDenied = false;
      renderHostPermissionsBanner();
      return;
    }
    let granted = true;
    try {
      granted = Boolean(await permissions.contains(origins));
    } catch {
      granted = true;
    }
    if (state.destroyed) return;
    state.hostPermissionsMissing = !granted;
    if (granted) state.hostPermissionsDenied = false;
    renderHostPermissionsBanner();
  }

  function updateApiKeyToggleLabel() {
    const dict = t();
    dom.toggleApiKeyBtn.setAttribute(
      "aria-label",
      state.apiKeyVisible ? dict.apiKeyHideLabel : dict.apiKeyShowLabel,
    );
    dom.toggleTtsApiKeyBtn?.setAttribute(
      "aria-label",
      state.ttsApiKeyVisible
        ? dict.ttsApiKeyHideLabel
        : dict.ttsApiKeyShowLabel,
    );
  }

  function updateRefreshModelsButtonLabel() {
    if (!dom.refreshModelsBtn) return;
    const dict = t();
    if (dom.refreshModelsLabel) {
      dom.refreshModelsLabel.textContent = state.fetchingModels
        ? dict.refreshModelsLoading
        : dict.refreshModelsBtn;
    }
    dom.refreshModelsBtn.setAttribute?.(
      "aria-label",
      dict.refreshModelsAriaLabel,
    );
  }

  function updateModelFooterAction() {
    if (!hasPickerModelsForProvider(state.selectedProviderId)) {
      modelPicker.setFooterAction(null);
      return;
    }
    modelPicker.setFooterAction({
      value: CUSTOM_MODEL_OPTION,
      label: t().modelPickerFooterAction,
      active: state.customModelMode,
      onTrigger() {
        enterCustomModelMode(dom.customModelInput.value || "", true);
      },
    });
  }

  function enterCustomModelMode(initialValue = "", focusInput = false) {
    const dict = t();
    state.customModelMode = true;
    const trimmed = String(initialValue ?? "").trim();
    if (hasPickerModelsForProvider(state.selectedProviderId)) {
      modelPicker.setCustomDisplay({
        value: CUSTOM_MODEL_OPTION,
        label: dict.modelPickerCustomDisplayLabel,
        tags: [{ text: dict.modelPickerCustomDisplayTag, tone: "accent" }],
      });
    }
    dom.customModelInput.value = trimmed;
    setHidden(dom.customModelInput, false);
    updateModelFooterAction();
    state.lastConfigError = null;
    dom.configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
    if (focusInput && typeof dom.customModelInput.focus === "function") {
      dom.customModelInput.focus();
    }
  }

  function resolveFormModelValue() {
    if (
      state.customModelMode ||
      !hasPickerModelsForProvider(state.selectedProviderId)
    ) {
      return String(dom.customModelInput.value || "").trim();
    }
    return String(modelPicker.getValue() || "").trim();
  }

  function isCurrentModelUnlisted() {
    const modelId = resolveFormModelValue();
    return (
      isCustomProvider(state.selectedProviderId) ||
      (modelId.length > 0 &&
        !getCatalogModel(state.selectedProviderId, modelId))
    );
  }

  function readAiDraft() {
    return normalizeAiConfig({
      provider: state.selectedProviderId,
      model: resolveFormModelValue(),
      apiKey: dom.apiKeyInput.value,
      baseUrl: dom.baseUrlInput.value,
      customThinkingMode: isCurrentModelUnlisted()
        ? state.selectedCustomThinkingMode
        : CUSTOM_THINKING_MODES.AUTO,
    });
  }

  const DIRTY_SECTION_KEYS = ["ai", "preferences", "tts", "shortcuts"];

  function setButtonDisabled(button, disabled) {
    if (!button) return;
    if (disabled) {
      button.setAttribute?.("disabled", "");
      button.disabled = true;
    } else {
      button.removeAttribute?.("disabled");
      button.disabled = false;
    }
  }

  function computeAiDirty() {
    const saved = normalizeAiConfig(state.config);
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    const isUnconfigured =
      !saved.provider && !saved.model && !saved.apiKey && !saved.baseUrl;
    const baseline = isUnconfigured
      ? { ...saved, provider: defaultProvider }
      : saved;
    const draft = readAiDraft();
    return !isSameAiConfig(baseline, draft);
  }

  function computePreferencesDirty() {
    const saved = normalizeConfig(state.config);
    const savedLang = resolveSelectableTargetLang(saved.targetLang);
    const draftLang = resolveSelectableTargetLang(readSelectedTargetLang());
    return (
      draftLang !== savedLang ||
      readSelectedSelectionMode() !== saved.selectionMode ||
      readDictionaryEnabled() !== (saved.dictionaryEnabled !== false)
    );
  }

  function computeTtsDirty() {
    const saved = normalizeTtsConfig(state.config);
    const draft = readTtsDraft();
    if (!saved.ttsEnabled && !draft.ttsEnabled) return false;
    return (
      saved.ttsEnabled !== draft.ttsEnabled ||
      saved.ttsBaseUrl !== draft.ttsBaseUrl ||
      saved.ttsApiKey !== draft.ttsApiKey ||
      saved.ttsModel !== draft.ttsModel ||
      saved.ttsVoice !== draft.ttsVoice ||
      saved.ttsSpeed !== draft.ttsSpeed
    );
  }

  function computeShortcutsDirty() {
    const saved = normalizeConfig(state.config);
    const draft = readShortcutsDraft();
    return (
      normalizeShortcut(draft.shortcutTogglePage, "") !==
        saved.shortcutTogglePage ||
      normalizeShortcut(draft.shortcutTranslateSelection, "") !==
        saved.shortcutTranslateSelection ||
      normalizeShortcut(draft.shortcutSpeakSelection, "") !==
        saved.shortcutSpeakSelection
    );
  }

  function renderDirtyIndicators() {
    const dict = t();
    const sections = state.dirtySections;
    const badges = dom.dirtyBadges ?? {};
    const dots = dom.navDirtyDots ?? {};
    for (const key of DIRTY_SECTION_KEYS) {
      const isDirty = Boolean(sections?.[key]);
      setHidden(badges[key], !isDirty);
      setHidden(dots[key], !isDirty);
    }
    setHidden(dom.dirtyBadge, !sections.ai);
    setButtonDisabled(dom.resetConfigBtn, !sections.ai);
    setButtonDisabled(dom.resetPrefsBtn, !sections.preferences);
    setButtonDisabled(dom.resetTtsBtn, !sections.tts);

    const navLabels = {
      ai: dict.navAi,
      preferences: dict.navPreferences,
      tts: dict.navTts,
      shortcuts: dict.navShortcuts,
    };
    for (const button of dom.navButtons) {
      const target = button.getAttribute?.("data-nav-target");
      if (!target || !Object.hasOwn(navLabels, target)) continue;
      if (sections[target]) {
        button.setAttribute?.(
          "aria-label",
          `${navLabels[target]} — ${dict.dirtyBadge}`,
        );
      } else {
        button.removeAttribute?.("aria-label");
      }
    }
  }

  function computeDirtySections() {
    return {
      ai: computeAiDirty(),
      preferences: computePreferencesDirty(),
      tts: computeTtsDirty(),
      shortcuts: computeShortcutsDirty(),
    };
  }

  function updateDirtyState() {
    const sections = computeDirtySections();
    state.dirtySections = sections;
    state.dirty = sections.ai;
    renderDirtyIndicators();
    return sections;
  }

  function hasUnsavedChanges() {
    const sections = computeDirtySections();
    return DIRTY_SECTION_KEYS.some((key) => Boolean(sections[key]));
  }

  function updateCustomThinkingUi() {
    if (!dom.customThinkingField && !customThinkingPicker) return;
    const isUnlisted = isCurrentModelUnlisted();
    setHidden(dom.customThinkingField, !isUnlisted);
    if (!customThinkingPicker) return;
    const options = buildCustomThinkingOptions(
      state.selectedProviderId,
      state.currentLocale,
    );
    customThinkingPicker.setOptions(options);
    const allowed = new Set(options.map((opt) => opt.value));
    if (!allowed.has(state.selectedCustomThinkingMode)) {
      state.selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
    }
    customThinkingPicker.setValue(state.selectedCustomThinkingMode, {
      silent: true,
    });
  }

  function updateThinkingInfo() {
    updateCustomThinkingUi();
    renderThinkingInfoView({
      dom,
      dict: t(),
      providerId: state.selectedProviderId,
      modelId: resolveFormModelValue(),
      customThinkingMode: state.selectedCustomThinkingMode,
    });
  }

  function updateBaseUrlUi(expandedOverride) {
    const nextExpanded =
      typeof expandedOverride === "boolean"
        ? expandedOverride
        : state.baseUrlExpanded;
    state.baseUrlExpanded = renderBaseUrlView({
      dom,
      dict: t(),
      providerId: state.selectedProviderId,
      currentUrl: String(dom.baseUrlInput.value || "").trim(),
      expanded: nextExpanded,
    });
  }

  function updateProviderHints(providerId) {
    renderProviderHintsView({ dom, dict: t(), providerId });
  }

  function updateStatusViews() {
    renderStatusViews({
      dom,
      dict: t(),
      locale: state.currentLocale,
      config: state.config,
    });
  }

  function populateModelForProvider(
    providerId,
    preferredModel = "",
    preserveEmptyCustomMode = false,
  ) {
    const dict = t();
    const entry = getProviderCatalogEntry(providerId);
    const customProvider = isCustomProvider(providerId);
    const liveScope = getLiveModelsScope(providerId, dom.baseUrlInput.value);
    const showPicker =
      Boolean(entry) &&
      (!customProvider || Boolean(liveScope && liveScope.models.length > 0));
    const trimmedPreferred = String(preferredModel || "").trim();

    if (!showPicker) {
      state.customModelMode = true;
      setHidden(dom.modelPickerRoot, true);
      modelPicker.setOptions([]);
      modelPicker.setValue("", { silent: true });
      modelPicker.setFooterAction(null);
      dom.customModelInput.value = trimmedPreferred;
      dom.customModelInput.setAttribute(
        "placeholder",
        dict.customModelPlaceholder,
      );
      setHidden(dom.customModelInput, false);
    } else {
      const modelOptions = buildModelOptions(
        entry,
        state.currentLocale,
        liveScope,
      );
      const knownIds = new Set(modelOptions.map((item) => item.value));
      setHidden(dom.modelPickerRoot, false);
      modelPicker.setOptions(modelOptions);

      if (trimmedPreferred && knownIds.has(trimmedPreferred)) {
        state.customModelMode = false;
        modelPicker.setValue(trimmedPreferred, { silent: true });
        dom.customModelInput.value = "";
        setHidden(dom.customModelInput, true);
      } else if (trimmedPreferred || preserveEmptyCustomMode) {
        state.customModelMode = true;
        modelPicker.setCustomDisplay({
          value: CUSTOM_MODEL_OPTION,
          label: dict.modelPickerCustomDisplayLabel,
          tags: [{ text: dict.modelPickerCustomDisplayTag, tone: "accent" }],
        });
        dom.customModelInput.value = trimmedPreferred;
        setHidden(dom.customModelInput, false);
      } else {
        state.customModelMode = false;
        modelPicker.setValue("", { silent: true });
        dom.customModelInput.value = "";
        setHidden(dom.customModelInput, true);
      }
      updateModelFooterAction();
    }

    updateProviderHints(providerId);
    updateThinkingInfo();
    renderModelFetchStatus();
  }

  function maskApiKeys() {
    state.apiKeyVisible = false;
    state.ttsApiKeyVisible = false;
    dom.apiKeyInput?.setAttribute?.("type", "password");
    dom.toggleApiKeyBtn?.setAttribute?.("data-visible", "false");
    dom.toggleApiKeyBtn?.setAttribute?.("aria-pressed", "false");
    dom.ttsApiKeyInput?.setAttribute?.("type", "password");
    dom.toggleTtsApiKeyBtn?.setAttribute?.("data-visible", "false");
    dom.toggleTtsApiKeyBtn?.setAttribute?.("aria-pressed", "false");
    updateApiKeyToggleLabel();
  }

  function saveOutgoingProviderDraft() {
    if (!state.selectedProviderId) return;
    providerDrafts.set(state.selectedProviderId, {
      apiKey: dom.apiKeyInput.value,
      baseUrl: dom.baseUrlInput.value,
      model: resolveFormModelValue(),
      customThinkingMode: state.selectedCustomThinkingMode,
    });
  }

  function handleProviderChanged(nextProviderId) {
    const incomingId = String(nextProviderId || "").trim();
    if (incomingId !== state.selectedProviderId) {
      saveOutgoingProviderDraft();
    }
    state.selectedProviderId = incomingId;
    const saved = normalizeAiConfig(state.config);
    const restored =
      providerDrafts.get(incomingId) ??
      (incomingId && incomingId === saved.provider
        ? {
            apiKey: saved.apiKey,
            baseUrl: saved.baseUrl,
            model: saved.model,
            customThinkingMode: saved.customThinkingMode,
          }
        : {
            apiKey: "",
            baseUrl: "",
            model: "",
            customThinkingMode: CUSTOM_THINKING_MODES.AUTO,
          });
    // Never leak previous provider's masked API key or Base URL into the newly selected provider.
    dom.apiKeyInput.value = restored.apiKey;
    dom.baseUrlInput.value = restored.baseUrl;
    state.selectedCustomThinkingMode = normalizeCustomThinkingMode(
      restored.customThinkingMode,
    );
    maskApiKeys();
    state.lastConfigError = null;
    state.lastTestResult = null;
    state.lastModelFetchFeedback = null;
    dom.configError.textContent = "";
    dom.testResult.textContent = "";
    setTone(dom.testResult, "");
    populateModelForProvider(state.selectedProviderId, restored.model);
    const nextEntry = getProviderCatalogEntry(state.selectedProviderId);
    const shouldExpand =
      isCustomProvider(state.selectedProviderId) ||
      Boolean(nextEntry?.requiresBaseUrl) ||
      String(dom.baseUrlInput.value || "").trim().length > 0;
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
    const showPicker = hasPickerModelsForProvider(state.selectedProviderId);
    const liveScope = getLiveModelsScope(
      state.selectedProviderId,
      dom.baseUrlInput.value,
    );
    const isKnownOption =
      Boolean(getCatalogModel(state.selectedProviderId, trimmed)) ||
      Boolean(liveScope?.models?.some((m) => m.id === trimmed));

    if (!showPicker) {
      state.customModelMode = true;
      dom.customModelInput.value = trimmed;
      setHidden(dom.customModelInput, false);
    } else if (!trimmed) {
      state.customModelMode = false;
      state.selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
      modelPicker.setValue("", { silent: true });
      dom.customModelInput.value = "";
      setHidden(dom.customModelInput, true);
      updateModelFooterAction();
    } else if (isKnownOption) {
      state.customModelMode = false;
      if (getCatalogModel(state.selectedProviderId, trimmed)) {
        state.selectedCustomThinkingMode = CUSTOM_THINKING_MODES.AUTO;
      }
      modelPicker.setValue(trimmed, { silent: true });
      dom.customModelInput.value = "";
      setHidden(dom.customModelInput, true);
      updateModelFooterAction();
    } else {
      enterCustomModelMode(trimmed, false);
      return;
    }
    state.lastConfigError = null;
    dom.configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
  }

  function applyConfigToForm() {
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    state.selectedProviderId = state.config.provider || defaultProvider;
    state.selectedCustomThinkingMode = normalizeCustomThinkingMode(
      state.config.customThinkingMode,
    );
    const knownEntry = getProviderCatalogEntry(state.selectedProviderId);
    if (knownEntry) {
      providerPicker.setValue(state.selectedProviderId, { silent: true });
    } else {
      providerPicker.setCustomDisplay({
        value: state.selectedProviderId,
        label: state.selectedProviderId,
        tags: [{ text: t().modelPickerCustomDisplayTag, tone: "neutral" }],
      });
    }
    dom.apiKeyInput.value = state.config.apiKey;
    dom.baseUrlInput.value = state.config.baseUrl;
    if (state.config.provider) {
      providerDrafts.set(state.config.provider, {
        apiKey: state.config.apiKey,
        baseUrl: state.config.baseUrl,
        model: state.config.model,
        customThinkingMode: state.selectedCustomThinkingMode,
      });
    }
    populateModelForProvider(state.selectedProviderId, state.config.model);
    const shouldExpandBaseUrl =
      !knownEntry ||
      isCustomProvider(state.selectedProviderId) ||
      Boolean(knownEntry?.requiresBaseUrl) ||
      state.config.baseUrl.length > 0;
    updateBaseUrlUi(shouldExpandBaseUrl);
    state.lastConfigError = null;
    dom.configError.textContent = "";
    updateDirtyState();
    updateStatusViews();
  }

  function readSelectedTargetLang() {
    return (
      state.selectedTargetLang ||
      targetLangPicker.getValue() ||
      DEFAULT_CONFIG.targetLang
    );
  }

  function readSelectedSelectionMode() {
    return dom.selectionModeStudy?.checked
      ? SELECTION_MODES.STUDY
      : SELECTION_MODES.FAST;
  }

  function readDictionaryEnabled() {
    return dom.dictionaryEnabledInput
      ? Boolean(dom.dictionaryEnabledInput.checked)
      : state.config.dictionaryEnabled !== false;
  }

  function readSelectedTtsSpeed() {
    for (const input of dom.ttsSpeedInputs ?? []) {
      if (input?.checked) return normalizeTtsSpeed(input.value);
    }
    return normalizeTtsSpeed(state.config.ttsSpeed);
  }

  function readTtsDraft() {
    return normalizeTtsConfig({
      ttsEnabled: Boolean(dom.ttsEnabledInput?.checked),
      ttsBaseUrl: dom.ttsBaseUrlInput?.value,
      ttsApiKey: dom.ttsApiKeyInput?.value,
      ttsModel: dom.ttsModelInput?.value,
      ttsVoice: dom.ttsVoiceInput?.value,
      ttsSpeed: readSelectedTtsSpeed(),
    });
  }

  function syncTtsPanelVisibility() {
    setHidden(dom.ttsPanel, !dom.ttsEnabledInput?.checked);
  }

  function stopTtsAudio() {
    const fn = stopTtsAudioFn;
    stopTtsAudioFn = null;
    if (fn) fn();
  }

  function renderSiteRuleList(listEl, emptyEl, domains, kind) {
    if (!listEl) return;
    const dict = t();
    listEl.textContent = "";
    const list = Array.isArray(domains) ? domains : [];
    if (emptyEl) setHidden(emptyEl, list.length > 0);
    for (const domain of list) {
      const item = doc.createElement("li");
      item.className = "site-rule-item";
      const label = doc.createElement("span");
      label.className = "site-rule-domain";
      label.textContent = domain;
      const removeBtn = doc.createElement("button");
      removeBtn.setAttribute("type", "button");
      removeBtn.className = "site-rule-remove";
      removeBtn.textContent = dict.siteRuleRemove;
      removeBtn.setAttribute("aria-label", dict.siteRuleRemoveAria(domain));
      removeBtn.addEventListener("click", () => {
        void removeSiteRule(kind, domain);
      });
      item.appendChild(label);
      item.appendChild(removeBtn);
      listEl.appendChild(item);
    }
  }

  function renderSiteRules() {
    const dict = t();
    renderSiteRuleList(
      dom.siteAllowList,
      dom.siteAllowEmpty,
      state.config.autoTranslateAllowlist,
      "allow",
    );
    renderSiteRuleList(
      dom.siteBlockList,
      dom.siteBlockEmpty,
      state.config.autoTranslateBlocklist,
      "block",
    );
    if (!dom.siteRulesStatus) return;
    const st = state.lastSiteRulesStatus;
    if (!st) {
      dom.siteRulesStatus.textContent = "";
      setTone(dom.siteRulesStatus, "");
      return;
    }
    let text = "";
    let tone = "ok";
    if (st.kind === "invalid") {
      text = dict.siteRuleInvalid;
      tone = "error";
    } else if (st.kind === "exists") {
      text = dict.siteRuleExists;
      tone = "error";
    } else if (st.kind === "added") {
      const listLabel =
        st.listKind === "block" ? dict.siteBlockLabel : dict.siteAllowLabel;
      text = dict.siteRuleAdded(st.domain, listLabel);
    } else if (st.kind === "removed") {
      text = dict.siteRuleRemoved(st.domain);
    } else if (st.kind === "storageError") {
      text = dict.storageSaveError(st.error ?? "");
      tone = "error";
    }
    setTone(dom.siteRulesStatus, tone);
    dom.siteRulesStatus.textContent = text;
  }

  async function addSiteRule(kind) {
    if (state.destroyed) return;
    const input = kind === "allow" ? dom.siteAllowInput : dom.siteBlockInput;
    const domain = normalizeSiteDomain(input?.value ?? "");
    if (!domain) {
      state.lastSiteRulesStatus = { kind: "invalid" };
      renderSiteRules();
      return;
    }
    const allow = Array.isArray(state.config.autoTranslateAllowlist)
      ? state.config.autoTranslateAllowlist
      : [];
    const block = Array.isArray(state.config.autoTranslateBlocklist)
      ? state.config.autoTranslateBlocklist
      : [];
    if (allow.includes(domain) || block.includes(domain)) {
      state.lastSiteRulesStatus = { kind: "exists" };
      renderSiteRules();
      return;
    }
    const payload = {
      autoTranslateAllowlist:
        kind === "allow" ? [...allow, domain] : [...allow],
      autoTranslateBlocklist:
        kind === "block" ? [...block, domain] : [...block],
    };
    try {
      await adapter.storage.set(payload);
    } catch (err) {
      if (state.destroyed) return;
      state.lastSiteRulesStatus = {
        kind: "storageError",
        error: err instanceof Error ? err.message : String(err),
      };
      renderSiteRules();
      return;
    }
    if (state.destroyed) return;
    state.config = normalizeConfig({ ...state.config, ...payload });
    if (input) input.value = "";
    state.lastSiteRulesStatus = { kind: "added", domain, listKind: kind };
    renderSiteRules();
  }

  async function removeSiteRule(kind, domain) {
    if (state.destroyed) return;
    const allow = Array.isArray(state.config.autoTranslateAllowlist)
      ? state.config.autoTranslateAllowlist
      : [];
    const block = Array.isArray(state.config.autoTranslateBlocklist)
      ? state.config.autoTranslateBlocklist
      : [];
    const payload = {
      autoTranslateAllowlist:
        kind === "allow" ? allow.filter((item) => item !== domain) : [...allow],
      autoTranslateBlocklist:
        kind === "block" ? block.filter((item) => item !== domain) : [...block],
    };
    try {
      await adapter.storage.set(payload);
    } catch (err) {
      if (state.destroyed) return;
      state.lastSiteRulesStatus = {
        kind: "storageError",
        error: err instanceof Error ? err.message : String(err),
      };
      renderSiteRules();
      return;
    }
    if (state.destroyed) return;
    state.config = normalizeConfig({ ...state.config, ...payload });
    state.lastSiteRulesStatus = { kind: "removed", domain };
    renderSiteRules();
  }

  function populatePreferences() {
    const selectedLang = resolveSelectableTargetLang(state.config.targetLang);
    state.selectedTargetLang = selectedLang;
    targetLangPicker.setValue(selectedLang, { silent: true });
    const isStudy = state.config.selectionMode === SELECTION_MODES.STUDY;
    if (dom.selectionModeFast) dom.selectionModeFast.checked = !isStudy;
    if (dom.selectionModeStudy) dom.selectionModeStudy.checked = isStudy;
    if (dom.dictionaryEnabledInput) {
      dom.dictionaryEnabledInput.checked =
        state.config.dictionaryEnabled !== false;
    }
    renderSiteRules();
    state.lastTargetLangError = null;
    dom.targetLangError.textContent = "";
    updateDirtyState();
  }

  function populateTts() {
    if (dom.ttsEnabledInput) {
      dom.ttsEnabledInput.checked = Boolean(state.config.ttsEnabled);
    }
    if (dom.ttsBaseUrlInput) {
      dom.ttsBaseUrlInput.value = state.config.ttsBaseUrl || "";
    }
    if (dom.ttsApiKeyInput) {
      dom.ttsApiKeyInput.value = state.config.ttsApiKey || "";
    }
    if (dom.ttsModelInput) {
      dom.ttsModelInput.value = state.config.ttsModel || "";
    }
    if (dom.ttsVoiceInput) {
      dom.ttsVoiceInput.value = state.config.ttsVoice || "";
    }
    const speed = normalizeTtsSpeed(state.config.ttsSpeed);
    for (const input of dom.ttsSpeedInputs ?? []) {
      input.checked = normalizeTtsSpeed(input.value) === speed;
    }
    syncTtsPanelVisibility();
    state.lastTtsError = null;
    if (dom.ttsError) dom.ttsError.textContent = "";
    updateDirtyState();
  }

  const isMacPlatform = () => {
    const nav = doc?.defaultView?.navigator;
    return /Mac|iPhone|iPad/i.test(nav?.platform || nav?.userAgent || "");
  };

  function renderShortcutInputs() {
    const dict = t();
    const isMac = isMacPlatform();
    const pairs = [
      ["shortcutTogglePage", dom.shortcutPageInput],
      ["shortcutTranslateSelection", dom.shortcutTranslateInput],
      ["shortcutSpeakSelection", dom.shortcutSpeakInput],
    ];
    for (const [key, input] of pairs) {
      if (!input) continue;
      const isRec = state.recordingShortcut === key;
      const combo = state.shortcutDraft[key];
      input.classList?.toggle?.("is-recording", isRec);
      input.classList?.toggle?.("is-unset", !isRec && !combo);
      input.value = isRec
        ? dict.shortcutRecording
        : combo
          ? formatShortcutLabel(combo, isMac)
          : dict.shortcutUnset;
    }
  }

  function populateShortcuts() {
    state.shortcutDraft = {
      shortcutTogglePage: state.config.shortcutTogglePage,
      shortcutTranslateSelection: state.config.shortcutTranslateSelection,
      shortcutSpeakSelection: state.config.shortcutSpeakSelection,
    };
    state.recordingShortcut = null;
    state.lastShortcutsError = null;
    renderShortcutInputs();
    renderFeedbackStates();
    updateDirtyState();
  }

  function readShortcutsDraft() {
    return {
      shortcutTogglePage: state.shortcutDraft.shortcutTogglePage,
      shortcutTranslateSelection:
        state.shortcutDraft.shortcutTranslateSelection,
      shortcutSpeakSelection: state.shortcutDraft.shortcutSpeakSelection,
    };
  }

  function applyLocale(nextLocale) {
    state.currentLocale = resolveUiLocale(nextLocale);
    const dict = t();
    applyStaticI18n(doc, state.currentLocale, dict);
    dom.testConnectionBtn.textContent = dict.testConnectionBtn;
    dom.resetConfigBtn.textContent = dict.resetConfigBtn;
    dom.saveConfigBtn.textContent = dict.saveConfigBtn;
    if (dom.resetPrefsBtn) {
      dom.resetPrefsBtn.textContent = dict.resetConfigBtn;
    }
    dom.savePrefsBtn.textContent = dict.savePrefsBtn;
    if (dom.resetTtsBtn) {
      dom.resetTtsBtn.textContent = dict.resetConfigBtn;
    }
    if (dom.saveTtsBtn) dom.saveTtsBtn.textContent = dict.saveTtsBtn;
    if (dom.resetShortcutsBtn) {
      dom.resetShortcutsBtn.textContent = dict.resetShortcutsBtn;
    }
    if (dom.saveShortcutsBtn) {
      dom.saveShortcutsBtn.textContent = dict.saveShortcutsBtn;
    }
    if (dom.clearCacheBtn) dom.clearCacheBtn.textContent = dict.clearCacheBtn;
    if (dom.clearUsageBtn) dom.clearUsageBtn.textContent = dict.clearUsageBtn;

    targetLangPicker.setLabels({
      ariaLabel: dict.targetLangPickerAriaLabel,
      placeholder: dict.targetLangPickerPlaceholder,
    });
    targetLangPicker.setOptions(buildTargetLangOptions());
    targetLangPicker.setValue(
      state.selectedTargetLang ||
        resolveSelectableTargetLang(state.config.targetLang),
      { silent: true },
    );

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
    providerPicker.setOptions(buildProviderOptions(state.currentLocale));

    modelPicker.setLabels({
      ariaLabel: dict.modelPickerAriaLabel,
      placeholder: dict.modelPickerPlaceholder,
      searchPlaceholder: dict.modelPickerSearchPlaceholder,
      emptyText: dict.modelPickerEmptyText,
      clearLabel: dict.modelPickerClearLabel,
    });
    if (hasPickerModelsForProvider(state.selectedProviderId)) {
      const entry = getProviderCatalogEntry(state.selectedProviderId);
      const liveScope = getLiveModelsScope(
        state.selectedProviderId,
        dom.baseUrlInput.value,
      );
      modelPicker.setOptions(
        buildModelOptions(entry, state.currentLocale, liveScope),
      );
      if (state.customModelMode) {
        modelPicker.setCustomDisplay({
          value: CUSTOM_MODEL_OPTION,
          label: dict.modelPickerCustomDisplayLabel,
          tags: [{ text: dict.modelPickerCustomDisplayTag, tone: "accent" }],
        });
      }
    }
    dom.customModelInput.setAttribute(
      "placeholder",
      dict.customModelPlaceholder,
    );
    updateRefreshModelsButtonLabel();
    if (dom.aboutCatalogValue && BUILTIN_CATALOG_DATE) {
      dom.aboutCatalogValue.textContent =
        dict.metaCatalogLabel(BUILTIN_CATALOG_DATE);
      setHidden(dom.aboutCatalogValue, false);
      setHidden(dom.aboutCatalogSep, false);
    }
    updateModelFooterAction();
    updateProviderHints(state.selectedProviderId);
    updateApiKeyToggleLabel();
    updateThinkingInfo();
    updateBaseUrlUi();
    updateStatusViews();
    renderCacheStats();
    renderUsageStats();
    renderShortcutInputs();
    renderFeedbackStates();
    renderSiteRules();
    renderHostPermissionsBanner();
    renderDirtyIndicators();
  }

  async function applyLocaleAsync(nextLocale) {
    const resolved = resolveUiLocale(nextLocale);
    await loadOptionsMessages(resolved);
    if (state.destroyed) return;
    applyLocale(resolved);
  }

  const actions = createOptionsActions({
    adapter,
    dom,
    state,
    callbacks: {
      t,
      waitReady: () => ready,
      clearProviderDrafts: () => providerDrafts.clear(),
      syncSavedProviderDraft: (saved) => {
        providerDrafts.set(saved.provider, {
          apiKey: saved.apiKey,
          baseUrl: saved.baseUrl,
          model: saved.model,
          customThinkingMode: saved.customThinkingMode,
        });
      },
      maskApiKeys,
      renderCacheStats,
      renderUsageStats,
      renderFeedbackStates,
      renderModelFetchStatus,
      updateRefreshModelsButtonLabel,
      getActiveScopeKey,
      resolveFormModelValue,
      populateModelForProvider,
      readAiDraft,
      readSelectedTargetLang,
      readSelectedSelectionMode,
      readDictionaryEnabled,
      readTtsDraft,
      readShortcutsDraft,
      populateShortcuts,
      isMacPlatform,
      stopTtsAudio,
      setTtsAudioStop(fn) {
        stopTtsAudioFn = fn;
      },
      clearTtsAudioStop(fn) {
        if (stopTtsAudioFn === fn) stopTtsAudioFn = null;
      },
      applyConfigToForm,
      updateDirtyState,
      updateStatusViews,
      updateBaseUrlUi,
      applyLocale: applyLocaleAsync,
    },
  });

  function applySectionVisibility(sectionId, updateHash = false) {
    const resolved = SECTION_KEYS.includes(sectionId) ? sectionId : "ai";
    state.activeSection = resolved;

    providerPicker.close(false);
    modelPicker.close(false);
    customThinkingPicker?.close(false);
    targetLangPicker.close(false);
    maskApiKeys();
    if (state.recordingShortcut !== null) {
      state.recordingShortcut = null;
      state.lastShortcutsError = null;
      renderShortcutInputs();
      renderFeedbackStates();
    }

    for (const key of SECTION_KEYS) {
      setHidden(dom.sectionElements[key], key !== resolved);
    }

    for (const button of dom.navButtons) {
      const target = button.getAttribute?.("data-nav-target");
      const isCurrent = target === resolved;
      button.classList?.toggle?.("is-active", isCurrent);
      button.setAttribute?.("aria-selected", isCurrent ? "true" : "false");
      button.setAttribute?.("tabindex", isCurrent ? "0" : "-1");
      button.removeAttribute?.("aria-current");
    }

    if (updateHash) {
      writeSectionHash(doc, resolved);
    }
    if (initDone) {
      if (resolved === "preferences") {
        if (state.lastCacheStatus?.kind === "cleared") {
          state.lastCacheStatus = null;
          renderFeedbackStates();
        }
        void actions.refreshCacheStats();
      } else if (resolved === "usage") {
        if (state.lastUsageStatus?.kind === "cleared") {
          state.lastUsageStatus = null;
          renderFeedbackStates();
        }
        void actions.refreshUsageStats();
      }
    }
    return resolved;
  }

  applyLocale(state.config.targetLang);
  applyConfigToForm();
  applySectionVisibility(state.activeSection, false);

  for (let idx = 0; idx < dom.navButtons.length; idx += 1) {
    const button = dom.navButtons[idx];
    button.addEventListener?.(
      "click",
      () => {
        const target = button.getAttribute?.("data-nav-target");
        if (target) applySectionVisibility(target, true);
      },
      listenerOpt,
    );
    button.addEventListener?.(
      "keydown",
      (e) => {
        const key = e?.key;
        if (
          key !== "ArrowRight" &&
          key !== "ArrowLeft" &&
          key !== "Home" &&
          key !== "End"
        ) {
          return;
        }
        e.preventDefault?.();
        const count = dom.navButtons.length;
        const nextIdx =
          key === "Home"
            ? 0
            : key === "End"
              ? count - 1
              : key === "ArrowRight"
                ? (idx + 1) % count
                : (idx - 1 + count) % count;
        const nextBtn = dom.navButtons[nextIdx];
        const target = nextBtn?.getAttribute?.("data-nav-target");
        if (target) {
          applySectionVisibility(target, true);
          nextBtn.focus?.();
        }
      },
      listenerOpt,
    );
  }

  dom.aiStatusPill.addEventListener?.(
    "click",
    () => {
      if (state.activeSection !== "ai") {
        applySectionVisibility("ai", true);
      }
    },
    listenerOpt,
  );

  const onHashChange = () => {
    if (state.destroyed) return;
    applySectionVisibility(readSectionFromHash(doc), false);
  };
  doc.defaultView?.addEventListener?.("hashchange", onHashChange, listenerOpt);

  dom.customModelInput.addEventListener?.(
    "input",
    () => {
      state.lastConfigError = null;
      dom.configError.textContent = "";
      updateThinkingInfo();
      updateDirtyState();
    },
    listenerOpt,
  );

  dom.apiKeyInput.addEventListener?.(
    "input",
    () => {
      state.lastConfigError = null;
      dom.configError.textContent = "";
      updateDirtyState();
    },
    listenerOpt,
  );

  dom.baseUrlInput.addEventListener?.(
    "input",
    () => {
      state.lastConfigError = null;
      state.lastModelFetchFeedback = null;
      dom.configError.textContent = "";
      const preservedModel = resolveFormModelValue();
      populateModelForProvider(
        state.selectedProviderId,
        preservedModel,
        state.customModelMode && !preservedModel,
      );
      updateBaseUrlUi();
      updateDirtyState();
    },
    listenerOpt,
  );

  dom.refreshModelsBtn?.addEventListener(
    "click",
    () => {
      void actions.refreshModels();
    },
    listenerOpt,
  );

  dom.hostPermissionsGrantBtn?.addEventListener?.(
    "click",
    () => {
      if (state.requestingHostPermissions) return;
      const permissions = adapter.permissions;
      if (!permissions || typeof permissions.request !== "function") return;
      const origins = permissions.requiredOrigins;
      if (!Array.isArray(origins) || origins.length === 0) return;
      state.requestingHostPermissions = true;
      state.hostPermissionsDenied = false;
      renderHostPermissionsBanner();
      // Invoke synchronously before any await so browsers preserve the user gesture.
      let requestPromise;
      try {
        requestPromise = permissions.request(origins);
      } catch {
        requestPromise = Promise.resolve(false);
      }
      void (async () => {
        let granted = false;
        try {
          granted = Boolean(await requestPromise);
        } catch {
          granted = false;
        }
        try {
          if (state.destroyed) return;
          if (granted) {
            state.hostPermissionsMissing = false;
            state.hostPermissionsDenied = false;
          } else {
            state.hostPermissionsMissing = true;
            state.hostPermissionsDenied = true;
            if (typeof permissions.contains === "function") {
              try {
                const stillGranted = Boolean(
                  await permissions.contains(origins),
                );
                if (!state.destroyed && stillGranted) {
                  state.hostPermissionsMissing = false;
                  state.hostPermissionsDenied = false;
                }
              } catch {
                // Keep the banner visible with denial feedback.
              }
            }
          }
        } finally {
          state.requestingHostPermissions = false;
          if (!state.destroyed) renderHostPermissionsBanner();
        }
      })();
    },
    listenerOpt,
  );

  dom.baseUrlToggleBtn?.addEventListener?.(
    "click",
    () => {
      updateBaseUrlUi(!state.baseUrlExpanded);
      if (
        state.baseUrlExpanded &&
        typeof dom.baseUrlInput.focus === "function"
      ) {
        dom.baseUrlInput.focus();
      }
    },
    listenerOpt,
  );

  dom.toggleApiKeyBtn.addEventListener(
    "click",
    () => {
      state.apiKeyVisible = !state.apiKeyVisible;
      dom.apiKeyInput.setAttribute(
        "type",
        state.apiKeyVisible ? "text" : "password",
      );
      dom.toggleApiKeyBtn.setAttribute(
        "data-visible",
        state.apiKeyVisible ? "true" : "false",
      );
      dom.toggleApiKeyBtn.setAttribute(
        "aria-pressed",
        state.apiKeyVisible ? "true" : "false",
      );
      updateApiKeyToggleLabel();
    },
    listenerOpt,
  );

  dom.testConnectionBtn.addEventListener(
    "click",
    () => {
      void actions.testConnection();
    },
    listenerOpt,
  );
  dom.resetConfigBtn.addEventListener(
    "click",
    () => {
      actions.resetAiFormToSaved();
    },
    listenerOpt,
  );
  dom.saveConfigBtn.addEventListener(
    "click",
    () => {
      void actions.saveConfig();
    },
    listenerOpt,
  );
  dom.savePrefsBtn.addEventListener(
    "click",
    () => {
      void actions.savePreferences();
    },
    listenerOpt,
  );
  dom.resetPrefsBtn?.addEventListener(
    "click",
    () => {
      if (state.destroyed) return;
      state.lastPrefsStatus = null;
      state.lastTargetLangError = null;
      populatePreferences();
      renderFeedbackStates();
    },
    listenerOpt,
  );
  for (const input of [dom.selectionModeFast, dom.selectionModeStudy]) {
    input?.addEventListener?.(
      "change",
      () => {
        state.lastPrefsStatus = null;
        renderFeedbackStates();
        updateDirtyState();
      },
      listenerOpt,
    );
  }
  dom.dictionaryEnabledInput?.addEventListener?.(
    "change",
    () => {
      state.lastPrefsStatus = null;
      renderFeedbackStates();
      updateDirtyState();
    },
    listenerOpt,
  );
  dom.siteAllowAddBtn?.addEventListener(
    "click",
    () => {
      void addSiteRule("allow");
    },
    listenerOpt,
  );
  dom.siteBlockAddBtn?.addEventListener(
    "click",
    () => {
      void addSiteRule("block");
    },
    listenerOpt,
  );
  dom.siteAllowInput?.addEventListener(
    "keydown",
    (e) => {
      if (e?.key !== "Enter") return;
      e.preventDefault?.();
      void addSiteRule("allow");
    },
    listenerOpt,
  );
  dom.siteBlockInput?.addEventListener(
    "keydown",
    (e) => {
      if (e?.key !== "Enter") return;
      e.preventDefault?.();
      void addSiteRule("block");
    },
    listenerOpt,
  );
  dom.saveTtsBtn?.addEventListener(
    "click",
    () => {
      void actions.saveTtsConfig();
    },
    listenerOpt,
  );
  dom.resetTtsBtn?.addEventListener(
    "click",
    () => {
      if (state.destroyed) return;
      stopTtsAudio();
      state.lastTtsError = null;
      state.lastTtsTestResult = null;
      state.lastTtsStatus = null;
      populateTts();
      renderFeedbackStates();
    },
    listenerOpt,
  );
  dom.saveShortcutsBtn?.addEventListener(
    "click",
    () => {
      void actions.saveShortcuts();
    },
    listenerOpt,
  );
  dom.resetShortcutsBtn?.addEventListener(
    "click",
    () => {
      state.shortcutDraft = {
        shortcutTogglePage: DEFAULT_SHORTCUT_TOGGLE_PAGE,
        shortcutTranslateSelection: DEFAULT_SHORTCUT_TRANSLATE_SELECTION,
        shortcutSpeakSelection: DEFAULT_SHORTCUT_SPEAK_SELECTION,
      };
      state.recordingShortcut = null;
      state.lastShortcutsError = null;
      state.lastShortcutsStatus = null;
      renderShortcutInputs();
      renderFeedbackStates();
      updateDirtyState();
    },
    listenerOpt,
  );
  const bindShortcutRecorder = (fieldKey, input, clearBtn) => {
    const startRec = () => {
      if (state.recordingShortcut === fieldKey) return;
      state.recordingShortcut = fieldKey;
      state.lastShortcutsError = null;
      state.lastShortcutsStatus = null;
      renderShortcutInputs();
      renderFeedbackStates();
    };
    const stopRec = () => {
      if (state.recordingShortcut !== fieldKey) return;
      state.recordingShortcut = null;
      state.lastShortcutsError = null;
      renderShortcutInputs();
      renderFeedbackStates();
    };
    input?.addEventListener?.("focus", startRec, listenerOpt);
    input?.addEventListener?.("click", startRec, listenerOpt);
    input?.addEventListener?.("blur", stopRec, listenerOpt);
    input?.addEventListener?.(
      "keydown",
      (e) => {
        if (e?.key === "Tab") return;
        if (e?.repeat || e?.isComposing || e?.keyCode === 229) return;
        e?.preventDefault?.();
        e?.stopPropagation?.();
        if (e?.key === "Escape") {
          stopRec();
          input.blur?.();
          return;
        }
        if (
          (e?.key === "Backspace" || e?.key === "Delete") &&
          !e?.ctrlKey &&
          !e?.altKey &&
          !e?.metaKey &&
          !e?.shiftKey
        ) {
          state.shortcutDraft[fieldKey] = "";
          state.recordingShortcut = null;
          state.lastShortcutsError = null;
          state.lastShortcutsStatus = null;
          renderShortcutInputs();
          renderFeedbackStates();
          updateDirtyState();
          input.blur?.();
          return;
        }
        if (
          MODIFIER_KEY_RE.test(e?.code || "") ||
          MODIFIER_KEY_RE.test(e?.key || "")
        ) {
          return;
        }
        const combo = eventToShortcut(e);
        if (!combo) {
          state.lastShortcutsError = { kind: "invalid" };
          state.lastShortcutsStatus = null;
          renderFeedbackStates();
          return;
        }
        if (isReservedBrowserShortcut(combo, { isMac: isMacPlatform() })) {
          state.lastShortcutsError = { kind: "reserved" };
          state.lastShortcutsStatus = null;
          renderFeedbackStates();
          return;
        }
        const hasConflict = Object.entries(state.shortcutDraft).some(
          ([k, v]) => k !== fieldKey && v && v === combo,
        );
        if (hasConflict) {
          state.lastShortcutsError = { kind: "conflict" };
          state.lastShortcutsStatus = null;
          renderFeedbackStates();
          return;
        }
        state.shortcutDraft[fieldKey] = combo;
        state.recordingShortcut = null;
        state.lastShortcutsError = null;
        state.lastShortcutsStatus = null;
        renderShortcutInputs();
        renderFeedbackStates();
        updateDirtyState();
        input.blur?.();
      },
      listenerOpt,
    );
    clearBtn?.addEventListener?.(
      "click",
      () => {
        state.shortcutDraft[fieldKey] = "";
        state.recordingShortcut = null;
        state.lastShortcutsError = null;
        state.lastShortcutsStatus = null;
        renderShortcutInputs();
        renderFeedbackStates();
        updateDirtyState();
      },
      listenerOpt,
    );
  };
  bindShortcutRecorder(
    "shortcutTogglePage",
    dom.shortcutPageInput,
    dom.shortcutPageClearBtn,
  );
  bindShortcutRecorder(
    "shortcutTranslateSelection",
    dom.shortcutTranslateInput,
    dom.shortcutTranslateClearBtn,
  );
  bindShortcutRecorder(
    "shortcutSpeakSelection",
    dom.shortcutSpeakInput,
    dom.shortcutSpeakClearBtn,
  );
  dom.clearCacheBtn?.addEventListener(
    "click",
    () => {
      void actions.clearCache();
    },
    listenerOpt,
  );
  dom.clearUsageBtn?.addEventListener(
    "click",
    () => {
      void actions.clearUsageStats();
    },
    listenerOpt,
  );
  dom.ttsEnabledInput?.addEventListener(
    "change",
    () => {
      stopTtsAudio();
      syncTtsPanelVisibility();
      state.lastTtsError = null;
      state.lastTtsTestResult = null;
      state.lastTtsStatus = null;
      renderFeedbackStates();
      updateDirtyState();
    },
    listenerOpt,
  );
  dom.ttsFillFromAiBtn?.addEventListener(
    "click",
    () => {
      stopTtsAudio();
      const entry = getProviderCatalogEntry(state.selectedProviderId);
      const url =
        String(dom.baseUrlInput.value || "").trim() ||
        entry?.defaultBaseUrl ||
        "";
      if (dom.ttsBaseUrlInput) dom.ttsBaseUrlInput.value = url;
      if (dom.ttsApiKeyInput) dom.ttsApiKeyInput.value = dom.apiKeyInput.value;
      state.lastTtsError = null;
      state.lastTtsTestResult = null;
      state.lastTtsStatus = null;
      renderFeedbackStates();
      updateDirtyState();
    },
    listenerOpt,
  );
  dom.toggleTtsApiKeyBtn?.addEventListener(
    "click",
    () => {
      state.ttsApiKeyVisible = !state.ttsApiKeyVisible;
      dom.ttsApiKeyInput.setAttribute(
        "type",
        state.ttsApiKeyVisible ? "text" : "password",
      );
      dom.toggleTtsApiKeyBtn.setAttribute(
        "data-visible",
        state.ttsApiKeyVisible ? "true" : "false",
      );
      dom.toggleTtsApiKeyBtn.setAttribute(
        "aria-pressed",
        state.ttsApiKeyVisible ? "true" : "false",
      );
      updateApiKeyToggleLabel();
    },
    listenerOpt,
  );
  dom.ttsTestBtn?.addEventListener(
    "click",
    () => {
      void actions.testTts();
    },
    listenerOpt,
  );
  for (const input of dom.ttsSpeedInputs ?? []) {
    input?.addEventListener?.(
      "change",
      () => {
        stopTtsAudio();
        state.lastTtsError = null;
        state.lastTtsTestResult = null;
        state.lastTtsStatus = null;
        renderFeedbackStates();
        updateDirtyState();
      },
      listenerOpt,
    );
  }
  for (const el of [
    dom.ttsBaseUrlInput,
    dom.ttsApiKeyInput,
    dom.ttsModelInput,
    dom.ttsVoiceInput,
  ]) {
    el?.addEventListener?.(
      "input",
      () => {
        stopTtsAudio();
        state.lastTtsError = null;
        state.lastTtsTestResult = null;
        state.lastTtsStatus = null;
        renderFeedbackStates();
        updateDirtyState();
      },
      listenerOpt,
    );
  }

  const offPermissionsChanged =
    typeof adapter.permissions?.onChanged === "function"
      ? adapter.permissions.onChanged(() => {
          if (!state.destroyed) void refreshHostPermissions();
        })
      : null;

  const offStorage =
    typeof adapter.storage.onChanged === "function"
      ? adapter.storage.onChanged((changes) => {
          if (state.destroyed || !changes || typeof changes !== "object")
            return;
          const next = { ...state.config };
          let aiChanged = false;
          let prefsChanged = false;
          let prefsCoreChanged = false;
          let siteRulesChanged = false;
          let ttsChanged = false;
          let shortcutsChanged = false;
          let targetLangChanged = false;
          for (const key of [
            "provider",
            "model",
            "apiKey",
            "baseUrl",
            "customThinkingMode",
          ]) {
            if (Object.hasOwn(changes, key)) {
              next[key] = changes[key]?.newValue;
              aiChanged = true;
            }
          }
          if (Object.hasOwn(changes, "targetLang")) {
            next.targetLang = changes.targetLang?.newValue;
            prefsChanged = true;
            prefsCoreChanged = true;
            targetLangChanged = true;
          }
          if (Object.hasOwn(changes, "selectionMode")) {
            next.selectionMode = changes.selectionMode?.newValue;
            prefsChanged = true;
            prefsCoreChanged = true;
          }
          if (Object.hasOwn(changes, "dictionaryEnabled")) {
            next.dictionaryEnabled = changes.dictionaryEnabled?.newValue;
            prefsChanged = true;
            prefsCoreChanged = true;
          }
          if (Object.hasOwn(changes, "autoTranslateAllowlist")) {
            next.autoTranslateAllowlist =
              changes.autoTranslateAllowlist?.newValue;
            prefsChanged = true;
            siteRulesChanged = true;
          }
          if (Object.hasOwn(changes, "autoTranslateBlocklist")) {
            next.autoTranslateBlocklist =
              changes.autoTranslateBlocklist?.newValue;
            prefsChanged = true;
            siteRulesChanged = true;
          }
          for (const key of [
            "ttsEnabled",
            "ttsBaseUrl",
            "ttsApiKey",
            "ttsModel",
            "ttsVoice",
            "ttsSpeed",
          ]) {
            if (Object.hasOwn(changes, key)) {
              next[key] = changes[key]?.newValue;
              ttsChanged = true;
            }
          }
          for (const key of [
            "shortcutTogglePage",
            "shortcutTranslateSelection",
            "shortcutSpeakSelection",
          ]) {
            if (Object.hasOwn(changes, key)) {
              next[key] = changes[key]?.newValue;
              shortcutsChanged = true;
            }
          }
          if (Object.hasOwn(changes, FETCHED_MODELS_STORAGE_KEY)) {
            state.fetchedModelsCache = normalizeFetchedModelsCache(
              changes[FETCHED_MODELS_STORAGE_KEY]?.newValue,
            );
            const preservedModel = resolveFormModelValue();
            populateModelForProvider(
              state.selectedProviderId,
              preservedModel,
              state.customModelMode && !preservedModel,
            );
          }
          if (
            Object.hasOwn(changes, TOKEN_USAGE_STORAGE_KEY) &&
            state.activeSection === "usage"
          ) {
            void actions.refreshUsageStats();
          }
          const wasDirty = { ...updateDirtyState() };
          state.config = normalizeConfig(next);
          if (aiChanged) {
            if (!wasDirty.ai) {
              applyConfigToForm();
            } else {
              updateStatusViews();
            }
          }
          if (targetLangChanged) {
            void applyLocaleAsync(state.config.targetLang);
          }
          if (prefsChanged) {
            if (!wasDirty.preferences) {
              populatePreferences();
            } else if (siteRulesChanged || !prefsCoreChanged) {
              renderSiteRules();
            }
          }
          if (ttsChanged && !wasDirty.tts) populateTts();
          if (shortcutsChanged && !wasDirty.shortcuts) populateShortcuts();
          updateDirtyState();
        })
      : null;

  const onBeforeUnload = (event) => {
    if (state.destroyed || !hasUnsavedChanges()) return undefined;
    event?.preventDefault?.();
    if (event) event.returnValue = "";
    return "";
  };
  doc.defaultView?.addEventListener?.(
    "beforeunload",
    onBeforeUnload,
    listenerOpt,
  );

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONFIG);
      state.config = normalizeConfig(raw);
    } catch {
      state.config = normalizeConfig(DEFAULT_CONFIG);
    }
    if (state.destroyed) return;
    try {
      const rawCache = await adapter.storage.get({
        [FETCHED_MODELS_STORAGE_KEY]: {},
      });
      state.fetchedModelsCache = normalizeFetchedModelsCache(
        rawCache?.[FETCHED_MODELS_STORAGE_KEY],
      );
    } catch {
      state.fetchedModelsCache = {};
    }
    if (state.destroyed) return;
    await loadOptionsMessages(resolveUiLocale(state.config.targetLang));
    if (state.destroyed) return;
    initDone = true;
    applyConfigToForm();
    populatePreferences();
    populateTts();
    populateShortcuts();
    applyLocale(state.config.targetLang);
    applySectionVisibility(readSectionFromHash(doc), false);
    if (state.activeSection !== "preferences") {
      void actions.refreshCacheStats();
    }
    if (state.activeSection !== "usage") {
      void actions.refreshUsageStats();
    }
    await refreshHostPermissions();
  })();

  function destroy() {
    state.destroyed = true;
    stopTtsAudio();
    closeAudioContext(doc?.defaultView ?? globalThis);
    doc.defaultView?.removeEventListener?.("beforeunload", onBeforeUnload);
    listenerAbort.abort();
    providerPicker.destroy();
    modelPicker.destroy();
    customThinkingPicker?.destroy();
    targetLangPicker.destroy();
    try {
      offStorage?.();
    } catch {
      // Ignore teardown failures.
    }
    try {
      offPermissionsChanged?.();
    } catch {
      // Ignore teardown failures.
    }
  }

  return {
    ready,
    saveConfig: actions.saveConfig,
    testConnection: actions.testConnection,
    resetAiFormToSaved: actions.resetAiFormToSaved,
    savePreferences: actions.savePreferences,
    saveTtsConfig: actions.saveTtsConfig,
    saveShortcuts: actions.saveShortcuts,
    testTts: actions.testTts,
    switchSection: (sectionId) => applySectionVisibility(sectionId, true),
    getActiveSection: () => state.activeSection,
    getLocale: () => state.currentLocale,
    hasUnsavedChanges,
    getDirtySections: () => computeDirtySections(),
    setProvider: (providerId) => selectProvider(providerId),
    setModel: (modelId) => selectModel(modelId),
    isBaseUrlExpanded: () => state.baseUrlExpanded,
    toggleBaseUrl: () => updateBaseUrlUi(!state.baseUrlExpanded),
    clearCache: actions.clearCache,
    refreshCacheStats: actions.refreshCacheStats,
    clearUsageStats: actions.clearUsageStats,
    refreshUsageStats: actions.refreshUsageStats,
    refreshModels: actions.refreshModels,
    destroy,
  };
}
