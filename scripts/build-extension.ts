import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { loadBuiltinCatalogSnapshot } from "../extension/core/provider-catalog-source.js";

export const SUPPORTED_TARGETS = ["chrome"] as const;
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
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;
const ICON_SIZES = [16, 32, 48, 128] as const;

export function resolveManifestVersion(semver: string): ManifestVersionFields {
  if (typeof semver !== "string") {
    throw new Error(`Invalid semver: expected a string, got ${typeof semver}`);
  }
  const trimmed = semver.trim();
  const match = SEMVER_PATTERN.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid semver version: "${semver}"`);
  }
  const version = `${match[1]}.${match[2]}.${match[3]}`;
  if (trimmed !== version) {
    return { version, version_name: trimmed };
  }
  return { version };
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
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const adapterDir = path.join(REPO_ROOT, "extension", "adapters", target);
  const bundleSpecs: Array<{
    readonly file: string;
    readonly format: "iife" | "esm";
    readonly minify: boolean;
  }> = [
    { file: "content.js", format: "iife", minify: false },
    { file: "background.js", format: "esm", minify: true },
    { file: "options.js", format: "esm", minify: true },
  ];

  const slimCatalogPlugin: Bun.BunPlugin = {
    name: "slim-provider-catalog-source",
    setup(build) {
      build.onLoad({ filter: /provider-catalog-source\.js$/ }, () => {
        const snapshot = loadBuiltinCatalogSnapshot() as {
          generatedAt: number | null;
          providers: Array<{
            id: string;
            defaultApi: string;
            defaultBaseUrl: string;
            models: Array<{
              id: string;
              name: string;
              contextWindow?: number;
              reasoning?: boolean;
              lowestThinkingLevel?: string;
            }>;
          }>;
        };
        const freq = new Map<number, number>();
        for (const p of snapshot.providers) {
          for (const m of p.models) {
            const n = m.contextWindow || 0;
            freq.set(n, (freq.get(n) || 0) + 1);
          }
        }
        const cws: number[] = [];
        const cwMap = new Map<number, number>();
        for (const [n] of [...freq.entries()].sort((a, b) => b[1] - a[1])) {
          cwMap.set(n, cws.length);
          cws.push(n);
        }
        const packedProviders = snapshot.providers.map((p) => [
          p.id,
          p.defaultApi,
          p.defaultBaseUrl,
          p.models.map((m) => {
            const nm = m.name === m.id ? 0 : m.name;
            const ci = cwMap.get(m.contextWindow || 0) ?? 0;
            if (!m.reasoning) return nm === 0 ? [m.id, ci] : [m.id, ci, nm];
            const lvl =
              m.lowestThinkingLevel && m.lowestThinkingLevel !== "off"
                ? m.lowestThinkingLevel
                : 1;
            return [m.id, ci, nm, lvl];
          }),
        ]);
        const contents = [
          "export const UNSUPPORTED_BROWSER_PROVIDERS = Object.freeze({});",
          "export function isUnsupportedBrowserProvider() { return false; }",
          "export function resolveLowestThinkingLevel(model) {",
          '  if (!model || !model.reasoning) return "off";',
          '  return model.lowestThinkingLevel || "off";',
          "}",
          `const GENERATED_AT = ${JSON.stringify(snapshot.generatedAt)};`,
          `const CWS = ${JSON.stringify(cws)};`,
          `const PACKED = ${JSON.stringify(packedProviders)};`,
          "const SNAPSHOT = {",
          "  generatedAt: GENERATED_AT,",
          "  providers: PACKED.map(([id, defaultApi, defaultBaseUrl, models]) => ({",
          "    id,",
          "    defaultApi,",
          "    defaultBaseUrl,",
          "    models: models.map(([mid, ci, nm, r]) => ({",
          "      id: mid,",
          "      name: nm || mid,",
          "      contextWindow: CWS[ci] || 0,",
          "      reasoning: Boolean(r),",
          '      lowestThinkingLevel: typeof r === "string" ? r : "off",',
          "    })),",
          "  })),",
          "};",
          "export function loadBuiltinCatalogSnapshot() { return SNAPSHOT; }",
        ].join("\n");
        return { contents, loader: "js" };
      });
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
      ...(spec.file === "options.js" ? { plugins: [slimCatalogPlugin] } : {}),
    });
    if (!result.success) {
      throw new Error(
        `Failed to bundle ${entry}:\n${formatBuildLogs(result.logs)}`,
      );
    }
  }

  const manifestSourcePath = path.join(adapterDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestSourcePath, "utf8"));
  manifest.version = versionFields.version;
  if (versionFields.version_name !== undefined) {
    manifest.version_name = versionFields.version_name;
  } else {
    delete manifest.version_name;
  }
  writeFileSync(
    path.join(outDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  copyFileSync(
    path.join(adapterDir, "options.html"),
    path.join(outDir, "options.html"),
  );
  copyFileSync(
    path.join(adapterDir, "options.css"),
    path.join(outDir, "options.css"),
  );

  const localesSourceDir = path.join(adapterDir, "_locales");
  if (existsSync(localesSourceDir)) {
    cpSync(localesSourceDir, path.join(outDir, "_locales"), {
      recursive: true,
    });
  }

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

  if (options.zip) {
    const zipBin = Bun.which("zip") ?? "/usr/bin/zip";
    const zipPath = path.join(
      path.dirname(outDir),
      `pi-browser-translation-${target}-v${fullVersion}.zip`,
    );
    rmSync(zipPath, { force: true });
    const proc = Bun.spawnSync([zipBin, "-q", "-r", zipPath, "."], {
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
