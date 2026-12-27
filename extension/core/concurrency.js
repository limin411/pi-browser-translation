/**
 * Shared browser-agnostic concurrency and in-memory LRU cache primitives.
 */

export class LRUCache {
  constructor(capacity = 2000) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(
        `LRUCache capacity must be a positive integer, got ${String(capacity)}`,
      );
    }
    this.capacity = capacity;
    this.entries = new Map();
  }

  get size() {
    return this.entries.size;
  }

  get(key) {
    const value = this.entries.get(key);
    if (value === undefined) return undefined;
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, value);
    while (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
  }

  clear() {
    this.entries.clear();
  }
}

export class Semaphore {
  constructor(limit = 4) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(
        `Semaphore limit must be a positive integer, got ${String(limit)}`,
      );
    }
    this.limit = limit;
    this.active = 0;
    this.waiters = [];
  }

  /**
   * Acquires a slot, optionally observing an AbortSignal.
   * Returns `true` when a slot was acquired, or `false` if aborted before acquiring.
   */
  acquire(signal) {
    if (signal?.aborted) {
      return Promise.resolve(false);
    }
    if (this.active < this.limit) {
      this.active += 1;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      let settled = false;
      const waiter = () => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener?.("abort", onAbort);
        resolve(true);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        const idx = this.waiters.indexOf(waiter);
        if (idx !== -1) this.waiters.splice(idx, 1);
        signal?.removeEventListener?.("abort", onAbort);
        resolve(false);
      };
      this.waiters.push(waiter);
      signal?.addEventListener?.("abort", onAbort, { once: true });
    });
  }

  release() {
    if (this.active <= 0) return;
    const next = this.waiters.shift();
    if (next) {
      next();
    } else {
      this.active -= 1;
    }
  }
}

export function createDeferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}
