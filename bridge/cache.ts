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
  private readonly entries = new Map<string, string>();

  constructor(capacity = 2000) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new Error(`LRUCache capacity must be a positive integer, got ${String(capacity)}`);
    }
    this.capacity = capacity;
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): string | undefined {
    const value = this.entries.get(key);
    if (value === undefined) return undefined;
    // Refresh recency by moving the key to the end of the Map insertion order.
    this.entries.delete(key);
    this.entries.set(key, value);
    return value;
  }

  set(key: string, value: string): void {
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

  clear(): void {
    this.entries.clear();
  }
}
