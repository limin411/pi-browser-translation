# Pi Browser Translation Implementation & Verification Report (S0–S4a Complete · S4b Pending Manual Smoke)

[Task Overview](README.md) · [Master Contract & ADRs](SPEC.md) · [Local Bridge Sub-Contract](specs/bridge.md) · [Cross-Browser Extension Sub-Contract](specs/extension.md) · [Plan & Acceptance Matrix](PLAN.md) · [Task Index](../../README.md)

## 1. Baseline

- **Date**: 2026-12-26
- **Base commit**: `a7c037b` (`chore: scaffold project skeleton per 2026-12-26-init spec`)
- **Candidate commit chain**:
  - S1 checkpoint: `3c31b90` (`feat(s1): implement local pi bridge, launchd generator, and W01-W04/W09 tests`)
  - S2 checkpoint: `566684f` (`feat(s2): implement extension core, Chrome MV3 adapter, build script, and W05-W08/W11 tests`)
  - S3 checkpoint: `59c73c2` (`docs(s3): complete root README, CHANGELOG 0.1.0 entry, and W10 link gate`)
  - S4a checkpoint: committed with `tests/live-bridge.test.ts` and [docs/tasks/README.md](../../README.md) (no `v0.1.0` Git tag created, no `git push`)
- **Verified environment baseline**:
  - OS: macOS `27.2.1` (`arm64`)
  - Bun: `1.3.14`
  - Node: `v24.16.0`
  - Pi: `1.12.0` (minor upgrade from `1.11.0` when the plan was written; `S0` verified all CLI flags and 9 authenticated local models remain fully compatible)
  - Google Chrome: `159.0.8154.113`
  - System tools: `/usr/bin/zip`, `/usr/bin/plutil`
  - Port `18923`: free (no leftover background processes)
  - Dependency & host isolation: zero `node_modules`, zero changes to `~/Library/LaunchAgents/local.pi.browser.translator.plist`

---

## 2. Execution Orchestration & Review Log

- **Supervisor & Reviewer**: Antigravity CLI (`agy`)
- **Coding Worker**: local `pi` CLI (`minimax-cn/DeepSeek-Flash` + `--thinking max`, proxy-cleared direct, single-writer serial, stdin temp brief)
- **Fallback edits**: `0` (all production/test code and rejection fixes were performed by the `pi` worker; `agy` wrote zero business or test code)

| Stage | Worker Rounds | `agy` Independent Review & Rejections | `agy` Fallback Edits | Local Checkpoint Commit | `agy` Independent Gate Result |
|---|---|---|---|---|---|
| **S0** | None (`agy` preflight) | Environment, tools, port `18923`, 9 models, and `pi 1.12.0` CLI flags all green | None | `a7c037b` (baseline) | PASS |
| **S1** | 1 round (`bridge/*`, `scripts/install-launchd.ts`, `W01–W04`/`W09`) | Passed file-by-file review: four-layer keyless guard, `0o700` sandbox, verbatim English `--system-prompt`, 64 KiB streaming UTF-8 limit, `504` timeout signal detection, `plutil -lint` | None | `3c31b90` | `W01–W04`/`W09`: 24 pass, 0 fail (422 expects); `Bun.build` dry-run passed |
| **S2** | 2 serial sub-briefs (`S2a` Core + `W06–W07`; `S2b` Chrome adapter + `options.html` + `build-extension.ts` + `W05`/`W08`/`W11`) | Caught a minor race during `S2a` review where `ready` could overwrite an early `SET_DISPLAY_MODE` in `content-app.js`; fixed in `S2b` with a `displayModeTouched` guard; `S2b` passed on first review | None | `566684f` | `W05–W08` + `W11` (Headless Chrome `159` CDP): 15 pass, 0 fail (513 expects); `build:chrome` passed |
| **S3** | 2 rounds (main + 1 review rejection fix) | Round 1 review caught `README.md` line 77 misclassifying `TIMEOUT` as circuit-breaking; rejected back to `pi` worker to distinguish fatal circuit-breaking errors from non-breaking transient errors, then passed re-review | None | `59c73c2` | Full `bun test` (`W01–W11`): 40 pass, 1 skip (`S4a`), 0 fail (938 expects); `build:chrome` & `release:chrome` passed |
| **S4a** | 2 rounds (main + 1 live-run rejection fix) | First proxy-cleared live run passed 38/39 assertions; line 213 overly required the English word `quoted` to remain untranslated inside `"quoted value"`. Returned to `pi` worker to check Chinese translation + quote marks + `C:\tools\pi` path preservation, then reran green | None | S4a commit (with this report) | `PI_LIVE_TEST=1`: 1 pass, 0 fail (47 expects); default `bun test` still skips `S4a` (40 pass, 1 skip, 0 fail) |

---

## 3. Offline Gate Verification (`W01–W11` · Independent `agy` Execution)

Commands and exit codes:

- `bun test` → **exit 0** (40 pass, 1 skip, 0 fail, 938 `expect()` calls, 3.50s)
- `bun run build:chrome` → **exit 0** (produced `dist/chrome/`)
- `bun run release:chrome` → **exit 0** (produced `dist/pi-browser-translation-chrome-v0.1.0.zip`)
- `bun run scripts/install-launchd.ts --dry-run --out <tmp> && /usr/bin/plutil -lint <tmp>` → **exit 0** (`<tmp>: OK`)

| ID | Expected Standard | Actual Result | Evidence Path | Status |
|---|---|---|---|---|
| **W01** | Invalid port/`PI_BIN` exits non-zero; zero-env creates `0o700` sandbox; `/health` exposes `bridgeVersion`/`protocolVersion: 1`; shutdown releases port and cleans subprocesses | All 4 tests passed; sandbox mode verified `0o700`, `/health` returned `bridgeVersion: "0.1.0"` and `protocolVersion: 1`, `stop()` exited subprocesses and immediately freed port | [tests/bridge.test.ts](../../../../tests/bridge.test.ts) | **PASS** |
| **W02** | `Host` + `X-Pi-Bridge: 1` + `Origin` allowlist + `OPTIONS` + `Content-Type` + `Sec-Fetch-Site` + `PI_ALLOWED_ORIGINS`/`PI_ALLOWED_EXT_ID` matrix | All 3 security matrix suites passed (bad `Host`, missing header, web `Origin`, `Origin`-less `POST`, and unpinned extension ID returned `403 ORIGIN_DENIED`; non-JSON `POST` returned `415`; valid calls returned `200`/`204`) | [tests/bridge.test.ts](../../../../tests/bridge.test.ts) | **PASS** |
| **W03** | `GET /models` parses headers/trailing spaces/stderr noise + `?refresh=1`; required `model`/`targetLang` validation; unknown model refreshes once then returns `422` with 0 spawns; exact `argv`/`cwd`/English prompt/`\u003c/segments_json` escape | All 6 tests passed, asserting 10 isolation flags + `--offline` + `--provider`/`--model` + `--thinking off` + full English prompt + lossless stdin fence escaping | [tests/models.test.ts](../../../../tests/models.test.ts) | **PASS** |
| **W04** | Model-isolated LRU, `Semaphore(2)` peak `<=2`, fenced JSON, missing IDs uncached, 64 KiB UTF-8 cap (multibyte Chinese + chunked streaming), `504 TIMEOUT`, `502 AUTH_ERROR`, `422 MODEL_UNAVAILABLE`, secret redaction | All 8 tests passed; 4-way concurrency peaked at `=== 2`, chunked/multibyte payloads `> 65536` bytes returned `413`, timeout returned `504` and released semaphore | [tests/protocol.test.ts](../../../../tests/protocol.test.ts) | **PASS** |
| **W05** | Zero `chrome.`/`browser.` in `extension/core/**`; zero third-party deps or `node_modules`; zero hardcoded user home paths; zero `innerHTML`/`insertAdjacentHTML` and zero hardcoded test/worker models in production | Static scan passed with 0 violations | [tests/build.test.ts](../../../../tests/build.test.ts) | **PASS** |
| **W06** | `dom-extractor.js` skips code/hidden/nested/short/punctuation/pure-Chinese elements; strips `.pi-trans-node` clones; losslessly splits `>3000`-char paragraphs at sentence boundaries | All 3 tests passed; re-joined chunks matched 100% losslessly with every chunk `<= 3000` chars | [tests/core.test.ts](../../../../tests/core.test.ts) | **PASS** |
| **W07** | `20` items / `3000` chars / `180ms` flush with generation tokens; single-node reassembly and no `has-node` on partial failure; `textContent` XSS defense; style measurement before `has-node`; fatal banner circuit breaker vs non-fatal transient errors; context menu + `storage.onChanged` sync; settings inactive-model warning, save blocking, and version/protocol mismatch alerts | All 9 tests passed (433 assertions green) | [tests/core.test.ts](../../../../tests/core.test.ts) | **PASS** |
| **W08** | Complete `dist/chrome/` output, byte-identical root `assets/logo/` icons, SemVer (`0.2.0-rc.1` `version_name`) injection, minimal permissions without `commands`, no top-level `import`/`export` in `content.js`, valid `--zip`, unknown `--target` exits 1, `Bun.build` dry-run graph check | Passed; `dist/pi-browser-translation-chrome-v0.1.0.zip` and temp rc zip verified via `unzip -l` | [tests/build.test.ts](../../../../tests/build.test.ts) · [scripts/build-extension.ts](../../../../scripts/build-extension.ts) | **PASS** |
| **W09** | `--dry-run --out <tmp>` plist passes `/usr/bin/plutil -lint` with exit 0; `PATH` includes `pi`/`node`/`bun` dirs; no secrets/model/proxy; real `LaunchAgents` untouched | All 3 tests passed, `plutil -lint` reported `OK`, `~/Library/LaunchAgents/` untouched | [tests/launchd.test.ts](../../../../tests/launchd.test.ts) · [scripts/install-launchd.ts](../../../../scripts/install-launchd.ts) | **PASS** |
| **W10** | Scan all relative Markdown links across root `README.md`, `CHANGELOG.md`, `assets/logo/README.md`, `docs/ROADMAP.md`, `docs/tasks/README.md`, and this task directory | Zero broken links; all relative targets exist | [tests/build.test.ts](../../../../tests/build.test.ts) | **PASS** |
| **W11** | Headless Chrome `159` native CDP (Bun `WebSocket`, zero npm deps): `bilingual` `display: block`, `replace` keeps original `<a>` with exact font-size restoration (`32px`/`18px`) and `0` `removeChild` calls, untranslated paragraphs remain visible, hiding restores 100%, XSS produces zero `<img>` and `window.__xss === undefined`, `options.html` throws zero uncaught errors and renders inactive-model/version-drift states | Real Blink/V8 run passed on the first attempt (`~1.0s`); `finally` closed Chrome and deleted temp profile | [tests/browser-dom.test.ts](../../../../tests/browser-dom.test.ts) | **PASS** |

---

## 4. `S4a` · CLI Live `pi` Integration Log (Independent `agy` Execution)

- **Command**:
  ```bash
  env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY \
    PI_LIVE_TEST=1 bun test tests/live-bridge.test.ts
  ```
- **Network mode**: proxy-cleared direct (matches `launchd` environment)
- **Authorized translation test model**: `minimax-cn/MiniMax-M3.1-Flash` (test-only; never hardcoded as a production default)
- **Effective thinking level**: request sends `--thinking off`, auto-clamped by local Pi `1.12.0` to the model's lowest tier `low` (`thinkingPolicy: "lowest-forced"`)
- **Measured metrics** (final rerun, 47 assertions, `4.29s`, exit `0`):
  - Local Pi version: `1.12.0`
  - Real model call batches: `2` (batch 1: technical English + CLI/URL/Chinese preservation; batch 2: prompt injection + `</segments_json>` fence escape + quotes/backslashes/newlines)
  - Total `POST /translate` requests: `4` (2 live calls + 1 full cache hit + 1 nonexistent model `422` zero-fallback check)
  - Live batch latency: `min = 1681ms` / `median = 1975ms` / `max = 2269ms`
  - Cache-hit batch latency: `1ms` (`cacheHits = 3`, `translated = 0`, identical output)
  - Nonexistent model response: `HTTP 422 MODEL_UNAVAILABLE` (zero silent fallback)
  - JSON parse & anti-injection success rate: `2 / 2` (`100%`)
- **Evidence file**: [tests/live-bridge.test.ts](../../../../tests/live-bridge.test.ts)

---

## 5. `S4b` · Chrome `159` Manual Smoke Testing (`S01–S06` · Pending Handoff)

> Branded Chrome `159.0.8154.113` silently ignores `--load-extension`, and CLI cannot click native context menus (see [SPEC.md `P7`](SPEC.md#2-local-environment-and-platform-hard-constraints)). `dist/chrome/` is up to date, port `18923` is free, and **no background daemon was left running**; awaiting user Chrome `159` smoke results before tagging `v0.1.0`.

| Case | Operator | Expected Criteria | Actual Result | Status |
|---|---|---|---|---|
| **S01** | User | Load `dist/chrome/` in Chrome `159`, open settings via toolbar icon, fetch 9 models without secrets, confirm version/protocol `1`, select `minimax-cn/MiniMax-M3.1-Flash`, save | Pending user test | **PENDING** |
| **S02** | User | Reload an English tech article (code blocks/headings/lists/inline `<a>`), toggle via `Pi 网页翻译` context menu, switch Bilingual ↔ Translation-Only and hide/restore; verify 0ms switching and 100% DOM/link restoration | Pending user test | **PENDING** |
| **S03** | User | Switch to an unavailable/unselected model and trigger translation; confirm top-right error banner, no scroll spam, "Open settings" works, and recovery after restoring `minimax-cn/MiniMax-M3.1-Flash` | Pending user test | **PENDING** |
| **S04** | User | Enable translation on a pure Chinese page and verify bridge logs show virtually zero `pi` spawns | Pending user test | **PENDING** |
| **S05** | User | Verify normal page DevTools Console `fetch("http://127.0.0.1:18923/translate", ...)` is blocked by CORS / `403 ORIGIN_DENIED`, and extension works with `PI_ALLOWED_ORIGINS` pinned | Pending user test | **PENDING** |
| **S06** | User (optional) | After explicit consent, run `bun run install:launchd` to install/load plist and verify autostart + clean stop/restart with no lingering subprocesses | Pending user consent/test | **PENDING** |

---

## 6. Defect Regression & Wave 2 Backlog

- **Defect regression log**:
  - `S2a → S2b`: Added `displayModeTouched` guard to `extension/core/content-app.js` so async `storage.get` cannot overwrite an early `SET_DISPLAY_MODE`. Full `W01–W11` and `S4a` passed on final code.
  - `S3`: Corrected `README.md` so timeout is not described as circuit-breaking; reran full `W01–W11` green.
  - `S4a`: Relaxed over-strict assertion in `tests/live-bridge.test.ts` that expected the English word `quoted` verbatim after translation, checking Chinese translation + quote chars + path preservation instead; reran `S4a` and full `W01–W11` green.
- **Release gate**: Annotated Git tag `v0.1.0` will be created only after `S4b` closes and receives user confirmation; no `git push` was run.
- **Wave 2+ backlog**: Firefox / Safari `BrowserAdapter` adapters, `bun:sqlite` persistent translation cache, and per-site auto-translate allowlist (see [docs/ROADMAP.md](../../../ROADMAP.md)).
