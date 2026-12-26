# Roadmap / 后续计划备忘

> [!NOTE]
> 本文档用于记录尚未正式立项的后续功能构想与演进计划（Backlog）。具体到某一特性准备进入设计或开发时，请在 [`docs/tasks/activate/`](tasks/README.md) 下创建正式任务目录并编写 `SPEC.md` / `PLAN.md`。

## 待规划功能（用户计划 · 2026-12-26）

- [ ] **划词右键翻译**
  - 在网页中选中文本后，通过右键菜单触发局部划词翻译（补充 Wave 1 整页翻译场景）。
- [ ] **浏览器更新自动兼容性检查**
  - 当浏览器升级版本时，自动检查扩展 API、权限、Manifest 及桥接通信等的兼容性变化，提前发现破坏性改动。
- [ ] **浏览器 AI 对话（含 ASR + TTS）**
  - 在浏览器侧提供本地 AI 对话交互能力，并集成语音识别（ASR）与语音合成（TTS）支持语音输入/朗读输出。

---

## 已有技术演进备忘（Wave 2+）

以下条目源自初始化方案 [`2026-12-26-init/SPEC.md`](tasks/archive/2026-12-26-init/SPEC.md#4-显式非目标与后续阶段边界wave-2) 及 [`2026-12-27-direct-pi-ai/SPEC.md`](tasks/activate/2026-12-27-direct-pi-ai/SPEC.md) 中预留的后续演进方向：

- [ ] 多浏览器适配：新增 Firefox（`extension/adapters/firefox/`）与 Safari Web Extension 适配
- [ ] 本地持久化缓存：将桥接内存 LRU 缓存无缝升级为 Bun 内置 `bun:sqlite`
- [ ] 站点级自动翻译白名单
