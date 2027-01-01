<p align="center">
  <img src="assets/logo/logo-badge.svg" alt="Logo Pi Browser Translation" width="84" height="84" />
</p>

<h1 align="center">Pi Browser Translation</h1>

<p align="center">
  <strong>Extension de traduction web (traduction seule) MV3 pour Chrome, Edge, Firefox et Safari (macOS) sans démon local, axée sur la confidentialité</strong><br />
  Propulsée directement par <code>@earendil-works/pi-ai</code> · 39+ fournisseurs officiels · niveau de réflexion minimal forcé · restauration en 0ms
</p>

<p align="center">
  <a href="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml"><img src="https://github.com/limin411/pi-browser-translation/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Firefox%20%7C%20Safari%20%28macOS%29-MV3-4285F4.svg" alt="Chrome, Edge, Firefox et Safari (macOS) MV3" />
  <img src="https://img.shields.io/badge/i18n-8%20languages-0EA5E9.svg" alt="8 langues" />
</p>

<p align="center">
  <a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a> | <a href="README.ko.md">한국어</a> | Français | <a href="README.ru.md">Русский</a> | <a href="README.hi.md">हिन्दी</a>
</p>

---

## Aperçu

| Lecture en traduction seule | Mode étude, suivi et lecture audio |
| :---: | :---: |
| ![Aperçu de lecture en traduction seule](assets/screenshots/translation-preview.png) | ![Carte mode étude avec chat de suivi latéral et barre audio](assets/screenshots/study-popover-en.png) |

| Paramètres à 6 onglets · Modèle | Consommation de tokens (7 jours) |
| :---: | :---: |
| ![Page de paramètres Pi Browser Translation](assets/screenshots/options-en.png) | ![Statistiques locales de tokens sur 7 jours](assets/screenshots/options-usage-en.png) |

<details>
<summary>Plus de captures des paramètres : Préférences, Lecture audio (TTS) et Raccourcis personnalisés</summary>

| Préférences (dictionnaire hors ligne et règles par site) | Lecture audio (TTS) |
| :---: | :---: |
| ![Onglet Préférences avec dictionnaire hors ligne et traduction automatique par site](assets/screenshots/options-prefs-en.png) | ![Onglet paramètres lecture audio TTS](assets/screenshots/options-tts-en.png) |

| Raccourcis clavier personnalisés |
| :---: |
| ![Onglet paramètres raccourcis clavier](assets/screenshots/options-shortcuts-en.png) |

</details>

## Fonctionnalités clés

- **Zéro démon local** : aucun pont HTTP local, CLI `pi` ni service d’arrière-plan. Le contexte d’arrière-plan MV3 de l’extension (Service Worker sur Chrome, Edge et Safari ; script d’arrière-plan modulaire sur Firefox) embarque directement les sous-paquets compatibles navigateur de `@earendil-works/pi-ai`.
- **Dictionnaire hors ligne intégré et traduction de navigation** : un lexique anglais → chinois simplifié intégré (79 900+ entrées vérifiées, une glose concise par entrée sans séparateur `；`, correspondance stricte mot par mot, sans lemmatisation à l’exécution, pluriels courants et formes fléchies inclus, activé par défaut dans Préférences) remplace les mots anglais isolés avant le cache et le réseau, sans écriture de cache ni consommation de tokens ; les textes non reconnus restent traduits par l’IA configurée. Les fils d’Ariane et les sommaires/outlines latéraux sont traduits par défaut (détection conservatrice, sans réglage), les boutons avec texte sont traduits et les termes de marque/produit (Docker, Docker Hub, Docker Desktop, Kubernetes, GitHub, OpenAI, Anthropic, Linux, macOS, sbx, pi) restent inchangés, tandis que la navigation principale d’en-tête/pied de page, la pagination, les menus, barres d’outils et contrôles sans texte restent ignorés.
- **Catalogue officiel `@earendil-works/pi-ai` complet + découverte à la demande** : synchronise **39 fournisseurs intégrés / 1 400+ modèles de chat** plus `custom-openai`, `custom-anthropic` et `custom-google` (Ollama, LM Studio, passerelles auto-hébergées). Le bouton **Actualiser les modèles** interroge `/models` à la demande, met en avant les nouveaux modèles et met en cache localement.
- **Interface minimaliste à 6 onglets et menus personnalisés** : `Modèle` / `Préférences` / `Lecture audio` / `Raccourcis` / `Utilisation` / `Guide & vie privée`. Sélecteurs personnalisés sans `<select>` natif pour le fournisseur, le modèle et la langue cible, avec test de connexion, protection des modifications non enregistrées par onglet (pastilles, badge, **Annuler les modifications** et avertissement `beforeunload`) et sélection explicite du modèle (zéro repli silencieux).
- **Traduction automatique par site, badge d’icône et progression annulable** : gérez les listes **Toujours traduire automatiquement** et **Ne jamais traduire automatiquement** dans **Préférences** (correspondance domaine + sous-domaines, priorité à l’exclusion, enregistrement immédiat pour le chargement suivant, actions manuelles inchangées). Le badge d’icône affiche l’état par onglet (`…` en cours, `✓` terminé, `!` erreur), et la barre en bas à droite propose **Arrêter** pour interrompre la file tout en gardant le texte déjà traduit visible et reprendre ensuite.
- **Niveau de réflexion minimal forcé** : les modèles intégrés utilisent `clampThinkingLevel(model, "off")` ; les modèles personnalisés/non listés proposent un sélecteur de protocole pour désactiver la réflexion.
- **Mode traduction seule non destructif + styles en ligne préservés** : remplace le texte visible sur le DOM principal et les Shadow DOM ouverts sans supprimer les nœuds d’origine, tout en conservant les marges `em`, le remplissage des tableaux, la typographie CJK et les balises en ligne (`<a>`, `<strong>`, `<code>`, `<br>`, `<svg>`), avec restauration instantanée en 0ms.
- **Traduction de sélection (modes Rapide/Étude, fenêtre déplaçable et redimensionnable)** : clic droit sur page/lien affiche **Traduire / Original**, et sur une sélection **Traduire la sélection** (plus **Lire la sélection** si la lecture audio est activée). Basculez entre **Traduction rapide** et **Mode étude** (cartes équilibrées : phonétique, catégorie grammaticale/lemme, 1 à 2 sens clés, deux exemples bilingues, collocations, termes associés et, au besoin, formation/usage pour les mots ; structure, expressions clés et notes d’usage pour les phrases, sans réduire les entrées simples à la seule traduction). La fenêtre en texte brut s’ouvre jusqu’à 480px de large et 65vh de haut sous forme d’une seule carte blanche arrondie à ombre douce, se **déplace par son en-tête** (limitée à la fenêtre, position conservée de `loading` à `ready`) et se **redimensionne depuis les 4 bords et coins** via des zones invisibles avec curseurs de redimensionnement (sans poignée visible, taille mémorisée), reste ouverte lors d’un clic extérieur et se ferme via le bouton **×** de l’en-tête ou `Échap` (avec Copier, découpage des longs passages, indépendante du bouton de page entière). Lorsque la lecture audio est configurée, un bouton lit/arrête le texte source en ligne ; les cartes adoptent une mise en page de dictionnaire (lignes libellé/valeur, exemples bilingues en citation, sens à puces, pastilles de collocations et termes associés). Le bouton **Poursuivre la question** ouvre un volet de chat latéral à défilement indépendant (~420px par défaut et mémorisé, hauteur minimale de 60% de l’écran même sur les cartes courtes, redimensionnable depuis tous les bords et coins : bord gauche pour la carte, bord droit pour le chat, haut/bas pour la hauteur, bords opposés ancrés, saisie fixée en bas et vue plein écran carte/chat sous ≤920px ; ouvert côte à côte, il forme deux cartes blanches arrondies indépendantes séparées par un espace de 12px, tandis que la vue superposée étroite reste une carte unique) conservant les 3 derniers échanges par carte. Les suivis peuvent aussi appeler l’outil `web_search` via des fournisseurs publics sans clé API (Tavily en mode sans clé, TinyFish MCP sans clé, Firecrawl cloud sans clé et secours DuckDuckGo HTML) ; le chat diffuse en direct l’état réflexion/recherche (avec la requête active)/rédaction, affiche un Markdown léger sûr (paragraphes, listes, gras, code en ligne, blocs de code, citations), montre une trace de recherche repliable (requête et nombre de résultats) ainsi qu’une section de sources repliée par défaut avec des cartes cliquables (liens http/https validés ouverts dans un nouvel onglet), traite les résultats comme du contexte non fiable et affiche explicitement les erreurs avec réessai. La fenêtre, le chat, les barres de lecture/progression et les paramètres utilisent des animations d’entrée et d’interaction sobres (désactivées sous `prefers-reduced-motion`) ainsi que des ombres et retours au survol affinés.
- **Lecture audio autonome (TTS)** : l’onglet **Lecture audio** est compatible avec tout serveur cloud ou local OpenAI `/v1/audio/speech` (aucune voix système/`speechSynthesis`), avec copie de l’URL/clé IA actuelle, préréglages de vitesse fixes (`0.75× / 1.0× / 1.25× / 1.5×`, `1.0×` par défaut, cache isolé par vitesse, erreur explicite sans repli silencieux vers `1.0×`), **Tester la voix**, lecture Web Audio en mémoire (`AudioContext`), cache IndexedDB de 150 extraits, action **Lire la sélection** (2 000 caractères max.) et barre d’arrêt en bas à droite.
- **Raccourcis clavier personnalisés** : l’onglet **Raccourcis** permet d’enregistrer directement vos touches pour **Page entière : Traduire / Original** (`Alt+P` / macOS `Option+P` par défaut, sans sélection), **Traduire la sélection** (`Alt+T` / macOS `Option+T` par défaut) et **Lire la sélection** (`Alt+S` / macOS `Option+S` par défaut) afin de contourner le sous-menu contextuel du navigateur lorsque la lecture audio est active. Correspondance par `e.code` physique (compatible `Option` sur macOS), ignoré dans les champs de saisie ou sans sélection (pour les actions de sélection), détection des doublons sur les 3 touches et blocage par plateforme des raccourcis réservés (`Cmd/Ctrl + C/V/X/A/Z/T/W/N/Q/R/L/F/P/S`, `F5/F11/F12`, `Alt+F4`).
- **Statistiques de tokens sur 7 jours (locales)** : l’onglet **Utilisation** suit de manière glissante sur 7 jours la consommation réelle (total, entrée, sortie, requêtes, note de cache prompt, graphique quotidien) uniquement dans le stockage local de l’extension (`storage.local`), avec réinitialisation en un clic (hits de cache = 0, tests de connexion exclus).
- **Streaming concurrent, cache persistant et bundle allégé** : `LRUCache(2000)` en mémoire + cache IndexedDB de 5 000 entrées (isolé par `fournisseur + modèle + URL + langue + texte`), déduplication en vol, `Semaphore(4)`, priorisation du viewport, streaming JSONL, scan Mutation incrémental, cache de configuration en mémoire et plafonds de bundle stricts (`content.js < 100 Ko` IIFE minifié avec textes et CSS de la fenêtre livrés à la demande via `GET_CONTENT_COPY` ; `options.js < 260 Ko` catalogue allégé avec chargement différé des locales, contre 1,24 Mo auparavant).
- **Internationalisation complète en 8 langues & confidentialité** : `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `ru`, `hi`. Les clés API restent locales et sont masquées dans les erreurs ; tout rendu utilise exclusivement `textContent` (zéro `innerHTML`). Voir [PRIVACY.md](PRIVACY.md).

## Démarrage rapide

### Option A : Installer depuis GitHub Releases

1. Téléchargez le paquet correspondant à votre navigateur depuis [GitHub Releases](https://github.com/limin411/pi-browser-translation/releases) :
   - **Chrome / Edge** (et navigateurs Chromium tels que Brave, Arc et Vivaldi) : `pi-browser-translation-{chrome,edge}-v*.zip`
   - **Firefox (`>= 140`)** : `pi-browser-translation-firefox-v*.zip`
   - **Safari (macOS)** : `pi-browser-translation-safari-v*.zip` (source Web Extension pour App Store Connect ou `safari-web-extension-converter`)
2. **Chrome / Edge** : Ouvrez `chrome://extensions/` ou `edge://extensions/`, activez le **Mode développeur**, cliquez sur **Charger l’extension non empaquetée** et sélectionnez le dossier extrait.
3. **Firefox** : Ouvrez `about:debugging#/runtime/this-firefox`, cliquez sur **Charger un module temporaire…** et sélectionnez `manifest.json` dans le dossier extrait. Mozilla AMO exige des builds signés pour une installation permanente ; si les autorisations d’hôte manquent, cliquez sur **Autoriser l’accès aux sites** dans la bannière des paramètres.
4. **Safari (macOS)** : Compilez ou convertissez l’extension Safari avec Xcode (voir Option B), activez **Développement → Autoriser les extensions non signées** dans Safari, lancez l’application générée et autorisez l’accès aux sites dans **Réglages Safari → Extensions**.

### Option B : Compiler depuis les sources

Prérequis : [Bun](https://bun.sh/) `>= 1.2.0` (macOS avec Xcode pour le paquetage de l’application Safari)

```bash
git clone https://github.com/limin411/pi-browser-translation.git
cd pi-browser-translation
bun install
bun run build:all              # ou build:chrome / build:edge / build:firefox / build:safari
bun run build:safari:app -- --build   # macOS + Xcode uniquement
```

1. **Chrome / Edge** : Ouvrez `chrome://extensions/` ou `edge://extensions/`, activez le **Mode développeur**, cliquez sur **Charger l’extension non empaquetée** et sélectionnez `dist/chrome/` ou `dist/edge/`.
2. **Firefox (`>= 140`)** : Ouvrez `about:debugging#/runtime/this-firefox`, cliquez sur **Charger un module temporaire…** et sélectionnez `dist/firefox/manifest.json`. Si les autorisations d’hôte manquent, ouvrez les paramètres de l’extension et cliquez sur **Autoriser l’accès aux sites**.
3. **Safari (macOS)** : Exécutez `bun run build:safari && bun run build:safari:app -- --build`, activez **Développement → Autoriser les extensions non signées** dans Safari, ouvrez l’application générée sous `dist/safari-app/` et autorisez l’accès aux sites dans **Réglages Safari → Extensions**.
4. Après une recompilation, actualisez l’extension et **rechargez les onglets ouverts**.

### Configurer votre modèle IA

1. Cliquez sur l’icône **Pi Browser Translation** dans la barre d’outils du navigateur pour ouvrir les paramètres (`Modèle` / `Préférences` / `Lecture audio` / `Raccourcis` / `Utilisation` / `Guide & vie privée`).
2. Choisissez un fournisseur et un modèle (**Actualiser les modèles** pour découvrir les modèles récents ou locaux), puis saisissez votre clé API (facultative pour les points de terminaison locaux ou la liste publique OpenRouter).
3. Cliquez sur **Tester la connexion** pour vérifier la latence et le niveau de réflexion minimal, puis sur **Enregistrer**.

## Utilisation quotidienne

| Action | Menu contextuel | Raccourci par défaut | Notes |
| --- | --- | --- | --- |
| **Page entière : Traduire / Original** | **`Traduire / Original`** (page/lien) | `Alt+P` / macOS `Option+P` | Sans sélection ; répéter pour restaurer en `0ms` en conservant le cache |
| **Traduire la sélection** | **`Traduire la sélection`** | `Alt+T` / macOS `Option+T` | Ouvre la fenêtre déplaçable (**`×`** de l’en-tête ou `Échap` pour fermer) |
| **Lire la sélection** | **`Lire la sélection`** | `Alt+S` / macOS `Option+S` | Nécessite OpenAI `/v1/audio/speech` activé dans **Lecture audio** ; arrêt via la barre en bas à droite ou `Échap` |

- **Paramètres et suivi** : cliquez sur l’icône de la barre d’outils pour choisir la langue cible, basculer entre Rapide/Étude, personnaliser les raccourcis de page et de sélection, vider le cache ou consulter/réinitialiser l’utilisation sur 7 jours.

Protections intégrées : couvre les blocs éditoriaux, `dt`/`summary`/`caption`/`legend`, les titres et en-têtes courts (`>= 2` caractères avec lettres), les tableaux courants (hors grilles/arborescences/dates relatives), les feuilles SPA `div`/`span`/`article`/`section` (`>= 12` caractères), les titres Hacker News, les conteneurs mixtes, les Shadow DOM ouverts et les mises à jour de texte sur place (`characterData`). Traduit par défaut les fils d’Ariane et les sommaires/outlines de page ou de barre latérale (détection conservatrice, sans réglage), tout en ignorant volontairement la barre d’en-tête/bannière, la navigation `<nav>` d’en-tête/pied de page, la pagination, les menus/barres d’outils, le code, les SVG, les nœuds masqués et les paragraphes de même langue afin de préserver la mise en page et d’économiser des tokens ; découpe sans perte au-delà de `3000` caractères. Traduit aussi les boutons avec texte (actions de type bouton) et conserve les termes de marque/produit protégés via des emplacements verbatim, tout en ignorant les boutons icône seule et les onglets/listes d’onglets. Les erreurs fatales (`MODEL_NOT_CONFIGURED`, `AUTH_ERROR`, `MODEL_UNAVAILABLE`, `PERMISSION_REQUIRED`) affichent une bannière en texte brut et interrompent immédiatement la file ; les erreurs transitoires (`TIMEOUT`, `RATE_LIMITED`) s’affichent sans perturber les paragraphes déjà traduits.

## Audit du catalogue & automatisation

```bash
bun run check:models
bun run check:models -- --offline
```

Automatisations : [`.github/dependabot.yml`](.github/dependabot.yml), [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`.github/workflows/check-pi-ai-updates.yml`](.github/workflows/check-pi-ai-updates.yml), [`.github/workflows/release.yml`](.github/workflows/release.yml).

## Packaging, lint et tests

```bash
bun run check                         # Vérification Biome lint & format
bun run check:models -- --offline     # Vérifier la parité du catalogue avec @earendil-works/pi-ai
bun test                              # Suite hors ligne complète + vérification Headless Chrome CDP
PI_SKIP_BROWSER_TEST=1 bun test
bun run test:live                     # Test optionnel sur fournisseur réel (PI_LIVE_API_KEY requis)
bun run build:all                     # Compiler dist/{chrome,edge,firefox,safari}/
bun run build:safari:app -- --build   # macOS + Xcode uniquement : générer et compiler l’application Safari macOS
bun run release:all                   # Empaqueter les 4 ZIP cibles (release:chrome|edge|firefox|safari)
bun run qa:firefox                    # QA Docker jetable : Headless Firefox E2E
bun run qa:edge                       # QA Docker jetable : Headless Edge CDP
# Optionnel : déport vers un hôte Docker distant
DOCKER_HOST=ssh://<user>@<remote-host> bun run qa:firefox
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
