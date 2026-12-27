import { assertBrowserAdapter } from "./adapter.js";
import {
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  isCustomProvider,
  MESSAGE_TYPES,
  normalizeAiConfig,
  normalizeConfig,
  validateAiConfig,
  validateTargetLang,
} from "./protocol.js";
import {
  formatContextWindow,
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "./provider-catalog.js";

const CUSTOM_MODEL_OPTION = "__custom__";

const SECTIONS = Object.freeze({
  ai: {
    title: "模型配置",
    subtitle: "直连 @earendil-works/pi-ai 多协议服务商 · 显式选模、零隐式回退",
  },
  preferences: {
    title: "翻译偏好",
    subtitle: "全局显示模式与目标语言 · 0ms 无损切换",
  },
  guide: {
    title: "使用与隐私",
    subtitle: "右键菜单触发方式、内置保护机制与本地安全边界",
  },
});

const SECTION_KEYS = Object.keys(SECTIONS);

function findById(doc, id) {
  if (!doc) return null;
  if (typeof doc.getElementById === "function") {
    const found = doc.getElementById(id);
    if (found) return found;
  }
  return doc.querySelector?.(`#${id}`) ?? null;
}

function ensureElement(doc, id, tagName, parent, init) {
  let element = findById(doc, id);
  if (element) return element;
  element = doc.createElement(tagName);
  element.setAttribute("id", id);
  if (init) init(element);
  if (parent) parent.appendChild(element);
  return element;
}

function clearChildren(node) {
  while (node && node.children && node.children.length > 0) {
    node.removeChild(node.children[node.children.length - 1]);
  }
}

function setTone(element, tone) {
  if (!element) return;
  if (element.dataset) element.dataset.tone = tone;
  if (tone) element.setAttribute("data-tone", tone);
  else element.removeAttribute?.("data-tone");
}

function formatModelOptionLabel(model) {
  const meta = [];
  const ctx = formatContextWindow(model.contextWindow);
  if (ctx) meta.push(ctx);
  if (model.reasoning) {
    meta.push(`最低思考:${model.lowestThinkingLevel}`);
  } else {
    meta.push("非推理");
  }
  return `${model.id} (${meta.join(" · ")})`;
}

function readSectionFromHash(doc) {
  try {
    const raw = String(doc?.defaultView?.location?.hash ?? "").replace(/^#/, "");
    return SECTION_KEYS.includes(raw) ? raw : "ai";
  } catch {
    return "ai";
  }
}

function writeSectionHash(doc, sectionId) {
  try {
    const view = doc?.defaultView;
    const loc = view?.location;
    if (!loc) return;
    const targetHash = `#${sectionId}`;
    if (loc.hash === targetHash) return;
    if (typeof view.history?.replaceState === "function") {
      view.history.replaceState(null, "", targetHash);
    } else {
      loc.hash = targetHash;
    }
  } catch {
    // Ignore history API restrictions in stub/sandboxed environments.
  }
}

function isSameAiConfig(a, b) {
  return (
    a.provider === b.provider &&
    a.model === b.model &&
    a.apiKey === b.apiKey &&
    a.baseUrl === b.baseUrl
  );
}

export function initOptionsApp(adapter, rootDocument) {
  assertBrowserAdapter(adapter);
  const doc = rootDocument;
  const body = doc.body || doc.documentElement;
  const shell = findById(doc, "app") || body;

  const aiSection = ensureElement(doc, "ai-section", "section", shell);
  const prefsSection = ensureElement(
    doc,
    "preferences-section",
    "section",
    shell,
  );
  const guideSection = ensureElement(doc, "guide-section", "section", shell);
  const sectionElements = {
    ai: aiSection,
    preferences: prefsSection,
    guide: guideSection,
  };

  const versionBadge = ensureElement(doc, "ext-version-badge", "span", shell);
  const aboutVersionValue = findById(doc, "about-version-value");
  const pageTitle = findById(doc, "page-title");
  const pageSubtitle = findById(doc, "page-subtitle");
  const aiStatusPill = ensureElement(doc, "ai-status-pill", "span", shell);
  const sidebarStatusCard = findById(doc, "sidebar-status-card");
  const sidebarStatusLabel = findById(doc, "sidebar-status-label");
  const sidebarStatusDetail = findById(doc, "sidebar-status-detail");

  const summaryProvider = findById(doc, "summary-provider");
  const summaryModel = findById(doc, "summary-model");
  const summaryThinking = findById(doc, "summary-thinking");
  const dirtyBadge = findById(doc, "config-dirty-badge");

  const providerSelect = ensureElement(
    doc,
    "provider-select",
    "select",
    aiSection,
  );
  const modelSelect = ensureElement(doc, "model-select", "select", aiSection);
  const customModelInput = ensureElement(
    doc,
    "custom-model-input",
    "input",
    aiSection,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const apiKeyInput = ensureElement(doc, "apikey-input", "input", aiSection, (el) => {
    el.setAttribute("type", "password");
  });
  const toggleApiKeyBtn = ensureElement(
    doc,
    "toggle-apikey-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "显示";
    },
  );
  const apiKeyHint = ensureElement(doc, "apikey-hint", "div", aiSection);
  const baseUrlInput = ensureElement(
    doc,
    "baseurl-input",
    "input",
    aiSection,
    (el) => {
      el.setAttribute("type", "url");
    },
  );
  const thinkingInfo = ensureElement(doc, "thinking-info", "div", aiSection);
  const configError = ensureElement(doc, "config-error", "div", aiSection);
  const testConnectionBtn = ensureElement(
    doc,
    "test-connection-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "测试连接";
    },
  );
  const testResult = ensureElement(doc, "test-result", "div", aiSection);
  const resetConfigBtn = ensureElement(
    doc,
    "reset-config-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "恢复已保存";
    },
  );
  const saveConfigBtn = ensureElement(
    doc,
    "save-config-btn",
    "button",
    aiSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存设置";
    },
  );

  const modeBilingual = ensureElement(
    doc,
    "display-mode-bilingual",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "displayMode");
      el.setAttribute("value", DISPLAY_MODES.BILINGUAL);
    },
  );
  const modeReplace = ensureElement(
    doc,
    "display-mode-replace",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "displayMode");
      el.setAttribute("value", DISPLAY_MODES.REPLACE);
    },
  );
  const targetLangInput = ensureElement(
    doc,
    "target-lang-input",
    "input",
    prefsSection,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const targetLangError = ensureElement(
    doc,
    "target-lang-error",
    "div",
    prefsSection,
  );
  const savePrefsBtn = ensureElement(
    doc,
    "save-prefs-btn",
    "button",
    prefsSection,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存翻译偏好";
    },
  );
  const prefsStatus = ensureElement(doc, "prefs-status", "div", prefsSection);

  const navButtons = Array.from(doc.querySelectorAll?.("[data-nav-target]") ?? []);
  const presetButtons = Array.from(
    doc.querySelectorAll?.("[data-lang-preset]") ?? [],
  );

  const extensionVersion = String(adapter.meta?.extensionVersion ?? "0.0.0");
  versionBadge.textContent = `v${extensionVersion}`;
  if (aboutVersionValue) aboutVersionValue.textContent = `v${extensionVersion}`;

  let config = normalizeConfig(DEFAULT_CONFIG);
  let activeSection = readSectionFromHash(doc);
  let apiKeyVisible = false;
  let dirty = false;
  let destroyed = false;

  function applySectionVisibility(sectionId, updateHash = false) {
    const resolved = SECTION_KEYS.includes(sectionId) ? sectionId : "ai";
    activeSection = resolved;

    for (const key of SECTION_KEYS) {
      const section = sectionElements[key];
      if (!section) continue;
      if (key === resolved) {
        section.removeAttribute?.("hidden");
        section.hidden = false;
      } else {
        section.setAttribute?.("hidden", "");
        section.hidden = true;
      }
    }

    for (const button of navButtons) {
      const target = button.getAttribute?.("data-nav-target");
      const isCurrent = target === resolved;
      button.classList?.toggle?.("is-active", isCurrent);
      if (isCurrent) {
        button.setAttribute?.("aria-current", "page");
      } else {
        button.removeAttribute?.("aria-current");
      }
    }

    const meta = SECTIONS[resolved];
    if (pageTitle) pageTitle.textContent = meta.title;
    if (pageSubtitle) pageSubtitle.textContent = meta.subtitle;

    if (updateHash) {
      writeSectionHash(doc, resolved);
    }
    return resolved;
  }

  function populateProviderSelect() {
    clearChildren(providerSelect);
    const groups = [
      { key: "builtin-cn", label: "国内常用服务商（Pi AI 内置）" },
      { key: "builtin-global", label: "国际常用服务商（Pi AI 内置）" },
      { key: "custom", label: "自定义兼容协议端点" },
    ];
    for (const group of groups) {
      const entries = PROVIDER_CATALOG.filter((item) => item.group === group.key);
      if (entries.length === 0) continue;
      const optgroup = doc.createElement("optgroup");
      optgroup.setAttribute("label", group.label);
      for (const entry of entries) {
        const option = doc.createElement("option");
        option.setAttribute("value", entry.id);
        option.value = entry.id;
        option.textContent = entry.name;
        optgroup.appendChild(option);
      }
      providerSelect.appendChild(optgroup);
    }
  }

  function resolveFormModelValue() {
    const selected = String(modelSelect.value || "").trim();
    if (
      selected === CUSTOM_MODEL_OPTION ||
      isCustomProvider(String(providerSelect.value || "").trim())
    ) {
      return String(customModelInput.value || "").trim();
    }
    return selected;
  }

  function readAiDraft() {
    return normalizeAiConfig({
      provider: providerSelect.value,
      model: resolveFormModelValue(),
      apiKey: apiKeyInput.value,
      baseUrl: baseUrlInput.value,
    });
  }

  function updateDirtyState() {
    const saved = normalizeAiConfig(config);
    const draft = readAiDraft();
    dirty = !isSameAiConfig(saved, draft);
    if (dirtyBadge) {
      if (dirty) {
        dirtyBadge.removeAttribute?.("hidden");
        dirtyBadge.hidden = false;
      } else {
        dirtyBadge.setAttribute?.("hidden", "");
        dirtyBadge.hidden = true;
      }
    }
  }

  function updateThinkingInfo() {
    const providerId = String(providerSelect.value || "").trim();
    const modelId = resolveFormModelValue();
    if (!modelId) {
      thinkingInfo.textContent =
        "思考强度自动锁定最低支持档位：显式选择具体模型后自动判定 off 或 low。";
      return;
    }
    const catalogModel = getCatalogModel(providerId, modelId);
    if (!catalogModel) {
      thinkingInfo.textContent =
        `自定义模型 ${modelId}：默认关闭额外思考强度，不启用重型推理。`;
      return;
    }
    if (!catalogModel.reasoning || catalogModel.lowestThinkingLevel === "off") {
      thinkingInfo.textContent =
        `已锁定最低思考档位：off（${catalogModel.id} 关闭思考，最低延迟与成本）。`;
    } else {
      thinkingInfo.textContent =
        `已锁定最低思考档位：${catalogModel.lowestThinkingLevel}（${catalogModel.id} 强制推理，已由 @earendil-works/pi-ai 自动钳位至最低档）。`;
    }
  }

  function updateProviderHints(providerId) {
    const entry = getProviderCatalogEntry(providerId);
    const custom = isCustomProvider(providerId);
    if (entry && entry.defaultBaseUrl) {
      baseUrlInput.setAttribute(
        "placeholder",
        `可选覆盖，默认：${entry.defaultBaseUrl}`,
      );
    } else {
      baseUrlInput.setAttribute(
        "placeholder",
        "必填，如 https://api.example.com/v1 或 http://127.0.0.1:11434/v1",
      );
    }
    if (custom) {
      apiKeyHint.textContent =
        "自定义端点支持留空（例如本机 Ollama / LM Studio）；如服务端需要鉴权请填写 API Key。";
    } else {
      apiKeyHint.textContent =
        "必填。API Key 仅保存在本机浏览器扩展存储中，由 Service Worker 直连官方端点。";
    }
  }

  function populateModelSelect(providerId, preferredModel = "") {
    const entry = getProviderCatalogEntry(providerId);
    const models = entry?.models ?? [];
    const customProvider = isCustomProvider(providerId);
    clearChildren(modelSelect);

    const placeholder = doc.createElement("option");
    placeholder.setAttribute("value", "");
    placeholder.value = "";
    placeholder.textContent = customProvider
      ? "自定义协议请在下方填写模型 ID"
      : "请选择具体模型（无隐式默认）…";
    modelSelect.appendChild(placeholder);

    const knownIds = new Set();
    for (const model of models) {
      knownIds.add(model.id);
      const option = doc.createElement("option");
      option.setAttribute("value", model.id);
      option.value = model.id;
      option.textContent = formatModelOptionLabel(model);
      modelSelect.appendChild(option);
    }

    const customOpt = doc.createElement("option");
    customOpt.setAttribute("value", CUSTOM_MODEL_OPTION);
    customOpt.value = CUSTOM_MODEL_OPTION;
    customOpt.textContent = "手动输入自定义模型 ID…";
    modelSelect.appendChild(customOpt);

    const trimmedPreferred = String(preferredModel || "").trim();
    if (customProvider) {
      modelSelect.value = CUSTOM_MODEL_OPTION;
      customModelInput.value = trimmedPreferred;
      customModelInput.removeAttribute?.("hidden");
    } else if (trimmedPreferred && knownIds.has(trimmedPreferred)) {
      modelSelect.value = trimmedPreferred;
      customModelInput.value = "";
      customModelInput.setAttribute?.("hidden", "");
    } else if (trimmedPreferred) {
      modelSelect.value = CUSTOM_MODEL_OPTION;
      customModelInput.value = trimmedPreferred;
      customModelInput.removeAttribute?.("hidden");
    } else {
      modelSelect.value = "";
      customModelInput.value = "";
      customModelInput.setAttribute?.("hidden", "");
    }

    updateProviderHints(providerId);
    updateThinkingInfo();
  }

  function updateStatusViews() {
    const validation = validateAiConfig(config);
    if (validation.ok) {
      const saved = validation.aiConfig;
      const entry = getProviderCatalogEntry(saved.provider);
      const catalogModel = getCatalogModel(saved.provider, saved.model);
      const thinkingLevel = catalogModel?.lowestThinkingLevel ?? "off";
      const thinkingLabel =
        thinkingLevel === "off" ? "关闭 · off" : `最低 · ${thinkingLevel}`;

      setTone(aiStatusPill, "ok");
      aiStatusPill.textContent = `已就绪 · ${saved.provider}/${saved.model}`;

      if (sidebarStatusCard) setTone(sidebarStatusCard, "ok");
      if (sidebarStatusLabel) sidebarStatusLabel.textContent = "模型已配置";
      if (sidebarStatusDetail) {
        sidebarStatusDetail.textContent = `${entry?.name || saved.provider} · ${saved.model}`;
      }

      if (summaryProvider) {
        summaryProvider.textContent = entry?.name || saved.provider;
      }
      if (summaryModel) summaryModel.textContent = saved.model;
      if (summaryThinking) summaryThinking.textContent = thinkingLabel;
    } else {
      setTone(aiStatusPill, "warn");
      aiStatusPill.textContent = "未配置 AI 模型";

      if (sidebarStatusCard) setTone(sidebarStatusCard, "warn");
      if (sidebarStatusLabel) sidebarStatusLabel.textContent = "等待配置";
      if (sidebarStatusDetail) {
        sidebarStatusDetail.textContent = "请先填写服务商与模型";
      }

      if (summaryProvider) summaryProvider.textContent = "未配置";
      if (summaryModel) summaryModel.textContent = "未选择";
      if (summaryThinking) summaryThinking.textContent = "—";
    }
  }

  function applyConfigToForm() {
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    const providerId = config.provider || defaultProvider;
    providerSelect.value = providerId;
    populateModelSelect(providerId, config.model);
    apiKeyInput.value = config.apiKey;
    baseUrlInput.value = config.baseUrl;
    configError.textContent = "";
    updateDirtyState();
    updateStatusViews();
  }

  function updatePresetChipStates() {
    const current = String(targetLangInput.value ?? "").trim();
    for (const button of presetButtons) {
      const value = String(button.getAttribute?.("data-lang-preset") ?? "").trim();
      const matched = value.length > 0 && value === current;
      button.classList?.toggle?.("is-active", matched);
    }
  }

  function populatePreferences() {
    modeBilingual.checked = config.displayMode !== DISPLAY_MODES.REPLACE;
    modeReplace.checked = config.displayMode === DISPLAY_MODES.REPLACE;
    targetLangInput.value = config.targetLang;
    targetLangError.textContent = "";
    updatePresetChipStates();
  }

  function resetAiFormToSaved() {
    applyConfigToForm();
    testResult.textContent = "";
    setTone(testResult, "");
    return { ok: true, aiConfig: normalizeAiConfig(config) };
  }

  async function saveConfig() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    configError.textContent = "";

    const draft = readAiDraft();
    const validation = validateAiConfig(draft);
    if (!validation.ok) {
      configError.textContent = validation.error;
      setTone(testResult, "error");
      testResult.textContent = `未保存：${validation.error}`;
      return validation;
    }

    const saved = validation.aiConfig;
    config = normalizeConfig({ ...config, ...saved });
    await adapter.storage.set({
      provider: saved.provider,
      model: saved.model,
      apiKey: saved.apiKey,
      baseUrl: saved.baseUrl,
    });

    updateDirtyState();
    updateStatusViews();
    setTone(testResult, "ok");
    testResult.textContent = `已保存：${saved.provider}/${saved.model}`;
    return { ok: true, aiConfig: saved, config };
  }

  async function testConnection() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    configError.textContent = "";

    const draft = readAiDraft();
    const validation = validateAiConfig(draft);
    if (!validation.ok) {
      configError.textContent = validation.error;
      setTone(testResult, "error");
      testResult.textContent = `测试未发起：${validation.error}`;
      return validation;
    }

    setTone(testResult, "loading");
    testResult.textContent = "正在通过 @earendil-works/pi-ai 测试上游连接…";

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TEST_CONNECTION,
        aiConfig: validation.aiConfig,
        targetLang: String(targetLangInput.value || config.targetLang).trim(),
      });
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: err instanceof Error ? err.message : "连接测试失败",
      };
    }

    if (!response || !response.ok) {
      const code = response?.code || "UPSTREAM_ERROR";
      const msg = response?.error || "连接测试失败";
      setTone(testResult, "error");
      testResult.textContent = `测试失败 (${code})：${msg}`;
      return response || { ok: false, code, error: msg };
    }

    setTone(testResult, "ok");
    testResult.textContent =
      `连接成功（${response.latencyMs}ms · 思考档位: ${response.thinkingLevel}）示例译文：「${response.sample}」`;
    return response;
  }

  async function savePreferences() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    targetLangError.textContent = "";
    prefsStatus.textContent = "";
    setTone(prefsStatus, "");

    const langCheck = validateTargetLang(String(targetLangInput.value ?? ""));
    if (!langCheck.ok) {
      targetLangError.textContent = langCheck.error;
      setTone(prefsStatus, "error");
      prefsStatus.textContent = `保存失败：${langCheck.error}`;
      return langCheck;
    }

    const displayMode = modeReplace.checked
      ? DISPLAY_MODES.REPLACE
      : DISPLAY_MODES.BILINGUAL;

    config = normalizeConfig({
      ...config,
      displayMode,
      targetLang: langCheck.targetLang,
    });
    await adapter.storage.set({
      displayMode,
      targetLang: langCheck.targetLang,
    });
    updatePresetChipStates();
    setTone(prefsStatus, "ok");
    prefsStatus.textContent = "翻译偏好已保存";
    return { ok: true, config };
  }

  populateProviderSelect();
  applyConfigToForm();
  applySectionVisibility(activeSection, false);

  for (const button of navButtons) {
    button.addEventListener?.("click", () => {
      const target = button.getAttribute?.("data-nav-target");
      if (target) applySectionVisibility(target, true);
    });
  }

  const onHashChange = () => {
    if (destroyed) return;
    applySectionVisibility(readSectionFromHash(doc), false);
  };
  doc.defaultView?.addEventListener?.("hashchange", onHashChange);

  providerSelect.addEventListener("change", () => {
    configError.textContent = "";
    populateModelSelect(String(providerSelect.value || ""), "");
    updateDirtyState();
  });
  modelSelect.addEventListener("change", () => {
    configError.textContent = "";
    if (String(modelSelect.value || "") === CUSTOM_MODEL_OPTION) {
      customModelInput.removeAttribute?.("hidden");
    } else if (!isCustomProvider(String(providerSelect.value || ""))) {
      customModelInput.setAttribute?.("hidden", "");
    }
    updateThinkingInfo();
    updateDirtyState();
  });
  customModelInput.addEventListener?.("input", () => {
    configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
  });
  apiKeyInput.addEventListener?.("input", () => {
    configError.textContent = "";
    updateDirtyState();
  });
  baseUrlInput.addEventListener?.("input", () => {
    configError.textContent = "";
    updateDirtyState();
  });
  toggleApiKeyBtn.addEventListener("click", () => {
    apiKeyVisible = !apiKeyVisible;
    apiKeyInput.setAttribute("type", apiKeyVisible ? "text" : "password");
    toggleApiKeyBtn.textContent = apiKeyVisible ? "隐藏" : "显示";
  });
  testConnectionBtn.addEventListener("click", () => {
    void testConnection();
  });
  resetConfigBtn.addEventListener("click", () => {
    resetAiFormToSaved();
  });
  saveConfigBtn.addEventListener("click", () => {
    void saveConfig();
  });
  savePrefsBtn.addEventListener("click", () => {
    void savePreferences();
  });
  targetLangInput.addEventListener?.("input", () => {
    targetLangError.textContent = "";
    updatePresetChipStates();
  });

  for (const button of presetButtons) {
    button.addEventListener?.("click", () => {
      const value =
        button.getAttribute?.("data-lang-preset") ??
        button.value ??
        button.textContent ??
        "";
      targetLangInput.value = String(value);
      targetLangError.textContent = "";
      updatePresetChipStates();
    });
  }

  const offStorage =
    typeof adapter.storage.onChanged === "function"
      ? adapter.storage.onChanged((changes) => {
          if (destroyed || !changes || typeof changes !== "object") return;
          const next = { ...config };
          let aiChanged = false;
          let prefsChanged = false;
          for (const key of ["provider", "model", "apiKey", "baseUrl"]) {
            if (Object.prototype.hasOwnProperty.call(changes, key)) {
              next[key] = changes[key]?.newValue;
              aiChanged = true;
            }
          }
          if (Object.prototype.hasOwnProperty.call(changes, "displayMode")) {
            next.displayMode = changes.displayMode?.newValue;
            prefsChanged = true;
          }
          if (Object.prototype.hasOwnProperty.call(changes, "targetLang")) {
            next.targetLang = changes.targetLang?.newValue;
            prefsChanged = true;
          }
          config = normalizeConfig(next);
          if (aiChanged) {
            if (!dirty) {
              applyConfigToForm();
            } else {
              updateStatusViews();
              updateDirtyState();
            }
          }
          if (prefsChanged) populatePreferences();
        })
      : null;

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONFIG);
      config = normalizeConfig(raw);
    } catch {
      config = normalizeConfig(DEFAULT_CONFIG);
    }
    applyConfigToForm();
    populatePreferences();
    applySectionVisibility(readSectionFromHash(doc), false);
  })();

  function destroy() {
    destroyed = true;
    try {
      offStorage?.();
    } catch {
      // Ignore teardown failures.
    }
    try {
      doc.defaultView?.removeEventListener?.("hashchange", onHashChange);
    } catch {
      // Ignore teardown failures.
    }
  }

  return {
    ready,
    saveConfig,
    testConnection,
    resetAiFormToSaved,
    savePreferences,
    switchSection: (sectionId) => applySectionVisibility(sectionId, true),
    getActiveSection: () => activeSection,
    destroy,
  };
}
