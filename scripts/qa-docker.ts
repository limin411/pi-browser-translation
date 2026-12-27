import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const SUPPORTED_QA_BROWSERS = ["firefox", "edge"] as const;
export type QaBrowser = (typeof SUPPORTED_QA_BROWSERS)[number];
export const SUPPORTED_QA_MODES = ["headless", "vnc"] as const;
export type QaMode = (typeof SUPPORTED_QA_MODES)[number];

const DEFAULT_QA_PORT = 6080;
const REPO_ROOT = path.resolve(import.meta.dir, "..");
const DOCKER_CONTEXT_DIR = "docker";
// Keep archive portable across GNU tar and macOS bsdtar without xattr failure.
const TAR_CREATE_FLAGS = ["--no-xattrs"];
const WORKSPACE_TAR_EXCLUDES = [
  "--exclude=./.git",
  "--exclude=.git",
  "--exclude=./node_modules",
  "--exclude=node_modules",
  "--exclude=./dist",
  "--exclude=dist",
  "--exclude=*.zip",
  "--exclude=./*.zip",
  "--exclude=.DS_Store",
  "--exclude=*.DS_Store",
];

export interface QaDockerArgs {
  readonly browser: QaBrowser;
  readonly mode: QaMode;
  readonly port: number;
  readonly noBuild: boolean;
  readonly dockerHost?: string;
  readonly commandArgs: string[];
}

export interface DockerBuildArgsOptions {
  readonly browser: QaBrowser;
  readonly dockerfilePath: string;
  readonly contextDir: string;
}

export interface DockerCreateArgsOptions {
  readonly browser: QaBrowser;
  readonly mode: QaMode;
  readonly port: number;
  readonly tag: string;
  readonly commandArgs?: readonly string[];
}

export interface QaDockerRunOptions {
  readonly browser: QaBrowser;
  readonly mode?: QaMode;
  readonly port?: number;
  readonly noBuild?: boolean;
  readonly dockerHost?: string;
  readonly commandArgs?: readonly string[];
}

interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface CommandOptions {
  readonly cwd?: string;
  readonly env?: Record<string, string | undefined>;
  readonly stdinFile?: string;
  readonly activeChildren?: Set<ReturnType<typeof Bun.spawn>>;
}

function isQaBrowser(value: string): value is QaBrowser {
  return (SUPPORTED_QA_BROWSERS as readonly string[]).includes(value);
}

function isQaMode(value: string): value is QaMode {
  return (SUPPORTED_QA_MODES as readonly string[]).includes(value);
}

function validatePortValue(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `Invalid --port "${String(port)}": expected an integer between 1 and 65535`,
    );
  }
}

export function parseQaDockerArgs(argv: readonly string[]): QaDockerArgs {
  let browser: QaBrowser | undefined;
  let mode: QaMode = "headless";
  let port = DEFAULT_QA_PORT;
  let noBuild = false;
  let dockerHost: string | undefined;
  const commandArgs: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const original = argv[i];
    if (original === "--") {
      commandArgs.push(...argv.slice(i + 1));
      break;
    }

    let flag = original;
    let inlineValue: string | undefined;
    if (original.startsWith("--") && original.includes("=")) {
      const eq = original.indexOf("=");
      flag = original.slice(0, eq);
      inlineValue = original.slice(eq + 1);
    }
    const takeValue = (): string => {
      if (inlineValue !== undefined) return inlineValue;
      const next = argv[i + 1];
      if (next === undefined) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      return next;
    };
    const takeNonEmptyValue = (label: string): string => {
      const value = takeValue().trim();
      if (!value) {
        throw new Error(`${label} value must be non-empty`);
      }
      return value;
    };
    const rejectInlineValue = (): void => {
      if (inlineValue !== undefined) {
        throw new Error(`${flag} does not accept a value`);
      }
    };

    switch (flag) {
      case "--browser": {
        const value = takeNonEmptyValue("--browser");
        if (!isQaBrowser(value)) {
          throw new Error(
            `Unsupported --browser "${value}": expected ${SUPPORTED_QA_BROWSERS.join(" or ")}`,
          );
        }
        browser = value;
        break;
      }
      case "--mode": {
        const value = takeNonEmptyValue("--mode");
        if (!isQaMode(value)) {
          throw new Error(
            `Unsupported --mode "${value}": expected ${SUPPORTED_QA_MODES.join(" or ")}`,
          );
        }
        mode = value;
        break;
      }
      case "--port": {
        const value = takeNonEmptyValue("--port");
        if (!/^\d+$/.test(value)) {
          throw new Error(
            `Invalid --port "${value}": expected an integer between 1 and 65535`,
          );
        }
        const parsedPort = Number(value);
        validatePortValue(parsedPort);
        port = parsedPort;
        break;
      }
      case "--no-build":
        rejectInlineValue();
        noBuild = true;
        break;
      case "--docker-host":
        dockerHost = takeNonEmptyValue("--docker-host");
        break;
      default:
        throw new Error(`Unknown argument: ${original}`);
    }
  }

  if (browser === undefined) {
    throw new Error(
      `Missing required --browser flag: expected ${SUPPORTED_QA_BROWSERS.join(" or ")}`,
    );
  }

  return {
    browser,
    mode,
    port,
    noBuild,
    ...(dockerHost !== undefined ? { dockerHost } : {}),
    commandArgs,
  };
}

export function isRemoteDockerHost(
  dockerHost: string | null | undefined,
): boolean {
  if (typeof dockerHost !== "string") return false;
  const trimmed = dockerHost.trim().toLowerCase();
  return /^(?:ssh|tcp|http|https):\/\//.test(trimmed);
}

export function extractSshTarget(
  dockerHost: string | null | undefined,
): string | null {
  if (typeof dockerHost !== "string") return null;
  const trimmed = dockerHost.trim();
  if (!/^ssh:\/\//i.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (!parsed.hostname) return null;

  let username = parsed.username;
  try {
    username = decodeURIComponent(username);
  } catch {
    username = parsed.username;
  }

  const target = username ? `${username}@${parsed.hostname}` : parsed.hostname;
  return parsed.port ? `-p ${parsed.port} ${target}` : target;
}

export function buildDockerImageTag(browser: QaBrowser): string {
  if (!isQaBrowser(browser)) {
    throw new Error(`Unsupported QA browser: ${String(browser)}`);
  }
  return `pi-browser-translation-qa-${browser}:local`;
}

export function buildDockerBuildArgs(
  options: DockerBuildArgsOptions,
): string[] {
  const { browser, dockerfilePath, contextDir } = options;
  if (!isQaBrowser(browser)) {
    throw new Error(`Unsupported QA browser: ${String(browser)}`);
  }
  if (!dockerfilePath.trim()) {
    throw new Error("dockerfilePath must be non-empty");
  }
  if (!contextDir.trim()) {
    throw new Error("contextDir must be non-empty");
  }

  const args = ["build"];
  if (browser === "edge") {
    args.push("--platform", "linux/amd64");
  }
  args.push(
    "-f",
    dockerfilePath,
    "-t",
    buildDockerImageTag(browser),
    contextDir,
  );
  return args;
}

export function buildDockerCreateArgs(
  options: DockerCreateArgsOptions,
): string[] {
  const { browser, mode, port, tag } = options;
  const commandArgs = options.commandArgs ?? [];
  if (!isQaBrowser(browser)) {
    throw new Error(`Unsupported QA browser: ${String(browser)}`);
  }
  if (!isQaMode(mode)) {
    throw new Error(`Unsupported QA mode: ${String(mode)}`);
  }
  validatePortValue(port);
  if (!tag.trim()) {
    throw new Error("tag must be non-empty");
  }

  const args = ["create", "--init", "--shm-size=2g"];
  if (browser === "edge") {
    args.push("--platform", "linux/amd64");
  }
  if (mode === "vnc") {
    args.push("-i", "-p", `127.0.0.1:${port}:6080`);
  }
  args.push(tag, mode, ...commandArgs);
  return args;
}

function formatCommandOutput(result: CommandResult): string {
  const parts = [result.stderr.trim(), result.stdout.trim()].filter(
    (part) => part.length > 0,
  );
  if (parts.length === 0) return "(no output)";
  const combined = parts.join("\n");
  return combined.length > 2000
    ? `...${combined.slice(combined.length - 2000)}`
    : combined;
}

async function runCapturedCommand(
  command: readonly string[],
  options: CommandOptions = {},
): Promise<CommandResult> {
  const proc = Bun.spawn({
    cmd: Array.from(command),
    ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
    stdin:
      options.stdinFile !== undefined ? Bun.file(options.stdinFile) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  options.activeChildren?.add(proc);
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  options.activeChildren?.delete(proc);
  return { exitCode: exitCode ?? 1, stdout, stderr };
}

async function runInheritedCommand(
  command: readonly string[],
  options: CommandOptions = {},
): Promise<number> {
  const proc = Bun.spawn({
    cmd: Array.from(command),
    ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  options.activeChildren?.add(proc);
  const exitCode = await proc.exited;
  options.activeChildren?.delete(proc);
  return exitCode ?? 1;
}

export async function runQaDocker(
  options: QaDockerRunOptions,
): Promise<number> {
  const browser = options.browser;
  if (!isQaBrowser(browser)) {
    throw new Error(`Unsupported QA browser: ${String(browser)}`);
  }
  const mode = options.mode ?? "headless";
  if (!isQaMode(mode)) {
    throw new Error(`Unsupported QA mode: ${String(mode)}`);
  }
  const port = options.port ?? DEFAULT_QA_PORT;
  validatePortValue(port);
  const noBuild = options.noBuild === true;
  const commandArgs = options.commandArgs ? [...options.commandArgs] : [];
  const dockerHost = (
    options.dockerHost ??
    process.env.DOCKER_HOST?.trim() ??
    ""
  ).trim();

  const dockerBin = Bun.which("docker");
  if (!dockerBin) {
    throw new Error(
      "docker binary not found on PATH. Install Docker CLI/Desktop and retry.",
    );
  }

  const dockerEnv: Record<string, string | undefined> = { ...process.env };
  if (dockerHost) {
    dockerEnv.DOCKER_HOST = dockerHost;
  } else {
    delete dockerEnv.DOCKER_HOST;
  }

  const dockerfilePath = path.join(DOCKER_CONTEXT_DIR, `Dockerfile.${browser}`);
  const dockerfileAbsPath = path.join(REPO_ROOT, dockerfilePath);
  const tag = buildDockerImageTag(browser);

  let containerId: string | null = null;
  let tempDir: string | null = null;
  const activeChildren = new Set<ReturnType<typeof Bun.spawn>>();

  const removeContainerSync = (): void => {
    if (!containerId) return;
    const id = containerId;
    containerId = null;
    Bun.spawnSync({
      cmd: [dockerBin, "rm", "-f", id],
      cwd: REPO_ROOT,
      env: dockerEnv,
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
  };

  const removeTempDirSync = (): void => {
    if (!tempDir) return;
    const dir = tempDir;
    tempDir = null;
    rmSync(dir, { recursive: true, force: true });
  };

  const onSignal = (signal: NodeJS.Signals): void => {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    for (const child of activeChildren) {
      child.kill();
    }
    activeChildren.clear();
    removeContainerSync();
    removeTempDirSync();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };

  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  try {
    if (!noBuild) {
      if (!existsSync(dockerfileAbsPath)) {
        throw new Error(`Dockerfile not found: ${dockerfilePath}`);
      }
      const buildArgs = buildDockerBuildArgs({
        browser,
        dockerfilePath,
        contextDir: DOCKER_CONTEXT_DIR,
      });
      process.stdout.write(`[qa-docker] Building ${tag}\n`);
      const buildExit = await runInheritedCommand([dockerBin, ...buildArgs], {
        cwd: REPO_ROOT,
        env: dockerEnv,
        activeChildren,
      });
      if (buildExit !== 0) {
        throw new Error(`docker build failed with exit code ${buildExit}`);
      }
    }

    const tarBin = Bun.which("tar") ?? "/usr/bin/tar";
    if (!existsSync(tarBin)) {
      throw new Error("tar binary not found on PATH");
    }

    tempDir = mkdtempSync(path.join(tmpdir(), "pi-qa-docker-"));
    const tarballPath = path.join(tempDir, "workspace.tar");
    const tarResult = await runCapturedCommand(
      [
        tarBin,
        ...TAR_CREATE_FLAGS,
        "-cf",
        tarballPath,
        ...WORKSPACE_TAR_EXCLUDES,
        "-C",
        REPO_ROOT,
        ".",
      ],
      {
        env: { ...process.env, COPYFILE_DISABLE: "1" },
        activeChildren,
      },
    );
    if (tarResult.exitCode !== 0) {
      throw new Error(
        `Failed to pack workspace tarball (exit ${tarResult.exitCode}):\n${formatCommandOutput(tarResult)}`,
      );
    }

    const createArgs = buildDockerCreateArgs({
      browser,
      mode,
      port,
      tag,
      commandArgs,
    });
    const createResult = await runCapturedCommand([dockerBin, ...createArgs], {
      cwd: REPO_ROOT,
      env: dockerEnv,
      activeChildren,
    });
    if (createResult.exitCode !== 0) {
      throw new Error(
        `docker create failed (exit ${createResult.exitCode}):\n${formatCommandOutput(createResult)}`,
      );
    }
    const createdLines = createResult.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const createdId = createdLines.at(-1);
    if (!createdId) {
      throw new Error(
        `docker create did not return a container ID:\n${formatCommandOutput(createResult)}`,
      );
    }
    containerId = createdId;

    const copyResult = await runCapturedCommand(
      [dockerBin, "cp", "-", `${createdId}:/workspace`],
      {
        cwd: REPO_ROOT,
        env: dockerEnv,
        stdinFile: tarballPath,
        activeChildren,
      },
    );
    if (copyResult.exitCode !== 0) {
      throw new Error(
        `docker cp failed (exit ${copyResult.exitCode}):\n${formatCommandOutput(copyResult)}`,
      );
    }

    if (mode === "vnc") {
      if (isRemoteDockerHost(dockerHost)) {
        const sshTarget = extractSshTarget(dockerHost);
        if (sshTarget) {
          process.stdout.write(
            `SSH tunnel: ssh -N -L ${port}:127.0.0.1:${port} ${sshTarget}\n`,
          );
        } else {
          process.stdout.write(
            "Remote Docker host detected; forward the remote published port to reach noVNC.\n",
          );
        }
        process.stdout.write(`Then open http://127.0.0.1:${port}/vnc.html\n`);
      } else {
        process.stdout.write(
          `noVNC available at http://127.0.0.1:${port}/vnc.html\n`,
        );
      }
    }

    const startExit = await runInheritedCommand(
      [dockerBin, "start", "-a", createdId],
      { cwd: REPO_ROOT, env: dockerEnv, activeChildren },
    );
    return startExit;
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    removeContainerSync();
    removeTempDirSync();
  }
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<number> {
  const parsed = parseQaDockerArgs(argv);
  return runQaDocker(parsed);
}

if (import.meta.main) {
  try {
    const exitCode = await main();
    if (exitCode !== 0) {
      process.exitCode = exitCode;
    }
  } catch (err) {
    process.stderr.write(
      `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}
