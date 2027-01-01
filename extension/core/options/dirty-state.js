import { resolveSelectableTargetLang } from "../i18n-options.js";
import {
  normalizeAiConfig,
  normalizeConfig,
  normalizeShortcut,
  normalizeTtsConfig,
} from "../protocol.js";
import { PROVIDER_CATALOG } from "../provider-catalog.js";
import { isSameAiConfig, setHidden } from "./dom-helpers.js";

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

export function createDirtyStateController({ dom, state, callbacks }) {
  function computeAiDirty() {
    const saved = normalizeAiConfig(state.config);
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    const isUnconfigured =
      !saved.provider && !saved.model && !saved.apiKey && !saved.baseUrl;
    const baseline = isUnconfigured
      ? { ...saved, provider: defaultProvider }
      : saved;
    const draft = callbacks.readAiDraft();
    return !isSameAiConfig(baseline, draft);
  }

  function computePreferencesDirty() {
    const saved = normalizeConfig(state.config);
    const savedLang = resolveSelectableTargetLang(saved.targetLang);
    const draftLang = resolveSelectableTargetLang(
      callbacks.readSelectedTargetLang(),
    );
    return (
      draftLang !== savedLang ||
      callbacks.readSelectedSelectionMode() !== saved.selectionMode ||
      callbacks.readDictionaryEnabled() !== (saved.dictionaryEnabled !== false)
    );
  }

  function computeTtsDirty() {
    const saved = normalizeTtsConfig(state.config);
    const draft = callbacks.readTtsDraft();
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
    const draft = callbacks.readShortcutsDraft();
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
    const dict = callbacks.t();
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

  return {
    computeDirtySections,
    renderDirtyIndicators,
    updateDirtyState,
    hasUnsavedChanges,
  };
}
