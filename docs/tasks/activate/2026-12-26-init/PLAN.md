# Pi Browser Translation 实施计划与验收矩阵（DRAFT · r9）

[总览](README.md) · [总契约与 ADR](SPEC.md) · [本地桥接子契约](specs/bridge.md) · [跨浏览器扩展子契约](specs/extension.md) · [Logo 规范](assets/logo/README.md) · [交互原型 v1](prototype/v1/README.md) · [最新修订 r9](changelog/r9.md) · [任务索引](../../README.md)

**2026-12-26 · DRAFT r9（首版 Wave 1 同时适配 Google Chrome `159` 与 `ego lite` `0.6.5.39` / Chromium `158`；待复核 [SPEC.md §1](SPEC.md#1-架构决策轻量-adr) 批准冻结后按 `S1 → S2 → S3 → S4` 实施；基线环境 macOS `27.2.1` / Bun `1.3.14` / Node `v24.16.0` / Pi `1.11.0` / Chrome `159` / `ego lite` `0.6.5.39`，初估合计 `1–1.5` 人日；真机测试验证已获授权使用 `minimax-cn/MiniMax-M3.1-Flash`，详见 [§4](#4-真机冒烟s01s06与验收记录模板)）。**

---

## 1. 文件变更地图（获批实施后生效）

| 路径 | 类型 | 对应契约 / 要点 |
|---|---|---|
| `bridge/{config,models,protocol,cache,pi-runner,server}.ts` | **新增** | [specs/bridge.md §1–§4](specs/bridge.md)：零依赖零密钥本地桥接、`Host`+`X-Pi-Bridge: 1`+多浏览器 `Origin` 防护、`GET /models` 清单、必填显式 `model` + `--thinking off` 最低档位 + 零回退、模型隔离 LRU、`504` 超时映射 |
| `scripts/install-launchd.ts` | **新增** | [specs/bridge.md §5](specs/bridge.md)：自动探测本机 `bun`/`pi`/`node` 路径生成合法 `launchd` plist（含 `--dry-run` / `--out`，免密钥免硬编码模型） |
| `extension/core/{adapter,protocol,dom-extractor,batch-queue,renderer,background-app,content-app,options-app}.js` | **新增** | [specs/extension.md §1–§3](specs/extension.md)：零浏览器 API 共享核心、极简设置页（端口 + 必选模型 + 显示模式 + 目标语言）、右键菜单编排、非破坏性双语/仅译文 CSS 渲染、页面悬浮报错条 + 致命错误熔断 |
| `extension/adapters/chrome/{manifest.json,adapter.js,background.js,content.js,options.html,options.js,icons/}` | **新增** | [specs/extension.md §4](specs/extension.md)：共享 Chromium MV3 薄适配层（同时适配 Chrome `159` 与 `ego lite` `0.6.5.39` / Chromium `158`；`contextMenus` + `storage.onChanged` + `openOptionsPage`，零 `commands` 快捷键）与源自 [assets/logo](assets/logo/README.md) 的 `icon-{16,32,48,128}.png` |
| `scripts/build-extension.ts` | **新增** | [specs/extension.md §5](specs/extension.md)：`Bun.build` 零依赖装配脚手架，支持 `--target chrome`（`dist/chrome/`）与 `--target ego` 别名（复用同一适配层输出 `dist/ego/`，预留非 Chromium 扩展口） |
| `tests/{bridge,models,protocol,core,build,launchd}.test.ts` + `tests/fixtures/mock-pi.sh` | **新增** | 覆盖离线门禁 `W01–W10`（全离线 `bun test`，零联网、零模型费用） |
| `README.md` | **新增** | 仓库根说明：一键启动、Chrome 与 `ego lite` 加载（均走 `chrome://extensions/`）、双端 ID 锁定（`PI_ALLOWED_ORIGINS`）、设置页选模、右键菜单使用与 `launchd` 说明（`.gitignore` 已于 `46ff3e1` 落盘） |
| `docs/tasks/README.md` + 同目录 `VERIFICATION.md` | S3–S4 更新/新增 | 更新验收状态与证据；若后续归档至 `docs/tasks/archive/2026-12/`（深度 `+1`），须先为本目录父级相对链接补一层 `../` |

---

## 2. 分阶段实施路线

1. **S1 · 本地桥接服务与自启脚手架（~0.4 人日）**：按 [specs/bridge.md](specs/bridge.md) 实现 `bridge/*.ts`（含 `models.ts`）与 `scripts/install-launchd.ts`，编写 Mock `pi` 夹具并跑通 **`W01–W04`、`W09`**。
2. **S2 · 跨浏览器共享 Core + 共享 Chromium MV3 Adapter + 构建脚本（~0.5 人日）**：按 [specs/extension.md](specs/extension.md) 实现 `extension/core/`、`extension/adapters/chrome/`（服务 Chrome + `ego lite`，参照 [prototype/v1/index.html](prototype/v1/index.html) 视觉与交互规范）与 `scripts/build-extension.ts`（`--target chrome` 与 `--target ego`），跑通 **`W05–W08`**。
3. **S3 · 全量离线门禁与文档收口（~0.2 人日）**：补齐根 `README.md`（含 Chrome 与 `ego lite` 加载及双 ID 锁定说明）与文档断链校验（`W10`），确认 `bun test` 与 `bun run scripts/build-extension.ts --target chrome && bun run scripts/build-extension.ts --target ego` 全绿且零 `node_modules`。
4. **S4 · Chrome `159` + `ego lite` `0.6.5.39` 双浏览器真机联调与冒烟（~0.2–0.3 人日）**：使用用户授权的测试模型 `minimax-cn/MiniMax-M3.1-Flash`（不限预算，仅限测试验证，见 §4）+ 本机真实 `pi 1.11.0`，分别在 Chrome `159`（`dist/chrome/`）与 `ego lite` `0.6.5.39`（`dist/ego/` 或同一 `dist/chrome/`）执行 **`S01–S06`**，落盘 `VERIFICATION.md`。

---

## 3. 离线验收矩阵（`W01–W10` · 合入必过红线）

全部基于本机 Bun `1.3.14` 原生 `bun test` + Mock `pi` 脚本在临时目录运行，**零联网、零付费模型调用、零 `node_modules`**：

| ID | 验收操作 | 通过标准（任一不满足即阻断合入） |
|---|---|---|
| **W01** | 启动参数与自检测试（非法端口、不可执行 `PI_BIN`、零环境变量默认启动） | 前 2 项均非 `0` 退出并输出明确诊断；零环境变量即可正常启动，自动创建 `0o700` 私有沙箱目录并记录 `piVersion` |
| **W02** | 向测试实例发浏览器安全边界矩阵请求（覆盖 `GET /health`、`GET /models`、`POST /translate`、`OPTIONS`；含伪造 `Host: evil.com:18923`、缺 `X-Pi-Bridge: 1`、网页 `Origin: https://evil.com`、无 `Origin` 的 `POST`、非 JSON `Content-Type` 的 `POST`、单值 `PI_ALLOWED_EXT_ID` 拒非匹配 ID、**双 ID 逗号分隔 `PI_ALLOWED_ORIGINS="chrome-extension://<chromeId>,chrome-extension://<egoId>"`**、合法 `chrome-extension://`、无 `Origin` + `X-Pi-Bridge: 1` 的 `GET`） | 伪造 `Host` / 缺 `X-Pi-Bridge: 1` / 网页 `Origin` / 无 `Origin` 的 `POST` / 不匹配锁定 ID / `OPTIONS` 非法 Origin 一律 `403`（`ORIGIN_DENIED`）；非 JSON `POST` 拒放；双 ID 模式下两个扩展 Origin 均返回 `200`、第三个未授权扩展 ID 返回 `403`；无 `Origin` + `X-Pi-Bridge: 1`（非 `cross-site`）的 `GET` 返回 `200` |
| **W03** | 使用 `tests/fixtures/mock-pi.sh` 验证 `GET /models` 解析、必填 `model` / `targetLang` 校验与 `pi --print` 子进程契约 | `GET /models` 正确解析表格（含 `?refresh=1` 重刷）；`POST /translate` 缺 `model` 返回 `400 MODEL_NOT_SELECTED`；含 `:high` 后缀返回 `400 INVALID_MODEL`；非法 `targetLang`（含换行/控制字符/超 `64` 字符）返回 `400 BAD_REQUEST`；不在清单的模型触发一次重刷后仍不可用直返 `422 MODEL_UNAVAILABLE` 且 `0` 次拉起翻译子进程；合法调用的 `argv` 精确包含 `--print --no-session --no-tools --no-mcp --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --no-approve --offline --provider <p> --model <m> --thinking off --system-prompt ... -- ...`，`--system-prompt` 匹配定稿英文模板并含规范化 `targetLang`，网页正文仅在 `<segments_json>` stdin 中且字面量 `</segments_json>` 被转义为 `\u003c/segments_json`（`JSON.parse` 无损还原），`cwd` 等于私有沙箱 |
| **W04** | 模型隔离缓存、并发、容错与超时/运行期报错分类测试（切换 `modelA`/`modelB` 同文翻译、`Semaphore(2)` 4 并发、围栏 JSON、部分缺失 ID、超长请求体 `>64 KiB`、Mock `sleep` 超时、Mock 鉴权/模型下线失败） | 同模型命中缓存 `0` 次拉起进程，换模型不串用旧缓存；并发峰值 `<= 2`；围栏 JSON 正常解析；缺失 ID 不写缓存；超限返回 `413`；超时精确返回 `504 TIMEOUT` 并释放信号量；运行期鉴权失败返回 `502 AUTH_ERROR`、模型下线返回 `422 MODEL_UNAVAILABLE`，全程零静默回退 |
| **W05** | 静态边界扫描仓库 | `extension/core/**` 零命中 `\b(chrome|browser)\.`；全仓库无第三方依赖安装目录（无 `node_modules`），无 `innerHTML` / `insertAdjacentHTML` 调用 |
| **W06** | `dom-extractor.js` 离线单测（含 `pre`/`code`/`svg`/`.notranslate`/`.pi-trans-node`/`.pi-trans-error-banner`、隐藏节点、纯中文段落、`<8` 字符、纯数字标点、`>3000` 字符超长段落） | 全部跳过规则精确命中；含 `.pi-trans-node` 的元素克隆去重后仅提取干净原文；中文目标语言跳过纯中文段；超长段受控处理不破坏批预算 |
| **W07** | `batch-queue.js`、`renderer.js`、`background-app.js` 与 `options-app.js` 离线单测 | ① 精确按 `20 段` / `3000 字符` / `180ms` 发车，关闭翻译清空队列并丢弃过期响应；② 恶意 `<img onerror=alert(1)>` 译文与错误信息经 `textContent` 写入后零 HTML 子元素注入；③ `replace` 模式不移动/删除任何原始子节点（仅设 `data-pi-trans-has-node="1"` 与 `--pi-orig-fs`/`--pi-orig-lh`），空译文/未译节点不打 `data-pi-trans-has-node`；④ 收到致命错误码渲染页面悬浮报错条（含「打开设置」）并立即熔断队列；⑤ 右键菜单注册/点击（`toggle` / `bilingual` / `replace` / `open-options`）与 `storage.onChanged` 双向同步正常；⑥ 设置页未选模型阻断保存，失活模型标红 `（当前不可用）` |
| **W08** | 分别运行 `bun run scripts/build-extension.ts --target chrome --out <tmpChrome>` 与 `--target ego --out <tmpEgo>` 并校验产物 | 两次构建均退出码 `0`；两份产物均包含 `manifest.json`、`background.js`、`content.js`、`options.html`、`options.js` 与 `icons/icon-{16,32,48,128}.png`；`manifest.json` 合法 MV3，若声明 `minimum_chrome_version` 须 `<= "158"`，正确声明 `icons` 与 `action.default_icon`，权限严格限定 `["storage","activeTab","contextMenus"]` + `["http://127.0.0.1/*"]` 且**不含 `commands` 字段**；`content.js` 无顶层 `import`/`export`；未知 `--target foo` 报错退出 `1` |
| **W09** | 运行 `bun run scripts/install-launchd.ts --dry-run --out <tmpPlist>` 并用系统 `plutil -lint` 校验 | `plutil -lint` 退出码 `0`；plist 内 `PATH` 包含本机 `dirname(which pi)`（`~/.npm-global/bin`）、`dirname(which node)`（`/usr/local/bin`）与 `dirname(which bun)`（`~/.bun/bin`），`PI_BIN` 指向可执行文件，不含密钥、模型或代理环境变量 |
| **W10** | 扫描 `docs/tasks/README.md`、本任务目录及根 `README.md` 全部相对 Markdown 链接 | 全部相对链接目标文件真实存在，零断链 |

---

## 4. 真机冒烟（`S01–S06`）与验收记录模板

> [!IMPORTANT]
> **测试验证模型授权说明（`r6`）**：
> - **授权模型**：`pi` 的 **`minimax-cn/MiniMax-M3.1-Flash`**（规格已通过 `PI_OFFLINE=1 pi --list-models` 核验：`context: 1M`、`max-out: 524.3K`、`thinking: yes`、`images: yes`；用户原口述 `minimac-cn MiniMax-M3.1-flash`，已按本机清单规范化）。
> - **预算与用途**：**不限预算授权**，**仅限本任务测试验证**（覆盖真实 `pi --print` 联调、JSON 输出与抗注入稳定性测试、`S01–S06` 真机冒烟及异常恢复回归）。
> - **边界约束**：① 离线合入门禁 **`W01–W10` 仍保持全离线 Mock**（零联网、零费用）；② 必须严格遵守 [SPEC.md](SPEC.md) `D04`/`D05`（显式传 `--provider minimax-cn --model MiniMax-M3.1-Flash --thinking off`，本模型实测自动钳位为 `low`），**严禁将该模型硬编码为 `bridge/` 或 `extension/` 生产默认值**；③ 注：`PI_OFFLINE=1` 仅跳过远端模型目录刷新并复用 `models-store.json`，**仍会发起真实上游模型 API 调用**；④ 若真机需额外调用其他收费模型（如 `deepseek/*`）作对照，须另行确认。
> - **留痕要求**：真实调用后须在 `VERIFICATION.md` 中如实记录调用批次/总次数、实际生效思考档位（`low`）、单批耗时范围及 JSON 解析/失败重试情况。

- **真机冒烟（Chrome `159` + `ego lite` `0.6.5.39` / Chromium `158` 双浏览器 + 本机 Pi `1.11.0` + 授权测试模型 `minimax-cn/MiniMax-M3.1-Flash`，`PI_OFFLINE=1`）**：
  - **`S01`（双浏览器免密钥开箱连接与显式选模）**：直接 `bun run bridge/server.ts` 启动桥接，分别在 Chrome `159` 与 `ego lite` `0.6.5.39` 的 **`chrome://extensions/`** 加载已解压扩展（`dist/chrome/` 与 `dist/ego/`，或同一目录），点击工具栏扩展图标直达设置页（重点核验 `ego lite` 工具栏图标与 `action.onClicked` 行为），确认无需密钥自动拉出本机 9 个可用模型，诊断宿主标识正确显示 `chromium`；各自显式选定授权测试模型 **`minimax-cn/MiniMax-M3.1-Flash`** 并确认双端 `storage.local` 互不覆盖；
  - **`S02`（双浏览器右键菜单双语 / 仅译文无损切换与共享缓存）**：在 Chrome 与 `ego lite` 中均打开带代码块、标题、列表与行内 `<a>` 链接的英文技术文档（HTTPS 站点），右键 `Pi 网页翻译` → `开启 / 隐藏当前页翻译`（重点核验 `ego lite` 自定义右键菜单是否完整呈现父级项与 radio 子项），确认代码块不被翻译、正文双语对照；第二端打开同文页面确认命中桥接模型隔离 LRU 缓存（`cacheHits > 0`、`0` 次重复子进程）；右键切至 `仅译文（覆盖原文）`，确认 0ms 零重译切为仅译文且标题字号/列表符号保持原排版；切回 `双语对照` 或隐藏翻译，确认原段落与行内链接 100% 无损恢复，React/SPA 页面无报错；
  - **`S03`（双浏览器模型不可用页面报错 + 熔断 + 切模恢复）**：将设置改为不存在/不可用模型（或未选模型）后右键开启翻译，确认双端网页右上角均立即弹出报错条、滚动页面不刷屏、点击「打开设置」直达设置页；切回 `minimax-cn/MiniMax-M3.1-Flash` 后再次翻译确认恢复正常（跨模型隔离不串用旧缓存由 `W04` 离线单测全覆盖；如需真机再调另一收费模型做实盘对照，另行确认）；
  - **`S04`（中文页面零误耗）**：在 Chrome 与 `ego lite` 的纯中文页面右键开启翻译，确认桥接日志几乎零子进程拉起；
  - **`S05`（网页拦截与双浏览器扩展 ID 锁定验证）**：在普通网页 DevTools Console 尝试 `fetch("http://127.0.0.1:18923/translate", ...)`（无论带不带 `X-Pi-Bridge: 1`），确认双端均被 CORS / `403 ORIGIN_DENIED` 拦截；实测记录 `ego lite` 发 `POST /translate` 携带的真实 `Origin`（预期 `chrome-extension://<ego-id>`）及无 PNA 阻断；配置 `PI_ALLOWED_ORIGINS="chrome-extension://<chrome-id>,chrome-extension://<ego-id>"` 后确认**双端均正常工作**（若只设单值 `PI_ALLOWED_EXT_ID=<chrome-id>`，确认 `ego lite` 精确返回 `403 ORIGIN_DENIED`）；
  - **`S06`（`launchd` 后台自启，可选）**：加载生成的 plist，确认终端外后台服务启动自检通过、`GET /health` 与 `GET /models` 正常响应且无僵尸 `pi` 子进程残留。
- **`VERIFICATION.md` 模板（S3–S4 完成后同目录新建）**：
  ```text
  候选提交 / 日期 / 环境基线（OS / Bun / Node / Pi / Chrome / ego lite）：
  离线全门禁命令与退出码（bun test + build-extension chrome/ego + plutil -lint）：
  离线验收（W01–W10）| 预期 | 实际 | 证据路径 | 通过 / 失败
  真机授权模型记录（minimax-cn/MiniMax-M3.1-Flash）| 实际思考档位（low）| 调用批次与总次数 | 单批耗时范围 | JSON 解析成功率 / 失败说明
  真机冒烟（S01–S06）| Chrome 159 结果 | ego lite 0.6.5.39 结果 | 证据与耗时 | 通过 / 跳过
  ego lite 兼容备注（真实 Origin / 工具栏图标 / 右键菜单 / PNA / 独立 storage）：
  遗留风险与 Wave 2 待办（Firefox/Safari Adapter、bun:sqlite 等）：
  ```
