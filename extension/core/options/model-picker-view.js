import {
  buildFetchedModelsScopeKey,
  CUSTOM_THINKING_MODES,
  isCustomProvider,
  normalizeAiConfig,
  normalizeCustomThinkingMode,
} from "../protocol.js";
import {
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "../provider-catalog.js";
import { setHidden, setTone } from "./dom-helpers.js";
import {
  renderBaseUrlView,
  renderModelFetchStatusView,
  renderProviderHintsView,
  renderStatusViews,
  renderThinkingInfoView,
} from "./feedback-view.js";
import {
  buildCustomThinkingOptions,
  buildModelOptions,
  CUSTOM_MODEL_OPTION,
} from "./option-builders.js";

export function createModelPickerView({
  dom,
  state,
  providerDrafts,
  providerPicker,
  modelPicker,
  customThinkingPicker,
  callbacks,
}) {
  const { t, maskApiKeys, updateDirtyState } = callbacks;

  const getActiveScopeKey = (
    providerId = state.selectedProviderId,
    rawBaseUrl = dom.baseUrlInput.value,
  ) => buildFetchedModelsScopeKey(providerId, rawBaseUrl);

  const getLiveModelsScope = (
    providerId = state.selectedProviderId,
    rawBaseUrl = dom.baseUrlInput.value,
  ) =>
    state.fetchedModelsCache[getActiveScopeKey(providerId, rawBaseUrl)] ?? null;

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

  const updateProviderHints = (providerId) =>
    renderProviderHintsView({ dom, dict: t(), providerId });

  const updateStatusViews = () =>
    renderStatusViews({
      dom,
      dict: t(),
      locale: state.currentLocale,
      config: state.config,
    });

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

  return {
    getActiveScopeKey,
    getLiveModelsScope,
    hasPickerModelsForProvider,
    renderModelFetchStatus,
    updateRefreshModelsButtonLabel,
    updateModelFooterAction,
    resolveFormModelValue,
    readAiDraft,
    updateThinkingInfo,
    updateBaseUrlUi,
    updateProviderHints,
    updateStatusViews,
    enterCustomModelMode,
    populateModelForProvider,
    handleProviderChanged,
    selectProvider,
    selectModel,
    applyConfigToForm,
  };
}
