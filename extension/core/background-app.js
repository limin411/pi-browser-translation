import { assertBrowserAdapter } from "./adapter.js";
import { getChromeUiMessages } from "./i18n-browser-ui.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import {
  getContentMessages,
  normalizeUiLocale,
  resolveUiLocale,
} from "./i18n-runtime.js";
import { fetchProviderModels } from "./model-discovery.js";
import { createOfflineDictionary } from "./offline-dictionary.js";
import { createPersistentCache } from "./persistent-cache.js";
import { createPiAiTranslator } from "./pi-ai-client.js";
import {
  DEFAULT_CONFIG,
  DEFAULT_TTS_CACHE_CAPACITY,
  MESSAGE_TYPES,
  normalizeConfig,
  normalizeContentPrefs,
  PAGE_STATUS,
  PORT_NAMES,
  redactErrorText,
  STREAM_EVENT_TYPES,
  validateTranslateConfig,
} from "./protocol.js";
import { SELECTION_POPOVER_STYLES } from "./selection-popover-styles.js";
import { createTranslatorService } from "./translator-service.js";
import { createTtsService } from "./tts-client.js";
import { createUsageTracker } from "./usage-tracker.js";

const TTS_MAX_CACHE_BYTES = 64 * 1024 * 1024;

export const CONTEXT_MENU_IDS = Object.freeze({
  TOGGLE: "pi-trans-toggle",
  TRANSLATE_SELECTION: "pi-trans-selection",
  SPEAK_SELECTION: "pi-trans-speak-selection",
});

const NETWORK_ERROR_PATTERN =
  /\b(?:failed to fetch|fetch failed|networkerror|network error|load failed|network request failed)\b/i;

function isNetworkFailureCode(code) {
  return code === "NETWORK_ERROR" || code === "UPSTREAM_ERROR";
}

function isNetworkException(err) {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  if (err?.name === "TypeError" || err?.name === "NetworkError") return true;
  const message = err instanceof Error ? err.message : String(err);
  return NETWORK_ERROR_PATTERN.test(message);
}

const OPTIONS_ONLY_MESSAGE_TYPES = new Set([
  MESSAGE_TYPES.TEST_CONNECTION,
  MESSAGE_TYPES.LIST_MODELS,
  MESSAGE_TYPES.TEST_TTS,
  MESSAGE_TYPES.GET_CACHE_STATS,
  MESSAGE_TYPES.CLEAR_CACHE,
  MESSAGE_TYPES.GET_USAGE_STATS,
  MESSAGE_TYPES.CLEAR_USAGE_STATS,
]);

const EXTENSION_URL_PROTOCOLS = new Set([
  "chrome-extension:",
  "moz-extension:",
  "safari-web-extension:",
  "extension:",
  "ms-browser-extension:",
  "browser-extension:",
]);

function parseExtensionPageUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!EXTENSION_URL_PROTOCOLS.has(parsed.protocol) || !parsed.host) {
    return null;
  }
  return {
    protocol: parsed.protocol,
    host: parsed.host.toLowerCase(),
    pathname: parsed.pathname,
  };
}

function matchesExtensionPage(parsedUrl, expectedUrl) {
  return Boolean(
    parsedUrl &&
      expectedUrl &&
      parsedUrl.protocol === expectedUrl.protocol &&
      parsedUrl.host === expectedUrl.host &&
      parsedUrl.pathname === expectedUrl.pathname,
  );
}

function isTrustedOptionsSender(sender, expectedIdentity) {
  if (
    expectedIdentity.extensionId &&
    sender?.id != null &&
    String(sender.id) !== expectedIdentity.extensionId
  ) {
    return false;
  }
  const hasSenderUrl = typeof sender?.url === "string" && sender.url.length > 0;
  if (!sender?.tab) {
    if (!hasSenderUrl) return true;
    const parsedSenderUrl = parseExtensionPageUrl(sender.url);
    if (!parsedSenderUrl) return false;
    if (!expectedIdentity.optionsUrl) return true;
    return matchesExtensionPage(parsedSenderUrl, expectedIdentity.optionsUrl);
  }
  if (!expectedIdentity.optionsUrl) return false;
  if (sender.frameId !== undefined && sender.frameId !== 0) return false;
  const rawCandidateUrl = hasSenderUrl
    ? sender.url
    : typeof sender.tab?.url === "string"
      ? sender.tab.url
      : "";
  const candidateUrl = parseExtensionPageUrl(rawCandidateUrl);
  return matchesExtensionPage(candidateUrl, expectedIdentity.optionsUrl);
}

function extractSenderOrigin(sender) {
  const rawUrl =
    (typeof sender?.url === "string" && sender.url) ||
    (typeof sender?.tab?.url === "string" && sender.tab.url) ||
    "";
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed sender URLs.
  }
  return "";
}

function collectSecrets(rawConfig, message) {
  const secrets = [];
  if (typeof rawConfig?.apiKey === "string" && rawConfig.apiKey) {
    secrets.push(rawConfig.apiKey);
  }
  if (typeof rawConfig?.ttsApiKey === "string" && rawConfig.ttsApiKey) {
    secrets.push(rawConfig.ttsApiKey);
  }
  if (
    typeof message?.aiConfig?.apiKey === "string" &&
    message.aiConfig.apiKey
  ) {
    secrets.push(message.aiConfig.apiKey);
  }
  if (
    typeof message?.ttsConfig?.ttsApiKey === "string" &&
    message.ttsConfig.ttsApiKey
  ) {
    secrets.push(message.ttsConfig.ttsApiKey);
  }
  return secrets;
}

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

export function initBackgroundApp(adapter, deps = {}) {
  assertBrowserAdapter(adapter);

  const expectedOptionsIdentity = {
    extensionId:
      typeof adapter.meta?.extensionId === "string"
        ? adapter.meta.extensionId
        : "",
    optionsUrl: parseExtensionPageUrl(adapter.meta?.optionsUrl),
  };

  const usageTracker =
    deps.usageTracker ?? createUsageTracker({ storage: adapter.storage });

  const dictionary =
    "dictionary" in deps
      ? deps.dictionary
      : createOfflineDictionary({
          fetchText:
            typeof deps.fetchDictionaryText === "function"
              ? deps.fetchDictionaryText
              : typeof adapter.assets?.fetchText === "function"
                ? (relativePath) => adapter.assets.fetchText(relativePath)
                : undefined,
        });

  let serviceInstance = deps.translatorService ?? null;
  function getTranslatorService() {
    if (!serviceInstance) {
      const translator = deps.translator ?? createPiAiTranslator();
      const persistentCache =
        "persistentCache" in deps
          ? deps.persistentCache
          : createPersistentCache();
      serviceInstance = createTranslatorService({
        translator,
        persistentCache,
        dictionary,
        onUsage: (usage) => {
          void Promise.resolve(
            usageTracker.recordTranslationUsage(usage),
          ).catch(() => {});
        },
      });
    }
    return serviceInstance;
  }

  let ttsServiceInstance = deps.ttsService ?? null;
  function getTtsService() {
    if (!ttsServiceInstance) {
      const persistentCache =
        "ttsPersistentCache" in deps
          ? deps.ttsPersistentCache
          : createPersistentCache({
              dbName: "pi-browser-translation-tts-cache",
              storeName: "audio",
              capacity: DEFAULT_TTS_CACHE_CAPACITY,
              maxBytes: TTS_MAX_CACHE_BYTES,
              pruneInterval: 1,
            });
      ttsServiceInstance = createTtsService({
        persistentCache,
        ...(typeof deps.ttsFetch === "function"
          ? { fetch: deps.ttsFetch }
          : {}),
      });
    }
    return ttsServiceInstance;
  }

  const normalizeConfigFn =
    typeof deps.normalizeConfig === "function"
      ? deps.normalizeConfig
      : normalizeConfig;
  const validateTranslateConfigFn =
    typeof deps.validateTranslateConfig === "function"
      ? deps.validateTranslateConfig
      : validateTranslateConfig;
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

  const offInstalled = adapter.triggers.onInstalledOrStartup(() =>
    setupMenus(),
  );

  const offStorage = hasStorageOnChanged
    ? adapter.storage.onChanged((changes) => {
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
      })
    : null;

  const offAction = adapter.triggers.onActionClicked(() =>
    adapter.ui.openOptionsPage(),
  );

  const offMenuClicked = adapter.contextMenus.onClicked(async (info, tab) => {
    const menuId =
      typeof info === "string"
        ? info
        : (info?.menuItemId ?? info?.id ?? info?.menuId);
    const tabId =
      tab && tab.id !== undefined && tab.id !== null ? tab.id : null;
    if (tabId === null) return;

    let outgoing = null;
    if (menuId === CONTEXT_MENU_IDS.TOGGLE) {
      outgoing = {
        type: MESSAGE_TYPES.TOGGLE_TRANSLATE,
      };
    } else if (menuId === CONTEXT_MENU_IDS.TRANSLATE_SELECTION) {
      outgoing = {
        type: MESSAGE_TYPES.TRANSLATE_SELECTION,
        selectionText:
          typeof info?.selectionText === "string" ? info.selectionText : "",
      };
    } else if (menuId === CONTEXT_MENU_IDS.SPEAK_SELECTION) {
      outgoing = {
        type: MESSAGE_TYPES.SPEAK_SELECTION,
        selectionText:
          typeof info?.selectionText === "string" ? info.selectionText : "",
      };
    }
    if (!outgoing) return;

    const delivered = await adapter.tabs.sendToTab(tabId, outgoing);
    if (
      delivered === false &&
      typeof tab?.url === "string" &&
      /^https?:\/\//i.test(tab.url) &&
      (await hasMissingHostPermissions())
    ) {
      await adapter.ui.openOptionsPage();
    }
  });

  const offMessage = adapter.messaging.onMessage(async (message, sender) => {
    let errorLocale =
      message && "locale" in message && message.locale !== undefined
        ? normalizeUiLocale(message.locale)
        : DEFAULT_UI_LOCALE;
    const senderOrigin = extractSenderOrigin(sender);
    let knownSecrets = collectSecrets(cachedRawConfig, message);

    try {
      const type = message?.type;

      if (type === MESSAGE_TYPES.GET_CONTENT_COPY) {
        const requested =
          typeof message?.locale === "string" ? message.locale : "";
        let locale = requested
          ? normalizeUiLocale(requested)
          : DEFAULT_UI_LOCALE;
        if (!requested) {
          try {
            const raw = await getRawConfig();
            locale = resolveUiLocale(normalizeConfigFn(raw).targetLang);
          } catch {
            locale = DEFAULT_UI_LOCALE;
          }
        }
        return {
          ok: true,
          messages: getContentMessages(locale),
          styles: SELECTION_POPOVER_STYLES,
        };
      }

      if (
        OPTIONS_ONLY_MESSAGE_TYPES.has(type) &&
        !isTrustedOptionsSender(sender, expectedOptionsIdentity)
      ) {
        return {
          ok: false,
          code: "FORBIDDEN",
          error: formatErrorMessage(errorLocale, "forbiddenRequest"),
        };
      }

      if (type === MESSAGE_TYPES.TRANSLATE_BATCH) {
        const {
          raw,
          locale: resolvedLocale,
          validation,
        } = await resolveValidatedTranslateContext();
        knownSecrets = collectSecrets(raw, message);
        errorLocale = resolvedLocale;
        if (!validation.ok) {
          return {
            ok: false,
            code: validation.code,
            error: validation.error,
          };
        }
        return await runNetworkAction(
          () =>
            getTranslatorService().translateBatch({
              aiConfig: validation.aiConfig,
              targetLang: validation.config.targetLang,
              texts: message?.texts,
              origin: senderOrigin,
              locale: resolvedLocale,
              dictionaryEnabled:
                message?.skipDictionary === true
                  ? false
                  : validation.config.dictionaryEnabled,
            }),
          resolvedLocale,
        );
      }

      if (type === MESSAGE_TYPES.SAVE_SELECTION_POPUP_SIZE) {
        const hasChatWidth = message?.chatWidth != null;
        const prefs = normalizeContentPrefs({
          selectionPopupWidth: message?.width,
          selectionPopupHeight: message?.height,
          ...(hasChatWidth ? { selectionChatWidth: message.chatWidth } : {}),
        });
        const next = {
          selectionPopupWidth: prefs.selectionPopupWidth,
          selectionPopupHeight: prefs.selectionPopupHeight,
          ...(hasChatWidth
            ? { selectionChatWidth: prefs.selectionChatWidth }
            : {}),
        };
        await adapter.storage.set(next);
        return { ok: true, ...next };
      }

      if (type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
        const {
          raw,
          locale: resolvedLocale,
          validation,
        } = await resolveValidatedTranslateContext();
        knownSecrets = collectSecrets(raw, message);
        errorLocale = resolvedLocale;
        if (!validation.ok) {
          return {
            ok: false,
            code: validation.code,
            error: validation.error,
          };
        }
        return await runNetworkAction(
          () =>
            getTranslatorService().translateStudy({
              aiConfig: validation.aiConfig,
              targetLang: validation.config.targetLang,
              text: message?.text,
              context: message?.context,
              origin: senderOrigin,
              locale: resolvedLocale,
            }),
          resolvedLocale,
        );
      }

      if (type === MESSAGE_TYPES.FOLLOW_UP_STUDY) {
        const {
          raw,
          locale: resolvedLocale,
          validation,
        } = await resolveValidatedTranslateContext();
        knownSecrets = collectSecrets(raw, message);
        errorLocale = resolvedLocale;
        if (!validation.ok) {
          return {
            ok: false,
            code: validation.code,
            error: validation.error,
          };
        }
        return await runNetworkAction(
          () =>
            getTranslatorService().translateStudyFollowUp({
              aiConfig: validation.aiConfig,
              targetLang: validation.config.targetLang,
              text: message?.text,
              context: message?.context,
              translation: message?.translation,
              study: message?.study,
              history: message?.history,
              question: message?.question,
              origin: senderOrigin,
              locale: resolvedLocale,
            }),
          resolvedLocale,
        );
      }

      if (type === MESSAGE_TYPES.CACHE_LOOKUP) {
        const {
          raw,
          locale: resolvedLocale,
          validation,
        } = await resolveValidatedTranslateContext();
        knownSecrets = collectSecrets(raw, message);
        errorLocale = resolvedLocale;
        if (!validation.ok) {
          return {
            ok: false,
            code: validation.code,
            error: validation.error,
          };
        }
        return await getTranslatorService().lookupCache({
          aiConfig: validation.aiConfig,
          targetLang: validation.config.targetLang,
          texts: message?.texts,
          origin: senderOrigin,
          locale: resolvedLocale,
          dictionaryEnabled: validation.config.dictionaryEnabled,
        });
      }

      if (type === MESSAGE_TYPES.GET_CACHE_STATS) {
        const stats = await getTranslatorService().getCacheStats();
        let ttsMemoryCount = 0;
        let ttsPersistentCount = 0;
        let ttsPersistentCapacity = 0;
        if (ttsServiceInstance) {
          ttsMemoryCount = ttsServiceInstance.cache?.size ?? 0;
          ttsPersistentCapacity =
            ttsServiceInstance.persistentCache?.capacity ?? 0;
          if (ttsServiceInstance.persistentCache?.available) {
            try {
              ttsPersistentCount =
                await ttsServiceInstance.persistentCache.count();
            } catch {
              ttsPersistentCount = 0;
            }
          }
        }
        return {
          ...stats,
          ttsMemoryCount,
          ttsPersistentCount,
          ttsPersistentCapacity,
        };
      }

      if (type === MESSAGE_TYPES.CLEAR_CACHE) {
        const res = await getTranslatorService().clearCache();
        await getTtsService().clearCache();
        return {
          ...res,
          ttsMemoryCount: 0,
          ttsPersistentCount: 0,
        };
      }

      if (type === MESSAGE_TYPES.SPEAK_TEXT) {
        const raw = await getRawConfig();
        knownSecrets = collectSecrets(raw, message);
        const config = normalizeConfigFn(raw);
        errorLocale = resolveUiLocale(config.targetLang);
        return await runNetworkAction(
          () =>
            getTtsService().synthesize({
              ttsConfig: config,
              text: message?.text,
              locale: errorLocale,
              requireEnabled: true,
            }),
          errorLocale,
        );
      }

      if (type === MESSAGE_TYPES.TEST_TTS) {
        const { locale } = await resolveOptionsRequestLocale(message);
        errorLocale = locale;
        return await runNetworkAction(
          () =>
            getTtsService().synthesize({
              ttsConfig: message?.ttsConfig,
              text:
                typeof message?.text === "string" && message.text.trim()
                  ? message.text
                  : formatErrorMessage(errorLocale, "ttsTestPhrase"),
              locale: errorLocale,
              bypassCache: true,
              requireEnabled: false,
            }),
          errorLocale,
        );
      }

      if (type === MESSAGE_TYPES.GET_USAGE_STATS) {
        return await usageTracker.getStats();
      }

      if (type === MESSAGE_TYPES.CLEAR_USAGE_STATS) {
        return await usageTracker.clear();
      }

      if (type === MESSAGE_TYPES.TEST_CONNECTION) {
        const { targetLang, locale } =
          await resolveOptionsRequestLocale(message);
        errorLocale = locale;
        return await runNetworkAction(
          () =>
            getTranslatorService().testConnection({
              aiConfig: message?.aiConfig,
              targetLang,
              locale: errorLocale,
            }),
          errorLocale,
        );
      }

      if (type === MESSAGE_TYPES.LIST_MODELS) {
        const { locale } = await resolveOptionsRequestLocale(message);
        errorLocale = locale;
        const listModels =
          typeof deps.listModels === "function"
            ? deps.listModels
            : fetchProviderModels;
        return await runNetworkAction(
          () =>
            listModels({
              aiConfig: message?.aiConfig,
              locale: errorLocale,
            }),
          errorLocale,
        );
      }

      if (type === MESSAGE_TYPES.OPEN_OPTIONS) {
        await adapter.ui.openOptionsPage();
        return { ok: true };
      }

      if (type === MESSAGE_TYPES.REPORT_PAGE_STATUS) {
        const tabId = sender?.tab?.id;
        if (tabId === undefined || tabId === null) return { ok: true };
        const status =
          typeof message?.status === "string" ? message.status : "";
        const badge =
          status === PAGE_STATUS.BUSY
            ? { text: "…", color: "#2563eb" }
            : status === PAGE_STATUS.DONE
              ? { text: "✓", color: "#16a34a" }
              : status === PAGE_STATUS.ERROR
                ? { text: "!", color: "#dc2626" }
                : { text: "" };
        if (typeof adapter.ui?.setBadge === "function") {
          try {
            await adapter.ui.setBadge(tabId, badge);
          } catch {
            // Ignore badge update failures.
          }
        }
        return { ok: true };
      }

      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(errorLocale, "unknownMessageType"),
      };
    } catch (err) {
      return {
        ok: false,
        code: "INTERNAL_ERROR",
        error:
          err instanceof Error
            ? redactErrorText(err.message, knownSecrets)
            : formatErrorMessage(errorLocale, "backgroundFailure"),
      };
    }
  });

  const offConnect =
    typeof adapter.messaging.onConnect === "function"
      ? adapter.messaging.onConnect((port) => {
          if (!port || port.name !== PORT_NAMES.TRANSLATE_STREAM) return;
          let disconnected = false;
          const activeControllers = new Map();
          const portOrigin = extractSenderOrigin(port.sender);
          let offPortMessage = null;
          let offPortDisconnect = null;

          const teardownPort = () => {
            if (disconnected) return;
            disconnected = true;
            for (const controller of activeControllers.values()) {
              try {
                controller.abort();
              } catch {
                // Ignore abort errors.
              }
            }
            activeControllers.clear();
            try {
              offPortMessage?.();
            } catch {
              // Ignore cleanup failures.
            }
            try {
              offPortDisconnect?.();
            } catch {
              // Ignore cleanup failures.
            }
          };

          const safePost = (payload) => {
            if (disconnected) return;
            try {
              port.postMessage(payload);
            } catch {
              teardownPort();
            }
          };

          offPortDisconnect = port.onDisconnect?.(teardownPort);

          offPortMessage = port.onMessage?.(async (message) => {
            if (disconnected || !message) return;
            const requestId = message.requestId;
            if (requestId === undefined || requestId === null) return;

            // Abort any superseded controller sharing the same requestId.
            const previous = activeControllers.get(requestId);
            if (previous) {
              try {
                previous.abort();
              } catch {
                // Ignore abort error.
              }
            }
            const controller = new AbortController();
            activeControllers.set(requestId, controller);

            let resolvedLocale = DEFAULT_UI_LOCALE;
            let knownSecrets = collectSecrets(cachedRawConfig, message);
            try {
              const ctx = await resolveValidatedTranslateContext();
              if (disconnected || controller.signal.aborted) return;
              knownSecrets = collectSecrets(ctx.raw, message);
              resolvedLocale = ctx.locale;
              const validation = ctx.validation;
              if (!validation.ok) {
                safePost({
                  requestId,
                  type: STREAM_EVENT_TYPES.ERROR,
                  code: validation.code,
                  error: validation.error,
                });
                return;
              }

              const isFollowUp = message.type === MESSAGE_TYPES.FOLLOW_UP_STUDY;
              const result = isFollowUp
                ? await getTranslatorService().translateStudyFollowUp({
                    aiConfig: validation.aiConfig,
                    targetLang: validation.config.targetLang,
                    text: message?.text,
                    context: message?.context,
                    translation: message?.translation,
                    study: message?.study,
                    history: message?.history,
                    question: message?.question,
                    origin: portOrigin,
                    locale: resolvedLocale,
                    signal: controller.signal,
                    onProgress: (event) => {
                      if (disconnected || controller.signal.aborted) return;
                      safePost({
                        requestId,
                        type: STREAM_EVENT_TYPES.STATUS,
                        ...event,
                      });
                    },
                  })
                : await getTranslatorService().translateBatch({
                    aiConfig: validation.aiConfig,
                    targetLang: validation.config.targetLang,
                    texts: message.texts,
                    origin: portOrigin,
                    locale: resolvedLocale,
                    dictionaryEnabled: validation.config.dictionaryEnabled,
                    signal: controller.signal,
                    onItem: ({ index, text, cacheHit }) => {
                      safePost({
                        requestId,
                        type: STREAM_EVENT_TYPES.ITEM,
                        index,
                        text,
                        cacheHit,
                      });
                    },
                  });

              if (disconnected || controller.signal.aborted) return;
              if (!result?.ok) {
                let code = result?.code || "UPSTREAM_ERROR";
                let error =
                  result?.error ||
                  formatErrorMessage(resolvedLocale, "translateFailed");
                if (
                  isNetworkFailureCode(code) &&
                  (await hasMissingHostPermissions())
                ) {
                  if (disconnected || controller.signal.aborted) return;
                  code = "PERMISSION_REQUIRED";
                  error = formatErrorMessage(
                    resolvedLocale,
                    "hostPermissionMissing",
                  );
                }
                safePost({
                  requestId,
                  type: STREAM_EVENT_TYPES.ERROR,
                  code,
                  error,
                });
                return;
              }

              safePost(
                isFollowUp
                  ? {
                      requestId,
                      type: STREAM_EVENT_TYPES.DONE,
                      answer: result.answer,
                      webSearch: result.webSearch ?? null,
                    }
                  : {
                      requestId,
                      type: STREAM_EVENT_TYPES.DONE,
                      meta: result.meta,
                    },
              );
            } catch (err) {
              let code = "INTERNAL_ERROR";
              let error =
                err instanceof Error
                  ? redactErrorText(err.message, knownSecrets)
                  : formatErrorMessage(resolvedLocale, "backgroundFailure");
              if (
                isNetworkException(err) &&
                (await hasMissingHostPermissions()) &&
                !disconnected &&
                !controller.signal.aborted
              ) {
                code = "PERMISSION_REQUIRED";
                error = formatErrorMessage(
                  resolvedLocale,
                  "hostPermissionMissing",
                );
              }
              safePost({
                requestId,
                type: STREAM_EVENT_TYPES.ERROR,
                code,
                error,
              });
            } finally {
              if (activeControllers.get(requestId) === controller) {
                activeControllers.delete(requestId);
              }
            }
          });
        })
      : null;

  const unsubscribers = [
    offInstalled,
    offStorage,
    offAction,
    offMenuClicked,
    offMessage,
    offConnect,
  ].filter((fn) => typeof fn === "function");

  function destroy() {
    for (const unsubscribe of unsubscribers.splice(0)) {
      try {
        unsubscribe();
      } catch {
        // Ignore teardown failures.
      }
    }
  }

  return {
    setupMenus,
    getTranslatorService,
    destroy,
  };
}
