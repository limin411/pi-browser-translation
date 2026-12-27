import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import {
  DEFAULT_TTS_MEMORY_CAPACITY,
  DEFAULT_TTS_TIMEOUT_MS,
  MAX_TTS_AUDIO_BYTES,
  MAX_TTS_TEXT_CHARS,
  redactErrorText,
  validateTtsConfig,
} from "./protocol.js";
import { LRUCache } from "./translator-service.js";

const DEFAULT_TEST_PHRASE = "Hello! Voice playback is ready.";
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

export function buildTtsCacheKey(ttsConfig, text) {
  return `tts::${resolveTtsSpeechUrl(ttsConfig.ttsBaseUrl)}::${ttsConfig.ttsModel}::${ttsConfig.ttsVoice}::${text}`;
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

function createDeferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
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
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal =
      externalSignal && typeof AbortSignal.any === "function"
        ? AbortSignal.any([timeoutSignal, externalSignal])
        : timeoutSignal;

    const headers = {
      "Content-Type": "application/json",
      Accept: "audio/mpeg, audio/*",
    };
    if (ttsConfig.ttsApiKey) {
      headers.Authorization = `Bearer ${ttsConfig.ttsApiKey}`;
    }

    const secrets = ttsConfig.ttsApiKey ? [ttsConfig.ttsApiKey] : [];
    const redact = (raw) => redactErrorText(raw, secrets, [text]);

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: ttsConfig.ttsModel,
          input: text,
          voice: ttsConfig.ttsVoice,
          response_format: "mp3",
        }),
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
        bodyText = await response.text();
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
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (err) {
      if (timeoutSignal.aborted) {
        return {
          ok: false,
          code: "TIMEOUT",
          error: formatErrorMessage(locale, "ttsTimeout"),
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
      typeof text === "string" ? text.trim() : DEFAULT_TEST_PHRASE;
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

      const existing = inFlight.get(key);
      if (existing) {
        const shared = await existing.promise;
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
          cacheHit: true,
          latencyMs: Date.now() - startedAt,
        };
      }
    }

    const deferred = bypassCache ? null : createDeferred();
    if (deferred) inFlight.set(key, deferred);

    let result;
    try {
      result = await requestSpeech({
        ttsConfig: cfg,
        text: cleanText,
        timeoutMs,
        locale,
        signal,
      });
      if (result.ok && !bypassCache) {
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
      if (deferred) {
        inFlight.delete(key);
        deferred.resolve(result);
      }
    }

    if (!result.ok) return result;
    return {
      ok: true,
      audioBase64: result.audioBase64,
      mimeType: result.mimeType,
      cacheHit: false,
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
