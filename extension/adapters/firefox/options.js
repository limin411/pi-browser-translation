import { initOptionsApp } from "../../core/options-app.js";
import { createWebExtensionOptionsAdapter } from "../shared/options-adapter.js";

initOptionsApp(
  createWebExtensionOptionsAdapter({
    browserName: "firefox",
    apiFlavor: "browser",
  }),
  document,
);
