export const JA_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — 設定",
  statusLoading: "読み込み中…",
  statusReady: (provider, model) => `準備完了 · ${provider}/${model}`,
  statusReadyTitle: (provider, model) =>
    `現在の有効モデル: ${provider}/${model}`,
  statusUnconfigured: "モデル未設定",
  statusUnconfiguredTitle: "クリックして AI モデルを設定",

  navAriaLabel: "設定カテゴリ",
  navAi: "モデル設定",
  navPreferences: "翻訳設定",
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
    "全体の表示スタイルと翻訳先言語。保存すると開いているページにも同期されます",
  displayModeLabel: "表示モード",
  displayModeAside: "純 CSS 駆動 · 0ms 無損失切替",
  displayModeAriaLabel: "表示モード",
  modeBilingualDemoOrig: "Good design is as little design as possible.",
  modeBilingualDemoTrans: "良いデザインは、できるかぎり少ないデザインである。",
  modeBilingualTitle: "対訳表示（既定）",
  modeBilingualDesc:
    "原文の下に訳文を表示し、比較確認や元リンクのクリックを維持します。",
  modeReplaceDemoMain: "良いデザインは、できるかぎり少ないデザインである。",
  modeReplaceDemoSub:
    "純 CSS で無損失置換。いつでもワンクリックで原文へ復元できます。",
  modeReplaceTitle: "訳文のみ（原文を置換）",
  modeReplaceDesc:
    "原文を削除せず非表示にして元の組版を再現します。有効中は段落内リンクも非表示になります。",
  targetLangLabel: "翻訳先言語",
  targetLangAside: "同じ言語の段落は自動スキップ",
  targetLangPickerAriaLabel: "翻訳先言語を選択",
  targetLangPickerPlaceholder: "翻訳先言語を選択…",
  targetLangHelp:
    "简体中文・繁體中文・English・日本語・한국어・Français・Русский・हिन्दी に対応。保存すると画面・右クリックメニュー・エラー表示の言語が同期され、新しくスキャンされる段落に適用されます。",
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
    "グローバルショートカット不使用。空白時は「翻訳 / 原文」、テキスト選択時は「選択テキストを翻訳」のみ表示",
  guideStep1Prefix: "任意のウェブページで右クリックし、",
  guideMenuItem: "翻訳 / 原文",
  guideStep1Suffix: " を選択します。",
  guideStep2:
    "もう一度クリックするとキャッシュを保持したまま 0ms で原文に戻ります。",
  guideStep3:
    "表示モード・翻訳先言語・モデル設定はすべてこの設定ページで管理します（ツールバーアイコンから開きます）。",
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
    "API キーはブラウザ内にのみ保存し指定エンドポイントへ直接通信（第三者中継なし）。訳文とエラーは XSS 防止のためすべてプレーンテキストで描画します。",

  metaVersionLabel: "バージョン",
  metaCatalogLabel: (date) => `内蔵カタログ ${date}`,
  metaRuntime: "Chrome MV3 · ローカル常駐サービス不要",
});
