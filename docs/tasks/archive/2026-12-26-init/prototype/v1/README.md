# High-Fidelity Settings Interactive Prototype · v1 (Synced to `r11` Contract & Blue Mushroom Logo)

[Back to Task Overview](../../README.md) · [Logo Spec](../../../../../../assets/logo/README.md) · [Cross-Browser Extension Sub-Contract](../../specs/extension.md) · [Local Bridge Sub-Contract](../../specs/bridge.md)

**Zero-dependency single-file prototype**: Open [index.html](index.html) directly in a browser (works offline via `file://`, no CDN / no `node_modules` / no `innerHTML`).

## Covered Interactions & States

The dashed toolbar at the top is a **prototype simulation console** (visually separated from the real extension UI below) allowing one-click switching across all contract states:

1. **Minimal Settings Page View** (maps to `options.html` + `options-app.js`):
   - Brand header and `favicon` synced to the minimal mushroom logo (see [assets/logo](../../../../../../assets/logo/README.md)), plus a `16px` icon preview inside the simulated context menu header; header version badge dynamically binds `APP_VERSION`.
   - `Local port` (`1024–65535` validation + live loopback URL preview) + read-only keyless security notice (`Host` + `X-Pi-Bridge: 1` + extension `Origin` allowlist).
   - `Translation model *` (**no "default/auto" option**; embeds metadata for all 9 local Pi `1.11.0` models verified on 2026-12-26; auto-fetches on open and supports refreshing the model list).
   - Read-only locked `Thinking level` row (fixed to `--thinking off`, noting Pi auto-clamps to the lowest supported tier).
   - Two-option `Display mode` card (`双语对照` bilingual default / `仅译文（覆盖原文）` translation-only, 0ms lossless switching).
   - `Target language` quick chips and custom input, context-menu usage note (zero shortcuts), dirty-state indicator, and "Test local connection" diagnostics card (with extension/bridge version, protocol version, same-protocol drift warning, and protocol mismatch alert).
2. **Simulated Scenarios**:
   - Connected normally (9 models ready) / First open (connected directly, awaiting explicit model choice) / Saved model unavailable (`422 MODEL_UNAVAILABLE` highlighted red with selection retained) / Bridge version drift (restart `launchd` reminder) / Extension origin denied (`403 ORIGIN_DENIED`) / Bridge offline / No available models (empty list) / Translation timeout (`504`, non-circuit-breaking) / XSS error escaping check.
3. **Web Page Effect & Context Menu View**:
   - Right-click inside the simulated web page (or click the "Open context menu" button) to open the `Pi 网页翻译` menu and test toggling translation, radio-switching Bilingual / Translation-Only, and opening settings.
   - Demonstrates real non-destructive CSS replacement: heading font sizes and list `::marker` restore accurately, code blocks are skipped, untranslated paragraphs never go blank, and inline links restore 100% when switching back to bilingual or hiding translations.
   - Reproduces the floating top-right `.pi-trans-error-banner` (fatal circuit-breaking vs non-breaking `504` timeout) and light/dark theme switching.
