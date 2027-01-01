import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  packBuiltinCatalogSnapshot,
  unpackBuiltinCatalogSnapshot,
} from "../extension/core/catalog-packer.js";
import { loadBuiltinCatalogSnapshot } from "../extension/core/provider-catalog-source.js";
import {
  resolveManifestVersion,
  SUPPORTED_TARGETS,
} from "../scripts/build-extension.ts";
import {
  buildConverterArgs,
  buildXcodeBuildArgs,
  DEFAULT_SAFARI_APP_NAME,
  DEFAULT_SAFARI_BUNDLE_ID,
  normalizeBundleIdentifierText,
  parseSafariAppArgs,
} from "../scripts/build-safari-app.ts";
import {
  buildDockerBuildArgs,
  buildDockerCreateArgs,
  buildDockerImageTag,
  extractSshTarget,
  isRemoteDockerHost,
  parseQaDockerArgs,
  SUPPORTED_QA_BROWSERS,
  SUPPORTED_QA_MODES,
} from "../scripts/qa-docker.ts";

const repoRoot = path.resolve(import.meta.dir, "..");

function walkFiles(root: string): string[] {
  if (!existsSync(root)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function scanFiles(
  root: string,
  pattern: RegExp,
): Array<{ file: string; matches: string[] }> {
  const offenders: Array<{ file: string; matches: string[] }> = [];
  for (const file of walkFiles(root)) {
    const content = readFileSync(file, "utf8");
    const matches = content.match(new RegExp(pattern.source, pattern.flags));
    if (matches && matches.length > 0) {
      offenders.push({ file: path.relative(repoRoot, file), matches });
    }
  }
  return offenders;
}

function dataToText(data: Uint8Array | string | undefined | null): string {
  if (!data) return "";
  if (typeof data === "string") return data;
  return new TextDecoder().decode(data);
}

function runBuildCli(args: readonly string[]) {
  const proc = Bun.spawnSync(
    [
      process.execPath,
      path.join(repoRoot, "scripts", "build-extension.ts"),
      ...args,
    ],
    {
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  return {
    exitCode: proc.exitCode,
    stdout: dataToText(proc.stdout),
    stderr: dataToText(proc.stderr),
  };
}

describe("static boundaries, Chrome MV3 pi-ai build, and doc link checks", () => {
  test("static boundaries: zero chrome/browser globals in extension/core, zero hardcoded home/LAN paths, zero unsafe HTML/eval sinks, zero local bridge remnants", () => {
    const coreOffenders = scanFiles(
      path.join(repoRoot, "extension", "core"),
      /\b(?:chrome|browser)\.|globalThis\.(?:chrome|browser)\b|globalThis\[["'](?:chrome|browser)["']\]|\btypeof\s+(?:chrome|browser)\b|=\s*(?:chrome|browser)\b/,
    );
    expect(coreOffenders).toEqual([]);

    // Ensure renderer never imports from selection-popover (layer inversion).
    const rendererSrc = readFileSync(
      path.join(repoRoot, "extension", "core", "renderer.js"),
      "utf8",
    );
    expect(rendererSrc).not.toContain("./selection-popover.js");

    // Ensure zero circular relative imports across extension/core/**/*.js.
    const coreDir = path.join(repoRoot, "extension", "core");
    const coreFiles = walkFiles(coreDir).filter((file) => file.endsWith(".js"));
    const graph = new Map<string, string[]>();
    const importRe = /from\s+["'](\.[^"']+\.js)["']/g;
    for (const file of coreFiles) {
      const src = readFileSync(file, "utf8");
      const deps: string[] = [];
      for (const match of src.matchAll(importRe)) {
        deps.push(path.resolve(path.dirname(file), match[1]));
      }
      graph.set(file, deps);
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const cycles: string[] = [];
    const visit = (node: string, stack: string[]) => {
      if (visiting.has(node)) {
        const start = stack.indexOf(node);
        cycles.push(
          [...stack.slice(start), node]
            .map((p) => path.relative(coreDir, p))
            .join(" -> "),
        );
        return;
      }
      if (visited.has(node)) return;
      visiting.add(node);
      stack.push(node);
      for (const dep of graph.get(node) ?? []) {
        if (graph.has(dep)) visit(dep, stack);
      }
      stack.pop();
      visiting.delete(node);
      visited.add(node);
    };
    for (const file of coreFiles) visit(file, []);
    expect(cycles).toEqual([]);

    // Ensure background bundle prunes unsupported provider drivers and model tables.
    const builtChromeBg = path.join(
      repoRoot,
      "dist",
      "chrome",
      "background.js",
    );
    if (existsSync(builtChromeBg)) {
      const bgText = readFileSync(builtChromeBg, "utf8");
      expect(bgText).not.toContain("bedrock-runtime");
      expect(bgText).not.toContain("bedrock-converse-stream");
      expect(bgText).not.toContain("amazon.nova-lite-v1:0");
      expect(bgText).not.toContain("IMAGE_MODELS");
      expect(bgText).not.toContain("CLASSIFIER_MODELS");
    }

    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    expect(typeof packageJson.dependencies?.["@earendil-works/pi-ai"]).toBe(
      "string",
    );
    expect(existsSync(path.join(repoRoot, "bridge"))).toBe(false);
    expect(
      existsSync(path.join(repoRoot, "scripts", "install-launchd.ts")),
    ).toBe(false);
    expect(existsSync(path.join(repoRoot, "docs", "tasks"))).toBe(false);

    const forbiddenHomePattern = new RegExp(
      "(?:/" +
        "Users/|/home/[A-Za-z0-9._-]+/|C:\\\\Users\\\\|\\b192\\.168\\.\\d{1,3}\\.\\d{1,3}\\b|\\b10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\b|\\b172\\.(?:1[6-9]|2\\d|3[0-1])\\.\\d{1,3}\\.\\d{1,3}\\b)",
    );
    const homeOffenders = [
      "extension",
      "scripts",
      "tests",
      "docs",
      ".github",
      "docker",
    ]
      .map((dir) => path.join(repoRoot, dir))
      .flatMap((root) => scanFiles(root, forbiddenHomePattern));
    for (const rootDoc of [
      "AGENTS.md",
      "README.md",
      "README.zh-CN.md",
      "README.zh-TW.md",
      "README.ja.md",
      "README.ko.md",
      "README.fr.md",
      "README.ru.md",
      "README.hi.md",
      "CHANGELOG.md",
      "CONTRIBUTING.md",
      "SECURITY.md",
      "PRIVACY.md",
      "LICENSE",
      path.join("assets", "logo", "README.md"),
    ]) {
      const fullPath = path.join(repoRoot, rootDoc);
      if (existsSync(fullPath)) {
        const content = readFileSync(fullPath, "utf8");
        const matches = content.match(forbiddenHomePattern);
        if (matches && matches.length > 0) {
          homeOffenders.push({ file: rootDoc, matches });
        }
      }
    }
    expect(homeOffenders).toEqual([]);

    const productionRoots = ["extension", "scripts"].map((dir) =>
      path.join(repoRoot, dir),
    );
    const htmlSinkOffenders = productionRoots.flatMap((root) =>
      scanFiles(
        root,
        /\b(?:innerHTML|outerHTML|insertAdjacentHTML|DOMParser|setHTMLUnsafe|createContextualFragment|srcdoc|eval)\b|\bdocument\.write(?:ln)?\b|\bnew\s+Function\b/,
      ),
    );
    expect(htmlSinkOffenders).toEqual([]);
  });

  test("catalog-packer preserves full parity with loadBuiltinCatalogSnapshot including per-model api overrides", () => {
    const original = loadBuiltinCatalogSnapshot() as any;
    const packed = packBuiltinCatalogSnapshot(original);
    const unpacked = unpackBuiltinCatalogSnapshot(packed) as any;
    expect(unpacked.generatedAt).toBe(original.generatedAt);
    expect(unpacked.providers.length).toBe(original.providers.length);
    for (let i = 0; i < original.providers.length; i += 1) {
      expect(unpacked.providers[i].id).toBe(original.providers[i].id);
      expect(unpacked.providers[i].defaultApi).toBe(
        original.providers[i].defaultApi,
      );
      expect(unpacked.providers[i].defaultBaseUrl).toBe(
        original.providers[i].defaultBaseUrl,
      );
      expect(unpacked.providers[i].models).toEqual(
        original.providers[i].models,
      );
    }
  });

  test("Chrome MV3 build bundles @earendil-works/pi-ai cleanly, injects SemVer manifest, copies root assets/logo icons, and produces valid --zip", async () => {
    expect(SUPPORTED_TARGETS).toEqual(["chrome", "edge", "firefox", "safari"]);
    expect(resolveManifestVersion("0.1.0")).toEqual({ version: "0.1.0" });
    expect(resolveManifestVersion("0.2.0-rc.1")).toEqual({
      version: "0.2.0",
      version_name: "0.2.0-rc.1",
    });
    expect(() => resolveManifestVersion("not-a-semver")).toThrow();
    expect(() => resolveManifestVersion("01.0.0")).toThrow();
    expect(() => resolveManifestVersion("65536.0.0")).toThrow();

    const unsafeBuild = runBuildCli(["--target", "chrome", "--out", repoRoot]);
    expect(unsafeBuild.exitCode).toBe(1);

    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pi-build-direct-"));

    try {
      const outDir = path.join(tempRoot, "chrome-default");
      const defaultBuild = runBuildCli(["--target", "chrome", "--out", outDir]);
      expect(defaultBuild.exitCode).toBe(0);

      const chromeLocales = [
        "en",
        "zh_CN",
        "zh_TW",
        "ja",
        "ko",
        "fr",
        "ru",
        "hi",
      ];
      for (const relative of [
        "manifest.json",
        "background.js",
        "content.js",
        "options.html",
        "options.css",
        "options.js",
        "icons/icon-16.png",
        "icons/icon-32.png",
        "icons/icon-48.png",
        "icons/icon-128.png",
        ...chromeLocales.map((loc) => `_locales/${loc}/messages.json`),
      ]) {
        expect(existsSync(path.join(outDir, relative))).toBe(true);
      }

      for (const loc of chromeLocales) {
        const messages = JSON.parse(
          readFileSync(
            path.join(outDir, "_locales", loc, "messages.json"),
            "utf8",
          ),
        );
        expect(messages.extDescription?.message?.trim().length).toBeGreaterThan(
          0,
        );
        expect(messages.actionTitle?.message?.trim().length).toBeGreaterThan(0);
      }

      for (const size of [16, 32, 48, 128]) {
        const builtIcon = readFileSync(
          path.join(outDir, "icons", `icon-${size}.png`),
        );
        const sourceIcon = readFileSync(
          path.join(repoRoot, "assets", "logo", `icon-${size}.png`),
        );
        expect(Buffer.compare(builtIcon, sourceIcon)).toBe(0);
      }

      const manifest = JSON.parse(
        readFileSync(path.join(outDir, "manifest.json"), "utf8"),
      );
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.name).toBe("Pi Browser Translation");
      expect(manifest.default_locale).toBe("en");
      expect(manifest.description).toBe("__MSG_extDescription__");
      expect(manifest.action?.default_title).toBe("__MSG_actionTitle__");
      expect(manifest.version).toBe(packageJson.version);
      expect(manifest.version_name).toBeUndefined();
      expect(manifest.permissions).toEqual([
        "storage",
        "activeTab",
        "contextMenus",
      ]);
      expect(manifest.host_permissions).toEqual([
        "https://*/*",
        "http://127.0.0.1/*",
        "http://localhost/*",
        "http://[::1]/*",
      ]);
      expect("commands" in manifest).toBe(false);

      // content.js must stay lightweight IIFE with no top-level imports/exports and zero options/error/background-adapter bloat.
      const contentJs = readFileSync(path.join(outDir, "content.js"), "utf8");
      expect(/^\s*(import|export)\b/m.test(contentJs)).toBe(false);
      expect(Buffer.byteLength(contentJs, "utf8")).toBeLessThan(100_000);
      expect(contentJs).not.toContain("OPTIONS_MESSAGES");
      expect(contentJs).not.toContain("STUDY_SECTION_LABELS");
      expect(contentJs).not.toContain("ERROR_TEMPLATES");
      expect(contentJs).not.toContain("VALIDATION_ERROR_TEMPLATES");
      expect(contentJs).not.toContain("CHROME_UI_MESSAGES");
      expect(contentJs).not.toContain("TARGET_LANGUAGE_ENTRIES");
      expect(contentJs).not.toContain("CUSTOM_THINKING_MODES");
      expect(contentJs).not.toContain("PROVIDER_CATALOG");
      expect(contentJs).not.toContain("chromeApi?.contextMenus");
      expect(contentJs).not.toContain("openOptionsPage");
      expect(contentJs).not.toContain("onActionClicked");
      expect(contentJs).not.toContain("apiKey");
      expect(contentJs).not.toContain("ttsApiKey");
      expect(contentJs).not.toContain("ttsBaseUrl");
      expect(contentJs).not.toContain("speechSynthesis");
      expect(contentJs).not.toContain("SpeechSynthesisUtterance");
      expect(contentJs).not.toContain("createWebExtensionPermissions");
      expect(contentJs).not.toContain("permissions.request");
      expect(contentJs).not.toContain("@keyframes pi-s-spin");

      // options.js must ship only the slimmed catalog snapshot + lazy locale chunks and zero runtime SDK.
      const optionsJs = readFileSync(path.join(outDir, "options.js"), "utf8");
      expect(Buffer.byteLength(optionsJs, "utf8")).toBeLessThan(260_000);
      expect(optionsJs).not.toContain("amazon-bedrock");
      expect(optionsJs).not.toContain("openai-codex");
      expect(optionsJs).not.toContain("speechSynthesis");
      expect(optionsJs).not.toContain("createPiAiTranslator");
      expect(optionsJs).not.toContain("segments_json");
      for (const localeFile of [
        "zh-tw.js",
        "en.js",
        "ja.js",
        "ko.js",
        "fr.js",
        "ru.js",
        "hi.js",
      ]) {
        expect(existsSync(path.join(outDir, "locales", localeFile))).toBe(true);
      }

      // background.js must stay within budget and have zero static/direct node: imports.
      const backgroundJs = readFileSync(
        path.join(outDir, "background.js"),
        "utf8",
      );
      expect(Buffer.byteLength(backgroundJs, "utf8")).toBeLessThan(3_000_000);
      expect(
        /\bfrom\s*["']node:[^"']+["']|\bimport\s+["']node:[^"']+["']|\bimport\s*\(\s*"node:[^"]+"\s*\)|\brequire\s*\(\s*["']node:[^"']+["']\s*\)/.test(
          backgroundJs,
        ),
      ).toBe(false);
      expect(backgroundJs).not.toContain("speechSynthesis");
      expect(backgroundJs).not.toContain("OPTIONS_MESSAGES");

      const prereleaseOutDir = path.join(tempRoot, "chrome-rc");
      const prereleaseBuild = runBuildCli([
        "--target",
        "chrome",
        "--version",
        "0.2.0-rc.1",
        "--zip",
        "--out",
        prereleaseOutDir,
      ]);
      expect(prereleaseBuild.exitCode).toBe(0);
      const prereleaseManifest = JSON.parse(
        readFileSync(path.join(prereleaseOutDir, "manifest.json"), "utf8"),
      );
      expect(prereleaseManifest.version).toBe("0.2.0");
      expect(prereleaseManifest.version_name).toBe("0.2.0-rc.1");

      const zipPath = path.join(
        path.dirname(prereleaseOutDir),
        "pi-browser-translation-chrome-v0.2.0-rc.1.zip",
      );
      expect(existsSync(zipPath)).toBe(true);
      const unzipBin = Bun.which("unzip") ?? "/usr/bin/unzip";
      const unzipResult = Bun.spawnSync([unzipBin, "-l", zipPath], {
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(unzipResult.exitCode).toBe(0);
      const listing = dataToText(unzipResult.stdout);
      expect(listing).toContain("manifest.json");
      expect(listing).toContain("background.js");
      expect(listing).toContain("options.css");
      expect(listing).toContain("icons/icon-128.png");
      expect(listing).toContain("_locales/en/messages.json");
      expect(listing).toContain("_locales/hi/messages.json");

      const unknownTarget = runBuildCli([
        "--target",
        "opera",
        "--out",
        path.join(tempRoot, "opera"),
      ]);
      expect(unknownTarget.exitCode).toBe(1);

      const dryRun = await Bun.build({
        entrypoints: [path.join(repoRoot, "scripts", "build-extension.ts")],
        target: "bun",
      });
      expect(dryRun.success).toBe(true);

      const checkDryRun = await Bun.build({
        entrypoints: [path.join(repoRoot, "scripts", "check-models.ts")],
        target: "bun",
      });
      expect(checkDryRun.success).toBe(true);

      for (const repoFile of [
        "AGENTS.md",
        "LICENSE",
        "PRIVACY.md",
        "CONTRIBUTING.md",
        "SECURITY.md",
        "biome.json",
        ".editorconfig",
        "docs/ARCHITECTURE.md",
        ".github/dependabot.yml",
        ".github/workflows/ci.yml",
        ".github/workflows/check-pi-ai-updates.yml",
        ".github/workflows/release.yml",
        ".github/PULL_REQUEST_TEMPLATE.md",
        ".github/ISSUE_TEMPLATE/config.yml",
        ".github/ISSUE_TEMPLATE/bug_report.yml",
        ".github/ISSUE_TEMPLATE/feature_request.yml",
        ".github/ISSUE_TEMPLATE/provider_request.yml",
      ]) {
        expect(existsSync(path.join(repoRoot, repoFile))).toBe(true);
      }
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("four-target WebExtension build pipeline builds chrome, edge, firefox, and safari with per-target manifests, assets, and strict bundle boundaries", () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    const expectedLocales = [
      "en",
      "zh_CN",
      "zh_TW",
      "ja",
      "ko",
      "fr",
      "ru",
      "hi",
    ];
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pi-build-targets-"));
    const dictionaryAssets = new Map<string, string>();

    try {
      const allWithOut = runBuildCli([
        "--target",
        "all",
        "--out",
        path.join(tempRoot, "all-out"),
      ]);
      expect(allWithOut.exitCode).toBe(1);
      expect(allWithOut.stderr).toContain("--target all");
      expect(allWithOut.stderr).toContain("--out");

      const allBuild = runBuildCli(["--target", "all"]);
      expect(allBuild.exitCode).toBe(0);

      for (const target of SUPPORTED_TARGETS) {
        const outDir = path.join(repoRoot, "dist", target);
        for (const relative of [
          "manifest.json",
          "background.js",
          "content.js",
          "options.html",
          "options.css",
          "options.js",
          "dict/en-zh-cn.json",
          "icons/icon-16.png",
          "icons/icon-32.png",
          "icons/icon-48.png",
          "icons/icon-128.png",
          ...expectedLocales.map((loc) => `_locales/${loc}/messages.json`),
        ]) {
          expect(existsSync(path.join(outDir, relative))).toBe(true);
        }

        const dictionaryRaw = readFileSync(
          path.join(outDir, "dict", "en-zh-cn.json"),
          "utf8",
        );
        dictionaryAssets.set(target, dictionaryRaw);
        expect(Buffer.byteLength(dictionaryRaw, "utf8")).toBeLessThan(
          4_000_000,
        );
        const dictionary = JSON.parse(dictionaryRaw);
        const dictionaryKeys = Object.keys(dictionary);
        expect(dictionaryKeys.length).toBeGreaterThanOrEqual(79000);
        expect(
          dictionaryKeys.every(
            (key, index) => index === 0 || dictionaryKeys[index - 1] < key,
          ),
        ).toBe(true);
        expect(dictionary.settings).toBe("设置");
        expect(dictionary.docs).toBe("文档");
        expect(dictionary.breadcrumbs).toContain("面包屑");
        expect(dictionary.sidebar).toBe("侧边栏");
        expect(dictionary.outline).toBe("大纲");
        expect(dictionary.management).toBe("管理");
        expect(dictionary.translations).toBe("翻译");
        expect(dictionary.apples).toBe("苹果");
        expect(dictionary.translated).toBe("已翻译");
        expect(dictionary.running).toBe("运行中");
        expect(dictionary.right).toBe("右边");
        expect(dictionary.aah).toBe("啊");
        expect(dictionary.pushed).toBe("已推送");
        expect(
          Object.values(dictionary).every(
            (value) => typeof value === "string" && !/[；;]/.test(value),
          ),
        ).toBe(true);
        expect(existsSync(path.join(outDir, "dictionary"))).toBe(false);

        for (const loc of expectedLocales) {
          const messages = JSON.parse(
            readFileSync(
              path.join(outDir, "_locales", loc, "messages.json"),
              "utf8",
            ),
          );
          expect(
            messages.extDescription?.message?.trim().length,
          ).toBeGreaterThan(0);
          expect(messages.actionTitle?.message?.trim().length).toBeGreaterThan(
            0,
          );
        }

        for (const size of [16, 32, 48, 128]) {
          const builtIcon = readFileSync(
            path.join(outDir, "icons", `icon-${size}.png`),
          );
          const sourceIcon = readFileSync(
            path.join(repoRoot, "assets", "logo", `icon-${size}.png`),
          );
          expect(Buffer.compare(builtIcon, sourceIcon)).toBe(0);
        }

        const manifest = JSON.parse(
          readFileSync(path.join(outDir, "manifest.json"), "utf8"),
        );
        expect(manifest.manifest_version).toBe(3);
        expect(manifest.name).toBe("Pi Browser Translation");
        expect(manifest.default_locale).toBe("en");
        expect(manifest.description).toBe("__MSG_extDescription__");
        expect(manifest.action?.default_title).toBe("__MSG_actionTitle__");
        expect(manifest.version).toBe(packageJson.version);
        expect(manifest.version_name).toBeUndefined();
        expect("version_name" in manifest).toBe(false);
        expect(manifest.permissions).toEqual([
          "storage",
          "activeTab",
          "contextMenus",
        ]);
        expect(manifest.host_permissions).toEqual([
          "https://*/*",
          "http://127.0.0.1/*",
          "http://localhost/*",
          "http://[::1]/*",
        ]);
        expect(manifest.options_ui).toEqual({
          page: "options.html",
          open_in_tab: true,
        });
        expect(manifest.content_scripts).toEqual([
          {
            matches: ["http://*/*", "https://*/*"],
            js: ["content.js"],
            run_at: "document_idle",
          },
        ]);
        expect("commands" in manifest).toBe(false);

        if (target === "firefox") {
          expect(manifest.background).toEqual({
            scripts: ["background.js"],
            type: "module",
          });
          expect(manifest.background.service_worker).toBeUndefined();
          expect(manifest.browser_specific_settings).toEqual({
            gecko: {
              id: "pi-browser-translation@limin411.github.io",
              strict_min_version: "140.0",
              data_collection_permissions: { required: ["none"] },
            },
          });
        } else {
          expect(manifest.background).toEqual({
            service_worker: "background.js",
            type: "module",
          });
          expect(manifest.background.scripts).toBeUndefined();
          expect(manifest.browser_specific_settings).toBeUndefined();
        }

        const contentJs = readFileSync(path.join(outDir, "content.js"), "utf8");
        expect(/^\s*(import|export)\b/m.test(contentJs)).toBe(false);
        expect(Buffer.byteLength(contentJs, "utf8")).toBeLessThan(100_000);
        for (const forbidden of [
          "OPTIONS_MESSAGES",
          "STUDY_SECTION_LABELS",
          "ERROR_TEMPLATES",
          "VALIDATION_ERROR_TEMPLATES",
          "CHROME_UI_MESSAGES",
          "TARGET_LANGUAGE_ENTRIES",
          "CUSTOM_THINKING_MODES",
          "PROVIDER_CATALOG",
          "contextMenus",
          "openOptionsPage",
          "onActionClicked",
          "createWebExtensionPermissions",
          "permissions.request",
          "tabs",
          "apiKey",
          "ttsApiKey",
          "ttsBaseUrl",
          "speechSynthesis",
          "SpeechSynthesisUtterance",
          "@keyframes pi-s-spin",
        ]) {
          expect(contentJs).not.toContain(forbidden);
        }

        const optionsJs = readFileSync(path.join(outDir, "options.js"), "utf8");
        expect(Buffer.byteLength(optionsJs, "utf8")).toBeLessThan(260_000);
        for (const forbidden of [
          "amazon-bedrock",
          "openai-codex",
          "speechSynthesis",
          "createPiAiTranslator",
          "segments_json",
        ]) {
          expect(optionsJs).not.toContain(forbidden);
        }
        for (const localeFile of [
          "zh-tw.js",
          "en.js",
          "ja.js",
          "ko.js",
          "fr.js",
          "ru.js",
          "hi.js",
        ]) {
          expect(existsSync(path.join(outDir, "locales", localeFile))).toBe(
            true,
          );
        }

        const backgroundJs = readFileSync(
          path.join(outDir, "background.js"),
          "utf8",
        );
        expect(Buffer.byteLength(backgroundJs, "utf8")).toBeLessThan(3_000_000);
        expect(
          /\bfrom\s*["']node:[^"']+["']|\bimport\s+["']node:[^"']+["']|\bimport\s*\(\s*"node:[^"]+"\s*\)|\brequire\s*\(\s*["']node:[^"']+["']\s*\)/.test(
            backgroundJs,
          ),
        ).toBe(false);
        expect(backgroundJs).not.toContain("speechSynthesis");
        expect(backgroundJs).not.toContain("OPTIONS_MESSAGES");

        const rcOutDir = path.join(tempRoot, `${target}-rc`);
        const rcBuild = runBuildCli([
          "--target",
          target,
          "--version",
          "0.2.0-rc.1",
          "--zip",
          "--out",
          rcOutDir,
        ]);
        expect(rcBuild.exitCode).toBe(0);
        const rcManifest = JSON.parse(
          readFileSync(path.join(rcOutDir, "manifest.json"), "utf8"),
        );
        expect(rcManifest.version).toBe("0.2.0");
        if (target === "chrome" || target === "edge") {
          expect(rcManifest.version_name).toBe("0.2.0-rc.1");
        } else {
          expect(rcManifest.version_name).toBeUndefined();
          expect("version_name" in rcManifest).toBe(false);
        }

        const zipPath = path.join(
          path.dirname(rcOutDir),
          `pi-browser-translation-${target}-v0.2.0-rc.1.zip`,
        );
        expect(existsSync(zipPath)).toBe(true);
        const unzipBin = Bun.which("unzip") ?? "/usr/bin/unzip";
        const listingResult = Bun.spawnSync([unzipBin, "-l", zipPath], {
          stdout: "pipe",
          stderr: "pipe",
        });
        expect(listingResult.exitCode).toBe(0);
        const listing = dataToText(listingResult.stdout);
        for (const entry of [
          "manifest.json",
          "background.js",
          "content.js",
          "options.html",
          "options.css",
          "icons/icon-128.png",
          "_locales/en/messages.json",
          "_locales/hi/messages.json",
          "locales/ja.js",
          "dict/en-zh-cn.json",
        ]) {
          expect(listing).toContain(entry);
        }
        const zipManifestResult = Bun.spawnSync(
          [unzipBin, "-p", zipPath, "manifest.json"],
          { stdout: "pipe", stderr: "pipe" },
        );
        expect(zipManifestResult.exitCode).toBe(0);
        const zipManifest = JSON.parse(dataToText(zipManifestResult.stdout));
        expect(zipManifest.version).toBe("0.2.0");
        if (target === "chrome" || target === "edge") {
          expect(zipManifest.version_name).toBe("0.2.0-rc.1");
        } else {
          expect("version_name" in zipManifest).toBe(false);
        }
      }
      expect(new Set(dictionaryAssets.values()).size).toBe(1);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("Safari app packager parses CLI args, builds exact converter/xcodebuild invocations, and dry-run bundles cleanly", async () => {
    expect(DEFAULT_SAFARI_APP_NAME).toBe("Pi Browser Translation");
    expect(DEFAULT_SAFARI_BUNDLE_ID).toBe(
      "io.github.limin411.pi-browser-translation",
    );

    expect(parseSafariAppArgs([])).toEqual({
      appName: "Pi Browser Translation",
      bundleId: "io.github.limin411.pi-browser-translation",
      build: false,
      rebuildExtension: false,
    });
    expect(
      parseSafariAppArgs([
        "--extension",
        "custom/ext",
        "--out",
        "custom/out",
        "--app-name",
        "My Safari App",
        "--bundle-id",
        "com.example.safari",
        "--build",
        "--rebuild-extension",
        "--version",
        "0.4.0-rc.1",
      ]),
    ).toEqual({
      extensionDir: "custom/ext",
      outDir: "custom/out",
      appName: "My Safari App",
      bundleId: "com.example.safari",
      build: true,
      rebuildExtension: true,
      versionOverride: "0.4.0-rc.1",
    });
    expect(
      parseSafariAppArgs(["--out=dist/custom-app", "--app-name=Inline App"]),
    ).toEqual({
      outDir: "dist/custom-app",
      appName: "Inline App",
      bundleId: "io.github.limin411.pi-browser-translation",
      build: false,
      rebuildExtension: false,
    });
    expect(() => parseSafariAppArgs(["--unknown"])).toThrow(
      /Unknown argument/i,
    );
    expect(() => parseSafariAppArgs(["--out"])).toThrow(/Missing value/i);
    expect(() => parseSafariAppArgs(["--out", "   "])).toThrow(/non-empty/i);
    expect(() => parseSafariAppArgs(["--extension", ""])).toThrow(/non-empty/i);
    expect(() => parseSafariAppArgs(["--app-name", " "])).toThrow(/non-empty/i);
    expect(() => parseSafariAppArgs(["--bundle-id", ""])).toThrow(/non-empty/i);
    expect(() => parseSafariAppArgs(["--version", " "])).toThrow(/non-empty/i);
    expect(() => parseSafariAppArgs(["--build=true"])).toThrow(
      /does not accept a value/i,
    );
    expect(() => parseSafariAppArgs(["--rebuild-extension=1"])).toThrow(
      /does not accept a value/i,
    );

    const converterArgs = buildConverterArgs({
      extensionDir: "dist/safari",
      outDir: "dist/safari-app",
      appName: "Pi Browser Translation",
      bundleId: "io.github.limin411.pi-browser-translation",
    });
    expect(converterArgs).toEqual([
      "dist/safari",
      "--project-location",
      "dist/safari-app",
      "--app-name",
      "Pi Browser Translation",
      "--bundle-identifier",
      "io.github.limin411.pi-browser-translation",
      "--swift",
      "--macos-only",
      "--copy-resources",
      "--no-open",
      "--no-prompt",
      "--force",
    ]);
    expect(converterArgs).toContain("--macos-only");
    expect(
      converterArgs[converterArgs.indexOf("--bundle-identifier") + 1],
    ).toBe("io.github.limin411.pi-browser-translation");

    const projectPath =
      "dist/safari-app/Pi Browser Translation/Pi Browser Translation.xcodeproj";
    const xcodeArgs = buildXcodeBuildArgs({
      projectPath,
      appName: "Pi Browser Translation",
      buildProductsDir: "dist/safari-app/build",
    });
    expect(xcodeArgs).toEqual([
      "-project",
      projectPath,
      "-scheme",
      "Pi Browser Translation",
      "-configuration",
      "Release",
      "CODE_SIGNING_ALLOWED=NO",
      "CODE_SIGNING_REQUIRED=NO",
      "SYMROOT=dist/safari-app/build",
      "build",
    ]);
    expect(xcodeArgs).toContain("CODE_SIGNING_ALLOWED=NO");
    expect(xcodeArgs).toContain("CODE_SIGNING_REQUIRED=NO");

    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    expect(packageJson.scripts["build:safari:app"]).toBe(
      "bun run scripts/build-safari-app.ts",
    );

    const safariDryRun = await Bun.build({
      entrypoints: [path.join(repoRoot, "scripts", "build-safari-app.ts")],
      target: "bun",
    });
    expect(safariDryRun.success).toBe(true);
  });

  test("Safari bundle identifier normalization rewrites only matching identifiers while preserving suffixes", () => {
    const bundleId = "io.github.limin411.pi-browser-translation";

    expect(
      normalizeBundleIdentifierText(
        `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.Pi-Browser-Translation",`,
        bundleId,
      ),
    ).toEqual({
      content: `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.pi-browser-translation",`,
      changed: true,
    });

    expect(
      normalizeBundleIdentifierText(
        "PRODUCT_BUNDLE_IDENTIFIER = io.github.limin411.Pi-Browser-Translation.Extension;",
        bundleId,
      ),
    ).toEqual({
      content:
        "PRODUCT_BUNDLE_IDENTIFIER = io.github.limin411.pi-browser-translation.Extension;",
      changed: true,
    });

    expect(
      normalizeBundleIdentifierText(
        `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.Pi-Browser-Translation.Tests",`,
        bundleId,
      ),
    ).toEqual({
      content: `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.pi-browser-translation.Tests",`,
      changed: true,
    });

    const alreadyNormalized = [
      `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.pi-browser-translation",`,
      `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.pi-browser-translation.Extension",`,
      "PRODUCT_BUNDLE_IDENTIFIER = io.github.limin411.pi-browser-translation.Tests;",
    ].join("\n");
    expect(normalizeBundleIdentifierText(alreadyNormalized, bundleId)).toEqual({
      content: alreadyNormalized,
      changed: false,
    });

    const unrelated = [
      `"PRODUCT_BUNDLE_IDENTIFIER": "com.example.Other-App",`,
      `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.pi-browser-translation-extra",`,
      "PRODUCT_BUNDLE_IDENTIFIER = com.example.Other-App.Extension;",
    ].join("\n");
    expect(normalizeBundleIdentifierText(unrelated, bundleId)).toEqual({
      content: unrelated,
      changed: false,
    });

    expect(
      normalizeBundleIdentifierText(
        [
          `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.Pi-Browser-Translation.Extension",`,
          `"PRODUCT_BUNDLE_IDENTIFIER": "com.example.Unrelated",`,
        ].join("\n"),
        bundleId,
      ),
    ).toEqual({
      content: [
        `"PRODUCT_BUNDLE_IDENTIFIER": "io.github.limin411.pi-browser-translation.Extension",`,
        `"PRODUCT_BUNDLE_IDENTIFIER": "com.example.Unrelated",`,
      ].join("\n"),
      changed: true,
    });
  });

  test("Docker QA orchestrator parses args, detects remote DOCKER_HOST targets, and builds docker commands deterministically", () => {
    expect(SUPPORTED_QA_BROWSERS).toEqual(["firefox", "edge"]);
    expect(SUPPORTED_QA_MODES).toEqual(["headless", "vnc"]);

    expect(parseQaDockerArgs(["--browser", "firefox"])).toEqual({
      browser: "firefox",
      mode: "headless",
      port: 6080,
      noBuild: false,
      commandArgs: [],
    });
    expect(
      parseQaDockerArgs([
        "--browser=edge",
        "--mode=vnc",
        "--port",
        "6081",
        "--no-build",
        "--docker-host",
        "ssh://user@example.com:2222",
      ]),
    ).toEqual({
      browser: "edge",
      mode: "vnc",
      port: 6081,
      noBuild: true,
      dockerHost: "ssh://user@example.com:2222",
      commandArgs: [],
    });
    expect(
      parseQaDockerArgs([
        "--browser",
        "firefox",
        "--mode",
        "headless",
        "--",
        "bun",
        "test",
        "--watch",
      ]),
    ).toEqual({
      browser: "firefox",
      mode: "headless",
      port: 6080,
      noBuild: false,
      commandArgs: ["bun", "test", "--watch"],
    });
    expect(parseQaDockerArgs(["--browser", "firefox", "--"])).toEqual({
      browser: "firefox",
      mode: "headless",
      port: 6080,
      noBuild: false,
      commandArgs: [],
    });

    expect(() => parseQaDockerArgs([])).toThrow(/--browser/i);
    expect(() => parseQaDockerArgs(["--browser", "chrome"])).toThrow(
      /firefox|edge/i,
    );
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--mode", "gui"]),
    ).toThrow(/headless|vnc/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--port", "0"]),
    ).toThrow(/port/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--port", "65536"]),
    ).toThrow(/port/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--port", "12.5"]),
    ).toThrow(/port/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--port", "abc"]),
    ).toThrow(/port/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--no-build=true"]),
    ).toThrow(/does not accept a value/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--docker-host", " "]),
    ).toThrow(/non-empty/i);
    expect(() => parseQaDockerArgs(["--browser"])).toThrow(/Missing value/i);
    expect(() =>
      parseQaDockerArgs(["--browser", "firefox", "--unknown"]),
    ).toThrow(/Unknown argument/i);
    expect(() => parseQaDockerArgs(["firefox"])).toThrow(/Unknown argument/i);

    expect(isRemoteDockerHost("ssh://user@example.com")).toBe(true);
    expect(isRemoteDockerHost("tcp://127.0.0.1:2375")).toBe(true);
    expect(isRemoteDockerHost("http://127.0.0.1:2375")).toBe(true);
    expect(isRemoteDockerHost("https://docker.example.com")).toBe(true);
    expect(isRemoteDockerHost("")).toBe(false);
    expect(isRemoteDockerHost("   ")).toBe(false);
    expect(isRemoteDockerHost("unix:///var/run/docker.sock")).toBe(false);
    expect(isRemoteDockerHost("npipe://./pipe/docker_engine")).toBe(false);

    expect(
      extractSshTarget("ssh://git@example.com:2222/project/repo.git"),
    ).toBe("-p 2222 git@example.com");
    expect(extractSshTarget("ssh://git@example.com")).toBe("git@example.com");
    expect(extractSshTarget("ssh://example.com:2200")).toBe(
      "-p 2200 example.com",
    );
    expect(extractSshTarget("tcp://127.0.0.1:2375")).toBeNull();
    expect(extractSshTarget("unix:///var/run/docker.sock")).toBeNull();
    expect(extractSshTarget("")).toBeNull();
    expect(extractSshTarget("ssh://")).toBeNull();

    expect(buildDockerImageTag("firefox")).toBe(
      "pi-browser-translation-qa-firefox:local",
    );
    expect(buildDockerImageTag("edge")).toBe(
      "pi-browser-translation-qa-edge:local",
    );

    expect(
      buildDockerBuildArgs({
        browser: "firefox",
        dockerfilePath: "docker/Dockerfile.firefox",
        contextDir: "docker",
      }),
    ).toEqual([
      "build",
      "-f",
      "docker/Dockerfile.firefox",
      "-t",
      "pi-browser-translation-qa-firefox:local",
      "docker",
    ]);
    expect(
      buildDockerBuildArgs({
        browser: "edge",
        dockerfilePath: "docker/Dockerfile.edge",
        contextDir: "docker",
      }),
    ).toEqual([
      "build",
      "--platform",
      "linux/amd64",
      "-f",
      "docker/Dockerfile.edge",
      "-t",
      "pi-browser-translation-qa-edge:local",
      "docker",
    ]);

    const firefoxTag = buildDockerImageTag("firefox");
    const edgeTag = buildDockerImageTag("edge");
    expect(
      buildDockerCreateArgs({
        browser: "firefox",
        mode: "headless",
        port: 6080,
        tag: firefoxTag,
        commandArgs: [],
      }),
    ).toEqual(["create", "--init", "--shm-size=2g", firefoxTag, "headless"]);
    expect(
      buildDockerCreateArgs({
        browser: "edge",
        mode: "headless",
        port: 6080,
        tag: edgeTag,
        commandArgs: ["bun", "test", "tests/browser-dom.test.ts"],
      }),
    ).toEqual([
      "create",
      "--init",
      "--shm-size=2g",
      "--platform",
      "linux/amd64",
      edgeTag,
      "headless",
      "bun",
      "test",
      "tests/browser-dom.test.ts",
    ]);
    expect(
      buildDockerCreateArgs({
        browser: "firefox",
        mode: "vnc",
        port: 6081,
        tag: firefoxTag,
        commandArgs: [],
      }),
    ).toEqual([
      "create",
      "--init",
      "--shm-size=2g",
      "-i",
      "-p",
      "127.0.0.1:6081:6080",
      firefoxTag,
      "vnc",
    ]);
  });

  test("Docker QA assets, package scripts, and orchestrator bundle are present", async () => {
    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    expect(packageJson.scripts["qa:firefox"]).toBe(
      "bun run scripts/qa-docker.ts --browser firefox --mode headless",
    );
    expect(packageJson.scripts["qa:firefox:vnc"]).toBe(
      "bun run scripts/qa-docker.ts --browser firefox --mode vnc",
    );
    expect(packageJson.scripts["qa:edge"]).toBe(
      "bun run scripts/qa-docker.ts --browser edge --mode headless",
    );
    expect(packageJson.scripts["qa:edge:vnc"]).toBe(
      "bun run scripts/qa-docker.ts --browser edge --mode vnc",
    );

    for (const repoFile of [
      "docker/Dockerfile.firefox",
      "docker/Dockerfile.edge",
      "docker/entrypoint.sh",
      ".dockerignore",
    ]) {
      expect(existsSync(path.join(repoRoot, repoFile))).toBe(true);
    }

    const qaDryRun = await Bun.build({
      entrypoints: [path.join(repoRoot, "scripts", "qa-docker.ts")],
      target: "bun",
    });
    expect(qaDryRun.success).toBe(true);
  });

  test("all active Markdown relative links resolve to existing files", () => {
    const markdownFiles = new Set<string>();
    const addMarkdownFile = (relativePath: string) => {
      const fullPath = path.join(repoRoot, relativePath);
      if (existsSync(fullPath)) markdownFiles.add(fullPath);
    };

    addMarkdownFile("AGENTS.md");
    addMarkdownFile("README.md");
    addMarkdownFile("README.zh-CN.md");
    addMarkdownFile("README.zh-TW.md");
    addMarkdownFile("README.ja.md");
    addMarkdownFile("README.ko.md");
    addMarkdownFile("README.fr.md");
    addMarkdownFile("README.ru.md");
    addMarkdownFile("README.hi.md");
    addMarkdownFile("CHANGELOG.md");
    addMarkdownFile("CONTRIBUTING.md");
    addMarkdownFile("SECURITY.md");
    addMarkdownFile("PRIVACY.md");
    addMarkdownFile(path.join("assets", "logo", "README.md"));
    addMarkdownFile(path.join("docs", "ARCHITECTURE.md"));
    addMarkdownFile(path.join("docs", "ROADMAP.md"));
    addMarkdownFile(path.join("docs", "plans", "v0.5.0.md"));
    addMarkdownFile(path.join("docs", "plans", "v0.6.0.md"));
    addMarkdownFile(path.join("extension", "dictionary", "README.md"));

    const brokenLinks: string[] = [];
    let checkedLinkCount = 0;

    for (const mdFile of markdownFiles) {
      const sourceLabel = path.relative(repoRoot, mdFile);
      const content = readFileSync(mdFile, "utf8");
      const targets = extractMarkdownLinkTargets(content);

      for (const rawTarget of targets) {
        const lower = rawTarget.trim().toLowerCase();
        if (
          lower.startsWith("http://") ||
          lower.startsWith("https://") ||
          lower.startsWith("mailto:") ||
          lower.startsWith("tel:") ||
          lower.startsWith("data:") ||
          lower.startsWith("chrome://") ||
          lower.startsWith("//") ||
          lower.startsWith("#")
        ) {
          continue;
        }
        const withoutQuery = rawTarget.split("#")[0].split("?")[0];
        if (!withoutQuery) continue;

        let decoded: string;
        try {
          decoded = decodeURIComponent(withoutQuery);
        } catch {
          brokenLinks.push(`[${sourceLabel} -> ${rawTarget}]`);
          continue;
        }

        checkedLinkCount += 1;
        const resolved = path.resolve(path.dirname(mdFile), decoded);
        if (!existsSync(resolved)) {
          brokenLinks.push(`[${sourceLabel} -> ${rawTarget}]`);
        }
      }
    }

    expect(brokenLinks).toEqual([]);
    expect(markdownFiles.size).toBeGreaterThanOrEqual(5);
    expect(checkedLinkCount).toBeGreaterThanOrEqual(10);
  });
});

function stripFencedCodeBlocks(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let fenceChar: "`" | "~" | null = null;
  let fenceLength = 0;
  for (const line of lines) {
    const trimmed = line.trimStart();
    if (fenceChar === null) {
      const open = /^(`{3,}|~{3,})/.exec(trimmed);
      if (open) {
        fenceChar = open[1][0] as "`" | "~";
        fenceLength = open[1].length;
        kept.push("");
        continue;
      }
      kept.push(line);
    } else {
      if (new RegExp(`^\\s*${fenceChar}{${fenceLength},}\\s*$`).test(line)) {
        fenceChar = null;
        fenceLength = 0;
      }
      kept.push("");
    }
  }
  return kept.join("\n");
}

function stripInlineCodeSpans(text: string): string {
  return text.replace(/`+[^`]*`+/g, (m) => m.replace(/[^\n]/g, " "));
}

function extractMarkdownLinkTargets(markdown: string): string[] {
  const cleaned = stripInlineCodeSpans(stripFencedCodeBlocks(markdown));
  const targets: string[] = [];
  const regex = /!?\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of cleaned.matchAll(regex)) {
    let raw = match[1].trim();
    if (raw.startsWith("<") && raw.includes(">")) {
      raw = raw.slice(1, raw.indexOf(">")).trim();
    } else {
      raw = raw.split(/\s+/)[0];
    }
    if (raw) targets.push(raw);
  }
  return targets;
}
