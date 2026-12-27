import { assertBrowserAdapter } from "./adapter.js";
import { createPiAiTranslator } from "./pi-ai-client.js";
import {
  DEFAULT_CONFIG,
  MESSAGE_TYPES,
  normalizeConfig,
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
      serviceInstance = createTranslatorService({ translator });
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

      if (type === MESSAGE_TYPES.TEST_CONNECTION) {
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
        const config = normalizeConfig(raw);
        const targetLang =
          typeof message?.targetLang === "string" && message.targetLang.trim()
            ? message.targetLang
            : config.targetLang;
        return await getTranslatorService().testConnection({
          aiConfig: message?.aiConfig,
          targetLang,
        });
      }

      if (type === MESSAGE_TYPES.OPEN_OPTIONS) {
        await adapter.ui.openOptionsPage();
        return { ok: true };
      }

      return {
        ok: false,
        code: "BAD_REQUEST",
        error: "未知的消息类型",
      };
    } catch (err) {
      return {
        ok: false,
        code: "INTERNAL_ERROR",
        error: err instanceof Error ? err.message : "后台处理失败",
      };
    }
  });

  const unsubscribers = [
    offInstalled,
    offAction,
    offMenuClicked,
    offMessage,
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
