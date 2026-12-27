import { FATAL_ERROR_CODES } from "./protocol-constants.js";
import {
  MAX_SEGMENT_CHARS,
  splitLongSegment,
} from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import { renderTranslation } from "./renderer.js";

export const FIRST_BATCH_MAX_ITEMS = 5;
export const FIRST_BATCH_MAX_CHARS = 800;
export const FIRST_BATCH_DELAY_MS = 60;
export const BATCH_MAX_ITEMS = 10;
export const BATCH_MAX_CHARS = 3000;
export const BATCH_DELAY_MS = 180;
export const DEFAULT_BATCH_CONCURRENCY = 3;
export const INTERSECTION_ROOT_MARGIN = "450px 0px";
export const MUTATION_DEBOUNCE_MS = 450;

function combineChunkResults(results) {
  if (!Array.isArray(results) || results.length === 0) return "";
  let combined = results[0] ?? "";
  const cjkPattern = /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/;
  for (let i = 1; i < results.length; i += 1) {
    const next = results[i] ?? "";
    if (!next) continue;
    const lastChar = combined.slice(-1);
    const firstChar = next.slice(0, 1);
    const needsSpace =
      lastChar !== "" &&
      !cjkPattern.test(lastChar) &&
      !cjkPattern.test(firstChar);
    combined += (needsSpace ? " " : "") + next;
  }
  return combined;
}

function resetPendingState(element) {
  if (!element) return;
  if (element.getAttribute?.("data-pi-trans-state") === "pending") {
    element.removeAttribute?.("data-pi-trans-state");
  }
}

export function createBatchQueue(options = {}) {
  const translateBatch = options.translateBatch;
  const translateBatchStream = options.translateBatchStream ?? null;
  const lookupCache = options.lookupCache ?? null;
  const onRender = options.onRender ?? renderTranslation;
  const onError = options.onError ?? (() => {});
  const onCircuitBreak = options.onCircuitBreak ?? (() => {});
  const getDefaultError = () =>
    getContentMessages(
      typeof options.getLocale === "function"
        ? options.getLocale()
        : DEFAULT_UI_LOCALE,
    ).errorDefaultMessage;

  const batchMaxItems =
    Number.isInteger(options.batchMaxItems) && options.batchMaxItems > 0
      ? options.batchMaxItems
      : BATCH_MAX_ITEMS;
  const batchMaxChars =
    Number.isInteger(options.batchMaxChars) && options.batchMaxChars > 0
      ? options.batchMaxChars
      : BATCH_MAX_CHARS;
  const hasExplicitDelay =
    typeof options.batchDelayMs === "number" && options.batchDelayMs >= 0;
  const batchDelayMs = hasExplicitDelay ? options.batchDelayMs : BATCH_DELAY_MS;

  const firstBatchMaxItems =
    Number.isInteger(options.firstBatchMaxItems) && options.firstBatchMaxItems > 0
      ? options.firstBatchMaxItems
      : Math.min(FIRST_BATCH_MAX_ITEMS, batchMaxItems);
  const firstBatchMaxChars =
    Number.isInteger(options.firstBatchMaxChars) && options.firstBatchMaxChars > 0
      ? options.firstBatchMaxChars
      : Math.min(FIRST_BATCH_MAX_CHARS, batchMaxChars);
  const firstBatchDelayMs =
    typeof options.firstBatchDelayMs === "number" && options.firstBatchDelayMs >= 0
      ? options.firstBatchDelayMs
      : hasExplicitDelay
        ? Math.min(FIRST_BATCH_DELAY_MS, batchDelayMs)
        : FIRST_BATCH_DELAY_MS;

  const concurrency =
    Number.isInteger(options.concurrency) && options.concurrency > 0
      ? options.concurrency
      : DEFAULT_BATCH_CONCURRENCY;
  const maxSegmentChars =
    Number.isInteger(options.maxSegmentChars) && options.maxSegmentChars > 0
      ? options.maxSegmentChars
      : MAX_SEGMENT_CHARS;

  let enabled = false;
  let generation = 0;
  let firstBatchDispatched = false;
  let highPriorityQueue = [];
  let normalPriorityQueue = [];
  let totalQueuedChars = 0;
  let timer = null;
  const activeWorkers = new Set();
  const activeGroups = new Set();
  const flushWaiters = new Set();

  function queuedCount() {
    return highPriorityQueue.length + normalPriorityQueue.length;
  }

  function currentLimits() {
    if (!firstBatchDispatched) {
      return {
        maxItems: firstBatchMaxItems,
        maxChars: firstBatchMaxChars,
        delayMs: firstBatchDelayMs,
      };
    }
    return {
      maxItems: batchMaxItems,
      maxChars: batchMaxChars,
      delayMs: batchDelayMs,
    };
  }

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function resetGroupState(group) {
    if (!group) return;
    resetPendingState(group.element);
  }

  function resolveFlushWaitersIfIdle() {
    if (activeWorkers.size > 0 || queuedCount() > 0) return;
    for (const resolve of flushWaiters) {
      resolve();
    }
    flushWaiters.clear();
  }

  function enable() {
    generation += 1;
    enabled = true;
    firstBatchDispatched = false;
    return generation;
  }

  function disable() {
    generation += 1;
    enabled = false;
    firstBatchDispatched = false;
    clearTimer();
    highPriorityQueue = [];
    normalPriorityQueue = [];
    totalQueuedChars = 0;
    for (const group of activeGroups) {
      resetGroupState(group);
    }
    activeGroups.clear();
    for (const resolve of flushWaiters) {
      resolve();
    }
    flushWaiters.clear();
    return generation;
  }

  function enqueueElement(element, originalText, enqueueOptions = {}) {
    if (!enabled || !element) return false;
    if (typeof originalText !== "string" || !originalText.trim()) return false;

    const currentState = element.getAttribute?.("data-pi-trans-state");
    if (currentState === "pending" || currentState === "done") return false;

    element.setAttribute?.("data-pi-trans-state", "pending");

    const chunks = splitLongSegment(originalText, maxSegmentChars);
    const group = {
      element,
      originalText,
      generation,
      totalChunks: chunks.length,
      results: new Array(chunks.length),
      received: 0,
      failed: false,
      completed: false,
    };
    activeGroups.add(group);

    const priority = enqueueOptions?.priority === "high" ? "high" : "normal";
    const targetQueue =
      priority === "high" ? highPriorityQueue : normalPriorityQueue;

    for (let index = 0; index < chunks.length; index += 1) {
      const text = chunks[index];
      targetQueue.push({ group, chunkIndex: index, text });
      totalQueuedChars += text.length;
    }

    scheduleFlush();
    return true;
  }

  function peekNextTask() {
    if (highPriorityQueue.length > 0) return highPriorityQueue[0];
    if (normalPriorityQueue.length > 0) return normalPriorityQueue[0];
    return null;
  }

  function shiftNextTask() {
    if (highPriorityQueue.length > 0) return highPriorityQueue.shift();
    return normalPriorityQueue.shift();
  }

  function takeBatch(maxItems, maxChars) {
    const batch = [];
    let batchChars = 0;

    while (queuedCount() > 0 && batch.length < maxItems) {
      const next = peekNextTask();
      if (!next) break;
      if (next.group?.failed || next.group?.completed) {
        shiftNextTask();
        totalQueuedChars -= next.text.length;
        continue;
      }
      if (batch.length > 0 && batchChars + next.text.length > maxChars) {
        break;
      }
      shiftNextTask();
      totalQueuedChars -= next.text.length;
      batch.push(next);
      batchChars += next.text.length;
    }

    return batch;
  }

  function applyTaskResult(task, translatedText) {
    const group = task?.group;
    if (!group || group.failed || group.completed) return false;
    if (typeof translatedText !== "string" || !translatedText.trim()) {
      return false;
    }
    if (group.results[task.chunkIndex] !== undefined) {
      return true;
    }
    group.results[task.chunkIndex] = translatedText.trim();
    group.received += 1;

    if (group.received === group.totalChunks && !group.failed) {
      group.completed = true;
      activeGroups.delete(group);
      const combined = combineChunkResults(group.results);
      onRender(group.element, group.originalText, combined);
    }
    return true;
  }

  function failTask(task) {
    const group = task?.group;
    if (!group || group.completed || group.failed) return;
    group.failed = true;
    activeGroups.delete(group);
    resetGroupState(group);
  }

  function handleBatchError(batch, response) {
    const code = response?.code || "UPSTREAM_ERROR";
    const error = response?.error || getDefaultError();
    const fatal = FATAL_ERROR_CODES.has(code);

    for (const task of batch) {
      if (task.group && task.group.results[task.chunkIndex] === undefined) {
        failTask(task);
      }
    }

    if (fatal) {
      disable();
      onError({ code, error, fatal: true });
      onCircuitBreak?.({ code, error });
      return;
    }

    onError({ code, error, fatal: false });
  }

  async function processBatch(batch, reqGeneration) {
    let remaining = batch;

    // Fast-path cache lookup: render cached items immediately without waiting
    // for uncached segments in the same batch to return from the LLM.
    if (typeof lookupCache === "function" && remaining.length > 0) {
      let lookupRes = null;
      try {
        lookupRes = await lookupCache(remaining.map((task) => task.text));
      } catch {
        lookupRes = null;
      }
      if (!enabled || reqGeneration !== generation) return;

      if (lookupRes && lookupRes.ok && Array.isArray(lookupRes.hits)) {
        const misses = [];
        for (let i = 0; i < remaining.length; i += 1) {
          const hit = lookupRes.hits[i];
          if (typeof hit === "string" && hit.trim().length > 0) {
            applyTaskResult(remaining[i], hit);
          } else {
            misses.push(remaining[i]);
          }
        }
        remaining = misses;
      }
    }

    if (remaining.length === 0) return;

    const texts = remaining.map((task) => task.text);
    const renderedFlags = new Array(remaining.length).fill(false);

    let response;
    try {
      if (typeof translateBatchStream === "function") {
        response = await translateBatchStream(texts, {
          onItem: ({ index, text }) => {
            if (!enabled || reqGeneration !== generation) return;
            if (index < 0 || index >= remaining.length) return;
            if (applyTaskResult(remaining[index], text)) {
              renderedFlags[index] = true;
            }
          },
        });
      } else {
        response = await translateBatch(texts);
      }
    } catch (err) {
      response = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: err instanceof Error ? err.message : getDefaultError(),
      };
    }

    if (!enabled || reqGeneration !== generation) return;

    if (!response || !response.ok) {
      const unrendered = remaining.filter((_, i) => !renderedFlags[i]);
      handleBatchError(unrendered, response);
      return;
    }

    const translations = Array.isArray(response.translations)
      ? response.translations
      : null;

    for (let i = 0; i < remaining.length; i += 1) {
      if (renderedFlags[i]) continue;
      const translated = translations ? translations[i] : undefined;
      if (typeof translated === "string" && translated.trim().length > 0) {
        applyTaskResult(remaining[i], translated);
      } else {
        failTask(remaining[i]);
      }
    }
  }

  function meetsDispatchThreshold(limits) {
    return (
      queuedCount() >= limits.maxItems ||
      totalQueuedChars >= limits.maxChars ||
      limits.delayMs === 0
    );
  }

  function dispatchAvailable(dispatchOptions = {}) {
    const fullOnly = dispatchOptions.fullOnly === true;
    while (enabled && activeWorkers.size < concurrency && queuedCount() > 0) {
      const limits = currentLimits();
      if (fullOnly && !meetsDispatchThreshold(limits)) {
        break;
      }
      const batch = takeBatch(limits.maxItems, limits.maxChars);
      if (batch.length === 0) break;

      firstBatchDispatched = true;
      const reqGeneration = generation;
      const worker = processBatch(batch, reqGeneration).finally(() => {
        activeWorkers.delete(worker);
        if (enabled && queuedCount() > 0) {
          if (flushWaiters.size > 0) {
            dispatchAvailable({ fullOnly: false });
          } else {
            scheduleFlush();
          }
        }
        resolveFlushWaitersIfIdle();
      });
      activeWorkers.add(worker);
    }
    resolveFlushWaitersIfIdle();
  }

  function scheduleFlush() {
    if (!enabled || queuedCount() === 0) return;
    if (activeWorkers.size >= concurrency) return;

    const limits = currentLimits();
    if (meetsDispatchThreshold(limits)) {
      clearTimer();
      dispatchAvailable({ fullOnly: limits.delayMs > 0 });
      if (
        enabled &&
        queuedCount() > 0 &&
        activeWorkers.size < concurrency &&
        timer === null
      ) {
        const nextLimits = currentLimits();
        timer = setTimeout(() => {
          timer = null;
          dispatchAvailable({ fullOnly: false });
        }, nextLimits.delayMs);
      }
      return;
    }

    if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        dispatchAvailable({ fullOnly: false });
      }, limits.delayMs);
    }
  }

  function flush() {
    clearTimer();
    if (!enabled) return Promise.resolve();
    dispatchAvailable({ fullOnly: false });
    if (activeWorkers.size === 0 && queuedCount() === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      flushWaiters.add(resolve);
    });
  }

  return {
    isEnabled: () => enabled,
    getGeneration: () => generation,
    enable,
    disable,
    enqueueElement,
    flush,
  };
}
