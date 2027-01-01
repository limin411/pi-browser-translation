import { resolveSelectableTargetLang } from "../i18n-options.js";
import {
  DEFAULT_CONFIG,
  normalizeTtsConfig,
  normalizeTtsSpeed,
  SELECTION_MODES,
} from "../protocol.js";
import { formatShortcutLabel, setHidden } from "./dom-helpers.js";

export function createFormDraftsController({
  doc,
  dom,
  state,
  targetLangPicker,
  callbacks,
}) {
  const { t, renderSiteRules, renderFeedbackStates, updateDirtyState } =
    callbacks;

  const isMacPlatform = () => {
    const nav = doc?.defaultView?.navigator;
    return /Mac|iPhone|iPad/i.test(nav?.platform || nav?.userAgent || "");
  };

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

  const readSelectedTargetLang = () =>
    state.selectedTargetLang ||
    targetLangPicker.getValue() ||
    DEFAULT_CONFIG.targetLang;

  const readSelectedSelectionMode = () =>
    dom.selectionModeStudy?.checked
      ? SELECTION_MODES.STUDY
      : SELECTION_MODES.FAST;

  const readDictionaryEnabled = () =>
    dom.dictionaryEnabledInput
      ? Boolean(dom.dictionaryEnabledInput.checked)
      : state.config.dictionaryEnabled !== false;

  function readSelectedTtsSpeed() {
    for (const input of dom.ttsSpeedInputs ?? []) {
      if (input?.checked) return normalizeTtsSpeed(input.value);
    }
    return normalizeTtsSpeed(state.config.ttsSpeed);
  }

  const readTtsDraft = () =>
    normalizeTtsConfig({
      ttsEnabled: Boolean(dom.ttsEnabledInput?.checked),
      ttsBaseUrl: dom.ttsBaseUrlInput?.value,
      ttsApiKey: dom.ttsApiKeyInput?.value,
      ttsModel: dom.ttsModelInput?.value,
      ttsVoice: dom.ttsVoiceInput?.value,
      ttsSpeed: readSelectedTtsSpeed(),
    });

  const syncTtsPanelVisibility = () => {
    setHidden(dom.ttsPanel, !dom.ttsEnabledInput?.checked);
  };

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

  const readShortcutsDraft = () => ({
    shortcutTogglePage: state.shortcutDraft.shortcutTogglePage,
    shortcutTranslateSelection: state.shortcutDraft.shortcutTranslateSelection,
    shortcutSpeakSelection: state.shortcutDraft.shortcutSpeakSelection,
  });

  return {
    isMacPlatform,
    updateApiKeyToggleLabel,
    maskApiKeys,
    readSelectedTargetLang,
    readSelectedSelectionMode,
    readDictionaryEnabled,
    readTtsDraft,
    syncTtsPanelVisibility,
    populatePreferences,
    populateTts,
    renderShortcutInputs,
    populateShortcuts,
    readShortcutsDraft,
  };
}
