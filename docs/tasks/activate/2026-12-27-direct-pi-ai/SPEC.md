# Pi Browser Translation · 方案 B：纯浏览器扩展直连 `@earendil-works/pi-ai`（单配置架构）

[任务索引](../../README.md) · [产品说明](../../../../README.md) · [变更日志](../../../../CHANGELOG.md) · [Logo 规范](../../../../assets/logo/README.md)

**状态**：实施中（2026-12-27）· 取代历史本机桥接方案（已归档至 [2026-12-26-init](../../archive/2026-12-26-init/README.md)）

---

## 1. 架构拍板结论

1. **零本地组件 / 零常驻进程**：彻底移除 `bridge/`、`scripts/install-launchd.ts` 及桥接测试，无需启动任何本地 HTTP 端口或 `launchd` 服务，扩展安装即用。
2. **引入 `@earendil-works/pi-ai` 浏览器子包**：在 Chrome MV3 Service Worker（`background.js`）内通过 `@earendil-works/pi-ai/models` 与浏览器安全 Provider 工厂（内置 DeepSeek、MiniMax CN/Global、OpenAI、Anthropic、Google Gemini、OpenRouter、xAI、Groq、Mistral、Moonshot CN/Global、Z.AI CN/Global、Qwen CN、Xiaomi、Together、Fireworks、Cerebras、NVIDIA，以及 `custom-openai` / `custom-anthropic` / `custom-google` 自定义协议端点）统一调度多协议上游模型，无需手写多套 HTTP 协议适配。
3. **单套全局 AI 配置与极简设置页**：
   - 不维护多 Profile；设置页采用纯浅色单栏居中布局与顶部胶囊导航（`模型配置` / `翻译偏好` / `使用与隐私`），通过自定义可搜索下拉选择器统一管理单套「服务商 + 模型 ID + API Key + 可折叠 Base URL」及全局显示模式/目标语言；
   - **严禁隐式默认模型与静默回退**：未配置返回 `MODEL_NOT_CONFIGURED`，上游鉴权失败返回 `AUTH_ERROR`，模型不存在返回 `MODEL_UNAVAILABLE`，均弹出页面报错条并熔断队列，绝不静默切换其他模型。
4. **强制最低思考强度**：每次调用通过 `@earendil-works/pi-ai/models` 的 `clampThinkingLevel(model, "off")` 自动收敛至该模型最低支持档位（支持 `off` 则完全关闭思考，强制推理模型收敛至 `low` 等最低档）。
5. **保留全部前端高标准不变量**：
   - `extension/core/**` 严禁直接引用 `chrome.*` 或 `browser.*` 全局对象；
   - `content.js` 保持纯轻量 IIFE（不引入 `@earendil-works/pi-ai`）；
   - `options.js` 仅依赖静态模型目录数据（不打包重型上游 SDK）；
   - 保留并增强 `dom-extractor.js`（视觉隐藏/导航/纯按钮列表过滤、隐藏子节点去噪、正文表格与混合容器首段裸文本提取、纯中文跳过、`>3000` 字符无损拆块）、`batch-queue.js`（`20` 段/`3000` 字/`180ms` + 代际令牌 + 致命错误熔断）、`renderer.js`（非破坏性 `bilingual`/`replace` 0ms CSS 切换、`flex` 横排换行、标题字号收敛、紧凑行高兜底、混合容器就地 `insertBefore` 渲染 + `textContent` 防 XSS）、纯右键菜单（零 `commands` 全局快捷键）；
   - Service Worker 内置按模型隔离 `LRUCache(2000)` + `Semaphore(2)` + 英文 Prompt Injection 防护 + `<segments_json>` 围栏转义 + API Key 脱敏。
6. **权限与隐私边界**：
   - Chrome MV3 `manifest.json` 权限：`permissions: ["storage", "activeTab", "contextMenus"]`，`host_permissions: ["https://*/*", "http://127.0.0.1/*", "http://localhost/*"]`；
   - API Key 仅存储在浏览器本地 `chrome.storage.local`，由 Service Worker 直连用户所选服务商端点，零第三方云端中转；所有错误回显均对 API Key 脱敏。
