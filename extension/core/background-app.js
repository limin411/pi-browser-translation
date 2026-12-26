import { assertBrowserAdapter } from "./adapter.js";
import {
  BRIDGE_HEADER,
  DEFAULT_CONFIG,
  DISPLAY_MODES,
  MESSAGE_TYPES,
  normalizeConfig,
  validateTranslateConfig,
} from "./protocol.js";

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

function buildMenuItems(config) {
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

function resolvePort(override, fallback) {
  if (
    typeof override === "number" &&
    Number.isInteger(override) &&
    override >= 1024 &&
    override <= 65535
  ) {
    return override;
  }
  return fallback;
}

async function parseResponseBody(response) {
  try {
    if (typeof response?.text === "function") {
      const text = await response.text();
      if (!text) return { parsed: null, parseError: false };
      try {
        return { parsed: JSON.parse(text), parseError: false };
      } catch {
        return { parsed: null, parseError: true };
      }
    }
    if (typeof response?.json === "function") {
      const parsed = await response.json();
      return { parsed, parseError: false };
    }
  } catch {
    return { parsed: null, parseError: true };
  }
  return { parsed: null, parseError: false };
}

function isResponseOk(response) {
  if (typeof response?.ok === "boolean") return response.ok;
  if (typeof response?.status === "number") {
    return response.status >= 200 && response.status < 300;
  }
  return true;
}

export function initBackgroundApp(adapter, deps = {}) {
  assertBrowserAdapter(adapter);
  const fetchImpl =
    deps.fetch ?? ((...args) => globalThis.fetch(...args));

  async function fetchJson(url, init) {
    let response;
    try {
      response = await fetchImpl(url, init);
    } catch {
      return {
        ok: false,
        code: "BRIDGE_UNREACHABLE",
        error:
          "无法连接本地桥接服务，请确认已启动 launchd 桥接（端口配置是否正确）",
        status: 0,
        networkError: true,
      };
    }

    const status =
      typeof response?.status === "number" ? response.status : 0;
    const { parsed, parseError } = await parseResponseBody(response);

    if (!isResponseOk(response)) {
      const data =
        parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? parsed
          : {};
      let code = typeof data.code === "string" ? data.code : "";
      if (!code) {
        if (status === 403) code = "ORIGIN_DENIED";
        else if (status === 504) code = "TIMEOUT";
        else code = "UPSTREAM_ERROR";
      }
      const error =
        typeof data.error === "string" && data.error
          ? data.error
          : `本地桥接服务返回错误（HTTP ${status || "未知"}）`;
      return { ok: false, status, code, error };
    }

    if (parseError) {
      return {
        ok: false,
        status,
        code: "UPSTREAM_ERROR",
        error: "本地桥接响应格式无效",
      };
    }

    return { ok: true, status, data: parsed };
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
    if (
      !changes ||
      !Object.prototype.hasOwnProperty.call(changes, "displayMode")
    ) {
      return;
    }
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
  });

  const offMessage = adapter.messaging.onMessage(async (message) => {
    try {
      const type = message?.type;

      if (type === MESSAGE_TYPES.CHECK_HEALTH) {
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
        const config = normalizeConfig(raw);
        const port = resolvePort(message?.port, config.port);
        const result = await fetchJson(
          `http://127.0.0.1:${port}/health`,
          { headers: { ...BRIDGE_HEADER } },
        );
        if (!result.ok) {
          return { ok: false, code: result.code, error: result.error };
        }
        return { ok: true, data: result.data };
      }

      if (type === MESSAGE_TYPES.LIST_MODELS) {
        const raw = await adapter.storage.get(DEFAULT_CONFIG);
        const config = normalizeConfig(raw);
        const port = resolvePort(message?.port, config.port);
        const query = message?.refresh ? "?refresh=1" : "";
        const result = await fetchJson(
          `http://127.0.0.1:${port}/models${query}`,
          { headers: { ...BRIDGE_HEADER } },
        );
        if (!result.ok) {
          return { ok: false, code: result.code, error: result.error };
        }
        return { ok: true, data: result.data };
      }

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
        const config = validation.config;
        const result = await fetchJson(
          `http://127.0.0.1:${config.port}/translate`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...BRIDGE_HEADER,
            },
            body: JSON.stringify({
              model: config.model,
              targetLang: config.targetLang,
              texts: message?.texts,
            }),
          },
        );
        if (!result.ok) {
          return {
            ok: false,
            status: result.status ?? 0,
            code: result.code,
            error: result.error,
          };
        }
        const data =
          result.data && typeof result.data === "object" ? result.data : {};
        return {
          ok: true,
          translations: data.translations,
          meta: data.meta,
        };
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
    destroy,
  };
}
