import { playBase64Audio, unlockAudioContext } from "../audio-player.js";
import { formatValidationError as formatErrorMessage } from "../i18n-validation-errors.js";
import {
  buildFetchedModelsScopeKey,
  FETCHED_MODELS_STORAGE_KEY,
  MESSAGE_TYPES,
  normalizeAiConfig,
  normalizeConfig,
  normalizeFetchedModelsCache,
  validateAiConfig,
  validateModelListRequest,
  validateShortcutsConfig,
  validateTargetLang,
  validateTtsConfig,
} from "../protocol.js";
import { getProviderCatalogEntry } from "../provider-catalog.js";
import { setTone } from "./dom-helpers.js";
import { countNewModelsInScope } from "./option-builders.js";

export function createOptionsActions({ adapter, dom, state, callbacks }) {
  async function refreshUsageStats() {
    if (state.destroyed) return null;
    try {
      const stats = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.GET_USAGE_STATS,
      });
      if (stats?.ok && !state.destroyed) {
        state.lastUsageStats = stats;
        callbacks.renderUsageStats();
      }
      return stats;
    } catch {
      return null;
    }
  }

  async function clearUsageStats() {
    if (state.destroyed || state.clearingUsage) return { ok: false };
    state.clearingUsage = true;
    const dict = callbacks.t();
    if (dom.clearUsageBtn) {
      dom.clearUsageBtn.disabled = true;
      dom.clearUsageBtn.setAttribute?.("disabled", "");
    }
    state.lastUsageStatus = { kind: "clearing" };
    callbacks.renderFeedbackStates();
    try {
      const res = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.CLEAR_USAGE_STATS,
      });
      if (res?.ok) {
        state.lastUsageStats = res;
        callbacks.renderUsageStats();
        state.lastUsageStatus = { kind: "cleared" };
        callbacks.renderFeedbackStates();
        return res;
      }
      const errMsg = res?.error || dict.usageClearFailed("UNKNOWN");
      state.lastUsageStatus = { kind: "failed", error: errMsg };
      callbacks.renderFeedbackStates();
      return res || { ok: false, error: errMsg };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      state.lastUsageStatus = { kind: "failed", error: errMsg };
      callbacks.renderFeedbackStates();
      return { ok: false, error: errMsg };
    } finally {
      state.clearingUsage = false;
      if (dom.clearUsageBtn) {
        dom.clearUsageBtn.disabled = false;
        dom.clearUsageBtn.removeAttribute?.("disabled");
      }
    }
  }

  async function refreshCacheStats() {
    if (state.destroyed || !dom.cacheStatsMeta) return;
    try {
      const stats = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.GET_CACHE_STATS,
      });
      if (stats?.ok && !state.destroyed) {
        state.lastCacheStats = stats;
        callbacks.renderCacheStats();
      }
    } catch {
      // Ignore cache stats failures.
    }
  }

  async function clearCache() {
    if (state.destroyed || state.clearingCache) return { ok: false };
    state.clearingCache = true;
    const dict = callbacks.t();
    if (dom.clearCacheBtn) {
      dom.clearCacheBtn.disabled = true;
      dom.clearCacheBtn.setAttribute?.("disabled", "");
    }
    state.lastCacheStatus = { kind: "clearing" };
    callbacks.renderFeedbackStates();
    try {
      const res = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.CLEAR_CACHE,
      });
      if (res?.ok) {
        state.lastCacheStats = {
          ...(state.lastCacheStats || {}),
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
        callbacks.renderCacheStats();
        state.lastCacheStatus = { kind: "cleared" };
        callbacks.renderFeedbackStates();
        return res;
      }
      const errMsg = res?.error || dict.cacheClearFailed("UNKNOWN");
      state.lastCacheStatus = { kind: "failed", error: errMsg };
      callbacks.renderFeedbackStates();
      return res || { ok: false, error: errMsg };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      state.lastCacheStatus = { kind: "failed", error: errMsg };
      callbacks.renderFeedbackStates();
      return { ok: false, error: errMsg };
    } finally {
      state.clearingCache = false;
      if (dom.clearCacheBtn) {
        dom.clearCacheBtn.disabled = false;
        dom.clearCacheBtn.removeAttribute?.("disabled");
      }
    }
  }

  async function refreshModels() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    if (state.fetchingModels) {
      return {
        ok: false,
        code: "BUSY",
        error: callbacks.t().modelFetchBusyError,
      };
    }

    const draft = callbacks.readAiDraft();
    const entry = getProviderCatalogEntry(draft.provider);
    const allowsPublicModelList = Boolean(entry?.allowsPublicModelList);
    const scopeKey = buildFetchedModelsScopeKey(draft.provider, draft.baseUrl);
    const validation = validateModelListRequest(draft, {
      locale: state.currentLocale,
      allowsPublicModelList,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (!validation.ok) {
      state.lastModelFetchFeedback = {
        kind: "blocked",
        scopeKey,
        draft,
        allowsPublicModelList,
      };
      callbacks.renderModelFetchStatus();
      return validation;
    }

    state.fetchingModels = true;
    if (dom.refreshModelsBtn) {
      dom.refreshModelsBtn.setAttribute?.("disabled", "");
      dom.refreshModelsBtn.disabled = true;
      dom.refreshModelsBtn.setAttribute?.("data-loading", "true");
    }
    callbacks.updateRefreshModelsButtonLabel();
    state.lastModelFetchFeedback = { kind: "loading", scopeKey };
    callbacks.renderModelFetchStatus();

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.LIST_MODELS,
        aiConfig: validation.request,
        targetLang: callbacks.readSelectedTargetLang(),
        locale: state.currentLocale,
      });
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? err.message
            : formatErrorMessage(state.currentLocale, "modelListFailed", {
                provider: validation.request.provider,
              }),
      };
    } finally {
      state.fetchingModels = false;
      if (dom.refreshModelsBtn) {
        dom.refreshModelsBtn.removeAttribute?.("disabled");
        dom.refreshModelsBtn.disabled = false;
        dom.refreshModelsBtn.removeAttribute?.("data-loading");
      }
      callbacks.updateRefreshModelsButtonLabel();
    }

    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }

    if (!response?.ok || !Array.isArray(response.models)) {
      const code = response?.code || "UPSTREAM_ERROR";
      const hasError = Boolean(response?.error);
      const msg = hasError
        ? response.error
        : formatErrorMessage(state.currentLocale, "modelListFailed", {
            provider: validation.request.provider,
          });
      state.lastModelFetchFeedback = {
        kind: "fail",
        scopeKey,
        code,
        error: msg,
        useDefaultError: !hasError,
      };
      callbacks.renderModelFetchStatus();
      return response || { ok: false, code, error: msg };
    }

    const fetchedAt =
      typeof response.fetchedAt === "number" &&
      Number.isFinite(response.fetchedAt)
        ? response.fetchedAt
        : Date.now();
    state.fetchedModelsCache = normalizeFetchedModelsCache({
      ...state.fetchedModelsCache,
      [scopeKey]: {
        fetchedAt,
        models: response.models,
      },
    });
    const storedScope = state.fetchedModelsCache[scopeKey];
    const totalCount = storedScope?.models?.length ?? response.models.length;
    const newCount = countNewModelsInScope(
      validation.request.provider,
      storedScope,
    );
    state.lastModelFetchFeedback = {
      kind: "success",
      scopeKey,
      totalCount,
      newCount,
    };

    try {
      await adapter.storage.set({
        [FETCHED_MODELS_STORAGE_KEY]: state.fetchedModelsCache,
      });
    } catch {
      // Keep in-memory fetched list even if storage persistence fails.
    }

    if (callbacks.getActiveScopeKey() === scopeKey) {
      const preservedModel = callbacks.resolveFormModelValue();
      callbacks.populateModelForProvider(
        state.selectedProviderId,
        preservedModel,
      );
      callbacks.updateDirtyState();
    } else {
      callbacks.renderModelFetchStatus();
    }

    return {
      ...response,
      totalCount,
      newCount,
    };
  }

  function resetAiFormToSaved() {
    state.lastModelFetchFeedback = null;
    callbacks.applyConfigToForm();
    state.lastTestResult = null;
    dom.testResult.textContent = "";
    setTone(dom.testResult, "");
    callbacks.renderModelFetchStatus();
    return { ok: true, aiConfig: normalizeAiConfig(state.config) };
  }

  async function saveConfig() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    state.lastConfigError = null;
    dom.configError.textContent = "";

    const draft = callbacks.readAiDraft();
    const entry = getProviderCatalogEntry(draft.provider);
    const validation = validateAiConfig(draft, {
      locale: state.currentLocale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (!validation.ok) {
      state.lastConfigError = { kind: "aiValidation", draft };
      state.lastTestResult = { kind: "notSaved", draft };
      callbacks.renderFeedbackStates();
      return validation;
    }

    const saved = validation.aiConfig;
    state.config = normalizeConfig({ ...state.config, ...saved });
    await adapter.storage.set({
      provider: saved.provider,
      model: saved.model,
      apiKey: saved.apiKey,
      baseUrl: saved.baseUrl,
      customThinkingMode: saved.customThinkingMode,
    });

    callbacks.updateDirtyState();
    callbacks.updateStatusViews();
    callbacks.updateBaseUrlUi();
    state.lastTestResult = {
      kind: "saved",
      provider: saved.provider,
      model: saved.model,
    };
    callbacks.renderFeedbackStates();
    return { ok: true, aiConfig: saved, config: state.config };
  }

  async function testConnection() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    if (state.testing) {
      return { ok: false, code: "BUSY", error: callbacks.t().testBusyError };
    }
    state.lastConfigError = null;
    dom.configError.textContent = "";

    const draft = callbacks.readAiDraft();
    const entry = getProviderCatalogEntry(draft.provider);
    const validation = validateAiConfig(draft, {
      locale: state.currentLocale,
      requiresBaseUrl: entry ? Boolean(entry.requiresBaseUrl) : undefined,
    });
    if (!validation.ok) {
      state.lastConfigError = { kind: "aiValidation", draft };
      state.lastTestResult = { kind: "testBlocked", draft };
      callbacks.renderFeedbackStates();
      return validation;
    }

    state.testing = true;
    dom.testConnectionBtn.setAttribute?.("disabled", "");
    dom.testConnectionBtn.disabled = true;
    dom.testConnectionBtn.setAttribute?.("data-loading", "true");
    state.lastTestResult = { kind: "loading" };
    callbacks.renderFeedbackStates();

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TEST_CONNECTION,
        aiConfig: validation.aiConfig,
        targetLang: callbacks.readSelectedTargetLang(),
        locale: state.currentLocale,
      });
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? err.message
            : formatErrorMessage(state.currentLocale, "testFailed"),
      };
    } finally {
      state.testing = false;
      dom.testConnectionBtn.removeAttribute?.("disabled");
      dom.testConnectionBtn.disabled = false;
      dom.testConnectionBtn.removeAttribute?.("data-loading");
    }

    if (!response?.ok) {
      const code = response?.code || "UPSTREAM_ERROR";
      const hasError = Boolean(response?.error);
      const msg = hasError
        ? response.error
        : formatErrorMessage(state.currentLocale, "testFailed");
      state.lastTestResult = {
        kind: "fail",
        code,
        error: msg,
        useDefaultError: !hasError,
      };
      callbacks.renderFeedbackStates();
      return response || { ok: false, code, error: msg };
    }

    state.lastTestResult = {
      kind: "success",
      latencyMs: response.latencyMs,
      thinkingLevel: response.thinkingLevel,
      sample: response.sample,
    };
    callbacks.renderFeedbackStates();
    return response;
  }

  async function savePreferences() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    state.lastTargetLangError = null;
    state.lastPrefsStatus = null;
    callbacks.renderFeedbackStates();

    const rawLang = callbacks.readSelectedTargetLang();
    const langCheck = validateTargetLang(rawLang, {
      locale: state.currentLocale,
    });
    if (!langCheck.ok) {
      state.lastTargetLangError = { rawValue: rawLang };
      state.lastPrefsStatus = { kind: "failed", rawValue: rawLang };
      callbacks.renderFeedbackStates();
      return langCheck;
    }

    const selectionMode = callbacks.readSelectedSelectionMode();
    state.config = normalizeConfig({
      ...state.config,
      targetLang: langCheck.targetLang,
      selectionMode,
    });
    await adapter.storage.set({
      targetLang: langCheck.targetLang,
      selectionMode: state.config.selectionMode,
    });
    callbacks.applyLocale(state.config.targetLang);
    state.lastPrefsStatus = { kind: "saved" };
    callbacks.renderFeedbackStates();
    return { ok: true, config: state.config };
  }

  async function saveTtsConfig() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    state.lastTtsError = null;
    state.lastTtsStatus = null;
    callbacks.renderFeedbackStates();

    const ttsDraft = callbacks.readTtsDraft();
    let savedTts = ttsDraft;
    if (ttsDraft.ttsEnabled) {
      const ttsCheck = validateTtsConfig(ttsDraft, {
        locale: state.currentLocale,
        requireEnabled: true,
      });
      if (!ttsCheck.ok) {
        state.lastTtsError = { draft: ttsDraft, requireEnabled: true };
        state.lastTtsStatus = { kind: "invalid", draft: ttsDraft };
        callbacks.renderFeedbackStates();
        return ttsCheck;
      }
      savedTts = ttsCheck.ttsConfig;
    }

    state.config = normalizeConfig({
      ...state.config,
      ...savedTts,
    });
    await adapter.storage.set({
      ttsEnabled: state.config.ttsEnabled,
      ttsBaseUrl: state.config.ttsBaseUrl,
      ttsApiKey: state.config.ttsApiKey,
      ttsModel: state.config.ttsModel,
      ttsVoice: state.config.ttsVoice,
    });
    state.lastTtsStatus = { kind: "saved" };
    callbacks.renderFeedbackStates();
    return { ok: true, config: state.config };
  }

  async function saveShortcuts() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    state.lastShortcutsError = null;
    state.lastShortcutsStatus = null;
    callbacks.renderFeedbackStates();

    const draft = callbacks.readShortcutsDraft();
    const isMac = Boolean(callbacks.isMacPlatform?.());
    const check = validateShortcutsConfig(draft, { isMac });
    if (!check.ok) {
      const reason =
        check.reason === "conflict" || check.reason === "reserved"
          ? check.reason
          : "invalid";
      const dict = callbacks.t();
      state.lastShortcutsError = { kind: reason };
      state.lastShortcutsStatus = { kind: "failed", reason };
      callbacks.renderFeedbackStates();
      return {
        ...check,
        error:
          reason === "conflict"
            ? dict.shortcutsConflict
            : reason === "reserved"
              ? dict.shortcutsReserved
              : dict.shortcutsInvalidKey,
      };
    }

    state.config = normalizeConfig({
      ...state.config,
      ...check.shortcuts,
    });
    await adapter.storage.set({
      shortcutTogglePage: state.config.shortcutTogglePage,
      shortcutTranslateSelection: state.config.shortcutTranslateSelection,
      shortcutSpeakSelection: state.config.shortcutSpeakSelection,
    });
    callbacks.populateShortcuts?.();
    state.lastShortcutsStatus = { kind: "saved" };
    callbacks.renderFeedbackStates();
    return { ok: true, config: state.config };
  }

  async function testTts() {
    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }
    callbacks.stopTtsAudio?.();
    if (state.testingTts) {
      return { ok: false, code: "BUSY", error: callbacks.t().testBusyError };
    }
    state.lastTtsError = null;
    const ttsDraft = callbacks.readTtsDraft();
    const validation = validateTtsConfig(ttsDraft, {
      locale: state.currentLocale,
      requireEnabled: false,
    });
    if (!validation.ok) {
      state.lastTtsError = { draft: ttsDraft, requireEnabled: false };
      state.lastTtsTestResult = { kind: "blocked", draft: ttsDraft };
      callbacks.renderFeedbackStates();
      return validation;
    }

    const win = dom.ttsPanel?.ownerDocument?.defaultView ?? globalThis;
    const ctx = unlockAudioContext(win);

    state.testingTts = true;
    if (dom.ttsTestBtn) {
      dom.ttsTestBtn.setAttribute?.("disabled", "");
      dom.ttsTestBtn.disabled = true;
    }
    state.lastTtsTestResult = { kind: "loading" };
    callbacks.renderFeedbackStates();

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TEST_TTS,
        ttsConfig: validation.ttsConfig,
        targetLang: callbacks.readSelectedTargetLang(),
        locale: state.currentLocale,
      });
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? err.message
            : formatErrorMessage(state.currentLocale, "ttsFailed", {
                detail: "",
              }),
      };
    } finally {
      state.testingTts = false;
      if (dom.ttsTestBtn) {
        dom.ttsTestBtn.removeAttribute?.("disabled");
        dom.ttsTestBtn.disabled = false;
      }
    }

    if (state.destroyed) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: callbacks.t().destroyedError,
      };
    }

    if (!response?.ok || !response.audioBase64) {
      const code = response?.code || "UPSTREAM_ERROR";
      const hasError = Boolean(response?.error);
      const msg = hasError
        ? response.error
        : formatErrorMessage(state.currentLocale, "ttsFailed", { detail: "" });
      state.lastTtsTestResult = {
        kind: "fail",
        code,
        error: msg,
        useDefaultError: !hasError,
      };
      callbacks.renderFeedbackStates();
      return response || { ok: false, code, error: msg };
    }

    try {
      let stop = null;
      stop = await playBase64Audio(win, response.audioBase64, {
        ctx,
        onEnded: () => callbacks.clearTtsAudioStop?.(stop),
      });
      if (state.destroyed) {
        stop();
        return {
          ok: false,
          code: "BAD_REQUEST",
          error: callbacks.t().destroyedError,
        };
      }
      callbacks.setTtsAudioStop?.(stop);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (state.destroyed) {
        return { ok: false, code: "PLAYBACK_ERROR", error: errMsg };
      }
      state.lastTtsTestResult = { kind: "playFail", error: errMsg };
      callbacks.renderFeedbackStates();
      return { ok: false, code: "PLAYBACK_ERROR", error: errMsg };
    }

    state.lastTtsTestResult = {
      kind: "success",
      latencyMs: response.latencyMs ?? 0,
    };
    callbacks.renderFeedbackStates();
    return response;
  }

  return {
    refreshCacheStats,
    clearCache,
    refreshUsageStats,
    clearUsageStats,
    refreshModels,
    resetAiFormToSaved,
    saveConfig,
    testConnection,
    savePreferences,
    saveTtsConfig,
    saveShortcuts,
    testTts,
  };
}
