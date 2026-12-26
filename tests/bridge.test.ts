import { afterEach, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  loadBridgeConfig,
  type BridgeConfig,
} from "../bridge/config.ts";
import {
  createBridgeServer,
  type BridgeServerHandle,
} from "../bridge/server.ts";

const repoRoot = path.resolve(import.meta.dir, "..");
const mockPiPath = path.join(repoRoot, "tests", "fixtures", "mock-pi.sh");
const serverEntry = path.join(repoRoot, "bridge", "server.ts");
const packageVersion = (
  JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
    version: string;
  }
).version;
const tmpBase = realpathSync(tmpdir());
const validOrigin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

const handles: BridgeServerHandle[] = [];
const tempDirs: string[] = [];

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpBase, prefix));
  tempDirs.push(dir);
  return dir;
}

function makeSandbox(): { root: string; sandbox: string } {
  const root = makeTemp("pi-bridge-test-");
  return { root, sandbox: path.join(root, "sandbox") };
}

function startServer(
  overrides: Partial<BridgeConfig> = {},
): { handle: BridgeServerHandle; sandbox: string; baseUrl: string } {
  const { sandbox } = makeSandbox();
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

function envWith(
  overrides: Record<string, string | undefined>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) result[key] = value;
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return result;
}

function withTemporaryProcessEnv<T>(
  vars: Record<string, string | undefined>,
  fn: () => T,
): T {
  const saved = new Map<string, string | undefined>();
  for (const key of Object.keys(vars)) {
    saved.set(key, process.env[key]);
    const value = vars[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function runServerCli(
  envOverrides: Record<string, string | undefined>,
  timeoutMs = 5000,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const proc = Bun.spawn([process.execPath, "run", serverEntry], {
    env: envWith(envOverrides),
    stdout: "pipe",
    stderr: "pipe",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    proc.stdout.text(),
    proc.stderr.text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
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

function jsonHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-pi-bridge": "1",
    origin: validOrigin,
    ...extra,
  };
}

async function postTranslate(
  baseUrl: string,
  body: unknown,
  headers: Record<string, string> = jsonHeaders(),
): Promise<{ status: number; body: any; headers: Headers }> {
  const response = await fetch(`${baseUrl}/translate`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const parsed = await response.json().catch(() => null);
  return { status: response.status, body: parsed, headers: response.headers };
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

describe("bridge server lifecycle and security boundaries (W01-W02)", () => {
  test("W01: loadBridgeConfig validates strict env integers, immutable defaults, and test port override", () => {
    const home = makeTemp("pi-bridge-home-");
    const baseEnv = {
      HOME: home,
      PI_BIN: mockPiPath,
      PI_SANDBOX_DIR: path.join(home, "sandbox"),
    };

    const defaults = loadBridgeConfig({ env: baseEnv });
    expect(defaults.port).toBe(18923);
    expect(defaults.piBin).toBe(mockPiPath);
    expect(defaults.offline).toBe(true);
    expect(defaults.allowedOrigins).toEqual([]);
    expect(defaults.allowedSchemes).toEqual(["chrome-extension:"]);
    expect(defaults.sandboxDir).toBe(path.join(home, "sandbox"));
    expect(defaults.maxConcurrency).toBe(2);
    expect(defaults.cacheCapacity).toBe(2000);
    expect(defaults.timeoutMs).toBe(45_000);
    expect(defaults.modelsTtlMs).toBe(60_000);
    expect(defaults.bridgeVersion).toBe(packageVersion);
    expect(Object.isFrozen(defaults)).toBe(true);
    expect(Object.isFrozen(defaults.allowedOrigins)).toBe(true);
    expect(Object.isFrozen(defaults.allowedSchemes)).toBe(true);

    const defaultSandbox = loadBridgeConfig({
      env: { HOME: home, PI_BIN: mockPiPath },
    });
    expect(defaultSandbox.sandboxDir).toBe(
      path.join(home, ".cache", "pi-browser-translation", "sandbox"),
    );
    expect(defaultSandbox.sandboxDir.startsWith("/tmp")).toBe(false);

    for (const invalidPort of ["0", "80", "1023", "65536", "18923.5", "abc", ""]) {
      expect(() =>
        loadBridgeConfig({
          env: { ...baseEnv, PI_BRIDGE_PORT: invalidPort },
        }),
      ).toThrow(/PI_BRIDGE_PORT/);
    }

    for (const invalidOverride of [1, 1023, 65536, 1.5, Number.NaN]) {
      expect(() =>
        loadBridgeConfig({ env: baseEnv, portOverride: invalidOverride }),
      ).toThrow();
    }
    expect(loadBridgeConfig({ env: baseEnv, portOverride: 0 }).port).toBe(0);
    expect(loadBridgeConfig({ env: baseEnv, portOverride: 20000 }).port).toBe(
      20000,
    );

    for (const [name, value, pattern] of [
      ["PI_MAX_CONCURRENCY", "0", /PI_MAX_CONCURRENCY/],
      ["PI_MAX_CONCURRENCY", "9", /PI_MAX_CONCURRENCY/],
      ["PI_CACHE_CAPACITY", "0", /PI_CACHE_CAPACITY/],
      ["PI_TIMEOUT_MS", "99", /PI_TIMEOUT_MS/],
      ["PI_MODELS_TTL_MS", "-1", /PI_MODELS_TTL_MS/],
    ] as const) {
      expect(() =>
        loadBridgeConfig({ env: { ...baseEnv, [name]: value } }),
      ).toThrow(pattern);
    }

    const offlineFalse = loadBridgeConfig({
      env: { ...baseEnv, PI_OFFLINE: "FALSE" },
    });
    expect(offlineFalse.offline).toBe(false);
    const offlineZero = loadBridgeConfig({
      env: { ...baseEnv, PI_OFFLINE: "0" },
    });
    expect(offlineZero.offline).toBe(false);
    const offlineYes = loadBridgeConfig({
      env: { ...baseEnv, PI_OFFLINE: "yes" },
    });
    expect(offlineYes.offline).toBe(true);

    expect(() =>
      loadBridgeConfig({ env: { ...baseEnv, PI_BIN: "   " } }),
    ).toThrow(/PI_BIN/);

    const overriddenVersion = loadBridgeConfig({
      env: baseEnv,
      bridgeVersionOverride: "9.9.9-test",
    });
    expect(overriddenVersion.bridgeVersion).toBe("9.9.9-test");
  });

  test("W01: CLI exits non-zero with clear diagnostics for invalid port and non-executable PI_BIN", async () => {
    const { sandbox } = makeSandbox();

    for (const invalidPort of ["0", "70000", "not-a-port"]) {
      const result = await runServerCli({
        PI_BRIDGE_PORT: invalidPort,
        PI_BIN: mockPiPath,
        PI_SANDBOX_DIR: sandbox,
      });
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr).toContain("PI_BRIDGE_PORT");
    }

    const badRoot = makeTemp("pi-bridge-bad-pi-");
    const nonExecutable = path.join(badRoot, "not-executable-pi");
    writeFileSync(nonExecutable, "#!/usr/bin/env bash\necho should-not-run\n");
    chmodSync(nonExecutable, 0o644);

    const result = await runServerCli({
      PI_BRIDGE_PORT: "18923",
      PI_BIN: nonExecutable,
      PI_SANDBOX_DIR: path.join(badRoot, "sandbox"),
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain("PI_BIN");
    expect(result.stderr).toContain("PATH");
    expect(result.stderr).toContain("node");
  });

  test("W01: zero-env startup creates 0o700 sandbox and /health reports version fields", async () => {
    const { sandbox } = makeSandbox();
    const handle = createBridgeServer({
      config: { port: 0, piBin: mockPiPath, sandboxDir: sandbox },
    });
    handles.push(handle);

    expect(handle.port).toBeGreaterThan(0);
    expect(handle.protocolVersion).toBe(1);
    expect(statSync(sandbox).isDirectory()).toBe(true);
    expect(statSync(sandbox).mode & 0o777).toBe(0o700);

    const response = await fetch(`http://127.0.0.1:${handle.port}/health`, {
      headers: { "x-pi-bridge": "1" },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      status: "ok",
      mode: "pi-print-subprocess",
      bridgeVersion: packageVersion,
      protocolVersion: 1,
      piVersion: "0.0.0-mock",
      offline: true,
      thinkingPolicy: "lowest-forced",
      modelCount: 3,
      allowedSchemes: ["chrome-extension:"],
    });
  });

  test("W01: stop() frees the port and kills active pi child processes", async () => {
    const { handle, sandbox, baseUrl } = startServer({ timeoutMs: 30_000 });
    writeFileSync(path.join(sandbox, ".mock-pi-sleep-seconds"), "10");

    const pending = postTranslate(baseUrl, {
      model: "mock/model-a",
      targetLang: "Simplified Chinese",
      texts: ["slow child"],
    }).catch(() => null);

    const activeDir = path.join(sandbox, ".mock-pi-active");
    await waitFor(
      () => existsSync(activeDir) && readdirSync(activeDir).length > 0,
      3000,
      "mock-pi active marker",
    );

    const markerName = readdirSync(activeDir)[0];
    const childPid = Number(markerName.split("-")[0]);
    expect(Number.isInteger(childPid)).toBe(true);

    await handle.stop();

    await Promise.race([pending, Bun.sleep(2000)]);
    await waitFor(
      () => !existsSync(activeDir) || readdirSync(activeDir).length === 0,
      2000,
      "active marker cleanup",
    );

    // The killed child should be gone (process.kill(pid, 0) throws ESRCH).
    let alive = true;
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      try {
        process.kill(childPid, 0);
        await Bun.sleep(20);
      } catch {
        alive = false;
        break;
      }
    }
    expect(alive).toBe(false);

    // The previously-bound port must be reusable immediately after stop().
    const probe = Bun.serve({
      hostname: "127.0.0.1",
      port: handle.port,
      fetch: () => new Response("ok"),
    });
    try {
      const probeResponse = await fetch(`http://127.0.0.1:${handle.port}/`);
      expect(probeResponse.status).toBe(200);
      expect(await probeResponse.text()).toBe("ok");
    } finally {
      await probe.stop(true);
    }
  });

  test("W02: enforces Host, X-Pi-Bridge, web Origin, Content-Type, and OPTIONS preflight", async () => {
    const { handle, baseUrl } = startServer();

    // 1. Spoofed Host -> 403 ORIGIN_DENIED
    const badHost = await fetch(`${baseUrl}/health`, {
      headers: {
        host: `evil.com:${handle.port}`,
        "x-pi-bridge": "1",
        origin: validOrigin,
      },
    });
    expect(badHost.status).toBe(403);
    expect(((await badHost.json()) as any).code).toBe("ORIGIN_DENIED");

    // 2. Missing X-Pi-Bridge -> 403 ORIGIN_DENIED on GET and POST
    const missingHeaderGet = await fetch(`${baseUrl}/health`, {
      headers: { origin: validOrigin },
    });
    expect(missingHeaderGet.status).toBe(403);
    expect(((await missingHeaderGet.json()) as any).code).toBe("ORIGIN_DENIED");

    const missingHeaderPost = await postTranslate(
      baseUrl,
      { model: "mock/model-a", texts: ["hello"] },
      { "content-type": "application/json", origin: validOrigin },
    );
    expect(missingHeaderPost.status).toBe(403);
    expect(missingHeaderPost.body?.code).toBe("ORIGIN_DENIED");

    // 3. Web origins (https/http/file/null/missing) are always rejected.
    for (const badOrigin of [
      "https://evil.com",
      "http://127.0.0.1",
      "file://",
      "null",
    ]) {
      const getResponse = await fetch(`${baseUrl}/health`, {
        headers: { "x-pi-bridge": "1", origin: badOrigin },
      });
      expect(getResponse.status).toBe(403);
      expect(((await getResponse.json()) as any).code).toBe("ORIGIN_DENIED");

      const optionsResponse = await fetch(`${baseUrl}/translate`, {
        method: "OPTIONS",
        headers: { origin: badOrigin },
      });
      expect(optionsResponse.status).toBe(403);
      expect(((await optionsResponse.json()) as any).code).toBe(
        "ORIGIN_DENIED",
      );
    }

    const missingOriginOptions = await fetch(`${baseUrl}/translate`, {
      method: "OPTIONS",
    });
    expect(missingOriginOptions.status).toBe(403);
    expect(((await missingOriginOptions.json()) as any).code).toBe(
      "ORIGIN_DENIED",
    );

    // 4. Valid OPTIONS preflight returns 204 + CORS headers.
    const preflight = await fetch(`${baseUrl}/translate`, {
      method: "OPTIONS",
      headers: { origin: validOrigin },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe(
      validOrigin,
    );
    expect(preflight.headers.get("access-control-allow-methods")).toBe(
      "POST, GET, OPTIONS",
    );
    expect(preflight.headers.get("access-control-allow-headers")).toBe(
      "Content-Type, X-Pi-Bridge",
    );
    expect(preflight.headers.get("vary")).toBe("Origin");

    // 5. POST /translate without Origin -> 403 ORIGIN_DENIED
    const postNoOrigin = await postTranslate(
      baseUrl,
      { model: "mock/model-a", texts: ["hello"] },
      { "content-type": "application/json", "x-pi-bridge": "1" },
    );
    expect(postNoOrigin.status).toBe(403);
    expect(postNoOrigin.body?.code).toBe("ORIGIN_DENIED");

    // 6. POST /translate with non-JSON Content-Type -> 415 BAD_REQUEST
    const wrongContentType = await postTranslate(
      baseUrl,
      { model: "mock/model-a", texts: ["hello"] },
      {
        "content-type": "text/plain",
        "x-pi-bridge": "1",
        origin: validOrigin,
      },
    );
    expect(wrongContentType.status).toBe(415);
    expect(wrongContentType.body).toEqual({
      code: "BAD_REQUEST",
      error: "Content-Type must be application/json",
    });
    expect(
      wrongContentType.headers.get("access-control-allow-origin"),
    ).toBe(validOrigin);
    expect(wrongContentType.headers.get("vary")).toBe("Origin");

    // 7. Valid extension POST succeeds with CORS headers.
    const validPost = await postTranslate(baseUrl, {
      model: "mock/model-a",
      targetLang: "Simplified Chinese",
      texts: ["Hello security"],
    });
    expect(validPost.status).toBe(200);
    expect(validPost.body.translations).toEqual([
      "[mock/model-a] Hello security",
    ]);
    expect(validPost.headers.get("access-control-allow-origin")).toBe(
      validOrigin,
    );
    expect(validPost.headers.get("vary")).toBe("Origin");

    // 8. Unknown route returns 404 BAD_REQUEST.
    const notFound = await fetch(`${baseUrl}/does-not-exist`, {
      headers: { "x-pi-bridge": "1", origin: validOrigin },
    });
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({
      code: "BAD_REQUEST",
      error: "Not found",
    });
  });

  test("W02: PI_ALLOWED_ORIGINS and PI_ALLOWED_EXT_ID lock allowed extension origins", async () => {
    const parsed = loadBridgeConfig({
      env: {
        PI_BIN: mockPiPath,
        PI_SANDBOX_DIR: path.join(tmpBase, "unused-sandbox"),
        PI_ALLOWED_ORIGINS: " chrome-extension://allowed-one , chrome-extension://allowed-two , ",
        PI_ALLOWED_EXT_ID: "ext-from-var",
        PI_ALLOWED_SCHEMES: "chrome-extension, moz-extension",
      },
    });
    expect(parsed.allowedOrigins).toEqual([
      "chrome-extension://allowed-one",
      "chrome-extension://allowed-two",
      "chrome-extension://ext-from-var",
    ]);
    expect(parsed.allowedSchemes).toEqual([
      "chrome-extension:",
      "moz-extension:",
    ]);

    const deduped = loadBridgeConfig({
      env: {
        PI_BIN: mockPiPath,
        PI_SANDBOX_DIR: path.join(tmpBase, "unused-sandbox-2"),
        PI_ALLOWED_ORIGINS: "chrome-extension://same-id",
        PI_ALLOWED_EXT_ID: "same-id",
      },
    });
    expect(deduped.allowedOrigins).toEqual(["chrome-extension://same-id"]);

    // Lock via PI_ALLOWED_EXT_ID (read directly by createBridgeServer).
    const extId = "locked-extension-id";
    const extSandbox = path.join(makeTemp("pi-bridge-ext-lock-"), "sandbox");
    const extHandle = withTemporaryProcessEnv(
      {
        PI_ALLOWED_EXT_ID: extId,
        PI_ALLOWED_ORIGINS: undefined,
      },
      () =>
        createBridgeServer({
          config: {
            port: 0,
            piBin: mockPiPath,
            sandboxDir: extSandbox,
          },
        }),
    );
    handles.push(extHandle);
    const extBase = `http://127.0.0.1:${extHandle.port}`;

    const deniedExt = "chrome-extension://not-the-locked-id";
    const deniedGet = fetch(`${extBase}/health`, {
      headers: { "x-pi-bridge": "1", origin: deniedExt },
    });
    const deniedOptions = fetch(`${extBase}/translate`, {
      method: "OPTIONS",
      headers: { origin: deniedExt },
    });
    const deniedResponses = await Promise.all([deniedGet, deniedOptions]);
    expect(deniedResponses[0].status).toBe(403);
    expect(((await deniedResponses[0].json()) as any).code).toBe(
      "ORIGIN_DENIED",
    );
    expect(deniedResponses[1].status).toBe(403);
    expect(((await deniedResponses[1].json()) as any).code).toBe(
      "ORIGIN_DENIED",
    );

    const matchingOrigin = `chrome-extension://${extId}`;
    const allowedGet = await fetch(`${extBase}/health`, {
      headers: { "x-pi-bridge": "1", origin: matchingOrigin },
    });
    expect(allowedGet.status).toBe(200);
    expect(allowedGet.headers.get("access-control-allow-origin")).toBe(
      matchingOrigin,
    );
    const allowedOptions = await fetch(`${extBase}/translate`, {
      method: "OPTIONS",
      headers: { origin: matchingOrigin },
    });
    expect(allowedOptions.status).toBe(204);

    // Lock via PI_ALLOWED_ORIGINS list.
    const listSandbox = path.join(makeTemp("pi-bridge-origin-lock-"), "sandbox");
    const listHandle = withTemporaryProcessEnv(
      {
        PI_ALLOWED_ORIGINS:
          "chrome-extension://allowed-one, chrome-extension://allowed-two",
        PI_ALLOWED_EXT_ID: undefined,
      },
      () =>
        createBridgeServer({
          config: {
            port: 0,
            piBin: mockPiPath,
            sandboxDir: listSandbox,
          },
        }),
    );
    handles.push(listHandle);
    const listBase = `http://127.0.0.1:${listHandle.port}`;

    const listDenied = await fetch(`${listBase}/health`, {
      headers: {
        "x-pi-bridge": "1",
        origin: "chrome-extension://allowed-three",
      },
    });
    expect(listDenied.status).toBe(403);

    for (const origin of [
      "chrome-extension://allowed-one",
      "chrome-extension://allowed-two",
    ]) {
      const response = await fetch(`${listBase}/health`, {
        headers: { "x-pi-bridge": "1", origin },
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("access-control-allow-origin")).toBe(origin);
    }
  });

  test("W02: GET /health and /models allow loopback no-Origin requests unless Sec-Fetch-Site is cross/same-site", async () => {
    const { baseUrl } = startServer();

    for (const pathname of ["/health", "/models"]) {
      const noOrigin = await fetch(`${baseUrl}${pathname}`, {
        headers: { "x-pi-bridge": "1" },
      });
      expect(noOrigin.status).toBe(200);

      const noneSite = await fetch(`${baseUrl}${pathname}`, {
        headers: { "x-pi-bridge": "1", "sec-fetch-site": "none" },
      });
      expect(noneSite.status).toBe(200);

      for (const site of ["cross-site", "same-site", "Cross-Site"]) {
        const blocked = await fetch(`${baseUrl}${pathname}`, {
          headers: { "x-pi-bridge": "1", "sec-fetch-site": site },
        });
        expect(blocked.status).toBe(403);
        expect(((await blocked.json()) as any).code).toBe("ORIGIN_DENIED");
      }

      const withEvilOrigin = await fetch(`${baseUrl}${pathname}`, {
        headers: {
          "x-pi-bridge": "1",
          origin: "https://evil.example",
        },
      });
      expect(withEvilOrigin.status).toBe(403);
      expect(withEvilOrigin.headers.get("access-control-allow-origin")).toBe(
        null,
      );

      const withAllowedOrigin = await fetch(`${baseUrl}${pathname}`, {
        headers: { "x-pi-bridge": "1", origin: validOrigin },
      });
      expect(withAllowedOrigin.status).toBe(200);
      expect(
        withAllowedOrigin.headers.get("access-control-allow-origin"),
      ).toBe(validOrigin);
      expect(withAllowedOrigin.headers.get("vary")).toBe("Origin");
    }
  });
});
