import { initOptionsApp } from "../../core/options-app.js";
import { createChromeOptionsAdapter } from "./options-adapter.js";

initOptionsApp(createChromeOptionsAdapter(), document);
