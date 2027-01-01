export const FR_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — Paramètres",
  statusLoading: "Chargement…",
  statusReady: (provider, model) => `Prêt · ${provider}/${model}`,
  statusReadyTitle: (provider, model) => `Modèle actif : ${provider}/${model}`,
  statusUnconfigured: "Modèle non configuré",
  statusUnconfiguredTitle: "Cliquer pour configurer un modèle IA",

  hostPermissionsTitle: "Autorisation d’accès aux sites requise",
  hostPermissionsDesc:
    "Ce navigateur n’a pas encore autorisé l’accès aux sites web. Accordez l’autorisation pour traduire les pages et utiliser les outils de sélection.",
  hostPermissionsDescSafari:
    "Safari exige d’autoriser l’accès aux sites web dans les paramètres de l’extension pour traduire les pages et utiliser les outils de sélection.",
  hostPermissionsGrantBtn: "Autoriser l’accès aux sites",
  hostPermissionsDenied:
    "L’autorisation d’accès aux sites n’a pas été accordée. Réessayez ou activez-la manuellement dans les paramètres de l’extension du navigateur.",

  navAriaLabel: "Sections des paramètres",
  navAi: "Modèle",
  navPreferences: "Préférences",
  navTts: "Lecture audio",
  navShortcuts: "Raccourcis",
  navUsage: "Utilisation",
  navGuide: "Guide & vie privée",

  aiCardTitle: "Connexion au modèle IA",
  aiCardDesc:
    "Choisissez un fournisseur et un modèle. Votre clé API reste dans le stockage local du navigateur.",
  dirtyBadge: "Modifications non enregistrées",
  providerLabel: "Fournisseur",
  modelLabel: "Modèle",
  refreshModelsBtn: "Actualiser les modèles",
  refreshModelsLoading: "Récupération…",
  refreshModelsAriaLabel:
    "Récupérer la liste des derniers modèles disponibles depuis le fournisseur sélectionné",
  modelFetchBusyError: "Récupération de la liste des modèles déjà en cours",
  modelFetchBlocked: (err) => `Impossible de récupérer : ${err}`,
  modelFetchLoading: "Récupération de la liste des modèles…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `${total} modèles en ligne récupérés (${newCount} nouveaux modèles non listés mis en avant)`
      : `${total} modèles en ligne récupérés (synchronisés avec le catalogue intégré)`,
  modelFetchSuccessCustom: (total) =>
    `${total} modèles disponibles récupérés depuis le point de terminaison personnalisé`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `${total} modèles en ligne en cache (${newCount} nouveaux · ${timeLabel})`
      : `${total} modèles en ligne en cache (${timeLabel})`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `${total} modèles en ligne en cache (${timeLabel})`,
  modelFetchFailed: (code, msg) => `Échec (${code}) : ${msg}`,
  modelGroupLiveNew: "Découverts en ligne · Nouveaux",
  modelGroupLiveAll: "Modèles découverts en ligne",
  modelGroupBuiltin: "Catalogue intégré",
  modelTagLiveNew: "Nouveau",
  modelTagLive: "En ligne",
  timeJustNow: "à l’instant",
  timeMinutesAgo: (mins) => `il y a ${mins} min`,
  timeHoursAgo: (hours) => `il y a ${hours} h`,
  timeDaysAgo: (days) => `il y a ${days} j`,
  customModelPlaceholder:
    "Saisir un ID de modèle, ex. qwen2.5:14b ou claude-sonnet-4-5",
  apiKeyOptionalTag: "Optionnel",
  apiKeyShowLabel: "Afficher la clé API",
  apiKeyHideLabel: "Masquer la clé API",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom:
    "Optionnel ; à renseigner uniquement si le serveur exige une authentification",
  apiKeyHintBuiltin:
    "Enregistrée localement dans votre navigateur ; l’extension se connecte directement au fournisseur choisi.",
  apiKeyHintCustom:
    "Laissez vide pour Ollama / LM Studio local ; renseignez si votre passerelle auto-hébergée demande une authentification.",

  baseUrlToggleLabel: "Proxy personnalisé / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "Laisser vide pour l’URL officielle par défaut",
  baseUrlPlaceholderWithDefault: (url) => `Laisser vide par défaut : ${url}`,
  baseUrlPlaceholderCustom:
    "ex. http://127.0.0.1:11434/v1 ou https://api.example.com/v1",
  baseUrlMetaCustom: "Personnalisé",
  baseUrlMetaDefault: (host) => `Défaut ${host}`,
  baseUrlHintCustom:
    "Requis. Compatible avec Ollama / LM Studio local ou les passerelles auto-hébergées.",
  baseUrlHintRequiredBuiltin:
    "Requis. Saisissez la Base URL dédiée fournie pour ce service.",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "ex. https://<resource>.openai.azure.com ou https://<resource>.ai.azure.com",
      hint: "Requis. Saisissez l’URL de votre ressource Azure OpenAI / Foundry (/openai/v1 est normalisé automatiquement).",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "Requis. Remplacez <ACCOUNT_ID> par votre identifiant de compte Cloudflare.",
    }),
    "google-vertex": Object.freeze({
      placeholder:
        "Laisser vide pour le point de terminaison Vertex AI Express par défaut",
      hint: "Laissez vide avec une clé API Vertex AI Express, ou indiquez un proxy / point de terminaison régional.",
    }),
  }),
  baseUrlHintWithDefault: (url) =>
    `Laissez vide pour vous connecter directement à l’URL officielle : ${url}`,
  baseUrlHintFallback:
    "Laissez vide pour utiliser l’adresse par défaut du fournisseur.",

  testConnectionBtn: "Tester la connexion",
  resetConfigBtn: "Annuler",
  saveConfigBtn: "Enregistrer",

  thinkingEmpty:
    "Verrouille automatiquement le niveau de réflexion minimal (off ou low) dès qu’un modèle est sélectionné.",
  thinkingCustom: (modelId) =>
    `Modèle personnalisé ${modelId} : réflexion supplémentaire désactivée par défaut.`,
  thinkingCustomDisabled: (modelId, label) =>
    `Modèle personnalisé ${modelId} : envoie explicitement la désactivation de réflexion (${label}).`,
  thinkingOff:
    "Niveau de réflexion minimal : off (réflexion désactivée pour une latence et un coût minimaux)",
  thinkingClamped: (level) =>
    `Niveau de réflexion minimal : ${level} (modèle de raisonnement limité à son palier minimal)`,

  customThinkingLabel: "Mode de désactivation de réflexion",
  customThinkingHelp:
    "Si un point de terminaison personnalisé sert un modèle hybride qui raisonne par défaut, sélectionnez son protocole de désactivation pour réduire la latence.",
  customThinkingPickerAriaLabel:
    "Sélectionner le mode de compatibilité de réflexion",
  customThinkingPickerPlaceholder: "Auto (aucun champ supplémentaire)",
  customThinkingPickerSearchPlaceholder:
    "Rechercher un protocole (DeepSeek, Qwen, OpenAI)…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "Auto (par défaut, omis)",
      sublabel: "Requête standard ; idéal pour les modèles sans raisonnement",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / Générique thinking: disabled",
      sublabel: 'Envoie thinking: { type: "disabled" }',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: 'Envoie thinking: { type: "disabled" } (format Z.AI / GLM)',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "Envoie enable_thinking: false",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "Envoie chat_template_kwargs.enable_thinking: false",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: 'Envoie reasoning_effort: "none"',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: 'Envoie reasoning: { effort: "none" }',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "Désactive la réflexion via Anthropic Messages API",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "Désactive le budget de réflexion via Gemini API",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "Fournisseurs populaires (CN)",
      shortTag: "CN",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "Fournisseurs internationaux",
      shortTag: "Global",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "Protocoles personnalisés compatibles",
      shortTag: "Perso",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
    "ant-ling": "Ant Ling",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "Point de terminaison compatible OpenAI",
      sublabel: "Ollama / LM Studio / OneAPI / Passerelle auto-hébergée",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway self-hosted proxy custom personnalisé passerelle",
    }),
    "custom-anthropic": Object.freeze({
      label: "Compatible Anthropic Messages",
      sublabel:
        "Point de terminaison tiers ou proxy compatible Anthropic Messages",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible proxy custom personnalisé",
    }),
    "custom-google": Object.freeze({
      label: "Compatible Google Gemini",
      sublabel:
        "Point de terminaison personnalisé compatible Gemini Generative Language",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible proxy custom personnalisé",
    }),
  }),
  providerModelCount: (count) =>
    `${count} ${count === 1 ? "modèle" : "modèles"}`,
  modelTagNoThinking: "Sans réflexion",
  modelTagMinThinking: (level) => `Min ${level}`,

  providerPickerAriaLabel: "Sélectionner un fournisseur",
  providerPickerPlaceholder: "Sélectionner un fournisseur…",
  providerPickerSearchPlaceholder:
    "Rechercher un fournisseur (ex. DeepSeek, OpenAI, Ollama)…",
  providerPickerEmptyText: "Aucun fournisseur correspondant",

  modelPickerAriaLabel: "Sélectionner un modèle",
  modelPickerPlaceholder: "Sélectionner un modèle…",
  modelPickerSearchPlaceholder:
    "Rechercher un ID ou nom de modèle, ou saisir un ID personnalisé…",
  modelPickerEmptyText: "Aucun modèle correspondant",
  modelPickerClearLabel: "Effacer la recherche",
  modelPickerCustomCreate: (id) => `Utiliser le modèle personnalisé « ${id} »`,
  modelPickerFooterAction: "Saisir un ID de modèle personnalisé…",
  modelPickerCustomDisplayLabel: "ID de modèle personnalisé",
  modelPickerCustomDisplayTag: "Perso",

  destroyedError: "Détruit",
  testBusyError: "Un test de connexion est déjà en cours",
  configNotSaved: (err) => `Non enregistré : ${err}`,
  configSaved: (provider, model) => `Enregistré : ${provider}/${model}`,
  testNotStarted: (err) => `Test non démarré : ${err}`,
  testLoading: "Test de connexion en cours…",
  testFailed: (code, msg) => `Échec de connexion (${code}) : ${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `Connecté · ${latencyMs}ms · Réflexion ${thinkingLevel} · Exemple : « ${sample} »`,

  prefsCardTitle: "Préférences de traduction",
  prefsCardDesc:
    "Choisissez la langue cible par défaut, le mode de sélection et gérez le cache local. L’enregistrement synchronise l’interface et le menu contextuel.",
  targetLangLabel: "Langue cible",
  targetLangAside: "Ignore automatiquement les paragraphes de même langue",
  targetLangPickerAriaLabel: "Sélectionner la langue cible",
  targetLangPickerPlaceholder: "Choisir une langue cible…",
  targetLangHelp:
    "Prend en charge 简体中文, 繁體中文, English, 日本語, 한국어, Français, Русский et हिन्दी. L’enregistrement met à jour la langue de l’interface, du menu contextuel et des erreurs, et s’applique aux nouveaux paragraphes.",
  selectionModeLabel: "Mode de sélection",
  selectionModeAside: "S’applique uniquement à la fenêtre de sélection",
  selectionModeAriaLabel: "Mode de traduction de sélection",
  selectionModeFastTitle: "Traduction rapide",
  selectionModeFastDesc:
    "Affiche uniquement la traduction pour une réponse rapide et un usage minimal de tokens.",
  selectionModeStudyTitle: "Mode étude",
  selectionModeStudyDesc:
    "Ajoute phonétique, formation, usage, exemple ou structure et expressions clés si utile ; les mots et phrases simples restent épurés.",
  dictionaryEnabledLabel: "Prioriser le dictionnaire hors ligne",
  dictionaryEnabledDesc:
    "Lors d’une traduction vers le chinois simplifié, remplacez d’abord les mots anglais isolés par le dictionnaire hors ligne intégré, sans requête réseau, lecture/écriture de cache ni consommation de jetons. Les textes non reconnus utilisent le modèle IA configuré ; le mode Étude reste assuré par l’IA.",
  siteRulesTitle: "Traduction automatique par site",
  siteRulesDesc:
    "Traduit automatiquement les pages lorsque vous ouvrez un site de la liste « Toujours » et n’active jamais la traduction automatique pour les sites de la liste « Jamais ». La correspondance porte sur le domaine et ses sous-domaines (par exemple docker.com correspond à docs.docker.com). Les modifications sont enregistrées immédiatement et s’appliquent au prochain chargement de page ; « Jamais » est prioritaire sur « Toujours ». Les actions manuelles par clic droit et raccourci ne sont pas affectées.",
  siteRulesAutoSaveHint:
    "Les modifications des listes sont enregistrées immédiatement ; inutile de cliquer sur « Enregistrer les préférences ».",
  siteRulePlaceholder: "ex. docs.example.com ou example.com",
  siteRuleAddBtn: "Ajouter",
  siteAllowLabel: "Toujours traduire automatiquement",
  siteAllowEmpty: "Aucun site en traduction automatique pour l’instant.",
  siteAllowListAria: "Sites toujours traduits automatiquement",
  siteBlockLabel: "Ne jamais traduire automatiquement",
  siteBlockEmpty:
    "Aucun site exclu de la traduction automatique pour l’instant.",
  siteBlockListAria: "Sites exclus de la traduction automatique",
  siteRuleRemove: "Retirer",
  siteRuleRemoveAria: (domain) => `Retirer ${domain}`,
  siteRuleInvalid:
    "Saisissez un domaine de site valide (par exemple example.com).",
  siteRuleExists: "Ce site figure déjà dans l’une des listes.",
  siteRuleAdded: (domain, listLabel) => `${domain} ajouté à « ${listLabel} »`,
  siteRuleRemoved: (domain) => `${domain} retiré`,
  ttsCardTitle: "Lecture audio (TTS)",
  ttsCardDesc:
    "Action indépendante « Lire la sélection » dans le menu contextuel, compatible avec tout service OpenAI /v1/audio/speech.",
  ttsEnableLabel: "Activer la lecture au clic droit",
  ttsEnableDesc:
    "Ajoute « Lire la sélection » au menu contextuel de sélection via un serveur cloud ou local compatible OpenAI /v1/audio/speech (aucune voix système).",
  ttsFillFromAiBtn: "Copier l’URL et la clé actuelles",
  ttsBaseUrlLabel: "Base URL TTS",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 ou http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "Clé API TTS (facultative en local)",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "Modèle vocal",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "Voix",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "L’audio est décodé via Web Audio en mémoire et mis en cache localement (150 extraits) sans pack vocal système.",
  ttsSpeedLabel: "Vitesse de lecture",
  ttsSpeedAriaLabel: "Vitesse de lecture audio",
  ttsSpeedHelp:
    "Appliquée à chaque requête de lecture. Si votre service TTS ne prend pas en charge le paramètre de vitesse, une erreur explicite est affichée sans repli automatique vers 1.0×.",
  ttsTestBtn: "Tester la voix",
  ttsTestLoading: "Synthèse de l’échantillon…",
  ttsTestSuccess: (latencyMs) => `Voix prête · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `Échec du test (${code}) : ${msg}`,
  ttsTestBlocked: (err) => `Test impossible : ${err}`,
  ttsPlaybackFailed: (err) => `Échec de lecture : ${err}`,
  ttsApiKeyShowLabel: "Afficher la clé API TTS",
  ttsApiKeyHideLabel: "Masquer la clé API TTS",
  saveTtsBtn: "Enregistrer la lecture",
  ttsSaveFailed: (err) => `Échec de l’enregistrement : ${err}`,
  ttsSaved: "Paramètres de lecture enregistrés",
  shortcutsCardTitle: "Raccourcis clavier",
  shortcutsCardDesc:
    "Basculez la traduction de la page entière ou déclenchez la traduction et la lecture de la sélection au clavier.",
  shortcutTogglePageLabel: "Page entière : Traduire / Original",
  shortcutTogglePageDesc:
    "Sans sélection de texte, appuyez hors d’un champ de saisie pour traduire toute la page ou restaurer l’original en 0ms.",
  shortcutTranslateLabel: "Traduire la sélection",
  shortcutTranslateDesc:
    "Appuyez après avoir sélectionné du texte pour ouvrir la fenêtre de traduction ou d’étude.",
  shortcutSpeakLabel: "Lire la sélection",
  shortcutSpeakDesc:
    "Appuyez après avoir sélectionné du texte pour le lire à voix haute (activez d’abord TTS dans Lecture audio).",
  shortcutRecording: "Appuyez sur une combinaison…",
  shortcutUnset: "Non défini",
  shortcutClearBtn: "Effacer",
  shortcutsHelp:
    "Cliquez dans un champ puis appuyez sur une combinaison avec Ctrl / Alt / Option / Cmd (ou F1–F12). Échap annule, Retour arrière efface. Ignoré dans les champs de saisie.",
  shortcutsInvalidKey:
    "Utilisez une combinaison avec Ctrl / Alt / Cmd ou une touche F1–F12.",
  shortcutsConflict:
    "Deux actions différentes ne peuvent pas partager le même raccourci.",
  shortcutsReserved:
    "Ce raccourci est réservé par le navigateur ou le système. Choisissez une autre combinaison (ex. Alt / Option + lettre).",
  resetShortcutsBtn: "Réinitialiser",
  saveShortcutsBtn: "Enregistrer les raccourcis",
  shortcutsSaved: "Raccourcis enregistrés",
  shortcutsSaveFailed: (err) => `Échec de l’enregistrement : ${err}`,
  savePrefsBtn: "Enregistrer les préférences",
  prefsSaveFailed: (err) => `Échec de l’enregistrement : ${err}`,
  prefsSaved: "Préférences enregistrées",

  usageCardTitle: "Utilisation sur 7 jours",
  usageCardDesc:
    "Stocké localement dans le navigateur ; suivi glissant sur 7 jours des requêtes de traduction réelles.",
  usageTotalLabel: "Tokens totaux",
  usageInputLabel: "Entrée",
  usageOutputLabel: "Sortie",
  usageRequestsLabel: "Requêtes",
  usageCacheReadNote: (count) =>
    `Inclut ${count} tokens lus depuis le cache de prompt.`,
  usageMissingNote: (count) =>
    `${count} requête(s) sans données d’utilisation (omises par certains points d’accès personnalisés ou proxys).`,
  usageDailyTitle: "Tendance quotidienne",
  usageEmptyText: "Aucune utilisation enregistrée sur les 7 derniers jours.",
  usageFootnote:
    "Compte uniquement les vraies traductions (sélection incluse, tests de connexion exclus, cache local à 0 token). Certains points d’accès personnalisés ou proxys peuvent omettre les tokens.",
  clearUsageBtn: "Réinitialiser",
  usageClearing: "Effacement…",
  usageCleared: "Statistiques effacées",
  usageClearFailed: (err) => `Échec de l’effacement : ${err}`,

  cacheSectionLabel: "Cache de traduction local",
  cacheSectionHelp:
    "Conserve les traductions dans IndexedDB (isolées par fournisseur, modèle, Base URL et langue cible) pour un affichage instantané au rechargement.",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `${persistentCount} / ${persistentCapacity} persistés · ${memoryCount} en mémoire`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `${memoryCount} / ${memoryCapacity} en mémoire`,
  clearCacheBtn: "Vider le cache",
  cacheClearing: "Nettoyage…",
  cacheCleared: "Cache vidé",
  cacheClearFailed: (err) => `Échec du nettoyage : ${err}`,

  guideCardTitle: "Menu contextuel",
  guideCardDesc:
    "Utilisez le clic droit ou un raccourci pour « Traduire / Original », et le menu contextuel ou vos raccourcis pour une sélection.",
  guideStep1Prefix:
    "Faites un clic droit sur n’importe quelle page et sélectionnez ",
  guideMenuItem: "Traduire / Original",
  guideStep1Suffix: ".",
  guideStep2:
    "Cliquez à nouveau pour masquer la traduction et restaurer l’original en 0ms tout en gardant le cache.",
  guideStep3:
    "Gérez ici la langue cible et le modèle (cliquez sur l’icône de la barre d’outils).",
  guideMockItem: "Traduire / Original",

  capsCardTitle: "Fonctionnement & confidentialité",
  cap1Title: "Filtrage intelligent & découpage",
  cap1Desc:
    "Ignore les blocs de code, SVG, nœuds masqués, textes courts et symboles. Les paragraphes de plus de 3 000 caractères sont découpés sans perte en fin de phrase.",
  cap2Title: "Coupe-circuit sur erreur fatale",
  cap2Desc:
    "En cas de modèle non configuré, d’échec d’authentification ou de modèle indisponible, un bandeau texte s’affiche et la file est mise en pause sans bascule silencieuse.",
  cap3Title: "Cache persistant isolé & streaming",
  cap3Desc:
    "Cache LRU IndexedDB de 5 000 entrées plus 2 000 entrées en mémoire (isolées par fournisseur, modèle, URL et langue cible), avec rendu progressif et concurrence max de 4.",
  cap4Title: "Stockage local & rendu sécurisé",
  cap4Desc:
    "Les clés API restent dans le stockage local du navigateur avec connexion directe sans relais tiers. Lorsqu’une question complémentaire déclenche une recherche web, seule la requête est envoyée à des services de recherche publics sans clé. Traductions et erreurs sont rendues en texte brut contre les XSS.",

  metaVersionLabel: "Version",
  metaCatalogLabel: (date) => `Catalogue ${date}`,
  metaRuntime: "WebExtension MV3 · Zéro démon local",
  apiKeyLabel: "Clé API",
  shortcutClearPageAria: "Effacer le raccourci Traduire / Original",
  shortcutClearTranslateAria: "Effacer le raccourci Traduire la sélection",
  shortcutClearSpeakAria: "Effacer le raccourci Lire la sélection",
  storageSaveError: (detail) => `Échec de l’enregistrement : ${detail}`,
  usageLoadError: "Impossible de charger les statistiques d’utilisation.",
  cacheLoadError: "Impossible de charger l’état du cache.",
});
