## Summary

<!-- Briefly describe what this PR changes and why. -->

## Related Issue

<!-- Closes #123 -->

## Verification Checklist

- [ ] `bun run check` passes (Biome lint & formatting)
- [ ] `bun run check:models -- --offline` passes
- [ ] `bun test` passes (or `PI_SKIP_BROWSER_TEST=1 bun test` if Chrome is unavailable)
- [ ] `bun run build:chrome` succeeds cleanly
- [ ] No `chrome.*` / `browser.*` globals introduced under `extension/core/`
- [ ] No `innerHTML` / `outerHTML` / `insertAdjacentHTML` introduced in production code
- [ ] All 8 locales updated if user-facing copy changed
