/**
 * Shared test doubles for Web Audio (`AudioContext`) and persistent cache.
 */

export interface FakeAudioContextOptions {
  readonly initialState?: string;
  readonly resumeResultState?: string;
  readonly autoEnd?: boolean;
  readonly decodeError?: Error;
}

export function createFakeAudioContext(options: FakeAudioContextOptions = {}) {
  let state = options.initialState ?? "running";
  let resumeCalls = 0;
  let suspendCalls = 0;
  let closeCalls = 0;
  let startCalls = 0;
  let stopCalls = 0;
  let lastSource: any = null;

  class FakeAudioContext {
    destination = {};
    get state() {
      return state;
    }
    async resume() {
      resumeCalls += 1;
      if (options.resumeResultState) {
        state = options.resumeResultState;
      } else if (state === "suspended") {
        state = "running";
      }
    }
    async suspend() {
      suspendCalls += 1;
      if (state === "running") state = "suspended";
    }
    async close() {
      closeCalls += 1;
      state = "closed";
    }
    async decodeAudioData(buffer: ArrayBuffer) {
      if (options.decodeError) throw options.decodeError;
      return { byteLength: buffer.byteLength };
    }
    createBufferSource() {
      const source = {
        buffer: null as unknown,
        onended: null as null | (() => void),
        connect() {},
        disconnect() {},
        start() {
          startCalls += 1;
          if (options.autoEnd) {
            source.onended?.();
          }
        },
        stop() {
          stopCalls += 1;
        },
      };
      lastSource = source;
      return source;
    }
  }

  return {
    AudioContext: FakeAudioContext,
    getState: () => state,
    getStats: () => ({
      resumeCalls,
      suspendCalls,
      closeCalls,
      startCalls,
      stopCalls,
    }),
    getLastSource: () => lastSource,
  };
}

export function createMemoryPersistentCache(
  initialEntries: ReadonlyArray<readonly [string, string]> = [],
  options: { readonly capacity?: number; readonly available?: boolean } = {},
) {
  const map = new Map<string, string>(initialEntries);
  return {
    map,
    available: options.available ?? true,
    capacity: options.capacity ?? 5000,
    async getMany(keys: readonly string[]) {
      const out = new Map<string, string>();
      for (const k of keys) {
        const val = map.get(k);
        if (val !== undefined) out.set(k, val);
      }
      return out;
    },
    async setMany(entries: ReadonlyArray<{ key: string; value: string }>) {
      for (const entry of entries) {
        map.set(entry.key, entry.value);
      }
    },
    async count() {
      return map.size;
    },
    async clear() {
      map.clear();
    },
  };
}
