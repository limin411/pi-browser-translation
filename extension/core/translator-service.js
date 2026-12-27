import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n.js";
import {
  DEFAULT_CACHE_CAPACITY,
  DEFAULT_MAX_CONCURRENCY,
  MAX_BATCH_CHARS,
  MAX_SEGMENT_CHARS,
  MAX_TEXTS_PER_BATCH,
  validateAiConfig,
  validateTargetLang,
} from "./protocol.js";

export function buildCacheKey(aiConfig, targetLang, text) {
  return `${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}::${text}`;
}

export class LRUCache {
  constructor(capacity = DEFAULT_CACHE_CAPACITY) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError(`LRUCache capacity must be a positive integer, got ${String(capacity)}`);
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
  constructor(limit = DEFAULT_MAX_CONCURRENCY) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(`Semaphore limit must be a positive integer, got ${String(limit)}`);
    }
    this.limit = limit;
    this.active = 0;
    this.waiters = [];
  }

  async acquire() {
    if (this.active < this.limit) {
      this.active += 1;
      return;
    }
    await new Promise((resolve) => {
      this.waiters.push(resolve);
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

export function createTranslatorService(options) {
  const translator = options?.translator;
  if (!translator || typeof translator.translateItems !== "function") {
    throw new TypeError("createTranslatorService requires a translator with translateItems()");
  }
  const cache = options.cache ?? new LRUCache(DEFAULT_CACHE_CAPACITY);
  const semaphore = options.semaphore ?? new Semaphore(DEFAULT_MAX_CONCURRENCY);

  async function translateBatch({
    aiConfig,
    targetLang,
    texts,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
  }) {
    const startedAt = Date.now();
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const validatedAiConfig = aiCheck.aiConfig;

    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;
    const validatedLang = langCheck.targetLang;

    if (!Array.isArray(texts)) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: "Invalid request payload: texts must be an array",
      };
    }

    const normalizedTexts = texts
      .slice(0, MAX_TEXTS_PER_BATCH)
      .map((item) => (typeof item === "string" ? item.trim() : ""));

    for (const text of normalizedTexts) {
      if (text.length > MAX_SEGMENT_CHARS) {
        return {
          ok: false,
          code: "BAD_REQUEST",
          error: `Single text segment exceeds ${MAX_SEGMENT_CHARS} characters`,
        };
      }
    }

    const translations = new Array(normalizedTexts.length).fill("");
    let cacheHits = 0;
    let translated = 0;
    let uncachedChars = 0;

    const uniqueMisses = [];
    const missesByText = new Map();

    for (let i = 0; i < normalizedTexts.length; i += 1) {
      const text = normalizedTexts[i];
      if (!text) continue;
      const key = buildCacheKey(validatedAiConfig, validatedLang, text);
      const cached = cache.get(key);
      if (cached !== undefined) {
        translations[i] = cached;
        cacheHits += 1;
        continue;
      }

      let group = missesByText.get(text);
      if (!group) {
        group = { text, indices: [] };
        missesByText.set(text, group);
        uniqueMisses.push(group);
        uncachedChars += text.length;
      }
      group.indices.push(i);
      translated += 1;
    }

    if (uncachedChars > MAX_BATCH_CHARS) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: `Uncached batch exceeds ${MAX_BATCH_CHARS} characters`,
      };
    }

    let thinkingLevel = "off";
    if (uniqueMisses.length > 0) {
      const batchItems = uniqueMisses.map((group) => ({
        id: group.indices[0],
        t: group.text,
      }));

      await semaphore.acquire();
      let result;
      try {
        result = await translator.translateItems({
          aiConfig: validatedAiConfig,
          targetLang: validatedLang,
          items: batchItems,
          timeoutMs,
          locale,
        });
      } finally {
        semaphore.release();
      }

      if (!result || !result.ok) {
        return {
          ok: false,
          code: result?.code || "UPSTREAM_ERROR",
          error: result?.error || formatErrorMessage(locale, "translateFailed"),
        };
      }

      thinkingLevel = result.thinkingLevel || "off";
      const byId = new Map();
      for (const row of result.items || []) {
        byId.set(row.id, row.t);
      }

      for (const group of uniqueMisses) {
        const batchId = group.indices[0];
        const translatedText = byId.get(batchId);
        if (typeof translatedText === "string" && translatedText.trim().length > 0) {
          const key = buildCacheKey(
            validatedAiConfig,
            validatedLang,
            group.text,
          );
          cache.set(key, translatedText);
          for (const index of group.indices) {
            translations[index] = translatedText;
          }
        }
      }
    }

    return {
      ok: true,
      translations,
      meta: {
        provider: validatedAiConfig.provider,
        model: validatedAiConfig.model,
        thinkingPolicy: "lowest-forced",
        thinkingLevel,
        total: normalizedTexts.length,
        cacheHits,
        translated,
        durationMs: Date.now() - startedAt,
      },
    };
  }

  async function testConnection({
    aiConfig,
    targetLang,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
  }) {
    const startedAt = Date.now();
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const validatedAiConfig = aiCheck.aiConfig;

    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;

    await semaphore.acquire();
    let result;
    try {
      result = await translator.translateItems({
        aiConfig: validatedAiConfig,
        targetLang: langCheck.targetLang,
        items: [{ id: 0, t: "Hello, world!" }],
        timeoutMs,
        locale,
      });
    } finally {
      semaphore.release();
    }

    if (!result || !result.ok) {
      return {
        ok: false,
        code: result?.code || "UPSTREAM_ERROR",
        error: result?.error || formatErrorMessage(locale, "testFailed"),
      };
    }

    const sample =
      result.items?.find((row) => row.id === 0)?.t ??
      result.items?.[0]?.t ??
      "";
    if (!sample.trim()) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "testEmptySample"),
      };
    }

    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      sample: sample.trim(),
      provider: validatedAiConfig.provider,
      model: validatedAiConfig.model,
      thinkingLevel: result.thinkingLevel || "off",
      api: result.api || "",
    };
  }

  return {
    cache,
    semaphore,
    translateBatch,
    testConnection,
  };
}
