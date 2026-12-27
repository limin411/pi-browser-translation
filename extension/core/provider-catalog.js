import {
  isUnsupportedBrowserProvider,
  loadBuiltinCatalogSnapshot,
  resolveLowestThinkingLevel,
  UNSUPPORTED_BROWSER_PROVIDERS,
} from "./provider-catalog-source.js";
import {
  CUSTOM_CATALOG_ENTRIES,
  CUSTOM_PROVIDERS,
  formatProviderTitle,
  GROUP_SORT_ORDER,
  getProviderMeta,
  isCustomProvider,
  PROVIDER_DISPLAY_META,
} from "./provider-lookup.js";

export {
  CUSTOM_CATALOG_ENTRIES,
  CUSTOM_PROVIDERS,
  isCustomProvider,
  isUnsupportedBrowserProvider,
  PROVIDER_DISPLAY_META,
  resolveLowestThinkingLevel,
  UNSUPPORTED_BROWSER_PROVIDERS,
};

const BUILTIN_SNAPSHOT = loadBuiltinCatalogSnapshot();

function buildOfficialBuiltinEntries() {
  const entries = [];
  for (const snapshotProvider of BUILTIN_SNAPSHOT.providers) {
    const providerId = snapshotProvider.id;
    const models = (snapshotProvider.models || []).map((entry) =>
      Object.freeze({
        id: entry.id,
        name: entry.name || entry.id,
        ...(entry.api ? { api: entry.api } : {}),
        contextWindow: entry.contextWindow ?? 0,
        reasoning: Boolean(entry.reasoning),
        lowestThinkingLevel: entry.lowestThinkingLevel || "off",
      }),
    );
    if (models.length === 0) continue;

    const meta = PROVIDER_DISPLAY_META[providerId];
    const resolvedApi =
      meta?.defaultApi || snapshotProvider.defaultApi || "openai-completions";
    const resolvedBaseUrl =
      meta && Object.hasOwn(meta, "defaultBaseUrl")
        ? meta.defaultBaseUrl
        : snapshotProvider.defaultBaseUrl || "";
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

const RAW_GENERATED_AT =
  typeof BUILTIN_SNAPSHOT.generatedAt === "number" &&
  Number.isFinite(BUILTIN_SNAPSHOT.generatedAt)
    ? BUILTIN_SNAPSHOT.generatedAt
    : null;

export const BUILTIN_CATALOG_GENERATED_AT = RAW_GENERATED_AT;
export const BUILTIN_CATALOG_DATE = RAW_GENERATED_AT
  ? new Date(RAW_GENERATED_AT).toISOString().slice(0, 10)
  : "";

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
  return CATALOG_BY_ID.get(providerId) ?? getProviderMeta(providerId) ?? null;
}

export function getCatalogModel(providerId, modelId) {
  const entry = getProviderCatalogEntry(providerId);
  if (!entry || !Array.isArray(entry.models)) return null;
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
