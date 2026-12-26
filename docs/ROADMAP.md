# Roadmap / 后续计划备忘

> [!NOTE]
> 本文档用于记录尚未正式立项的后续功能构想与演进计划（Backlog），聚焦**轻量、高价值、开发简单**且契合当前纯浏览器扩展（`@earendil-works/pi-ai` 直连 · 零本地常驻服务）架构的方向。具体到某一特性准备进入设计或开发时，请在 [`docs/tasks/activate/`](tasks/README.md) 下创建正式任务目录并编写 `SPEC.md` / `PLAN.md`。

---

## 近期优先（高价值 · 开发简单）

- [ ] **本地持久化缓存（IndexedDB LRU）**
  - 应对 Chrome MV3 Service Worker 空闲约 30 秒休眠回收导致内存 `LRUCache(2000)` 清空的问题；基于浏览器原生 IndexedDB 实现 Profile+模型隔离的持久化 LRU 缓存（带容量上限/TTL 及设置页一键清空），替代早期本地桥接阶段的 `bun:sqlite` 设想。
- [ ] **「重新翻译当前页」（补齐右键热切 Profile 闭环）**
  - 在网页右键菜单增加 `重新翻译当前页`，一键清除当前页已注入译文节点并重置 `data-pi-trans-state` 后重新扫描翻译，解决切换模型 Profile 或修改目标语言后需手动刷新页面的痛点。
- [ ] **划词右键翻译**
  - 选中文本后通过右键菜单（`contexts: ["selection"]`）触发局部划词翻译，复用现有 `TRANSLATE_BATCH` 链路并在选区旁弹出纯文本（`textContent`）轻量浮层，补齐整页翻译之外的单句/生词场景。
- [ ] **翻译状态轻量指示（扩展图标 Badge）**
  - 通过当前标签页的扩展图标 Badge（如翻译中 `…` / 已开启 `ON` / 报错 `!`）提供零 DOM 侵入的即时状态反馈，避免上游模型响应耗时期间用户误判未触发。
- [ ] **站点级自动翻译白名单**
  - 支持在右键菜单一键勾选「本站点始终自动翻译」，并在设置页管理白名单域名列表；页面加载命中白名单域名时自动开启翻译。

---

## 体验增强（轻量扩展）

- [ ] **多 Profile 配置 JSON 导出 / 导入**
  - 在设置页提供纯本地 JSON 导入/导出（默认脱敏移除 API Key，可选勾选完整备份），方便换设备或重装扩展时快速恢复多套 Provider、模型与自定义 Base URL 配置。
- [ ] **轻量术语表与译文视觉预设**
  - 设置页可选填简短术语对照（如专有名词保留原文或固定译名，并纳入缓存键防串缓存），以及 2–3 套译文配色预设（适配浅色/暗黑技术文档阅读）。

---

## 工程与平台演进

- [ ] **多浏览器适配：Firefox**
  - 依托 `extension/core/**` 零平台耦合架构，新增 `extension/adapters/firefox/`（`browser.*` Promise 适配 + `browser_specific_settings.gecko`）与 `--target firefox` 构建目标；Edge / Brave / Arc 等 Chromium 系浏览器零改动直接复用 Chrome 产物。
  - _说明：Safari Web Extension 因需维护 Xcode 原生宿主 App 与 Apple 签名流程，复杂度偏高，暂不列入近期计划。_
- [ ] **开发侧新版浏览器兼容性冒烟检查**
  - 依托现有 Headless Chrome CDP 测试（[`tests/browser-dom.test.ts`](../tests/browser-dom.test.ts)），在升级本机浏览器版本时一键校验打包产物加载、DOM 渲染、设置页与 Service Worker 行为（不再在扩展运行期内编写重型自检逻辑）。

---

## 演进来源与归档参考

- 当前架构契约：[`docs/tasks/activate/2026-12-27-direct-pi-ai/SPEC.md`](tasks/activate/2026-12-27-direct-pi-ai/SPEC.md)
- 已归档历史方案（原本地桥接架构）：[`docs/tasks/archive/2026-12-26-init/SPEC.md`](tasks/archive/2026-12-26-init/SPEC.md)
