/**
 * Host-agnostic extension adapter contract (no platform global APIs allowed in core).
 *
 * @typedef {Object} ExtensionConfig
 * @property {string} provider
 * @property {string} model
 * @property {string} apiKey
 * @property {string} baseUrl
 * @property {string} customThinkingMode
 * @property {boolean} ttsEnabled
 * @property {string} ttsBaseUrl
 * @property {string} ttsApiKey
 * @property {string} ttsModel
 * @property {string} ttsVoice
 * @property {string} targetLang
 * @property {string} selectionMode
 * @property {string} shortcutTogglePage
 * @property {string} shortcutTranslateSelection
 * @property {string} shortcutSpeakSelection
 *
 * @typedef {Object} MessagePort
 * @property {string} [name]
 * @property {(message: Record<string, unknown>) => void} postMessage
 * @property {(handler: (message: any) => void) => () => void} onMessage
 * @property {(handler: () => void) => () => void} onDisconnect
 * @property {() => void} disconnect
 *
 * @typedef {Object} ContentBrowserAdapter
 * @property {{
 *   get: (defaults: Record<string, unknown>) => Promise<Record<string, unknown>>,
 *   set: (partial: Record<string, unknown>) => Promise<void>,
 *   onChanged: (callback: (changes: Record<string, { oldValue?: unknown, newValue?: unknown }>) => void) => () => void
 * }} storage
 * @property {{
 *   sendToBackground: (message: Record<string, unknown>) => Promise<any>,
 *   onMessage: (handler: (message: any, sender: any) => Promise<any> | any) => () => void,
 *   openPort?: (name: string) => MessagePort | null
 * }} messaging
 *
 * @typedef {Object} ExtensionPermissions
 * @property {readonly string[]} requiredOrigins
 * @property {(origins?: string[]) => Promise<boolean>} contains
 * @property {(origins?: string[]) => Promise<boolean>} request
 * @property {(callback: () => void) => () => void} [onChanged]
 *
 * @typedef {Object} OptionsBrowserAdapter
 * @property {BrowserAdapter["storage"]} storage
 * @property {BrowserAdapter["messaging"]} messaging
 * @property {BrowserAdapter["meta"]} meta
 * @property {ExtensionPermissions} [permissions]
 *
 * @typedef {Object} BrowserAdapter
 * @property {{
 *   get: (defaults: ExtensionConfig) => Promise<ExtensionConfig>,
 *   set: (partial: Partial<ExtensionConfig>) => Promise<void>,
 *   onChanged: (callback: (changes: Record<string, { oldValue?: unknown, newValue?: unknown }>) => void) => () => void
 * }} storage
 * @property {{
 *   sendToBackground: (message: Record<string, unknown>) => Promise<any>,
 *   onMessage: (handler: (message: any, sender: any) => Promise<any> | any) => () => void,
 *   openPort?: (name: string) => MessagePort | null,
 *   onConnect?: (handler: (port: MessagePort) => void) => () => void
 * }} messaging
 * @property {{
 *   sendToTab: (tabId: number, message: Record<string, unknown>) => Promise<boolean>
 * }} tabs
 * @property {ExtensionPermissions} [permissions]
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
 *   openOptionsPage: () => Promise<void>,
 *   setActionTitle?: (title: string) => Promise<void>,
 *   setBadge?: (tabId: number, options: { text?: string, color?: string }) => Promise<void>
 * }} ui
 * @property {{
 *   browserName: string,
 *   extensionVersion: string,
 *   extensionId?: string,
 *   optionsUrl?: string
 * }} meta
 * @property {{
 *   fetchText: (relativePath: string) => Promise<string>
 * }} [assets]
 */

export const REQUIRED_CONTENT_ADAPTER_DOMAINS = /* @__PURE__ */ Object.freeze([
  "storage",
  "messaging",
]);

/**
 * @param {ContentBrowserAdapter} adapter
 */
export function assertContentAdapter(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new TypeError("BrowserAdapter instance is required");
  }
  for (const domain of REQUIRED_CONTENT_ADAPTER_DOMAINS) {
    if (!adapter[domain] || typeof adapter[domain] !== "object") {
      throw new TypeError(`BrowserAdapter missing required domain: ${domain}`);
    }
  }
  return adapter;
}

export const REQUIRED_OPTIONS_ADAPTER_DOMAINS = /* @__PURE__ */ Object.freeze([
  "storage",
  "messaging",
]);

/**
 * @param {Partial<OptionsBrowserAdapter>} adapter
 */
export function assertOptionsAdapter(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new TypeError("Options adapter instance is required");
  }
  for (const domain of REQUIRED_OPTIONS_ADAPTER_DOMAINS) {
    if (!adapter[domain] || typeof adapter[domain] !== "object") {
      throw new TypeError(`Options adapter missing required domain: ${domain}`);
    }
  }
  return adapter;
}

export const REQUIRED_ADAPTER_DOMAINS = /* @__PURE__ */ Object.freeze([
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
