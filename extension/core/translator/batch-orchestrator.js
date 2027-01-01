import { createDeferred } from "../concurrency.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "../i18n-errors.js";
import {
  MAX_BATCH_CHARS,
  MAX_SEGMENT_CHARS,
  MAX_TEXTS_PER_BATCH,
  redactErrorText,
  validateAiConfig,
  validateTargetLang,
} from "../protocol.js";
import { buildCacheKey } from "./cache-and-dict.js";

function isImplausibleTranslationLength(sourceText, translatedText) {
  return translatedText.length > Math.max(200, sourceText.length * 8 + 120);
}

export function createBatchOrchestrator({
  translator,
  cache,
  persistentCache,
  semaphore,
  onUsage,
  cacheAndDict,
}) {
  const inFlight = new Map();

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

    const dictionaryResult = await cacheAndDict.resolveDictionaryHits(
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
    const cachedValues = await cacheAndDict.resolveCachedValues(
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

  return { translateBatch };
}
