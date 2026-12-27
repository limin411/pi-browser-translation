import { initContentApp } from "../../core/content-app.js";
import { createChromeContentAdapter } from "./content-adapter.js";

if (!globalThis.__piBrowserTranslationContent) {
  globalThis.__piBrowserTranslationContent = initContentApp(
    createChromeContentAdapter(),
    document,
  );
}
