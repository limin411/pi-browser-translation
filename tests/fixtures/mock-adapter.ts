import { DEFAULT_CONFIG } from "../../extension/core/protocol.js";
import type { StubDocument } from "./dom-stub.ts";

export async function waitFor(
  predicate: () => boolean,
  timeoutMs = 1500,
  label = "condition",
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await Bun.sleep(5);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

export function makeTextElement(
  doc: StubDocument,
  text: string,
  tag = "p",
  parent: any = doc.body,
) {
  const element = doc.createElement(tag);
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

export interface MockAdapterOptions {
  extensionVersion?: string;
  sendToBackground?: (message: any) => Promise<any>;
}

export function createMockAdapter(
  initialConfig: Record<string, unknown> = {},
  options: MockAdapterOptions = {},
) {
  const store: Record<string, any> = {
    ...DEFAULT_CONFIG,
    ...initialConfig,
  };
  const calls: Record<string, any[]> & { openOptions: number } = {
    storageGet: [],
    storageSet: [],
    backgroundMessages: [],
    tabMessages: [],
    menuSetups: [],
    menuUpdates: [],
    actionTitles: [],
    badgeCalls: [],
    openOptions: 0,
  };
  const listeners: Record<string, Array<(...args: any[]) => any>> = {
    storage: [],
    message: [],
    menuClicked: [],
    installed: [],
    action: [],
  };

  const adapter = {
    storage: {
      async get(defaults: any) {
        calls.storageGet.push(defaults);
        return { ...defaults, ...store };
      },
      async set(partial: any) {
        const old = { ...store };
        Object.assign(store, partial);
        calls.storageSet.push(partial);
        const changes: Record<string, any> = {};
        for (const key of Object.keys(partial)) {
          changes[key] = { oldValue: old[key], newValue: store[key] };
        }
        for (const listener of [...listeners.storage]) {
          listener(changes);
        }
      },
      onChanged(callback: any) {
        listeners.storage.push(callback);
        return () => {
          const index = listeners.storage.indexOf(callback);
          if (index !== -1) listeners.storage.splice(index, 1);
        };
      },
    },
    messaging: {
      async sendToBackground(message: any) {
        calls.backgroundMessages.push(message);
        if (options.sendToBackground) {
          return options.sendToBackground(message);
        }
        return { ok: true };
      },
      onMessage(handler: any) {
        listeners.message.push(handler);
        return () => {
          const index = listeners.message.indexOf(handler);
          if (index !== -1) listeners.message.splice(index, 1);
        };
      },
    },
    tabs: {
      async sendToTab(tabId: number, message: any) {
        calls.tabMessages.push({ tabId, ...message });
      },
    },
    contextMenus: {
      async setup(items: any[]) {
        calls.menuSetups.push(items);
      },
      async update(id: string, props: any) {
        calls.menuUpdates.push({ id, ...props });
      },
      onClicked(callback: any) {
        listeners.menuClicked.push(callback);
        return () => {
          const index = listeners.menuClicked.indexOf(callback);
          if (index !== -1) listeners.menuClicked.splice(index, 1);
        };
      },
    },
    triggers: {
      onActionClicked(callback: any) {
        listeners.action.push(callback);
        return () => {
          const index = listeners.action.indexOf(callback);
          if (index !== -1) listeners.action.splice(index, 1);
        };
      },
      onInstalledOrStartup(callback: any) {
        listeners.installed.push(callback);
        return () => {
          const index = listeners.installed.indexOf(callback);
          if (index !== -1) listeners.installed.splice(index, 1);
        };
      },
    },
    ui: {
      async openOptionsPage() {
        calls.openOptions += 1;
      },
      async setActionTitle(title: string) {
        calls.actionTitles.push(title);
      },
      async setBadge(
        tabId: number,
        options: { text?: string; color?: string },
      ) {
        calls.badgeCalls.push({ tabId, ...options });
      },
    },
    meta: {
      browserName: "chrome",
      extensionVersion: options.extensionVersion ?? "0.2.0",
    },
  };

  return { adapter, store, calls, listeners };
}
