# Pi Browser Translation: Lightweight Plain-Text Bilingual Web Translator (Chrome First)

**DRAFT r14 · Pending Approval to Freeze & Implement · 2026-12-26** · Revision chain: [r1](changelog/r1.md) → [r2](changelog/r2.md) → [r3](changelog/r3.md) → [r4](changelog/r4.md) → [r5](changelog/r5.md) → [r6](changelog/r6.md) → [r7](changelog/r7.md) → [r8](changelog/r8.md) → [r9](changelog/r9.md) → [r10](changelog/r10.md) → [r11](changelog/r11.md) → [r12](changelog/r12.md) → [r13](changelog/r13.md) → [r14](changelog/r14.md) (blue minimal mushroom [Logo Design & Icon Pack](../../../../assets/logo/README.md) and [Settings Interactive Prototype v1](prototype/v1/README.md) completed; production source code and build artifacts not yet created)

[Master Contract & ADRs](SPEC.md) · [Local Bridge Sub-Contract](specs/bridge.md) · [Cross-Browser Extension Sub-Contract](specs/extension.md) · [Plan & Verification](PLAN.md) · [Logo Spec](../../../../assets/logo/README.md) · [Interactive Prototype v1](prototype/v1/README.md) · [Task Index](../../README.md)

> [!NOTE]
> **Zero Third-Party npm Dependencies + Keyless Zero Config + Explicit Model Selection / Lowest Thinking + Lossless Bilingual/Replace Switching + Context-Menu Only (Chrome First)**: Relies solely on native Bun `1.3.14` capabilities and the global Pi `1.11.0` CLI (on-demand `pi --print`, zero resident process when idle); keyless loopback security (`Host` + `X-Pi-Bridge: 1` + extension `Origin` allowlist); supports **Bilingual** and **Translation Only (Replace Original)** display modes (non-destructive 0ms pure-CSS switching that does not break React/Vue DOMs); **registers no global shortcuts**—all page controls live under the page context menu; **Wave 1 delivers Chrome MV3 only**.

**Goal**: For low-frequency on-demand reading of long foreign-language articles with zero cloud relay and zero API key storage in the extension, build a minimal zero-config, offline-testable plain-text web translation extension and local `pi` bridge service on macOS supporting instant model switching, lossless bilingual/replace toggling, and future multi-browser expansion.

**Local Verification Conclusion (tested 2026-12-26)**: The overall approach is **an excellent fit for this machine** (Bun `1.3.14`, Node `v24.16.0`, Pi `1.11.0`, and Chrome `159.0.8154.113` are ready, port `18923` is free, and Pi offline cold start measures only `~0.19s`). All 9 available local models were tested for `--thinking off` lowest-tier clamping and zero-fallback `--model` failure behavior. Pathing, timeouts, multi-browser layering, explicit model selection, in-page error banners, keyless loopback security, dual display modes, context menus, finalized English system prompt, Chrome-first scoping, zero-dependency versioning, cross-machine private Git conventions, and the full orchestration/testing protocol for **`agy` supervision + local `pi` worker execution across `S0 → S4a` up to `S4b` manual handoff** are complete (see [r2](changelog/r2.md) → [r14](changelog/r14.md) and [SPEC.md §2](SPEC.md#2-local-environment-and-platform-hard-constraints)).

**Implementation Orchestration and Two Special Model Authorizations (strictly separated; neither is a production default)**:
- **Coding Worker (`r13`)**: **Antigravity CLI (`agy`) continuously executes `S0 → S4a` until `S4b` manual handoff**, responsible for task dispatching, independent code review, and independent gate verification. Coding is delegated to the local **`pi`** CLI pinned to **`minimax-cn/DeepSeek-Flash`** + `--thinking max` (verified in `models-store.json` to support native `max` thinking without clamping). See [PLAN.md §2.1](PLAN.md#21-execution-orchestration-agy-supervision-and-local-pi-worker).
- **Live Translation Verification Model (`r6`)**: The user authorized **unlimited budget during testing/verification** for local `pi` model **`minimax-cn/MiniMax-M3.1-Flash`** (`--thinking off`, auto-clamped to `low`, used solely for `S4a` real `pi --print` integration/anti-injection regression and `S4b` `S01–S06` smoke testing; merge gates `W01–W11` remain completely offline at zero cost). See [PLAN.md §4](PLAN.md#4-live-integration-and-chrome-159-manual-smoke-testing).

---

## Wave 1 (Chrome First) Deliverables

| # | Deliverable | Path | Browser Coupling | Core Responsibility |
|---|---|---|---|---|
| **1** | **Zero-Dependency Local Bridge Service** | `bridge/` (`server.ts`, `pi-runner.ts`, `models.ts`, `protocol.ts`, `cache.ts`, `config.ts`) | **Browser-agnostic** | Listens on `127.0.0.1:18923`; `Host` + `X-Pi-Bridge: 1` + multi-browser `Origin` allowlist; `GET /health` exposes `bridgeVersion`/`protocolVersion`; `GET /models` listing; required explicit model + `--thinking off` lowest tier + zero-fallback error mapping; model-isolated `LRUCache(2000)` + `Semaphore(2)` |
| **2** | **Cross-Browser Shared Core** | `extension/core/` (`adapter.js`, `protocol.js`, `dom-extractor.js`, `batch-queue.js`, `renderer.js`, `*-app.js`) | **Zero browser APIs** | Abstract `BrowserAdapter` interface (including `contextMenus`, `storage.onChanged`, `openOptionsPage`, `meta.extensionVersion`); minimal settings page (port + required model + display mode + target language + version drift/protocol warnings); non-destructive bilingual/replace switching; plain-text extraction and large micro-batching; floating in-page error banner + fatal circuit breaker |
| **3** | **Chrome MV3 Thin Adapter** | `extension/adapters/chrome/` (`manifest.json`, `adapter.js`, `background.js`, `content.js`, `options.{html,js}`) | **Chrome MV3 only** | Wraps `chrome.{storage,runtime,tabs,action,contextMenus}`; zero-shortcut least-privilege MV3 manifest and options page (icons copied from repo root `assets/logo/` at build time) |
| **4** | **Zero-Dependency Versioning & Build Scaffolding** | `package.json` (zero-dep version SSOT), `scripts/build-extension.ts`, `scripts/install-launchd.ts` | `--target chrome` first | Unified SemVer and `bun run` entry points in `package.json`; `Bun.build` injects `version`/`version_name` and copies root `assets/logo/` into `dist/chrome/` (supports `--zip`); auto-detects local `bun`/`pi`/`node` absolute paths to generate keyless `launchd` plist |
| **5** | **Offline Gate & On-Demand Live Test Suite** | `tests/` (bridge, security, models/cache, Core unit tests, `W11` Headless Chrome `159` CDP real-engine DOM/CSS/UI, build/module-graph checks, static boundaries + on-demand `PI_LIVE_TEST=1` live integration) | Offline & zero-cost by default | Default `bun test` covers `W01–W11` with zero network, zero cost, and zero `node_modules`; `S4a` connects to real `pi` on demand to verify prompt-injection resilience and stability |

---

## Progressive Disclosure Reading Guide

- **Frozen decisions & verified local constraints**: Read [SPEC.md](SPEC.md) (`D01–D12` lightweight ADRs, local `P1–P8` verified constraints, global invariants, and Wave 2+ multi-browser boundary).
- **Minimal mushroom logo & Chrome icon spec**: Open [assets/logo/README.md](../../../../assets/logo/README.md) (preview: [preview.png](../../../../assets/logo/preview.png)).
- **Interactive settings, context menu, and bilingual/replace preview**: Open [prototype/v1/index.html](prototype/v1/index.html) (notes: [prototype/v1/README.md](prototype/v1/README.md)).
- **Running S0 (preflight), `agy` + `pi` worker orchestration, and CLI red lines**: Read [PLAN.md §2–§2.2](PLAN.md#2-phased-implementation-roadmap-and-gate-loop).
- **Running S1 (local bridge & `launchd`)**: Read only [specs/bridge.md](specs/bridge.md) + [PLAN.md](PLAN.md) `W01–W04`, `W09`.
- **Running S2 (shared Core + Chrome MV3 adapter + build)**: Read only [specs/extension.md](specs/extension.md) + [PLAN.md](PLAN.md) `W05–W08`, `W11`.
- **Running S3–S4b (offline gate, `agy` live test, and Chrome `159` manual smoke)**: Read [PLAN.md](PLAN.md) `W01–W11`, `S4a`, `S4b` (`S01–S06`), and the `VERIFICATION.md` template.
- **Historical audit trail & revision rationale**: Consult [changelog/r1.md](changelog/r1.md) → [r14](changelog/r14.md) as needed (not required during implementation).
