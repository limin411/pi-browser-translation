import {
  addListenerSafe,
  createWebExtensionContentAdapter,
  createWebExtensionContentMessaging,
  createWebExtensionStorage,
  getExtensionApi,
  getRuntimeLastError,
  isThenable,
  wrapExtensionPort,
} from "../shared/content-adapter.js";

export { addListenerSafe, getRuntimeLastError, isThenable };

export function getChromeApi() {
  return getExtensionApi("chrome");
}

export function wrapChromePort(port) {
  return wrapExtensionPort(port);
}

export function createChromeStorage(api, opts = {}) {
  return createWebExtensionStorage(api, { ...opts, apiFlavor: "chrome" });
}

export function createChromeContentMessaging(api, opts = {}) {
  return createWebExtensionContentMessaging(api, {
    ...opts,
    apiFlavor: "chrome",
  });
}

export function createChromeContentAdapter() {
  return createWebExtensionContentAdapter({ apiFlavor: "chrome" });
}
