# 产品 Logo 设计规范 · 简约蘑菇图形（`r11`）

[返回任务总览](../../docs/tasks/activate/2026-12-26-init/README.md) · [跨浏览器扩展子契约](../../docs/tasks/activate/2026-12-26-init/specs/extension.md) · [交互原型 v1](../../docs/tasks/activate/2026-12-26-init/prototype/v1/README.md) · [修订记录 r7](../../docs/tasks/activate/2026-12-26-init/changelog/r7.md) · [最新修订 r11](../../docs/tasks/activate/2026-12-26-init/changelog/r11.md)

![简约蘑菇 Logo 浅色与深色全尺寸预览](preview.png)

## 1. 设计概念

- **核心意象**：以极简几何蘑菇为主体（圆润穹顶菌盖 + 微弧留白断层 + 微微外扩的圆角菌柄），去除卡通双圆点（避免 `16px` 下误读为表情/骷髅），仅保留一道左侧弯弧高光镂空，确保从 `16px` Chrome 工具栏到 `128px` 扩展卡片都具备一眼可辨的蘑菇轮廓。
- **双层隐喻**：菌盖与菌柄之间保留清晰的负空间呼吸间隙（`badge` 约 `8.5px` / `128px`），并以「纯白菌盖 + 浅冰蓝菌柄」做轻盈双色区隔，呼应「原文 / 译文」上下双层阅读节奏；天青到钴蓝的渐变与设置页主色系无缝统一，同时保持清爽高辨识度。
- **技术洁净**：全部 SVG 仅使用 `fill-rule="evenodd"` 镂空闭合路径，**不含 `<mask>` 与跨文档 ID 冲突**，零外部字体与依赖，支持直接内联、`<img>` 引用与离线光栅化。

## 2. 资产清单

| 文件 | 规格 | 用途 |
|---|---|---|
| [logo-badge.svg](logo-badge.svg) | `128×128` 矢量 | **主图标母版**（天青钴蓝圆角方底 + 纯白菌盖 / 冰蓝菌柄），用于扩展图标、设置页品牌标与 `favicon` |
| [logo.svg](logo.svg) | `128×128` 透明底矢量 | 无边框独立彩标（天青钴蓝菌盖 + 雾蓝灰菌柄），兼容浅色/深色背景 |
| [logo-mono.svg](logo-mono.svg) | `128×128` 单色矢量 | `currentColor` 单色版，适用于文档、暗/亮色单色场景与小图标 |
| [icon-16.png](icon-16.png) / [icon-32.png](icon-32.png) / [icon-48.png](icon-48.png) / [icon-128.png](icon-128.png) | `16` / `32` / `48` / `128` px PNG | Chrome MV3 `manifest.json` 的 `icons` 与 `action.default_icon`（由 `logo-badge.svg` 经 `rsvg-convert` 导出） |
| [preview.png](preview.png) | `1120×668` PNG | 浅色/深色背景对比、`48/32/16` 尺寸矩阵与模拟 Chrome 工具栏缩放预览 |

## 3. 配色与几何基线

| 令牌 | 色值 | 说明 |
|---|---|---|
| 主色渐变（起点 → 终点） | `#0EA5E9` → `#1D4ED8` | 天青到皇家钴蓝（`logo-badge.svg` 圆角底与 `logo.svg` 菌盖），兼顾浅/深色工具栏通透度与对比度 |
| 菌体前景色（徽章版） | 菌盖 `#FFFFFF` / 菌柄 `#DBEAFE`（`opacity: 0.96`） | 纯白与浅冰蓝轻双色层级，保持 `16px` 工具栏清晰度 |
| 菌柄渐变（独立彩标版） | `#B6C4D8` → `#8396B2` | 雾蓝中性灰，在 `#FFFFFF` 与 `#151922` 上均可辨识 |
| 徽章底框 | `x=4 y=4 w=120 h=120 rx=28` | 占画布 `93.75%`，兼顾 Chrome 工具栏视觉体量与圆角留白 |

## 4. Chrome MV3 集成约定（`S2` 落地）

- 仓库根目录 `assets/logo/` 为产品 Logo 与扩展图标的**单一真源（SSOT）**；
- 在 `S2` 实现阶段，`scripts/build-extension.ts` 构建时直接将 `assets/logo/icon-{16,32,48,128}.png` 复制至 `dist/chrome/icons/`（**不在 `extension/adapters/chrome/` 下冗余保存第二份图标副本**）；
- `manifest.json` 同时声明 `icons`（`16/32/48/128`）与 `action.default_icon`（`16/32/48/128`）；
- 若后续调整 `logo-badge.svg`，重新执行以下命令导出 PNG：
  ```bash
  for s in 16 32 48 128; do
    rsvg-convert -w "$s" -h "$s" logo-badge.svg -o "icon-${s}.png"
  done
  ```
