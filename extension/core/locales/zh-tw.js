export const ZH_TW_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — 設定",
  statusLoading: "載入中…",
  statusReady: (provider, model) => `已就緒 · ${provider}/${model}`,
  statusReadyTitle: (provider, model) => `目前生效模型：${provider}/${model}`,
  statusUnconfigured: "尚未設定模型",
  statusUnconfiguredTitle: "點擊前往設定 AI 模型",

  hostPermissionsTitle: "需要網站存取權限",
  hostPermissionsDesc:
    "目前瀏覽器尚未授予存取網頁的權限，授權後才能翻譯網頁並在頁面內使用選取功能。",
  hostPermissionsDescSafari:
    "Safari 需要在擴充功能設定中允許存取網站，授權後才能翻譯網頁並使用選取功能。",
  hostPermissionsGrantBtn: "授權網站存取權限",
  hostPermissionsDenied:
    "未取得網站存取權限，請重試或在瀏覽器擴充功能設定中手動開啟。",

  navAriaLabel: "設定分類",
  navAi: "模型設定",
  navPreferences: "翻譯偏好",
  navTts: "劃詞朗讀",
  navShortcuts: "快捷鍵",
  navUsage: "用量統計",
  navGuide: "使用與隱私",

  aiCardTitle: "AI 模型連線",
  aiCardDesc: "選擇服務商與具體模型，金鑰僅儲存在本機瀏覽器",
  dirtyBadge: "未儲存變更",
  providerLabel: "服務商",
  modelLabel: "模型",
  refreshModelsBtn: "取得最新模型",
  refreshModelsLoading: "取得中…",
  refreshModelsAriaLabel: "從目前服務商介面取得最新可用模型清單",
  modelFetchBusyError: "正在取得模型清單",
  modelFetchBlocked: (err) => `無法取得：${err}`,
  modelFetchLoading: "正在從目前服務商取得最新模型清單…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `已取得 ${total} 個線上模型（發現 ${newCount} 個未收錄新模型，已置頂顯示）`
      : `已取得 ${total} 個線上模型，與內建目錄同步完成`,
  modelFetchSuccessCustom: (total) => `已從自訂端點取得 ${total} 個可用模型`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `已合併本機快取的 ${total} 個線上模型（含 ${newCount} 個新模型 · ${timeLabel}）`
      : `已載入快取的 ${total} 個線上模型（${timeLabel}）`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `已載入快取的 ${total} 個線上模型（${timeLabel}）`,
  modelFetchFailed: (code, msg) => `取得失敗 (${code})：${msg}`,
  modelGroupLiveNew: "線上取得 · 未收錄新模型",
  modelGroupLiveAll: "線上取得的模型",
  modelGroupBuiltin: "內建模型目錄",
  modelTagLiveNew: "新模型",
  modelTagLive: "線上",
  timeJustNow: "剛剛",
  timeMinutesAgo: (mins) => `${mins} 分鐘前`,
  timeHoursAgo: (hours) => `${hours} 小時前`,
  timeDaysAgo: (days) => `${days} 天前`,
  customModelPlaceholder: "輸入模型 ID，例如 qwen2.5:14b 或 claude-sonnet-4-5",
  apiKeyOptionalTag: "選填",
  apiKeyShowLabel: "顯示 API Key",
  apiKeyHideLabel: "隱藏 API Key",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom: "選填，若伺服器需要驗證再填寫",
  apiKeyHintBuiltin:
    "僅儲存在本機瀏覽器儲存空間中，由擴充功能直連所選服務商介面。",
  apiKeyHintCustom:
    "本機 Ollama / LM Studio 可留空；若自建閘道需要驗證請填寫。",

  baseUrlToggleLabel: "自訂代理 / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "留空則使用官方預設位址",
  baseUrlPlaceholderWithDefault: (url) => `留空使用預設：${url}`,
  baseUrlPlaceholderCustom:
    "例如 http://127.0.0.1:11434/v1 或 https://api.example.com/v1",
  baseUrlMetaCustom: "已自訂",
  baseUrlMetaDefault: (host) => `預設 ${host}`,
  baseUrlHintCustom: "必填，支援本機 Ollama / LM Studio 或自建相容閘道。",
  baseUrlHintRequiredBuiltin:
    "必填，請填寫該服務商為您分配的專屬介面位址（Base URL）。",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "例如 https://<resource>.openai.azure.com 或 https://<resource>.ai.azure.com",
      hint: "必填，填寫您的 Azure OpenAI / Foundry 資源位址（自動補全 /openai/v1）。",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "必填，請將 <ACCOUNT_ID> 替換為您的 Cloudflare Account ID。",
    }),
    "google-vertex": Object.freeze({
      placeholder: "留空使用 Vertex AI Express 預設位址",
      hint: "使用 Vertex AI Express API Key 時可留空；如需代理或區域端點可手動填寫。",
    }),
  }),
  baseUrlHintWithDefault: (url) => `留空將直連官方預設位址：${url}`,
  baseUrlHintFallback: "留空將使用服務商預設介面位址。",

  testConnectionBtn: "測試連線",
  resetConfigBtn: "放棄變更",
  saveConfigBtn: "儲存設定",

  thinkingEmpty: "選定模型後自動鎖定最低思考檔位（off 或 low），以確保低延遲。",
  thinkingCustom: (modelId) =>
    `自訂模型 ${modelId}：預設關閉額外思考強度，不啟用重型推理。`,
  thinkingCustomDisabled: (modelId, label) =>
    `自訂模型 ${modelId}：已明確送出停用思考參數（${label}）。`,
  thinkingOff: "最低思考檔位：off（已關閉額外思考，最低延遲與成本）",
  thinkingClamped: (level) =>
    `最低思考檔位：${level}（強制推理模型，已自動箝位至最低檔）`,

  customThinkingLabel: "思考參數相容",
  customThinkingHelp:
    "若自訂端點指向預設開啟思考的推理模型，可明確選擇停用協議以大幅降低首字延遲。",
  customThinkingPickerAriaLabel: "選擇思考參數相容模式",
  customThinkingPickerPlaceholder: "自動（不傳送額外參數）",
  customThinkingPickerSearchPlaceholder:
    "搜尋相容協議（如 DeepSeek、Qwen、OpenAI）…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "自動（預設不傳送）",
      sublabel: "維持標準相容請求，適合一般非推理模型",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / 通用 thinking: disabled",
      sublabel: '傳送 thinking: { type: "disabled" }',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: '傳送 thinking: { type: "disabled" }（Z.AI / GLM 協議）',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "傳送 enable_thinking: false",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "傳送 chat_template_kwargs.enable_thinking: false",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: '傳送 reasoning_effort: "none"',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: '傳送 reasoning: { effort: "none" }',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "依 Anthropic Messages 協議停用思考",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "依 Gemini 協議停用思考預算",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "中國常用服務商",
      shortTag: "中國",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "國際常用服務商",
      shortTag: "國際",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "自訂相容協議",
      shortTag: "自訂",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (智譜)",
    "ant-ling": "Ant Ling (螞蟻百靈)",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI 相容介面",
      sublabel: "Ollama / LM Studio / OneAPI / 自建閘道",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway 自建 代理 自訂 self-hosted proxy custom",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages 相容介面",
      sublabel: "相容 Anthropic Messages 協議的第三方或中轉端點",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible 代理 自訂 proxy custom",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini 相容介面",
      sublabel: "相容 Gemini Generative Language 協議的自訂端點",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible 代理 自訂 proxy custom",
    }),
  }),
  providerModelCount: (count) => `${count} 個模型`,
  modelTagNoThinking: "無思考",
  modelTagMinThinking: (level) => `最低 ${level}`,

  providerPickerAriaLabel: "選擇服務商",
  providerPickerPlaceholder: "選擇服務商…",
  providerPickerSearchPlaceholder: "搜尋服務商（如 DeepSeek、OpenAI、Ollama）…",
  providerPickerEmptyText: "找不到符合的服務商",

  modelPickerAriaLabel: "選擇模型",
  modelPickerPlaceholder: "請選擇具體模型…",
  modelPickerSearchPlaceholder: "搜尋模型 ID 或名稱，也可直接輸入自訂 ID…",
  modelPickerEmptyText: "找不到符合的模型",
  modelPickerClearLabel: "清空搜尋",
  modelPickerCustomCreate: (id) => `使用自訂模型「${id}」`,
  modelPickerFooterAction: "手動輸入自訂模型 ID…",
  modelPickerCustomDisplayLabel: "手動指定模型 ID",
  modelPickerCustomDisplayTag: "自訂",

  destroyedError: "已銷毀",
  testBusyError: "測試正在進行中",
  configNotSaved: (err) => `未儲存：${err}`,
  configSaved: (provider, model) => `已儲存：${provider}/${model}`,
  testNotStarted: (err) => `測試未發起：${err}`,
  testLoading: "正在測試連線…",
  testFailed: (code, msg) => `連線失敗 (${code})：${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `連線成功 · ${latencyMs}ms · 思考檔位 ${thinkingLevel} · 範例譯文：「${sample}」`,

  prefsCardTitle: "翻譯偏好",
  prefsCardDesc:
    "選擇預設目標語言、劃詞模式與管理本機快取，儲存後自動同步介面與右鍵選單語言",
  targetLangLabel: "目標語言",
  targetLangAside: "自動略過同語種段落",
  targetLangPickerAriaLabel: "選擇目標語言",
  targetLangPickerPlaceholder: "選擇目標語言…",
  targetLangHelp:
    "支援简体中文、繁體中文、English、日本語、한국어、Français、Русский 與 हिन्दी；儲存後同步更新介面、右鍵選單與錯誤提示語言，並對新掃描段落生效。",
  selectionModeLabel: "劃詞模式",
  selectionModeAside: "僅用於劃詞翻譯彈窗",
  selectionModeAriaLabel: "劃詞翻譯模式",
  selectionModeFastTitle: "快速翻譯",
  selectionModeFastDesc: "僅顯示譯文，回應最快且消耗最少 Token。",
  selectionModeStudyTitle: "學習模式",
  selectionModeStudyDesc:
    "詞彙、片語與單句依需求補充音標、構詞、句式結構、關鍵詞或例句；簡單詞句不強行堆砌內容。",
  dictionaryEnabledLabel: "離線詞典優先替換",
  dictionaryEnabledDesc:
    "翻譯為簡體中文時，優先使用內建離線詞典替換獨立英文單詞，不發起網路請求、不讀寫快取、不計入用量；未命中內容仍使用已設定的 AI 模型，學習模式保持不變。",
  siteRulesTitle: "依網站自動翻譯",
  siteRulesDesc:
    "開啟「永遠自動翻譯」名單中的網站時自動翻譯頁面，命中「永不自動翻譯」名單時不再自動開始。依網域比對並包含子網域（例如 docker.com 同時比對 docs.docker.com）。修改立即儲存並於下次開啟頁面時生效；「永不自動翻譯」優先於「永遠自動翻譯」。手動右鍵與快速鍵操作不受名單限制。",
  siteRulesAutoSaveHint: "名單修改立即儲存，無需點擊「儲存偏好」。",
  siteRulePlaceholder: "例如 docs.example.com 或 example.com",
  siteRuleAddBtn: "新增",
  siteAllowLabel: "永遠自動翻譯",
  siteAllowEmpty: "尚無永遠自動翻譯的網站",
  siteAllowListAria: "永遠自動翻譯的網站",
  siteBlockLabel: "永不自動翻譯",
  siteBlockEmpty: "尚無永不自動翻譯的網站",
  siteBlockListAria: "永不自動翻譯的網站",
  siteRuleRemove: "移除",
  siteRuleRemoveAria: (domain) => `移除 ${domain}`,
  siteRuleInvalid: "請輸入有效的網站網域（例如 example.com）。",
  siteRuleExists: "該網站已在名單中。",
  siteRuleAdded: (domain, listLabel) => `已加入${listLabel}：${domain}`,
  siteRuleRemoved: (domain) => `已移除：${domain}`,
  ttsCardTitle: "劃詞朗讀（TTS）",
  ttsCardDesc:
    "獨立右鍵選單「朗讀選取文字」，相容任意 OpenAI /v1/audio/speech 服務",
  ttsEnableLabel: "啟用右鍵劃詞朗讀",
  ttsEnableDesc:
    "開啟後，選取文字右鍵選單會新增「朗讀選取文字」，呼叫任意相容 OpenAI /v1/audio/speech 的雲端或本機服務（不使用瀏覽器系統語音）。",
  ttsFillFromAiBtn: "填入目前模型位址與 Key",
  ttsBaseUrlLabel: "TTS Base URL",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 或 http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "TTS API Key（本機服務可留空）",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "語音模型",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "音色",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "音訊透過 Web Audio 在記憶體中解碼播放並本機快取最近 150 筆；完全不依賴作業系統語音包。",
  ttsSpeedLabel: "朗讀語速",
  ttsSpeedAriaLabel: "朗讀語速",
  ttsSpeedHelp:
    "套用到每次朗讀請求；若朗讀服務不支援語速參數，會直接報錯，不會自動退回 1.0×。",
  ttsTestBtn: "試聽語音",
  ttsTestLoading: "正在合成試聽…",
  ttsTestSuccess: (latencyMs) => `試聽成功 · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `試聽失敗 (${code})：${msg}`,
  ttsTestBlocked: (err) => `無法試聽：${err}`,
  ttsPlaybackFailed: (err) => `播放失敗：${err}`,
  ttsApiKeyShowLabel: "顯示 TTS API Key",
  ttsApiKeyHideLabel: "隱藏 TTS API Key",
  saveTtsBtn: "儲存朗讀設定",
  ttsSaveFailed: (err) => `儲存失敗：${err}`,
  ttsSaved: "朗讀設定已儲存",
  shortcutsCardTitle: "快捷鍵",
  shortcutsCardDesc:
    "在頁內直接按鍵切換全頁面翻譯/原文，或觸發劃詞翻譯與劃詞朗讀",
  shortcutTogglePageLabel: "全頁面 翻譯/原文",
  shortcutTogglePageDesc:
    "無需選取文字，在網頁任意非輸入區按下快捷鍵即可切換整頁翻譯或 0ms 還原原文。",
  shortcutTranslateLabel: "劃詞翻譯",
  shortcutTranslateDesc: "選取文字後按下快捷鍵，直接彈出翻譯/學習彈窗。",
  shortcutSpeakLabel: "劃詞朗讀",
  shortcutSpeakDesc:
    "選取文字後按下快捷鍵，直接朗讀（需先在「劃詞朗讀」啟用並設定 TTS）。",
  shortcutRecording: "請按下組合鍵…",
  shortcutUnset: "未設定",
  shortcutClearBtn: "清空",
  shortcutsHelp:
    "點擊輸入框後直接按下組合鍵（需包含 Ctrl / Alt / Option / Cmd，或使用 F1–F12）；按 Esc 取消錄入，按 Backspace 清空；在輸入框或編輯區打字時不會誤觸發。",
  shortcutsInvalidKey:
    "請使用包含 Ctrl / Alt / Cmd 的組合鍵，或單獨使用 F1–F12 功能鍵。",
  shortcutsConflict: "不同功能的快捷鍵不能相同。",
  shortcutsReserved:
    "該組合鍵為瀏覽器或系統常用保留快捷鍵，請改用其他組合（如 Alt / Option + 字母）",
  resetShortcutsBtn: "恢復預設",
  saveShortcutsBtn: "儲存快捷鍵",
  shortcutsSaved: "快捷鍵已儲存",
  shortcutsSaveFailed: (err) => `儲存失敗：${err}`,
  savePrefsBtn: "儲存偏好",
  prefsSaveFailed: (err) => `儲存失敗：${err}`,
  prefsSaved: "翻譯偏好已儲存",

  usageCardTitle: "近 7 天用量統計",
  usageCardDesc: "僅儲存在本機瀏覽器，依自然日滾動統計最近 7 天實際翻譯消耗",
  usageTotalLabel: "總 Token",
  usageInputLabel: "輸入",
  usageOutputLabel: "輸出",
  usageRequestsLabel: "翻譯呼叫",
  usageCacheReadNote: (count) => `其中提示快取讀取：${count} Token`,
  usageMissingNote: (count) =>
    `有 ${count} 次呼叫未回傳 Token 用量（可能由自建或代理端點省略）。`,
  usageDailyTitle: "每日趨勢",
  usageEmptyText: "近 7 天暫無翻譯用量紀錄",
  usageFootnote:
    "僅統計實際翻譯請求（含劃詞翻譯，不含測試連線；本機快取命中計 0 Token）。部分自建或代理端點可能不回傳 Token 用量。",
  clearUsageBtn: "清空統計",
  usageClearing: "正在清空…",
  usageCleared: "統計已清空",
  usageClearFailed: (err) => `清空失敗：${err}`,

  cacheSectionLabel: "本機翻譯快取",
  cacheSectionHelp:
    "使用 IndexedDB 持久化儲存譯文（依服務商、模型、位址與目標語言嚴格隔離），重啟擴充功能或重新整理頁面即刻顯示。",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `持久化 ${persistentCount} / ${persistentCapacity} 筆 · 記憶體 ${memoryCount} 筆`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `記憶體 ${memoryCount} / ${memoryCapacity} 筆`,
  clearCacheBtn: "清空快取",
  cacheClearing: "正在清空…",
  cacheCleared: "快取已清空",
  cacheClearFailed: (err) => `清空失敗：${err}`,

  guideCardTitle: "右鍵選單操作",
  guideCardDesc:
    "空白處右鍵或快捷鍵可切換「翻譯/原文」；選取文字後可使用右鍵選單或自訂快捷鍵觸發「劃詞翻譯」與「劃詞朗讀」",
  guideStep1Prefix: "在任意網頁點擊右鍵，選擇 ",
  guideMenuItem: "翻譯/原文",
  guideStep1Suffix: "。",
  guideStep2: "再次點擊即可隱藏譯文並 0ms 還原原文，同時保留已譯快取。",
  guideStep3: "目標語言與模型參數均在本設定頁統一管理（點擊工具列圖示開啟）。",
  guideMockItem: "翻譯/原文",

  capsCardTitle: "核心機制與隱私邊界",
  cap1Title: "智慧過濾與長段拆塊",
  cap1Desc:
    "自動略過程式碼區塊、SVG、隱藏節點、短文字與純數字標點；超過 3000 字元的長段落自動依句末無損拆塊並重組。",
  cap2Title: "致命錯誤熔斷",
  cap2Desc:
    "未設定模型、驗證失敗或模型不可用時立即彈出純文字錯誤提示條並暫停後續佇列，絕不靜默切換其他模型。",
  cap3Title: "持久化隔離快取與並行串流",
  cap3Desc:
    "內建 5000 筆 IndexedDB 持久化 LRU 快取與 2000 筆記憶體快取（依服務商、模型、位址與目標語言隔離），支援串流逐段渲染與並行上限 4。",
  cap4Title: "本機儲存與安全渲染",
  cap4Desc:
    "API Key 僅儲存在本機瀏覽器儲存空間並直連所選介面，零第三方中轉；追問觸發聯網搜尋時僅將搜尋詞傳送給免 Key 公共搜尋服務；譯文與錯誤訊息全程以純文字寫入防 XSS。",

  metaVersionLabel: "版本",
  metaCatalogLabel: (date) => `內建目錄 ${date}`,
  metaRuntime: "WebExtension MV3 · 零本機常駐服務",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "清空全頁面翻譯/原文快捷鍵",
  shortcutClearTranslateAria: "清空劃詞翻譯快捷鍵",
  shortcutClearSpeakAria: "清空劃詞朗讀快捷鍵",
  storageSaveError: (detail) => `儲存失敗：${detail}`,
  usageLoadError: "無法載入用量統計，請稍後重試",
  cacheLoadError: "無法載入快取狀態，請稍後重試",
});
