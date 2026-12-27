import { assertBrowserAdapter } from "./adapter.js";
import {
  DEFAULT_UI_LOCALE,
  formatErrorMessage,
  normalizeUiLocale,
  resolveUiLocale,
} from "./i18n.js";
import { fetchProviderModels } from "./model-discovery.js";
import { createPersistentCache } from "./persistent-cache.js";
import { createPiAiTranslator } from "./pi-ai-client.js";
import {
  DEFAULT_CONFIG,
  MESSAGE_TYPES,
  normalizeConfig,
  PORT_NAMES,
  STREAM_EVENT_TYPES,
  validateTranslateConfig,
} from "./protocol.js";
import { createTranslatorService } from "./translator-service.js";

export const CONTEXT_MENU_IDS = Object.freeze({
  TOGGLE: "pi-trans-toggle",
});

const MENU_CONTEXTS = ["page", "selection", "link"];

export function buildMenuItems() {
  return [
    {
      id: CONTEXT_MENU_IDS.TOGGLE,
      title: "翻译/原文",
      contexts: [...MENU_CONTEXTS],
    },
  ];
}

export function initBackgroundApp(adapter, deps = {}) {
  assertBrowserAdapter(adapter);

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
      });
    }
    return serviceInstance;
  }

  async function setupMenus() {
    await adapter.contextMenus.setup(buildMenuItems());
  }

  const offInstalled = adapter.triggers.onInstalledOrStartup(() => setupMenus());

  const offAction = adapter.triggers.onActionClicked(() =>
    adapter.ui.openOptionsPage(),
  );

  const offMenuClicked = adapter.contextMenus.onClicked(async (info, tab) => {
    const menuId =
      typeof info === "string"
        ? info
        : info?.menuItemId ?? info?.id ?? info?.menuId;
    const tabId = tab && tab.id !== undefined && tab.id !== null ? tab.id : null;

    if (menuId === CONTEXT_MENU_IDS.TOGGLE && tabId !== null) {
      await adapter.tabs.sendToTab(tabId, {
        type: MESSAGE_TYPES.TOGGLE_TRANSLATE,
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
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
        const validation = validateTranslateConfig(raw);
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
        });
      }

      if (type === MESSAGE_TYPES.CACHE_LOOKUP) {
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
        const validation = validateTranslateConfig(raw);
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
        });
      }

      if (type === MESSAGE_TYPES.GET_CACHE_STATS) {
        return await getTranslatorService().getCacheStats();
      }

      if (type === MESSAGE_TYPES.CLEAR_CACHE) {
        return await getTranslatorService().clearCache();
      }

      if (type === MESSAGE_TYPES.TEST_CONNECTION) {
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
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
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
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

            try {
              const raw = await adapter.storage.get(DEFAULT_CONFIG);
              if (disconnected) return;
              const validation = validateTranslateConfig(raw);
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
              if (!result || !result.ok) {
                safePost({
                  requestId,
                  type: STREAM_EVENT_TYPES.ERROR,
                  code: result?.code || "UPSTREAM_ERROR",
                  error:
                    result?.error ||
                    formatErrorMessage(DEFAULT_UI_LOCALE, "translateFailed"),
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
                    : formatErrorMessage(DEFAULT_UI_LOCALE, "backgroundFailure"),
              });
            } finally {
              activeControllers.delete(requestId);
            }
          });
        })
      : null;

  const unsubscribers = [
    offInstalled,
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
