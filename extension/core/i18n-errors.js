import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  UI_LOCALES,
} from "./i18n-runtime.js";

export const ERROR_TEMPLATES = Object.freeze({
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
    timeout: () => "翻譯請求逾時，請稍後重試或切換更快的模型",
    aborted: () => "翻譯請求已取消",
    authError: ({ label, detail }) =>
      `模型 ${label} 驗證失敗，請檢查設定中的 API Key${detail ? `: ${detail}` : ""}`,
    modelUnavailable: ({ label, detail }) =>
      `模型 ${label} 不可用或不存在，請在設定頁切換模型${detail ? `: ${detail}` : ""}`,
    rateLimited: ({ label, detail }) =>
      `模型 ${label} 觸發限流或額度不足${detail ? `: ${detail}` : ""}`,
    upstreamCallFailed: ({ label }) => `模型 ${label} 呼叫失敗`,
    modelUnresolved: ({ label }) =>
      `無法解析服務商或模型 ${label}，請檢查設定`,
    emptyResponse: () => "上游模型回傳空回應",
    invalidJsonOutput: () => "模型輸出格式異常，無法解析為 JSON 陣列",
    translateFailed: () => "翻譯請求失敗",
    testFailed: () => "連線測試失敗",
    testEmptySample: () => "連線測試成功但模型回傳了空譯文",
    modelListTimeout: () => "取得模型清單逾時，請檢查網路或自訂位址後重試",
    modelListAuthError: ({ provider, detail }) =>
      `取得 ${provider} 模型清單驗證失敗，請檢查 API Key${detail ? `: ${detail}` : ""}`,
    modelListRateLimited: ({ provider, detail }) =>
      `取得 ${provider} 模型清單觸發限流${detail ? `: ${detail}` : ""}`,
    modelListUnsupported: ({ provider }) =>
      `${provider} 目前端點不支援線上取得 /models 清單，請使用內建目錄或手動輸入模型 ID`,
    modelListEmpty: ({ provider }) =>
      `${provider} 介面回傳了空模型清單，請檢查端點位址或手動輸入模型 ID`,
    modelListFailed: ({ provider, detail }) =>
      `取得 ${provider} 模型清單失敗${detail ? `: ${detail}` : ""}`,
    unknownMessageType: () => "未知的訊息類型",
    backgroundFailure: () => "背景處理失敗",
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
    timeout: () =>
      "翻訳リクエストがタイムアウトしました。再試行するか、より高速なモデルに切り替えてください",
    aborted: () => "翻訳リクエストがキャンセルされました",
    authError: ({ label, detail }) =>
      `モデル ${label} の認証に失敗しました。API Key を確認してください${detail ? `: ${detail}` : ""}`,
    modelUnavailable: ({ label, detail }) =>
      `モデル ${label} は利用できないか存在しません。設定ページでモデルを切り替えてください${detail ? `: ${detail}` : ""}`,
    rateLimited: ({ label, detail }) =>
      `モデル ${label} がレート制限またはクォータ上限に達しました${detail ? `: ${detail}` : ""}`,
    upstreamCallFailed: ({ label }) => `モデル ${label} の呼び出しに失敗しました`,
    modelUnresolved: ({ label }) =>
      `プロバイダーまたはモデル ${label} を解決できません。設定を確認してください`,
    emptyResponse: () => "モデルから空の応答が返されました",
    invalidJsonOutput: () =>
      "モデルの出力形式が無効で、JSON 配列として解析できませんでした",
    translateFailed: () => "翻訳リクエストに失敗しました",
    testFailed: () => "接続テストに失敗しました",
    testEmptySample: () => "接続には成功しましたが、モデルが空の訳文を返しました",
    modelListTimeout: () =>
      "モデル一覧の取得がタイムアウトしました。ネットワークまたは Base URL を確認して再試行してください",
    modelListAuthError: ({ provider, detail }) =>
      `${provider} のモデル一覧取得で認証に失敗しました。API Key を確認してください${detail ? `: ${detail}` : ""}`,
    modelListRateLimited: ({ provider, detail }) =>
      `${provider} のモデル一覧取得がレート制限されました${detail ? `: ${detail}` : ""}`,
    modelListUnsupported: ({ provider }) =>
      `${provider} のエンドポイントは互換性のある /models 一覧取得に対応していません。内蔵カタログを使用するか、モデル ID を手動入力してください`,
    modelListEmpty: ({ provider }) =>
      `${provider} から空のモデル一覧が返されました。Base URL を確認するか、モデル ID を手動入力してください`,
    modelListFailed: ({ provider, detail }) =>
      `${provider} のモデル一覧の取得に失敗しました${detail ? `: ${detail}` : ""}`,
    unknownMessageType: () => "不明なメッセージタイプです",
    backgroundFailure: () => "バックグラウンド処理に失敗しました",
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
    timeout: () =>
      "번역 요청 시간이 초과되었습니다. 다시 시도하거나 더 빠른 모델로 전환해 주세요.",
    aborted: () => "번역 요청이 취소되었습니다.",
    authError: ({ label, detail }) =>
      detail
        ? `모델 ${label} 인증에 실패했습니다. API Key를 확인해 주세요: ${detail}`
        : `모델 ${label} 인증에 실패했습니다. API Key를 확인해 주세요.`,
    modelUnavailable: ({ label, detail }) =>
      detail
        ? `모델 ${label}을(를) 사용할 수 없거나 존재하지 않습니다. 설정에서 모델을 변경해 주세요: ${detail}`
        : `모델 ${label}을(를) 사용할 수 없거나 존재하지 않습니다. 설정에서 모델을 변경해 주세요.`,
    rateLimited: ({ label, detail }) =>
      detail
        ? `모델 ${label}의 요청 한도 또는 할당량을 초과했습니다: ${detail}`
        : `모델 ${label}의 요청 한도 또는 할당량을 초과했습니다.`,
    upstreamCallFailed: ({ label }) => `모델 ${label} 호출에 실패했습니다.`,
    modelUnresolved: ({ label }) =>
      `공급자 또는 모델 ${label}을(를) 확인할 수 없습니다. 설정을 확인해 주세요.`,
    emptyResponse: () => "모델이 빈 응답을 반환했습니다.",
    invalidJsonOutput: () =>
      "모델 출력 형식이 올바르지 않아 JSON 배열로 파싱할 수 없습니다.",
    translateFailed: () => "번역 요청에 실패했습니다.",
    testFailed: () => "연결 테스트에 실패했습니다.",
    testEmptySample: () =>
      "연결에는 성공했지만 모델이 빈 번역 결과를 반환했습니다.",
    modelListTimeout: () =>
      "모델 목록 조회 시간이 초과되었습니다. 네트워크 또는 Base URL을 확인한 후 다시 시도해 주세요.",
    modelListAuthError: ({ provider, detail }) =>
      detail
        ? `${provider} 모델 목록 조회 중 인증에 실패했습니다. API Key를 확인해 주세요: ${detail}`
        : `${provider} 모델 목록 조회 중 인증에 실패했습니다. API Key를 확인해 주세요.`,
    modelListRateLimited: ({ provider, detail }) =>
      detail
        ? `${provider} 모델 목록 조회가 요청 제한에 걸렸습니다: ${detail}`
        : `${provider} 모델 목록 조회가 요청 제한에 걸렸습니다.`,
    modelListUnsupported: ({ provider }) =>
      `${provider} 엔드포인트는 호환되는 /models 목록 조회를 지원하지 않습니다. 내장 카탈로그를 사용하거나 모델 ID를 직접 입력해 주세요.`,
    modelListEmpty: ({ provider }) =>
      `${provider}에서 빈 모델 목록을 반환했습니다. Base URL을 확인하거나 모델 ID를 직접 입력해 주세요.`,
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `${provider} 모델 목록 조회에 실패했습니다: ${detail}`
        : `${provider} 모델 목록 조회에 실패했습니다.`,
    unknownMessageType: () => "알 수 없는 메시지 유형입니다.",
    backgroundFailure: () => "백그라운드 처리에 실패했습니다.",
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
    timeout: () =>
      "La requête de traduction a expiré. Veuillez réessayer ou choisir un modèle plus rapide.",
    aborted: () => "La requête de traduction a été annulée.",
    authError: ({ label, detail }) =>
      detail
        ? `Échec d’authentification pour le modèle ${label}. Vérifiez votre clé API : ${detail}`
        : `Échec d’authentification pour le modèle ${label}. Vérifiez votre clé API.`,
    modelUnavailable: ({ label, detail }) =>
      detail
        ? `Le modèle ${label} est indisponible ou introuvable. Changez de modèle dans les paramètres : ${detail}`
        : `Le modèle ${label} est indisponible ou introuvable. Changez de modèle dans les paramètres.`,
    rateLimited: ({ label, detail }) =>
      detail
        ? `Le modèle ${label} a atteint une limite de débit ou de quota : ${detail}`
        : `Le modèle ${label} a atteint une limite de débit ou de quota.`,
    upstreamCallFailed: ({ label }) =>
      `L’appel au modèle ${label} a échoué.`,
    modelUnresolved: ({ label }) =>
      `Impossible de résoudre le fournisseur ou le modèle ${label}. Vérifiez votre configuration.`,
    emptyResponse: () => "Le modèle distant a renvoyé une réponse vide.",
    invalidJsonOutput: () =>
      "Le format de sortie du modèle est invalide et ne peut pas être analysé en tableau JSON.",
    translateFailed: () => "Échec de la requête de traduction.",
    testFailed: () => "Échec du test de connexion.",
    testEmptySample: () =>
      "La connexion a réussi, mais le modèle a renvoyé une traduction vide.",
    modelListTimeout: () =>
      "Le chargement de la liste des modèles a expiré. Vérifiez le réseau ou la Base URL et réessayez.",
    modelListAuthError: ({ provider, detail }) =>
      detail
        ? `Échec d’authentification lors de la récupération des modèles pour ${provider}. Vérifiez votre clé API : ${detail}`
        : `Échec d’authentification lors de la récupération des modèles pour ${provider}. Vérifiez votre clé API.`,
    modelListRateLimited: ({ provider, detail }) =>
      detail
        ? `Limite de débit atteinte lors de la récupération des modèles pour ${provider} : ${detail}`
        : `Limite de débit atteinte lors de la récupération des modèles pour ${provider}.`,
    modelListUnsupported: ({ provider }) =>
      `Le point de terminaison ${provider} ne propose pas de liste /models compatible. Utilisez le catalogue intégré ou saisissez un ID de modèle manuellement.`,
    modelListEmpty: ({ provider }) =>
      `${provider} a renvoyé une liste de modèles vide. Vérifiez la Base URL ou saisissez un ID de modèle manuellement.`,
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `Impossible de récupérer les modèles pour ${provider} : ${detail}`
        : `Impossible de récupérer les modèles pour ${provider}.`,
    unknownMessageType: () => "Type de message inconnu.",
    backgroundFailure: () => "Échec du traitement en arrière-plan.",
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
    timeout: () =>
      "Превышено время ожидания перевода. Повторите попытку или выберите более быструю модель.",
    aborted: () => "Запрос перевода отменён.",
    authError: ({ label, detail }) =>
      detail
        ? `Ошибка аутентификации для модели ${label}. Проверьте API Key: ${detail}`
        : `Ошибка аутентификации для модели ${label}. Проверьте API Key.`,
    modelUnavailable: ({ label, detail }) =>
      detail
        ? `Модель ${label} недоступна или не существует. Выберите другую модель в настройках: ${detail}`
        : `Модель ${label} недоступна или не существует. Выберите другую модель в настройках.`,
    rateLimited: ({ label, detail }) =>
      detail
        ? `Модель ${label} достигла лимита запросов или квоты: ${detail}`
        : `Модель ${label} достигла лимита запросов или квоты.`,
    upstreamCallFailed: ({ label }) => `Запрос к модели ${label} завершился ошибкой.`,
    modelUnresolved: ({ label }) =>
      `Не удалось определить провайдера или модель ${label}. Проверьте настройки.`,
    emptyResponse: () => "Модель вернула пустой ответ.",
    invalidJsonOutput: () =>
      "Неверный формат ответа модели: не удалось разобрать массив JSON.",
    translateFailed: () => "Ошибка запроса перевода.",
    testFailed: () => "Проверка подключения не удалась.",
    testEmptySample: () =>
      "Подключение успешно, но модель вернула пустой перевод.",
    modelListTimeout: () =>
      "Превышено время ожидания загрузки списка моделей. Проверьте сеть или Base URL и повторите попытку.",
    modelListAuthError: ({ provider, detail }) =>
      detail
        ? `Ошибка аутентификации при загрузке моделей ${provider}. Проверьте API Key: ${detail}`
        : `Ошибка аутентификации при загрузке моделей ${provider}. Проверьте API Key.`,
    modelListRateLimited: ({ provider, detail }) =>
      detail
        ? `Превышен лимит запросов при загрузке моделей ${provider}: ${detail}`
        : `Превышен лимит запросов при загрузке моделей ${provider}.`,
    modelListUnsupported: ({ provider }) =>
      `Конечная точка ${provider} не поддерживает совместимый список /models. Используйте встроенный каталог или введите ID модели вручную.`,
    modelListEmpty: ({ provider }) =>
      `${provider} вернул пустой список моделей. Проверьте Base URL или введите ID модели вручную.`,
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `Не удалось загрузить список моделей ${provider}: ${detail}`
        : `Не удалось загрузить список моделей ${provider}.`,
    unknownMessageType: () => "Неизвестный тип сообщения.",
    backgroundFailure: () => "Ошибка фоновой обработки.",
  }),

  [UI_LOCALES.HI]: Object.freeze({
    invalidAiConfigFormat: () => "AI कॉन्फ़िगरेशन का प्रारूप अमान्य है।",
    modelNotConfigured: () =>
      "कृपया पहले एक्सटेंशन सेटिंग्स में एक AI प्रदाता और मॉडल कॉन्फ़िगर करें।",
    invalidProvider: () => "कृपया एक मान्य प्रदाता चुनें।",
    modelNotSelected: () => "कृपया एक विशिष्ट मॉडल ID चुनें या दर्ज करें।",
    invalidModel: () =>
      "मॉडल ID में रिक्त स्थान या नियंत्रण वर्ण नहीं हो सकते।",
    customBaseUrlRequired: () =>
      "कस्टम प्रदाताओं के लिए मान्य http:// या https:// Base URL आवश्यक है।",
    providerBaseUrlRequired: ({ provider }) =>
      `प्रदाता ${provider} के लिए मान्य http:// या https:// Base URL आवश्यक है।`,
    invalidBaseUrl: () =>
      "Base URL एक मान्य http:// या https:// पता होना चाहिए।",
    invalidApiKeyChars: () =>
      "API Key में नई पंक्ति या नियंत्रण वर्ण नहीं हो सकते।",
    apiKeyRequired: ({ provider }) =>
      `कृपया प्रदाता ${provider} के लिए API Key दर्ज करें।`,
    invalidTargetLang: () => "लक्ष्य भाषा का प्रारूप अमान्य है।",
    timeout: () =>
      "अनुवाद अनुरोध का समय समाप्त हो गया। कृपया पुनः प्रयास करें या तेज़ मॉडल चुनें।",
    aborted: () => "अनुवाद अनुरोध रद्द कर दिया गया।",
    authError: ({ label, detail }) =>
      detail
        ? `मॉडल ${label} के लिए प्रमाणीकरण विफल रहा। कृपया अपनी API Key जाँचें: ${detail}`
        : `मॉडल ${label} के लिए प्रमाणीकरण विफल रहा। कृपया अपनी API Key जाँचें।`,
    modelUnavailable: ({ label, detail }) =>
      detail
        ? `मॉडल ${label} अनुपलब्ध है या मौजूद नहीं है। कृपया सेटिंग्स में मॉडल बदलें: ${detail}`
        : `मॉडल ${label} अनुपलब्ध है या मौजूद नहीं है। कृपया सेटिंग्स में मॉडल बदलें।`,
    rateLimited: ({ label, detail }) =>
      detail
        ? `मॉडल ${label} की दर सीमा या कोटा समाप्त हो गया है: ${detail}`
        : `मॉडल ${label} की दर सीमा या कोटा समाप्त हो गया है।`,
    upstreamCallFailed: ({ label }) => `मॉडल ${label} का अनुरोध विफल रहा।`,
    modelUnresolved: ({ label }) =>
      `प्रदाता या मॉडल ${label} का समाधान नहीं हो सका। कृपया अपनी सेटिंग्स जाँचें।`,
    emptyResponse: () => "अपस्ट्रीम मॉडल ने खाली प्रतिक्रिया दी।",
    invalidJsonOutput: () =>
      "मॉडल आउटपुट प्रारूप अमान्य है और इसे JSON सरणी के रूप में पार्स नहीं किया जा सका।",
    translateFailed: () => "अनुवाद अनुरोध विफल रहा।",
    testFailed: () => "कनेक्शन परीक्षण विफल रहा।",
    testEmptySample: () =>
      "कनेक्शन सफल रहा, लेकिन मॉडल ने खाली अनुवाद लौटाया।",
    modelListTimeout: () =>
      "मॉडल सूची प्राप्त करने का समय समाप्त हो गया। अपना नेटवर्क या Base URL जाँचकर पुनः प्रयास करें।",
    modelListAuthError: ({ provider, detail }) =>
      detail
        ? `${provider} के मॉडल प्राप्त करते समय प्रमाणीकरण विफल रहा। कृपया अपनी API Key जाँचें: ${detail}`
        : `${provider} के मॉडल प्राप्त करते समय प्रमाणीकरण विफल रहा। कृपया अपनी API Key जाँचें।`,
    modelListRateLimited: ({ provider, detail }) =>
      detail
        ? `${provider} के मॉडल प्राप्त करते समय दर सीमा लग गई: ${detail}`
        : `${provider} के मॉडल प्राप्त करते समय दर सीमा लग गई।`,
    modelListUnsupported: ({ provider }) =>
      `${provider} एंडपॉइंट संगत /models सूची का समर्थन नहीं करता। अंतर्निहित कैटलॉग का उपयोग करें या मॉडल ID मैन्युअल रूप से दर्ज करें।`,
    modelListEmpty: ({ provider }) =>
      `${provider} ने खाली मॉडल सूची लौटाई। Base URL की पुष्टि करें या मॉडल ID मैन्युअल रूप से दर्ज करें।`,
    modelListFailed: ({ provider, detail }) =>
      detail
        ? `${provider} के मॉडल प्राप्त करने में विफल: ${detail}`
        : `${provider} के मॉडल प्राप्त करने में विफल।`,
    unknownMessageType: () => "अज्ञात संदेश प्रकार।",
    backgroundFailure: () => "बैकग्राउंड अनुरोध विफल रहा।",
  }),
});

export function formatErrorMessage(locale, key, params = {}) {
  const resolved = normalizeUiLocale(locale);
  const table = ERROR_TEMPLATES[resolved] ?? ERROR_TEMPLATES[DEFAULT_UI_LOCALE];
  const fn = table[key] ?? ERROR_TEMPLATES[DEFAULT_UI_LOCALE][key];
  return typeof fn === "function" ? fn(params) : String(key ?? "");
}

export { DEFAULT_UI_LOCALE, normalizeUiLocale, resolveUiLocale, UI_LOCALES } from "./i18n-runtime.js";
