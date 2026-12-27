import { initBackgroundApp } from "../../core/background-app.js";
import { createWebExtensionAdapter } from "../shared/background-adapter.js";

initBackgroundApp(
  createWebExtensionAdapter({ browserName: "firefox", apiFlavor: "browser" }),
);
