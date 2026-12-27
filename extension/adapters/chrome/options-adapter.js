import { createWebExtensionOptionsAdapter } from "../shared/options-adapter.js";

export function createChromeOptionsAdapter() {
  return createWebExtensionOptionsAdapter({
    browserName: "chrome",
    apiFlavor: "chrome",
  });
}
