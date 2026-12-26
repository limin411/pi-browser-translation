import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { DEFAULT_BRIDGE_PORT } from "../bridge/config.ts";

export const LAUNCHD_LABEL = "local.pi.browser.translator";

export interface LaunchdOptions {
  readonly dryRun: boolean;
  readonly outPath?: string;
  readonly port?: number;
  readonly allowedOrigins?: string;
  readonly proxy?: string;
}

function parsePortValue(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `Invalid --port value "${raw}": expected an integer between 1024 and 65535`,
    );
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1024 || value > 65535) {
    throw new Error(
      `Invalid --port value "${raw}": expected an integer between 1024 and 65535`,
    );
  }
  return value;
}

export function parseLaunchdCliArgs(argv: readonly string[]): LaunchdOptions {
  let dryRun = false;
  let outPath: string | undefined;
  let port: number | undefined;
  let allowedOrigins: string | undefined;
  let proxy: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const original = argv[i];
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

    switch (flag) {
      case "--dry-run":
        if (inlineValue !== undefined) {
          throw new Error("--dry-run does not accept a value");
        }
        dryRun = true;
        break;
      case "--out":
        outPath = takeValue();
        if (!outPath.trim()) throw new Error("--out path must be non-empty");
        break;
      case "--port":
        port = parsePortValue(takeValue());
        break;
      case "--allowed-origins": {
        const value = takeValue().trim();
        allowedOrigins = value.length > 0 ? value : undefined;
        break;
      }
      case "--proxy": {
        const value = takeValue().trim();
        if (!value) throw new Error("--proxy URL must be non-empty");
        proxy = value;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${original}`);
    }
  }

  return {
    dryRun,
    ...(outPath !== undefined ? { outPath } : {}),
    ...(port !== undefined ? { port } : {}),
    ...(allowedOrigins !== undefined ? { allowedOrigins } : {}),
    ...(proxy !== undefined ? { proxy } : {}),
  };
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface ResolvedLaunchdPaths {
  readonly bunPath: string;
  readonly piPath: string;
  readonly nodePath: string;
  readonly repoRoot: string;
  readonly home: string;
  readonly serverPath: string;
  readonly pathValue: string;
}

function resolveLaunchdPaths(): ResolvedLaunchdPaths {
  const whichBun = Bun.which("bun");
  const bunPath = whichBun ?? (process.execPath || "");
  if (!bunPath) {
    throw new Error(
      "Unable to locate the bun executable (Bun.which('bun') and process.execPath are empty)",
    );
  }

  const piPath = Bun.which("pi");
  if (!piPath) {
    throw new Error(
      "Unable to locate 'pi' in PATH. Install pi or add its bin directory to PATH before generating the launchd plist.",
    );
  }

  const nodePath = Bun.which("node");
  if (!nodePath) {
    throw new Error(
      "Unable to locate 'node' in PATH. pi requires Node.js; install node or add its bin directory to PATH.",
    );
  }

  const repoRoot = path.resolve(import.meta.dir, "..");
  const home = homedir();
  const serverPath = path.join(repoRoot, "bridge", "server.ts");

  const pathDirs: string[] = [];
  const addDir = (dir: string) => {
    if (dir && !pathDirs.includes(dir)) pathDirs.push(dir);
  };
  addDir(path.dirname(piPath));
  addDir(path.dirname(nodePath));
  addDir(path.dirname(bunPath));
  for (const standard of [
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
  ]) {
    addDir(standard);
  }

  return {
    bunPath,
    piPath,
    nodePath,
    repoRoot,
    home,
    serverPath,
    pathValue: pathDirs.join(":"),
  };
}

export function generateLaunchdPlist(options: LaunchdOptions): string {
  const resolved = resolveLaunchdPaths();
  const port = options.port ?? DEFAULT_BRIDGE_PORT;

  const envEntries: Array<[string, string]> = [
    ["HOME", resolved.home],
    ["PATH", resolved.pathValue],
    ["PI_BIN", resolved.piPath],
    ["PI_BRIDGE_PORT", String(port)],
    ["PI_OFFLINE", "1"],
  ];

  const allowedOrigins = options.allowedOrigins?.trim();
  if (allowedOrigins) {
    envEntries.push(["PI_ALLOWED_ORIGINS", allowedOrigins]);
  }

  const proxy = options.proxy?.trim();
  if (proxy) {
    envEntries.push(["HTTP_PROXY", proxy], ["HTTPS_PROXY", proxy]);
  }

  const outLog = path.join(
    resolved.home,
    ".cache",
    "pi-browser-translation",
    "bridge.out.log",
  );
  const errLog = path.join(
    resolved.home,
    ".cache",
    "pi-browser-translation",
    "bridge.err.log",
  );

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "  <key>Label</key>",
    `  <string>${xmlEscape(LAUNCHD_LABEL)}</string>`,
    "  <key>ProgramArguments</key>",
    "  <array>",
    `    <string>${xmlEscape(resolved.bunPath)}</string>`,
    "    <string>run</string>",
    `    <string>${xmlEscape(resolved.serverPath)}</string>`,
    "  </array>",
    "  <key>WorkingDirectory</key>",
    `  <string>${xmlEscape(resolved.repoRoot)}</string>`,
    "  <key>EnvironmentVariables</key>",
    "  <dict>",
  ];

  for (const [key, value] of envEntries) {
    lines.push(`    <key>${xmlEscape(key)}</key>`);
    lines.push(`    <string>${xmlEscape(value)}</string>`);
  }

  lines.push(
    "  </dict>",
    "  <key>StandardOutPath</key>",
    `  <string>${xmlEscape(outLog)}</string>`,
    "  <key>StandardErrorPath</key>",
    `  <string>${xmlEscape(errLog)}</string>`,
    "  <key>RunAtLoad</key>",
    "  <true/>",
    "  <key>KeepAlive</key>",
    "  <true/>",
    "</dict>",
    "</plist>",
    "",
  );

  return lines.join("\n");
}

export async function main(
  argv: readonly string[] = Bun.argv.slice(2),
): Promise<void> {
  const options = parseLaunchdCliArgs(argv);
  const xml = generateLaunchdPlist(options);
  const home = homedir();

  if (options.dryRun) {
    if (options.outPath !== undefined) {
      const outPath = path.resolve(options.outPath);
      mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileSync(outPath, xml, "utf8");
    } else {
      process.stdout.write(xml);
    }
    return;
  }

  const outPath = options.outPath !== undefined
    ? path.resolve(options.outPath)
    : path.join(home, "Library", "LaunchAgents", `${LAUNCHD_LABEL}.plist`);
  const logDir = path.join(home, ".cache", "pi-browser-translation");
  mkdirSync(logDir, { recursive: true, mode: 0o700 });
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, xml, "utf8");

  const plutilBin = Bun.which("plutil") ?? "/usr/bin/plutil";
  const lint = Bun.spawnSync([plutilBin, "-lint", outPath], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (lint.exitCode !== 0) {
    const detail = [String(lint.stderr ?? ""), String(lint.stdout ?? "")]
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .join(" | ");
    throw new Error(
      `plutil -lint failed for ${outPath}${detail ? `: ${detail}` : ""}`,
    );
  }

  console.log(`Generated launchd plist: ${outPath}`);
  console.log(`Load it with: launchctl bootstrap gui/$(id -u) "${outPath}"`);
  console.log(
    `Restart it with: launchctl kickstart -k gui/$(id -u)/${LAUNCHD_LABEL}`,
  );
  console.log(
    'Note: overseas model providers may require a proxy. Re-run with --proxy <url>, or configure "httpProxy" in ~/.pi/agent/settings.json.',
  );
}

if (import.meta.main) {
  try {
    await main();
  } catch (err) {
    process.stderr.write(
      `${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exit(1);
  }
}
