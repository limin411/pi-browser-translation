export const UI_LOCALES = Object.freeze({
  ZH_CN: "zh-CN",
  EN: "en",
});

export const DEFAULT_UI_LOCALE = UI_LOCALES.ZH_CN;

const ENGLISH_TARGET_PATTERN =
  /^(?:en(?:[-_][a-z]{2,4})?|.*english.*|.*(?:英文|英语).*)$/i;

/**
 * Maps a user-configured targetLang string to one of the two supported UI
 * locales ("zh-CN" or "en"). Anything that is not English falls back to
 * Simplified Chinese ("zh-CN").
 *
 * @param {unknown} rawTargetLang
 * @returns {"zh-CN" | "en"}
 */
export function resolveUiLocale(rawTargetLang) {
  if (typeof rawTargetLang !== "string") return DEFAULT_UI_LOCALE;
  const trimmed = rawTargetLang.trim();
  if (!trimmed) return DEFAULT_UI_LOCALE;
  return ENGLISH_TARGET_PATTERN.test(trimmed)
    ? UI_LOCALES.EN
    : UI_LOCALES.ZH_CN;
}

/**
 * Normalizes an explicit locale argument; defaults to "zh-CN".
 *
 * @param {unknown} rawLocale
 * @returns {"zh-CN" | "en"}
 */
export function normalizeUiLocale(rawLocale) {
  if (rawLocale === UI_LOCALES.EN || rawLocale === UI_LOCALES.ZH_CN) {
    return rawLocale;
  }
  return resolveUiLocale(rawLocale);
}

const ERROR_TEMPLATES = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    invalidAiConfigFormat: () => "AI 配置格式无效",
    modelNotConfigured: () => "请先在扩展设置页配置 AI 服务商与模型",
    invalidProvider: () => "请选择有效的服务商（Provider）",
    modelNotSelected: () => "请显式选择或填写具体模型 ID",
    invalidModel: () => "模型 ID 不得包含空白或控制字符",
    customBaseUrlRequired: () =>
      "自定义服务商必须填写有效的 http:// 或 https:// Base URL",
    providerBaseUrlRequired: ({ provider }) =>
      `服务商 ${provider} 必须填写有效的 http:// 或 https:// Base URL`,
    invalidBaseUrl: () => "Base URL 必须为合法的 http:// 或 https:// 地址",
    invalidApiKeyChars: () => "API Key 不得包含换行或控制字符",
    apiKeyRequired: ({ provider }) => `请为服务商 ${provider} 填写 API Key`,
    invalidTargetLang: () => "目标语言格式无效",
    timeout: () => "翻译请求超时，请稍后重试或切换更快的模型",
    aborted: () => "翻译请求已取消",
    authError: ({ label, detail }) =>
      `模型 ${label} 鉴权失败，请检查配置中的 API Key${detail ? `: ${detail}` : ""}`,
    modelUnavailable: ({ label, detail }) =>
      `模型 ${label} 不可用或不存在，请在设置页切换模型${detail ? `: ${detail}` : ""}`,
    rateLimited: ({ label, detail }) =>
      `模型 ${label} 触发限流或额度不足${detail ? `: ${detail}` : ""}`,
    upstreamCallFailed: ({ label }) => `模型 ${label} 调用失败`,
    modelUnresolved: ({ label }) =>
      `无法解析服务商或模型 ${label}，请检查配置`,
    emptyResponse: () => "上游模型返回空响应",
    invalidJsonOutput: () => "模型输出格式异常，无法解析为 JSON 数组",
    translateFailed: () => "翻译请求失败",
    testFailed: () => "连接测试失败",
    testEmptySample: () => "测试连接成功但模型返回了空译文",
    modelListTimeout: () => "拉取模型列表超时，请检查网络或自定义地址后重试",
    modelListAuthError: ({ provider, detail }) =>
      `拉取 ${provider} 模型列表鉴权失败，请检查 API Key${detail ? `: ${detail}` : ""}`,
    modelListRateLimited: ({ provider, detail }) =>
      `拉取 ${provider} 模型列表触发限流${detail ? `: ${detail}` : ""}`,
    modelListUnsupported: ({ provider }) =>
      `${provider} 当前端点不支持在线拉取 /models 列表，请使用内置目录或手动输入模型 ID`,
    modelListEmpty: ({ provider }) =>
      `${provider} 接口返回了空模型列表，请检查端点地址或手动输入模型 ID`,
    modelListFailed: ({ provider, detail }) =>
      `拉取 ${provider} 模型列表失败${detail ? `: ${detail}` : ""}`,
    unknownMessageType: () => "未知的消息类型",
    backgroundFailure: () => "后台处理失败",
  }),
  [UI_LOCALES.EN]: Object.freeze({
    invalidAiConfigFormat: () => "Invalid AI configuration format.",
    modelNotConfigured: () =>
      "Please configure an AI provider and model in the extension settings first.",
    invalidProvider: () => "Please select a valid provider.",
    modelNotSelected: () => "Please select or enter a specific model ID.",
    invalidModel: () =>
      "Model ID cannot contain whitespace or control characters.",
    customBaseUrlRequired: () =>
      "Custom providers require a valid http:// or https:// Base URL.",
    providerBaseUrlRequired: ({ provider }) =>
      `Provider ${provider} requires a valid http:// or https:// Base URL.`,
    invalidBaseUrl: () => "Base URL must be a valid http:// or https:// URL.",
    invalidApiKeyChars: () =>
      "API Key cannot contain newlines or control characters.",
    apiKeyRequired: ({ provider }) =>
      `Please enter an API Key for provider ${provider}.`,
    invalidTargetLang: () => "Invalid target language format.",
    timeout: () =>
      "Translation request timed out. Please try again or switch to a faster model.",
    aborted: () => "Translation request was cancelled.",
    authError: ({ label, detail }) =>
      detail
        ? `Authentication failed for model ${label}. Please check your API Key: ${detail}`
        : `Authentication failed for model ${label}. Please check your API Key.`,
    modelUnavailable: ({ label, detail }) =>
      detail
        ? `Model ${label} is unavailable or does not exist. Please switch models in settings: ${detail}`
        : `Model ${label} is unavailable or does not exist. Please switch models in settings.`,
    rateLimited: ({ label, detail }) =>
      detail
        ? `Model ${label} hit a rate limit or exceeded quota: ${detail}`
        : `Model ${label} hit a rate limit or exceeded quota.`,
    upstreamCallFailed: ({ label }) => `Request to model ${label} failed.`,
    modelUnresolved: ({ label }) =>
      `Unable to resolve provider or model ${label}. Please check your configuration.`,
    emptyResponse: () => "Upstream model returned an empty response.",
    invalidJsonOutput: () =>
      "Model output format is invalid and could not be parsed as a JSON array.",
    translateFailed: () => "Translation request failed.",
    testFailed: () => "Connection test failed.",
    testEmptySample: () =>
      "Connection succeeded, but the model returned an empty translation.",
    modelListTimeout: () =>
      "Fetching model list timed out. Check your network or Base URL and try again.",
    modelListAuthError: ({ provider, detail }) =>
      detail
        ? `Authentication failed while fetching models for ${provider}. Please check your API Key: ${detail}`
        : `Authentication failed while fetching models for ${provider}. Please check your API Key.`,
    modelListRateLimited: ({ provider, detail }) =>
      detail
        ? `Rate limited while fetching models for ${provider}: ${detail}`
        : `Rate limited while fetching models for ${provider}.`,
    modelListUnsupported: ({ provider }) =>
      `${provider} endpoint does not expose a compatible /models listing. Use the built-in catalog or enter a model ID manually.`,
    modelListEmpty: ({ provider }) =>
      `${provider} returned an empty model list. Verify the Base URL or enter a model ID manually.`,
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `Failed to fetch models for ${provider}: ${detail}`
        : `Failed to fetch models for ${provider}.`,
    unknownMessageType: () => "Unknown message type.",
    backgroundFailure: () => "Background request failed.",
  }),
});

export function formatErrorMessage(locale, key, params = {}) {
  const resolved = normalizeUiLocale(locale);
  const table = ERROR_TEMPLATES[resolved] ?? ERROR_TEMPLATES[DEFAULT_UI_LOCALE];
  const fn = table[key] ?? ERROR_TEMPLATES[DEFAULT_UI_LOCALE][key];
  return typeof fn === "function" ? fn(params) : String(key ?? "");
}

export const OPTIONS_MESSAGES = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    pageTitle: "Pi Pure Translator — 设置",
    statusLoading: "加载中…",
    statusReady: (provider, model) => `已就绪 · ${provider}/${model}`,
    statusReadyTitle: (provider, model) => `当前生效模型：${provider}/${model}`,
    statusUnconfigured: "未配置模型",
    statusUnconfiguredTitle: "点击前往配置 AI 模型",

    navAriaLabel: "设置分类",
    navAi: "模型配置",
    navPreferences: "翻译偏好",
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
    modelFetchSuccessCustom: (total) =>
      `已从自定义端点拉取 ${total} 个可用模型`,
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
    apiKeyHintCustom: "本机 Ollama / LM Studio 可留空；若自建网关需要鉴权请填写。",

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

    thinkingEmpty:
      "选定模型后自动锁定最低思考档位（off 或 low），以保证低延迟。",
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
    customThinkingPickerSearchPlaceholder: "搜索兼容协议（如 DeepSeek、Qwen、OpenAI）…",
    customThinkingModes: Object.freeze({
      auto: Object.freeze({
        label: "自动（默认不发送）",
        sublabel: "保持标准兼容请求，适合普通非推理模型",
      }),
      "disabled-deepseek": Object.freeze({
        label: "DeepSeek / 通用 thinking: disabled",
        sublabel: "发送 thinking: { type: \"disabled\" }",
      }),
      "disabled-zai": Object.freeze({
        label: "Z.AI / GLM (thinking: disabled)",
        sublabel: "发送 thinking: { type: \"disabled\" }（Z.AI / GLM 协议）",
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
        sublabel: "发送 reasoning_effort: \"none\"",
      }),
      "disabled-openrouter": Object.freeze({
        label: "OpenRouter (reasoning.effort: none)",
        sublabel: "发送 reasoning: { effort: \"none\" }",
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
    prefsCardDesc: "全局默认显示样式与目标语言，保存后自动同步至已打开页面",
    displayModeLabel: "显示模式",
    displayModeAside: "纯 CSS 驱动 · 0ms 无损切换",
    displayModeAriaLabel: "显示模式",
    modeBilingualDemoOrig: "Good design is as little design as possible.",
    modeBilingualDemoTrans: "好的设计是尽可能少的设计。",
    modeBilingualTitle: "双语对照（默认）",
    modeBilingualDesc: "原文下方展示译文，便于对照核验与直接点击原链接。",
    modeReplaceDemoMain: "好的设计是尽可能少的设计。",
    modeReplaceDemoSub: "纯 CSS 无损替换，随时一键还原原文。",
    modeReplaceTitle: "仅译文（覆盖原文）",
    modeReplaceDesc: "无损隐藏原文并还原原排版；启用期间段内链接随原文隐藏。",
    targetLangLabel: "目标语言",
    targetLangAside: "中文目标自动跳过纯中文段落",
    targetLangHelp:
      "仅支持简体中文与英文，保存后同步更新设置页语言并对新扫描段落生效。",
    savePrefsBtn: "保存偏好",
    prefsSaveFailed: (err) => `保存失败：${err}`,
    prefsSaved: "翻译偏好已保存",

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
    guideCardDesc: "零全局快捷键占用，右键菜单仅保留「翻译/原文」一键切换",
    guideStep1Prefix: "在任意网页点击右键，选择 ",
    guideMenuItem: "翻译/原文",
    guideStep1Suffix: "。",
    guideStep2: "再次点击即可隐藏译文并 0ms 还原原文，同时保留已译缓存。",
    guideStep3:
      "显示模式、目标语言与模型参数均在本设置页统一管理（点击工具栏图标打开）。",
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
      "API Key 仅保存在本机浏览器存储并直连所选接口，零第三方中转；译文与报错全程以纯文本写入防 XSS。",

    metaVersionLabel: "版本",
    metaCatalogLabel: (date) => `内置目录 ${date}`,
    metaRuntime: "Chrome MV3 · 零本地常驻服务",
  }),

  [UI_LOCALES.EN]: Object.freeze({
    pageTitle: "Pi Pure Translator — Settings",
    statusLoading: "Loading…",
    statusReady: (provider, model) => `Ready · ${provider}/${model}`,
    statusReadyTitle: (provider, model) => `Active model: ${provider}/${model}`,
    statusUnconfigured: "Model not configured",
    statusUnconfiguredTitle: "Click to configure an AI model",

    navAriaLabel: "Settings sections",
    navAi: "Model",
    navPreferences: "Preferences",
    navGuide: "Guide & Privacy",

    aiCardTitle: "AI Model Connection",
    aiCardDesc:
      "Choose a provider and model. Your API key stays in local browser storage.",
    dirtyBadge: "Unsaved changes",
    providerLabel: "Provider",
    modelLabel: "Model",
    refreshModelsBtn: "Fetch Models",
    refreshModelsLoading: "Fetching…",
    refreshModelsAriaLabel:
      "Fetch latest available models from the selected provider endpoint",
    modelFetchBusyError: "Already fetching model list",
    modelFetchBlocked: (err) => `Cannot fetch: ${err}`,
    modelFetchLoading: "Fetching latest model list from provider…",
    modelFetchSuccess: (total, newCount) =>
      newCount > 0
        ? `Fetched ${total} live models (${newCount} new unlisted models highlighted on top)`
        : `Fetched ${total} live models (in sync with built-in catalog)`,
    modelFetchSuccessCustom: (total) =>
      `Fetched ${total} available models from custom endpoint`,
    modelFetchCachedHint: (total, newCount, timeLabel) =>
      newCount > 0
        ? `Showing ${total} cached live models (${newCount} new · ${timeLabel})`
        : `Showing ${total} cached live models (${timeLabel})`,
    modelFetchCachedHintCustom: (total, timeLabel) =>
      `Showing ${total} cached live models (${timeLabel})`,
    modelFetchFailed: (code, msg) => `Fetch failed (${code}): ${msg}`,
    modelGroupLiveNew: "Live Discovered · New",
    modelGroupLiveAll: "Live Discovered Models",
    modelGroupBuiltin: "Built-in Catalog",
    modelTagLiveNew: "New",
    modelTagLive: "Live",
    timeJustNow: "just now",
    timeMinutesAgo: (mins) => `${mins}m ago`,
    timeHoursAgo: (hours) => `${hours}h ago`,
    timeDaysAgo: (days) => `${days}d ago`,
    customModelPlaceholder:
      "Enter model ID, e.g. qwen2.5:14b or claude-sonnet-4-5",
    apiKeyOptionalTag: "Optional",
    apiKeyShowLabel: "Show API Key",
    apiKeyHideLabel: "Hide API Key",
    apiKeyPlaceholderBuiltin: "sk-...",
    apiKeyPlaceholderCustom:
      "Optional; fill in only if the server requires authentication",
    apiKeyHintBuiltin:
      "Stored locally in your browser only; the extension connects directly to the selected provider.",
    apiKeyHintCustom:
      "Leave blank for local Ollama / LM Studio; fill in if your self-hosted gateway requires auth.",

    baseUrlToggleLabel: "Custom Proxy / Base URL",
    baseUrlRequiredText: "Base URL",
    baseUrlPlaceholderDefault: "Leave empty to use the official default URL",
    baseUrlPlaceholderWithDefault: (url) => `Leave empty for default: ${url}`,
    baseUrlPlaceholderCustom:
      "e.g. http://127.0.0.1:11434/v1 or https://api.example.com/v1",
    baseUrlMetaCustom: "Custom",
    baseUrlMetaDefault: (host) => `Default ${host}`,
    baseUrlHintCustom:
      "Required. Supports local Ollama / LM Studio or self-hosted compatible gateways.",
    baseUrlHintRequiredBuiltin:
      "Required. Enter the dedicated endpoint Base URL provisioned for this provider.",
    providerBaseUrlOverrides: Object.freeze({
      azure: Object.freeze({
        placeholder:
          "e.g. https://<resource>.openai.azure.com or https://<resource>.ai.azure.com",
        hint: "Required. Enter your Azure OpenAI / Foundry resource URL (/openai/v1 is normalized automatically).",
      }),
      "cloudflare-workers-ai": Object.freeze({
        placeholder:
          "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
        hint: "Required. Replace <ACCOUNT_ID> with your Cloudflare Account ID.",
      }),
      "google-vertex": Object.freeze({
        placeholder: "Leave empty to use Vertex AI Express default endpoint",
        hint: "Leave empty when using a Vertex AI Express API key, or enter a custom proxy / regional endpoint.",
      }),
    }),
    baseUrlHintWithDefault: (url) =>
      `Leave empty to connect directly to the official default URL: ${url}`,
    baseUrlHintFallback:
      "Leave empty to use the provider's default endpoint URL.",

    testConnectionBtn: "Test Connection",
    resetConfigBtn: "Discard Changes",
    saveConfigBtn: "Save Settings",

    thinkingEmpty:
      "Automatically clamps to the lowest thinking level (off or low) for low latency once a model is selected.",
    thinkingCustom: (modelId) =>
      `Custom model ${modelId}: extra thinking is disabled by default (no heavy reasoning).`,
    thinkingCustomDisabled: (modelId, label) =>
      `Custom model ${modelId}: explicitly sends disable-thinking parameter (${label}).`,
    thinkingOff:
      "Lowest thinking level: off (extra thinking disabled for lowest latency and cost)",
    thinkingClamped: (level) =>
      `Lowest thinking level: ${level} (reasoning model clamped to its lowest level)`,

    customThinkingLabel: "Thinking Disable Mode",
    customThinkingHelp:
      "If a custom endpoint serves a hybrid reasoning model that thinks by default, explicitly select its disable protocol to reduce latency.",
    customThinkingPickerAriaLabel: "Select thinking compatibility mode",
    customThinkingPickerPlaceholder: "Auto (send no extra field)",
    customThinkingPickerSearchPlaceholder: "Search protocol (e.g. DeepSeek, Qwen, OpenAI)…",
    customThinkingModes: Object.freeze({
      auto: Object.freeze({
        label: "Auto (default, omitted)",
        sublabel: "Standard request; best for non-reasoning models",
      }),
      "disabled-deepseek": Object.freeze({
        label: "DeepSeek / Generic thinking: disabled",
        sublabel: "Sends thinking: { type: \"disabled\" }",
      }),
      "disabled-zai": Object.freeze({
        label: "Z.AI / GLM (thinking: disabled)",
        sublabel: "Sends thinking: { type: \"disabled\" } (Z.AI / GLM format)",
      }),
      "disabled-qwen": Object.freeze({
        label: "Qwen (enable_thinking: false)",
        sublabel: "Sends enable_thinking: false",
      }),
      "disabled-qwen-chat-template": Object.freeze({
        label: "Qwen vLLM/SGLang (chat_template_kwargs)",
        sublabel: "Sends chat_template_kwargs.enable_thinking: false",
      }),
      "disabled-openai": Object.freeze({
        label: "OpenAI (reasoning_effort: none)",
        sublabel: "Sends reasoning_effort: \"none\"",
      }),
      "disabled-openrouter": Object.freeze({
        label: "OpenRouter (reasoning.effort: none)",
        sublabel: "Sends reasoning: { effort: \"none\" }",
      }),
      "disabled-anthropic": Object.freeze({
        label: "Anthropic (thinking: disabled)",
        sublabel: "Disables thinking via Anthropic Messages API",
      }),
      "disabled-google": Object.freeze({
        label: "Google Gemini (thinkingConfig disabled)",
        sublabel: "Disables thinking budget via Gemini API",
      }),
    }),

    providerGroups: Object.freeze({
      "builtin-cn": Object.freeze({
        groupLabel: "Popular CN Providers",
        shortTag: "CN",
        tagTone: "neutral",
      }),
      "builtin-global": Object.freeze({
        groupLabel: "Global Providers",
        shortTag: "Global",
        tagTone: "neutral",
      }),
      custom: Object.freeze({
        groupLabel: "Custom Compatible Protocols",
        shortTag: "Custom",
        tagTone: "accent",
      }),
    }),
    providerNameOverrides: Object.freeze({
      "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
      "ant-ling": "Ant Ling",
    }),
    customProviders: Object.freeze({
      "custom-openai": Object.freeze({
        label: "OpenAI-Compatible Endpoint",
        sublabel: "Ollama / LM Studio / OneAPI / Self-hosted gateway",
        protocolTag: "OpenAI",
        searchExtra:
          "ollama lm studio oneapi openai compatible gateway 自建 代理 自定义 self-hosted proxy custom",
      }),
      "custom-anthropic": Object.freeze({
        label: "Anthropic Messages-Compatible",
        sublabel:
          "Third-party or proxy endpoint compatible with Anthropic Messages",
        protocolTag: "Anthropic",
        searchExtra:
          "claude anthropic messages compatible 代理 自定义 proxy custom",
      }),
      "custom-google": Object.freeze({
        label: "Google Gemini-Compatible",
        sublabel:
          "Custom endpoint compatible with Gemini Generative Language",
        protocolTag: "Gemini",
        searchExtra: "google gemini compatible 代理 自定义 proxy custom",
      }),
    }),
    providerModelCount: (count) => `${count} ${count === 1 ? "model" : "models"}`,
    modelTagNoThinking: "No thinking",
    modelTagMinThinking: (level) => `Min ${level}`,

    providerPickerAriaLabel: "Select provider",
    providerPickerPlaceholder: "Select a provider…",
    providerPickerSearchPlaceholder:
      "Search providers (e.g. DeepSeek, OpenAI, Ollama)…",
    providerPickerEmptyText: "No matching providers",

    modelPickerAriaLabel: "Select model",
    modelPickerPlaceholder: "Select a model…",
    modelPickerSearchPlaceholder:
      "Search model ID or name, or type a custom ID…",
    modelPickerEmptyText: "No matching models",
    modelPickerClearLabel: "Clear search",
    modelPickerCustomCreate: (id) => `Use custom model “${id}”`,
    modelPickerFooterAction: "Enter custom model ID…",
    modelPickerCustomDisplayLabel: "Custom model ID",
    modelPickerCustomDisplayTag: "Custom",

    destroyedError: "Destroyed",
    testBusyError: "Connection test already in progress",
    configNotSaved: (err) => `Not saved: ${err}`,
    configSaved: (provider, model) => `Saved: ${provider}/${model}`,
    testNotStarted: (err) => `Test not started: ${err}`,
    testLoading: "Testing connection…",
    testFailed: (code, msg) => `Connection failed (${code}): ${msg}`,
    testSuccess: (latencyMs, thinkingLevel, sample) =>
      `Connected · ${latencyMs}ms · Thinking ${thinkingLevel} · Sample: “${sample}”`,

    prefsCardTitle: "Translation Preferences",
    prefsCardDesc:
      "Global display style and target language. Changes sync to open pages after saving.",
    displayModeLabel: "Display Mode",
    displayModeAside: "Pure CSS · 0ms lossless toggle",
    displayModeAriaLabel: "Display mode",
    modeBilingualDemoOrig: "好的设计是尽可能少的设计。",
    modeBilingualDemoTrans: "Good design is as little design as possible.",
    modeBilingualTitle: "Bilingual (Default)",
    modeBilingualDesc:
      "Shows the translation below the original text so you can compare and keep clicking original links.",
    modeReplaceDemoMain: "Good design is as little design as possible.",
    modeReplaceDemoSub:
      "Lossless CSS replacement; restore the original text anytime.",
    modeReplaceTitle: "Translation Only",
    modeReplaceDesc:
      "Hides original text without deleting it and preserves typography. Inline links are hidden while enabled.",
    targetLangLabel: "Target Language",
    targetLangAside: "Chinese targets automatically skip Chinese paragraphs",
    targetLangHelp:
      "Supports Simplified Chinese and English only. Saving updates the settings page language and applies to newly scanned paragraphs.",
    savePrefsBtn: "Save Preferences",
    prefsSaveFailed: (err) => `Save failed: ${err}`,
    prefsSaved: "Preferences saved",

    cacheSectionLabel: "Local Translation Cache",
    cacheSectionHelp:
      "Persists translations in IndexedDB (strictly scoped by provider, model, base URL, and target language) for instant reloads and repeat visits.",
    cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
      `${persistentCount} / ${persistentCapacity} persisted · ${memoryCount} in memory`,
    cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
      `${memoryCount} / ${memoryCapacity} in memory`,
    clearCacheBtn: "Clear Cache",
    cacheClearing: "Clearing…",
    cacheCleared: "Cache cleared",
    cacheClearFailed: (err) => `Clear failed: ${err}`,

    guideCardTitle: "Context Menu Usage",
    guideCardDesc:
      "No global shortcuts; the context menu keeps a single “翻译/原文” toggle.",
    guideStep1Prefix: "Right-click any webpage and select ",
    guideMenuItem: "翻译/原文",
    guideStep1Suffix: " (Translate / Original).",
    guideStep2:
      "Click it again to hide translations and restore the original page in 0ms while keeping the cache.",
    guideStep3:
      "Manage display mode, target language, and model settings here (click the toolbar icon to open).",
    guideMockItem: "翻译/原文",

    capsCardTitle: "Architecture & Privacy",
    cap1Title: "Smart Filtering & Chunking",
    cap1Desc:
      "Skips code blocks, SVG, hidden nodes, short labels, and symbols. Paragraphs over 3,000 chars are split losslessly at sentence boundaries.",
    cap2Title: "Fatal Error Circuit Breaker",
    cap2Desc:
      "Unconfigured models, auth failures, or unavailable models show a plain-text banner and pause the queue without silently switching models.",
    cap3Title: "Persistent Scoped Cache & Streaming",
    cap3Desc:
      "5,000-entry IndexedDB LRU cache plus 2,000-entry in-memory cache scoped by provider, model, base URL, and target language, with streaming rendering and max concurrency 4.",
    cap4Title: "Local Storage & Safe Rendering",
    cap4Desc:
      "API keys stay in local browser storage with direct provider requests and no proxy. Translations and errors render as plain text to prevent XSS.",

    metaVersionLabel: "Version",
    metaCatalogLabel: (date) => `Catalog ${date}`,
    metaRuntime: "Chrome MV3 · Zero local daemon",
  }),
});

export function getOptionsMessages(locale) {
  const resolved = normalizeUiLocale(locale);
  return OPTIONS_MESSAGES[resolved] ?? OPTIONS_MESSAGES[DEFAULT_UI_LOCALE];
}
