const isFn = (v) => typeof v === "function";

function isApiObject(value) {
  return Boolean(value) && (typeof value === "object" || isFn(value));
}

export function getExtensionApi(apiFlavor = "chrome") {
  try {
    const useBrowser = apiFlavor === "browser";
    const preferred = useBrowser ? globalThis.browser : globalThis.chrome;
    const fallback = useBrowser ? globalThis.chrome : globalThis.browser;
    if (isApiObject(preferred)) return preferred;
    if (isApiObject(fallback)) return fallback;
    return null;
  } catch {
    return null;
  }
}

export function resolvePromiseNative(api, apiFlavor = "chrome", explicit) {
  if (typeof explicit === "boolean") return explicit;
  try {
    return (
      apiFlavor === "browser" &&
      isApiObject(globalThis.browser) &&
      api === globalThis.browser
    );
  } catch {
    return false;
  }
}

export function getRuntimeLastError(api) {
  try {
    return api?.runtime?.lastError ?? null;
  } catch {
    return null;
  }
}

const toErr = (v, fb) =>
  v instanceof Error
    ? v
    : new Error(
        (typeof v?.message === "string" && v.message) || String(v ?? "") || fb,
      );
const errMsg = (v) =>
  (v instanceof Error ? v.message : String(v))
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "[REDACTED]");

function invokeCallback(api, start) {
  return new Promise((resolve, reject) => {
    let done = false;
    const end = (err, value) => {
      if (done) return;
      done = true;
      if (err) reject(toErr(err, "Extension API call failed"));
      else resolve(value);
    };
    let returned;
    try {
      returned = start((value) => {
        const lastError = getRuntimeLastError(api);
        end(
          lastError
            ? new Error(lastError.message || "Extension API error")
            : null,
          value,
        );
      });
    } catch (err) {
      end(err);
      return;
    }
    if (isThenable(returned)) {
      try {
        Promise.resolve(returned).then(
          (value) => end(null, value),
          (err) => end(err),
        );
      } catch (err) {
        end(err);
      }
    }
  });
}

function invokePromise(start) {
  return new Promise((resolve, reject) => {
    let returned;
    try {
      returned = start();
    } catch (err) {
      reject(toErr(err, "Extension API call failed"));
      return;
    }
    if (!isThenable(returned)) {
      // Non-Promise fallback: settle with the synchronous return value instead of hanging.
      resolve(returned);
      return;
    }
    try {
      Promise.resolve(returned).then(resolve, (err) =>
        reject(toErr(err, "Extension API call failed")),
      );
    } catch (err) {
      reject(toErr(err, "Extension API call failed"));
    }
  });
}

export function invokeExtensionApi(api, promiseNative, start) {
  return promiseNative ? invokePromise(start) : invokeCallback(api, start);
}

export function isThenable(v) {
  if (v == null || (typeof v !== "object" && !isFn(v))) return false;
  try {
    return isFn(v.then);
  } catch {
    return false;
  }
}

const sw = (fn) => {
  try {
    fn?.();
  } catch {}
};

export function addListenerSafe(ev, fn) {
  if (!isFn(ev?.addListener)) return () => {};
  ev.addListener(fn);
  return () => sw(() => ev.removeListener?.(fn));
}

export function wrapExtensionPort(port) {
  let off = false;
  const unsub = addListenerSafe(port?.onDisconnect, () => {
    off = true;
  });
  return {
    name: String(port?.name ?? ""),
    sender: port?.sender ?? null,
    postMessage(message) {
      if (off || !isFn(port?.postMessage)) {
        throw new Error("Extension message port is disconnected");
      }
      try {
        port.postMessage(message);
      } catch (err) {
        off = true;
        throw err;
      }
    },
    onMessage: (handler) =>
      isFn(handler)
        ? addListenerSafe(port?.onMessage, (message) =>
            sw(() => handler(message)),
          )
        : () => {},
    onDisconnect: (handler) =>
      isFn(handler)
        ? addListenerSafe(port?.onDisconnect, () => {
            off = true;
            sw(handler);
          })
        : () => {},
    disconnect() {
      if (off) return;
      off = true;
      sw(unsub);
      sw(() => port?.disconnect?.());
    },
  };
}

export function createWebExtensionStorage(api, opts = {}) {
  const readOnly = Boolean(opts?.readOnly);
  const apiFlavor = opts?.apiFlavor ?? "chrome";
  const promiseNative = resolvePromiseNative(
    api,
    apiFlavor,
    opts?.promiseNative,
  );

  const storage = {
    async get(defaults) {
      const fallback =
        defaults && typeof defaults === "object" ? { ...defaults } : {};
      const area = api?.storage?.local;
      if (!isFn(area?.get)) return fallback;
      const result = await invokeExtensionApi(api, promiseNative, (cb) =>
        cb ? area.get(defaults, cb) : area.get(defaults),
      );
      return result && typeof result === "object" ? result : fallback;
    },
    onChanged: (callback) =>
      isFn(callback)
        ? addListenerSafe(api?.storage?.onChanged, (changes, area) => {
            if (area === "local") sw(() => callback(changes));
          })
        : () => {},
  };

  if (!readOnly) {
    storage.set = async function set(partial) {
      const area = api?.storage?.local;
      if (!isFn(area?.set)) {
        throw new Error("storage.local.set is unavailable");
      }
      await invokeExtensionApi(api, promiseNative, (cb) =>
        cb ? area.set(partial, cb) : area.set(partial),
      );
    };
  }

  return storage;
}

export function createWebExtensionContentMessaging(api, opts = {}) {
  const apiFlavor = opts?.apiFlavor ?? "chrome";
  const promiseNative = resolvePromiseNative(
    api,
    apiFlavor,
    opts?.promiseNative,
  );

  return {
    async sendToBackground(message) {
      const runtime = api?.runtime;
      if (!isFn(runtime?.sendMessage)) {
        throw new Error("runtime.sendMessage is unavailable");
      }
      return invokeExtensionApi(api, promiseNative, (cb) =>
        cb ? runtime.sendMessage(message, cb) : runtime.sendMessage(message),
      );
    },
    onMessage(handler) {
      if (!isFn(handler)) return () => {};
      if (promiseNative) {
        return addListenerSafe(api?.runtime?.onMessage, (message, sender) => {
          const fail = (err) =>
            Promise.resolve({
              ok: false,
              code: "INTERNAL_ERROR",
              error: errMsg(err),
            });
          let result;
          try {
            result = handler(message, sender);
          } catch (err) {
            return fail(err);
          }
          if (isThenable(result)) {
            try {
              return Promise.resolve(result).then(
                (value) => value,
                (err) => fail(err),
              );
            } catch (err) {
              return fail(err);
            }
          }
          if (result === undefined) return undefined;
          return Promise.resolve(result);
        });
      }
      return addListenerSafe(
        api?.runtime?.onMessage,
        (message, sender, sendResponse) => {
          let done = false;
          const reply = (value) => {
            if (done) return;
            done = true;
            sw(() => sendResponse?.(value));
          };
          const fail = (err) =>
            reply({ ok: false, code: "INTERNAL_ERROR", error: errMsg(err) });
          let result;
          try {
            result = handler(message, sender);
          } catch (err) {
            fail(err);
            return false;
          }
          if (isThenable(result)) {
            Promise.resolve(result).then(reply, fail);
            return true;
          }
          if (result !== undefined) reply(result);
          return false;
        },
      );
    },
    openPort(name) {
      const runtime = api?.runtime;
      if (!isFn(runtime?.connect)) return null;
      try {
        const port = runtime.connect({ name: String(name ?? "") });
        return port ? wrapExtensionPort(port) : null;
      } catch {
        return null;
      }
    },
  };
}

export function createWebExtensionContentAdapter(opts = {}) {
  const apiFlavor = opts?.apiFlavor ?? "chrome";
  const api = opts?.api ?? getExtensionApi(apiFlavor);
  const shared = {
    apiFlavor,
    ...(typeof opts?.promiseNative === "boolean"
      ? { promiseNative: opts.promiseNative }
      : {}),
  };
  return {
    storage: createWebExtensionStorage(api, { ...shared, readOnly: true }),
    messaging: createWebExtensionContentMessaging(api, shared),
  };
}
