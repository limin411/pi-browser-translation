export interface TranslationCache {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  readonly size: number;
  clear(): void;
}

export function buildCacheKey(modelId: string, targetLang: string, text: string): string {
  return `${modelId}::${targetLang}::${text}`;
}

export class LRUCache implements TranslationCache {
  readonly capacity: number;

  constructor(capacity = 2000) {
    this.capacity = capacity;
  }

  get size(): number {
    return 0;
  }

  get(_key: string): string | undefined {
    throw new Error("Not implemented: bridge/cache.ts#LRUCache.get");
  }

  set(_key: string, _value: string): void {
    throw new Error("Not implemented: bridge/cache.ts#LRUCache.set");
  }

  clear(): void {
    throw new Error("Not implemented: bridge/cache.ts#LRUCache.clear");
  }
}
