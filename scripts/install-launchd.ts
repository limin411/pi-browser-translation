export const LAUNCHD_LABEL = "local.pi.browser.translator";

export interface LaunchdOptions {
  readonly dryRun: boolean;
  readonly outPath?: string;
  readonly port?: number;
  readonly allowedOrigins?: string;
  readonly proxy?: string;
}

export function parseLaunchdCliArgs(_argv: readonly string[]): LaunchdOptions {
  throw new Error("Not implemented: scripts/install-launchd.ts#parseLaunchdCliArgs");
}

export function generateLaunchdPlist(_options: LaunchdOptions): string {
  throw new Error("Not implemented: scripts/install-launchd.ts#generateLaunchdPlist");
}

export async function main(_argv: readonly string[] = Bun.argv.slice(2)): Promise<void> {
  throw new Error("Not implemented: scripts/install-launchd.ts#main");
}

if (import.meta.main) {
  await main();
}
