import {
  DEFAULT_SHORTCUT_SPEAK_SELECTION,
  DEFAULT_SHORTCUT_TOGGLE_PAGE,
  DEFAULT_SHORTCUT_TRANSLATE_SELECTION,
  eventToShortcut,
  FETCHED_MODELS_STORAGE_KEY,
  isReservedBrowserShortcut,
  MODIFIER_KEY_RE,
  normalizeConfig,
  normalizeFetchedModelsCache,
  TOKEN_USAGE_STORAGE_KEY,
} from "../protocol.js";
import { getProviderCatalogEntry } from "../provider-catalog.js";
import { readSectionFromHash } from "./dom-helpers.js";

export function bindOptionsEvents({
  adapter,
  doc,
  dom,
  state,
  listenerOpt,
  actions,
  modelView,
  drafts,
  callbacks,
}) {
  const {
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
  } = callbacks;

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
      if (state.activeSection !== "ai") applySectionVisibility("ai", true);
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
      modelView.updateThinkingInfo();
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
      const preservedModel = modelView.resolveFormModelValue();
      modelView.populateModelForProvider(
        state.selectedProviderId,
        preservedModel,
        state.customModelMode && !preservedModel,
      );
      modelView.updateBaseUrlUi();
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
      modelView.updateBaseUrlUi(!state.baseUrlExpanded);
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
      drafts.updateApiKeyToggleLabel();
    },
    listenerOpt,
  );

  dom.testConnectionBtn.addEventListener(
    "click",
    () => void actions.testConnection(),
    listenerOpt,
  );
  dom.resetConfigBtn.addEventListener(
    "click",
    () => actions.resetAiFormToSaved(),
    listenerOpt,
  );
  dom.saveConfigBtn.addEventListener(
    "click",
    () => void actions.saveConfig(),
    listenerOpt,
  );
  dom.savePrefsBtn.addEventListener(
    "click",
    () => void actions.savePreferences(),
    listenerOpt,
  );
  dom.resetPrefsBtn?.addEventListener(
    "click",
    () => {
      if (state.destroyed) return;
      state.lastPrefsStatus = null;
      state.lastTargetLangError = null;
      drafts.populatePreferences();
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
    () => void addSiteRule("allow"),
    listenerOpt,
  );
  dom.siteBlockAddBtn?.addEventListener(
    "click",
    () => void addSiteRule("block"),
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
    () => void actions.saveTtsConfig(),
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
      drafts.populateTts();
      renderFeedbackStates();
    },
    listenerOpt,
  );
  dom.saveShortcutsBtn?.addEventListener(
    "click",
    () => void actions.saveShortcuts(),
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
      drafts.renderShortcutInputs();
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
      drafts.renderShortcutInputs();
      renderFeedbackStates();
    };
    const stopRec = () => {
      if (state.recordingShortcut !== fieldKey) return;
      state.recordingShortcut = null;
      state.lastShortcutsError = null;
      drafts.renderShortcutInputs();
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
          drafts.renderShortcutInputs();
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
        if (
          isReservedBrowserShortcut(combo, { isMac: drafts.isMacPlatform() })
        ) {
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
        drafts.renderShortcutInputs();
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
        drafts.renderShortcutInputs();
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
    () => void actions.clearCache(),
    listenerOpt,
  );
  dom.clearUsageBtn?.addEventListener(
    "click",
    () => void actions.clearUsageStats(),
    listenerOpt,
  );
  dom.ttsEnabledInput?.addEventListener(
    "change",
    () => {
      stopTtsAudio();
      drafts.syncTtsPanelVisibility();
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
      drafts.updateApiKeyToggleLabel();
    },
    listenerOpt,
  );
  dom.ttsTestBtn?.addEventListener(
    "click",
    () => void actions.testTts(),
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
            const preservedModel = modelView.resolveFormModelValue();
            modelView.populateModelForProvider(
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
            if (!wasDirty.ai) modelView.applyConfigToForm();
            else modelView.updateStatusViews();
          }
          if (targetLangChanged) {
            void applyLocaleAsync(state.config.targetLang);
          }
          if (prefsChanged) {
            if (!wasDirty.preferences) drafts.populatePreferences();
            else if (siteRulesChanged || !prefsCoreChanged) renderSiteRules();
          }
          if (ttsChanged && !wasDirty.tts) drafts.populateTts();
          if (shortcutsChanged && !wasDirty.shortcuts)
            drafts.populateShortcuts();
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

  return { onBeforeUnload, offPermissionsChanged, offStorage };
}
