import { assertBrowserAdapter } from "./adapter.js";
import {
  checkBridgeCompatibility,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  MESSAGE_TYPES,
  normalizeConfig,
  validateTranslateConfig,
} from "./protocol.js";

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

function setSeverity(element, severity) {
  if (!element) return;
  element.setAttribute("data-severity", severity);
  if (element.dataset) element.dataset.severity = severity;
}

function formatModelLabel(entry) {
  const parts = [];
  if (entry.context) parts.push(String(entry.context));
  if (typeof entry.thinking === "boolean") {
    parts.push(entry.thinking ? "thinking" : "no-thinking");
  }
  if (parts.length === 0) return String(entry.id);
  return `${entry.id} (${parts.join(", ")})`;
}

export function initOptionsApp(adapter, rootDocument) {
  assertBrowserAdapter(adapter);
  const doc = rootDocument;
  const body = doc.body || doc.documentElement;
  const shell = findById(doc, "app") || body;

  let settingsRoot = findById(doc, "settings-root");
  if (!settingsRoot) {
    settingsRoot = doc.createElement("section");
    settingsRoot.setAttribute("id", "settings-root");
    shell.appendChild(settingsRoot);
  }
  let diagnosticsRoot = findById(doc, "diagnostics-root");
  if (!diagnosticsRoot) {
    diagnosticsRoot = doc.createElement("section");
    diagnosticsRoot.setAttribute("id", "diagnostics-root");
    shell.appendChild(diagnosticsRoot);
  }

  const header =
    doc.querySelector?.("header") || settingsRoot;

  const versionBadge = ensureElement(
    doc,
    "ext-version-badge",
    "span",
    header,
  );

  const connStatusPill = ensureElement(
    doc,
    "conn-status-pill",
    "span",
    settingsRoot,
  );

  const portInput = ensureElement(doc, "port-input", "input", settingsRoot, (el) => {
    el.setAttribute("type", "number");
    el.setAttribute("min", "1024");
    el.setAttribute("max", "65535");
    el.setAttribute("step", "1");
  });
  if (!portInput.getAttribute?.("type")) portInput.setAttribute?.("type", "number");
  const endpointPreview = ensureElement(
    doc,
    "endpoint-preview",
    "div",
    settingsRoot,
  );
  const portError = ensureElement(doc, "port-error", "div", settingsRoot);

  const modelSelect = ensureElement(doc, "model-select", "select", settingsRoot);
  const refreshModelsBtn = ensureElement(
    doc,
    "refresh-models-btn",
    "button",
    settingsRoot,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "刷新模型列表";
    },
  );
  if (!refreshModelsBtn.getAttribute?.("type")) {
    refreshModelsBtn.setAttribute?.("type", "button");
  }
  const modelMeta = ensureElement(doc, "model-meta", "div", settingsRoot);
  const modelWarning = ensureElement(
    doc,
    "model-warning",
    "div",
    settingsRoot,
  );
  const modelError = ensureElement(doc, "model-error", "div", settingsRoot);

  const modeBilingual = ensureElement(
    doc,
    "display-mode-bilingual",
    "input",
    settingsRoot,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "displayMode");
      el.setAttribute("value", DISPLAY_MODES.BILINGUAL);
    },
  );
  if (!modeBilingual.getAttribute?.("type")) {
    modeBilingual.setAttribute?.("type", "radio");
  }
  if (!modeBilingual.getAttribute?.("name")) {
    modeBilingual.setAttribute?.("name", "displayMode");
  }
  if (!modeBilingual.getAttribute?.("value")) {
    modeBilingual.setAttribute?.("value", DISPLAY_MODES.BILINGUAL);
  }

  const modeReplace = ensureElement(
    doc,
    "display-mode-replace",
    "input",
    settingsRoot,
    (el) => {
      el.setAttribute("type", "radio");
      el.setAttribute("name", "displayMode");
      el.setAttribute("value", DISPLAY_MODES.REPLACE);
    },
  );
  if (!modeReplace.getAttribute?.("type")) {
    modeReplace.setAttribute?.("type", "radio");
  }
  if (!modeReplace.getAttribute?.("name")) {
    modeReplace.setAttribute?.("name", "displayMode");
  }
  if (!modeReplace.getAttribute?.("value")) {
    modeReplace.setAttribute?.("value", DISPLAY_MODES.REPLACE);
  }

  const targetLangInput = ensureElement(
    doc,
    "target-lang-input",
    "input",
    settingsRoot,
    (el) => {
      el.setAttribute("type", "text");
    },
  );
  if (!targetLangInput.getAttribute?.("type")) {
    targetLangInput.setAttribute?.("type", "text");
  }
  const targetLangError = ensureElement(
    doc,
    "target-lang-error",
    "div",
    settingsRoot,
  );

  const saveBtn = ensureElement(
    doc,
    "save-btn",
    "button",
    settingsRoot,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "保存设置";
    },
  );
  const saveStatus = ensureElement(doc, "save-status", "div", settingsRoot);
  const testConnBtn = ensureElement(
    doc,
    "test-conn-btn",
    "button",
    settingsRoot,
    (el) => {
      el.setAttribute("type", "button");
      el.textContent = "测试连接";
    },
  );

  const diagExtVersion = ensureElement(
    doc,
    "diag-ext-version",
    "span",
    diagnosticsRoot,
  );
  const diagBridgeVersion = ensureElement(
    doc,
    "diag-bridge-version",
    "span",
    diagnosticsRoot,
  );
  const diagProtocolVersion = ensureElement(
    doc,
    "diag-protocol-version",
    "span",
    diagnosticsRoot,
  );
  const diagPiVersion = ensureElement(
    doc,
    "diag-pi-version",
    "span",
    diagnosticsRoot,
  );
  const diagModelCount = ensureElement(
    doc,
    "diag-model-count",
    "span",
    diagnosticsRoot,
  );
  const diagCompatAlert = ensureElement(
    doc,
    "diag-compat-alert",
    "div",
    diagnosticsRoot,
  );
  const diagError = ensureElement(
    doc,
    "diag-error",
    "div",
    diagnosticsRoot,
  );

  const extensionVersion = String(adapter.meta?.extensionVersion ?? "");
  versionBadge.textContent = `v${extensionVersion}`;
  diagExtVersion.textContent = extensionVersion;
  diagCompatAlert.setAttribute("data-severity", "none");
  setSeverity(diagCompatAlert, "none");

  let config = normalizeConfig(DEFAULT_CONFIG);
  let models = [];
  let modelsStatus = "idle";
  let healthOk = false;
  let modelFetchError = "";
  let destroyed = false;

  function setConnStatus(tone, text) {
    if (connStatusPill.dataset) connStatusPill.dataset.tone = tone;
    connStatusPill.setAttribute("data-tone", tone);
    connStatusPill.textContent = text;
  }

  function parsePortValue(raw) {
    const text = String(raw ?? "").trim();
    if (!/^\d+$/.test(text)) return null;
    const value = Number(text);
    if (!Number.isInteger(value) || value < 1024 || value > 65535) {
      return null;
    }
    return value;
  }

  function getPortForRequest() {
    return parsePortValue(portInput.value) ?? config.port;
  }

  function getSelectedModel() {
    const value = modelSelect.value;
    return typeof value === "string" ? value.trim() : "";
  }

  function getSelectedOption() {
    const selected = getSelectedModel();
    const options = Array.from(
      modelSelect.options ?? modelSelect.children ?? [],
    );
    return (
      options.find((option) => {
        const value =
          typeof option.value === "string"
            ? option.value
            : option.getAttribute?.("value") ?? option.textContent ?? "";
        return String(value) === selected;
      }) ?? null
    );
  }

  function clearModelError() {
    modelError.textContent = "";
  }

  function updateEndpointPreview() {
    const port = parsePortValue(portInput.value) ?? config.port;
    endpointPreview.textContent = `http://127.0.0.1:${port}`;
  }

  function renderModelOptions(preferredModel) {
    while (
      modelSelect.children &&
      modelSelect.children.length > 0
    ) {
      modelSelect.removeChild(
        modelSelect.children[modelSelect.children.length - 1],
      );
    }

    const placeholder = doc.createElement("option");
    placeholder.setAttribute("value", "");
    placeholder.value = "";
    placeholder.textContent = "请选择本地 Pi 模型…";
    modelSelect.appendChild(placeholder);

    const availableEntries = [];
    const availableIds = new Set();
    for (const entry of models) {
      if (!entry || typeof entry.id !== "string" || !entry.id) continue;
      availableEntries.push(entry);
      availableIds.add(entry.id);
    }

    for (const entry of availableEntries) {
      const option = doc.createElement("option");
      option.setAttribute("value", entry.id);
      option.value = entry.id;
      option.textContent = formatModelLabel(entry);
      modelSelect.appendChild(option);
    }

    const preferred =
      typeof preferredModel === "string" ? preferredModel.trim() : "";
    let unavailable = false;

    if (modelsStatus === "ok" && preferred && !availableIds.has(preferred)) {
      unavailable = true;
      const option = doc.createElement("option");
      option.setAttribute("value", preferred);
      option.value = preferred;
      option.setAttribute("data-unavailable", "true");
      if (option.dataset) option.dataset.unavailable = "true";
      option.textContent = `${preferred}（当前不可用）`;
      modelSelect.appendChild(option);
    } else if (
      modelsStatus !== "ok" &&
      preferred &&
      !availableIds.has(preferred)
    ) {
      const option = doc.createElement("option");
      option.setAttribute("value", preferred);
      option.value = preferred;
      option.textContent = preferred;
      modelSelect.appendChild(option);
    }

    modelSelect.value = preferred;

    if (unavailable) {
      modelSelect.setAttribute("aria-invalid", "true");
      modelWarning.textContent = `当前所选模型 ${preferred}（当前不可用），请切换到可用模型`;
      modelWarning.setAttribute("data-tone", "error");
    } else {
      modelSelect.setAttribute("aria-invalid", "false");
      modelWarning.textContent = "";
      modelWarning.removeAttribute?.("data-tone");
    }
    return unavailable;
  }

  function populateForm() {
    portInput.value = String(config.port);
    updateEndpointPreview();
    portError.textContent = "";
    portInput.setAttribute("aria-invalid", "false");

    modeBilingual.checked = config.displayMode !== DISPLAY_MODES.REPLACE;
    modeReplace.checked = config.displayMode === DISPLAY_MODES.REPLACE;

    targetLangInput.value = config.targetLang;
    targetLangError.textContent = "";
    targetLangInput.setAttribute("aria-invalid", "false");

    clearModelError();
    renderModelOptions(config.model);
  }

  async function sendBackgroundSafe(message) {
    try {
      return await adapter.messaging.sendToBackground(message);
    } catch (err) {
      return {
        ok: false,
        code: "BRIDGE_UNREACHABLE",
        error: err instanceof Error ? err.message : "无法连接后台服务",
      };
    }
  }

  function applyHealthResponse(response) {
    if (!response || !response.ok) {
      healthOk = false;
      const code = response?.code || "BRIDGE_UNREACHABLE";
      const message =
        response?.error || response?.message || "无法连接本地桥接服务";
      const combined =
        message.includes(code) || !code ? message : `${message} (${code})`;
      diagError.textContent = combined;
      diagBridgeVersion.textContent = "—";
      diagProtocolVersion.textContent = "—";
      diagPiVersion.textContent = "—";
      diagCompatAlert.textContent = "";
      setSeverity(diagCompatAlert, "none");
      setConnStatus("error", "连接失败");
      return null;
    }

    healthOk = true;
    const health =
      response.data && typeof response.data === "object"
        ? response.data
        : {};

    diagExtVersion.textContent = extensionVersion;
    diagBridgeVersion.textContent =
      health.bridgeVersion !== undefined && health.bridgeVersion !== null
        ? String(health.bridgeVersion)
        : "—";
    diagProtocolVersion.textContent =
      health.protocolVersion !== undefined && health.protocolVersion !== null
        ? String(health.protocolVersion)
        : "—";
    diagPiVersion.textContent =
      health.piVersion !== undefined && health.piVersion !== null
        ? String(health.piVersion)
        : "—";
    if (typeof health.modelCount === "number") {
      diagModelCount.textContent = String(health.modelCount);
    }

    if (modelsStatus !== "error") {
      diagError.textContent = "";
    }

    const compat = checkBridgeCompatibility(health, extensionVersion);
    if (compat.status === "protocol-mismatch") {
      diagCompatAlert.textContent = compat.message;
      setSeverity(diagCompatAlert, "error");
      setConnStatus("error", "协议不兼容");
    } else if (compat.status === "version-drift") {
      diagCompatAlert.textContent = compat.message;
      setSeverity(diagCompatAlert, "warn");
      setConnStatus("warn", "版本漂移");
    } else {
      diagCompatAlert.textContent = "";
      setSeverity(diagCompatAlert, "none");
      setConnStatus("ok", "已连接");
    }
    return compat;
  }

  function applyModelsResponse(response, preferredModel) {
    if (!response || !response.ok) {
      modelsStatus = "error";
      const code = response?.code || "UPSTREAM_ERROR";
      const message = response?.error || "获取模型列表失败";
      modelFetchError = message;
      modelMeta.textContent = "模型列表加载失败";
      modelError.textContent = message;
      renderModelOptions(
        typeof preferredModel === "string" && preferredModel.trim()
          ? preferredModel.trim()
          : getSelectedModel() || config.model,
      );
      if (healthOk) {
        diagError.textContent = message.includes(code)
          ? message
          : `${message} (${code})`;
        setConnStatus("error", "连接失败");
      }
      return false;
    }

    modelsStatus = "ok";
    modelFetchError = "";
    const data = response.data;
    const list = Array.isArray(data?.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : [];
    models = list.filter(
      (entry) => entry && typeof entry.id === "string" && entry.id.length > 0,
    );
    renderModelOptions(preferredModel);
    modelMeta.textContent = `${models.length} 个可用模型`;
    clearModelError();
    diagModelCount.textContent = String(models.length);
    if (healthOk) diagError.textContent = "";
    return true;
  }

  async function loadHealth(port) {
    const response = await sendBackgroundSafe({
      type: MESSAGE_TYPES.CHECK_HEALTH,
      port,
    });
    applyHealthResponse(response);
    return response;
  }

  async function loadModels(port, options = {}) {
    const message = {
      type: MESSAGE_TYPES.LIST_MODELS,
      port,
    };
    if (options.refresh) message.refresh = true;
    const response = await sendBackgroundSafe(message);
    const preferred =
      options.preferredModel ??
      (getSelectedModel() || config.model);
    applyModelsResponse(response, preferred);
    return response;
  }

  async function refreshModels() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    const port = getPortForRequest();
    modelMeta.textContent = "正在刷新模型列表…";
    clearModelError();
    const response = await sendBackgroundSafe({
      type: MESSAGE_TYPES.LIST_MODELS,
      refresh: true,
      port,
    });
    const preferred = getSelectedModel() || config.model;
    applyModelsResponse(response, preferred);
    return response;
  }

  async function testConnection() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    const rawPort = String(portInput.value ?? "").trim();
    const port = parsePortValue(rawPort);
    if (port === null) {
      portError.textContent = "本地端口必须在 1024–65535 之间";
      portInput.setAttribute("aria-invalid", "true");
      setConnStatus("error", "端口格式无效");
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: "本地端口必须在 1024–65535 之间",
      };
    }
    portError.textContent = "";
    portInput.setAttribute("aria-invalid", "false");
    updateEndpointPreview();
    setConnStatus("loading", "正在测试连接…");
    const healthResponse = await loadHealth(port);
    const modelsResponse = await loadModels(port, {
      refresh: false,
      preferredModel: getSelectedModel() || config.model,
    });
    return { health: healthResponse, models: modelsResponse };
  }

  async function save() {
    if (destroyed) return { ok: false, code: "BAD_REQUEST", error: "已销毁" };
    portError.textContent = "";
    targetLangError.textContent = "";
    clearModelError();
    saveStatus.textContent = "";
    saveStatus.removeAttribute?.("data-tone");

    const port = parsePortValue(portInput.value);
    if (port === null) {
      const error = "本地端口必须在 1024–65535 之间";
      portError.textContent = error;
      portInput.setAttribute("aria-invalid", "true");
      saveStatus.textContent = "保存失败：请修正输入项";
      saveStatus.setAttribute("data-tone", "error");
      return { ok: false, code: "BAD_REQUEST", error };
    }
    portInput.setAttribute("aria-invalid", "false");

    const model = getSelectedModel();
    if (!model) {
      const error = "请选择翻译模型";
      clearModelError();
      modelError.textContent = error;
      modelSelect.setAttribute("aria-invalid", "true");
      saveStatus.textContent = "保存失败：请选择翻译模型";
      saveStatus.setAttribute("data-tone", "error");
      return { ok: false, code: "MODEL_NOT_SELECTED", error };
    }

    const selectedOption = getSelectedOption();
    const markedUnavailable =
      selectedOption?.getAttribute?.("data-unavailable") === "true";
    const notInFetchedList =
      modelsStatus === "ok" && !models.some((entry) => entry.id === model);
    if (markedUnavailable || notInFetchedList) {
      const error = "当前所选模型不可用，请切换到可用模型";
      clearModelError();
      modelError.textContent = error;
      modelSelect.setAttribute("aria-invalid", "true");
      if (!modelWarning.textContent.includes("（当前不可用）")) {
        modelWarning.textContent = `${model}（当前不可用），请切换到可用模型`;
        modelWarning.setAttribute("data-tone", "error");
      }
      saveStatus.textContent = `保存失败：${error}`;
      saveStatus.setAttribute("data-tone", "error");
      return { ok: false, code: "MODEL_UNAVAILABLE", error };
    }

    const targetLangRaw = String(targetLangInput.value ?? "");
    if (
      /[\r\n\x00-\x1F\x7F]/.test(targetLangRaw) ||
      !targetLangRaw.trim() ||
      targetLangRaw.trim().length > 64 ||
      !/^[\p{L}\p{N} ()/_-]{1,64}$/u.test(targetLangRaw.trim())
    ) {
      const error = "目标语言格式无效";
      targetLangError.textContent = error;
      targetLangInput.setAttribute("aria-invalid", "true");
      saveStatus.textContent = "保存失败：目标语言格式无效";
      saveStatus.setAttribute("data-tone", "error");
      return { ok: false, code: "BAD_REQUEST", error };
    }
    const targetLang = targetLangRaw.trim();
    targetLangInput.setAttribute("aria-invalid", "false");

    const displayMode = modeReplace.checked
      ? DISPLAY_MODES.REPLACE
      : DISPLAY_MODES.BILINGUAL;

    const validation = validateTranslateConfig({
      port,
      model,
      targetLang,
      displayMode,
    });
    if (!validation.ok) {
      if (validation.code === "INVALID_MODEL") {
        modelError.textContent = validation.error;
        modelSelect.setAttribute("aria-invalid", "true");
      } else if (validation.code === "MODEL_NOT_SELECTED") {
        modelError.textContent = validation.error;
        modelSelect.setAttribute("aria-invalid", "true");
      } else if (validation.code === "BAD_REQUEST") {
        portError.textContent = validation.error;
      }
      saveStatus.textContent = `保存失败：${validation.error}`;
      saveStatus.setAttribute("data-tone", "error");
      return validation;
    }

    modelWarning.textContent = "";
    modelWarning.removeAttribute?.("data-tone");
    modelSelect.setAttribute("aria-invalid", "false");

    try {
      await adapter.storage.set({
        port,
        model,
        displayMode,
        targetLang,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : "保存配置失败";
      saveStatus.textContent = `保存失败：${error}`;
      saveStatus.setAttribute("data-tone", "error");
      return { ok: false, code: "INTERNAL_ERROR", error };
    }

    config = normalizeConfig({
      port,
      model,
      displayMode,
      targetLang,
    });
    updateEndpointPreview();
    saveStatus.textContent = "设置已保存";
    saveStatus.setAttribute("data-tone", "ok");
    return { ok: true, config };
  }

  // Wire events synchronously.
  saveBtn.addEventListener("click", () => {
    void save();
  });
  refreshModelsBtn.addEventListener("click", () => {
    void refreshModels();
  });
  testConnBtn.addEventListener("click", () => {
    void testConnection();
  });

  portInput.addEventListener?.("input", () => {
    portError.textContent = "";
    updateEndpointPreview();
  });
  portInput.addEventListener?.("change", () => {
    updateEndpointPreview();
  });
  targetLangInput.addEventListener?.("input", () => {
    targetLangError.textContent = "";
  });
  modelSelect.addEventListener?.("change", () => {
    clearModelError();
    const selected = getSelectedModel();
    const option = getSelectedOption();
    if (
      selected &&
      option &&
      option.getAttribute?.("data-unavailable") !== "true"
    ) {
      modelSelect.setAttribute("aria-invalid", "false");
      modelWarning.textContent = "";
      modelWarning.removeAttribute?.("data-tone");
    }
  });

  const form =
    saveBtn.closest?.("form") ?? doc.querySelector?.("form") ?? null;
  if (form) {
    form.addEventListener("submit", (event) => {
      event?.preventDefault?.();
      void save();
    });
  }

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
          if (
            destroyed ||
            !changes ||
            !Object.prototype.hasOwnProperty.call(changes, "displayMode")
          ) {
            return;
          }
          const mode = normalizeConfig({
            displayMode: changes.displayMode?.newValue,
          }).displayMode;
          config = { ...config, displayMode: mode };
          modeBilingual.checked = mode !== DISPLAY_MODES.REPLACE;
          modeReplace.checked = mode === DISPLAY_MODES.REPLACE;
        })
      : null;

  setConnStatus("loading", "正在连接…");
  renderModelOptions(config.model);

  const ready = (async () => {
    try {
      const raw = await adapter.storage.get(DEFAULT_CONFIG);
      config = normalizeConfig(raw);
    } catch {
      config = normalizeConfig(DEFAULT_CONFIG);
    }
    populateForm();
    const port = config.port;
    await loadHealth(port);
    await loadModels(port, {
      refresh: false,
      preferredModel: config.model,
    });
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
    refreshModels,
    testConnection,
    save,
    destroy,
  };
}
