export const JA_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — 設定",
  statusLoading: "読み込み中…",
  statusReady: (provider, model) => `準備完了 · ${provider}/${model}`,
  statusReadyTitle: (provider, model) =>
    `現在の有効モデル: ${provider}/${model}`,
  statusUnconfigured: "モデル未設定",
  statusUnconfiguredTitle: "クリックして AI モデルを設定",

  hostPermissionsTitle: "ウェブサイトへのアクセス権限が必要です",
  hostPermissionsDesc:
    "このブラウザーではまだウェブサイトへのアクセスが許可されていません。ページを翻訳し、選択機能を使用するには権限を許可してください。",
  hostPermissionsDescSafari:
    "Safari では拡張機能の設定でウェブサイトへのアクセスを許可する必要があります。許可するとページの翻訳と選択機能を利用できます。",
  hostPermissionsGrantBtn: "ウェブサイトへのアクセスを許可",
  hostPermissionsDenied:
    "ウェブサイトへのアクセス権限が許可されませんでした。再試行するか、ブラウザーの拡張機能設定で手動で有効にしてください。",

  navAriaLabel: "設定カテゴリ",
  navAi: "モデル設定",
  navPreferences: "翻訳設定",
  navTts: "読み上げ",
  navShortcuts: "ショートカット",
  navUsage: "使用量",
  navGuide: "使い方とプライバシー",

  aiCardTitle: "AI モデル接続",
  aiCardDesc:
    "プロバイダーとモデルを選択してください。API キーはブラウザ内にのみ保存されます",
  dirtyBadge: "未保存の変更",
  providerLabel: "プロバイダー",
  modelLabel: "モデル",
  refreshModelsBtn: "最新モデル取得",
  refreshModelsLoading: "取得中…",
  refreshModelsAriaLabel:
    "選択中のプロバイダーから最新の利用可能モデル一覧を取得",
  modelFetchBusyError: "モデル一覧を取得中です",
  modelFetchBlocked: (err) => `取得できません: ${err}`,
  modelFetchLoading: "プロバイダーから最新のモデル一覧を取得しています…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `${total} 件のオンラインモデルを取得しました（未収録の新モデル ${newCount} 件を先頭に表示）`
      : `${total} 件のオンラインモデルを取得しました（内蔵カタログと同期済み）`,
  modelFetchSuccessCustom: (total) =>
    `カスタムエンドポイントから ${total} 件の利用可能モデルを取得しました`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `キャッシュ済みのオンラインモデル ${total} 件を表示中（新モデル ${newCount} 件 · ${timeLabel}）`
      : `キャッシュ済みのオンラインモデル ${total} 件を表示中（${timeLabel}）`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `キャッシュ済みのオンラインモデル ${total} 件を表示中（${timeLabel}）`,
  modelFetchFailed: (code, msg) => `取得失敗 (${code}): ${msg}`,
  modelGroupLiveNew: "オンライン取得 · 新モデル",
  modelGroupLiveAll: "オンライン取得モデル",
  modelGroupBuiltin: "内蔵モデルカタログ",
  modelTagLiveNew: "新着",
  modelTagLive: "オンライン",
  timeJustNow: "たった今",
  timeMinutesAgo: (mins) => `${mins} 分前`,
  timeHoursAgo: (hours) => `${hours} 時間前`,
  timeDaysAgo: (days) => `${days} 日前`,
  customModelPlaceholder:
    "モデル ID を入力（例: qwen2.5:14b、claude-sonnet-4-5）",
  apiKeyOptionalTag: "任意",
  apiKeyShowLabel: "API Key を表示",
  apiKeyHideLabel: "API Key を非表示",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom: "任意（サーバー側で認証が必要な場合のみ入力）",
  apiKeyHintBuiltin:
    "ローカルのブラウザストレージにのみ保存され、選択したプロバイダーへ直接接続します。",
  apiKeyHintCustom:
    "ローカルの Ollama / LM Studio では空欄可。認証付きゲートウェイの場合は入力してください。",

  baseUrlToggleLabel: "カスタムプロキシ / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "空欄の場合は公式デフォルト URL を使用",
  baseUrlPlaceholderWithDefault: (url) => `空欄でデフォルト使用: ${url}`,
  baseUrlPlaceholderCustom:
    "例: http://127.0.0.1:11434/v1 または https://api.example.com/v1",
  baseUrlMetaCustom: "カスタム",
  baseUrlMetaDefault: (host) => `既定 ${host}`,
  baseUrlHintCustom:
    "必須。ローカルの Ollama / LM Studio やセルフホスト互換ゲートウェイに対応します。",
  baseUrlHintRequiredBuiltin:
    "必須。このプロバイダーに割り当てられた専用エンドポイントの Base URL を入力してください。",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "例: https://<resource>.openai.azure.com または https://<resource>.ai.azure.com",
      hint: "必須。Azure OpenAI / Foundry のリソース URL を入力してください（/openai/v1 は自動補完されます）。",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "必須。<ACCOUNT_ID> をご自身の Cloudflare Account ID に置き換えてください。",
    }),
    "google-vertex": Object.freeze({
      placeholder: "空欄で Vertex AI Express の既定エンドポイントを使用",
      hint: "Vertex AI Express API キー利用時は空欄可。プロキシやリージョン指定時に入力してください。",
    }),
  }),
  baseUrlHintWithDefault: (url) =>
    `空欄の場合は公式デフォルト URL へ直接接続します: ${url}`,
  baseUrlHintFallback:
    "空欄の場合はプロバイダーのデフォルトエンドポイントを使用します。",

  testConnectionBtn: "接続テスト",
  resetConfigBtn: "変更を破棄",
  saveConfigBtn: "設定を保存",

  thinkingEmpty:
    "モデルを選択すると、低遅延のため最小の思考レベル（off または low）に自動固定されます。",
  thinkingCustom: (modelId) =>
    `カスタムモデル ${modelId}: 追加の思考は既定で無効（重い推論を行いません）。`,
  thinkingCustomDisabled: (modelId, label) =>
    `カスタムモデル ${modelId}: 思考無効化パラメータを明示送信（${label}）。`,
  thinkingOff:
    "最小思考レベル: off（追加思考を無効化し、最小の遅延とコストで実行）",
  thinkingClamped: (level) =>
    `最小思考レベル: ${level}（推論必須モデルのため最小レベルへ自動固定）`,

  customThinkingLabel: "思考無効化プロトコル",
  customThinkingHelp:
    "カスタムエンドポイントが既定で思考を有効にする推論モデルの場合、無効化プロトコルを明示指定すると初回応答遅延を大幅に削減できます。",
  customThinkingPickerAriaLabel: "思考パラメータ互換モードを選択",
  customThinkingPickerPlaceholder: "自動（追加パラメータを送信しない）",
  customThinkingPickerSearchPlaceholder:
    "プロトコルを検索（DeepSeek、Qwen、OpenAI など）…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "自動（既定・送信しない）",
      sublabel: "標準リクエストを維持（通常の非推論モデル向け）",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / 汎用 thinking: disabled",
      sublabel: 'thinking: { type: "disabled" } を送信',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: 'thinking: { type: "disabled" } を送信（Z.AI / GLM 形式）',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "enable_thinking: false を送信",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "chat_template_kwargs.enable_thinking: false を送信",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: 'reasoning_effort: "none" を送信',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: 'reasoning: { effort: "none" } を送信',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "Anthropic Messages API で思考を無効化",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "Gemini API で思考バジェットを無効化",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "中国主要プロバイダー",
      shortTag: "中国",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "グローバルプロバイダー",
      shortTag: "国際",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "カスタム互換プロトコル",
      shortTag: "カスタム",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
    "ant-ling": "Ant Ling",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI 互換エンドポイント",
      sublabel: "Ollama / LM Studio / OneAPI / セルフホストゲートウェイ",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway self-hosted proxy custom カスタム プロキシ",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages 互換",
      sublabel: "Anthropic Messages 互換のサードパーティまたはプロキシ",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible proxy custom カスタム プロキシ",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini 互換",
      sublabel: "Gemini Generative Language 互換のカスタムエンドポイント",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible proxy custom カスタム プロキシ",
    }),
  }),
  providerModelCount: (count) => `${count} モデル`,
  modelTagNoThinking: "思考なし",
  modelTagMinThinking: (level) => `最小 ${level}`,

  providerPickerAriaLabel: "プロバイダーを選択",
  providerPickerPlaceholder: "プロバイダーを選択…",
  providerPickerSearchPlaceholder:
    "プロバイダーを検索（DeepSeek、OpenAI、Ollama など）…",
  providerPickerEmptyText: "一致するプロバイダーが見つかりません",

  modelPickerAriaLabel: "モデルを選択",
  modelPickerPlaceholder: "モデルを選択…",
  modelPickerSearchPlaceholder:
    "モデル ID や名前を検索、またはカスタム ID を直接入力…",
  modelPickerEmptyText: "一致するモデルが見つかりません",
  modelPickerClearLabel: "検索をクリア",
  modelPickerCustomCreate: (id) => `カスタムモデル「${id}」を使用`,
  modelPickerFooterAction: "カスタムモデル ID を手動入力…",
  modelPickerCustomDisplayLabel: "手動指定モデル ID",
  modelPickerCustomDisplayTag: "カスタム",

  destroyedError: "破棄されました",
  testBusyError: "接続テストを実行中です",
  configNotSaved: (err) => `未保存: ${err}`,
  configSaved: (provider, model) => `保存しました: ${provider}/${model}`,
  testNotStarted: (err) => `テスト未実行: ${err}`,
  testLoading: "接続をテスト中…",
  testFailed: (code, msg) => `接続失敗 (${code}): ${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `接続成功 · ${latencyMs}ms · 思考レベル ${thinkingLevel} · サンプル訳文:「${sample}」`,

  prefsCardTitle: "翻訳設定",
  prefsCardDesc:
    "翻訳先言語・選択翻訳モード・ローカルキャッシュを管理します。保存すると画面と右クリックメニューの言語も同期されます",
  targetLangLabel: "翻訳先言語",
  targetLangAside: "同じ言語の段落は自動スキップ",
  targetLangPickerAriaLabel: "翻訳先言語を選択",
  targetLangPickerPlaceholder: "翻訳先言語を選択…",
  targetLangHelp:
    "简体中文・繁體中文・English・日本語・한국어・Français・Русский・हिन्दी に対応。保存すると画面・右クリックメニュー・エラー表示の言語が同期され、新しくスキャンされる段落に適用されます。",
  selectionModeLabel: "選択翻訳モード",
  selectionModeAside: "選択ポップアップのみに適用",
  selectionModeAriaLabel: "選択翻訳モード",
  selectionModeFastTitle: "クイック翻訳",
  selectionModeFastDesc:
    "訳文のみを表示し、最速の応答と最小のトークン消費を保ちます。",
  selectionModeStudyTitle: "学習モード",
  selectionModeStudyDesc:
    "単語・語句・単文に必要な場合だけ発音・語構成・構文・重要表現・例文を補足します。簡単な語句や文には無理に表示しません。",
  dictionaryEnabledLabel: "オフライン辞書を優先置換",
  dictionaryEnabledDesc:
    "簡体字中国語への翻訳時に、独立した英単語を内蔵オフライン辞書で優先置換します。ネットワーク通信・キャッシュの読み書き・トークン消費はありません。一致しないテキストは設定済みの AI モデルを使用し、学習モードは AI のままです。",
  siteRulesTitle: "サイトごとの自動翻訳",
  siteRulesDesc:
    "「常に自動翻訳」リストのサイトを開くと自動でページ翻訳を開始し、「自動翻訳しない」リストのサイトでは自動開始しません。ドメインとそのサブドメインで一致します（例：docker.com は docs.docker.com にも一致）。変更は即時保存され、次回ページを開いたときに反映されます。「自動翻訳しない」が「常に自動翻訳」より優先されます。右クリックやショートカットの手動操作には影響しません。",
  siteRulesAutoSaveHint:
    "リストの変更は即時保存されます。「設定を保存」をクリックする必要はありません。",
  siteRulePlaceholder: "例: docs.example.com または example.com",
  siteRuleAddBtn: "追加",
  siteAllowLabel: "常に自動翻訳",
  siteAllowEmpty: "常に自動翻訳するサイトはまだありません。",
  siteAllowListAria: "常に自動翻訳するサイト",
  siteBlockLabel: "自動翻訳しない",
  siteBlockEmpty: "自動翻訳しないサイトはまだありません。",
  siteBlockListAria: "自動翻訳しないサイト",
  siteRuleRemove: "削除",
  siteRuleRemoveAria: (domain) => `${domain} を削除`,
  siteRuleInvalid:
    "有効なウェブサイトのドメインを入力してください（例: example.com）。",
  siteRuleExists: "このサイトはすでにいずれかのリストにあります。",
  siteRuleAdded: (domain, listLabel) =>
    `「${listLabel}」に ${domain} を追加しました`,
  siteRuleRemoved: (domain) => `${domain} を削除しました`,
  ttsCardTitle: "選択読み上げ（TTS）",
  ttsCardDesc:
    "右クリックメニューに独立した「選択テキストを読み上げ」を追加します（OpenAI /v1/audio/speech 互換）。",
  ttsEnableLabel: "右クリック読み上げを有効化",
  ttsEnableDesc:
    "有効にすると、選択テキストの右クリックメニューに「選択テキストを読み上げ」が追加され、OpenAI /v1/audio/speech 互換サーバーで再生します（OS・ブラウザ音声は不使用）。",
  ttsFillFromAiBtn: "現在のモデル設定を反映",
  ttsBaseUrlLabel: "TTS Base URL",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 または http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "TTS API Key（ローカルは空欄可）",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "音声モデル",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "ボイス",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "音声は Web Audio でメモリ内デコード・再生し、直近 150 件をローカルキャッシュします。OS 音声パックに依存しません。",
  ttsSpeedLabel: "読み上げ速度",
  ttsSpeedAriaLabel: "読み上げ速度",
  ttsSpeedHelp:
    "各読み上げリクエストに適用されます。TTS サービスが速度パラメータに対応していない場合は、1.0× に自動で戻さずエラーを表示します。",
  ttsTestBtn: "音声を試聴",
  ttsTestLoading: "音声を合成中…",
  ttsTestSuccess: (latencyMs) => `試聴成功 · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `試聴失敗 (${code}): ${msg}`,
  ttsTestBlocked: (err) => `試聴できません: ${err}`,
  ttsPlaybackFailed: (err) => `再生失敗: ${err}`,
  ttsApiKeyShowLabel: "TTS API Key を表示",
  ttsApiKeyHideLabel: "TTS API Key を非表示",
  saveTtsBtn: "読み上げ設定を保存",
  ttsSaveFailed: (err) => `保存失敗: ${err}`,
  ttsSaved: "読み上げ設定を保存しました",
  shortcutsCardTitle: "ショートカット",
  shortcutsCardDesc:
    "ページ全体の翻訳/原文切替や、選択テキストの翻訳・読み上げをキー操作だけで直接実行します。",
  shortcutTogglePageLabel: "ページ全体 翻訳 / 原文",
  shortcutTogglePageDesc:
    "テキスト選択は不要です。入力欄以外で押すとページ全体の翻訳と 0ms 原文復元を切り替えます。",
  shortcutTranslateLabel: "選択テキストを翻訳",
  shortcutTranslateDesc:
    "テキストを選択して押すと、翻訳・学習ポップアップを開きます。",
  shortcutSpeakLabel: "選択テキストを読み上げ",
  shortcutSpeakDesc:
    "テキストを選択して押すと読み上げます（「読み上げ」で TTS の有効化・設定が必要）。",
  shortcutRecording: "キーを入力…",
  shortcutUnset: "未設定",
  shortcutClearBtn: "クリア",
  shortcutsHelp:
    "入力欄をクリックして Ctrl / Alt / Option / Cmd を含む組み合わせ（または F1〜F12）を押してください。Esc でキャンセル、Backspace でクリア。入力欄やエディタ内では無効です。",
  shortcutsInvalidKey:
    "Ctrl / Alt / Cmd を含む組み合わせ、または F1〜F12 キーを使用してください。",
  shortcutsConflict: "異なる機能に同じショートカットは設定できません。",
  shortcutsReserved:
    "この組み合わせはブラウザまたは OS の予約ショートカットです。別の組み合わせ（Alt / Option + 文字など）を指定してください。",
  resetShortcutsBtn: "初期値に戻す",
  saveShortcutsBtn: "ショートカットを保存",
  shortcutsSaved: "ショートカットを保存しました",
  shortcutsSaveFailed: (err) => `保存失敗: ${err}`,
  savePrefsBtn: "設定を保存",
  prefsSaveFailed: (err) => `保存失敗: ${err}`,
  prefsSaved: "翻訳設定を保存しました",

  usageCardTitle: "直近 7 日間の使用量",
  usageCardDesc:
    "ブラウザ内にのみ保存し、直近 7 日間の実際の翻訳リクエストの消費量を集計します",
  usageTotalLabel: "合計トークン",
  usageInputLabel: "入力",
  usageOutputLabel: "出力",
  usageRequestsLabel: "翻訳呼び出し",
  usageCacheReadNote: (count) =>
    `うちプロンプトキャッシュ読取: ${count} トークン`,
  usageMissingNote: (count) =>
    `${count} 件のリクエストはトークン数を返しませんでした（一部カスタム／プロキシ端点では省略されます）。`,
  usageDailyTitle: "日別推移",
  usageEmptyText: "直近 7 日間の翻訳使用量はありません",
  usageFootnote:
    "実際の翻訳リクエストのみ集計（選択翻訳を含む、接続テスト除外、キャッシュヒットは 0 トークン）。一部のカスタムまたはプロキシ端点ではトークン使用量が返されない場合があります。",
  clearUsageBtn: "統計をクリア",
  usageClearing: "クリア中…",
  usageCleared: "統計をクリアしました",
  usageClearFailed: (err) => `クリア失敗: ${err}`,

  cacheSectionLabel: "ローカル翻訳キャッシュ",
  cacheSectionHelp:
    "IndexedDB に訳文を永続保存（プロバイダー・モデル・Base URL・翻訳先言語ごとに厳密分離）し、再起動や再読み込み時も即座に表示します。",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `永続 ${persistentCount} / ${persistentCapacity} 件 · メモリ ${memoryCount} 件`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `メモリ ${memoryCount} / ${memoryCapacity} 件`,
  clearCacheBtn: "キャッシュをクリア",
  cacheClearing: "クリア中…",
  cacheCleared: "キャッシュをクリアしました",
  cacheClearFailed: (err) => `クリア失敗: ${err}`,

  guideCardTitle: "右クリックメニューの使い方",
  guideCardDesc:
    "空白時の右クリックやショートカットで「翻訳 / 原文」を切替。選択テキストは右クリックメニューやショートカットから翻訳・読み上げできます。",
  guideStep1Prefix: "任意のウェブページで右クリックし、",
  guideMenuItem: "翻訳 / 原文",
  guideStep1Suffix: " を選択します。",
  guideStep2:
    "もう一度クリックするとキャッシュを保持したまま 0ms で原文に戻ります。",
  guideStep3:
    "翻訳先言語・モデル設定はすべてこの設定ページで管理します（ツールバーアイコンから開きます）。",
  guideMockItem: "翻訳 / 原文",

  capsCardTitle: "仕組みとプライバシー",
  cap1Title: "スマートフィルタと長文分割",
  cap1Desc:
    "コードブロック・SVG・非表示要素・短いラベル・記号を自動スキップ。3000 文字超の段落は文末で無損失分割して再結合します。",
  cap2Title: "致命的エラー時の自動停止",
  cap2Desc:
    "モデル未設定・認証エラー・利用不可モデルの際はプレーンテキストのバナーを表示してキューを停止し、他モデルへの自動切替は行いません。",
  cap3Title: "分離永続キャッシュと並列ストリーミング",
  cap3Desc:
    "プロバイダー・モデル・URL・翻訳先言語別に分離された 5000 件の IndexedDB LRU キャッシュと 2000 件のメモリキャッシュを備え、最大並列数 4 で逐次レンダリングします。",
  cap4Title: "ローカル保存と安全な描画",
  cap4Desc:
    "API キーはブラウザ内にのみ保存し指定エンドポイントへ直接通信（第三者中継なし）。追質問でウェブ検索が使われた場合、検索語のみがキー不要の公開検索サービスへ送信されます。訳文とエラーは XSS 防止のためすべてプレーンテキストで描画します。",

  metaVersionLabel: "バージョン",
  metaCatalogLabel: (date) => `内蔵カタログ ${date}`,
  metaRuntime: "WebExtension MV3 · ローカル常駐サービス不要",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "ページ全体 翻訳/原文ショートカットをクリア",
  shortcutClearTranslateAria: "選択テキスト翻訳ショートカットをクリア",
  shortcutClearSpeakAria: "選択テキスト読み上げショートカットをクリア",
  storageSaveError: (detail) => `保存に失敗しました: ${detail}`,
  usageLoadError:
    "使用量統計を読み込めません。しばらくしてから再試行してください",
  cacheLoadError:
    "キャッシュ状態を読み込めません。しばらくしてから再試行してください",
});
