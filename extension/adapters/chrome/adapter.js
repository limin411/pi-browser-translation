import {
  addListenerSafe,
  createChromeContentMessaging,
  createChromeStorage,
  getChromeApi,
  getRuntimeLastError,
  isThenable,
  wrapChromePort,
} from "./content-adapter.js";

function invokeOptional(api, start, fallbackMs = 200) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      resolve();
    };

    timer = setTimeout(finish, fallbackMs);
    let returned;
    try {
      returned = start(() => {
        if (!getRuntimeLastError(api)) {
          finish();
        } else {
          finish();
        }
      });
    } catch {
      finish();
      return;
    }

    if (returned && typeof returned.then === "function") {
      try {
        returned.then(finish, finish);
      } catch {
        finish();
      }
    } else if (typeof returned === "string" || typeof returned === "number") {
      finish();
    } else if (typeof returned === "boolean") {
      finish();
    }
  });
}

export function createChromeAdapter() {
  const chromeApi = getChromeApi();

  let manifest = { version: "0.0.0" };
  try {
    const runtime = chromeApi?.runtime;
    if (runtime && typeof runtime.getManifest === "function") {
      const resolved = runtime.getManifest();
      if (resolved && typeof resolved === "object") manifest = resolved;
    }
  } catch {
    // Keep fallback manifest metadata.
  }

  let setupChain = Promise.resolve();

  return {
    storage: createChromeStorage(chromeApi),

    messaging: {
      ...createChromeContentMessaging(chromeApi),
      onConnect(handler) {
        const event = chromeApi?.runtime?.onConnect;
        if (typeof handler !== "function") return () => {};
        return addListenerSafe(event, (rawPort) => {
          if (!rawPort) return;
          try {
            handler(wrapChromePort(rawPort));
          } catch {
            // Ignore port connect handler errors.
          }
        });
      },
    },

    tabs: {
      async sendToTab(tabId, message) {
        const tabs = chromeApi?.tabs;
        if (!tabs || typeof tabs.sendMessage !== "function") return;
        try {
          await invokeOptional(chromeApi, (cb) =>
            tabs.sendMessage(tabId, message, cb),
          );
        } catch {
          // Built-in pages and tabs without the content script are expected.
        }
      },
    },

    contextMenus: {
      setup(items) {
        const run = async () => {
          const menus = chromeApi?.contextMenus;
          if (!menus) return;

          if (typeof menus.removeAll === "function") {
            await invokeOptional(chromeApi, (cb) => menus.removeAll(cb));
          }

          const list = Array.isArray(items) ? items : [];
          for (const item of list) {
            if (!item || typeof menus.create !== "function") continue;
            await invokeOptional(
              chromeApi,
              (cb) => menus.create(item, cb),
              200,
            );
          }
        };

        setupChain = setupChain.then(run, run).catch(() => {});
        return setupChain;
      },
      async update(id, props) {
        const menus = chromeApi?.contextMenus;
        if (!menus || typeof menus.update !== "function") return;
        await invokeOptional(chromeApi, (cb) => menus.update(id, props, cb));
      },
      onClicked(callback) {
        const event = chromeApi?.contextMenus?.onClicked;
        if (typeof callback !== "function") return () => {};
        return addListenerSafe(event, (info, tab) => {
          try {
            const result = callback(info, tab);
            if (isThenable(result)) Promise.resolve(result).catch(() => {});
          } catch {
            // Ignore menu handler failures.
          }
        });
      },
    },

    triggers: {
      onActionClicked(callback) {
        const event = chromeApi?.action?.onClicked;
        if (typeof callback !== "function") return () => {};
        return addListenerSafe(event, (tab) => {
          try {
            const result = callback(tab);
            if (isThenable(result)) Promise.resolve(result).catch(() => {});
          } catch {
            // Ignore action handler failures.
          }
        });
      },
      onInstalledOrStartup(callback) {
        if (typeof callback !== "function") return () => {};
        const runtime = chromeApi?.runtime;
        const invoke = () => {
          try {
            const result = callback();
            if (isThenable(result)) Promise.resolve(result).catch(() => {});
          } catch {
            // Ignore lifecycle handler failures.
          }
        };
        const offInstalled = addListenerSafe(runtime?.onInstalled, invoke);
        const offStartup = addListenerSafe(runtime?.onStartup, invoke);
        return () => {
          offInstalled();
          offStartup();
        };
      },
    },

    ui: {
      async openOptionsPage() {
        const runtime = chromeApi?.runtime;
        if (!runtime || typeof runtime.openOptionsPage !== "function") return;
        try {
          const result = runtime.openOptionsPage();
          if (isThenable(result)) await result;
        } catch {
          // Ignore options page invocation failures.
        }
      },
      async setActionTitle(title) {
        const action = chromeApi?.action;
        if (!action || typeof action.setTitle !== "function") return;
        await invokeOptional(chromeApi, (cb) =>
          action.setTitle({ title: String(title ?? "") }, cb),
        );
      },
    },

    meta: {
      browserName: "chrome",
      extensionVersion: String(
        manifest.version_name || manifest.version || "0.0.0",
      ),
    },
  };
}
