import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export interface BridgeConfig {
  readonly port: number;
  readonly piBin: string;
  readonly offline: boolean;
  readonly allowedOrigins: readonly string[];
  readonly allowedSchemes: readonly string[];
  readonly sandboxDir: string;
  readonly maxConcurrency: number;
  readonly cacheCapacity: number;
  readonly timeoutMs: number;
  readonly modelsTtlMs: number;
  readonly bridgeVersion: string;
}

export interface LoadBridgeConfigOptions {
  readonly env?: Record<string, string | undefined>;
  readonly portOverride?: number;
  readonly bridgeVersionOverride?: string;
}

export const DEFAULT_BRIDGE_PORT = 18923;
export const DEFAULT_ALLOWED_SCHEMES = ["chrome-extension:"] as const;
export const DEFAULT_MAX_CONCURRENCY = 2;
export const DEFAULT_CACHE_CAPACITY = 2000;
export const DEFAULT_TIMEOUT_MS = 45_000;
export const DEFAULT_MODELS_TTL_MS = 60_000;

function parseStrictInteger(
  raw: string,
  name: string,
  min: number,
  max?: number,
): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    const range = max === undefined ? `>= ${min}` : `${min}..${max}`;
    throw new Error(
      `Invalid ${name}: "${raw}" must be a strict integer in range ${range}`,
    );
  }
  const value = Number(trimmed);
  if (
    !Number.isSafeInteger(value) ||
    value < min ||
    (max !== undefined && value > max)
  ) {
    const range = max === undefined ? `>= ${min}` : `${min}..${max}`;
    throw new Error(
      `Invalid ${name}: "${raw}" must be a strict integer in range ${range}`,
    );
  }
  return value;
}

function parsePortOverride(value: number): number {
  if (value === 0) return 0;
  if (!Number.isInteger(value) || value < 1024 || value > 65535) {
    throw new Error(
      `Invalid port override: "${String(value)}" must be 0 (test DI only) or an integer between 1024 and 65535`,
    );
  }
  return value;
}

function resolvePort(
  env: Record<string, string | undefined>,
  portOverride: number | undefined,
): number {
  if (portOverride !== undefined) {
    return parsePortOverride(portOverride);
  }
  const raw = env.PI_BRIDGE_PORT;
  if (raw === undefined) return DEFAULT_BRIDGE_PORT;
  return parseStrictInteger(raw, "PI_BRIDGE_PORT", 1024, 65535);
}

function resolvePiBin(env: Record<string, string | undefined>): string {
  const raw = env.PI_BIN;
  if (raw === undefined) return "pi";
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Invalid PI_BIN: must be a non-empty executable name or path");
  }
  return trimmed;
}

function resolveOffline(env: Record<string, string | undefined>): boolean {
  const raw = env.PI_OFFLINE;
  if (raw === undefined) return true;
  return !["0", "false"].includes(raw.trim().toLowerCase());
}

function resolveAllowedOrigins(
  env: Record<string, string | undefined>,
): string[] {
  const origins: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => {
    if (!value || seen.has(value)) return;
    seen.add(value);
    origins.push(value);
  };

  const rawOrigins = env.PI_ALLOWED_ORIGINS ?? "";
  for (const part of rawOrigins.split(",")) {
    add(part.trim());
  }

  const extId = (env.PI_ALLOWED_EXT_ID ?? "").trim();
  if (extId) {
    add(`chrome-extension://${extId}`);
  }

  return origins;
}

function resolveAllowedSchemes(
  env: Record<string, string | undefined>,
): string[] {
  const raw = env.PI_ALLOWED_SCHEMES;
  if (raw === undefined || raw.trim() === "") {
    return [...DEFAULT_ALLOWED_SCHEMES];
  }
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim().toLowerCase();
    if (!trimmed) continue;
    const normalized = trimmed.endsWith(":") ? trimmed : `${trimmed}:`;
    seen.add(normalized);
  }
  if (seen.size === 0) return [...DEFAULT_ALLOWED_SCHEMES];
  return [...seen];
}

function resolveSandboxDir(env: Record<string, string | undefined>): string {
  const raw = env.PI_SANDBOX_DIR?.trim();
  if (raw) return raw;
  const envHome = env.HOME?.trim();
  const home = envHome ? envHome : homedir();
  return path.join(home, ".cache", "pi-browser-translation", "sandbox");
}

function readPackageVersion(): string {
  const packagePath = path.resolve(import.meta.dir, "..", "package.json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(packagePath, "utf8"));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Unable to read repository version from ${packagePath}: ${detail}`,
    );
  }
  const version = (parsed as Record<string, unknown> | null)?.version;
  if (typeof version !== "string" || version.trim().length === 0) {
    throw new Error(
      `Invalid repository package.json at ${packagePath}: missing "version" string`,
    );
  }
  return version.trim();
}

export function loadBridgeConfig(
  options: LoadBridgeConfigOptions = {},
): BridgeConfig {
  const env = options.env ?? process.env;

  const port = resolvePort(env, options.portOverride);
  const piBin = resolvePiBin(env);
  const offline = resolveOffline(env);
  const allowedOrigins = resolveAllowedOrigins(env);
  const allowedSchemes = resolveAllowedSchemes(env);
  const sandboxDir = resolveSandboxDir(env);
  const maxConcurrency = env.PI_MAX_CONCURRENCY === undefined
    ? DEFAULT_MAX_CONCURRENCY
    : parseStrictInteger(env.PI_MAX_CONCURRENCY, "PI_MAX_CONCURRENCY", 1, 8);
  const cacheCapacity = env.PI_CACHE_CAPACITY === undefined
    ? DEFAULT_CACHE_CAPACITY
    : parseStrictInteger(env.PI_CACHE_CAPACITY, "PI_CACHE_CAPACITY", 1);
  const timeoutMs = env.PI_TIMEOUT_MS === undefined
    ? DEFAULT_TIMEOUT_MS
    : parseStrictInteger(env.PI_TIMEOUT_MS, "PI_TIMEOUT_MS", 100);
  const modelsTtlMs = env.PI_MODELS_TTL_MS === undefined
    ? DEFAULT_MODELS_TTL_MS
    : parseStrictInteger(env.PI_MODELS_TTL_MS, "PI_MODELS_TTL_MS", 0);

  let bridgeVersion: string;
  if (options.bridgeVersionOverride !== undefined) {
    const trimmed = options.bridgeVersionOverride.trim();
    if (!trimmed) {
      throw new Error("Invalid bridgeVersionOverride: must be a non-empty string");
    }
    bridgeVersion = trimmed;
  } else {
    bridgeVersion = readPackageVersion();
  }

  return Object.freeze({
    port,
    piBin,
    offline,
    allowedOrigins: Object.freeze([...allowedOrigins]),
    allowedSchemes: Object.freeze([...allowedSchemes]),
    sandboxDir,
    maxConcurrency,
    cacheCapacity,
    timeoutMs,
    modelsTtlMs,
    bridgeVersion,
  });
}
