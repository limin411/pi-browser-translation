import { describe, expect, test } from "bun:test";
import { createWebExtensionAdapter } from "../extension/adapters/shared/background-adapter.js";
import {
  addListenerSafe,
  createWebExtensionContentAdapter,
  createWebExtensionContentMessaging,
  createWebExtensionStorage,
  getExtensionApi,
  isThenable,
} from "../extension/adapters/shared/content-adapter.js";
import { createWebExtensionOptionsAdapter } from "../extension/adapters/shared/options-adapter.js";

async function withGlobals(
  globals: { browser?: any; chrome?: any },
  fn: () => Promise<void> | void,
) {
  const prevBrowser = (globalThis as any).browser;
  const prevChrome = (globalThis as any).chrome;
  const apply = (name: "browser" | "chrome", value: any) => {
    if (value === undefined) delete (globalThis as any)[name];
    else (globalThis as any)[name] = value;
  };
  apply("browser", globals.browser);
  apply("chrome", globals.chrome);
  try {
    await fn();
  } finally {
    apply("browser", prevBrowser);
    apply("chrome", prevChrome);
  }
}

function makeEvent() {
  const listeners = new Set<(...args: any[]) => any>();
  return {
    listeners,
    addListener: (fn: any) => {
      listeners.add(fn);
    },
    removeListener: (fn: any) => {
      listeners.delete(fn);
    },
  };
}

function createPromiseBrowserFake() {
  const events: string[] = [];
  const calls: Record<string, any[]> = {
    storageGet: [],
    storageSet: [],
    sendMessage: [],
    tabsSendMessage: [],
    tabsCreate: [],
    openOptionsPage: [],
    setTitle: [],
    setBadgeText: [],
    setBadgeBackgroundColor: [],
    removeAll: [],
    create: [],
    update: [],
  };
  let failGet = false;
  let failSet = false;
  const onChanged = makeEvent();
  const onMessage = makeEvent();
  const onConnect = makeEvent();
  const onClicked = makeEvent();
  const onActionClicked = makeEvent();
  const onInstalled = makeEvent();
  const onStartup = makeEvent();

  const api: any = {
    runtime: {
      lastError: null,
      getManifest: () => ({ version: "0.4.0", version_name: "0.4.0-rc.1" }),
      getURL: (path: string) => `browser-extension://pi/${path}`,
      sendMessage: (...args: any[]) => {
        calls.sendMessage.push(args);
        if (args.length !== 1) {
          throw new Error("Too many arguments");
        }
        return Promise.resolve({ ok: true, echo: args[0] });
      },
      openOptionsPage: (...args: any[]) => {
        calls.openOptionsPage.push(args);
        if (args.length !== 0)
          return Promise.reject(new Error("Too many arguments"));
        return Promise.resolve();
      },
      onMessage,
      onConnect,
      onInstalled,
      onStartup,
    },
    storage: {
      local: {
        get: (...args: any[]) => {
          calls.storageGet.push(args);
          if (args.length !== 1) {
            throw new Error("Too many arguments");
          }
          if (failGet) return Promise.reject(new Error("disk error"));
          return Promise.resolve({ ...(args[0] || {}), fromBrowser: true });
        },
        set: (...args: any[]) => {
          calls.storageSet.push(args);
          if (args.length !== 1) {
            throw new Error("Too many arguments");
          }
          if (failSet) return Promise.reject(new Error("write error"));
          return Promise.resolve();
        },
      },
      onChanged,
    },
    tabs: {
      sendMessage: (...args: any[]) => {
        calls.tabsSendMessage.push(args);
        if (args.length !== 2) {
          throw new Error("Too many arguments");
        }
        if (args[0] === 999) return Promise.reject(new Error("no receiver"));
        return Promise.resolve();
      },
      create: (...args: any[]) => {
        calls.tabsCreate.push(args);
        if (args.length !== 1) {
          return Promise.reject(new Error("Too many arguments"));
        }
        return Promise.resolve({ id: 1 });
      },
    },
    action: {
      onClicked: onActionClicked,
      setTitle: (...args: any[]) => {
        calls.setTitle.push(args);
        if (args.length !== 1) {
          return Promise.reject(new Error("Too many arguments"));
        }
        return Promise.resolve();
      },
      setBadgeText: (...args: any[]) => {
        calls.setBadgeText.push(args);
        if (args.length !== 1) {
          return Promise.reject(new Error("Too many arguments"));
        }
        return Promise.resolve();
      },
      setBadgeBackgroundColor: (...args: any[]) => {
        calls.setBadgeBackgroundColor.push(args);
        if (args.length !== 1) {
          return Promise.reject(new Error("Too many arguments"));
        }
        return Promise.resolve();
      },
    },
    contextMenus: {
      onClicked,
      removeAll: (...args: any[]) => {
        calls.removeAll.push(args);
        if (args.length !== 0) {
          throw new Error("Too many arguments");
        }
        events.push("removeAll:start");
        return new Promise((resolve) => {
          setTimeout(() => {
            events.push("removeAll:done");
            resolve(undefined);
          }, 8);
        });
      },
      create: (...args: any[]) => {
        calls.create.push(args);
        const [item, cb] = args;
        if (args.length !== 2 || typeof cb !== "function") {
          throw new Error("create requires callback");
        }
        events.push(`create:${item.id}:start`);
        setTimeout(() => {
          events.push(`create:${item.id}:done`);
          cb();
        }, 8);
        return item.id;
      },
      update: (...args: any[]) => {
        calls.update.push(args);
        const [id] = args;
        if (args.length !== 2) {
          throw new Error("Too many arguments");
        }
        events.push(`update:${id}:start`);
        return new Promise((resolve) => {
          setTimeout(() => {
            events.push(`update:${id}:done`);
            resolve(undefined);
          }, 8);
        });
      },
    },
  };

  return {
    api,
    events,
    calls,
    eventsMap: {
      onChanged,
      onMessage,
      onConnect,
      onClicked,
      onActionClicked,
      onInstalled,
      onStartup,
    },
    setFailGet(value: boolean) {
      failGet = value;
    },
    setFailSet(value: boolean) {
      failSet = value;
    },
  };
}

describe("Shared WebExtension adapters", () => {
  test("getExtensionApi prefers the requested flavor and falls back safely", async () => {
    const browserApi = { flavor: "browser" };
    const chromeApi = { flavor: "chrome" };
    await withGlobals({ browser: browserApi, chrome: chromeApi }, () => {
      expect(getExtensionApi("browser")).toBe(browserApi);
      expect(getExtensionApi("chrome")).toBe(chromeApi);
    });
    await withGlobals({ browser: browserApi, chrome: undefined }, () => {
      expect(getExtensionApi("browser")).toBe(browserApi);
      expect(getExtensionApi("chrome")).toBe(browserApi);
    });
    await withGlobals({ browser: undefined, chrome: chromeApi }, () => {
      expect(getExtensionApi("browser")).toBe(chromeApi);
      expect(getExtensionApi("chrome")).toBe(chromeApi);
    });
    await withGlobals({ browser: undefined, chrome: undefined }, () => {
      expect(getExtensionApi("browser")).toBeNull();
      expect(getExtensionApi("chrome")).toBeNull();
    });
  });

  test("browser.* Promise-first mode avoids trailing callback arguments and propagates errors", async () => {
    const fake = createPromiseBrowserFake();
    await withGlobals({ browser: fake.api, chrome: undefined }, async () => {
      const readOnly = createWebExtensionStorage(fake.api, {
        apiFlavor: "browser",
        readOnly: true,
      });
      expect((readOnly as any).set).toBeUndefined();
      const defaults = { targetLang: "English" };
      const got = await readOnly.get(defaults);
      expect(got).toEqual({ targetLang: "English", fromBrowser: true });
      expect(fake.calls.storageGet[0].length).toBe(1);

      const changed: any[] = [];
      readOnly.onChanged((changes: any) => changed.push(changes));
      for (const listener of fake.eventsMap.onChanged.listeners) {
        listener({ a: { newValue: 1 } }, "sync");
        listener({ a: { newValue: 2 } }, "local");
      }
      expect(changed).toEqual([{ a: { newValue: 2 } }]);

      fake.setFailGet(true);
      await expect(readOnly.get(defaults)).rejects.toThrow("disk error");
      fake.setFailGet(false);

      const writable = createWebExtensionStorage(fake.api, {
        apiFlavor: "browser",
      });
      await writable.set({ targetLang: "Japanese" });
      expect(fake.calls.storageSet[0].length).toBe(1);
      fake.setFailSet(true);
      await expect(writable.set({ targetLang: "Korean" })).rejects.toThrow(
        "write error",
      );
      fake.setFailSet(false);

      const content = createWebExtensionContentAdapter({
        apiFlavor: "browser",
      });
      expect(Object.keys(content).sort()).toEqual(["messaging", "storage"]);
      expect((content.storage as any).set).toBeUndefined();

      const standaloneApi = createPromiseBrowserFake().api;
      const explicit = createWebExtensionStorage(standaloneApi, {
        apiFlavor: "browser",
        promiseNative: true,
      });
      expect(await explicit.get({ b: 2 })).toMatchObject({ b: 2 });

      const options = createWebExtensionOptionsAdapter({
        browserName: "safari",
        apiFlavor: "browser",
      });
      expect(options.meta).toEqual({
        browserName: "safari",
        extensionVersion: "0.4.0-rc.1",
      });
      expect(await options.storage.get({ x: 1 })).toMatchObject({
        x: 1,
        fromBrowser: true,
      });
      expect(
        await options.messaging.sendToBackground({ type: "PING" }),
      ).toEqual({ ok: true, echo: { type: "PING" } });
      expect(fake.calls.sendMessage[0].length).toBe(1);
    });
  });

  test("browser.* messaging.onMessage returns Promises for defined/Thenable replies, sanitizes errors, and passes undefined through", async () => {
    const fake = createPromiseBrowserFake();
    await withGlobals({ browser: fake.api, chrome: undefined }, async () => {
      const messaging = createWebExtensionContentMessaging(fake.api, {
        apiFlavor: "browser",
      });
      expect(
        messaging.onMessage((message: any) => {
          if (message.mode === "sync") return { ok: true, mode: "sync" };
          if (message.mode === "async") {
            return Promise.resolve({ ok: true, mode: "async" });
          }
          if (message.mode === "throw") {
            throw new Error("boom sk-1234567890abcdef Bearer topsecret");
          }
          if (message.mode === "reject") {
            return Promise.reject(
              new Error("rejected Basic dXNlcjpwYXNz sk-abcdefghijkl"),
            );
          }
          return undefined;
        }),
      );
      const listener = [...fake.eventsMap.onMessage.listeners][0];
      expect(typeof listener).toBe("function");

      const syncResult = listener({ mode: "sync" }, {});
      expect(isThenable(syncResult)).toBe(true);
      expect(syncResult).toBeInstanceOf(Promise);
      expect(await syncResult).toEqual({ ok: true, mode: "sync" });

      const asyncResult = listener({ mode: "async" }, {});
      expect(isThenable(asyncResult)).toBe(true);
      expect(await asyncResult).toEqual({ ok: true, mode: "async" });

      const undefinedResult = listener({ mode: "undefined" }, {});
      expect(undefinedResult).toBeUndefined();

      const thrown = await listener({ mode: "throw" }, {});
      expect(thrown.ok).toBe(false);
      expect(thrown.code).toBe("INTERNAL_ERROR");
      expect(thrown.error).toContain("[REDACTED]");
      expect(thrown.error).not.toContain("sk-1234567890abcdef");
      expect(thrown.error).not.toContain("topsecret");

      const rejected = await listener({ mode: "reject" }, {});
      expect(rejected.ok).toBe(false);
      expect(rejected.code).toBe("INTERNAL_ERROR");
      expect(rejected.error).toContain("[REDACTED]");
      expect(rejected.error).not.toContain("sk-abcdefghijkl");
      expect(rejected.error).not.toContain("dXNlcjpwYXNz");
    });
  });

  test("browser.* background adapter serializes contextMenus create (sync ID + callback) and Promise update, and handles tabs/options fallback", async () => {
    const fake = createPromiseBrowserFake();
    await withGlobals({ browser: fake.api, chrome: undefined }, async () => {
      const adapter = createWebExtensionAdapter({
        browserName: "firefox",
        apiFlavor: "browser",
      });
      expect(adapter.meta).toEqual({
        browserName: "firefox",
        extensionVersion: "0.4.0-rc.1",
        optionsUrl: "browser-extension://pi/options.html",
      });

      const setupPromise = adapter.contextMenus.setup([
        { id: "m1", title: "1" },
        { id: "m2", title: "2" },
      ]);
      const updatePromise = adapter.contextMenus.update("m1", {
        title: "1b",
      });
      await Promise.all([setupPromise, updatePromise]);
      expect(fake.events).toEqual([
        "removeAll:start",
        "removeAll:done",
        "create:m1:start",
        "create:m1:done",
        "create:m2:start",
        "create:m2:done",
        "update:m1:start",
        "update:m1:done",
      ]);
      expect(fake.calls.removeAll[0].length).toBe(0);
      expect(fake.calls.create.map((args) => args.length)).toEqual([2, 2]);
      expect(fake.calls.update[0].length).toBe(2);

      expect(
        await adapter.tabs.sendToTab(7, { type: "TOGGLE_TRANSLATE" }),
      ).toBe(true);
      expect(fake.calls.tabsSendMessage[0]).toEqual([
        7,
        { type: "TOGGLE_TRANSLATE" },
      ]);
      expect(await adapter.tabs.sendToTab(999, { type: "IGNORED" })).toBe(
        false,
      );
      expect(fake.calls.tabsSendMessage[1].length).toBe(2);

      await adapter.ui.setActionTitle("Open settings");
      expect(fake.calls.setTitle[0]).toEqual([{ title: "Open settings" }]);

      await adapter.ui.setBadge(7, { text: "…", color: "#2563eb" });
      expect(fake.calls.setBadgeText[0]).toEqual([{ tabId: 7, text: "…" }]);
      expect(fake.calls.setBadgeBackgroundColor[0]).toEqual([
        { tabId: 7, color: "#2563eb" },
      ]);
      await adapter.ui.setBadge(7, { text: "" });
      expect(fake.calls.setBadgeText[1]).toEqual([{ tabId: 7, text: "" }]);
      expect(fake.calls.setBadgeBackgroundColor.length).toBe(1);
      await adapter.ui.setBadge(null as any, { text: "!" });
      expect(fake.calls.setBadgeText.length).toBe(2);

      await adapter.ui.openOptionsPage();
      expect(fake.calls.openOptionsPage[0].length).toBe(0);
      expect(fake.calls.tabsCreate.length).toBe(0);

      fake.api.runtime.openOptionsPage = () =>
        Promise.reject(new Error("unsupported"));
      await adapter.ui.openOptionsPage();
      expect(fake.calls.tabsCreate[0].length).toBe(1);
      expect(fake.calls.tabsCreate[0][0]).toEqual({
        url: "browser-extension://pi/options.html",
      });

      fake.api.runtime.openOptionsPage = () => {
        throw new Error("sync failure");
      };
      await adapter.ui.openOptionsPage();
      expect(fake.calls.tabsCreate.length).toBe(2);

      fake.api.runtime.openOptionsPage = undefined;
      await adapter.ui.openOptionsPage();
      expect(fake.calls.tabsCreate.length).toBe(3);

      let actionSeen: any = null;
      const offAction = adapter.triggers.onActionClicked((tab: any) => {
        actionSeen = tab;
      });
      for (const listener of fake.eventsMap.onActionClicked.listeners) {
        listener({ id: 3 });
      }
      expect(actionSeen).toEqual({ id: 3 });
      offAction();

      let installedCount = 0;
      const offLifecycle = adapter.triggers.onInstalledOrStartup(() => {
        installedCount += 1;
      });
      for (const listener of fake.eventsMap.onInstalled.listeners) listener();
      for (const listener of fake.eventsMap.onStartup.listeners) listener();
      expect(installedCount).toBe(2);
      offLifecycle();

      const connected: any[] = [];
      const offConnect = adapter.messaging.onConnect((port: any) => {
        connected.push(port.name);
      });
      for (const listener of fake.eventsMap.onConnect.listeners) {
        listener({
          name: "pi-trans-stream",
          sender: { tab: { url: "https://example.com" } },
          postMessage() {},
          onMessage: makeEvent(),
          onDisconnect: makeEvent(),
          disconnect() {},
        });
      }
      expect(connected).toEqual(["pi-trans-stream"]);
      offConnect();
      expect(fake.eventsMap.onConnect.listeners.size).toBe(0);
    });
  });

  test("chrome.* callback+thenable mode parity for storage, messaging, contextMenus, tabs and options fallback", async () => {
    const events: string[] = [];
    const calls: Record<string, any[]> = {
      storageGet: [],
      storageSet: [],
      sendMessage: [],
      tabsSendMessage: [],
      tabsCreate: [],
      setTitle: [],
      setBadgeText: [],
      setBadgeBackgroundColor: [],
      removeAll: [],
      create: [],
      update: [],
    };
    let failGet = false;
    let onMessageListener: any = null;
    let onChangedListener: any = null;
    let menuClickedListener: any = null;
    const api: any = {
      runtime: {
        lastError: null,
        getManifest: () => ({ version: "0.5.0" }),
        getURL: (p: string) => `chrome-extension://pi/${p}`,
        openOptionsPage: () => {
          throw new Error("options page unavailable");
        },
        sendMessage: (...args: any[]) => {
          calls.sendMessage.push(args);
          return Promise.resolve({ ok: true, via: "promise" });
        },
        onMessage: {
          addListener: (fn: any) => {
            onMessageListener = fn;
          },
          removeListener: () => {},
        },
        onConnect: makeEvent(),
        onInstalled: makeEvent(),
        onStartup: makeEvent(),
      },
      storage: {
        local: {
          get: (...args: any[]) => {
            calls.storageGet.push(args);
            const [def, cb] = args;
            if (failGet) {
              api.runtime.lastError = { message: "disk error" };
              cb({});
              api.runtime.lastError = null;
              return;
            }
            cb({ ...def, fromChrome: true });
          },
          set: (...args: any[]) => {
            calls.storageSet.push(args);
            const [, cb] = args;
            cb();
          },
        },
        onChanged: {
          addListener: (fn: any) => {
            onChangedListener = fn;
          },
          removeListener: () => {},
        },
      },
      tabs: {
        sendMessage: (...args: any[]) => {
          calls.tabsSendMessage.push(args);
          args[2]?.();
        },
        create: (...args: any[]) => {
          calls.tabsCreate.push(args);
          args[1]?.();
        },
      },
      action: {
        onClicked: makeEvent(),
        setTitle: (...args: any[]) => {
          calls.setTitle.push(args);
          args[1]?.();
        },
        setBadgeText: (...args: any[]) => {
          calls.setBadgeText.push(args);
          args[1]?.();
        },
        setBadgeBackgroundColor: (...args: any[]) => {
          calls.setBadgeBackgroundColor.push(args);
          args[1]?.();
        },
      },
      contextMenus: {
        onClicked: {
          addListener: (fn: any) => {
            menuClickedListener = fn;
          },
          removeListener: () => {},
        },
        removeAll: (...args: any[]) => {
          calls.removeAll.push(args);
          events.push("removeAll:start");
          setTimeout(() => {
            events.push("removeAll:done");
            args[0]?.();
          }, 5);
        },
        create: (...args: any[]) => {
          calls.create.push(args);
          const [item, cb] = args;
          events.push(`create:${item.id}:start`);
          setTimeout(() => {
            events.push(`create:${item.id}:done`);
            cb?.();
          }, 5);
          return item.id;
        },
        update: (...args: any[]) => {
          calls.update.push(args);
          const [id, , cb] = args;
          events.push(`update:${id}:start`);
          setTimeout(() => {
            events.push(`update:${id}:done`);
            cb?.();
          }, 5);
        },
      },
    };

    await withGlobals({ chrome: api, browser: undefined }, async () => {
      const adapter = createWebExtensionAdapter({
        browserName: "edge",
        apiFlavor: "chrome",
      });
      expect(adapter.meta).toEqual({
        browserName: "edge",
        extensionVersion: "0.5.0",
        optionsUrl: "chrome-extension://pi/options.html",
      });

      const storage = createWebExtensionStorage(api, {
        apiFlavor: "chrome",
      });
      expect(await storage.get({ a: 1 })).toEqual({ a: 1, fromChrome: true });
      expect(calls.storageGet[0].length).toBe(2);
      failGet = true;
      await expect(storage.get({ a: 1 })).rejects.toThrow("disk error");
      failGet = false;
      await storage.set({ a: 2 });
      expect(calls.storageSet[0].length).toBe(2);

      const changed: any[] = [];
      storage.onChanged((ch: any) => changed.push(ch));
      onChangedListener({ a: { newValue: 1 } }, "sync");
      onChangedListener({ a: { newValue: 2 } }, "local");
      expect(changed).toEqual([{ a: { newValue: 2 } }]);

      const messaging = createWebExtensionContentMessaging(api, {
        apiFlavor: "chrome",
      });
      expect(await messaging.sendToBackground({ type: "PING" })).toEqual({
        ok: true,
        via: "promise",
      });
      expect(calls.sendMessage[0].length).toBe(2);

      const replies: any[] = [];
      messaging.onMessage((m: any) => {
        if (m.mode === "throw") throw new Error("boom sk-1234567890abcdef");
        if (m.mode === "async") {
          return Promise.resolve({ ok: true, mode: "async" });
        }
        if (m.mode === "undefined") return undefined;
        return { ok: true, mode: m.mode };
      });
      expect(
        onMessageListener({ mode: "sync" }, {}, (r: any) => replies.push(r)),
      ).toBe(false);
      expect(replies[0]).toEqual({ ok: true, mode: "sync" });

      const asyncKeep = onMessageListener({ mode: "async" }, {}, (r: any) =>
        replies.push(r),
      );
      expect(asyncKeep).toBe(true);
      await Bun.sleep(5);
      expect(replies[1]).toEqual({ ok: true, mode: "async" });

      expect(
        onMessageListener({ mode: "throw" }, {}, (r: any) => replies.push(r)),
      ).toBe(false);
      expect(replies[2].ok).toBe(false);
      expect(replies[2].error).not.toContain("sk-1234567890abcdef");

      const beforeUndefined = replies.length;
      expect(
        onMessageListener({ mode: "undefined" }, {}, (r: any) =>
          replies.push(r),
        ),
      ).toBe(false);
      expect(replies.length).toBe(beforeUndefined);

      const setupP = adapter.contextMenus.setup([
        { id: "m1", title: "1" },
        { id: "m2", title: "2" },
      ]);
      const updateP = adapter.contextMenus.update("m1", { title: "1b" });
      await Promise.all([setupP, updateP]);
      expect(events).toEqual([
        "removeAll:start",
        "removeAll:done",
        "create:m1:start",
        "create:m1:done",
        "create:m2:start",
        "create:m2:done",
        "update:m1:start",
        "update:m1:done",
      ]);
      expect(calls.removeAll[0].length).toBe(1);
      expect(calls.create.map((args) => args.length)).toEqual([2, 2]);
      expect(calls.update[0].length).toBe(3);

      expect(
        await adapter.tabs.sendToTab(4, { type: "TOGGLE_TRANSLATE" }),
      ).toBe(true);
      expect(calls.tabsSendMessage[0].length).toBe(3);
      await adapter.ui.setActionTitle("Title");
      expect(calls.setTitle[0].length).toBe(2);
      await adapter.ui.setBadge(4, { text: "✓", color: "#16a34a" });
      expect(calls.setBadgeText[0]).toEqual([
        { tabId: 4, text: "✓" },
        expect.any(Function),
      ]);
      expect(calls.setBadgeBackgroundColor[0]).toEqual([
        { tabId: 4, color: "#16a34a" },
        expect.any(Function),
      ]);
      await adapter.ui.openOptionsPage();
      expect(calls.tabsCreate[0]).toEqual([
        { url: "chrome-extension://pi/options.html" },
        expect.any(Function),
      ]);

      let clickedInfo: any = null;
      adapter.contextMenus.onClicked((info: any) => {
        clickedInfo = info;
      });
      menuClickedListener({ menuItemId: "m1" }, { id: 1 });
      expect(clickedInfo).toEqual({ menuItemId: "m1" });
    });
  });

  test("chrome callback mode openOptionsPage falls back to tabs.create when runtime.lastError is set", async () => {
    const openCalls: any[] = [];
    const createCalls: any[] = [];
    const api: any = {
      runtime: {
        lastError: null,
        getManifest: () => ({ version: "0.7.0" }),
        getURL: (p: string) => `chrome-extension://pi/${p}`,
        openOptionsPage: (...args: any[]) => {
          openCalls.push(args);
          const cb = args[0];
          api.runtime.lastError = { message: "options page unavailable" };
          cb?.();
          api.runtime.lastError = null;
        },
      },
      tabs: {
        create: (...args: any[]) => {
          createCalls.push(args);
          args[1]?.();
        },
      },
    };

    await withGlobals({ chrome: api, browser: undefined }, async () => {
      const adapter = createWebExtensionAdapter({
        browserName: "chrome",
        apiFlavor: "chrome",
      });
      await adapter.ui.openOptionsPage();
    });

    expect(openCalls).toHaveLength(1);
    expect(openCalls[0]).toHaveLength(1);
    expect(typeof openCalls[0][0]).toBe("function");
    expect(createCalls).toHaveLength(1);
    expect(createCalls[0]).toHaveLength(2);
    expect(createCalls[0][0]).toEqual({
      url: "chrome-extension://pi/options.html",
    });
    expect(typeof createCalls[0][1]).toBe("function");
  });

  test("meta.browserName is reported for all four targets", async () => {
    const sharedBrowser = createPromiseBrowserFake().api;
    sharedBrowser.runtime.getManifest = () => ({ version: "0.6.0" });
    const sharedChrome = {
      runtime: {
        lastError: null,
        getManifest: () => ({ version: "0.6.0" }),
        onMessage: makeEvent(),
        onConnect: makeEvent(),
        onInstalled: makeEvent(),
        onStartup: makeEvent(),
        sendMessage: () => Promise.resolve({ ok: true }),
      },
      storage: {
        local: {
          get: (def: any) => Promise.resolve(def),
          set: () => Promise.resolve(),
        },
        onChanged: makeEvent(),
      },
    };
    await withGlobals({ browser: sharedBrowser, chrome: sharedChrome }, () => {
      for (const [browserName, apiFlavor] of [
        ["chrome", "chrome"],
        ["edge", "chrome"],
        ["firefox", "browser"],
        ["safari", "browser"],
      ] as const) {
        const background = createWebExtensionAdapter({
          browserName,
          apiFlavor,
        });
        expect(background.meta).toEqual({
          browserName,
          extensionVersion: "0.6.0",
          ...(apiFlavor === "browser"
            ? { optionsUrl: "browser-extension://pi/options.html" }
            : {}),
        });
        const options = createWebExtensionOptionsAdapter({
          browserName,
          apiFlavor,
        });
        expect(options.meta).toEqual({
          browserName,
          extensionVersion: "0.6.0",
        });
      }
    });
  });

  test("meta exposes extensionId and optionsUrl when runtime provides them and omits missing identity", () => {
    const withIdentity = createWebExtensionAdapter({
      browserName: "chrome",
      apiFlavor: "chrome",
      api: {
        runtime: {
          id: "ext-id-123",
          getURL: (path: string) => `chrome-extension://ext-id-123/${path}`,
          getManifest: () => ({ version: "1.2.3" }),
        },
      },
    });
    expect(withIdentity.meta).toEqual({
      browserName: "chrome",
      extensionVersion: "1.2.3",
      extensionId: "ext-id-123",
      optionsUrl: "chrome-extension://ext-id-123/options.html",
    });

    const noIdentity = createWebExtensionAdapter({
      browserName: "firefox",
      apiFlavor: "browser",
      promiseNative: true,
      api: { runtime: { getManifest: () => ({ version: "1.2.3" }) } },
    });
    expect(noIdentity.meta).toEqual({
      browserName: "firefox",
      extensionVersion: "1.2.3",
    });

    const emptyIdentity = createWebExtensionAdapter({
      browserName: "chrome",
      apiFlavor: "chrome",
      api: {
        runtime: {
          id: "",
          getURL: () => "",
          getManifest: () => ({ version: "1.2.3" }),
        },
      },
    });
    expect(emptyIdentity.meta).toEqual({
      browserName: "chrome",
      extensionVersion: "1.2.3",
    });

    const throwingGetUrl = createWebExtensionAdapter({
      browserName: "safari",
      apiFlavor: "browser",
      promiseNative: true,
      api: {
        runtime: {
          id: "safari-id",
          getURL: () => {
            throw new Error("no url");
          },
          getManifest: () => ({ version: "1.2.3" }),
        },
      },
    });
    expect(throwingGetUrl.meta).toEqual({
      browserName: "safari",
      extensionVersion: "1.2.3",
      extensionId: "safari-id",
    });
  });

  test("background assets.fetchText resolves extension URLs, validates relative paths, and surfaces load failures", async () => {
    const fetchedUrls: string[] = [];
    const adapter = createWebExtensionAdapter({
      browserName: "chrome",
      apiFlavor: "chrome",
      api: {
        runtime: {
          getURL: (path: string) => `chrome-extension://ext-id/${path}`,
          getManifest: () => ({ version: "0.5.0" }),
        },
      },
      fetchImpl: async (url: string) => {
        fetchedUrls.push(url);
        return {
          ok: true,
          status: 200,
          text: async () => '{"settings":"设置"}',
        };
      },
    });
    expect(await adapter.assets.fetchText("dict/en-zh-cn.json")).toBe(
      '{"settings":"设置"}',
    );
    expect(fetchedUrls).toEqual([
      "chrome-extension://ext-id/dict/en-zh-cn.json",
    ]);

    for (const badPath of ["", "/dict/a.json", "../secret", "dict\\a.json"]) {
      await expect(adapter.assets.fetchText(badPath)).rejects.toThrow(
        /Invalid extension asset path/,
      );
    }

    const failing = createWebExtensionAdapter({
      browserName: "firefox",
      apiFlavor: "browser",
      promiseNative: true,
      api: {
        runtime: {
          getURL: (path: string) => `moz-extension://ext-id/${path}`,
          getManifest: () => ({ version: "0.5.0" }),
        },
      },
      fetchImpl: async () => ({
        ok: false,
        status: 404,
        text: async () => "missing",
      }),
    });
    await expect(
      failing.assets.fetchText("dict/en-zh-cn.json"),
    ).rejects.toThrow(/Failed to load extension asset/);
  });

  test("permissions helper supports promise-native browser.* APIs, sync request calls, fail-open contains, and change subscriptions", async () => {
    const onAdded = makeEvent();
    const onRemoved = makeEvent();
    const calls: Record<string, any[]> = { contains: [], request: [] };
    let requestInvokedSync = false;
    const containsResult = false;
    const requestResult = true;

    const permissionsApi: any = {
      contains: (...args: any[]) => {
        calls.contains.push(args);
        if (args.length !== 1) {
          return Promise.reject(new Error("Too many arguments"));
        }
        return Promise.resolve(containsResult);
      },
      request: (...args: any[]) => {
        requestInvokedSync = true;
        calls.request.push(args);
        if (args.length !== 1) {
          return Promise.reject(new Error("Too many arguments"));
        }
        return Promise.resolve(requestResult);
      },
      onAdded,
      onRemoved,
    };

    const fake = createPromiseBrowserFake();
    fake.api.runtime.getManifest = () => ({
      version: "0.4.0",
      host_permissions: ["https://*/*", " ", 123, "http://localhost/*"],
    });
    fake.api.permissions = permissionsApi;

    await withGlobals({ browser: fake.api, chrome: undefined }, async () => {
      const options = createWebExtensionOptionsAdapter({
        browserName: "firefox",
        apiFlavor: "browser",
      });
      const background = createWebExtensionAdapter({
        browserName: "firefox",
        apiFlavor: "browser",
      });
      expect(options.permissions).toBeDefined();
      expect(background.permissions).toBeDefined();
      expect(options.permissions?.requiredOrigins).toEqual([
        "https://*/*",
        "http://localhost/*",
      ]);
      expect(Object.isFrozen(options.permissions?.requiredOrigins)).toBe(true);

      const content = createWebExtensionContentAdapter({
        apiFlavor: "browser",
      });
      expect("permissions" in content).toBe(false);
      expect((content as any).permissions).toBeUndefined();

      expect(await options.permissions?.contains()).toBe(false);
      expect(calls.contains[0]).toEqual([
        { origins: ["https://*/*", "http://localhost/*"] },
      ]);
      expect(calls.contains[0].length).toBe(1);

      expect(
        await background.permissions?.request(["https://example.com/*", ""]),
      ).toBe(true);
      expect(requestInvokedSync).toBe(true);
      expect(calls.request[0]).toEqual([
        { origins: ["https://example.com/*"] },
      ]);
      expect(calls.request[0].length).toBe(1);

      // Explicit origins with no valid entries resolve false without calling the API.
      expect(await background.permissions?.request([])).toBe(false);
      expect(calls.request.length).toBe(1);

      // Promise rejection resolves false, and user-gesture invocation stays synchronous.
      requestInvokedSync = false;
      permissionsApi.request = (...args: any[]) => {
        requestInvokedSync = true;
        calls.request.push(args);
        return Promise.reject(new Error("user denied"));
      };
      const deniedPromise = background.permissions?.request();
      expect(requestInvokedSync).toBe(true);
      expect(await deniedPromise).toBe(false);

      // Unexpected contains errors fail open so restricted runtimes stay usable.
      permissionsApi.contains = () => Promise.reject(new Error("restricted"));
      expect(await background.permissions?.contains()).toBe(true);

      let changes = 0;
      const off = options.permissions?.onChanged(() => {
        changes += 1;
      });
      expect(typeof off).toBe("function");
      for (const listener of onAdded.listeners) listener();
      for (const listener of onRemoved.listeners) listener();
      expect(changes).toBe(2);
      off?.();
      expect(onAdded.listeners.size).toBe(0);
      expect(onRemoved.listeners.size).toBe(0);
      expect(options.permissions?.onChanged(null as any)()).toBeUndefined();
    });
  });

  test("permissions helper uses chrome.* callback mode with runtime.lastError and omits permissions when the API is absent", async () => {
    let lastError: any = null;
    const onAdded = makeEvent();
    const onRemoved = makeEvent();
    const calls: Record<string, any[]> = { contains: [], request: [] };
    const api: any = {
      runtime: {
        get lastError() {
          return lastError;
        },
        getManifest: () => ({
          version: "0.4.0",
          host_permissions: ["https://*/*"],
        }),
      },
      permissions: {
        contains: (...args: any[]) => {
          calls.contains.push(args);
          const [, cb] = args;
          if (args.length !== 2 || typeof cb !== "function") {
            throw new Error("contains requires callback");
          }
          cb(true);
        },
        request: (...args: any[]) => {
          calls.request.push(args);
          const [, cb] = args;
          if (args.length !== 2 || typeof cb !== "function") {
            throw new Error("request requires callback");
          }
          cb(true);
        },
        onAdded,
        onRemoved,
      },
    };

    await withGlobals({ chrome: api, browser: undefined }, async () => {
      const adapter = createWebExtensionAdapter({
        browserName: "chrome",
        apiFlavor: "chrome",
      });
      expect(adapter.permissions).toBeDefined();
      expect(await adapter.permissions?.contains()).toBe(true);
      expect(calls.contains[0].length).toBe(2);
      expect(typeof calls.contains[0][1]).toBe("function");

      // runtime.lastError fails open for contains.
      lastError = { message: "restricted" };
      api.permissions.contains = (...args: any[]) => {
        calls.contains.push(args);
        args[1]?.(false);
      };
      expect(await adapter.permissions?.contains()).toBe(true);
      lastError = null;

      let invoked = false;
      const origRequest = api.permissions.request;
      api.permissions.request = (...args: any[]) => {
        invoked = true;
        return origRequest(...args);
      };
      const requestPromise = adapter.permissions?.request();
      expect(invoked).toBe(true);
      expect(await requestPromise).toBe(true);
      expect(calls.request[0].length).toBe(2);

      // runtime.lastError on request resolves false.
      lastError = { message: "denied" };
      expect(await adapter.permissions?.request()).toBe(false);
      lastError = null;

      // Explicit false from contains propagates.
      api.permissions.contains = (...args: any[]) => {
        calls.contains.push(args);
        args[1]?.(false);
      };
      expect(await adapter.permissions?.contains()).toBe(false);

      // Options adapter with no permissions API preserves its exact legacy shape.
      const legacyOptions = createWebExtensionOptionsAdapter({
        browserName: "chrome",
        apiFlavor: "chrome",
        api: {
          runtime: { getManifest: () => ({ version: "0.4.0" }) },
        },
      });
      expect(Object.keys(legacyOptions).sort()).toEqual([
        "messaging",
        "meta",
        "storage",
      ]);
    });
  });

  test("addListenerSafe is a no-op on missing events and unregisters cleanly", () => {
    expect(typeof addListenerSafe(null, () => {})).toBe("function");
    expect(addListenerSafe(null, () => {})()).toBeUndefined();
    const event = makeEvent();
    let count = 0;
    const off = addListenerSafe(event, () => {
      count += 1;
    });
    for (const listener of event.listeners) listener();
    off();
    expect(count).toBe(1);
    expect(event.listeners.size).toBe(0);
  });
});
