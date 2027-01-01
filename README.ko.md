<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation 로고" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>로컬 데몬이 필요 없는 개인정보 보호 중심 Chrome / Edge / Firefox / Safari(macOS) MV3 번역문 전용 웹 번역 확장 프로그램</strong><br />
  <code>@earendil-works/pi-ai</code> 직접 내장 · 39+ 공식 공급자 · 최소 사고 단계 강제 · 원본 레이아웃 유지 및 0ms 복원
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome, Edge, Firefox 및 Safari(macOS) MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8개 언어 지원" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | 한국어 | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## 미리보기

| 번역문 전용 웹 읽기 | 학습 모드·추가 질문·음성 읽기 |
| :---: | :---: |
| ![번역문 전용 웹 읽기 미리보기](assets/screenshots/translation-preview.png) | ![학습 모드 카드·사이드 추가 질문 채팅 및 음성 읽기 표시줄](assets/screenshots/study-popover-en.png) |

| 6탭 설정 페이지 · 모델 | 최근 7일 토큰 사용량 |
| :---: | :---: |
| ![Pi Browser Translation 설정 페이지](assets/screenshots/options-en.png) | ![로컬 최근 7일 토큰 사용량 통계](assets/screenshots/options-usage-en.png) |

<details>
<summary>추가 설정 화면 보기: 번역 환경·음성 읽기(TTS)·사용자 지정 단축키</summary>

| 번역 환경(오프라인 사전·사이트별 자동 번역) | 음성 읽기(TTS) |
| :---: | :---: |
| ![오프라인 사전과 사이트별 자동 번역이 포함된 번역 환경 탭](assets/screenshots/options-prefs-en.png) | ![음성 읽기 TTS 설정 탭](assets/screenshots/options-tts-en.png) |

| 사용자 지정 단축키 |
| :---: |
| ![사용자 지정 단축키 설정 탭](assets/screenshots/options-shortcuts-en.png) |

</details>

## 주요 기능

- **로컬 데몬 완전 불필요**: 로컬 HTTP 브리지, `pi` CLI, 상주 데몬 없이 확장 프로그램의 MV3 백그라운드(Chrome·Edge·Safari는 Service Worker, Firefox는 모듈 백그라운드 스크립트)가 브라우저 호환 `@earendil-works/pi-ai` 패키지를 직접 번들해 실행합니다.
- **내장 오프라인 사전 및 탐색 영역 번역**: 내장 영어→중국어 간체 사전(검수된 79,900+ 항목, `；` 구분자 없이 항목당 하나의 간결한 번역, 엄격한 단일 단어 일치, 런타임 표제어 추출 없음, 일반 복수형과 활용형 포함, 설정에서 기본 활성화)이 캐시·네트워크보다 먼저 독립된 영어 단어를 치환하며 캐시 쓰기나 토큰을 소비하지 않습니다. 일치하지 않는 텍스트는 설정된 AI로 번역됩니다. 브레드크럼과 페이지 내 목차/사이드바 개요 탐색은 기본으로 번역되며(보수적 감지, 설정 토글 없음), 텍스트가 있는 버튼은 기본으로 번역하고 Docker, Docker Hub, Docker Desktop, Kubernetes, GitHub, OpenAI, Anthropic, Linux, macOS, sbx, pi 등 브랜드/제품명은 원문을 유지하며, 헤더/푸터 메인 내비게이션·페이지네이션·메뉴·툴바·아이콘 전용 컨트롤은 계속 건너뜁니다.
- **공식 `@earendil-works/pi-ai` 카탈로그 동기화 및 온디맨드 조회**: 브라우저 호환 API 키 기반 채팅 공급자(**39개 내장 공급자 / 1,400+ 모델**)와 `custom-openai` / `custom-anthropic` / `custom-google`(Ollama, LM Studio, 자체 게이트웨이)을 지원합니다. `최신 모델 불러오기`로 `/models`를 요청하고 신규 모델을 상단에 표시해 로컬에 캐시합니다.
- **간결한 6탭 설정 및 커스텀 드롭다운**: `모델 설정` / `번역 환경` / `음성 읽기` / `단축키` / `사용량` / `사용 및 개인정보` 구성. 공급자·모델·대상 언어에 네이티브 `<select>` 대신 커스텀 드롭다운을 사용하며 연결 테스트, 섹션별 미저장 변경 보호(탭 점 표시, 미저장 배지, `변경 취소`, `beforeunload` 경고), 명시적 모델 선택(무음 대체 없음)을 제공합니다.
- **사이트별 자동 번역·툴바 배지·중지 가능한 진행 표시줄**: **번역 환경**에서 **항상 자동 번역** 및 **자동 번역 안 함** 도메인 목록을 관리합니다(서브도메인 일치, 제외 우선, 즉시 저장·다음 페이지 로드부터 적용, 수동 작업 무영향). 툴바 아이콘 배지는 탭별 상태(`…` 번역 중 / `✓` 완료 / `!` 오류)를 표시하며, 우하단 진행 표시줄의 **중지**를 누르면 이미 번역된 내용을 유지한 채 중단하고 다음 전환 시 남은 단락을 이어서 번역합니다.
- **최소 사고 수준 강제**: 내장 모델은 `clampThinkingLevel(model, "off")`로 최소 사고 단계에 고정되며, 사용자 지정/미수록 모델은 프로토콜별 사고 비활성화 옵션을 제공합니다.
- **비파괴 번역문 전용 모드 + 인라인 스타일 보존**: 일반 DOM과 오픈 Shadow DOM에서 원본 노드를 이동·삭제하지 않고 `em` 여백, 표 패딩, CJK 타이포그래피 가드레일 및 인라인 요소(`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`)를 보존하며 0ms 만에 원문으로 복원합니다.
- **선택 번역(빠른/학습 모드, 드래그·크기 조절 팝오버)**: 빈 공간/링크 우클릭에는 **번역 / 원문**, 텍스트 선택 시에는 **선택한 텍스트 번역**(읽기 활성화 시 **선택한 텍스트 읽기**도 표시)을 제공합니다. **빠른 번역**과 **학습 모드**(균형 잡힌 학습 카드: 단어는 발음·품사/원형 힌트·핵심 의미 1–2개·이중언어 예문 2개·연어·유의/관련어 및 필요 시 어원/용법, 문장은 구조·핵심 표현·용법 메모를 안정적으로 제공하며 간단한 항목도 번역문만 남기지 않음)를 전환할 수 있습니다. 일반 텍스트 팝오버는 기본 최대 너비 480px / 높이 65vh의 단일 흰색 둥근 카드(부드러운 그림자)로 열리며 **제목 표시줄을 드래그해 이동**(뷰포트 내 제한, `loading` → `ready` 위치 유지)하고 보이지 않는 조작 영역과 크기 조절 커서로 **네 변과 모서리에서 크기 조절**(표시 핸들 없음, 크기 기억)할 수 있으며, 외부 클릭으로 닫히지 않고 헤더의 **×** 버튼 또는 `Esc`로 닫힙니다(복사·긴 텍스트 분할·전체 페이지 토글과 독립 동작). 음성 읽기가 설정되면 카드 안에서 원문만 재생/중지할 수 있고 학습 카드는 사전형 레이아웃(라벨/값 행, 인용형 이중언어 예문, 불릿 의미, 칩 형태의 연어·관련어)을 사용합니다. 학습 모드의 **이어서 질문** 버튼은 카드 옆에 독립 스크롤 사이드 채팅창을 엽니다(기본 너비 약 420px 기억, 짧은 카드에서도 최소 60% 화면 높이 확보, 모든 변과 모서리 크기 조절 유지: 왼쪽은 카드 너비·오른쪽은 채팅 너비·위아래는 높이·모서리는 양축 조절 및 반대편 고정. 입력창은 하단 고정, 열리면 12px 간격의 독립된 흰색 둥근 카드 2개로 전환되며 창 너비 ≤920px에서는 단일 흰색 둥근 카드의 전체 너비 전환 보기로 동작, 카드당 최근 3턴 유지). 후속 질문에서는 필요 시 모델이 `web_search` 도구를 호출해 API 키가 필요 없는 공개 검색 백엔드(Tavily 키리스 모드, TinyFish 키리스 MCP, Firecrawl 키리스 클라우드, DuckDuckGo HTML 폴백)를 사용합니다. 채팅창은 생각/검색(현재 검색어 포함)/답변 작성 상태를 실시간 스트리밍하고 안전한 경량 Markdown(단락·목록·굵게·인라인 코드·코드 블록·인용)으로 답변을 렌더링하며, 접을 수 있는 검색 과정 카드(검색어와 결과 수)와 기본 접힘 출처 섹션(검증된 http/https 링크를 새 탭으로 여는 카드)을 표시하고 검색 결과를 신뢰할 수 없는 컨텍스트로 처리하며 실패 시 재시도와 함께 명시적으로 표시합니다. 팝오버·채팅·읽기/진행 막대·설정 화면에는 절제된 페이드/슬라이드 진입과 상호작용 모션, 정돈된 그림자와 호버 피드백을 적용했습니다(`prefers-reduced-motion` 활성화 시 모든 모션 비활성화).
- **독립 선택 읽기(TTS)**: 전용 **음성 읽기** 탭에서 임의의 OpenAI `/v1/audio/speech` 클라우드/로컬 서버를 지원하며(OS·브라우저 `speechSynthesis` 미사용), 현재 모델 URL/Key 복사, 고정 재생 속도 프리셋(`0.75× / 1.0× / 1.25× / 1.5×`, 기본 `1.0×`, 속도별 캐시 분리, 미지원 시 `1.0×` 자동 폴백 없이 오류 표시), **음성 테스트**, Web Audio(`AudioContext`) 메모리 재생, 150개 IndexedDB 오디오 캐시, 우클릭 **선택한 텍스트 읽기**(최대 2,000자), 우하단 상태/중지 바를 제공합니다.
- **사용자 지정 단축키**: 전용 **단축키** 탭에서 **전체 페이지 번역 / 원문**(기본 `Alt+P` / macOS `Option+P`, 선택 불필요), **선택한 텍스트 번역**(기본 `Alt+T` / macOS `Option+T`), **선택한 텍스트 읽기**(기본 `Alt+S` / macOS `Option+S`)를 설정 화면에서 직접 기록해 읽기 활성화 시 브라우저 하위 메뉴를 우회할 수 있습니다. 물리 `e.code` 매칭(macOS `Option` 호환), 입력란/편집기 및(선택 기능의) 빈 선택 자동 무시, 3개 항목 중복 차단 및 플랫폼별 브라우저/OS 예약 키 차단(`Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`, `F5/F11/F12`, `Alt+F4` 등)을 지원합니다.
- **최근 7일 로컬 토큰 사용량 통계**: 전용 `사용량` 탭에서 실제 번역 요청의 토큰 소비량(총합, 입력, 출력, 요청 수, 프롬프트 캐시 읽기 메모, 일별 추이 막대)을 확장 프로그램 로컬 저장소(`storage.local`)에만 저장·표시하며 원클릭 초기화가 가능합니다(캐시 적중 0, 연결 테스트 제외).
- **병렬 스트리밍·영구 캐시·경량 번들**: 메모리 `LRUCache(2000)` + 5,000건 IndexedDB 영구 캐시(`provider + model + baseUrl + targetLang + text` 격리), 중복 요청 병합, `Semaphore(4)`, 뷰포트 우선 배치, JSONL 스트리밍, 증분 Mutation 스캔, 백그라운드 설정 캐시에 더해 엄격한 경량 번들 한도를 적용합니다(`content.js < 100 KB` 압축 IIFE, 활성 로캘 문구와 팝오버 CSS는 `GET_CONTENT_COPY`로 지연 전달; `options.js < 260 KB` 경량 카탈로그 스냅샷 및 지연 언어 청크, 기존 1.24 MB).
- **8개 언어 전체 현지화 및 보안 설계**: `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi` 지원. API 키는 브라우저 로컬에만 저장되고 오류에서 자동 마스킹되며, 모든 번역 및 팝오버는 `textContent`로만 렌더링됩니다(`innerHTML` 제로). 자세한 내용은 [PRIVACY.md](PRIVACY.md) 참고.

## 빠른 시작

### 방법 A: GitHub Releases 설치

1. [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases)에서 브라우저에 맞는 패키지를 다운로드합니다:
   - **Chrome / Edge**(Brave, Arc, Vivaldi 등 Chromium 기반 브라우저 포함): `pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox (`>= 140`)**: `pi-browser-translation-firefox-v*.zip`
   - **Safari(macOS)**: `pi-browser-translation-safari-v*.zip`(App Store Connect 또는 `safari-web-extension-converter`용 Web Extension 소스)
2. **Chrome / Edge**: `chrome://extensions/` 또는 `edge://extensions/`를 열고 **개발자 모드**를 켠 뒤 **압축해제된 확장 프로그램을 로드합니다**를 눌러 압축을 푼 폴더를 선택합니다.
3. **Firefox**: `about:debugging#/runtime/this-firefox`를 열고 **임시 부가 기능 로드…**를 눌러 압축을 푼 폴더의 `manifest.json`을 선택합니다. Mozilla AMO의 영구 설치는 서명된 빌드가 필요합니다. 호스트 권한이 없으면 설정 페이지 상단 배너에서 **웹사이트 접근 권한 허용**을 클릭하세요.
4. **Safari(macOS)**: Xcode로 Safari Web Extension을 빌드하거나 변환한 뒤(방법 B 참고), Safari에서 **개발 → 서명되지 않은 확장 프로그램 허용**을 켜고 생성된 앱을 실행한 다음 **Safari 설정 → 확장 프로그램**에서 웹사이트 접근을 허용합니다.

### 방법 B: 소스에서 빌드

필수 환경: [Bun](https://bun.sh/) `>= 1.2.0` (Safari 앱 패키징에는 macOS와 Xcode 필요)

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # 또는 build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # macOS + Xcode 전용
```

1. **Chrome / Edge**: `chrome://extensions/` 또는 `edge://extensions/`에서 **개발자 모드**를 켜고 **압축해제된 확장 프로그램을 로드합니다**를 눌러 `dist/chrome/` 또는 `dist/edge/`를 선택합니다.
2. **Firefox (`>= 140`)**: `about:debugging#/runtime/this-firefox`에서 **임시 부가 기능 로드…**를 눌러 `dist/firefox/manifest.json`을 선택합니다. 호스트 권한이 없으면 설정 페이지에서 **웹사이트 접근 권한 허용**을 클릭하세요.
3. **Safari(macOS)**: `bun run build:safari && bun run build:safari:app -- --build`를 실행하고, Safari에서 **개발 → 서명되지 않은 확장 프로그램 허용**을 켠 뒤 `dist/safari-app/`에 생성된 앱을 열고 **Safari 설정 → 확장 프로그램**에서 웹사이트 접근을 허용합니다.
4. 재빌드 후에는 확장 프로그램을 새로고침하고 **열려 있는 대상 탭도 새로고침**하세요.

### AI 모델 설정

1. 브라우저 툴바의 **Pi Browser Translation** 아이콘을 눌러 설정 페이지(`모델 설정` / `번역 환경` / `음성 읽기` / `단축키` / `사용량` / `사용 및 개인정보`)를 엽니다.
2. 공급자와 모델을 선택하고(`최신 모델 불러오기`로 신규·로컬 모델 조회 가능) API 키를 입력합니다(로컬 커스텀 및 OpenRouter 공개 목록은 비워둘 수 있음).
3. `연결 테스트`로 지연 시간과 최소 사고 단계를 확인한 뒤 `설정 저장`을 클릭합니다.

## 일상 사용법

| 기능 | 우클릭 메뉴 | 기본 단축키 | 설명 |
| --- | --- | --- | --- |
| **전체 페이지 번역 / 원문** | **`번역 / 원문`** (빈 공간/링크) | `Alt+P` / macOS `Option+P` | 선택 불필요. 다시 실행하면 캐시를 유지한 채 0ms 복원 |
| **선택한 텍스트 번역** | **`선택한 텍스트 번역`** | `Alt+T` / macOS `Option+T` | 드래그 가능한 팝오버 표시(헤더 **`×`** 또는 `Esc`로 닫기) |
| **선택한 텍스트 읽기** | **`선택한 텍스트 읽기`** | `Alt+S` / macOS `Option+S` | **음성 읽기** 탭에서 OpenAI `/v1/audio/speech` 설정 시 사용 가능. 우하단 바 또는 `Esc`로 중지 |

- **설정 및 사용량**: 툴바 아이콘으로 설정을 열어 대상 언어, 빠른/학습 모드, 페이지·선택 단축키, 캐시 비우기, 7일 토큰 사용량을 관리합니다.

내장 보호: 본문 요소, `dt`/`summary`/`caption`/`legend`, 짧은 제목·표 헤더(문자 포함 2자 이상), 일반 표(파일 트리·그리드·상대 시간 제외), SPA 리프 `div`/`span`/`article`/`section`(12자 이상), Hacker News 제목, 혼합 컨테이너, 오픈 Shadow DOM, 제자리 텍스트 변경(`characterData`)을 지원합니다. 레이아웃 보존과 토큰 절약을 위해 브레드크럼과 페이지 내 목차/사이드바 개요 탐색은 기본으로 번역하며(보수적 감지, 설정 토글 없음), 헤더/배너 영역, 헤더/푸터 `<nav>` 내비게이션, 페이지네이션, 메뉴/툴바, 아이콘 전용 버튼, 탭/탭 목록은 건너뛰면서 텍스트가 있는 버튼(버튼형 작업 포함)도 번역하고 보호된 브랜드/제품명은 원문 그대로 유지하며, 코드·SVG·숨김 요소·동일 언어 문단은 의도적으로 건너뛰며 3,000자 초과는 문장 경계에서 무손실 분할합니다. 치명적 오류(`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`, `PERMISSION_REQUIRED`) 시 배너와 함께 대기열을 즉시 중지하며, 일시적 오류(`TIMEOUT`, `RATE_LIMITED`)는 이미 번역된 문단을 방해하지 않고 알림만 표시합니다.

## 카탈로그 점검 및 자동화

```bash
bun run check:models
bun run check:models -- --offline
```

워크플로: [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), [`.github/workflows/release.yml`](.github/workflows/release.yml).

## 패키징, 린트 및 테스트

```bash
bun run check                         # Biome 린트 및 포맷 검사
bun run check:models -- --offline     # @earendil-works/pi-ai 카탈로그 동기화 검증
bun test                              # 전체 오프라인 테스트 + Headless Chrome CDP 검증
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # 선택적 실제 업스트림 테스트(PI_LIVE_API_KEY 필요)
bun run build:all                     # dist/{chrome,edge,firefox,safari}/ 빌드
bun run build:safari:app -- --build   # macOS + Xcode 전용: Safari macOS 앱 생성 및 빌드
bun run release:all                   # 4개 대상 ZIP 모두 패키징(release:chrome|edge|firefox|safari)
bun run qa:firefox                    # 일회용 Docker QA: Headless Firefox E2E
bun run qa:edge                       # 일회용 Docker QA: Headless Edge CDP
# 선택 사항: 원격 Docker 호스트로 오프로드
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
```

## 문서

- [아키텍처](docs/ARCHITECTURE.md)
- [로드맵](docs/ROADMAP.md)
- [변경 로그](CHANGELOG.md)
- [개인정보 처리방침](PRIVACY.md)
- [기여 가이드](CONTRIBUTING.md)
- [보안 정책](SECURITY.md)
- [로고 및 아이콘 규격](assets/logo/README.md)

## 라이선스

[MIT License](LICENSE)에 따라 배포됩니다.
