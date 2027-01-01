import { describe, expect, test } from "bun:test";
import {
  createOfflineDictionary,
  DICTIONARY_ASSET_PATH,
  extractDictionaryCandidate,
  lookupDictionary,
  MIN_DICTIONARY_ENTRIES,
  normalizeLookupKey,
  parseBundledDictionaryJson,
  parseDictionaryJson,
  parseDictionaryTsv,
  serializeDictionaryJson,
} from "../extension/core/offline-dictionary.js";

const repoDictionaryFile = new URL(
  "../extension/dictionary/en-zh-cn.tsv",
  import.meta.url,
);

describe("offline dictionary fast path", () => {
  test("normalizes strict single English words and strips surrounding punctuation/whitespace", () => {
    expect(normalizeLookupKey("  Settings  ")).toBe("settings");
    expect(normalizeLookupKey("Settings,")).toBe("settings");
    expect(normalizeLookupKey("  (Home!)  ")).toBe("home");
    expect(normalizeLookupKey("Docs.")).toBe("docs");
    expect(normalizeLookupKey("DON'T")).toBe("");
    expect(normalizeLookupKey("well-known")).toBe("");
    expect(normalizeLookupKey("two words")).toBe("");
    expect(normalizeLookupKey("123")).toBe("");
    expect(normalizeLookupKey("设置")).toBe("");
    expect(normalizeLookupKey("")).toBe("");
    expect(normalizeLookupKey(123 as any)).toBe("");
  });

  test("extracts candidates from plain tokens and single nested inline-wrapper chains only", () => {
    expect(extractDictionaryCandidate("Settings")).toBe("settings");
    expect(extractDictionaryCandidate("<i0>Docs</i0>")).toBe("docs");
    expect(extractDictionaryCandidate("<i0><i1>Docs</i1></i0>")).toBe("docs");
    expect(extractDictionaryCandidate("<i0>docs,</i0>")).toBe("docs");

    for (const rejected of [
      "<i0>Home</i0><i1>Page</i1>",
      "<i0>Home</i0> text",
      "<i0>Home</i0> <i1>Docs</i1>",
      "<c0>api</c0>",
      "<c0>api</c0>",
      "<v0/>",
      "Home <v0/>",
      "<i0>Docs",
      "<i0><i1>Docs</i0></i1>",
      "<i0><i1>Docs</i1></i0><i2>More</i2>",
      "<span>Docs</span>",
      "<i0>Two words</i0>",
    ]) {
      expect(extractDictionaryCandidate(rejected)).toBe("");
    }
  });

  test("looks up curated EN→zh-CN entries with case-insensitive, punctuation-trimmed keys and no lemmatization", () => {
    const entries = new Map([
      ["settings", "设置"],
      ["docs", "文档"],
      ["api", "接口"],
      ["home", "首页"],
    ]);
    expect(lookupDictionary("Settings", entries)).toBe("设置");
    expect(lookupDictionary("  settings! ", entries)).toBe("设置");
    expect(lookupDictionary("<i0>Docs</i0>", entries)).toBe("文档");
    expect(lookupDictionary("API", entries)).toBe("接口");
    expect(lookupDictionary("unknownword", entries)).toBeNull();
    expect(lookupDictionary("setting", entries)).toBeNull();
    expect(lookupDictionary("two words", entries)).toBeNull();
    expect(lookupDictionary("", entries)).toBeNull();
  });

  test("parseDictionaryTsv validates keys/translations/duplicates/minimum count and sorts deterministically", () => {
    const source = ["# comment line", "", "zebra\t斑马", "apple\t苹果"].join(
      "\n",
    );
    expect(parseDictionaryTsv(source, { minEntries: 2 })).toEqual([
      ["apple", "苹果"],
      ["zebra", "斑马"],
    ]);

    expect(() =>
      parseDictionaryTsv("apple\t苹果\napple\t苹果", { minEntries: 1 }),
    ).toThrow(/duplicate/i);
    expect(() => parseDictionaryTsv("Apple\t苹果", { minEntries: 1 })).toThrow(
      /key/i,
    );
    expect(() =>
      parseDictionaryTsv("two words\t两个词", { minEntries: 1 }),
    ).toThrow(/key/i);
    expect(() => parseDictionaryTsv("apple\t", { minEntries: 1 })).toThrow(
      /translation/i,
    );
    expect(() => parseDictionaryTsv("apple\tapple", { minEntries: 1 })).toThrow(
      /translation/i,
    );
    expect(() =>
      parseDictionaryTsv("apple\t<b>苹果</b>", { minEntries: 1 }),
    ).toThrow(/translation/i);
    expect(() =>
      parseDictionaryTsv("apple\t苹果；梨", { minEntries: 1 }),
    ).toThrow(/translation/i);
    expect(() =>
      parseDictionaryTsv("apple\t苹果;梨", { minEntries: 1 }),
    ).toThrow(/translation/i);
    expect(() =>
      parseDictionaryTsv("apple\t苹果\nzebra\t斑马", { minEntries: 3 }),
    ).toThrow(/at least 3/i);
  });

  test("repository dictionary source is valid, sorted, and covers the expanded vocabulary", async () => {
    const source = await Bun.file(repoDictionaryFile).text();
    const entries = parseDictionaryTsv(source, {
      minEntries: MIN_DICTIONARY_ENTRIES,
    });
    expect(MIN_DICTIONARY_ENTRIES).toBe(5000);
    expect(entries.length).toBeGreaterThanOrEqual(79000);
    expect(
      entries.every(([key], i) => i === 0 || entries[i - 1][0] < key),
    ).toBe(true);
    const map = new Map(entries);
    expect(map.get("settings")).toBe("设置");
    expect(map.get("docs")).toBe("文档");
    expect(map.get("breadcrumbs")).toContain("面包屑");
    expect(map.get("sidebar")).toBe("侧边栏");
    expect(map.get("outline")).toBe("大纲");
    expect(map.get("management")).toBe("管理");
    expect(map.get("translations")).toBe("翻译");
    expect(map.get("running")).toBe("运行中");
    expect(map.get("apples")).toBe("苹果");
    expect(map.get("translated")).toBe("已翻译");
    expect(map.get("right")).toBe("右边");
    expect(map.get("set")).toBe("设置");
    expect(map.get("natural")).toBe("自然的");
    expect(map.get("pushed")).toBe("已推送");
    expect(map.get("platform")).toBe("平台");
    expect(map.get("aah")).toBe("啊");
    expect(map.get("shoplifted")).toBe("在商店偷窃");
    expect(map.get("unknownword")).toBeUndefined();
    const invalid = entries.filter(
      ([key, value]) =>
        !/^[a-z]+$/.test(key) ||
        typeof value !== "string" ||
        value.length > 20 ||
        !/[\u4e00-\u9fff]/.test(value) ||
        /[A-Za-z()[\]{}<>；;]/.test(value) ||
        /的(?:变形|过去式|过去分词|复数|第三人称)/.test(value),
    );
    expect(invalid).toEqual([]);

    // The TSV source must round-trip through the shipped JSON storage format.
    const serialized = serializeDictionaryJson(entries);
    const parsed = parseDictionaryJson(serialized);
    expect(parsed?.size).toBe(entries.length);
    expect(parsed?.get("settings")).toBe("设置");
    expect(parsed?.get("management")).toBe("管理");
    expect(parsed?.get("translated")).toBe("已翻译");
  });

  test("JSON serialization is deterministic and parsing rejects malformed assets", () => {
    const entries: Array<[string, string]> = [
      ["zebra", "斑马"],
      ["apple", "苹果"],
    ];
    const json = serializeDictionaryJson(entries);
    expect(json).toBe('{"apple":"苹果","zebra":"斑马"}');
    const parsed = parseDictionaryJson(json);
    expect(parsed?.get("apple")).toBe("苹果");
    expect(parsed?.get("zebra")).toBe("斑马");
    expect(parseDictionaryJson("not json")).toBeNull();
    expect(parseDictionaryJson("[]")).toBeNull();
    expect(parseDictionaryJson('{"Apple":"苹果"}')).toBeNull();
    expect(parseDictionaryJson('{"apple":"apple"}')).toBeNull();
    expect(parseDictionaryJson('{"apple":"<b>苹果</b>"}')).toBeNull();
    expect(parseDictionaryJson('{"apple":"苹果；梨"}')).toBeNull();
    expect(parseDictionaryJson("{}")).toBeNull();
  });

  test("loader is lazy, memoized, falls back on fetch/parse failure, and skips fetching for non-word text", async () => {
    let fetchCount = 0;
    const dictionary = createOfflineDictionary({
      fetchText: async (path: string) => {
        fetchCount += 1;
        expect(path).toBe(DICTIONARY_ASSET_PATH);
        return JSON.stringify({ settings: "设置", docs: "文档" });
      },
    });

    expect(fetchCount).toBe(0);
    expect(dictionary.isLoaded()).toBe(false);
    expect(await dictionary.lookup("two words")).toBeNull();
    expect(fetchCount).toBe(0);
    expect(await dictionary.lookup("unknownword")).toBeNull();
    expect(fetchCount).toBe(1);
    expect(dictionary.isLoaded()).toBe(true);
    expect(await dictionary.lookup("Settings")).toBe("设置");
    expect(await dictionary.lookup("<i0>Docs</i0>")).toBe("文档");
    expect(fetchCount).toBe(1);

    let failingFetchCount = 0;
    const failing = createOfflineDictionary({
      fetchText: async () => {
        failingFetchCount += 1;
        throw new Error("missing asset");
      },
    });
    expect(await failing.lookup("settings")).toBeNull();
    expect(await failing.lookup("settings")).toBeNull();
    expect(failingFetchCount).toBe(1);

    const badAsset = createOfflineDictionary({
      fetchText: async () => "{bad json",
    });
    expect(await badAsset.lookup("settings")).toBeNull();

    const noFetch = createOfflineDictionary();
    expect(await noFetch.lookup("settings")).toBeNull();
  });

  test("fast bundled dictionary loader validates top-level shape, blocks prototype keys, and matches strict lookups", async () => {
    expect(parseBundledDictionaryJson("not json")).toBeNull();
    expect(parseBundledDictionaryJson("[]")).toBeNull();
    expect(parseBundledDictionaryJson("{}")).toBeNull();
    expect(parseBundledDictionaryJson('"text"')).toBeNull();

    const json = JSON.stringify({
      settings: "设置",
      docs: "文档",
      management: "管理",
    });
    const strictMap = parseDictionaryJson(json)!;
    const fastDict = createOfflineDictionary({
      fetchText: async () => json,
    });
    for (const [key, expected] of strictMap.entries()) {
      expect(await fastDict.lookup(key)).toBe(expected);
    }
    expect(await fastDict.lookup("constructor")).toBeNull();
    expect(await fastDict.lookup("toString")).toBeNull();
    expect(await fastDict.lookup("hasOwnProperty")).toBeNull();
  });
});
