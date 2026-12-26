import { LRUCache, type TranslationCache } from "./cache.ts";
import { loadBridgeConfig, type BridgeConfig } from "./config.ts";
import { createModelRegistry, type ModelRegistry } from "./models.ts";
import { checkPiVersion, killActiveChildren, runPiPrintBatch, Semaphore } from "./pi-runner.ts";
import { BRIDGE_PROTOCOL_VERSION, validateTranslatePayload } from "./protocol.ts";

export interface BridgeServerDeps {
  readonly config?: Partial<BridgeConfig>;
  readonly cache?: TranslationCache;
  readonly modelRegistry?: ModelRegistry;
  readonly semaphore?: Semaphore;
}

export interface BridgeServerHandle {
  readonly port: number;
  readonly config: BridgeConfig;
  readonly protocolVersion: typeof BRIDGE_PROTOCOL_VERSION;
  stop(): Promise<void>;
}

export function createBridgeServer(_deps: BridgeServerDeps = {}): BridgeServerHandle {
  void [
    LRUCache,
    loadBridgeConfig,
    createModelRegistry,
    checkPiVersion,
    killActiveChildren,
    runPiPrintBatch,
    validateTranslatePayload,
  ];
  throw new Error("Not implemented: bridge/server.ts#createBridgeServer");
}

if (import.meta.main) {
  createBridgeServer();
}
