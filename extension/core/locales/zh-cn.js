export const ZH_CN_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — 设置",
  statusLoading: "加载中…",
  statusReady: (provider, model) => `已就绪 · ${provider}/${model}`,
  statusReadyTitle: (provider, model) => `当前生效模型：${provider}/${model}`,
  statusUnconfigured: "未配置模型",
  statusUnconfiguredTitle: "点击前往配置 AI 模型",

  hostPermissionsTitle: "需要网站访问权限",
  hostPermissionsDesc:
    "当前浏览器尚未授予访问网页的权限，授权后才能翻译网页并在页面内使用划词功能。",
  hostPermissionsDescSafari:
    "Safari 需要在扩展设置中允许访问网站，授权后才能翻译网页并使用划词功能。",
  hostPermissionsGrantBtn: "授权网站访问权限",
  hostPermissionsDenied:
    "未获得网站访问权限，请重试或在浏览器扩展设置中手动开启。",

  navAriaLabel: "设置分类",
  navAi: "模型配置",
  navPreferences: "翻译偏好",
  navTts: "划词朗读",
  navShortcuts: "快捷键",
  navUsage: "用量统计",
  navGuide: "使用与隐私",

  aiCardTitle: "AI 模型连接",
  aiCardDesc: "选择服务商与具体模型，密钥仅保存在本机浏览器",
  dirtyBadge: "未保存修改",
  providerLabel: "服务商",
  modelLabel: "模型",
  refreshModelsBtn: "拉取最新模型",
  refreshModelsLoading: "拉取中…",
  refreshModelsAriaLabel: "从当前服务商接口拉取最新可用模型列表",
  modelFetchBusyError: "正在拉取模型列表",
  modelFetchBlocked: (err) => `无法拉取：${err}`,
  modelFetchLoading: "正在从当前服务商拉取最新模型列表…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `已拉取 ${total} 个在线模型（发现 ${newCount} 个未收录新模型，已置顶展示）`
      : `已拉取 ${total} 个在线模型，与内置目录同步完成`,
  modelFetchSuccessCustom: (total) => `已从自定义端点拉取 ${total} 个可用模型`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `已合并本地缓存的 ${total} 个在线模型（含 ${newCount} 个新模型 · ${timeLabel}）`
      : `已加载缓存的 ${total} 个在线模型（${timeLabel}）`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `已加载缓存的 ${total} 个在线模型（${timeLabel}）`,
  modelFetchFailed: (code, msg) => `拉取失败 (${code})：${msg}`,
  modelGroupLiveNew: "在线拉取 · 未收录新模型",
  modelGroupLiveAll: "在线拉取的模型",
  modelGroupBuiltin: "内置模型目录",
  modelTagLiveNew: "新模型",
  modelTagLive: "在线",
  timeJustNow: "刚刚",
  timeMinutesAgo: (mins) => `${mins} 分钟前`,
  timeHoursAgo: (hours) => `${hours} 小时前`,
  timeDaysAgo: (days) => `${days} 天前`,
  customModelPlaceholder: "输入模型 ID，例如 qwen2.5:14b 或 claude-sonnet-4-5",
  apiKeyOptionalTag: "可选",
  apiKeyShowLabel: "显示 API Key",
  apiKeyHideLabel: "隐藏 API Key",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom: "可选，如服务端需要鉴权再填写",
  apiKeyHintBuiltin: "仅保存在本机浏览器存储中，由扩展直连所选服务商接口。",
  apiKeyHintCustom:
    "本机 Ollama / LM Studio 可留空；若自建网关需要鉴权请填写。",

  baseUrlToggleLabel: "自定义代理 / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "留空则使用官方默认地址",
  baseUrlPlaceholderWithDefault: (url) => `留空使用默认：${url}`,
  baseUrlPlaceholderCustom:
    "例如 http://127.0.0.1:11434/v1 或 https://api.example.com/v1",
  baseUrlMetaCustom: "已自定义",
  baseUrlMetaDefault: (host) => `默认 ${host}`,
  baseUrlHintCustom: "必填，支持本机 Ollama / LM Studio 或自建兼容网关。",
  baseUrlHintRequiredBuiltin:
    "必填，请填写该服务商为您分配的专属接口地址（Base URL）。",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "例如 https://<resource>.openai.azure.com 或 https://<resource>.ai.azure.com",
      hint: "必填，填写您的 Azure OpenAI / Foundry 资源地址（自动补全 /openai/v1）。",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "必填，请将 <ACCOUNT_ID> 替换为您的 Cloudflare Account ID。",
    }),
    "google-vertex": Object.freeze({
      placeholder: "留空使用 Vertex AI Express 默认地址",
      hint: "使用 Vertex AI Express API Key 时可留空；如需代理或区域端点可手动填写。",
    }),
  }),
  baseUrlHintWithDefault: (url) => `留空将直连官方默认地址：${url}`,
  baseUrlHintFallback: "留空将使用服务商默认接口地址。",

  testConnectionBtn: "测试连接",
  resetConfigBtn: "放弃修改",
  saveConfigBtn: "保存设置",

  thinkingEmpty: "选定模型后自动锁定最低思考档位（off 或 low），以保证低延迟。",
  thinkingCustom: (modelId) =>
    `自定义模型 ${modelId}：默认关闭额外思考强度，不启用重型推理。`,
  thinkingCustomDisabled: (modelId, label) =>
    `自定义模型 ${modelId}：已显式下发禁用思考参数（${label}）。`,
  thinkingOff: "最低思考档位：off（已关闭额外思考，最低延迟与成本）",
  thinkingClamped: (level) =>
    `最低思考档位：${level}（强制推理模型，已自动钳位至最低档）`,

  customThinkingLabel: "思考参数兼容",
  customThinkingHelp:
    "若自定义端点指向默认开启思考的推理模型，可显式选择禁用协议以大幅降低首字延迟。",
  customThinkingPickerAriaLabel: "选择思考参数兼容模式",
  customThinkingPickerPlaceholder: "自动（不发送额外参数）",
  customThinkingPickerSearchPlaceholder:
    "搜索兼容协议（如 DeepSeek、Qwen、OpenAI）…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "自动（默认不发送）",
      sublabel: "保持标准兼容请求，适合普通非推理模型",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / 通用 thinking: disabled",
      sublabel: '发送 thinking: { type: "disabled" }',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: '发送 thinking: { type: "disabled" }（Z.AI / GLM 协议）',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "发送 enable_thinking: false",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "发送 chat_template_kwargs.enable_thinking: false",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: '发送 reasoning_effort: "none"',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: '发送 reasoning: { effort: "none" }',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "按 Anthropic Messages 协议禁用思考",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "按 Gemini 协议禁用思考预算",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "国内常用服务商",
      shortTag: "国内",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "国际常用服务商",
      shortTag: "国际",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "自定义兼容协议",
      shortTag: "自定义",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({}),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI 兼容接口",
      sublabel: "Ollama / LM Studio / OneAPI / 自建网关",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway 自建 代理 自定义 self-hosted proxy custom",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages 兼容接口",
      sublabel: "兼容 Anthropic Messages 协议的第三方或中转端点",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible 代理 自定义 proxy custom",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini 兼容接口",
      sublabel: "兼容 Gemini Generative Language 协议的自定义端点",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible 代理 自定义 proxy custom",
    }),
  }),
  providerModelCount: (count) => `${count} 个模型`,
  modelTagNoThinking: "无思考",
  modelTagMinThinking: (level) => `最低 ${level}`,

  providerPickerAriaLabel: "选择服务商",
  providerPickerPlaceholder: "选择服务商…",
  providerPickerSearchPlaceholder: "搜索服务商（如 DeepSeek、OpenAI、Ollama）…",
  providerPickerEmptyText: "未找到匹配的服务商",

  modelPickerAriaLabel: "选择模型",
  modelPickerPlaceholder: "请选择具体模型…",
  modelPickerSearchPlaceholder: "搜索模型 ID 或名称，也可直接输入自定义 ID…",
  modelPickerEmptyText: "未找到匹配的模型",
  modelPickerClearLabel: "清空搜索",
  modelPickerCustomCreate: (id) => `使用自定义模型 “${id}”`,
  modelPickerFooterAction: "手动输入自定义模型 ID…",
  modelPickerCustomDisplayLabel: "手动指定模型 ID",
  modelPickerCustomDisplayTag: "自定义",

  destroyedError: "已销毁",
  testBusyError: "测试正在进行中",
  configNotSaved: (err) => `未保存：${err}`,
  configSaved: (provider, model) => `已保存：${provider}/${model}`,
  testNotStarted: (err) => `测试未发起：${err}`,
  testLoading: "正在测试连接…",
  testFailed: (code, msg) => `连接失败 (${code})：${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `连接成功 · ${latencyMs}ms · 思考档位 ${thinkingLevel} · 示例译文：「${sample}」`,

  prefsCardTitle: "翻译偏好",
  prefsCardDesc:
    "选择默认目标语言、划词模式与管理本地缓存，保存后自动同步界面与右键菜单语言",
  targetLangLabel: "目标语言",
  targetLangAside: "自动跳过同语种段落",
  targetLangPickerAriaLabel: "选择目标语言",
  targetLangPickerPlaceholder: "选择目标语言…",
  targetLangHelp:
    "支持简体中文、繁體中文、English、日本語、한국어、Français、Русский 与 हिन्दी；保存后同步更新界面、右键菜单及报错提示语言，并对新扫描段落生效。",
  selectionModeLabel: "划词模式",
  selectionModeAside: "仅用于划词翻译弹窗",
  selectionModeAriaLabel: "划词翻译模式",
  selectionModeFastTitle: "快速翻译",
  selectionModeFastDesc: "仅展示译文，响应最快且消耗最少 Token。",
  selectionModeStudyTitle: "学习模式",
  selectionModeStudyDesc:
    "词汇、短语与单句按需补充音标、构词、句式结构、关键词或例句；简单词句不强行堆砌内容。",
  dictionaryEnabledLabel: "离线词典优先替换",
  dictionaryEnabledDesc:
    "翻译为简体中文时，优先使用内置离线词典替换独立英文单词，不发起网络请求、不读写缓存、不计入用量；未命中内容仍使用已配置的 AI 模型，学习模式保持不变。",
  siteRulesTitle: "按网站自动翻译",
  siteRulesDesc:
    "打开“始终自动翻译”名单中的网站时自动翻译页面，命中“永不自动翻译”名单时不再自动开始。按域名匹配并包含子域名（例如 docker.com 同时匹配 docs.docker.com）。修改立即保存并在下次打开页面时生效；“永不自动翻译”优先于“始终自动翻译”。手动右键和快捷键操作不受名单限制。",
  siteRulesAutoSaveHint: "名单修改立即保存，无需点击“保存偏好”。",
  siteRulePlaceholder: "例如 docs.example.com 或 example.com",
  siteRuleAddBtn: "添加",
  siteAllowLabel: "始终自动翻译",
  siteAllowEmpty: "暂无始终自动翻译的网站",
  siteAllowListAria: "始终自动翻译的网站",
  siteBlockLabel: "永不自动翻译",
  siteBlockEmpty: "暂无永不自动翻译的网站",
  siteBlockListAria: "永不自动翻译的网站",
  siteRuleRemove: "移除",
  siteRuleRemoveAria: (domain) => `移除 ${domain}`,
  siteRuleInvalid: "请输入有效的网站域名（例如 example.com）。",
  siteRuleExists: "该网站已在名单中。",
  siteRuleAdded: (domain, listLabel) => `已加入${listLabel}：${domain}`,
  siteRuleRemoved: (domain) => `已移除：${domain}`,
  ttsCardTitle: "划词朗读（TTS）",
  ttsCardDesc:
    "独立右键菜单「朗读选中文本」，兼容任意 OpenAI /v1/audio/speech 服务",
  ttsEnableLabel: "启用右键划词朗读",
  ttsEnableDesc:
    "开启后，选中文本右键菜单会新增「朗读选中文本」，调用任意兼容 OpenAI /v1/audio/speech 的云端或本地服务（不使用浏览器系统语音）。",
  ttsFillFromAiBtn: "填入当前模型地址与 Key",
  ttsBaseUrlLabel: "TTS Base URL",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 或 http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "TTS API Key（本地服务可留空）",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "语音模型",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "音色",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "音频通过 Web Audio 在内存中解码播放并本地缓存最近 150 条；完全不依赖操作系统语音包。",
  ttsSpeedLabel: "朗读语速",
  ttsSpeedAriaLabel: "朗读语速",
  ttsSpeedHelp:
    "应用到每次朗读请求；若朗读服务不支持语速参数，会直接报错，不会自动回退到 1.0×。",
  ttsTestBtn: "试听语音",
  ttsTestLoading: "正在合成试听…",
  ttsTestSuccess: (latencyMs) => `试听成功 · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `试听失败 (${code})：${msg}`,
  ttsTestBlocked: (err) => `无法试听：${err}`,
  ttsPlaybackFailed: (err) => `播放失败：${err}`,
  ttsApiKeyShowLabel: "显示 TTS API Key",
  ttsApiKeyHideLabel: "隐藏 TTS API Key",
  saveTtsBtn: "保存朗读设置",
  ttsSaveFailed: (err) => `保存失败：${err}`,
  ttsSaved: "朗读设置已保存",
  shortcutsCardTitle: "快捷键",
  shortcutsCardDesc:
    "在页内直接按键切换全页面翻译/原文，或触发划词翻译与划词朗读",
  shortcutTogglePageLabel: "全页面 翻译/原文",
  shortcutTogglePageDesc:
    "无需选中文本，在网页任意非输入区按下快捷键即可切换整页翻译或 0ms 还原原文。",
  shortcutTranslateLabel: "划词翻译",
  shortcutTranslateDesc: "选中文本后按下快捷键，直接弹出翻译/学习弹窗。",
  shortcutSpeakLabel: "划词朗读",
  shortcutSpeakDesc:
    "选中文本后按下快捷键，直接朗读（需先在「划词朗读」启用并配置 TTS）。",
  shortcutRecording: "请按下组合键…",
  shortcutUnset: "未设置",
  shortcutClearBtn: "清空",
  shortcutsHelp:
    "点击输入框后直接按下组合键（需包含 Ctrl / Alt / Option / Cmd，或使用 F1–F12）；按 Esc 取消录入，按 Backspace 清空；在输入框或编辑区打字时不会误触发。",
  shortcutsInvalidKey:
    "请使用包含 Ctrl / Alt / Cmd 的组合键，或单独使用 F1–F12 功能键。",
  shortcutsConflict: "不同功能的快捷键不能相同。",
  shortcutsReserved:
    "该组合键为浏览器或系统常用保留快捷键，请换用其他组合（如 Alt / Option + 字母）",
  resetShortcutsBtn: "恢复默认",
  saveShortcutsBtn: "保存快捷键",
  shortcutsSaved: "快捷键已保存",
  shortcutsSaveFailed: (err) => `保存失败：${err}`,
  savePrefsBtn: "保存偏好",
  prefsSaveFailed: (err) => `保存失败：${err}`,
  prefsSaved: "翻译偏好已保存",

  usageCardTitle: "近 7 天用量统计",
  usageCardDesc: "仅保存在本机浏览器，按自然日滚动统计最近 7 天实际翻译消耗",
  usageTotalLabel: "总 Token",
  usageInputLabel: "输入",
  usageOutputLabel: "输出",
  usageRequestsLabel: "翻译调用",
  usageCacheReadNote: (count) => `其中提示缓存读取：${count} Token`,
  usageMissingNote: (count) =>
    `有 ${count} 次调用未返回 Token 用量（可能由自建或代理端点省略）。`,
  usageDailyTitle: "每日趋势",
  usageEmptyText: "近 7 天暂无翻译用量记录",
  usageFootnote:
    "仅统计实际翻译请求（含划词翻译，不含测试连接；本地缓存命中计 0 Token）。部分自建或代理端点可能不返回 Token 用量。",
  clearUsageBtn: "清空统计",
  usageClearing: "正在清空…",
  usageCleared: "统计已清空",
  usageClearFailed: (err) => `清空失败：${err}`,

  cacheSectionLabel: "本地翻译缓存",
  cacheSectionHelp:
    "使用 IndexedDB 持久化保存译文（按服务商、模型、地址与目标语言严格隔离），重启扩展或刷新页面秒开。",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `持久化 ${persistentCount} / ${persistentCapacity} 条 · 内存 ${memoryCount} 条`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `内存 ${memoryCount} / ${memoryCapacity} 条`,
  clearCacheBtn: "清空缓存",
  cacheClearing: "正在清空…",
  cacheCleared: "缓存已清空",
  cacheClearFailed: (err) => `清空失败：${err}`,

  guideCardTitle: "右键菜单操作",
  guideCardDesc:
    "空白处右键或快捷键可切换「翻译/原文」；划词后可使用右键菜单或自定义快捷键触发「划词翻译」与「划词朗读」",
  guideStep1Prefix: "在任意网页点击右键，选择 ",
  guideMenuItem: "翻译/原文",
  guideStep1Suffix: "。",
  guideStep2: "再次点击即可隐藏译文并 0ms 还原原文，同时保留已译缓存。",
  guideStep3: "目标语言与模型参数均在本设置页统一管理（点击工具栏图标打开）。",
  guideMockItem: "翻译/原文",

  capsCardTitle: "核心机制与隐私边界",
  cap1Title: "智能过滤与长段拆块",
  cap1Desc:
    "自动跳过代码块、SVG、隐藏节点、短文本与纯数字标点；超过 3000 字符的长段落自动按句末无损拆块并重组。",
  cap2Title: "致命错误熔断",
  cap2Desc:
    "未配置模型、鉴权失败或模型不可用时立即弹出纯文本报错条并暂停后续队列，绝不静默切换其他模型。",
  cap3Title: "持久化隔离缓存与并发流式",
  cap3Desc:
    "内置 5000 条 IndexedDB 持久化 LRU 缓存与 2000 条内存缓存（按服务商、模型、地址与目标语言隔离），支持流式逐段渲染与并发上限 4。",
  cap4Title: "本地存储与安全渲染",
  cap4Desc:
    "API Key 仅保存在本机浏览器存储并直连所选接口，零第三方中转；追问触发联网搜索时仅将搜索词发送给免 Key 公共搜索服务；译文与报错全程以纯文本写入防 XSS。",

  metaVersionLabel: "版本",
  metaCatalogLabel: (date) => `内置目录 ${date}`,
  metaRuntime: "WebExtension MV3 · 零本地常驻服务",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "清空全页面翻译/原文快捷键",
  shortcutClearTranslateAria: "清空划词翻译快捷键",
  shortcutClearSpeakAria: "清空划词朗读快捷键",
  storageSaveError: (detail) => `保存失败：${detail}`,
  usageLoadError: "无法加载用量统计，请稍后重试",
  cacheLoadError: "无法加载缓存状态，请稍后重试",
});
