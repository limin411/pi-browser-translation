import {
  createWebExtensionContentMessaging,
  createWebExtensionStorage,
  getExtensionApi,
  resolvePromiseNative,
} from "./content-adapter.js";

/**
 * Lightweight WebExtension adapter for the Options page — ships only storage,
 * `sendToBackground`, and manifest version metadata.
 */
export function createWebExtensionOptionsAdapter({
  browserName = "chrome",
  apiFlavor = "chrome",
  api: providedApi,
  promiseNative: explicitPromiseNative,
} = {}) {
  const api = providedApi ?? getExtensionApi(apiFlavor);
  const promiseNative = resolvePromiseNative(
    api,
    apiFlavor,
    explicitPromiseNative,
  );

  let manifest = { version: "0.0.0" };
  try {
    const runtime = api?.runtime;
    if (runtime && typeof runtime.getManifest === "function") {
      const resolved = runtime.getManifest();
      if (resolved && typeof resolved === "object") manifest = resolved;
    }
  } catch {
    // Keep fallback manifest metadata.
  }

  const shared = { apiFlavor, promiseNative };
  const messaging = createWebExtensionContentMessaging(api, shared);

  return {
    storage: createWebExtensionStorage(api, shared),
    messaging: {
      sendToBackground(message) {
        return messaging.sendToBackground(message);
      },
    },
    meta: {
      browserName,
      extensionVersion: String(
        manifest.version_name || manifest.version || "0.0.0",
      ),
    },
  };
}
