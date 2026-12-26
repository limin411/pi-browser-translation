import { mkdirSync } from "node:fs";
import type { BridgeConfig } from "./config.ts";
import { trackChildProcess, untrackChildProcess } from "./pi-runner.ts";
import { BridgeHttpError } from "./protocol.ts";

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

function parseBooleanFlag(value: string): boolean {
  return /^(yes|true)$/i.test(value);
}

export function parseModelsOutput(stdout: string): ModelEntry[] {
  const models: ModelEntry[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^provider\s+model\b/i.test(line)) continue;
    const cols = line.split(/\s+/);
    if (cols.length < 6) continue;
    const [provider, model, context, maxOut, thinkingRaw, imagesRaw] = cols;
    if (!provider || !model) continue;
    models.push({
      id: `${provider}/${model}`,
      provider,
      model,
      context,
      maxOut,
      thinking: parseBooleanFlag(thinkingRaw),
      images: parseBooleanFlag(imagesRaw),
    });
  }
  return models;
}

function sanitizeListError(raw: string): string {
  let text = raw
    .replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(
      /((?:api[_-]?key|apikey|token|secret|password|authorization)"?\s*[:=]\s*"?)[^\s,;"']+/gi,
      "$1[REDACTED]",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > 240) text = `${text.slice(0, 237)}...`;
  return text;
}

export function createModelRegistry(config: BridgeConfig): ModelRegistry {
  let snapshot: ModelsSnapshot | null = null;
  let inFlight: Promise<ModelsSnapshot> | null = null;

  async function listModels(): Promise<ModelEntry[]> {
    try {
      mkdirSync(config.sandboxDir, { recursive: true, mode: 0o700 });
    } catch {
      // Let the spawn itself report a clear failure if the directory cannot be used.
    }

    const args = [
      config.piBin,
      "--no-session",
      "--no-tools",
      "--no-mcp",
      "--no-extensions",
      "--no-skills",
      "--no-prompt-templates",
      "--no-themes",
      "--no-context-files",
      "--no-approve",
      ...(config.offline ? ["--offline"] : []),
      "--list-models",
    ];
    const timeoutSignal = AbortSignal.timeout(MODELS_LIST_TIMEOUT_MS);
    const env = {
      ...process.env,
      NO_COLOR: "1",
      CI: "1",
      ...(config.offline ? { PI_OFFLINE: "1" } : {}),
    };

    let proc: ReturnType<typeof Bun.spawn>;
    try {
      proc = Bun.spawn(args, {
        cwd: config.sandboxDir,
        env,
        stdout: "pipe",
        stderr: "pipe",
        signal: timeoutSignal,
      });
    } catch (err) {
      const detail = sanitizeListError(err instanceof Error ? err.message : String(err));
      throw new BridgeHttpError(
        502,
        "UPSTREAM_ERROR",
        `无法启动 pi --list-models: ${detail}`,
      );
    }

    trackChildProcess(proc);
    let stdout = "";
    let stderr = "";
    let exitCode = 0;
    try {
      const outputs = await Promise.all([
        proc.stdout.text(),
        proc.stderr.text(),
        proc.exited,
      ]);
      stdout = outputs[0];
      stderr = outputs[1];
      exitCode = outputs[2];
    } finally {
      untrackChildProcess(proc);
    }

    if (timeoutSignal.aborted) {
      throw new BridgeHttpError(504, "TIMEOUT", "获取模型列表超时，请稍后重试");
    }
    if (exitCode !== 0) {
      const detail = sanitizeListError(stderr || stdout || `exit code ${exitCode}`);
      throw new BridgeHttpError(
        502,
        "UPSTREAM_ERROR",
        `pi --list-models failed (exit ${exitCode}): ${detail}`,
      );
    }
    return parseModelsOutput(stdout);
  }

  async function fetchSnapshot(): Promise<ModelsSnapshot> {
    if (inFlight) return inFlight;
    const pending = (async () => {
      try {
        const models = await listModels();
        const fresh: ModelsSnapshot = Object.freeze({
          models: Object.freeze(models),
          thinkingPolicy: "lowest-forced",
          offline: config.offline,
          refreshedAt: Date.now(),
        });
        snapshot = fresh;
        return fresh;
      } finally {
        if (inFlight === pending) {
          inFlight = null;
        }
      }
    })();
    inFlight = pending;
    return pending;
  }

  async function getModels(
    options: { refresh?: boolean } = {},
  ): Promise<ModelsSnapshot> {
    if (
      !options.refresh &&
      snapshot &&
      Date.now() - snapshot.refreshedAt < config.modelsTtlMs
    ) {
      return snapshot;
    }
    return fetchSnapshot();
  }

  async function resolveModel(modelId: string): Promise<ModelEntry | null> {
    const current = await getModels();
    const direct = current.models.find((entry) => entry.id === modelId);
    if (direct) return direct;

    if (Date.now() - current.refreshedAt >= MODELS_MISS_REFRESH_COOLDOWN_MS) {
      const refreshed = await getModels({ refresh: true });
      return refreshed.models.find((entry) => entry.id === modelId) ?? null;
    }
    return null;
  }

  return { getModels, resolveModel };
}
