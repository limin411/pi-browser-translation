import { clampThinkingLevel } from "@earendil-works/pi-ai/models";
import { getBuiltinModelDataGeneratedAt } from "@earendil-works/pi-ai/providers/model-data-generated-at";
import { ANTHROPIC_MODELS } from "@earendil-works/pi-ai/providers/anthropic.models";
import { CEREBRAS_MODELS } from "@earendil-works/pi-ai/providers/cerebras.models";
import { DEEPSEEK_MODELS } from "@earendil-works/pi-ai/providers/deepseek.models";
import { FIREWORKS_MODELS } from "@earendil-works/pi-ai/providers/fireworks.models";
import { GOOGLE_MODELS } from "@earendil-works/pi-ai/providers/google.models";
import { GROQ_MODELS } from "@earendil-works/pi-ai/providers/groq.models";
import { MINIMAX_CN_MODELS } from "@earendil-works/pi-ai/providers/minimax-cn.models";
import { MINIMAX_MODELS } from "@earendil-works/pi-ai/providers/minimax.models";
import { MISTRAL_MODELS } from "@earendil-works/pi-ai/providers/mistral.models";
import { MOONSHOTAI_CN_MODELS } from "@earendil-works/pi-ai/providers/moonshotai-cn.models";
import { MOONSHOTAI_MODELS } from "@earendil-works/pi-ai/providers/moonshotai.models";
import { NVIDIA_MODELS } from "@earendil-works/pi-ai/providers/nvidia.models";
import { OPENAI_MODELS } from "@earendil-works/pi-ai/providers/openai.models";
import { OPENROUTER_MODELS } from "@earendil-works/pi-ai/providers/openrouter.models";
import { QWEN_TOKEN_PLAN_CN_MODELS } from "@earendil-works/pi-ai/providers/qwen-token-plan-cn.models";
import { TOGETHER_MODELS } from "@earendil-works/pi-ai/providers/together.models";
import { XAI_MODELS } from "@earendil-works/pi-ai/providers/xai.models";
import { XIAOMI_MODELS } from "@earendil-works/pi-ai/providers/xiaomi.models";
import { ZAI_CODING_CN_MODELS } from "@earendil-works/pi-ai/providers/zai-coding-cn.models";
import { ZAI_MODELS } from "@earendil-works/pi-ai/providers/zai.models";
import { CUSTOM_PROVIDERS } from "./protocol.js";

export function resolveLowestThinkingLevel(model) {
  if (!model || !model.reasoning) return "off";
  try {
    return clampThinkingLevel(model, "off");
  } catch {
    return "off";
  }
}

function summarizeModels(modelMap) {
  return Object.values(modelMap ?? {})
    .filter((entry) => entry && typeof entry.id === "string" && entry.id.length > 0)
    .map((entry) =>
      Object.freeze({
        id: entry.id,
        name: entry.name || entry.id,
        api: entry.api,
        baseUrl: entry.baseUrl || "",
        contextWindow: entry.contextWindow ?? 0,
        maxTokens: entry.maxTokens ?? 0,
        reasoning: Boolean(entry.reasoning),
        lowestThinkingLevel: resolveLowestThinkingLevel(entry),
      }),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

function makeBuiltinEntry({
  id,
  name,
  group,
  defaultBaseUrl,
  defaultApi,
  modelMap,
  allowsPublicModelList = false,
}) {
  const models = summarizeModels(modelMap);
  const resolvedBaseUrl = defaultBaseUrl || models[0]?.baseUrl || "";
  const resolvedApi = defaultApi || models[0]?.api || "openai-completions";
  return Object.freeze({
    id,
    name,
    group,
    defaultBaseUrl: resolvedBaseUrl,
    defaultApi: resolvedApi,
    requiresBaseUrl: false,
    allowsEmptyApiKey: false,
    allowsPublicModelList: Boolean(allowsPublicModelList),
    models: Object.freeze(models),
  });
}

const RAW_GENERATED_AT = (() => {
  try {
    const ts = getBuiltinModelDataGeneratedAt();
    return typeof ts === "number" && Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
})();

export const BUILTIN_CATALOG_GENERATED_AT = RAW_GENERATED_AT;
export const BUILTIN_CATALOG_DATE = RAW_GENERATED_AT
  ? new Date(RAW_GENERATED_AT).toISOString().slice(0, 10)
  : "";

export const PROVIDER_CATALOG = Object.freeze([
  makeBuiltinEntry({
    id: "minimax-cn",
    name: "MiniMax CN",
    group: "builtin-cn",
    defaultBaseUrl: "https://api.minimaxi.com/anthropic",
    defaultApi: "anthropic-messages",
    modelMap: MINIMAX_CN_MODELS,
  }),
  makeBuiltinEntry({
    id: "deepseek",
    name: "DeepSeek",
    group: "builtin-cn",
    defaultBaseUrl: "https://api.deepseek.com",
    defaultApi: "openai-completions",
    modelMap: DEEPSEEK_MODELS,
  }),
  makeBuiltinEntry({
    id: "moonshotai-cn",
    name: "Moonshot AI CN (Kimi)",
    group: "builtin-cn",
    defaultBaseUrl: "https://api.moonshot.cn/v1",
    defaultApi: "openai-completions",
    modelMap: MOONSHOTAI_CN_MODELS,
  }),
  makeBuiltinEntry({
    id: "zai-coding-cn",
    name: "Z.AI Coding CN (智谱)",
    group: "builtin-cn",
    defaultBaseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    defaultApi: "openai-completions",
    modelMap: ZAI_CODING_CN_MODELS,
  }),
  makeBuiltinEntry({
    id: "qwen-token-plan-cn",
    name: "Qwen Token Plan CN",
    group: "builtin-cn",
    defaultBaseUrl: "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1",
    defaultApi: "openai-completions",
    modelMap: QWEN_TOKEN_PLAN_CN_MODELS,
  }),
  makeBuiltinEntry({
    id: "xiaomi",
    name: "Xiaomi MiMo",
    group: "builtin-cn",
    defaultBaseUrl: "https://api.xiaomimimo.com/v1",
    defaultApi: "openai-completions",
    modelMap: XIAOMI_MODELS,
  }),
  makeBuiltinEntry({
    id: "openai",
    name: "OpenAI",
    group: "builtin-global",
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultApi: "openai-responses",
    modelMap: OPENAI_MODELS,
  }),
  makeBuiltinEntry({
    id: "anthropic",
    name: "Anthropic",
    group: "builtin-global",
    defaultBaseUrl: "https://api.anthropic.com",
    defaultApi: "anthropic-messages",
    modelMap: ANTHROPIC_MODELS,
  }),
  makeBuiltinEntry({
    id: "google",
    name: "Google Gemini",
    group: "builtin-global",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultApi: "google-generative-ai",
    modelMap: GOOGLE_MODELS,
  }),
  makeBuiltinEntry({
    id: "openrouter",
    name: "OpenRouter",
    group: "builtin-global",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultApi: "openai-completions",
    allowsPublicModelList: true,
    modelMap: OPENROUTER_MODELS,
  }),
  makeBuiltinEntry({
    id: "minimax",
    name: "MiniMax Global",
    group: "builtin-global",
    defaultBaseUrl: "https://api.minimax.io/anthropic",
    defaultApi: "anthropic-messages",
    modelMap: MINIMAX_MODELS,
  }),
  makeBuiltinEntry({
    id: "xai",
    name: "xAI (Grok)",
    group: "builtin-global",
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultApi: "openai-completions",
    modelMap: XAI_MODELS,
  }),
  makeBuiltinEntry({
    id: "groq",
    name: "Groq",
    group: "builtin-global",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultApi: "openai-completions",
    modelMap: GROQ_MODELS,
  }),
  makeBuiltinEntry({
    id: "mistral",
    name: "Mistral",
    group: "builtin-global",
    defaultBaseUrl: "https://api.mistral.ai",
    defaultApi: "openai-completions",
    modelMap: MISTRAL_MODELS,
  }),
  makeBuiltinEntry({
    id: "moonshotai",
    name: "Moonshot AI Global",
    group: "builtin-global",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    defaultApi: "openai-completions",
    modelMap: MOONSHOTAI_MODELS,
  }),
  makeBuiltinEntry({
    id: "zai",
    name: "Z.AI Global",
    group: "builtin-global",
    defaultBaseUrl: "https://api.z.ai/api/coding/paas/v4",
    defaultApi: "openai-completions",
    modelMap: ZAI_MODELS,
  }),
  makeBuiltinEntry({
    id: "together",
    name: "Together AI",
    group: "builtin-global",
    defaultBaseUrl: "https://api.together.ai/v1",
    defaultApi: "openai-completions",
    modelMap: TOGETHER_MODELS,
  }),
  makeBuiltinEntry({
    id: "fireworks",
    name: "Fireworks AI",
    group: "builtin-global",
    defaultBaseUrl: "https://api.fireworks.ai/inference",
    defaultApi: "openai-completions",
    modelMap: FIREWORKS_MODELS,
  }),
  makeBuiltinEntry({
    id: "cerebras",
    name: "Cerebras",
    group: "builtin-global",
    defaultBaseUrl: "https://api.cerebras.ai/v1",
    defaultApi: "openai-completions",
    modelMap: CEREBRAS_MODELS,
  }),
  makeBuiltinEntry({
    id: "nvidia",
    name: "NVIDIA NIM",
    group: "builtin-global",
    defaultBaseUrl: "https://integrate.api.nvidia.com/v1",
    defaultApi: "openai-completions",
    modelMap: NVIDIA_MODELS,
  }),
  Object.freeze({
    id: CUSTOM_PROVIDERS.OPENAI,
    name: "自定义 OpenAI 兼容接口（Ollama / OneAPI / 网关）",
    group: "custom",
    defaultBaseUrl: "",
    defaultApi: "openai-completions",
    requiresBaseUrl: true,
    allowsEmptyApiKey: true,
    models: Object.freeze([]),
  }),
  Object.freeze({
    id: CUSTOM_PROVIDERS.ANTHROPIC,
    name: "自定义 Anthropic Messages 兼容接口",
    group: "custom",
    defaultBaseUrl: "",
    defaultApi: "anthropic-messages",
    requiresBaseUrl: true,
    allowsEmptyApiKey: true,
    models: Object.freeze([]),
  }),
  Object.freeze({
    id: CUSTOM_PROVIDERS.GOOGLE,
    name: "自定义 Google Gemini 兼容接口",
    group: "custom",
    defaultBaseUrl: "",
    defaultApi: "google-generative-ai",
    requiresBaseUrl: true,
    allowsEmptyApiKey: true,
    models: Object.freeze([]),
  }),
]);

const CATALOG_BY_ID = new Map(
  PROVIDER_CATALOG.map((entry) => [entry.id, entry]),
);

export const BUILTIN_PROVIDER_IDS = Object.freeze(
  PROVIDER_CATALOG.filter((entry) => entry.group !== "custom").map(
    (entry) => entry.id,
  ),
);

export function getProviderCatalogEntry(providerId) {
  return CATALOG_BY_ID.get(providerId) ?? null;
}

export function getCatalogModel(providerId, modelId) {
  const entry = getProviderCatalogEntry(providerId);
  if (!entry) return null;
  return entry.models.find((model) => model.id === modelId) ?? null;
}

export function formatContextWindow(tokens) {
  if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens <= 0) {
    return "";
  }
  if (tokens >= 1_000_000) {
    const value = tokens / 1_000_000;
    return `${Number.isInteger(value) ? value : value.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    const value = tokens / 1_000;
    return `${Number.isInteger(value) ? value : value.toFixed(1)}K`;
  }
  return String(tokens);
}
