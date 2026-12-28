import { initContentApp } from "../../core/content-app.js";
import { createWebExtensionContentAdapter } from "../shared/content-adapter.js";

if (!globalThis.__piBrowserTranslationContent) {
  globalThis.__piBrowserTranslationContent = initContentApp(
    createWebExtensionContentAdapter({
      browserName: "safari",
      apiFlavor: "browser",
    }),
    document,
  );
}
