import { anthropicMessagesApi } from "@earendil-works/pi-ai/api/anthropic-messages.lazy";
import { googleGenerativeAIApi } from "@earendil-works/pi-ai/api/google-generative-ai.lazy";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import {
  clampThinkingLevel,
  createModels,
  createProvider,
} from "@earendil-works/pi-ai/models";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { cerebrasProvider } from "@earendil-works/pi-ai/providers/cerebras";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";
import { fireworksProvider } from "@earendil-works/pi-ai/providers/fireworks";
import { googleProvider } from "@earendil-works/pi-ai/providers/google";
import { groqProvider } from "@earendil-works/pi-ai/providers/groq";
import { minimaxProvider } from "@earendil-works/pi-ai/providers/minimax";
import { minimaxCnProvider } from "@earendil-works/pi-ai/providers/minimax-cn";
import { mistralProvider } from "@earendil-works/pi-ai/providers/mistral";
import { moonshotaiProvider } from "@earendil-works/pi-ai/providers/moonshotai";
import { moonshotaiCnProvider } from "@earendil-works/pi-ai/providers/moonshotai-cn";
import { nvidiaProvider } from "@earendil-works/pi-ai/providers/nvidia";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { qwenTokenPlanCnProvider } from "@earendil-works/pi-ai/providers/qwen-token-plan-cn";
import { togetherProvider } from "@earendil-works/pi-ai/providers/together";
import { xaiProvider } from "@earendil-works/pi-ai/providers/xai";
import { xiaomiProvider } from "@earendil-works/pi-ai/providers/xiaomi";
import { zaiProvider } from "@earendil-works/pi-ai/providers/zai";
import { zaiCodingCnProvider } from "@earendil-works/pi-ai/providers/zai-coding-cn";
import {
  buildSystemPrompt,
  CUSTOM_PROVIDERS,
  DEFAULT_TIMEOUT_MS,
  formatSegmentsUserMessage,
  parseTranslationArray,
  redactErrorText,
} from "./protocol.js";
import { getProviderCatalogEntry } from "./provider-catalog.js";

const AUTH_ERROR_PATTERN =
  /no api key|invalid api key|incorrect api key|unauthorized|authentication|invalid x-api-key|permission denied|\b401\b|\b403\b/i;
const MODEL_UNAVAILABLE_PATTERN =
  /model[\s\S]*not found|unknown model|unsupported model|model[\s\S]*unavailable|does not exist|not_found_error|\b404\b/i;
const RATE_LIMIT_PATTERN =
  /rate.?limit|too many requests|quota exceeded|insufficient.?quota|\b429\b/i;
const TIMEOUT_PATTERN = /timeout|timed out|aborted|abort/i;

function makeCustomProvider(id, name, api) {
  return createProvider({
    id,
    name,
    auth: {
      apiKey: {
        name: `${name} API key`,
        resolve: async ({ credential, signal }) => {
          signal?.throwIfAborted?.();
          return {
            auth: { apiKey: credential?.key || "not-needed" },
            source: "config",
          };
        },
      },
    },
    models: [],
    api,
  });
}

export function createBrowserModels(extraProviders = []) {
  const models = createModels();
  const builtins = [
    minimaxCnProvider(),
    deepseekProvider(),
    moonshotaiCnProvider(),
    zaiCodingCnProvider(),
    qwenTokenPlanCnProvider(),
    xiaomiProvider(),
    openaiProvider(),
    anthropicProvider(),
    googleProvider(),
    openrouterProvider(),
    minimaxProvider(),
    xaiProvider(),
    groqProvider(),
    mistralProvider(),
    moonshotaiProvider(),
    zaiProvider(),
    togetherProvider(),
    fireworksProvider(),
    cerebrasProvider(),
    nvidiaProvider(),
    makeCustomProvider(
      CUSTOM_PROVIDERS.OPENAI,
      "Custom OpenAI-Compatible",
      openAICompletionsApi(),
    ),
    makeCustomProvider(
      CUSTOM_PROVIDERS.ANTHROPIC,
      "Custom Anthropic-Compatible",
      anthropicMessagesApi(),
    ),
    makeCustomProvider(
      CUSTOM_PROVIDERS.GOOGLE,
      "Custom Google-Compatible",
      googleGenerativeAIApi(),
    ),
  ];

  for (const provider of builtins) {
    models.setProvider(provider);
  }
  for (const extra of extraProviders) {
    if (extra) models.setProvider(extra);
  }
  return models;
}

export function resolveModelForConfig(models, aiConfig) {
  const providerId = aiConfig.provider;
  const modelId = aiConfig.model;
  const provider = models.getProvider(providerId);
  if (!provider) {
    return null;
  }

  const catalogEntry = getProviderCatalogEntry(providerId);
  const builtIn = models.getModel(providerId, modelId);
  if (builtIn) {
    if (aiConfig.baseUrl) {
      return {
        ...builtIn,
        baseUrl: aiConfig.baseUrl,
      };
    }
    return builtIn;
  }

  const fallbackApi =
    catalogEntry?.defaultApi ||
    provider.getModels?.()?.[0]?.api ||
    "openai-completions";
  const fallbackBaseUrl =
    aiConfig.baseUrl ||
    catalogEntry?.defaultBaseUrl ||
    provider.baseUrl ||
    "";

  if (!fallbackBaseUrl && !providerId.startsWith("faux")) {
    return null;
  }

  return {
    id: modelId,
    name: modelId,
    api: fallbackApi,
    provider: providerId,
    baseUrl: fallbackBaseUrl,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128_000,
    maxTokens: 16_384,
  };
}

export function classifyUpstreamError(
  rawMessage,
  aiConfig,
  sourceTexts = [],
  timedOut = false,
) {
  const raw = String(rawMessage ?? "");
  const secrets = aiConfig?.apiKey ? [aiConfig.apiKey] : [];
  const detail = redactErrorText(raw, secrets, sourceTexts);
  const label = `${aiConfig?.provider || "unknown"}/${aiConfig?.model || "unknown"}`;

  if (timedOut || TIMEOUT_PATTERN.test(raw)) {
    return {
      ok: false,
      code: "TIMEOUT",
      error: "翻译请求超时，请稍后重试或切换更快的模型",
    };
  }
  if (AUTH_ERROR_PATTERN.test(raw)) {
    return {
      ok: false,
      code: "AUTH_ERROR",
      error: `模型 ${label} 鉴权失败，请检查配置中的 API Key${detail ? `: ${detail}` : ""}`,
    };
  }
  if (MODEL_UNAVAILABLE_PATTERN.test(raw)) {
    return {
      ok: false,
      code: "MODEL_UNAVAILABLE",
      error: `模型 ${label} 不可用或不存在，请在设置页切换模型${detail ? `: ${detail}` : ""}`,
    };
  }
  if (RATE_LIMIT_PATTERN.test(raw)) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: `模型 ${label} 触发限流或额度不足${detail ? `: ${detail}` : ""}`,
    };
  }
  return {
    ok: false,
    code: "UPSTREAM_ERROR",
    error: detail || `模型 ${label} 调用失败`,
  };
}

function extractTextFromAssistantMessage(message) {
  if (!message || !Array.isArray(message.content)) return "";
  return message.content
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n");
}

export function createPiAiTranslator(options = {}) {
  const models = options.models ?? createBrowserModels(options.extraProviders);
  const defaultTimeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs >= 100
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  async function translateItems({
    aiConfig,
    targetLang,
    items,
    timeoutMs = defaultTimeoutMs,
  }) {
    const model = resolveModelForConfig(models, aiConfig);
    if (!model) {
      return {
        ok: false,
        code: "MODEL_UNAVAILABLE",
        error: `无法解析服务商或模型 ${aiConfig.provider}/${aiConfig.model}，请检查配置`,
      };
    }

    let lowestThinking = "off";
    if (model.reasoning) {
      try {
        lowestThinking = clampThinkingLevel(model, "off");
      } catch {
        lowestThinking = "off";
      }
    }

    const context = {
      systemPrompt: buildSystemPrompt(targetLang),
      messages: [
        {
          role: "user",
          content: formatSegmentsUserMessage(items),
          timestamp: Date.now(),
        },
      ],
    };

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestOptions = {
      apiKey: aiConfig.apiKey || "not-needed",
      signal: timeoutSignal,
    };
    if (model.reasoning && lowestThinking !== "off") {
      requestOptions.reasoning = lowestThinking;
    }

    const sourceTexts = items.map((item) => item.t);
    let response;
    try {
      response = await models.completeSimple(model, context, requestOptions);
    } catch (err) {
      return classifyUpstreamError(
        err instanceof Error ? err.message : String(err),
        aiConfig,
        sourceTexts,
        timeoutSignal.aborted,
      );
    }

    if (timeoutSignal.aborted) {
      return classifyUpstreamError("Request timed out", aiConfig, sourceTexts, true);
    }

    if (!response) {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: "上游模型返回空响应",
      };
    }

    if (response.stopReason === "error" || response.stopReason === "aborted") {
      return classifyUpstreamError(
        response.errorMessage || `stopReason=${response.stopReason}`,
        aiConfig,
        sourceTexts,
        response.stopReason === "aborted" && timeoutSignal.aborted,
      );
    }

    const rawText = extractTextFromAssistantMessage(response);
    let parsed;
    try {
      parsed = parseTranslationArray(rawText);
    } catch {
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: "模型输出格式异常，无法解析为 JSON 数组",
      };
    }

    return {
      ok: true,
      items: parsed,
      thinkingLevel: lowestThinking,
      api: model.api,
    };
  }

  return {
    models,
    translateItems,
  };
}
