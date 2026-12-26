import { assertBrowserAdapter } from "./adapter.js";
import {
  createProfileId,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  getActiveProfile,
  isCustomProvider,
  MESSAGE_TYPES,
  normalizeConfig,
  validateProfile,
  validateTargetLang,
} from "./protocol.js";
import {
  formatContextWindow,
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "./provider-catalog.js";

const CUSTOM_MODEL_OPTION = "__custom__";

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

export function initOptionsApp(adapter, rootDocument) {
  assertBrowserAdapter(adapter);
  const doc = rootDocument;
  const body = doc.body || doc.documentElement;
  const shell = findById(doc, "app") || body;

  const profilesSection = ensureElement(doc, "profiles-section", "section", shell);
  const editorSection = ensureElement(doc, "profile-editor-section", "section", shell);
  const prefsSection = ensureElement(doc, "preferences-section", "section", shell);
  const header = doc.querySelector?.("header") || profilesSection;

  const versionBadge = ensureElement(doc, "ext-version-badge", "span", header);
  const activeProfilePill = ensureElement(doc, "active-profile-pill", "span", header);

  const newProfileBtn = ensureElement(doc, "new-profile-btn", "button", profilesSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "+ 新建配置";
  });
  const profilesList = ensureElement(doc, "profiles-list", "div", profilesSection);

  const editorTitle = ensureElement(doc, "editor-title", "h2", editorSection);
  const profileNameInput = ensureElement(doc, "profile-name-input", "input", editorSection, (el) => {
    el.setAttribute("type", "text");
  });
  const providerSelect = ensureElement(doc, "profile-provider-select", "select", editorSection);
  const modelSelect = ensureElement(doc, "profile-model-select", "select", editorSection);
  const customModelInput = ensureElement(
    doc,
    "profile-custom-model-input",
    "input",
    editorSection,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  const apiKeyInput = ensureElement(doc, "profile-apikey-input", "input", editorSection, (el) => {
    el.setAttribute("type", "password");
  });
  const toggleApiKeyBtn = ensureElement(doc, "toggle-apikey-btn", "button", editorSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "显示";
  });
  const apiKeyHint = ensureElement(doc, "profile-apikey-hint", "div", editorSection);
  const baseUrlInput = ensureElement(doc, "profile-baseurl-input", "input", editorSection, (el) => {
    el.setAttribute("type", "url");
  });
  const thinkingInfo = ensureElement(doc, "profile-thinking-info", "div", editorSection);
  const editorError = ensureElement(doc, "profile-editor-error", "div", editorSection);
  const testProfileBtn = ensureElement(doc, "test-profile-btn", "button", editorSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "测试此配置";
  });
  const testProfileResult = ensureElement(doc, "test-profile-result", "div", editorSection);
  const saveProfileBtn = ensureElement(doc, "save-profile-btn", "button", editorSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "保存并启用";
  });
  const cancelEditBtn = ensureElement(doc, "cancel-edit-btn", "button", editorSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "重置表单";
  });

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
  const targetLangError = ensureElement(doc, "target-lang-error", "div", prefsSection);
  const savePrefsBtn = ensureElement(doc, "save-prefs-btn", "button", prefsSection, (el) => {
    el.setAttribute("type", "button");
    el.textContent = "保存翻译偏好";
  });
  const prefsStatus = ensureElement(doc, "prefs-status", "div", prefsSection);

  const extensionVersion = String(adapter.meta?.extensionVersion ?? "0.0.0");
  versionBadge.textContent = `v${extensionVersion}`;

  let config = normalizeConfig(DEFAULT_CONFIG);
  let editingProfileId = null;
  let apiKeyVisible = false;
  let destroyed = false;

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

  function updateThinkingInfo() {
    const providerId = String(providerSelect.value || "").trim();
    const modelId = resolveEditorModelValue();
    if (!modelId) {
      thinkingInfo.textContent =
        "思考强度固定锁定最低支持档位（显式选择具体模型后自动判定 off / low）";
      return;
    }
    const catalogModel = getCatalogModel(providerId, modelId);
    if (!catalogModel) {
      thinkingInfo.textContent =
        `自定义模型 ${modelId}：默认关闭额外思考强度，不启用重型推理`;
      return;
    }
    if (!catalogModel.reasoning || catalogModel.lowestThinkingLevel === "off") {
      thinkingInfo.textContent =
        `已锁定最低思考档位：off（${catalogModel.id} 关闭思考，最低延迟与成本）`;
    } else {
      thinkingInfo.textContent =
        `已锁定最低思考档位：${catalogModel.lowestThinkingLevel}（${catalogModel.id} 强制推理，已由 @earendil-works/pi-ai 自动钳位至最低档）`;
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
        "必填。API Key 仅保存在本机浏览器扩展存储中，由 Service Worker 直连服务商官方端点。";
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

  function resolveEditorModelValue() {
    const selected = String(modelSelect.value || "").trim();
    if (selected === CUSTOM_MODEL_OPTION || isCustomProvider(String(providerSelect.value || "").trim())) {
      return String(customModelInput.value || "").trim();
    }
    return selected;
  }

  function readEditorDraft() {
    return {
      id: editingProfileId || createProfileId(),
      name: String(profileNameInput.value || "").trim(),
      provider: String(providerSelect.value || "").trim(),
      model: resolveEditorModelValue(),
      apiKey: String(apiKeyInput.value || "").trim(),
      baseUrl: String(baseUrlInput.value || "").trim(),
    };
  }

  function updateActivePill() {
    const active = getActiveProfile(config);
    if (active) {
      setTone(activeProfilePill, "ok");
      activeProfilePill.textContent = `当前方案：${active.name} (${active.provider}/${active.model})`;
    } else {
      setTone(activeProfilePill, "warn");
      activeProfilePill.textContent = "未启用模型配置";
    }
  }

  function renderProfilesList() {
    clearChildren(profilesList);
    updateActivePill();

    if (config.profiles.length === 0) {
      const empty = doc.createElement("div");
      empty.className = "empty-profiles";
      empty.textContent =
        "尚未添加任何模型配置。请在下方填写服务商、模型与 API Key 创建首个配置方案。";
      profilesList.appendChild(empty);
      return;
    }

    for (const profile of config.profiles) {
      const isActive = profile.id === config.activeProfileId;
      const isEditing = profile.id === editingProfileId;

      const row = doc.createElement("div");
      row.className = isActive ? "profile-row is-active" : "profile-row";
      row.setAttribute("data-profile-id", profile.id);
      if (isActive) row.setAttribute("data-active", "true");

      const info = doc.createElement("div");
      info.className = "profile-info";

      const titleRow = doc.createElement("div");
      titleRow.className = "profile-title-row";

      const nameSpan = doc.createElement("span");
      nameSpan.className = "profile-name";
      nameSpan.textContent = profile.name;
      titleRow.appendChild(nameSpan);

      if (isActive) {
        const activeTag = doc.createElement("span");
        activeTag.className = "profile-badge is-active";
        activeTag.textContent = "当前启用";
        titleRow.appendChild(activeTag);
      }
      if (isEditing) {
        const editTag = doc.createElement("span");
        editTag.className = "profile-badge";
        editTag.textContent = "编辑中";
        titleRow.appendChild(editTag);
      }
      info.appendChild(titleRow);

      const meta = doc.createElement("div");
      meta.className = "profile-meta";
      const providerEntry = getProviderCatalogEntry(profile.provider);
      const parts = [
        `${providerEntry?.name || profile.provider}`,
        profile.model,
        profile.apiKey ? "API Key 已填" : "无 API Key",
      ];
      if (profile.baseUrl) parts.push(profile.baseUrl);
      meta.textContent = parts.join(" · ");
      info.appendChild(meta);

      row.appendChild(info);

      const actions = doc.createElement("div");
      actions.className = "profile-actions";

      if (!isActive) {
        const activateBtn = doc.createElement("button");
        activateBtn.setAttribute("type", "button");
        activateBtn.className = "btn btn-sm";
        activateBtn.setAttribute("data-action", "activate");
        activateBtn.setAttribute("data-profile-id", profile.id);
        activateBtn.textContent = "设为当前";
        activateBtn.addEventListener("click", () => {
          void activateProfile(profile.id);
        });
        actions.appendChild(activateBtn);
      }

      const editBtn = doc.createElement("button");
      editBtn.setAttribute("type", "button");
      editBtn.className = "btn btn-sm";
      editBtn.setAttribute("data-action", "edit");
      editBtn.setAttribute("data-profile-id", profile.id);
      editBtn.textContent = "编辑";
      editBtn.addEventListener("click", () => {
        openProfileForEdit(profile.id);
      });
      actions.appendChild(editBtn);

      const deleteBtn = doc.createElement("button");
      deleteBtn.setAttribute("type", "button");
      deleteBtn.className = "btn btn-sm btn-danger";
      deleteBtn.setAttribute("data-action", "delete");
      deleteBtn.setAttribute("data-profile-id", profile.id);
      deleteBtn.textContent = "删除";
      deleteBtn.addEventListener("click", () => {
        void deleteProfile(profile.id);
      });
      actions.appendChild(deleteBtn);

      row.appendChild(actions);
      profilesList.appendChild(row);
    }
  }

  function resetEditorToNew() {
    editingProfileId = null;
    editorTitle.textContent = "新建模型配置";
    saveProfileBtn.textContent = "保存并启用";
    profileNameInput.value = "";
    const defaultProvider = PROVIDER_CATALOG[0]?.id || "minimax-cn";
    providerSelect.value = defaultProvider;
    populateModelSelect(defaultProvider, "");
    apiKeyInput.value = "";
    baseUrlInput.value = "";
    editorError.textContent = "";
    testProfileResult.textContent = "";
    setTone(testProfileResult, "");
    renderProfilesList();
  }

  function openProfileForEdit(profileId) {
    const profile = config.profiles.find((item) => item.id === profileId);
    if (!profile) return;
    editingProfileId = profile.id;
    editorTitle.textContent = `编辑配置：${profile.name}`;
    saveProfileBtn.textContent = "保存修改";
    profileNameInput.value = profile.name;
    providerSelect.value = profile.provider;
    populateModelSelect(profile.provider, profile.model);
    apiKeyInput.value = profile.apiKey;
    baseUrlInput.value = profile.baseUrl;
    editorError.textContent = "";
    testProfileResult.textContent = "";
    setTone(testProfileResult, "");
    renderProfilesList();
  }

  function populatePreferences() {
    modeBilingual.checked = config.displayMode !== DISPLAY_MODES.REPLACE;
    modeReplace.checked = config.displayMode === DISPLAY_MODES.REPLACE;
    targetLangInput.value = config.targetLang;
    targetLangError.textContent = "";
  }

  async function activateProfile(profileId) {
    if (destroyed) return { ok: false };
    if (!config.profiles.some((item) => item.id === profileId)) {
      return { ok: false, code: "PROFILE_NOT_CONFIGURED" };
    }
    config = normalizeConfig({ ...config, activeProfileId: profileId });
    await adapter.storage.set({ activeProfileId: profileId });
    renderProfilesList();
    return { ok: true, activeProfileId: profileId };
  }

  async function deleteProfile(profileId) {
    if (destroyed) return { ok: false };
    const nextProfiles = config.profiles.filter((item) => item.id !== profileId);
    const nextActiveId =
      config.activeProfileId === profileId ? "" : config.activeProfileId;
    config = normalizeConfig({
      ...config,
      profiles: nextProfiles,
      activeProfileId: nextActiveId,
    });
    if (editingProfileId === profileId) {
      editingProfileId = null;
      resetEditorToNew();
    }
    await adapter.storage.set({
      profiles: nextProfiles,
      activeProfileId: nextActiveId,
    });
    renderProfilesList();
    return { ok: true, profiles: nextProfiles, activeProfileId: nextActiveId };
  }

  async function saveProfile() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    editorError.textContent = "";

    const draft = readEditorDraft();
    const validation = validateProfile(draft);
    if (!validation.ok) {
      editorError.textContent = validation.error;
      return validation;
    }

    const saved = validation.profile;
    const isUpdate = editingProfileId !== null && config.profiles.some((p) => p.id === editingProfileId);
    const nextProfiles = isUpdate
      ? config.profiles.map((p) => (p.id === saved.id ? saved : p))
      : [...config.profiles, saved];
    const nextActiveId = isUpdate
      ? config.activeProfileId || saved.id
      : saved.id;

    config = normalizeConfig({
      ...config,
      profiles: nextProfiles,
      activeProfileId: nextActiveId,
    });
    await adapter.storage.set({
      profiles: nextProfiles,
      activeProfileId: nextActiveId,
    });

    editingProfileId = saved.id;
    editorTitle.textContent = `编辑配置：${saved.name}`;
    saveProfileBtn.textContent = "保存修改";
    setTone(testProfileResult, "ok");
    testProfileResult.textContent = isUpdate
      ? `配置「${saved.name}」已更新`
      : `配置「${saved.name}」已保存并启用`;
    renderProfilesList();
    return { ok: true, profile: saved, config };
  }

  async function testProfile() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    editorError.textContent = "";
    const draft = readEditorDraft();
    const validation = validateProfile(draft);
    if (!validation.ok) {
      editorError.textContent = validation.error;
      setTone(testProfileResult, "error");
      testProfileResult.textContent = `测试未发起：${validation.error}`;
      return validation;
    }

    setTone(testProfileResult, "loading");
    testProfileResult.textContent = "正在通过 @earendil-works/pi-ai 测试上游连接…";

    let response;
    try {
      response = await adapter.messaging.sendToBackground({
        type: MESSAGE_TYPES.TEST_PROFILE,
        profile: validation.profile,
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
      setTone(testProfileResult, "error");
      testProfileResult.textContent = `测试失败 (${code})：${msg}`;
      return response || { ok: false, code, error: msg };
    }

    setTone(testProfileResult, "ok");
    testProfileResult.textContent =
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
    setTone(prefsStatus, "ok");
    prefsStatus.textContent = "翻译偏好已保存";
    return { ok: true, config };
  }

  populateProviderSelect();
  resetEditorToNew();

  newProfileBtn.addEventListener("click", () => {
    resetEditorToNew();
  });
  providerSelect.addEventListener("change", () => {
    editorError.textContent = "";
    populateModelSelect(String(providerSelect.value || ""), "");
  });
  modelSelect.addEventListener("change", () => {
    editorError.textContent = "";
    if (String(modelSelect.value || "") === CUSTOM_MODEL_OPTION) {
      customModelInput.removeAttribute?.("hidden");
    } else if (!isCustomProvider(String(providerSelect.value || ""))) {
      customModelInput.setAttribute?.("hidden", "");
    }
    updateThinkingInfo();
  });
  customModelInput.addEventListener?.("input", () => {
    editorError.textContent = "";
    updateThinkingInfo();
  });
  toggleApiKeyBtn.addEventListener("click", () => {
    apiKeyVisible = !apiKeyVisible;
    apiKeyInput.setAttribute("type", apiKeyVisible ? "text" : "password");
    toggleApiKeyBtn.textContent = apiKeyVisible ? "隐藏" : "显示";
  });
  saveProfileBtn.addEventListener("click", () => {
    void saveProfile();
  });
  testProfileBtn.addEventListener("click", () => {
    void testProfile();
  });
  cancelEditBtn.addEventListener("click", () => {
    resetEditorToNew();
  });
  savePrefsBtn.addEventListener("click", () => {
    void savePreferences();
  });

  const presetButtons = doc.querySelectorAll?.("[data-lang-preset]") ?? [];
  for (const button of presetButtons) {
    button.addEventListener?.("click", () => {
      const value =
        button.getAttribute?.("data-lang-preset") ??
        button.value ??
        button.textContent ??
        "";
      targetLangInput.value = String(value);
      targetLangError.textContent = "";
    });
  }

  const offStorage =
    typeof adapter.storage.onChanged === "function"
      ? adapter.storage.onChanged((changes) => {
          if (destroyed || !changes || typeof changes !== "object") return;
          const next = { ...config };
          let profilesChanged = false;
          let prefsChanged = false;
          if (Object.prototype.hasOwnProperty.call(changes, "profiles")) {
            next.profiles = changes.profiles?.newValue;
            profilesChanged = true;
          }
          if (Object.prototype.hasOwnProperty.call(changes, "activeProfileId")) {
            next.activeProfileId = changes.activeProfileId?.newValue;
            profilesChanged = true;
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
          if (profilesChanged) renderProfilesList();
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
    populatePreferences();
    renderProfilesList();
    const active = getActiveProfile(config);
    if (active) {
      openProfileForEdit(active.id);
    }
  })();

  function destroy() {
    destroyed = true;
    try {
      offStorage?.();
    } catch {
      // Ignore teardown failures.
    }
  }

  return {
    ready,
    saveProfile,
    testProfile,
    activateProfile,
    deleteProfile,
    openProfileForEdit,
    resetEditorToNew,
    savePreferences,
    destroy,
  };
}
