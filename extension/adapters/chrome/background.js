import { initBackgroundApp } from "../../core/background-app.js";
import { createChromeAdapter } from "./adapter.js";

initBackgroundApp(createChromeAdapter());
