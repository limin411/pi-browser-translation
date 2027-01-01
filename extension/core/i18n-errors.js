import {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  SUPPORTED_UI_LOCALES,
  UI_LOCALES,
} from "./i18n-locales.js";
import { VALIDATION_ERROR_TEMPLATES } from "./i18n-validation-errors.js";

const RUNTIME_ERROR_TEMPLATES = Object.freeze({
  [UI_LOCALES.ZH_CN]: Object.freeze({
    timeout: () => "翻译请求超时，请稍后重试或切换更快的模型",
    aborted: () => "翻译请求已取消",
    authError: ({ label, detail }) =>
      `模型 ${label} 鉴权失败，请检查配置中的 API Key${detail ? `: ${detail}` : ""}`,
    modelUnavailable: ({ label, detail }) =>
      `模型 ${label} 不可用或不存在，请在设置页切换模型${detail ? `: ${detail}` : ""}`,
    rateLimited: ({ label, detail }) =>
      `模型 ${label} 触发限流或额度不足${detail ? `: ${detail}` : ""}`,
    upstreamCallFailed: ({ label }) => `模型 ${label} 调用失败`,
    modelUnresolved: ({ label }) => `无法解析服务商或模型 ${label}，请检查配置`,
    emptyResponse: () => "上游模型返回空响应",
    followUpQuestionRequired: () => "请输入要追问的问题",
    webSearchFailed: () => "联网搜索暂不可用，请稍后重试",
    invalidJsonOutput: () => "模型输出格式异常，无法解析为 JSON 数组",
    translateFailed: () => "翻译请求失败",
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
    unknownMessageType: () => "未知的消息类型",
    backgroundFailure: () => "后台处理失败",
    ttsTimeout: () => "语音合成请求超时，请检查网络或地址后重试",
    ttsAuthError: ({ detail }) =>
      `语音接口鉴权失败，请检查 TTS API Key${detail ? `: ${detail}` : ""}`,
    ttsRateLimited: ({ detail }) =>
      `语音接口触发限流或额度不足${detail ? `: ${detail}` : ""}`,
    ttsInvalidAudio: () => "语音接口未返回有效的音频数据",
    ttsEmptyText: () => "未检测到可朗读的选中文本",
    ttsTextTooLong: ({ max }) => `选中文本超过朗读上限（最多 ${max} 字符）`,
    forbiddenRequest: () => "当前上下文无权执行该操作",
    hostPermissionMissing: () =>
      "缺少网站访问权限，请在扩展设置页点击「授权网站访问权限」后重试",
    invalidStudyJsonOutput: () => "学习模式输出格式异常，无法解析为 JSON 对象",
    ttsTestPhrase: () => "你好，语音朗读已准备就绪。",
    batchTooLarge: ({ max }) => `单次翻译片段数量超过上限（最多 ${max} 条）`,
  }),

  [UI_LOCALES.ZH_TW]: Object.freeze({
    timeout: () => "翻譯請求逾時，請稍後重試或切換更快的模型",
    aborted: () => "翻譯請求已取消",
    authError: ({ label, detail }) =>
      `模型 ${label} 驗證失敗，請檢查設定中的 API Key${detail ? `: ${detail}` : ""}`,
    modelUnavailable: ({ label, detail }) =>
      `模型 ${label} 不可用或不存在，請在設定頁切換模型${detail ? `: ${detail}` : ""}`,
    rateLimited: ({ label, detail }) =>
      `模型 ${label} 觸發限流或額度不足${detail ? `: ${detail}` : ""}`,
    upstreamCallFailed: ({ label }) => `模型 ${label} 呼叫失敗`,
    modelUnresolved: ({ label }) => `無法解析服務商或模型 ${label}，請檢查設定`,
    emptyResponse: () => "上游模型回傳空回應",
    followUpQuestionRequired: () => "請輸入要追問的問題",
    webSearchFailed: () => "聯網搜尋暫時無法使用，請稍後重試",
    invalidJsonOutput: () => "模型輸出格式異常，無法解析為 JSON 陣列",
    translateFailed: () => "翻譯請求失敗",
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
    unknownMessageType: () => "未知的訊息類型",
    backgroundFailure: () => "背景處理失敗",
    ttsTimeout: () => "語音合成請求逾時，請檢查網路或位址後重試",
    ttsAuthError: ({ detail }) =>
      `語音介面驗證失敗，請檢查 TTS API Key${detail ? `: ${detail}` : ""}`,
    ttsRateLimited: ({ detail }) =>
      `語音介面觸發限流或額度不足${detail ? `: ${detail}` : ""}`,
    ttsInvalidAudio: () => "語音介面未回傳有效的音訊資料",
    ttsEmptyText: () => "未偵測到可朗讀的選取文字",
    ttsTextTooLong: ({ max }) => `選取文字超過朗讀上限（最多 ${max} 字元）`,
    forbiddenRequest: () => "目前內容環境無權執行此操作",
    hostPermissionMissing: () =>
      "缺少網站存取權限，請在擴充功能設定頁點擊「授權網站存取權限」後重試",
    invalidStudyJsonOutput: () => "學習模式輸出格式異常，無法解析為 JSON 物件",
    ttsTestPhrase: () => "你好，語音朗讀已準備就緒。",
    batchTooLarge: ({ max }) => `單次翻譯片段數量超過上限（最多 ${max} 則）`,
  }),

  [UI_LOCALES.EN]: Object.freeze({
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
    followUpQuestionRequired: () => "Please enter a follow-up question.",
    webSearchFailed: () =>
      "Web search is unavailable right now. Please try again later.",
    invalidJsonOutput: () =>
      "Model output format is invalid and could not be parsed as a JSON array.",
    translateFailed: () => "Translation request failed.",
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
    unknownMessageType: () => "Unknown message type.",
    backgroundFailure: () => "Background request failed.",
    ttsTimeout: () =>
      "Speech synthesis timed out. Check your network or TTS Base URL and try again.",
    ttsAuthError: ({ detail }) =>
      detail
        ? `TTS authentication failed. Please check your TTS API Key: ${detail}`
        : "TTS authentication failed. Please check your TTS API Key.",
    ttsRateLimited: ({ detail }) =>
      detail
        ? `TTS endpoint hit a rate limit or exceeded quota: ${detail}`
        : "TTS endpoint hit a rate limit or exceeded quota.",
    ttsInvalidAudio: () => "TTS endpoint did not return valid audio data.",
    ttsEmptyText: () => "No selected text to read aloud.",
    ttsTextTooLong: ({ max }) =>
      `Selected text exceeds the read-aloud limit (max ${max} characters).`,
    forbiddenRequest: () =>
      "This context is not allowed to perform that action.",
    hostPermissionMissing: () =>
      "Website access permission is missing. Open the extension settings and grant website access, then try again.",
    invalidStudyJsonOutput: () =>
      "Study mode output format is invalid and could not be parsed as a JSON object.",
    ttsTestPhrase: () => "Hello! Voice playback is ready.",
    batchTooLarge: ({ max }) =>
      `Batch size exceeds the maximum limit (${max} segments).`,
  }),

  [UI_LOCALES.JA]: Object.freeze({
    timeout: () =>
      "翻訳リクエストがタイムアウトしました。再試行するか、より高速なモデルに切り替えてください",
    aborted: () => "翻訳リクエストがキャンセルされました",
    authError: ({ label, detail }) =>
      `モデル ${label} の認証に失敗しました。API Key を確認してください${detail ? `: ${detail}` : ""}`,
    modelUnavailable: ({ label, detail }) =>
      `モデル ${label} は利用できないか存在しません。設定ページでモデルを切り替えてください${detail ? `: ${detail}` : ""}`,
    rateLimited: ({ label, detail }) =>
      `モデル ${label} がレート制限またはクォータ上限に達しました${detail ? `: ${detail}` : ""}`,
    upstreamCallFailed: ({ label }) =>
      `モデル ${label} の呼び出しに失敗しました`,
    modelUnresolved: ({ label }) =>
      `プロバイダーまたはモデル ${label} を解決できません。設定を確認してください`,
    emptyResponse: () => "モデルから空の応答が返されました",
    followUpQuestionRequired: () => "追加で質問する内容を入力してください。",
    webSearchFailed: () =>
      "ウェブ検索は現在利用できません。しばらくしてから再試行してください",
    invalidJsonOutput: () =>
      "モデルの出力形式が無効で、JSON 配列として解析できませんでした",
    translateFailed: () => "翻訳リクエストに失敗しました",
    testEmptySample: () =>
      "接続には成功しましたが、モデルが空の訳文を返しました",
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
    unknownMessageType: () => "不明なメッセージタイプです",
    backgroundFailure: () => "バックグラウンド処理に失敗しました",
    ttsTimeout: () =>
      "音声合成リクエストがタイムアウトしました。ネットワークまたは Base URL を確認してください",
    ttsAuthError: ({ detail }) =>
      `TTS 認証に失敗しました。TTS API Key を確認してください${detail ? `: ${detail}` : ""}`,
    ttsRateLimited: ({ detail }) =>
      `TTS エンドポイントがレート制限またはクォータ上限に達しました${detail ? `: ${detail}` : ""}`,
    ttsInvalidAudio: () =>
      "TTS エンドポイントから有効な音声データが返されませんでした",
    ttsEmptyText: () => "読み上げる選択テキストがありません",
    ttsTextTooLong: ({ max }) =>
      `選択テキストが読み上げ上限（最大 ${max} 文字）を超えています`,
    forbiddenRequest: () => "このコンテキストではこの操作を実行できません",
    hostPermissionMissing: () =>
      "ウェブサイトへのアクセス権限がありません。拡張機能の設定ページで「ウェブサイトへのアクセスを許可」をクリックしてから再試行してください",
    invalidStudyJsonOutput: () =>
      "学習モードの出力形式が無効で、JSON オブジェクトとして解析できませんでした",
    ttsTestPhrase: () => "こんにちは、音声読み上げの準備ができました。",
    batchTooLarge: ({ max }) =>
      `一度に翻訳できるセグメント数が上限（最大 ${max} 件）を超えています`,
  }),

  [UI_LOCALES.KO]: Object.freeze({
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
    followUpQuestionRequired: () => "추가로 질문할 내용을 입력해 주세요.",
    webSearchFailed: () =>
      "지금은 웹 검색을 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.",
    invalidJsonOutput: () =>
      "모델 출력 형식이 올바르지 않아 JSON 배열로 파싱할 수 없습니다.",
    translateFailed: () => "번역 요청에 실패했습니다.",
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
    unknownMessageType: () => "알 수 없는 메시지 유형입니다.",
    backgroundFailure: () => "백그라운드 처리에 실패했습니다.",
    ttsTimeout: () =>
      "음성 합성 시간이 초과되었습니다. 네트워크 또는 Base URL을 확인해 주세요.",
    ttsAuthError: ({ detail }) =>
      detail
        ? `TTS 인증에 실패했습니다. TTS API Key를 확인해 주세요: ${detail}`
        : "TTS 인증에 실패했습니다. TTS API Key를 확인해 주세요.",
    ttsRateLimited: ({ detail }) =>
      detail
        ? `TTS 요청 한도 또는 할당량을 초과했습니다: ${detail}`
        : "TTS 요청 한도 또는 할당량을 초과했습니다.",
    ttsInvalidAudio: () =>
      "TTS 엔드포인트가 유효한 오디오 데이터를 반환하지 않았습니다.",
    ttsEmptyText: () => "읽을 선택 텍스트가 없습니다.",
    ttsTextTooLong: ({ max }) =>
      `선택한 텍스트가 읽기 제한(최대 ${max}자)을 초과했습니다.`,
    forbiddenRequest: () => "이 컨텍스트에서는 해당 작업을 수행할 수 없습니다.",
    hostPermissionMissing: () =>
      "웹사이트 접근 권한이 없습니다. 확장 프로그램 설정 페이지에서 웹사이트 접근 권한을 허용한 후 다시 시도해 주세요.",
    invalidStudyJsonOutput: () =>
      "학습 모드 출력 형식이 올바르지 않아 JSON 객체로 파싱할 수 없습니다.",
    ttsTestPhrase: () => "안녕하세요, 음성 읽기가 준비되었습니다.",
    batchTooLarge: ({ max }) =>
      `한 번에 번역할 수 있는 항목 수(최대 ${max}개)를 초과했습니다.`,
  }),

  [UI_LOCALES.FR]: Object.freeze({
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
    upstreamCallFailed: ({ label }) => `L’appel au modèle ${label} a échoué.`,
    modelUnresolved: ({ label }) =>
      `Impossible de résoudre le fournisseur ou le modèle ${label}. Vérifiez votre configuration.`,
    emptyResponse: () => "Le modèle distant a renvoyé une réponse vide.",
    followUpQuestionRequired: () =>
      "Veuillez saisir une question complémentaire.",
    webSearchFailed: () =>
      "La recherche web est indisponible pour le moment. Veuillez réessayer plus tard.",
    invalidJsonOutput: () =>
      "Le format de sortie du modèle est invalide et ne peut pas être analysé en tableau JSON.",
    translateFailed: () => "Échec de la requête de traduction.",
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
    unknownMessageType: () => "Type de message inconnu.",
    backgroundFailure: () => "Échec du traitement en arrière-plan.",
    ttsTimeout: () =>
      "La synthèse vocale a expiré. Vérifiez le réseau ou la Base URL TTS et réessayez.",
    ttsAuthError: ({ detail }) =>
      detail
        ? `Échec d’authentification TTS. Vérifiez votre clé API TTS : ${detail}`
        : "Échec d’authentification TTS. Vérifiez votre clé API TTS.",
    ttsRateLimited: ({ detail }) =>
      detail
        ? `Limite de débit ou de quota atteinte pour le TTS : ${detail}`
        : "Limite de débit ou de quota atteinte pour le TTS.",
    ttsInvalidAudio: () =>
      "Le point de terminaison TTS n’a pas renvoyé de données audio valides.",
    ttsEmptyText: () => "Aucun texte sélectionné à lire.",
    ttsTextTooLong: ({ max }) =>
      `Le texte sélectionné dépasse la limite de lecture (${max} caractères max.).`,
    forbiddenRequest: () =>
      "Ce contexte n’est pas autorisé à effectuer cette action.",
    hostPermissionMissing: () =>
      "L’autorisation d’accès aux sites est manquante. Ouvrez les paramètres de l’extension, autorisez l’accès aux sites, puis réessayez.",
    invalidStudyJsonOutput: () =>
      "Le format de sortie du mode étude est invalide et ne peut pas être analysé en objet JSON.",
    ttsTestPhrase: () => "Bonjour, la lecture vocale est prête.",
    batchTooLarge: ({ max }) =>
      `La taille du lot dépasse la limite maximale (${max} segments).`,
  }),

  [UI_LOCALES.RU]: Object.freeze({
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
    upstreamCallFailed: ({ label }) =>
      `Запрос к модели ${label} завершился ошибкой.`,
    modelUnresolved: ({ label }) =>
      `Не удалось определить провайдера или модель ${label}. Проверьте настройки.`,
    emptyResponse: () => "Модель вернула пустой ответ.",
    followUpQuestionRequired: () => "Введите уточняющий вопрос.",
    webSearchFailed: () =>
      "Веб-поиск сейчас недоступен. Повторите попытку позже.",
    invalidJsonOutput: () =>
      "Неверный формат ответа модели: не удалось разобрать массив JSON.",
    translateFailed: () => "Ошибка запроса перевода.",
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
    unknownMessageType: () => "Неизвестный тип сообщения.",
    backgroundFailure: () => "Ошибка фоновой обработки.",
    ttsTimeout: () =>
      "Превышено время ожидания синтеза речи. Проверьте сеть или Base URL TTS.",
    ttsAuthError: ({ detail }) =>
      detail
        ? `Ошибка аутентификации TTS. Проверьте API Key для TTS: ${detail}`
        : "Ошибка аутентификации TTS. Проверьте API Key для TTS.",
    ttsRateLimited: ({ detail }) =>
      detail
        ? `Превышен лимит запросов или квоты TTS: ${detail}`
        : "Превышен лимит запросов или квоты TTS.",
    ttsInvalidAudio: () => "Эндпоинт TTS не вернул корректные аудиоданные.",
    ttsEmptyText: () => "Нет выделенного текста для озвучивания.",
    ttsTextTooLong: ({ max }) =>
      `Выделенный текст превышает лимит озвучивания (макс. ${max} символов).`,
    forbiddenRequest: () =>
      "В этом контексте выполнение данного действия запрещено.",
    hostPermissionMissing: () =>
      "Отсутствует разрешение на доступ к веб-сайтам. Откройте настройки расширения, разрешите доступ к сайтам и повторите попытку.",
    invalidStudyJsonOutput: () =>
      "Неверный формат ответа режима обучения: не удалось разобрать объект JSON.",
    ttsTestPhrase: () => "Здравствуйте, воспроизведение речи готово.",
    batchTooLarge: ({ max }) =>
      `Размер пакета превышает максимальный лимит (${max} сегментов).`,
  }),

  [UI_LOCALES.HI]: Object.freeze({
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
    followUpQuestionRequired: () => "कृपया आगे पूछने के लिए सवाल लिखें।",
    webSearchFailed: () => "वेब खोज अभी उपलब्ध नहीं है। कृपया बाद में पुनः प्रयास करें।",
    invalidJsonOutput: () =>
      "मॉडल आउटपुट प्रारूप अमान्य है और इसे JSON सरणी के रूप में पार्स नहीं किया जा सका।",
    translateFailed: () => "अनुवाद अनुरोध विफल रहा।",
    testEmptySample: () => "कनेक्शन सफल रहा, लेकिन मॉडल ने खाली अनुवाद लौटाया।",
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
    unknownMessageType: () => "अज्ञात संदेश प्रकार।",
    backgroundFailure: () => "बैकग्राउंड अनुरोध विफल रहा।",
    ttsTimeout: () =>
      "स्पीच सिंथेसिस का समय समाप्त हो गया। नेटवर्क या TTS Base URL जाँचें।",
    ttsAuthError: ({ detail }) =>
      detail
        ? `TTS प्रमाणीकरण विफल रहा। कृपया TTS API Key जाँचें: ${detail}`
        : "TTS प्रमाणीकरण विफल रहा। कृपया TTS API Key जाँचें।",
    ttsRateLimited: ({ detail }) =>
      detail
        ? `TTS एंडपॉइंट की दर सीमा या कोटा समाप्त हो गया: ${detail}`
        : "TTS एंडपॉइंट की दर सीमा या कोटा समाप्त हो गया।",
    ttsInvalidAudio: () => "TTS एंडपॉइंट ने मान्य ऑडियो डेटा नहीं लौटाया।",
    ttsEmptyText: () => "सुनने के लिए कोई चयनित पाठ नहीं है।",
    ttsTextTooLong: ({ max }) =>
      `चयनित पाठ वाचन सीमा (अधिकतम ${max} वर्ण) से अधिक है।`,
    forbiddenRequest: () => "इस संदर्भ में यह क्रिया अनुमत नहीं है।",
    hostPermissionMissing: () =>
      "वेबसाइट एक्सेस अनुमति अनुपलब्ध है। एक्सटेंशन सेटिंग्स खोलें, वेबसाइट एक्सेस की अनुमति दें और फिर पुनः प्रयास करें।",
    invalidStudyJsonOutput: () =>
      "अध्ययन मोड आउटपुट प्रारूप अमान्य है और इसे JSON ऑब्जेक्ट के रूप में पार्स नहीं किया जा सका।",
    ttsTestPhrase: () => "नमस्ते, वॉइस प्लेबैक तैयार है।",
    batchTooLarge: ({ max }) => `बैच आकार अधिकतम सीमा (${max} खंड) से अधिक है।`,
  }),
});

export const ERROR_TEMPLATES = Object.freeze(
  Object.fromEntries(
    SUPPORTED_UI_LOCALES.map((loc) => [
      loc,
      Object.freeze({
        ...VALIDATION_ERROR_TEMPLATES[loc],
        ...RUNTIME_ERROR_TEMPLATES[loc],
      }),
    ]),
  ),
);

export function formatErrorMessage(locale, key, params = {}) {
  const resolved = normalizeUiLocale(locale);
  const table = ERROR_TEMPLATES[resolved] ?? ERROR_TEMPLATES[DEFAULT_UI_LOCALE];
  const fn = table[key] ?? ERROR_TEMPLATES[DEFAULT_UI_LOCALE][key];
  return typeof fn === "function" ? fn(params) : String(key ?? "");
}

export {
  DEFAULT_UI_LOCALE,
  normalizeUiLocale,
  resolveUiLocale,
  UI_LOCALES,
} from "./i18n-locales.js";
