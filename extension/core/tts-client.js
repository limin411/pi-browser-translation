import { createDeferred, LRUCache } from "./concurrency.js";
import {
  combineAbortSignals,
  readResponseBytesWithLimit,
  readResponseTextWithLimit,
} from "./http-utils.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import {
  DEFAULT_TTS_MEMORY_CAPACITY,
  DEFAULT_TTS_TIMEOUT_MS,
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_CHARS,
  normalizeTtsSpeed,
  redactErrorText,
  validateTtsConfig,
} from "./protocol.js";

const DEFAULT_RESPONSE_FORMAT = "mp3";
const MAX_TTS_ERROR_BYTES = 16 * 1024;
const INVALID_CONTENT_TYPE_RE = /(?:application\/json|text\/)/i;

export function resolveTtsSpeechUrl(rawBaseUrl) {
  const clean = String(rawBaseUrl ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!clean) return "";
  try {
    const parsed = new URL(clean);
    const pathname = parsed.pathname.replace(/\/+$/, "");
    if (/\/audio\/speech$/i.test(pathname)) {
      parsed.pathname = pathname;
      return parsed.toString();
    }
    parsed.pathname = pathname
      ? `${pathname}/audio/speech`
      : "/v1/audio/speech";
    return parsed.toString();
  } catch {
    if (/\/audio\/speech$/i.test(clean)) return clean;
    return `${clean}/audio/speech`;
  }
}

export function buildTtsCacheKey(
  ttsConfig,
  text,
  responseFormat = DEFAULT_RESPONSE_FORMAT,
) {
  const speed = normalizeTtsSpeed(ttsConfig?.ttsSpeed);
  return `tts::${resolveTtsSpeechUrl(ttsConfig.ttsBaseUrl)}::${ttsConfig.ttsModel}::${ttsConfig.ttsVoice}::${speed}::${responseFormat}::${text}`;
}

export function encodeBytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < view.length; i += chunkSize) {
    binary += String.fromCharCode(...view.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function parseCachedAudio(raw) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.audioBase64 === "string" &&
      parsed.audioBase64.length > 0
    ) {
      return {
        audioBase64: parsed.audioBase64,
        mimeType:
          typeof parsed.mimeType === "string" && parsed.mimeType
            ? parsed.mimeType
            : "audio/mpeg",
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function createTtsService(options = {}) {
  const cache =
    options.cache ??
    new LRUCache(options.memoryCapacity ?? DEFAULT_TTS_MEMORY_CAPACITY);
  const persistentCache = options.persistentCache ?? null;
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const defaultTimeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs >= 100
      ? options.timeoutMs
      : DEFAULT_TTS_TIMEOUT_MS;
  const inFlight = new Map();

  async function requestSpeech({
    ttsConfig,
    text,
    timeoutMs,
    locale,
    signal: externalSignal,
  }) {
    if (typeof fetchImpl !== "function") {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "ttsFailed", {
          detail: "fetch is unavailable",
        }),
      };
    }

    const endpoint = resolveTtsSpeechUrl(ttsConfig.ttsBaseUrl);
    const { signal, timeoutSignal, cleanup } = combineAbortSignals(
      timeoutMs,
      externalSignal,
    );

    const headers = {
      "Content-Type": "application/json",
      Accept: "audio/mpeg, audio/*",
    };
    if (ttsConfig.ttsApiKey) {
      headers.Authorization = `Bearer ${ttsConfig.ttsApiKey}`;
    }

    const secrets = ttsConfig.ttsApiKey ? [ttsConfig.ttsApiKey] : [];
    const redact = (raw) => redactErrorText(raw, secrets, [text]);

    const speed = normalizeTtsSpeed(ttsConfig?.ttsSpeed);
    const requestBody = {
      model: ttsConfig.ttsModel,
      input: text,
      voice: ttsConfig.ttsVoice,
      response_format: DEFAULT_RESPONSE_FORMAT,
      ...(speed !== 1 ? { speed } : {}),
    };

    try {
      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(requestBody),
          signal,
        });
      } catch (err) {
        if (timeoutSignal.aborted) {
          return {
            ok: false,
            code: "TIMEOUT",
            error: formatErrorMessage(locale, "ttsTimeout"),
          };
        }
        if (externalSignal?.aborted) {
          return {
            ok: false,
            code: "ABORTED",
            error: formatErrorMessage(locale, "aborted"),
          };
        }
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "ttsFailed", {
            detail: redact(err instanceof Error ? err.message : String(err)),
          }),
        };
      }

      if (!response.ok) {
        let bodyText = "";
        try {
          bodyText = await readResponseTextWithLimit(
            response,
            MAX_TTS_ERROR_BYTES,
          );
        } catch {
          bodyText = "";
        }
        const detail = redact(bodyText || `HTTP ${response.status}`);
        if (response.status === 401 || response.status === 403) {
          return {
            ok: false,
            code: "AUTH_ERROR",
            error: formatErrorMessage(locale, "ttsAuthError", { detail }),
          };
        }
        if (response.status === 429) {
          return {
            ok: false,
            code: "RATE_LIMITED",
            error: formatErrorMessage(locale, "ttsRateLimited", { detail }),
          };
        }
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "ttsFailed", { detail }),
        };
      }

      const contentType = String(
        response.headers?.get?.("content-type") ?? "",
      ).trim();
      if (contentType && INVALID_CONTENT_TYPE_RE.test(contentType)) {
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "ttsInvalidAudio"),
        };
      }

      let bytes;
      try {
        bytes = await readResponseBytesWithLimit(response, MAX_TTS_AUDIO_BYTES);
      } catch (err) {
        if (timeoutSignal.aborted) {
          return {
            ok: false,
            code: "TIMEOUT",
            error: formatErrorMessage(locale, "ttsTimeout"),
          };
        }
        if (externalSignal?.aborted) {
          return {
            ok: false,
            code: "ABORTED",
            error: formatErrorMessage(locale, "aborted"),
          };
        }
        if (err?.code === "RESPONSE_TOO_LARGE") {
          return {
            ok: false,
            code: "UPSTREAM_ERROR",
            error: formatErrorMessage(locale, "ttsInvalidAudio"),
          };
        }
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "ttsFailed", {
            detail: redact(err instanceof Error ? err.message : String(err)),
          }),
        };
      }

      if (!bytes.length || bytes.length > MAX_TTS_AUDIO_BYTES) {
        return {
          ok: false,
          code: "UPSTREAM_ERROR",
          error: formatErrorMessage(locale, "ttsInvalidAudio"),
        };
      }

      return {
        ok: true,
        audioBase64: encodeBytesToBase64(bytes),
        mimeType: contentType ? contentType.split(";")[0].trim() : "audio/mpeg",
      };
    } finally {
      cleanup();
    }
  }

  async function synthesize({
    ttsConfig,
    text,
    locale = DEFAULT_UI_LOCALE,
    bypassCache = false,
    requireEnabled = true,
    timeoutMs = defaultTimeoutMs,
    signal,
  }) {
    const startedAt = Date.now();
    const validation = validateTtsConfig(ttsConfig, {
      locale,
      requireEnabled,
    });
    if (!validation.ok) return validation;
    const cfg = validation.ttsConfig;

    const cleanText =
      typeof text === "string"
        ? text.trim()
        : requireEnabled
          ? ""
          : formatErrorMessage(locale, "ttsTestPhrase");
    if (!cleanText) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "ttsEmptyText"),
      };
    }
    if (cleanText.length > MAX_TTS_TEXT_CHARS) {
      return {
        ok: false,
        code: "BAD_REQUEST",
        error: formatErrorMessage(locale, "ttsTextTooLong", {
          max: MAX_TTS_TEXT_CHARS,
        }),
      };
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    const key = buildTtsCacheKey(cfg, cleanText);
    if (!bypassCache) {
      const memHit = parseCachedAudio(cache.get(key));
      if (memHit) {
        return {
          ok: true,
          audioBase64: memHit.audioBase64,
          mimeType: memHit.mimeType,
          cacheHit: true,
          latencyMs: Date.now() - startedAt,
        };
      }
      if (persistentCache) {
        try {
          const persisted = await persistentCache.getMany([key]);
          const rawPersisted = persisted?.get?.(key);
          const persistedHit = parseCachedAudio(rawPersisted);
          if (persistedHit) {
            cache.set(key, rawPersisted);
            return {
              ok: true,
              audioBase64: persistedHit.audioBase64,
              mimeType: persistedHit.mimeType,
              cacheHit: true,
              latencyMs: Date.now() - startedAt,
            };
          }
        } catch {
          // Ignore persistent audio cache lookup failures.
        }
      }
    }

    if (signal?.aborted) {
      return {
        ok: false,
        code: "ABORTED",
        error: formatErrorMessage(locale, "aborted"),
      };
    }

    if (bypassCache) {
      const result = await requestSpeech({
        ttsConfig: cfg,
        text: cleanText,
        timeoutMs,
        locale,
        signal,
      });
      if (!result.ok) return result;
      return {
        ok: true,
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        cacheHit: false,
        latencyMs: Date.now() - startedAt,
      };
    }

    let entry = inFlight.get(key);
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
      inFlight.set(key, entry);

      const currentEntry = entry;
      void (async () => {
        let result;
        try {
          result = await requestSpeech({
            ttsConfig: cfg,
            text: cleanText,
            timeoutMs,
            locale,
            signal: controller.signal,
          });
          if (result.ok) {
            const serialized = JSON.stringify({
              audioBase64: result.audioBase64,
              mimeType: result.mimeType,
            });
            cache.set(key, serialized);
            if (persistentCache) {
              void Promise.resolve(
                persistentCache.setMany([{ key, value: serialized }]),
              ).catch(() => {});
            }
          }
        } finally {
          currentEntry.settled = true;
          if (inFlight.get(key) === currentEntry) {
            inFlight.delete(key);
          }
          currentEntry.deferred.resolve(result);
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
        if (inFlight.get(key) === entry) {
          inFlight.delete(key);
        }
        entry.controller.abort();
      }
    };

    const shared = await new Promise((resolve) => {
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

    if (!shared?.ok) {
      return {
        ok: false,
        code: shared?.code || "UPSTREAM_ERROR",
        error:
          shared?.error ||
          formatErrorMessage(locale, "ttsFailed", { detail: "" }),
      };
    }
    return {
      ok: true,
      audioBase64: shared.audioBase64,
      mimeType: shared.mimeType,
      cacheHit: !isOwner,
      latencyMs: Date.now() - startedAt,
    };
  }

  async function clearCache() {
    cache.clear();
    if (persistentCache && typeof persistentCache.clear === "function") {
      try {
        await persistentCache.clear();
      } catch {
        // Ignore persistent audio cache clear failures.
      }
    }
    return { ok: true };
  }

  return {
    cache,
    persistentCache,
    synthesize,
    clearCache,
  };
}
