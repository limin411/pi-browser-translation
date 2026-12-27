import { assertBrowserAdapter } from "./adapter.js";
import { getChromeUiMessages } from "./i18n-browser-ui.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import { normalizeUiLocale, resolveUiLocale } from "./i18n-runtime.js";
import { fetchProviderModels } from "./model-discovery.js";
import { createPersistentCache } from "./persistent-cache.js";
import { createPiAiTranslator } from "./pi-ai-client.js";
import {
  DEFAULT_CONFIG,
  DEFAULT_TTS_CACHE_CAPACITY,
  MESSAGE_TYPES,
  normalizeConfig,
  PORT_NAMES,
  STREAM_EVENT_TYPES,
  validateTranslateConfig,
} from "./protocol.js";
import { createTranslatorService } from "./translator-service.js";
import { createTtsService } from "./tts-client.js";
import { createUsageTracker } from "./usage-tracker.js";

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

export function initBackgroundApp(adapter, deps = {}) {
  assertBrowserAdapter(adapter);

  const usageTracker =
    deps.usageTracker ?? createUsageTracker({ storage: adapter.storage });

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
        onUsage: (usage) => {
          void usageTracker.recordTranslationUsage(usage);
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

  const hasStorageOnChanged = typeof adapter.storage.onChanged === "function";
  let cachedRawConfig = null;

  async function getRawConfig() {
    if (hasStorageOnChanged && cachedRawConfig !== null) {
      return cachedRawConfig;
    }
    const raw = await adapter.storage.get(DEFAULT_CONFIG);
    if (hasStorageOnChanged) {
      cachedRawConfig =
        raw && typeof raw === "object" ? { ...raw } : { ...DEFAULT_CONFIG };
      return cachedRawConfig;
    }
    return raw;
  }

  async function resolveValidatedTranslateContext() {
    const raw = await getRawConfig();
    const locale = resolveUiLocale(normalizeConfig(raw).targetLang);
    const validation = validateTranslateConfig(raw, { locale });
    return { raw, locale, validation };
  }

  async function syncChromeUiLocale(locale) {
    const uiCopy = getChromeUiMessages(locale);
    let ttsEnabled = false;
    try {
      ttsEnabled = Boolean(normalizeConfig(await getRawConfig()).ttsEnabled);
    } catch {
      ttsEnabled = false;
    }
    if (typeof adapter.contextMenus.update === "function") {
      try {
        await adapter.contextMenus.update(CONTEXT_MENU_IDS.TOGGLE, {
          title: uiCopy.contextMenuToggle,
        });
      } catch {
        // Ignore context menu update failures before initial setup.
      }
      try {
        await adapter.contextMenus.update(
          CONTEXT_MENU_IDS.TRANSLATE_SELECTION,
          {
            title: uiCopy.contextMenuTranslateSelection,
          },
        );
      } catch {
        // Ignore context menu update failures before initial setup.
      }
      if (ttsEnabled) {
        try {
          await adapter.contextMenus.update(CONTEXT_MENU_IDS.SPEAK_SELECTION, {
            title: uiCopy.contextMenuSpeakSelection,
          });
        } catch {
          // Ignore context menu update failures before initial setup.
        }
      }
    }
    if (typeof adapter.ui.setActionTitle === "function") {
      try {
        await adapter.ui.setActionTitle(uiCopy.actionTitle);
      } catch {
        // Ignore action title update failures.
      }
    }
  }

  async function setupMenus() {
    let locale = DEFAULT_UI_LOCALE;
    let ttsEnabled = false;
    try {
      const config = normalizeConfig(await getRawConfig());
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

  const offInstalled = adapter.triggers.onInstalledOrStartup(() =>
    setupMenus(),
  );

  const offStorage = hasStorageOnChanged
    ? adapter.storage.onChanged((changes) => {
        if (!changes || typeof changes !== "object") return;
        if (
          Object.keys(changes).some((key) => Object.hasOwn(DEFAULT_CONFIG, key))
        ) {
          cachedRawConfig = null;
        }
        if (Object.hasOwn(changes, "ttsEnabled")) {
          void setupMenus();
        } else if (Object.hasOwn(changes, "targetLang")) {
          const nextLocale = resolveUiLocale(changes.targetLang?.newValue);
          void syncChromeUiLocale(nextLocale);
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

    if (menuId === CONTEXT_MENU_IDS.TOGGLE && tabId !== null) {
      await adapter.tabs.sendToTab(tabId, {
        type: MESSAGE_TYPES.TOGGLE_TRANSLATE,
      });
    } else if (
      menuId === CONTEXT_MENU_IDS.TRANSLATE_SELECTION &&
      tabId !== null
    ) {
      await adapter.tabs.sendToTab(tabId, {
        type: MESSAGE_TYPES.TRANSLATE_SELECTION,
        selectionText:
          typeof info?.selectionText === "string" ? info.selectionText : "",
      });
    } else if (menuId === CONTEXT_MENU_IDS.SPEAK_SELECTION && tabId !== null) {
      await adapter.tabs.sendToTab(tabId, {
        type: MESSAGE_TYPES.SPEAK_SELECTION,
        selectionText:
          typeof info?.selectionText === "string" ? info.selectionText : "",
      });
    }
  });

  const offMessage = adapter.messaging.onMessage(async (message) => {
    let errorLocale =
      message && "locale" in message && message.locale !== undefined
        ? normalizeUiLocale(message.locale)
        : DEFAULT_UI_LOCALE;
    try {
      const type = message?.type;

      if (type === MESSAGE_TYPES.TRANSLATE_BATCH) {
        const { locale: resolvedLocale, validation } =
          await resolveValidatedTranslateContext();
        errorLocale = resolvedLocale;
        if (!validation.ok) {
          return {
            ok: false,
            code: validation.code,
            error: validation.error,
          };
        }
        return await getTranslatorService().translateBatch({
          aiConfig: validation.aiConfig,
          targetLang: validation.config.targetLang,
          texts: message?.texts,
          locale: resolvedLocale,
        });
      }

      if (type === MESSAGE_TYPES.TRANSLATE_SELECTION_STUDY) {
        const { locale: resolvedLocale, validation } =
          await resolveValidatedTranslateContext();
        errorLocale = resolvedLocale;
        if (!validation.ok) {
          return {
            ok: false,
            code: validation.code,
            error: validation.error,
          };
        }
        return await getTranslatorService().translateStudy({
          aiConfig: validation.aiConfig,
          targetLang: validation.config.targetLang,
          text: message?.text,
          context: message?.context,
          locale: resolvedLocale,
        });
      }

      if (type === MESSAGE_TYPES.CACHE_LOOKUP) {
        const { locale: resolvedLocale, validation } =
          await resolveValidatedTranslateContext();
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
          locale: resolvedLocale,
        });
      }

      if (type === MESSAGE_TYPES.GET_CACHE_STATS) {
        return await getTranslatorService().getCacheStats();
      }

      if (type === MESSAGE_TYPES.CLEAR_CACHE) {
        const res = await getTranslatorService().clearCache();
        await getTtsService().clearCache();
        return res;
      }

      if (type === MESSAGE_TYPES.SPEAK_TEXT) {
        const raw = await getRawConfig();
        const config = normalizeConfig(raw);
        errorLocale = resolveUiLocale(config.targetLang);
        return await getTtsService().synthesize({
          ttsConfig: config,
          text: message?.text,
          locale: errorLocale,
          requireEnabled: true,
        });
      }

      if (type === MESSAGE_TYPES.TEST_TTS) {
        const raw = await getRawConfig();
        const config = normalizeConfig(raw);
        const targetLang =
          typeof message?.targetLang === "string" && message.targetLang.trim()
            ? message.targetLang
            : config.targetLang;
        errorLocale =
          message && "locale" in message && message.locale !== undefined
            ? normalizeUiLocale(message.locale)
            : resolveUiLocale(targetLang);
        return await getTtsService().synthesize({
          ttsConfig: message?.ttsConfig,
          text:
            typeof message?.text === "string" && message.text.trim()
              ? message.text
              : "Hello! Voice playback is ready.",
          locale: errorLocale,
          bypassCache: true,
          requireEnabled: false,
        });
      }

      if (type === MESSAGE_TYPES.GET_USAGE_STATS) {
        return await usageTracker.getStats();
      }

      if (type === MESSAGE_TYPES.CLEAR_USAGE_STATS) {
        return await usageTracker.clear();
      }

      if (type === MESSAGE_TYPES.TEST_CONNECTION) {
        const raw = await getRawConfig();
        const config = normalizeConfig(raw);
        const targetLang =
          typeof message?.targetLang === "string" && message.targetLang.trim()
            ? message.targetLang
            : config.targetLang;
        errorLocale =
          message && "locale" in message && message.locale !== undefined
            ? normalizeUiLocale(message.locale)
            : resolveUiLocale(targetLang);
        return await getTranslatorService().testConnection({
          aiConfig: message?.aiConfig,
          targetLang,
          locale: errorLocale,
        });
      }

      if (type === MESSAGE_TYPES.LIST_MODELS) {
        const raw = await getRawConfig();
        const config = normalizeConfig(raw);
        const targetLang =
          typeof message?.targetLang === "string" && message.targetLang.trim()
            ? message.targetLang
            : config.targetLang;
        errorLocale =
          message && "locale" in message && message.locale !== undefined
            ? normalizeUiLocale(message.locale)
            : resolveUiLocale(targetLang);
        const listModels =
          typeof deps.listModels === "function"
            ? deps.listModels
            : fetchProviderModels;
        return await listModels({
          aiConfig: message?.aiConfig,
          locale: errorLocale,
        });
      }

      if (type === MESSAGE_TYPES.OPEN_OPTIONS) {
        await adapter.ui.openOptionsPage();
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
            ? err.message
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

          const safePost = (payload) => {
            if (disconnected) return;
            try {
              port.postMessage(payload);
            } catch {
              disconnected = true;
            }
          };

          let offPortMessage = null;
          let offPortDisconnect = null;

          offPortDisconnect = port.onDisconnect?.(() => {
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
          });

          offPortMessage = port.onMessage?.(async (message) => {
            if (disconnected || !message) return;
            const requestId = message.requestId;
            if (requestId === undefined || requestId === null) return;

            const controller = new AbortController();
            activeControllers.set(requestId, controller);

            let resolvedLocale = DEFAULT_UI_LOCALE;
            try {
              const ctx = await resolveValidatedTranslateContext();
              if (disconnected) return;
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

              const result = await getTranslatorService().translateBatch({
                aiConfig: validation.aiConfig,
                targetLang: validation.config.targetLang,
                texts: message.texts,
                locale: resolvedLocale,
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

              if (disconnected) return;
              if (!result?.ok) {
                safePost({
                  requestId,
                  type: STREAM_EVENT_TYPES.ERROR,
                  code: result?.code || "UPSTREAM_ERROR",
                  error:
                    result?.error ||
                    formatErrorMessage(resolvedLocale, "translateFailed"),
                });
                return;
              }

              safePost({
                requestId,
                type: STREAM_EVENT_TYPES.DONE,
                meta: result.meta,
              });
            } catch (err) {
              safePost({
                requestId,
                type: STREAM_EVENT_TYPES.ERROR,
                code: "INTERNAL_ERROR",
                error:
                  err instanceof Error
                    ? err.message
                    : formatErrorMessage(resolvedLocale, "backgroundFailure"),
              });
            } finally {
              activeControllers.delete(requestId);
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
