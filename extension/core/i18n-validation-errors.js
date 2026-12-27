import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  UI_LOCALES,
} from "./i18n-locales.js";

export const VALIDATION_ERROR_TEMPLATES = Object.freeze({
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
    testFailed: () => "连接测试失败",
    modelListFailed: ({ provider, detail }) =>
      `拉取 ${provider} 模型列表失败${detail ? `: ${detail}` : ""}`,
    ttsNotConfigured: () => "请先在设置页启用并配置朗读语音（TTS）接口",
    ttsBaseUrlRequired: () => "请填写有效的语音接口 Base URL",
    ttsModelRequired: () => "请填写语音模型 ID（如 gpt-4o-mini-tts）",
    ttsVoiceRequired: () => "请填写语音音色名称（如 alloy）",
    ttsInvalidVoice: () => "音色名称不得包含换行或控制字符",
    ttsFailed: ({ detail }) => `语音合成失败${detail ? `: ${detail}` : ""}`,
  }),

  [UI_LOCALES.ZH_TW]: Object.freeze({
    invalidAiConfigFormat: () => "AI 設定格式無效",
    modelNotConfigured: () => "請先在擴充功能設定頁配置 AI 服務商與模型",
    invalidProvider: () => "請選擇有效的服務商（Provider）",
    modelNotSelected: () => "請明確選擇或填寫具體模型 ID",
    invalidModel: () => "模型 ID 不得包含空白或控制字元",
    customBaseUrlRequired: () =>
      "自訂服務商必須填寫有效的 http:// 或 https:// Base URL",
    providerBaseUrlRequired: ({ provider }) =>
      `服務商 ${provider} 必須填寫有效的 http:// 或 https:// Base URL`,
    invalidBaseUrl: () => "Base URL 必須為合法的 http:// 或 https:// 位址",
    invalidApiKeyChars: () => "API Key 不得包含換行或控制字元",
    apiKeyRequired: ({ provider }) => `請為服務商 ${provider} 填寫 API Key`,
    invalidTargetLang: () => "目標語言格式無效",
    testFailed: () => "連線測試失敗",
    modelListFailed: ({ provider, detail }) =>
      `取得 ${provider} 模型清單失敗${detail ? `: ${detail}` : ""}`,
    ttsNotConfigured: () => "請先在設定頁啟用並配置朗讀語音（TTS）介面",
    ttsBaseUrlRequired: () => "請填寫有效的語音介面 Base URL",
    ttsModelRequired: () => "請填寫語音模型 ID（如 gpt-4o-mini-tts）",
    ttsVoiceRequired: () => "請填寫語音音色名稱（如 alloy）",
    ttsInvalidVoice: () => "音色名稱不得包含換行或控制字元",
    ttsFailed: ({ detail }) => `語音合成失敗${detail ? `: ${detail}` : ""}`,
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
    testFailed: () => "Connection test failed.",
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `Failed to fetch models for ${provider}: ${detail}`
        : `Failed to fetch models for ${provider}.`,
    ttsNotConfigured: () =>
      "Enable and configure the Text-to-Speech (TTS) endpoint in Settings first.",
    ttsBaseUrlRequired: () => "Please enter a valid TTS Base URL.",
    ttsModelRequired: () =>
      "Please enter a TTS model ID (e.g. gpt-4o-mini-tts).",
    ttsVoiceRequired: () => "Please enter a TTS voice name (e.g. alloy).",
    ttsInvalidVoice: () =>
      "Voice name cannot contain newlines or control characters.",
    ttsFailed: ({ detail }) =>
      detail
        ? `Speech synthesis failed: ${detail}`
        : "Speech synthesis failed.",
  }),

  [UI_LOCALES.JA]: Object.freeze({
    invalidAiConfigFormat: () => "AI 設定の形式が無効です",
    modelNotConfigured: () =>
      "先に拡張機能の設定ページで AI プロバイダーとモデルを設定してください",
    invalidProvider: () => "有効なプロバイダーを選択してください",
    modelNotSelected: () => "具体的なモデル ID を選択または入力してください",
    invalidModel: () => "モデル ID に空白や制御文字は使用できません",
    customBaseUrlRequired: () =>
      "カスタムプロバイダーには有効な http:// または https:// の Base URL が必要です",
    providerBaseUrlRequired: ({ provider }) =>
      `プロバイダー ${provider} には有効な http:// または https:// の Base URL が必要です`,
    invalidBaseUrl: () =>
      "Base URL は有効な http:// または https:// の URL である必要があります",
    invalidApiKeyChars: () => "API Key に改行や制御文字は使用できません",
    apiKeyRequired: ({ provider }) =>
      `プロバイダー ${provider} の API Key を入力してください`,
    invalidTargetLang: () => "翻訳先言語の形式が無効です",
    testFailed: () => "接続テストに失敗しました",
    modelListFailed: ({ provider, detail }) =>
      `${provider} のモデル一覧の取得に失敗しました${detail ? `: ${detail}` : ""}`,
    ttsNotConfigured: () =>
      "先に設定ページで読み上げ音声（TTS）エンドポイントを有効にして設定してください",
    ttsBaseUrlRequired: () => "有効な TTS Base URL を入力してください",
    ttsModelRequired: () =>
      "音声モデル ID（例: gpt-4o-mini-tts）を入力してください",
    ttsVoiceRequired: () => "音声ボイス名（例: alloy）を入力してください",
    ttsInvalidVoice: () => "ボイス名に改行や制御文字は使用できません",
    ttsFailed: ({ detail }) =>
      `音声合成に失敗しました${detail ? `: ${detail}` : ""}`,
  }),

  [UI_LOCALES.KO]: Object.freeze({
    invalidAiConfigFormat: () => "AI 설정 형식이 올바르지 않습니다.",
    modelNotConfigured: () =>
      "먼저 확장 프로그램 설정 페이지에서 AI 공급자와 모델을 구성해 주세요.",
    invalidProvider: () => "유효한 공급자를 선택해 주세요.",
    modelNotSelected: () => "구체적인 모델 ID를 선택하거나 입력해 주세요.",
    invalidModel: () => "모델 ID에는 공백이나 제어 문자를 포함할 수 없습니다.",
    customBaseUrlRequired: () =>
      "사용자 지정 공급자에는 유효한 http:// 또는 https:// Base URL이 필요합니다.",
    providerBaseUrlRequired: ({ provider }) =>
      `공급자 ${provider}에는 유효한 http:// 또는 https:// Base URL이 필요합니다.`,
    invalidBaseUrl: () =>
      "Base URL은 유효한 http:// 또는 https:// 주소여야 합니다.",
    invalidApiKeyChars: () =>
      "API Key에는 줄바꿈이나 제어 문자를 포함할 수 없습니다.",
    apiKeyRequired: ({ provider }) =>
      `공급자 ${provider}의 API Key를 입력해 주세요.`,
    invalidTargetLang: () => "대상 언어 형식이 올바르지 않습니다.",
    testFailed: () => "연결 테스트에 실패했습니다.",
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `${provider} 모델 목록 조회에 실패했습니다: ${detail}`
        : `${provider} 모델 목록 조회에 실패했습니다.`,
    ttsNotConfigured: () =>
      "먼저 설정 페이지에서 읽기 음성(TTS) 엔드포인트를 활성화하고 구성해 주세요.",
    ttsBaseUrlRequired: () => "유효한 TTS Base URL을 입력해 주세요.",
    ttsModelRequired: () => "TTS 모델 ID(예: gpt-4o-mini-tts)를 입력해 주세요.",
    ttsVoiceRequired: () => "TTS 음성 이름(예: alloy)을 입력해 주세요.",
    ttsInvalidVoice: () =>
      "음성 이름에는 줄바꿈이나 제어 문자를 포함할 수 없습니다.",
    ttsFailed: ({ detail }) =>
      detail
        ? `음성 합성에 실패했습니다: ${detail}`
        : "음성 합성에 실패했습니다.",
  }),

  [UI_LOCALES.FR]: Object.freeze({
    invalidAiConfigFormat: () => "Format de configuration IA invalide.",
    modelNotConfigured: () =>
      "Veuillez d’abord configurer un fournisseur et un modèle IA dans les paramètres de l’extension.",
    invalidProvider: () => "Veuillez sélectionner un fournisseur valide.",
    modelNotSelected: () =>
      "Veuillez sélectionner ou saisir un identifiant de modèle précis.",
    invalidModel: () =>
      "L’identifiant du modèle ne doit contenir ni espaces ni caractères de contrôle.",
    customBaseUrlRequired: () =>
      "Les fournisseurs personnalisés nécessitent une Base URL http:// ou https:// valide.",
    providerBaseUrlRequired: ({ provider }) =>
      `Le fournisseur ${provider} nécessite une Base URL http:// ou https:// valide.`,
    invalidBaseUrl: () =>
      "La Base URL doit être une adresse http:// ou https:// valide.",
    invalidApiKeyChars: () =>
      "La clé API ne doit contenir ni sauts de ligne ni caractères de contrôle.",
    apiKeyRequired: ({ provider }) =>
      `Veuillez saisir une clé API pour le fournisseur ${provider}.`,
    invalidTargetLang: () => "Format de langue cible invalide.",
    testFailed: () => "Échec du test de connexion.",
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `Impossible de récupérer les modèles pour ${provider} : ${detail}`
        : `Impossible de récupérer les modèles pour ${provider}.`,
    ttsNotConfigured: () =>
      "Activez et configurez d’abord le point de terminaison de synthèse vocale (TTS) dans les paramètres.",
    ttsBaseUrlRequired: () => "Veuillez saisir une Base URL TTS valide.",
    ttsModelRequired: () =>
      "Veuillez saisir un ID de modèle TTS (ex. gpt-4o-mini-tts).",
    ttsVoiceRequired: () => "Veuillez saisir un nom de voix TTS (ex. alloy).",
    ttsInvalidVoice: () =>
      "Le nom de la voix ne doit contenir ni sauts de ligne ni caractères de contrôle.",
    ttsFailed: ({ detail }) =>
      detail
        ? `Échec de la synthèse vocale : ${detail}`
        : "Échec de la synthèse vocale.",
  }),

  [UI_LOCALES.RU]: Object.freeze({
    invalidAiConfigFormat: () => "Неверный формат конфигурации ИИ.",
    modelNotConfigured: () =>
      "Сначала настройте провайдера и модель ИИ в параметрах расширения.",
    invalidProvider: () => "Выберите корректного провайдера.",
    modelNotSelected: () => "Выберите или введите конкретный ID модели.",
    invalidModel: () =>
      "ID модели не может содержать пробелы или управляющие символы.",
    customBaseUrlRequired: () =>
      "Для пользовательских провайдеров требуется корректный Base URL (http:// или https://).",
    providerBaseUrlRequired: ({ provider }) =>
      `Для провайдера ${provider} требуется корректный Base URL (http:// или https://).`,
    invalidBaseUrl: () =>
      "Base URL должен быть корректным адресом http:// или https://.",
    invalidApiKeyChars: () =>
      "API Key не может содержать переносы строк или управляющие символы.",
    apiKeyRequired: ({ provider }) =>
      `Введите API Key для провайдера ${provider}.`,
    invalidTargetLang: () => "Неверный формат целевого языка.",
    testFailed: () => "Проверка подключения не удалась.",
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `Не удалось загрузить список моделей ${provider}: ${detail}`
        : `Не удалось загрузить список моделей ${provider}.`,
    ttsNotConfigured: () =>
      "Сначала включите и настройте эндпоинт озвучивания (TTS) в настройках.",
    ttsBaseUrlRequired: () => "Введите корректный Base URL для TTS.",
    ttsModelRequired: () =>
      "Введите ID модели TTS (например, gpt-4o-mini-tts).",
    ttsVoiceRequired: () => "Введите имя голоса TTS (например, alloy).",
    ttsInvalidVoice: () =>
      "Имя голоса не может содержать переносы строк или управляющие символы.",
    ttsFailed: ({ detail }) =>
      detail ? `Ошибка синтеза речи: ${detail}` : "Ошибка синтеза речи.",
  }),

  [UI_LOCALES.HI]: Object.freeze({
    invalidAiConfigFormat: () => "AI कॉन्फ़िगरेशन का प्रारूप अमान्य है।",
    modelNotConfigured: () =>
      "कृपया पहले एक्सटेंशन सेटिंग्स में एक AI प्रदाता और मॉडल कॉन्फ़िगर करें।",
    invalidProvider: () => "कृपया एक मान्य प्रदाता चुनें।",
    modelNotSelected: () => "कृपया एक विशिष्ट मॉडल ID चुनें या दर्ज करें।",
    invalidModel: () => "मॉडल ID में रिक्त स्थान या नियंत्रण वर्ण नहीं हो सकते।",
    customBaseUrlRequired: () =>
      "कस्टम प्रदाताओं के लिए मान्य http:// या https:// Base URL आवश्यक है।",
    providerBaseUrlRequired: ({ provider }) =>
      `प्रदाता ${provider} के लिए मान्य http:// या https:// Base URL आवश्यक है।`,
    invalidBaseUrl: () =>
      "Base URL एक मान्य http:// या https:// पता होना चाहिए।",
    invalidApiKeyChars: () => "API Key में नई पंक्ति या नियंत्रण वर्ण नहीं हो सकते।",
    apiKeyRequired: ({ provider }) =>
      `कृपया प्रदाता ${provider} के लिए API Key दर्ज करें।`,
    invalidTargetLang: () => "लक्ष्य भाषा का प्रारूप अमान्य है।",
    testFailed: () => "कनेक्शन परीक्षण विफल रहा।",
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `${provider} के मॉडल प्राप्त करने में विफल: ${detail}`
        : `${provider} के मॉडल प्राप्त करने में विफल।`,
    ttsNotConfigured: () =>
      "कृपया पहले सेटिंग्स में टेक्स्ट-टू-स्पीच (TTS) एंडपॉइंट सक्षम और कॉन्फ़िगर करें।",
    ttsBaseUrlRequired: () => "कृपया एक मान्य TTS Base URL दर्ज करें।",
    ttsModelRequired: () => "कृपया TTS मॉडल ID दर्ज करें (जैसे gpt-4o-mini-tts)।",
    ttsVoiceRequired: () => "कृपया TTS आवाज़ का नाम दर्ज करें (जैसे alloy)।",
    ttsInvalidVoice: () => "आवाज़ के नाम में नई पंक्ति या नियंत्रण वर्ण नहीं हो सकते।",
    ttsFailed: ({ detail }) =>
      detail ? `स्पीच सिंथेसिस विफल रहा: ${detail}` : "स्पीच सिंथेसिस विफल रहा।",
  }),
});

export function formatValidationError(locale, key, params = {}) {
  const resolved = normalizeUiLocale(locale);
  const table =
    VALIDATION_ERROR_TEMPLATES[resolved] ??
    VALIDATION_ERROR_TEMPLATES[DEFAULT_UI_LOCALE];
  const fn = table[key] ?? VALIDATION_ERROR_TEMPLATES[DEFAULT_UI_LOCALE][key];
  return typeof fn === "function" ? fn(params) : String(key ?? "");
}

export {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  resolveUiLocale,
  UI_LOCALES,
} from "./i18n-locales.js";
