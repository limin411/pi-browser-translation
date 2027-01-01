import { fnv1aHash } from "../hash-utils.js";
import { matchTargetLangLocale, UI_LOCALES } from "../i18n-locales.js";
import { extractDictionaryCandidate } from "../offline-dictionary.js";
import { isProtectedTermText } from "../protected-terms.js";
import {
  CUSTOM_THINKING_MODES,
  normalizeCustomThinkingMode,
  normalizeStudyContext,
} from "../protocol.js";

function thinkingSuffix(aiConfig) {
  const mode = normalizeCustomThinkingMode(aiConfig?.customThinkingMode);
  return mode && mode !== CUSTOM_THINKING_MODES.AUTO ? `::tm=${mode}` : "";
}

function originSuffix(origin) {
  const clean = typeof origin === "string" ? origin.trim() : "";
  return clean ? `::o=${clean}` : "";
}

export function buildCacheKey(aiConfig, targetLang, text, origin = "") {
  return `${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}${thinkingSuffix(aiConfig)}${originSuffix(origin)}::${text}`;
}

export function buildStudyCacheKey(
  aiConfig,
  targetLang,
  text,
  context = "",
  origin = "",
) {
  const base = `study:v2::${aiConfig.provider}/${aiConfig.model}::${aiConfig.baseUrl || ""}::${targetLang}${thinkingSuffix(aiConfig)}${originSuffix(origin)}::${text}`;
  const cleanCtx = normalizeStudyContext(context, text);
  return cleanCtx ? `${base}::ctx=${fnv1aHash(cleanCtx)}` : base;
}

export function createCacheAndDictHelper({
  cache,
  persistentCache,
  dictionaryLookup,
}) {
  async function lookupDictionaryText(text) {
    if (!dictionaryLookup || isProtectedTermText(text)) return null;
    const candidate = extractDictionaryCandidate(text);
    if (candidate && isProtectedTermText(candidate)) return null;
    try {
      const value = await dictionaryLookup(text);
      return typeof value === "string" && value.trim() ? value.trim() : null;
    } catch {
      return null;
    }
  }

  function canUseDictionary(validatedLang, dictionaryEnabled) {
    return (
      Boolean(dictionaryLookup) &&
      dictionaryEnabled !== false &&
      matchTargetLangLocale(validatedLang) === UI_LOCALES.ZH_CN
    );
  }

  async function resolveDictionaryHits(
    validatedLang,
    normalizedTexts,
    dictionaryEnabled,
    signal,
    onHit,
  ) {
    const values = new Array(normalizedTexts.length).fill(null);
    let count = 0;
    if (!canUseDictionary(validatedLang, dictionaryEnabled)) {
      return { values, count };
    }
    for (let i = 0; i < normalizedTexts.length; i += 1) {
      if (signal?.aborted) break;
      const text = normalizedTexts[i];
      if (!text) continue;
      const value = await lookupDictionaryText(text);
      if (signal?.aborted) break;
      if (!value) continue;
      values[i] = value;
      count += 1;
      onHit?.(i, value);
    }
    return { values, count };
  }

  async function resolveCachedValues(
    validatedAiConfig,
    validatedLang,
    normalizedTexts,
    origin = "",
    skipIndices = null,
  ) {
    const hits = new Array(normalizedTexts.length).fill(null);
    const missingKeys = [];
    const missingPositions = [];

    for (let i = 0; i < normalizedTexts.length; i += 1) {
      const text = normalizedTexts[i];
      if (!text || skipIndices?.has(i)) continue;
      const key = buildCacheKey(validatedAiConfig, validatedLang, text, origin);
      const mem = cache.get(key);
      if (mem !== undefined) {
        hits[i] = mem;
      } else {
        missingKeys.push(key);
        missingPositions.push({ index: i, key });
      }
    }

    if (persistentCache && missingKeys.length > 0) {
      let persisted;
      try {
        persisted = await persistentCache.getMany(missingKeys);
      } catch {
        persisted = null;
      }
      if (persisted && persisted.size > 0) {
        for (const { index, key } of missingPositions) {
          const val = persisted.get(key);
          if (typeof val === "string" && val.length > 0) {
            cache.set(key, val);
            hits[index] = val;
          }
        }
      }
    }

    return hits;
  }

  return {
    resolveDictionaryHits,
    resolveCachedValues,
  };
}
