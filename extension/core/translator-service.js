import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import { getStudySectionLabels } from "./i18n-study.js";
import {
  classifyStudyKind,
  DEFAULT_CACHE_CAPACITY,
  DEFAULT_MAX_CONCURRENCY,
  MAX_BATCH_CHARS,
  MAX_SEGMENT_CHARS,
  MAX_STUDY_SELECTION_CHARS,
  MAX_TEXTS_PER_BATCH,
  normalizeStudyContext,
  validateAiConfig,
  validateTargetLang,
} from "./protocol.js";

export function buildCacheKey(aiConfig, targetLang, text) {
  return `${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}::${text}`;
}

function hashContext(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

export function buildStudyCacheKey(aiConfig, targetLang, text, context = "") {
  const base = `study::${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}::${text}`;
  const cleanCtx = normalizeStudyContext(context, text);
  return cleanCtx ? `${base}::ctx=${hashContext(cleanCtx)}` : base;
}

export function formatStudyPayload(
  parsed,
  locale = DEFAULT_UI_LOCALE,
  kind = "word",
  sourceText = "",
) {
  if (!parsed || typeof parsed !== "object") return null;
  const labels = getStudySectionLabels(locale);
  const sections = [];
  if (parsed.structure) {
    sections.push({
      key: "structure",
      label: labels.structure,
      text: parsed.structure,
    });
  }
  if (Array.isArray(parsed.expressions) && parsed.expressions.length > 0) {
    sections.push({
      key: "expressions",
      label: labels.expressions,
      text: parsed.expressions.join("\n"),
    });
  }
  if (parsed.parts) {
    sections.push({ key: "parts", label: labels.parts, text: parsed.parts });
  }
  if (parsed.nuance) {
    sections.push({
      key: "nuance",
      label: labels.nuance,
      text: parsed.nuance,
    });
  }
  if (Array.isArray(parsed.collocations) && parsed.collocations.length > 0) {
    sections.push({
      key: "collocations",
      label: labels.collocations,
      text: parsed.collocations.join(" · "),
    });
  }
  if (parsed.example) {
    sections.push({
      key: "example",
      label: labels.example,
      text: parsed.exampleT
        ? `${parsed.example}\n${parsed.exampleT}`
        : parsed.example,
    });
  }
  if (Array.isArray(parsed.related) && parsed.related.length > 0) {
    sections.push({
      key: "related",
      label: labels.related,
      text: parsed.related.join(" · "),
    });
  }
  const cleanSrc = typeof sourceText === "string" ? sourceText.trim() : "";
  const rawLemma = typeof parsed.lemma === "string" ? parsed.lemma.trim() : "";
  const lemma =
    rawLemma && (!cleanSrc || rawLemma.toLowerCase() !== cleanSrc.toLowerCase())
      ? rawLemma
      : "";
  const pos =
    parsed.pos && lemma
      ? `${parsed.pos} → ${lemma}`
      : parsed.pos || (lemma ? `→ ${lemma}` : "");
  if (!parsed.p && !pos && sections.length === 0) {
    return null;
  }
  return {
    ...(kind === "sentence" ? { hideTerm: true } : {}),
    ...(parsed.p ? { phonetic: parsed.p } : {}),
    ...(pos ? { pos } : {}),
    sections,
  };
}

function parseCachedStudyEntry(raw) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      typeof parsed.t === "string" &&
      parsed.t.trim()
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export class LRUCache {
  constructor(capacity = DEFAULT_CACHE_CAPACITY) {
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
  constructor(limit = DEFAULT_MAX_CONCURRENCY) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new RangeError(
        `Semaphore limit must be a positive integer, got ${String(limit)}`,
      );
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

function createDeferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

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
  const inFlight = new Map();
  const studyInFlight = new Map();

  async function resolveCachedValues(
    validatedAiConfig,
    validatedLang,
    normalizedTexts,
  ) {
    const hits = new Array(normalizedTexts.length).fill(null);
    const missingKeys = [];
    const missingPositions = [];

    for (let i = 0; i < normalizedTexts.length; i += 1) {
      const text = normalizedTexts[i];
      if (!text) continue;
      const key = buildCacheKey(validatedAiConfig, validatedLang, text);
      const mem = cache.get(key);
      if (mem !== undefined) {
        hits[i] = mem;
      } else {
        missingKeys.push(key);
        missingPositions.push({ index: i, key });
      }
    }

    if (persistentCache && missingKeys.length > 0) {
      let persisted;
      try {
        persisted = await persistentCache.getMany(missingKeys);
      } catch {
        persisted = null;
      }
      if (persisted && persisted.size > 0) {
        for (const { index, key } of missingPositions) {
          const val = persisted.get(key);
          if (typeof val === "string" && val.length > 0) {
            cache.set(key, val);
            hits[index] = val;
          }
        }
      }
    }

    return hits;
  }

  async function lookupCache({
    aiConfig,
    targetLang,
    texts,
    locale = DEFAULT_UI_LOCALE,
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
    const normalizedTexts = texts
      .slice(0, MAX_TEXTS_PER_BATCH)
      .map((item) => (typeof item === "string" ? item.trim() : ""));
    const hits = await resolveCachedValues(
      aiCheck.aiConfig,
      langCheck.targetLang,
      normalizedTexts,
    );
    let cacheHits = 0;
    for (const hit of hits) {
      if (typeof hit === "string" && hit.length > 0) cacheHits += 1;
    }
    return { ok: true, hits, cacheHits };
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

  async function translateBatch({
    aiConfig,
    targetLang,
    texts,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
    onItem,
    signal,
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

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    const translations = new Array(normalizedTexts.length).fill("");
    const emittedIndices = new Set();
    const emitItem = (index, text, cacheHit) => {
      if (emittedIndices.has(index)) return;
      if (typeof text !== "string" || !text.trim()) return;
      const trimmed = text.trim();
      translations[index] = trimmed;
      emittedIndices.add(index);
      if (typeof onItem === "function") {
        onItem({ index, text: trimmed, cacheHit });
      }
    };

    const cachedValues = await resolveCachedValues(
      validatedAiConfig,
      validatedLang,
      normalizedTexts,
    );

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    let cacheHits = 0;
    let translated = 0;
    let dedupedInFlight = 0;
    let uncachedChars = 0;

    const uniqueMisses = [];
    const missesByKey = new Map();
    const awaitingInFlight = [];

    for (let i = 0; i < normalizedTexts.length; i += 1) {
      const text = normalizedTexts[i];
      if (!text) continue;

      const cached = cachedValues[i];
      if (cached !== null) {
        cacheHits += 1;
        emitItem(i, cached, true);
        continue;
      }

      const key = buildCacheKey(validatedAiConfig, validatedLang, text);
      let group = missesByKey.get(key);
      if (group) {
        group.indices.push(i);
        translated += 1;
        continue;
      }

      const existingGroup = inFlight.get(key);
      if (existingGroup) {
        dedupedInFlight += 1;
        awaitingInFlight.push({ index: i, key, group: existingGroup });
        continue;
      }

      group = {
        key,
        text,
        indices: [i],
        deferred: createDeferred(),
        settled: false,
        activeWaiters: 0,
        onWaiterReleased: null,
      };
      missesByKey.set(key, group);
      uniqueMisses.push(group);
      uncachedChars += text.length;
      translated += 1;
    }

    if (uncachedChars > MAX_BATCH_CHARS) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: `Uncached batch exceeds ${MAX_BATCH_CHARS} characters`,
      };
    }

    const upstreamController = new AbortController();
    let ownerAborted = Boolean(signal?.aborted);
    const maybeAbortUpstream = () => {
      if (!ownerAborted || upstreamController.signal.aborted) return;
      const hasActiveWaiters = uniqueMisses.some(
        (group) => !group.settled && group.activeWaiters > 0,
      );
      if (!hasActiveWaiters) {
        upstreamController.abort();
      }
    };

    const onOwnerAbort = () => {
      ownerAborted = true;
      maybeAbortUpstream();
    };
    if (signal && !signal.aborted) {
      signal.addEventListener("abort", onOwnerAbort, { once: true });
    }

    const settleGroup = (group, value, errorPayload = null) => {
      if (group.settled) return;
      group.settled = true;
      inFlight.delete(group.key);
      group.deferred.resolve({ value, error: errorPayload });
    };

    // Register owned in-flight entries only after batch validation succeeds.
    for (const group of uniqueMisses) {
      group.onWaiterReleased = maybeAbortUpstream;
      inFlight.set(group.key, group);
    }

    const inFlightWaitersPromise = Promise.all(
      awaitingInFlight.map(async (entry) => {
        const targetGroup = entry.group;
        targetGroup.activeWaiters += 1;
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          targetGroup.activeWaiters = Math.max(
            0,
            targetGroup.activeWaiters - 1,
          );
          targetGroup.onWaiterReleased?.();
        };

        let onWaiterAbort = null;
        try {
          if (signal?.aborted) {
            release();
            return {
              ok: false,
              code: "ABORTED",
              error: formatErrorMessage(locale, "aborted"),
            };
          }
          const res = await new Promise((resolve) => {
            let done = false;
            onWaiterAbort = () => {
              if (done) return;
              done = true;
              release();
              resolve({
                value: "",
                error: {
                  code: "ABORTED",
                  error: formatErrorMessage(locale, "aborted"),
                },
              });
            };
            signal?.addEventListener?.("abort", onWaiterAbort, { once: true });
            targetGroup.deferred.promise.then((settled) => {
              if (done) return;
              done = true;
              resolve(settled);
            });
          });
          if (
            res &&
            typeof res.value === "string" &&
            res.value.trim().length > 0
          ) {
            if (!signal?.aborted) {
              emitItem(entry.index, res.value, true);
            }
            return { ok: true };
          }
          return res?.error ? { ok: false, ...res.error } : { ok: true };
        } finally {
          if (onWaiterAbort) {
            signal?.removeEventListener?.("abort", onWaiterAbort);
          }
          release();
        }
      }),
    );

    let thinkingLevel = "off";
    let upstreamError = null;
    const toPersist = [];

    try {
      if (uniqueMisses.length > 0) {
        const groupByBatchId = new Map();
        const batchItems = uniqueMisses.map((group) => {
          const batchId = group.indices[0];
          groupByBatchId.set(batchId, group);
          return { id: batchId, t: group.text };
        });

        const handleStreamItem = (row) => {
          if (!row || typeof row.t !== "string") return;
          const trimmed = row.t.trim();
          if (!trimmed) return;
          const group = groupByBatchId.get(row.id);
          if (!group || group.settled) return;
          cache.set(group.key, trimmed);
          toPersist.push({ key: group.key, value: trimmed });
          settleGroup(group, trimmed);
          if (!ownerAborted) {
            for (const index of group.indices) {
              emitItem(index, trimmed, false);
            }
          }
        };

        maybeAbortUpstream();
        let result;
        if (upstreamController.signal.aborted) {
          result = {
            ok: false,
            code: "ABORTED",
            error: formatErrorMessage(locale, "aborted"),
          };
        } else {
          await semaphore.acquire();
          try {
            maybeAbortUpstream();
            if (upstreamController.signal.aborted) {
              result = {
                ok: false,
                code: "ABORTED",
                error: formatErrorMessage(locale, "aborted"),
              };
            } else {
              result = await translator.translateItems({
                aiConfig: validatedAiConfig,
                targetLang: validatedLang,
                items: batchItems,
                timeoutMs,
                locale,
                signal: upstreamController.signal,
                onItem: handleStreamItem,
              });
            }
          } catch (err) {
            result = {
              ok: false,
              code: "UPSTREAM_ERROR",
              error:
                err instanceof Error
                  ? err.message
                  : formatErrorMessage(locale, "translateFailed"),
            };
          } finally {
            semaphore.release();
          }
        }

        if (!result?.ok) {
          upstreamError = {
            code: result?.code || "UPSTREAM_ERROR",
            error:
              result?.error || formatErrorMessage(locale, "translateFailed"),
          };
          for (const group of uniqueMisses) {
            settleGroup(group, "", upstreamError);
          }
        } else {
          thinkingLevel = result.thinkingLevel || "off";
          if (onUsage) {
            try {
              onUsage(result.usage ?? null);
            } catch {
              // Ignore telemetry/usage recording failures.
            }
          }
          for (const row of result.items || []) {
            handleStreamItem(row);
          }
          for (const group of uniqueMisses) {
            settleGroup(group, "");
          }
        }

        if (persistentCache && toPersist.length > 0) {
          void persistentCache.setMany(toPersist);
        }
      }
    } finally {
      if (signal) {
        signal.removeEventListener?.("abort", onOwnerAbort);
      }
      for (const group of uniqueMisses) {
        settleGroup(group, "");
      }
    }

    const waiterResults = await inFlightWaitersPromise;
    if (ownerAborted || signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    if (upstreamError) {
      return {
        ok: false,
        code: upstreamError.code,
        error: upstreamError.error,
      };
    }

    const waiterErr = waiterResults.find((res) => res && !res.ok);
    if (waiterErr) {
      return {
        ok: false,
        code: waiterErr.code,
        error: waiterErr.error,
      };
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
        dedupedInFlight,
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

    if (!result?.ok) {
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

  async function translateStudy({
    aiConfig,
    targetLang,
    text,
    context,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal,
  }) {
    const startedAt = Date.now();
    const aiCheck = validateAiConfig(aiConfig, { locale });
    if (!aiCheck.ok) return aiCheck;
    const validatedAiConfig = aiCheck.aiConfig;

    const langCheck = validateTargetLang(targetLang, { locale });
    if (!langCheck.ok) return langCheck;
    const validatedLang = langCheck.targetLang;

    const cleanText = typeof text === "string" ? text.trim() : "";
    if (!cleanText || cleanText.length > MAX_STUDY_SELECTION_CHARS) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: `Study selection text must be between 1 and ${MAX_STUDY_SELECTION_CHARS} characters`,
      };
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    const cleanContext = normalizeStudyContext(context, cleanText);
    const kind = classifyStudyKind(cleanText);
    const key = buildStudyCacheKey(
      validatedAiConfig,
      validatedLang,
      cleanText,
      cleanContext,
    );
    const makeSuccess = (parsed, { cacheHit, thinkingLevel = "off" }) => ({
      ok: true,
      translation: parsed.t,
      study: formatStudyPayload(parsed, locale, kind, cleanText),
      meta: {
        provider: validatedAiConfig.provider,
        model: validatedAiConfig.model,
        thinkingPolicy: "lowest-forced",
        thinkingLevel,
        cacheHit,
        durationMs: Date.now() - startedAt,
      },
    });

    const memHit = parseCachedStudyEntry(cache.get(key));
    if (memHit) {
      return makeSuccess(memHit, { cacheHit: true });
    }

    if (persistentCache) {
      try {
        const persisted = await persistentCache.getMany([key]);
        const rawPersisted = persisted?.get?.(key);
        const persistedHit = parseCachedStudyEntry(rawPersisted);
        if (persistedHit) {
          cache.set(key, rawPersisted);
          return makeSuccess(persistedHit, { cacheHit: true });
        }
      } catch {
        // Ignore persistent cache lookup failures.
      }
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    const existing = studyInFlight.get(key);
    if (existing) {
      const settled = await existing.promise;
      if (signal?.aborted) {
        return {
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        };
      }
      if (!settled?.ok) {
        return {
          ok: false,
          code: settled?.code || "UPSTREAM_ERROR",
          error:
            settled?.error || formatErrorMessage(locale, "translateFailed"),
        };
      }
      return makeSuccess(settled.study, {
        cacheHit: true,
        thinkingLevel: settled.thinkingLevel,
      });
    }

    const deferred = createDeferred();
    studyInFlight.set(key, deferred);

    let settled;
    try {
      await semaphore.acquire();
      try {
        if (signal?.aborted) {
          settled = {
            ok: false,
            code: "ABORTED",
            error: formatErrorMessage(locale, "aborted"),
          };
        } else if (typeof translator.translateStudy === "function") {
          settled = await translator.translateStudy({
            aiConfig: validatedAiConfig,
            targetLang: validatedLang,
            text: cleanText,
            context: cleanContext,
            kind,
            timeoutMs,
            locale,
            signal,
          });
        } else {
          const fallback = await translator.translateItems({
            aiConfig: validatedAiConfig,
            targetLang: validatedLang,
            items: [{ id: 0, t: cleanText }],
            timeoutMs,
            locale,
            signal,
          });
          if (!fallback?.ok) {
            settled = fallback;
          } else {
            const translatedText =
              fallback.items?.find((row) => row.id === 0)?.t ??
              fallback.items?.[0]?.t ??
              "";
            if (!translatedText.trim()) {
              settled = {
                ok: false,
                code: "UPSTREAM_ERROR",
                error: formatErrorMessage(locale, "emptyResponse"),
              };
            } else {
              settled = {
                ok: true,
                thinkingLevel: fallback.thinkingLevel || "off",
                usage: fallback.usage ?? null,
                study: {
                  t: translatedText.trim(),
                  p: "",
                  pos: "",
                  lemma: "",
                  structure: "",
                  expressions: [],
                  parts: "",
                  nuance: "",
                  collocations: [],
                  example: "",
                  exampleT: "",
                  related: [],
                },
              };
            }
          }
        }
      } catch (err) {
        settled = {
          ok: false,
          code: "UPSTREAM_ERROR",
          error:
            err instanceof Error
              ? err.message
              : formatErrorMessage(locale, "translateFailed"),
        };
      } finally {
        semaphore.release();
      }

      if (settled?.ok && settled.study) {
        if (onUsage) {
          try {
            onUsage(settled.usage ?? null);
          } catch {
            // Ignore usage recording failures.
          }
        }
        const serialized = JSON.stringify(settled.study);
        cache.set(key, serialized);
        if (persistentCache) {
          void persistentCache.setMany([{ key, value: serialized }]);
        }
      }
    } finally {
      studyInFlight.delete(key);
      deferred.resolve(settled);
    }

    if (!settled?.ok || !settled.study) {
      return {
        ok: false,
        code: settled?.code || "UPSTREAM_ERROR",
        error: settled?.error || formatErrorMessage(locale, "translateFailed"),
      };
    }

    return makeSuccess(settled.study, {
      cacheHit: false,
      thinkingLevel: settled.thinkingLevel || "off",
    });
  }

  return {
    cache,
    persistentCache,
    semaphore,
    lookupCache,
    getCacheStats,
    clearCache,
    translateBatch,
    translateStudy,
    testConnection,
  };
}
