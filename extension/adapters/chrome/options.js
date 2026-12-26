import { initOptionsApp } from "../../core/options-app.js";
import { createChromeAdapter } from "./adapter.js";

initOptionsApp(createChromeAdapter(), document);
