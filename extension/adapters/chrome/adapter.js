function getChromeApi() {
  try {
    const api = globalThis.chrome;
    return api && (typeof api === "object" || typeof api === "function")
      ? api
      : null;
  } catch {
    return null;
  }
}

function getRuntimeLastError(api) {
  try {
    return api?.runtime?.lastError ?? null;
  } catch {
    return null;
  }
}

function toError(value, fallbackMessage) {
  if (value instanceof Error) return value;
  if (value && typeof value.message === "string" && value.message) {
    return new Error(value.message);
  }
  const text = value === undefined ? "" : String(value);
  return new Error(text || fallbackMessage);
}

function errorMessage(value) {
  return value instanceof Error ? value.message : String(value);
}

function invokeAsync(api, start) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(toError(error, "Chrome API call failed"));
      else resolve(value);
    };

    let returned;
    try {
      returned = start((value) => {
        const lastError = getRuntimeLastError(api);
        if (lastError) {
          settle(new Error(lastError.message || "Chrome API error"));
        } else {
          settle(null, value);
        }
      });
    } catch (err) {
      settle(err);
      return;
    }

    if (returned && typeof returned.then === "function") {
      try {
        returned.then(
          (value) => settle(null, value),
          (err) => settle(err),
        );
      } catch (err) {
        settle(err);
      }
    }
  });
}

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

function isThenable(value) {
  if (value === null || value === undefined) return false;
  if (typeof value !== "object" && typeof value !== "function") return false;
  try {
    return typeof value.then === "function";
  } catch {
    return false;
  }
}

function addListenerSafe(event, listener) {
  if (!event || typeof event.addListener !== "function") return () => {};
  event.addListener(listener);
  return () => {
    try {
      event.removeListener?.(listener);
    } catch {
      // Ignore listener teardown failures.
    }
  };
}

function wrapChromePort(rawPort) {
  let disconnected = false;
  const offDisconnectTrack = addListenerSafe(rawPort?.onDisconnect, () => {
    disconnected = true;
  });

  return {
    name: String(rawPort?.name ?? ""),
    postMessage(message) {
      if (disconnected || typeof rawPort?.postMessage !== "function") {
        throw new Error("Chrome message port is disconnected");
      }
      try {
        rawPort.postMessage(message);
      } catch (err) {
        disconnected = true;
        throw err;
      }
    },
    onMessage(handler) {
      if (typeof handler !== "function") return () => {};
      return addListenerSafe(rawPort?.onMessage, (message) => {
        try {
          handler(message);
        } catch {
          // Ignore port message handler errors.
        }
      });
    },
    onDisconnect(handler) {
      if (typeof handler !== "function") return () => {};
      return addListenerSafe(rawPort?.onDisconnect, () => {
        disconnected = true;
        try {
          handler();
        } catch {
          // Ignore port disconnect handler errors.
        }
      });
    },
    disconnect() {
      if (disconnected) return;
      disconnected = true;
      try {
        offDisconnectTrack();
      } catch {
        // Ignore teardown errors.
      }
      try {
        rawPort?.disconnect?.();
      } catch {
        // Ignore disconnect errors.
      }
    },
  };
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
    storage: {
      async get(defaults) {
        const fallback =
          defaults && typeof defaults === "object" ? { ...defaults } : {};
        const area = chromeApi?.storage?.local;
        if (!area || typeof area.get !== "function") return fallback;
        try {
          const result = await invokeAsync(chromeApi, (cb) =>
            area.get(defaults, cb),
          );
          return result && typeof result === "object" ? result : fallback;
        } catch {
          return fallback;
        }
      },
      async set(partial) {
        const area = chromeApi?.storage?.local;
        if (!area || typeof area.set !== "function") {
          throw new Error("chrome.storage.local.set is unavailable");
        }
        await invokeAsync(chromeApi, (cb) => area.set(partial, cb));
      },
      onChanged(callback) {
        const event = chromeApi?.storage?.onChanged;
        if (typeof callback !== "function") return () => {};
        return addListenerSafe(event, (changes, areaName) => {
          if (areaName !== "local") return;
          try {
            callback(changes);
          } catch {
            // Ignore subscriber errors.
          }
        });
      },
    },

    messaging: {
      async sendToBackground(message) {
        const runtime = chromeApi?.runtime;
        if (!runtime || typeof runtime.sendMessage !== "function") {
          throw new Error("chrome.runtime.sendMessage is unavailable");
        }
        return invokeAsync(chromeApi, (cb) =>
          runtime.sendMessage(message, cb),
        );
      },
      onMessage(handler) {
        const event = chromeApi?.runtime?.onMessage;
        if (typeof handler !== "function") return () => {};
        return addListenerSafe(event, (message, sender, sendResponse) => {
          let responded = false;
          const respond = (value) => {
            if (responded) return;
            responded = true;
            try {
              if (typeof sendResponse === "function") sendResponse(value);
            } catch {
              // The channel may already be closed.
            }
          };

          let result;
          try {
            result = handler(message, sender);
          } catch (err) {
            respond({
              ok: false,
              code: "INTERNAL_ERROR",
              error: errorMessage(err),
            });
            return false;
          }

          if (isThenable(result)) {
            Promise.resolve(result).then(
              (value) => respond(value),
              (err) =>
                respond({
                  ok: false,
                  code: "INTERNAL_ERROR",
                  error: errorMessage(err),
                }),
            );
            return true;
          }

          if (result !== undefined) {
            respond(result);
          }
          return false;
        });
      },
      openPort(name) {
        const runtime = chromeApi?.runtime;
        if (!runtime || typeof runtime.connect !== "function") {
          return null;
        }
        try {
          const rawPort = runtime.connect({ name: String(name ?? "") });
          return rawPort ? wrapChromePort(rawPort) : null;
        } catch {
          return null;
        }
      },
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
