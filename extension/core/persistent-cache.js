import { DEFAULT_PERSISTENT_CACHE_CAPACITY } from "./protocol.js";

const DEFAULT_DB_NAME = "pi-browser-translation-cache";
const DEFAULT_STORE_NAME = "translations";
const DB_VERSION = 1;
const PRUNE_WRITE_INTERVAL = 40;

let accessSeq = 0;
function nextAccessStamp() {
  accessSeq = (accessSeq + 1) % 1000;
  return Date.now() * 1000 + accessSeq;
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

/**
 * Browser-standard IndexedDB persistent LRU cache with graceful no-op fallback
 * when indexedDB is unavailable (e.g., offline unit tests or restricted contexts).
 */
export function createPersistentCache(options = {}) {
  const dbName = options.dbName || DEFAULT_DB_NAME;
  const storeName = options.storeName || DEFAULT_STORE_NAME;
  const capacity =
    Number.isInteger(options.capacity) && options.capacity > 0
      ? options.capacity
      : DEFAULT_PERSISTENT_CACHE_CAPACITY;
  const idbFactory =
    "indexedDB" in options ? options.indexedDB : globalThis.indexedDB;

  const available = Boolean(
    idbFactory && typeof idbFactory.open === "function",
  );

  let openPromise = null;
  let cacheGeneration = 0;
  let writesSincePrune = 0;
  const touchQueue = new Map();
  let touchTimer = null;

  function handleDbError(err) {
    if (err && err.name === "InvalidStateError") {
      openPromise = null;
    }
  }

  function openDb() {
    if (!available) return Promise.resolve(null);
    if (openPromise) return openPromise;
    openPromise = new Promise((resolve) => {
      let req;
      try {
        req = idbFactory.open(dbName, DB_VERSION);
      } catch {
        openPromise = null;
        resolve(null);
        return;
      }

      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          let store;
          if (!db.objectStoreNames.contains(storeName)) {
            store = db.createObjectStore(storeName, { keyPath: "k" });
          } else {
            store = req.transaction.objectStore(storeName);
          }
          if (!store.indexNames.contains("lastAccess")) {
            store.createIndex("lastAccess", "ts", { unique: false });
          }
        } catch {
          // Schema upgrade errors are handled by onerror/fallback below.
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        if (db) {
          try {
            db.onversionchange = () => {
              try {
                db.close();
              } catch {
                // Ignore close failures.
              }
              openPromise = null;
            };
            db.onclose = () => {
              openPromise = null;
            };
          } catch {
            // Ignore read-only handler assignment.
          }
        }
        resolve(db);
      };

      req.onerror = () => {
        openPromise = null;
        resolve(null);
      };

      req.onblocked = () => {
        openPromise = null;
        resolve(null);
      };
    });
    return openPromise;
  }

  function scheduleTouchFlush() {
    if (touchTimer !== null || touchQueue.size === 0 || !available) return;
    touchTimer = setTimeout(() => {
      touchTimer = null;
      const gen = cacheGeneration;
      const pending = Array.from(touchQueue.entries());
      touchQueue.clear();
      if (pending.length === 0) return;
      void (async () => {
        const db = await openDb();
        if (!db || gen !== cacheGeneration) return;
        try {
          const tx = db.transaction(storeName, "readwrite");
          const done = transactionDone(tx);
          const store = tx.objectStore(storeName);
          for (const [k, record] of pending) {
            store.put({ k, v: record.v, ts: record.ts });
          }
          await done;
        } catch (err) {
          handleDbError(err);
          // Best-effort LRU timestamp refresh; ignore transient errors.
        }
      })();
    }, 150);
  }

  async function pruneIfNeeded(db) {
    if (!db) return;
    try {
      const tx = db.transaction(storeName, "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore(storeName);
      const total = await requestToPromise(store.count());
      let overflow = total - capacity;
      if (overflow <= 0) {
        await done;
        return;
      }

      const index = store.index("lastAccess");
      await new Promise((resolve) => {
        const cursorReq = index.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor || overflow <= 0) {
            resolve();
            return;
          }
          cursor.delete();
          overflow -= 1;
          cursor.continue();
        };
        cursorReq.onerror = () => resolve();
      });
      await done;
    } catch (err) {
      handleDbError(err);
      // Ignore pruning failures; cache remains functional.
    }
  }

  async function getMany(keys) {
    const result = new Map();
    if (!available || !Array.isArray(keys) || keys.length === 0) return result;
    const gen = cacheGeneration;
    const db = await openDb();
    if (!db) return result;

    try {
      const uniqueKeys = Array.from(
        new Set(keys.filter((k) => typeof k === "string" && k.length > 0)),
      );
      if (uniqueKeys.length === 0) return result;

      const tx = db.transaction(storeName, "readonly");
      const done = transactionDone(tx);
      const store = tx.objectStore(storeName);
      const rows = await Promise.all(
        uniqueKeys.map(async (key) => {
          try {
            const record = await requestToPromise(store.get(key));
            return [key, record];
          } catch {
            return [key, null];
          }
        }),
      );
      await done;

      for (const [key, record] of rows) {
        if (record && typeof record.v === "string" && record.v.length > 0) {
          result.set(key, record.v);
          if (gen === cacheGeneration) {
            touchQueue.set(key, { v: record.v, ts: nextAccessStamp() });
          }
        }
      }
      if (gen === cacheGeneration && touchQueue.size > 0) {
        scheduleTouchFlush();
      }
    } catch (err) {
      handleDbError(err);
      // Degrade silently to L1 cache miss.
    }
    return result;
  }

  async function setMany(entries) {
    if (!available || !Array.isArray(entries) || entries.length === 0) return;
    const db = await openDb();
    if (!db) return;

    const valid = entries.filter(
      (entry) =>
        entry &&
        typeof entry.key === "string" &&
        entry.key.length > 0 &&
        typeof entry.value === "string" &&
        entry.value.length > 0,
    );
    if (valid.length === 0) return;

    try {
      const tx = db.transaction(storeName, "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore(storeName);
      for (const { key, value } of valid) {
        touchQueue.delete(key);
        store.put({ k: key, v: value, ts: nextAccessStamp() });
      }
      await done;

      writesSincePrune += valid.length;
      if (writesSincePrune >= PRUNE_WRITE_INTERVAL) {
        writesSincePrune = 0;
        await pruneIfNeeded(db);
      }
    } catch (err) {
      handleDbError(err);
      // Degrade silently if storage quota is exceeded or closed.
    }
  }

  async function count() {
    if (!available) return 0;
    const db = await openDb();
    if (!db) return 0;
    try {
      const tx = db.transaction(storeName, "readonly");
      const done = transactionDone(tx);
      const total = await requestToPromise(tx.objectStore(storeName).count());
      await done;
      return Number.isFinite(total) ? total : 0;
    } catch (err) {
      handleDbError(err);
      return 0;
    }
  }

  async function clear() {
    cacheGeneration += 1;
    if (touchTimer !== null) {
      clearTimeout(touchTimer);
      touchTimer = null;
    }
    touchQueue.clear();
    writesSincePrune = 0;
    if (!available) return;
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction(storeName, "readwrite");
      const done = transactionDone(tx);
      tx.objectStore(storeName).clear();
      await done;
    } catch (err) {
      handleDbError(err);
      // Ignore clear failures.
    }
  }

  return {
    available,
    capacity,
    getMany,
    setMany,
    count,
    clear,
  };
}
