import { assertBrowserAdapter } from "./adapter.js";
import { createCustomSelect } from "./custom-select.js";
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

const SECTION_KEYS = Object.freeze(["ai", "preferences", "guide"]);

const PROVIDER_GROUP_META = Object.freeze({
  "builtin-cn": {
    groupLabel: "国内常用服务商",
    shortTag: "国内",
    tagTone: "neutral",
  },
  "builtin-global": {
    groupLabel: "国际常用服务商",
    shortTag: "国际",
    tagTone: "neutral",
  },
  custom: {
    groupLabel: "自定义兼容协议",
    shortTag: "自定义",
    tagTone: "accent",
  },
});

const CUSTOM_PROVIDER_COPY = Object.freeze({
  "custom-openai": {
    label: "OpenAI 兼容接口",
    sublabel: "Ollama / LM Studio / OneAPI / 自建网关",
    protocolTag: "OpenAI",
    searchExtra: "ollama lm studio oneapi openai compatible gateway 自建 代理 自定义",
  },
  "custom-anthropic": {
    label: "Anthropic Messages 兼容接口",
    sublabel: "兼容 Anthropic Messages 协议的第三方或中转端点",
    protocolTag: "Anthropic",
    searchExtra: "claude anthropic messages compatible 代理 自定义",
  },
  "custom-google": {
    label: "Google Gemini 兼容接口",
    sublabel: "兼容 Gemini Generative Language 协议的自定义端点",
    protocolTag: "Gemini",
    searchExtra: "google gemini compatible 代理 自定义",
  },
});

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

function setTone(element, tone) {
  if (!element) return;
  if (element.dataset) element.dataset.tone = tone;
  if (tone) element.setAttribute("data-tone", tone);
  else element.removeAttribute?.("data-tone");
}

function setHidden(element, hidden) {
  if (!element) return;
  if (hidden) {
    element.setAttribute?.("hidden", "");
    element.hidden = true;
  } else {
    element.removeAttribute?.("hidden");
    element.hidden = false;
  }
}

function extractHost(url) {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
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

function buildProviderOptions() {
  const order = ["builtin-cn", "builtin-global", "custom"];
  const result = [];
  for (const groupKey of order) {
    const groupMeta = PROVIDER_GROUP_META[groupKey];
    const entries = PROVIDER_CATALOG.filter((item) => item.group === groupKey);
    for (const entry of entries) {
      const customCopy = CUSTOM_PROVIDER_COPY[entry.id];
      const label = customCopy ? customCopy.label : entry.name;
      const sublabel = customCopy ? customCopy.sublabel : "";
      const listTag = customCopy
        ? { text: customCopy.protocolTag, tone: "accent" }
        : { text: `${entry.models.length} 个模型`, tone: "neutral" };
      const triggerTag = {
        text: groupMeta.shortTag,
        tone: groupMeta.tagTone,
      };
      result.push({
        value: entry.id,
        label,
        sublabel,
        group: groupKey,
        groupLabel: groupMeta.groupLabel,
        tags: [listTag],
        triggerTags: [triggerTag],
        searchText: [
          entry.id,
          entry.name,
          label,
          sublabel,
          entry.defaultBaseUrl,
          customCopy?.searchExtra || "",
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
  }
  return result;
}

function buildModelOptions(entry) {
  const models = entry?.models ?? [];
  return models.map((model) => {
    const tags = [];
    const ctx = formatContextWindow(model.contextWindow);
    if (ctx) {
      tags.push({ text: ctx, tone: "neutral" });
    }
    if (!model.reasoning || model.lowestThinkingLevel === "off") {
      tags.push({ text: "无思考", tone: "neutral" });
    } else {
      tags.push({ text: `最低 ${model.lowestThinkingLevel}`, tone: "accent" });
    }
    const distinctName =
      model.name && model.name.trim() && model.name.trim() !== model.id
        ? model.name.trim()
        : "";
    return {
      value: model.id,
      label: model.id,
      sublabel: distinctName,
      tags,
      triggerTags: tags,
      searchText: `${model.id} ${distinctName}`,
    };
  });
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
  const aiStatusPill = ensureElement(doc, "ai-status-pill", "button", shell, (el) => {
    el.setAttribute("type", "button");
  });
  const aiStatusText = findById(doc, "ai-status-text") || aiStatusPill;
  const dirtyBadge = findById(doc, "config-dirty-badge");

  const providerPickerRoot = ensureElement(
    doc,
    "provider-picker",
    "div",
    aiSection,
  );
  const modelPickerRoot = ensureElement(
    doc,
    "model-picker",
    "div",
    aiSection,
  );
  const customModelInput = ensureElement(
    doc,
    "custom-model-input",
    "input",
    aiSection,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const apiKeyRequiredMark = findById(doc, "apikey-req-mark");
  const apiKeyOptionalTag = findById(doc, "apikey-optional-tag");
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
      el.setAttribute("aria-label", "显示 API Key");
      el.setAttribute("aria-pressed", "false");
    },
  );
  const apiKeyHint = ensureElement(doc, "apikey-hint", "div", aiSection);

  const baseUrlToggleBtn = findById(doc, "baseurl-toggle-btn");
  const baseUrlToggleMeta = findById(doc, "baseurl-toggle-meta");
  const baseUrlPanel = findById(doc, "baseurl-panel");
  const baseUrlRequiredLabel = findById(doc, "baseurl-required-label");
  const baseUrlInput = ensureElement(
    doc,
    "baseurl-input",
    "input",
    baseUrlPanel || aiSection,
    (el) => {
      el.setAttribute("type", "url");
    },
  );
  const baseUrlHint = findById(doc, "baseurl-hint");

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
      el.textContent = "放弃修改";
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
      el.textContent = "保存偏好";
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
  let selectedProviderId = PROVIDER_CATALOG[0]?.id || "minimax-cn";
  let customModelMode = false;
  let baseUrlExpanded = false;
  let apiKeyVisible = false;
  let testing = false;
  let dirty = false;
  let destroyed = false;

  const providerPicker = createCustomSelect(doc, providerPickerRoot, {
    idPrefix: "provider-picker",
    labelledBy: findById(doc, "provider-field-label")
      ? "provider-field-label"
      : undefined,
    ariaLabel: "选择服务商",
    placeholder: "选择服务商…",
    searchPlaceholder: "搜索服务商（如 DeepSeek、OpenAI、Ollama）…",
    emptyText: "未找到匹配的服务商",
    onChange(nextProviderId) {
      handleProviderChanged(nextProviderId);
    },
  });

  const modelPicker = createCustomSelect(doc, modelPickerRoot, {
    idPrefix: "model-picker",
    labelledBy: findById(doc, "model-field-label")
      ? "model-field-label"
      : undefined,
    ariaLabel: "选择模型",
    placeholder: "请选择具体模型…",
    searchPlaceholder: "搜索模型 ID 或名称，也可直接输入自定义 ID…",
    emptyText: "未找到匹配的模型",
    mono: true,
    onChange() {
      customModelMode = false;
      setHidden(customModelInput, true);
      updateModelFooterAction();
      configError.textContent = "";
      updateThinkingInfo();
      updateDirtyState();
    },
    resolveCustomCreate(rawQuery) {
      const trimmed = String(rawQuery ?? "").trim();
      if (!trimmed || /[\s\x00-\x1F\x7F]/.test(trimmed) || trimmed.length > 160) {
        return null;
      }
      return {
        createValue: trimmed,
        label: `使用自定义模型 “${trimmed}”`,
      };
    },
    onCustomCreate(customId) {
      enterCustomModelMode(customId, true);
    },
  });

  function applySectionVisibility(sectionId, updateHash = false) {
    const resolved = SECTION_KEYS.includes(sectionId) ? sectionId : "ai";
    activeSection = resolved;

    providerPicker.close(false);
    modelPicker.close(false);

    for (const key of SECTION_KEYS) {
      const section = sectionElements[key];
      setHidden(section, key !== resolved);
    }

    for (const button of navButtons) {
      const target = button.getAttribute?.("data-nav-target");
      const isCurrent = target === resolved;
      button.classList?.toggle?.("is-active", isCurrent);
      button.setAttribute?.("aria-selected", isCurrent ? "true" : "false");
      if (isCurrent) {
        button.setAttribute?.("aria-current", "page");
      } else {
        button.removeAttribute?.("aria-current");
      }
    }

    if (updateHash) {
      writeSectionHash(doc, resolved);
    }
    return resolved;
  }

  function updateModelFooterAction() {
    if (isCustomProvider(selectedProviderId)) {
      modelPicker.setFooterAction(null);
      return;
    }
    modelPicker.setFooterAction({
      value: CUSTOM_MODEL_OPTION,
      label: "手动输入自定义模型 ID…",
      active: customModelMode,
      onTrigger() {
        enterCustomModelMode(customModelInput.value || "", true);
      },
    });
  }

  function enterCustomModelMode(initialValue = "", focusInput = false) {
    customModelMode = true;
    const trimmed = String(initialValue ?? "").trim();
    if (!isCustomProvider(selectedProviderId)) {
      modelPicker.setCustomDisplay({
        value: CUSTOM_MODEL_OPTION,
        label: "手动指定模型 ID",
        tags: [{ text: "自定义", tone: "accent" }],
      });
    }
    customModelInput.value = trimmed;
    setHidden(customModelInput, false);
    updateModelFooterAction();
    configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
    if (focusInput && typeof customModelInput.focus === "function") {
      customModelInput.focus();
    }
  }

  function resolveFormModelValue() {
    if (customModelMode || isCustomProvider(selectedProviderId)) {
      return String(customModelInput.value || "").trim();
    }
    return String(modelPicker.getValue() || "").trim();
  }

  function readAiDraft() {
    return normalizeAiConfig({
      provider: selectedProviderId,
      model: resolveFormModelValue(),
      apiKey: apiKeyInput.value,
      baseUrl: baseUrlInput.value,
    });
  }

  function updateDirtyState() {
    const saved = normalizeAiConfig(config);
    const draft = readAiDraft();
    dirty = !isSameAiConfig(saved, draft);
    setHidden(dirtyBadge, !dirty);
    if (dirty) {
      resetConfigBtn.removeAttribute?.("disabled");
      resetConfigBtn.disabled = false;
    } else {
      resetConfigBtn.setAttribute?.("disabled", "");
      resetConfigBtn.disabled = true;
    }
  }

  function updateThinkingInfo() {
    const providerId = selectedProviderId;
    const modelId = resolveFormModelValue();
    if (!modelId) {
      setTone(thinkingInfo, "muted");
      thinkingInfo.textContent =
        "选定模型后自动锁定最低思考档位（off 或 low），以保证低延迟。";
      return;
    }
    const catalogModel = getCatalogModel(providerId, modelId);
    if (!catalogModel) {
      setTone(thinkingInfo, "neutral");
      thinkingInfo.textContent =
        `自定义模型 ${modelId}：默认关闭额外思考强度，不启用重型推理。`;
      return;
    }
    if (!catalogModel.reasoning || catalogModel.lowestThinkingLevel === "off") {
      setTone(thinkingInfo, "ok");
      thinkingInfo.textContent =
        `最低思考档位：off（已关闭额外思考，最低延迟与成本）`;
    } else {
      setTone(thinkingInfo, "accent");
      thinkingInfo.textContent =
        `最低思考档位：${catalogModel.lowestThinkingLevel}（强制推理模型，已自动钳位至最低档）`;
    }
  }

  function updateBaseUrlUi(expandedOverride) {
    const entry = getProviderCatalogEntry(selectedProviderId);
    const custom = isCustomProvider(selectedProviderId);
    const currentUrl = String(baseUrlInput.value || "").trim();

    if (typeof expandedOverride === "boolean") {
      baseUrlExpanded = expandedOverride;
    }
    if (custom) {
      baseUrlExpanded = true;
    }

    if (custom) {
      setHidden(baseUrlToggleBtn, true);
      setHidden(baseUrlRequiredLabel, false);
      setHidden(baseUrlPanel, false);
      baseUrlInput.setAttribute(
        "placeholder",
        "例如 http://127.0.0.1:11434/v1 或 https://api.example.com/v1",
      );
      if (baseUrlHint) {
        baseUrlHint.textContent =
          "必填，支持本机 Ollama / LM Studio 或自建兼容网关。";
      }
      return;
    }

    setHidden(baseUrlToggleBtn, false);
    setHidden(baseUrlRequiredLabel, true);
    setHidden(baseUrlPanel, !baseUrlExpanded);
    baseUrlToggleBtn?.setAttribute?.(
      "aria-expanded",
      baseUrlExpanded ? "true" : "false",
    );
    baseUrlToggleBtn?.classList?.toggle?.("is-open", baseUrlExpanded);

    const defaultUrl = entry?.defaultBaseUrl || "";
    baseUrlInput.setAttribute(
      "placeholder",
      defaultUrl ? `留空使用默认：${defaultUrl}` : "留空使用官方默认地址",
    );

    if (baseUrlToggleMeta) {
      if (currentUrl) {
        baseUrlToggleMeta.textContent = "已自定义";
        setTone(baseUrlToggleMeta, "accent");
      } else if (defaultUrl) {
        baseUrlToggleMeta.textContent = `默认 ${extractHost(defaultUrl)}`;
        setTone(baseUrlToggleMeta, "muted");
      } else {
        baseUrlToggleMeta.textContent = "";
        setTone(baseUrlToggleMeta, "");
      }
    }

    if (baseUrlHint) {
      baseUrlHint.textContent = defaultUrl
        ? `留空将直连官方默认地址：${defaultUrl}`
        : "留空将使用服务商默认接口地址。";
    }
  }

  function updateProviderHints(providerId) {
    const custom = isCustomProvider(providerId);
    setHidden(apiKeyRequiredMark, custom);
    setHidden(apiKeyOptionalTag, !custom);

    if (custom) {
      apiKeyInput.setAttribute("placeholder", "可选，如服务端需要鉴权再填写");
      apiKeyHint.textContent =
        "本机 Ollama / LM Studio 可留空；若自建网关需要鉴权请填写。";
    } else {
      apiKeyInput.setAttribute("placeholder", "sk-...");
      apiKeyHint.textContent =
        "仅保存在本机浏览器存储中，由扩展直连所选服务商接口。";
    }
  }

  function populateModelForProvider(providerId, preferredModel = "") {
    const entry = getProviderCatalogEntry(providerId);
    const customProvider = isCustomProvider(providerId);
    const trimmedPreferred = String(preferredModel || "").trim();

    if (customProvider) {
      customModelMode = true;
      setHidden(modelPickerRoot, true);
      modelPicker.setOptions([]);
      modelPicker.setValue("", { silent: true });
      modelPicker.setFooterAction(null);
      customModelInput.value = trimmedPreferred;
      customModelInput.setAttribute(
        "placeholder",
        "输入模型 ID，例如 qwen2.5:14b 或 claude-sonnet-4-5",
      );
      setHidden(customModelInput, false);
    } else {
      const modelOptions = buildModelOptions(entry);
      const knownIds = new Set(modelOptions.map((item) => item.value));
      setHidden(modelPickerRoot, false);
      modelPicker.setOptions(modelOptions);

      if (trimmedPreferred && knownIds.has(trimmedPreferred)) {
        customModelMode = false;
        modelPicker.setValue(trimmedPreferred, { silent: true });
        customModelInput.value = "";
        setHidden(customModelInput, true);
      } else if (trimmedPreferred) {
        customModelMode = true;
        modelPicker.setCustomDisplay({
          value: CUSTOM_MODEL_OPTION,
          label: "手动指定模型 ID",
          tags: [{ text: "自定义", tone: "accent" }],
        });
        customModelInput.value = trimmedPreferred;
        setHidden(customModelInput, false);
      } else {
        customModelMode = false;
        modelPicker.setValue("", { silent: true });
        customModelInput.value = "";
        setHidden(customModelInput, true);
      }
      updateModelFooterAction();
    }

    updateProviderHints(providerId);
    updateThinkingInfo();
  }

  function handleProviderChanged(nextProviderId) {
    selectedProviderId = String(nextProviderId || "").trim();
    configError.textContent = "";
    testResult.textContent = "";
    setTone(testResult, "");
    populateModelForProvider(selectedProviderId, "");
    const shouldExpand =
      isCustomProvider(selectedProviderId) ||
      String(baseUrlInput.value || "").trim().length > 0;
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
    if (isCustomProvider(selectedProviderId)) {
      customModelMode = true;
      customModelInput.value = trimmed;
      setHidden(customModelInput, false);
    } else if (!trimmed) {
      customModelMode = false;
      modelPicker.setValue("", { silent: true });
      customModelInput.value = "";
      setHidden(customModelInput, true);
      updateModelFooterAction();
    } else if (getCatalogModel(selectedProviderId, trimmed)) {
      customModelMode = false;
      modelPicker.setValue(trimmed, { silent: true });
      customModelInput.value = "";
      setHidden(customModelInput, true);
      updateModelFooterAction();
    } else {
      enterCustomModelMode(trimmed, false);
      return;
    }
    configError.textContent = "";
    updateThinkingInfo();
    updateDirtyState();
  }

  function updateStatusViews() {
    const validation = validateAiConfig(config);
    if (validation.ok) {
      const saved = validation.aiConfig;
      setTone(aiStatusPill, "ok");
      aiStatusText.textContent = `已就绪 · ${saved.provider}/${saved.model}`;
      aiStatusPill.setAttribute?.(
        "title",
        `当前生效模型：${saved.provider}/${saved.model}`,
      );
    } else {
      setTone(aiStatusPill, "warn");
      aiStatusText.textContent = "未配置模型";
      aiStatusPill.setAttribute?.("title", "点击前往配置 AI 模型");
    }
  }

  function applyConfigToForm() {
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    selectedProviderId = config.provider || defaultProvider;
    providerPicker.setValue(selectedProviderId, { silent: true });
    apiKeyInput.value = config.apiKey;
    baseUrlInput.value = config.baseUrl;
    populateModelForProvider(selectedProviderId, config.model);
    const shouldExpandBaseUrl =
      isCustomProvider(selectedProviderId) || config.baseUrl.length > 0;
    updateBaseUrlUi(shouldExpandBaseUrl);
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
    updateBaseUrlUi();
    setTone(testResult, "ok");
    testResult.textContent = `已保存：${saved.provider}/${saved.model}`;
    return { ok: true, aiConfig: saved, config };
  }

  async function testConnection() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    if (testing) return { ok: false, code: "BUSY", error: "测试正在进行中" };
    configError.textContent = "";

    const draft = readAiDraft();
    const validation = validateAiConfig(draft);
    if (!validation.ok) {
      configError.textContent = validation.error;
      setTone(testResult, "error");
      testResult.textContent = `测试未发起：${validation.error}`;
      return validation;
    }

    testing = true;
    testConnectionBtn.setAttribute?.("disabled", "");
    testConnectionBtn.disabled = true;
    testConnectionBtn.setAttribute?.("data-loading", "true");
    setTone(testResult, "loading");
    testResult.textContent = "正在测试连接…";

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
    } finally {
      testing = false;
      testConnectionBtn.removeAttribute?.("disabled");
      testConnectionBtn.disabled = false;
      testConnectionBtn.removeAttribute?.("data-loading");
    }

    if (!response || !response.ok) {
      const code = response?.code || "UPSTREAM_ERROR";
      const msg = response?.error || "连接测试失败";
      setTone(testResult, "error");
      testResult.textContent = `连接失败 (${code})：${msg}`;
      return response || { ok: false, code, error: msg };
    }

    setTone(testResult, "ok");
    testResult.textContent =
      `连接成功 · ${response.latencyMs}ms · 思考档位 ${response.thinkingLevel} · 示例译文：「${response.sample}」`;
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

  providerPicker.setOptions(buildProviderOptions());
  applyConfigToForm();
  applySectionVisibility(activeSection, false);

  for (const button of navButtons) {
    button.addEventListener?.("click", () => {
      const target = button.getAttribute?.("data-nav-target");
      if (target) applySectionVisibility(target, true);
    });
  }

  aiStatusPill.addEventListener?.("click", () => {
    if (activeSection !== "ai") {
      applySectionVisibility("ai", true);
    }
  });

  const onHashChange = () => {
    if (destroyed) return;
    applySectionVisibility(readSectionFromHash(doc), false);
  };
  doc.defaultView?.addEventListener?.("hashchange", onHashChange);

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
    updateBaseUrlUi();
    updateDirtyState();
  });

  baseUrlToggleBtn?.addEventListener?.("click", () => {
    updateBaseUrlUi(!baseUrlExpanded);
    if (baseUrlExpanded && typeof baseUrlInput.focus === "function") {
      baseUrlInput.focus();
    }
  });

  toggleApiKeyBtn.addEventListener("click", () => {
    apiKeyVisible = !apiKeyVisible;
    apiKeyInput.setAttribute("type", apiKeyVisible ? "text" : "password");
    toggleApiKeyBtn.setAttribute("data-visible", apiKeyVisible ? "true" : "false");
    toggleApiKeyBtn.setAttribute("aria-pressed", apiKeyVisible ? "true" : "false");
    toggleApiKeyBtn.setAttribute(
      "aria-label",
      apiKeyVisible ? "隐藏 API Key" : "显示 API Key",
    );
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
    providerPicker.destroy();
    modelPicker.destroy();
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
    setProvider: (providerId) => selectProvider(providerId),
    setModel: (modelId) => selectModel(modelId),
    isBaseUrlExpanded: () => baseUrlExpanded,
    toggleBaseUrl: () => updateBaseUrlUi(!baseUrlExpanded),
    destroy,
  };
}
