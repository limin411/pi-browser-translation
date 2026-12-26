export const SUPPORTED_TARGETS = ["chrome"] as const;
export type ExtensionTarget = (typeof SUPPORTED_TARGETS)[number];

export interface BuildExtensionOptions {
  readonly target: ExtensionTarget;
  readonly outDir?: string;
  readonly zip: boolean;
  readonly versionOverride?: string;
}

export interface ManifestVersionFields {
  readonly version: string;
  readonly version_name?: string;
}

export function resolveManifestVersion(_semver: string): ManifestVersionFields {
  throw new Error("Not implemented: scripts/build-extension.ts#resolveManifestVersion");
}

export async function buildExtension(_options: BuildExtensionOptions): Promise<void> {
  throw new Error("Not implemented: scripts/build-extension.ts#buildExtension");
}

export async function main(_argv: readonly string[] = Bun.argv.slice(2)): Promise<void> {
  throw new Error("Not implemented: scripts/build-extension.ts#main");
}

if (import.meta.main) {
  await main();
}
