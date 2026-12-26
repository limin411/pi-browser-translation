import type { BridgeConfig } from "./config.ts";
import type { ModelEntry } from "./models.ts";
import type { TranslatedItem } from "./protocol.ts";

export interface PiBatchItem {
  readonly id: number;
  readonly t: string;
}

export class Semaphore {
  readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  async acquire(): Promise<void> {
    throw new Error("Not implemented: bridge/pi-runner.ts#Semaphore.acquire");
  }

  release(): void {
    throw new Error("Not implemented: bridge/pi-runner.ts#Semaphore.release");
  }
}

export function buildSystemPrompt(_targetLang: string): string {
  throw new Error("Not implemented: bridge/pi-runner.ts#buildSystemPrompt");
}

export function buildPiArgs(
  _config: BridgeConfig,
  _matched: ModelEntry,
  _targetLang: string,
): string[] {
  throw new Error("Not implemented: bridge/pi-runner.ts#buildPiArgs");
}

export function formatSegmentsStdin(_items: readonly PiBatchItem[]): string {
  throw new Error("Not implemented: bridge/pi-runner.ts#formatSegmentsStdin");
}

export function checkPiVersion(_config: BridgeConfig): string {
  throw new Error("Not implemented: bridge/pi-runner.ts#checkPiVersion");
}

export async function runPiPrintBatch(
  _config: BridgeConfig,
  _matched: ModelEntry,
  _targetLang: string,
  _items: readonly PiBatchItem[],
  _semaphore: Semaphore,
): Promise<TranslatedItem[]> {
  throw new Error("Not implemented: bridge/pi-runner.ts#runPiPrintBatch");
}

export function killActiveChildren(): void {
  throw new Error("Not implemented: bridge/pi-runner.ts#killActiveChildren");
}
