import type { BridgeConfig } from "./config.ts";

export interface ModelEntry {
  readonly id: string;
  readonly provider: string;
  readonly model: string;
  readonly context: string;
  readonly maxOut: string;
  readonly thinking: boolean;
  readonly images: boolean;
}

export interface ModelsSnapshot {
  readonly models: readonly ModelEntry[];
  readonly thinkingPolicy: "lowest-forced";
  readonly offline: boolean;
  readonly refreshedAt: number;
}

export interface ModelRegistry {
  getModels(options?: { refresh?: boolean }): Promise<ModelsSnapshot>;
  resolveModel(modelId: string): Promise<ModelEntry | null>;
}

export const MODELS_LIST_TIMEOUT_MS = 10_000;
export const MODELS_MISS_REFRESH_COOLDOWN_MS = 5_000;

export function parseModelsOutput(_stdout: string): ModelEntry[] {
  throw new Error("Not implemented: bridge/models.ts#parseModelsOutput");
}

export function createModelRegistry(_config: BridgeConfig): ModelRegistry {
  throw new Error("Not implemented: bridge/models.ts#createModelRegistry");
}
