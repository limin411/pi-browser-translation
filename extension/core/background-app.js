import { assertBrowserAdapter } from "./adapter.js";
import {
  buildMenuItems,
  CONTEXT_MENU_IDS,
  createConfigAndMenus,
} from "./background/config-and-menus.js";
import {
  collectSecrets,
  extractSenderOrigin,
  isTrustedOptionsSender,
  OPTIONS_ONLY_MESSAGE_TYPES,
  parseExtensionPageUrl,
} from "./background/sender-security.js";
import { attachStreamHandler } from "./background/stream-handler.js";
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
  DEFAULT_TTS_CACHE_CAPACITY,
  MESSAGE_TYPES,
  normalizeConfig,
  normalizeContentPrefs,
  PAGE_STATUS,
  redactErrorText,
  validateTranslateConfig,
} from "./protocol.js";
import { SELECTION_POPOVER_STYLES } from "./selection-popover-styles.js";
import { createTranslatorService } from "./translator-service.js";
import { createTtsService } from "./tts-client.js";
import { createUsageTracker } from "./usage-tracker.js";

const TTS_MAX_CACHE_BYTES = 64 * 1024 * 1024;

export { buildMenuItems, CONTEXT_MENU_IDS };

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

  const configAndMenus = createConfigAndMenus({
    adapter,
    normalizeConfigFn,
    validateTranslateConfigFn,
  });

  const {
    getRawConfig,
    resolveValidatedTranslateContext,
    resolveOptionsRequestLocale,
    hasMissingHostPermissions,
    runNetworkAction,
    setupMenus,
  } = configAndMenus;

  const offInstalled = adapter.triggers.onInstalledOrStartup(() =>
    setupMenus(),
  );

  const offStorage = configAndMenus.hasStorageOnChanged
    ? adapter.storage.onChanged(configAndMenus.handleStorageChange)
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
      outgoing = { type: MESSAGE_TYPES.TOGGLE_TRANSLATE };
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
    let knownSecrets = collectSecrets(
      configAndMenus.getCachedRawConfig(),
      message,
    );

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
          return { ok: false, code: validation.code, error: validation.error };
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
          return { ok: false, code: validation.code, error: validation.error };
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
          return { ok: false, code: validation.code, error: validation.error };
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
          return { ok: false, code: validation.code, error: validation.error };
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

  const offConnect = attachStreamHandler({
    adapter,
    configAndMenus,
    getTranslatorService,
  });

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
