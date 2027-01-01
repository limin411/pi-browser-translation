export const HI_OPTIONS_MESSAGES = Object.freeze({
  pageTitle: "Pi Browser Translation — सेटिंग्स",
  statusLoading: "लोड हो रहा है…",
  statusReady: (provider, model) => `तैयार · ${provider}/${model}`,
  statusReadyTitle: (provider, model) => `सक्रिय मॉडल: ${provider}/${model}`,
  statusUnconfigured: "मॉडल कॉन्फ़िगर नहीं है",
  statusUnconfiguredTitle: "AI मॉडल कॉन्फ़िगर करने के लिए क्लिक करें",

  hostPermissionsTitle: "वेबसाइट एक्सेस अनुमति आवश्यक है",
  hostPermissionsDesc:
    "इस ब्राउज़र ने अभी तक वेबसाइटों तक पहुँच की अनुमति नहीं दी है। पेजों का अनुवाद करने और चयन सुविधाएँ उपयोग करने के लिए अनुमति दें।",
  hostPermissionsDescSafari:
    "Safari में पेजों का अनुवाद और चयन सुविधाएँ उपयोग करने के लिए एक्सटेंशन सेटिंग्स में वेबसाइट एक्सेस की अनुमति देनी होगी।",
  hostPermissionsGrantBtn: "वेबसाइट एक्सेस की अनुमति दें",
  hostPermissionsDenied:
    "वेबसाइट एक्सेस अनुमति नहीं मिली। कृपया फिर प्रयास करें या ब्राउज़र की एक्सटेंशन सेटिंग्स में इसे मैन्युअल रूप से सक्षम करें।",

  navAriaLabel: "सेटिंग्स अनुभाग",
  navAi: "मॉडल",
  navPreferences: "प्राथमिकताएँ",
  navTts: "पाठ वाचन",
  navShortcuts: "शॉर्टकट",
  navUsage: "उपयोग",
  navGuide: "गाइड और गोपनीयता",

  aiCardTitle: "AI मॉडल कनेक्शन",
  aiCardDesc:
    "प्रदाता और मॉडल चुनें। आपकी API कुंजी केवल स्थानीय ब्राउज़र स्टोरेज में रहती है।",
  dirtyBadge: "सहेजे न गए बदलाव",
  providerLabel: "प्रदाता",
  modelLabel: "मॉडल",
  refreshModelsBtn: "मॉडल प्राप्त करें",
  refreshModelsLoading: "प्राप्त हो रहा है…",
  refreshModelsAriaLabel:
    "चयनित प्रदाता एंडपॉइंट से नवीनतम उपलब्ध मॉडल सूची प्राप्त करें",
  modelFetchBusyError: "मॉडल सूची पहले से प्राप्त की जा रही है",
  modelFetchBlocked: (err) => `प्राप्त नहीं किया जा सका: ${err}`,
  modelFetchLoading: "प्रदाता से नवीनतम मॉडल सूची प्राप्त की जा रही है…",
  modelFetchSuccess: (total, newCount) =>
    newCount > 0
      ? `${total} ऑनलाइन मॉडल प्राप्त हुए (${newCount} नए असूचीबद्ध मॉडल ऊपर दिखाए गए हैं)`
      : `${total} ऑनलाइन मॉडल प्राप्त हुए (अंतर्निहित कैटलॉग के साथ समन्वयित)`,
  modelFetchSuccessCustom: (total) =>
    `कस्टम एंडपॉइंट से ${total} उपलब्ध मॉडल प्राप्त हुए`,
  modelFetchCachedHint: (total, newCount, timeLabel) =>
    newCount > 0
      ? `${total} कैश्ड ऑनलाइन मॉडल दिखाए जा रहे हैं (${newCount} नए · ${timeLabel})`
      : `${total} कैश्ड ऑनलाइन मॉडल दिखाए जा रहे हैं (${timeLabel})`,
  modelFetchCachedHintCustom: (total, timeLabel) =>
    `${total} कैश्ड ऑनलाइन मॉडल दिखाए जा रहे हैं (${timeLabel})`,
  modelFetchFailed: (code, msg) => `प्राप्त करने में विफल (${code}): ${msg}`,
  modelGroupLiveNew: "ऑनलाइन खोजे गए · नए",
  modelGroupLiveAll: "ऑनलाइन खोजे गए मॉडल",
  modelGroupBuiltin: "अंतर्निहित कैटलॉग",
  modelTagLiveNew: "नया",
  modelTagLive: "ऑनलाइन",
  timeJustNow: "अभी-अभी",
  timeMinutesAgo: (mins) => `${mins} मिनट पहले`,
  timeHoursAgo: (hours) => `${hours} घंटे पहले`,
  timeDaysAgo: (days) => `${days} दिन पहले`,
  customModelPlaceholder: "मॉडल ID दर्ज करें, जैसे qwen2.5:14b या claude-sonnet-4-5",
  apiKeyOptionalTag: "वैकल्पिक",
  apiKeyShowLabel: "API Key दिखाएँ",
  apiKeyHideLabel: "API Key छिपाएँ",
  apiKeyPlaceholderBuiltin: "sk-...",
  apiKeyPlaceholderCustom: "वैकल्पिक; केवल तभी भरें जब सर्वर प्रमाणीकरण मांगे",
  apiKeyHintBuiltin:
    "केवल आपके ब्राउज़र में स्थानीय रूप से संग्रहीत; एक्सटेंशन सीधे चयनित प्रदाता से जुड़ता है।",
  apiKeyHintCustom:
    "स्थानीय Ollama / LM Studio के लिए खाली छोड़ें; यदि आपका गेटवे प्रमाणीकरण मांगता है तो भरें।",

  baseUrlToggleLabel: "कस्टम प्रॉक्सी / Base URL",
  baseUrlRequiredText: "Base URL",
  baseUrlPlaceholderDefault: "आधिकारिक डिफ़ॉल्ट URL के लिए खाली छोड़ें",
  baseUrlPlaceholderWithDefault: (url) => `डिफ़ॉल्ट के लिए खाली छोड़ें: ${url}`,
  baseUrlPlaceholderCustom:
    "जैसे http://127.0.0.1:11434/v1 या https://api.example.com/v1",
  baseUrlMetaCustom: "कस्टम",
  baseUrlMetaDefault: (host) => `डिफ़ॉल्ट ${host}`,
  baseUrlHintCustom:
    "आवश्यक। स्थानीय Ollama / LM Studio या स्वयं-होस्टेड संगत गेटवे का समर्थन करता है।",
  baseUrlHintRequiredBuiltin:
    "आवश्यक। इस प्रदाता के लिए आवंटित समर्पित एंडपॉइंट Base URL दर्ज करें।",
  providerBaseUrlOverrides: Object.freeze({
    azure: Object.freeze({
      placeholder:
        "जैसे https://<resource>.openai.azure.com या https://<resource>.ai.azure.com",
      hint: "आवश्यक। अपना Azure OpenAI / Foundry संसाधन URL दर्ज करें (/openai/v1 स्वतः जुड़ जाएगा)।",
    }),
    "cloudflare-workers-ai": Object.freeze({
      placeholder:
        "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1",
      hint: "आवश्यक। <ACCOUNT_ID> को अपने Cloudflare Account ID से बदलें।",
    }),
    "google-vertex": Object.freeze({
      placeholder: "Vertex AI Express डिफ़ॉल्ट एंडपॉइंट के लिए खाली छोड़ें",
      hint: "Vertex AI Express API कुंजी के साथ खाली छोड़ें, या कस्टम प्रॉक्सी / क्षेत्रीय एंडपॉइंट दर्ज करें।",
    }),
  }),
  baseUrlHintWithDefault: (url) =>
    `आधिकारिक डिफ़ॉल्ट URL से सीधे जुड़ने के लिए खाली छोड़ें: ${url}`,
  baseUrlHintFallback:
    "प्रदाता के डिफ़ॉल्ट एंडपॉइंट URL का उपयोग करने के लिए खाली छोड़ें।",

  testConnectionBtn: "कनेक्शन जाँचें",
  resetConfigBtn: "बदलाव छोड़ें",
  saveConfigBtn: "सेटिंग्स सहेजें",

  thinkingEmpty:
    "मॉडल चुनने पर कम विलंबता के लिए न्यूनतम थिंकिंग स्तर (off या low) स्वतः लॉक हो जाता है।",
  thinkingCustom: (modelId) =>
    `कस्टम मॉडल ${modelId}: अतिरिक्त थिंकिंग डिफ़ॉल्ट रूप से बंद है।`,
  thinkingCustomDisabled: (modelId, label) =>
    `कस्टम मॉडल ${modelId}: थिंकिंग अक्षम करने का पैरामीटर स्पष्ट रूप से भेजा जा रहा है (${label})।`,
  thinkingOff:
    "न्यूनतम थिंकिंग स्तर: off (सबसे कम विलंबता और लागत के लिए अतिरिक्त थिंकिंग बंद)",
  thinkingClamped: (level) =>
    `न्यूनतम थिंकिंग स्तर: ${level} (रीज़निंग मॉडल को न्यूनतम स्तर पर सीमित किया गया)`,

  customThinkingLabel: "थिंकिंग अक्षम मोड",
  customThinkingHelp:
    "यदि कस्टम एंडपॉइंट ऐसे हाइब्रिड रीज़निंग मॉडल का उपयोग करता है जो डिफ़ॉल्ट रूप से थिंकिंग चालू रखता है, तो विलंबता घटाने के लिए इसका अक्षम प्रोटोकॉल चुनें।",
  customThinkingPickerAriaLabel: "थिंकिंग संगतता मोड चुनें",
  customThinkingPickerPlaceholder: "ऑटो (कोई अतिरिक्त फ़ील्ड नहीं)",
  customThinkingPickerSearchPlaceholder:
    "प्रोटोकॉल खोजें (DeepSeek, Qwen, OpenAI)…",
  customThinkingModes: Object.freeze({
    auto: Object.freeze({
      label: "ऑटो (डिफ़ॉल्ट, नहीं भेजा जाएगा)",
      sublabel: "मानक अनुरोध; सामान्य गैर-रीज़निंग मॉडल के लिए उपयुक्त",
    }),
    "disabled-deepseek": Object.freeze({
      label: "DeepSeek / सामान्य thinking: disabled",
      sublabel: 'thinking: { type: "disabled" } भेजता है',
    }),
    "disabled-zai": Object.freeze({
      label: "Z.AI / GLM (thinking: disabled)",
      sublabel: 'thinking: { type: "disabled" } भेजता है (Z.AI / GLM प्रारूप)',
    }),
    "disabled-qwen": Object.freeze({
      label: "Qwen (enable_thinking: false)",
      sublabel: "enable_thinking: false भेजता है",
    }),
    "disabled-qwen-chat-template": Object.freeze({
      label: "Qwen vLLM/SGLang (chat_template_kwargs)",
      sublabel: "chat_template_kwargs.enable_thinking: false भेजता है",
    }),
    "disabled-openai": Object.freeze({
      label: "OpenAI (reasoning_effort: none)",
      sublabel: 'reasoning_effort: "none" भेजता है',
    }),
    "disabled-openrouter": Object.freeze({
      label: "OpenRouter (reasoning.effort: none)",
      sublabel: 'reasoning: { effort: "none" } भेजता है',
    }),
    "disabled-anthropic": Object.freeze({
      label: "Anthropic (thinking: disabled)",
      sublabel: "Anthropic Messages API से थिंकिंग अक्षम करता है",
    }),
    "disabled-google": Object.freeze({
      label: "Google Gemini (thinkingConfig disabled)",
      sublabel: "Gemini API से थिंकिंग बजट अक्षम करता है",
    }),
  }),

  providerGroups: Object.freeze({
    "builtin-cn": Object.freeze({
      groupLabel: "लोकप्रिय CN प्रदाता",
      shortTag: "CN",
      tagTone: "neutral",
    }),
    "builtin-global": Object.freeze({
      groupLabel: "वैश्विक प्रदाता",
      shortTag: "वैश्विक",
      tagTone: "neutral",
    }),
    custom: Object.freeze({
      groupLabel: "कस्टम संगत प्रोटोकॉल",
      shortTag: "कस्टम",
      tagTone: "accent",
    }),
  }),
  providerNameOverrides: Object.freeze({
    "zai-coding-cn": "Z.AI Coding CN (Zhipu)",
    "ant-ling": "Ant Ling",
  }),
  customProviders: Object.freeze({
    "custom-openai": Object.freeze({
      label: "OpenAI-संगत एंडपॉइंट",
      sublabel: "Ollama / LM Studio / OneAPI / स्वयं-होस्टेड गेटवे",
      protocolTag: "OpenAI",
      searchExtra:
        "ollama lm studio oneapi openai compatible gateway self-hosted proxy custom कस्टम प्रॉक्सी",
    }),
    "custom-anthropic": Object.freeze({
      label: "Anthropic Messages-संगत",
      sublabel: "Anthropic Messages संगत तृतीय-पक्ष या प्रॉक्सी एंडपॉइंट",
      protocolTag: "Anthropic",
      searchExtra:
        "claude anthropic messages compatible proxy custom कस्टम प्रॉक्सी",
    }),
    "custom-google": Object.freeze({
      label: "Google Gemini-संगत",
      sublabel: "Gemini Generative Language संगत कस्टम एंडपॉइंट",
      protocolTag: "Gemini",
      searchExtra: "google gemini compatible proxy custom कस्टम प्रॉक्सी",
    }),
  }),
  providerModelCount: (count) => `${count} मॉडल`,
  modelTagNoThinking: "बिना थिंकिंग",
  modelTagMinThinking: (level) => `न्यूनतम ${level}`,

  providerPickerAriaLabel: "प्रदाता चुनें",
  providerPickerPlaceholder: "प्रदाता चुनें…",
  providerPickerSearchPlaceholder: "प्रदाता खोजें (जैसे DeepSeek, OpenAI, Ollama)…",
  providerPickerEmptyText: "कोई मेल खाने वाला प्रदाता नहीं मिला",

  modelPickerAriaLabel: "मॉडल चुनें",
  modelPickerPlaceholder: "मॉडल चुनें…",
  modelPickerSearchPlaceholder: "मॉडल ID या नाम खोजें, या कस्टम ID टाइप करें…",
  modelPickerEmptyText: "कोई मेल खाने वाला मॉडल नहीं मिला",
  modelPickerClearLabel: "खोज साफ़ करें",
  modelPickerCustomCreate: (id) => `कस्टम मॉडल “${id}” का उपयोग करें`,
  modelPickerFooterAction: "कस्टम मॉडल ID मैन्युअल रूप से दर्ज करें…",
  modelPickerCustomDisplayLabel: "कस्टम मॉडल ID",
  modelPickerCustomDisplayTag: "कस्टम",

  destroyedError: "नष्ट हो गया",
  testBusyError: "कनेक्शन परीक्षण पहले से चल रहा है",
  configNotSaved: (err) => `सहेजा नहीं गया: ${err}`,
  configSaved: (provider, model) => `सहेजा गया: ${provider}/${model}`,
  testNotStarted: (err) => `परीक्षण शुरू नहीं हुआ: ${err}`,
  testLoading: "कनेक्शन जाँचा जा रहा है…",
  testFailed: (code, msg) => `कनेक्शन विफल (${code}): ${msg}`,
  testSuccess: (latencyMs, thinkingLevel, sample) =>
    `कनेक्ट हो गया · ${latencyMs}ms · थिंकिंग ${thinkingLevel} · नमूना: “${sample}”`,

  prefsCardTitle: "अनुवाद प्राथमिकताएँ",
  prefsCardDesc:
    "डिफ़ॉल्ट लक्ष्य भाषा, चयन मोड चुनें और स्थानीय कैश प्रबंधित करें। सहेजने पर इंटरफ़ेस और संदर्भ मेनू की भाषा समन्वयित होती है।",
  targetLangLabel: "लक्ष्य भाषा",
  targetLangAside: "समान भाषा के पैराग्राफ़ स्वतः छोड़े जाते हैं",
  targetLangPickerAriaLabel: "लक्ष्य भाषा चुनें",
  targetLangPickerPlaceholder: "लक्ष्य भाषा चुनें…",
  targetLangHelp:
    "简体中文, 繁體中文, English, 日本語, 한국어, Français, Русский और हिन्दी समर्थित हैं। सहेजने पर इंटरफ़ेस, संदर्भ मेनू और त्रुटि भाषा अपडेट हो जाती है तथा नए स्कैन किए गए पैराग्राफ़ पर लागू होती है।",
  selectionModeLabel: "चयन मोड",
  selectionModeAside: "केवल चयन अनुवाद पॉपअप के लिए",
  selectionModeAriaLabel: "चयन अनुवाद मोड",
  selectionModeFastTitle: "त्वरित अनुवाद",
  selectionModeFastDesc:
    "सबसे तेज़ उत्तर और सबसे कम टोकन उपयोग के लिए केवल अनुवाद दिखाता है।",
  selectionModeStudyTitle: "अध्ययन मोड",
  selectionModeStudyDesc:
    "आवश्यक होने पर शब्दों, वाक्यांशों और एकल वाक्यों के लिए उच्चारण, संरचना, मुख्य पद या उदाहरण जोड़ता है; सरल शब्द व वाक्य संक्षिप्त रहते हैं।",
  dictionaryEnabledLabel: "ऑफ़लाइन शब्दकोश को प्राथमिकता दें",
  dictionaryEnabledDesc:
    "सरल चीनी में अनुवाद करते समय स्वतंत्र अंग्रेज़ी शब्दों को पहले अंतर्निहित ऑफ़लाइन शब्दकोश से बदलें—बिना नेटवर्क अनुरोध, कैश पढ़े/लिखे या टोकन उपयोग के। बेमेल पाठ कॉन्फ़िगर किए गए AI मॉडल से अनुवादित होगा; अध्ययन मोड AI-आधारित ही रहेगा।",
  siteRulesTitle: "प्रति-साइट स्वतः अनुवाद",
  siteRulesDesc:
    "“हमेशा” सूची की साइट खोलने पर पृष्ठ का स्वतः अनुवाद करें और “कभी नहीं” सूची की साइटों पर स्वतः अनुवाद शुरू न करें। मिलान डोमेन और उसके सबडोमेन से होता है (जैसे docker.com, docs.docker.com से मेल खाता है)। बदलाव तुरंत सहेजे जाते हैं और अगली बार पृष्ठ खोलने पर लागू होते हैं; “कभी नहीं” “हमेशा” से प्राथमिक है। मैनुअल राइट-क्लिक और शॉर्टकट क्रियाएँ प्रभावित नहीं होतीं।",
  siteRulesAutoSaveHint:
    "सूची के बदलाव तुरंत सहेजे जाते हैं; ‘प्राथमिकताएँ सहेजें’ पर क्लिक करने की आवश्यकता नहीं है।",
  siteRulePlaceholder: "उदा. docs.example.com या example.com",
  siteRuleAddBtn: "जोड़ें",
  siteAllowLabel: "हमेशा स्वतः अनुवाद करें",
  siteAllowEmpty: "अभी तक कोई हमेशा-स्वतः-अनुवाद साइट नहीं है।",
  siteAllowListAria: "हमेशा स्वतः अनुवाद वाली साइटें",
  siteBlockLabel: "कभी स्वतः अनुवाद न करें",
  siteBlockEmpty: "अभी तक कोई कभी-स्वतः-अनुवाद-न-करें साइट नहीं है।",
  siteBlockListAria: "स्वतः अनुवाद से बाहर साइटें",
  siteRuleRemove: "हटाएँ",
  siteRuleRemoveAria: (domain) => `${domain} हटाएँ`,
  siteRuleInvalid: "मान्य वेबसाइट डोमेन दर्ज करें (उदा. example.com)।",
  siteRuleExists: "यह साइट पहले से किसी एक सूची में है।",
  siteRuleAdded: (domain, listLabel) => `${domain} को ${listLabel} में जोड़ा गया`,
  siteRuleRemoved: (domain) => `${domain} हटाया गया`,
  ttsCardTitle: "पाठ वाचन (TTS)",
  ttsCardDesc:
    "संदर्भ मेनू में अलग “चयनित पाठ सुनें” विकल्प, जो किसी भी OpenAI /v1/audio/speech सेवा के संगत है।",
  ttsEnableLabel: "राइट-क्लिक पाठ वाचन सक्षम करें",
  ttsEnableDesc:
    "सक्षम होने पर चयन मेनू में “चयनित पाठ सुनें” जुड़ता है और किसी भी OpenAI /v1/audio/speech क्लाउड या लोकल सर्वर का उपयोग करता है (OS या ब्राउज़र आवाज़ नहीं)।",
  ttsFillFromAiBtn: "वर्तमान मॉडल का पता व कुंजी भरें",
  ttsBaseUrlLabel: "TTS Base URL",
  ttsBaseUrlPlaceholder:
    "https://api.openai.com/v1 या http://127.0.0.1:8880/v1",
  ttsApiKeyLabel: "TTS API Key (लोकल सर्वर के लिए वैकल्पिक)",
  ttsApiKeyPlaceholder: "sk-...",
  ttsModelLabel: "आवाज़ मॉडल",
  ttsModelPlaceholder: "gpt-4o-mini-tts",
  ttsVoiceLabel: "आवाज़",
  ttsVoicePlaceholder: "alloy",
  ttsHelp:
    "ऑडियो Web Audio द्वारा मेमोरी में डिकोड व चलाया जाता है और अंतिम 150 क्लिप स्थानीय रूप से कैश होते हैं, बिना OS वॉइस पैक पर निर्भर हुए।",
  ttsSpeedLabel: "पाठ वाचन गति",
  ttsSpeedAriaLabel: "पाठ वाचन गति",
  ttsSpeedHelp:
    "हर पाठ वाचन अनुरोध पर लागू होती है। यदि आपका TTS सेवा गति पैरामीटर समर्थित नहीं करता है, तो 1.0× पर स्वतः वापस जाने के बजाय स्पष्ट त्रुटि दिखाई जाएगी।",
  ttsTestBtn: "आवाज़ जाँचें",
  ttsTestLoading: "नमूना तैयार हो रहा है…",
  ttsTestSuccess: (latencyMs) => `आवाज़ तैयार · ${latencyMs}ms`,
  ttsTestFailed: (code, msg) => `आवाज़ परीक्षण विफल (${code}): ${msg}`,
  ttsTestBlocked: (err) => `परीक्षण संभव नहीं: ${err}`,
  ttsPlaybackFailed: (err) => `प्लेबैक विफल: ${err}`,
  ttsApiKeyShowLabel: "TTS API Key दिखाएँ",
  ttsApiKeyHideLabel: "TTS API Key छिपाएँ",
  saveTtsBtn: "पाठ वाचन सहेजें",
  ttsSaveFailed: (err) => `सहेजने में विफल: ${err}`,
  ttsSaved: "पाठ वाचन सेटिंग्स सहेजी गईं",
  shortcutsCardTitle: "कीबोर्ड शॉर्टकट",
  shortcutsCardDesc:
    "पूरे पृष्ठ का अनुवाद/मूल टॉगल करें या कीबोर्ड से सीधे चयन अनुवाद और पाठ वाचन चलाएँ।",
  shortcutTogglePageLabel: "पूरा पृष्ठ अनुवाद / मूल",
  shortcutTogglePageDesc:
    "बिना पाठ चुने किसी भी इनपुट के बाहर दबाएँ और पूरे पृष्ठ का अनुवाद करें या 0ms में मूल पाठ वापस लाएँ।",
  shortcutTranslateLabel: "चयनित पाठ का अनुवाद",
  shortcutTranslateDesc: "पाठ चुनने के बाद अनुवाद या अध्ययन पॉपअप खोलने के लिए दबाएँ।",
  shortcutSpeakLabel: "चयनित पाठ सुनें",
  shortcutSpeakDesc:
    "पाठ चुनने के बाद उसे सुनने के लिए दबाएँ (पहले ‘पाठ वाचन’ में TTS सक्षम करें)।",
  shortcutRecording: "कुंजी संयोजन दबाएँ…",
  shortcutUnset: "सेट नहीं",
  shortcutClearBtn: "हटाएँ",
  shortcutsHelp:
    "बॉक्स पर क्लिक कर Ctrl / Alt / Option / Cmd के साथ संयोजन (या F1–F12) दबाएँ। रद्द करने के लिए Esc और हटाने के लिए Backspace दबाएँ। इनपुट बॉक्स में टाइप करते समय यह निष्क्रिय रहता है।",
  shortcutsInvalidKey:
    "कृपया Ctrl / Alt / Cmd वाला संयोजन या F1–F12 कुंजी उपयोग करें।",
  shortcutsConflict: "अलग-अलग क्रियाओं के लिए एक ही शॉर्टकट सेट नहीं किया जा सकता।",
  shortcutsReserved:
    "यह कुंजी संयोजन ब्राउज़र या OS के लिए आरक्षित है। कोई अन्य संयोजन चुनें (जैसे Alt / Option + अक्षर)।",
  resetShortcutsBtn: "डिफ़ॉल्ट करें",
  saveShortcutsBtn: "शॉर्टकट सहेजें",
  shortcutsSaved: "शॉर्टकट सहेजे गए",
  shortcutsSaveFailed: (err) => `सहेजने में विफल: ${err}`,
  savePrefsBtn: "प्राथमिकताएँ सहेजें",
  prefsSaveFailed: (err) => `सहेजने में विफल: ${err}`,
  prefsSaved: "प्राथमिकताएँ सहेजी गईं",

  usageCardTitle: "पिछले 7 दिनों का उपयोग",
  usageCardDesc:
    "केवल आपके ब्राउज़र में स्थानीय रूप से सहेजा जाता है; वास्तविक अनुवाद अनुरोधों का 7-दिवसीय सारांश।",
  usageTotalLabel: "कुल टोकन",
  usageInputLabel: "इनपुट",
  usageOutputLabel: "आउटपुट",
  usageRequestsLabel: "अनुरोध",
  usageCacheReadNote: (count) => `प्रॉम्प्ट कैश रीड शामिल: ${count} टोकन।`,
  usageMissingNote: (count) =>
    `${count} अनुरोध(ों) ने टोकन उपयोग नहीं लौटाया (कुछ कस्टम या प्रॉक्सी एंडपॉइंट इसे छोड़ देते हैं)।`,
  usageDailyTitle: "दैनिक रुझान",
  usageEmptyText: "पिछले 7 दिनों में कोई अनुवाद उपयोग दर्ज नहीं हुआ।",
  usageFootnote:
    "केवल वास्तविक अनुवाद अनुरोध गिने जाते हैं (चयन अनुवाद सहित, कनेक्शन परीक्षण छोड़कर, कैश हिट = 0 टोकन)। कुछ कस्टम या प्रॉक्सी एंडपॉइंट टोकन डेटा नहीं लौटा सकते हैं।",
  clearUsageBtn: "आँकड़े साफ़ करें",
  usageClearing: "साफ़ हो रहा है…",
  usageCleared: "उपयोग आँकड़े साफ़ किए गए",
  usageClearFailed: (err) => `साफ़ करने में विफल: ${err}`,

  cacheSectionLabel: "स्थानीय अनुवाद कैश",
  cacheSectionHelp:
    "IndexedDB में अनुवाद स्थायी रूप से सहेजता है (प्रदाता, मॉडल, Base URL और लक्ष्य भाषा के अनुसार अलग) ताकि पुनः लोड पर तुरंत दिखे।",
  cacheStatsText: (persistentCount, persistentCapacity, memoryCount) =>
    `स्थायी ${persistentCount} / ${persistentCapacity} · मेमोरी में ${memoryCount}`,
  cacheStatsMemoryOnly: (memoryCount, memoryCapacity) =>
    `मेमोरी में ${memoryCount} / ${memoryCapacity}`,
  clearCacheBtn: "कैश साफ़ करें",
  cacheClearing: "साफ़ हो रहा है…",
  cacheCleared: "कैश साफ़ किया गया",
  cacheClearFailed: (err) => `साफ़ करने में विफल: ${err}`,

  guideCardTitle: "संदर्भ मेनू उपयोग",
  guideCardDesc:
    "“अनुवाद / मूल” के लिए राइट-क्लिक या शॉर्टकट उपयोग करें; चयनित पाठ के लिए संदर्भ मेनू या अपने शॉर्टकट उपयोग करें।",
  guideStep1Prefix: "किसी भी वेबपेज पर राइट-क्लिक करें और चुनें ",
  guideMenuItem: "अनुवाद / मूल",
  guideStep1Suffix: "।",
  guideStep2:
    "कैश सुरक्षित रखते हुए अनुवाद छिपाने और 0ms में मूल पृष्ठ वापस लाने के लिए फिर से क्लिक करें।",
  guideStep3: "लक्ष्य भाषा और मॉडल सेटिंग्स यहीं प्रबंधित करें (टूलबार आइकन पर क्लिक करें)।",
  guideMockItem: "अनुवाद / मूल",

  capsCardTitle: "आर्किटेक्चर और गोपनीयता",
  cap1Title: "स्मार्ट फ़िल्टरिंग और विभाजन",
  cap1Desc:
    "कोड ब्लॉक, SVG, छिपे नोड्स, छोटे लेबल और चिह्नों को स्वतः छोड़ता है। 3,000 से अधिक वर्णों वाले पैराग्राफ़ वाक्य सीमाओं पर बिना हानि बाँटकर पुनः जोड़े जाते हैं।",
  cap2Title: "गंभीर त्रुटि सर्किट ब्रेकर",
  cap2Desc:
    "मॉडल कॉन्फ़िगर न होने, प्रमाणीकरण विफल होने या मॉडल अनुपलब्ध होने पर सादा पाठ बैनर दिखाता है और चुपचाप मॉडल बदले बिना कतार रोक देता है।",
  cap3Title: "पृथक स्थायी कैश और स्ट्रीमिंग",
  cap3Desc:
    "प्रदाता, मॉडल, URL और लक्ष्य भाषा से पृथक 5,000-प्रविष्टि IndexedDB LRU कैश व 2,000-प्रविष्टि मेमोरी कैश, स्ट्रीमिंग रेंडरिंग और अधिकतम समवर्तीता 4 के साथ।",
  cap4Title: "स्थानीय स्टोरेज और सुरक्षित रेंडरिंग",
  cap4Desc:
    "API कुंजी केवल स्थानीय ब्राउज़र में रहती है और बिना किसी तृतीय-पक्ष प्रॉक्सी के सीधे अनुरोध भेजती है। अनुवाद या प्रश्न से वेब खोज चालू होने पर केवल खोज क्वेरी बिना कुंजी वाली सार्वजनिक खोज सेवाओं को भेजी जाती है। XSS से बचाव हेतु अनुवाद व त्रुटियाँ सादे पाठ में दिखती हैं।",

  metaVersionLabel: "संस्करण",
  metaCatalogLabel: (date) => `कैटलॉग ${date}`,
  metaRuntime: "WebExtension MV3 · कोई स्थानीय डेमन नहीं",
  apiKeyLabel: "API Key",
  shortcutClearPageAria: "पूरा पृष्ठ अनुवाद/मूल शॉर्टकट हटाएँ",
  shortcutClearTranslateAria: "चयनित पाठ अनुवाद शॉर्टकट हटाएँ",
  shortcutClearSpeakAria: "चयनित पाठ वाचन शॉर्टकट हटाएँ",
  storageSaveError: (detail) => `सहेजने में विफल: ${detail}`,
  usageLoadError: "उपयोग आँकड़े लोड नहीं हो सके। कृपया पुनः प्रयास करें।",
  cacheLoadError: "कैश स्थिति लोड नहीं हो सकी। कृपया पुनः प्रयास करें।",
});
