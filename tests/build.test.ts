import { describe, test } from "bun:test";

describe("static boundaries, Chrome MV3 build, and doc link checks (W05, W08, W10)", () => {
  test.todo("W05: enforces zero chrome/browser globals in extension/core, zero third-party deps, zero hardcoded user home paths, and zero unsafe HTML sinks");
  test.todo("W08: builds dist/chrome with SemVer manifest injection, root assets/logo icons, --zip archive, and Bun.build dry-run graph checks");
  test.todo("W10: verifies all relative Markdown links resolve to existing files");
});
