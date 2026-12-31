import { createDeferred, LRUCache, Semaphore } from "./concurrency.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import { matchTargetLangLocale, UI_LOCALES } from "./i18n-locales.js";
import { getStudySectionLabels } from "./i18n-study.js";
import { extractDictionaryCandidate } from "./offline-dictionary.js";
import { isProtectedTermText } from "./protected-terms.js";
import {
  CUSTOM_THINKING_MODES,
  classifyStudyKind,
  DEFAULT_CACHE_CAPACITY,
  DEFAULT_MAX_CONCURRENCY,
  MAX_BATCH_CHARS,
  MAX_SEGMENT_CHARS,
  MAX_STUDY_FOLLOWUP_QUESTION_CHARS,
  MAX_STUDY_SELECTION_CHARS,
  MAX_TEXTS_PER_BATCH,
  normalizeCustomThinkingMode,
  normalizeStudyContext,
  normalizeStudyFollowUpHistory,
  redactErrorText,
  validateAiConfig,
  validateTargetLang,
} from "./protocol.js";

export { LRUCache, Semaphore };

function thinkingSuffix(aiConfig) {
  const mode = normalizeCustomThinkingMode(aiConfig?.customThinkingMode);
  return mode && mode !== CUSTOM_THINKING_MODES.AUTO ? `::tm=${mode}` : "";
}

function originSuffix(origin) {
  const clean = typeof origin === "string" ? origin.trim() : "";
  return clean ? `::o=${clean}` : "";
}

export function buildCacheKey(aiConfig, targetLang, text, origin = "") {
  return `${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}${thinkingSuffix(aiConfig)}${originSuffix(origin)}::${text}`;
}

function hashContext(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

export function buildStudyCacheKey(
  aiConfig,
  targetLang,
  text,
  context = "",
  origin = "",
) {
  const base = `study:v2::${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}${thinkingSuffix(aiConfig)}${originSuffix(origin)}::${text}`;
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
  const senses = Array.isArray(parsed.senses)
    ? parsed.senses.filter(
        (item) => typeof item === "string" && item.trim().length > 0,
      )
    : [];
  if (senses.length > 0) {
    sections.push({
      key: "senses",
      label: labels.senses,
      text: senses.join("\n"),
    });
  }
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
  const examples = [];
  if (Array.isArray(parsed.examples)) {
    for (const item of parsed.examples) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const s = typeof item.s === "string" ? item.s.trim() : "";
      const t = typeof item.t === "string" ? item.t.trim() : "";
      if (!s) continue;
      examples.push({
        s,
        t: t && t.toLowerCase() !== s.toLowerCase() ? t : "",
      });
      if (examples.length >= 2) break;
    }
  }
  if (examples.length === 0 && typeof parsed.example === "string") {
    const s = parsed.example.trim();
    const t = typeof parsed.exampleT === "string" ? parsed.exampleT.trim() : "";
    if (s) {
      examples.push({
        s,
        t: t && t.toLowerCase() !== s.toLowerCase() ? t : "",
      });
    }
  }
  if (examples.length > 0) {
    sections.push({
      key: "example",
      label: labels.example,
      text: examples
        .map((item) => (item.t ? `${item.s}\n${item.t}` : item.s))
        .join("\n\n"),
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

function isImplausibleTranslationLength(sourceText, translatedText) {
  return translatedText.length > Math.max(200, sourceText.length * 8 + 120);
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
  const dictionarySource = options?.dictionary;
  const dictionaryLookup =
    typeof dictionarySource === "function"
      ? dictionarySource
      : dictionarySource && typeof dictionarySource.lookup === "function"
        ? (text) => dictionarySource.lookup(text)
        : null;
  const inFlight = new Map();
  const studyInFlight = new Map();

  async function lookupDictionaryText(text) {
    if (!dictionaryLookup || isProtectedTermText(text)) return null;
    const candidate = extractDictionaryCandidate(text);
    if (candidate && isProtectedTermText(candidate)) return null;
    try {
      const value = await dictionaryLookup(text);
      return typeof value === "string" && value.trim() ? value.trim() : null;
    } catch {
      return null;
    }
  }

  function canUseDictionary(validatedLang, dictionaryEnabled) {
    return (
      Boolean(dictionaryLookup) &&
      dictionaryEnabled !== false &&
      matchTargetLangLocale(validatedLang) === UI_LOCALES.ZH_CN
    );
  }

  async function resolveDictionaryHits(
    validatedLang,
    normalizedTexts,
    dictionaryEnabled,
    signal,
    onHit,
  ) {
    const values = new Array(normalizedTexts.length).fill(null);
    let count = 0;
    if (!canUseDictionary(validatedLang, dictionaryEnabled)) {
      return { values, count };
    }
    for (let i = 0; i < normalizedTexts.length; i += 1) {
      if (signal?.aborted) break;
      const text = normalizedTexts[i];
      if (!text) continue;
      const value = await lookupDictionaryText(text);
      if (signal?.aborted) break;
      if (!value) continue;
      values[i] = value;
      count += 1;
      onHit?.(i, value);
    }
    return { values, count };
  }

  async function resolveCachedValues(
    validatedAiConfig,
    validatedLang,
    normalizedTexts,
    origin = "",
    skipIndices = null,
  ) {
    const hits = new Array(normalizedTexts.length).fill(null);
    const missingKeys = [];
    const missingPositions = [];

    for (let i = 0; i < normalizedTexts.length; i += 1) {
      const text = normalizedTexts[i];
      if (!text || skipIndices?.has(i)) continue;
      const key = buildCacheKey(validatedAiConfig, validatedLang, text, origin);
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
    const dictionaryResult = await resolveDictionaryHits(
      langCheck.targetLang,
      normalizedTexts,
      dictionaryEnabled,
    );
    const skipIndices = new Set();
    for (let i = 0; i < dictionaryResult.values.length; i += 1) {
      if (dictionaryResult.values[i] !== null) skipIndices.add(i);
    }
    const cachedHits = await resolveCachedValues(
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

  async function translateBatch({
    aiConfig,
    targetLang,
    texts,
    origin = "",
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
    onItem,
    signal,
    dictionaryEnabled = true,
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

    const dictionaryResult = await resolveDictionaryHits(
      validatedLang,
      normalizedTexts,
      dictionaryEnabled,
      signal,
      (index, value) => emitItem(index, value, false),
    );

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    const skipCacheIndices = new Set();
    for (let i = 0; i < dictionaryResult.values.length; i += 1) {
      if (dictionaryResult.values[i] !== null) skipCacheIndices.add(i);
    }
    const cachedValues = await resolveCachedValues(
      validatedAiConfig,
      validatedLang,
      normalizedTexts,
      origin,
      skipCacheIndices,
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
      if (dictionaryResult.values[i] !== null) continue;

      const cached = cachedValues[i];
      if (cached !== null) {
        cacheHits += 1;
        emitItem(i, cached, true);
        continue;
      }

      const key = buildCacheKey(validatedAiConfig, validatedLang, text, origin);
      let group = missesByKey.get(key);
      if (group) {
        group.indices.push(i);
        translated += 1;
        continue;
      }

      const existingGroup = inFlight.get(key);
      if (existingGroup && !existingGroup.aborted && !existingGroup.settled) {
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
        aborted: false,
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
        // Immediately detach from `inFlight` so concurrent tabs never join an aborting batch.
        for (const group of uniqueMisses) {
          group.aborted = true;
          if (inFlight.get(group.key) === group) {
            inFlight.delete(group.key);
          }
        }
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
      if (inFlight.get(group.key) === group) {
        inFlight.delete(group.key);
      }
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

    const secrets = validatedAiConfig.apiKey ? [validatedAiConfig.apiKey] : [];
    let thinkingLevel = "off";
    let upstreamError = null;
    const toPersist = [];
    let batchSuspicious = false;
    const seenStreamIds = new Set();
    const seenFinalIds = new Set();

    try {
      if (uniqueMisses.length > 0) {
        const groupByBatchId = new Map();
        const batchItems = uniqueMisses.map((group) => {
          const batchId = group.indices[0];
          groupByBatchId.set(batchId, group);
          return { id: batchId, t: group.text };
        });

        const handleStreamItem = (row, fromStream = true) => {
          if (!row || typeof row.t !== "string") return;
          const group = groupByBatchId.get(row.id);
          if (!group) {
            batchSuspicious = true;
            return;
          }
          if (fromStream) {
            if (seenStreamIds.has(row.id)) {
              batchSuspicious = true;
              return;
            }
            seenStreamIds.add(row.id);
          } else {
            if (seenFinalIds.has(row.id)) {
              batchSuspicious = true;
              return;
            }
            seenFinalIds.add(row.id);
            if (seenStreamIds.has(row.id)) return;
          }
          const trimmed = row.t.trim();
          if (!trimmed || group.settled) return;
          if (isImplausibleTranslationLength(group.text, trimmed)) {
            batchSuspicious = true;
          } else {
            cache.set(group.key, trimmed);
            toPersist.push({ key: group.key, value: trimmed });
          }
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
          const acquired = await semaphore.acquire(upstreamController.signal);
          if (!acquired) {
            result = {
              ok: false,
              code: "ABORTED",
              error: formatErrorMessage(locale, "aborted"),
            };
          } else {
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
                  onItem: (row) => handleStreamItem(row, true),
                });
              }
            } catch (err) {
              result = {
                ok: false,
                code: "UPSTREAM_ERROR",
                error:
                  err instanceof Error
                    ? redactErrorText(err.message, secrets)
                    : formatErrorMessage(locale, "translateFailed"),
              };
            } finally {
              semaphore.release();
            }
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
            handleStreamItem(row, false);
          }
          if (
            uniqueMisses.length > 0 &&
            uniqueMisses.every((group) => !group.settled)
          ) {
            upstreamError = {
              code: "UPSTREAM_ERROR",
              error: formatErrorMessage(locale, "invalidJsonOutput"),
            };
            for (const group of uniqueMisses) {
              settleGroup(group, "", upstreamError);
            }
          } else {
            for (const group of uniqueMisses) {
              settleGroup(group, "");
            }
          }
        }

        // Refuse to persist suspicious batches (duplicate/unknown IDs or blowup lengths) to L2 cache.
        if (persistentCache && !batchSuspicious && toPersist.length > 0) {
          void Promise.resolve(persistentCache.setMany(toPersist)).catch(
            () => {},
          );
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
        dictionaryHits: dictionaryResult.count,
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

    const acquired = await semaphore.acquire();
    if (!acquired) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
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
    origin = "",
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
      origin,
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

    let entry = studyInFlight.get(key);
    if (!entry || entry.aborted || entry.settled) {
      const controller = new AbortController();
      entry = {
        key,
        controller,
        deferred: createDeferred(),
        waiters: 0,
        settled: false,
        aborted: false,
      };
      studyInFlight.set(key, entry);

      const secrets = validatedAiConfig.apiKey
        ? [validatedAiConfig.apiKey]
        : [];
      const currentEntry = entry;
      void (async () => {
        let settled;
        try {
          const acquired = await semaphore.acquire(controller.signal);
          if (!acquired) {
            settled = {
              ok: false,
              code: "ABORTED",
              error: formatErrorMessage(locale, "aborted"),
            };
          } else {
            try {
              if (controller.signal.aborted) {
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
                  signal: controller.signal,
                });
              } else {
                const fallback = await translator.translateItems({
                  aiConfig: validatedAiConfig,
                  targetLang: validatedLang,
                  items: [{ id: 0, t: cleanText }],
                  timeoutMs,
                  locale,
                  signal: controller.signal,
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
                    ? redactErrorText(err.message, secrets)
                    : formatErrorMessage(locale, "translateFailed"),
              };
            } finally {
              semaphore.release();
            }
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
              void Promise.resolve(
                persistentCache.setMany([{ key, value: serialized }]),
              ).catch(() => {});
            }
          }
        } finally {
          currentEntry.settled = true;
          if (studyInFlight.get(key) === currentEntry) {
            studyInFlight.delete(key);
          }
          currentEntry.deferred.resolve(settled);
        }
      })();
    }

    const isOwner = entry.waiters === 0;
    entry.waiters += 1;
    let released = false;
    const releaseWaiter = () => {
      if (released) return;
      released = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0 && !entry.settled && !entry.aborted) {
        entry.aborted = true;
        if (studyInFlight.get(key) === entry) {
          studyInFlight.delete(key);
        }
        entry.controller.abort();
      }
    };

    const settled = await new Promise((resolve) => {
      let done = false;
      const onAbort = () => {
        if (done) return;
        done = true;
        releaseWaiter();
        resolve({
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        });
      };
      signal?.addEventListener?.("abort", onAbort, { once: true });
      entry.deferred.promise.then((res) => {
        if (done) return;
        done = true;
        signal?.removeEventListener?.("abort", onAbort);
        releaseWaiter();
        resolve(res);
      });
    });

    if (!settled?.ok || !settled.study) {
      return {
        ok: false,
        code: settled?.code || "UPSTREAM_ERROR",
        error: settled?.error || formatErrorMessage(locale, "translateFailed"),
      };
    }

    return makeSuccess(settled.study, {
      cacheHit: !isOwner,
      thinkingLevel: settled.thinkingLevel || "off",
    });
  }

  async function translateStudyFollowUp({
    aiConfig,
    targetLang,
    text,
    context,
    translation,
    study,
    history,
    question,
    timeoutMs,
    locale = DEFAULT_UI_LOCALE,
    signal,
    onProgress,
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
    const cleanQuestion =
      typeof question === "string"
        ? question.trim().slice(0, MAX_STUDY_FOLLOWUP_QUESTION_CHARS)
        : "";
    if (!cleanQuestion) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "followUpQuestionRequired"),
      };
    }
    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
    if (typeof translator.translateStudyFollowUp !== "function") {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "translateFailed"),
      };
    }

    const cleanContext = normalizeStudyContext(context, cleanText);
    const cleanHistory = normalizeStudyFollowUpHistory(history);
    const cleanTranslation =
      typeof translation === "string" ? translation.trim().slice(0, 2000) : "";
    const cleanStudy =
      study && typeof study === "object" && !Array.isArray(study)
        ? study
        : null;
    const secrets = validatedAiConfig.apiKey ? [validatedAiConfig.apiKey] : [];
    const acquired = await semaphore.acquire(signal);
    if (!acquired) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }
    let settled;
    try {
      settled = await translator.translateStudyFollowUp({
        aiConfig: validatedAiConfig,
        targetLang: validatedLang,
        text: cleanText,
        context: cleanContext,
        translation: cleanTranslation,
        study: cleanStudy,
        history: cleanHistory,
        question: cleanQuestion,
        timeoutMs,
        locale,
        signal,
        onProgress,
      });
    } catch (err) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error:
          err instanceof Error
            ? redactErrorText(err.message, secrets, [cleanText, cleanQuestion])
            : formatErrorMessage(locale, "translateFailed"),
      };
    } finally {
      semaphore.release();
    }
    if (!settled?.ok) {
      return {
        ok: false,
        code: settled?.code || "UPSTREAM_ERROR",
        error: settled?.error || formatErrorMessage(locale, "translateFailed"),
      };
    }
    const answer =
      typeof settled.answer === "string" ? settled.answer.trim() : "";
    if (!answer) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "emptyResponse"),
      };
    }
    if (onUsage) {
      try {
        onUsage(settled.usage ?? null);
      } catch {}
    }
    return {
      ok: true,
      answer,
      ...(settled.webSearch && typeof settled.webSearch === "object"
        ? { webSearch: settled.webSearch }
        : {}),
      meta: {
        provider: validatedAiConfig.provider,
        model: validatedAiConfig.model,
        thinkingPolicy: "lowest-forced",
        thinkingLevel: settled.thinkingLevel || "off",
        cacheHit: false,
        durationMs: Date.now() - startedAt,
      },
    };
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
    translateStudyFollowUp,
    testConnection,
  };
}
