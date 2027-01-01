import { MUTATION_DEBOUNCE_MS } from "../batch-queue.js";
import {
  collectTranslatableElements,
  createScanCache,
  extractBlockText,
  extractTaggedBlock,
  isCollectedElementCandidate,
  isPotentialTranslationCandidate,
  shouldTranslateElement,
} from "../dom-extractor.js";
import { computeTextSignature } from "../hash-utils.js";
import {
  clearElementTranslation,
  isStashedTextMutation,
  pruneDisconnectedHosts,
  registerShadowRoot,
  restoreHostDirectText,
  syncHostReplaceText,
} from "../renderer.js";
import { OWN_SEL } from "../selection-overlay-utils.js";

const STATE_ATTR = "data-pi-trans-state";
const SRC_ATTR = "data-pi-trans-src";
const OBS_CFG = { childList: true, subtree: true, characterData: true };
const MUTATION_MAX_WAIT_MS = 1500;
const SCAN_SLICE_BUDGET_MS = 50;
const SCAN_SLICE_MAX_ITEMS = 100;
const HOST_PRUNE_INTERVAL_MS = 15_000;

const isFn = (v) => typeof v === "function";
const toArr = (v) => Array.from(v ?? []);
const attr = (el, k) => el?.getAttribute?.(k);
const setAttr = (el, k, v) => el?.setAttribute?.(k, v);
const safeCall = (fn) => {
  try {
    fn?.();
  } catch {}
};

const isOwn = (node) => {
  const el = node?.nodeType === 3 ? node.parentElement : node;
  return Boolean(el?.matches?.(OWN_SEL) || el?.closest?.(OWN_SEL));
};

function isInView(el, doc) {
  try {
    const r = el?.getBoundingClientRect?.();
    const vh =
      doc?.defaultView?.innerHeight ?? doc?.documentElement?.clientHeight ?? 0;
    return Boolean(r && vh > 0 && r.bottom >= 0 && r.top <= vh);
  } catch {
    return false;
  }
}

function dedupeRoots(roots) {
  if (roots.length <= 1) return roots;
  const set = new Set(roots);
  return roots.filter((el) => {
    for (let cur = el?.parentElement; cur; cur = cur.parentElement) {
      if (set.has(cur)) return false;
    }
    return true;
  });
}

export function createScanScheduler({
  doc,
  deps = {},
  batchQueue,
  isEnabled,
  getTargetLang,
  intersectionRootMargin,
  onSettled,
}) {
  const scanSliceBudgetMs =
    typeof deps.scanSliceBudgetMs === "number" && deps.scanSliceBudgetMs > 0
      ? deps.scanSliceBudgetMs
      : SCAN_SLICE_BUDGET_MS;
  const getCtor = (n) => deps[n] ?? doc?.defaultView?.[n] ?? globalThis[n];

  let io = null;
  let mo = null;
  let mutTimer = null;
  let mutFirstAt = 0;
  let fullScan = false;
  const mutRoots = new Set();
  const rechecks = new Set();
  let pendingDirty = new WeakSet();
  const shadowObs = new Map();
  let obsEls = new WeakSet();
  let scanJobs = [];
  let scanScheduled = false;
  let scanRunning = false;
  let scanIdleHandle = null;
  let scanEpoch = 0;
  let scanCache = createScanCache();
  let lastHostPruneAt = 0;

  function enqBlock(el, priority) {
    const { plainText, sendText, slots, skip } = extractTaggedBlock(el);
    if (skip) {
      setAttr(el, STATE_ATTR, "done");
      setAttr(el, SRC_ATTR, computeTextSignature(plainText));
      return false;
    }
    return sendText
      ? batchQueue.enqueueElement(el, sendText, { priority, plainText, slots })
      : false;
  }

  function tryEnq(el, priority = "normal") {
    if (
      !isEnabled() ||
      !el ||
      !shouldTranslateElement(el, {
        targetLang: getTargetLang(),
        cache: scanCache,
      })
    ) {
      return false;
    }
    return enqBlock(el, priority);
  }

  function unobs(el) {
    if (!el) return;
    obsEls.delete(el);
    safeCall(() => io?.unobserve?.(el));
  }

  function requestScanIdle(cb) {
    const win = doc?.defaultView;
    const ric =
      deps.requestIdleCallback ??
      win?.requestIdleCallback ??
      globalThis.requestIdleCallback;
    if (isFn(ric)) {
      try {
        return { kind: "idle", id: ric(cb, { timeout: 50 }) };
      } catch {}
    }
    const setT = deps.setTimeout ?? globalThis.setTimeout;
    return { kind: "timeout", id: setT(cb, 0) };
  }

  function cancelScanIdle(handle) {
    if (!handle) return;
    if (handle.kind === "idle") {
      const win = doc?.defaultView;
      const cic =
        deps.cancelIdleCallback ??
        win?.cancelIdleCallback ??
        globalThis.cancelIdleCallback;
      try {
        cic?.(handle.id);
      } catch {}
    } else {
      const clearT = deps.clearTimeout ?? globalThis.clearTimeout;
      try {
        clearT?.(handle.id);
      } catch {}
    }
  }

  function cancelPendingScans() {
    scanEpoch += 1;
    scanJobs = [];
    scanScheduled = false;
    scanCache = createScanCache();
    if (scanIdleHandle) {
      cancelScanIdle(scanIdleHandle);
      scanIdleHandle = null;
    }
  }

  function processScanCandidate(el, epoch) {
    if (!isEnabled() || epoch !== scanEpoch) return;
    if (!el || obsEls.has(el)) return;
    const st = attr(el, STATE_ATTR);
    if (st === "pending" || st === "done") return;
    if (io) {
      if (
        !isPotentialTranslationCandidate(el, {
          targetLang: getTargetLang(),
          cache: scanCache,
        })
      ) {
        return;
      }
      obsEls.add(el);
      try {
        io.observe?.(el);
        return;
      } catch {
        obsEls.delete(el);
      }
    }
    if (
      !shouldTranslateElement(el, {
        targetLang: getTargetLang(),
        cache: scanCache,
      })
    ) {
      return;
    }
    enqBlock(el, isInView(el, doc) ? "high" : "normal");
  }

  function obsShadow(sr) {
    if (!sr || shadowObs.has(sr)) return;
    registerShadowRoot(doc, sr);
    const MO = getCtor("MutationObserver");
    if (!isFn(MO)) {
      shadowObs.set(sr, null);
      return;
    }
    try {
      const obs = new MO(onMut);
      obs.observe(sr, OBS_CFG);
      shadowObs.set(sr, obs);
    } catch {}
  }

  function visitShadowHost(el, seenSr, epoch) {
    if (!isEnabled() || epoch !== scanEpoch) return;
    const sr = el?.shadowRoot;
    if (!sr || seenSr.has(sr) || isOwn(el)) return;
    seenSr.add(sr);
    const isNew = !shadowObs.has(sr);
    obsShadow(sr);
    if (isNew) enqueueScanRoot(sr, seenSr, epoch);
  }

  function runScanJobs() {
    if (!isEnabled() || scanRunning) return;
    const epoch = scanEpoch;
    scanRunning = true;
    const startedAt = Date.now();
    let processed = 0;
    let yielded = false;
    const hitBudget = () =>
      processed >= SCAN_SLICE_MAX_ITEMS ||
      Date.now() - startedAt >= scanSliceBudgetMs;
    try {
      while (isEnabled() && epoch === scanEpoch && scanJobs.length) {
        const job = scanJobs[0];
        if (!job || job.epoch !== scanEpoch) {
          scanJobs.shift();
          continue;
        }
        if (job.type === "treeWalk") {
          while (true) {
            let cur = null;
            try {
              cur = job.walker.nextNode();
            } catch {
              cur = null;
            }
            if (!cur) {
              scanJobs.shift();
              break;
            }
            if (isCollectedElementCandidate(cur, job.seenEls, scanCache)) {
              processScanCandidate(cur, epoch);
            }
            if (cur?.shadowRoot) {
              visitShadowHost(cur, job.seenSr, epoch);
            }
            processed += 1;
            if (hitBudget()) {
              yielded = true;
              break;
            }
          }
          if (yielded) break;
          continue;
        }
        if (job.type === "candidates") {
          while (job.index < job.items.length) {
            processScanCandidate(job.items[job.index++], epoch);
            processed += 1;
            if (hitBudget()) {
              yielded = true;
              break;
            }
          }
          if (yielded) break;
          scanJobs.shift();
          continue;
        }
        if (job.type === "shadowList") {
          while (job.index < job.items.length) {
            const cur = job.items[job.index++];
            if (cur?.shadowRoot) visitShadowHost(cur, job.seenSr, epoch);
            processed += 1;
            if (hitBudget()) {
              yielded = true;
              break;
            }
          }
          if (yielded) break;
          scanJobs.shift();
          continue;
        }
        scanJobs.shift();
      }
    } finally {
      scanRunning = false;
    }
    if (yielded && isEnabled() && epoch === scanEpoch && scanJobs.length > 0) {
      requestScanSlice(epoch);
    } else if (isEnabled() && epoch === scanEpoch) {
      onSettled?.();
    }
  }

  function requestScanSlice(epoch = scanEpoch) {
    if (!isEnabled() || scanScheduled || scanRunning || scanJobs.length === 0) {
      return;
    }
    scanScheduled = true;
    scanIdleHandle = requestScanIdle(() => {
      scanScheduled = false;
      scanIdleHandle = null;
      if (!isEnabled() || epoch !== scanEpoch) return;
      runScanJobs();
    });
  }

  function enqueueScanRoot(
    root,
    seenSr = new Set(),
    epoch = scanEpoch,
    priority = "normal",
  ) {
    if (
      !isEnabled() ||
      epoch !== scanEpoch ||
      !root ||
      root.isConnected === false ||
      isOwn(root)
    ) {
      return;
    }
    const jobs = [];
    const rootShadow = root.shadowRoot;
    if (rootShadow && !seenSr.has(rootShadow) && !isOwn(root)) {
      seenSr.add(rootShadow);
      const isNew = !shadowObs.has(rootShadow);
      obsShadow(rootShadow);
      if (isNew) enqueueScanRoot(rootShadow, seenSr, epoch, priority);
    }
    let walker = null;
    if (isFn(doc?.createTreeWalker)) {
      try {
        const walkRoot = root === doc ? doc.body || doc.documentElement : root;
        if (walkRoot) {
          walker = doc.createTreeWalker(walkRoot, 1 /* SHOW_ELEMENT */);
        }
      } catch {
        walker = null;
      }
    }
    if (walker) {
      const seenEls = new Set();
      const startNode = root === doc ? doc.body || doc.documentElement : root;
      if (
        startNode &&
        isCollectedElementCandidate(startNode, seenEls, scanCache)
      ) {
        jobs.push({ type: "candidates", items: [startNode], index: 0, epoch });
      }
      jobs.push({ type: "treeWalk", walker, seenEls, seenSr, epoch });
    } else {
      const candidates = collectTranslatableElements(root, {
        cache: scanCache,
      });
      if (candidates.length > 0) {
        jobs.push({ type: "candidates", items: candidates, index: 0, epoch });
      }
      if (isFn(root.querySelectorAll)) {
        jobs.push({
          type: "shadowList",
          items: toArr(root.querySelectorAll("*")),
          index: 0,
          seenSr,
          epoch,
        });
      }
    }
    if (jobs.length > 0) {
      if (priority === "high") scanJobs.unshift(...jobs);
      else scanJobs.push(...jobs);
    }
    if (!scanRunning) runScanJobs();
  }

  function scanTree(root, seenSr = new Set(), priority = "normal") {
    enqueueScanRoot(root, seenSr, scanEpoch, priority);
  }

  const scanDoc = () =>
    isEnabled() && isFn(doc?.querySelectorAll) && scanTree(doc);

  function clearAllTranslations() {
    const clearIn = (root) => {
      if (!isFn(root?.querySelectorAll)) return;
      for (const el of toArr(root.querySelectorAll(`[${STATE_ATTR}]`))) {
        clearElementTranslation(el);
        unobs(el);
      }
    };
    clearIn(doc);
    for (const sr of shadowObs.keys()) clearIn(sr);
  }

  function qMut(el) {
    if (!el || isOwn(el)) return false;
    const doneHost = el.closest?.(`[${STATE_ATTR}='done']`);
    if (doneHost && !isOwn(doneHost)) {
      rechecks.add(doneHost);
      return true;
    }
    const pendingHost = el.closest?.(`[${STATE_ATTR}='pending']`);
    if (pendingHost && !isOwn(pendingHost)) {
      pendingDirty.add(pendingHost);
      return true;
    }
    mutRoots.add(el);
    return true;
  }

  function flushMutations() {
    mutTimer = null;
    mutFirstAt = 0;
    if (!isEnabled()) return;

    scanCache = createScanCache();
    const fs = fullScan;
    const now = Date.now();
    // Periodically prune detached shadow observers and replaced hosts on long-lived SPAs.
    if (fs || now - lastHostPruneAt >= HOST_PRUNE_INTERVAL_MS) {
      lastHostPruneAt = now;
      for (const [sr, obs] of toArr(shadowObs.entries())) {
        if (sr.host?.isConnected === false) {
          safeCall(() => obs?.disconnect?.());
          shadowObs.delete(sr);
        }
      }
      pruneDisconnectedHosts(doc);
    }
    const rc = toArr(rechecks);
    const rt = toArr(mutRoots);
    fullScan = false;
    rechecks.clear();
    mutRoots.clear();
    for (const h of rc) {
      if (!h || h.isConnected === false || attr(h, STATE_ATTR) !== "done") {
        continue;
      }
      const had = restoreHostDirectText(h);
      if (
        computeTextSignature(extractBlockText(h, true)) !== attr(h, SRC_ATTR)
      ) {
        clearElementTranslation(h);
        unobs(h);
        rt.push(h);
      } else if (had) {
        syncHostReplaceText(doc, h);
      }
    }
    if (fs) scanDoc();
    else {
      for (const root of dedupeRoots(rt)) scanTree(root, new Set(), "high");
    }
  }

  function onMut(records) {
    if (!isEnabled()) return;
    if (!Array.isArray(records)) fullScan = true;
    else {
      let rel = false;
      for (const r of records) {
        if (!r) continue;
        if (r.type === "characterData") {
          if (!isStashedTextMutation(r.target) && qMut(r.target?.parentElement))
            rel = true;
          continue;
        }
        const add = toArr(r.addedNodes);
        const rem = toArr(r.removedNodes);
        if (!add.length && !rem.length) continue;
        let ext = false;
        for (const n of add) {
          if (!n || isOwn(n)) continue;
          ext = true;
          if (n.nodeType === 3) {
            if (r.target && !isOwn(r.target)) qMut(r.target);
          } else if (n.nodeType !== 8) {
            qMut(n);
          }
        }
        if (!ext && rem.some((n) => n && !isOwn(n))) ext = true;
        if (ext && qMut(r.target)) rel = true;
      }
      if (!rel && !fullScan && !rechecks.size) return;
    }
    const now = Date.now();
    if (mutFirstAt === 0) mutFirstAt = now;
    const elapsed = now - mutFirstAt;
    if (mutTimer !== null) clearTimeout(mutTimer);
    if (elapsed >= MUTATION_MAX_WAIT_MS) {
      flushMutations();
      return;
    }
    const delay = Math.min(
      MUTATION_DEBOUNCE_MS,
      Math.max(0, MUTATION_MAX_WAIT_MS - elapsed),
    );
    mutTimer = setTimeout(flushMutations, delay);
  }

  function startObs() {
    const IO = getCtor("IntersectionObserver");
    const MO = getCtor("MutationObserver");
    if (!io && isFn(IO)) {
      try {
        io = new IO(
          (entries) => {
            const vh =
              doc?.defaultView?.innerHeight ??
              doc?.documentElement?.clientHeight ??
              0;
            const hi = [];
            const lo = [];
            for (const en of entries || []) {
              if (!isEnabled() || en?.isIntersecting === false) continue;
              const t = en?.target ?? en;
              if (!t) continue;
              const st = attr(t, STATE_ATTR);
              if (st !== "pending" && st !== "done") {
                const r = en?.boundingClientRect;
                ((r && vh > 0 ? r.bottom >= 0 && r.top <= vh : isInView(t, doc))
                  ? hi
                  : lo
                ).push(t);
              }
              unobs(t);
            }
            for (const t of hi) tryEnq(t, "high");
            for (const t of lo) tryEnq(t, "normal");
          },
          { rootMargin: intersectionRootMargin },
        );
      } catch {
        io = null;
      }
    }
    if (!mo && isFn(MO)) {
      try {
        mo = new MO(onMut);
        const target = doc?.body || doc?.documentElement;
        if (target) mo.observe(target, OBS_CFG);
      } catch {
        mo = null;
      }
    }
  }

  function stopObs() {
    if (mutTimer !== null) clearTimeout(mutTimer);
    mutTimer = null;
    mutFirstAt = 0;
    mutRoots.clear();
    rechecks.clear();
    pendingDirty = new WeakSet();
    fullScan = false;
    cancelPendingScans();
    safeCall(() => io?.disconnect?.());
    safeCall(() => mo?.disconnect?.());
    io = mo = null;
    for (const o of shadowObs.values()) safeCall(() => o?.disconnect?.());
    shadowObs.clear();
    obsEls = new WeakSet();
  }

  return {
    startObs,
    stopObs,
    scanDoc,
    clearAllTranslations,
    cancelPendingScans,
    tryEnq,
    unobs,
    isPendingDirty: (el) => pendingDirty.has(el),
    clearPendingDirty: (el) => pendingDirty.delete(el),
    resetPendingDirty: () => {
      pendingDirty = new WeakSet();
    },
    isBusy: () => scanRunning || scanScheduled || scanJobs.length > 0,
  };
}
