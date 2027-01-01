export const RU_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — Настройки",
  statusLoading: "Загрузка…",
  statusReady: (provider, model) => `Готово · ${provider}/${model}`,
  statusReadyTitle: (provider, model) =>
    `Активная модель: ${provider}/${model}`,
  statusUnconfigured: "Модель не настроена",
  statusUnconfiguredTitle: "Нажмите, чтобы настроить модель ИИ",

  hostPermissionsTitle: "Требуется доступ к веб-сайтам",
  hostPermissionsDesc:
    "Этот браузер ещё не предоставил доступ к веб-сайтам. Разрешите доступ, чтобы переводить страницы и использовать инструменты выделения.",
  hostPermissionsDescSafari:
    "В Safari необходимо разрешить доступ к веб-сайтам в настройках расширения, чтобы переводить страницы и использовать инструменты выделения.",
  hostPermissionsGrantBtn: "Разрешить доступ к сайтам",
  hostPermissionsDenied:
    "Доступ к веб-сайтам не предоставлен. Повторите попытку или включите его вручную в настройках расширения браузера.",

  navAriaLabel: "Разделы настроек",
  navAi: "Модель",
  navPreferences: "Настройки",
  navTts: "Озвучка",
  navShortcuts: "Клавиши",
  navUsage: "Расход",
  navGuide: "Справка и приватность",

  aiCardTitle: "Подключение модели ИИ",
  aiCardDesc:
    "Выберите провайдера и модель. Ваш API-ключ хранится только локально в браузере.",
  dirtyBadge: "Несохранённые изменения",
  providerLabel: "Провайдер",
  modelLabel: "Модель",
  refreshModelsBtn: "Загрузить модели",
  refreshModelsLoading: "Загрузка…",
  refreshModelsAriaLabel:
    "Загрузить актуальный список доступных моделей с выбранного провайдера",
  modelFetchBusyError: "Список моделей уже загружается",
  modelFetchBlocked: (err) => `Не удалось загрузить: ${err}`,
  modelFetchLoading: "Загрузка актуального списка моделей…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `Загружено ${total} онлайн-моделей (новые ${newCount} не из каталога показаны сверху)`
      : `Загружено ${total} онлайн-моделей (синхронизировано со встроенным каталогом)`,
  modelFetchSuccessCustom: (total) =>
    `Загружено ${total} доступных моделей с пользовательской конечной точки`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `Показано ${total} кэшированных онлайн-моделей (новых: ${newCount} · ${timeLabel})`
      : `Показано ${total} кэшированных онлайн-моделей (${timeLabel})`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `Показано ${total} кэшированных онлайн-моделей (${timeLabel})`,
  modelFetchFailed: (code, msg) => `Ошибка загрузки (${code}): ${msg}`,
  modelGroupLiveNew: "Онлайн-поиск · Новые",
  modelGroupLiveAll: "Найденные онлайн-модели",
  modelGroupBuiltin: "Встроенный каталог",
  modelTagLiveNew: "Новая",
  modelTagLive: "Онлайн",
  timeJustNow: "только что",
  timeMinutesAgo: (mins) => `${mins} мин назад`,
  timeHoursAgo: (hours) => `${hours} ч назад`,
  timeDaysAgo: (days) => `${days} дн назад`,
  customModelPlaceholder:
    "Введите ID модели, напр. qwen2.5:14b или claude-sonnet-4-5",
  apiKeyOptionalTag: "Необязательно",
  apiKeyShowLabel: "Показать API Key",
  apiKeyHideLabel: "Скрыть API Key",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom:
    "Необязательно; укажите только если сервер требует авторизацию",
  apiKeyHintBuiltin:
    "Хранится только в локальном хранилище браузера; расширение обращается напрямую к выбранному провайдеру.",
  apiKeyHintCustom:
    "Для локального Ollama / LM Studio можно оставить пустым; укажите, если ваш шлюз требует авторизацию.",

  baseUrlToggleLabel: "Свой прокси / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault:
    "Оставьте пустым для официального URL по умолчанию",
  baseUrlPlaceholderWithDefault: (url) =>
    `Пусто для адреса по умолчанию: ${url}`,
  baseUrlPlaceholderCustom:
    "напр. http://127.0.0.1:11434/v1 или https://api.example.com/v1",
  baseUrlMetaCustom: "Свой адрес",
  baseUrlMetaDefault: (host) => `По умолч. ${host}`,
  baseUrlHintCustom:
    "Обязательно. Поддерживает локальный Ollama / LM Studio или собственный совместимый шлюз.",
  baseUrlHintRequiredBuiltin:
    "Обязательно. Укажите выделенный адрес конечной точки (Base URL) этого провайдера.",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "напр. https://<resource>.openai.azure.com или https://<resource>.ai.azure.com",
      hint: "Обязательно. Укажите URL ресурса Azure OpenAI / Foundry (/openai/v1 добавляется автоматически).",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "Обязательно. Замените <ACCOUNT_ID> на ваш Cloudflare Account ID.",
    }),
    "google-vertex": Object.freeze({
      placeholder: "Оставьте пустым для стандартного адреса Vertex AI Express",
      hint: "При использовании Vertex AI Express API Key оставьте пустым или укажите свой прокси / региональный URL.",
    }),
  }),
  baseUrlHintWithDefault: (url) =>
    `Оставьте пустым для прямого подключения к официальному URL: ${url}`,
  baseUrlHintFallback:
    "Оставьте пустым, чтобы использовать адрес провайдера по умолчанию.",

  testConnectionBtn: "Проверить",
  resetConfigBtn: "Сбросить",
  saveConfigBtn: "Сохранить",

  thinkingEmpty:
    "После выбора модели автоматически фиксируется минимальный уровень рассуждения (off или low) для низкой задержки.",
  thinkingCustom: (modelId) =>
    `Пользовательская модель ${modelId}: дополнительное рассуждение отключено по умолчанию.`,
  thinkingCustomDisabled: (modelId, label) =>
    `Пользовательская модель ${modelId}: явно отправляется отключение рассуждения (${label}).`,
  thinkingOff:
    "Минимальный уровень рассуждения: off (отключено для минимальной задержки и стоимости)",
  thinkingClamped: (level) =>
    `Минимальный уровень рассуждения: ${level} (модель с обязательным рассуждением ограничена минимумом)`,

  customThinkingLabel: "Режим отключения рассуждения",
  customThinkingHelp:
    "Если пользовательская точка обслуживает гибридную модель с включённым по умолчанию рассуждением, выберите протокол отключения для снижения задержки.",
  customThinkingPickerAriaLabel: "Выбрать режим совместимости рассуждения",
  customThinkingPickerPlaceholder: "Авто (без дополнительных полей)",
  customThinkingPickerSearchPlaceholder:
    "Поиск протокола (DeepSeek, Qwen, OpenAI)…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "Авто (по умолчанию, не отправлять)",
      sublabel: "Стандартный запрос; подходит для обычных моделей",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / Общий thinking: disabled",
      sublabel: 'Отправляет thinking: { type: "disabled" }',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: 'Отправляет thinking: { type: "disabled" } (формат Z.AI / GLM)',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "Отправляет enable_thinking: false",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "Отправляет chat_template_kwargs.enable_thinking: false",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: 'Отправляет reasoning_effort: "none"',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: 'Отправляет reasoning: { effort: "none" }',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "Отключает рассуждение через Anthropic Messages API",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "Отключает бюджет рассуждения через Gemini API",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "Популярные провайдеры (CN)",
      shortTag: "CN",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "Международные провайдеры",
      shortTag: "Global",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "Пользовательские совместимые протоколы",
      shortTag: "Свой",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
    "ant-ling": "Ant Ling",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI-совместимый API",
      sublabel: "Ollama / LM Studio / OneAPI / Собственный шлюз",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway self-hosted proxy custom свой прокси шлюз",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages-совместимый",
      sublabel: "Сторонний или прокси-адрес, совместимый с Anthropic Messages",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible proxy custom свой прокси",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini-совместимый",
      sublabel:
        "Пользовательский адрес, совместимый с Gemini Generative Language",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible proxy custom свой прокси",
    }),
  }),
  providerModelCount: (count) => `Моделей: ${count}`,
  modelTagNoThinking: "Без рассужд.",
  modelTagMinThinking: (level) => `Мин. ${level}`,

  providerPickerAriaLabel: "Выбрать провайдера",
  providerPickerPlaceholder: "Выберите провайдера…",
  providerPickerSearchPlaceholder:
    "Поиск провайдера (напр. DeepSeek, OpenAI, Ollama)…",
  providerPickerEmptyText: "Подходящие провайдеры не найдены",

  modelPickerAriaLabel: "Выбрать модель",
  modelPickerPlaceholder: "Выберите модель…",
  modelPickerSearchPlaceholder:
    "Поиск ID или названия модели, либо ввод своего ID…",
  modelPickerEmptyText: "Подходящие модели не найдены",
  modelPickerClearLabel: "Очистить поиск",
  modelPickerCustomCreate: (id) => `Использовать свою модель «${id}»`,
  modelPickerFooterAction: "Ввести свой ID модели вручную…",
  modelPickerCustomDisplayLabel: "Свой ID модели",
  modelPickerCustomDisplayTag: "Свой",

  destroyedError: "Уничтожено",
  testBusyError: "Проверка подключения уже выполняется",
  configNotSaved: (err) => `Не сохранено: ${err}`,
  configSaved: (provider, model) => `Сохранено: ${provider}/${model}`,
  testNotStarted: (err) => `Проверка не запущена: ${err}`,
  testLoading: "Проверка подключения…",
  testFailed: (code, msg) => `Ошибка подключения (${code}): ${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `Успешно · ${latencyMs}ms · Рассуждение ${thinkingLevel} · Пример: «${sample}»`,

  prefsCardTitle: "Настройки перевода",
  prefsCardDesc:
    "Выберите целевой язык по умолчанию, режим выделения и управляйте локальным кэшем. Сохранение обновляет язык интерфейса и контекстного меню.",
  targetLangLabel: "Целевой язык",
  targetLangAside: "Автопропуск абзацев на том же языке",
  targetLangPickerAriaLabel: "Выберите целевой язык",
  targetLangPickerPlaceholder: "Выберите целевой язык…",
  targetLangHelp:
    "Поддерживаются 简体中文, 繁體中文, English, 日本語, 한국어, Français, Русский и हिन्दी. Сохранение обновляет язык интерфейса, контекстного меню и ошибок и применяется к новым абзацам.",
  selectionModeLabel: "Режим выделения",
  selectionModeAside: "Только для окна перевода выделения",
  selectionModeAriaLabel: "Режим перевода выделенного текста",
  selectionModeFastTitle: "Быстрый перевод",
  selectionModeFastDesc:
    "Показывает только перевод для максимальной скорости и минимального расхода токенов.",
  selectionModeStudyTitle: "Режим изучения",
  selectionModeStudyDesc:
    "По делу добавляет транскрипцию, состав, примеры или разбор структуры и ключевых выражений для фраз; простые слова и предложения остаются краткими.",
  dictionaryEnabledLabel: "Приоритет встроенного офлайн-словаря",
  dictionaryEnabledDesc:
    "При переводе на упрощённый китайский отдельные английские слова сначала заменяются по встроенному офлайн-словарю: без сетевых запросов, чтения/записи кэша и расхода токенов. Несовпавший текст передаётся настроенной ИИ-модели; режим изучения по-прежнему использует ИИ.",
  siteRulesTitle: "Автоперевод по сайтам",
  siteRulesDesc:
    "Автоматически переводить страницы при открытии сайтов из списка «Всегда» и не запускать автоперевод на сайтах из списка «Никогда». Сопоставление идёт по домену и его поддоменам (например, docker.com соответствует docs.docker.com). Изменения сохраняются сразу и применяются при следующей загрузке страницы; «Никогда» важнее «Всегда». Ручные действия через контекстное меню и сочетания клавиш не затрагиваются.",
  siteRulesAutoSaveHint:
    "Изменения списков сохраняются сразу — нажимать «Сохранить настройки» не нужно.",
  siteRulePlaceholder: "например docs.example.com или example.com",
  siteRuleAddBtn: "Добавить",
  siteAllowLabel: "Всегда переводить автоматически",
  siteAllowEmpty: "Пока нет сайтов для автоперевода.",
  siteAllowListAria: "Сайты с постоянным автопереводом",
  siteBlockLabel: "Никогда не переводить автоматически",
  siteBlockEmpty: "Пока нет сайтов, исключённых из автоперевода.",
  siteBlockListAria: "Сайты без автоперевода",
  siteRuleRemove: "Удалить",
  siteRuleRemoveAria: (domain) => `Удалить ${domain}`,
  siteRuleInvalid: "Введите корректный домен сайта (например, example.com).",
  siteRuleExists: "Этот сайт уже есть в одном из списков.",
  siteRuleAdded: (domain, listLabel) =>
    `${domain} добавлен в список « ${listLabel} »`,
  siteRuleRemoved: (domain) => `${domain} удалён`,
  ttsCardTitle: "Озвучивание (TTS)",
  ttsCardDesc:
    "Отдельный пункт контекстного меню «Озвучить выделенный текст», совместимый с любым сервером OpenAI /v1/audio/speech.",
  ttsEnableLabel: "Включить озвучку в контекстном меню",
  ttsEnableDesc:
    "Добавляет «Озвучить выделенный текст» в контекстное меню выделения с использованием облачного или локального сервера OpenAI /v1/audio/speech (без системных голосов ОС).",
  ttsFillFromAiBtn: "Подставить адрес и ключ модели",
  ttsBaseUrlLabel: "Base URL TTS",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 или http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "API Key TTS (необязательно для localhost)",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "Модель речи",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "Голос",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "Аудио декодируется через Web Audio в памяти и кэшируется локально (150 клипов) без голосовых пакетов ОС.",
  ttsSpeedLabel: "Скорость озвучивания",
  ttsSpeedAriaLabel: "Скорость озвучивания",
  ttsSpeedHelp:
    "Применяется к каждому запросу озвучивания. Если сервис TTS не поддерживает параметр скорости, будет показана ошибка без автоматического возврата к 1.0×.",
  ttsTestBtn: "Проверить голос",
  ttsTestLoading: "Синтез образца…",
  ttsTestSuccess: (latencyMs) => `Голос готов · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `Ошибка проверки (${code}): ${msg}`,
  ttsTestBlocked: (err) => `Невозможно проверить: ${err}`,
  ttsPlaybackFailed: (err) => `Ошибка воспроизведения: ${err}`,
  ttsApiKeyShowLabel: "Показать API Key TTS",
  ttsApiKeyHideLabel: "Скрыть API Key TTS",
  saveTtsBtn: "Сохранить озвучку",
  ttsSaveFailed: (err) => `Ошибка сохранения: ${err}`,
  ttsSaved: "Настройки озвучивания сохранены",
  shortcutsCardTitle: "Горячие клавиши",
  shortcutsCardDesc:
    "Переключайте перевод всей страницы или запускайте перевод и озвучивание выделенного текста с клавиатуры.",
  shortcutTogglePageLabel: "Вся страница: Перевести / Оригинал",
  shortcutTogglePageDesc:
    "Без выделения текста нажмите вне полей ввода, чтобы перевести всю страницу или вернуть оригинал за 0ms.",
  shortcutTranslateLabel: "Перевести выделенный текст",
  shortcutTranslateDesc:
    "Нажмите после выделения текста, чтобы открыть окно перевода или изучения.",
  shortcutSpeakLabel: "Озвучить выделенный текст",
  shortcutSpeakDesc:
    "Нажмите после выделения текста для озвучивания (сначала включите TTS в разделе «Озвучка»).",
  shortcutRecording: "Нажмите сочетание…",
  shortcutUnset: "Не задано",
  shortcutClearBtn: "Очистить",
  shortcutsHelp:
    "Нажмите на поле и введите сочетание с Ctrl / Alt / Option / Cmd (или F1–F12). Esc — отмена, Backspace — очистка. Не срабатывает при вводе в полях и редакторах.",
  shortcutsInvalidKey:
    "Используйте сочетание с Ctrl / Alt / Cmd или клавишу F1–F12.",
  shortcutsConflict:
    "Разные действия не могут использовать одинаковое сочетание клавиш.",
  shortcutsReserved:
    "Это сочетание зарезервировано браузером или ОС. Выберите другое (например, Alt / Option + буква).",
  resetShortcutsBtn: "По умолчанию",
  saveShortcutsBtn: "Сохранить клавиши",
  shortcutsSaved: "Горячие клавиши сохранены",
  shortcutsSaveFailed: (err) => `Ошибка сохранения: ${err}`,
  savePrefsBtn: "Сохранить настройки",
  prefsSaveFailed: (err) => `Ошибка сохранения: ${err}`,
  prefsSaved: "Настройки сохранены",

  usageCardTitle: "Расход за 7 дней",
  usageCardDesc:
    "Хранится только локально в браузере; скользящая статистика реальных запросов перевода за 7 дней.",
  usageTotalLabel: "Всего токенов",
  usageInputLabel: "Вход",
  usageOutputLabel: "Выход",
  usageRequestsLabel: "Запросы",
  usageCacheReadNote: (count) => `Включая чтение из кэша промптов: ${count}`,
  usageMissingNote: (count) =>
    `${count} запрос(ов) без данных о токенах (некоторые прокси или свои серверы их не возвращают).`,
  usageDailyTitle: "По дням",
  usageEmptyText: "За последние 7 дней расход не зафиксирован.",
  usageFootnote:
    "Учитываются только реальные запросы перевода (включая выделение; проверки подключения исключены; кэш = 0 токенов). Некоторые прокси могут не возвращать статистику токенов.",
  clearUsageBtn: "Сбросить",
  usageClearing: "Очистка…",
  usageCleared: "Статистика очищена",
  usageClearFailed: (err) => `Ошибка очистки: ${err}`,

  cacheSectionLabel: "Локальный кэш переводов",
  cacheSectionHelp:
    "Сохраняет переводы в IndexedDB (строго изолировано по провайдеру, модели, Base URL и целевому языку) для мгновенной загрузки при повторных визитах.",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `На диске ${persistentCount} / ${persistentCapacity} · В памяти ${memoryCount}`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `В памяти ${memoryCount} / ${memoryCapacity}`,
  clearCacheBtn: "Очистить кэш",
  cacheClearing: "Очистка…",
  cacheCleared: "Кэш очищен",
  cacheClearFailed: (err) => `Ошибка очистки: ${err}`,

  guideCardTitle: "Контекстное меню",
  guideCardDesc:
    "Используйте правый клик или клавишу для «Перевести / Оригинал», а для выделения — контекстное меню или горячие клавиши.",
  guideStep1Prefix: "Нажмите правой кнопкой мыши на любой странице и выберите ",
  guideMenuItem: "Перевести / Оригинал",
  guideStep1Suffix: ".",
  guideStep2:
    "Повторное нажатие скрывает перевод и за 0ms возвращает оригинал, сохраняя кэш.",
  guideStep3:
    "Целевой язык и параметры модели управляются здесь (нажмите на значок расширения).",
  guideMockItem: "Перевести / Оригинал",

  capsCardTitle: "Механизмы и приватность",
  cap1Title: "Умная фильтрация и разбиение",
  cap1Desc:
    "Пропускает блоки кода, SVG, скрытые узлы, короткие метки и символы. Абзацы длиннее 3 000 символов делятся по границам предложений без потерь.",
  cap2Title: "Защита от критических ошибок",
  cap2Desc:
    "При отсутствии модели, ошибке авторизации или недоступной модели появляется текстовый баннер и очередь ставится на паузу без скрытой подмены модели.",
  cap3Title: "Изолированный кэш и стриминг",
  cap3Desc:
    "Постоянный LRU-кэш IndexedDB на 5 000 записей и кэш в памяти на 2 000 записей (по провайдеру, модели, URL и языку) с потоковым рендерингом и лимитом параллелизма 4.",
  cap4Title: "Локальное хранение и защита от XSS",
  cap4Desc:
    "API-ключи хранятся только локально в браузере, запросы идут напрямую без посредников. Если уточняющий вопрос запускает веб-поиск, поисковый запрос отправляется только публичным поисковым сервисам без ключа. Переводы и ошибки выводятся только как обычный текст.",

  metaVersionLabel: "Версия",
  metaCatalogLabel: (date) => `Каталог ${date}`,
  metaRuntime: "WebExtension MV3 · Без локального демона",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "Очистить сочетание для всей страницы",
  shortcutClearTranslateAria: "Очистить сочетание для перевода выделения",
  shortcutClearSpeakAria: "Очистить сочетание для озвучивания выделения",
  storageSaveError: (detail) => `Ошибка сохранения: ${detail}`,
  usageLoadError: "Не удалось загрузить статистику использования.",
  cacheLoadError: "Не удалось загрузить состояние кэша.",
});
