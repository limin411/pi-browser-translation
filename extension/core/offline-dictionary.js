export const DICTIONARY_ASSET_PATH = "dict/en-zh-cn.json";
export const MIN_DICTIONARY_ENTRIES = 5000;
const MAX_DICTIONARY_TRANSLATION_CHARS = 20;
const MAX_DICTIONARY_KEY_CHARS = 40;

const VALID_KEY_RE = /^[a-z]+$/;
const HAN_RE = /\p{Script=Han}/u;
// biome-ignore lint/suspicious/noControlCharactersInRegex: rejects control characters in dictionary translations
const CONTROL_RE = /[\x00-\x1F\x7F]/;

function isValidDictionaryKey(raw) {
  return (
    typeof raw === "string" &&
    raw.length > 0 &&
    raw.length <= MAX_DICTIONARY_KEY_CHARS &&
    VALID_KEY_RE.test(raw)
  );
}

function isValidDictionaryTranslation(raw) {
  if (typeof raw !== "string") return false;
  const value = raw.trim();
  if (!value || value !== raw) return false;
  if (value.length > MAX_DICTIONARY_TRANSLATION_CHARS) return false;
  if (CONTROL_RE.test(value)) return false;
  if (/[<>；;]/.test(value)) return false;
  return HAN_RE.test(value);
}

export function normalizeLookupKey(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw
    .trim()
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "")
    .trim();
  if (!trimmed || trimmed.length > MAX_DICTIONARY_KEY_CHARS) return "";
  const lower = trimmed.toLowerCase();
  return VALID_KEY_RE.test(lower) ? lower : "";
}

export function extractDictionaryCandidate(rawText) {
  if (typeof rawText !== "string") return "";
  const source = rawText.trim();
  if (!source) return "";
  if (!/[<>]/.test(source)) return normalizeLookupKey(source);

  const tagRe = /<\/?[^<>]*>/g;
  const textParts = [];
  const stack = [];
  let tagCount = 0;
  let last = 0;
  let match = tagRe.exec(source);
  while (match) {
    const chunk = source.slice(last, match.index);
    if (chunk) textParts.push(chunk);
    const tag = match[0];
    const open = /^<i(\d+)>$/.exec(tag);
    const close = /^<\/i(\d+)>$/.exec(tag);
    if (open) {
      stack.push(open[1]);
      tagCount += 1;
    } else if (close) {
      const openId = stack.pop();
      if (!openId || openId !== close[1]) return "";
    } else {
      return "";
    }
    last = tagRe.lastIndex;
    match = tagRe.exec(source);
  }
  const tail = source.slice(last);
  if (tail) textParts.push(tail);
  if (!tagCount || stack.length > 0 || textParts.length !== 1) return "";
  return normalizeLookupKey(textParts[0]);
}

function readEntry(entries, key) {
  if (!entries || !key) return null;
  let value;
  if (entries instanceof Map) {
    value = entries.get(key);
  } else if (typeof entries === "object" && Object.hasOwn(entries, key)) {
    value = entries[key];
  } else {
    return null;
  }
  return typeof value === "string" && value.trim() ? value : null;
}

export function lookupDictionary(rawText, entries) {
  const key = extractDictionaryCandidate(rawText);
  if (!key) return null;
  return readEntry(entries, key);
}

export function parseDictionaryTsv(
  source,
  { minEntries = MIN_DICTIONARY_ENTRIES } = {},
) {
  if (typeof source !== "string") {
    throw new Error("Dictionary source must be a string");
  }
  const entries = new Map();
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const tabIndex = line.indexOf("\t");
    if (tabIndex <= 0 || line.indexOf("\t", tabIndex + 1) !== -1) {
      throw new Error(
        `Invalid dictionary line ${index + 1}: expected key<TAB>translation`,
      );
    }
    const key = line.slice(0, tabIndex).trim();
    const translation = line.slice(tabIndex + 1).trim();
    if (!isValidDictionaryKey(key)) {
      throw new Error(`Invalid dictionary key on line ${index + 1}: "${key}"`);
    }
    if (!isValidDictionaryTranslation(translation)) {
      throw new Error(
        `Invalid dictionary translation for key "${key}" on line ${index + 1}`,
      );
    }
    if (entries.has(key)) {
      throw new Error(`Duplicate dictionary key "${key}" on line ${index + 1}`);
    }
    entries.set(key, translation);
  }
  const required =
    Number.isInteger(minEntries) && minEntries >= 0 ? minEntries : 0;
  if (entries.size < required) {
    throw new Error(
      `Dictionary must contain at least ${required} entries (found ${entries.size})`,
    );
  }
  return Array.from(entries.entries()).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
}

export function serializeDictionaryJson(entries) {
  const map = new Map(
    entries instanceof Map ? entries.entries() : (entries ?? []),
  );
  const sortedKeys = Array.from(map.keys()).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const obj = {};
  for (const key of sortedKeys) {
    obj[key] = map.get(key);
  }
  return JSON.stringify(obj);
}

export function parseDictionaryJson(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const entries = Object.entries(parsed);
  if (entries.length === 0) return null;
  const map = new Map();
  for (const [key, translation] of entries) {
    if (!isValidDictionaryKey(key)) return null;
    if (!isValidDictionaryTranslation(translation)) return null;
    map.set(key, translation);
  }
  return map;
}

export function parseBundledDictionaryJson(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  for (const key in parsed) {
    if (Object.hasOwn(parsed, key)) return parsed;
  }
  return null;
}

export function createOfflineDictionary({
  fetchText,
  assetPath = DICTIONARY_ASSET_PATH,
} = {}) {
  let loaded = false;
  let entries = null;
  let loadPromise = null;

  async function load() {
    if (loaded) return entries;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      if (typeof fetchText !== "function") return null;
      try {
        const raw = await fetchText(assetPath);
        return parseBundledDictionaryJson(raw);
      } catch {
        return null;
      }
    })();
    const result = await loadPromise;
    entries = result;
    loaded = true;
    return result;
  }

  async function lookup(rawText) {
    const key = extractDictionaryCandidate(rawText);
    if (!key) return null;
    const dict = await load();
    return readEntry(dict, key);
  }

  return {
    isLoaded: () => loaded,
    load,
    lookup,
  };
}
