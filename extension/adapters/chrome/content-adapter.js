const isFn = (v) => typeof v === "function";
export function getChromeApi() {
  try {
    const a = globalThis.chrome;
    return a && (typeof a === "object" || isFn(a)) ? a : null;
  } catch {
    return null;
  }
}
export function getRuntimeLastError(a) {
  try {
    return a?.runtime?.lastError ?? null;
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
const errMsg = (v) => (v instanceof Error ? v.message : String(v));
function invoke(api, start) {
  return new Promise((res, rej) => {
    let done = false;
    const end = (e, v) => {
      if (done) return;
      done = true;
      e ? rej(toErr(e, "Chrome API call failed")) : res(v);
    };
    let ret;
    try {
      ret = start((v) => {
        const le = getRuntimeLastError(api);
        end(le ? new Error(le.message || "Chrome API error") : null, v);
      });
    } catch (e) {
      end(e);
      return;
    }
    if (ret?.then) {
      try {
        ret.then((v) => end(null, v), end);
      } catch (e) {
        end(e);
      }
    }
  });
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
export function wrapChromePort(p) {
  let off = false;
  const unsub = addListenerSafe(p?.onDisconnect, () => {
    off = true;
  });
  return {
    name: String(p?.name ?? ""),
    postMessage(m) {
      if (off || !isFn(p?.postMessage))
        throw new Error("Chrome message port is disconnected");
      try {
        p.postMessage(m);
      } catch (e) {
        off = true;
        throw e;
      }
    },
    onMessage: (h) =>
      isFn(h) ? addListenerSafe(p?.onMessage, (m) => sw(() => h(m))) : () => {},
    onDisconnect: (h) =>
      isFn(h)
        ? addListenerSafe(p?.onDisconnect, () => {
            off = true;
            sw(h);
          })
        : () => {},
    disconnect() {
      if (off) return;
      off = true;
      sw(unsub);
      sw(() => p?.disconnect?.());
    },
  };
}
export function createChromeStorage(api) {
  return {
    async get(def) {
      const fb = def && typeof def === "object" ? { ...def } : {};
      const area = api?.storage?.local;
      if (!isFn(area?.get)) return fb;
      try {
        const r = await invoke(api, (cb) => area.get(def, cb));
        return r && typeof r === "object" ? r : fb;
      } catch {
        return fb;
      }
    },
    async set(part) {
      const area = api?.storage?.local;
      if (!isFn(area?.set))
        throw new Error("chrome.storage.local.set is unavailable");
      await invoke(api, (cb) => area.set(part, cb));
    },
    onChanged: (cb) =>
      isFn(cb)
        ? addListenerSafe(api?.storage?.onChanged, (ch, area) => {
            if (area === "local") sw(() => cb(ch));
          })
        : () => {},
  };
}
export function createChromeContentMessaging(api) {
  return {
    async sendToBackground(m) {
      const rt = api?.runtime;
      if (!isFn(rt?.sendMessage))
        throw new Error("chrome.runtime.sendMessage is unavailable");
      return invoke(api, (cb) => rt.sendMessage(m, cb));
    },
    onMessage(h) {
      if (!isFn(h)) return () => {};
      return addListenerSafe(api?.runtime?.onMessage, (m, sender, sendRes) => {
        let done = false;
        const reply = (v) => {
          if (done) return;
          done = true;
          sw(() => sendRes?.(v));
        };
        const fail = (e) =>
          reply({ ok: false, code: "INTERNAL_ERROR", error: errMsg(e) });
        let r;
        try {
          r = h(m, sender);
        } catch (e) {
          fail(e);
          return false;
        }
        if (isThenable(r)) {
          Promise.resolve(r).then(reply, fail);
          return true;
        }
        if (r !== undefined) reply(r);
        return false;
      });
    },
    openPort(n) {
      const rt = api?.runtime;
      if (!isFn(rt?.connect)) return null;
      try {
        const p = rt.connect({ name: String(n ?? "") });
        return p ? wrapChromePort(p) : null;
      } catch {
        return null;
      }
    },
  };
}
export function createChromeContentAdapter() {
  const api = getChromeApi();
  return {
    storage: createChromeStorage(api),
    messaging: createChromeContentMessaging(api),
  };
}
