import {
  createWebExtensionContentMessaging,
  createWebExtensionStorage,
  getExtensionApi,
  resolvePromiseNative,
} from "./content-adapter.js";
import { createWebExtensionPermissions } from "./permissions-helper.js";

/**
 * Lightweight WebExtension adapter for the Options page — ships storage,
 * `sendToBackground`, manifest version metadata, and optional host permissions.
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
  const permissions = createWebExtensionPermissions(api, manifest, shared);

  return {
    storage: createWebExtensionStorage(api, shared),
    messaging: {
      sendToBackground(message) {
        return messaging.sendToBackground(message);
      },
    },
    ...(permissions ? { permissions } : {}),
    meta: {
      browserName,
      extensionVersion: String(
        manifest.version_name || manifest.version || "0.0.0",
      ),
    },
  };
}
