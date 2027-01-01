# Browser Store Publishing Guide

This guide documents first-time manual listing setup, reproducible source-archive submission, GitHub Environment secrets, and automated release publishing for **Pi Browser Translation** across:

- **Chrome Web Store** (`scripts/publish-cws.ts`, `bun run publish:chrome`)
- **Microsoft Edge Add-ons** (`scripts/publish-edge.ts`, `bun run publish:edge`)
- **Mozilla AMO / Firefox Add-ons** (`scripts/publish-amo.ts`, `bun run publish:firefox`)

All three jobs in [`.github/workflows/release.yml`](../.github/workflows/release.yml) run only for non-prerelease tags (or opt-in `workflow_dispatch` runs). Tag pushes skip a store gracefully when its GitHub Environment credentials are not configured yet; manual `workflow_dispatch` runs fail loudly if credentials are missing.

---

## Current Status & Follow-Up Checklist (`2027-01-01`)

| Store | Listing / ID | GitHub Environment | Submission Status | Pending Follow-Up |
| --- | --- | --- | --- | --- |
| **Chrome Web Store** | Configured | `chrome-web-store` (`CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`, `CWS_SERVICE_ACCOUNT_KEY`) ✅ | Automated via `release.yml` | None |
| **Mozilla AMO (Firefox)** | Slug `pi-browser-translation`, ID `pi-browser-translation@limin411.github.io` | `firefox-amo` (`AMO_ADDON_ID`, `AMO_JWT_ISSUER`, `AMO_JWT_SECRET`) ✅ (live `--status` verified) | `v0.7.1` submitted (`nominated` / awaiting review, `en-US` listing + `source.zip` + 6 EN screenshots) | 1. Wait for AMO review approval.<br>2. Optionally rotate `AMO_JWT_SECRET` in Developer Hub and update the GitHub Environment secret (initial key was shared in chat during setup). |
| **Microsoft Edge Add-ons** | Product ID `3faa7d06-751b-4480-b733-7804f297a79d` · Store ID `0RDCKCZCQJFW` · CRX ID `foaiblkbhgbdjinpgbfflkdibjbbffen` | `edge-addons` (`EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY`) ✅ | `v0.7.1` draft complete (`Packages`, `Availability`, `Properties`, `Privacy`, `Store listings → English` with `300×300` logo + 6 `1280×800` EN screenshots + 7 search terms) | 1. Wait for Microsoft Partner Center developer account verification to complete.<br>2. Open Partner Center and click **Publish** on the saved `0.7.1` draft.<br>3. Rotate `EDGE_API_KEY` before **`2027-03-14`** (72-day expiry; optionally rotate earlier since the initial key appeared in setup output). |

- **Repository follow-up**: publisher scripts, workflow jobs, tests, and docs are committed on `develop`; merge `develop` → `main` via Merge Commit before the next release tag.

---

## Shared Store Listing Assets

| Asset | Path |
| --- | --- |
| Icons (`16`, `32`, `48`, `128`) | `assets/logo/icon-{16,32,48,128}.png` |
| Vector mark / badge | `assets/logo/logo.svg`, `assets/logo/logo-badge.svg` |
| Screenshots (EN & ZH) | `assets/screenshots/*.png` |
| Privacy policy | [PRIVACY.md](../PRIVACY.md) (`https://github.com/limin411/pi-browser-translation/blob/main/PRIVACY.md`) |
| Dictionary provenance | [extension/dictionary/README.md](../extension/dictionary/README.md) |
| Release ZIPs | `dist/pi-browser-translation-{chrome,edge,firefox,safari}-v<version>.zip` |
| Clean source archive (AMO) | `dist/pi-browser-translation-source-v<version>.zip` (generated via `git archive HEAD`) |

---

## 1. Microsoft Edge Add-ons (Free)

### First-Time Manual Listing

1. Sign in to [Microsoft Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/overview) (free developer registration with a Microsoft account).
2. Click **Create new extension** and upload `pi-browser-translation-edge-v<version>.zip` from GitHub Releases (or built locally via `bun run release:edge`).
3. Fill out the store listing using:
   - Icons and screenshots from `assets/logo/` and `assets/screenshots/`
   - Privacy policy URL pointing to `PRIVACY.md`
   - Certification notes (template below)
4. Wait for the initial listing to be approved. Note the **Product ID** on the extension overview page.

### Enable Automated Publishing (API v1.1)

1. In Partner Center, open **Publish API**, enable **API v1.1**, and generate your **Client ID** and **API Key**.
   > **Important:** Edge Add-ons API v1.1 keys expire every **72 days** — set a calendar reminder to rotate `EDGE_API_KEY`.
2. In GitHub repository settings → **Environments**, create an environment named `edge-addons`:
   - Variable `EDGE_PRODUCT_ID`: extension Product ID from Partner Center
   - Variable `EDGE_CLIENT_ID`: Publish API v1.1 Client ID
   - Secret `EDGE_API_KEY`: Publish API v1.1 API Key
3. Optional local check:
   ```bash
   bun run publish:edge -- --zip dist/pi-browser-translation-edge-v0.7.1.zip --upload-only
   bun run publish:edge -- --status --operation-id <operation-id> --operation-kind publish
   ```

> **Note:** If a previous Edge submission is still under review, Edge returns `InProgressSubmission`. `scripts/publish-edge.ts` surfaces this explicitly so you can retry after the review completes.

---

## 2. Mozilla AMO / Firefox Add-ons (Free)

### First-Time Manual Listing

1. Sign in to the [Mozilla Developer Hub](https://addons.mozilla.org/developers/) (free).
2. Click **Submit a New Add-on**, choose **On this site** (`listed`), and upload `pi-browser-translation-firefox-v<version>.zip` from GitHub Releases (or built locally via `bun run release:firefox`).
   - The manifest already declares:
     - `browser_specific_settings.gecko.id`: `pi-browser-translation@limin411.github.io`
     - `strict_min_version`: `140.0`
     - `data_collection_permissions`: `{ "required": ["none"] }`
   - CI runs `addons-linter` and Headless Firefox E2E tests on every release build.
3. Because `scripts/build-extension.ts` minifies `content.js`, `background.js`, `options.js`, and lazy locale chunks, answer **Yes** to "Do you need to submit source code?" and upload the clean source archive:
   ```bash
   git archive --format=zip --output=dist/pi-browser-translation-source-v<version>.zip HEAD
   ```
4. Paste the reviewer build reproduction instructions (template below) into **Notes for Reviewers**.
5. Fill out listing metadata, license (`MIT`), screenshots from `assets/screenshots/`, and privacy policy URL pointing to `PRIVACY.md`.

### Enable Automated Publishing (API v5)

1. In Mozilla Developer Hub → **API Credentials** (`https://addons.mozilla.org/developers/addon/api/key/`), generate a credential pair:
   - **JWT Issuer** (`AMO_JWT_ISSUER`)
   - **JWT Secret** (`AMO_JWT_SECRET`)
2. In GitHub repository settings → **Environments**, create an environment named `firefox-amo`:
   - Variable `AMO_ADDON_ID`: `pi-browser-translation@limin411.github.io`
   - Variable `AMO_JWT_ISSUER`: JWT Issuer string from AMO
   - Secret `AMO_JWT_SECRET`: JWT Secret string from AMO
3. Optional local checks:
   ```bash
   bun run publish:firefox -- --status
   bun run publish:firefox -- \
     --zip dist/pi-browser-translation-firefox-v0.7.1.zip \
     --source dist/pi-browser-translation-source-v0.7.1.zip \
     --upload-only
   ```

`scripts/publish-amo.ts` signs short-lived HS256 JWTs (`exp - iat = 210s`, within AMO's `300s` limit) per request, resolves the add-on's numeric `id` (or `slug` fallback) via `GET /api/v5/addons/addon/{id|slug|guid}/` before uploading (AMO's `id_or_slug()` rejects Gecko GUIDs on the upload check endpoint with HTTP 404), polls `GET /api/v5/addons/upload/{uuid}/?full_check=true&addon={id_or_slug}` (omitting `full_check`/`addon` for `--upload-only`), attaches the clean source ZIP in `POST .../versions/`, and patches localized `release_notes` via `PATCH .../versions/{id}/` when provided.

---

## 3. Ready-to-Copy Reviewer Notes

### Build Reproduction (Mozilla AMO)

```text
Environment: Bun >= 1.2.0 (CI uses Bun 1.3.14 on Linux x64)

1. Extract pi-browser-translation-source-v<version>.zip
2. Install dependencies:
   bun install --frozen-lockfile
3. Build Firefox MV3 package:
   bun run build:firefox
4. Resulting files are emitted in dist/firefox/ (content.js, background.js,
   options.js, lazy locales/*.js, dict/en-zh-cn.json, manifest.json).

The bundled English -> Simplified Chinese offline dictionary (dict/en-zh-cn.json)
is generated deterministically from extension/dictionary/en-zh-cn.tsv; provenance
and MIT attribution are documented in extension/dictionary/README.md.
```

### Permission & Privacy Rationale (Edge & AMO)

```text
Pi Browser Translation is a zero-daemon, bring-your-own-key (BYOK) web page
translation extension with no developer-operated backend, telemetry, or analytics.

- storage: Stores user-configured provider/model/API key, preferences, shortcuts,
  and local 7-day token counts in storage.local.
- activeTab & contextMenus: Adds Translate / Original, Translate Selection, and
  optional Read Aloud Selection context menu actions.
- host_permissions (https://*/* and loopback 127.0.0.1/localhost/[::1]): Allows
  the background runtime to call whichever official, self-hosted HTTPS gateway,
  or local Ollama/LM Studio/TTS endpoint the user configures directly. In Firefox,
  missing host access shows a one-click "Grant Website Access" button using
  permissions.request().
- Keyless web search (Study Mode follow-up only): When the configured model
  invokes the web_search tool during a user-initiated follow-up question, only
  the model-generated query is sent directly to public keyless search providers
  (Tavily, TinyFish MCP, Firecrawl, or DuckDuckGo HTML fallback).
- XSS hygiene: All translations, search results, and UI notices render strictly
  via textContent (zero innerHTML/outerHTML/insertAdjacentHTML).

Full policy: https://github.com/limin411/pi-browser-translation/blob/main/PRIVACY.md
Source code: https://github.com/limin411/pi-browser-translation
```
