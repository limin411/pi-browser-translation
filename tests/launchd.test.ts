import { afterEach, describe, expect, test } from "bun:test";
import {
  accessSync,
  constants,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dir, "..");
const installScript = path.join(repoRoot, "scripts", "install-launchd.ts");
const tmpBase = realpathSync(tmpdir());
const realLaunchAgentPlist = path.join(
  homedir(),
  "Library",
  "LaunchAgents",
  "local.pi.browser.translator.plist",
);

const tempDirs: string[] = [];

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpBase, prefix));
  tempDirs.push(dir);
  return dir;
}

async function runInstall(args: readonly string[]): Promise<{
  stdout: string;
  stderr: string;
  exitCode: number;
}> {
  const proc = Bun.spawn(
    [process.execPath, "run", installScript, ...args],
    {
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
      signal: AbortSignal.timeout(10_000),
    },
  );
  const [stdout, stderr, exitCode] = await Promise.all([
    proc.stdout.text(),
    proc.stderr.text(),
    proc.exited,
  ]);
  return { stdout, stderr, exitCode };
}

function plutilLint(filePath: string): {
  exitCode: number;
  stdout: string;
  stderr: string;
} {
  const result = Bun.spawnSync(["/usr/bin/plutil", "-lint", filePath], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode ?? 1,
    stdout: String(result.stdout ?? ""),
    stderr: String(result.stderr ?? ""),
  };
}

function plutilJson(filePath: string): any {
  const result = Bun.spawnSync(
    ["/usr/bin/plutil", "-convert", "json", "-o", "-", filePath],
    { stdout: "pipe", stderr: "pipe" },
  );
  expect(result.exitCode).toBe(0);
  return JSON.parse(String(result.stdout ?? ""));
}

function requireWhich(name: string): string {
  const resolved = Bun.which(name);
  expect(resolved).not.toBeNull();
  if (!resolved) throw new Error(`Missing executable in PATH: ${name}`);
  return resolved;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failures.
    }
  }
});

describe("macOS launchd plist generator (W09)", () => {
  test("W09: generates valid plutil-checked plist with dynamic paths and no secrets/proxy", async () => {
    const beforeExists = existsSync(realLaunchAgentPlist);
    const beforeContent = beforeExists
      ? readFileSync(realLaunchAgentPlist, "utf8")
      : null;
    const beforeMtime = beforeExists
      ? statSync(realLaunchAgentPlist).mtimeMs
      : null;

    const tempDir = makeTemp("launchd-test-");
    const outPath = path.join(tempDir, "nested", "output.plist");

    const result = await runInstall(["--dry-run", "--out", outPath]);
    expect(result.exitCode).toBe(0);
    expect(expectedNoStderr(result.stderr)).toBe(true);
    expect(existsSync(outPath)).toBe(true);

    const lint = plutilLint(outPath);
    expect(lint.exitCode).toBe(0);
    expect(lint.stdout).toContain("OK");

    const plist = plutilJson(outPath);
    expect(plist.Label).toBe("local.pi.browser.translator");

    const piPath = requireWhich("pi");
    const nodePath = requireWhich("node");
    const bunPath = requireWhich("bun");
    const home = homedir();
    const expectedBun = Bun.which("bun") ?? process.execPath;

    expect(Array.isArray(plist.ProgramArguments)).toBe(true);
    expect(plist.ProgramArguments).toEqual([
      expectedBun,
      "run",
      path.join(repoRoot, "bridge", "server.ts"),
    ]);
    expect(path.isAbsolute(plist.ProgramArguments[0])).toBe(true);
    expect(plist.WorkingDirectory).toBe(repoRoot);

    const env = plist.EnvironmentVariables as Record<string, string>;
    expect(env.HOME).toBe(home);
    expect(env.PI_BIN).toBe(piPath);
    expect(path.isAbsolute(env.PI_BIN)).toBe(true);
    expect(existsSync(env.PI_BIN)).toBe(true);
    accessSync(env.PI_BIN, constants.X_OK);
    expect(env.PI_BRIDGE_PORT).toBe("18923");
    expect(env.PI_OFFLINE).toBe("1");

    const pathEntries = env.PATH.split(":");
    expect(new Set(pathEntries).size).toBe(pathEntries.length);
    for (const requiredDir of [
      path.dirname(piPath),
      path.dirname(nodePath),
      path.dirname(bunPath),
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
      "/usr/sbin",
      "/sbin",
    ]) {
      expect(pathEntries).toContain(requiredDir);
    }

    expect(plist.StandardOutPath).toBe(
      path.join(home, ".cache", "pi-browser-translation", "bridge.out.log"),
    );
    expect(plist.StandardErrorPath).toBe(
      path.join(home, ".cache", "pi-browser-translation", "bridge.err.log"),
    );
    expect(plist.RunAtLoad).toBe(true);
    expect(plist.KeepAlive).toBe(true);

    // Default plist must contain no token, model, or proxy env variables.
    expect(Object.keys(env).sort()).toEqual([
      "HOME",
      "PATH",
      "PI_BIN",
      "PI_BRIDGE_PORT",
      "PI_OFFLINE",
    ]);
    for (const key of Object.keys(env)) {
      expect(/token|secret|api[_-]?key|model|proxy/i.test(key)).toBe(false);
    }
    expect(env.HTTP_PROXY).toBeUndefined();
    expect(env.HTTPS_PROXY).toBeUndefined();
    expect(env.ALL_PROXY).toBeUndefined();

    // The real user LaunchAgents plist must remain untouched.
    expect(existsSync(realLaunchAgentPlist)).toBe(beforeExists);
    if (beforeExists) {
      expect(readFileSync(realLaunchAgentPlist, "utf8")).toBe(beforeContent);
      expect(statSync(realLaunchAgentPlist).mtimeMs).toBe(beforeMtime);
    }
  });

  test("W09: supports --port, --allowed-origins, --proxy with XML escaping, and stdout dry-run", async () => {
    const tempDir = makeTemp("launchd-options-");
    const outPath = path.join(tempDir, "options.plist");
    const proxy = "http://127.0.0.1:7890/?a=1&b=<x>";
    const allowedOrigins =
      "chrome-extension://option-id,chrome-extension://second-id";

    const result = await runInstall([
      "--dry-run",
      "--out",
      outPath,
      "--port",
      "19123",
      "--allowed-origins",
      allowedOrigins,
      "--proxy",
      proxy,
    ]);
    expect(result.exitCode).toBe(0);
    expect(plutilLint(outPath).exitCode).toBe(0);

    const rawXml = readFileSync(outPath, "utf8");
    expect(rawXml).toContain("&amp;");
    expect(rawXml).toContain("&lt;");

    const plist = plutilJson(outPath);
    const env = plist.EnvironmentVariables as Record<string, string>;
    expect(env.PI_BRIDGE_PORT).toBe("19123");
    expect(env.PI_ALLOWED_ORIGINS).toBe(allowedOrigins);
    expect(env.HTTP_PROXY).toBe(proxy);
    expect(env.HTTPS_PROXY).toBe(proxy);
    expect(Object.keys(env).sort()).toEqual([
      "HOME",
      "HTTPS_PROXY",
      "HTTP_PROXY",
      "PATH",
      "PI_ALLOWED_ORIGINS",
      "PI_BIN",
      "PI_BRIDGE_PORT",
      "PI_OFFLINE",
    ]);
    for (const key of Object.keys(env)) {
      expect(/token|secret|api[_-]?key|model/i.test(key)).toBe(false);
    }

    const stdoutResult = await runInstall(["--dry-run"]);
    expect(stdoutResult.exitCode).toBe(0);
    expect(stdoutResult.stdout.startsWith('<?xml version="1.0"')).toBe(true);
    expect(stdoutResult.stdout).toContain(
      "<string>local.pi.browser.translator</string>",
    );

    const stdoutPlistPath = path.join(tempDir, "stdout.plist");
    writeFileSync(stdoutPlistPath, stdoutResult.stdout);
    expect(plutilLint(stdoutPlistPath).exitCode).toBe(0);
  });

  test("W09: rejects invalid ports and unknown arguments without writing a plist", async () => {
    const tempDir = makeTemp("launchd-invalid-");

    for (const invalidPort of ["0", "80", "1023", "65536", "abc", ""]) {
      const outPath = path.join(
        tempDir,
        `invalid-${invalidPort || "empty"}.plist`,
      );
      const result = await runInstall([
        "--dry-run",
        "--port",
        invalidPort,
        "--out",
        outPath,
      ]);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toLowerCase()).toContain("port");
      expect(existsSync(outPath)).toBe(false);
    }

    const unknown = await runInstall(["--dry-run", "--not-a-flag"]);
    expect(unknown.exitCode).not.toBe(0);
    expect(unknown.stderr).toContain("Unknown argument");
  });
});

function expectedNoStderr(stderr: string): boolean {
  return stderr.trim().length === 0;
}
