<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation लोगो" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>बिना किसी स्थानीय डेमन के, गोपनीयता-प्रथम Chrome MV3 केवल-अनुवाद वेब एक्सटेंशन</strong><br />
  सीधे <code>@earendil-works/pi-ai</code> द्वारा संचालित · 39+ आधिकारिक प्रदाता · न्यूनतम थिंकिंग स्तर · मूल शैली सुरक्षित और 0ms में वापसी
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 भाषाएँ" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | हिन्दी
</p>

---

## झलक

| केवल-अनुवाद वेब पठन | सरल एकल-कॉलम सेटिंग्स |
| :---: | :---: |
| ![वेब अनुवाद झलक](assets/screenshots/bilingual-preview.png) | ![Pi Browser Translation सेटिंग्स पृष्ठ](assets/screenshots/options-en.png) |

## मुख्य विशेषताएँ

- **शून्य स्थानीय डेमन**: किसी स्थानीय HTTP ब्रिज, `pi` CLI या बैकग्राउंड सेवा की आवश्यकता नहीं। Chrome MV3 Service Worker सीधे `@earendil-works/pi-ai` के ब्राउज़र-संगत पैकेज बंडल करता है।
- **पूर्ण आधिकारिक `@earendil-works/pi-ai` कैटलॉग + ऑन-डिमांड खोज**: **39 अंतर्निर्मित प्रदाता / 1,400+ चैट मॉडल** और `custom-openai`, `custom-anthropic`, `custom-google` (Ollama, LM Studio, सेल्फ़-होस्टेड गेटवे) समर्थित। नए मॉडल देखने और स्थानीय रूप से कैश करने के लिए **मॉडल लाएँ** पर क्लिक करें।
- **सरल 4-टैब सेटिंग्स और कस्टम ड्रॉपडाउन**: `मॉडल` / `प्राथमिकताएँ` / `उपयोग` / `गाइड और गोपनीयता`। प्रदाता, मॉडल और लक्ष्य भाषा के लिए बिना नेटिव `<select>` के सुलभ कस्टम ड्रॉपडाउन, कनेक्शन परीक्षण, अनसहेजे बदलाव का संकेत और स्पष्ट मॉडल चयन (कोई साइलेंट फ़ॉलबैक नहीं)।
- **न्यूनतम थिंकिंग स्तर**: अंतर्निर्मित मॉडल `clampThinkingLevel(model, "off")` का उपयोग करते हैं; कस्टम/असूचीबद्ध मॉडल के लिए थिंकिंग बंद करने का स्पष्ट प्रोटोकॉल चयन उपलब्ध है।
- **गैर-विनाशकारी केवल-अनुवाद मोड + इनलाइन शैली सुरक्षा**: सामान्य DOM और ओपन Shadow DOM में मूल नोड्स को हटाए बिना `em` मार्जिन, तालिका पैडिंग, CJK टाइपोग्राफ़ी और इनलाइन तत्व (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`) सुरक्षित रखता है, और 0ms में मूल पृष्ठ वापस लाता है।
- **राइट-क्लिक चयन अनुवाद (बिना सबमेनू)**: खाली स्थान/लिंक पर केवल **अनुवाद / मूल** दिखता है, और पाठ चुनने पर केवल **चयनित पाठ का अनुवाद करें**। चयन के पास एक हल्का सादा-पाठ पॉपओवर खुलता है (कॉपी, बंद, `Esc`/बाहर क्लिक से बंद, लंबे पाठ का विभाजन), जो पूर्ण-पृष्ठ टॉगल से स्वतंत्र चलता है।
- **पिछले 7 दिनों का स्थानीय टोकन उपयोग**: समर्पित **उपयोग** टैब में वास्तविक अनुवाद अनुरोधों की 7-दिवसीय खपत (कुल, इनपुट, आउटपुट, अनुरोध, प्रॉम्प्ट कैश रीड नोट और दैनिक बार) केवल `chrome.storage.local` में सहेजी जाती है और एक क्लिक में रीसेट होती है (कैश हिट = 0, कनेक्शन परीक्षण शामिल नहीं)।
- **समवर्ती स्ट्रीमिंग, स्थायी कैश और हल्का बंडल**: मेमोरी `LRUCache(2000)` + 5,000-प्रविष्टि IndexedDB कैश (`प्रदाता + मॉडल + URL + भाषा + पाठ` द्वारा पृथक), इन-फ़्लाइट डिडुप्लिकेशन, `Semaphore(4)`, व्यूपोर्ट प्राथमिकता, JSONL स्ट्रीमिंग, इंक्रीमेंटल Mutation स्कैन, कॉन्फ़िग मेमोरी कैश और हल्का `options.js` कैटलॉग स्नैपशॉट (~320 KB)।
- **8-भाषा पूर्ण स्थानीयकरण और गोपनीयता**: `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi` में पूर्ण समर्थन। API कुंजियाँ केवल स्थानीय ब्राउज़र में रहती हैं और त्रुटियों में छिपाई जाती हैं; सभी अनुवाद व पॉपओवर केवल `textContent` से रेंडर होते हैं (शून्य `innerHTML`)। देखें [PRIVACY.md](PRIVACY.md)।

## त्वरित शुरुआत

### विकल्प A: GitHub Releases से इंस्टॉल करें

1. [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) से नवीनतम `pi-browser-translation-chrome-v*.zip` डाउनलोड कर अनज़िप करें।
2. `chrome://extensions/` खोलें और **डेवलपर मोड** चालू करें।
3. **Load unpacked** पर क्लिक कर निकाला गया फ़ोल्डर चुनें।

### विकल्प B: सोर्स से बिल्ड करें

आवश्यकता: [Bun](https://bun.sh/) `>= 1.2.0`

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

1. `chrome://extensions/` खोलकर **डेवलपर मोड** चालू करें।
2. **Load unpacked** पर क्लिक कर `dist/chrome/` चुनें।
3. रीबिल्ड के बाद एक्सटेंशन रीफ़्रेश करें और **खुले टैब पुनः लोड करें**।

## दैनिक उपयोग

- **पूरा पृष्ठ**: खाली स्थान या लिंक पर राइट-क्लिक करें → **`अनुवाद / मूल`** (फिर से क्लिक करने पर कैश रखते हुए 0ms में मूल पाठ)।
- **चयनित पाठ**: किसी शब्द या अनुच्छेद को चुनकर राइट-क्लिक करें → **`चयनित पाठ का अनुवाद करें`**।
- **सेटिंग्स और उपयोग**: टूलबार आइकन पर क्लिक कर लक्ष्य भाषा ड्रॉपडाउन, कैश साफ़ करना और 7-दिवसीय टोकन आँकड़े प्रबंधित करें।

अंतर्निर्मित सुरक्षा: गद्य ब्लॉक, `dt`/`summary`/`caption`/`legend`, छोटे शीर्षक व `th` (अक्षरों सहित 2+ वर्ण), सामान्य तालिकाएँ (फ़ाइल-ट्री/ग्रिड/सापेक्ष समय को छोड़कर), SPA लीफ़ `div`/`span`/`article`/`section` (12+ वर्ण), Hacker News शीर्षक, मिश्रित कंटेनर, ओपन Shadow DOM और यथास्थान पाठ परिवर्तन (`characterData`) का समर्थन। कोड, SVG, छिपे नोड्स और समान भाषा के पैराग्राफ़ छोड़े जाते हैं; `3000` वर्णों से अधिक पाठ को वाक्य सीमाओं (देवनागरी `।` सहित) पर बिना हानि बाँटा जाता है।

## कैटलॉग ऑडिट और ऑटोमेशन

```bash
bun run check:models
bun run check:models -- --offline
```

ऑटोमेशन: [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), [`.github/workflows/release.yml`](.github/workflows/release.yml)।

## पैकेजिंग, लिंट और परीक्षण

```bash
bun run check
bun test
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live
bun run release:chrome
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
