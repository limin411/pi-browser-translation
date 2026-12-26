# Pi Browser Translation 实施计划与验收矩阵（DRAFT · r2）

[总览](README.md) · [总契约与 ADR](SPEC.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [最新修订 r2](changelog/r2.md) · [任务索引](../../README.md)

**2026-12-26 · DRAFT r2（待复核 [SPEC.md §1](SPEC.md#1-架构决策轻量-adr) 批准冻结后按 `S1 → S2 → S3 → S4` 实施；基线环境 macOS `27.2.1` / Bun `1.3.14` / Node `v24.16.0` / Pi `1.11.0` / Chrome `159`，初估合计 `1–1.5` 人日）。**

---

## 1. 文件变更地图（获批实施后生效）

| 路径 | 类型 | 对应契约 / 要点 |
|---|---|---|
| `bridge/{config,protocol,cache,pi-runner,server}.ts` | **新增** | [specs/bridge.md §1–§4](specs/bridge.md)：零依赖本地桥接服务、常量时间 Token + 多浏览器 Origin 策略、私有沙箱 `0o700`、完整 `pi --print` 参数与 `504` 超时映射 |
| `scripts/install-launchd.ts` | **新增** | [specs/bridge.md §5](specs/bridge.md)：自动探测本机 `bun`/`pi`/`node` 路径生成合法 `launchd` plist（含 `--dry-run` / `--out`） |
| `extension/core/{adapter,protocol,dom-extractor,batch-queue,renderer,background-app,content-app,options-app}.js` | **新增** | [specs/extension.md §1–§3](specs/extension.md)：零浏览器 API 的共享翻译核心、大微批队列、语言/隐藏过滤、代际令牌竞态保护、XSS-safe 渲染 |
| `extension/adapters/chrome/{manifest.json,adapter.js,background.js,content.js,options.html,options.js}` | **新增** | [specs/extension.md §4](specs/extension.md)：Chrome MV3 薄适配层与最小权限清单 |
| `scripts/build-extension.ts` | **新增** | [specs/extension.md §5](specs/extension.md)：`Bun.build` 零依赖装配脚手架，输出 `dist/chrome/`（预留 `--target` 多浏览器扩展口） |
| `tests/{bridge,protocol,core,build,launchd}.test.ts` + `tests/fixtures/mock-pi.sh` | **新增** | 覆盖离线门禁 `W01–W10`（全离线 `bun test`，零联网、零模型费用） |
| `.gitignore` · `README.md` | **新增** | 忽略 `dist/` 与临时日志；根 `README.md` 记录快速启动、Chrome 加载与 `launchd` 说明 |
| `docs/tasks/README.md` + 同目录 `VERIFICATION.md` | S3–S4 更新/新增 | 更新验收状态与证据；若后续归档至 `docs/tasks/archive/2026-12/`（深度 `+1`），须先为本目录父级相对链接补一层 `../` |

---

## 2. 分阶段实施路线

1. **S1 · 本地桥接服务与自启脚手架（~0.4 人日）**：按 [specs/bridge.md](specs/bridge.md) 实现 `bridge/*.ts` 与 `scripts/install-launchd.ts`，编写 Mock `pi` 夹具并跑通 **`W01–W04`、`W09`**。
2. **S2 · 跨浏览器共享 Core + Chrome MV3 Adapter + 构建脚本（~0.5 人日）**：按 [specs/extension.md](specs/extension.md) 实现 `extension/core/`、`extension/adapters/chrome/` 与 `scripts/build-extension.ts`，跑通 **`W05–W08`**。
3. **S3 · 全量离线门禁与文档收口（~0.2 人日）**：补齐 `.gitignore`、根 `README.md` 与文档断链校验（`W10`），确认 `bun test` 与 `bun run scripts/build-extension.ts --target chrome` 全绿且零 `node_modules`。
4. **S4 · Chrome 159 真机联调与冒烟（~0.2 人日）**：用本机真实 `pi 1.11.0`（`PI_MODEL="minimax-cn/MiniMax-M3.1-Flash"`、`PI_OFFLINE=1`）+ Chrome `159` 加载 `dist/chrome/` 执行 **`S01–S05`**，落盘 `VERIFICATION.md`。

---

## 3. 离线验收矩阵（`W01–W10` · 合入必过红线）

全部基于本机 Bun `1.3.14` 原生 `bun test` + Mock `pi` 脚本在临时目录运行，**零联网、零付费模型调用、零 `node_modules`**：

| ID | 验收操作 | 通过标准（任一不满足即阻断合入） |
|---|---|---|
| **W01** | 启动参数与自检测试（短 Token、非法端口、`PI_PROVIDER` 缺 `PI_MODEL`、不可执行 `PI_BIN`、正常配置） | 前 4 项均非 `0` 退出并输出明确诊断；正常启动时自动创建 `0o700` 私有沙箱目录并记录 `piVersion` |
| **W02** | 向测试实例发鉴权/Origin 矩阵请求（合法 `chrome-extension://`、错误 Token、`https://evil.com` 携带正确 Token、`PI_ALLOWED_ORIGINS` 锁定 ID、`GET /health` 无 `Origin` + 正确 Token、`OPTIONS` 非法 Origin） | 网页 `Origin` 无论 Token 对错均 `403`；错误 Token `403`；锁定 ID 生效；`GET /health` 合法 Token 无 `Origin` 返回 `200`；`OPTIONS` 非法 Origin 返回 `403` |
| **W03** | 使用 `tests/fixtures/mock-pi.sh` 捕获真实调用的 `argv`、`cwd`、`stdin` 与 `env` | `argv` 精确包含 `--print --no-session --no-tools --no-mcp --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --no-approve --thinking off --offline --system-prompt ... -- ...`；待译正文仅出现在 `<segments_json>` stdin 中、绝不出现在 `argv`；`cwd` 等于私有沙箱目录 |
| **W04** | 缓存、并发、容错与超时测试（重复段落、`Semaphore(2)` 4 并发压测、Markdown 围栏 JSON、部分缺失 ID、超长请求体 `>64 KiB`、Mock `sleep` 触发 `PI_TIMEOUT_MS`） | 缓存命中 `0` 次拉起子进程；并发峰值严格 `<= 2`；围栏 JSON 正常解析；缺失 ID 返回 `""` 且不写缓存；超大请求体 `413`；超时精确返回 `504`（`code: "TIMEOUT"`）且信号量正常释放 |
| **W05** | 静态边界扫描仓库 | `extension/core/**` 零命中 `\b(chrome|browser)\.`；全仓库无第三方依赖安装目录（无 `node_modules`），无 `innerHTML` / `insertAdjacentHTML` 调用 |
| **W06** | `dom-extractor.js` 离线单测（构造含 `pre`/`code`/`svg`/`.notranslate`/`.pi-trans-node`、隐藏节点、纯中文段落、`<8` 字符、纯数字标点、`>3000` 字符超长段落的 DOM 夹具） | 全部跳过规则精确命中；含 `.pi-trans-node` 的元素克隆去重后仅提取干净原文；中文目标语言跳过纯中文段；超长段受控处理不破坏批预算 |
| **W07** | `batch-queue.js` 与 `renderer.js` 离线单测 | 精确按 `20 段` / `3000 字符` / `180ms` 触发发车；关闭翻译时立即清空队列且丢弃在途过期响应不写入 DOM；含 `<img onerror=alert(1)>` 的恶意译文经 `textContent` 写入后零子元素注入 |
| **W08** | 运行 `bun run scripts/build-extension.ts --target chrome --out <tmpDir>` 并校验产物 | 退出码 `0`；产物包含 `manifest.json`、`background.js`、`content.js`、`options.html`、`options.js`；`manifest.json` 合法 MV3 且权限严格限定 `["storage","activeTab"]` + `["http://127.0.0.1/*"]`；`content.js` 无顶层 `import`/`export`；未知 `--target` 报错退出 `1` |
| **W09** | 运行 `bun run scripts/install-launchd.ts --dry-run --out <tmpPlist>` 并用系统 `plutil -lint` 校验 | `plutil -lint` 退出码 `0`；plist 内 `PATH` 包含本机 `dirname(which pi)`（`~/.npm-global/bin`）、`dirname(which node)`（`/usr/local/bin`）与 `dirname(which bun)`（`~/.bun/bin`），`PI_BIN` 指向可执行文件，不含硬编码代理环境变量 |
| **W10** | 扫描 `docs/tasks/README.md`、本任务目录及根 `README.md` 全部相对 Markdown 链接 | 全部相对链接目标文件真实存在，零断链 |

---

## 4. 真机冒烟（`S01–S05`）与验收记录模板

- **真机冒烟（Chrome `159` + 本机 Pi `1.11.0` + `minimax-cn/MiniMax-M3.1-Flash`，`PI_OFFLINE=1`）**：
  - **`S01`（连通性自检）**：加载 `dist/chrome/`，在选项页填入随机 `PI_BRIDGE_TOKEN`，点击「测试本地连接」，确认返回 `200` 并显示本机 Pi `1.11.0` 与目标模型路由；
  - **`S02`（英文长文双语阅读）**：打开一篇带代码块的英文技术文档（HTTPS 站点），按 `Alt+T` 开启翻译，确认代码块不被翻译、正文按大微批流式出现双语对照且二次切换 `Alt+T` 可瞬间隐显；
  - **`S03`（中文页面零误耗）**：在纯中文页面按 `Alt+T`，确认桥接日志几乎零子进程拉起；
  - **`S04`（Origin 加固验证）**：在普通网页 DevTools Console 尝试 `fetch("http://127.0.0.1:18923/translate", ...)`，确认被桥接 `403` 拦截；配置 `PI_ALLOWED_ORIGINS` 锁定 Chrome 扩展 ID 后扩展仍正常工作；
  - **`S05`（`launchd` 后台自启，可选）**：加载生成的 plist，确认终端外后台服务启动自检通过、`GET /health` 正常响应且无僵尸 `pi` 子进程残留。
- **`VERIFICATION.md` 模板（S3–S4 完成后同目录新建）**：
  ```text
  候选提交 / 日期 / 环境基线（OS / Bun / Node / Pi / Chrome）：
  离线全门禁命令与退出码（bun test + build-extension + plutil -lint）：
  离线验收（W01–W10）| 预期 | 实际 | 证据路径 | 通过 / 失败
  真机冒烟（S01–S05）| 预期 | 实际 | 模型与首屏耗时 | 通过 / 跳过
  遗留风险与 Wave 2 待办（Firefox/Safari Adapter、bun:sqlite 等）：
  ```
