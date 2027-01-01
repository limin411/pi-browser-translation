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
import { createDirtyStateController } from "./options/dirty-state.js";
import {
  applyStaticI18n,
  collectOptionsDom,
  findById,
  readSectionFromHash,
  SECTION_KEYS,
  setHidden,
  writeSectionHash,
} from "./options/dom-helpers.js";
import { bindOptionsEvents } from "./options/event-bindings.js";
import {
  renderCacheStatsView,
  renderFeedbackStatesView,
  renderUsageStatsView,
} from "./options/feedback-view.js";
import { createFormDraftsController } from "./options/form-drafts.js";
import { createModelPickerView } from "./options/model-picker-view.js";
import {
  buildModelOptions,
  buildProviderOptions,
  buildTargetLangOptions,
  CUSTOM_MODEL_OPTION,
} from "./options/option-builders.js";
import { createSiteRulesController } from "./options/site-rules-view.js";
import {
  CUSTOM_THINKING_MODES,
  DEFAULT_CONFIG,
  FETCHED_MODELS_STORAGE_KEY,
  normalizeConfig,
  normalizeCustomThinkingMode,
  normalizeFetchedModelsCache,
} from "./protocol.js";
import {
  BUILTIN_CATALOG_DATE,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "./provider-catalog.js";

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
  const stopTtsAudio = () => {
    const fn = stopTtsAudioFn;
    stopTtsAudioFn = null;
    if (fn) fn();
  };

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
      modelView.handleProviderChanged(nextProviderId);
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
      modelView.updateModelFooterAction();
      state.lastConfigError = null;
      dom.configError.textContent = "";
      modelView.updateThinkingInfo();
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
      modelView.enterCustomModelMode(customId, true);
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
          modelView.updateThinkingInfo();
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

  const renderUsageStats = () =>
    renderUsageStatsView(
      doc,
      dom,
      t(),
      state.currentLocale,
      state.lastUsageStats,
    );
  const renderCacheStats = () =>
    renderCacheStatsView(dom, t(), state.lastCacheStats);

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
    modelView.renderModelFetchStatus();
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
    const origins = permissions?.requiredOrigins;
    if (
      !permissions ||
      typeof permissions.contains !== "function" ||
      !Array.isArray(origins) ||
      origins.length === 0
    ) {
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

  const { renderSiteRules, addSiteRule } = createSiteRulesController({
    adapter,
    doc,
    dom,
    state,
    callbacks: { t: () => t() },
  });

  const drafts = createFormDraftsController({
    doc,
    dom,
    state,
    targetLangPicker,
    callbacks: {
      t,
      renderSiteRules,
      renderFeedbackStates,
      updateDirtyState: () => updateDirtyState(),
    },
  });

  const modelView = createModelPickerView({
    dom,
    state,
    providerDrafts,
    providerPicker,
    modelPicker,
    customThinkingPicker,
    callbacks: {
      t,
      maskApiKeys: drafts.maskApiKeys,
      updateDirtyState: () => updateDirtyState(),
    },
  });

  const {
    computeDirtySections,
    renderDirtyIndicators,
    updateDirtyState,
    hasUnsavedChanges,
  } = createDirtyStateController({
    dom,
    state,
    callbacks: {
      t: () => t(),
      readAiDraft: modelView.readAiDraft,
      readSelectedTargetLang: drafts.readSelectedTargetLang,
      readSelectedSelectionMode: drafts.readSelectedSelectionMode,
      readDictionaryEnabled: drafts.readDictionaryEnabled,
      readTtsDraft: drafts.readTtsDraft,
      readShortcutsDraft: drafts.readShortcutsDraft,
    },
  });

  function applyLocale(nextLocale) {
    state.currentLocale = resolveUiLocale(nextLocale);
    const dict = t();
    applyStaticI18n(doc, state.currentLocale, dict);
    dom.testConnectionBtn.textContent = dict.testConnectionBtn;
    dom.resetConfigBtn.textContent = dict.resetConfigBtn;
    dom.saveConfigBtn.textContent = dict.saveConfigBtn;
    if (dom.resetPrefsBtn) dom.resetPrefsBtn.textContent = dict.resetConfigBtn;
    dom.savePrefsBtn.textContent = dict.savePrefsBtn;
    if (dom.resetTtsBtn) dom.resetTtsBtn.textContent = dict.resetConfigBtn;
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
    if (modelView.hasPickerModelsForProvider(state.selectedProviderId)) {
      const entry = getProviderCatalogEntry(state.selectedProviderId);
      const liveScope = modelView.getLiveModelsScope(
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
    modelView.updateRefreshModelsButtonLabel();
    if (dom.aboutCatalogValue && BUILTIN_CATALOG_DATE) {
      dom.aboutCatalogValue.textContent =
        dict.metaCatalogLabel(BUILTIN_CATALOG_DATE);
      setHidden(dom.aboutCatalogValue, false);
      setHidden(dom.aboutCatalogSep, false);
    }
    modelView.updateModelFooterAction();
    modelView.updateProviderHints(state.selectedProviderId);
    drafts.updateApiKeyToggleLabel();
    modelView.updateThinkingInfo();
    modelView.updateBaseUrlUi();
    modelView.updateStatusViews();
    renderCacheStats();
    renderUsageStats();
    drafts.renderShortcutInputs();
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
      maskApiKeys: drafts.maskApiKeys,
      renderCacheStats,
      renderUsageStats,
      renderFeedbackStates,
      renderModelFetchStatus: modelView.renderModelFetchStatus,
      updateRefreshModelsButtonLabel: modelView.updateRefreshModelsButtonLabel,
      getActiveScopeKey: modelView.getActiveScopeKey,
      resolveFormModelValue: modelView.resolveFormModelValue,
      populateModelForProvider: modelView.populateModelForProvider,
      readAiDraft: modelView.readAiDraft,
      readSelectedTargetLang: drafts.readSelectedTargetLang,
      readSelectedSelectionMode: drafts.readSelectedSelectionMode,
      readDictionaryEnabled: drafts.readDictionaryEnabled,
      readTtsDraft: drafts.readTtsDraft,
      readShortcutsDraft: drafts.readShortcutsDraft,
      populateShortcuts: drafts.populateShortcuts,
      isMacPlatform: drafts.isMacPlatform,
      stopTtsAudio,
      setTtsAudioStop(fn) {
        stopTtsAudioFn = fn;
      },
      clearTtsAudioStop(fn) {
        if (stopTtsAudioFn === fn) stopTtsAudioFn = null;
      },
      applyConfigToForm: modelView.applyConfigToForm,
      updateDirtyState,
      updateStatusViews: modelView.updateStatusViews,
      updateBaseUrlUi: modelView.updateBaseUrlUi,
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
    drafts.maskApiKeys();
    if (state.recordingShortcut !== null) {
      state.recordingShortcut = null;
      state.lastShortcutsError = null;
      drafts.renderShortcutInputs();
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
    if (updateHash) writeSectionHash(doc, resolved);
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
  modelView.applyConfigToForm();
  applySectionVisibility(state.activeSection, false);

  const { onBeforeUnload, offPermissionsChanged, offStorage } =
    bindOptionsEvents({
      adapter,
      doc,
      dom,
      state,
      listenerOpt,
      actions,
      modelView,
      drafts,
      callbacks: {
        applySectionVisibility,
        renderFeedbackStates,
        renderHostPermissionsBanner,
        refreshHostPermissions,
        renderSiteRules,
        addSiteRule,
        stopTtsAudio,
        applyLocaleAsync,
        hasUnsavedChanges,
        updateDirtyState,
      },
    });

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
    modelView.applyConfigToForm();
    drafts.populatePreferences();
    drafts.populateTts();
    drafts.populateShortcuts();
    applyLocale(state.config.targetLang);
    applySectionVisibility(readSectionFromHash(doc), false);
    if (state.activeSection !== "preferences") void actions.refreshCacheStats();
    if (state.activeSection !== "usage") void actions.refreshUsageStats();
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
    } catch {}
    try {
      offPermissionsChanged?.();
    } catch {}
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
    setProvider: (providerId) => modelView.selectProvider(providerId),
    setModel: (modelId) => modelView.selectModel(modelId),
    isBaseUrlExpanded: () => state.baseUrlExpanded,
    toggleBaseUrl: () => modelView.updateBaseUrlUi(!state.baseUrlExpanded),
    clearCache: actions.clearCache,
    refreshCacheStats: actions.refreshCacheStats,
    clearUsageStats: actions.clearUsageStats,
    refreshUsageStats: actions.refreshUsageStats,
    refreshModels: actions.refreshModels,
    destroy,
  };
}
