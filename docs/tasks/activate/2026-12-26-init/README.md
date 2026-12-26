# Pi Browser Translation：轻量网页纯文本双语翻译系统（Chrome 首发）

**DRAFT r14 · 待批准冻结实施 · 2026-12-26** · 修订链：[r1](changelog/r1.md) → [r2](changelog/r2.md) → [r3](changelog/r3.md) → [r4](changelog/r4.md) → [r5](changelog/r5.md) → [r6](changelog/r6.md) → [r7](changelog/r7.md) → [r8](changelog/r8.md) → [r9](changelog/r9.md) → [r10](changelog/r10.md) → [r11](changelog/r11.md) → [r12](changelog/r12.md) → [r13](changelog/r13.md) → [r14](changelog/r14.md)（已完成蓝色简约蘑菇 [Logo 设计与图标包](../../../../assets/logo/README.md) 与 [Settings 交互原型 v1](prototype/v1/README.md)，尚未创建业务源码与构建产物）

[总契约与 ADR](SPEC.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [计划与验收](PLAN.md) · [Logo 规范](../../../../assets/logo/README.md) · [交互原型 v1](prototype/v1/README.md) · [任务索引](../../README.md)

> [!NOTE]
> **零第三方 npm 依赖 + 免密钥零配置 + 显式选模 / 最低思考 + 双语/仅译文无损切换 + 纯右键菜单触发（Chrome 首发）**：仅依赖本机 Bun `1.3.14` 原生能力与全局 Pi `1.11.0` CLI（按需 `pi --print`，闲时零常驻进程）；本地回环免共享密钥（`Host` + `X-Pi-Bridge: 1` + 扩展 `Origin` 白名单）；支持「双语对照」与「仅译文（覆盖原文）」两种显示模式（非破坏性 CSS 0ms 无损切换，不破坏 React/Vue DOM）；**不注册任何全局快捷键**，全部页面控制收口在网页右键菜单；**当前阶段仅交付 Chrome MV3**。

**目标**：面向低频按需阅读外文长文、零云端中转、扩展端零 API Key 存储的使用场景，在本机 macOS 环境下构建一套极简免配置、可离线单测、支持设置页随时切模与双语/仅译文无损切换、具备多浏览器演进能力的纯文本网页翻译扩展与本地 `pi` 桥接服务。

**本机核验结论（2026-12-26 实测）**：整体路线**非常适合本机**（Bun `1.3.14`、Node `v24.16.0`、Pi `1.11.0`、Chrome `159.0.8154.113` 均已就绪，端口 `18923` 空闲，Pi 离线冷启动实测仅 `~0.19s`）；已实测本机 9 个可用模型的 `--thinking off` 最低档位自动钳位与 `--model` 不可用零回退行为，完成路径/超时/多浏览器分层、显式选模与页面报错、免密钥回环防护、双显示模式与右键菜单、英文系统提示词定稿、Chrome 首发收口、零依赖版本管理与跨机私有 Git 规范，以及针对 **`agy` 监督审查 + 本机 `pi` Worker 连续执行 `S0 → S4a` 直至 `S4b` 人工交接** 的完整测试与编排协议（详见 [r2](changelog/r2.md) → [r14](changelog/r14.md) 与 [SPEC.md §2](SPEC.md#2-本机环境与平台硬约束已实测)）。

**实施编排与两类专项模型授权（严格区分，均不作为生产默认模型）**：
- **研发编码 Worker（`r13`）**：由 **Antigravity CLI（`agy`）连续执行 `S0 → S4a` 直至 `S4b` 人工交接**，负责任务派单、独立代码审查与独立门禁验收；编码 Worker 委派给本机 **`pi`**，固定使用 **`minimax-cn/DeepSeek-Flash`** + `--thinking max`（已核验本机 `models-store.json` 支持原生 `max` 思考不降档）。详见 [PLAN.md §2.1](PLAN.md#21-执行编排agy-监督审查与本机-pi-worker-实施)。
- **真机翻译验证模型（`r6`）**：用户已授权在**测试验证阶段不限预算**使用本机 `pi` 的 **`minimax-cn/MiniMax-M3.1-Flash`**（`--thinking off` 自动钳位 `low`，仅用于 `S4a` 真实 `pi --print` 联调/抗注入回归与 `S4b` `S01–S06` 冒烟；合入门禁 `W01–W11` 保持全离线零费用）。详见 [PLAN.md §4](PLAN.md#4-真机联调s4a与-chrome-159-人工协同冒烟s4b)。

---

## Wave 1（Chrome 首发）交付一览

| # | 交付项 | 落盘路径 | 浏览器耦合度 | 核心职责 |
|---|---|---|---|---|
| **1** | **本地零依赖桥接服务** | `bridge/`（`server.ts`、`pi-runner.ts`、`models.ts`、`protocol.ts`、`cache.ts`、`config.ts`） | **浏览器无关** | 监听 `127.0.0.1:18923`，`Host` + `X-Pi-Bridge: 1` + 多浏览器 `Origin` 白名单防护、`GET /health` 暴露 `bridgeVersion`/`protocolVersion`、`GET /models` 清单、必填显式模型 + `--thinking off` 最低档位 + 零回退失败映射、模型隔离 `LRUCache(2000)` + `Semaphore(2)` |
| **2** | **跨浏览器共享核心** | `extension/core/`（`adapter.js`、`protocol.js`、`dom-extractor.js`、`batch-queue.js`、`renderer.js`、`*-app.js`） | **零浏览器 API** | 抽象 `BrowserAdapter` 接口（含 `contextMenus`、`storage.onChanged`、`openOptionsPage`、`meta.extensionVersion`）、极简设置页（端口 + 必选模型 + 显示模式 + 目标语言 + 版本漂移/协议告警）、非破坏性双语/仅译文切换、纯文本采集与大微批、页面悬浮报错条 + 致命错误熔断 |
| **3** | **Chrome MV3 薄适配层** | `extension/adapters/chrome/`（`manifest.json`、`adapter.js`、`background.js`、`content.js`、`options.{html,js}`） | **Chrome MV3 专属** | 封装 `chrome.{storage,runtime,tabs,action,contextMenus}`、零快捷键 MV3 最小权限清单与选项页（图标由构建期直接自根 `assets/logo/` 复制） |
| **4** | **零依赖版本与装配脚手架** | `package.json`（零依赖版本真源）、`scripts/build-extension.ts`、`scripts/install-launchd.ts` | `--target chrome` 首发 | `package.json` 统一 SemVer 与 `bun run` 入口；`Bun.build` 自动注入 `version`/`version_name`、直拷根 `assets/logo/` 输出 `dist/chrome/`（支持 `--zip`）；自动探测当前机器 `bun`/`pi`/`node` 绝对路径生成免密钥 `launchd` plist |
| **5** | **离线门禁与按需真机测试套件** | `tests/`（桥接、防护、模型/缓存、Core 单测、`W11` Headless Chrome `159` CDP 真内核 DOM/CSS/UI、构建/模块图校验、静态边界 + 按需 `PI_LIVE_TEST=1` 真机联调） | 默认全离线零费用 | 默认 `bun test` 覆盖 `W01–W11` 零联网零付费零 `node_modules`；`S4a` 按需直连真实 `pi` 验证 Prompt 抗注入与稳定性 |

---

## 按需阅读指南（Progressive Disclosure）

- **拍板决策与本机实测约束**：读 [SPEC.md](SPEC.md)（`D01–D11` 轻量 ADR、本机 `P1–P8` 实测约束、全局不变量与多浏览器 Wave 2+ 边界）。
- **查看简约蘑菇 Logo 与 Chrome 图标规范**：打开 [assets/logo/README.md](../../../../assets/logo/README.md)（预览图 [preview.png](../../../../assets/logo/preview.png)）。
- **直观体验设置页、右键菜单与双语/仅译文切换**：打开 [prototype/v1/index.html](prototype/v1/index.html)（说明见 [prototype/v1/README.md](prototype/v1/README.md)）。
- **执行 S0（实施前预检）、`agy`+`pi` Worker 编排协议与 CLI 红线**：读 [PLAN.md §2–§2.2](PLAN.md#2-分阶段实施路线与门禁闭环)。
- **执行 S1（本地桥接与 `launchd`）**：仅需读 [specs/bridge.md](specs/bridge.md) + [PLAN.md](PLAN.md) `W01–W04`、`W09`。
- **执行 S2（共享 Core + Chrome MV3 Adapter + 构建）**：仅需读 [specs/extension.md](specs/extension.md) + [PLAN.md](PLAN.md) `W05–W08`、`W11`。
- **执行 S3–S4b（全离线门禁、`agy` 真机联调与 Chrome `159` 人工协同冒烟）**：读 [PLAN.md](PLAN.md) `W01–W11`、`S4a`、`S4b`（`S01–S06`）与 `VERIFICATION.md` 模板。
- **追溯历史审计与修订原因**：按需查阅 [changelog/r1.md](changelog/r1.md) → [r14](changelog/r14.md)（实施过程无需读取）。
