import { formatErrorMessage } from "../i18n.js";
import {
  CUSTOM_THINKING_MODES,
  isCustomProvider,
  normalizeCustomThinkingMode,
  validateAiConfig,
  validateModelListRequest,
  validateTargetLang,
} from "../protocol.js";
import {
  getCatalogModel,
  getProviderCatalogEntry,
} from "../provider-catalog.js";
import {
  extractHost,
  formatRelativeTime,
  setHidden,
  setTone,
} from "./dom-helpers.js";
import { countNewModelsInScope } from "./option-builders.js";

export function renderCacheStatsView(dom, dict, lastCacheStats) {
  if (!dom.cacheStatsMeta) return;
  if (!lastCacheStats) {
    dom.cacheStatsMeta.textContent = "";
    return;
  }
  if (lastCacheStats.persistentAvailable) {
    dom.cacheStatsMeta.textContent = dict.cacheStatsText(
      lastCacheStats.persistentCount ?? 0,
      lastCacheStats.persistentCapacity ?? 0,
      lastCacheStats.memoryCount ?? 0,
    );
  } else {
    dom.cacheStatsMeta.textContent = dict.cacheStatsMemoryOnly(
      lastCacheStats.memoryCount ?? 0,
      lastCacheStats.memoryCapacity ?? 2000,
    );
  }
}

export function renderModelFetchStatusView({
  dom,
  dict,
  locale,
  providerId,
  activeScopeKey,
  lastModelFetchFeedback,
  cachedScope,
}) {
  if (!dom.modelFetchStatus) return;

  if (
    lastModelFetchFeedback &&
    (!lastModelFetchFeedback.scopeKey ||
      lastModelFetchFeedback.scopeKey === activeScopeKey)
  ) {
    if (lastModelFetchFeedback.kind === "loading") {
      setTone(dom.modelFetchStatus, "loading");
      dom.modelFetchStatus.textContent = dict.modelFetchLoading;
      return;
    }
    if (lastModelFetchFeedback.kind === "blocked") {
      const entry = getProviderCatalogEntry(
        lastModelFetchFeedback.draft?.provider,
      );
      const check = validateModelListRequest(lastModelFetchFeedback.draft, {
        locale,
        allowsPublicModelList: lastModelFetchFeedback.allowsPublicModelList,
        requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
      });
      setTone(dom.modelFetchStatus, "error");
      dom.modelFetchStatus.textContent = dict.modelFetchBlocked(
        check.ok ? "" : check.error,
      );
      return;
    }
    if (lastModelFetchFeedback.kind === "fail") {
      const msg = lastModelFetchFeedback.useDefaultError
        ? formatErrorMessage(locale, "modelListFailed", {
            provider: providerId,
          })
        : lastModelFetchFeedback.error;
      setTone(dom.modelFetchStatus, "error");
      dom.modelFetchStatus.textContent = dict.modelFetchFailed(
        lastModelFetchFeedback.code,
        msg,
      );
      return;
    }
    if (lastModelFetchFeedback.kind === "success") {
      setTone(dom.modelFetchStatus, "ok");
      dom.modelFetchStatus.textContent = isCustomProvider(providerId)
        ? dict.modelFetchSuccessCustom(lastModelFetchFeedback.totalCount)
        : dict.modelFetchSuccess(
            lastModelFetchFeedback.totalCount,
            lastModelFetchFeedback.newCount,
          );
      return;
    }
  }

  if (cachedScope && cachedScope.models.length > 0) {
    const timeLabel = formatRelativeTime(cachedScope.fetchedAt, dict);
    setTone(dom.modelFetchStatus, "muted");
    if (isCustomProvider(providerId)) {
      dom.modelFetchStatus.textContent = dict.modelFetchCachedHintCustom(
        cachedScope.models.length,
        timeLabel,
      );
    } else {
      const newCount = countNewModelsInScope(providerId, cachedScope);
      dom.modelFetchStatus.textContent = dict.modelFetchCachedHint(
        cachedScope.models.length,
        newCount,
        timeLabel,
      );
    }
    return;
  }

  dom.modelFetchStatus.textContent = "";
  setTone(dom.modelFetchStatus, "");
}

export function renderFeedbackStatesView({
  dom,
  dict,
  locale,
  lastConfigError,
  lastTestResult,
  lastTargetLangError,
  lastPrefsStatus,
  lastCacheStatus,
}) {
  if (!lastConfigError) {
    dom.configError.textContent = "";
  } else if (lastConfigError.kind === "aiValidation") {
    const entry = getProviderCatalogEntry(lastConfigError.draft?.provider);
    const check = validateAiConfig(lastConfigError.draft, {
      locale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    dom.configError.textContent = check.ok ? "" : check.error;
  }

  if (!lastTestResult) {
    dom.testResult.textContent = "";
    setTone(dom.testResult, "");
  } else if (lastTestResult.kind === "notSaved") {
    const entry = getProviderCatalogEntry(lastTestResult.draft?.provider);
    const check = validateAiConfig(lastTestResult.draft, {
      locale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    setTone(dom.testResult, "error");
    dom.testResult.textContent = dict.configNotSaved(
      check.ok ? "" : check.error,
    );
  } else if (lastTestResult.kind === "saved") {
    setTone(dom.testResult, "ok");
    dom.testResult.textContent = dict.configSaved(
      lastTestResult.provider,
      lastTestResult.model,
    );
  } else if (lastTestResult.kind === "testBlocked") {
    const entry = getProviderCatalogEntry(lastTestResult.draft?.provider);
    const check = validateAiConfig(lastTestResult.draft, {
      locale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    setTone(dom.testResult, "error");
    dom.testResult.textContent = dict.testNotStarted(
      check.ok ? "" : check.error,
    );
  } else if (lastTestResult.kind === "loading") {
    setTone(dom.testResult, "loading");
    dom.testResult.textContent = dict.testLoading;
  } else if (lastTestResult.kind === "fail") {
    const msg = lastTestResult.useDefaultError
      ? formatErrorMessage(locale, "testFailed")
      : lastTestResult.error;
    setTone(dom.testResult, "error");
    dom.testResult.textContent = dict.testFailed(lastTestResult.code, msg);
  } else if (lastTestResult.kind === "success") {
    setTone(dom.testResult, "ok");
    dom.testResult.textContent = dict.testSuccess(
      lastTestResult.latencyMs,
      lastTestResult.thinkingLevel,
      lastTestResult.sample,
    );
  }

  if (!lastTargetLangError) {
    dom.targetLangError.textContent = "";
  } else {
    const check = validateTargetLang(lastTargetLangError.rawValue, {
      locale,
    });
    dom.targetLangError.textContent = check.ok ? "" : check.error;
  }

  if (!lastPrefsStatus) {
    dom.prefsStatus.textContent = "";
    setTone(dom.prefsStatus, "");
  } else if (lastPrefsStatus.kind === "saved") {
    setTone(dom.prefsStatus, "ok");
    dom.prefsStatus.textContent = dict.prefsSaved;
  } else if (lastPrefsStatus.kind === "failed") {
    const check = validateTargetLang(lastPrefsStatus.rawValue, {
      locale,
    });
    setTone(dom.prefsStatus, "error");
    dom.prefsStatus.textContent = dict.prefsSaveFailed(
      check.ok ? "" : check.error,
    );
  }

  if (dom.cacheStatus) {
    if (!lastCacheStatus) {
      dom.cacheStatus.textContent = "";
      setTone(dom.cacheStatus, "");
    } else if (lastCacheStatus.kind === "clearing") {
      setTone(dom.cacheStatus, "muted");
      dom.cacheStatus.textContent = dict.cacheClearing;
    } else if (lastCacheStatus.kind === "cleared") {
      setTone(dom.cacheStatus, "ok");
      dom.cacheStatus.textContent = dict.cacheCleared;
    } else if (lastCacheStatus.kind === "failed") {
      setTone(dom.cacheStatus, "error");
      dom.cacheStatus.textContent = dict.cacheClearFailed(
        lastCacheStatus.error,
      );
    }
  }
}

export function renderThinkingInfoView({
  dom,
  dict,
  providerId,
  modelId,
  customThinkingMode,
}) {
  if (!modelId) {
    setTone(dom.thinkingInfo, "muted");
    dom.thinkingInfo.textContent = dict.thinkingEmpty;
    return;
  }
  const catalogModel = getCatalogModel(providerId, modelId);
  if (!catalogModel) {
    const mode = normalizeCustomThinkingMode(customThinkingMode);
    if (mode !== CUSTOM_THINKING_MODES.AUTO) {
      const modeLabel = dict.customThinkingModes[mode]?.label || mode;
      setTone(dom.thinkingInfo, "ok");
      dom.thinkingInfo.textContent = dict.thinkingCustomDisabled(
        modelId,
        modeLabel,
      );
    } else {
      setTone(dom.thinkingInfo, "neutral");
      dom.thinkingInfo.textContent = dict.thinkingCustom(modelId);
    }
    return;
  }
  if (!catalogModel.reasoning || catalogModel.lowestThinkingLevel === "off") {
    setTone(dom.thinkingInfo, "ok");
    dom.thinkingInfo.textContent = dict.thinkingOff;
  } else {
    setTone(dom.thinkingInfo, "accent");
    dom.thinkingInfo.textContent = dict.thinkingClamped(
      catalogModel.lowestThinkingLevel,
    );
  }
}

export function renderBaseUrlView({
  dom,
  dict,
  providerId,
  currentUrl,
  expanded,
}) {
  const entry = getProviderCatalogEntry(providerId);
  const custom = isCustomProvider(providerId);
  const requiresBaseUrl = custom || Boolean(entry?.requiresBaseUrl);
  const overrideCopy = dict.providerBaseUrlOverrides?.[providerId];
  const resolvedExpanded = requiresBaseUrl ? true : expanded;

  if (requiresBaseUrl) {
    setHidden(dom.baseUrlToggleBtn, true);
    setHidden(dom.baseUrlRequiredLabel, false);
    setHidden(dom.baseUrlPanel, false);
    dom.baseUrlInput.setAttribute(
      "placeholder",
      overrideCopy?.placeholder || dict.baseUrlPlaceholderCustom,
    );
    if (dom.baseUrlHint) {
      dom.baseUrlHint.textContent =
        overrideCopy?.hint ||
        (custom ? dict.baseUrlHintCustom : dict.baseUrlHintRequiredBuiltin);
    }
    return resolvedExpanded;
  }

  setHidden(dom.baseUrlToggleBtn, false);
  setHidden(dom.baseUrlRequiredLabel, true);
  setHidden(dom.baseUrlPanel, !resolvedExpanded);
  dom.baseUrlToggleBtn?.setAttribute?.(
    "aria-expanded",
    resolvedExpanded ? "true" : "false",
  );
  dom.baseUrlToggleBtn?.classList?.toggle?.("is-open", resolvedExpanded);

  const defaultUrl = entry?.defaultBaseUrl || "";
  dom.baseUrlInput.setAttribute(
    "placeholder",
    overrideCopy?.placeholder ||
      (defaultUrl
        ? dict.baseUrlPlaceholderWithDefault(defaultUrl)
        : dict.baseUrlPlaceholderDefault),
  );

  if (dom.baseUrlToggleMeta) {
    if (currentUrl) {
      dom.baseUrlToggleMeta.textContent = dict.baseUrlMetaCustom;
      setTone(dom.baseUrlToggleMeta, "accent");
    } else if (defaultUrl) {
      dom.baseUrlToggleMeta.textContent = dict.baseUrlMetaDefault(
        extractHost(defaultUrl),
      );
      setTone(dom.baseUrlToggleMeta, "muted");
    } else {
      dom.baseUrlToggleMeta.textContent = "";
      setTone(dom.baseUrlToggleMeta, "");
    }
  }

  if (dom.baseUrlHint) {
    dom.baseUrlHint.textContent =
      overrideCopy?.hint ||
      (defaultUrl
        ? dict.baseUrlHintWithDefault(defaultUrl)
        : dict.baseUrlHintFallback);
  }
  return resolvedExpanded;
}

export function renderProviderHintsView({ dom, dict, providerId }) {
  const custom = isCustomProvider(providerId);
  setHidden(dom.apiKeyRequiredMark, custom);
  setHidden(dom.apiKeyOptionalTag, !custom);

  if (custom) {
    dom.apiKeyInput.setAttribute("placeholder", dict.apiKeyPlaceholderCustom);
    dom.apiKeyHint.textContent = dict.apiKeyHintCustom;
  } else {
    dom.apiKeyInput.setAttribute("placeholder", dict.apiKeyPlaceholderBuiltin);
    dom.apiKeyHint.textContent = dict.apiKeyHintBuiltin;
  }
}

export function renderStatusViews({ dom, dict, locale, config }) {
  const entry = getProviderCatalogEntry(config.provider);
  const validation = validateAiConfig(config, {
    locale,
    requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
  });
  if (validation.ok) {
    const saved = validation.aiConfig;
    setTone(dom.aiStatusPill, "ok");
    dom.aiStatusText.textContent = dict.statusReady(
      saved.provider,
      saved.model,
    );
    dom.aiStatusPill.setAttribute?.(
      "title",
      dict.statusReadyTitle(saved.provider, saved.model),
    );
  } else {
    setTone(dom.aiStatusPill, "warn");
    dom.aiStatusText.textContent = dict.statusUnconfigured;
    dom.aiStatusPill.setAttribute?.("title", dict.statusUnconfiguredTitle);
  }
}
