import { FATAL_ERROR_CODES } from "./protocol.js";
import {
  MAX_SEGMENT_CHARS,
  splitLongSegment,
} from "./dom-extractor.js";
import { renderTranslation } from "./renderer.js";

export const BATCH_MAX_ITEMS = 20;
export const BATCH_MAX_CHARS = 3000;
export const BATCH_DELAY_MS = 180;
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
  const onRender = options.onRender ?? renderTranslation;
  const onError = options.onError ?? (() => {});
  const onCircuitBreak = options.onCircuitBreak ?? (() => {});

  const batchMaxItems =
    Number.isInteger(options.batchMaxItems) && options.batchMaxItems > 0
      ? options.batchMaxItems
      : BATCH_MAX_ITEMS;
  const batchMaxChars =
    Number.isInteger(options.batchMaxChars) && options.batchMaxChars > 0
      ? options.batchMaxChars
      : BATCH_MAX_CHARS;
  const batchDelayMs =
    typeof options.batchDelayMs === "number" && options.batchDelayMs >= 0
      ? options.batchDelayMs
      : BATCH_DELAY_MS;
  const maxSegmentChars =
    Number.isInteger(options.maxSegmentChars) && options.maxSegmentChars > 0
      ? options.maxSegmentChars
      : MAX_SEGMENT_CHARS;

  let enabled = false;
  let generation = 0;
  let pendingQueue = [];
  let totalQueuedChars = 0;
  let timer = null;
  let drainPromise = null;
  const activeGroups = new Set();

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

  function enable() {
    generation += 1;
    enabled = true;
    return generation;
  }

  function disable() {
    generation += 1;
    enabled = false;
    clearTimer();
    pendingQueue = [];
    totalQueuedChars = 0;
    for (const group of activeGroups) {
      resetGroupState(group);
    }
    activeGroups.clear();
    drainPromise = null;
    return generation;
  }

  function enqueueElement(element, originalText) {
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
    };
    activeGroups.add(group);

    for (let index = 0; index < chunks.length; index += 1) {
      const text = chunks[index];
      pendingQueue.push({ group, chunkIndex: index, text });
      totalQueuedChars += text.length;
    }

    scheduleFlush();
    return true;
  }

  function scheduleFlush() {
    if (!enabled || pendingQueue.length === 0) return;
    if (
      pendingQueue.length >= batchMaxItems ||
      totalQueuedChars >= batchMaxChars
    ) {
      clearTimer();
      void flush();
      return;
    }
    if (timer === null) {
      timer = setTimeout(() => {
        timer = null;
        void flush();
      }, batchDelayMs);
    }
  }

  async function runDrain() {
    while (enabled && pendingQueue.length > 0) {
      const reqGeneration = generation;
      const batch = [];
      let batchChars = 0;

      while (pendingQueue.length > 0 && batch.length < batchMaxItems) {
        const next = pendingQueue[0];
        if (next.group?.failed) {
          pendingQueue.shift();
          totalQueuedChars -= next.text.length;
          continue;
        }
        if (batch.length > 0 && batchChars + next.text.length > batchMaxChars) {
          break;
        }
        pendingQueue.shift();
        totalQueuedChars -= next.text.length;
        batch.push(next);
        batchChars += next.text.length;
      }

      if (batch.length === 0) continue;

      let response;
      try {
        response = await translateBatch(batch.map((task) => task.text));
      } catch (err) {
        response = {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: err instanceof Error ? err.message : "翻译请求失败",
        };
      }

      if (!enabled || reqGeneration !== generation) return;

      if (!response || !response.ok) {
        const code = response?.code || "UPSTREAM_ERROR";
        const error = response?.error || "翻译请求失败";
        const fatal = FATAL_ERROR_CODES.has(code);

        for (const task of batch) {
          const group = task.group;
          if (!group) continue;
          group.failed = true;
          activeGroups.delete(group);
          resetGroupState(group);
        }

        if (fatal) {
          disable();
          onError({ code, error, fatal: true });
          onCircuitBreak?.({ code, error });
          return;
        }

        onError({ code, error, fatal: false });
        continue;
      }

      const translations = Array.isArray(response.translations)
        ? response.translations
        : [];

      for (let i = 0; i < batch.length; i += 1) {
        const task = batch[i];
        const group = task.group;
        if (!group || group.failed) continue;
        const translated = translations[i];
        if (typeof translated !== "string" || !translated.trim()) {
          group.failed = true;
          activeGroups.delete(group);
          resetGroupState(group);
          continue;
        }
        group.results[task.chunkIndex] = translated.trim();
        group.received += 1;

        if (group.received === group.totalChunks && !group.failed) {
          activeGroups.delete(group);
          const combined = combineChunkResults(group.results);
          onRender(group.element, group.originalText, combined);
        }
      }
    }
  }

  function flush() {
    clearTimer();
    if (drainPromise) return drainPromise;
    if (!enabled || pendingQueue.length === 0) return Promise.resolve();
    const currentDrain = runDrain().finally(() => {
      if (drainPromise === currentDrain) drainPromise = null;
      if (enabled && pendingQueue.length > 0) {
        scheduleFlush();
      }
    });
    drainPromise = currentDrain;
    return currentDrain;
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
