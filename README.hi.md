<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation लोगो" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>बिना किसी स्थानीय डेमन के, गोपनीयता-प्रथम Chrome, Edge, Firefox और Safari (macOS) MV3 केवल-अनुवाद वेब एक्सटेंशन</strong><br />
  सीधे <code>@earendil-works/pi-ai</code> द्वारा संचालित · 39+ आधिकारिक प्रदाता · न्यूनतम थिंकिंग स्तर · मूल शैली सुरक्षित और 0ms में वापसी
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome, Edge, Firefox और Safari (macOS) MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 भाषाएँ" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | हिन्दी
</p>

---

## झलक

| केवल-अनुवाद वेब पठन | अध्ययन मोड और पाठ वाचन |
| :---: | :---: |
| ![केवल-अनुवाद वेब पठन झलक](assets/screenshots/translation-preview.png) | ![अध्ययन मोड पॉपओवर और पाठ वाचन बार](assets/screenshots/study-popover-en.png) |

| 6-टैब सेटिंग्स · मॉडल | 7 दिनों का टोकन उपयोग |
| :---: | :---: |
| ![Pi Browser Translation सेटिंग्स पृष्ठ](assets/screenshots/options-en.png) | ![स्थानीय 7-दिवसीय टोकन उपयोग आँकड़े](assets/screenshots/options-usage-en.png) |

<details>
<summary>और सेटिंग्स स्क्रीनशॉट: पाठ वाचन (TTS) और कस्टम शॉर्टकट</summary>

| पाठ वाचन (TTS) | कस्टम कीबोर्ड शॉर्टकट |
| :---: | :---: |
| ![पाठ वाचन TTS सेटिंग्स टैब](assets/screenshots/options-tts-en.png) | ![कस्टम कीबोर्ड शॉर्टकट सेटिंग्स टैब](assets/screenshots/options-shortcuts-en.png) |

</details>

## मुख्य विशेषताएँ

- **शून्य स्थानीय डेमन**: किसी स्थानीय HTTP ब्रिज, `pi` CLI या बैकग्राउंड सेवा की आवश्यकता नहीं। एक्सटेंशन का MV3 बैकग्राउंड रनटाइम (Chrome, Edge और Safari में Service Worker; Firefox में मॉड्यूल बैकग्राउंड स्क्रिप्ट) सीधे `@earendil-works/pi-ai` के ब्राउज़र-संगत पैकेज बंडल करता है।
- **अंतर्निहित ऑफ़लाइन शब्दकोश और नेविगेशन अनुवाद**: अंतर्निहित अंग्रेज़ी → सरल चीनी शब्दकोश (79,900+ समीक्षित प्रविष्टियाँ, प्रति प्रविष्टि `；` विभाजक के बिना एक संक्षिप्त अनुवाद, सख्त एक-शब्द मिलान, रनटाइम लेमेटाइज़ेशन नहीं, सामान्य बहुवचन और रूपांतरित रूप शामिल, प्राथमिकताओं में डिफ़ॉल्ट रूप से सक्षम) कैश/नेटवर्क से पहले अकेले अंग्रेज़ी शब्दों को बदलता है—बिना कैश लेखन या टोकन खपत के; बेमेल पाठ कॉन्फ़िगर किए गए AI से अनुवादित रहता है। ब्रेडक्रम्ब और पृष्ठ-सूची/साइडबार आउटलाइन नेविगेशन डिफ़ॉल्ट रूप से अनुवादित होते हैं (रूढ़िवादी पहचान, कोई टॉगल नहीं), दृश्य पाठ वाले बटन अनुवादित होते हैं और ब्रांड/उत्पाद शब्द (Docker, Docker Hub, Docker Desktop, Kubernetes, GitHub, OpenAI, Anthropic, Linux, macOS, sbx, pi) अपरिवर्तित रहते हैं, जबकि हेडर/फ़ुटर मुख्य नेविगेशन, पेजिनेशन, मेनू, टूलबार और केवल-आइकन नियंत्रण छोड़े जाते हैं।
- **पूर्ण आधिकारिक `@earendil-works/pi-ai` कैटलॉग + ऑन-डिमांड खोज**: **39 अंतर्निर्मित प्रदाता / 1,400+ चैट मॉडल** और `custom-openai`, `custom-anthropic`, `custom-google` (Ollama, LM Studio, सेल्फ़-होस्टेड गेटवे) समर्थित। नए मॉडल देखने और स्थानीय रूप से कैश करने के लिए **मॉडल लाएँ** पर क्लिक करें।
- **सरल 6-टैब सेटिंग्स और कस्टम ड्रॉपडाउन**: `मॉडल` / `प्राथमिकताएँ` / `पाठ वाचन` / `शॉर्टकट` / `उपयोग` / `गाइड और गोपनीयता`। प्रदाता, मॉडल और लक्ष्य भाषा के लिए बिना नेटिव `<select>` के सुलभ कस्टम ड्रॉपडाउन, कनेक्शन परीक्षण, अनसहेजे बदलाव का संकेत और स्पष्ट मॉडल चयन (कोई साइलेंट फ़ॉलबैक नहीं)।
- **न्यूनतम थिंकिंग स्तर**: अंतर्निर्मित मॉडल `clampThinkingLevel(model, "off")` का उपयोग करते हैं; कस्टम/असूचीबद्ध मॉडल के लिए थिंकिंग बंद करने का स्पष्ट प्रोटोकॉल चयन उपलब्ध है।
- **गैर-विनाशकारी केवल-अनुवाद मोड + इनलाइन शैली सुरक्षा**: सामान्य DOM और ओपन Shadow DOM में मूल नोड्स को हटाए बिना `em` मार्जिन, तालिका पैडिंग, CJK टाइपोग्राफ़ी और इनलाइन तत्व (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`) सुरक्षित रखता है, और 0ms में मूल पृष्ठ वापस लाता है।
- **चयन अनुवाद (त्वरित/अध्ययन मोड, खींचने योग्य पॉपओवर)**: खाली स्थान/लिंक पर **अनुवाद / मूल** दिखता है, और पाठ चुनने पर **चयनित पाठ का अनुवाद करें** (पाठ वाचन सक्षम होने पर **चयनित पाठ सुनें** भी)। **त्वरित अनुवाद** और **अध्ययन मोड** (संदर्भ-आधारित उच्चारण, शब्द-भेद/मूल रूप, शब्द-रचना, प्रयोग, शब्द-युग्म, उदाहरण या वाक्य संरचना व मुख्य पद) के बीच चुनें। सादा-पाठ पॉपओवर को **शीर्ष पट्टी से खींचा जा सकता है** (स्क्रीन सीमा में सीमित, `loading` → `ready` के दौरान स्थिति सुरक्षित), बाहर क्लिक करने से बंद नहीं होता और **बंद करें** या `Esc` से बंद होता है (कॉपी, विभाजन और पूर्ण-पृष्ठ टॉगल से स्वतंत्र)।
- **स्वतंत्र पाठ वाचन (TTS)**: समर्पित **पाठ वाचन** टैब किसी भी OpenAI `/v1/audio/speech` क्लाउड या लोकल सर्वर के संगत है (OS/ब्राउज़र `speechSynthesis` का उपयोग नहीं), जिसमें वर्तमान मॉडल पता/कुंजी भरना, **आवाज़ जाँचें**, Web Audio (`AudioContext`) प्लेबैक, 150-क्लिप IndexedDB ऑडियो कैश, राइट-क्लिक **चयनित पाठ सुनें** (2,000 वर्ण तक) और नीचे-दाएँ स्टॉप बार शामिल हैं।
- **कस्टम कीबोर्ड शॉर्टकट**: समर्पित **शॉर्टकट** टैब में **पूरा पृष्ठ अनुवाद / मूल** (डिफ़ॉल्ट `Alt+P` / macOS `Option+P`, बिना चयन), **चयनित पाठ का अनुवाद** (डिफ़ॉल्ट `Alt+T` / macOS `Option+T`) और **चयनित पाठ सुनें** (डिफ़ॉल्ट `Alt+S` / macOS `Option+S`) सीधे रिकॉर्ड करें ताकि पाठ वाचन सक्षम होने पर ब्राउज़र उप-मेनू से बचा जा सके। भौतिक `e.code` मिलान (macOS `Option` संगत), इनपुट/एडिटर व (चयन क्रियाओं के लिए) खाली चयन में निष्क्रिय, तीनों में डुप्लिकेट जाँच और प्लेटफ़ॉर्म के अनुसार आरक्षित ब्राउज़र/OS शॉर्टकट अवरोध (`Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`, `F5/F11/F12`, `Alt+F4`)।
- **पिछले 7 दिनों का स्थानीय टोकन उपयोग**: समर्पित **उपयोग** टैब में वास्तविक अनुवाद अनुरोधों की 7-दिवसीय खपत (कुल, इनपुट, आउटपुट, अनुरोध, प्रॉम्प्ट कैश रीड नोट और दैनिक बार) केवल एक्सटेंशन के स्थानीय स्टोरेज (`storage.local`) में सहेजी जाती है और एक क्लिक में रीसेट होती है (कैश हिट = 0, कनेक्शन परीक्षण शामिल नहीं)।
- **समवर्ती स्ट्रीमिंग, स्थायी कैश और हल्का बंडल**: मेमोरी `LRUCache(2000)` + 5,000-प्रविष्टि IndexedDB कैश (`प्रदाता + मॉडल + URL + भाषा + पाठ` द्वारा पृथक), इन-फ़्लाइट डिडुप्लिकेशन, `Semaphore(4)`, व्यूपोर्ट प्राथमिकता, JSONL स्ट्रीमिंग, इंक्रीमेंटल Mutation स्कैन, कॉन्फ़िग मेमोरी कैश और अनिवार्य हल्के बंडल सीमा (`content.js < 100 KB` सिंटैक्स-मिनिफ़ाइड IIFE; `options.js < 260 KB` लेज़ी लोकेल चंक्स के साथ हल्का कैटलॉग स्नैपशॉट, पहले 1.24 MB)।
- **8-भाषा पूर्ण स्थानीयकरण और गोपनीयता**: `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi` में पूर्ण समर्थन। API कुंजियाँ केवल स्थानीय ब्राउज़र में रहती हैं और त्रुटियों में छिपाई जाती हैं; सभी अनुवाद व पॉपओवर केवल `textContent` से रेंडर होते हैं (शून्य `innerHTML`)। देखें [PRIVACY.md](PRIVACY.md)।

## त्वरित शुरुआत

### विकल्प A: GitHub Releases से इंस्टॉल करें

1. [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) से अपने ब्राउज़र के लिए पैकेज डाउनलोड करें:
   - **Chrome / Edge** (और Brave, Arc, Vivaldi जैसे Chromium ब्राउज़र): `pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox (`>= 140`)**: `pi-browser-translation-firefox-v*.zip`
   - **Safari (macOS)**: `pi-browser-translation-safari-v*.zip` (App Store Connect या `safari-web-extension-converter` के लिए Web Extension स्रोत)
2. **Chrome / Edge**: `chrome://extensions/` या `edge://extensions/` खोलें, **डेवलपर मोड** चालू करें, **Load unpacked** पर क्लिक करें और अनज़िप किया गया फ़ोल्डर चुनें।
3. **Firefox**: `about:debugging#/runtime/this-firefox` खोलें, **Load Temporary Add-on…** पर क्लिक करें और अनज़िप किए गए फ़ोल्डर में `manifest.json` चुनें। स्थायी इंस्टॉलेशन के लिए Mozilla AMO को हस्ताक्षरित बिल्ड आवश्यक होते हैं; यदि होस्ट अनुमतियाँ नहीं हैं तो सेटिंग्स पृष्ठ की बैनर में **वेबसाइट एक्सेस की अनुमति दें** पर क्लिक करें।
4. **Safari (macOS)**: Xcode से Safari Web Extension बिल्ड या कन्वर्ट करें (विकल्प B देखें), Safari में **Develop → Allow Unsigned Extensions** चालू करें, बनाए गए ऐप को चलाएँ, और **Safari Settings → Extensions** में वेबसाइट एक्सेस की अनुमति दें।

### विकल्प B: सोर्स से बिल्ड करें

आवश्यकता: [Bun](https://bun.sh/) `>= 1.2.0` (Safari ऐप पैकेजिंग के लिए macOS और Xcode आवश्यक)

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # या build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # केवल macOS + Xcode
```

1. **Chrome / Edge**: `chrome://extensions/` या `edge://extensions/` खोलें, **डेवलपर मोड** चालू करें, **Load unpacked** पर क्लिक करके `dist/chrome/` या `dist/edge/` चुनें।
2. **Firefox (`>= 140`)**: `about:debugging#/runtime/this-firefox` खोलें, **Load Temporary Add-on…** पर क्लिक करके `dist/firefox/manifest.json` चुनें। यदि होस्ट अनुमतियाँ नहीं हैं तो एक्सटेंशन सेटिंग्स खोलकर **वेबसाइट एक्सेस की अनुमति दें** पर क्लिक करें।
3. **Safari (macOS)**: `bun run build:safari && bun run build:safari:app -- --build` चलाएँ, Safari में **Develop → Allow Unsigned Extensions** चालू करें, `dist/safari-app/` के अंतर्गत बनाया गया ऐप खोलें, और **Safari Settings → Extensions** में वेबसाइट एक्सेस की अनुमति दें।
4. रीबिल्ड के बाद एक्सटेंशन रीफ़्रेश करें और **खुले टैब पुनः लोड करें**।

### अपना AI मॉडल कॉन्फ़िगर करें

1. सेटिंग्स (`मॉडल` / `प्राथमिकताएँ` / `पाठ वाचन` / `शॉर्टकट` / `उपयोग` / `गाइड और गोपनीयता`) खोलने के लिए ब्राउज़र टूलबार में **Pi Browser Translation** आइकन पर क्लिक करें।
2. प्रदाता और मॉडल चुनें (नए या स्थानीय मॉडल देखने के लिए **मॉडल लाएँ** पर क्लिक करें) और अपनी API कुंजी दर्ज करें (स्थानीय कस्टम सर्वर व OpenRouter सार्वजनिक सूची के लिए वैकल्पिक)।
3. लेटेंसी और न्यूनतम थिंकिंग स्तर जाँचने के लिए **कनेक्शन जाँचें** दबाएँ, फिर **सेटिंग्स सहेजें** पर क्लिक करें।

## दैनिक उपयोग

| क्रिया | कॉन्टेक्स्ट मेनू | डिफ़ॉल्ट शॉर्टकट | टिप्पणी |
| --- | --- | --- | --- |
| **पूरा पृष्ठ अनुवाद / मूल** | **`अनुवाद / मूल`** (पृष्ठ/लिंक) | `Alt+P` / macOS `Option+P` | बिना चयन के; कैश रखते हुए `0ms` में मूल पाठ लौटाने के लिए दोबारा दबाएँ |
| **चयनित पाठ का अनुवाद** | **`चयनित पाठ का अनुवाद करें`** | `Alt+T` / macOS `Option+T` | खींचने योग्य पॉपओवर खोलता है (**बंद करें** या `Esc`) |
| **चयनित पाठ सुनें** | **`चयनित पाठ सुनें`** | `Alt+S` / macOS `Option+S` | **पाठ वाचन** टैब में OpenAI `/v1/audio/speech` सक्षम होना आवश्यक; नीचे-दाएँ बार या `Esc` से रोकें |

- **सेटिंग्स और उपयोग**: टूलबार आइकन से लक्ष्य भाषा, त्वरित/अध्ययन मोड, पृष्ठ और चयन शॉर्टकट, कैश साफ़ करना और 7-दिवसीय टोकन आँकड़े प्रबंधित करें।

अंतर्निर्मित सुरक्षा: गद्य ब्लॉक, `dt`/`summary`/`caption`/`legend`, छोटे शीर्षक व `th` (अक्षरों सहित 2+ वर्ण), सामान्य तालिकाएँ (फ़ाइल-ट्री/ग्रिड/सापेक्ष समय को छोड़कर), SPA लीफ़ `div`/`span`/`article`/`section` (12+ वर्ण), Hacker News शीर्षक, मिश्रित कंटेनर, ओपन Shadow DOM और यथास्थान पाठ परिवर्तन (`characterData`) का समर्थन। लेआउट सुरक्षित रखने व टोकन बचाने के लिए ब्रेडक्रम्ब और पृष्ठ-सूची/साइडबार आउटलाइन नेविगेशन को डिफ़ॉल्ट रूप से अनुवादित करता है (रूढ़िवादी पहचान, कोई टॉगल नहीं), जबकि दृश्य पाठ वाले बटनों (बटन-शैली क्रियाओं सहित) का भी अनुवाद करता है और संरक्षित ब्रांड/उत्पाद शब्दों को यथावत स्लॉट में रखता है, जबकि हेडर/बैनर क्रोम, हेडर/फ़ुटर `<nav>` नेविगेशन, पेजिनेशन, मेनू/टूलबार, केवल-आइकन बटन, टैब/टैबलिस्ट, कोड, SVG, छिपे नोड्स और समान भाषा के पैराग्राफ़ जानबूझकर छोड़े जाते हैं; `3000` वर्णों से अधिक पाठ को वाक्य सीमाओं (देवनागरी `।` सहित) पर बिना हानि बाँटा जाता है। घातक त्रुटियाँ (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`, `PERMISSION_REQUIRED`) प्लेन-टेक्स्ट बैनर दिखाती हैं और लंबित बैच तुरंत रोक देती हैं; अस्थायी त्रुटियाँ (`TIMEOUT`, `RATE_LIMITED`) पहले से अनूदित पैराग्राफ़ बदले बिना सूचना दिखाती हैं।

## कैटलॉग ऑडिट और ऑटोमेशन

```bash
bun run check:models
bun run check:models -- --offline
```

ऑटोमेशन: [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), [`.github/workflows/release.yml`](.github/workflows/release.yml)।

## पैकेजिंग, लिंट और परीक्षण

```bash
bun run check                         # Biome लिंट और फ़ॉर्मेट जाँच
bun run check:models -- --offline     # @earendil-works/pi-ai के साथ कैटलॉग समन्वय सत्यापित करें
bun test                              # पूर्ण ऑफ़लाइन सूट + Headless Chrome CDP सत्यापन
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # वैकल्पिक वास्तविक अपस्ट्रीम परीक्षण (PI_LIVE_API_KEY आवश्यक)
bun run build:all                     # dist/{chrome,edge,firefox,safari}/ बिल्ड करें
bun run build:safari:app -- --build   # केवल macOS + Xcode: Safari macOS ऐप बनाएँ और बिल्ड करें
bun run release:all                   # सभी 4 लक्ष्य ZIP पैकेज करें (release:chrome|edge|firefox|safari)
bun run qa:firefox                    # एकबारगी Docker QA: Headless Firefox E2E
bun run qa:edge                       # एकबारगी Docker QA: Headless Edge CDP
# वैकल्पिक: रिमोट Docker होस्ट पर ऑफ़लोड करें
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
```

## दस्तावेज़

- [आर्किटेक्चर](docs/ARCHITECTURE.md)
- [रोडमैप](docs/ROADMAP.md)
- [परिवर्तन लॉग](CHANGELOG.md)
- [गोपनीयता नीति](PRIVACY.md)
- [योगदान गाइड](CONTRIBUTING.md)
- [सुरक्षा नीति](SECURITY.md)
- [लोगो और आइकन विनिर्देश](assets/logo/README.md)

## लाइसेंस

[MIT License](LICENSE) के तहत वितरित।
