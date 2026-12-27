import { initContentApp } from "../../core/content-app.js";
import { createChromeContentAdapter } from "./content-adapter.js";

initContentApp(createChromeContentAdapter(), document);
