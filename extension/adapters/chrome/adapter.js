import { createWebExtensionAdapter } from "../shared/background-adapter.js";

export function createChromeAdapter() {
  return createWebExtensionAdapter({
    browserName: "chrome",
    apiFlavor: "chrome",
  });
}
