import {
  cancelResponseBody,
  combineAbortSignals,
  readResponseJsonWithLimit,
  readResponseTextWithLimit,
} from "./http-utils.js";
import { DEFAULT_UI_LOCALE, formatErrorMessage } from "./i18n-errors.js";
import {
  MAX_FETCHED_MODELS_PER_SCOPE,
  normalizeFetchedModelEntry,
  redactErrorText,
  validateModelListRequest,
} from "./protocol.js";
import {
  getCatalogModel,
  getProviderCatalogEntry,
} from "./provider-catalog.js";

const MAX_MODELS_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_MODELS_ERROR_BYTES = 16 * 1024;

export const DEFAULT_LIST_MODELS_TIMEOUT_MS = 15_000;

const NON_CHAT_MODEL_TYPES = Object.freeze(
  new Set([
    "embedding",
    "embeddings",
    "image",
    "audio",
    "tts",
    "whisper",
    "rerank",
    "moderation",
    "video",
    "speech",
    "transcription",
  ]),
);

const AUTH_STATUS_CODES = new Set([401, 403]);
const UNSUPPORTED_STATUS_CODES = new Set([404, 405, 501]);
const VERSIONED_PATH_SUFFIX = /\/v\d+(?:[a-z0-9-]*)?$/i;
const TEMPLATE_URL_PATTERN = /\{[^}]+\}/;

function stripTrailingSlashes(url) {
  return String(url ?? "")
    .trim()
    .replace(/\/+$/, "");
}

function normalizeAzureModelsBaseUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const isAzureHost =
      parsed.hostname.endsWith(".openai.azure.com") ||
      parsed.hostname.endsWith(".cognitiveservices.azure.com") ||
      parsed.hostname.endsWith(".ai.azure.com");
    const path = parsed.pathname.replace(/\/+$/, "");
    if (
      isAzureHost &&
      (path === "" ||
        path === "/" ||
        path === "/openai" ||
        path === "/openai/v1/responses")
    ) {
      parsed.pathname = "/openai/v1";
      parsed.search = "";
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return rawUrl;
  }
}

function resolveProtocol(_providerId, catalogEntry) {
  const api = catalogEntry?.defaultApi || "openai-completions";
  if (api === "anthropic-messages") return "anthropic";
  if (api === "google-generative-ai" || api === "google-vertex")
    return "google";
  return "openai";
}

export function buildModelsRequestSpec({
  provider,
  baseUrl,
  apiKey,
  catalogEntry = getProviderCatalogEntry(provider),
}) {
  const protocol = resolveProtocol(provider, catalogEntry);
  const customBase = stripTrailingSlashes(baseUrl);
  let effectiveBase =
    customBase || stripTrailingSlashes(catalogEntry?.defaultBaseUrl);
  if (!effectiveBase || TEMPLATE_URL_PATTERN.test(effectiveBase)) {
    return null;
  }
  if (provider === "azure") {
    effectiveBase = normalizeAzureModelsBaseUrl(effectiveBase);
  }

  if (protocol === "anthropic") {
    const url = /\/v1$/i.test(effectiveBase)
      ? `${effectiveBase}/models?limit=100`
      : `${effectiveBase}/v1/models?limit=100`;
    const headers = {
      accept: "application/json",
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    };
    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }
    return {
      protocol,
      url,
      fallbackUrl: null,
      headers,
      effectiveBaseUrl: effectiveBase,
    };
  }

  if (protocol === "google") {
    const url = /\/v\d+(?:beta|alpha)?$/i.test(effectiveBase)
      ? `${effectiveBase}/models?pageSize=200`
      : `${effectiveBase}/v1beta/models?pageSize=200`;
    const headers = {
      accept: "application/json",
    };
    if (apiKey) {
      headers["x-goog-api-key"] = apiKey;
    }
    return {
      protocol,
      url,
      fallbackUrl: null,
      headers,
      effectiveBaseUrl: effectiveBase,
    };
  }

  // OpenAI-compatible protocols (openai-completions / openai-responses / azure / mistral)
  let url;
  let fallbackUrl = null;
  if (!customBase && provider === "mistral") {
    url = `${effectiveBase}/v1/models`;
  } else {
    url = `${effectiveBase}/models`;
    if (!VERSIONED_PATH_SUFFIX.test(effectiveBase)) {
      fallbackUrl = `${effectiveBase}/v1/models`;
    }
  }

  const headers = {
    accept: "application/json",
  };
  if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`;
    if (provider === "azure") {
      headers["api-key"] = apiKey;
    }
  }

  return {
    protocol,
    url,
    fallbackUrl,
    headers,
    effectiveBaseUrl: effectiveBase,
  };
}

function toPositiveInt(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

export function parseModelsPayload(protocol, payload) {
  const candidates = [];

  if (protocol === "google") {
    const list = Array.isArray(payload?.models) ? payload.models : [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      if (
        Array.isArray(item.supportedGenerationMethods) &&
        !item.supportedGenerationMethods.includes("generateContent")
      ) {
        continue;
      }
      const rawName = typeof item.name === "string" ? item.name.trim() : "";
      const id = rawName.replace(/^models\//, "");
      const name =
        typeof item.displayName === "string" && item.displayName.trim()
          ? item.displayName.trim()
          : id;
      candidates.push({
        id,
        name,
        contextWindow: toPositiveInt(item.inputTokenLimit),
        maxTokens: toPositiveInt(item.outputTokenLimit),
      });
    }
  } else if (protocol === "anthropic") {
    const list = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload)
        ? payload
        : [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const name =
        typeof item.display_name === "string" && item.display_name.trim()
          ? item.display_name.trim()
          : typeof item.name === "string" && item.name.trim()
            ? item.name.trim()
            : id;
      candidates.push({
        id,
        name,
        contextWindow: toPositiveInt(
          item.context_window ?? item.context_length ?? item.max_input_tokens,
        ),
        maxTokens: toPositiveInt(item.max_tokens ?? item.max_output_tokens),
      });
    }
  } else {
    const list = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.models)
          ? payload.models
          : [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const rawType =
        typeof item.type === "string" ? item.type.trim().toLowerCase() : "";
      if (rawType && NON_CHAT_MODEL_TYPES.has(rawType)) {
        continue;
      }
      const id =
        typeof item.id === "string"
          ? item.id.trim()
          : typeof item.model === "string"
            ? item.model.trim()
            : typeof item.name === "string"
              ? item.name.trim()
              : "";
      const name =
        typeof item.display_name === "string" && item.display_name.trim()
          ? item.display_name.trim()
          : typeof item.name === "string" && item.name.trim()
            ? item.name.trim()
            : id;
      candidates.push({
        id,
        name,
        contextWindow: toPositiveInt(
          item.context_length ??
            item.context_window ??
            item.input_token_limit ??
            item.top_provider?.context_length,
        ),
        maxTokens: toPositiveInt(
          item.max_completion_tokens ??
            item.max_output_tokens ??
            item.top_provider?.max_completion_tokens,
        ),
      });
    }
  }

  const seen = new Set();
  const normalized = [];
  for (const candidate of candidates) {
    const entry = normalizeFetchedModelEntry(candidate);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    normalized.push(entry);
  }

  // Sort BEFORE truncating so results are deterministic across API response ordering.
  normalized.sort((a, b) => a.id.localeCompare(b.id));
  return normalized.slice(0, MAX_FETCHED_MODELS_PER_SCOPE);
}

async function readErrorBodySnippet(response, secrets) {
  try {
    const text = await readResponseTextWithLimit(
      response,
      MAX_MODELS_ERROR_BYTES,
    );
    if (!text) return "";
    try {
      const json = JSON.parse(text);
      const msg =
        json?.error?.message ||
        json?.message ||
        json?.detail ||
        (typeof json?.error === "string" ? json.error : "");
      if (msg) {
        return redactErrorText(String(msg), secrets);
      }
    } catch {
      // Fall back to plain text body.
    }
    return redactErrorText(text, secrets);
  } catch {
    return "";
  }
}

export async function fetchProviderModels({
  aiConfig,
  locale = DEFAULT_UI_LOCALE,
  timeoutMs = DEFAULT_LIST_MODELS_TIMEOUT_MS,
  signal: externalSignal,
  fetchImpl = globalThis.fetch,
}) {
  const providerId =
    typeof aiConfig?.provider === "string" ? aiConfig.provider.trim() : "";
  const catalogEntry = getProviderCatalogEntry(providerId);
  const validation = validateModelListRequest(aiConfig, {
    locale,
    allowsPublicModelList: Boolean(catalogEntry?.allowsPublicModelList),
    requiresBaseUrl: catalogEntry
      ? Boolean(catalogEntry.requiresBaseUrl)
      : undefined,
  });
  if (!validation.ok) {
    return validation;
  }

  const { provider, apiKey, baseUrl } = validation.request;
  const spec = buildModelsRequestSpec({
    provider,
    baseUrl,
    apiKey,
    catalogEntry,
  });
  if (!spec) {
    return {
      ok: false,
      code: "MODEL_LIST_UNSUPPORTED",
      error: formatErrorMessage(locale, "modelListUnsupported", { provider }),
    };
  }

  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: formatErrorMessage(locale, "modelListFailed", {
        provider,
        detail: "fetch is unavailable",
      }),
    };
  }

  const secrets = apiKey ? [apiKey] : [];
  const { signal, timeoutSignal, cleanup } = combineAbortSignals(
    timeoutMs,
    externalSignal,
  );

  const attemptFetch = async (url) => {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: spec.headers,
      signal,
    });
    return { url, response };
  };

  try {
    let attempt;
    try {
      attempt = await attemptFetch(spec.url);
      if (attempt.response.status === 404 && spec.fallbackUrl) {
        await cancelResponseBody(attempt.response);
        attempt = await attemptFetch(spec.fallbackUrl);
      }
    } catch (err) {
      if (timeoutSignal.aborted) {
        return {
          ok: false,
          code: "TIMEOUT",
          error: formatErrorMessage(locale, "modelListTimeout"),
        };
      }
      if (externalSignal?.aborted) {
        return {
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        };
      }
      const detail = redactErrorText(
        err instanceof Error ? err.message : String(err),
        secrets,
      );
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "modelListFailed", {
          provider,
          detail,
        }),
      };
    }

    const { response, url: resolvedEndpoint } = attempt;
    if (!response.ok) {
      const detail = await readErrorBodySnippet(response, secrets);
      const statusText = detail
        ? `HTTP ${response.status}: ${detail}`
        : `HTTP ${response.status}`;

      if (AUTH_STATUS_CODES.has(response.status)) {
        return {
          ok: false,
          code: "AUTH_ERROR",
          error: formatErrorMessage(locale, "modelListAuthError", {
            provider,
            detail: statusText,
          }),
        };
      }
      if (response.status === 429) {
        return {
          ok: false,
          code: "RATE_LIMITED",
          error: formatErrorMessage(locale, "modelListRateLimited", {
            provider,
            detail: statusText,
          }),
        };
      }
      if (UNSUPPORTED_STATUS_CODES.has(response.status)) {
        return {
          ok: false,
          code: "MODEL_LIST_UNSUPPORTED",
          error: formatErrorMessage(locale, "modelListUnsupported", {
            provider,
          }),
        };
      }
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "modelListFailed", {
          provider,
          detail: statusText,
        }),
      };
    }

    let payload;
    try {
      payload = await readResponseJsonWithLimit(
        response,
        MAX_MODELS_RESPONSE_BYTES,
      );
    } catch (err) {
      if (timeoutSignal.aborted) {
        return {
          ok: false,
          code: "TIMEOUT",
          error: formatErrorMessage(locale, "modelListTimeout"),
        };
      }
      if (externalSignal?.aborted) {
        return {
          ok: false,
          code: "ABORTED",
          error: formatErrorMessage(locale, "aborted"),
        };
      }
      const detail = redactErrorText(
        err instanceof Error ? err.message : String(err),
        secrets,
      );
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: formatErrorMessage(locale, "modelListFailed", {
          provider,
          detail: detail || "Invalid JSON payload",
        }),
      };
    }

    const parsed = parseModelsPayload(spec.protocol, payload);
    if (parsed.length === 0) {
      return {
        ok: false,
        code: "MODEL_LIST_EMPTY",
        error: formatErrorMessage(locale, "modelListEmpty", { provider }),
      };
    }

    let newCount = 0;
    const models = parsed.map((entry) => {
      const builtin = getCatalogModel(provider, entry.id);
      if (!builtin) newCount += 1;
      return {
        id: entry.id,
        name: entry.name || builtin?.name || entry.id,
        contextWindow: entry.contextWindow || builtin?.contextWindow || 0,
        maxTokens: entry.maxTokens || 0,
        isNew: !builtin,
      };
    });

    return {
      ok: true,
      provider,
      baseUrl,
      endpoint: resolvedEndpoint,
      fetchedAt: Date.now(),
      models,
      totalCount: models.length,
      newCount,
    };
  } finally {
    cleanup();
  }
}
