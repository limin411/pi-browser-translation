import { assertBrowserAdapter } from "./adapter.js";
import { createPiAiTranslator } from "./pi-ai-client.js";
import {
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  MESSAGE_TYPES,
  normalizeConfig,
  validateTranslateConfig,
} from "./protocol.js";
import { createTranslatorService } from "./translator-service.js";

export const CONTEXT_MENU_IDS = Object.freeze({
  ROOT: "pi-trans-root",
  TOGGLE: "pi-trans-toggle",
  SEP_1: "pi-trans-sep-1",
  MODE_BILINGUAL: "pi-trans-mode-bilingual",
  MODE_REPLACE: "pi-trans-mode-replace",
  SEP_2: "pi-trans-sep-2",
  OPEN_OPTIONS: "pi-trans-open-options",
});

const MENU_CONTEXTS = ["page", "selection", "link"];

export function buildMenuItems(config) {
  const normalized = normalizeConfig(config);
  return [
    {
      id: CONTEXT_MENU_IDS.ROOT,
      title: "Pi 网页翻译",
      contexts: [...MENU_CONTEXTS],
    },
    {
      id: CONTEXT_MENU_IDS.TOGGLE,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: "开启 / 隐藏当前页翻译",
      contexts: [...MENU_CONTEXTS],
    },
    {
      id: CONTEXT_MENU_IDS.SEP_1,
      parentId: CONTEXT_MENU_IDS.ROOT,
      type: "separator",
      contexts: [...MENU_CONTEXTS],
    },
    {
      id: CONTEXT_MENU_IDS.MODE_BILINGUAL,
      parentId: CONTEXT_MENU_IDS.ROOT,
      type: "radio",
      title: "双语对照",
      checked: normalized.displayMode !== DISPLAY_MODES.REPLACE,
      contexts: [...MENU_CONTEXTS],
    },
    {
      id: CONTEXT_MENU_IDS.MODE_REPLACE,
      parentId: CONTEXT_MENU_IDS.ROOT,
      type: "radio",
      title: "仅译文（覆盖原文）",
      checked: normalized.displayMode === DISPLAY_MODES.REPLACE,
      contexts: [...MENU_CONTEXTS],
    },
    {
      id: CONTEXT_MENU_IDS.SEP_2,
      parentId: CONTEXT_MENU_IDS.ROOT,
      type: "separator",
      contexts: [...MENU_CONTEXTS],
    },
    {
      id: CONTEXT_MENU_IDS.OPEN_OPTIONS,
      parentId: CONTEXT_MENU_IDS.ROOT,
      title: "打开翻译设置…",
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
    const raw = await adapter.storage.get(DEFAULT_CONFIG);
    const config = normalizeConfig(raw);
    await adapter.contextMenus.setup(buildMenuItems(config));
    return config;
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

    if (menuId === CONTEXT_MENU_IDS.TOGGLE) {
      if (tabId !== null) {
        await adapter.tabs.sendToTab(tabId, {
          type: MESSAGE_TYPES.TOGGLE_TRANSLATE,
        });
      }
      return;
    }

    if (
      menuId === CONTEXT_MENU_IDS.MODE_BILINGUAL ||
      menuId === CONTEXT_MENU_IDS.MODE_REPLACE
    ) {
      const displayMode =
        menuId === CONTEXT_MENU_IDS.MODE_REPLACE
          ? DISPLAY_MODES.REPLACE
          : DISPLAY_MODES.BILINGUAL;
      await adapter.storage.set({ displayMode });
      if (tabId !== null) {
        await adapter.tabs.sendToTab(tabId, {
          type: MESSAGE_TYPES.SET_DISPLAY_MODE,
          displayMode,
          ensureEnabled: true,
        });
      }
      return;
    }

    if (menuId === CONTEXT_MENU_IDS.OPEN_OPTIONS) {
      await adapter.ui.openOptionsPage();
    }
  });

  const offStorageChanged = adapter.storage.onChanged(async (changes) => {
    if (!changes || typeof changes !== "object") return;
    if (Object.prototype.hasOwnProperty.call(changes, "displayMode")) {
      const next = normalizeConfig({
        displayMode: changes.displayMode?.newValue,
      }).displayMode;
      await Promise.all([
        adapter.contextMenus.update(CONTEXT_MENU_IDS.MODE_BILINGUAL, {
          checked: next !== DISPLAY_MODES.REPLACE,
        }),
        adapter.contextMenus.update(CONTEXT_MENU_IDS.MODE_REPLACE, {
          checked: next === DISPLAY_MODES.REPLACE,
        }),
      ]);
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
    offStorageChanged,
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
