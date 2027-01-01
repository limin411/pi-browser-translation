export const KO_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — 설정",
  statusLoading: "불러오는 중…",
  statusReady: (provider, model) => `준비됨 · ${provider}/${model}`,
  statusReadyTitle: (provider, model) => `현재 활성 모델: ${provider}/${model}`,
  statusUnconfigured: "모델 미설정",
  statusUnconfiguredTitle: "클릭하여 AI 모델 설정",

  hostPermissionsTitle: "웹사이트 접근 권한 필요",
  hostPermissionsDesc:
    "이 브라우저에서 아직 웹사이트 접근 권한이 부여되지 않았습니다. 페이지를 번역하고 선택 기능을 사용하려면 권한을 허용해 주세요.",
  hostPermissionsDescSafari:
    "Safari에서는 확장 프로그램 설정에서 웹사이트 접근을 허용해야 페이지 번역과 선택 기능을 사용할 수 있습니다.",
  hostPermissionsGrantBtn: "웹사이트 접근 권한 허용",
  hostPermissionsDenied:
    "웹사이트 접근 권한이 허용되지 않았습니다. 다시 시도하거나 브라우저 확장 프로그램 설정에서 직접 활성화해 주세요.",

  navAriaLabel: "설정 분류",
  navAi: "모델 설정",
  navPreferences: "번역 환경",
  navTts: "음성 읽기",
  navShortcuts: "단축키",
  navUsage: "사용량",
  navGuide: "사용 및 개인정보",

  aiCardTitle: "AI 모델 연결",
  aiCardDesc:
    "공급자와 모델을 선택하세요. API 키는 로컬 브라우저에만 저장됩니다",
  dirtyBadge: "저장되지 않은 변경사항",
  providerLabel: "공급자",
  modelLabel: "모델",
  refreshModelsBtn: "최신 모델 불러오기",
  refreshModelsLoading: "불러오는 중…",
  refreshModelsAriaLabel:
    "선택한 공급자 엔드포인트에서 최신 사용 가능 모델 목록 가져오기",
  modelFetchBusyError: "모델 목록을 불러오는 중입니다",
  modelFetchBlocked: (err) => `불러올 수 없음: ${err}`,
  modelFetchLoading: "공급자에서 최신 모델 목록을 불러오는 중…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `온라인 모델 ${total}개를 불러왔습니다 (미등록 신규 모델 ${newCount}개 상단 표시)`
      : `온라인 모델 ${total}개를 불러왔습니다 (내장 카탈로그와 동기화됨)`,
  modelFetchSuccessCustom: (total) =>
    `사용자 지정 엔드포인트에서 사용 가능한 모델 ${total}개를 불러왔습니다`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `캐시된 온라인 모델 ${total}개 표시 중 (신규 ${newCount}개 · ${timeLabel})`
      : `캐시된 온라인 모델 ${total}개 표시 중 (${timeLabel})`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `캐시된 온라인 모델 ${total}개 표시 중 (${timeLabel})`,
  modelFetchFailed: (code, msg) => `불러오기 실패 (${code}): ${msg}`,
  modelGroupLiveNew: "온라인 조회 · 신규 모델",
  modelGroupLiveAll: "온라인 조회 모델",
  modelGroupBuiltin: "내장 모델 카탈로그",
  modelTagLiveNew: "신규",
  modelTagLive: "온라인",
  timeJustNow: "방금 전",
  timeMinutesAgo: (mins) => `${mins}분 전`,
  timeHoursAgo: (hours) => `${hours}시간 전`,
  timeDaysAgo: (days) => `${days}일 전`,
  customModelPlaceholder:
    "모델 ID 입력 (예: qwen2.5:14b 또는 claude-sonnet-4-5)",
  apiKeyOptionalTag: "선택",
  apiKeyShowLabel: "API Key 표시",
  apiKeyHideLabel: "API Key 숨기기",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom: "선택 사항(서버 인증이 필요한 경우에만 입력)",
  apiKeyHintBuiltin:
    "로컬 브라우저 저장소에만 보관되며 선택한 공급자 엔드포인트에 직접 연결합니다.",
  apiKeyHintCustom:
    "로컬 Ollama / LM Studio는 비워 둘 수 있습니다. 인증이 필요한 게이트웨이라면 입력하세요.",

  baseUrlToggleLabel: "사용자 지정 프록시 / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "비워 두면 공식 기본 URL 사용",
  baseUrlPlaceholderWithDefault: (url) => `비워 두면 기본값 사용: ${url}`,
  baseUrlPlaceholderCustom:
    "예: http://127.0.0.1:11434/v1 또는 https://api.example.com/v1",
  baseUrlMetaCustom: "사용자 지정",
  baseUrlMetaDefault: (host) => `기본 ${host}`,
  baseUrlHintCustom:
    "필수 항목입니다. 로컬 Ollama / LM Studio 또는 자체 호환 게이트웨이를 지원합니다.",
  baseUrlHintRequiredBuiltin:
    "필수 항목입니다. 이 공급자에서 할당된 전용 엔드포인트 Base URL을 입력하세요.",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "예: https://<resource>.openai.azure.com 또는 https://<resource>.ai.azure.com",
      hint: "필수 항목입니다. Azure OpenAI / Foundry 리소스 URL을 입력하세요(/openai/v1 자동 보정).",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "필수 항목입니다. <ACCOUNT_ID>를 Cloudflare Account ID로 바꾸세요.",
    }),
    "google-vertex": Object.freeze({
      placeholder: "비워 두면 Vertex AI Express 기본 엔드포인트 사용",
      hint: "Vertex AI Express API 키 사용 시 비워 둘 수 있으며, 프록시나 리전 엔드포인트가 필요하면 입력하세요.",
    }),
  }),
  baseUrlHintWithDefault: (url) =>
    `비워 두면 공식 기본 URL로 직접 연결합니다: ${url}`,
  baseUrlHintFallback: "비워 두면 공급자의 기본 엔드포인트 URL을 사용합니다.",

  testConnectionBtn: "연결 테스트",
  resetConfigBtn: "변경 취소",
  saveConfigBtn: "설정 저장",

  thinkingEmpty:
    "모델을 선택하면 낮은 지연 시간을 위해 최소 사고 단계(off 또는 low)로 자동 고정됩니다.",
  thinkingCustom: (modelId) =>
    `사용자 지정 모델 ${modelId}: 기본적으로 추가 사고를 사용하지 않습니다.`,
  thinkingCustomDisabled: (modelId, label) =>
    `사용자 지정 모델 ${modelId}: 사고 비활성화 매개변수를 명시적으로 전송합니다(${label}).`,
  thinkingOff: "최소 사고 단계: off (추가 사고 비활성화 · 최저 지연 및 비용)",
  thinkingClamped: (level) =>
    `최소 사고 단계: ${level} (추론 필수 모델 · 최소 단계로 자동 고정됨)`,

  customThinkingLabel: "사고 비활성화 호환 모드",
  customThinkingHelp:
    "사용자 지정 엔드포인트가 기본적으로 사고를 켜는 추론 모델이라면 비활성화 프로토콜을 지정해 첫 응답 지연을 크게 줄일 수 있습니다.",
  customThinkingPickerAriaLabel: "사고 매개변수 호환 모드 선택",
  customThinkingPickerPlaceholder: "자동 (추가 필드 미전송)",
  customThinkingPickerSearchPlaceholder:
    "프로토콜 검색 (DeepSeek, Qwen, OpenAI 등)…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "자동 (기본값 · 미전송)",
      sublabel: "표준 호환 요청 유지 (일반 비추론 모델에 적합)",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / 범용 thinking: disabled",
      sublabel: 'thinking: { type: "disabled" } 전송',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: 'thinking: { type: "disabled" } 전송 (Z.AI / GLM 형식)',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "enable_thinking: false 전송",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "chat_template_kwargs.enable_thinking: false 전송",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: 'reasoning_effort: "none" 전송',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: 'reasoning: { effort: "none" } 전송',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "Anthropic Messages API로 사고 비활성화",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "Gemini API로 사고 예산 비활성화",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "중국 주요 공급자",
      shortTag: "중국",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "글로벌 공급자",
      shortTag: "글로벌",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "사용자 지정 호환 프로토콜",
      shortTag: "사용자 지정",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
    "ant-ling": "Ant Ling",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI 호환 엔드포인트",
      sublabel: "Ollama / LM Studio / OneAPI / 자체 호스팅 게이트웨이",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway self-hosted proxy custom 사용자 지정 프록시",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages 호환",
      sublabel: "Anthropic Messages 호환 서드파티 또는 프록시 엔드포인트",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible proxy custom 사용자 지정 프록시",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini 호환",
      sublabel: "Gemini Generative Language 호환 사용자 지정 엔드포인트",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible proxy custom 사용자 지정 프록시",
    }),
  }),
  providerModelCount: (count) => `모델 ${count}개`,
  modelTagNoThinking: "사고 없음",
  modelTagMinThinking: (level) => `최소 ${level}`,

  providerPickerAriaLabel: "공급자 선택",
  providerPickerPlaceholder: "공급자 선택…",
  providerPickerSearchPlaceholder:
    "공급자 검색 (예: DeepSeek, OpenAI, Ollama)…",
  providerPickerEmptyText: "일치하는 공급자가 없습니다",

  modelPickerAriaLabel: "모델 선택",
  modelPickerPlaceholder: "모델 선택…",
  modelPickerSearchPlaceholder: "모델 ID 또는 이름 검색, 또는 직접 ID 입력…",
  modelPickerEmptyText: "일치하는 모델이 없습니다",
  modelPickerClearLabel: "검색 지우기",
  modelPickerCustomCreate: (id) => `사용자 지정 모델 “${id}” 사용`,
  modelPickerFooterAction: "사용자 지정 모델 ID 직접 입력…",
  modelPickerCustomDisplayLabel: "직접 입력한 모델 ID",
  modelPickerCustomDisplayTag: "사용자 지정",

  destroyedError: "종료됨",
  testBusyError: "연결 테스트가 이미 진행 중입니다",
  configNotSaved: (err) => `저장되지 않음: ${err}`,
  configSaved: (provider, model) => `저장됨: ${provider}/${model}`,
  testNotStarted: (err) => `테스트 시작 불가: ${err}`,
  testLoading: "연결 테스트 중…",
  testFailed: (code, msg) => `연결 실패 (${code}): ${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `연결 성공 · ${latencyMs}ms · 사고 단계 ${thinkingLevel} · 샘플 번역: “${sample}”`,

  prefsCardTitle: "번역 환경설정",
  prefsCardDesc:
    "기본 대상 언어, 선택 번역 모드 및 로컬 캐시를 관리합니다. 저장하면 인터페이스와 우클릭 메뉴 언어도 동기화됩니다",
  targetLangLabel: "대상 언어",
  targetLangAside: "동일 언어 문단 자동 건너뛰기",
  targetLangPickerAriaLabel: "대상 언어 선택",
  targetLangPickerPlaceholder: "대상 언어 선택…",
  targetLangHelp:
    "简体中文, 繁體中文, English, 日本語, 한국어, Français, Русский, हिन्दी를 지원합니다. 저장 시 설정 화면·우클릭 메뉴·오류 메시지 언어가 함께 변경되며 새로 스캔되는 문단에 적용됩니다.",
  selectionModeLabel: "선택 번역 모드",
  selectionModeAside: "선택 번역 팝업에만 적용",
  selectionModeAriaLabel: "선택 번역 모드",
  selectionModeFastTitle: "빠른 번역",
  selectionModeFastDesc:
    "번역문만 표시하여 가장 빠른 응답과 최소 토큰 사용을 유지합니다.",
  selectionModeStudyTitle: "학습 모드",
  selectionModeStudyDesc:
    "단어·구문·단문에 필요한 경우에만 발음, 구성, 문장 구조, 핵심 표현, 예문을 보여 주며 쉬운 표현은 간결하게 표시합니다.",
  dictionaryEnabledLabel: "오프라인 사전 우선 치환",
  dictionaryEnabledDesc:
    "중국어 간체로 번역할 때 독립된 영어 단어를 내장 오프라인 사전으로 먼저 치환합니다. 네트워크 요청·캐시 읽기/쓰기·토큰 사용량이 없으며, 일치하지 않는 텍스트는 설정된 AI 모델을 사용합니다. 학습 모드는 AI를 유지합니다.",
  siteRulesTitle: "사이트별 자동 번역",
  siteRulesDesc:
    "“항상 자동 번역” 목록의 사이트를 열면 페이지를 자동으로 번역하고, “자동 번역 안 함” 목록의 사이트에서는 자동으로 시작하지 않습니다. 도메인과 하위 도메인으로 일치합니다(예: docker.com은 docs.docker.com과 일치). 변경 사항은 즉시 저장되며 다음 페이지 로드부터 적용됩니다. “자동 번역 안 함”이 “항상 자동 번역”보다 우선합니다. 수동 우클릭 및 단축키 동작에는 영향을 주지 않습니다.",
  siteRulesAutoSaveHint:
    "목록 변경 사항은 즉시 저장되며 ‘환경설정 저장’을 클릭할 필요가 없습니다.",
  siteRulePlaceholder: "예: docs.example.com 또는 example.com",
  siteRuleAddBtn: "추가",
  siteAllowLabel: "항상 자동 번역",
  siteAllowEmpty: "항상 자동 번역하는 사이트가 아직 없습니다.",
  siteAllowListAria: "항상 자동 번역하는 사이트",
  siteBlockLabel: "자동 번역 안 함",
  siteBlockEmpty: "자동 번역하지 않는 사이트가 아직 없습니다.",
  siteBlockListAria: "자동 번역하지 않는 사이트",
  siteRuleRemove: "삭제",
  siteRuleRemoveAria: (domain) => `${domain} 삭제`,
  siteRuleInvalid: "유효한 웹사이트 도메인을 입력하세요(예: example.com).",
  siteRuleExists: "이 사이트는 이미 목록 중 하나에 있습니다.",
  siteRuleAdded: (domain, listLabel) => `${listLabel} 목록에 ${domain} 추가됨`,
  siteRuleRemoved: (domain) => `${domain} 삭제됨`,
  ttsCardTitle: "선택 읽기(TTS)",
  ttsCardDesc:
    "우클릭 메뉴에 독립 기능 ‘선택한 텍스트 읽기’를 추가합니다(OpenAI /v1/audio/speech 호환).",
  ttsEnableLabel: "우클릭 읽기 활성화",
  ttsEnableDesc:
    "활성화하면 텍스트 선택 우클릭 메뉴에 ‘선택한 텍스트 읽기’가 추가되며 OpenAI /v1/audio/speech 호환 서버를 사용합니다(OS·브라우저 음성 미사용).",
  ttsFillFromAiBtn: "현재 모델 설정 가져오기",
  ttsBaseUrlLabel: "TTS Base URL",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 또는 http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "TTS API Key (로컬 서버는 비워 둘 수 있음)",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "음성 모델",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "음성",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "오디오는 Web Audio로 메모리에서 디코딩·재생되며 최근 150개를 로컬에 캐시합니다. OS 음성 팩에 의존하지 않습니다.",
  ttsSpeedLabel: "읽기 속도",
  ttsSpeedAriaLabel: "읽기 속도",
  ttsSpeedHelp:
    "각 읽기 요청에 적용됩니다. TTS 서비스가 속도 매개변수를 지원하지 않으면 1.0×로 자동 전환하지 않고 오류를 표시합니다.",
  ttsTestBtn: "음성 테스트",
  ttsTestLoading: "샘플 합성 중…",
  ttsTestSuccess: (latencyMs) => `테스트 성공 · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `테스트 실패 (${code}): ${msg}`,
  ttsTestBlocked: (err) => `테스트할 수 없음: ${err}`,
  ttsPlaybackFailed: (err) => `재생 실패: ${err}`,
  ttsApiKeyShowLabel: "TTS API Key 표시",
  ttsApiKeyHideLabel: "TTS API Key 숨기기",
  saveTtsBtn: "읽기 설정 저장",
  ttsSaveFailed: (err) => `저장 실패: ${err}`,
  ttsSaved: "읽기 설정이 저장되었습니다",
  shortcutsCardTitle: "단축키",
  shortcutsCardDesc:
    "페이지 전체 번역/원문 전환과 선택 번역·읽기를 단축키로 바로 실행합니다.",
  shortcutTogglePageLabel: "전체 페이지 번역 / 원문",
  shortcutTogglePageDesc:
    "텍스트를 선택하지 않아도 입력란 밖에서 누르면 전체 페이지 번역과 0ms 원문 복원을 전환합니다.",
  shortcutTranslateLabel: "선택한 텍스트 번역",
  shortcutTranslateDesc:
    "텍스트를 선택한 뒤 단축키를 누르면 번역 또는 학습 팝업을 엽니다.",
  shortcutSpeakLabel: "선택한 텍스트 읽기",
  shortcutSpeakDesc:
    "텍스트를 선택한 뒤 단축키를 누르면 바로 읽습니다(‘음성 읽기’에서 TTS 활성화 필요).",
  shortcutRecording: "단축키를 누르세요…",
  shortcutUnset: "미설정",
  shortcutClearBtn: "지우기",
  shortcutsHelp:
    "입력란을 클릭하고 Ctrl / Alt / Option / Cmd 조합(또는 F1–F12)을 누르세요. Esc로 취소, Backspace로 지웁니다. 입력창이나 편집기에서는 동작하지 않습니다.",
  shortcutsInvalidKey:
    "Ctrl / Alt / Cmd를 포함한 조합이나 F1–F12 키를 사용해 주세요.",
  shortcutsConflict: "서로 다른 기능의 단축키는 같을 수 없습니다.",
  shortcutsReserved:
    "브라우저 또는 OS에서 예약된 단축키입니다. 다른 조합(예: Alt / Option + 문자)을 선택해 주세요.",
  resetShortcutsBtn: "기본값 복원",
  saveShortcutsBtn: "단축키 저장",
  shortcutsSaved: "단축키가 저장되었습니다",
  shortcutsSaveFailed: (err) => `저장 실패: ${err}`,
  savePrefsBtn: "환경설정 저장",
  prefsSaveFailed: (err) => `저장 실패: ${err}`,
  prefsSaved: "환경설정이 저장되었습니다",

  usageCardTitle: "최근 7일 사용량",
  usageCardDesc:
    "브라우저 로컬에만 저장되며 최근 7일간의 실제 번역 토큰 소비량을 집계합니다.",
  usageTotalLabel: "총 토큰",
  usageInputLabel: "입력",
  usageOutputLabel: "출력",
  usageRequestsLabel: "번역 요청",
  usageCacheReadNote: (count) => `프롬프트 캐시 읽기 포함: ${count} 토큰`,
  usageMissingNote: (count) =>
    `${count}건의 요청이 토큰 사용량을 반환하지 않았습니다 (일부 사용자 지정/프록시 엔드포인트에서 생략될 수 있음).`,
  usageDailyTitle: "일별 추이",
  usageEmptyText: "최근 7일간 기록된 번역 사용량이 없습니다.",
  usageFootnote:
    "실제 번역 요청만 집계합니다(선택 번역 포함, 연결 테스트 제외, 캐시 적중은 0 토큰). 일부 사용자 지정 또는 프록시 엔드포인트는 토큰 사용량을 반환하지 않을 수 있습니다.",
  clearUsageBtn: "통계 초기화",
  usageClearing: "초기화 중…",
  usageCleared: "통계가 초기화되었습니다",
  usageClearFailed: (err) => `초기화 실패: ${err}`,

  cacheSectionLabel: "로컬 번역 캐시",
  cacheSectionHelp:
    "IndexedDB에 번역을 영구 저장(공급자·모델·Base URL·대상 언어별로 엄격 격리)하여 재시작이나 새로고침 시 즉시 표시합니다.",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `영구 ${persistentCount} / ${persistentCapacity}건 · 메모리 ${memoryCount}건`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `메모리 ${memoryCount} / ${memoryCapacity}건`,
  clearCacheBtn: "캐시 비우기",
  cacheClearing: "비우는 중…",
  cacheCleared: "캐시가 비워졌습니다",
  cacheClearFailed: (err) => `비우기 실패: ${err}`,

  guideCardTitle: "우클릭 메뉴 사용법",
  guideCardDesc:
    "빈 공간 우클릭 또는 단축키로 ‘번역 / 원문’을 전환하고, 선택한 텍스트는 우클릭 메뉴나 단축키로 번역·읽기를 실행합니다.",
  guideStep1Prefix: "아무 웹페이지에서 마우스 오른쪽 버튼을 클릭하고 ",
  guideMenuItem: "번역 / 원문",
  guideStep1Suffix: "을 선택하세요.",
  guideStep2:
    "다시 클릭하면 번역 캐시를 유지한 채 0ms 만에 원문으로 복원됩니다.",
  guideStep3:
    "대상 언어와 모델 설정은 모두 이 설정 페이지에서 관리합니다(툴바 아이콘 클릭).",
  guideMockItem: "번역 / 원문",

  capsCardTitle: "핵심 메커니즘 및 개인정보 보호",
  cap1Title: "스마트 필터링 및 긴 문단 분할",
  cap1Desc:
    "코드 블록, SVG, 숨김 요소, 짧은 레이블 및 기호를 자동으로 건너뛰며, 3,000자를 넘는 문단은 문장 경계에서 무손실 분할 후 재조합합니다.",
  cap2Title: "치명적 오류 차단기",
  cap2Desc:
    "모델 미설정, 인증 실패 또는 모델 사용 불가 시 일반 텍스트 배너를 표시하고 대기열을 즉시 일시 중지하며 다른 모델로 몰래 전환하지 않습니다.",
  cap3Title: "격리된 영구 캐시 및 병렬 스트리밍",
  cap3Desc:
    "공급자·모델·URL·대상 언어별로 격리된 5,000건 IndexedDB LRU 캐시와 2,000건 메모리 캐시를 제공하며 최대 동시성 4로 스트리밍 렌더링합니다.",
  cap4Title: "로컬 저장 및 안전한 렌더링",
  cap4Desc:
    "API 키는 로컬 브라우저에만 저장되고 선택한 엔드포인트로 직접 요청(중계 서버 없음)되며, 추가 질문에서 웹 검색이 실행되면 검색어만 키 없는 공개 검색 서비스로 전송됩니다. XSS 방지를 위해 모든 번역과 오류는 일반 텍스트로 렌더링합니다.",

  metaVersionLabel: "버전",
  metaCatalogLabel: (date) => `내장 카탈로그 ${date}`,
  metaRuntime: "WebExtension MV3 · 로컬 데몬 불필요",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "전체 페이지 번역/원문 단축키 지우기",
  shortcutClearTranslateAria: "선택한 텍스트 번역 단축키 지우기",
  shortcutClearSpeakAria: "선택한 텍스트 읽기 단축키 지우기",
  storageSaveError: (detail) => `저장 실패: ${detail}`,
  usageLoadError:
    "사용량 통계를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.",
  cacheLoadError: "캐시 상태를 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.",
});
