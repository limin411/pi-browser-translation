import { clampThinkingLevel } from "@earendil-works/pi-ai/models";
import {
  getBuiltinModelDataGeneratedAt,
  getBuiltinModels,
  getBuiltinProviders,
} from "@earendil-works/pi-ai/providers/all";
import { CUSTOM_PROVIDERS } from "./protocol.js";

/**
 * Official @earendil-works/pi-ai built-in providers that cannot run cleanly in a
 * Chrome MV3 browser extension using a single API key (+ optional Base URL).
 *
 * Every other official provider with API-key auth and chat models is imported
 * automatically from `@earendil-works/pi-ai/providers/all`.
 */
export const UNSUPPORTED_BROWSER_PROVIDERS = Object.freeze({
  "amazon-bedrock":
    "Requires AWS SDK SigV4 / IAM credentials (non-browser auth flow)",
  "cloudflare-ai-gateway":
    "Requires cf-aig-authorization header and separate account/gateway IDs across mixed sub-paths",
  "google-ai-ultra":
    "Requires dedicated host Google OAuth client (google-interactions)",
  "openai-codex": "OAuth-only ChatGPT subscription (no API key auth)",
  typesafe: "Classifier-only provider (0 chat models)",
});

export function isUnsupportedBrowserProvider(providerId) {
  return Object.hasOwn(UNSUPPORTED_BROWSER_PROVIDERS, String(providerId ?? ""));
}

/**
 * Optional display metadata (grouping, friendly labels, Base URL hints, and sort order)
 * layered over the official `@earendil-works/pi-ai/providers/all` catalog.
 *
 * Any brand-new official provider added in a future `@earendil-works/pi-ai` release
 * automatically appears without requiring an entry here.
 */
const PROVIDER_DISPLAY_META = Object.freeze({
  // Popular CN providers (group: builtin-cn)
  "minimax-cn": {
    name: "MiniMax CN",
    group: "builtin-cn",
    rank: 10,
    defaultBaseUrl: "https://api.minimaxi.com/anthropic",
    defaultApi: "anthropic-messages",
  },
  deepseek: {
    name: "DeepSeek",
    group: "builtin-cn",
    rank: 20,
    defaultBaseUrl: "https://api.deepseek.com",
    defaultApi: "openai-completions",
  },
  "moonshotai-cn": {
    name: "Moonshot AI CN (Kimi)",
    group: "builtin-cn",
    rank: 30,
    defaultBaseUrl: "https://api.moonshot.cn/v1",
    defaultApi: "openai-completions",
  },
  "kimi-coding": {
    name: "Kimi For Coding",
    group: "builtin-cn",
    rank: 35,
    defaultBaseUrl: "https://api.kimi.com/coding/v1",
    defaultApi: "openai-completions",
  },
  "zai-coding-cn": {
    name: "Z.AI Coding CN (智谱)",
    group: "builtin-cn",
    rank: 40,
    defaultBaseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    defaultApi: "openai-completions",
  },
  "qwen-token-plan-cn": {
    name: "Qwen Token Plan CN",
    group: "builtin-cn",
    rank: 50,
    defaultBaseUrl:
      "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1",
    defaultApi: "openai-completions",
  },
  "qwen-token-plan-individual-cn": {
    name: "Qwen Token Plan Individual CN",
    group: "builtin-cn",
    rank: 55,
    defaultBaseUrl:
      "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1",
    defaultApi: "openai-completions",
  },
  "ant-ling": {
    name: "Ant Ling (蚂蚁百灵)",
    group: "builtin-cn",
    rank: 60,
    defaultBaseUrl: "https://api.ant-ling.com/v1",
    defaultApi: "openai-completions",
  },
  xiaomi: {
    name: "Xiaomi MiMo",
    group: "builtin-cn",
    rank: 70,
    defaultBaseUrl: "https://api.xiaomimimo.com/v1",
    defaultApi: "openai-completions",
  },
  "xiaomi-token-plan-cn": {
    name: "Xiaomi Token Plan CN",
    group: "builtin-cn",
    rank: 75,
    defaultBaseUrl: "https://token-plan-cn.xiaomimimo.com/v1",
    defaultApi: "openai-completions",
  },

  // Global & gateway providers (group: builtin-global)
  openai: {
    name: "OpenAI",
    group: "builtin-global",
    rank: 10,
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultApi: "openai-responses",
  },
  anthropic: {
    name: "Anthropic",
    group: "builtin-global",
    rank: 20,
    defaultBaseUrl: "https://api.anthropic.com",
    defaultApi: "anthropic-messages",
  },
  google: {
    name: "Google Gemini",
    group: "builtin-global",
    rank: 30,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultApi: "google-generative-ai",
  },
  "google-vertex": {
    name: "Google Vertex AI",
    group: "builtin-global",
    rank: 35,
    defaultBaseUrl: "",
    defaultApi: "google-vertex",
    requiresBaseUrl: false,
  },
  openrouter: {
    name: "OpenRouter",
    group: "builtin-global",
    rank: 40,
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultApi: "openai-completions",
    allowsPublicModelList: true,
  },
  "vercel-ai-gateway": {
    name: "Vercel AI Gateway",
    group: "builtin-global",
    rank: 45,
    defaultBaseUrl: "https://ai-gateway.vercel.sh",
    defaultApi: "anthropic-messages",
  },
  azure: {
    name: "Azure OpenAI",
    group: "builtin-global",
    rank: 50,
    defaultBaseUrl: "",
    defaultApi: "azure-openai-responses",
    requiresBaseUrl: true,
  },
  "github-copilot": {
    name: "GitHub Copilot",
    group: "builtin-global",
    rank: 55,
    defaultBaseUrl: "https://api.individual.githubcopilot.com",
    defaultApi: "openai-completions",
  },
  huggingface: {
    name: "Hugging Face",
    group: "builtin-global",
    rank: 60,
    defaultBaseUrl: "https://router.huggingface.co/v1",
    defaultApi: "openai-completions",
  },
  minimax: {
    name: "MiniMax Global",
    group: "builtin-global",
    rank: 70,
    defaultBaseUrl: "https://api.minimax.io/anthropic",
    defaultApi: "anthropic-messages",
  },
  xai: {
    name: "xAI (Grok)",
    group: "builtin-global",
    rank: 80,
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultApi: "openai-responses",
  },
  groq: {
    name: "Groq",
    group: "builtin-global",
    rank: 90,
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    defaultApi: "openai-completions",
  },
  mistral: {
    name: "Mistral",
    group: "builtin-global",
    rank: 100,
    defaultBaseUrl: "https://api.mistral.ai",
    defaultApi: "mistral-conversations",
  },
  meta: {
    name: "Meta",
    group: "builtin-global",
    rank: 105,
    defaultBaseUrl: "https://api.meta.ai/v1",
    defaultApi: "openai-responses",
  },
  moonshotai: {
    name: "Moonshot AI Global",
    group: "builtin-global",
    rank: 110,
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    defaultApi: "openai-completions",
  },
  zai: {
    name: "Z.AI Global",
    group: "builtin-global",
    rank: 120,
    defaultBaseUrl: "https://api.z.ai/api/coding/paas/v4",
    defaultApi: "openai-completions",
  },
  "qwen-token-plan": {
    name: "Qwen Token Plan Global",
    group: "builtin-global",
    rank: 125,
    defaultBaseUrl:
      "https://token-plan.maas.qwencloudapi.com/compatible-mode/v1",
    defaultApi: "openai-completions",
  },
  "qwen-token-plan-individual": {
    name: "Qwen Token Plan Individual Global",
    group: "builtin-global",
    rank: 128,
    defaultBaseUrl:
      "https://token-plan.maas.qwencloudapi.com/compatible-mode/v1",
    defaultApi: "openai-completions",
  },
  "xiaomi-token-plan-ams": {
    name: "Xiaomi Token Plan AMS",
    group: "builtin-global",
    rank: 132,
    defaultBaseUrl: "https://token-plan-ams.xiaomimimo.com/v1",
    defaultApi: "openai-completions",
  },
  "xiaomi-token-plan-sgp": {
    name: "Xiaomi Token Plan SGP",
    group: "builtin-global",
    rank: 134,
    defaultBaseUrl: "https://token-plan-sgp.xiaomimimo.com/v1",
    defaultApi: "openai-completions",
  },
  together: {
    name: "Together AI",
    group: "builtin-global",
    rank: 140,
    defaultBaseUrl: "https://api.together.ai/v1",
    defaultApi: "openai-completions",
  },
  fireworks: {
    name: "Fireworks AI",
    group: "builtin-global",
    rank: 150,
    defaultBaseUrl: "https://api.fireworks.ai/inference",
    defaultApi: "openai-completions",
  },
  cerebras: {
    name: "Cerebras",
    group: "builtin-global",
    rank: 160,
    defaultBaseUrl: "https://api.cerebras.ai/v1",
    defaultApi: "openai-completions",
  },
  nvidia: {
    name: "NVIDIA NIM",
    group: "builtin-global",
    rank: 170,
    defaultBaseUrl: "https://integrate.api.nvidia.com/v1",
    defaultApi: "openai-completions",
  },
  baseten: {
    name: "Baseten",
    group: "builtin-global",
    rank: 180,
    defaultBaseUrl: "https://inference.baseten.co/v1",
    defaultApi: "openai-completions",
  },
  opencode: {
    name: "OpenCode Zen",
    group: "builtin-global",
    rank: 190,
    defaultBaseUrl: "https://opencode.ai/inference/openai/v1",
    defaultApi: "openai-completions",
  },
  "opencode-go": {
    name: "OpenCode Go",
    group: "builtin-global",
    rank: 195,
    defaultBaseUrl: "https://opencode.ai/inference/go/openai/v1",
    defaultApi: "openai-completions",
  },
  radius: {
    name: "Pi Radius",
    group: "builtin-global",
    rank: 200,
    defaultBaseUrl: "https://radius.pi.dev/v1",
    defaultApi: "pi-messages",
  },
  "cloudflare-workers-ai": {
    name: "Cloudflare Workers AI",
    group: "builtin-global",
    rank: 210,
    defaultBaseUrl: "",
    defaultApi: "openai-completions",
    requiresBaseUrl: true,
  },
});

const TEMPLATE_URL_PATTERN = /\{[^}]+\}/;

const GROUP_SORT_ORDER = Object.freeze({
  "builtin-cn": 0,
  "builtin-global": 1,
  custom: 2,
});

function formatProviderTitle(providerId) {
  return String(providerId ?? "")
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (
        lower === "ai" ||
        lower === "cn" ||
        lower === "ams" ||
        lower === "sgp"
      ) {
        return lower.toUpperCase();
      }
      return `${part[0].toUpperCase()}${part.slice(1)}`;
    })
    .join(" ");
}

export function resolveLowestThinkingLevel(model) {
  if (!model?.reasoning) return "off";
  try {
    return clampThinkingLevel(model, "off");
  } catch {
    return "off";
  }
}

function summarizeModels(modelList) {
  const list = Array.isArray(modelList)
    ? modelList
    : Object.values(modelList ?? {});
  return list
    .filter(
      (entry) => entry && typeof entry.id === "string" && entry.id.length > 0,
    )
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

function pickDefaultApi(models) {
  const preferred = [
    "openai-completions",
    "openai-responses",
    "anthropic-messages",
    "google-generative-ai",
  ];
  for (const api of preferred) {
    if (models.some((model) => model.api === api)) {
      return api;
    }
  }
  return models[0]?.api || "openai-completions";
}

function pickConcreteBaseUrl(models, preferredApi) {
  const preferredModel = models.find(
    (model) =>
      model.api === preferredApi &&
      model.baseUrl &&
      !TEMPLATE_URL_PATTERN.test(model.baseUrl),
  );
  if (preferredModel) return preferredModel.baseUrl;
  const anyConcrete = models.find(
    (model) => model.baseUrl && !TEMPLATE_URL_PATTERN.test(model.baseUrl),
  );
  return anyConcrete?.baseUrl || "";
}

function buildOfficialBuiltinEntries() {
  const entries = [];
  for (const providerId of getBuiltinProviders()) {
    if (isUnsupportedBrowserProvider(providerId)) continue;
    const rawModels = getBuiltinModels(providerId);
    const models = summarizeModels(rawModels);
    if (models.length === 0) continue;

    const meta = PROVIDER_DISPLAY_META[providerId];
    const resolvedApi = meta?.defaultApi || pickDefaultApi(models);
    const inferredBaseUrl = pickConcreteBaseUrl(models, resolvedApi);
    const resolvedBaseUrl =
      meta && Object.hasOwn(meta, "defaultBaseUrl")
        ? meta.defaultBaseUrl
        : inferredBaseUrl;
    const requiresBaseUrl =
      meta && typeof meta.requiresBaseUrl === "boolean"
        ? meta.requiresBaseUrl
        : !resolvedBaseUrl;
    const group =
      meta?.group ||
      (providerId.endsWith("-cn") ? "builtin-cn" : "builtin-global");
    const name = meta?.name || formatProviderTitle(providerId);
    const rank =
      typeof meta?.rank === "number" ? meta.rank : Number.MAX_SAFE_INTEGER;

    entries.push({
      rank,
      entry: Object.freeze({
        id: providerId,
        name,
        group,
        defaultBaseUrl: resolvedBaseUrl,
        defaultApi: resolvedApi,
        requiresBaseUrl,
        allowsEmptyApiKey: false,
        allowsPublicModelList: Boolean(meta?.allowsPublicModelList),
        models: Object.freeze(models),
      }),
    });
  }

  entries.sort((a, b) => {
    const groupDiff =
      (GROUP_SORT_ORDER[a.entry.group] ?? 99) -
      (GROUP_SORT_ORDER[b.entry.group] ?? 99);
    if (groupDiff !== 0) return groupDiff;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.entry.name.localeCompare(b.entry.name);
  });

  return entries.map((item) => item.entry);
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

const CUSTOM_CATALOG_ENTRIES = [
  Object.freeze({
    id: CUSTOM_PROVIDERS.OPENAI,
    name: "自定义 OpenAI 兼容接口（Ollama / OneAPI / 网关）",
    group: "custom",
    defaultBaseUrl: "",
    defaultApi: "openai-completions",
    requiresBaseUrl: true,
    allowsEmptyApiKey: true,
    allowsPublicModelList: true,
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
    allowsPublicModelList: true,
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
    allowsPublicModelList: true,
    models: Object.freeze([]),
  }),
];

export const PROVIDER_CATALOG = Object.freeze([
  ...buildOfficialBuiltinEntries(),
  ...CUSTOM_CATALOG_ENTRIES,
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
