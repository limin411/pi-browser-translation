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
const toError = (v, fb) =>
  v instanceof Error
    ? v
    : new Error(
        (typeof v?.message === "string" && v.message) || String(v ?? "") || fb,
      );
const errMsg = (v) => (v instanceof Error ? v.message : String(v));

function invokeAsync(api, start) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) reject(toError(err, "Chrome API call failed"));
      else resolve(val);
    };
    let ret;
    try {
      ret = start((val) => {
        const lastError = getRuntimeLastError(api);
        settle(
          lastError ? new Error(lastError.message || "Chrome API error") : null,
          val,
        );
      });
    } catch (err) {
      settle(err);
      return;
    }
    if (ret?.then) {
      try {
        ret.then((v) => settle(null, v), settle);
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

function swallow(fn) {
  try {
    fn?.();
  } catch {}
}

export function addListenerSafe(event, listener) {
  if (!event || typeof event.addListener !== "function") return () => {};
  event.addListener(listener);
  return () => swallow(() => event.removeListener?.(listener));
}

export function wrapChromePort(rawPort) {
  let off = false;
  const unsub = addListenerSafe(rawPort?.onDisconnect, () => {
    off = true;
  });
  return {
    name: String(rawPort?.name ?? ""),
    postMessage(msg) {
      if (off || typeof rawPort?.postMessage !== "function")
        throw new Error("Chrome message port is disconnected");
      try {
        rawPort.postMessage(msg);
      } catch (err) {
        off = true;
        throw err;
      }
    },
    onMessage: (h) =>
      typeof h === "function"
        ? addListenerSafe(rawPort?.onMessage, (m) => swallow(() => h(m)))
        : () => {},
    onDisconnect: (h) =>
      typeof h === "function"
        ? addListenerSafe(rawPort?.onDisconnect, () => {
            off = true;
            swallow(h);
          })
        : () => {},
    disconnect() {
      if (off) return;
      off = true;
      swallow(unsub);
      swallow(() => rawPort?.disconnect?.());
    },
  };
}

export function createChromeStorage(chromeApi) {
  return {
    async get(defaults) {
      const fb =
        defaults && typeof defaults === "object" ? { ...defaults } : {};
      const area = chromeApi?.storage?.local;
      if (typeof area?.get !== "function") return fb;
      try {
        const res = await invokeAsync(chromeApi, (cb) =>
          area.get(defaults, cb),
        );
        return res && typeof res === "object" ? res : fb;
      } catch {
        return fb;
      }
    },
    async set(partial) {
      const area = chromeApi?.storage?.local;
      if (typeof area?.set !== "function")
        throw new Error("chrome.storage.local.set is unavailable");
      await invokeAsync(chromeApi, (cb) => area.set(partial, cb));
    },
    onChanged: (cb) =>
      typeof cb === "function"
        ? addListenerSafe(chromeApi?.storage?.onChanged, (ch, area) => {
            if (area === "local") swallow(() => cb(ch));
          })
        : () => {},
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
        const respond = (v) => {
          if (responded) return;
          responded = true;
          swallow(() => sendResponse?.(v));
        };
        const fail = (err) =>
          respond({
            ok: false,
            code: "INTERNAL_ERROR",
            error: errMsg(err),
          });
        let result;
        try {
          result = handler(message, sender);
        } catch (err) {
          fail(err);
          return false;
        }
        if (isThenable(result)) {
          Promise.resolve(result).then(respond, fail);
          return true;
        }
        if (result !== undefined) respond(result);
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
