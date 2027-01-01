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
  let out = results[0] ?? "";
  const cjk = /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/;
  for (let i = 1; i < results.length; i += 1) {
    const next = results[i] ?? "";
    if (!next) continue;
    const last = out.slice(-1);
    const sp =
      last !== "" &&
      !/\s/.test(last) &&
      !/\s/.test(next[0]) &&
      !cjk.test(last) &&
      !cjk.test(next[0]);
    out += (sp ? " " : "") + next;
  }
  return out;
}

const resetPending = (el) => {
  if (el?.getAttribute?.("data-pi-trans-state") === "pending") {
    el.removeAttribute?.("data-pi-trans-state");
  }
};

export function createBatchQueue(options = {}) {
  const {
    translateBatch,
    translateBatchStream = null,
    lookupCache = null,
    onRender = renderTranslation,
    onError = () => {},
    onCircuitBreak = () => {},
    onBusy = () => {},
    onIdle = () => {},
  } = options;
  const defErr = () =>
    getContentMessages(
      typeof options.getLocale === "function"
        ? options.getLocale()
        : DEFAULT_UI_LOCALE,
    ).errorDefaultMessage;

  const posInt = (v, fb) => (Number.isInteger(v) && v > 0 ? v : fb);
  const maxItems = posInt(options.batchMaxItems, BATCH_MAX_ITEMS);
  const maxChars = posInt(options.batchMaxChars, BATCH_MAX_CHARS);
  const hasD =
    typeof options.batchDelayMs === "number" && options.batchDelayMs >= 0;
  const delayMs = hasD ? options.batchDelayMs : BATCH_DELAY_MS;
  const firstMax = posInt(
    options.firstBatchMaxItems,
    Math.min(FIRST_BATCH_MAX_ITEMS, maxItems),
  );
  const firstChars = posInt(
    options.firstBatchMaxChars,
    Math.min(FIRST_BATCH_MAX_CHARS, maxChars),
  );
  const firstDelay =
    typeof options.firstBatchDelayMs === "number" &&
    options.firstBatchDelayMs >= 0
      ? options.firstBatchDelayMs
      : hasD
        ? Math.min(FIRST_BATCH_DELAY_MS, delayMs)
        : FIRST_BATCH_DELAY_MS;
  const conc = posInt(options.concurrency, DEFAULT_BATCH_CONCURRENCY);
  const maxSeg = posInt(options.maxSegmentChars, MAX_SEGMENT_CHARS);

  let enabled = false;
  let gen = 0;
  let firstSent = false;
  let highQ = [];
  let highHead = 0;
  let normQ = [];
  let normHead = 0;
  let qChars = 0;
  let timer = null;
  let workers = new Set();
  let busy = false;
  const groups = new Set();
  const waiters = new Set();

  const qCount = () => highQ.length - highHead + (normQ.length - normHead);
  const limits = () =>
    firstSent
      ? { maxItems, maxChars, delayMs }
      : { maxItems: firstMax, maxChars: firstChars, delayMs: firstDelay };
  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const markBusy = () => {
    if (!enabled || busy) return;
    busy = true;
    try {
      onBusy();
    } catch {}
  };
  const settleIdle = () => {
    if (workers.size || qCount()) return;
    const wasBusy = busy;
    busy = false;
    if (wasBusy) {
      try {
        onIdle();
      } catch {}
    }
    for (const r of waiters) r();
    waiters.clear();
  };

  const enable = () => {
    enabled = true;
    firstSent = false;
    return ++gen;
  };
  const disable = () => {
    gen += 1;
    enabled = false;
    firstSent = false;
    busy = false;
    clearTimer();
    highQ = [];
    highHead = 0;
    normQ = [];
    normHead = 0;
    qChars = 0;
    // Partition workers per generation so abandoned unabortable IPCs cannot
    // starve concurrency slots after a rapid toggle off -> on.
    workers = new Set();
    for (const g of groups) g && resetPending(g.element);
    groups.clear();
    for (const r of waiters) r();
    waiters.clear();
    return gen;
  };

  function enqueueElement(element, originalText, opts = {}) {
    if (!enabled || !element) return false;
    if (typeof originalText !== "string" || !originalText.trim()) return false;
    const st = element.getAttribute?.("data-pi-trans-state");
    if (st === "pending" || st === "done") return false;
    element.setAttribute?.("data-pi-trans-state", "pending");
    markBusy();

    const chunks = splitLongSegment(originalText, maxSeg);
    const group = {
      element,
      plainText: opts?.plainText ?? originalText,
      slots: opts?.slots ?? null,
      total: chunks.length,
      results: new Array(chunks.length),
      received: 0,
      failed: false,
      completed: false,
    };
    groups.add(group);
    const q = opts?.priority === "high" ? highQ : normQ;
    for (let i = 0; i < chunks.length; i += 1) {
      const text = chunks[i];
      q.push({ group, chunkIndex: i, text });
      qChars += text.length;
    }
    scheduleFlush();
    return true;
  }

  const peek = () => highQ[highHead] ?? normQ[normHead] ?? null;
  const shift = () => {
    if (highHead < highQ.length) {
      const item = highQ[highHead++];
      if (highHead === highQ.length) {
        highQ = [];
        highHead = 0;
      }
      return item;
    }
    if (normHead < normQ.length) {
      const item = normQ[normHead++];
      if (normHead === normQ.length) {
        normQ = [];
        normHead = 0;
      }
      return item;
    }
    return null;
  };

  function takeBatch(limItems, limChars) {
    const batch = [];
    let chars = 0;
    while (qCount() && batch.length < limItems) {
      const next = peek();
      if (!next) break;
      if (next.group?.failed || next.group?.completed) {
        shift();
        qChars -= next.text.length;
        continue;
      }
      if (batch.length && chars + next.text.length > limChars) break;
      shift();
      qChars -= next.text.length;
      batch.push(next);
      chars += next.text.length;
    }
    return batch;
  }

  function applyResult(task, text) {
    const g = task?.group;
    if (
      !g ||
      g.failed ||
      g.completed ||
      typeof text !== "string" ||
      !text.trim()
    ) {
      return false;
    }
    if (g.results[task.chunkIndex] !== undefined) return true;
    g.results[task.chunkIndex] = text.trim();
    if (++g.received === g.total && !g.failed) {
      try {
        onRender(
          g.element,
          g.plainText,
          combineChunkResults(g.results),
          g.slots ? { slots: g.slots } : undefined,
        );
        g.completed = true;
        groups.delete(g);
      } catch {
        g.failed = true;
        groups.delete(g);
        resetPending(g.element);
        return false;
      }
    }
    return true;
  }

  function failTask(task) {
    const g = task?.group;
    if (!g || g.completed || g.failed) return;
    g.failed = true;
    groups.delete(g);
    resetPending(g.element);
  }

  function handleBatchError(batch, res) {
    const code = res?.code || "UPSTREAM_ERROR";
    const error = res?.error || defErr();
    const fatal = FATAL_ERROR_CODES.has(code);
    for (const t of batch) {
      if (t.group?.results[t.chunkIndex] === undefined) failTask(t);
    }
    if (fatal) {
      disable();
      onError({ code, error, fatal: true });
      onCircuitBreak?.({ code, error });
    } else {
      onError({ code, error, fatal: false });
    }
  }

  async function processBatch(batch, g) {
    try {
      let rem = batch;
      if (
        typeof lookupCache === "function" &&
        typeof translateBatchStream !== "function" &&
        rem.length
      ) {
        let res = null;
        try {
          res = await lookupCache(rem.map((t) => t.text));
        } catch {}
        if (!enabled || g !== gen) return;
        if (res?.ok && Array.isArray(res.hits)) {
          rem = rem.filter((t, i) =>
            typeof res.hits[i] === "string" && res.hits[i].trim()
              ? !applyResult(t, res.hits[i])
              : true,
          );
        }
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
                    g === gen &&
                    index >= 0 &&
                    index < rem.length &&
                    applyResult(rem[index], text)
                  ) {
                    done[index] = true;
                  }
                },
              })
            : await translateBatch(texts);
      } catch (err) {
        res = {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: err instanceof Error ? err.message : defErr(),
        };
      }
      if (!enabled || g !== gen) return;
      if (!res?.ok) {
        handleBatchError(
          rem.filter((_, i) => !done[i]),
          res,
        );
        return;
      }
      const list = Array.isArray(res.translations) ? res.translations : null;
      rem.forEach((t, i) => {
        if (done[i]) return;
        const v = list?.[i];
        if (typeof v === "string" && v.trim()) applyResult(t, v);
        else failTask(t);
      });
    } catch (err) {
      if (enabled && g === gen) {
        for (const t of batch) failTask(t);
        onError({
          code: "UPSTREAM_ERROR",
          error: err instanceof Error ? err.message : defErr(),
          fatal: false,
        });
      }
    }
  }

  const canSend = (lim) =>
    qCount() >= lim.maxItems || qChars >= lim.maxChars || lim.delayMs === 0;

  function dispatch(opts = {}) {
    const fullOnly = opts.fullOnly === true;
    while (enabled && workers.size < conc && qCount() > 0) {
      const lim = limits();
      if (fullOnly && !canSend(lim)) break;
      const batch = takeBatch(lim.maxItems, lim.maxChars);
      if (!batch.length) break;
      markBusy();
      firstSent = true;
      const rg = gen;
      const genWorkers = workers;
      const w = processBatch(batch, rg).finally(() => {
        if (rg === gen) {
          genWorkers.delete(w);
          if (enabled && qCount() > 0) {
            if (waiters.size > 0) dispatch({ fullOnly: false });
            else scheduleFlush();
          }
          settleIdle();
        }
      });
      genWorkers.add(w);
    }
    settleIdle();
  }

  function startTimer(ms) {
    timer = setTimeout(() => {
      timer = null;
      dispatch({ fullOnly: false });
    }, ms);
  }

  function scheduleFlush() {
    if (!enabled || !qCount() || workers.size >= conc) return;
    const lim = limits();
    if (canSend(lim)) {
      clearTimer();
      dispatch({ fullOnly: lim.delayMs > 0 });
      if (enabled && qCount() > 0 && workers.size < conc && timer === null) {
        startTimer(limits().delayMs);
      }
      return;
    }
    if (timer === null) startTimer(lim.delayMs);
  }

  function flush() {
    clearTimer();
    if (!enabled) return Promise.resolve();
    dispatch({ fullOnly: false });
    if (!workers.size && !qCount()) return Promise.resolve();
    return new Promise((r) => waiters.add(r));
  }

  return {
    isEnabled: () => enabled,
    isIdle: () => !busy && workers.size === 0 && qCount() === 0,
    getGeneration: () => gen,
    enable,
    disable,
    enqueueElement,
    flush,
  };
}
