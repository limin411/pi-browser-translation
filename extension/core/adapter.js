/**
 * Host-agnostic extension adapter contract (no platform global APIs allowed in core).
 *
 * @typedef {Object} TranslationProfile
 * @property {string} id
 * @property {string} name
 * @property {string} provider
 * @property {string} model
 * @property {string} apiKey
 * @property {string} baseUrl
 *
 * @typedef {Object} ExtensionConfig
 * @property {string} activeProfileId
 * @property {TranslationProfile[]} profiles
 * @property {string} targetLang
 * @property {"bilingual" | "replace"} displayMode
 *
 * @typedef {Object} BrowserAdapter
 * @property {{
 *   get: (defaults: ExtensionConfig) => Promise<ExtensionConfig>,
 *   set: (partial: Partial<ExtensionConfig>) => Promise<void>,
 *   onChanged: (callback: (changes: Record<string, { oldValue?: unknown, newValue?: unknown }>) => void) => () => void
 * }} storage
 * @property {{
 *   sendToBackground: (message: Record<string, unknown>) => Promise<any>,
 *   onMessage: (handler: (message: any, sender: any) => Promise<any> | any) => () => void
 * }} messaging
 * @property {{
 *   sendToTab: (tabId: number, message: Record<string, unknown>) => Promise<void>
 * }} tabs
 * @property {{
 *   setup: (items: Array<Record<string, unknown>>) => Promise<void>,
 *   update: (id: string, props: Record<string, unknown>) => Promise<void>,
 *   onClicked: (callback: (info: Record<string, unknown>, tab?: { id?: number }) => void) => () => void
 * }} contextMenus
 * @property {{
 *   onActionClicked: (callback: (tab?: { id?: number }) => void) => () => void,
 *   onInstalledOrStartup: (callback: () => void) => () => void
 * }} triggers
 * @property {{
 *   openOptionsPage: () => Promise<void>
 * }} ui
 * @property {{
 *   browserName: string,
 *   extensionVersion: string
 * }} meta
 */

export const REQUIRED_ADAPTER_DOMAINS = Object.freeze([
  "storage",
  "messaging",
  "tabs",
  "contextMenus",
  "triggers",
  "ui",
  "meta",
]);

/**
 * @param {BrowserAdapter} adapter
 */
export function assertBrowserAdapter(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new TypeError("BrowserAdapter instance is required");
  }
  for (const domain of REQUIRED_ADAPTER_DOMAINS) {
    if (!adapter[domain] || typeof adapter[domain] !== "object") {
      throw new TypeError(`BrowserAdapter missing required domain: ${domain}`);
    }
  }
  return adapter;
}
