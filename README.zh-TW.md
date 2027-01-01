<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation Logo" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>零本機常駐服務、隱私優先的 Chrome / Edge / Firefox / Safari（macOS）MV3 網頁僅譯文翻譯擴充功能</strong><br />
  擴充功能內直連 <code>@earendil-works/pi-ai</code> · 39+ 官方服務商 · 最低強制思考檔位 · 保留原排版與行內樣式 · 0ms 無損還原原文
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome、Edge、Firefox 與 Safari（macOS）MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 種語言" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | 繁體中文 | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## 效果預覽

| 網頁僅譯文閱讀 | 學習模式、追問與朗讀 |
| :---: | :---: |
| ![網頁僅譯文閱讀效果預覽](assets/screenshots/translation-preview.png) | ![學習模式卡片、側邊追問欄與朗讀狀態列](assets/screenshots/study-popover-zh.png) |

| 6 分頁設定頁 · 模型設定 | 近 7 天用量統計 |
| :---: | :---: |
| ![Pi Browser Translation 設定頁](assets/screenshots/options-zh.png) | ![本機近 7 天 Token 用量統計](assets/screenshots/options-usage-zh.png) |

<details>
<summary>展開更多設定頁截圖：翻譯偏好、劃詞朗讀（TTS）與自訂快捷鍵</summary>

| 翻譯偏好（離線詞典與按網站自動翻譯） | 劃詞朗讀（TTS） |
| :---: | :---: |
| ![翻譯偏好設定分頁（離線詞典與按網站自動翻譯）](assets/screenshots/options-prefs-zh.png) | ![劃詞朗讀 TTS 設定分頁](assets/screenshots/options-tts-zh.png) |

| 自訂快捷鍵 |
| :---: |
| ![自訂快捷鍵設定分頁](assets/screenshots/options-shortcuts-zh.png) |

</details>

## 核心特色

- **徹底零本機常駐服務**：無需執行本機 HTTP 橋接、`pi` CLI 或背景守護程序；擴充功能的 MV3 背景環境（Chrome / Edge / Safari 使用 Service Worker，Firefox 使用模組化背景指令碼）直接打包 `@earendil-works/pi-ai` 瀏覽器子套件，安裝即用。
- **內建離線詞典與導覽區域翻譯**：內建英語→簡體中文精選詞表（79,900+ 條，單筆僅保留一個簡潔義項、不含 `；` 分隔符，嚴格單詞匹配、不做執行期詞形還原並收錄常見複數與詞形變化，預設開啟可在偏好中關閉），翻譯為簡體中文時優先替換獨立英文單詞，零網路請求、零快取讀寫、零 Token 消耗；未命中內容仍使用已設定的 AI 模型。麵包屑與頁內目錄／側欄大綱導覽預設翻譯（保守識別、無開關），可見文字按鈕預設翻譯，Docker、Docker Hub、Docker Desktop、Kubernetes、GitHub、OpenAI、Anthropic、Linux、macOS、sbx、pi 等品牌／產品詞保持原文；頁首／頁尾主導覽、分頁、選單、工具列與純圖示控制項繼續跳過。
- **完整同步官方 `@earendil-works/pi-ai` 目錄 + 按需拉取最新模型**：動態載入全部瀏覽器可用的 API Key 對話服務商（**39 個內建服務商 / 1,400+ 模型**），並支援 `custom-openai` / `custom-anthropic` / `custom-google` 自訂端點（Ollama / LM Studio / 自建閘道）。點擊「拉取最新模型」即可查詢 `/models`，置頂標示新模型並快取於本機。
- **精簡設定頁與自訂下拉選單**：置中單欄 6 分頁（`模型設定` / `翻譯偏好` / `劃詞朗讀` / `快捷鍵` / `用量統計` / `使用與隱私`），服務商、模型與目標語言均採用無障礙自訂下拉元件（零原生 `<select>`），支援連線測試、分區未儲存修改保護（分頁圓點、`未儲存修改` 角標、`放棄修改` 與 `beforeunload` 離開提醒）與顯式選模（零靜默回退）。
- **按網站自動翻譯、工具列徽標與可停止進度條**：於「翻譯偏好」管理 **始終自動翻譯** 與 **永不自動翻譯** 網域名單（含子網域比對、「永不」優先、立即儲存並於下次開啟頁面生效，手動操作不受限制）；工具列圖示依分頁顯示 `…`（翻譯中）/ `✓`（完成）/ `!`（錯誤），右下角不確定進度條可點擊 **停止** 中斷未完成任務並保留已譯內容，下次切換續譯剩餘段落。
- **最低強制思考強度**：內建模型透過 `clampThinkingLevel(model, "off")` 自動收斂至最低思考檔位；自訂或未收錄端點提供禁用思考相容協定選擇器。
- **非破壞性僅譯文模式 + 行內樣式保真**：支援主文件與開放 Shadow DOM，不移動或刪除原始節點，保留原站 `em` 間距、表格內距、CJK 排版護欄及行內富文字樣式（`<a>`、`<strong>`、`<code>`、`<br>`、`<svg>`），隨時 0ms 無損還原原文。
- **劃詞翻譯（快速/學習模式、可拖曳與縮放浮層）**：空白或連結處右鍵顯示 **翻譯/原文**，選取文字後提供 **翻譯選取文字**（啟用朗讀後同時顯示 **朗讀選取文字**）。可切換 **快速翻譯** 或 **學習模式**（均衡學習卡：單詞包含音標、詞性與原型提示、1–2 個核心義、2 個雙語例句、搭配、近反義詞/相關詞，並在有幫助時補充構詞與用法；句子穩定提供結構拆解、關鍵詞與用法提示，簡單詞句可略短但不只剩譯文）。純文字浮層為單層白色圓角卡片（帶柔和陰影），預設寬約 480px、最高 65vh，支援**標題列拖曳**（視口內鉗制，`loading` → `ready` 保留位置）與**四邊和四角拖曳縮放**（隱式熱區配合縮放指標，無可見把手）並記住尺寸，點擊頁面他處不關閉，點擊標題列 **×** 或按 `Esc` 才關閉（含複製與長文拆塊，獨立於整頁開關）。學習卡片採用詞典式排版（標籤/內容兩欄、雙語例句引用塊、核心義項目符號、搭配與相關詞膠囊）。設定朗讀服務後可在卡片內直接播放/停止原文；學習模式還提供 **繼續追問** 按鈕，點擊後在卡片右側展開獨立捲動的側邊聊天欄（預設約 420px 寬並記住調整後的寬度，短卡片開啟時整窗至少撐到 60% 螢幕高，四邊和四角均可縮放：左邊緣調卡片寬度、右邊緣調聊天欄寬度、上下邊緣調整高度、四角同時調整寬高，對邊保持錨定），輸入框固定於底部；展開後左右為各自帶圓角與陰影的獨立白卡、中間留 12px 間隙，視窗 ≤920px 時切換為單層白色圓角卡片的整窗追問檢視，同一卡片保留最近 3 輪問答；追問還可由模型按需呼叫 `web_search` 聯網搜尋工具，使用無需搜尋 API Key 的公共搜尋後端（Tavily 免 Key 模式、TinyFish 免 Key MCP、Firecrawl 免 Key 雲端服務、DuckDuckGo HTML 備援）；聊天欄即時顯示思考／搜尋（含目前搜尋詞）／整理回答狀態，回答支援安全的輕量 Markdown 排版（段落、清單、粗體、行內程式碼、程式碼區塊、引用），上方提供可折疊的搜尋過程卡（每次搜尋詞與結果數），並提供預設收合的可折疊來源清單（展開後為可點擊來源卡片，校驗 http/https，於新分頁開啟）；搜尋結果作為不可信上下文處理，全部失敗時顯式報錯並支援重試。彈窗、追問欄、朗讀/進度浮層與設定頁加入克制的進場淡入/輕位移與互動回饋動效，並細化卡片、輸入區陰影與懸停回饋；所有動效在系統開啟 `prefers-reduced-motion` 時自動關閉。
- **獨立劃詞朗讀（TTS）**：獨立 **劃詞朗讀** 分頁相容任意 OpenAI `/v1/audio/speech` 雲端或本機/自建服務（不使用瀏覽器/系統 `speechSynthesis`），支援一鍵填入目前模型位址與 Key、固定朗讀語速預設（`0.75× / 1.0× / 1.25× / 1.5×`，預設 `1.0×`，依語速隔離快取，不支援時直接報錯不回退）、**試聽語音**、Web Audio 記憶體解碼播放（`AudioContext`）、150 筆本機 IndexedDB 音訊快取、右鍵 **朗讀選取文字**（上限 2,000 字元）與右下角狀態/停止列。
- **自訂快捷鍵**：獨立 **快捷鍵** 分頁支援頁內直接錄鍵，分別綁定 **全頁面 翻譯/原文**（預設 `Alt+P` / macOS `Option+P`，無需選取文字）、**劃詞翻譯**（預設 `Alt+T` / macOS `Option+T`）與 **劃詞朗讀**（預設 `Alt+S` / macOS `Option+S`），避開啟用朗讀後瀏覽器強制收合的右鍵二級選單。依實體 `e.code` 比對（相容 macOS `Option`），輸入框/編輯區與（針對劃詞項）無選區時自動略過，內建三項互斥檢查與依平台區分的瀏覽器/系統保留快捷鍵攔截（如 `Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`、`F5/F11/F12`、`Alt+F4`）。
- **本機近 7 天 Token 用量統計**：獨立「用量統計」分頁依自然日滾動統計最近 7 天實際翻譯消耗（總計、輸入、輸出、呼叫次數、快取讀取提示與每日趨勢條），僅存擴充功能本機儲存空間（`storage.local`）並可一鍵清空（快取命中計 0，不含測試連線）。
- **並行串流、持久化快取與輕量建置**：結合記憶體 `LRUCache(2000)` 與 5,000 筆 IndexedDB 持久化快取（依 `provider + model + baseUrl + targetLang + text` 隔離）、在途去重、`Semaphore(4)` 並行上限、視口優先分批、JSONL 串流渲染、增量 DOM 偵測、背景設定快取，並強制約束輕量化建置上限（`content.js < 100 KB` 壓縮 IIFE，目前語言文案與彈窗 CSS 經 `GET_CONTENT_COPY` 按需下發；`options.js < 260 KB` 目錄瘦身快照與按需語言分塊，原 1.24 MB）。
- **8 語言全端在地化與隱私安全**：支援 `zh-CN`、`zh-TW`、`en`、`ja`、`ko`、`fr`、`ru`、`hi` 完整介面與錯誤訊息在地化；API Key 僅保存於本機並自動遮罩，譯文與浮層全程以 `textContent` 渲染（零 `innerHTML`）。詳見 [PRIVACY.md](PRIVACY.md)。

## 快速開始

### 方式一：下載 GitHub Releases 發行包

1. 前往 [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) 下載對應瀏覽器的發行包：
   - **Chrome / Edge**（以及 Brave、Arc、Vivaldi 等 Chromium 瀏覽器）：`pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox（`>= 140`）**：`pi-browser-translation-firefox-v*.zip`
   - **Safari（macOS）**：`pi-browser-translation-safari-v*.zip`（供 App Store Connect 或 `safari-web-extension-converter` 使用的 Web Extension 來源包）
2. **Chrome / Edge**：開啟 `chrome://extensions/` 或 `edge://extensions/`，啟用「開發人員模式」，點擊「載入未封裝項目」，選擇解壓後的資料夾。
3. **Firefox**：開啟 `about:debugging#/runtime/this-firefox`，點擊「暫時載入附加元件…」，選擇解壓資料夾中的 `manifest.json`。Mozilla AMO 要求使用已簽署版本才能永久安裝；若未授予網站存取權限，可在設定頁頂部提示列一鍵點擊「授權網站存取權限」。
4. **Safari（macOS）**：使用 Xcode 建置或轉換 Safari Web Extension（見方式二），在 Safari 中啟用「開發 → 允許未簽署的擴充功能」，執行產生的 App，並在「Safari 設定 → 擴充功能」中允許網站存取。

### 方式二：從原始碼建置

前置需求：[Bun](https://bun.sh/) `>= 1.2.0`（Safari App 打包需 macOS 與 Xcode）

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # 或 build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # 僅 macOS + Xcode
```

1. **Chrome / Edge**：開啟 `chrome://extensions/` 或 `edge://extensions/`，啟用「開發人員模式」，點擊「載入未封裝項目」，選擇 `dist/chrome/` 或 `dist/edge/`。
2. **Firefox（`>= 140`）**：開啟 `about:debugging#/runtime/this-firefox`，點擊「暫時載入附加元件…」，選擇 `dist/firefox/manifest.json`；若缺少網站存取權限，請在設定頁點擊「授權網站存取權限」。
3. **Safari（macOS）**：執行 `bun run build:safari && bun run build:safari:app -- --build`，在 Safari 中啟用「開發 → 允許未簽署的擴充功能」，開啟 `dist/safari-app/` 下產生的 App，並在「Safari 設定 → 擴充功能」中允許網站存取。
4. 重新建置後請重新整理擴充功能，並**重新載入已開啟的目標分頁**。

### 設定 AI 模型

1. 點擊瀏覽器工具列中的 **Pi Browser Translation** 圖示開啟設定頁；
2. 選擇服務商與模型（可按需「拉取最新模型」），填入 API Key（本機 Ollama 及 OpenRouter 公開清單可留空）；
3. 點擊「測試連線」確認延遲與最低思考檔位後，點擊「儲存設定」。

## 日常使用

| 功能 | 右鍵選單項目 | 預設快捷鍵 | 說明 |
| --- | --- | --- | --- |
| **全頁面 翻譯/原文** | **`翻譯/原文`**（空白/連結處） | `Alt+P` / macOS `Option+P` | 無需選取文字；再次觸發 0ms 還原原文並保留快取 |
| **劃詞翻譯** | **`翻譯選取文字`** | `Alt+T` / macOS `Option+T` | 開啟可拖曳純文字譯文/學習卡片（點擊標題列 **`×`** 或 `Esc` 關閉） |
| **劃詞朗讀** | **`朗讀選取文字`** | `Alt+S` / macOS `Option+S` | 需先於「劃詞朗讀」啟用並設定 OpenAI `/v1/audio/speech`；右下角狀態列或 `Esc` 停止 |

- **偏好與用量**：於設定頁透過自訂下拉選單切換目標語言、切換快速/學習模式、自訂整頁與劃詞快捷鍵、清空快取或檢視／重置近 7 天 Token 用量。

內建防護：覆蓋常規正文、`dt`/`summary`/`caption`/`legend`、短標題與表頭（含字母且 `>= 2` 字元）、一般表格（排除檔案樹／網格／檔名／相對時間）、SPA 葉子 `div`/`span`/`article`/`section`（`>= 12` 字元）、Hacker News 標題、混合容器首段裸文字、開放 Shadow DOM 及原地文字更新；為維護版面並節省 Token，預設翻譯麵包屑與頁內目錄／側欄大綱導覽（保守識別、無開關），同時也會翻譯可見文字按鈕（含按鈕樣式操作）並透過原樣佔位保留受保護的品牌／產品詞，刻意跳過頁首／橫幅區域、頁首／頁尾中的 `<nav>` 導覽、分頁、選單／工具列、純圖示按鈕、分頁籤／分頁籤列、程式碼／SVG、視覺隱藏節點及同語種段落（不阻礙簡繁互譯），超 `3000` 字元無損拆塊。致命錯誤（`MODEL_NOT_CONFIGURED`、`AUTH_ERROR`、`MODEL_UNAVAILABLE`、`PERMISSION_REQUIRED`）立即顯示純文字提示條並熔斷佇列；瞬態錯誤（`TIMEOUT`、`RATE_LIMITED`）僅提示而不影響已譯段落。

## 模型目錄與自動化

```bash
bun run check:models
bun run check:models -- --offline
```

自動化工作流程：[`.github/dependabot.yml`](.github/dependabot.yml)、[`.github/workflows/ci.yml`](.github/workflows/ci.yml)、[`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)、[`.github/workflows/release.yml`](.github/workflows/release.yml)。

## 打包、檢查與測試

```bash
bun run check                         # Biome Lint 與格式檢查
bun run check:models -- --offline     # 驗證目錄與 @earendil-works/pi-ai 同步
bun test                              # 全量離線單測 + Headless Chrome 原生 CDP 驗證
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # 按需聯調真實上游模型（需 PI_LIVE_API_KEY）
bun run build:all                     # 建置 dist/{chrome,edge,firefox,safari}/
bun run build:safari:app -- --build   # 僅 macOS + Xcode：產生並建置 Safari macOS App
bun run release:all                   # 打包全部 4 個目標 ZIP（或 release:chrome|edge|firefox|safari）
bun run qa:firefox                    # 一次性 Docker QA：Headless Firefox E2E
bun run qa:edge                       # 一次性 Docker QA：Headless Edge CDP
# 選用：將 Docker QA 卸載至遠端 Docker 主機
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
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
