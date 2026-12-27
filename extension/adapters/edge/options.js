import { initOptionsApp } from "../../core/options-app.js";
import { createWebExtensionOptionsAdapter } from "../shared/options-adapter.js";

initOptionsApp(
  createWebExtensionOptionsAdapter({
    browserName: "edge",
    apiFlavor: "chrome",
  }),
  document,
);
