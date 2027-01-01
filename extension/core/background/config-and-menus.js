import { getChromeUiMessages } from "../i18n-browser-ui.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "../i18n-errors.js";
import { normalizeUiLocale, resolveUiLocale } from "../i18n-runtime.js";
import { DEFAULT_CONFIG } from "../protocol.js";
import { isNetworkException, isNetworkFailureCode } from "./sender-security.js";

export const CONTEXT_MENU_IDS = Object.freeze({
  TOGGLE: "pi-trans-toggle",
  TRANSLATE_SELECTION: "pi-trans-selection",
  SPEAK_SELECTION: "pi-trans-speak-selection",
});

export function buildMenuItems(locale = DEFAULT_UI_LOCALE, options = {}) {
  const uiCopy = getChromeUiMessages(locale);
  const items = [
    {
      id: CONTEXT_MENU_IDS.TOGGLE,
      title: uiCopy.contextMenuToggle,
      contexts: ["page", "link"],
    },
    {
      id: CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
      title: uiCopy.contextMenuTranslateSelection,
      contexts: ["selection"],
    },
  ];
  if (options?.ttsEnabled) {
    items.push({
      id: CONTEXT_MENU_IDS.SPEAK_SELECTION,
      title: uiCopy.contextMenuSpeakSelection,
      contexts: ["selection"],
    });
  }
  return items;
}

export function createConfigAndMenus({
  adapter,
  normalizeConfigFn,
  validateTranslateConfigFn,
}) {
  const hasStorageOnChanged = typeof adapter.storage.onChanged === "function";
  let cachedRawConfig = null;
  let cachedValidatedContext = null;
  let configGeneration = 0;

  async function getRawConfig() {
    if (hasStorageOnChanged && cachedRawConfig !== null) {
      return cachedRawConfig;
    }
    const readGen = configGeneration;
    const raw = await adapter.storage.get(DEFAULT_CONFIG);
    if (hasStorageOnChanged && readGen === configGeneration) {
      cachedRawConfig =
        raw && typeof raw === "object" ? { ...raw } : { ...DEFAULT_CONFIG };
      return cachedRawConfig;
    }
    return raw && typeof raw === "object" ? raw : { ...DEFAULT_CONFIG };
  }

  async function resolveValidatedTranslateContext() {
    if (
      hasStorageOnChanged &&
      cachedValidatedContext &&
      cachedValidatedContext.generation === configGeneration
    ) {
      return cachedValidatedContext.context;
    }
    const generation = configGeneration;
    const raw = await getRawConfig();
    const normalized = normalizeConfigFn(raw);
    const locale = resolveUiLocale(normalized.targetLang);
    const validation = validateTranslateConfigFn(raw, { locale });
    const context = { raw, locale, validation };
    if (hasStorageOnChanged && generation === configGeneration) {
      cachedValidatedContext = { generation, context };
    }
    return context;
  }

  async function resolveOptionsRequestLocale(message) {
    if (
      message &&
      "locale" in message &&
      message.locale !== undefined &&
      typeof message.targetLang === "string" &&
      message.targetLang.trim()
    ) {
      return {
        targetLang: message.targetLang,
        locale: normalizeUiLocale(message.locale),
      };
    }
    const raw = await getRawConfig();
    const config = normalizeConfigFn(raw);
    const targetLang =
      typeof message?.targetLang === "string" && message.targetLang.trim()
        ? message.targetLang
        : config.targetLang;
    const locale =
      message && "locale" in message && message.locale !== undefined
        ? normalizeUiLocale(message.locale)
        : resolveUiLocale(targetLang);
    return { targetLang, locale };
  }

  async function hasMissingHostPermissions() {
    const permissions = adapter.permissions;
    if (!permissions || typeof permissions.contains !== "function") {
      return false;
    }
    const origins = permissions.requiredOrigins;
    if (!Array.isArray(origins) || origins.length === 0) return false;
    try {
      return !(await permissions.contains(origins));
    } catch {
      return false;
    }
  }

  function permissionRequiredPayload(locale) {
    return {
      ok: false,
      code: "PERMISSION_REQUIRED",
      error: formatErrorMessage(locale, "hostPermissionMissing"),
    };
  }

  async function resolveNetworkFailure(result, locale) {
    if (
      result &&
      !result.ok &&
      isNetworkFailureCode(result.code) &&
      (await hasMissingHostPermissions())
    ) {
      return permissionRequiredPayload(locale);
    }
    return result;
  }

  async function runNetworkAction(invoke, locale) {
    let result;
    try {
      result = await invoke();
    } catch (err) {
      if (isNetworkException(err) && (await hasMissingHostPermissions())) {
        return permissionRequiredPayload(locale);
      }
      throw err;
    }
    return resolveNetworkFailure(result, locale);
  }

  async function setupMenus() {
    let locale = DEFAULT_UI_LOCALE;
    let ttsEnabled = false;
    try {
      const config = normalizeConfigFn(await getRawConfig());
      locale = resolveUiLocale(config.targetLang);
      ttsEnabled = Boolean(config.ttsEnabled);
    } catch {
      locale = DEFAULT_UI_LOCALE;
      ttsEnabled = false;
    }
    const uiCopy = getChromeUiMessages(locale);
    await adapter.contextMenus.setup(buildMenuItems(locale, { ttsEnabled }));
    if (typeof adapter.ui.setActionTitle === "function") {
      try {
        await adapter.ui.setActionTitle(uiCopy.actionTitle);
      } catch {
        // Ignore action title update failures.
      }
    }
  }

  async function syncBrowserUiLocale(locale) {
    const uiCopy = getChromeUiMessages(locale);
    let ttsEnabled = false;
    try {
      ttsEnabled = Boolean(normalizeConfigFn(await getRawConfig()).ttsEnabled);
    } catch {
      ttsEnabled = false;
    }
    let needsRebuild = false;
    if (typeof adapter.contextMenus.update === "function") {
      try {
        await adapter.contextMenus.update(CONTEXT_MENU_IDS.TOGGLE, {
          title: uiCopy.contextMenuToggle,
        });
        await adapter.contextMenus.update(
          CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
          {
            title: uiCopy.contextMenuTranslateSelection,
          },
        );
        if (ttsEnabled) {
          await adapter.contextMenus.update(CONTEXT_MENU_IDS.SPEAK_SELECTION, {
            title: uiCopy.contextMenuSpeakSelection,
          });
        }
      } catch {
        needsRebuild = true;
      }
    }
    if (needsRebuild) {
      await setupMenus();
      return;
    }
    if (typeof adapter.ui.setActionTitle === "function") {
      try {
        await adapter.ui.setActionTitle(uiCopy.actionTitle);
      } catch {
        // Ignore action title update failures.
      }
    }
  }

  function handleStorageChange(changes) {
    if (!changes || typeof changes !== "object") return;
    if (
      Object.keys(changes).some((key) => Object.hasOwn(DEFAULT_CONFIG, key))
    ) {
      configGeneration += 1;
      cachedRawConfig = null;
      cachedValidatedContext = null;
    }
    if (Object.hasOwn(changes, "ttsEnabled")) {
      void setupMenus();
    } else if (Object.hasOwn(changes, "targetLang")) {
      const nextLocale = resolveUiLocale(changes.targetLang?.newValue);
      void syncBrowserUiLocale(nextLocale);
    }
  }

  return {
    hasStorageOnChanged,
    getCachedRawConfig: () => cachedRawConfig,
    getRawConfig,
    resolveValidatedTranslateContext,
    resolveOptionsRequestLocale,
    hasMissingHostPermissions,
    runNetworkAction,
    setupMenus,
    handleStorageChange,
  };
}
