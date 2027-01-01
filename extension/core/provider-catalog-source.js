import { clampThinkingLevel } from "@earendil-works/pi-ai/models";
import {
  getBuiltinModelDataGeneratedAt,
  getBuiltinModels,
  getBuiltinProviders,
} from "@earendil-works/pi-ai/providers/all";
import {
  isUnsupportedBrowserProvider,
  UNSUPPORTED_BROWSER_PROVIDERS,
} from "./unsupported-providers.js";

export { isUnsupportedBrowserProvider, UNSUPPORTED_BROWSER_PROVIDERS };

const TEMPLATE_URL_PATTERN = /\{[^}]+\}/;

export function resolveLowestThinkingLevel(model) {
  if (!model?.reasoning) return "off";
  try {
    return clampThinkingLevel(model, "off");
  } catch {
    return "off";
  }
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

/**
 * Loads a JSON-serializable, slimmed snapshot of all browser-compatible
 * built-in providers and chat models from `@earendil-works/pi-ai/providers/all`.
 *
 * Bundling `options.js` replaces this module at build time with a precomputed
 * snapshot via a Bun.build plugin so the settings bundle never ships pricing,
 * image/classifier catalogs, or unsupported provider definitions.
 */
export function loadBuiltinCatalogSnapshot() {
  let generatedAt = null;
  try {
    const ts = getBuiltinModelDataGeneratedAt();
    generatedAt = typeof ts === "number" && Number.isFinite(ts) ? ts : null;
  } catch {
    generatedAt = null;
  }

  const providers = [];
  for (const providerId of getBuiltinProviders()) {
    if (isUnsupportedBrowserProvider(providerId)) continue;
    const rawModels = getBuiltinModels(providerId);
    const list = Array.isArray(rawModels)
      ? rawModels
      : Object.values(rawModels ?? {});
    const valid = list.filter(
      (entry) => entry && typeof entry.id === "string" && entry.id.length > 0,
    );
    if (valid.length === 0) continue;

    const defaultApi = pickDefaultApi(valid);
    const defaultBaseUrl = pickConcreteBaseUrl(valid, defaultApi);
    const models = valid
      .map((entry) => ({
        id: entry.id,
        name: entry.name || entry.id,
        api: entry.api,
        contextWindow: entry.contextWindow ?? 0,
        reasoning: Boolean(entry.reasoning),
        lowestThinkingLevel: resolveLowestThinkingLevel(entry),
      }))
      .sort((a, b) => a.id.localeCompare(b.id));

    providers.push({
      id: providerId,
      defaultApi,
      defaultBaseUrl,
      models,
    });
  }

  return {
    generatedAt,
    providers,
  };
}
