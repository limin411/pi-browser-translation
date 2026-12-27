import { readFileSync } from "node:fs";
import path from "node:path";
import {
  getBuiltinModelDataGeneratedAt,
  getBuiltinModels,
  getBuiltinProviders,
} from "@earendil-works/pi-ai/providers/all";
import { createBrowserModels } from "../extension/core/pi-ai-client.js";
import { isCustomProvider } from "../extension/core/protocol.js";
import {
  BUILTIN_CATALOG_DATE,
  BUILTIN_PROVIDER_IDS,
  PROVIDER_CATALOG,
} from "../extension/core/provider-catalog.js";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const PI_AI_PACKAGE_NAME = "@earendil-works/pi-ai";
const DEFAULT_NPM_REGISTRY_URL = `https://registry.npmjs.org/${encodeURIComponent(PI_AI_PACKAGE_NAME)}/latest`;

/**
 * Upstream @earendil-works/pi-ai built-in providers intentionally omitted from the
 * curated 20-provider browser extension picker (keeps bundle size and UI lean).
 *
 * When upgrading @earendil-works/pi-ai, any brand-new upstream provider not listed
 * in either PROVIDER_CATALOG or this map will immediately be flagged by both
 * `bun run check:models` and `bun test`.
 */
export const KNOWN_UNINTEGRATED_PROVIDERS: Readonly<Record<string, string>> =
  Object.freeze({
    "amazon-bedrock": "Requires AWS SDK / IAM credentials (non-browser)",
    "ant-ling": "Optional specialized provider (usable via Custom OpenAI-Compatible)",
    azure: "Requires Azure resource & deployment endpoint (usable via Custom OpenAI-Compatible)",
    baseten: "Optional specialized provider (usable via Custom OpenAI-Compatible)",
    "cloudflare-ai-gateway": "Requires account/gateway ID (usable via Custom Compatible)",
    "cloudflare-workers-ai": "Requires Cloudflare account ID (usable via Custom OpenAI-Compatible)",
    "github-copilot": "Requires GitHub OAuth flow",
    "google-ai-ultra": "Requires Google OAuth client (google-interactions)",
    "google-vertex": "Requires Google Cloud project/ADC credentials (non-browser)",
    huggingface: "Optional model hub (usable via Custom OpenAI-Compatible)",
    "kimi-coding": "Subscription endpoint (standard Moonshot CN/Global already integrated)",
    meta: "Optional specialized provider (usable via Custom OpenAI-Compatible)",
    "openai-codex": "Requires ChatGPT OAuth subscription flow",
    opencode: "Optional multi-protocol gateway (usable via Custom Compatible)",
    "opencode-go": "Optional gateway plan (usable via Custom Compatible)",
    "qwen-token-plan": "Global Token Plan variant (CN Token Plan integrated; custom endpoint supported)",
    "qwen-token-plan-individual": "Individual Token Plan variant (custom endpoint supported)",
    "qwen-token-plan-individual-cn": "CN Individual Token Plan variant (custom endpoint supported)",
    radius: "Pi Radius gateway (pi-messages protocol / OAuth)",
    typesafe: "Classifier-only provider (0 chat models)",
    "vercel-ai-gateway": "Optional AI gateway (usable via Custom Compatible)",
    "xiaomi-token-plan-ams": "Regional Xiaomi Token Plan (standard Xiaomi API integrated)",
    "xiaomi-token-plan-cn": "Regional Xiaomi Token Plan (standard Xiaomi API integrated)",
    "xiaomi-token-plan-sgp": "Regional Xiaomi Token Plan (standard Xiaomi API integrated)",
  });

export interface SemverParts {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly string[];
}

export function parseSemver(raw: string): SemverParts | null {
  const match =
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
      String(raw ?? "").trim(),
    );
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return String(a).localeCompare(String(b));
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;
  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const segA = pa.prerelease[i];
    const segB = pb.prerelease[i];
    if (segA === undefined) return -1;
    if (segB === undefined) return 1;
    const numA = /^\d+$/.test(segA) ? Number(segA) : null;
    const numB = /^\d+$/.test(segB) ? Number(segB) : null;
    if (numA !== null && numB !== null && numA !== numB) return numA - numB;
    if (numA !== null && numB === null) return -1;
    if (numA === null && numB !== null) return 1;
    if (segA !== segB) return segA.localeCompare(segB);
  }
  return 0;
}

export interface LocalCatalogAudit {
  readonly packageName: string;
  readonly declaredRange: string;
  readonly installedVersion: string;
  readonly catalogGeneratedAt: string | null;
  readonly catalogDate: string;
  readonly integratedBuiltinCount: number;
  readonly integratedModelCount: number;
  readonly upstreamProviderCount: number;
  readonly missingInClient: readonly string[];
  readonly missingInCatalog: readonly string[];
  readonly missingUpstreamProviders: readonly string[];
  readonly emptyProviders: readonly string[];
  readonly unclassifiedUpstreamProviders: readonly string[];
  readonly staleIgnoredProviders: readonly string[];
  readonly providerModelCounts: Readonly<Record<string, number>>;
  readonly localHealthy: boolean;
}

export function auditLocalCatalog(): LocalCatalogAudit {
  const rootPkg = JSON.parse(
    readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"),
  );
  const piAiPkg = JSON.parse(
    readFileSync(
      path.join(REPO_ROOT, "node_modules", "@earendil-works", "pi-ai", "package.json"),
      "utf8",
    ),
  );

  const declaredRange = String(rootPkg?.dependencies?.[PI_AI_PACKAGE_NAME] ?? "");
  const installedVersion = String(piAiPkg?.version ?? "");

  const generatedAtMs = getBuiltinModelDataGeneratedAt();
  const catalogGeneratedAt =
    typeof generatedAtMs === "number" && Number.isFinite(generatedAtMs)
      ? new Date(generatedAtMs).toISOString()
      : null;

  const catalogBuiltinIds = [...BUILTIN_PROVIDER_IDS];
  const catalogBuiltinSet = new Set(catalogBuiltinIds);

  const runtimeModels = createBrowserModels();
  const clientBuiltinIds = runtimeModels
    .getProviders()
    .map((p) => p.id)
    .filter((id) => !isCustomProvider(id));
  const clientBuiltinSet = new Set(clientBuiltinIds);

  const missingInClient = catalogBuiltinIds
    .filter((id) => !clientBuiltinSet.has(id))
    .sort();
  const missingInCatalog = clientBuiltinIds
    .filter((id) => !catalogBuiltinSet.has(id))
    .sort();

  const upstreamProviders = getBuiltinProviders().sort();
  const upstreamSet = new Set(upstreamProviders);

  const missingUpstreamProviders = catalogBuiltinIds
    .filter((id) => !upstreamSet.has(id))
    .sort();

  const emptyProviders: string[] = [];
  const providerModelCounts: Record<string, number> = {};
  let integratedModelCount = 0;

  for (const entry of PROVIDER_CATALOG) {
    if (entry.group === "custom") continue;
    providerModelCounts[entry.id] = entry.models.length;
    integratedModelCount += entry.models.length;
    if (entry.models.length === 0) {
      emptyProviders.push(entry.id);
    }
  }

  const unclassifiedUpstreamProviders = upstreamProviders.filter(
    (id) =>
      !catalogBuiltinSet.has(id) &&
      !Object.prototype.hasOwnProperty.call(KNOWN_UNINTEGRATED_PROVIDERS, id),
  );

  const staleIgnoredProviders = Object.keys(KNOWN_UNINTEGRATED_PROVIDERS)
    .filter((id) => !upstreamSet.has(id) || catalogBuiltinSet.has(id))
    .sort();

  const localHealthy =
    missingInClient.length === 0 &&
    missingInCatalog.length === 0 &&
    missingUpstreamProviders.length === 0 &&
    emptyProviders.length === 0 &&
    unclassifiedUpstreamProviders.length === 0 &&
    staleIgnoredProviders.length === 0;

  return {
    packageName: PI_AI_PACKAGE_NAME,
    declaredRange,
    installedVersion,
    catalogGeneratedAt,
    catalogDate: BUILTIN_CATALOG_DATE,
    integratedBuiltinCount: catalogBuiltinIds.length,
    integratedModelCount,
    upstreamProviderCount: upstreamProviders.length,
    missingInClient,
    missingInCatalog,
    missingUpstreamProviders,
    emptyProviders,
    unclassifiedUpstreamProviders,
    staleIgnoredProviders,
    providerModelCounts,
    localHealthy,
  };
}

export interface RemoteVersionCheck {
  readonly checked: boolean;
  readonly ok: boolean;
  readonly latestVersion?: string;
  readonly hasNewerPiAi: boolean;
  readonly error?: string;
}

export async function checkRemotePiAiVersion(options?: {
  readonly fetchImpl?: typeof fetch;
  readonly registryUrl?: string;
  readonly installedVersion?: string;
  readonly timeoutMs?: number;
}): Promise<RemoteVersionCheck> {
  const fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  const registryUrl = options?.registryUrl ?? DEFAULT_NPM_REGISTRY_URL;
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const installedVersion = options?.installedVersion ?? "";

  try {
    const response = await fetchImpl(registryUrl, {
      method: "GET",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return {
        checked: true,
        ok: false,
        hasNewerPiAi: false,
        error: `Registry returned HTTP ${response.status}`,
      };
    }
    const payload = (await response.json()) as { version?: unknown };
    const latestVersion =
      typeof payload?.version === "string" ? payload.version.trim() : "";
    if (!latestVersion) {
      return {
        checked: true,
        ok: false,
        hasNewerPiAi: false,
        error: "Registry payload missing version field",
      };
    }
    const hasNewerPiAi =
      Boolean(installedVersion) &&
      compareSemver(latestVersion, installedVersion) > 0;
    return {
      checked: true,
      ok: true,
      latestVersion,
      hasNewerPiAi,
    };
  } catch (err) {
    return {
      checked: true,
      ok: false,
      hasNewerPiAi: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface CheckModelsReport {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly local: LocalCatalogAudit;
  readonly remote: RemoteVersionCheck;
  readonly unclassifiedProviderSummary: ReadonlyArray<{
    readonly id: string;
    readonly chatModelCount: number;
  }>;
}

export interface CheckModelsOptions {
  readonly offline?: boolean;
  readonly failOnUpdate?: boolean;
  readonly strictRemote?: boolean;
  readonly fetchImpl?: typeof fetch;
  readonly registryUrl?: string;
}

export async function runCheckModels(
  options: CheckModelsOptions = {},
): Promise<CheckModelsReport> {
  const local = auditLocalCatalog();
  const remote: RemoteVersionCheck = options.offline
    ? { checked: false, ok: true, hasNewerPiAi: false }
    : await checkRemotePiAiVersion({
        fetchImpl: options.fetchImpl,
        registryUrl: options.registryUrl,
        installedVersion: local.installedVersion,
      });

  const unclassifiedProviderSummary = local.unclassifiedUpstreamProviders.map(
    (id) => ({
      id,
      chatModelCount: getBuiltinModels(id as never).length,
    }),
  );

  let exitCode = 0;
  if (!local.localHealthy) {
    exitCode = 1;
  } else if (options.strictRemote && remote.checked && !remote.ok) {
    exitCode = 1;
  } else if (options.failOnUpdate && remote.hasNewerPiAi) {
    exitCode = 2;
  }

  return {
    ok: exitCode === 0,
    exitCode,
    local,
    remote,
    unclassifiedProviderSummary,
  };
}

function formatTextReport(report: CheckModelsReport): string {
  const { local, remote } = report;
  const lines: string[] = [];

  lines.push("Pi Browser Translation — Model Catalog & Dependency Audit");
  lines.push("=========================================================");
  lines.push(
    `Package:          ${local.packageName} (installed ${local.installedVersion}, range ${local.declaredRange})`,
  );
  lines.push(
    `Catalog snapshot: ${local.catalogGeneratedAt ?? "unknown"} (${local.catalogDate || "n/a"})`,
  );
  lines.push(
    `Integrated:       ${local.integratedBuiltinCount} built-in providers (${local.integratedModelCount} chat models) / ${local.upstreamProviderCount} upstream providers`,
  );

  if (remote.checked) {
    if (remote.ok) {
      const status = remote.hasNewerPiAi
        ? `UPDATE AVAILABLE (${local.installedVersion} -> ${remote.latestVersion})`
        : `up to date (${remote.latestVersion})`;
      lines.push(`npm latest:       ${status}`);
    } else {
      lines.push(`npm latest:       check failed (${remote.error})`);
    }
  } else {
    lines.push("npm latest:       skipped (--offline)");
  }

  lines.push("");

  if (local.missingInClient.length > 0) {
    lines.push(
      `[ERROR] Missing in pi-ai-client.js: ${local.missingInClient.join(", ")}`,
    );
  }
  if (local.missingInCatalog.length > 0) {
    lines.push(
      `[ERROR] Missing in provider-catalog.js: ${local.missingInCatalog.join(", ")}`,
    );
  }
  if (local.missingUpstreamProviders.length > 0) {
    lines.push(
      `[ERROR] Removed upstream from pi-ai: ${local.missingUpstreamProviders.join(", ")}`,
    );
  }
  if (local.emptyProviders.length > 0) {
    lines.push(
      `[ERROR] Built-in providers with 0 chat models: ${local.emptyProviders.join(", ")}`,
    );
  }
  if (local.unclassifiedUpstreamProviders.length > 0) {
    lines.push(
      "[ACTION] New upstream pi-ai provider(s) not yet integrated or classified:",
    );
    for (const item of report.unclassifiedProviderSummary) {
      lines.push(`  - ${item.id} (${item.chatModelCount} chat models)`);
    }
    lines.push(
      "  Either integrate them in extension/core/provider-catalog.js & pi-ai-client.js,",
    );
    lines.push(
      "  or document why they are omitted in scripts/check-models.ts (KNOWN_UNINTEGRATED_PROVIDERS).",
    );
  }
  if (local.staleIgnoredProviders.length > 0) {
    lines.push(
      `[ERROR] Stale entries in KNOWN_UNINTEGRATED_PROVIDERS: ${local.staleIgnoredProviders.join(", ")}`,
    );
  }

  if (local.localHealthy) {
    lines.push("[OK] Local provider catalog & runtime registration are in sync.");
  }
  if (remote.hasNewerPiAi) {
    lines.push(
      `[UPDATE] Run \`bun update ${local.packageName} && bun run check:models -- --offline && bun test && bun run build:chrome\` to sync.`,
    );
  }

  return `${lines.join("\n")}\n`;
}

export function parseCheckArgs(argv: readonly string[]): {
  readonly offline: boolean;
  readonly json: boolean;
  readonly failOnUpdate: boolean;
  readonly strictRemote: boolean;
} {
  let offline = false;
  let json = false;
  let failOnUpdate = false;
  let strictRemote = false;

  for (const arg of argv) {
    if (arg === "--") continue;
    switch (arg) {
      case "--offline":
        offline = true;
        break;
      case "--json":
        json = true;
        break;
      case "--fail-on-update":
        failOnUpdate = true;
        break;
      case "--strict-remote":
        strictRemote = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { offline, json, failOnUpdate, strictRemote };
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const parsed = parseCheckArgs(argv);
  const report = await runCheckModels({
    offline: parsed.offline,
    failOnUpdate: parsed.failOnUpdate,
    strictRemote: parsed.strictRemote,
  });

  if (parsed.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(formatTextReport(report));
  }

  if (report.exitCode !== 0) {
    process.exit(report.exitCode);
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
