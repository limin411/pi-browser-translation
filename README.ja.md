<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Pi Browser Translation ロゴ" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>ローカル常駐サービス不要・プライバシー重視の Chrome / Edge / Firefox / Safari（macOS）MV3 訳文のみウェブ翻訳拡張機能</strong><br />
  <code>@earendil-works/pi-ai</code> 直接内蔵 · 39+ 公式プロバイダー · 最小思考レベル強制 · 元の組版を保ち 0ms で原文へ復元
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome・Edge・Firefox・Safari（macOS）MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 言語対応" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | 日本語 | <a href="README.ko.md">한국어</a> | <a href="README.fr.md">Français</a> | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## プレビュー

| 訳文のみのウェブ表示 | 学習モード・追加質問・読み上げ |
| :---: | :---: |
| ![訳文のみのウェブ表示プレビュー](assets/screenshots/translation-preview.png) | ![学習モードカード・追加質問チャットと読み上げバー](assets/screenshots/study-popover-en.png) |

| 6 タブ設定画面 · モデル設定 | 直近 7 日間のトークン使用量 |
| :---: | :---: |
| ![Pi Browser Translation 設定画面](assets/screenshots/options-en.png) | ![直近 7 日間のトークン使用量統計](assets/screenshots/options-usage-en.png) |

<details>
<summary>設定画面のスクリーンショットをさらに表示：翻訳設定・読み上げ（TTS）・カスタムショートカット</summary>

| 翻訳設定（オフライン辞書・サイト別自動翻訳） | 読み上げ（TTS） |
| :---: | :---: |
| ![オフライン辞書とサイト別自動翻訳を含む翻訳設定タブ](assets/screenshots/options-prefs-en.png) | ![読み上げ TTS 設定タブ](assets/screenshots/options-tts-en.png) |

| カスタムショートカット |
| :---: |
| ![カスタムショートカット設定タブ](assets/screenshots/options-shortcuts-en.png) |

</details>

## 主な機能

- **ローカルデーモン完全不要**：ローカル HTTP ブリッジや `pi` CLI、常駐プロセスは不要。拡張機能の MV3 バックグラウンド（Chrome / Edge / Safari は Service Worker、Firefox はモジュール式バックグラウンドスクリプト）がブラウザ互換の `@earendil-works/pi-ai` サブパッケージを直接バンドルして動作します。
- **組み込みオフライン辞書とナビゲーション翻訳**：組み込みの英語→簡体字中国語辞書（レビュー済み 79,900+ 語、各項目は `；` 区切りを使わない簡潔な単一訳語、厳密な単語一致、実行時レンマ化なし、一般的な複数形と活用形を収録、設定で既定オン）が、キャッシュやネットワークより先に独立した英単語を置換し、キャッシュ書き込みやトークン消費を行いません。一致しないテキストは設定済みの AI で翻訳されます。パンくずリストとページ内目次・サイドバー目次は既定で翻訳され（保守的な判定、設定トグルなし）、テキスト付きボタンは翻訳し、Docker、Docker Hub、Docker Desktop、Kubernetes、GitHub、OpenAI、Anthropic、Linux、macOS、sbx、pi などのブランド/製品名は原文のまま保持します。ヘッダー/フッターのメインナビ、ページネーション、メニュー、ツールバー、アイコンのみのコントロールは引き続きスキップされます。
- **公式 `@earendil-works/pi-ai` カタログ同期 + オンデマンド取得**：ブラウザ対応の API キー方式チャットプロバイダー（**39 内蔵プロバイダー / 1,400+ モデル**）に加え、`custom-openai` / `custom-anthropic` / `custom-google`（Ollama / LM Studio / セルフホストゲートウェイ）に対応。「最新モデルを取得」から `/models` を都度取得し、未収録モデルを上部に表示してローカル保存します。
- **シンプルな 6 タブ設定 & カスタムドロップダウン**：`モデル設定` / `翻訳設定` / `読み上げ` / `ショートカット` / `使用量` / `使い方とプライバシー` の 6 タブ構成。プロバイダー・モデル・翻訳先言語にネイティブ `<select>` を使わないカスタムドロップダウンを採用し、接続テスト・セクション別の未保存保護（タブのドット表示、未保存バッジ、`変更を破棄`、`beforeunload` 警告）・明示的モデル選択（サイレントフォールバックなし）を備えます。
- **サイト別自動翻訳・ツールバーバッジ・停止可能な進捗バー**：**翻訳設定** で **常に自動翻訳** と **自動翻訳しない** ドメイン一覧を管理できます（サブドメイン一致、除外優先、即時保存・次回読込で反映、手動操作は対象外）。ツールバーバッジにタブ別の状態（`…` 翻訳中 / `✓` 完了 / `!` エラー）を表示し、右下の進捗バーから **停止** すると翻訳済み部分を残したまま中断でき、次回切替で未翻訳部分から再開します。
- **最小思考レベル強制**：内蔵モデルは `clampThinkingLevel(model, "off")` で最小思考レベルへ自動制限。カスタム／未収録エンドポイントでは思考無効化プロトコルを明示選択できます。
- **非破壊の訳文のみモード + インライン書式保持**：通常 DOM とオープン Shadow DOM で元ノードを破壊せず、`em` 余白・表のパディング・CJK 組版補正・インライン要素（`<a>`、`<strong>`、`<code>`、`<br>`、`<svg>`）を保持したまま訳文のみを表示し、0ms で原文へ復元できます。
- **選択翻訳（クイック／学習モード、ドラッグ＆リサイズ可能ポップオーバー）**：空白／リンク上では **翻訳 / 原文**、テキスト選択時は **選択テキストを翻訳**（読み上げ有効時は **選択テキストを読み上げ** も表示）。**クイック翻訳** と **学習モード**（バランスの取れた学習カード：単語は発音・品詞／原形ヒント・主要語義 1〜2 個・バイリンガル例文 2 つ・連語・類義／関連語、必要に応じて語構成と用法；文は構文・重要表現・用法メモを安定提示し、簡単な語句も訳文だけに縮小しない）を切替可能。プレーンテキストポップオーバーは既定で最大幅 480px・高さ 65vh の単一白丸角カード（柔らかい影付き）として開き、**ヘッダーからドラッグ移動**（画面内に制限、`loading` → `ready` でも位置保持）および見えない操作領域とリサイズカーソルによる**全辺・四隅のドラッグリサイズ**（つまみ非表示、サイズ記憶）に対応し、外側クリックでは閉じずヘッダーの **×** ボタンまたは `Esc` で閉じます（コピー・長文分割・ページ全体トグルから独立動作）。読み上げ設定済みなら原文のみをカード内で再生／停止でき、学習カードは辞書風レイアウト（ラベル／値行、引用付き例文、箇条書き語義、チップ形式の連語・関連語）で表示されます。学習モードの **続けて質問** ボタンからカードの横に独立スクロールのサイドチャット欄を開けます（既定幅約 420px を記憶、短いカードでも画面高 60% 以上を確保、全辺・四隅でリサイズ可能：左端でカード幅・右端でチャット幅・上下端で高さ・四隅で両軸を調整し反対辺を固定。入力欄は下部固定で、展開時は 12px の隙間を空けた 2 枚の独立白丸角カードになり、ウィンドウ幅 920px 以下では単一白丸角カードの全幅切替表示。カードごとに直近 3 往復を保持）。フォローアップでは必要に応じてモデルが `web_search` ツールを呼び出し、API キー不要の公開検索バックエンド（Tavily キーレスモード、TinyFish キーレス MCP、Firecrawl キーレスクラウド、DuckDuckGo HTML フォールバック）を利用します。チャット欄は思考／検索（現在の検索クエリ付き）／回答作成の状態をライブ表示し、安全な軽量 Markdown（段落・箇条書き・太字・インラインコード・コードブロック・引用）で回答を描画、折りたたみ可能な検索過程カード（クエリと件数）と既定で閉じた出典セクション（検証済み http/https を新タブで開くカード）を表示し、検索結果を信頼できないコンテキストとして扱い、失敗時は再試行付きで明示します。ポップオーバー・チャット・読み上げ／進捗バー・設定画面には控えめなフェード／スライドと操作フィードバックのモーションを採用し、カードや入力欄の影とホバー質感も整えています（`prefers-reduced-motion` 有効時はすべてのモーションを停止）。
- **独立した選択読み上げ（TTS）**：専用の **読み上げ** タブで任意の OpenAI `/v1/audio/speech` 互換クラウド／ローカルサーバーに対応（OS・ブラウザの `speechSynthesis` 不使用）。現在のモデル URL/Key の反映、話速プリセット（`0.75× / 1.0× / 1.25× / 1.5×`、既定 `1.0×`、話速別にキャッシュ分離、非対応時は `1.0×` へ自動フォールバックせず明示エラー）、**音声を試聴**、Web Audio（`AudioContext`）によるメモリ内再生、150 件の IndexedDB 音声キャッシュ、右クリック **選択テキストを読み上げ**（最大 2,000 文字）、右下の停止バーを備えます。
- **カスタムショートカット**：専用の **ショートカット** タブで **ページ全体 翻訳 / 原文**（既定 `Alt+P` / macOS `Option+P`、選択不要）、**選択テキストを翻訳**（既定 `Alt+T` / macOS `Option+T`）、**選択テキストを読み上げ**（既定 `Alt+S` / macOS `Option+S`）をページ内録音でき、読み上げ有効時のブラウザーのサブメニューを回避できます。物理 `e.code` 一致（macOS `Option` 対応）、入力欄・エディタ内や（選択機能では）未選択時の自動スキップ、3 項目の重複チェック、OS・ブラウザ予約キーのプラットフォーム別ブロック（`Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`、`F5/F11/F12`、`Alt+F4` 等）を備えます。
- **直近 7 日間のローカル トークン使用量統計**：専用の `使用量` タブに、実際の翻訳リクエストの消費トークン（合計・入力・出力・回数・プロンプトキャッシュ読取メモ・日別バー）を拡張機能のローカルストレージ（`storage.local`）にのみ保存して表示し、ワンクリックでリセットできます（キャッシュヒットは 0、接続テストは除外）。
- **並列ストリーミング・永続キャッシュ・軽量バンドル**：メモリ `LRUCache(2000)` と 5,000 件の IndexedDB 永続キャッシュ（`provider + model + baseUrl + targetLang + text` 分離）、インフライト重複排除、`Semaphore(4)`、ビューポート優先バッチ、JSONL ストリーミング、差分 Mutation スキャン、設定メモリキャッシュに加え、軽量バンドル上限を強制しています（`content.js < 100 KB` 圧縮 IIFE、ロケール文言とポップオーバー CSS は `GET_CONTENT_COPY` 経由で遅延配信；`options.js < 260 KB` スリム化カタログと遅延言語チャンク、旧 1.24 MB）。
- **8 言語フルスタック対応 & プライバシー設計**：`zh-CN`・`zh-TW`・`en`・`ja`・`ko`・`fr`・`ru`・`hi` の全画面・メニュー・エラーを完全ローカライズ。API キーはブラウザ内のみに保存・自動マスクされ、すべての訳文やエラーは `textContent` のみで安全に描画します（`innerHTML` ゼロ）。詳細は [PRIVACY.md](PRIVACY.md)。

## クイックスタート

### 方法 A: GitHub Releases からインストール

1. [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) からお使いのブラウザー向けのパッケージをダウンロードします：
   - **Chrome / Edge**（Brave、Arc、Vivaldi などの Chromium 系ブラウザーを含む）: `pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox（`>= 140`）**: `pi-browser-translation-firefox-v*.zip`
   - **Safari（macOS）**: `pi-browser-translation-safari-v*.zip`（App Store Connect または `safari-web-extension-converter` 用の Web Extension ソース）
2. **Chrome / Edge**: `chrome://extensions/` または `edge://extensions/` を開き、「デベロッパー モード」を有効にして「パッケージ化されていない拡張機能を読み込む」から展開先フォルダを選択します。
3. **Firefox**: `about:debugging#/runtime/this-firefox` を開き、「一時的なアドオンを読み込む…」から展開先フォルダ内の `manifest.json` を選択します。Mozilla AMO の永続インストールには署名済みビルドが必要です。ホスト権限が不足している場合は、設定ページ上部のバナーで「ウェブサイトへのアクセスを許可」をクリックしてください。
4. **Safari（macOS）**: Xcode で Safari Web Extension をビルドまたは変換し（方法 B を参照）、Safari で「開発 → 署名なしの拡張機能を許可」を有効にし、生成されたアプリを実行して「Safari の設定 → 機能拡張」でウェブサイトへのアクセスを許可します。

### 方法 B: ソースからビルド

必要な環境：[Bun](https://bun.sh/) `>= 1.2.0`（Safari アプリのパッケージングには macOS と Xcode が必要）

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # または build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # macOS + Xcode のみ
```

1. **Chrome / Edge**: `chrome://extensions/` または `edge://extensions/` を開き、「デベロッパー モード」を有効にして「パッケージ化されていない拡張機能を読み込む」から `dist/chrome/` または `dist/edge/` を選択します。
2. **Firefox（`>= 140`）**: `about:debugging#/runtime/this-firefox` を開き、「一時的なアドオンを読み込む…」から `dist/firefox/manifest.json` を選択します。ホスト権限が不足している場合は、設定ページで「ウェブサイトへのアクセスを許可」をクリックしてください。
3. **Safari（macOS）**: `bun run build:safari && bun run build:safari:app -- --build` を実行し、Safari で「開発 → 署名なしの拡張機能を許可」を有効にして `dist/safari-app/` に生成されたアプリを開き、「Safari の設定 → 機能拡張」でウェブサイトへのアクセスを許可します。
4. 再ビルドや更新後は拡張機能を再読み込みし、**開いている対象タブもリロード**してください。

### AI モデルを設定

1. ブラウザーのツールバーにある **Pi Browser Translation** アイコンから設定ページ（`モデル設定` / `翻訳設定` / `読み上げ` / `ショートカット` / `使用量` / `使い方とプライバシー`）を開きます。
2. プロバイダーとモデルを選び（「最新モデルを取得」で最新・ローカルモデルも取得可）、API キーを入力します（ローカルカスタムや OpenRouter 公開一覧は空欄可）。
3. 「接続テスト」でレイテンシと最小思考レベルを確認し、「設定を保存」をクリックします。

## 使い方

| 操作 | 右クリックメニュー | 既定ショートカット | 説明 |
| --- | --- | --- | --- |
| **ページ全体 翻訳 / 原文** | **`翻訳 / 原文`**（空白・リンク） | `Alt+P` / macOS `Option+P` | 選択不要。再実行でキャッシュを保持したまま 0ms で復元 |
| **選択テキストを翻訳** | **`選択テキストを翻訳`** | `Alt+T` / macOS `Option+T` | ドラッグ可能なポップオーバーを表示（ヘッダーの **`×`** または `Esc` で閉じる） |
| **選択テキストを読み上げ** | **`選択テキストを読み上げ`** | `Alt+S` / macOS `Option+S` | **読み上げ** タブで OpenAI `/v1/audio/speech` を設定済みの場合に利用可。右下のバーまたは `Esc` で停止 |

- **設定と統計**：ツールバーアイコンから設定ページを開き、翻訳先言語・クイック/学習モード・ページ全体／選択ショートカット・キャッシュ消去・7 日間トークン使用量を管理できます。

内蔵保護：本文要素、`dt`/`summary`/`caption`/`legend`、短い見出し・表ヘッダー（文字を含み 2 文字以上）、通常テーブル（ファイルツリー・グリッド・相対時刻等を除外）、SPA リーフ `div`/`span`/`article`/`section`（12 文字以上）、Hacker News 見出し、混在コンテナ、オープン Shadow DOM、テキスト原地更新（`characterData`）に対応。レイアウト維持とトークン節約のため、パンくずリストとページ内目次／サイドバー目次は既定で翻訳し（保守的な判定、設定トグルなし）、ヘッダー／バナー領域・ヘッダー／フッターの `<nav>` ナビゲーション・ページネーション・メニュー／ツールバーは意図的にスキップしつつ、テキスト付きボタン（ボタン風アクションを含む）も翻訳し、保護対象のブランド／製品名をそのまま保持し、アイコンのみのボタン・タブ／タブリスト・コードブロック・SVG・非表示要素・同言語段落は意図的にスキップし、3000 文字超は文末で無損失分割します。致命的エラー（`MODEL_NOT_CONFIGURED`・`AUTH_ERROR`・`MODEL_UNAVAILABLE`・`PERMISSION_REQUIRED`）時はバナーを表示してキューを自動停止します。一時的なエラー（`TIMEOUT`・`RATE_LIMITED`）は既に翻訳済みの段落を乱さず通知のみ表示します。

## カタログ監視・自動化

```bash
bun run check:models
bun run check:models -- --offline
```

ワークフロー：[`.github/dependabot.yml`](.github/dependabot.yml)、[`.github/workflows/ci.yml`](.github/workflows/ci.yml)、[`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml)、[`.github/workflows/release.yml`](.github/workflows/release.yml)。

## ビルド・リント・テスト

```bash
bun run check                         # Biome Lint・フォーマットチェック
bun run check:models -- --offline     # @earendil-works/pi-ai とのカタログ同期を確認
bun test                              # 全オフラインテスト + Headless Chrome CDP 検証
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # 任意の実アップストリームテスト（PI_LIVE_API_KEY が必要）
bun run build:all                     # dist/{chrome,edge,firefox,safari}/ をビルド
bun run build:safari:app -- --build   # macOS + Xcode のみ：Safari macOS アプリを生成・ビルド
bun run release:all                   # 4 ターゲットの ZIP をすべてパッケージ（release:chrome|edge|firefox|safari）
bun run qa:firefox                    # 使い捨て Docker QA：Headless Firefox E2E
bun run qa:edge                       # 使い捨て Docker QA：Headless Edge CDP
# 任意：リモート Docker ホストへオフロード
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
```

## ドキュメント

- [アーキテクチャ](docs/ARCHITECTURE.md)
- [ロードマップ](docs/ROADMAP.md)
- [変更履歴](CHANGELOG.md)
- [プライバシーポリシー](PRIVACY.md)
- [コントリビュートガイド](CONTRIBUTING.md)
- [セキュリティポリシー](SECURITY.md)
- [ロゴ・アイコン仕様](assets/logo/README.md)

## ライセンス

[MIT License](LICENSE) の下で公開されています。
