import { chmodSync, mkdirSync } from "node:fs";
import { buildCacheKey, LRUCache, type TranslationCache } from "./cache.ts";
import { loadBridgeConfig, type BridgeConfig } from "./config.ts";
import { createModelRegistry, type ModelRegistry } from "./models.ts";
import {
  checkPiVersion,
  killActiveChildren,
  runPiPrintBatch,
  Semaphore,
  type PiBatchItem,
} from "./pi-runner.ts";
import {
  BridgeHttpError,
  BRIDGE_HEADER_NAME,
  BRIDGE_HEADER_VALUE,
  BRIDGE_PROTOCOL_VERSION,
  MAX_BATCH_CHARS,
  MAX_BODY_BYTES,
  validateTranslatePayload,
} from "./protocol.ts";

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

type JsonResponder = (
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
) => Response;

function sanitizeErrorText(raw: string): string {
  let text = raw
    .replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED]")
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "[REDACTED]")
    .replace(
      /((?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token|token|secret|password|authorization)"?\s*[:=]\s*"?)[^\s,;"']+/gi,
      "$1[REDACTED]",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > 240) text = `${text.slice(0, 237)}...`;
  return text || "Internal server error";
}

async function readBodyWithLimit(req: Request): Promise<Uint8Array> {
  const contentLength = req.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength.trim());
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new BridgeHttpError(
        413,
        "PAYLOAD_TOO_LARGE",
        `Request body exceeds ${MAX_BODY_BYTES} bytes`,
      );
    }
  }

  if (req.body === null) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
          try {
            await reader.cancel();
          } catch {
            // Best-effort cancellation of the oversized stream.
          }
          throw new BridgeHttpError(
            413,
            "PAYLOAD_TOO_LARGE",
            `Request body exceeds ${MAX_BODY_BYTES} bytes`,
          );
        }
        chunks.push(value);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Lock may already be released after cancellation.
    }
  }

  if (chunks.length === 1) return chunks[0];
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function createBridgeServer(deps: BridgeServerDeps = {}): BridgeServerHandle {
  const provided = deps.config ?? {};
  const base = loadBridgeConfig({
    portOverride: provided.port,
    bridgeVersionOverride: provided.bridgeVersion,
  });
  const definedOverrides = Object.fromEntries(
    Object.entries(provided).filter(([, value]) => value !== undefined),
  );
  const config: BridgeConfig = Object.freeze({
    ...base,
    ...definedOverrides,
    allowedOrigins: Object.freeze([
      ...(provided.allowedOrigins ?? base.allowedOrigins),
    ]),
    allowedSchemes: Object.freeze([
      ...(provided.allowedSchemes ?? base.allowedSchemes),
    ]),
  });

  mkdirSync(config.sandboxDir, { recursive: true, mode: 0o700 });
  chmodSync(config.sandboxDir, 0o700);

  const piVersion = checkPiVersion(config);
  const modelRegistry = deps.modelRegistry ?? createModelRegistry(config);
  const cache = deps.cache ?? new LRUCache(config.cacheCapacity);
  const semaphore = deps.semaphore ?? new Semaphore(config.maxConcurrency);

  const normalizedAllowedSchemes = new Set(
    config.allowedSchemes.map((scheme) => {
      const lower = scheme.trim().toLowerCase();
      return lower.endsWith(":") ? lower : `${lower}:`;
    }),
  );

  function isOriginAllowed(origin: string | null): origin is string {
    if (!origin) return false;
    const lower = origin.trim().toLowerCase();
    if (!lower || lower === "null") return false;
    if (
      lower.startsWith("http:") ||
      lower.startsWith("https:") ||
      lower.startsWith("file:")
    ) {
      return false;
    }

    if (config.allowedOrigins.length > 0) {
      return config.allowedOrigins.includes(origin);
    }

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      return false;
    }
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === "http:" || protocol === "https:" || protocol === "file:") {
      return false;
    }
    if (!normalizedAllowedSchemes.has(protocol)) return false;
    if (!parsed.host) return false;
    return true;
  }

  let actualPort = config.port;
  let stopped = false;

  async function handleTranslate(
    req: Request,
    jsonResponse: JsonResponder,
  ): Promise<Response> {
    const startedAt = Date.now();
    const bytes = await readBodyWithLimit(req);
    const bodyText = new TextDecoder().decode(bytes);

    let parsed: unknown;
    try {
      parsed = JSON.parse(bodyText);
    } catch {
      throw new BridgeHttpError(400, "BAD_REQUEST", "Invalid JSON body");
    }

    const payload = validateTranslatePayload(parsed);
    const matched = await modelRegistry.resolveModel(payload.model);
    if (!matched) {
      throw new BridgeHttpError(
        422,
        "MODEL_UNAVAILABLE",
        `所选模型 ${payload.model} 当前不可用（未配置凭据或不在本机 Pi 可用模型列表中），请在扩展设置页切换模型`,
      );
    }

    const translations: string[] = new Array(payload.texts.length).fill("");
    let cacheHits = 0;
    let translated = 0;
    let uncachedChars = 0;

    interface MissGroup {
      readonly text: string;
      readonly indices: number[];
    }
    const uniqueMisses: MissGroup[] = [];
    const missesByText = new Map<string, MissGroup>();

    for (let i = 0; i < payload.texts.length; i += 1) {
      const text = payload.texts[i];
      if (text.length === 0) continue;
      const key = buildCacheKey(matched.id, payload.targetLang, text);
      const cached = cache.get(key);
      if (cached !== undefined) {
        translations[i] = cached;
        cacheHits += 1;
        continue;
      }

      let group = missesByText.get(text);
      if (!group) {
        group = { text, indices: [] };
        missesByText.set(text, group);
        uniqueMisses.push(group);
        uncachedChars += text.length;
      }
      group.indices.push(i);
      translated += 1;
    }

    if (uncachedChars > MAX_BATCH_CHARS) {
      throw new BridgeHttpError(
        400,
        "BAD_REQUEST",
        `Uncached batch exceeds ${MAX_BATCH_CHARS} characters`,
      );
    }

    if (uniqueMisses.length > 0) {
      const batchItems: PiBatchItem[] = uniqueMisses.map((group) => ({
        id: group.indices[0],
        t: group.text,
      }));
      const returned = await runPiPrintBatch(
        config,
        matched,
        payload.targetLang,
        batchItems,
        semaphore,
      );
      const byId = new Map<number, string>();
      for (const item of returned) {
        byId.set(item.id, item.t);
      }

      for (const group of uniqueMisses) {
        const batchId = group.indices[0];
        const translatedText = byId.get(batchId);
        if (
          typeof translatedText === "string" &&
          translatedText.trim().length > 0
        ) {
          const key = buildCacheKey(matched.id, payload.targetLang, group.text);
          cache.set(key, translatedText);
          for (const index of group.indices) {
            translations[index] = translatedText;
          }
        }
      }
    }

    const durationMs = Date.now() - startedAt;
    return jsonResponse(200, {
      translations,
      meta: {
        model: matched.id,
        thinkingPolicy: "lowest-forced",
        total: payload.texts.length,
        cacheHits,
        translated,
        durationMs,
      },
    });
  }

  async function handleRequest(req: Request): Promise<Response> {
    const requestOrigin = req.headers.get("origin");
    const allowedOrigin = isOriginAllowed(requestOrigin) ? requestOrigin : null;

    const jsonResponse: JsonResponder = (
      status,
      body,
      extraHeaders = {},
    ): Response => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json; charset=utf-8",
        ...extraHeaders,
      };
      if (allowedOrigin) {
        headers["Access-Control-Allow-Origin"] = allowedOrigin;
        headers["Vary"] = "Origin";
      }
      return new Response(JSON.stringify(body), { status, headers });
    };

    const denyOrigin = (message = "Forbidden origin"): Response =>
      jsonResponse(403, { code: "ORIGIN_DENIED", error: message });

    try {
      const host = req.headers.get("host");
      if (host !== `127.0.0.1:${actualPort}`) {
        return jsonResponse(403, {
          code: "ORIGIN_DENIED",
          error: "Forbidden host",
        });
      }

      if (req.method === "OPTIONS") {
        if (!allowedOrigin) return denyOrigin();
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": allowedOrigin,
            "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, X-Pi-Bridge",
            Vary: "Origin",
          },
        });
      }

      if (req.headers.get(BRIDGE_HEADER_NAME) !== BRIDGE_HEADER_VALUE) {
        return denyOrigin("Missing X-Pi-Bridge header");
      }

      let url: URL;
      try {
        url = new URL(req.url);
      } catch {
        throw new BridgeHttpError(400, "BAD_REQUEST", "Invalid request URL");
      }
      const pathname = url.pathname;

      if (req.method === "POST" && pathname === "/translate") {
        if (!allowedOrigin) return denyOrigin();
        const contentType = (req.headers.get("content-type") ?? "")
          .trim()
          .toLowerCase();
        if (!contentType.startsWith("application/json")) {
          return jsonResponse(415, {
            code: "BAD_REQUEST",
            error: "Content-Type must be application/json",
          });
        }
        return await handleTranslate(req, jsonResponse);
      }

      if (
        req.method === "GET" &&
        (pathname === "/health" || pathname === "/models")
      ) {
        const originHeader = req.headers.get("origin");
        if (originHeader !== null) {
          if (!allowedOrigin) return denyOrigin();
        } else {
          const secFetchSite = (req.headers.get("sec-fetch-site") ?? "")
            .trim()
            .toLowerCase();
          if (secFetchSite === "cross-site" || secFetchSite === "same-site") {
            return denyOrigin("Forbidden fetch site");
          }
        }

        if (pathname === "/health") {
          let modelCount = 0;
          try {
            const snapshot = await modelRegistry.getModels();
            modelCount = snapshot.models.length;
          } catch {
            modelCount = 0;
          }
          return jsonResponse(200, {
            status: "ok",
            mode: "pi-print-subprocess",
            bridgeVersion: config.bridgeVersion,
            protocolVersion: BRIDGE_PROTOCOL_VERSION,
            piVersion,
            offline: config.offline,
            thinkingPolicy: "lowest-forced",
            modelCount,
            allowedSchemes: [...config.allowedSchemes],
          });
        }

        const refresh = url.searchParams.get("refresh") === "1";
        const snapshot = await modelRegistry.getModels({ refresh });
        return jsonResponse(200, {
          models: snapshot.models,
          thinkingPolicy: "lowest-forced",
          offline: config.offline,
          refreshedAt: snapshot.refreshedAt,
        });
      }

      return jsonResponse(404, { code: "BAD_REQUEST", error: "Not found" });
    } catch (err) {
      if (err instanceof BridgeHttpError) {
        return jsonResponse(err.status, { code: err.code, error: err.message });
      }
      const detail = sanitizeErrorText(
        err instanceof Error ? err.message : String(err),
      );
      return jsonResponse(500, { code: "INTERNAL_ERROR", error: detail });
    }
  }

  let server: ReturnType<typeof Bun.serve>;
  try {
    server = Bun.serve({
      hostname: "127.0.0.1",
      port: config.port,
      fetch: (req) => handleRequest(req),
    });
  } catch (err) {
    killActiveChildren();
    throw err;
  }
  actualPort = server.port ?? config.port;

  return {
    port: actualPort,
    config,
    protocolVersion: BRIDGE_PROTOCOL_VERSION,
    async stop(): Promise<void> {
      if (stopped) return;
      stopped = true;
      killActiveChildren();
      try {
        await server.stop(true);
      } catch {
        // Server may already be closed.
      }
    },
  };
}

if (import.meta.main) {
  try {
    const handle = createBridgeServer();
    console.log(
      `[pi-bridge] listening on http://127.0.0.1:${handle.port} (protocol v${handle.protocolVersion}, version ${handle.config.bridgeVersion})`,
    );
    let shuttingDown = false;
    const shutdown = async (): Promise<void> => {
      if (shuttingDown) return;
      shuttingDown = true;
      try {
        await handle.stop();
      } finally {
        process.exit(0);
      }
    };
    process.on("SIGINT", () => {
      void shutdown();
    });
    process.on("SIGTERM", () => {
      void shutdown();
    });
  } catch (err) {
    process.stderr.write(
      `[pi-bridge] startup failed: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}
