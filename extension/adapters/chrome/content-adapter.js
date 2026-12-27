export function getChromeApi() {
  try {
    const api = globalThis.chrome;
    return api && (typeof api === "object" || typeof api === "function")
      ? api
      : null;
  } catch {
    return null;
  }
}

export function getRuntimeLastError(api) {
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

export function isThenable(value) {
  if (value === null || value === undefined) return false;
  if (typeof value !== "object" && typeof value !== "function") return false;
  try {
    return typeof value.then === "function";
  } catch {
    return false;
  }
}

export function addListenerSafe(event, listener) {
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

export function wrapChromePort(rawPort) {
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

export function createChromeStorage(chromeApi) {
  return {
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
  };
}

export function createChromeContentMessaging(chromeApi) {
  return {
    async sendToBackground(message) {
      const runtime = chromeApi?.runtime;
      if (!runtime || typeof runtime.sendMessage !== "function") {
        throw new Error("chrome.runtime.sendMessage is unavailable");
      }
      return invokeAsync(chromeApi, (cb) => runtime.sendMessage(message, cb));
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
  };
}

export function createChromeContentAdapter() {
  const chromeApi = getChromeApi();
  return {
    storage: createChromeStorage(chromeApi),
    messaging: createChromeContentMessaging(chromeApi),
  };
}
