import { DEFAULT_PERSISTENT_CACHE_CAPACITY } from "./protocol.js";

const DEFAULT_DB_NAME = "pi-browser-translation-cache";
const DEFAULT_STORE_NAME = "translations";
const DB_VERSION = 1;
const TOUCH_SKIP_WINDOW_MS = 60_000;
const RECOVERABLE_DB_ERRORS = new Set([
  "InvalidStateError",
  "NotFoundError",
  "AbortError",
  "UnknownError",
]);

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

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function hashCacheKey(rawKey) {
  const text = String(rawKey ?? "");
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === "function") {
    try {
      const encoded = new TextEncoder().encode(text);
      const digest = await subtle.digest("SHA-256", encoded);
      return `sha256:${bytesToHex(new Uint8Array(digest))}`;
    } catch {
      // Fall back to raw key if SubtleCrypto is restricted.
    }
  }
  return text;
}

function estimateRecordBytes(record, fallbackKeyLen = 0) {
  if (
    typeof record?.sz === "number" &&
    Number.isFinite(record.sz) &&
    record.sz > 0
  ) {
    return record.sz;
  }
  const vLen = typeof record?.v === "string" ? record.v.length : 0;
  return fallbackKeyLen + vLen;
}

/**
 * Browser-standard IndexedDB persistent LRU cache with:
 * - SHA-256 key hashing (no cleartext webpage text stored in keys/indexes)
 * - Deterministic pruning on cold-start first write (survives MV3 SW eviction)
 * - Optional total byte-size cap (`maxBytes`) for large media caches (TTS)
 * - `QuotaExceededError` 25% oldest-entry eviction + single retry
 * - Graceful no-op fallback when `indexedDB` is unavailable
 */
export function createPersistentCache(options = {}) {
  const dbName = options.dbName || DEFAULT_DB_NAME;
  const storeName = options.storeName || DEFAULT_STORE_NAME;
  const capacity =
    Number.isInteger(options.capacity) && options.capacity > 0
      ? options.capacity
      : DEFAULT_PERSISTENT_CACHE_CAPACITY;
  const maxBytes =
    typeof options.maxBytes === "number" &&
    Number.isFinite(options.maxBytes) &&
    options.maxBytes > 0
      ? Math.floor(options.maxBytes)
      : 0;
  const pruneInterval =
    Number.isInteger(options.pruneInterval) && options.pruneInterval > 0
      ? options.pruneInterval
      : capacity <= 500
        ? 1
        : 20;
  const hashKeys = options.hashKeys !== false;
  const idbFactory =
    "indexedDB" in options ? options.indexedDB : globalThis.indexedDB;

  const available = Boolean(
    idbFactory && typeof idbFactory.open === "function",
  );

  let openPromise = null;
  let cacheGeneration = 0;
  let writesSincePrune = 0;
  let hasPrunedThisSession = false;
  const touchQueue = new Map();
  let touchTimer = null;

  async function toStorageKey(rawKey) {
    return hashKeys ? hashCacheKey(rawKey) : rawKey;
  }

  function handleDbError(err) {
    if (err && RECOVERABLE_DB_ERRORS.has(err.name)) {
      openPromise = null;
    }
  }

  function openDb() {
    if (!available) return Promise.resolve(null);
    if (openPromise) return openPromise;
    openPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (db) => {
        if (settled) return;
        settled = true;
        resolve(db);
      };

      let req;
      try {
        req = idbFactory.open(dbName, DB_VERSION);
      } catch {
        openPromise = null;
        finish(null);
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
          // Abort upgrade transaction so a corrupt schema can never commit.
          try {
            req.transaction?.abort?.();
          } catch {
            // Ignore abort failure.
          }
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        if (settled) {
          // Late open after `onblocked`: close leaked DB handle immediately.
          try {
            db?.close?.();
          } catch {
            // Ignore close failure.
          }
          return;
        }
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
        finish(db);
      };

      req.onerror = () => {
        openPromise = null;
        finish(null);
      };

      req.onblocked = () => {
        openPromise = null;
        finish(null);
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
          for (const [k, ts] of pending) {
            try {
              const existing = await requestToPromise(store.get(k));
              // Never resurrect entries that were evicted or cleared since read.
              if (
                existing &&
                typeof existing.v === "string" &&
                gen === cacheGeneration
              ) {
                store.put({ ...existing, ts });
              }
            } catch {
              // Skip individual timestamp update error.
            }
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
    if (!db) return 0;
    try {
      const tx = db.transaction(storeName, "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore(storeName);
      const total = await requestToPromise(store.count());

      if (maxBytes <= 0) {
        let overflow = total - capacity;
        if (overflow <= 0) {
          await done;
          return 0;
        }
        let deleted = 0;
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
            deleted += 1;
            cursor.continue();
          };
          cursorReq.onerror = () => resolve();
        });
        await done;
        return deleted;
      }

      // When `maxBytes` is configured, scan oldest-first to collect exact byte totals.
      const rows = [];
      let totalBytes = 0;
      const index = store.index("lastAccess");
      await new Promise((resolve) => {
        const cursorReq = index.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve();
            return;
          }
          const sz = estimateRecordBytes(
            cursor.value,
            String(cursor.primaryKey ?? "").length,
          );
          rows.push({ primaryKey: cursor.primaryKey, sz });
          totalBytes += sz;
          cursor.continue();
        };
        cursorReq.onerror = () => resolve();
      });

      let remainingCount = rows.length;
      let remainingBytes = totalBytes;
      let deleted = 0;
      for (const row of rows) {
        if (remainingCount <= capacity && remainingBytes <= maxBytes) break;
        store.delete(row.primaryKey);
        remainingCount -= 1;
        remainingBytes -= row.sz;
        deleted += 1;
      }
      await done;
      return deleted;
    } catch (err) {
      handleDbError(err);
      return 0;
    }
  }

  async function pruneByFraction(db, fraction = 0.25) {
    if (!db) return 0;
    try {
      const tx = db.transaction(storeName, "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore(storeName);
      const total = await requestToPromise(store.count());
      if (total <= 0) {
        await done;
        return 0;
      }
      let toDelete = Math.max(1, Math.ceil(total * fraction));
      let deleted = 0;
      const index = store.index("lastAccess");
      await new Promise((resolve) => {
        const cursorReq = index.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor || toDelete <= 0) {
            resolve();
            return;
          }
          cursor.delete();
          toDelete -= 1;
          deleted += 1;
          cursor.continue();
        };
        cursorReq.onerror = () => resolve();
      });
      await done;
      return deleted;
    } catch (err) {
      handleDbError(err);
      return 0;
    }
  }

  async function getMany(keys) {
    const result = new Map();
    if (!available || !Array.isArray(keys) || keys.length === 0) return result;
    const gen = cacheGeneration;
    const db = await openDb();
    if (!db || gen !== cacheGeneration) return result;

    try {
      const uniqueKeys = Array.from(
        new Set(keys.filter((k) => typeof k === "string" && k.length > 0)),
      );
      if (uniqueKeys.length === 0) return result;

      const keyPairs = await Promise.all(
        uniqueKeys.map(async (rawKey) => [rawKey, await toStorageKey(rawKey)]),
      );
      if (gen !== cacheGeneration) return result;

      const tx = db.transaction(storeName, "readonly");
      const done = transactionDone(tx);
      const store = tx.objectStore(storeName);
      const nowMs = Date.now();
      const rows = await Promise.all(
        keyPairs.map(async ([rawKey, storageKey]) => {
          try {
            const record = await requestToPromise(store.get(storageKey));
            return [rawKey, storageKey, record];
          } catch {
            return [rawKey, storageKey, null];
          }
        }),
      );
      await done;

      for (const [rawKey, storageKey, record] of rows) {
        if (record && typeof record.v === "string" && record.v.length > 0) {
          result.set(rawKey, record.v);
          const lastMs =
            typeof record.ts === "number" ? Math.floor(record.ts / 1000) : 0;
          if (
            gen === cacheGeneration &&
            nowMs - lastMs >= TOUCH_SKIP_WINDOW_MS
          ) {
            touchQueue.set(storageKey, nextAccessStamp());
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

  async function writeEntries(db, prepared) {
    const tx = db.transaction(storeName, "readwrite");
    const done = transactionDone(tx);
    const store = tx.objectStore(storeName);
    for (const { storageKey, value, sz } of prepared) {
      touchQueue.delete(storageKey);
      store.put({ k: storageKey, v: value, ts: nextAccessStamp(), sz });
    }
    await done;
  }

  async function setMany(entries) {
    if (!available || !Array.isArray(entries) || entries.length === 0) return;
    const gen = cacheGeneration;
    const db = await openDb();
    if (!db || gen !== cacheGeneration) return;

    const valid = entries.filter(
      (entry) =>
        entry &&
        typeof entry.key === "string" &&
        entry.key.length > 0 &&
        typeof entry.value === "string" &&
        entry.value.length > 0,
    );
    if (valid.length === 0) return;

    const prepared = await Promise.all(
      valid.map(async ({ key, value }) => ({
        storageKey: await toStorageKey(key),
        value,
        sz: key.length + value.length,
      })),
    );
    if (gen !== cacheGeneration) return;

    let wrote = false;
    try {
      await writeEntries(db, prepared);
      wrote = true;
    } catch (err) {
      if (err && err.name === "QuotaExceededError" && gen === cacheGeneration) {
        await pruneByFraction(db, 0.25);
        if (gen !== cacheGeneration) return;
        try {
          await writeEntries(db, prepared);
          wrote = true;
        } catch (retryErr) {
          handleDbError(retryErr);
        }
      } else {
        handleDbError(err);
      }
    }

    if (wrote && gen === cacheGeneration) {
      writesSincePrune += prepared.length;
      if (!hasPrunedThisSession || writesSincePrune >= pruneInterval) {
        hasPrunedThisSession = true;
        writesSincePrune = 0;
        await pruneIfNeeded(db);
      }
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
    hasPrunedThisSession = true;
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
    maxBytes,
    getMany,
    setMany,
    count,
    clear,
  };
}
