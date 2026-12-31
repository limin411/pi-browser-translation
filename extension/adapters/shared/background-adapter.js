import {
  addListenerSafe,
  createWebExtensionContentMessaging,
  createWebExtensionStorage,
  getExtensionApi,
  getRuntimeLastError,
  isThenable,
  resolvePromiseNative,
  wrapExtensionPort,
} from "./content-adapter.js";
import { createWebExtensionPermissions } from "./permissions-helper.js";

function invokeOptionalCallback(api, start, fallbackMs = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (ok = true) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      resolve(ok);
    };

    timer = setTimeout(() => finish(false), fallbackMs);
    let returned;
    try {
      returned = start(() => {
        finish(!getRuntimeLastError(api));
      });
    } catch {
      finish(false);
      return;
    }

    if (isThenable(returned)) {
      try {
        Promise.resolve(returned).then(
          () => finish(true),
          () => finish(false),
        );
      } catch {
        finish(false);
      }
    } else if (typeof returned === "boolean") {
      finish(true);
    }
    // Never resolve early on string/number returns: WebExtension
    // menu creation synchronously returns the item ID before its callback.
  });
}

function invokeOptionalPromise(start, fallbackMs = 1500) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (ok = true) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      resolve(ok);
    };

    timer = setTimeout(() => finish(false), fallbackMs);
    let returned;
    try {
      returned = start();
    } catch {
      finish(false);
      return;
    }

    if (isThenable(returned)) {
      try {
        Promise.resolve(returned).then(
          () => finish(true),
          () => finish(false),
        );
      } catch {
        finish(false);
      }
    } else {
      finish(returned !== false);
    }
  });
}

function readManifest(api) {
  try {
    const runtime = api?.runtime;
    if (runtime && typeof runtime.getManifest === "function") {
      const resolved = runtime.getManifest();
      if (resolved && typeof resolved === "object") return resolved;
    }
  } catch {
    // Keep fallback manifest metadata.
  }
  return { version: "0.0.0" };
}

function readExtensionIdentity(api) {
  const identity = {};
  const runtime = api?.runtime;
  if (typeof runtime?.id === "string" && runtime.id) {
    identity.extensionId = runtime.id;
  }
  if (typeof runtime?.getURL === "function") {
    try {
      const optionsUrl = runtime.getURL("options.html");
      if (typeof optionsUrl === "string" && optionsUrl) {
        identity.optionsUrl = optionsUrl;
      }
    } catch {
      // Ignore URL resolution failures.
    }
  }
  return identity;
}

function createBackgroundAssets(api, fetchImpl) {
  return {
    async fetchText(relativePath) {
      const cleanPath =
        typeof relativePath === "string" ? relativePath.trim() : "";
      if (
        !cleanPath ||
        cleanPath.startsWith("/") ||
        cleanPath.includes("..") ||
        cleanPath.includes("\\")
      ) {
        throw new Error("Invalid extension asset path");
      }
      const runtime = api?.runtime;
      let url = cleanPath;
      if (runtime && typeof runtime.getURL === "function") {
        try {
          const resolved = runtime.getURL(cleanPath);
          if (typeof resolved === "string" && resolved) url = resolved;
        } catch {
          // Fall back to the relative path if URL resolution fails.
        }
      }
      const fetcher = fetchImpl ?? (typeof fetch === "function" ? fetch : null);
      if (typeof fetcher !== "function") {
        throw new Error("fetch is unavailable");
      }
      const response = await fetcher(url);
      if (
        !response ||
        response.ok === false ||
        (typeof response.status === "number" && response.status >= 400)
      ) {
        throw new Error(`Failed to load extension asset: ${cleanPath}`);
      }
      if (typeof response.text !== "function") {
        throw new Error(`Extension asset response is not text: ${cleanPath}`);
      }
      return await response.text();
    },
  };
}

export function createWebExtensionAdapter({
  browserName = "chrome",
  apiFlavor = "chrome",
  api: providedApi,
  promiseNative: explicitPromiseNative,
  fetchImpl: providedFetchImpl,
} = {}) {
  const api = providedApi ?? getExtensionApi(apiFlavor);
  const promiseNative = resolvePromiseNative(
    api,
    apiFlavor,
    explicitPromiseNative,
  );
  const manifest = readManifest(api);
  const shared = { apiFlavor, promiseNative };
  const permissions = createWebExtensionPermissions(api, manifest, shared);

  let setupChain = Promise.resolve();

  return {
    storage: createWebExtensionStorage(api, shared),
    ...(permissions ? { permissions } : {}),
    assets: createBackgroundAssets(api, providedFetchImpl),

    messaging: {
      ...createWebExtensionContentMessaging(api, shared),
      onConnect(handler) {
        const event = api?.runtime?.onConnect;
        if (typeof handler !== "function") return () => {};
        return addListenerSafe(event, (rawPort) => {
          if (!rawPort) return;
          try {
            const result = handler(wrapExtensionPort(rawPort));
            if (isThenable(result)) Promise.resolve(result).catch(() => {});
          } catch {
            // Ignore port connect handler errors.
          }
        });
      },
    },

    tabs: {
      async sendToTab(tabId, message) {
        const tabs = api?.tabs;
        if (!tabs || typeof tabs.sendMessage !== "function") return false;
        try {
          if (promiseNative) {
            return await invokeOptionalPromise(
              () => tabs.sendMessage(tabId, message),
              500,
            );
          }
          return await invokeOptionalCallback(
            api,
            (cb) => tabs.sendMessage(tabId, message, cb),
            500,
          );
        } catch {
          // Built-in pages and pages without the content script are expected.
          return false;
        }
      },
    },

    contextMenus: {
      setup(items) {
        const run = async () => {
          const menus = api?.contextMenus;
          if (!menus) return;

          if (typeof menus.removeAll === "function") {
            if (promiseNative) {
              await invokeOptionalPromise(() => menus.removeAll(), 1500);
            } else {
              await invokeOptionalCallback(
                api,
                (cb) => menus.removeAll(cb),
                1500,
              );
            }
          }

          const list = Array.isArray(items) ? items : [];
          for (const item of list) {
            if (!item || typeof menus.create !== "function") continue;
            await invokeOptionalCallback(
              api,
              (cb) => menus.create(item, cb),
              1500,
            );
          }
        };

        setupChain = setupChain.then(run, run).catch(() => {});
        return setupChain;
      },
      update(id, props) {
        let succeeded = false;
        const run = async () => {
          const menus = api?.contextMenus;
          if (!menus || typeof menus.update !== "function") {
            succeeded = true;
            return;
          }
          if (promiseNative) {
            succeeded = await invokeOptionalPromise(
              () => menus.update(id, props),
              1500,
            );
          } else {
            succeeded = await invokeOptionalCallback(
              api,
              (cb) => menus.update(id, props, cb),
              1500,
            );
          }
        };
        setupChain = setupChain.then(run, run);
        return setupChain.then(() => {
          if (!succeeded) {
            throw new Error(`contextMenus.update failed for ${String(id)}`);
          }
        });
      },
      onClicked(callback) {
        const event = api?.contextMenus?.onClicked;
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
        const event = api?.action?.onClicked;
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
        const runtime = api?.runtime;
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
        const runtime = api?.runtime;
        const tabs = api?.tabs;
        const openFallback = async () => {
          if (!tabs || typeof tabs.create !== "function") return;
          let url = "options.html";
          try {
            if (typeof runtime?.getURL === "function") {
              url = runtime.getURL("options.html");
            }
          } catch {
            // Keep the relative fallback URL.
          }
          if (promiseNative) {
            await invokeOptionalPromise(() => tabs.create({ url }), 1000);
          } else {
            await invokeOptionalCallback(
              api,
              (cb) => tabs.create({ url }, cb),
              1000,
            );
          }
        };

        if (!runtime || typeof runtime.openOptionsPage !== "function") {
          await openFallback();
          return;
        }
        if (promiseNative) {
          const ok = await invokeOptionalPromise(
            () => runtime.openOptionsPage(),
            1000,
          );
          if (!ok) await openFallback();
          return;
        }
        const ok = await invokeOptionalCallback(
          api,
          (cb) => runtime.openOptionsPage(cb),
          1000,
        );
        if (!ok) await openFallback();
      },
      async setActionTitle(title) {
        const action = api?.action;
        if (!action || typeof action.setTitle !== "function") return;
        const payload = { title: String(title ?? "") };
        if (promiseNative) {
          await invokeOptionalPromise(() => action.setTitle(payload), 500);
        } else {
          await invokeOptionalCallback(
            api,
            (cb) => action.setTitle(payload, cb),
            500,
          );
        }
      },
      async setBadge(tabId, options = {}) {
        const action = api?.action;
        if (!action || tabId === null || tabId === undefined) return;
        const id = Number(tabId);
        if (!Number.isFinite(id)) return;
        const text = String(options?.text ?? "");
        const color = typeof options?.color === "string" ? options.color : "";
        const invoke = async (start) => {
          try {
            if (promiseNative) {
              await invokeOptionalPromise(start, 500);
            } else {
              await invokeOptionalCallback(api, (cb) => start(cb), 500);
            }
          } catch {
            // Badge updates are decorative; ignore unsupported/failing APIs.
          }
        };
        if (typeof action.setBadgeText === "function") {
          await invoke((cb) => {
            const payload = { tabId: id, text };
            return cb
              ? action.setBadgeText(payload, cb)
              : action.setBadgeText(payload);
          });
        }
        if (color && typeof action.setBadgeBackgroundColor === "function") {
          await invoke((cb) => {
            const payload = { tabId: id, color };
            return cb
              ? action.setBadgeBackgroundColor(payload, cb)
              : action.setBadgeBackgroundColor(payload);
          });
        }
      },
    },

    meta: {
      browserName,
      extensionVersion: String(
        manifest.version_name || manifest.version || "0.0.0",
      ),
      ...readExtensionIdentity(api),
    },
  };
}
