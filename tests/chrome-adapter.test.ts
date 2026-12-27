import { describe, expect, test } from "bun:test";
import { createChromeAdapter } from "../extension/adapters/chrome/adapter.js";
import {
  createChromeContentMessaging,
  createChromeStorage,
  wrapChromePort,
} from "../extension/adapters/chrome/content-adapter.js";
import { createChromeOptionsAdapter } from "../extension/adapters/chrome/options-adapter.js";

function withChrome(fakeChrome: any, fn: () => Promise<void> | void) {
  const prev = (globalThis as any).chrome;
  (globalThis as any).chrome = fakeChrome;
  const finish = () => {
    if (prev === undefined) delete (globalThis as any).chrome;
    else (globalThis as any).chrome = prev;
  };
  try {
    const out = fn();
    if (out && typeof (out as any).then === "function") {
      return (out as Promise<void>).finally(finish);
    }
    finish();
  } catch (err) {
    finish();
    throw err;
  }
}

describe("Chrome adapters hardening", () => {
  test("createChromeStorage propagates read errors, filters local area only, and supports readOnly", async () => {
    const changed: any[] = [];
    let onChangedFn: any = null;
    const api = {
      runtime: { lastError: null as any },
      storage: {
        local: {
          get: (_def: any, cb: any) => {
            api.runtime.lastError = { message: "disk error" };
            cb({});
            api.runtime.lastError = null;
          },
          set: (_val: any, cb: any) => cb(),
        },
        onChanged: {
          addListener: (fn: any) => {
            onChangedFn = fn;
          },
          removeListener: () => {},
        },
      },
    };
    const roStorage = createChromeStorage(api, { readOnly: true });
    expect((roStorage as any).set).toBeUndefined();
    await expect(roStorage.get({ a: 1 })).rejects.toThrow("disk error");

    roStorage.onChanged((ch: any) => changed.push(ch));
    onChangedFn({ a: { newValue: 1 } }, "sync");
    onChangedFn({ a: { newValue: 2 } }, "local");
    expect(changed).toEqual([{ a: { newValue: 2 } }]);
  });

  test("createChromeContentMessaging handles sync/async/throw and sanitizes errors", async () => {
    let listener: any = null;
    const api = {
      runtime: {
        lastError: null,
        sendMessage: (m: any, cb: any) => cb({ echo: m }),
        onMessage: {
          addListener: (fn: any) => {
            listener = fn;
          },
          removeListener: () => {},
        },
      },
    };
    const msg = createChromeContentMessaging(api);
    const replies: any[] = [];
    msg.onMessage(async (m: any) => {
      if (m.mode === "throw") {
        throw new Error("boom sk-1234567890abcdef");
      }
      return { ok: true, mode: m.mode };
    });

    const keepOpen = listener({ mode: "ok" }, {}, (r: any) => replies.push(r));
    expect(keepOpen).toBe(true);
    await Bun.sleep(10);
    expect(replies[0]).toEqual({ ok: true, mode: "ok" });

    listener({ mode: "throw" }, {}, (r: any) => replies.push(r));
    await Bun.sleep(10);
    expect(replies[1].ok).toBe(false);
    expect(replies[1].error).not.toContain("sk-1234567890abcdef");
  });

  test("wrapChromePort preserves sender and createChromeAdapter serializes contextMenus string-returning create + update", async () => {
    const port = wrapChromePort({
      name: "pi-trans-stream",
      sender: { tab: { url: "https://example.com/a" } },
      postMessage() {},
      onMessage: { addListener() {}, removeListener() {} },
      onDisconnect: { addListener() {}, removeListener() {} },
      disconnect() {},
    });
    expect(port.sender).toEqual({ tab: { url: "https://example.com/a" } });

    const events: string[] = [];
    const fakeChrome = {
      runtime: {
        lastError: null,
        getManifest: () => ({ version: "0.2.0" }),
        onInstalled: { addListener() {}, removeListener() {} },
        onStartup: { addListener() {}, removeListener() {} },
        onMessage: { addListener() {}, removeListener() {} },
        onConnect: { addListener() {}, removeListener() {} },
      },
      storage: {
        local: {
          get: (_d: any, cb: any) => cb({}),
          set: (_v: any, cb: any) => cb(),
        },
        onChanged: { addListener() {}, removeListener() {} },
      },
      tabs: { sendMessage: (_id: any, _m: any, cb: any) => cb?.() },
      action: {
        onClicked: { addListener() {}, removeListener() {} },
        setTitle: (_p: any, cb: any) => cb?.(),
      },
      contextMenus: {
        onClicked: { addListener() {}, removeListener() {} },
        removeAll: (cb: any) => {
          events.push("removeAll:start");
          setTimeout(() => {
            events.push("removeAll:done");
            cb();
          }, 10);
        },
        create: (item: any, cb: any) => {
          events.push(`create:${item.id}:start`);
          setTimeout(() => {
            events.push(`create:${item.id}:done`);
            cb();
          }, 15);
          // Chrome MV3 synchronously returns the string menuItemId!
          return item.id;
        },
        update: (id: string, _props: any, cb: any) => {
          events.push(`update:${id}:start`);
          setTimeout(() => {
            events.push(`update:${id}:done`);
            cb();
          }, 5);
        },
      },
    };

    await withChrome(fakeChrome, async () => {
      const adapter = createChromeAdapter();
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

      const optAdapter = createChromeOptionsAdapter();
      expect(Object.keys(optAdapter).sort()).toEqual([
        "messaging",
        "meta",
        "storage",
      ]);
      expect(optAdapter.meta.extensionVersion).toBe("0.2.0");
    });
  });
});
