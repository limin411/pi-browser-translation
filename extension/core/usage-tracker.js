import {
  TOKEN_USAGE_RETENTION_DAYS,
  TOKEN_USAGE_STORAGE_KEY,
} from "./protocol.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toNonNegInt(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export function formatLocalDateKey(input) {
  const date = input instanceof Date ? input : new Date(input);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getRollingDateKeys(
  nowMs = Date.now(),
  days = TOKEN_USAGE_RETENTION_DAYS,
) {
  const count =
    Number.isInteger(days) && days > 0 ? days : TOKEN_USAGE_RETENTION_DAYS;
  const anchor = new Date(nowMs);
  anchor.setHours(12, 0, 0, 0);
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    keys.push(formatLocalDateKey(new Date(anchor.getTime() - i * DAY_MS)));
  }
  return keys;
}

function emptyDayBucket() {
  return {
    input: 0,
    output: 0,
    cacheRead: 0,
    totalTokens: 0,
    requests: 0,
    missingUsageRequests: 0,
  };
}

function normalizeDayBucket(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyDayBucket();
  }
  const input = toNonNegInt(raw.input);
  const output = toNonNegInt(raw.output);
  const cacheRead = toNonNegInt(raw.cacheRead);
  const totalTokens = toNonNegInt(raw.totalTokens);
  const requests = toNonNegInt(raw.requests);
  const missingUsageRequests = toNonNegInt(raw.missingUsageRequests);
  return {
    input,
    output,
    cacheRead,
    totalTokens,
    requests,
    missingUsageRequests,
  };
}

export function normalizeUsageStore(
  raw,
  nowMs = Date.now(),
  days = TOKEN_USAGE_RETENTION_DAYS,
) {
  const allowed = new Set(getRollingDateKeys(nowMs, days));
  const rawDays =
    raw && typeof raw === "object" && raw.days && typeof raw.days === "object"
      ? raw.days
      : {};
  const pruned = {};
  for (const [dateKey, bucket] of Object.entries(rawDays)) {
    if (!DATE_KEY_RE.test(dateKey) || !allowed.has(dateKey)) continue;
    pruned[dateKey] = normalizeDayBucket(bucket);
  }
  return { version: 1, days: pruned };
}

function buildStatsPayload(store, nowMs, daysCount) {
  const keys = getRollingDateKeys(nowMs, daysCount);
  const totals = emptyDayBucket();
  const days = [];
  for (const date of keys) {
    const bucket = normalizeDayBucket(store.days[date]);
    totals.input += bucket.input;
    totals.output += bucket.output;
    totals.cacheRead += bucket.cacheRead;
    totals.totalTokens += bucket.totalTokens;
    totals.requests += bucket.requests;
    totals.missingUsageRequests += bucket.missingUsageRequests;
    days.push({
      date,
      input: bucket.input,
      output: bucket.output,
      cacheRead: bucket.cacheRead,
      totalTokens: bucket.totalTokens,
      requests: bucket.requests,
    });
  }
  return {
    ok: true,
    daysCount: keys.length,
    totals,
    days,
  };
}

export function createUsageTracker(options = {}) {
  const storage = options.storage;
  const now = typeof options.now === "function" ? options.now : Date.now;
  const daysCount =
    Number.isInteger(options.days) && options.days > 0
      ? options.days
      : TOKEN_USAGE_RETENTION_DAYS;

  let writeQueue = Promise.resolve();

  async function readStore(nowMs) {
    if (!storage || typeof storage.get !== "function") {
      return { version: 1, days: {} };
    }
    try {
      const res = await storage.get({ [TOKEN_USAGE_STORAGE_KEY]: null });
      return normalizeUsageStore(
        res?.[TOKEN_USAGE_STORAGE_KEY],
        nowMs,
        daysCount,
      );
    } catch {
      return { version: 1, days: {} };
    }
  }

  async function persistStore(store) {
    if (!storage || typeof storage.set !== "function") return;
    try {
      await storage.set({ [TOKEN_USAGE_STORAGE_KEY]: store });
    } catch {
      // Ignore storage write errors so translation itself never fails.
    }
  }

  function recordTranslationUsage(rawUsage) {
    const task = writeQueue.then(async () => {
      const nowMs = now();
      const store = await readStore(nowMs);
      const todayKey = formatLocalDateKey(nowMs);
      const bucket = normalizeDayBucket(store.days[todayKey]);
      bucket.requests += 1;

      if (rawUsage && typeof rawUsage === "object") {
        const input = toNonNegInt(rawUsage.input);
        const output = toNonNegInt(rawUsage.output);
        const cacheRead = toNonNegInt(rawUsage.cacheRead);
        const total =
          toNonNegInt(rawUsage.totalTokens) ||
          input + output + cacheRead + toNonNegInt(rawUsage.cacheWrite);
        if (total === 0 && input === 0 && output === 0 && cacheRead === 0) {
          bucket.missingUsageRequests += 1;
        } else {
          bucket.input += input;
          bucket.output += output;
          bucket.cacheRead += cacheRead;
          bucket.totalTokens += total;
        }
      } else {
        bucket.missingUsageRequests += 1;
      }

      store.days[todayKey] = bucket;
      await persistStore(store);
      return buildStatsPayload(store, nowMs, daysCount);
    });
    writeQueue = task.catch(() => {});
    return task;
  }

  async function getStats() {
    await writeQueue;
    const nowMs = now();
    const store = await readStore(nowMs);
    return buildStatsPayload(store, nowMs, daysCount);
  }

  function clear() {
    const task = writeQueue.then(async () => {
      const nowMs = now();
      const empty = { version: 1, days: {} };
      await persistStore(empty);
      return buildStatsPayload(empty, nowMs, daysCount);
    });
    writeQueue = task.catch(() => {});
    return task;
  }

  return {
    recordTranslationUsage,
    getStats,
    clear,
  };
}
