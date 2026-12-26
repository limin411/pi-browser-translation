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

export function loadBridgeConfig(_options: LoadBridgeConfigOptions = {}): BridgeConfig {
  throw new Error("Not implemented: bridge/config.ts#loadBridgeConfig");
}
