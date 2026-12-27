import { formatValidationError as formatErrorMessage } from "../i18n-validation-errors.js";
import {
  CUSTOM_THINKING_MODES,
  isCustomProvider,
  normalizeCustomThinkingMode,
  validateAiConfig,
  validateModelListRequest,
  validateTargetLang,
  validateTtsConfig,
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

function formatCount(value, locale) {
  const num =
    typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : 0;
  try {
    return new Intl.NumberFormat(locale).format(num);
  } catch {
    return String(num);
  }
}

export function renderUsageStatsView(doc, dom, dict, locale, stats) {
  const totals = stats?.totals ?? {
    input: 0,
    output: 0,
    cacheRead: 0,
    totalTokens: 0,
    requests: 0,
    missingUsageRequests: 0,
  };
  if (dom.usageTotalTokens) {
    dom.usageTotalTokens.textContent = formatCount(totals.totalTokens, locale);
  }
  if (dom.usageInputTokens) {
    dom.usageInputTokens.textContent = formatCount(totals.input, locale);
  }
  if (dom.usageOutputTokens) {
    dom.usageOutputTokens.textContent = formatCount(totals.output, locale);
  }
  if (dom.usageRequestsCount) {
    dom.usageRequestsCount.textContent = formatCount(totals.requests, locale);
  }
  if (dom.usageCacheReadNote) {
    const cacheRead = totals.cacheRead ?? 0;
    setHidden(dom.usageCacheReadNote, cacheRead <= 0);
    dom.usageCacheReadNote.textContent =
      cacheRead > 0
        ? dict.usageCacheReadNote(formatCount(cacheRead, locale))
        : "";
  }
  if (dom.usageMissingNote) {
    const missing = totals.missingUsageRequests ?? 0;
    setHidden(dom.usageMissingNote, missing <= 0);
    dom.usageMissingNote.textContent =
      missing > 0 ? dict.usageMissingNote(formatCount(missing, locale)) : "";
  }
  if (!dom.usageDailyBars) return;
  while (dom.usageDailyBars.children?.length > 0) {
    dom.usageDailyBars.removeChild(
      dom.usageDailyBars.children[dom.usageDailyBars.children.length - 1],
    );
  }
  const days = Array.isArray(stats?.days) ? stats.days : [];
  const maxTotal = days.reduce(
    (max, item) => Math.max(max, item?.totalTokens ?? 0),
    0,
  );
  const hasAny = maxTotal > 0 || totals.requests > 0;
  if (dom.usageEmptyState) {
    setHidden(dom.usageEmptyState, hasAny);
  }
  setHidden(dom.usageDailyBars, !hasAny);
  if (!hasAny || !doc || typeof doc.createElement !== "function") return;
  for (const day of days) {
    const row = doc.createElement("div");
    row.className = "usage-bar-row";

    const label = doc.createElement("span");
    label.className = "usage-bar-date mono";
    label.textContent = String(day.date ?? "").slice(5);

    const track = doc.createElement("div");
    track.className = "usage-bar-track";
    const fill = doc.createElement("div");
    fill.className = "usage-bar-fill";
    const pct =
      maxTotal > 0 && (day.totalTokens ?? 0) > 0
        ? Math.max(2, Math.round(((day.totalTokens ?? 0) / maxTotal) * 100))
        : 0;
    fill.style?.setProperty?.("width", `${pct}%`);
    track.appendChild(fill);

    const val = doc.createElement("span");
    val.className = "usage-bar-value mono";
    val.textContent = formatCount(day.totalTokens ?? 0, locale);

    row.appendChild(label);
    row.appendChild(track);
    row.appendChild(val);
    dom.usageDailyBars.appendChild(row);
  }
}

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
  lastTtsError,
  lastTtsTestResult,
  lastTtsStatus,
  lastShortcutsError,
  lastShortcutsStatus,
  lastPrefsStatus,
  lastCacheStatus,
  lastUsageStatus,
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
  } else if (lastConfigError.kind === "storageError") {
    dom.configError.textContent = dict.storageSaveError(lastConfigError.error);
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

  if (dom.ttsError) {
    if (!lastTtsError) {
      dom.ttsError.textContent = "";
    } else if (lastTtsError.kind === "storageError") {
      dom.ttsError.textContent = dict.storageSaveError(lastTtsError.error);
    } else {
      const check = validateTtsConfig(lastTtsError.draft, {
        locale,
        requireEnabled: lastTtsError.requireEnabled !== false,
      });
      dom.ttsError.textContent = check.ok ? "" : check.error;
    }
  }

  if (dom.ttsTestResult) {
    if (!lastTtsTestResult) {
      dom.ttsTestResult.textContent = "";
      setTone(dom.ttsTestResult, "");
    } else if (lastTtsTestResult.kind === "loading") {
      setTone(dom.ttsTestResult, "loading");
      dom.ttsTestResult.textContent = dict.ttsTestLoading;
    } else if (lastTtsTestResult.kind === "blocked") {
      const check = validateTtsConfig(lastTtsTestResult.draft, {
        locale,
        requireEnabled: false,
      });
      setTone(dom.ttsTestResult, "error");
      dom.ttsTestResult.textContent = dict.ttsTestBlocked(
        check.ok ? "" : check.error,
      );
    } else if (lastTtsTestResult.kind === "fail") {
      const msg = lastTtsTestResult.useDefaultError
        ? formatErrorMessage(locale, "ttsFailed", { detail: "" })
        : lastTtsTestResult.error;
      setTone(dom.ttsTestResult, "error");
      dom.ttsTestResult.textContent = dict.ttsTestFailed(
        lastTtsTestResult.code,
        msg,
      );
    } else if (lastTtsTestResult.kind === "playFail") {
      setTone(dom.ttsTestResult, "error");
      dom.ttsTestResult.textContent = dict.ttsPlaybackFailed(
        lastTtsTestResult.error,
      );
    } else if (lastTtsTestResult.kind === "success") {
      setTone(dom.ttsTestResult, "ok");
      dom.ttsTestResult.textContent = dict.ttsTestSuccess(
        lastTtsTestResult.latencyMs,
      );
    }
  }

  if (dom.ttsStatus) {
    if (!lastTtsStatus) {
      dom.ttsStatus.textContent = "";
      setTone(dom.ttsStatus, "");
    } else if (lastTtsStatus.kind === "saved") {
      setTone(dom.ttsStatus, "ok");
      dom.ttsStatus.textContent = dict.ttsSaved;
    } else if (lastTtsStatus.kind === "storageError") {
      setTone(dom.ttsStatus, "error");
      dom.ttsStatus.textContent = dict.storageSaveError(lastTtsStatus.error);
    } else if (lastTtsStatus.kind === "invalid") {
      const check = validateTtsConfig(lastTtsStatus.draft, {
        locale,
        requireEnabled: true,
      });
      setTone(dom.ttsStatus, "error");
      dom.ttsStatus.textContent = dict.ttsSaveFailed(
        check.ok ? "" : check.error,
      );
    }
  }

  if (dom.shortcutsError) {
    if (!lastShortcutsError) {
      dom.shortcutsError.textContent = "";
    } else if (lastShortcutsError.kind === "conflict") {
      dom.shortcutsError.textContent = dict.shortcutsConflict;
    } else if (lastShortcutsError.kind === "reserved") {
      dom.shortcutsError.textContent = dict.shortcutsReserved;
    } else if (lastShortcutsError.kind === "storageError") {
      dom.shortcutsError.textContent = dict.storageSaveError(
        lastShortcutsError.error,
      );
    } else {
      dom.shortcutsError.textContent = dict.shortcutsInvalidKey;
    }
  }

  if (dom.shortcutsStatus) {
    if (!lastShortcutsStatus) {
      dom.shortcutsStatus.textContent = "";
      setTone(dom.shortcutsStatus, "");
    } else if (lastShortcutsStatus.kind === "saved") {
      setTone(dom.shortcutsStatus, "ok");
      dom.shortcutsStatus.textContent = dict.shortcutsSaved;
    } else if (lastShortcutsStatus.kind === "storageError") {
      setTone(dom.shortcutsStatus, "error");
      dom.shortcutsStatus.textContent = dict.storageSaveError(
        lastShortcutsStatus.error,
      );
    } else if (lastShortcutsStatus.kind === "failed") {
      const reasonText =
        lastShortcutsStatus.reason === "conflict"
          ? dict.shortcutsConflict
          : lastShortcutsStatus.reason === "reserved"
            ? dict.shortcutsReserved
            : dict.shortcutsInvalidKey;
      setTone(dom.shortcutsStatus, "error");
      dom.shortcutsStatus.textContent = dict.shortcutsSaveFailed(reasonText);
    }
  }

  if (!lastPrefsStatus) {
    dom.prefsStatus.textContent = "";
    setTone(dom.prefsStatus, "");
  } else if (lastPrefsStatus.kind === "saved") {
    setTone(dom.prefsStatus, "ok");
    dom.prefsStatus.textContent = dict.prefsSaved;
  } else if (lastPrefsStatus.kind === "storageError") {
    setTone(dom.prefsStatus, "error");
    dom.prefsStatus.textContent = dict.storageSaveError(lastPrefsStatus.error);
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
    } else if (lastCacheStatus.kind === "loadError") {
      setTone(dom.cacheStatus, "error");
      dom.cacheStatus.textContent = dict.cacheLoadError;
    } else if (lastCacheStatus.kind === "failed") {
      setTone(dom.cacheStatus, "error");
      dom.cacheStatus.textContent = dict.cacheClearFailed(
        lastCacheStatus.error,
      );
    }
  }

  if (dom.usageStatus) {
    if (!lastUsageStatus) {
      dom.usageStatus.textContent = "";
      setTone(dom.usageStatus, "");
    } else if (lastUsageStatus.kind === "clearing") {
      setTone(dom.usageStatus, "muted");
      dom.usageStatus.textContent = dict.usageClearing;
    } else if (lastUsageStatus.kind === "cleared") {
      setTone(dom.usageStatus, "ok");
      dom.usageStatus.textContent = dict.usageCleared;
    } else if (lastUsageStatus.kind === "loadError") {
      setTone(dom.usageStatus, "error");
      dom.usageStatus.textContent = dict.usageLoadError;
    } else if (lastUsageStatus.kind === "failed") {
      setTone(dom.usageStatus, "error");
      dom.usageStatus.textContent = dict.usageClearFailed(
        lastUsageStatus.error,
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
