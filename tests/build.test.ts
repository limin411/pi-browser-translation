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

  test.todo(
    "W10: verifies all relative Markdown links resolve to existing files",
  );
});

