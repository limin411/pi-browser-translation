import { afterEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildCacheKey, LRUCache } from "../bridge/cache.ts";
import type { BridgeConfig } from "../bridge/config.ts";
import { Semaphore } from "../bridge/pi-runner.ts";
import {
  parseTranslationArray,
  validateTranslatePayload,
} from "../bridge/protocol.ts";
import {
  createBridgeServer,
  type BridgeServerHandle,
} from "../bridge/server.ts";

const repoRoot = path.resolve(import.meta.dir, "..");
const mockPiPath = path.join(repoRoot, "tests", "fixtures", "mock-pi.sh");
const tmpBase = realpathSync(tmpdir());
const validOrigin = "chrome-extension://protocol-test-extension-id";

const handles: BridgeServerHandle[] = [];
const tempDirs: string[] = [];

interface MockCall {
  readonly dir: string;
  readonly argv: string[];
  readonly cwd: string;
  readonly stdin: string;
}

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpBase, prefix));
  tempDirs.push(dir);
  return dir;
}

function makeSandbox(): string {
  return path.join(makeTemp("pi-protocol-test-"), "sandbox");
}

function startServer(
  overrides: Partial<BridgeConfig> = {},
): { handle: BridgeServerHandle; sandbox: string; baseUrl: string } {
  const sandbox = makeSandbox();
  const handle = createBridgeServer({
    config: {
      port: 0,
      piBin: mockPiPath,
      sandboxDir: sandbox,
      ...overrides,
    },
  });
  handles.push(handle);
  return { handle, sandbox, baseUrl: `http://127.0.0.1:${handle.port}` };
}

function readMockCalls(sandboxDir: string): MockCall[] {
  const root = path.join(sandboxDir, ".mock-pi-calls");
  if (!existsSync(root)) return [];
  const dirs = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const dir = path.join(root, entry.name);
      return { dir, mtime: statSync(dir).mtimeMs };
    })
    .sort((a, b) => a.mtime - b.mtime || a.dir.localeCompare(b.dir));

  return dirs.map(({ dir }) => {
    const argvBuf = readFileSync(path.join(dir, "argv.bin"));
    const argv: string[] = [];
    let start = 0;
    for (let i = 0; i < argvBuf.length; i += 1) {
      if (argvBuf[i] === 0) {
        argv.push(argvBuf.subarray(start, i).toString("utf8"));
        start = i + 1;
      }
    }
    if (start < argvBuf.length) {
      argv.push(argvBuf.subarray(start).toString("utf8"));
    }
    return {
      dir,
      argv,
      cwd: readFileSync(path.join(dir, "cwd.txt"), "utf8").trim(),
      stdin: readFileSync(path.join(dir, "stdin.txt"), "utf8"),
    };
  });
}

function jsonHeaders(): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-pi-bridge": "1",
    origin: validOrigin,
  };
}

async function postTranslate(
  baseUrl: string,
  body: unknown,
): Promise<{ status: number; body: any; text: string }> {
  const response = await fetch(`${baseUrl}/translate`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { status: response.status, body: parsed, text };
}

function printCalls(sandboxDir: string): MockCall[] {
  return readMockCalls(sandboxDir).filter((call) =>
    call.argv.includes("--print")
  );
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 3000,
  label = "condition",
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await Bun.sleep(10);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function postChunkedWithoutLength(
  port: number,
  bodyBytes: Uint8Array,
  headers: Record<string, string>,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        path: "/translate",
        method: "POST",
        headers: {
          ...headers,
          "transfer-encoding": "chunked",
        },
      },
      (res) => {
        const chunks: Uint8Array[] = [];
        res.on("data", (chunk) => {
          chunks.push(Buffer.from(chunk));
        });
        res.on("end", () => {
          const merged = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode ?? 0, text: merged });
        });
      },
    );
    req.on("error", reject);
    const chunkSize = 4096;
    for (let offset = 0; offset < bodyBytes.length; offset += chunkSize) {
      req.write(
        Buffer.from(
          bodyBytes.subarray(
            offset,
            Math.min(offset + chunkSize, bodyBytes.length),
          ),
        ),
      );
    }
    req.end();
  });
}

afterEach(async () => {
  for (const handle of handles.splice(0)) {
    try {
      await handle.stop();
    } catch {
      // Ignore cleanup failures.
    }
  }
  for (const dir of tempDirs.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failures.
    }
  }
});

describe("bridge cache, concurrency, payload limits, and error mapping (W04)", () => {
  test("W04: LRU cache refreshes recency, evicts oldest beyond capacity, and stays model-scoped", async () => {
    expect(buildCacheKey("modelA", "French", "hello")).toBe(
      "modelA::French::hello",
    );

    const cache = new LRUCache(2);
    expect(cache.size).toBe(0);
    cache.set("a", "1");
    cache.set("b", "2");
    expect(cache.size).toBe(2);
    expect(cache.get("a")).toBe("1"); // refresh a; b becomes oldest
    cache.set("c", "3"); // evict b
    expect(cache.size).toBe(2);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe("1");
    expect(cache.get("c")).toBe("3");
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.get("a")).toBeUndefined();

    const cache2 = new LRUCache(2);
    cache2.set("x", "1");
    cache2.set("y", "2");
    cache2.set("x", "1b"); // updating existing key refreshes recency
    cache2.set("z", "3"); // evict y
    expect(cache2.get("y")).toBeUndefined();
    expect(cache2.get("x")).toBe("1b");
    expect(cache2.get("z")).toBe("3");
    expect(cache2.size).toBe(2);

    const { sandbox, baseUrl } = startServer();
    const texts = ["cache alpha", "cache beta"];

    const first = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts,
    });
    expect(first.status).toBe(200);
    expect(first.body.translations).toEqual([
      "[mock/model-a] cache alpha",
      "[mock/model-a] cache beta",
    ]);
    expect(first.body.meta.cacheHits).toBe(0);
    expect(first.body.meta.translated).toBe(2);
    expect(printCalls(sandbox).length).toBe(1);

    const second = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts,
    });
    expect(second.status).toBe(200);
    expect(second.body.translations).toEqual(first.body.translations);
    expect(second.body.meta.cacheHits).toBe(2);
    expect(second.body.meta.translated).toBe(0);
    expect(printCalls(sandbox).length).toBe(1);

    const switched = await postTranslate(baseUrl, {
      model: "mock/model-b",
      texts,
    });
    expect(switched.status).toBe(200);
    expect(switched.body.translations).toEqual([
      "[mock/model-b] cache alpha",
      "[mock/model-b] cache beta",
    ]);
    expect(switched.body.meta.cacheHits).toBe(0);
    expect(switched.body.meta.translated).toBe(2);
    expect(printCalls(sandbox).length).toBe(2);
    expect(printCalls(sandbox)[1].argv).toContain("model-b");

    const backToA = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts,
    });
    expect(backToA.status).toBe(200);
    expect(backToA.body.translations).toEqual(first.body.translations);
    expect(backToA.body.meta.cacheHits).toBe(2);
    expect(printCalls(sandbox).length).toBe(2);
  });

  test("W04: Semaphore(2) caps 4 concurrent requests at 2 simultaneous mock-pi processes", async () => {
    const sem = new Semaphore(1);
    await sem.acquire();
    let secondAcquired = false;
    const waiting = sem.acquire().then(() => {
      secondAcquired = true;
    });
    await Bun.sleep(10);
    expect(secondAcquired).toBe(false);
    sem.release();
    await waiting;
    expect(secondAcquired).toBe(true);
    sem.release();

    const { sandbox, baseUrl } = startServer({ maxConcurrency: 2 });
    writeFileSync(path.join(sandbox, ".mock-pi-sleep-seconds"), "0.35");

    let peak = 0;
    let polling = true;
    const activeDir = path.join(sandbox, ".mock-pi-active");
    const pollPromise = (async () => {
      while (polling) {
        if (existsSync(activeDir)) {
          peak = Math.max(peak, readdirSync(activeDir).length);
        }
        await Bun.sleep(10);
      }
    })();

    const texts = ["sem one", "sem two", "sem three", "sem four"];
    const results = await Promise.all(
      texts.map((text) =>
        postTranslate(baseUrl, { model: "mock/model-a", texts: [text] })
      ),
    );
    polling = false;
    await pollPromise;

    for (let i = 0; i < results.length; i += 1) {
      expect(results[i].status).toBe(200);
      expect(results[i].body.translations).toEqual([
        `[mock/model-a] ${texts[i]}`,
      ]);
    }
    expect(peak).toBeLessThanOrEqual(2);
    expect(peak).toBe(2);
    expect(printCalls(sandbox).length).toBe(4);
    expect(
      !existsSync(activeDir) || readdirSync(activeDir).length === 0,
    ).toBe(true);
  });

  test("W04: Markdown-fenced JSON output is parsed cleanly", async () => {
    const { sandbox, baseUrl } = startServer();
    writeFileSync(path.join(sandbox, ".mock-pi-response-mode"), "fenced");

    const result = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["Fence one", "Fence two"],
    });
    expect(result.status).toBe(200);
    expect(result.body.translations).toEqual([
      "[mock/model-a] Fence one",
      "[mock/model-a] Fence two",
    ]);
    expect(result.body.meta.translated).toBe(2);
  });

  test("W04: partial missing IDs remain empty and do not pollute the cache", async () => {
    const { sandbox, baseUrl } = startServer();
    const modeFile = path.join(sandbox, ".mock-pi-response-mode");
    writeFileSync(modeFile, "partial");

    const texts = ["Part zero", "Part one", "Part two"];
    const partial = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts,
    });
    expect(partial.status).toBe(200);
    expect(partial.body.translations).toEqual([
      "[mock/model-a] Part zero",
      "",
      "[mock/model-a] Part two",
    ]);
    expect(partial.body.meta.cacheHits).toBe(0);
    expect(partial.body.meta.translated).toBe(3);
    expect(printCalls(sandbox).length).toBe(1);

    writeFileSync(modeFile, "normal");
    const retried = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts,
    });
    expect(retried.status).toBe(200);
    expect(retried.body.translations).toEqual([
      "[mock/model-a] Part zero",
      "[mock/model-a] Part one",
      "[mock/model-a] Part two",
    ]);
    expect(retried.body.meta.cacheHits).toBe(2);
    expect(retried.body.meta.translated).toBe(1);
    expect(printCalls(sandbox).length).toBe(2);

    const secondCall = printCalls(sandbox)[1];
    const inner = secondCall.stdin.slice(
      "<segments_json>\n".length,
      secondCall.stdin.length - "\n</segments_json>\n".length,
    );
    expect(JSON.parse(inner)).toEqual([{ id: 1, t: "Part one" }]);
  });

  test("W04: payloads over 65536 UTF-8 bytes are rejected with 413 including Content-Length, multibyte, and chunked streaming", async () => {
    const { sandbox, baseUrl } = startServer();

    // 1. Plain ASCII body with Content-Length > 65536.
    const asciiBody = JSON.stringify({
      model: "mock/model-a",
      texts: ["a".repeat(70_000)],
    });
    expect(new TextEncoder().encode(asciiBody).byteLength).toBeGreaterThan(
      65_536,
    );
    const asciiResponse = await fetch(`${baseUrl}/translate`, {
      method: "POST",
      headers: jsonHeaders(),
      body: asciiBody,
    });
    expect(asciiResponse.status).toBe(413);
    expect(((await asciiResponse.json()) as any).code).toBe(
      "PAYLOAD_TOO_LARGE",
    );

    // 2. Multi-byte UTF-8 Chinese body: < 65536 JS chars but > 65536 bytes.
    const chineseBody = JSON.stringify({
      model: "mock/model-a",
      targetLang: "Simplified Chinese",
      texts: Array.from({ length: 30 }, () => "汉".repeat(730)),
    });
    expect(chineseBody.length).toBeLessThan(65_536);
    expect(new TextEncoder().encode(chineseBody).byteLength).toBeGreaterThan(
      65_536,
    );
    const chineseResponse = await fetch(`${baseUrl}/translate`, {
      method: "POST",
      headers: jsonHeaders(),
      body: chineseBody,
    });
    expect(chineseResponse.status).toBe(413);
    expect(((await chineseResponse.json()) as any).code).toBe(
      "PAYLOAD_TOO_LARGE",
    );

    // 3. Chunked streaming body with NO Content-Length header.
    const streamingBody = JSON.stringify({
      model: "mock/model-a",
      texts: ["x".repeat(70_000)],
    });
    const streamingBytes = new TextEncoder().encode(streamingBody);
    expect(streamingBytes.byteLength).toBeGreaterThan(65_536);
    const streamedResponse = await postChunkedWithoutLength(
      Number(new URL(baseUrl).port),
      streamingBytes,
      jsonHeaders(),
    );
    expect(streamedResponse.status).toBe(413);
    expect(JSON.parse(streamedResponse.text).code).toBe("PAYLOAD_TOO_LARGE");

    expect(printCalls(sandbox).length).toBe(0);
  });

  test("W04: timeout returns exact 504 TIMEOUT and releases the semaphore for the next request", async () => {
    const { sandbox, baseUrl } = startServer({
      timeoutMs: 300,
      maxConcurrency: 1,
    });
    const sleepFile = path.join(sandbox, ".mock-pi-sleep-seconds");
    writeFileSync(sleepFile, "5");

    const started = Date.now();
    const timedOut = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["Timeout me"],
    });
    expect(timedOut.status).toBe(504);
    expect(timedOut.body).toEqual({
      code: "TIMEOUT",
      error: "翻译请求超时，请稍后重试或切换更快的模型",
    });
    expect(Date.now() - started).toBeLessThan(3000);

    rmSync(sleepFile, { force: true });
    const activeDir = path.join(sandbox, ".mock-pi-active");
    await waitFor(
      () => !existsSync(activeDir) || readdirSync(activeDir).length === 0,
      2000,
      "timeout child cleanup",
    );

    const after = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["After timeout"],
    });
    expect(after.status).toBe(200);
    expect(after.body.translations).toEqual([
      "[mock/model-a] After timeout",
    ]);
    expect(printCalls(sandbox).length).toBe(2);
  });

  test("W04: runtime auth and model-unavailable errors map without silent fallback and redact secrets", async () => {
    const { sandbox, baseUrl } = startServer();
    const modeFile = path.join(sandbox, ".mock-pi-response-mode");

    writeFileSync(modeFile, "auth-error");
    const authResult = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["Auth case"],
    });
    expect(authResult.status).toBe(502);
    expect(authResult.body.code).toBe("AUTH_ERROR");
    expect(authResult.body.error).toContain("模型 mock/model-a 鉴权失败");
    expect(printCalls(sandbox).length).toBe(1);

    writeFileSync(modeFile, "model-not-found");
    const unavailableResult = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["Model gone"],
    });
    expect(unavailableResult.status).toBe(422);
    expect(unavailableResult.body.code).toBe("MODEL_UNAVAILABLE");
    expect(unavailableResult.body.error).toContain("模型 mock/model-a 不可用");
    expect(printCalls(sandbox).length).toBe(2);

    for (const call of printCalls(sandbox)) {
      const modelIndex = call.argv.indexOf("--model");
      expect(call.argv[modelIndex + 1]).toBe("model-a");
      const providerIndex = call.argv.indexOf("--provider");
      expect(call.argv[providerIndex + 1]).toBe("mock");
    }

    writeFileSync(modeFile, "upstream-error");
    const upstreamResult = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["Upstream case"],
    });
    expect(upstreamResult.status).toBe(502);
    expect(upstreamResult.body.code).toBe("UPSTREAM_ERROR");
    expect(upstreamResult.body.error).not.toContain("sk-secret1234567890");
    expect(upstreamResult.body.error).toContain("[REDACTED]");

    writeFileSync(modeFile, "normal");
    const recovered = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: ["Model gone"],
    });
    expect(recovered.status).toBe(200);
    expect(recovered.body.translations).toEqual([
      "[mock/model-a] Model gone",
    ]);
  });

  test("W04: uncached batch over 12000 chars returns 400 and payload helpers enforce limits", async () => {
    const { sandbox, baseUrl } = startServer();

    const oversizedBatch = await postTranslate(baseUrl, {
      model: "mock/model-a",
      texts: Array.from({ length: 4 }, (_, i) => `${i}${"y".repeat(3999)}`),
    });
    expect(oversizedBatch.status).toBe(400);
    expect(oversizedBatch.body.code).toBe("BAD_REQUEST");
    expect(printCalls(sandbox).length).toBe(0);

    const payload = validateTranslatePayload({
      model: "mock/model-a",
      texts: ["  trimmed  ", 123, "keep", ...Array.from({ length: 40 }, (_, i) => `item-${i}`)],
    });
    expect(payload.targetLang).toBe("Simplified Chinese");
    expect(payload.texts.length).toBe(30);
    expect(payload.texts[0]).toBe("trimmed");
    expect(payload.texts[1]).toBe("");
    expect(payload.texts[2]).toBe("keep");

    expect(parseTranslationArray('```json\n[{"id":0,"t":"ok"}]\n```')).toEqual([
      { id: 0, t: "ok" },
    ]);
    expect(() => parseTranslationArray("not json at all")).toThrow();
    expect(() => parseTranslationArray('{"id":0,"t":"not an array"}')).toThrow();
  });
});
