<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Логотип Pi Browser Translation" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>Приватное расширение Chrome MV3 для перевода веб-страниц (только перевод) без локального демона</strong><br />
  Напрямую на <code>@earendil-works/pi-ai</code> · 39+ официальных провайдеров · минимальный уровень рассуждения · возврат к оригиналу за 0ms
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 языков" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | Русский | <a href="README.hi.md">हिन्दी</a>
</p>

---

## Предпросмотр

| Чтение только перевода | Минималистичные настройки |
| :---: | :---: |
| ![Предпросмотр перевода веб-страницы](assets/screenshots/bilingual-preview.png) | ![Страница настроек Pi Browser Translation](assets/screenshots/options-en.png) |

## Основные возможности

- **Без локального демона**: не требуются локальный HTTP-прокси, `pi` CLI или фоновые службы. Service Worker Chrome MV3 напрямую включает браузерные пакеты `@earendil-works/pi-ai`.
- **Полный официальный каталог `@earendil-works/pi-ai` + загрузка по запросу**: автоматически синхронизирует **39 встроенных провайдеров / 1 400+ чат-моделей** и поддерживает `custom-openai`, `custom-anthropic`, `custom-google` (Ollama, LM Studio, свои шлюзы). Кнопка **Загрузить модели** запрашивает `/models`, выделяет новые модели сверху и кэширует результат локально.
- **Лаконичные настройки (4 вкладки) и кастомные выпадающие списки**: `Модель` / `Настройки` / `Расход` / `Справка и приватность`. Ни одного нативного `<select>` — провайдер, модель и целевой язык выбираются через доступные кастомные списки с проверкой соединения, индикатором несохранённых изменений и явным выбором модели (без скрытой подмены).
- **Минимальный уровень рассуждения**: встроенные модели ограничиваются через `clampThinkingLevel(model, "off")`, а для кастомных/новых моделей доступен явный выбор протокола отключения рассуждения.
- **Неразрушающий режим «только перевод» + сохранение строчных стилей**: заменяет видимый текст в обычном DOM и открытых Shadow DOM без удаления исходных узлов, сохраняя отступы `em`, таблицы, типографику CJK и строчные элементы (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`), с мгновенным возвратом оригинала за 0ms.
- **Перевод выделения из контекстного меню (без подменю)**: правый клик по странице/ссылке показывает только **Перевести / Оригинал**, а при выделении текста — только **Перевести выделенный текст**. Рядом с выделением открывается лёгкое текстовое окно (Копировать, Закрыть, `Esc`/клик вне окна, разбиение длинного текста), работающее независимо от перевода всей страницы.
- **Локальная статистика токенов за 7 дней**: отдельная вкладка **Расход** отображает скользящую статистику за 7 дней (всего токенов, вход, выход, запросы, чтение из кэша промптов, полосы по дням) только в `chrome.storage.local` со сбросом в один клик (попадания в кэш = 0, проверки подключения исключены).
- **Потоковый перевод, постоянный кэш и облегчённый бандл**: `LRUCache(2000)` + IndexedDB на 5 000 записей (изоляция по `провайдер + модель + URL + язык + текст`), дедупликация запросов, `Semaphore(4)`, приоритет видимой области, стриминг JSONL, инкрементальный MutationObserver, кэширование конфигурации и облегчённый снимок каталога `options.js` (~320 КБ).
- **8 языков и защита приватности**: полная локализация `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi`. API-ключи хранятся только локально и скрываются в ошибках; весь вывод идёт через `textContent` (ноль `innerHTML`). См. [PRIVACY.md](PRIVACY.md).

## Быстрый старт

### Вариант A: установка из GitHub Releases

1. Скачайте последний `pi-browser-translation-chrome-v*.zip` из [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) и распакуйте.
2. Откройте `chrome://extensions/` и включите **Режим разработчика**.
3. Нажмите **Загрузить распакованное расширение** и выберите папку.

### Вариант B: сборка из исходников

Требуется: [Bun](https://bun.sh/) `>= 1.2.0`

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

1. Откройте `chrome://extensions/` и включите **Режим разработчика**.
2. Нажмите **Загрузить распакованное расширение** и выберите `dist/chrome/`.
3. После пересборки обновите расширение и **перезагрузите открытые вкладки**.

## Ежедневное использование

- **Вся страница**: правый клик по странице → **`Перевести / Оригинал`** (повторное нажатие возвращает оригинал за 0ms).
- **Выделенный текст**: выделите слово или фрагмент, правый клик → **`Перевести выделенный текст`**.
- **Настройки и расход**: значок на панели инструментов открывает выбор целевого языка, очистку кэша и статистику токенов за 7 дней.

Встроенная защита: охватывает обычные блоки текста, `dt`/`summary`/`caption`/`legend`, короткие заголовки и `th` (от 2 символов с буквами), обычные таблицы (кроме сеток/деревьев файлов/дат), листовые `div`/`span`/`article`/`section` в SPA (от 12 символов), заголовки Hacker News, смешанные контейнеры, открытые Shadow DOM и обновления текста на месте (`characterData`). Пропускает код, SVG, скрытые элементы и абзацы на целевом языке; длиннее `3000` символов режет по границам предложений.

## Аудит каталога и автоматизация

```bash
bun run check:models
bun run check:models -- --offline
```

Включены [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml) и [`.github/workflows/release.yml`](.github/workflows/release.yml).

## Сборка, линтинг и тесты

```bash
bun run check
bun test
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live
bun run release:chrome
```

## Документация

- [Архитектура](docs/ARCHITECTURE.md)
- [Дорожная карта](docs/ROADMAP.md)
- [Журнал изменений](CHANGELOG.md)
- [Политика конфиденциальности](PRIVACY.md)
- [Руководство по вкладу](CONTRIBUTING.md)
- [Политика безопасности](SECURITY.md)
- [Спецификация логотипа](assets/logo/README.md)

## Лицензия

Распространяется по лицензии [MIT License](LICENSE).
