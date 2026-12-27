<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Logo Pi Browser Translation" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>Extension de traduction web (traduction seule) Chrome MV3 sans démon local, axée sur la confidentialité</strong><br />
  Propulsée directement par <code>@earendil-works/pi-ai</code> · 39+ fournisseurs officiels · niveau de réflexion minimal forcé · restauration en 0ms
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome-MV3-4285F4.svg" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 langues" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | Français | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## Aperçu

| Lecture en traduction seule | Paramètres épurés sur une colonne |
| :---: | :---: |
| ![Aperçu de la traduction web](assets/screenshots/bilingual-preview.png) | ![Page de paramètres Pi Browser Translation](assets/screenshots/options-en.png) |

## Fonctionnalités clés

- **Zéro démon local** : aucun pont HTTP local, CLI `pi` ni service d’arrière-plan. Le Service Worker Chrome MV3 embarque directement les sous-paquets compatibles navigateur de `@earendil-works/pi-ai`.
- **Catalogue officiel `@earendil-works/pi-ai` complet + découverte à la demande** : synchronise **39 fournisseurs intégrés / 1 400+ modèles de chat** plus `custom-openai`, `custom-anthropic` et `custom-google` (Ollama, LM Studio, passerelles auto-hébergées). Le bouton **Actualiser les modèles** interroge `/models` à la demande, met en avant les nouveaux modèles et met en cache localement.
- **Interface minimaliste à 4 onglets et menus personnalisés** : `Modèle` / `Préférences` / `Utilisation` / `Guide & vie privée`. Sélecteurs personnalisés sans `<select>` natif pour le fournisseur, le modèle et la langue cible, avec test de connexion, badge de modifications non enregistrées et sélection explicite du modèle (zéro repli silencieux).
- **Niveau de réflexion minimal forcé** : les modèles intégrés utilisent `clampThinkingLevel(model, "off")` ; les modèles personnalisés/non listés proposent un sélecteur de protocole pour désactiver la réflexion.
- **Mode traduction seule non destructif + styles en ligne préservés** : remplace le texte visible sur le DOM principal et les Shadow DOM ouverts sans supprimer les nœuds d’origine, tout en conservant les marges `em`, le remplissage des tableaux, la typographie CJK et les balises en ligne (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`), avec restauration instantanée en 0ms.
- **Traduction de sélection par clic droit (sans sous-menu)** : clic droit sur page/lien affiche uniquement **Traduire / Original**, sur une sélection affiche uniquement **Traduire la sélection**. Ouvre une fenêtre contextuelle en texte brut près de la sélection (Copier, Fermer, `Échap`/clic extérieur, découpage des longs passages), indépendante du bouton de page entière.
- **Statistiques de tokens sur 7 jours (locales)** : l’onglet **Utilisation** suit de manière glissante sur 7 jours la consommation réelle (total, entrée, sortie, requêtes, note de cache prompt, graphique quotidien) uniquement dans `chrome.storage.local`, avec réinitialisation en un clic (hits de cache = 0, tests de connexion exclus).
- **Streaming concurrent, cache persistant et bundle allégé** : `LRUCache(2000)` en mémoire + cache IndexedDB de 5 000 entrées (isolé par `fournisseur + modèle + URL + langue + texte`), déduplication en vol, `Semaphore(4)`, priorisation du viewport, streaming JSONL, scan Mutation incrémental, cache de configuration en mémoire et catalogue `options.js` allégé (~320 Ko).
- **Internationalisation complète en 8 langues & confidentialité** : `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi`. Les clés API restent locales et sont masquées dans les erreurs ; tout rendu utilise exclusivement `textContent` (zéro `innerHTML`). Voir [PRIVACY.md](PRIVACY.md).

## Démarrage rapide

### Option A : Installer depuis GitHub Releases

1. Téléchargez le dernier `pi-browser-translation-chrome-v*.zip` sur [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) et décompressez-le.
2. Ouvrez `chrome://extensions/` et activez le **Mode développeur**.
3. Cliquez sur **Charger l’extension non empaquetée** et sélectionnez le dossier extrait.

### Option B : Compiler depuis les sources

Prérequis : [Bun](https://bun.sh/) `>= 1.2.0`

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:chrome
```

1. Ouvrez `chrome://extensions/` et activez le **Mode développeur**.
2. Cliquez sur **Charger l’extension non empaquetée** et sélectionnez `dist/chrome/`.
3. Après une recompilation, actualisez l’extension et **rechargez les onglets ouverts**.

## Utilisation quotidienne

- **Page entière** : clic droit sur la page → **`Traduire / Original`** (re-clic pour restaurer en 0ms avec conservation du cache).
- **Sélection** : surlignez un mot ou passage, clic droit → **`Traduire la sélection`**.
- **Paramètres et suivi** : cliquez sur l’icône de la barre d’outils pour choisir la langue cible, vider le cache ou consulter/réinitialiser l’utilisation sur 7 jours.

Protections intégrées : couvre les blocs éditoriaux, `dt`/`summary`/`caption`/`legend`, les titres et en-têtes courts (`>= 2` caractères avec lettres), les tableaux courants (hors grilles/arborescences/dates relatives), les feuilles SPA `div`/`span`/`article`/`section` (`>= 12` caractères), les titres Hacker News, les conteneurs mixtes, les Shadow DOM ouverts et les mises à jour de texte sur place (`characterData`). Ignore le code, les SVG, les nœuds masqués et les paragraphes de même langue ; découpe sans perte au-delà de `3000` caractères.

## Audit du catalogue & automatisation

```bash
bun run check:models
bun run check:models -- --offline
```

Automatisations : [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), [`.github/workflows/release.yml`](.github/workflows/release.yml).

## Packaging, lint et tests

```bash
bun run check
bun test
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live
bun run release:chrome
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Feuille de route](docs/ROADMAP.md)
- [Journal des modifications](CHANGELOG.md)
- [Politique de confidentialité](PRIVACY.md)
- [Guide de contribution](CONTRIBUTING.md)
- [Politique de sécurité](SECURITY.md)
- [Spécification du logo](assets/logo/README.md)

## Licence

Distribué sous licence [MIT](LICENSE).
