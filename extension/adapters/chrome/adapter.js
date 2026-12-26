export function createChromeAdapter() {
  const manifest =
    typeof chrome !== "undefined" && chrome.runtime?.getManifest
      ? chrome.runtime.getManifest()
      : { version: "0.0.0" };

  return {
    storage: {
      async get(_defaults) {
        throw new Error("Not implemented: extension/adapters/chrome/adapter.js#storage.get");
      },
      async set(_partial) {
        throw new Error("Not implemented: extension/adapters/chrome/adapter.js#storage.set");
      },
      onChanged(_callback) {
        throw new Error("Not implemented: extension/adapters/chrome/adapter.js#storage.onChanged");
      },
    },
    messaging: {
      async sendToBackground(_message) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#messaging.sendToBackground",
        );
      },
      onMessage(_handler) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#messaging.onMessage",
        );
      },
    },
    tabs: {
      async sendToTab(_tabId, _message) {
        throw new Error("Not implemented: extension/adapters/chrome/adapter.js#tabs.sendToTab");
      },
    },
    contextMenus: {
      async setup(_items) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#contextMenus.setup",
        );
      },
      async update(_id, _props) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#contextMenus.update",
        );
      },
      onClicked(_callback) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#contextMenus.onClicked",
        );
      },
    },
    triggers: {
      onActionClicked(_callback) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#triggers.onActionClicked",
        );
      },
      onInstalledOrStartup(_callback) {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#triggers.onInstalledOrStartup",
        );
      },
    },
    ui: {
      async openOptionsPage() {
        throw new Error(
          "Not implemented: extension/adapters/chrome/adapter.js#ui.openOptionsPage",
        );
      },
    },
    meta: {
      browserName: "chrome",
      extensionVersion: manifest.version_name || manifest.version || "0.0.0",
    },
  };
}
