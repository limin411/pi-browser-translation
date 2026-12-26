# Pi Browser Translation

轻量网页纯文本双语翻译系统（零第三方 npm 依赖 · 免密钥本地回环桥接 · 显式选模 / 最低思考 · 双语 / 仅译文无损切换 · 纯右键菜单触发 · Chrome MV3 首发）。

> 当前状态：项目骨架已初始化，核心业务与测试按 [2026-12-26-init 实施计划](docs/tasks/activate/2026-12-26-init/PLAN.md) 分阶段落地。

## 目录结构

```text
.
├── assets/logo/                 # 产品 Logo 与扩展图标唯一真源（SSOT）
├── bridge/                      # 浏览器无关本地 Bun HTTP 桥接服务（127.0.0.1:18923）
├── extension/
│   ├── core/                    # 浏览器无关共享核心（零宿主 API 依赖）
│   └── adapters/chrome/         # Chrome MV3 薄适配层
├── scripts/                     # 零依赖扩展构建与 macOS launchd 生成脚本
├── tests/                       # 离线门禁测试套件（W01–W11）与按需真机联调（S4a）
└── docs/                        # 任务契约、实施计划与 Roadmap
```

## 常用命令

```bash
# 启动本地桥接服务（默认 127.0.0.1:18923）
bun run bridge

# 构建 Chrome MV3 扩展至 dist/chrome/
bun run build:chrome

# 构建并打包发布归档（dist/pi-browser-translation-chrome-v<version>.zip）
bun run release:chrome

# 运行全离线测试套件（W01–W11）
bun test

# 按需运行真机 pi 联调测试（S4a）
bun run test:live

# 生成并安装本机 macOS launchd 配置
bun run install:launchd
```

## 相关文档

- [初始化任务总览与契约](docs/tasks/activate/2026-12-26-init/README.md)
- [产品 Logo 与图标规范](assets/logo/README.md)
- [变更日志](CHANGELOG.md)
- [后续演进路线](docs/ROADMAP.md)
