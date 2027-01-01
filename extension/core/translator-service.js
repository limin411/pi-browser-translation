import { LRUCache, Semaphore } from "./concurrency.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import {
  DEFAULT_CACHE_CAPACITY,
  DEFAULT_MAX_CONCURRENCY,
  MAX_TEXTS_PER_BATCH,
  validateAiConfig,
  validateTargetLang,
} from "./protocol.js";
import { createBatchOrchestrator } from "./translator/batch-orchestrator.js";
import {
  buildCacheKey,
  buildStudyCacheKey,
  createCacheAndDictHelper,
} from "./translator/cache-and-dict.js";
import {
  createStudyOrchestrator,
  formatStudyPayload,
} from "./translator/study-orchestrator.js";

export {
  buildCacheKey,
  buildStudyCacheKey,
  formatStudyPayload,
  LRUCache,
  Semaphore,
};

export function createTranslatorService(options) {
  const translator = options?.translator;
  if (!translator || typeof translator.translateItems !== "function") {
    throw new TypeError(
      "createTranslatorService requires a translator with translateItems()",
    );
  }
  const cache = options.cache ?? new LRUCache(DEFAULT_CACHE_CAPACITY);
  const persistentCache = options.persistentCache ?? null;
  const semaphore = options.semaphore ?? new Semaphore(DEFAULT_MAX_CONCURRENCY);
  const onUsage =
    typeof options.onUsage === "function" ? options.onUsage : null;
  const dictionarySource = options?.dictionary;
  const dictionaryLookup =
    typeof dictionarySource === "function"
      ? dictionarySource
      : dictionarySource && typeof dictionarySource.lookup === "function"
        ? (text) => dictionarySource.lookup(text)
        : null;

  const cacheAndDict = createCacheAndDictHelper({
    cache,
    persistentCache,
    dictionaryLookup,
  });
  const batch = createBatchOrchestrator({
    translator,
    cache,
    persistentCache,
    semaphore,
    onUsage,
    cacheAndDict,
  });
  const study = createStudyOrchestrator({
    translator,
    cache,
    persistentCache,
    semaphore,
    onUsage,
  });

  async function lookupCache({
    aiConfig,
    targetLang,
    texts,
    origin = "",
    locale = DEFAULT_UI_LOCALE,
    dictionaryEnabled = true,
  }) {
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;
    if (!Array.isArray(texts)) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: "Invalid request payload: texts must be an array",
      };
    }
    if (texts.length > MAX_TEXTS_PER_BATCH) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "batchTooLarge", {
          max: MAX_TEXTS_PER_BATCH,
        }),
      };
    }
    const normalizedTexts = texts.map((item) =>
      typeof item === "string" ? item.trim() : "",
    );
    const dictionaryResult = await cacheAndDict.resolveDictionaryHits(
      langCheck.targetLang,
      normalizedTexts,
      dictionaryEnabled,
    );
    const skipIndices = new Set();
    for (let i = 0; i < dictionaryResult.values.length; i += 1) {
      if (dictionaryResult.values[i] !== null) skipIndices.add(i);
    }
    const cachedHits = await cacheAndDict.resolveCachedValues(
      aiCheck.aiConfig,
      langCheck.targetLang,
      normalizedTexts,
      origin,
      skipIndices,
    );
    const hits = new Array(normalizedTexts.length).fill(null);
    let cacheHits = 0;
    for (let i = 0; i < normalizedTexts.length; i += 1) {
      if (dictionaryResult.values[i] !== null) {
        hits[i] = dictionaryResult.values[i];
      } else if (
        typeof cachedHits[i] === "string" &&
        cachedHits[i].length > 0
      ) {
        hits[i] = cachedHits[i];
        cacheHits += 1;
      }
    }
    return {
      ok: true,
      hits,
      cacheHits,
      dictionaryHits: dictionaryResult.count,
    };
  }

  async function getCacheStats() {
    let persistentCount = 0;
    const persistentAvailable = Boolean(persistentCache?.available);
    if (persistentAvailable) {
      try {
        persistentCount = await persistentCache.count();
      } catch {
        persistentCount = 0;
      }
    }
    return {
      ok: true,
      memoryCount: cache.size,
      memoryCapacity: cache.capacity,
      persistentCount,
      persistentCapacity: persistentCache?.capacity ?? 0,
      persistentAvailable,
    };
  }

  async function clearCache() {
    cache.clear();
    if (persistentCache && typeof persistentCache.clear === "function") {
      try {
        await persistentCache.clear();
      } catch {
        // Ignore persistent clear failures.
      }
    }
    return {
      ok: true,
      memoryCount: 0,
      memoryCapacity: cache.capacity,
      persistentCount: 0,
      persistentCapacity: persistentCache?.capacity ?? 0,
      persistentAvailable: Boolean(persistentCache?.available),
    };
  }

  return {
    cache,
    persistentCache,
    semaphore,
    lookupCache,
    getCacheStats,
    clearCache,
    translateBatch: batch.translateBatch,
    translateStudy: study.translateStudy,
    translateStudyFollowUp: study.translateStudyFollowUp,
    testConnection: study.testConnection,
  };
}
