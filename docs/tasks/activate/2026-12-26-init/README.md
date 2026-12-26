# Pi Browser Translation：轻量网页纯文本双语翻译系统（Chrome 首发）

**DRAFT r3 · 待批准冻结实施 · 2026-12-26** · 修订链：[r1](changelog/r1.md) → [r2](changelog/r2.md) → [r3](changelog/r3.md)（尚未创建业务源码与构建产物）

[总契约与 ADR](SPEC.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [计划与验收](PLAN.md) · [任务索引](../../README.md)

> [!NOTE]
> **零第三方 npm 依赖 + 显式选模 / 强制最低思考 + 多浏览器分层（Chrome 首发）**：不引入任何第三方运行时包或打包框架，仅依赖本机 Bun `1.3.14` 原生能力与全局 Pi `1.11.0` CLI（按需 `pi --print`，闲时零常驻进程）；用户必须在扩展设置页显式选定具体翻译模型，思考强度统一强制锁定该模型最低支持档位，模型不可用时**严禁静默回退**并直接在当前网页弹出报错条且熔断队列；**当前阶段仅交付 Chrome MV3**，为后续适配 Firefox / Edge / Safari 留干净 Seam。

**目标**：面向低频按需阅读外文长文、零云端中转、扩展端零 API Key 存储的使用场景，在本机 macOS 环境下构建一套极简可维护、可离线单测、支持设置页随时切模与多浏览器演进的纯文本双语翻译扩展与本地 `pi` 桥接服务。

**本机核验结论（2026-12-26 实测）**：整体路线**非常适合本机**（Bun `1.3.14`、Node `v24.16.0`、Pi `1.11.0`、Chrome `159` 均已就绪，端口 `18923` 空闲，Pi 离线冷启动实测仅 `~0.19s`）；已针对本机 9 个可用模型实测 `--thinking off` 最低档位自动钳位与 `--model` 不可用零回退行为，并在 `r2–r3` 中修正全部本机路径/鉴权/超时/多浏览器耦合与页面报错短板（详见 [r2](changelog/r2.md)、[r3](changelog/r3.md) 与 [SPEC.md §2](SPEC.md#2-本机环境与平台硬约束已实测)）。

---

## Wave 1（Chrome 首发）交付一览

| # | 交付项 | 落盘路径 | 浏览器耦合度 | 核心职责 |
|---|---|---|---|---|
| **1** | **本地零依赖桥接服务** | `bridge/`（`server.ts`、`pi-runner.ts`、`models.ts`、`protocol.ts`、`cache.ts`、`config.ts`） | **浏览器无关** | 监听 `127.0.0.1:18923`，常量时间 `X-Bridge-Token` + 多浏览器 Origin 策略、`GET /models` 清单、强制显式模型 + `--thinking off` 最低档位 + 零回退失败映射、模型隔离 `LRUCache(2000)` + `Semaphore(2)` |
| **2** | **跨浏览器共享核心** | `extension/core/`（`adapter.js`、`protocol.js`、`dom-extractor.js`、`batch-queue.js`、`renderer.js`、`*-app.js`） | **零浏览器 API** | 抽象 `BrowserAdapter` 接口、设置页显式模型选择与失效提示、纯文本采集与语言/隐藏过滤、20 段/3000 字大微批、页面悬浮报错条 + 致命错误熔断、XSS-safe `textContent` 注入 |
| **3** | **Chrome MV3 薄适配层** | `extension/adapters/chrome/`（`manifest.json`、`adapter.js`、`background.js`、`content.js`、`options.{html,js}`） | **Chrome MV3 专属** | 封装 `chrome.{storage,runtime,tabs,action,commands}`（含 `openOptionsPage`）、MV3 最小权限清单与选项页 |
| **4** | **零依赖装配与自启脚手架** | `scripts/build-extension.ts`、`scripts/install-launchd.ts` | `--target chrome` 首发 | `Bun.build` 一键产出 `dist/chrome/`；自动探测本机 `bun`/`pi`/`node` 绝对路径生成合法 `launchd` plist |
| **5** | **离线测试门禁套件** | `tests/`（桥接、鉴权、模型/缓存、Core 单测、构建校验、静态边界） | 全离线零付费 | 基于 `bun:test` + Mock `pi` 脚本覆盖 `W01–W10`，确保不联网、不耗额度验证全链路 |

---

## 按需阅读指南（Progressive Disclosure）

- **拍板决策与本机实测约束**：读 [SPEC.md](SPEC.md)（`D01–D10` 轻量 ADR、本机 `P1–P8` 实测约束、全局不变量与多浏览器 Wave 2+ 边界）。
- **执行 S1（本地桥接与 `launchd`）**：仅需读 [specs/bridge.md](specs/bridge.md) + [PLAN.md](PLAN.md) `W01–W04`、`W09`。
- **执行 S2（共享 Core + Chrome Adapter + 构建）**：仅需读 [specs/extension.md](specs/extension.md) + [PLAN.md](PLAN.md) `W05–W08`。
- **执行 S3–S4（全门禁与 Chrome 159 真机冒烟）**：读 [PLAN.md](PLAN.md) `W01–W10`、`S01–S06` 与 `VERIFICATION.md` 模板。
- **追溯本机审计发现与修订原因**：按需查阅 [changelog/r1.md](changelog/r1.md) → [r2.md](changelog/r2.md) → [r3.md](changelog/r3.md)（实施过程无需读取）。
