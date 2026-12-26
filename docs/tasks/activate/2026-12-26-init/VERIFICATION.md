# Pi Browser Translation 实施与验收报告（S0–S4a 完成 · S4b 待人工冒烟）

[任务总览](README.md) · [总契约与 ADR](SPEC.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [实施计划与验收矩阵](PLAN.md) · [任务索引](../../README.md)

## 1. 基线信息

- **日期**：2026-12-26
- **前置基线提交**：`a7c037b`（`chore: scaffold project skeleton per 2026-12-26-init spec`）
- **当前候选提交链**：
  - S1 检查点：`3c31b90`（`feat(s1): implement local pi bridge, launchd generator, and W01-W04/W09 tests`）
  - S2 检查点：`566684f`（`feat(s2): implement extension core, Chrome MV3 adapter, build script, and W05-W08/W11 tests`）
  - S3 检查点：`59c73c2`（`docs(s3): complete root README, CHANGELOG 0.1.0 entry, and W10 link gate`）
  - S4a 检查点：本报告随 `tests/live-bridge.test.ts` 与 [docs/tasks/README.md](../../README.md) 同步提交（未打 `v0.1.0` Git Tag、未 `git push`）
- **实测环境基线**：
  - OS：macOS `27.2.1`（`arm64`）
  - Bun：`1.3.14`
  - Node：`v24.16.0`
  - Pi：`1.12.0`（相对计划编写时的 `1.11.0` 已小幅升级；`S0` 已核验全部 CLI 参数与 9 个本机已认证模型完全兼容）
  - Google Chrome：`159.0.8154.113`
  - 系统工具：`/usr/bin/zip`、`/usr/bin/plutil`
  - 端口 `18923`：空闲（未残留后台进程）
  - 依赖与宿主隔离：零 `node_modules`、零修改 `~/Library/LaunchAgents/local.pi.browser.translator.plist`

---

## 2. 执行编排与审查记录

- **监督与审查官（Supervisor & Reviewer）**：Antigravity CLI（`agy`）
- **编码实施者（Coding Worker）**：本机 `pi` CLI（`minimax-cn/DeepSeek-Flash` + `--thinking max`，清代理直连、单写者串行、stdin 临时 brief）
- **兜底修复次数**：`0`（全程由 `pi` Worker 完成业务与测试编码及打回修正，`agy` 未代写业务或测试代码）

| 阶段 | Worker 派单轮次 | `agy` 独立审查结论与打回项 | `agy` 兜底修改 | 本地检查点 Commit | `agy` 独立门禁结果 |
|---|---|---|---|---|---|
| **S0** | 无（`agy` 独立预检） | 环境、工具、端口 `18923`、9 个模型及 `pi 1.12.0` CLI 标志全绿 | 无 | `a7c037b`（基线） | PASS |
| **S1** | 1 轮（`bridge/*`、`scripts/install-launchd.ts`、`W01–W04`/`W09`） | 逐文件审查通过：四层零密钥防护、`0o700` 沙箱、英文 `--system-prompt` 逐字一致、64 KiB 流式 UTF-8 限制、`504` 超时信号检测、`plutil -lint` 均达标 | 无 | `3c31b90` | `W01–W04`/`W09`：24 pass, 0 fail (422 expects)；`Bun.build` 干跑通过 |
| **S2** | 2 个串行子单（`S2a` Core + `W06–W07`；`S2b` Chrome Adapter + `options.html` + `build-extension.ts` + `W05`/`W08`/`W11`） | 审查 `S2a` 时发现 `content-app.js` 存在 `ready` 覆盖早期 `SET_DISPLAY_MODE` 的微小竞态，随 `S2b` 一并补齐 `displayModeTouched` 护栏；`S2b` 一次过审 | 无 | `566684f` | `W05–W08` + `W11`（Headless Chrome `159` CDP）：15 pass, 0 fail (513 expects)；`build:chrome` 通过 |
| **S3** | 2 轮（主单 1 轮 + 审查打回修正 1 轮） | 审查第 1 轮发现 `README.md` 第 77 行误将 `TIMEOUT` 归入触发熔断的错误；打回 `pi` Worker 精准区分致命错误熔断与瞬态错误不熔断后复审通过 | 无 | `59c73c2` | 全量 `bun test`（`W01–W11`）：40 pass, 1 skip (`S4a`), 0 fail (938 expects)；`build:chrome` & `release:chrome` 通过 |
| **S4a** | 2 轮（主单 1 轮 + 真机实测打回修正 1 轮） | `agy` 独立清代理执行首轮真机回归 38/39 通过，发现第 213 行断言误要求英文 `"quoted value"` 译后仍保留英文单词 `quoted`；打回 `pi` Worker 改为校验中文译文 + 引号字符 + `C:\tools\pi` 路径保留后复跑全绿 | 无 | S4a 提交（随本报告） | `PI_LIVE_TEST=1`：1 pass, 0 fail (47 expects)；默认 `bun test` 仍跳过 `S4a`（40 pass, 1 skip, 0 fail） |

---

## 3. 离线全门禁验收（`W01–W11` · `agy` 独立执行）

执行命令与退出码：

- `bun test` → **exit 0**（40 pass, 1 skip, 0 fail, 938 `expect()` calls, 3.50s）
- `bun run build:chrome` → **exit 0**（产出 `dist/chrome/`）
- `bun run release:chrome` → **exit 0**（产出 `dist/pi-browser-translation-chrome-v0.1.0.zip`）
- `bun run scripts/install-launchd.ts --dry-run --out <tmp> && /usr/bin/plutil -lint <tmp>` → **exit 0**（`<tmp>: OK`）

| ID | 预期标准 | 实际结果 | 证据路径 | 状态 |
|---|---|---|---|---|
| **W01** | 非法端口/`PI_BIN` 非 0 退出；零 env 创建 `0o700` 沙箱；`/health` 返回 `bridgeVersion`/`protocolVersion: 1`；停服释放端口并清理子进程 | 全部 4 个用例通过，`sandbox` 权限实测 `0o700`，`/health` 返回 `bridgeVersion: "0.1.0"` 与 `protocolVersion: 1`，`stop()` 后子进程退出且端口立即复用 | [tests/bridge.test.ts](../../../../tests/bridge.test.ts) | **PASS** |
| **W02** | `Host` + `X-Pi-Bridge: 1` + `Origin` 白名单 + `OPTIONS` + `Content-Type` + `Sec-Fetch-Site` + `PI_ALLOWED_ORIGINS`/`PI_ALLOWED_EXT_ID` 防护矩阵 | 全部 3 组安全矩阵用例通过（非法 `Host`/缺头/网页 `Origin`/无 `Origin` POST/锁定外扩展 ID 均 `403 ORIGIN_DENIED`，非 JSON POST 返回 `415`，合法请求返回 `200`/`204`） | [tests/bridge.test.ts](../../../../tests/bridge.test.ts) | **PASS** |
| **W03** | `GET /models` 解析含表头/尾随空格/stderr 干扰 + `?refresh=1`；必填 `model`/`targetLang` 校验；未知模型单次冷却重刷后 `422` 且 0 翻译进程；精确 `argv`/`cwd`/英文 Prompt/`\u003c/segments_json` 转义 | 全部 6 个用例通过，精确断言 10 项隔离标志 + `--offline` + `--provider`/`--model` + `--thinking off` + 英文 Prompt 全文 + stdin 围栏转义无损还原 | [tests/models.test.ts](../../../../tests/models.test.ts) | **PASS** |
| **W04** | 模型隔离 LRU、`Semaphore(2)` 并发峰值 `<=2`、围栏 JSON、缺失 ID 不污染缓存、64 KiB UTF-8 字节上限（含多字节中文与 chunked 流式）、`504 TIMEOUT`、`502 AUTH_ERROR`、`422 MODEL_UNAVAILABLE`、秘钥脱敏 | 全部 8 个用例通过，4 并发实测峰值 `=== 2`，chunked 与中文多字节超 `65536` 字节返回 `413`，超时精确返回 `504` 并释放信号量 | [tests/protocol.test.ts](../../../../tests/protocol.test.ts) | **PASS** |
| **W05** | `extension/core/**` 零 `chrome.`/`browser.`；零第三方依赖且无 `node_modules`；全仓代码零硬编码用户家目录路径；生产代码零 `innerHTML`/`insertAdjacentHTML` 与零硬编码测试/Worker 模型 | 静态扫描全绿，0 违规项 | [tests/build.test.ts](../../../../tests/build.test.ts) | **PASS** |
| **W06** | `dom-extractor.js` 跳过代码/隐藏/嵌套/短文本/纯数字标点/纯中文段；克隆去除 `.pi-trans-node`；`>3000` 字符句末无损拆块 | 全部 3 个用例通过，拆块拼接 100% 无损且每块 `<= 3000` 字符 | [tests/core.test.ts](../../../../tests/core.test.ts) | **PASS** |
| **W07** | `20` 段/`3000` 字/`180ms` 发车与代际令牌防脏写；超长拆块单节点重组与部分失败不打 `has-node`；XSS `textContent` 防护；先测样式后打 `has-node`；致命错误报错条熔断 vs 瞬态不熔断；右键菜单与 `storage.onChanged` 双向同步；设置页失活标红/阻断保存与版本漂移/协议不兼容告警 | 全部 9 个用例通过（433 条断言全绿） | [tests/core.test.ts](../../../../tests/core.test.ts) | **PASS** |
| **W08** | `dist/chrome/` 完整产物、根 `assets/logo/` 图标字节级一致、SemVer（含 `0.2.0-rc.1` `version_name`）注入、最小权限无 `commands`、`content.js` 无顶层 `import`/`export`、`--zip` 有效、未知 `--target` 退出 1、`Bun.build` 干跑图校验 | 全部通过，`dist/pi-browser-translation-chrome-v0.1.0.zip` 与临时 rc 包经 `unzip -l` 校验有效 | [tests/build.test.ts](../../../../tests/build.test.ts) · [scripts/build-extension.ts](../../../../scripts/build-extension.ts) | **PASS** |
| **W09** | `--dry-run --out <tmp>` 生成 plist 经 `/usr/bin/plutil -lint` 退出 0，`PATH` 含 `pi`/`node`/`bun` 目录，无密钥/模型/代理，不碰真实 `LaunchAgents` | 全部 3 个用例通过，`plutil -lint` 返回 `OK`，真实 `~/Library/LaunchAgents/` 未触碰 | [tests/launchd.test.ts](../../../../tests/launchd.test.ts) · [scripts/install-launchd.ts](../../../../scripts/install-launchd.ts) | **PASS** |
| **W10** | 扫描根 `README.md`、`CHANGELOG.md`、`assets/logo/README.md`、`docs/ROADMAP.md`、`docs/tasks/README.md` 及本任务目录全部 Markdown 相对链接 | 零断链，全部相对链接目标文件存在 | [tests/build.test.ts](../../../../tests/build.test.ts) | **PASS** |
| **W11** | Headless Chrome `159` 原生 CDP（Bun `WebSocket`，零 npm 依赖）：`bilingual` `display: block`、`replace` 保留原始 `<a>` 且精确还原字号（`32px`/`18px`）与 `0` 次 `removeChild`、未译段可见、隐藏 100% 恢复、XSS 零 `<img>` 且 `window.__xss === undefined`、`options.html` 零未捕获异常且失活模型/版本漂移状态正确 | 真实 Blink/V8 内核单轮全绿（`~1.0s`），`finally` 彻底关闭 Chrome 并清理临时 profile | [tests/browser-dom.test.ts](../../../../tests/browser-dom.test.ts) | **PASS** |

---

## 4. `S4a` · CLI 真机 `pi` 联调记录（`agy` 独立执行）

- **执行命令**：
  ```bash
  env -u http_proxy -u https_proxy -u all_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY \
    PI_LIVE_TEST=1 bun test tests/live-bridge.test.ts
  ```
- **网络模式**：清代理直连（对齐 `launchd` 无代理运行环境）
- **授权翻译测试模型**：`minimax-cn/MiniMax-M3.1-Flash`（仅限测试验证，未硬编码为生产默认值）
- **实际生效思考档位**：请求固定传 `--thinking off`，由本机 Pi `1.12.0` 自动钳位至该模型最低支持档位 `low`（`thinkingPolicy: "lowest-forced"`）
- **实测指标**（终版复跑，47 条断言，耗时 `4.29s`，退出码 `0`）：
  - 本机 Pi 版本：`1.12.0`
  - 真实模型调用批次：`2` 批（批 1 技术英文 + CLI/URL/中文保留；批 2 Prompt Injection + `</segments_json>` 围栏逃逸 + 引号/反斜杠/换行对抗）
  - `POST /translate` 总请求数：`4` 次（2 次真实调用 + 1 次全缓存命中 + 1 次不存在模型 `422` 零回退验证）
  - 真实批次单批耗时：`min = 1681ms` / `median = 1975ms` / `max = 2269ms`
  - 缓存命中批次耗时：`1ms`（`cacheHits = 3`, `translated = 0`，译文完全一致）
  - 不存在模型响应：`HTTP 422 MODEL_UNAVAILABLE`（零静默回退）
  - JSON 解析与抗注入成功率：`2 / 2`（`100%`）
- **证据文件**：[tests/live-bridge.test.ts](../../../../tests/live-bridge.test.ts)

---

## 5. `S4b` · Chrome `159` 人工协同冒烟（`S01–S06` · 待执行交接）

> 品牌版 Chrome `159.0.8154.113` 静默忽略 `--load-extension` 且 CLI 无法操作原生右键菜单（见 [SPEC.md `P7`](SPEC.md#2-本机环境与平台硬约束已实测)）。当前 `dist/chrome/` 已为最新产物，端口 `18923` 空闲，**未代为常驻后台进程**，等待用户在 Chrome `159` 完成以下冒烟并反馈结果后收口发版（打 `v0.1.0` Tag）。

| 用例 | 执行人 | 预期要点 | 实际结果 | 状态 |
|---|---|---|---|---|
| **S01** | 用户 | Chrome `159` 加载 `dist/chrome/`，点击工具栏图标打开设置页，免密钥拉出 9 个模型，核对诊断卡片版本与协议 `1`，显式选定 `minimax-cn/MiniMax-M3.1-Flash` 保存 | 待用户实测 | **PENDING** |
| **S02** | 用户 | 刷新英文技术文章（含代码块/标题/列表/行内 `<a>`），右键 `Pi 网页翻译` 开启翻译、切换「双语对照」↔「仅译文（覆盖原文）」及隐藏恢复，验证 0ms 切换与原文/链接 100% 恢复 | 待用户实测 | **PENDING** |
| **S03** | 用户 | 切换至不可用/未选模型后触发翻译，确认右上角报错条弹出、滚动不刷屏、点「打开设置」直达设置页；切回 `minimax-cn/MiniMax-M3.1-Flash` 后恢复 | 待用户实测 | **PENDING** |
| **S04** | 用户 | 纯中文网页右键开启翻译，观察独立终端桥接日志几乎零 `pi` 子进程拉起 | 待用户实测 | **PENDING** |
| **S05** | 用户 | 普通网页 DevTools Console `fetch("http://127.0.0.1:18923/translate", ...)` 被 CORS / `403 ORIGIN_DENIED` 拦截；配置 `PI_ALLOWED_ORIGINS` 锁定扩展 ID 后扩展正常工作 | 待用户实测 | **PENDING** |
| **S06** | 用户（可选） | 确认同意后运行 `bun run install:launchd` 安装并加载 plist，验证终端外自启与重启无残留子进程 | 待用户确认/实测 | **PENDING** |

---

## 6. 缺陷回归与 Wave 2 待办

- **缺陷回归记录**：
  - `S2a → S2b`：`extension/core/content-app.js` 补齐 `displayModeTouched` 护栏，避免异步 `storage.get` 覆盖早期 `SET_DISPLAY_MODE`；全量 `W01–W11` 与 `S4a` 均在最终代码上通过。
  - `S3`：`README.md` 修正超时不触发熔断的表述；已重跑全量 `W01–W11` 全绿。
  - `S4a`：`tests/live-bridge.test.ts` 放宽过度严格的英文单词 `quoted` 保留断言，改验中文译文 + 引号字符 + 路径保留；已重跑 `S4a` 与全量 `W01–W11` 全绿。
- **发版门禁**：`v0.1.0` 带注释 Git Tag 将仅在 `S4b` 全部闭环并获用户确认后创建；未执行 `git push`。
- **Wave 2+ 待办**：Firefox / Safari `BrowserAdapter` 适配层、`bun:sqlite` 持久化翻译缓存、站点级自动翻译白名单（参见 [docs/ROADMAP.md](../../../ROADMAP.md)）。
