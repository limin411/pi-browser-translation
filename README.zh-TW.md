<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation Logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>零本機常駐服務、隱私優先的 Chrome MV3 網頁僅譯文翻譯擴充功能</strong><br />
  擴充功能內直連 <code>@earendil-works/pi-ai</code> · 39+ 官方服務商 · 最低強制思考檔位 · 保留原排版與行內樣式 · 0ms 無損還原原文
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 種語言" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | 繁體中文 | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## 效果預覽

| 網頁僅譯文閱讀 | 學習模式劃詞與朗讀 |
| :---: | :---: |
| ![網頁僅譯文閱讀效果預覽](assets/screenshots/translation-preview.png) | ![學習模式劃詞卡片與朗讀狀態列](assets/screenshots/study-popover-zh.png) |

| 6 分頁設定頁 · 模型設定 | 近 7 天用量統計 |
| :---: | :---: |
| ![Pi Browser Translation 設定頁](assets/screenshots/options-zh.png) | ![本機近 7 天 Token 用量統計](assets/screenshots/options-usage-zh.png) |

<details>
<summary>展開更多設定頁截圖：劃詞朗讀（TTS）與自訂快捷鍵</summary>

| 劃詞朗讀（TTS） | 自訂快捷鍵 |
| :---: | :---: |
| ![劃詞朗讀 TTS 設定分頁](assets/screenshots/options-tts-zh.png) | ![自訂快捷鍵設定分頁](assets/screenshots/options-shortcuts-zh.png) |

</details>

## 核心特色

- **徹底零本機常駐服務**：無需執行本機 HTTP 橋接、`pi` CLI 或背景守護程序；Chrome MV3 Service Worker 直接打包 `@earendil-works/pi-ai` 瀏覽器子套件，安裝即用。
- **完整同步官方 `@earendil-works/pi-ai` 目錄 + 按需拉取最新模型**：動態載入全部瀏覽器可用的 API Key 對話服務商（**39 個內建服務商 / 1,400+ 模型**），並支援 `custom-openai` / `custom-anthropic` / `custom-google` 自訂端點（Ollama / LM Studio / 自建閘道）。點擊「拉取最新模型」即可查詢 `/models`，置頂標示新模型並快取於本機。
- **精簡設定頁與自訂下拉選單**：置中單欄 6 分頁（`模型設定` / `翻譯偏好` / `劃詞朗讀` / `快捷鍵` / `用量統計` / `使用與隱私`），服務商、模型與目標語言均採用無障礙自訂下拉元件（零原生 `<select>`），支援連線測試、未儲存提醒與顯式選模（零靜默回退）。
- **最低強制思考強度**：內建模型透過 `clampThinkingLevel(model, "off")` 自動收斂至最低思考檔位；自訂或未收錄端點提供禁用思考相容協定選擇器。
- **非破壞性僅譯文模式 + 行內樣式保真**：支援主文件與開放 Shadow DOM，不移動或刪除原始節點，保留原站 `em` 間距、表格內距、CJK 排版護欄及行內富文字樣式（`<a>`、`<strong>`、`<code>`、`<br>`、`<svg>`），隨時 0ms 無損還原原文。
- **劃詞翻譯（快速/學習模式、可拖曳手動關閉浮層）**：空白或連結處右鍵顯示 **翻譯/原文**，選取文字後提供 **翻譯選取文字**（啟用朗讀後同時顯示 **朗讀選取文字**）。可切換 **快速翻譯** 或 **學習模式**（對詞彙、片語與單句按需補充語境義、音標、詞性與原型提示、構詞、用法、搭配、例句或句式結構與關鍵詞，簡單詞句維持精簡）。純文字浮層支援**標題列拖曳**（視口內鉗制，`loading` → `ready` 保留位置），點擊頁面他處不關閉，點擊 **關閉** 或按 `Esc` 才關閉（含複製與長文拆塊，獨立於整頁開關）。
- **獨立劃詞朗讀（TTS）**：獨立 **劃詞朗讀** 分頁相容任意 OpenAI `/v1/audio/speech` 雲端或本機/自建服務（不使用瀏覽器/系統 `speechSynthesis`），支援一鍵填入目前模型位址與 Key、**試聽語音**、Web Audio 記憶體解碼播放（`AudioContext`）、150 筆本機 IndexedDB 音訊快取、右鍵 **朗讀選取文字**（上限 2,000 字元）與右下角狀態/停止列。
- **自訂快捷鍵**：獨立 **快捷鍵** 分頁支援頁內直接錄鍵，分別綁定 **全頁面 翻譯/原文**（預設 `Alt+P` / macOS `Option+P`，無需選取文字）、**劃詞翻譯**（預設 `Alt+T` / macOS `Option+T`）與 **劃詞朗讀**（預設 `Alt+S` / macOS `Option+S`），避開啟用朗讀後 Chrome 強制收合的右鍵二級選單。依實體 `e.code` 比對（相容 macOS `Option`），輸入框/編輯區與（針對劃詞項）無選區時自動略過，內建三項互斥檢查與依平台區分的瀏覽器/系統保留快捷鍵攔截（如 `Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`、`F5/F11/F12`、`Alt+F4`）。
- **本機近 7 天 Token 用量統計**：獨立「用量統計」分頁依自然日滾動統計最近 7 天實際翻譯消耗（總計、輸入、輸出、呼叫次數、快取讀取提示與每日趨勢條），僅存 `chrome.storage.local` 並可一鍵清空（快取命中計 0，不含測試連線）。
- **並行串流、持久化快取與輕量建置**：結合記憶體 `LRUCache(2000)` 與 5,000 筆 IndexedDB 持久化快取（依 `provider + model + baseUrl + targetLang + text` 隔離）、在途去重、`Semaphore(4)` 並行上限、視口優先分批、JSONL 串流渲染、增量 DOM 偵測、背景設定快取，並強制約束輕量化建置上限（`content.js < 100 KB` 語法壓縮 IIFE；`options.js < 260 KB` 目錄瘦身快照與按需語言分塊，原 1.24 MB）。
- **8 語言全端在地化與隱私安全**：支援 `zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`fr`、`ru`、`hi` 完整介面與錯誤訊息在地化；API Key 僅保存於本機並自動遮罩，譯文與浮層全程以 `textContent` 渲染（零 `innerHTML`）。詳見 [PRIVACY.md](PRIVACY.md)。

## 快速開始

### 方式一：下載 GitHub Releases 發行包

1. 前往 [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) 下載最新 `pi-browser-translation-chrome-v*.zip` 並解壓縮；
2. 開啟 `chrome://extensions/` 並啟用「開發人員模式」；
3. 點擊「載入未封裝項目」，選擇解壓後的資料夾。

### 方式二：從原始碼建置

前置需求：[Bun](https://bun.sh/) `>= 1.2.0`

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

1. 開啟 `chrome://extensions/` 並啟用「開發人員模式」；
2. 點擊「載入未封裝項目」，選擇本倉庫的 `dist/chrome/` 目錄；
3. 重新建置後請重新整理擴充功能，並**重新載入已開啟的目標分頁**。

### 設定 AI 模型

1. 點擊 Chrome 工具列中的 **Pi Browser Translation** 圖示開啟設定頁；
2. 選擇服務商與模型（可按需「拉取最新模型」），填入 API Key（本機 Ollama 及 OpenRouter 公開清單可留空）；
3. 點擊「測試連線」確認延遲與最低思考檔位後，點擊「儲存設定」。

## 日常使用

| 功能 | 右鍵選單項目 | 預設快捷鍵 | 說明 |
| --- | --- | --- | --- |
| **全頁面 翻譯/原文** | **`翻譯/原文`**（空白/連結處） | `Alt+P` / macOS `Option+P` | 無需選取文字；再次觸發 0ms 還原原文並保留快取 |
| **劃詞翻譯** | **`翻譯選取文字`** | `Alt+T` / macOS `Option+T` | 開啟可拖曳純文字浮層（點擊 **`關閉`** 或 `Esc` 關閉） |
| **劃詞朗讀** | **`朗讀選取文字`** | `Alt+S` / macOS `Option+S` | 需先於「劃詞朗讀」啟用並設定 OpenAI `/v1/audio/speech`；右下角狀態列或 `Esc` 停止 |

- **偏好與用量**：於設定頁透過自訂下拉選單切換目標語言、切換快速/學習模式、自訂整頁與劃詞快捷鍵、清空快取或檢視／重置近 7 天 Token 用量。

內建防護：覆蓋常規正文、`dt`/`summary`/`caption`/`legend`、短標題與表頭（含字母且 `>= 2` 字元）、一般表格（排除檔案樹／網格／檔名／相對時間）、SPA 葉子 `div`/`span`/`article`/`section`（`>= 12` 字元）、Hacker News 標題、混合容器首段裸文字、開放 Shadow DOM 及原地文字更新；為維護版面並節省 Token，刻意跳過導覽列（`<nav>`）、頁尾（`<footer>`）、麵包屑／分頁、按鈕與控制項、程式碼／SVG、視覺隱藏節點及同語種段落（不阻礙簡繁互譯），超 `3000` 字元無損拆塊。致命錯誤立即顯示純文字提示條並熔斷佇列。

## 模型目錄與自動化

```bash
bun run check:models
bun run check:models -- --offline
```

自動化工作流程：[`.github/dependabot.yml`](.github/dependabot.yml)、[`.github/workflows/ci.yml`](.github/workflows/ci.yml)、[`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)、[`.github/workflows/release.yml`](.github/workflows/release.yml)。

## 打包、檢查與測試

```bash
bun run check
bun test
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live
bun run release:chrome
```

## 相關文件與社群

- [架構說明](docs/ARCHITECTURE.md)
- [路線圖](docs/ROADMAP.md)
- [變更日誌](CHANGELOG.md)
- [隱私政策](PRIVACY.md)
- [貢獻指南](CONTRIBUTING.md)
- [安全政策](SECURITY.md)
- [Logo 與圖示規範](assets/logo/README.md)

## 授權條款

採用 [MIT License](LICENSE) 授權。
