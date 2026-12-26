import { initContentApp } from "../../core/content-app.js";
import { createChromeAdapter } from "./adapter.js";

initContentApp(createChromeAdapter(), document);
