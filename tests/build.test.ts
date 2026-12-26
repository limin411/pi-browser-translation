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

describe("static boundaries, Chrome MV3 build, and doc link checks (W05, W08, W10)", () => {
  test("W05: enforces zero chrome/browser globals in extension/core, zero third-party deps, zero hardcoded user home paths, and zero unsafe HTML sinks", () => {
    const coreOffenders = scanFiles(
      path.join(repoRoot, "extension", "core"),
      /\b(chrome|browser)\./,
    );
    expect(coreOffenders).toEqual([]);

    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    expect(Object.keys(packageJson.dependencies ?? {}).length).toBe(0);
    expect(Object.keys(packageJson.devDependencies ?? {}).length).toBe(0);
    expect(existsSync(path.join(repoRoot, "node_modules"))).toBe(false);

    // Build the forbidden absolute home marker dynamically so this test file
    // itself never embeds the literal path.
    const forbiddenHomePattern = new RegExp("/" + "Users/");
    const homeScanRoots = [
      "bridge",
      "extension",
      "scripts",
      "tests",
    ].map((dir) => path.join(repoRoot, dir));
    const homeOffenders = homeScanRoots.flatMap((root) =>
      scanFiles(root, forbiddenHomePattern),
    );
    expect(homeOffenders).toEqual([]);

    const productionRoots = ["bridge", "extension", "scripts"].map((dir) =>
      path.join(repoRoot, dir),
    );
    const htmlSinkOffenders = productionRoots.flatMap((root) =>
      scanFiles(root, /\b(innerHTML|outerHTML|insertAdjacentHTML)\b/),
    );
    expect(htmlSinkOffenders).toEqual([]);

    const modelOffenders = productionRoots.flatMap((root) =>
      scanFiles(root, /(MiniMax-M3\.1-Flash|DeepSeek-Flash)/),
    );
    expect(modelOffenders).toEqual([]);
  });

  test("W08: builds dist/chrome with SemVer manifest injection, root assets/logo icons, --zip archive, and Bun.build dry-run graph checks", async () => {
    expect(SUPPORTED_TARGETS).toEqual(["chrome"]);
    expect(resolveManifestVersion("0.1.0")).toEqual({ version: "0.1.0" });
    expect(resolveManifestVersion("0.2.0-rc.1")).toEqual({
      version: "0.2.0",
      version_name: "0.2.0-rc.1",
    });
    expect(() => resolveManifestVersion("not-a-semver")).toThrow();

    const packageJson = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    );
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pi-build-w08-"));

    try {
      const outDir = path.join(tempRoot, "chrome-default");
      const defaultBuild = runBuildCli([
        "--target",
        "chrome",
        "--out",
        outDir,
      ]);
      expect(defaultBuild.exitCode).toBe(0);

      const expectedFiles = [
        "manifest.json",
        "background.js",
        "content.js",
        "options.html",
        "options.js",
        "icons/icon-16.png",
        "icons/icon-32.png",
        "icons/icon-48.png",
        "icons/icon-128.png",
      ];
      for (const relative of expectedFiles) {
        expect(existsSync(path.join(outDir, relative))).toBe(true);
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
      const expectedIconMap = {
        16: "icons/icon-16.png",
        32: "icons/icon-32.png",
        48: "icons/icon-48.png",
        128: "icons/icon-128.png",
      };
      expect(manifest.manifest_version).toBe(3);
      expect(manifest.version).toBe(packageJson.version);
      expect(manifest.version_name).toBeUndefined();
      expect(manifest.icons).toEqual(expectedIconMap);
      expect(manifest.action.default_icon).toEqual(expectedIconMap);
      expect(manifest.permissions).toEqual([
        "storage",
        "activeTab",
        "contextMenus",
      ]);
      expect(manifest.host_permissions).toEqual(["http://127.0.0.1/*"]);
      expect("commands" in manifest).toBe(false);

      const contentJs = readFileSync(
        path.join(outDir, "content.js"),
        "utf8",
      );
      expect(/^\s*(import|export)\b/m.test(contentJs)).toBe(false);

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
        readFileSync(
          path.join(prereleaseOutDir, "manifest.json"),
          "utf8",
        ),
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
      expect(listing).toContain("icons/icon-128.png");

      const unknownTarget = runBuildCli([
        "--target",
        "firefox",
        "--out",
        path.join(tempRoot, "firefox"),
      ]);
      expect(unknownTarget.exitCode).toBe(1);
      expect(unknownTarget.stderr.toLowerCase()).toContain(
        "unsupported target",
      );

      const dryRunEntries = [
        "bridge/server.ts",
        "scripts/build-extension.ts",
        "scripts/install-launchd.ts",
      ];
      for (const relative of dryRunEntries) {
        const result = await Bun.build({
          entrypoints: [path.join(repoRoot, relative)],
          target: "bun",
        });
        if (!result.success) {
          throw new Error(
            `Bun.build dry-run failed for ${relative}:\n${result.logs
              .map((log) => String(log))
              .join("\n")}`,
          );
        }
        expect(result.success).toBe(true);
      }
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("W10: verifies all relative Markdown links resolve to existing files", () => {
    const markdownFiles = new Set<string>();
    const addMarkdownFile = (relativePath: string) => {
      const fullPath = path.join(repoRoot, relativePath);
      if (existsSync(fullPath)) markdownFiles.add(fullPath);
    };

    addMarkdownFile("README.md");
    addMarkdownFile("CHANGELOG.md");
    addMarkdownFile(path.join("assets", "logo", "README.md"));
    addMarkdownFile(path.join("docs", "tasks", "README.md"));
    addMarkdownFile(path.join("docs", "ROADMAP.md"));
    for (const file of walkFiles(
      path.join(repoRoot, "docs", "tasks", "activate", "2026-12-26-init"),
    )) {
      if (file.endsWith(".md")) markdownFiles.add(file);
    }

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

        const withoutFragment = rawTarget.split("#")[0];
        const withoutQuery = withoutFragment.split("?")[0];
        if (!withoutQuery) continue;

        let decodedTarget: string;
        try {
          decodedTarget = decodeURIComponent(withoutQuery);
        } catch {
          brokenLinks.push(`[${sourceLabel} -> ${rawTarget}] (invalid URI encoding)`);
          continue;
        }

        checkedLinkCount += 1;
        const resolvedTarget = path.resolve(path.dirname(mdFile), decodedTarget);
        if (!existsSync(resolvedTarget)) {
          brokenLinks.push(`[${sourceLabel} -> ${rawTarget}]`);
        }
      }
    }

    expect(brokenLinks).toEqual([]);
    expect(markdownFiles.size).toBeGreaterThan(10);
    expect(checkedLinkCount).toBeGreaterThan(20);
  });
});

function stripFencedCodeBlocks(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let fenceChar: "`" | "~" | null = null;
  let fenceLength = 0;

  for (const line of lines) {
    const trimmedStart = line.trimStart();
    if (fenceChar === null) {
      const openMatch = /^(`{3,}|~{3,})/.exec(trimmedStart);
      if (openMatch) {
        fenceChar = openMatch[1][0] as "`" | "~";
        fenceLength = openMatch[1].length;
        kept.push("");
        continue;
      }
      kept.push(line);
    } else {
      const closePattern = new RegExp(
        `^\\s*${fenceChar === "`" ? "`" : "~"}{${fenceLength},}\\s*$`,
      );
      if (closePattern.test(line)) {
        fenceChar = null;
        fenceLength = 0;
      }
      kept.push("");
    }
  }

  return kept.join("\n");
}

function stripInlineCodeSpans(text: string): string {
  let result = "";
  let index = 0;

  while (index < text.length) {
    if (text[index] !== "`") {
      result += text[index];
      index += 1;
      continue;
    }

    let tickEnd = index;
    while (tickEnd < text.length && text[tickEnd] === "`") tickEnd += 1;
    const tickLength = tickEnd - index;

    let cursor = tickEnd;
    let closingStart = -1;
    while (cursor < text.length) {
      if (text[cursor] === "`") {
        let runEnd = cursor;
        while (runEnd < text.length && text[runEnd] === "`") runEnd += 1;
        if (runEnd - cursor === tickLength) {
          closingStart = cursor;
          break;
        }
        cursor = runEnd;
      } else {
        cursor += 1;
      }
    }

    if (closingStart === -1) {
      result += text.slice(index, tickEnd);
      index = tickEnd;
    } else {
      const spanEnd = closingStart + tickLength;
      result += text.slice(index, spanEnd).replace(/[^\n]/g, " ");
      index = spanEnd;
    }
  }

  return result;
}

function findClosingBracket(text: string, openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (char === "[") {
      depth += 1;
    } else if (char === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function parseLinkDestination(
  text: string,
  startIndex: number,
): { target: string; endIndex: number } | null {
  let cursor = startIndex;
  const skipWhitespace = () => {
    while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1;
  };

  skipWhitespace();
  if (cursor >= text.length) return null;

  let target = "";
  if (text[cursor] === "<") {
    const closeAngle = text.indexOf(">", cursor + 1);
    if (closeAngle === -1) return null;
    const candidate = text.slice(cursor + 1, closeAngle);
    if (/[\r\n]/.test(candidate)) return null;
    target = candidate;
    cursor = closeAngle + 1;
  } else {
    const start = cursor;
    let parenDepth = 0;
    while (cursor < text.length) {
      const char = text[cursor];
      if (char === "\\" && cursor + 1 < text.length) {
        cursor += 2;
        continue;
      }
      if (char === "(") {
        parenDepth += 1;
        cursor += 1;
        continue;
      }
      if (char === ")") {
        if (parenDepth === 0) break;
        parenDepth -= 1;
        cursor += 1;
        continue;
      }
      if (/\s/.test(char) && parenDepth === 0) break;
      cursor += 1;
    }
    target = text.slice(start, cursor);
  }

  skipWhitespace();
  if (
    cursor < text.length &&
    (text[cursor] === '"' || text[cursor] === "'" || text[cursor] === "(")
  ) {
    const quote = text[cursor];
    const closingQuote = quote === "(" ? ")" : quote;
    cursor += 1;
    let closed = false;
    while (cursor < text.length) {
      if (text[cursor] === "\\" && cursor + 1 < text.length) {
        cursor += 2;
        continue;
      }
      if (text[cursor] === closingQuote) {
        cursor += 1;
        closed = true;
        break;
      }
      cursor += 1;
    }
    if (!closed) return null;
    skipWhitespace();
  }

  if (text[cursor] !== ")") return null;
  if (!target) return null;
  return { target, endIndex: cursor + 1 };
}

function extractMarkdownLinkTargets(markdown: string): string[] {
  const text = stripInlineCodeSpans(stripFencedCodeBlocks(markdown));
  const targets: string[] = [];
  let index = 0;

  while (index < text.length) {
    const char = text[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char !== "[") {
      index += 1;
      continue;
    }

    const closeBracket = findClosingBracket(text, index);
    if (closeBracket === -1 || text[closeBracket + 1] !== "(") {
      index += 1;
      continue;
    }

    const parsed = parseLinkDestination(text, closeBracket + 2);
    if (!parsed) {
      index += 1;
      continue;
    }

    targets.push(parsed.target);

    // Also extract links/images nested inside the link text (e.g. badges).
    const innerText = text.slice(index + 1, closeBracket);
    if (innerText.includes("](")) {
      targets.push(...extractMarkdownLinkTargets(innerText));
    }

    index = parsed.endIndex;
  }

  return targets;
}

