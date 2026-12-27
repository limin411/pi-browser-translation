import { MAX_SEGMENT_CHARS, splitLongSegment } from "./dom-extractor.js";
import { DEFAULT_UI_LOCALE, getContentMessages } from "./i18n-runtime.js";
import { FATAL_ERROR_CODES } from "./protocol-constants.js";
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

export function combineChunkResults(results) {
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

  const posInt = (v, fb) => (Number.isInteger(v) && v > 0 ? v : fb);
  const batchMaxItems = posInt(options.batchMaxItems, BATCH_MAX_ITEMS);
  const batchMaxChars = posInt(options.batchMaxChars, BATCH_MAX_CHARS);
  const hasD =
    typeof options.batchDelayMs === "number" && options.batchDelayMs >= 0;
  const batchDelayMs = hasD ? options.batchDelayMs : BATCH_DELAY_MS;
  const firstBatchMaxItems = posInt(
    options.firstBatchMaxItems,
    Math.min(FIRST_BATCH_MAX_ITEMS, batchMaxItems),
  );
  const firstBatchMaxChars = posInt(
    options.firstBatchMaxChars,
    Math.min(FIRST_BATCH_MAX_CHARS, batchMaxChars),
  );
  const firstBatchDelayMs =
    typeof options.firstBatchDelayMs === "number" &&
    options.firstBatchDelayMs >= 0
      ? options.firstBatchDelayMs
      : hasD
        ? Math.min(FIRST_BATCH_DELAY_MS, batchDelayMs)
        : FIRST_BATCH_DELAY_MS;
  const concurrency = posInt(options.concurrency, DEFAULT_BATCH_CONCURRENCY);
  const maxSegmentChars = posInt(options.maxSegmentChars, MAX_SEGMENT_CHARS);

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

  const queuedCount = () =>
    highPriorityQueue.length + normalPriorityQueue.length;
  const currentLimits = () =>
    firstBatchDispatched
      ? {
          maxItems: batchMaxItems,
          maxChars: batchMaxChars,
          delayMs: batchDelayMs,
        }
      : {
          maxItems: firstBatchMaxItems,
          maxChars: firstBatchMaxChars,
          delayMs: firstBatchDelayMs,
        };
  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const resetGroupState = (g) => g && resetPendingState(g.element);
  const resolveFlushWaitersIfIdle = () => {
    if (activeWorkers.size || queuedCount()) return;
    for (const r of flushWaiters) r();
    flushWaiters.clear();
  };

  const enable = () => {
    enabled = true;
    firstBatchDispatched = false;
    return ++generation;
  };
  const disable = () => {
    generation += 1;
    enabled = false;
    firstBatchDispatched = false;
    clearTimer();
    highPriorityQueue = [];
    normalPriorityQueue = [];
    totalQueuedChars = 0;
    for (const g of activeGroups) resetGroupState(g);
    activeGroups.clear();
    for (const r of flushWaiters) r();
    flushWaiters.clear();
    return generation;
  };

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
      plainText: enqueueOptions?.plainText ?? originalText,
      slots: enqueueOptions?.slots ?? null,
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

  const peekNextTask = () =>
    highPriorityQueue[0] ?? normalPriorityQueue[0] ?? null;
  const shiftNextTask = () =>
    highPriorityQueue.length
      ? highPriorityQueue.shift()
      : normalPriorityQueue.shift();

  function takeBatch(maxItems, maxChars) {
    const batch = [];
    let chars = 0;
    while (queuedCount() && batch.length < maxItems) {
      const next = peekNextTask();
      if (!next) break;
      if (next.group?.failed || next.group?.completed) {
        shiftNextTask();
        totalQueuedChars -= next.text.length;
        continue;
      }
      if (batch.length && chars + next.text.length > maxChars) break;
      shiftNextTask();
      totalQueuedChars -= next.text.length;
      batch.push(next);
      chars += next.text.length;
    }
    return batch;
  }

  function applyTaskResult(task, translatedText) {
    const g = task?.group;
    if (
      !g ||
      g.failed ||
      g.completed ||
      typeof translatedText !== "string" ||
      !translatedText.trim()
    )
      return false;
    if (g.results[task.chunkIndex] !== undefined) return true;
    g.results[task.chunkIndex] = translatedText.trim();
    if (++g.received === g.totalChunks && !g.failed) {
      g.completed = true;
      activeGroups.delete(g);
      onRender(
        g.element,
        g.plainText,
        combineChunkResults(g.results),
        g.slots ? { slots: g.slots } : undefined,
      );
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

  function handleBatchError(batch, res) {
    const code = res?.code || "UPSTREAM_ERROR";
    const error = res?.error || getDefaultError();
    const fatal = FATAL_ERROR_CODES.has(code);
    for (const t of batch)
      if (t.group?.results[t.chunkIndex] === undefined) failTask(t);
    if (fatal) {
      disable();
      onError({ code, error, fatal: true });
      onCircuitBreak?.({ code, error });
    } else onError({ code, error, fatal: false });
  }

  async function processBatch(batch, gen) {
    let rem = batch;
    if (typeof lookupCache === "function" && rem.length) {
      let res = null;
      try {
        res = await lookupCache(rem.map((t) => t.text));
      } catch {}
      if (!enabled || gen !== generation) return;
      if (res?.ok && Array.isArray(res.hits))
        rem = rem.filter((t, i) =>
          typeof res.hits[i] === "string" && res.hits[i].trim()
            ? !applyTaskResult(t, res.hits[i])
            : true,
        );
    }
    if (!rem.length) return;
    const done = new Array(rem.length).fill(false);
    let res;
    try {
      const texts = rem.map((t) => t.text);
      res =
        typeof translateBatchStream === "function"
          ? await translateBatchStream(texts, {
              onItem: ({ index, text }) => {
                if (
                  enabled &&
                  gen === generation &&
                  index >= 0 &&
                  index < rem.length &&
                  applyTaskResult(rem[index], text)
                )
                  done[index] = true;
              },
            })
          : await translateBatch(texts);
    } catch (err) {
      res = {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: err instanceof Error ? err.message : getDefaultError(),
      };
    }
    if (!enabled || gen !== generation) return;
    if (!res?.ok)
      return handleBatchError(
        rem.filter((_, i) => !done[i]),
        res,
      );
    const list = Array.isArray(res.translations) ? res.translations : null;
    rem.forEach((t, i) => {
      if (done[i]) return;
      const v = list?.[i];
      if (typeof v === "string" && v.trim()) applyTaskResult(t, v);
      else failTask(t);
    });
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

  function startTimer(ms) {
    timer = setTimeout(() => {
      timer = null;
      dispatchAvailable({ fullOnly: false });
    }, ms);
  }

  function scheduleFlush() {
    if (!enabled || queuedCount() === 0 || activeWorkers.size >= concurrency) {
      return;
    }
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
        startTimer(currentLimits().delayMs);
      }
      return;
    }
    if (timer === null) startTimer(limits.delayMs);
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
