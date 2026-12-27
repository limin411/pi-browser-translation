import { describe, expect, test } from "bun:test";
import {
  createPersistentCache,
  hashCacheKey,
} from "../extension/core/persistent-cache.js";

type StoredRecord = { k: string; v: string; ts: number; sz?: number };

function createFakeIndexedDB(
  options: {
    failUpgrade?: boolean;
    quotaExceededOnce?: boolean;
    blockThenSucceed?: boolean;
    invalidStateOnSetOnce?: boolean;
  } = {},
) {
  const stores = new Map<string, Map<string, StoredRecord>>();
  const createdIndexes = new Set<string>();
  let openCount = 0;
  let closeCount = 0;
  let abortUpgradeCount = 0;
  let quotaThrown = false;
  let invalidStateThrown = false;
  let blockedPendingSuccess: (() => void) | null = null;
  let versionChangeTrigger: (() => void) | null = null;

  function makeRequest<T>(executor?: () => T) {
    const req: any = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
      onblocked: null,
      transaction: null,
    };
    queueMicrotask(() => {
      try {
        if (executor) {
          req.result = executor();
        }
        req.onsuccess?.();
      } catch (err) {
        req.error = err;
        req.onerror?.();
      }
    });
    return req;
  }

  function makeStore(storeName: string, tx: any) {
    if (!stores.has(storeName)) stores.set(storeName, new Map());
    const map = stores.get(storeName)!;

    const failTx = (err: Error) => {
      tx.error = err;
      queueMicrotask(() => {
        tx.onerror?.();
      });
    };

    const store: any = {
      indexNames: {
        contains: (name: string) => createdIndexes.has(`${storeName}:${name}`),
      },
      createIndex: (name: string) => {
        if (options.failUpgrade) {
          throw new Error("index creation boom");
        }
        createdIndexes.add(`${storeName}:${name}`);
      },
      get: (key: string) => makeRequest(() => map.get(key)),
      count: () => makeRequest(() => map.size),
      put: (record: StoredRecord) => {
        if (options.quotaExceededOnce && !quotaThrown) {
          quotaThrown = true;
          const err = new Error("Quota exceeded");
          err.name = "QuotaExceededError";
          failTx(err);
          return makeRequest();
        }
        if (options.invalidStateOnSetOnce && !invalidStateThrown) {
          invalidStateThrown = true;
          const err = new Error("Database closing");
          err.name = "InvalidStateError";
          failTx(err);
          return makeRequest();
        }
        map.set(record.k, { ...record });
        return makeRequest(() => record.k);
      },
      delete: (key: string) => {
        map.delete(key);
        return makeRequest();
      },
      clear: () => {
        map.clear();
        return makeRequest();
      },
      index: () => ({
        openCursor: () => {
          const ordered = Array.from(map.values()).sort((a, b) => a.ts - b.ts);
          let idx = 0;
          const req: any = { result: null, onsuccess: null, onerror: null };
          const advance = () => {
            queueMicrotask(() => {
              if (idx >= ordered.length) {
                req.result = null;
                req.onsuccess?.();
                return;
              }
              const row = ordered[idx++];
              req.result = {
                primaryKey: row.k,
                value: row,
                delete: () => map.delete(row.k),
                continue: advance,
              };
              req.onsuccess?.();
            });
          };
          advance();
          return req;
        },
      }),
    };
    return store;
  }

  const factory = {
    open: (_dbName: string, _version: number) => {
      openCount += 1;
      const req: any = {
        result: null,
        error: null,
        onsuccess: null,
        onerror: null,
        onupgradeneeded: null,
        onblocked: null,
        transaction: null,
      };
      const db: any = {
        objectStoreNames: {
          contains: (name: string) => stores.has(name),
        },
        createObjectStore: (name: string) => {
          if (options.failUpgrade) {
            throw new Error("store creation boom");
          }
          if (!stores.has(name)) stores.set(name, new Map());
          return makeStore(name, null);
        },
        onversionchange: null,
        onclose: null,
        close: () => {
          closeCount += 1;
        },
        transaction: (storeName: string) => {
          const tx: any = {
            error: null,
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: () => makeStore(storeName, tx),
            abort: () => {
              abortUpgradeCount += 1;
              tx.onabort?.();
            },
          };
          queueMicrotask(() => {
            if (!tx.error) {
              tx.oncomplete?.();
            }
          });
          return tx;
        },
      };

      versionChangeTrigger = () => db.onversionchange?.();

      queueMicrotask(() => {
        if (options.blockThenSucceed) {
          req.onblocked?.();
          blockedPendingSuccess = () => {
            req.result = db;
            req.onsuccess?.();
          };
          return;
        }
        req.result = db;
        req.transaction = {
          objectStore: (name: string) => makeStore(name, null),
          abort: () => {
            abortUpgradeCount += 1;
          },
        };
        req.onupgradeneeded?.();
        if (abortUpgradeCount > 0) {
          req.error = new Error("Upgrade aborted");
          req.onerror?.();
          return;
        }
        req.onsuccess?.();
      });
      return req;
    },
  };

  return {
    factory,
    stores,
    createdIndexes,
    getStats: () => ({ openCount, closeCount, abortUpgradeCount }),
    fireLateOpenSuccess: () => blockedPendingSuccess?.(),
    fireVersionChange: () => versionChangeTrigger?.(),
  };
}

describe("persistent-cache IndexedDB hardening", () => {
  test("degrades gracefully when indexedDB is null", async () => {
    const cache = createPersistentCache({ indexedDB: null });
    expect(cache.available).toBe(false);
    await cache.setMany([{ key: "a", value: "1" }]);
    expect((await cache.getMany(["a"])).size).toBe(0);
    expect(await cache.count()).toBe(0);
    await cache.clear();
  });

  test("hashes keys with SHA-256 so cleartext webpage text is not stored in IndexedDB keys", async () => {
    const idb = createFakeIndexedDB();
    const cache = createPersistentCache({
      indexedDB: idb.factory,
      storeName: "translations",
    });
    const secretText = "Sensitive bank transfer confirmation page";
    await cache.setMany([{ key: secretText, value: "敏感转账确认页" }]);
    const rawKeys = Array.from(idb.stores.get("translations")!.keys());
    expect(rawKeys).toHaveLength(1);
    expect(rawKeys[0]).toStartWith("sha256:");
    expect(rawKeys[0]).not.toContain(secretText);
    expect(rawKeys[0]).toBe(await hashCacheKey(secretText));

    const hit = await cache.getMany([secretText]);
    expect(hit.get(secretText)).toBe("敏感转账确认页");
    expect(idb.createdIndexes.has("translations:lastAccess")).toBe(true);
  });

  test("prunes deterministically on first write after cold start (capacity & maxBytes)", async () => {
    const idb = createFakeIndexedDB();
    const storeMap = new Map<string, StoredRecord>();
    // Pre-populate 5 stale entries simulating a previous Service Worker session.
    for (let i = 0; i < 5; i += 1) {
      storeMap.set(`k${i}`, {
        k: `k${i}`,
        v: "x".repeat(50),
        ts: 1000 + i,
        sz: 52,
      });
    }
    idb.stores.set("audio", storeMap);

    const cache = createPersistentCache({
      indexedDB: idb.factory,
      storeName: "audio",
      capacity: 4,
      maxBytes: 180,
      pruneInterval: 40, // Would never trigger on 1 write without cold-start prune!
      hashKeys: false,
    });

    await cache.setMany([{ key: "k5", value: "y".repeat(50) }]);
    expect(await cache.count()).toBeLessThanOrEqual(3);
    expect(storeMap.has("k0")).toBe(false);
    expect(storeMap.has("k5")).toBe(true);
  });

  test("recovers from QuotaExceededError by evicting oldest 25% and retrying write once", async () => {
    const idb = createFakeIndexedDB({ quotaExceededOnce: true });
    const storeMap = new Map<string, StoredRecord>();
    for (let i = 0; i < 4; i += 1) {
      storeMap.set(`old-${i}`, { k: `old-${i}`, v: "val", ts: 100 + i });
    }
    idb.stores.set("translations", storeMap);

    const cache = createPersistentCache({
      indexedDB: idb.factory,
      storeName: "translations",
      capacity: 100,
      hashKeys: false,
    });

    await cache.setMany([{ key: "new-entry", value: "fresh" }]);
    expect(storeMap.has("old-0")).toBe(false);
    expect(storeMap.has("new-entry")).toBe(true);
  });

  test("aborts corrupt schema upgrades, closes late opens after onblocked, and recovers on versionchange", async () => {
    const corrupt = createFakeIndexedDB({ failUpgrade: true });
    const corruptCache = createPersistentCache({ indexedDB: corrupt.factory });
    await corruptCache.setMany([{ key: "a", value: "b" }]);
    expect(corrupt.getStats().abortUpgradeCount).toBe(1);

    const blocked = createFakeIndexedDB({ blockThenSucceed: true });
    const blockedCache = createPersistentCache({ indexedDB: blocked.factory });
    expect(await blockedCache.count()).toBe(0);
    blocked.fireLateOpenSuccess();
    expect(blocked.getStats().closeCount).toBe(1);

    const versioned = createFakeIndexedDB();
    const versionedCache = createPersistentCache({
      indexedDB: versioned.factory,
      hashKeys: false,
    });
    await versionedCache.setMany([{ key: "a", value: "1" }]);
    versioned.fireVersionChange();
    expect(versioned.getStats().closeCount).toBe(1);
    await versionedCache.count();
    expect(versioned.getStats().openCount).toBe(2);
  });

  test("does not resurrect pruned entries during touch flush and guards clear() generation race", async () => {
    const idb = createFakeIndexedDB();
    const storeMap = new Map<string, StoredRecord>();
    // Old timestamp (> 60s ago) so `getMany` queues an LRU touch flush.
    const oldTs = (Date.now() - 120_000) * 1000;
    storeMap.set("stale-key", { k: "stale-key", v: "value", ts: oldTs });
    idb.stores.set("translations", storeMap);

    const cache = createPersistentCache({
      indexedDB: idb.factory,
      storeName: "translations",
      hashKeys: false,
    });

    const hit = await cache.getMany(["stale-key"]);
    expect(hit.get("stale-key")).toBe("value");
    // Simulate pruning/deletion before the 150ms touch flush fires.
    storeMap.delete("stale-key");
    await Bun.sleep(220);
    expect(storeMap.has("stale-key")).toBe(false);

    // Triggering clear() while setMany is queued prevents stale re-write.
    await cache.setMany([{ key: "k1", value: "v1" }]);
    const setPromise = cache.setMany([{ key: "k2", value: "v2" }]);
    await cache.clear();
    await setPromise;
    expect(await cache.count()).toBe(0);
  });

  test("resets openPromise after InvalidStateError so subsequent writes succeed", async () => {
    const idb = createFakeIndexedDB({ invalidStateOnSetOnce: true });
    const cache = createPersistentCache({
      indexedDB: idb.factory,
      hashKeys: false,
    });
    await cache.setMany([{ key: "first", value: "1" }]);
    await cache.setMany([{ key: "second", value: "2" }]);
    expect((await cache.getMany(["second"])).get("second")).toBe("2");
    expect(idb.getStats().openCount).toBe(2);
  });
});
