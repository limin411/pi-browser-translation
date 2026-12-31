import {
  createDomStub,
  type DomStubOptions,
  type StubDocument,
  type StubElement,
} from "./dom-stub.ts";

function make(
  doc: StubDocument,
  id: string,
  tagName: string,
  parent: StubElement,
  init?: (el: StubElement) => void,
): StubElement {
  const el = doc.createElement(tagName);
  el.setAttribute("id", id);
  if (init) init(el);
  parent.appendChild(el);
  return el;
}

/**
 * Builds a complete `options.html` DOM skeleton for offline `initOptionsApp()`
 * tests, keeping test-only DOM scaffolding out of production `dom-helpers.js`.
 */
export function createOptionsDomStub(
  options: DomStubOptions = {},
): StubDocument {
  const doc = createDomStub(options);
  const shell = make(doc, "app", "div", doc.body);

  const nav = make(doc, "segmented-nav", "nav", shell);
  const navSections = [
    ["ai", "tab-ai", "navAi"],
    ["preferences", "tab-preferences", "navPreferences"],
    ["tts", "tab-tts", "navTts"],
    ["shortcuts", "tab-shortcuts", "navShortcuts"],
    ["usage", "tab-usage", "navUsage"],
    ["guide", "tab-guide", "navGuide"],
  ] as const;
  for (const [sectionKey, id, i18nKey] of navSections) {
    make(doc, id, "button", nav, (el) => {
      el.setAttribute("type", "button");
      el.setAttribute("role", "tab");
      el.setAttribute("data-nav-target", sectionKey);
      const label = doc.createElement("span");
      label.setAttribute("data-i18n", i18nKey);
      el.appendChild(label);
      if (
        sectionKey === "ai" ||
        sectionKey === "preferences" ||
        sectionKey === "tts" ||
        sectionKey === "shortcuts"
      ) {
        const dot = doc.createElement("span");
        dot.setAttribute("id", `tab-${sectionKey}-dirty-dot`);
        dot.setAttribute("class", "tab-dirty-dot");
        dot.setAttribute("aria-hidden", "true");
        dot.setAttribute("hidden", "");
        el.appendChild(dot);
      }
    });
  }

  const aiSection = make(doc, "ai-section", "section", shell);
  const prefsSection = make(doc, "preferences-section", "section", shell);
  const ttsSection = make(doc, "tts-section", "section", shell);
  const shortcutsSection = make(doc, "shortcuts-section", "section", shell);
  make(doc, "usage-section", "section", shell);
  make(doc, "guide-section", "section", shell);

  make(doc, "ext-version-badge", "span", shell);
  const aiStatusPill = make(doc, "ai-status-pill", "button", shell, (el) => {
    el.setAttribute("type", "button");
  });
  make(doc, "ai-status-text", "span", aiStatusPill);
  const hostPermissionsBanner = make(
    doc,
    "host-permissions-banner",
    "div",
    shell,
    (el) => {
      el.setAttribute("role", "alert");
      el.setAttribute("hidden", "");
    },
  );
  make(doc, "host-permissions-title", "strong", hostPermissionsBanner, (el) => {
    el.setAttribute("data-i18n", "hostPermissionsTitle");
  });
  make(doc, "host-permissions-desc", "p", hostPermissionsBanner);
  make(
    doc,
    "host-permissions-feedback",
    "span",
    hostPermissionsBanner,
    (el) => {
      el.setAttribute("hidden", "");
    },
  );
  make(
    doc,
    "host-permissions-grant-btn",
    "button",
    hostPermissionsBanner,
    (el) => {
      el.setAttribute("type", "button");
      el.setAttribute("data-i18n", "hostPermissionsGrantBtn");
    },
  );
  make(doc, "config-dirty-badge", "span", aiSection, (el) => {
    el.setAttribute("data-i18n", "dirtyBadge");
    el.setAttribute("hidden", "");
  });
  make(doc, "prefs-dirty-badge", "span", prefsSection, (el) => {
    el.setAttribute("data-i18n", "dirtyBadge");
    el.setAttribute("hidden", "");
  });
  make(doc, "tts-dirty-badge", "span", ttsSection, (el) => {
    el.setAttribute("data-i18n", "dirtyBadge");
    el.setAttribute("hidden", "");
  });
  make(doc, "shortcuts-dirty-badge", "span", shortcutsSection, (el) => {
    el.setAttribute("data-i18n", "dirtyBadge");
    el.setAttribute("hidden", "");
  });

  make(doc, "provider-field-label", "label", aiSection);
  make(doc, "provider-picker", "div", aiSection);
  make(doc, "model-field-label", "label", aiSection);
  make(doc, "model-picker", "div", aiSection);
  make(doc, "custom-model-input", "input", aiSection, (el) => {
    el.setAttribute("type", "text");
    el.setAttribute("hidden", "");
  });
  make(doc, "apikey-req-mark", "span", aiSection);
  make(doc, "apikey-optional-tag", "span", aiSection, (el) => {
    el.setAttribute("hidden", "");
  });
  make(doc, "apikey-input", "input", aiSection, (el) => {
    el.setAttribute("type", "password");
  });
  make(doc, "toggle-apikey-btn", "button", aiSection, (el) => {
    el.setAttribute("type", "button");
    el.setAttribute("aria-label", "Show API Key");
    el.setAttribute("aria-pressed", "false");
  });
  make(doc, "apikey-hint", "div", aiSection);

  make(doc, "baseurl-toggle-btn", "button", aiSection, (el) => {
    el.setAttribute("type", "button");
  });
  make(doc, "baseurl-toggle-meta", "span", aiSection);
  const baseUrlPanel = make(doc, "baseurl-panel", "div", aiSection);
  make(doc, "baseurl-required-label", "span", baseUrlPanel);
  make(doc, "baseurl-input", "input", baseUrlPanel, (el) => {
    el.setAttribute("type", "url");
  });
  make(doc, "baseurl-hint", "div", baseUrlPanel);

  make(doc, "thinking-info", "div", aiSection);
  const customThinkingField = make(
    doc,
    "custom-thinking-field",
    "div",
    aiSection,
    (el) => {
      el.setAttribute("hidden", "");
    },
  );
  make(doc, "custom-thinking-field-label", "label", customThinkingField);
  make(doc, "custom-thinking-picker", "div", customThinkingField);

  make(doc, "config-error", "div", aiSection);
  make(doc, "test-connection-btn", "button", aiSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "Test Connection";
  });
  make(doc, "test-result", "div", aiSection);
  make(doc, "reset-config-btn", "button", aiSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "Discard Changes";
  });
  make(doc, "save-config-btn", "button", aiSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "Save Settings";
  });

  make(doc, "target-lang-field-label", "label", prefsSection);
  make(doc, "target-lang-picker", "div", prefsSection);
  make(doc, "target-lang-error", "div", prefsSection);
  make(doc, "selection-mode-fast", "input", prefsSection, (el) => {
    el.setAttribute("type", "radio");
    el.setAttribute("name", "selectionMode");
    el.setAttribute("value", "fast");
    (el as any).checked = true;
  });
  make(doc, "selection-mode-study", "input", prefsSection, (el) => {
    el.setAttribute("type", "radio");
    el.setAttribute("name", "selectionMode");
    el.setAttribute("value", "study");
    (el as any).checked = false;
  });
  make(doc, "dictionary-enabled-input", "input", prefsSection, (el) => {
    el.setAttribute("type", "checkbox");
    (el as any).checked = true;
  });
  for (const kind of ["allow", "block"]) {
    make(doc, `site-${kind}-input`, "input", prefsSection, (el) => {
      el.setAttribute("type", "text");
    });
    make(doc, `site-${kind}-add-btn`, "button", prefsSection, (el) => {
      el.setAttribute("type", "button");
    });
    make(doc, `site-${kind}-list`, "div", prefsSection);
    make(doc, `site-${kind}-empty`, "p", prefsSection);
  }
  make(doc, "site-rules-autosave-hint", "p", prefsSection, (el) => {
    el.setAttribute("data-i18n", "siteRulesAutoSaveHint");
  });
  make(doc, "site-rules-status", "div", prefsSection, (el) => {
    el.setAttribute("role", "status");
  });
  make(doc, "reset-prefs-btn", "button", prefsSection, (el) => {
    el.setAttribute("type", "button");
    el.setAttribute("disabled", "");
    (el as any).disabled = true;
  });
  make(doc, "save-prefs-btn", "button", prefsSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "Save Preferences";
  });
  make(doc, "prefs-status", "div", prefsSection);

  make(doc, "tts-enabled-input", "input", ttsSection, (el) => {
    el.setAttribute("type", "checkbox");
    (el as any).checked = false;
  });
  const ttsPanel = make(doc, "tts-panel", "div", ttsSection);
  make(doc, "tts-fill-from-ai-btn", "button", ttsPanel, (el) => {
    el.setAttribute("type", "button");
  });
  make(doc, "tts-baseurl-input", "input", ttsPanel, (el) => {
    el.setAttribute("type", "url");
  });
  make(doc, "tts-apikey-input", "input", ttsPanel, (el) => {
    el.setAttribute("type", "password");
  });
  make(doc, "toggle-tts-apikey-btn", "button", ttsPanel, (el) => {
    el.setAttribute("type", "button");
    el.setAttribute("aria-pressed", "false");
  });
  make(doc, "tts-model-input", "input", ttsPanel, (el) => {
    el.setAttribute("type", "text");
  });
  make(doc, "tts-voice-input", "input", ttsPanel, (el) => {
    el.setAttribute("type", "text");
  });
  for (const [suffix, value, checked] of [
    ["075", "0.75", false],
    ["100", "1", true],
    ["125", "1.25", false],
    ["150", "1.5", false],
  ] as const) {
    make(doc, `tts-speed-${suffix}`, "input", ttsPanel, (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "ttsSpeed");
      el.setAttribute("value", value);
      (el as any).checked = checked;
    });
  }
  make(doc, "tts-error", "div", ttsPanel);
  make(doc, "tts-test-btn", "button", ttsPanel, (el) => {
    el.setAttribute("type", "button");
  });
  make(doc, "tts-test-result", "div", ttsPanel);
  make(doc, "tts-status", "div", ttsSection);
  make(doc, "reset-tts-btn", "button", ttsSection, (el) => {
    el.setAttribute("type", "button");
    el.setAttribute("disabled", "");
    (el as any).disabled = true;
  });
  make(doc, "save-tts-btn", "button", ttsSection, (el) => {
    el.setAttribute("type", "button");
  });

  for (const prefix of ["page", "translate", "speak"]) {
    make(doc, `shortcut-${prefix}-input`, "input", shortcutsSection, (el) => {
      el.setAttribute("type", "text");
      el.setAttribute("readonly", "");
    });
    make(
      doc,
      `shortcut-${prefix}-clear-btn`,
      "button",
      shortcutsSection,
      (el) => {
        el.setAttribute("type", "button");
      },
    );
  }
  make(doc, "shortcuts-error", "div", shortcutsSection);
  make(doc, "shortcuts-status", "div", shortcutsSection);
  make(doc, "reset-shortcuts-btn", "button", shortcutsSection, (el) => {
    el.setAttribute("type", "button");
  });
  make(doc, "save-shortcuts-btn", "button", shortcutsSection, (el) => {
    el.setAttribute("type", "button");
  });

  return doc;
}
