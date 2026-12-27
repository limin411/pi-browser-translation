import {
  getOptionsMessages,
  TARGET_LANGUAGE_ENTRIES,
} from "../i18n-options.js";
import {
  CUSTOM_PROVIDERS,
  CUSTOM_THINKING_MODES,
  isCustomProvider,
} from "../protocol.js";
import {
  formatContextWindow,
  getCatalogModel,
  getProviderCatalogEntry,
  PROVIDER_CATALOG,
} from "../provider-catalog.js";

export const CUSTOM_MODEL_OPTION = "__custom__";

export function buildTargetLangOptions() {
  return TARGET_LANGUAGE_ENTRIES.map((entry) => ({
    value: entry.value,
    label: entry.nativeLabel,
    searchText: `${entry.nativeLabel} ${entry.value} ${entry.locale}`,
  }));
}

export function buildCustomThinkingOptions(providerId, locale) {
  const dict = getOptionsMessages(locale);
  const entry = getProviderCatalogEntry(providerId);
  const api = entry?.defaultApi || "openai-completions";
  let modeKeys;
  if (
    providerId === CUSTOM_PROVIDERS.ANTHROPIC ||
    api === "anthropic-messages"
  ) {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_ANTHROPIC,
    ];
  } else if (
    providerId === CUSTOM_PROVIDERS.GOOGLE ||
    api === "google-generative-ai" ||
    api === "google-vertex"
  ) {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_GOOGLE,
    ];
  } else if (api === "openai-responses" || api === "azure-openai-responses") {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_OPENAI,
    ];
  } else {
    modeKeys = [
      CUSTOM_THINKING_MODES.AUTO,
      CUSTOM_THINKING_MODES.DISABLED_DEEPSEEK,
      CUSTOM_THINKING_MODES.DISABLED_ZAI,
      CUSTOM_THINKING_MODES.DISABLED_QWEN,
      CUSTOM_THINKING_MODES.DISABLED_QWEN_CHAT_TEMPLATE,
      CUSTOM_THINKING_MODES.DISABLED_OPENAI,
      CUSTOM_THINKING_MODES.DISABLED_OPENROUTER,
    ];
  }
  return modeKeys.map((value) => {
    const copy =
      dict.customThinkingModes[value] || dict.customThinkingModes.auto;
    return {
      value,
      label: copy.label,
      sublabel: copy.sublabel,
      searchText: `${value} ${copy.label} ${copy.sublabel}`,
    };
  });
}

export function buildProviderOptions(locale) {
  const dict = getOptionsMessages(locale);
  const order = ["builtin-cn", "builtin-global", "custom"];
  const result = [];
  for (const groupKey of order) {
    const groupMeta = dict.providerGroups[groupKey];
    const entries = PROVIDER_CATALOG.filter((item) => item.group === groupKey);
    for (const entry of entries) {
      const customCopy = dict.customProviders[entry.id];
      const overrideName = dict.providerNameOverrides[entry.id];
      const label = customCopy ? customCopy.label : overrideName || entry.name;
      const sublabel = customCopy ? customCopy.sublabel : "";
      const listTag = customCopy
        ? { text: customCopy.protocolTag, tone: "accent" }
        : {
            text: dict.providerModelCount(entry.models.length),
            tone: "neutral",
          };
      const triggerTag = {
        text: groupMeta.shortTag,
        tone: groupMeta.tagTone,
      };
      result.push({
        value: entry.id,
        label,
        sublabel,
        group: groupKey,
        groupLabel: groupMeta.groupLabel,
        tags: [listTag],
        triggerTags: [triggerTag],
        searchText: [
          entry.id,
          entry.name,
          overrideName || "",
          label,
          sublabel,
          entry.defaultBaseUrl,
          customCopy?.searchExtra || "",
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
  }
  return result;
}

export function buildBuiltinModelOption(model, dict, groupMeta = null) {
  const tags = [];
  const ctx = formatContextWindow(model.contextWindow);
  if (ctx) {
    tags.push({ text: ctx, tone: "neutral" });
  }
  if (!model.reasoning || model.lowestThinkingLevel === "off") {
    tags.push({ text: dict.modelTagNoThinking, tone: "neutral" });
  } else {
    tags.push({
      text: dict.modelTagMinThinking(model.lowestThinkingLevel),
      tone: "accent",
    });
  }
  const distinctName =
    model.name?.trim() && model.name.trim() !== model.id
      ? model.name.trim()
      : "";
  return {
    value: model.id,
    label: model.id,
    sublabel: distinctName,
    ...(groupMeta
      ? { group: groupMeta.group, groupLabel: groupMeta.groupLabel }
      : {}),
    tags,
    triggerTags: tags,
    searchText: `${model.id} ${distinctName}`,
  };
}

export function buildLiveModelOption(
  model,
  dict,
  { isNew, group, groupLabel },
) {
  const tags = [];
  const ctx = formatContextWindow(model.contextWindow);
  if (ctx) {
    tags.push({ text: ctx, tone: "neutral" });
  }
  tags.push({
    text: isNew ? dict.modelTagLiveNew : dict.modelTagLive,
    tone: "accent",
  });
  const distinctName =
    model.name?.trim() && model.name.trim() !== model.id
      ? model.name.trim()
      : "";
  return {
    value: model.id,
    label: model.id,
    sublabel: distinctName,
    group,
    groupLabel,
    tags,
    triggerTags: tags,
    searchText: `${model.id} ${distinctName}`,
  };
}

export function buildModelOptions(entry, locale, liveScope = null) {
  const dict = getOptionsMessages(locale);
  const builtinModels = entry?.models ?? [];
  const liveModels = Array.isArray(liveScope?.models) ? liveScope.models : [];

  if (isCustomProvider(entry?.id)) {
    return liveModels.map((model) =>
      buildLiveModelOption(model, dict, {
        isNew: false,
        group: "live-all",
        groupLabel: dict.modelGroupLiveAll,
      }),
    );
  }

  const builtinIds = new Set(builtinModels.map((model) => model.id));
  const newLiveModels = liveModels.filter((model) => !builtinIds.has(model.id));

  if (newLiveModels.length === 0) {
    return builtinModels.map((model) => buildBuiltinModelOption(model, dict));
  }

  const result = [];
  for (const model of newLiveModels) {
    result.push(
      buildLiveModelOption(model, dict, {
        isNew: true,
        group: "live-new",
        groupLabel: dict.modelGroupLiveNew,
      }),
    );
  }
  const builtinGroup = {
    group: "builtin",
    groupLabel: dict.modelGroupBuiltin,
  };
  for (const model of builtinModels) {
    result.push(buildBuiltinModelOption(model, dict, builtinGroup));
  }
  return result;
}

export function countNewModelsInScope(providerId, liveScope) {
  if (!liveScope || !Array.isArray(liveScope.models)) return 0;
  if (isCustomProvider(providerId)) return liveScope.models.length;
  let count = 0;
  for (const item of liveScope.models) {
    if (!getCatalogModel(providerId, item.id)) count += 1;
  }
  return count;
}
