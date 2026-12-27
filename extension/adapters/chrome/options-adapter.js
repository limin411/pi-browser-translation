import {
  createChromeStorage,
  getChromeApi,
  getRuntimeLastError,
  isThenable,
} from "./content-adapter.js";

function invokeRuntimeMessage(api, message) {
  return new Promise((resolve, reject) => {
    const runtime = api?.runtime;
    if (!runtime || typeof runtime.sendMessage !== "function") {
      reject(new Error("chrome.runtime.sendMessage is unavailable"));
      return;
    }
    let done = false;
    const finish = (err, value) => {
      if (done) return;
      done = true;
      if (err) reject(err instanceof Error ? err : new Error(String(err)));
      else resolve(value);
    };
    let returned;
    try {
      returned = runtime.sendMessage(message, (response) => {
        const lastError = getRuntimeLastError(api);
        finish(
          lastError ? new Error(lastError.message || "Chrome API error") : null,
          response,
        );
      });
    } catch (err) {
      finish(err);
      return;
    }
    if (isThenable(returned)) {
      try {
        returned.then((value) => finish(null, value), finish);
      } catch (err) {
        finish(err);
      }
    }
  });
}

/**
 * Lightweight Chrome MV3 adapter for the Options page — ships only storage,
 * `sendToBackground`, and manifest version metadata (no contextMenus/tabs/triggers).
 */
export function createChromeOptionsAdapter() {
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

  return {
    storage: createChromeStorage(chromeApi),
    messaging: {
      sendToBackground(message) {
        return invokeRuntimeMessage(chromeApi, message);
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
