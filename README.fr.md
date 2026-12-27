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

| Lecture en traduction seule | Mode étude et lecture audio |
| :---: | :---: |
| ![Aperçu de lecture en traduction seule](assets/screenshots/translation-preview.png) | ![Fenêtre mode étude et barre de lecture audio](assets/screenshots/study-popover-en.png) |

| Paramètres à 6 onglets · Modèle | Consommation de tokens (7 jours) |
| :---: | :---: |
| ![Page de paramètres Pi Browser Translation](assets/screenshots/options-en.png) | ![Statistiques locales de tokens sur 7 jours](assets/screenshots/options-usage-en.png) |

<details>
<summary>Plus de captures des paramètres : Lecture audio (TTS) et Raccourcis personnalisés</summary>

| Lecture audio (TTS) | Raccourcis clavier personnalisés |
| :---: | :---: |
| ![Onglet paramètres lecture audio TTS](assets/screenshots/options-tts-en.png) | ![Onglet paramètres raccourcis clavier](assets/screenshots/options-shortcuts-en.png) |

</details>

## Fonctionnalités clés

- **Zéro démon local** : aucun pont HTTP local, CLI `pi` ni service d’arrière-plan. Le Service Worker Chrome MV3 embarque directement les sous-paquets compatibles navigateur de `@earendil-works/pi-ai`.
- **Catalogue officiel `@earendil-works/pi-ai` complet + découverte à la demande** : synchronise **39 fournisseurs intégrés / 1 400+ modèles de chat** plus `custom-openai`, `custom-anthropic` et `custom-google` (Ollama, LM Studio, passerelles auto-hébergées). Le bouton **Actualiser les modèles** interroge `/models` à la demande, met en avant les nouveaux modèles et met en cache localement.
- **Interface minimaliste à 6 onglets et menus personnalisés** : `Modèle` / `Préférences` / `Lecture audio` / `Raccourcis` / `Utilisation` / `Guide & vie privée`. Sélecteurs personnalisés sans `<select>` natif pour le fournisseur, le modèle et la langue cible, avec test de connexion, badge de modifications non enregistrées et sélection explicite du modèle (zéro repli silencieux).
- **Niveau de réflexion minimal forcé** : les modèles intégrés utilisent `clampThinkingLevel(model, "off")` ; les modèles personnalisés/non listés proposent un sélecteur de protocole pour désactiver la réflexion.
- **Mode traduction seule non destructif + styles en ligne préservés** : remplace le texte visible sur le DOM principal et les Shadow DOM ouverts sans supprimer les nœuds d’origine, tout en conservant les marges `em`, le remplissage des tableaux, la typographie CJK et les balises en ligne (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`), avec restauration instantanée en 0ms.
- **Traduction de sélection (modes Rapide/Étude, fenêtre déplaçable)** : clic droit sur page/lien affiche **Traduire / Original**, et sur une sélection **Traduire la sélection** (plus **Lire la sélection** si la lecture audio est activée). Basculez entre **Traduction rapide** et **Mode étude** (notes adaptatives selon le contexte : phonétique, catégorie grammaticale/lemme, formation, usage, collocations, exemple ou structure et expressions clés). La fenêtre en texte brut est **déplaçable par son en-tête** (limitée à la fenêtre, position conservée de `loading` à `ready`), reste ouverte lors d’un clic extérieur et se ferme via **Fermer** ou `Échap` (avec Copier, découpage des longs passages, indépendante du bouton de page entière).
- **Lecture audio autonome (TTS)** : l’onglet **Lecture audio** est compatible avec tout serveur cloud ou local OpenAI `/v1/audio/speech` (aucune voix système/`speechSynthesis`), avec copie de l’URL/clé IA actuelle, **Tester la voix**, lecture Web Audio en mémoire (`AudioContext`), cache IndexedDB de 150 extraits, action **Lire la sélection** (2 000 caractères max.) et barre d’arrêt en bas à droite.
- **Raccourcis clavier personnalisés** : l’onglet **Raccourcis** permet d’enregistrer directement vos touches pour **Page entière : Traduire / Original** (`Alt+P` / macOS `Option+P` par défaut, sans sélection), **Traduire la sélection** (`Alt+T` / macOS `Option+T` par défaut) et **Lire la sélection** (`Alt+S` / macOS `Option+S` par défaut) afin de contourner le sous-menu contextuel Chrome lorsque la lecture audio est active. Correspondance par `e.code` physique (compatible `Option` sur macOS), ignoré dans les champs de saisie ou sans sélection (pour les actions de sélection), détection des doublons sur les 3 touches et blocage par plateforme des raccourcis réservés (`Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`, `F5/F11/F12`, `Alt+F4`).
- **Statistiques de tokens sur 7 jours (locales)** : l’onglet **Utilisation** suit de manière glissante sur 7 jours la consommation réelle (total, entrée, sortie, requêtes, note de cache prompt, graphique quotidien) uniquement dans `chrome.storage.local`, avec réinitialisation en un clic (hits de cache = 0, tests de connexion exclus).
- **Streaming concurrent, cache persistant et bundle allégé** : `LRUCache(2000)` en mémoire + cache IndexedDB de 5 000 entrées (isolé par `fournisseur + modèle + URL + langue + texte`), déduplication en vol, `Semaphore(4)`, priorisation du viewport, streaming JSONL, scan Mutation incrémental, cache de configuration en mémoire et plafonds de bundle stricts (`content.js < 100 Ko` IIFE minifié en syntaxe ; `options.js < 260 Ko` catalogue allégé avec chargement différé des locales, contre 1,24 Mo auparavant).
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

### Configurer votre modèle IA

1. Cliquez sur l’icône **Pi Browser Translation** dans la barre d’outils Chrome pour ouvrir les paramètres (`Modèle` / `Préférences` / `Lecture audio` / `Raccourcis` / `Utilisation` / `Guide & vie privée`).
2. Choisissez un fournisseur et un modèle (**Actualiser les modèles** pour découvrir les modèles récents ou locaux), puis saisissez votre clé API (facultative pour les points de terminaison locaux ou la liste publique OpenRouter).
3. Cliquez sur **Tester la connexion** pour vérifier la latence et le niveau de réflexion minimal, puis sur **Enregistrer**.

## Utilisation quotidienne

| Action | Menu contextuel | Raccourci par défaut | Notes |
| --- | --- | --- | --- |
| **Page entière : Traduire / Original** | **`Traduire / Original`** (page/lien) | `Alt+P` / macOS `Option+P` | Sans sélection ; répéter pour restaurer en `0ms` en conservant le cache |
| **Traduire la sélection** | **`Traduire la sélection`** | `Alt+T` / macOS `Option+T` | Ouvre la fenêtre déplaçable (**Fermer** ou `Échap` pour fermer) |
| **Lire la sélection** | **`Lire la sélection`** | `Alt+S` / macOS `Option+S` | Nécessite OpenAI `/v1/audio/speech` activé dans **Lecture audio** ; arrêt via la barre en bas à droite ou `Échap` |

- **Paramètres et suivi** : cliquez sur l’icône de la barre d’outils pour choisir la langue cible, basculer entre Rapide/Étude, personnaliser les raccourcis de page et de sélection, vider le cache ou consulter/réinitialiser l’utilisation sur 7 jours.

Protections intégrées : couvre les blocs éditoriaux, `dt`/`summary`/`caption`/`legend`, les titres et en-têtes courts (`>= 2` caractères avec lettres), les tableaux courants (hors grilles/arborescences/dates relatives), les feuilles SPA `div`/`span`/`article`/`section` (`>= 12` caractères), les titres Hacker News, les conteneurs mixtes, les Shadow DOM ouverts et les mises à jour de texte sur place (`characterData`). Ignore volontairement les barres de navigation (`<nav>`), pieds de page (`<footer>`), fils d’Ariane/pagination, boutons/contrôles, le code, les SVG, les nœuds masqués et les paragraphes de même langue afin de préserver la mise en page et d’économiser des tokens ; découpe sans perte au-delà de `3000` caractères.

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
