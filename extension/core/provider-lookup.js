/**
 * Lightweight, zero-snapshot provider metadata lookup for background runtime
 * (`pi-ai-client`, `model-discovery`) so Service Worker cold starts never
 * eagerly parse and freeze all 1,400+ built-in model entries.
 */

export const CUSTOM_PROVIDERS = Object.freeze({
  OPENAI: "custom-openai",
  ANTHROPIC: "custom-anthropic",
  GOOGLE: "custom-google",
});

export const PROVIDERS_REQUIRING_BASE_URL = Object.freeze(
  new Set(["azure", "cloudflare-workers-ai"]),
);

export function isCustomProvider(providerId) {
  return (
    providerId === CUSTOM_PROVIDERS.OPENAI ||
    providerId === CUSTOM_PROVIDERS.ANTHROPIC ||
    providerId === CUSTOM_PROVIDERS.GOOGLE
  );
}

/**
 * Optional display metadata (grouping, friendly labels, Base URL hints, and sort order)
 * layered over the official `@earendil-works/pi-ai/providers/all` catalog.
 *
 * Any brand-new official provider added in a future `@earendil-works/pi-ai` release
 * automatically appears without requiring an entry here.
 */
export const PROVIDER_DISPLAY_META = Object.freeze({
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
    defaultBaseUrl: "https://api.fireworks.ai/inference/v1",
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

export const GROUP_SORT_ORDER = Object.freeze({
  "builtin-cn": 0,
  "builtin-global": 1,
  custom: 2,
});

export const CUSTOM_CATALOG_ENTRIES = Object.freeze([
  Object.freeze({
    id: CUSTOM_PROVIDERS.OPENAI,
    name: "Custom OpenAI-Compatible (Ollama / OneAPI / Gateway)",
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
    name: "Custom Anthropic Messages-Compatible",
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
    name: "Custom Google Gemini-Compatible",
    group: "custom",
    defaultBaseUrl: "",
    defaultApi: "google-generative-ai",
    requiresBaseUrl: true,
    allowsEmptyApiKey: true,
    allowsPublicModelList: true,
    models: Object.freeze([]),
  }),
]);

export function formatProviderTitle(providerId) {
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

let lazyMetaById = null;

function getMetaById() {
  if (lazyMetaById) return lazyMetaById;
  const map = new Map();
  for (const entry of CUSTOM_CATALOG_ENTRIES) {
    map.set(entry.id, entry);
  }
  for (const [providerId, meta] of Object.entries(PROVIDER_DISPLAY_META)) {
    const resolvedBaseUrl = Object.hasOwn(meta, "defaultBaseUrl")
      ? meta.defaultBaseUrl
      : "";
    map.set(
      providerId,
      Object.freeze({
        id: providerId,
        name: meta.name || formatProviderTitle(providerId),
        group:
          meta.group ||
          (providerId.endsWith("-cn") ? "builtin-cn" : "builtin-global"),
        defaultBaseUrl: resolvedBaseUrl,
        defaultApi: meta.defaultApi || "openai-completions",
        requiresBaseUrl:
          typeof meta.requiresBaseUrl === "boolean"
            ? meta.requiresBaseUrl
            : !resolvedBaseUrl,
        allowsEmptyApiKey: false,
        allowsPublicModelList: Boolean(meta.allowsPublicModelList),
      }),
    );
  }
  lazyMetaById = map;
  return map;
}

/**
 * Resolves lightweight provider metadata (defaultApi, defaultBaseUrl, flags)
 * without eagerly materializing all 1,400+ built-in model entries.
 */
export function getProviderMeta(providerId) {
  if (typeof providerId !== "string" || !providerId) return null;
  return getMetaById().get(providerId) ?? null;
}
