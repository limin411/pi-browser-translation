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
    const homeOffenders = ["extension", "scripts", "tests", "docs", ".github"]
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
    expect(SUPPORTED_TARGETS).toEqual(["chrome"]);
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
        "firefox",
        "--out",
        path.join(tempRoot, "firefox"),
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
