import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { buildExtension } from "./build-extension.ts";

export const DEFAULT_SAFARI_APP_NAME = "Pi Browser Translation";
export const DEFAULT_SAFARI_BUNDLE_ID =
  "io.github.limin411.pi-browser-translation";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const DEFAULT_EXTENSION_DIR = path.join(REPO_ROOT, "dist", "safari");
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, "dist", "safari-app");

export interface ParsedSafariAppArgs {
  readonly extensionDir?: string;
  readonly outDir?: string;
  readonly appName: string;
  readonly bundleId: string;
  readonly build: boolean;
  readonly rebuildExtension: boolean;
  readonly versionOverride?: string;
}

export interface SafariAppOptions {
  readonly extensionDir?: string;
  readonly outDir?: string;
  readonly appName?: string;
  readonly bundleId?: string;
  readonly build?: boolean;
  readonly rebuildExtension?: boolean;
  readonly versionOverride?: string;
}

export interface SafariAppBuildResult {
  readonly extensionDir: string;
  readonly outDir: string;
  readonly projectPath: string;
  readonly appPath: string | null;
}

export interface ConverterArgsOptions {
  readonly extensionDir: string;
  readonly outDir: string;
  readonly appName: string;
  readonly bundleId: string;
}

export interface XcodeBuildArgsOptions {
  readonly projectPath: string;
  readonly appName: string;
  readonly buildProductsDir: string;
}

interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

export function parseSafariAppArgs(
  argv: readonly string[],
): ParsedSafariAppArgs {
  let extensionDir: string | undefined;
  let outDir: string | undefined;
  let appName = DEFAULT_SAFARI_APP_NAME;
  let bundleId = DEFAULT_SAFARI_BUNDLE_ID;
  let build = false;
  let rebuildExtension = false;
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
    const takeNonEmptyValue = (label: string): string => {
      const value = takeValue().trim();
      if (!value) {
        throw new Error(`${label} value must be non-empty`);
      }
      return value;
    };
    const rejectInlineValue = (): void => {
      if (inlineValue !== undefined) {
        throw new Error(`${flag} does not accept a value`);
      }
    };

    switch (flag) {
      case "--extension":
        extensionDir = takeNonEmptyValue("--extension");
        break;
      case "--out":
        outDir = takeNonEmptyValue("--out");
        break;
      case "--app-name":
        appName = takeNonEmptyValue("--app-name");
        break;
      case "--bundle-id":
        bundleId = takeNonEmptyValue("--bundle-id");
        break;
      case "--build":
        rejectInlineValue();
        build = true;
        break;
      case "--rebuild-extension":
        rejectInlineValue();
        rebuildExtension = true;
        break;
      case "--version":
        versionOverride = takeNonEmptyValue("--version");
        break;
      default:
        throw new Error(`Unknown argument: ${original}`);
    }
  }

  return {
    ...(extensionDir !== undefined ? { extensionDir } : {}),
    ...(outDir !== undefined ? { outDir } : {}),
    appName,
    bundleId,
    build,
    rebuildExtension,
    ...(versionOverride !== undefined ? { versionOverride } : {}),
  };
}

export function buildConverterArgs(options: ConverterArgsOptions): string[] {
  const { extensionDir, outDir, appName, bundleId } = options;
  return [
    extensionDir,
    "--project-location",
    outDir,
    "--app-name",
    appName,
    "--bundle-identifier",
    bundleId,
    "--swift",
    "--macos-only",
    "--copy-resources",
    "--no-open",
    "--no-prompt",
    "--force",
  ];
}

export function buildXcodeBuildArgs(options: XcodeBuildArgsOptions): string[] {
  const { projectPath, appName, buildProductsDir } = options;
  return [
    "-project",
    projectPath,
    "-scheme",
    appName,
    "-configuration",
    "Release",
    "CODE_SIGNING_ALLOWED=NO",
    "CODE_SIGNING_REQUIRED=NO",
    `SYMROOT=${buildProductsDir}`,
    "build",
  ];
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

function dataToText(data: Uint8Array | string | undefined | null): string {
  if (!data) return "";
  if (typeof data === "string") return data;
  return new TextDecoder().decode(data);
}

function formatCommandOutput(result: CommandResult): string {
  const parts = [result.stderr.trim(), result.stdout.trim()].filter(
    (part) => part.length > 0,
  );
  if (parts.length === 0) return "(no output)";
  const combined = parts.join("\n");
  return combined.length > 2000
    ? `...${combined.slice(combined.length - 2000)}`
    : combined;
}

function runCommand(
  command: readonly string[],
  options: { cwd?: string } = {},
): CommandResult {
  const proc = Bun.spawnSync(Array.from(command), {
    ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: proc.exitCode ?? 1,
    stdout: dataToText(proc.stdout),
    stderr: dataToText(proc.stderr),
  };
}

function resolveXcrun(): string {
  const xcrunBin =
    Bun.which("xcrun") ??
    (existsSync("/usr/bin/xcrun") ? "/usr/bin/xcrun" : null);
  if (!xcrunBin) {
    throw new Error(
      "xcrun not found. Install Xcode command line tools (xcode-select --install) or Xcode, then retry.",
    );
  }
  return xcrunBin;
}

function verifyXcrunTool(
  xcrunBin: string,
  tool: string,
  installHint: string,
): void {
  const probe = runCommand([xcrunBin, "--find", tool]);
  if (probe.exitCode !== 0 || !probe.stdout.trim()) {
    throw new Error(
      `${tool} is unavailable via xcrun. ${installHint}\n${formatCommandOutput(probe)}`,
    );
  }
}

function locateXcodeProject(outDir: string, appName: string): string | null {
  const candidates = [
    path.join(outDir, appName, `${appName}.xcodeproj`),
    path.join(outDir, `${appName}.xcodeproj`),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function normalizeBundleIdentifierText(
  content: string,
  bundleId: string,
): { content: string; changed: boolean } {
  const lowerBundleId = bundleId.toLowerCase();
  let changed = false;
  const updated = content.replace(
    /(PRODUCT_BUNDLE_IDENTIFIER"?)(\s*[:=]\s*"?)([^"',;\s]+)("?)/g,
    (match, prefix, separator, value, suffix) => {
      const lowerValue = value.toLowerCase();
      let normalized: string | null = null;
      if (lowerValue === lowerBundleId) {
        normalized = bundleId;
      } else if (lowerValue.startsWith(`${lowerBundleId}.`)) {
        normalized = `${bundleId}${value.slice(bundleId.length)}`;
      }
      if (normalized === null || normalized === value) return match;
      changed = true;
      return `${prefix}${separator}${normalized}${suffix}`;
    },
  );
  return { content: updated, changed };
}

/**
 * Some Xcode converter versions derive the macOS app bundle identifier from
 * the display name (e.g. `io.github.limin411.Pi-Browser-Translation`) while
 * keeping the supplied `--bundle-identifier` prefix for the embedded app
 * extension (`io.github.limin411.pi-browser-translation.Extension`). That
 * case mismatch fails embedded-binary validation during `xcodebuild`, so align
 * matching bundle identifiers with the requested bundle identifier prefix.
 */
function normalizeGeneratedBundleIdentifier(
  projectPath: string,
  bundleId: string,
): void {
  const candidates = [
    path.join(projectPath, "project.xcproj"),
    path.join(projectPath, "project.pbxproj"),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    const original = readFileSync(filePath, "utf8");
    const normalized = normalizeBundleIdentifierText(original, bundleId);
    if (normalized.changed) {
      writeFileSync(filePath, normalized.content);
    }
  }
}

function findBuiltAppPath(
  buildProductsDir: string,
  appName: string,
): string | null {
  const expected = path.join(buildProductsDir, "Release", `${appName}.app`);
  if (existsSync(expected)) return expected;
  if (!existsSync(buildProductsDir)) return null;
  const stack = [buildProductsDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === `${appName}.app`) return full;
      if (!entry.name.endsWith(".app")) stack.push(full);
    }
  }
  return null;
}

export async function buildSafariApp(
  options: SafariAppOptions = {},
): Promise<SafariAppBuildResult> {
  if (process.platform !== "darwin") {
    throw new Error(
      `Safari app packaging requires macOS (current platform: ${process.platform}).`,
    );
  }

  const appName =
    String(options.appName ?? DEFAULT_SAFARI_APP_NAME).trim() ||
    DEFAULT_SAFARI_APP_NAME;
  const bundleId =
    String(options.bundleId ?? DEFAULT_SAFARI_BUNDLE_ID).trim() ||
    DEFAULT_SAFARI_BUNDLE_ID;
  const extensionDir = path.resolve(
    options.extensionDir ?? DEFAULT_EXTENSION_DIR,
  );
  const outDir = path.resolve(options.outDir ?? DEFAULT_OUT_DIR);
  assertSafeOutDir(outDir);

  const xcrunBin = resolveXcrun();
  verifyXcrunTool(
    xcrunBin,
    "safari-web-extension-converter",
    "Install Xcode command line tools or full Xcode from the App Store, then retry.",
  );

  const manifestPath = path.join(extensionDir, "manifest.json");
  if (options.rebuildExtension === true || !existsSync(manifestPath)) {
    await buildExtension({
      target: "safari",
      outDir: extensionDir,
      zip: false,
      ...(options.versionOverride
        ? { versionOverride: options.versionOverride }
        : {}),
    });
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const converterResult = runCommand([
    xcrunBin,
    "safari-web-extension-converter",
    ...buildConverterArgs({ extensionDir, outDir, appName, bundleId }),
  ]);
  if (converterResult.exitCode !== 0) {
    throw new Error(
      `safari-web-extension-converter failed (exit ${converterResult.exitCode}):\n${formatCommandOutput(converterResult)}`,
    );
  }

  const projectPath = locateXcodeProject(outDir, appName);
  if (!projectPath) {
    throw new Error(
      `safari-web-extension-converter did not generate ${appName}.xcodeproj inside ${outDir}.\n${formatCommandOutput(converterResult)}`,
    );
  }
  normalizeGeneratedBundleIdentifier(projectPath, bundleId);

  let appPath: string | null = null;
  if (options.build === true) {
    verifyXcrunTool(
      xcrunBin,
      "xcodebuild",
      "Install full Xcode and select it with xcode-select, then retry.",
    );
    const buildProductsDir = path.join(outDir, "build");
    const buildResult = runCommand([
      xcrunBin,
      "xcodebuild",
      ...buildXcodeBuildArgs({ projectPath, appName, buildProductsDir }),
    ]);
    if (buildResult.exitCode !== 0) {
      throw new Error(
        `xcodebuild failed (exit ${buildResult.exitCode}):\n${formatCommandOutput(buildResult)}`,
      );
    }
    appPath = findBuiltAppPath(buildProductsDir, appName);
    if (!appPath) {
      throw new Error(
        `xcodebuild succeeded but no ${appName}.app was found under ${buildProductsDir}.`,
      );
    }
  }

  return { extensionDir, outDir, projectPath, appPath };
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const parsed = parseSafariAppArgs(argv);
  const result = await buildSafariApp({
    ...(parsed.extensionDir !== undefined
      ? { extensionDir: parsed.extensionDir }
      : {}),
    ...(parsed.outDir !== undefined ? { outDir: parsed.outDir } : {}),
    appName: parsed.appName,
    bundleId: parsed.bundleId,
    build: parsed.build,
    rebuildExtension: parsed.rebuildExtension,
    ...(parsed.versionOverride !== undefined
      ? { versionOverride: parsed.versionOverride }
      : {}),
  });
  process.stdout.write(`Safari Xcode project: ${result.projectPath}\n`);
  if (result.appPath) {
    process.stdout.write(`Safari macOS app: ${result.appPath}\n`);
  }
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
