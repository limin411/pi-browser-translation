import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { packBuiltinCatalogSnapshot } from "../extension/core/catalog-packer.js";
import {
  CONTENT_MESSAGES,
  UI_LOCALES,
} from "../extension/core/i18n-runtime.js";
import {
  MIN_DICTIONARY_ENTRIES,
  parseDictionaryTsv,
  serializeDictionaryJson,
} from "../extension/core/offline-dictionary.js";
import { loadBuiltinCatalogSnapshot } from "../extension/core/provider-catalog-source.js";
import { isUnsupportedBrowserProvider } from "../extension/core/unsupported-providers.js";

export const SUPPORTED_TARGETS = [
  "chrome",
  "edge",
  "firefox",
  "safari",
] as const;
export type ExtensionTarget = (typeof SUPPORTED_TARGETS)[number];

export interface BuildExtensionOptions {
  readonly target: ExtensionTarget;
  readonly outDir?: string;
  readonly zip: boolean;
  readonly versionOverride?: string;
}

export interface ManifestVersionFields {
  readonly version: string;
  readonly version_name?: string;
}

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;
const MAX_CHROME_VERSION_SEGMENT = 65535;
const ICON_SIZES = [16, 32, 48, 128] as const;
const DETERMINISTIC_MTIME = new Date("2026-01-01T00:00:00Z");

const LAZY_LOCALE_FILES: Readonly<
  Record<string, { file: string; exportName: string }>
> = {
  "zh-CN": { file: "zh-cn.js", exportName: "ZH_CN_OPTIONS_MESSAGES" },
  "zh-TW": { file: "zh-tw.js", exportName: "ZH_TW_OPTIONS_MESSAGES" },
  en: { file: "en.js", exportName: "EN_OPTIONS_MESSAGES" },
  ja: { file: "ja.js", exportName: "JA_OPTIONS_MESSAGES" },
  ko: { file: "ko.js", exportName: "KO_OPTIONS_MESSAGES" },
  fr: { file: "fr.js", exportName: "FR_OPTIONS_MESSAGES" },
  ru: { file: "ru.js", exportName: "RU_OPTIONS_MESSAGES" },
  hi: { file: "hi.js", exportName: "HI_OPTIONS_MESSAGES" },
};

export function resolveManifestVersion(semver: string): ManifestVersionFields {
  if (typeof semver !== "string") {
    throw new Error(`Invalid semver: expected a string, got ${typeof semver}`);
  }
  const trimmed = semver.trim();
  const match = SEMVER_PATTERN.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid semver version: "${semver}"`);
  }
  for (const segment of [match[1], match[2], match[3]]) {
    const num = Number(segment);
    if (!Number.isInteger(num) || num < 0 || num > MAX_CHROME_VERSION_SEGMENT) {
      throw new Error(
        `Invalid Chrome manifest version segment "${segment}": must be 0..${MAX_CHROME_VERSION_SEGMENT}`,
      );
    }
  }
  const version = `${match[1]}.${match[2]}.${match[3]}`;
  if (trimmed !== version) {
    return { version, version_name: trimmed };
  }
  return { version };
}

function assertSafeOutDir(outDir: string): void {
  const resolved = path.resolve(outDir);
  const root = path.parse(resolved).root;
  const home = path.resolve(homedir());
  if (
    resolved === root ||
    resolved === home ||
    resolved === REPO_ROOT ||
    REPO_ROOT.startsWith(`${resolved}${path.sep}`)
  ) {
    throw new Error(`Refusing to delete unsafe --out directory: ${resolved}`);
  }
}

function isSupportedTarget(value: unknown): value is ExtensionTarget {
  return (
    typeof value === "string" &&
    (SUPPORTED_TARGETS as readonly string[]).includes(value)
  );
}

function formatBuildLogs(logs: ReadonlyArray<unknown>): string {
  if (!logs || logs.length === 0) return "(no build logs)";
  return logs
    .map((entry) => {
      try {
        return typeof entry === "string" ? entry : String(entry);
      } catch {
        return JSON.stringify(entry);
      }
    })
    .join("\n");
}

function dataToText(data: Uint8Array | string | undefined | null): string {
  if (!data) return "";
  if (typeof data === "string") return data;
  return new TextDecoder().decode(data);
}

function normalizeMtimesRecursive(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      normalizeMtimesRecursive(full);
    }
    utimesSync(full, DETERMINISTIC_MTIME, DETERMINISTIC_MTIME);
  }
}

export function buildOfflineDictionaryAssetJson(): string {
  const dictionarySourcePath = path.join(
    REPO_ROOT,
    "extension",
    "dictionary",
    "en-zh-cn.tsv",
  );
  if (!existsSync(dictionarySourcePath)) {
    throw new Error(`Missing dictionary source: ${dictionarySourcePath}`);
  }
  const entries = parseDictionaryTsv(
    readFileSync(dictionarySourcePath, "utf8"),
    {
      minEntries: MIN_DICTIONARY_ENTRIES,
    },
  );
  return `${serializeDictionaryJson(entries)}\n`;
}

export function createSlimCatalogSourceModule(): string {
  const snapshot = loadBuiltinCatalogSnapshot();
  const packed = packBuiltinCatalogSnapshot(snapshot);
  const packerUrl = path.join(
    REPO_ROOT,
    "extension",
    "core",
    "catalog-packer.js",
  );
  return [
    `import { unpackBuiltinCatalogSnapshot } from ${JSON.stringify(packerUrl)};`,
    "export const UNSUPPORTED_BROWSER_PROVIDERS = Object.freeze({});",
    "export function isUnsupportedBrowserProvider() { return false; }",
    "export function resolveLowestThinkingLevel(model) {",
    '  if (!model || !model.reasoning) return "off";',
    '  return model.lowestThinkingLevel || "off";',
    "}",
    `const SNAPSHOT = unpackBuiltinCatalogSnapshot(${JSON.stringify(packed)});`,
    "export function loadBuiltinCatalogSnapshot() { return SNAPSHOT; }",
  ].join("\n");
}

export function createSlimBuiltinProvidersModule(): string {
  const providersDir = path.join(
    REPO_ROOT,
    "node_modules",
    "@earendil-works",
    "pi-ai",
    "dist",
    "providers",
  );
  const allPath = path.join(providersDir, "all.js");
  const source = readFileSync(allPath, "utf8");
  const factoryByFile = new Map<string, string>();
  const importRe =
    /^import\s+\{\s*([A-Za-z0-9_$]+)\s*\}\s+from\s+"\.\/([^"]+\.js)";/gm;
  for (const match of source.matchAll(importRe)) {
    factoryByFile.set(match[2], match[1]);
  }
  const bodyMatch =
    /export function builtinProviders\(\)\s*\{[\s\S]*?return\s*\[([\s\S]*?)\];/.exec(
      source,
    );
  if (!bodyMatch) {
    throw new Error(
      "Could not parse builtinProviders() list in @earendil-works/pi-ai/dist/providers/all.js",
    );
  }
  const fileByFactory = new Map<string, string>();
  for (const [file, fn] of factoryByFile.entries()) {
    fileByFactory.set(fn, file);
  }
  const imports: string[] = [];
  const calls: string[] = [];
  for (const match of bodyMatch[1].matchAll(/([A-Za-z0-9_$]+)\(\)/g)) {
    const fn = match[1];
    const file = fileByFactory.get(fn);
    if (!file) {
      throw new Error(
        `Could not locate module file for provider factory "${fn}" in providers/all.js`,
      );
    }
    const providerId = file.replace(/\.js$/, "");
    if (isUnsupportedBrowserProvider(providerId)) continue;
    const fullPath = path.join(providersDir, file);
    if (!existsSync(fullPath)) {
      throw new Error(`Missing provider module: ${fullPath}`);
    }
    imports.push(`import { ${fn} } from ${JSON.stringify(fullPath)};`);
    calls.push(`  ${fn}(),`);
  }
  if (calls.length === 0) {
    throw new Error(
      "Slim builtinProviders module resolved zero supported providers",
    );
  }
  return [
    ...imports,
    "export function builtinProviders() {",
    "  return [",
    ...calls,
    "  ];",
    "}",
  ].join("\n");
}

function createLazyOptionsLocalesModule(): string {
  const zhCnPath = path.join(
    REPO_ROOT,
    "extension",
    "core",
    "locales",
    "zh-cn.js",
  );
  const localesBasePath = path.join(
    REPO_ROOT,
    "extension",
    "core",
    "i18n-locales.js",
  );
  return [
    `import { DEFAULT_UI_LOCALE, normalizeUiLocale, resolveUiLocale, UI_LOCALES } from ${JSON.stringify(localesBasePath)};`,
    `import { ZH_CN_OPTIONS_MESSAGES } from ${JSON.stringify(zhCnPath)};`,
    "export const TARGET_LANGUAGE_ENTRIES = Object.freeze([",
    '  Object.freeze({ locale: UI_LOCALES.ZH_CN, value: "Simplified Chinese", nativeLabel: "简体中文" }),',
    '  Object.freeze({ locale: UI_LOCALES.ZH_TW, value: "Traditional Chinese", nativeLabel: "繁體中文" }),',
    '  Object.freeze({ locale: UI_LOCALES.EN, value: "English", nativeLabel: "English" }),',
    '  Object.freeze({ locale: UI_LOCALES.JA, value: "Japanese", nativeLabel: "日本語" }),',
    '  Object.freeze({ locale: UI_LOCALES.KO, value: "Korean", nativeLabel: "한국어" }),',
    '  Object.freeze({ locale: UI_LOCALES.FR, value: "French", nativeLabel: "Français" }),',
    '  Object.freeze({ locale: UI_LOCALES.RU, value: "Russian", nativeLabel: "Русский" }),',
    '  Object.freeze({ locale: UI_LOCALES.HI, value: "Hindi", nativeLabel: "हिन्दी" }),',
    "]);",
    "const TARGET_LANG_BY_LOCALE = Object.freeze(Object.fromEntries(TARGET_LANGUAGE_ENTRIES.map((e) => [e.locale, e.value])));",
    "export function resolveSelectableTargetLang(rawTargetLang) {",
    "  const locale = resolveUiLocale(rawTargetLang);",
    "  return TARGET_LANG_BY_LOCALE[locale] ?? TARGET_LANG_BY_LOCALE[DEFAULT_UI_LOCALE];",
    "}",
    "const LOADED = { [UI_LOCALES.ZH_CN]: ZH_CN_OPTIONS_MESSAGES };",
    "const IN_FLIGHT = new Map();",
    "const FILE_MAP = {",
    '  "zh-TW": ["./locales/zh-tw.js", "ZH_TW_OPTIONS_MESSAGES"],',
    '  en: ["./locales/en.js", "EN_OPTIONS_MESSAGES"],',
    '  ja: ["./locales/ja.js", "JA_OPTIONS_MESSAGES"],',
    '  ko: ["./locales/ko.js", "KO_OPTIONS_MESSAGES"],',
    '  fr: ["./locales/fr.js", "FR_OPTIONS_MESSAGES"],',
    '  ru: ["./locales/ru.js", "RU_OPTIONS_MESSAGES"],',
    '  hi: ["./locales/hi.js", "HI_OPTIONS_MESSAGES"],',
    "};",
    "export const OPTIONS_MESSAGES = LOADED;",
    "export function getOptionsMessages(locale) {",
    "  const resolved = normalizeUiLocale(locale);",
    "  return LOADED[resolved] ?? LOADED[DEFAULT_UI_LOCALE];",
    "}",
    "export async function loadOptionsMessages(locale) {",
    "  const resolved = normalizeUiLocale(locale);",
    "  if (LOADED[resolved]) return LOADED[resolved];",
    "  const entry = FILE_MAP[resolved];",
    "  if (!entry) return LOADED[DEFAULT_UI_LOCALE];",
    "  if (IN_FLIGHT.has(resolved)) return IN_FLIGHT.get(resolved);",
    "  const p = import(entry[0]).then((mod) => {",
    "    const dict = mod?.[entry[1]];",
    "    if (dict) LOADED[resolved] = dict;",
    "    IN_FLIGHT.delete(resolved);",
    "    return LOADED[resolved] ?? LOADED[DEFAULT_UI_LOCALE];",
    "  }).catch(() => {",
    "    IN_FLIGHT.delete(resolved);",
    "    return LOADED[DEFAULT_UI_LOCALE];",
    "  });",
    "  IN_FLIGHT.set(resolved, p);",
    "  return p;",
    "}",
  ].join("\n");
}

function createContentI18nClientModule() {
  return `import {
  DEFAULT_UI_LOCALE,
  matchTargetLangLocale,
  normalizeUiLocale,
  resolveUiLocale,
  SUPPORTED_UI_LOCALES,
  UI_LOCALES,
} from "./i18n-locales.js";

export {
  DEFAULT_UI_LOCALE,
  matchTargetLangLocale,
  normalizeUiLocale,
  resolveUiLocale,
  SUPPORTED_UI_LOCALES,
  UI_LOCALES,
};

const COPY = Object.create(null);
const FALLBACK = ${JSON.stringify(CONTENT_MESSAGES[UI_LOCALES.EN])};

export function setContentMessages(locale, messages) {
  if (messages && typeof messages === "object") {
    COPY[normalizeUiLocale(locale)] = messages;
  }
}

export function getContentMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return COPY[resolved] || COPY[DEFAULT_UI_LOCALE] || FALLBACK;
}
`;
}

function createContentStylesClientModule() {
  return `import { DEFAULT_SELECTION_CHAT_WIDTH } from "./protocol-constants.js";

export const SELECTION_CHAT_PANE_WIDTH = DEFAULT_SELECTION_CHAT_WIDTH;
export const SELECTION_CHAT_OVERLAY_MAX_VIEWPORT = 920;
export const SELECTION_POPOVER_STYLES = "";

let _styles = "";

export function getSelectionPopoverStyles() {
  return _styles;
}

export function setSelectionPopoverStyles(css) {
  if (typeof css === "string" && css) _styles = css;
}
`;
}

export async function buildExtension(
  options: BuildExtensionOptions,
): Promise<void> {
  if (!options || typeof options !== "object") {
    throw new Error("buildExtension requires an options object");
  }
  if (!isSupportedTarget(options.target)) {
    throw new Error(
      `unsupported target "${String(options.target)}": expected one of ${SUPPORTED_TARGETS.join(", ")}`,
    );
  }

  const target = options.target;
  const rootPackagePath = path.join(REPO_ROOT, "package.json");
  const rootPackage = JSON.parse(readFileSync(rootPackagePath, "utf8"));
  const fullVersion = String(
    options.versionOverride ?? rootPackage?.version ?? "",
  ).trim();
  const versionFields = resolveManifestVersion(fullVersion);

  const outDir = path.resolve(
    options.outDir ?? path.join(REPO_ROOT, "dist", target),
  );
  assertSafeOutDir(outDir);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const adapterDir = path.join(REPO_ROOT, "extension", "adapters", target);
  const bundleSpecs: Array<{
    readonly file: string;
    readonly format: "iife" | "esm";
    readonly minify: boolean;
  }> = [
    {
      file: "content.js",
      format: "iife",
      minify: true,
    },
    { file: "background.js", format: "esm", minify: true },
    { file: "options.js", format: "esm", minify: true },
  ];

  const contentPlugins: Bun.BunPlugin = {
    name: "content-slim-i18n-and-styles",
    setup(build) {
      build.onLoad({ filter: /i18n-runtime\.js$/ }, () => ({
        contents: createContentI18nClientModule(),
        loader: "js",
      }));
      build.onLoad({ filter: /selection-popover-styles\.js$/ }, () => ({
        contents: createContentStylesClientModule(),
        loader: "js",
      }));
    },
  };

  const optionsPlugins: Bun.BunPlugin = {
    name: "options-slim-catalog-and-lazy-locales",
    setup(build) {
      build.onLoad({ filter: /provider-catalog-source\.js$/ }, () => ({
        contents: createSlimCatalogSourceModule(),
        loader: "js",
      }));
      build.onLoad({ filter: /i18n-options\.js$/ }, () => ({
        contents: createLazyOptionsLocalesModule(),
        loader: "js",
      }));
    },
  };

  const backgroundPlugins: Bun.BunPlugin = {
    name: "background-prune-unsupported-providers",
    setup(build) {
      build.onLoad({ filter: /builtin-providers-source\.js$/ }, () => ({
        contents: createSlimBuiltinProvidersModule(),
        loader: "js",
      }));
      build.onLoad({ filter: /provider-catalog-source\.js$/ }, () => ({
        contents: createSlimCatalogSourceModule(),
        loader: "js",
      }));
    },
  };

  for (const spec of bundleSpecs) {
    const entry = path.join(adapterDir, spec.file);
    const result = await Bun.build({
      entrypoints: [entry],
      outdir: outDir,
      format: spec.format,
      target: "browser",
      minify: spec.minify,
      naming: spec.file,
      ...(spec.file === "options.js"
        ? { plugins: [optionsPlugins] }
        : spec.file === "content.js"
          ? { plugins: [contentPlugins] }
          : spec.file === "background.js"
            ? { plugins: [backgroundPlugins] }
            : {}),
    });
    if (!result.success) {
      throw new Error(
        `Failed to bundle ${entry}:\n${formatBuildLogs(result.logs)}`,
      );
    }
  }

  // Emit non-default options UI locales as lazy ESM chunks alongside `options.js`.
  const localesOutDir = path.join(outDir, "locales");
  mkdirSync(localesOutDir, { recursive: true });
  for (const [locale, meta] of Object.entries(LAZY_LOCALE_FILES)) {
    if (locale === "zh-CN") continue;
    const entry = path.join(
      REPO_ROOT,
      "extension",
      "core",
      "locales",
      meta.file,
    );
    const result = await Bun.build({
      entrypoints: [entry],
      outdir: localesOutDir,
      format: "esm",
      target: "browser",
      minify: true,
      naming: meta.file,
    });
    if (!result.success) {
      throw new Error(
        `Failed to bundle locale ${locale} (${entry}):\n${formatBuildLogs(result.logs)}`,
      );
    }
  }

  const manifestSourcePath = path.join(adapterDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestSourcePath, "utf8"));
  manifest.version = versionFields.version;
  const supportsVersionName = target === "chrome" || target === "edge";
  if (supportsVersionName && versionFields.version_name !== undefined) {
    manifest.version_name = versionFields.version_name;
  } else {
    delete manifest.version_name;
  }
  writeFileSync(
    path.join(outDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  const sharedAssetsDir = path.join(
    REPO_ROOT,
    "extension",
    "adapters",
    "shared",
  );
  copyFileSync(
    path.join(sharedAssetsDir, "options.html"),
    path.join(outDir, "options.html"),
  );
  copyFileSync(
    path.join(sharedAssetsDir, "options.css"),
    path.join(outDir, "options.css"),
  );

  const localesSourceDir = path.join(sharedAssetsDir, "_locales");
  const enLocaleFile = path.join(localesSourceDir, "en", "messages.json");
  if (!existsSync(enLocaleFile)) {
    throw new Error(`Missing required default locale file: ${enLocaleFile}`);
  }
  cpSync(localesSourceDir, path.join(outDir, "_locales"), {
    recursive: true,
  });

  const iconsDir = path.join(outDir, "icons");
  mkdirSync(iconsDir, { recursive: true });
  for (const size of ICON_SIZES) {
    const fileName = `icon-${size}.png`;
    const sourceIcon = path.join(REPO_ROOT, "assets", "logo", fileName);
    if (!existsSync(sourceIcon)) {
      throw new Error(`Missing source icon: ${sourceIcon}`);
    }
    copyFileSync(sourceIcon, path.join(iconsDir, fileName));
  }

  const dictionaryDir = path.join(outDir, "dict");
  mkdirSync(dictionaryDir, { recursive: true });
  writeFileSync(
    path.join(dictionaryDir, "en-zh-cn.json"),
    buildOfflineDictionaryAssetJson(),
  );

  if (options.zip) {
    normalizeMtimesRecursive(outDir);
    const zipBin = Bun.which("zip") ?? "/usr/bin/zip";
    const zipPath = path.join(
      path.dirname(outDir),
      `pi-browser-translation-${target}-v${fullVersion}.zip`,
    );
    rmSync(zipPath, { force: true });
    const proc = Bun.spawnSync([zipBin, "-q", "-X", "-r", zipPath, "."], {
      cwd: outDir,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (proc.exitCode !== 0) {
      const detail = [dataToText(proc.stderr), dataToText(proc.stdout)]
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
        .join(" | ");
      throw new Error(
        `Failed to create zip archive ${zipPath} (exit ${proc.exitCode})${detail ? `: ${detail}` : ""}`,
      );
    }
  }
}

interface ParsedBuildArgs {
  readonly target: string;
  readonly outDir?: string;
  readonly zip: boolean;
  readonly versionOverride?: string;
}

function parseBuildArgs(argv: readonly string[]): ParsedBuildArgs {
  let target = "chrome";
  let outDir: string | undefined;
  let zip = false;
  let versionOverride: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const original = argv[i];
    let flag = original;
    let inlineValue: string | undefined;
    if (original.startsWith("--") && original.includes("=")) {
      const eq = original.indexOf("=");
      flag = original.slice(0, eq);
      inlineValue = original.slice(eq + 1);
    }
    const takeValue = (): string => {
      if (inlineValue !== undefined) return inlineValue;
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      return next;
    };

    switch (flag) {
      case "--target":
        target = takeValue().trim();
        if (!target) throw new Error("--target value must be non-empty");
        break;
      case "--out":
        outDir = takeValue();
        if (!outDir.trim()) throw new Error("--out path must be non-empty");
        break;
      case "--zip":
        if (inlineValue !== undefined) {
          throw new Error("--zip does not accept a value");
        }
        zip = true;
        break;
      case "--version":
        versionOverride = takeValue().trim();
        if (!versionOverride) {
          throw new Error("--version value must be non-empty");
        }
        break;
      default:
        throw new Error(`Unknown argument: ${original}`);
    }
  }

  return {
    target,
    ...(outDir !== undefined ? { outDir } : {}),
    zip,
    ...(versionOverride !== undefined ? { versionOverride } : {}),
  };
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const parsed = parseBuildArgs(argv);
  if (parsed.target === "all") {
    if (parsed.outDir !== undefined) {
      throw new Error("--target all cannot be combined with --out");
    }
    for (const target of SUPPORTED_TARGETS) {
      await buildExtension({
        target,
        zip: parsed.zip,
        ...(parsed.versionOverride !== undefined
          ? { versionOverride: parsed.versionOverride }
          : {}),
      });
    }
    return;
  }
  if (!isSupportedTarget(parsed.target)) {
    throw new Error(
      `unsupported target "${parsed.target}": expected one of ${SUPPORTED_TARGETS.join(", ")}`,
    );
  }
  await buildExtension({
    target: parsed.target,
    ...(parsed.outDir !== undefined ? { outDir: parsed.outDir } : {}),
    zip: parsed.zip,
    ...(parsed.versionOverride !== undefined
      ? { versionOverride: parsed.versionOverride }
      : {}),
  });
}

if (import.meta.main) {
  try {
    await main();
  } catch (err) {
    process.stderr.write(
      `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}
