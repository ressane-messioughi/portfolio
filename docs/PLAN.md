# PLAN — Portfolio « Bureau macOS » de Ressane Messioughi

Documents liés : [API.md](./API.md) (contrat figé, **v1.9**) · [CONTENT.md](./CONTENT.md) (contenu, seed et assets) · [HANDOFF.md](./HANDOFF.md) (état courant, reprise).

> **v1.9 (2026-10-28)** : **Safari = vrai navigateur** (iframe sandboxée, `GET /api/browser/check` anti-SSRF) et **page LinkedIn** (badge officiel + profil éditable `linkedin`) — §9 (B28, B29, F44, F45, Q27–Q29, S1).
>
> **v1.8 (2026-10-27)** : démarrage MS-DOS configurable, consentement cookies, historique des commandes Terminal, YouTube dans Safari, bascule photo/vidéo du Centre de contrôle — §1 septies, §9 (B25, B26, F37–F41, Q23–Q25). **Ensuite (pas encore)** : audit de sécurité par un agent dédié, puis dockerisation.
>
> **v1.7 (2026-10-27)** : Safari interne rétabli (GitHub API, LinkedIn depuis le CV), bureau personnalisable dans l'admin, Musique (fichiers audio, v1.7.1 — remplace Spotify), QuickTime, jeux — §1 sexies, §9 (B19–B23, F28, F29, F31–F35, Q15, Q17–Q21).
>
> **v1.6 (2026-10-27)** : **vrai CV** (CONTENT §4, PDF remplaçable `cvUrl`), **fond vidéo MP4/WebM**, **Terminal** à commandes déclaratives créées dans l'admin, `headline.backdrop` ; GitHub/LinkedIn = vrais sites dans un nouvel onglet (Safari interne abandonné) — §1 quinquies, §9 (B17, B18, F24–F27, F30, Q13, Q14, Q16).
>
> **v1.5 (2026-10-26)** : **bureau entièrement configurable depuis l'Admin** (consigne utilisateur : « tout doit être modulable et modifiable via le panel admin ») — plusieurs fonds animés au choix, widget photo, texte d'accueil, widgets activables — §1 bis, §9 (B16, F23, Q12).
>
> **v1.4 (2026-10-26)** : **Chat** direct avec Ressane (sans bot — décision utilisateur ; widget + app « Messages » + Admin > Chat) et **compte admin en base** (changement de mot de passe / e-mail depuis Admin > Compte) — §1 quater, §9.
>
> **v1.3 (2026-10-26)** : ajout de l'**Apparence** (fond d'écran 3D ou image, photo de profil, réglables depuis l'Admin — §1 bis, §8, §9) et consigne **design macOS haute fidélité** (§1 ter).

## 1. Vision

Le site imite l'écran d'accueil d'un MacBook :
- **Barre de menus** en haut : logo (menu « à propos » + « Connexion administrateur… » / « Se déconnecter »), nom « Ressane Messioughi », nom de l'app active, horloge (jour + heure, mise à jour chaque seconde).
- **Bureau** : fond d'écran 3D animé (Three.js via `@react-three/fiber` + `drei`).
- **Dock** en bas : une icône par application, indicateur « app ouverte », effet de grossissement au survol.
- **Fenêtres** : déplaçables, redimensionnables, focus au clic (z-index), feux tricolores fermer / réduire (vers le Dock) / agrandir.
- **Applications publiques** : Projets, CV, Contact, Blog, **Messages (chat, v1.4)** (+ « À propos », ouverte par le logo) ; **widget de chat** flottant (photo de profil) sur le bureau.
- **Application Admin** (« Réglages », icône engrenage) : **visible dans le Dock uniquement après connexion**. Elle regroupe les sections **Projets** (CRUD, ordre, mise en avant, upload d'image), **Blog** (articles), **Prospection** (CRM léger), **Messages** (formulaires de contact reçus), **Chat** (v1.4), **Apparence** (v1.3) et **Compte** (v1.4).
- **Mobile (< 768 px)** : mode dégradé type iOS — barre d'état, grille d'icônes, une app en plein écran avec bouton retour, pas de fenêtres.
- **Animations** : choisies plus tard par l'utilisateur → toutes centralisées dans `client/src/animations/` (presets framer-motion nommés), consommées par nom.

## 1 bis. Apparence (v1.3)

L'admin choisit, sans redéploiement, le **fond d'écran** (scène 3D par défaut **ou** image fixe) et la **photo de profil** du site. Contrat : API.md §6 bis.

| Couche | Élément | Statut |
|---|---|---|
| Base | `server/src/db/migrations/002_site_settings.sql` : table `site_settings` à **une seule ligne** (`id = 1`, `CHECK`), ligne par défaut insérée par la migration elle-même (donc aussi sur une base déjà seedée) ; `seed.ts` fait un `INSERT OR IGNORE` de secours | **fait** (backend) |
| API | `GET /api/settings` (public) → `SiteSettings` ; `PATCH /api/settings` (admin, sémantique PATCH, URL `/uploads/…`, `/assets/…` ou `https://` ≤ 500 car., `wallpaperMode = "image"` exige une image après fusion) — `routes/settings.ts`, `schemas/settings.ts`, `services/settings.service.ts` | **fait** (backend) |
| Client — données | `client/src/api/settings.ts` (`getSettings`, `updateSettings`, via `apiFetch`) + **store zustand `client/src/store/settings.ts`** : `{ settings: SiteSettings \| null; status: "idle" \| "loading" \| "ready" \| "error"; load(); update(patch) }`. `load()` appelé **une fois** au démarrage (`App.tsx`) ; en erreur, on garde les valeurs par défaut (`three`, avatar `/assets/avatar.webp`) — le site ne doit jamais casser si l'API est indisponible. `update()` remplace l'état par la réponse du PATCH → le bureau change **immédiatement** sans recharger. | à faire (F18) |
| Client — affichage | `Wallpaper` : `wallpaperMode === "image"` → image plein écran (`object-fit: cover`, fondu à l'arrivée, repli sur la scène 3D si l'image échoue) ; sinon scène 3D actuelle. Même logique sur l'écran d'accueil mobile. `Avatar` (`apps/shared/Avatar.tsx`) lit `avatarUrl ?? "/assets/avatar.webp"` : À propos, CV, Contact, menu du logo. | à faire (F18) |
| Admin | Nouvelle section **« Apparence »** dans la barre latérale de l'Admin (après Messages) : `client/src/apps/admin/appearance/AppearanceAdmin.tsx`. Contrôle segmenté « Scène 3D / Image » ; champ image = `ImageField` existant (URL ou téléversement via `POST /api/uploads`, puis `PATCH`) avec aperçu miniature du bureau ; champ photo de profil (aperçu rond, bouton « Rétablir la photo par défaut » → `avatarUrl: null`) ; erreurs 400 affichées sous le champ concerné (`details[].path`) ; toast « Apparence mise à jour ». | à faire (F18) |

### 1 bis.1 Bureau configurable (v1.5)

`SiteSettings` (API §6 bis) pilote tout le bureau ; Admin > Apparence en est l'éditeur unique, avec **aperçu miniature du bureau** mis à jour en direct.

| Élément | Réglage | Rendu |
|---|---|---|
| Fond | `wallpaperMode` `scene`/`image`, `wallpaperScene`, `wallpaperImageUrl` | Registre **`client/src/wallpaper/scenes.ts`** : `{ id, label, preview, component: lazy(...) }[]` — `city-night` (existant) + **au moins 2 nouvelles scènes animées** maison (ex. `aurora`, `ocean-night`, `starfield`), légères (canvas/Three.js, pause onglet masqué, `prefers-reduced-motion` ⇒ image fixe de la scène). Id inconnu ⇒ `city-night`. Admin : galerie de vignettes cliquables + option « Image » (ImageField). |
| Widget photo | `photoWidget { enabled, imageUrl, size }` | À **gauche** du bureau, **photo seule, sans texte** (coins arrondis façon widget Sonoma) ; `imageUrl ?? avatarUrl ?? /assets/avatar.webp` ; tailles small/medium/large (ex. 120/170/230 px). Admin : interrupteur, ImageField, contrôle segmenté de taille. |
| Texte d'accueil | `headline { enabled, title, subtitle }` | **Centré en haut**, sous la barre de menus, texte blanc léger avec ombre douce, **sans cadre ni panneau**. Admin : interrupteur, 2 champs avec compteur (80 / 160). |
| Widgets | `widgets { calendar }` | Widget calendrier façon Sonoma (existant dans `os/DesktopWidgets.tsx`). Admin : un interrupteur par widget. Ajouter un widget = nouvelle clé booléenne (version mineure du contrat). |

La carte de visite actuelle de `DesktopWidgets.tsx` est remplacée par le widget photo + le texte d'accueil (à valider visuellement par le team-lead).

## 1 ter. Direction artistique — macOS haute fidélité (consigne utilisateur)

Le rendu doit être **hautement fidèle à macOS Sonoma / Sequoia**. Référence visuelle fournie par l'utilisateur (capture de son propre bureau) : **`docs/reference/bureau-reference.png`** ; état du site avant la refonte : `docs/reference/etat-avant-refonte.png`. Ces captures sont privées : ne jamais les publier ni les servir depuis `client/public/`.

À reproduire (constaté sur la référence) :
- **Barre de menus** ~24 px, translucide (`backdrop-filter: blur(…) saturate(…)`) **sans fond opaque**, texte blanc 13 px avec léger ombrage ; à gauche logo puis **nom de l'app active en gras** (« Finder » par défaut) puis menus (Fichier, Édition, Présentation, Aller, Fenêtre, Aide) ; à droite icônes d'état monochromes (Wi-Fi, batterie, recherche, centre de contrôle) puis date/heure au format `Lun. 26 oct. 18:48`.
- **Dock** flottant, coins très arrondis (~18–22 px), verre dépoli clair avec bordure fine 1 px semi-transparente, icônes ~48–56 px **au format « squircle »** avec ombre portée, point lumineux sous les apps ouvertes, séparateur vertical fin entre apps et zone droite, **infobulle** au survol (pastille sombre arrondie au-dessus de l'icône, comme « Claude » sur la référence), magnification fluide.
- **Icônes du bureau** alignées en colonnes à **droite** de l'écran, dossiers façon Finder (couleurs vives, onglet), libellé blanc gras avec ombre, **pastille de tag couleur** devant le nom, vignettes d'aperçu pour les fichiers.
- **Fenêtres** : coins ~10–12 px, ombre large et douce, barre de titre unifiée avec la barre d'outils, feux tricolores 12 px (rouge `#ff5f57`, jaune `#febc2e`, vert `#28c840`) dont les glyphes n'apparaissent qu'au survol, barre latérale translucide (vibrancy) façon Finder/Réglages Système, fenêtre inactive = feux gris.
- **Menus déroulants** : verre dépoli, coins ~6 px, survol bleu accent plein, séparateurs fins, raccourcis alignés à droite.
- **Typographie** : pile système `-apple-system, BlinkMacSystemFont, …, system-ui` (rendu SF natif sur Mac, repli propre ailleurs).
- **Mode sombre** par défaut (cohérent avec la référence et le fond nocturne) ; contrastes AA conservés.

**Interdits (droits / marques)** : pas de logo Apple (le monogramme « R » existant remplace la pomme), **aucun fichier de police Apple embarqué** (SF Pro / New York : utiliser uniquement la pile système ci-dessus, jamais de `@font-face` vers ces polices), **aucun fond d'écran officiel Apple** ni copie d'icônes d'apps Apple (Finder, Safari, Réglages…) : icônes et fonds dessinés maison ou libres de droits. Les noms de menus génériques (Fichier, Édition…) sont autorisés.

## 1 quater. Chat et compte admin (v1.4)

Contrat : API.md §2 (compte) et §6 ter (chat). Textes de l'interface : CONTENT.md §1 « Chat ».

**Chat direct (inspiré du ChatWidget de V2) — sans bot FAQ ni bouton « Parler à Ressane », sans IA ni WebSocket** (décision utilisateur). Le visiteur écrit directement ; **la conversation est créée au premier envoi** (`POST /api/chat/conversations` avec `message`), les envois suivants passent par `POST …/messages`.
- **Widget** (F20) : sur le bureau, bulle ronde flottante en bas à droite **au-dessus du Dock** avec la photo de profil (`settings.avatarUrl`), halo animé, pastille verte et badge de non-lus ; au clic, **panneau texte** compact (fil de discussion + champ de saisie, message d'accueil statique non envoyé au serveur). Sur mobile : icône dans la grille + écran plein.
- **App « Messages »** (F21, `AppId = "messages"`, icône bulle dans le Dock) : même conversation dans une fenêtre façon **iMessage** (bulles bleues à droite, grises à gauche, horodatage groupé, indicateur « Distribué », champ arrondi). Widget et app partagent **un seul store** `client/src/store/chat.ts` (`session` `{ id, token }` persistée en `localStorage` clé `chat_session`, `messages`, `status`, `unread`, `start()`, `send()`, `poll()`, `ping()`) et **un seul polling** (API §6 ter : 4 s / 20 s / arrêt onglet masqué, une requête en vol) + **ping de présence toutes les 10–15 s** tant que le widget ou l'app est ouvert.
- **Admin > Chat** (F21) : liste des conversations (non-lues d'abord, badge `unreadTotal`, point vert « en ligne »), fil de la conversation, réponse, marquer lu (automatique à l'ouverture via `PATCH read`), fermer / rouvrir, supprimer (confirmation), « Créer un prospect » si un e-mail est connu (même logique que Messages).
- **Serveur** (B14) : migration `003` (avec le compte, proposition backend) : `chat_conversations` (**id TEXT = UUID généré par le serveur**, hash du jeton visiteur, `notified_at`, `last_seen_at`…), `chat_messages` (id auto-incrémenté = curseur `after`), `routes/chat.ts` (visiteur + inbox), `services/chat.service.ts`, `schemas/chat.ts`, middleware de jeton visiteur (`X-Chat-Token`, hash SHA-256, comparaison temps constant), 3 limiteurs (`chatStart` 3/30 min, `chatMessage` 20/min/IP, `chatPoll` 60/min/IP) et exclusion des lectures/ping du chat du limiteur global, route `ping` (présence, « en ligne » < 30 s), notification mail à la création et aux messages visiteur (max 1 / 15 min / conversation), `X-Chat-Token` dans les en-têtes CORS autorisés.

**Compte admin en base**
- **Serveur** (B15) : migration `003` (ligne unique `id = 1` : `email`, `password_hash`, `token_version` = 0, `created_at`, `updated_at`) ; amorçage **en code à l'initialisation de `createApp`** (pas dans le seed, pour que les tests qui font `migrate()` + `createApp()` aient un compte) si vide depuis `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH`/`ADMIN_PASSWORD` (le clair est haché, bcrypt coût 12) ; login et `requireAdmin` lisent la base ; JWT avec `tv` (jeton sans `tv` = `tv 0`, donc pas de déconnexion au déploiement) ; `PATCH /api/auth/password` et `/account` (+ `accountLimiter`) ; script `scripts/resetAdmin.ts` (`npm run reset-admin`) pour la récupération.
- **Client** (F22) : section **Admin > Compte** (`apps/admin/account/AccountAdmin.tsx`) : formulaire « Changer le mot de passe » (actuel, nouveau 12 caractères min. et 72 octets UTF-8 max. — `new TextEncoder().encode(v).length` —, confirmation côté client), formulaire « Changer l'e-mail » (nouvel e-mail + mot de passe actuel) ; erreurs 400 sous le champ (`details[].path`) ; au succès, **remplacer le jeton du store auth** par celui de la réponse (`setSession`) puis toast « Mot de passe modifié » / « E-mail modifié ». Les autres sessions (autres appareils) reçoivent 401 → déconnexion « Session expirée ». Les jetons émis avant v1.4 restent valables (`tv 0`).

## 1 quinquies. CV réel, fond vidéo, Terminal (v1.6)

Contrat : API.md §3 bis (uploads vidéo/PDF, `Range`), §6 bis (`video`, `cvUrl`, `headline.backdrop`), §6 quater (Terminal). Contenu : CONTENT.md §1, §2, §3, §4, §9.

- **CV réel** (F25) : `content/cv.ts` et `content/profile.ts` reprennent **exactement** CONTENT.md §4 (titre « Développeur Web Junior »). PDF copié en `client/public/assets/CV-MESSIOUGHI-RESSANE.pdf` ; l'app CV affiche/télécharge `settings.cvUrl` (aperçu en `<iframe>` de même origine, bouton « Télécharger ») ; Admin > Apparence (ou section « CV ») : remplacer le PDF (upload `kind: "pdf"` → `PATCH { cvUrl }`), « Rétablir le CV par défaut ». **Le numéro de téléphone n'apparaît jamais dans l'UI ni dans `content/`** (il n'existe que dans le PDF ; décision utilisateur).
- **Fond vidéo** (B17, F24) : mode « Vidéo » dans Admin > Apparence (upload MP4/WebM avec barre de progression, poster facultatif, aperçu) ; `<video autoplay muted loop playsinline>` plein écran (desktop + mobile), `object-fit: cover`, pause onglet masqué, poster si reduced-motion ou échec. Serveur : familles d'upload, signatures `ftyp`/EBML/`%PDF-`, limites par famille, `Range` sur `/uploads`.
- **Terminal** (B18, F26, F27) : app `terminal` (Dock + Spotlight + mobile), fenêtre façon Terminal macOS (fond sombre translucide, police monospace système, invite `ressane@portfolio ~ %`), historique ↑/↓, complétion Tab (intégrées + commandes de l'admin), `Ctrl+L` = `clear`. Intégrées non modifiables : `help` (intégrées puis commandes admin avec description, ordre `order`), `clear`, `whoami` (nom, titre, profil du CV), `ls` (apps ouvrables), `history`. Commande inconnue : `zsh: command not found: <saisie>`. **Aucune exécution serveur** : le client interprète `print` / `open-app` / `open-url` / `sequence` (API §6 quater ; texte rendu comme texte, jamais `innerHTML`). **Admin > Terminal** : liste réordonnable (dnd-kit, `PUT /order`), activer/désactiver, éditeur d'action par type (lignes avec aperçu des couleurs, sélecteur d'app, URL https (nouvel onglet), étapes de séquence ≤ 10), erreurs 400/409 sous les champs. Serveur : migration `006_terminal_commands.sql`, service, schéma zod en union discriminée, noms réservés, seed CONTENT §9.
- **GitHub / LinkedIn** (F30) : décision utilisateur finale → liens vers les **vrais sites** dans un nouvel onglet (`target="_blank" rel="noopener noreferrer"`) . **Remplacé en v1.7** : Safari interne rétabli (§1 sexies).
- **Texte d'accueil** (F30) : `headline.backdrop = "glass"` (défaut) → panneau verre translucide (vibrancy, rayon 18 px, ombre légère) derrière le titre/sous-titre ; `"none"` → texte seul avec ombre portée ; choix dans Admin > Apparence. Remplace la consigne v1.5 « sans panneau ».

## 1 sexies. Safari, bureau personnalisable, Musique, QuickTime (v1.7)

Contrat : API §6 bis (`desktop`), §6 septies (pistes audio), §6 quater (`inSafari`), §6 quinquies (GitHub/Safari), §6 sexies (vidéos).
- **Safari** (F28, F29) : app `safari` ; pages GitHub (`/api/github/profile`, états chargement/`stale`/502) et LinkedIn (`content/cv.ts`) ; adresse = URL réelle ; bouton « Ouvrir sur github.com / linkedin.com » ; jamais de formulaire de connexion ; pas de logos officiels. `os/openUrl.ts` : liens GitHub/LinkedIn du site → Safari ; `open-url` avec `inSafari`.
- **Bureau** (F31) : ids d'éléments `app:<appId>` (icônes du bureau), `widget:photo`, `widget:calendar`, `widget:headline`, `shortcut:<id>` (liste exportée par `os/desktop/items.ts`). Admin > Bureau : aperçu du bureau, glisser-déposer (positions en % de la zone), masquer, libellé, icône (upload image), raccourcis (open-app / open-url / open-file) → `PATCH { desktop }`. Visiteur : glisser en mémoire seulement, rien n'est persisté. Mobile : positions ignorées ; masquage, libellé, icône appliqués.
- **Musique** (F32, v1.7.1) : app `music` « Musique », lecteur sombre et vert **sans logo ni nom Spotify** (pochette, titre/artiste, lecture/pause, précédent/suivant, barre de progression, volume, liste) ; `useFetch('/api/tracks')`, `<audio>` (Range) ; Admin > Musique : CRUD, ordre, upload audio + pochette (durée lue via `loadedmetadata`). Aucun service tiers.
- **QuickTime Player** (F33) : app `quicktime`, liste des vidéos publiées + lecteur `<video controls>` (poster) ; Admin > Vidéos : CRUD, ordre (dnd-kit), upload vidéo + poster.
- **Client seul** (F34) : Blog en app dédiée style Finder coloré ; icônes des technos du CV (`simple-icons`, CC0) ; éléments de bureau supplémentaires.

## 1 septies. Démarrage, cookies, historique, YouTube (v1.8)

- **Démarrage** (F37) : à la 1re visite seulement (clé `localStorage` `boot_seen`, confort, pas un traceur) : lignes `boot.lines` défilant sur fond noir (police monospace système, délai `delayMs / speed`, lignes `hidden` tirées 1/`hiddenChance`), puis écran de session (avatar si `showAvatar`, `welcomeText`), puis bureau. Passer : Échap, clic ou bouton « Passer ». Reduced-motion : affichage quasi immédiat (≤ 1 s). `boot.enabled = false` → jamais. Admin > Démarrage : éditeur de lignes (texte, couleur, délai, cachée), réordonner, aperçu, « Rejouer » (efface `boot_seen` localement).
- **Cookies** (F38) — **remplacé en v1.10 par F55 (information sans consentement, notification « OK »)** : notification haut à droite (Oui/Non), choix `localStorage` `consent` = `granted|denied` ; tant qu'aucun choix : comportement « refusé ». Commande l'envoi de l'historique et le chargement YouTube. Page Confidentialité (CONTENT §11) ; changement de choix dans le Centre de contrôle.
- **Historique** (B26, F39) : client : `sessionId` UUID en `sessionStorage`, POST après chaque commande **si `consent = granted`** (sans bloquer le Terminal, erreurs ignorées). Admin > Historique : tableau paginé, filtres (texte, dates, inconnues), export CSV, suppression (plage / tout, confirmation).
- **YouTube** (F40) : règles API §6 quinquies ; vignette tant que pas de consentement.
- **Centre de contrôle** (F41) : bascule « Fond photo / Fond vidéo » si `wallpaperImageUrl` **et** `wallpaperVideoUrl` définis ; préférence en mémoire + `localStorage` `wallpaper_pref`, n'appelle pas l'API ; défaut = réglage admin.

## 1 octies. Easter eggs, accent orange, bouton CV, visites (v1.10)

- **Easter eggs** (API §6 decies) : atelier Admin dédié, table `easter_eggs`, actions = schéma Terminal partagé (`server/src/schemas/actions.ts`, côté client un exécuteur unique `client/src/os/actions/runAction.ts` utilisé par le Terminal et les eggs). Déclencheurs écoutés par un seul gestionnaire global (`client/src/os/eggs/`), chargé en différé.
- **Accent** (`accentColor`, défaut **orange**) : jetons CSS sur `:root[data-accent]` — `--accent` (teinte vive : sélection, curseurs, bascules, anneau de focus), `--accent-fill` (fond de bouton plein), `--accent-on-fill` (texte sur ce fond), `--accent-text` (liens/texte accent). Valeurs (contrastes calculés, WCAG AA) :

| Preset | `--accent` clair / sombre | `--accent-fill` (clair et sombre) | `--accent-on-fill` | `--accent-text` clair / sombre |
|---|---|---|---|---|
| orange (défaut) | `#FF9500` / `#FF9F0A` | `#C2410C` (5.18:1) | `#FFFFFF` | `#C2410C` / `#FF9F0A` |
| blue | `#007AFF` / `#0A84FF` | `#0064D1` (5.61) | `#FFFFFF` | `#0064D1` / `#0A84FF` |
| purple | `#AF52DE` / `#BF5AF2` | `#8E3BBE` (5.97) | `#FFFFFF` | `#8E3BBE` / `#BF5AF2` |
| pink | `#FF2D55` / `#FF375F` | `#C8193F` (5.73) | `#FFFFFF` | `#C8193F` / `#FF375F` |
| red | `#FF3B30` / `#FF453A` | `#C9241B` (5.60) | `#FFFFFF` | `#C9241B` / `#FF453A` |
| yellow | `#FFCC00` / `#FFD60A` | `#FFCC00` (11.1) | **`#1D1D1F`** | `#8A6A00` / `#FFD60A` |
| green | `#28CD41` / `#32D74B` | `#1E7F33` (5.07) | `#FFFFFF` | `#1E7F33` / `#32D74B` |
| graphite | `#8E8E93` / `#98989D` | `#5E5E63` (6.45) | `#FFFFFF` | `#5E5E63` / `#98989D` |

  `--accent-text` sombre mesuré sur `#1E1E1E` (≥ 4.57) ; clair sur `#FFFFFF` (≥ 5.07). Anneau de focus : `--accent` + liseré intérieur `--accent-fill` (≥ 3:1 sur les deux thèmes). Plus **aucune couleur d'accent codée en dur** (bleu actuel) dans `client/src` : tout passe par ces jetons (y compris Admin, bulles iMessage envoyées, sélection Finder, bascules).
- **Bouton CV** (`cvButton`) : bureau (sous le texte d'accueil, ou widget `widget:cv-download`), écran d'accueil iOS, app CV (toujours), intégrée Terminal `cv download`.
- **Visites** (API §6 undecies) : beacon minimal (`client/src/analytics/visit.ts`, < 1 Ko, sans dépendance), widget « Visiteurs » bureau + iOS, Admin > Visites (graphique SVG maison + tableau accessible). Mention ajoutée à la page Confidentialité (CONTENT §11).
- **Parcours + replay** (API §6 duodecies) : session = visite (`visitId` en mémoire) ; traqueur de parcours `client/src/analytics/journey.ts` (pages, apps, Safari) ; replay `rrweb` (`client/src/analytics/replay.ts`, `import()` différé) ; lecteur `rrweb-player` isolé en iframe `srcdoc` sans `allow-same-origin`. **Versions exactes de `rrweb` et `rrweb-player`** : choisies par le frontend, transmises au **team-lead qui seul installe**.
- **Information sans consentement** (API §6 terdecies, décision utilisateur) : notification « OK » ; plus de store `consent` (F38 remplacé) ; YouTube et badge LinkedIn en click-to-load ; page Confidentialité réécrite (CONTENT §11) ; Admin > RGPD ; **aucune opposition intégrée, GPC/DNT ignorés** (décision utilisateur finale) ; droits par e-mail avec l'id de session. **Risque juridique résiduel** consigné (API §6 terdecies), revu par securite (S2).
- Contraintes : migrations avant services ; tout réglable dans l'Admin ; Lighthouse a11y **1.00** ; widget, beacon et eggs chargés en différé (aucun impact sur le premier rendu).

## 1 nonies. Plans, Terre, thèmes, fenêtres Sequoia, Skull, Fibonacci, Assistant (v1.11)

- **Nouvel agent `apps`** : possède **uniquement** `client/src/apps/{maps,earth,skull,assistant,notes}/` (et rien d'autre) ; frontend garde le reste de `client/` (registre d'apps, Admin, OS, eggs, replay). Contrats internes : `apps/maps` exporte `MapPicker` (sélection d'un point, utilisé par l'Admin) ; Plans et Terre émettent l'événement `geo:moveend` `{ app, lat, lng, zoom }` consommé par le gestionnaire d'eggs (frontend) ; Skull et Assistant lisent `settings.skull` / `settings.assistant`. Apps chargées en **lazy** (`import()` via le registre).
- **Dépendances** (versions exactes choisies par `apps`, **installées par le team-lead**) : `maplibre-gl` ; éventuelle bibliothèque de recherche floue légère. three.js déjà présent.
- **Thèmes** (`settings.theme`, API §6 quattuordecies) : jetons CSS dérivés (matériaux, rayons, ombres actives/inactives, échelle de police, contraste accru, transparence réduite, Dock, barre de menus, feux graphite, grand curseur) ; export/import JSON.
- **Fenêtres Sequoia** (frontend) : barre de titre unifiée, ombre active/inactive, redimensionnement 8 bords, tiling (glisser au bord, menu du bouton vert : gauche/droite/quarts/plein), double-clic sur la barre = zoom, plein écran, Mission Control simplifié (F3), `Cmd+\`` pour changer de fenêtre ; **Admin refait façon Réglages Système** (barre latérale + recherche, sections, contrôles natifs : cases, interrupteurs, menus, segmented controls) ; **`cursor: pointer`** sur tout élément cliquable (règle globale + audit).
- **Replay « tout voir »** (décision utilisateur, API §6 duodecies v1.11) : masquage levé sauf mots de passe ; blocages Admin/Contact/chat/connexion conservés ; événements `wallpaper` et `frame`.

## 1 decies. iPhone fidèle, blocs, Livre, barre de menus, Corbeille Finder, mémo vocal, Terre en relief, performances (v1.12)

- **Priorité 1 — iPhone fidèle (frontend, `client/src/mobile/`)** : pages d'accueil multiples (balayage horizontal à inertie et accroche, points de page, Dock fixe) ; **page de gauche = Spotlight/widgets** (recherche apps + contenu) ; **Bibliothèque d'apps tout à droite** (catégories automatiques en dossiers 2×2, recherche, liste alphabétique) ; **Centre de contrôle** en tirant du coin haut droit (ressort, fermeture au glissé vers le haut) : Wi-Fi, mode avion, Bluetooth, son (curseur), luminosité (curseur → filtre CSS réel), lampe torche **simulée** (halo plein écran blanc), mode sombre, rotation verrouillée (décoratif) ; état **local** (aucune route). Écran d'app façon iOS : **barre de navigation à grand titre** qui se réduit au défilement, **listes groupées en encart**, **sheets** (détentes medium/large, poignée, glissé pour fermer), **geste de retour** depuis le bord gauche (`touch-action`, seuil 20 px), barre d'accueil (glisser vers le haut = retour à l'accueil). Gestes via **framer-motion** (déjà installé) et Pointer Events : **aucune nouvelle dépendance**. Respect de `prefers-reduced-motion` et des animations centralisées (`client/src/animations/` : nouveaux presets `iosPage`, `iosSheet`, `controlCenter`, `appLaunch`).
- **Éditeur de blocs (frontend, `apps/admin/blocks/` + `components/blocks/`)** : un seul composant `BlockEditor` (blog + pages) et un seul `BlockRenderer` public (aucun HTML). Texte riche via **Tiptap 3** (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` — qui inclut Link et Underline en v3 —, `@tiptap/extension-text-align` ; **3.32.0 exacte**, MIT, publiée le 2026-10-13 ; 3.32.1 écartée car trop récente) **dans l'éditeur uniquement** (chunk Admin lazy), converti en `Inline[]` à l'enregistrement ; réordonnancement par `@dnd-kit` (déjà installé) ; panneau d'inspecteur (alignement, largeur, fond) ; insertion par « / » ; brouillon/publier ; **Aperçu** plein écran (même `BlockRenderer`) ; autosauvegarde locale du brouillon non enregistré (`localStorage`, try/catch). Blog public **refait** : colonne de lecture 680–720 px, typographie éditoriale (échelle, interlignage 1.6–1.7), couverture, temps de lecture, table des matières (h2/h3), images responsives (`imageVariants`), mode sombre soigné.
- **Livre (apps, `client/src/apps/book/`)** : lecteur + éditeur de planches (Admin l'importe comme `MapPicker`, contrat : `apps/book` exporte `ComicEditor` et `ComicReader`).
- **Terre en relief (apps, `apps/earth/`)** : EOX s2cloudless 2016 + DEM Terrarium + hillshade, `terrain`, inclinaison/rotation (contrôles + gestes à deux doigts), attributions ; pas d'arbres 3D (Google 3D Tiles exclus).
- **Barre de menus (frontend)** : icônes Disponibilité et Batterie avec infobulles (contenu `settings.statusBar`) ; menu **Wi-Fi** façon macOS (liste des connexions avec photo ronde, nom, barres de signal ; clic → LinkedIn nouvel onglet) ; **menu R** : « Redémarrer… » visible **de tous** (confirmation macOS « Voulez-vous vraiment redémarrer ? ») → rejoue le démarrage MS-DOS (`settings.boot`) puis le bureau, sans recharger la page ni perdre la session admin.
- **Dock (frontend)** : dossier **« Applications » tout à gauche** (avant Finder/apps), clic → pile en **grille** (comme les piles macOS : fond matériau, flèche vers l'icône, défilement si > 20) listant toutes les apps du registre (+ pages `showInDock`).
- **Corbeille = Finder (frontend, `apps/trash/`)** : fenêtre Finder (barre latérale, vues icônes/liste/colonnes, barre de chemin, Coup d'œil) en lecture seule ; Admin > Corbeille.
- **Mémo vocal (frontend, `apps/voice/`)** : enregistreur façon Dictaphone (onde temps réel via `AnalyserNode`, chronomètre, limite), consentement, réécoute, envoi ; Admin > Messages vocaux.
- **Performances (frontend + qa)** : budgets — JS initial (bureau, gz) **≤ 180 Ko**, CSS initial ≤ 40 Ko, aucun chunk lazy > 350 Ko gz hors three/maplibre, LCP mobile ≤ 2.5 s (Lighthouse mobile simulé ≥ 0.90), CLS < 0.05, INP < 200 ms ; `modulepreload` des seuls chunks du bureau, `fetchpriority="high"` + `<link rel="preload">` de l'image LCP (fond d'écran au format WebP adapté à la largeur), polices `font-display: swap` + préchargement d'une seule graisse, images `loading="lazy"`/`decoding="async"` hors écran, `content-visibility` sur les listes longues ; vérification **Chrome, Safari/WebKit, Firefox** desktop et mobile (Playwright 3 moteurs). Animations GPU (`transform`/`opacity`) seulement.
- **Déjà fait (frontend, en direct)** : notification de confidentialité réduite au titre + « Plus d'infos » / « OK ».

## 2. Règle de propriété des fichiers (OBLIGATOIRE)

| Agent | Possède (lecture/écriture) | Peut lire |
|---|---|---|
| **architecte** | racine (`package.json`, `.gitignore`, `.env.example`, `README.md`) + `docs/` | tout |
| **frontend** | `client/` | tout |
| **backend** | `server/` | tout |
| **qa** | `tests/` | tout ; **signale** les bugs (message à l'agent propriétaire / au lead), n'édite **jamais** `client/` ni `server/` |

- Le contrat `docs/API.md` est **figé** une fois livré. Tout besoin de changement → demande à l'architecte, qui versionne le contrat et prévient frontend + backend.
- Un agent qui a besoin d'une dépendance ou d'une variable d'env racine le demande à l'architecte.
- Personne ne modifie les anciens dossiers (lecture seule ; copie d'assets autorisée **vers** son propre dossier).
- **Source de contenu unique : `PORTFOLIO-V2/`.** `PORTFOLIO VITRINE/` ne doit **pas** être utilisé (ni textes, ni assets, ni styles).

## 3. Conventions de code (toutes équipes)

1. **ES Modules partout** : `import`/`export` uniquement, jamais `require`/`module.exports`. Serveur en **TypeScript ESM** (`"type": "module"`, `"module": "NodeNext"` ; imports relatifs avec extension `.js`). Client en TypeScript (Vite).
2. **`async`/`await` partout** : pas de chaînes `.then().catch()`. Les erreurs se gèrent par `try/catch` ou en laissant remonter (Express 5 transmet les rejets des handlers `async` à `errorHandler`). `Promise.all` est autorisé pour paralléliser.
3. TypeScript `strict: true`, pas de `any` implicite ; les types des corps de requête dérivent des schémas zod (`z.infer`).
4. **Aucun secret en dur** : tout passe par `.env` (racine), validé au démarrage. Seules les variables `VITE_*` sont exposées au navigateur, et elles ne contiennent rien de secret.
5. Messages d'erreur utilisateur en **français**. Noms de code (variables, fonctions, fichiers) en anglais.
6. Pas de `console.log` en prod côté serveur : utiliser le logger (`pino`).

## 4. Choix techniques (justifiés)

| Domaine | Choix | Pourquoi |
|---|---|---|
| Monorepo | npm workspaces `client` + `server`, `concurrently` à la racine | Un seul `npm install`, scripts unifiés, pas d'outil supplémentaire pour 2 paquets. |
| Langage serveur | **TypeScript ESM**, `tsx watch` en dev, `tsc` pour la prod | Cohérence avec le client ; types inférés depuis zod = une seule source de vérité validation + types ; `tsx` évite une config de build en dev. |
| Framework HTTP | **Express 5** | Demandé ; propage nativement les erreurs des handlers `async`. |
| Middlewares | Fichiers séparés dans **`server/src/middlewares/`** : `auth.ts` (`requireAdmin`, `optionalAuth`), `validate.ts` (`validate(schemas)`), `rateLimit.ts` (`loginLimiter`, `contactLimiter`, `uploadLimiter`, `globalLimiter`), `cors.ts` (depuis `CORS_ORIGIN`), `upload.ts` (multer), `errorHandler.ts` (`errorHandler` + `notFound`) | Exigence utilisateur ; chaque préoccupation est testable et réutilisable. |
| Stockage | **SQLite via `better-sqlite3`** | Filtres/tris/pagination du CRM et du blog triviaux en SQL, transactions atomiques (réordonnancement des projets), un seul fichier facile à sauvegarder, `:memory:` pour les tests. Contrepartie : module natif (prébuilds Node 20/22 macOS/Linux). |
| Migrations | Fichiers `.sql` numérotés + table `schema_migrations`, appliqués au démarrage | Simple, sans ORM. |
| Validation | **zod** : corps, query, params **et variables d'environnement** | Demandé ; messages FR. |
| Config | `server/src/config/env.ts` : `dotenv` charge `../.env` (racine), zod valide, **arrêt immédiat** avec la liste des variables manquantes/invalides | Exigence utilisateur : échouer tôt et clairement. |
| Auth | (v1.4 : compte en table `admin_account`, amorcé depuis l'env) `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (bcrypt via **bcryptjs**) ou `ADMIN_PASSWORD` (dev) → **JWT** HS256 avec `tv` (révocation par `token_version`) (`jsonwebtoken`), en-tête `Authorization: Bearer` | Un seul admin → pas de table users. Bearer plutôt que cookie : pas de CSRF. `bcryptjs` pur JS évite un 2ᵉ module natif. |
| Upload | **multer** (stockage disque dans `UPLOAD_DIR` = `server/uploads/` par défaut, nom UUID, filtre MIME + extension, limite `UPLOAD_MAX_MB`), servi par `express.static` sur `/uploads` | Permet URL **ou** upload d'image pour les projets/articles, sans service externe. |
| Sécurité HTTP | `helmet`, `cors`, `express-rate-limit`, `express.json({ limit: "1mb" })` | Standard, déjà utilisé dans PORTFOLIO-V2. |
| Mail | **nodemailer**, désactivé si `MAIL_ENABLED=false` ou si `SMTP_HOST`/`MAIL_TO` vide | Les messages sont **toujours** stockés en base → rien n'est perdu sans SMTP (Admin > Messages). |
| Logs | `pino` + `pino-http` (`pino-pretty` en dev) | Léger, structuré. |
| Client | **React 19 + Vite (dernière majeure stable, V2 utilisait Vite 8) + TypeScript strict** | Demandé. |
| Styles | **Tailwind CSS v4** (`@tailwindcss/vite`) | Demandé ; même version que PORTFOLIO-V2 (4.2). |
| 3D | `three` + `@react-three/fiber` v9 + `@react-three/drei` v10 | Compatibles React 19 ; scène chargée en `lazy()`. |
| Fenêtres | **`react-rnd`** (drag + resize) ; état dans **zustand** | Robuste (bornes, poignées) ; store global minuscule sans provider. |
| Animations | **framer-motion** via presets centralisés | Demandé ; `AnimatePresence` pour ouverture/fermeture/réduction. |
| Réseau client | **`client/src/lib/api.ts`** (`apiFetch`) + **`client/src/hooks/useFetch.ts`** — **tous** les appels réseau passent par eux (pas de react-query, pas d'axios, pas de `fetch` direct ailleurs) | Exigence utilisateur ; une seule porte d'entrée pour base URL, jeton, erreurs typées et annulation. |
| Markdown | `react-markdown` + `remark-gfm` + `rehype-sanitize` | Blog, descriptions de projets, notes prospects ; assainissement côté client. |
| Formulaires | `react-hook-form` + `zod` (`@hookform/resolvers`) | Mêmes règles que l'API côté client. |
| Réordonnancement | `@dnd-kit/sortable` (Admin > Projets) | Glisser-déposer accessible au clavier. |
| Icônes | `lucide-react` + icônes d'apps maison (`client/public/icons/`) | |
| Routage | **Pas de react-router.** App ouverte ⇄ hash (`#/blog/mon-article`, `#/projets/portfolio-v2`) | Un bureau n'a pas de pages ; le hash suffit pour partager un lien. |
| Tests | **vitest** + **supertest** (`tests/api`), **@testing-library/react** + jsdom (`tests/client`), **Playwright** (`tests/e2e`) | Dépendances installées à la racine car `tests/` n'est pas un workspace. |
| Prod | `npm run build` puis `npm start` : Express sert l'API, `/uploads` **et** `client/dist` (fallback SPA) si `SERVE_CLIENT=true` | Un seul process sur le VPS derrière Nginx. |

Versions Node : **Node ≥ 20.11** (`engines` racine).

## 5. Variables d'environnement

Un seul fichier `.env` **à la racine** (modèle commenté : `.env.example`). Le serveur le lit via `dotenv` (chemin résolu vers la racine), Vite via `envDir: ".."`.

| Variable | Côté | Requise | Défaut | Rôle |
|---|---|---|---|---|
| `NODE_ENV` | server | non | `development` | `development` \| `production` \| `test` |
| `PORT` | server | non | `3001` | Port HTTP |
| `HOST` | server | non | `0.0.0.0` | Adresse d'écoute (IP ou `localhost`, zod) ; `127.0.0.1` en déploiement PM2 (docs/DEPLOY-PM2.md), `0.0.0.0` en Docker |
| `CORS_ORIGIN` | server | **oui** | — | Origine(s) autorisée(s), séparées par des virgules |
| `JWT_SECRET` | server | **oui** | — | ≥ 32 caractères ; en production ≥ 12 caractères distincts |
| `JWT_EXPIRES_IN` | server | non | `12h` | Format `jsonwebtoken` (`12h`, `7d`…), **30 j max** ; **2h recommandé en production** (audit S-03) |
| `TRUST_PROXY` | server | non | `loopback` | (v1.9, audit S-08) liste (virgules) de `loopback`, `linklocal`, `uniquelocal`, IP, CIDR — ou entier 0..5 (sauts) ; `true` refusé au démarrage ; **(v1.9.1, S-17) CIDR plus large que `/8` (v4) ou `/16` (v6) refusé** |
| `ADMIN_EMAIL` | server | **oui** | — | E-mail de connexion admin |
| `ADMIN_PASSWORD_HASH` | server | **oui en prod** | — | Hash bcrypt |
| `ADMIN_PASSWORD` | server | sinon | — | Mot de passe clair (≤ 72 octets), **refusé si `NODE_ENV=production`** ; ignoré si un hash est défini |
| `BCRYPT_COST` | server | non | `12` | Coût bcrypt des nouveaux hachages : entier 10–15 ; 4–9 accepté **uniquement si `NODE_ENV=test`** (refusé au démarrage sinon) |
| `DATABASE_PATH` | server | non | `./data/portfolio.db` | Relatif au dossier `server/` ; `:memory:` accepté |
| `UPLOAD_DIR` | server | non | `./uploads` | Relatif au dossier `server/` (→ `server/uploads/`) ; créé au démarrage |
| `UPLOAD_MAX_MB` | server | non | `5` | Taille max d'une **image** uploadée |
| `GITHUB_USERNAME` | server | non | — | (v1.7) Utilisateur de `/api/github/profile` ; absent → 404 |
| `GITHUB_TOKEN` | server | non | — | (v1.7) Jeton facultatif (quota), jamais renvoyé ni journalisé |
| `UPLOAD_AUDIO_MAX_MB` | server | non | `20` | (v1.7.1) Taille max d'un fichier audio |
| `UPLOAD_VIDEO_MAX_MB` | server | non | `50` | (v1.6) Taille max d'une **vidéo** uploadée (MP4/WebM), nombre 0 < x ≤ 1024 ; PDF : 10 Mo fixe |

| `APP_TIMEZONE` | server | non | `Europe/Paris` | « Aujourd'hui » pour les relances |
| `SERVE_CLIENT` | server | non | `false` | Sert `client/dist` en prod |
| `MAIL_ENABLED` | server | non | `true` | `false` → envoi désactivé même si SMTP renseigné |
| `SMTP_HOST` | server | non | — | Vide → envoi de mail désactivé |
| `SMTP_PORT` | server | non | `587` | |
| `SMTP_SECURE` | server | non | `false` | `true` pour le port 465 |
| `SMTP_USER` / `SMTP_PASS` | server | non | — | Identifiants SMTP |
| `MAIL_FROM` | server | si SMTP | — | Expéditeur |
| `MAIL_TO` | server | si SMTP | — | Destinataire des messages de contact (vide → envoi désactivé) |
| `VITE_API_URL` | client | non | `""` | Base des appels (`""` = même origine, via proxy Vite en dev) |

**(v1.4) `ADMIN_*` = amorçage uniquement** : au 1er démarrage (table `admin_account` vide) le compte est créé depuis ces variables ; ensuite **la base fait foi** (changement d'e-mail / mot de passe dans Admin > Compte). Récupération : remettre `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` dans `.env` puis `npm run reset-admin`. Les règles de validation des variables ne changent pas. Aucune nouvelle variable pour le chat (notification via `MAIL_TO` et le transport SMTP existant).

**Déploiement (v1.6)** : Nginx doit accepter `client_max_body_size 50m` (≥ `UPLOAD_VIDEO_MAX_MB`) sur `/api/uploads` et transmettre l'en-tête `Range` sur `/uploads` (détail : HANDOFF « Déploiement »).

**Validation obligatoire au démarrage** dans `server/src/config/env.ts` (zod). Règles : booléens acceptés `true/false/1/0` ; ports et nombres convertis (`z.coerce`) ; au moins une des deux variables `ADMIN_PASSWORD_HASH` / `ADMIN_PASSWORD` ; en cas d'échec, afficher **toutes** les erreurs (`Variable d'environnement manquante ou invalide : JWT_SECRET (au moins 32 caractères)`) puis `process.exit(1)`. `loadConfig(env)` prend l'objet d'environnement en paramètre (testable) et ne lit jamais `process.env` ailleurs dans le code.

## 6. Arborescence cible

```
NewPortfolio/
├── package.json            # [architecte] workspaces + scripts
├── .gitignore  .env.example  README.md
├── docs/                   # [architecte] PLAN.md, API.md, CONTENT.md
│
├── client/                 # [frontend]
│   ├── package.json  tsconfig.json  vite.config.ts  index.html  eslint.config.js
│   ├── public/
│   │   ├── favicon.ico
│   │   ├── icons/          # icônes d'apps (projects, cv, contact, blog, admin, about)
│   │   └── assets/         # avatar, illustrations, images de projets, cv.pdf (si fourni)
│   └── src/
│       ├── main.tsx  App.tsx            # App choisit <Desktop/> ou <MobileHome/> selon useIsMobile()
│       ├── vite-env.d.ts                # typage de import.meta.env.VITE_API_URL
│       ├── styles/index.css             # @import "tailwindcss"; @theme ; tokens macOS
│       ├── lib/
│       │   └── api.ts                   # apiFetch<T>(), ApiError, apiUpload() — SEUL module qui appelle fetch()
│       ├── api/                         # fonctions par ressource, construites sur apiFetch
│       │   ├── types.ts                 # types recopiés de API.md (Project, Post, Prospect, Paginated…)
│       │   ├── auth.ts  projects.ts  blog.ts  contact.ts  prospects.ts  uploads.ts  health.ts  settings.ts (v1.3)
│       ├── hooks/
│       │   ├── useFetch.ts              # { data, loading, error, refetch } + AbortController
│       │   ├── useIsMobile.ts  useClock.ts  usePrefersReducedMotion.ts
│       ├── store/
│       │   ├── windows.ts               # zustand : fenêtres {id, appId, x,y,w,h, z, minimized, maximized}
│       │   ├── auth.ts                  # zustand persisté (localStorage) : token, expiresAt, email, login(), logout()
│       │   ├── toasts.ts  confirm.ts
│       │   ├── settings.ts              # (v1.3) apparence : settings, status, load(), update()
│       │   └── chat.ts                  # (v1.4) session visiteur persistée, messages, polling unique
│       ├── os/                          # coquille desktop
│       │   ├── Desktop.tsx
│       │   ├── MenuBar/ MenuBar.tsx  AppleMenu.tsx  Clock.tsx
│       │   ├── Dock/ Dock.tsx  DockItem.tsx
│       │   ├── Window/ WindowManager.tsx  Window.tsx  TrafficLights.tsx  WindowTitleBar.tsx
│       │   └── hashSync.ts
│       ├── mobile/ MobileHome.tsx  StatusBar.tsx  AppGrid.tsx  AppScreen.tsx
│       ├── apps/
│       │   ├── registry.ts              # AppDefinition[] (voir §7.2)
│       │   ├── projects/  ProjectsApp.tsx  ProjectCard.tsx  ProjectDetail.tsx
│       │   ├── cv/        CvApp.tsx
│       │   ├── contact/   ContactApp.tsx
│       │   ├── blog/      BlogApp.tsx  PostList.tsx  PostView.tsx
│       │   ├── about/     AboutApp.tsx
│       │   ├── messages/  MessagesApp.tsx  # (v1.4) chat façon iMessage
│       │   ├── login/     LoginApp.tsx  # petite fenêtre e-mail + mot de passe
│       │   └── admin/
│       │       ├── AdminApp.tsx         # barre latérale : Projets | Blog | Prospection | Messages
│       │       ├── projects/ ProjectsAdmin.tsx  ProjectForm.tsx  ImageField.tsx (URL ou upload)  SortableProjectList.tsx
│       │       ├── blog/     PostsAdmin.tsx  PostEditor.tsx (Markdown + aperçu)
│       │       ├── prospection/ ProspectionAdmin.tsx  ProspectList.tsx  ProspectForm.tsx  ProspectStats.tsx  FollowUps.tsx
│       │       ├── messages/ MessagesInbox.tsx
│       │       ├── appearance/ AppearanceAdmin.tsx   # (v1.3) fond d'écran + photo de profil
│       │       ├── chat/ ChatInbox.tsx  ChatThread.tsx  # (v1.4)
│       │       └── account/ AccountAdmin.tsx          # (v1.4) mot de passe + e-mail
│       ├── three/ Wallpaper.tsx  StaticWallpaper.tsx  scenes/DefaultScene.tsx   # Wallpaper choisit 3D ou image selon store/settings
│       ├── wallpaper/                   # fond « ville de nuit » (canvas + parallaxe)
│       ├── animations/                  # SEUL endroit où vivent les paramètres d'animation
│       │   ├── index.ts  presets.ts  transitions.ts  useMotionPreset.ts
│       ├── content/                     # contenu statique restant : profile.ts  cv.ts  skills.ts
│       └── components/ui/               # Button, Input, Textarea, Select, Badge, Spinner, EmptyState, ErrorState, Toast…
│
├── server/                 # [backend]
│   ├── package.json  tsconfig.json
│   ├── data/               # (gitignoré) portfolio.db
│   ├── uploads/            # (gitignoré) images téléversées, servies sur /uploads
│   └── src/
│       ├── index.ts                     # loadConfig → openDb → migrate → createApp → listen ; SIGTERM propre
│       ├── app.ts                       # export function createApp(deps): Express
│       ├── config/env.ts                # loadConfig(env) : zod, erreurs claires
│       ├── db/
│       │   ├── connection.ts  migrate.ts
│       │   ├── migrations/001_init.sql  # projects, posts, contact_messages, prospects, schema_migrations
│       │   ├── migrations/002_site_settings.sql  # (v1.3) site_settings, 1 ligne
│       │   ├── migrations/003_*.sql              # (v1.4) admin_account (1 ligne) + chat_conversations + chat_messages
│       │   └── seed.ts                  # projets (CONTENT.md §3), articles, prospects démo
│       ├── middlewares/
│       │   ├── auth.ts                  # requireAdmin, optionalAuth (req.admin)
│       │   ├── validate.ts              # validate({ body?, query?, params? }) → req.body / req.validatedQuery / req.params typés
│       │   ├── rateLimit.ts             # loginLimiter, contactLimiter, uploadLimiter, globalLimiter (fabriques prenant la config)
│       │   ├── cors.ts                  # corsMiddleware(config) depuis CORS_ORIGIN
│       │   ├── upload.ts                # multer : imageUpload.single("file")
│       │   └── errorHandler.ts          # notFound (/api/*) + errorHandler (ApiError, zod, JSON invalide, 413, 415, multer)
│       ├── routes/ health.ts  auth.ts  projects.ts  uploads.ts  blog.ts  contact.ts  prospects.ts  settings.ts  chat.ts  index.ts
│       ├── controllers/ (optionnel) — ou handlers directement dans routes/, au choix du backend, mais **async/await**
│       ├── services/ project.service.ts  blog.service.ts  contact.service.ts  prospect.service.ts  settings.service.ts  chat.service.ts  admin.service.ts  mailer.ts
│       ├── schemas/ common.ts  auth.ts  project.ts  blog.ts  contact.ts  prospect.ts  settings.ts  chat.ts  account.ts
│       ├── utils/ HttpError.ts  slugify.ts  excerpt.ts  readingTime.ts  today.ts
│       └── scripts/ hashPassword.ts  seed.ts  resetAdmin.ts (v1.4)
│   └── assets/ email-ressane.png   # logo du mail de contact (LOGO_PATH dans mailer.ts)
│
└── tests/                  # [qa]
    ├── vitest.config.ts
    ├── api/  client/  e2e/
```

## 7. Interfaces internes partagées (contrats hors HTTP)

### 7.1 `server/src/app.ts` (utilisé par la QA)

```ts
export type AppDeps = {
  config: Config;                 // retour de loadConfig ; la QA peut surcharger (rate limits, secrets, uploadDir temporaire…)
  db: Database.Database;          // better-sqlite3 déjà migrée
  mailer?: Mailer;                // { enabled: boolean; send(msg): Promise<void> } — mockable
  githubFetch?: typeof fetch;     // (v1.7) appels api.github.com — mockable (défaut : fetch global)
  browserNet?: { lookup(host: string): Promise<string[]>; request(opts: { ip: string; host: string; path: string; method: "HEAD" | "GET"; timeoutMs: number; maxBytes: number }): Promise<{ status: number; headers: Record<string, string>; body: string }> }; // (v1.9) DNS + requête épinglée — mockable (tests SSRF sans réseau)
};
export function createApp(deps: AppDeps): express.Express;

// exportés pour les tests
export function openDb(path: string): Database.Database;        // db/connection.ts
export function migrate(db: Database.Database): void;           // db/migrate.ts
export function seed(db: Database.Database, opts?: { demo?: boolean }): Promise<void>; // db/seed.ts
export function loadConfig(env: Record<string, string | undefined>): Config; // config/env.ts (lève ConfigError au lieu de process.exit)
```
`Config` contient au minimum : `nodeEnv, port, corsOrigins: string[], databasePath, uploadDir, uploadMaxBytes, jwtSecret, jwtExpiresIn, admin: { email, passwordHash?, password? }, timezone, serveClient, mail: { enabled, host, port, secure, user, pass, from, to }, rateLimits: { login, contact, upload, global, account, chatStart, chatMessage, chatPoll: { windowMs, max } }` (v1.4 : 4 nouvelles règles, valeurs API.md §7). (v1.6) : `uploadVideoMaxBytes`, `uploadPdfMaxBytes` (10 Mo) — surchargeables en test.
Importer `app.ts` ne démarre **jamais** de serveur ; seul `index.ts` appelle `listen` et `process.exit`.

Ordre des middlewares dans `createApp` : `helmet` → `cors` → `express.json` → `pino-http` → `globalLimiter` (sur `/api`) → routes (avec `validate`, `requireAdmin`, `loginLimiter`, `contactLimiter`, `uploadLimiter` au niveau route) → `/uploads` statique → (`client/dist` + fallback SPA si `serveClient`) → `notFound` → `errorHandler`.

### 7.2 Couche réseau client

```ts
// client/src/lib/api.ts
export class ApiError extends Error {
  status: number;              // 0 = erreur réseau / requête annulée
  code: ErrorCode | "NETWORK_ERROR" | "ABORTED";
  details?: { path: string; message: string }[];
}
export type ApiOptions = Omit<RequestInit, "body"> & {
  body?: unknown;              // sérialisé en JSON (sauf FormData, envoyé tel quel)
  query?: Record<string, string | number | boolean | undefined>;
  auth?: boolean;              // défaut true : ajoute Authorization si un jeton existe
};
export async function apiFetch<T>(path: string, options?: ApiOptions): Promise<T>;
// - URL = import.meta.env.VITE_API_URL (défaut "") + path
// - lit le jeton dans store/auth.ts ; sur 401 d'une requête authentifiée → logout() puis throw
// - 204 → undefined ; réponse non-OK → parse { error } → throw ApiError
export async function apiUpload(file: File, signal?: AbortSignal): Promise<UploadResult>; // POST /api/uploads en FormData

// client/src/hooks/useFetch.ts
export function useFetch<T>(
  path: string | null,                        // null = ne rien charger (ex. pas encore connecté)
  options?: ApiOptions & { deps?: unknown[] }
): { data: T | null; loading: boolean; error: ApiError | null; refetch: () => Promise<void> };
// - nouvel AbortController à chaque chargement ; abort au démontage et quand path/query/deps changent
// - une erreur ABORTED n'est jamais exposée dans `error`
```
Règle : **aucun `fetch(` en dehors de `lib/api.ts`**. Les mutations (POST/PUT/PATCH/DELETE) appellent les fonctions de `src/api/*.ts` (basées sur `apiFetch`) puis `refetch()` la liste concernée. La QA vérifie cette règle par un `grep`.

### 7.3 Registre d'apps

```ts
type AppId = "projects" | "cv" | "contact" | "blog" | "messages" | "about" | "login" | "admin"; // "messages" = chat (v1.4) // pas d'app « apparence » : c'est une section de l'Admin
type AppDefinition = {
  id: AppId; title: string; icon: string;
  component: React.LazyExoticComponent<React.ComponentType<AppProps>>;
  defaultSize: { w: number; h: number }; minSize: { w: number; h: number };
  requiresAuth?: boolean;   // admin : masqué du Dock et de la grille mobile tant que non connecté
  showInDock: boolean;      // login/about : false (ouverts depuis le menu logo)
};
type AppProps = { windowId: string; route: string[] };
```
Ordre du Dock : Projets, CV, Blog, Messages, Contact, | séparateur |, Admin (si connecté).
Connexion : menu logo → « Connexion administrateur… » (ouvre `login`) ; raccourci clavier bonus `Ctrl/Cmd + Shift + L`. Ouvrir `#/admin` sans être connecté ouvre `login`. Après connexion, la fenêtre `login` se ferme et `admin` s'ouvre. Déconnexion (menu logo) ferme `admin`.

### 7.4 Presets d'animation

```ts
// animations/presets.ts
export const presets = {
  windowOpen, windowClose, windowMinimize /* reçoit la position de l'icône du Dock via `custom` */,
  windowMaximize, dockMagnify /* { maxScale, range } — valeurs esthétiques non figées (actuel 1.7 / 150) */, dockBounce, dockItemAppear /* apparition de l'icône Admin */,
  appLaunchMobile, menuDropdown, listItem,
};
```
Les composants n'écrivent **aucune** valeur d'animation en dur : `const p = useMotionPreset("windowOpen"); <motion.div {...p} />`. Changer d'animation = éditer uniquement `presets.ts`.

**Valeurs non figées** : les réglages des presets sont esthétiques et seront choisis par l'utilisateur ; le PLAN n'en fixe aucune valeur exacte. Les tests ne vérifient que la **forme** et des **bornes plausibles** (ex. `dockMagnify` : `maxScale` ∈ [1,2 ; 2], `range` ∈ [60 ; 240] px).

## 8. Comportements à respecter

- **Fenêtres** : ouverture centrée en cascade (+24 px), bornées au bureau ; double-clic sur la barre de titre = agrandir ; `Cmd/Ctrl+W` ferme la fenêtre active (bonus). Une app = une fenêtre ; cliquer l'icône d'une app ouverte la met au premier plan / la restaure.
- **Projets (public)** : lus via `GET /api/projects` ; mis en avant en tête ; détail via `#/projets/<slug>` ; état de chargement + état d'erreur avec bouton « Réessayer » (`refetch`).
- **Admin > Projets** : liste réordonnable (glisser-déposer → `PUT /api/projects/order`), bascules « mis en avant » et « publié », formulaire complet (envoie l'objet entier en `PUT`), champ image : coller une URL **ou** téléverser (aperçu, progression, erreurs 413/415 traduites).
- **Admin > Blog** : liste avec filtre brouillons, éditeur Markdown avec aperçu, publication/dépublication, suppression avec confirmation.
- **Admin > Prospection** : pipeline (liste filtrable + stats), relances (`due=true`), fiche/édition, suppression avec confirmation.
- **Admin > Apparence** (v1.3) : voir §1 bis. Le changement s'applique instantanément au bureau de l'admin (store), et aux visiteurs à leur prochain chargement.
- **Chat (v1.4)** : voir §1 quater. Les messages sont du **texte brut** (aucun rendu HTML/Markdown). Le badge de non-lus du visiteur apparaît sur le widget et l'icône Messages du Dock ; celui de l'admin (`unreadTotal`) sur l'icône Admin et la section Chat.
- **Admin > Compte (v1.4)** : voir §1 quater.
- **Admin > Messages** : boîte de réception contact, marquer lu, supprimer, « Créer un prospect depuis ce message » (`source: "contact_form"`, `name` = `message.name ?? message.email`, `email` = e-mail du message, `notes` = objet + message).
- **Session** : jeton expiré (401) → déconnexion automatique, fermeture de l'Admin, notification « Session expirée ».
- **Contact** : **reprise du formulaire PORTFOLIO-V2** (CONTENT.md §5 : champs Sujet / Email / Message, libellés, validations, textes) + champ caché `website` (pot de miel) ; succès → notification puis fermeture de la fenêtre Contact ; gestion 400/429 ; succès affiché même si `delivered: false`.
- **Accessibilité** : navigation clavier (Dock = `<nav>` de boutons, fenêtres = `role="dialog"` + `aria-label`), contrastes AA, `prefers-reduced-motion` respecté.
- **Performance** : apps et scène 3D en `lazy()` ; `dpr={[1, 2]}`, rendu suspendu onglet masqué ; Lighthouse perf ≥ 80 desktop.
- **SEO minimal** : title/meta/OG repris de PORTFOLIO-V2 (CONTENT.md §1).

## 9. Tâches par agent

Légende : **[API]** = ne dépend que de API.md (peut démarrer immédiatement).

### Backend (`server/`)

| # | Tâche | Fichiers | Dépend de |
|---|---|---|---|
| B1 | Init paquet : `package.json` (`"name": "server"`, `"type": "module"`, scripts `dev`=`tsx watch src/index.ts`, `build`=`tsc`, `start`=`node dist/index.js`, `seed`, `hash-password`, `typecheck`), `tsconfig.json` (ES2022, `NodeNext`, strict), dépendances (express, better-sqlite3, zod, dotenv, jsonwebtoken, bcryptjs, helmet, cors, express-rate-limit, multer, nodemailer, pino, pino-http ; dev : tsx, typescript, @types/*, pino-pretty) | `server/package.json`, `server/tsconfig.json` | — |
| B2 | `config/env.ts` : `loadConfig(env)` zod (§5), erreurs listées, `ConfigError` ; `index.ts` affiche et `exit(1)` | `src/config/env.ts` | B1 |
| B3 | DB : connexion (WAL, foreign_keys), migrations SQL (4 tables ; colonne d'ordre des projets `sort_order` exposée en `order`), seed (projets CONTENT.md §3, articles §8, prospects démo hors prod ; idempotent) | `src/db/**` | B1 |
| B4 | Middlewares séparés : `cors`, `validate`, `auth` (squelette), `rateLimit`, `upload`, `errorHandler` + `notFound` ; `HttpError` ; `createApp` (ordre §7.1) | `src/middlewares/**`, `src/app.ts`, `src/utils/HttpError.ts` | B2, B3 |
| B5 | `GET /api/health` | `routes/health.ts` | B4 [API] |
| B6 | Auth : login (e-mail + mot de passe, temps constant), JWT, `requireAdmin`, `optionalAuth`, `/me`, `loginLimiter` | `routes/auth.ts`, `middlewares/auth.ts`, `schemas/auth.ts` | B4 [API] |
| B7 | Projets : CRUD, `PUT /order` transactionnel, slug, visibilité `published` | `routes/projects.ts`, `services/project.service.ts`, `schemas/project.ts` | B6 [API] |
| B8 | Uploads : `POST /api/uploads` (multer, MIME + extension, UUID, 413/415), static `/uploads`, `uploadLimiter` | `routes/uploads.ts`, `middlewares/upload.ts` | B6 [API] |
| B9 | Blog : service + routes (slugify, extrait, readingTime, brouillons, tags) | `routes/blog.ts`, `services/blog.service.ts`, `schemas/blog.ts`, `utils/*` | B6 [API] |
| B10 | Contact : stockage, pot de miel, mailer désactivable avec gabarit HTML V2 (CONTENT.md §5), `contactLimiter`, routes admin messages | `routes/contact.ts`, `services/contact.service.ts`, `services/mailer.ts`, `schemas/contact.ts` | B6 [API] |
| B11 | Prospects : CRUD, filtres, tri nulls-last, `due`, stats, « aujourd'hui » en `APP_TIMEZONE` | `routes/prospects.ts`, `services/prospect.service.ts`, `schemas/prospect.ts`, `utils/today.ts` | B6 [API] |
| B12 | Prod : `client/dist` + fallback SPA si `SERVE_CLIENT=true` ; arrêt propre (SIGTERM) ; script `hash-password` | `src/app.ts`, `src/index.ts`, `src/scripts/hashPassword.ts` | B4 |
| B14 | **(v1.4.1) Chat** : migration 003 (tables chat), id UUID serveur, routes visiteur (`X-Chat-Token`, dont `ping`) + `/api/chat/inbox`, service, schémas, limiteurs (`chatStart`, `chatMessage` 20/min/IP, `chatPoll` 60/min/IP, exclusion du global), CORS `X-Chat-Token`, notification mail max 1 / 15 min / conversation, pot de miel, code `409 CONVERSATION_CLOSED` | `db/migrations/003_*.sql`, `routes/chat.ts`, `services/chat.service.ts`, `schemas/chat.ts`, `middlewares/{rateLimit,cors,chatToken}.ts`, `services/mailer.ts` | B10 [API v1.4] |
| B15 | **(v1.4.1) Compte admin** : migration 003, amorçage en code dans `createApp` depuis l'env, jeton sans `tv` = 0, login + `requireAdmin` via la base (`sub` + `tv`), `PATCH /api/auth/password` et `/account`, `accountLimiter`, script `reset-admin` (+ script `reset-admin` dans `server/package.json`) | `db/migrations/003_admin_account.sql`, `services/admin.service.ts`, `routes/auth.ts`, `middlewares/auth.ts`, `schemas/account.ts`, `scripts/resetAdmin.ts` | B6 [API v1.4] |
| B16 | **(v1.5) Bureau configurable** : migration (colonnes ou JSON, au choix) pour `wallpaperScene`, `photoWidget`, `headline`, `widgets` avec défauts ; `"three"` ⇒ `"scene"` (lecture + alias PATCH) ; schéma zod imbriqué (regex scène, tailles, longueurs, URLs), fusion par objet, `{}` / objet vide → 400, `details[].path` complet ; `GET` complet | `db/migrations/00x_*.sql`, `schemas/settings.ts`, `services/settings.service.ts` | B13 [API v1.5] |
| B17 | **(v1.6) Uploads vidéo/PDF + réglages v1.6** : familles d'upload (`kind`), signatures `ftyp`/EBML/`%PDF-`, limites `UPLOAD_VIDEO_MAX_MB` / 10 Mo PDF (413 + suppression), `Range` 206/416 sur `/uploads`, PDF `inline`, CSP `media-src`/`frame-src` ; settings : `wallpaperMode "video"`, `wallpaperVideoUrl` (requis en mode vidéo), `wallpaperVideoPosterUrl`, `cvUrl` (non nullable), `headline.backdrop` (migration `007_settings_v16.sql`) ; env `UPLOAD_VIDEO_MAX_MB` | `middlewares/upload.ts`, `routes/uploads.ts`, `app.ts`, `schemas/settings.ts`, `services/settings.service.ts`, `db/migrations/007_settings_v16.sql`, `config/env.ts` | B16 [API v1.6] |
| B18 | **(v1.6) Terminal** : migration `006_terminal_commands.sql` (action stockée en JSON), `routes/terminal.ts` (GET optionnel `status`, POST, PATCH, `PUT /order` avant `/:id`, DELETE), `services/terminal.service.ts`, `schemas/terminal.ts` (union discriminée, noms réservés exportés, unicité nom/alias → 409 `COMMAND_TAKEN`, max 100), seed CONTENT §9 si table vide | `db/migrations/006_*.sql`, `routes/terminal.ts`, `services/terminal.service.ts`, `schemas/terminal.ts`, `db/seed.ts` | B7 [API v1.6] |
| B19 | **(v1.7) GitHub** : `routes/github.ts`, `services/github.service.ts` (cache 1 h, promesse partagée, échec 5 min, `stale`, 502, 404), `githubFetch` injectable, env `GITHUB_*` ; Terminal : `inSafari` rétabli (défaut false) | `routes/github.ts`, `services/github.service.ts`, `config/env.ts`, `schemas/terminal.ts` | [API v1.7] |
| B20 | **(v1.7) Settings `desktop`** : migration, fusion par id de `items` (`reset`), remplacement de `shortcuts`, règles 400 — **v1.7.1 : retirer `spotify` (colonnes + CSP `open.spotify.com`)** | `schemas/settings.ts`, `services/settings.service.ts`, `db/migrations/009_*.sql`, `app.ts` | B17 [API v1.7] |
| B22 | **(v1.7) Terminal v1.7** : action `system`, noms/alias à 2 mots (normalisation des espaces), migration seed CONTENT §9 « Ajouts v1.7 » (insertion idempotente) | `schemas/terminal.ts`, `db/migrations/011_*.sql` | B18 [API v1.7] |
| B24 | **(v1.7.2) Terminal** : colonnes `hidden`, `trigger` (JSON), action `effect`, validation `url` à jetons, unicité `trigger` (409), migration seed CONTENT §9 « Ajouts v1.7.2 » | `schemas/terminal.ts`, `services/terminal.service.ts`, `db/migrations/0xx_*.sql` | B22 [API v1.7.2] |
| B27 | **(v1.8.1) Variantes d'images** : sharp à l'upload (réécriture sans métadonnées, `rotate()`, WebP 480/960/1600 `withoutEnlargement`, limite 40 MP), `variants` dans la réponse, `imageVariants` calculé à la sérialisation des objets (helper commun, existence des fichiers vérifiée), script `scripts/imagesBackfill.ts` + `images:backfill` dans `server/package.json` ; CSP : retirer `fonts.googleapis.com` (style-src) et `fonts.gstatic.com` (font-src) | `middlewares/upload.ts`, `services/images.ts`, `services/*.service.ts`, `scripts/imagesBackfill.ts` | B17 [API v1.8.1] |
| B28 | **(v1.9) `GET /api/browser/check`** : validation d'entrée, HEAD puis GET ≤ 64 Ko, redirections manuelles ≤ 5 revérifiées, **SSRF** (DNS de chaque hôte, plages refusées v4/v6 + IPv4 embarquées, IP littérales, connexion épinglée sur l'IP validée avec SNI = hôte), délai 5 s, aucun en-tête visiteur, analyse X-Frame-Options / `frame-ancestors`, `self`, extraction `<title>`, cache 10 min, `browserCheckLimiter` 30/min ; `browserNet` injectable ; CSP `frame-src 'self' https:` | `routes/browser.ts`, `services/browserCheck.service.ts`, `utils/ipRanges.ts`, `middlewares/rateLimit.ts`, `app.ts` | [API v1.9] |
| B29 | **(v1.9) Settings `linkedin`** : migration + défauts CONTENT §12, validation, tableaux remplacés, `imageVariants` (bannière, photo) ; CSP `script-src`/`style-src` + `https://platform.linkedin.com` | `schemas/settings.ts`, `services/settings.service.ts`, `db/migrations/0xx_*.sql`, `app.ts` | B25 [API v1.9] |
| B30 | **(v1.9) Correctifs audit** (livrés côté serveur hors anti-cadrage) : `frame-ancestors 'none'` + `X-Frame-Options: DENY` sur la SPA et `/api`, `'self'`/`SAMEORIGIN` sur `/uploads` et `/assets` ; `script-src` au chemin exact du badge ; précisions B28 (API §6 nonies) ; `POST /api/auth/logout` (S-03) ; `pino` redaction + sérialiseur minimal + IP tronquée (S-01/S-02) ; `TRUST_PROXY` zod (S-08) ; GIF ré-encodé + CSP `default-src 'none'; sandbox` sur `/uploads` hors PDF (S-05) ; normalisation des chemins internes (S-06) ; `hash-password` sans argv si possible (S-07) | `routes/auth.ts`, `utils/logger.ts`, `app.ts`, `config/env.ts`, `middlewares/upload.ts`, `schemas/common.ts`, `schemas/settings.ts` | [API v1.9] |
| B31 | **(v1.9.1) S-13 / S-14 / S-16 / S-17**  : fallback SPA exclu de `/assets` (404 JSON) ; SSRF IPv6 en liste blanche `2000::/3` − `2001::/23` − `2001:db8::/32` + IPv4 embarquées + `192.88.99/24` ; `self` avec point final ; CIDR `TRUST_PROXY` trop larges refusés (zod) ; CSP badge : `script-src` + `https://badges.linkedin.com/profile` (chemin exact), `style-src` + `https://static.licdn.com` | `app.ts`, `services/browserCheck.service.ts`, `config/env.ts` | [API v1.9.1] |
| B32 | **(v1.10) Migrations** (avant tout service) : `017_easter_eggs.sql` (table `easter_eggs` : `trigger_json`, `steps_json`, `hit_count`, `last_hit_at`…), `018_settings_v110.sql` (`accentColor`, `cvButton`, `visitorWidget`, `analytics` avec défauts ; renommage d'une commande `cv download` → `cv download-old`), `trigger` de la commande seed `konami` mis à `null` (CONTENT §13), `019_visits.sql` (`visits` indexée par `day`, `path`, `referrer_host` ; `visit_daily (day, visitors)` ; `visit_totals` une ligne), `020_journey_replay.sql` (`journey_events` indexée par `visit_id`, `replay_chunks` `visit_id`+`seq` unique, blob gzip, taille ; index `terminal_history.session_id`) ; `018` inclut aussi `analytics.historyRetentionDays`/`replayEnabled`/`replayRetentionDays` et `privacy` | `db/migrations/` | [API v1.10] |
| B33 | **(v1.10) Easter eggs** : `schemas/actions.ts` partagé (Terminal + eggs, nouvelles actions), CRUD `/api/easter-eggs`, `hits` + `eggHitLimiter`, unicité croisée `COMMAND_TAKEN` / `TRIGGER_TAKEN` (dans les deux sens), intégrée réservée `cv download`, seed CONTENT §13 ; R-05 : `sound`/`wallpaper`/`notify.iconUrl` limités à `/uploads`/`/assets`, `open-url` interdit avec `date`/`visits` | `routes/easterEggs.ts`, `services/easterEggs.service.ts`, `schemas/`, `routes/terminal.ts` | B32 |
| B34 | **(v1.10) Réglages** : `accentColor`, `cvButton`, `visitorWidget`, `analytics` (fusion par champ, validation ; `analytics.replayQuotaMb`) ; réduction de `retentionMonths` → purge immédiate | `schemas/settings.ts`, `services/settings.service.ts` | B32 |
| B35 | **(v1.10) Visites** : sel quotidien **en mémoire seulement** (R-02, rotation minuit `APP_TIMEZONE` et au démarrage), HMAC IP+UA, plafond 5 visiteurs / IP tronquée / jour (R-06), agrégat `visit_daily` puis `visitor` = null à J+1 et `createdAt` à la minute (R-01), `path` regex + `PUBLIC_ROUTES` (R-04), exclusions robots/admin seulement (GPC/DNT ignorés), famille de navigateur, domaine du référent, beacons début/fin, `summary` (cache 60 s), liste, stats jour/semaine, CSV protégé, suppression, purge 24 h, `visitLimiter`, routes exclues de `pino-http` | `routes/visits.ts`, `services/visits.service.ts`, `utils/`, `app.ts` | B32 |
| B36 | **(v1.10) Parcours** : `POST /api/visits/:visitId/events` (64 Ko, 1..50, 500/session, `at` borné, Safari renormalisée côté serveur, `host` recalculé, titre ≤ 120 — R-20 ; écritures liées à l'empreinte du jour — R-19), `terminal_history` relié par `sessionId` = `visitId` (plus de consentement), purge `historyRetentionDays`, `journeyLimiter` | `routes/visits.ts`, `services/journey.service.ts`, `routes/terminalHistory.ts` | B32 |
| B37 | **(v1.10) Replay — ingestion** : `POST /api/replays/:sessionId/chunks` (`express.raw` 256 Ko, gunzip plafonné 4 Mo, validation de structure, stockage compressé, `seq` idempotent, 2 Mo / 30 min → `409 REPLAY_LIMIT_REACHED`, admin/`replayEnabled` → 204, `replayLimiter` 150 / 30 min ; R-16 32 Mo décompressés / session ; R-17 quota global `replayQuotaMb` + purge des plus anciens ; R-18 `maxOutputLength` ; R-19 empreinte ; R-24 profondeur ≤ 64, ≤ 200 000 valeurs, chaîne ≤ 1 Mo, `meta http-equiv` refusé), purge `replayRetentionDays`, non journalisé | `routes/replays.ts`, `services/replay.service.ts` | B32 |
| B38 | **(v1.10) Sessions (admin)** : liste filtrable, détail avec événements fusionnés (commandes), export JSON, suppression complète, `GET /api/replays/:sessionId` **paginé** (`fromSeq`, ≤ 8 Mo, `nextSeq` — R-16), `DELETE` | `routes/sessions.ts`, `services/sessions.service.ts` | B36, B37 |
| B39 | **(v1.10) RGPD** : réglages `privacy` (`noticeVersion` auto), registre `GET /api/privacy/register` (+ `.csv` protégé) depuis CONTENT §14 et les durées réelles | `routes/privacy.ts`, `services/privacy.service.ts` | B34 |
| B40 | **(v1.11) Migrations** : `021_places.sql`, `022_hints.sql`, `023_assistant_qa.sql`, `024_settings_v111.sql` (`theme`, `skull`, `assistant` avec défauts CONTENT §15 ; seed Terminal `skull`, `rcode` ; Q&R seed ; **aucun indice seed** ; `savedThemes` (`[]`) ; `recommendations` (réglages) ; renommage d'une commande admin `geo` → `geo-old` ; `025_recommendations.sql` ; `noticeVersion` = 1 sur base neuve ; mise à jour conditionnelle de `privacy.noticeText` + `noticeVersion`) | `db/migrations/` | [API v1.11] |
| B41 | **(v1.11) Plans** : CRUD `/api/places` + ordre, **arrondi serveur** selon `precision` (jamais d'exact au public), défaut `exact` pour toutes les catégories, formule `Math.round(x·10^n)/10^n` | `routes/places.ts`, `services/places.service.ts` | B40 |
| B42 | **(v1.11) `/api/geo/search`** : proxy Nominatim (hôte fixe, UA identifié, 1 req/s global en file, cache 7 j, `geoLimiter` 20/min, `502`) ; **CSP** tuiles OpenFreeMap + NASA GIBS, `worker-src 'self' blob:` ; **S3** : R-32 file 20 + 5 s, R-33 1000/j + `403 FORBIDDEN_ORIGIN`, R-34 `URLSearchParams`/`redirect: error`/zod, R-35 LRU 5000, R-40 CSP exacte | `routes/geo.ts`, `services/geo.service.ts`, `app.ts` | B40 |
| B43 | **(v1.11) Indices + Assistant + eggs** : CRUD `/api/hints` (`value` libre, index unique → 409 `path` `index`, 30 max, emplacements sans `menubar`), action partagée `hint`, CRUD + ordre `/api/assistant/qa` ; eggs `geo` et `fibonacci` (unique) ; réglages `theme`/`skull`/`assistant` (validation) ; **S3** : R-37 eggs `geo` publics arrondis à 2 décimales, `radiusKm` ≥ 1 | `routes/hints.ts`, `routes/assistant.ts`, `schemas/` | B40 |
| B44 | **(v1.11) Recommandations** : `/api/recommendations` (POST public : pot de miel `website`, contrôle d'origine, 3/24 h, texte brut, LinkedIn hôte vérifié (R-49) ; `Origin` absent → 403, plafond 50 `pending` (R-50) ; `publishConsent` obligatoire (R-51) ; e-mail échappé sans jeton (R-52) ; `eraseEmailOnApproval` + `PATCH { email: null }` ; GET public `approved` sans e-mail ; admin : statut, édition, mise en avant, ordre, `pending-count`, suppression ; e-mail de notification ; purge des rejets) | `routes/recommendations.ts`, `services/recommendations.service.ts` | B40 |
| B45 | **(v1.12) Migrations** `026_blocks.sql` (blog `format` défaut `markdown`, `blocks`), `027_pages.sql`, `028_comics.sql`, `029_connections.sql`, `030_trash.sql`, `031_voice.sql`, `032_settings_v112.sql` (`statusBar`, `voice`, seed Terminal `livre`/`corbeille`/`memo`), `033_voice_consent.sql` (`consent_at`, `consent_version`, R-68) ; `PUBLIC_ROUTES` + `page`, `livre`, `corbeille`, `memo-vocal` | `db/migrations/`, `schemas/` | [API v1.12] |
| B46 | **(v1.12) Schéma zod `Block[]`** partagé (strict, imbrication `columns` ≤ 1, ids uniques, règle URL, plafonds 300/300/512 Ko, `MediaUrl` locales) + blog `format`/`blocks` (excerpt/readingTime sur le texte des blocs, `imageVariants` des blocs) + `/api/pages` | `schemas/blocks.ts`, `routes/pages.ts`, `services/blog.service.ts` | B45 |
| B47 | **(v1.12) `/api/comics`** (bornes, x+w ≤ 100, ordre, liste sans `pages` + `pageCount`) + **`/api/connections`** (R-49 sur `linkedinUrl`, photo **`/uploads` uniquement**, R-59) + réglage `statusBar` + `POST /api/visits/reset-total` | `routes/comics.ts`, `routes/connections.ts`, `routes/visits.ts` | B45 |
| B48 | **(v1.12) `/api/trash`** (arbre, unicité de nom → `409 NAME_TAKEN`, cycles, récursif, profondeur 8, 500 nœuds, `hidden`) | `routes/trash.ts` | B45 |
| B49 | **(v1.12) `/api/voice-messages`** : multer mémoire `fileSize` 2 Mo / 1 fichier, octets magiques webm/ogg/mp4, écriture `voice/<uuid>` sous le dossier de la base, origine (403), `voiceLimiter` 3/24 h, 50 non écoutés, quota 200 Mo, pot de miel, consentement, e-mail, lecture admin avec `Range` + `no-store` + CSP sandbox, purge 90 j ; `Permissions-Policy` `microphone=(self)` ; **CSP Terre** (origines exactes EOX + DEM fournies par apps) | `routes/voice.ts`, `services/voice.service.ts`, `app.ts` | B45, A8 (origines) |
| B25 | **(v1.8) `boot`** : colonnes/JSON + migration avec les lignes par défaut (CONTENT §10), validation (≤ 500, couleurs, délais, longueurs non trimées), `lines` remplacé entièrement ; migration seed Terminal `youtube`, `play`, `pause`, `next`, `prev` ; action Terminal `music` (validation) ; CSP `frame-src https://www.youtube-nocookie.com` | `schemas/settings.ts`, `services/settings.service.ts`, `db/migrations/0xx_*.sql`, `app.ts` | B20 [API v1.8] |
| B26 | **(v1.8) Historique Terminal** : table + index `created_at`, POST public (troncature, validation, aucune IP/UA, pas de log pino), `terminalHistoryLimiter` 60/10 min exclu du global, GET admin paginé/filtré, CSV (BOM, anti-injection), DELETE plage/`all`, purge 90 j au démarrage + 24 h (`purgeOlderThan(days, now)` testable) | `routes/terminalHistory.ts`, `services/terminalHistory.service.ts`, `schemas/terminalHistory.ts`, `middlewares/rateLimit.ts`, `db/migrations/0xx_*.sql` | B18 [API v1.8] |
| B23 | **(v1.7.1) Audio** : upload `kind: "audio"` (MIME/extensions/signatures API §3 bis, `UPLOAD_AUDIO_MAX_MB`) ; `/api/tracks` (migration, CRUD + `PUT /order`, max 500) | `middlewares/upload.ts`, `config/env.ts`, `routes/tracks.ts`, `services/track.service.ts`, `schemas/track.ts`, `db/migrations/012_*.sql` | B21 [API v1.7.1] |
| B21 | **(v1.7) Vidéos** : migration, CRUD + `PUT /order` (avant `/:id`), visibilité `published`, max 100 | `routes/videos.ts`, `services/video.service.ts`, `schemas/video.ts`, `db/migrations/010_*.sql` | B7 [API v1.7] |
| B13 | **(v1.3) Apparence — FAIT** : migration 002, `GET`/`PATCH /api/settings`, service + schéma, seed de secours | `db/migrations/002_site_settings.sql`, `routes/settings.ts`, `services/settings.service.ts`, `schemas/settings.ts` | B6 [API v1.3] |

### Frontend (`client/`)

| # | Tâche | Fichiers | Dépend de |
|---|---|---|---|
| F1 | Init Vite React TS : `package.json` (`"name": "client"`, scripts `dev`, `build`=`tsc -b && vite build`, `preview`, `typecheck`, `lint`), Tailwind v4, alias `@/`, **proxy `/api` et `/uploads` → `http://localhost:3001`**, `envDir: ".."`, typage `VITE_API_URL` | `client/*` config | — |
| F2 | Copier les assets (CONTENT.md §7) vers `client/public/` ; icônes d'apps (dont Admin) | `client/public/**` | F1 |
| F3 | Contenu statique typé (profil, CV, compétences) — **les projets viennent de l'API** | `src/content/**` | F1 |
| F4 | **`lib/api.ts`** (`apiFetch`, `ApiError`, `apiUpload`) + **`hooks/useFetch.ts`** (§7.2) + `api/*.ts` par ressource + types + store auth (401 → logout) | `src/lib/api.ts`, `src/hooks/useFetch.ts`, `src/api/**`, `src/store/auth.ts` | F1 [API] |
| F5 | Système d'animations : presets, transitions, `useMotionPreset`, reduced-motion | `src/animations/**`, `src/hooks/usePrefersReducedMotion.ts` | F1 |
| F6 | Coquille desktop : MenuBar (horloge, menu logo avec connexion/déconnexion), Dock (magnification, indicateurs, icône Admin conditionnelle), WindowManager/Window (react-rnd, feux tricolores, focus, minimize, maximize), store fenêtres, sync hash, registre | `src/os/**`, `src/store/windows.ts`, `src/apps/registry.ts` | F4 (store auth), F5 |
| F7 | Fond 3D : `Wallpaper` lazy + `DefaultScene`, fallback statique | `src/three/**` | F1 |
| F8 | Coquille mobile iOS (Admin visible dans la grille si connecté) | `src/mobile/**`, `src/hooks/useIsMobile.ts` | F6 |
| F9 | Apps Projets (via `useFetch('/api/projects')`) et À propos | `src/apps/projects/**`, `src/apps/about/**` | F3, F4, F6 |
| F10 | App CV | `src/apps/cv/**` | F3, F6 |
| F11 | App Contact = formulaire V2 (CONTENT.md §5 ; react-hook-form `mode: "onTouched"` + zod, pot de miel, 400/429) | `src/apps/contact/**` | F4, F6 |
| F12 | App Blog publique (liste paginée, tags, recherche, lecture Markdown assainie) | `src/apps/blog/**` | F4, F6 |
| F13 | App Login (e-mail + mot de passe, erreurs 401/429) | `src/apps/login/**` | F4, F6 |
| F14 | App Admin — coquille + section **Projets** (CRUD, ordre dnd-kit, featured/published, `ImageField` URL/upload) | `src/apps/admin/AdminApp.tsx`, `src/apps/admin/projects/**` | F13 |
| F15 | Admin — section **Blog** (liste, éditeur Markdown + aperçu, publication) | `src/apps/admin/blog/**` | F14 |
| F16 | Admin — sections **Prospection** (pipeline, filtres, stats, relances, fiche) et **Messages** (inbox → prospect) | `src/apps/admin/prospection/**`, `src/apps/admin/messages/**` | F14 |
| F17 | Finitions : `index.html` (title/meta/OG), favicon, accessibilité clavier, perfs, états vides/erreurs | `client/index.html`, divers | F6–F16 |
| F18 | **(v1.3) Apparence** : `api/settings.ts`, `store/settings.ts` (chargé au démarrage, repli par défaut), `Wallpaper` 3D/image (desktop + mobile), `Avatar` piloté par `avatarUrl`, section Admin « Apparence » (§1 bis). `data-testid` à transmettre à qa : `admin-section-apparence`, `appearance-mode-three`, `appearance-mode-image`, `appearance-wallpaper-field`, `appearance-avatar-field`, `appearance-avatar-reset`, `wallpaper-image` | `src/api/settings.ts`, `src/store/settings.ts`, `src/three/Wallpaper.tsx`, `src/mobile/MobileHome.tsx`, `src/apps/shared/Avatar.tsx`, `src/apps/admin/AdminApp.tsx`, `src/apps/admin/appearance/**` | B13, F14 |
| F20 | **(v1.4) Widget de chat** : bulle photo flottante (au-dessus du Dock, badge non-lus) + panneau texte de **chat direct** (pas de bot : conversation créée au 1er envoi) ; `api/chat.ts`, **`store/chat.ts`** (session persistée, polling unique, ping) ; mobile : icône + écran | `src/api/chat.ts`, `src/store/chat.ts`, `src/os/chat/ChatWidget.tsx`, `src/mobile/**` | F6 [API v1.4] |
| F21 | **(v1.4) App Messages (iMessage) + Admin > Chat** : app `messages` dans le registre et le Dock (même store que F20), **chat direct sans bot ni « Parler à Ressane »** : champ de saisie actif d'emblée, 1er envoi = création de la conversation, état vide avec la photo et le texte d'accueil (CONTENT.md) ; section Admin « Chat » (liste, fil, réponse, lu, fermer/rouvrir, supprimer, créer un prospect), badge `unreadTotal` | `src/apps/messages/**`, `src/apps/admin/chat/**`, `src/apps/registry.ts`, `src/apps/admin/AdminApp.tsx` | F20, B14 |
| F22 | **(v1.4) Admin > Compte** : changer mot de passe / e-mail, remplacement du jeton au succès, erreurs par champ | `src/apps/admin/account/**`, `src/api/auth.ts`, `src/store/auth.ts` | F14, B15 |
| F23 | **(v1.5) Fonds animés multiples + bureau configurable** (§1 bis.1) : registre `wallpaper/scenes.ts` + ≥ 2 nouvelles scènes ; widget photo (gauche, sans texte) ; texte d'accueil centré ; widget calendrier conditionnel ; Admin > Apparence étendu (galerie de scènes, sections Widget photo / Texte d'accueil / Widgets, aperçu) ; types `SiteSettings` v1.5 (`"scene"` au lieu de `"three"`) ; `data-testid` à qa (`appearance-scene-<id>`, `appearance-photo-enabled`, `appearance-photo-size-<size>`, `appearance-headline-enabled`, `appearance-headline-title`, `appearance-headline-subtitle`, `appearance-widget-calendar`, `desktop-photo-widget`, `desktop-headline`, `widget-calendar`) | `src/wallpaper/**`, `src/three/Wallpaper.tsx`, `src/os/DesktopWidgets.tsx`, `src/apps/admin/appearance/**`, `src/api/types.ts`, `src/store/settings.ts` | F18, B16 |
| F24 | **(v1.6) Fond vidéo** : `wallpaper/VideoWallpaper.tsx` (autoplay muet en boucle, poster, pause onglet masqué, reduced-motion → poster), branchement desktop + mobile ; Admin > Apparence : mode « Vidéo », upload MP4/WebM (progression), poster, aperçu ; `apiUpload` gère `kind` ; types `SiteSettings` v1.6 | `src/wallpaper/**`, `src/apps/admin/appearance/**`, `src/lib/api.ts`, `src/api/types.ts` | F23, B17 |
| F25 | **(v1.6) CV réel** : `content/cv.ts`, `content/profile.ts`, `content/skills.ts` = CONTENT.md §1/§2/§4 (titre « Développeur Web Junior », aucun téléphone) ; PDF copié (CONTENT §7) ; app CV : sections Profil / Expérience / Formation / Compétences / Langues / Projets / Centres d'intérêt, aperçu + téléchargement de `settings.cvUrl` ; Admin : remplacer le PDF / rétablir | `src/content/**`, `public/assets/CV-MESSIOUGHI-RESSANE.pdf`, `src/apps/cv/**`, `src/apps/admin/appearance/**` | F3, B17 |
| F26 | **(v1.6) App Terminal** : registre (`terminal`), Dock, Spotlight, mobile ; `api/terminal.ts` (`useFetch('/api/terminal/commands')`), interpréteur d'actions (print + parseur de couleurs sans HTML, open-app, open-url → nouvel onglet, sequence), intégrées `help/clear/whoami/ls/history`, historique ↑/↓, Tab, `Ctrl+L` ; `data-testid` : `terminal-input`, `terminal-output` | `src/apps/terminal/**`, `src/api/terminal.ts`, `src/apps/registry.ts` | F6, B18 |
| F27 | **(v1.6) Admin > Terminal** : liste + réordonner, activer/désactiver, formulaire par type d'action, aperçu couleurs, erreurs 400/409 ; `data-testid` : `admin-section-terminal`, `terminal-command-new`, `terminal-command-name`, `terminal-action-type`, `terminal-command-save` | `src/apps/admin/terminal/**`, `src/apps/admin/AdminApp.tsx` | F14, B18 |
| F30 | **(v1.6) Liens + texte d'accueil** : liens GitHub/LinkedIn (À propos, CV, Contact, menus, mobile) = vrais sites, nouvel onglet ; `headline.backdrop` (`glass` par défaut / `none`) sur le bureau + choix dans Admin > Apparence (`appearance-headline-backdrop-<valeur>`) | `src/apps/**`, `src/os/DesktopWidgets.tsx`, `src/apps/admin/appearance/**` | F23 |
| F28 | **(v1.7) Safari** : app, adresse réelle, précédent/suivant, bouton « Ouvrir sur … », `os/openUrl.ts` ; `data-testid` `safari-address`, `safari-open-external` | `src/apps/safari/**`, `src/os/openUrl.ts` | F6 |
| F29 | **(v1.7) Pages GitHub + LinkedIn** ; `data-testid` `github-page`, `github-repo`, `linkedin-page` | `src/apps/safari/pages/**`, `src/api/github.ts` | F28, B19 |
| F31 | **(v1.7) Bureau personnalisable** : `os/desktop/items.ts`, application des surcharges, glisser visiteur en mémoire, Admin > Bureau ; `data-testid` `admin-section-bureau`, `desktop-item-<id>`, `desktop-shortcut-new`, `desktop-save` | `src/os/desktop/**`, `src/apps/admin/desktop/**` | B20 |
| F32 | **(v1.7.1) Musique** : app `music` + Admin > Musique ; `data-testid` `music-player`, `music-track`, `admin-section-musique` | `src/apps/music/**`, `src/apps/admin/music/**`, `src/api/tracks.ts` | B23 |
| F33 | **(v1.7) QuickTime + Admin > Vidéos** ; `data-testid` `quicktime-player`, `admin-section-videos` | `src/apps/quicktime/**`, `src/apps/admin/videos/**`, `src/api/videos.ts` | B21 |
| F42 | **(v1.8) Action `music`** : lecteur audio global (store partagé avec l'app Musique), recherche titre/artiste sans accents, notification « ♪ Titre — Artiste », `{args}` dans `track` | `src/store/music.ts`, `src/apps/terminal/**`, `src/apps/music/**` | F32 |
| F43 | **(v1.8.1) Images responsives** : composant `ResponsiveImage` (`srcset` 480w/960w/1600w + `sizes`, `loading="lazy"` sauf LCP en `fetchpriority="high"`, `decoding="async"`, largeur/hauteur pour éviter le CLS), utilisé partout ; fond d'écran image via `image-set()` ou `<img>` ; objectif Lighthouse mobile ≥ 90 | `src/components/ui/ResponsiveImage.tsx`, apps, `src/wallpaper/**` | B27 |
| F44 | **(v1.9) Safari navigateur** : onglets multiples, barre d'adresse éditable (URL ou recherche Bing), précédent/suivant/recharger, favoris (`localStorage`), historique de session, iframe sandboxée (attributs API §6 nonies, jamais `allow-top-navigation`), appel `/api/browser/check` avant chargement, page « Ce site refuse l'affichage intégré » ; pages spéciales GitHub/LinkedIn/YouTube prioritaires ; `data-testid` `safari-tab`, `safari-new-tab`, `safari-address`, `safari-frame`, `safari-refused`, `safari-bookmark` | `src/apps/safari/**`, `src/api/browser.ts` | B28 |
| F45 | **(v1.9) LinkedIn** : page profil haute fidélité (style LinkedIn sans logo en grand), badge officiel après consentement (sinon bouton), lien « Voir le profil sur LinkedIn », mention ; Admin > LinkedIn (tous les champs, bannière en upload, listes réordonnables) ; `data-testid` `linkedin-page`, `linkedin-badge`, `linkedin-badge-load`, `admin-section-linkedin` | `src/apps/safari/pages/linkedin/**`, `src/apps/admin/linkedin/**` | B29, F38 |
| F46 | **(v1.9) Correctifs audit** : Safari — hôte réel toujours visible (cadenas, gras), bandeau « Site externe : <hôte> » au 1er affichage d'un domaine, refus de l'origine propre normalisée (apex, www, localhost, IP), `title` en texte ; appel `POST /api/auth/logout` à la déconnexion (S-03) ; iframe YouTube `sandbox` + `allow` réduits (S-04) ; ligne « Journaux techniques » dans Confidentialité (S-02, CONTENT §11) | `src/store/auth.ts`, `src/apps/safari/pages/YoutubePage.tsx`, `src/apps/privacy/**` | B30 |
| F47 | **(v1.9.1) S-15 / S-16** : badge LinkedIn dans une `<iframe srcdoc>` `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"` (jamais `allow-same-origin`), `referrerpolicy="no-referrer"` **et** jamais chargé si jeton admin présent (mention « Badge désactivé pendant la session admin ») ; `self` avec point final (`ressane.fr.`) | `apps/safari/pages/linkedin/LinkedinBadge.tsx`, Safari | [API v1.9.1] |
| F48 | **(v1.10) Accent orange** : jetons `--accent*` (PLAN §1 octies), `data-accent` depuis `accentColor`, remplacement de **tous** les bleus codés en dur ; Admin > Apparence : sélecteur de 8 pastilles façon Réglages macOS ; vérification contraste clair/sombre | `styles/`, `os/`, `apps/`, `apps/admin/appearance/` | [API v1.10] |
| F49 | **(v1.10) Bouton CV** : bureau (`headline` ou widget positionnable `widget:cv-download`), écran d'accueil iOS, app CV, intégrée Terminal `cv download` (+ `help`, `man`) ; Admin > Apparence : visibilité, libellé, emplacement, iOS | `os/`, `apps/cv/`, `apps/terminal/`, `mobile/` | F48 |
| F50 | **(v1.10) Exécuteur d'actions partagé** + nouvelles actions `rain`, `notify`, `wallpaper` (temporaire), `sound`, `splash` (dialogue modal accessible, Échap) ; reduced-motion | `os/actions/`, `apps/terminal/` | [API v1.10] |
| F51 | **(v1.10) Easter eggs public** : gestionnaire global différé (keys/Konami, word, clicks, date, visits, terminal), mémoire `once`/`visits` en `localStorage` (sans consentement), `POST …/hits` | `os/eggs/` | F50 |
| F52 | **(v1.10) Admin > Easter eggs** : liste + compteur, éditeur (préréglage Konami, enregistreur de touches, choix de l'élément, étapes réordonnables avec délai, actions avec formulaires dédiés et upload audio/image ; URL limitées aux fichiers du site, `open-url` masqué pour `date`/`visits` — R-05), **Tester**, remise à zéro | `apps/admin/eggs/` | F50 |
| F53 | **(v1.10) Visites public** : beacon différé (`fetch keepalive` + `sendBeacon` de fin), exclusions client (webdriver, admin seulement), routes de `PUBLIC_ROUTES` (fournir la liste réelle au backend avant B35), widget « Visiteurs » bureau + iOS, mention dans Confidentialité (CONTENT §11), **sans** bascule d'opposition | `analytics/`, `os/DesktopWidgets.tsx`, `mobile/`, page Confidentialité | [API v1.10] |
| F54 | **(v1.10) Admin > Visites** : totaux, courbe SVG jour/semaine + tableau équivalent, top pages/référents, appareils/navigateurs, historique paginé filtrable, CSV, suppression, réglage `analytics` (activé, conservation) et `visitorWidget` | `apps/admin/visits/` | F53 |
| F55 | **(v1.10) Information sans consentement** : notification « OK » (`privacy.noticeText`, `noticeVersion`), suppression du store `consent` et de la clé `consent` (remplace F38) ; YouTube et badge LinkedIn **click-to-load** ; page Confidentialité réécrite (CONTENT §11, durées réelles, id de session copiable, droits par e-mail, **aucun lien d'opposition**) ; entrée « Confidentialité… » dans la barre de menus | `os/privacy/`, `apps/safari/`, page Confidentialité | [API v1.10] |
| F56 | **(v1.10) Traqueur de parcours** : pages, apps (open/close), Safari (après check, URL sans query) ; lot toutes les 15 s + `pagehide` ; Terminal : `sessionId` = `visitId`, ligne d'avertissement R-27 au démarrage, plus de consentement ; exclusions (admin, pas de `visitId`) | `analytics/journey.ts`, `apps/terminal/` | F53 |
| F57 | **(v1.10) Replay rrweb** : version exacte demandée au team-lead (install), `import()` différé, options obligatoires API §6 duodecies, `data-rr-block` sur Admin/Contact/Messages/widget et notifications du chat/connexion/toutes les iframes (y compris PDF, Aperçu), classe `rr-mask` sur la query de la barre Safari (span distinct), les titres d'onglets et Spotlight (R-13/R-14), gzip `CompressionStream`, chunks 15 s, arrêts (30 min, 409, connexion admin, onglet masqué > 5 min) | `analytics/replay.ts`, composants concernés | F56 |
| F58 | **(v1.10) Admin > Visites > Parcours** : liste des sessions, détail chronologique (pages, apps, sites, commandes), lecteur `rrweb-player` isolé (iframe `srcdoc` `allow-scripts allow-same-origin` (option A) + CSP `<meta>` stricte comme barrière, `postMessage` avec contrôle `event.source`, CSP `<meta>` stricte API §6 duodecies, `meta http-equiv` retirés — R-22/R-23), chargement paginé `fromSeq`, ×1/×2/×4, saut d'inactivité, timeline d'événements, clavier ; export / suppression | `apps/admin/visits/` | F54, F57 |
| F59 | **(v1.10) Admin > RGPD** : durées (visites, historiques, replays), notification, responsable, recherche par id de session (export, suppression), registre (affichage + CSV) | `apps/admin/privacy/` | F55 |
| F60 | **(v1.11) Thèmes** : Admin > Apparence (**pas de préréglages** : clair/sombre reste la bascule existante ; tous les réglages `theme`), **thèmes nommés** `savedThemes` (créer, renommer, appliquer, supprimer), export/import JSON | `styles/`, `apps/admin/appearance/` | [API v1.11] |
| F61 | **(v1.11) Fenêtres Sequoia** : barre unifiée, ombres actives/inactives, 8 bords, tiling + menu du bouton vert, zoom double-clic, plein écran, Mission Control (F3), `Cmd+\`` ; clavier complet | `os/windows/`, `os/` | F60 |
| F62 | **(v1.11) Admin façon Réglages Système** (recherche, sections, contrôles natifs, clavier) + **audit `cursor: pointer`** global | `apps/admin/**`, `styles/` | F60 |
| F63 | **(v1.11) Replay « tout voir »** : `maskAllInputs: false` + `password: true`, blocages conservés, événements `wallpaper`/`frame` ; lecteur : `mouseTail`, clics, fond rejoué, panneau « Site visité » (initiale de l'hôte, pas de favicon externe) ; **S3** : R-29 paramètres sensibles de `frame.url`, R-30 `maskInputFn` + `data-sensitive`, R-46 panneau en texte non cliquable + `wallpaper.url` limitée au site, R-47 « URL déclarée » + badge d'écart | `analytics/replay.ts`, `apps/admin/visits/` | [API v1.11] |
| F64 | **(v1.11) Indices + eggs `geo`/`fibonacci`** : glyphes discrets par emplacement (jamais dans la barre de menus ; `terminal` jamais spontané), action `hint`, `fib_found`, progression ; écoute `geo:moveend` ; éditeur d'egg `geo` avec `MapPicker` | `os/hints/`, `os/eggs/`, `apps/admin/eggs/` | A5 |
| F65 | **(v1.11) Admin** : Plans (repères, précision exacte par défaut + aide discrète, `MapPicker`), Indices, Assistant (Q&R, variantes, Markdown, tags, réglages), Skull (textes, zones) ; registre d'apps (maps, earth, skull, assistant en lazy) ; **S3** : import de thème ≤ 64 Ko appliqué après 200 (R-45) | `apps/admin/{places,hints,assistant,skull}/`, `apps/registry.ts` | A5 |
| F66 | **(v1.11) GPS dans le Terminal** : parsing décimal / `geo` / DMS, intégrée `geo`, `os/geoBus.ts` (`requestFlyTo`, `consumePendingFlyTo`, `emitGeoMoveEnd`), ouverture de Terre | `apps/terminal/`, `os/geoBus.ts` | A2 |
| F67 | **(v1.11) Admin > Recommandations** : file `pending` (approuver, rejeter, éditer), approuvées (ordre, mise en avant), pastille via `pending-count`, réglages (dont « Effacer l'e-mail après validation », désactivé par défaut), bouton « Effacer l'e-mail » ; Notes inscrite au registre | `apps/admin/recommendations/` | B44 |
| F68 | **(v1.12) PRIORITÉ 1 — iPhone fidèle** : pages d'accueil + points, page Spotlight à gauche, Bibliothèque d'apps à droite (recherche), Centre de contrôle (luminosité réelle, torche simulée, Wi-Fi, avion, son…), pages d'app iOS (grand titre, listes groupées, sheets, retour par le bord), barre d'accueil ; presets dans `animations/` (PLAN §1 decies) | `mobile/`, `animations/` | — |
| F69 | **(v1.12) BlockEditor + BlockRenderer** (Tiptap dans l'Admin seulement → `Inline[]`, dnd-kit, inspecteur, « / », aperçu, brouillon/publier, autosauvegarde locale) ; Admin > Blog (format blocs) et Admin > Pages ; app « Pages » `#/page/<slug>` | `components/blocks/`, `apps/admin/blocks/`, `apps/admin/pages/`, `apps/pages/` | B46 |
| F70 | **(v1.12) Blog public refait** (lecture éditoriale, TDM, couvertures, variantes, sombre) — rend `markdown` **et** `blocks` | `apps/blog/` | F69 |
| F71 | **(v1.12) Barre de menus** : Disponibilité + Batterie (infobulles), menu Wi-Fi connexions, « Redémarrer… » pour tous (rejoue `boot`) ; même contenu dans la barre d'état iOS ; Admin > Barre de menus (statut, créneaux, retour, batterie, connexions CRUD + ordre + photo téléversée uniquement, R-59) ; Admin > Visites : bouton de remise à zéro + confirmation | `os/MenuBar/`, `os/boot/`, `mobile/StatusBar.tsx`, `apps/admin/{menubar,visits}/` | B47 |
| F72 | **(v1.12) Dock « Applications »** tout à gauche, pile en grille (registre + pages `showInDock`), clavier et lecteurs d'écran | `os/Dock/` | — |
| F73 | **(v1.12) Corbeille Finder** (lecture seule, vues, chemin, Coup d'œil) + Admin > Corbeille (CRUD, glisser-déposer) ; icône Dock de la corbeille → ouvre le Finder | `apps/trash/`, `apps/admin/trash/` | B48 |
| F74 | **(v1.12) Mémo vocal** (MediaRecorder opus/mp4, limite, onde, réécoute, consentement, pot de miel, `data-rr-block`, piste coupée) + Admin > Messages vocaux (lecture par Blob, écouté, suppression, pastille) ; registre d'apps : `book`, `trash`, `voice`, `pages` (lazy) ; CONTENT §11/§14 dans Confidentialité | `apps/voice/`, `apps/admin/voice/`, `apps/registry.ts` | B49 |
| F75 | **(v1.12) Performances** : budgets PLAN §1 decies, preload LCP, `modulepreload` ciblé, polices, `content-visibility`, analyse du bundle ; vérif 3 moteurs | `vite.config.ts`, `index.html`, `os/` | F68–F74 |

### Apps (`apps`, uniquement `client/src/apps/{maps,earth,skull,assistant,notes,book}/`)

| # | Tâche | Fichiers | Dépend de |
|---|---|---|---|
| A1 | **Plans** : MapLibre + OpenFreeMap, repères publics (icône, couleur, popup titre/description/lien/image), filtres par catégorie, attribution ; R-41 style JSON copié dans `/assets/maps/` (recommandé) | `apps/maps/` | B41 |
| A2 | **Terre** : globe MapLibre + NASA GIBS Blue Marble, recherche validée (pas d'autocomplétion) via `/api/geo/search`, attribution ; `flyTo` + consommation de `consumePendingFlyTo()` au montage, `emitGeoMoveEnd` (`os/geoBus.ts`) | `apps/earth/` | B42 |
| A3 | **Skull** : bras/poignet/main three.js low-poly original, articulations cliquables et focusables, compteurs os/muscles par zone, lien Fibonacci, disclaimer ; textes `settings.skull` | `apps/skull/` | B43 |
| A4 | **Assistant « Ressane Code »** : UI terminal agentique (sans marque Anthropic), Q&R publiées, recherche floue locale, effet de frappe, `help`, réponse par défaut, Markdown assaini ; **S3** R-43 (sanitize, jamais rehype-raw, liens https/mailto, images du site, frappe sans innerHTML), R-44 regex échappée | `apps/assistant/` | B43 |
| A5 | **`MapPicker`** exporté par `apps/maps` (choix d'un point + rayon, clavier) pour l'Admin et l'éditeur d'eggs | `apps/maps/MapPicker.tsx` | A1 |
| A6 | **App Notes** (recommandations) : icône originale de bloc-notes, liste façon Notes (barre latérale, recherche, mise en avant), formulaire visiteur (texte brut, compteur 50..2000, pot de miel `website`, case `publishConsent` obligatoire non pré-cochée, `data-rr-block`), liens LinkedIn `rel="noopener noreferrer nofollow ugc"`, message de remerciement | `apps/notes/` | B44 |
| A7 | **(v1.12) Livre** : bibliothèque, `ComicReader` (page par page, ←/→, swipe, double page paysage, préchargement, `rtl`), `ComicEditor` exporté pour l'Admin (gabarits, cases et bulles déplaçables/redimensionnables à la souris **et** au clavier, bulles texte brut, aperçu) ; route `#/livre[/slug]` | `apps/book/` | B47 |
| A8 | **(v1.12) Terre en relief** : EOX s2cloudless **2016** (CC BY 4.0, jamais 2018+), DEM Terrarium + hillshade, `terrain` (exagération), inclinaison ≤ 85°/rotation (boutons + 2 doigts), attributions ; **vérifier URL exactes, conditions d'usage et zoom max**, communiquer à backend les **2 origines exactes** pour la CSP ; performance (tuiles à la demande, `maxTileCacheSize`), pas de chunk au démarrage | `apps/earth/` | — |
| F37 | **(v1.8) Démarrage** + Admin > Démarrage ; `data-testid` `boot-screen`, `boot-skip`, `boot-welcome`, `admin-section-demarrage` | `src/os/boot/**`, `src/apps/admin/boot/**` | B25 |
| F38 | **(v1.8) Cookies** : notification, store `consent`, page Confidentialité ; `data-testid` `consent-banner`, `consent-yes`, `consent-no` | `src/os/consent/**`, `src/store/consent.ts` | — |
| F39 | **(v1.8) Historique** : envoi conditionné + Admin > Historique ; `data-testid` `admin-section-historique`, `history-export`, `history-delete` | `src/apps/terminal/**`, `src/apps/admin/history/**`, `src/api/terminalHistory.ts` | B26, F38 |
| F40 | **(v1.8) YouTube dans Safari** ; `data-testid` `youtube-embed`, `youtube-placeholder` | `src/apps/safari/**` | F28, F38 |
| F41 | **(v1.8) Centre de contrôle : fond photo/vidéo** ; `data-testid` `cc-wallpaper-toggle` | `src/os/ControlCenter.tsx`, `src/wallpaper/**` | F24 |
| F36 | **(v1.7.2) Terminal** : `hidden` (exclu de help/ls/Tab), jetons d'arguments + `usage`, effets (`src/animations/effects/**`, reduced-motion), déclencheurs clavier globaux (hors champs), Safari « Ce site ne peut pas être affiché dans le portfolio » ; Admin > Terminal : case « Cachée », éditeur de séquence de touches, choix d'effet + durée, aide sur les jetons ; `data-testid` `terminal-command-hidden`, `terminal-command-trigger`, `effect-overlay` | `src/apps/terminal/**`, `src/apps/admin/terminal/**`, `src/animations/effects/**`, `src/apps/safari/**` | B24 |
| F35 | **(v1.7) Jeux + Terminal v1.7** : apps `snake`, `chess` (IA simple, chess.js), `tetris` (clavier + tactile, pause onglet masqué) ; Terminal : action `system`, résolution 2 mots puis 1 mot | `src/apps/games/**`, `src/apps/terminal/**`, `src/apps/registry.ts` | B22 |
| F34 | **(v1.7, client seul)** Blog app style Finder coloré ; icônes technos du CV (`simple-icons`) ; éléments de bureau en plus | `src/apps/blog/**`, `src/os/**` | — |
| F19 | **Refonte macOS haute fidélité** (§1 ter, comparer à `docs/reference/bureau-reference.png`) : barre de menus translucide (app active en gras, menus, icônes d'état, date `Lun. 26 oct. 18:48`), Dock verre + squircles + infobulles + séparateur, icônes du bureau en colonnes à droite avec tags couleur, fenêtres (ombre, feux tricolores au survol, état inactif, sidebar vibrancy), menus déroulants. Ne pas casser les `data-testid` existants (sinon prévenir qa). Aucun asset/police/logo Apple. | `src/os/**`, `src/styles/index.css`, `public/icons/**`, `src/components/ui/**` | F6, F17 |

### QA (`tests/`)

| # | Tâche | Fichiers | Dépend de |
|---|---|---|---|
| Q1 | Config vitest (`tests/vitest.config.ts`, projets `api` env node et `client` jsdom, alias `@/` → `client/src`) + `tests/e2e/playwright.config.ts` (webServer = `npm run dev`, baseURL `http://localhost:5173`) | `tests/vitest.config.ts`, `tests/e2e/playwright.config.ts` | — |
| Q2 | Tests de contrat API **depuis API.md** : health ; auth (bon/mauvais e-mail ou mdp, 429, /me) ; **projets** (visibilité `published`, slug auto/409, PUT remplacement complet, `/order` valide/invalide, tri) ; **uploads** (png OK, svg 415, trop gros 413, sans jeton 401, fichier servi sur `/uploads`) ; blog ; contact (pot de miel, mailer mock, rate-limit) ; prospects ; format `ApiError`, 404 | `tests/api/*.test.ts` | Q1 [API] ; exécution après B4–B11 |
| Q3 | Tests config : `loadConfig` refuse env incomplet (message listant les variables), refuse `ADMIN_PASSWORD` en production, accepte un env minimal valide | `tests/api/config.test.ts` | B2 |
| Q4 | Tests client : `apiFetch` (base URL, jeton, 204, ApiError, 401 → logout), `useFetch` (loading/data/error/refetch, **annulation au démontage**), store fenêtres, `useMotionPreset` reduced-motion, formulaire Contact | `tests/client/*.test.tsx` | Q1, F4–F6, F11 |
| Q5 | Vérifs statiques : aucun `fetch(` hors `client/src/lib/api.ts`, aucun `.then(` dans `client/src` et `server/src`, aucun `require(`, aucun secret en dur (grep `JWT_SECRET=`, mots de passe) — script `tests/static/conventions.test.ts` | `tests/static/**` | F*, B* |
| Q6 | E2E Playwright : fenêtres depuis le Dock ; contact ; lecture d'article ; **login → icône Admin apparaît → créer/réordonner/supprimer un projet (avec upload) → visible dans l'app Projets** ; prospects ; viewport mobile | `tests/e2e/*.spec.ts` | Q1, F17, B12 |
| Q7 | Revue sécurité/contrat : écarts au contrat, XSS Markdown, uploads (SVG, traversée de chemin), en-têtes helmet, CORS, secrets dans le bundle client — **signaler** au lead, ne pas corriger | (messages) | B*, F* |
| Q8 | **(v1.3) Tests API settings** : GET public + valeurs par défaut + forme exacte, PATCH 401 sans jeton, sémantique PATCH (omis/`null`), URL refusées (`http://`, `javascript:`, chemin relatif, > 500 car.), règle mode image sans URL après fusion, migration 002 sur base déjà seedée — `tests/api/settings.test.ts` (**rédigé**) ; tests client du store settings (repli si API en erreur, `update` remplace l'état) | `tests/api/settings.test.ts`, `tests/client/settings.test.ts` | B13, F18 |
| Q10 | **(v1.4) Chat** — API : création (201, jeton renvoyé une fois, pot de miel, 429), id = UUID serveur, lecture/écriture/ping avec/sans/mauvais `X-Chat-Token` (404), `after` + 100 max, texte ≤ 2000, `409` conversation fermée, 20 envois/min/IP, ping → « en ligne » < 30 s, inbox (tri non-lus d'abord, `unreadTotal`, PATCH `read`/`status`, DELETE), polling non bloqué par le limiteur global, mailer mock : au plus 1 e-mail / 15 min / conversation ; client : store chat (dédoublonnage par `id`, arrêt du polling onglet masqué) ; e2e : visiteur « Parler avec Ressane » → message → admin répond dans Admin > Chat → visiteur reçoit (2 contextes navigateur) | `tests/api/chat.test.ts`, `tests/client/chat.test.ts`, `tests/e2e/chat.spec.ts` | B14, F20, F21 |
| Q11 | **(v1.4) Compte admin** — API : amorçage depuis l'env puis base fait foi, changement de mot de passe (règles 400 par champ, 429), ancien jeton → 401 après changement, nouveau jeton OK, changement d'e-mail (login avec le nouvel e-mail seulement), jeton sans `tv` accepté tant que `token_version` = 0 puis 401 après un changement, `reset-admin` ; e2e : Admin > Compte change le mot de passe → reconnexion | `tests/api/account.test.ts`, `tests/e2e/account.spec.ts` | B15, F22 |
| Q12 | **(v1.5) Bureau configurable** — API : `GET` complet avec défauts et jamais `"three"` ; base v1.3 avec `three` migrée/lue `scene` ; `PATCH` alias `three` ; fusion partielle (`{ photoWidget: { size } }` ne touche pas `enabled`/`imageUrl`) ; `{}` et `{ headline: {} }` → 400 ; regex scène, tailles, `title` vide ou > 80, `subtitle` > 160, `""` → null, URL invalides, types non booléens ; `details[].path` complets. e2e : changer de scène, désactiver widget photo / texte / calendrier → disparition sur le bureau, modifier le titre → visible après rechargement | `tests/api/settings.test.ts`, `tests/e2e/appearance.spec.ts` | B16, F23 |
| Q13 | **(v1.6) Uploads vidéo/PDF + settings v1.6** : MP4 et WebM valides → 201 `kind: "video"` ; PDF → 201 `kind: "pdf"` ; texte renommé `.mp4`/`.pdf` → 415 ; vidéo > `UPLOAD_VIDEO_MAX_MB` (config réduite) et PDF > 10 Mo → 413 + dossier inchangé ; image > `UPLOAD_MAX_MB` toujours 413 ; `Range` → 206 + `Content-Range`, hors limites → 416, sans `Range` → 200 + `Accept-Ranges` ; PDF `inline`. Settings : mode `video` sans URL → 400 `wallpaperVideoUrl`, `cvUrl` null/"" → 400, `headline.backdrop` invalide → 400, défauts v1.6 dans `GET` | `tests/api/uploads.test.ts`, `tests/api/settings.test.ts` | B17 |
| Q14 | **(v1.6) Terminal API** : GET anonyme = `enabled` seulement, `status=all` avec jeton ; POST/PATCH/DELETE 401 sans jeton ; regex nom/alias, nom réservé → 400, doublon nom/alias → 409 `COMMAND_TAKEN`, unicité ignorant soi-même en PATCH ; union d'actions (print 200 lignes max, open-url `http://` → 400, sequence imbriquée → 400, > 10 étapes → 400) ; PATCH remplace `action` sans fusion ; `PUT /order` ; max 100 ; seed | `tests/api/terminal.test.ts` | B18 |
| Q16 | **(v1.6) E2E** : Terminal (`help` liste une commande créée dans Admin > Terminal, exécution `print`, `open-app` ouvre l'app, commande inconnue) ; `open-url` ouvre un nouvel onglet ; Apparence vidéo (upload petit MP4 → `<video>` sur le bureau, persistant) ; CV (téléchargement `cvUrl`) ; axe sur Terminal (liens GitHub/LinkedIn : déjà couverts par `external-links.spec.ts`) | `tests/e2e/terminal.spec.ts`, `tests/e2e/appearance.spec.ts` | F24–F27, F30 |
| Q15 | **(v1.7) GitHub API** (`githubFetch` mocké) : forme exacte, tri, jeton seulement si configuré, cache 1 h (simultané = 1 appel), `stale`, 502, échec 5 min, 404, `Cache-Control` ; Terminal `inSafari` | `tests/api/github.test.ts`, `tests/api/terminal.test.ts` | B19 |
| Q17 | **(v1.7) Settings desktop** (v1.7.1 : `spotify` ignoré, plus renvoyé ; CSP sans Spotify) : fusion par id, `reset`, null = défaut, doublons/limites 400, shortcuts remplacés + surcharge supprimée, actions (open-file règle U, open-url https), Spotify normalisé / refusé / enabled sans URL 400 ; CSP Spotify | `tests/api/settings.test.ts` | B20 |
| Q20 | **(v1.7) Terminal v1.7** : `system` (op invalide 400, dans `sequence`), noms 2 mots (3 mots / double espace normalisé / réservé), seed par migration idempotente ; e2e `more info`, `games`, `snake`, `fullscreen` | `tests/api/terminal.test.ts`, `tests/e2e/terminal.spec.ts` | B22, F35 |
| Q26 | **(v1.8.1) Variantes** : PNG/JPEG/WebP → 3 fichiers WebP aux bonnes largeurs (sharp metadata), pas d'agrandissement, EXIF retiré (GPS absent) et orientation appliquée, GIF → `variants: null`, > 40 MP → 400, `imageVariants` présent dans projets/settings/vidéos/pistes (clés = URL `/uploads`, absentes pour `/assets`), cache immutable, backfill idempotent | `tests/api/uploads.test.ts`, `tests/api/images.test.ts` | B27 |
| Q27 | **(v1.9) Browser check** (avec `browserNet` mocké, jamais de réseau réel) : entrée invalide 400 (http, port 8443, `user@`, > 2000) ; chaque plage interdite v4/v6, IPv4 mappée, `169.254.169.254`, hôte résolvant vers une IP publique **et** une privée → `blocked-address` ; redirection vers IP privée / http / 6e redirection ; rebinding (2e `lookup` jamais appelé, requête sur l'IP validée) ; aucun cookie/en-tête visiteur transmis ; décisions XFO / `frame-ancestors` / `self` ; 64 Ko max lu ; timeout ; cache 10 min ; 429 | `tests/api/browserCheck.test.ts` | B28 |
| Q28 | **(v1.9) Settings `linkedin`** : défauts, validations, tableaux remplacés, `imageVariants`, CSP (`frame-src https:`, `platform.linkedin.com`) | `tests/api/settings.test.ts`, `tests/api/security-headers.test.ts` | B29 |
| Q29 | **(v1.9) E2E Safari** (route `/api/browser/check` mockée) : site intégrable → iframe avec `sandbox` exact sans `allow-top-navigation` ; refusé → page dédiée + nouvel onglet ; recherche ; onglets/favoris/précédent ; LinkedIn : sans consentement aucune requête `platform.linkedin.com`, avec consentement script chargé ; mention présente ; axe | `tests/e2e/safari.spec.ts` | F44, F45 |
| Q30 | **(v1.9) Correctifs audit** : logout → ancien jeton 401 ; jeton et `X-Chat-Token` absents des logs, IP tronquée, pas d'UA ; `X-Forwarded-For` ignoré depuis une source non fiable, pris depuis `TRUST_PROXY` ; `TRUST_PROXY=true` refusé ; GIF polyglotte ré-encodé (charge utile absente) ; en-tête `sandbox` sur `/uploads` (pas sur PDF) ; `%2e%2e`, `%2f`, `%5c` → 400 ; sandbox YouTube (e2e) | `tests/api/*.test.ts`, `tests/e2e/safari.spec.ts` | B30, F46 |
| Q31 | **(v1.9.1) Durcissement S1** : `/assets/absent` → 404 JSON (pas la SPA, pas d'en-têtes `SAMEORIGIN` sur du HTML) ; check : `blocked-address` pour `2001::1` (Teredo), `100::1`, `64:ff9b:1::1`, `::ffff:0:7f00:1`, IP en `192.88.99/24`, `2002:7f00:1::` (6to4 → 127.0.0.1), public pour une `2a00::/12` ; `ressane.fr.` → `self` ; `TRUST_PROXY` `10.0.0.0/7` et `2000::/15` refusés, `/8` et `/16` acceptés ; e2e : badge dans une iframe `srcdoc` sans `allow-same-origin`, absent avec jeton admin, iframe retirée du DOM à la connexion ; CSP contient `https://badges.linkedin.com/profile` (script-src) et `https://static.licdn.com` (style-src), sans `unsafe-inline` | `tests/api/*.test.ts`, `tests/e2e/safari.spec.ts` | B31, F47 |
| Q32 | **(v1.10) API easter eggs** : CRUD, validations (dates impossibles, `sequence` refusée, 100 max), `COMMAND_TAKEN`/`TRIGGER_TAKEN` dans les deux sens (egg ↔ commande Terminal), public sans `hitCount`, `hits` (404 désactivé, admin non compté, 429), reset ; `cv download` réservé + migration de renommage ; nouvelles actions dans les commandes Terminal ; R-05 (`https://` refusé pour `sound`/`wallpaper`/`iconUrl`, `open-url` + `date`/`visits` → 400) | `tests/api/easterEggs.test.ts`, `terminal.test.ts` | B33 |
| Q33 | **(v1.10) API visites + réglages** : aucun IP/UA en base (inspection SQLite), `visitor` stable dans la journée et différent après rotation du sel (horloge simulée), robots/admin/`analytics.enabled=false` → 204 sans ligne, **GPC/DNT comptés** ; sel absent de la base ; `visitor` null et `visit_daily` après rotation ; `createdAt` à la minute ; `path` hors liste blanche → 400 ; plafond 5 / IP tronquée, référent réduit au domaine, `end` (max, borne 14 400, inconnu → 204), `summary`, stats (périodes vides, semaine ISO), CSV (BOM, formules neutralisées), purge et `retentionMonths`, limiteur ; `accentColor`/`cvButton`/`visitorWidget`/`analytics` (défauts, fusion, 400) | `tests/api/visits.test.ts`, `settings.test.ts` | B34, B35 |
| Q34 | **(v1.10) E2E** : Konami → action ; mot tapé ; N clics ; egg `terminal` caché ; `once` ; Tester sans compteur ; accent orange par défaut puis changement admin ; contraste axe des 8 presets clair/sombre ; bouton CV bureau/iOS/app/`cv download` (téléchargement) ; widget Visiteurs ; Admin > Visites (filtres, CSV) ; aucun cookie déposé | `tests/e2e/eggs.spec.ts`, `accent.spec.ts`, `visits.spec.ts` | F48–F54 |
| Q35 | **(v1.10) Performance / a11y** : Lighthouse a11y **1.00** (accueil, Admin > Easter eggs, Admin > Visites) ; performance accueil ≥ 0.85 inchangée ; beacon/widget/eggs hors du chemin critique (aucune requête avant le rendu du bureau) | `tests/e2e/` | Q34 |
| Q36 | **(v1.10) API parcours + replay** : events (bornes, 64 Ko, 500/session, `at` borné, query Safari retirée, visite inconnue → 204) ; chunks (gzip invalide → 400, > 256 Ko → 413, bombe > 4 Mo → 413, structure invalide → 400, `seq` idempotent, 2 Mo / 32 Mo décompressés / 30 min → 409, quota global → purge des plus anciens, profondeur/taille/`meta http-equiv` → 400, écriture avec une autre IP/UA → 204 sans effet (R-19), URL Safari renormalisée (R-20), `GET` paginé, admin/`replayEnabled=false` → 204 (GPC enregistré) sans stockage, 429) ; `terminal/history` relié ; purges | `tests/api/journey.test.ts`, `replays.test.ts` | B36, B37 |
| Q37 | **(v1.10) API sessions + RGPD** : liste/filtres, détail fusionné, export, suppression complète (compteurs), `privacy.noticeVersion` auto, registre JSON/CSV (durées réelles, formules neutralisées) | `tests/api/sessions.test.ts`, `privacy.test.ts` | B38, B39 |
| Q38 | **(v1.10) E2E vie privée** : notification « OK » seule, aucune case ni consentement ; aucun replay ni parcours en session admin ; **aucun lien d'opposition** sur la page Confidentialité ; **masquage vérifié par texte témoin** (saisi dans un champ, une recherche Safari, un titre d'onglet, Spotlight, le chat et Contact : absent des chunks interceptés et du rejeu ; PDF/Aperçu bloqués ; sortie du Terminal visible) ; iframes Safari non capturées ; YouTube/badge non chargés avant clic ; lecteur isolé (pas d'accès à `localStorage` admin, chunk forgé avec `<img src=https://…>` et `meta refresh` → aucune requête externe) ; aucun cookie ; a11y 1.00 Confidentialité, RGPD, Parcours | `tests/e2e/privacy.spec.ts`, `replay.spec.ts` | F55–F59 |
| Q39 | **(v1.11) API** : places (arrondi public par `precision`, exact jamais exposé, `home` → city), geo (cache, file 1 req/s simulée, 400, 429, 502 mocké), hints (`value` libre, index unique → 409 `index`, 30 max, `menubar` refusé), 201ᵉ repère / 301ᵉ Q&R → 400 `path` `""`, `noticeVersion` = 1 sur base neuve, assistant CRUD/ordre, eggs `geo`/`fibonacci`, réglages `theme`/`skull`/`assistant`, migration `noticeText` ; S3 : geo (file pleine 429, 1000/j, 403 origine, réponse amont invalide → 502), eggs `geo` publics arrondis | `tests/api/places.test.ts`, `geo.test.ts`, `hints.test.ts`, `assistant.test.ts` | B40–B43 |
| Q40 | **(v1.11) E2E apps** (tuiles et Nominatim mockés) : Plans, Terre (recherche, egg `geo`), Skull (articulations au clavier), Assistant (`rcode`, réponse floue, défaut), indices → egg `fibonacci` | `tests/e2e/apps.spec.ts` | A1–A5, F64 |
| Q41 | **(v1.11) E2E fenêtres + thèmes** : 8 bords, tiling, zoom, F3, `Cmd+\``, thèmes (préréglages, export/import), Admin Réglages Système au clavier, `cursor: pointer` | `tests/e2e/windows.spec.ts`, `theme.spec.ts` | F60–F62 |
| Q42 | **(v1.11) Replay** : mot de passe absent des chunks, Contact/chat/connexion/Admin bloqués, saisie Safari/Spotlight visible (attendu), événements `wallpaper`/`frame`, panneau « Site visité » sans requête externe ; S3 : `autocomplete` sensibles masqués, paramètres sensibles `[masqué]` dans `frame.url`, panneau non cliquable, `wallpaper.url` externe ignorée | `tests/e2e/replay.spec.ts` | F63 |
| Q43 | **(v1.11) a11y 1.00 + perf** : apps lazy (aucun chunk maplibre/three avant ouverture), Lighthouse ; suivi du LCP (accueil 0.81 / projets 0.78 au checkpoint v1.10) | `tests/e2e/` | Q40–Q42 |
| Q44 | **(v1.11) API recommandations** : pot de miel (201 sans ligne), 403 origine (dont `Origin` absent), 51ᵉ `pending` → 429, `publishConsent` absent → 400, LinkedIn `evillinkedin.com`/`linkedin.com.evil`/`user@`/port/`http:`/`xn--` → 400, 3/24 h, bornes, LinkedIn hôte, GET public sans `email` ni `pending`, modération, ordre, `pending-count`, purge des rejets | `tests/api/recommendations.test.ts` | B44 |
| Q45 | **(v1.11) E2E** : Terminal GPS (3 formats + DMS → Terre + egg `geo`), app Notes (envoi → message, modération Admin → affichage), formulaire absent du replay, thèmes nommés | `tests/e2e/notes.spec.ts`, `gps.spec.ts` | F66, F67, A6 |
| Q46 | **(v1.12) API** : `Block[]` (types inconnus, clés inconnues, `javascript:`/`data:`/`http:`/`//` → 400, `MediaUrl` externe → 400, 301ᵉ bloc, columns imbriquées, ids dupliqués), blog `format`, pages (brouillon 404 anonyme), comics (x+w > 100, bornes, liste sans `pages`), connections (R-49), `statusBar`, reset-total (`confirm` faux → 400, stats intactes), trash (`NAME_TAKEN`, cycle, récursif, `hidden` anonyme) | `tests/api/blocks.test.ts`, `pages.test.ts`, `comics.test.ts`, `connections.test.ts`, `trash.test.ts` | B45–B48 |
| Q47 | **(v1.12) API messages vocaux** : origine (absente/étrangère → 403), consentement, pot de miel, > 2 Mo → 413, faux type (octets) → 415, `durationSec` > max → 400, 3/24 h, 51ᵉ non écouté → 429, audio admin seulement + `Range` + `no-store`, fichier absent de `/uploads`, suppression du fichier, purge ; `Permissions-Policy` | `tests/api/voice.test.ts` | B49 |
| Q48 | **(v1.12) E2E iPhone** (WebKit + Chromium mobile) : balayage des pages, Spotlight à gauche, Bibliothèque d'apps, Centre de contrôle, grand titre, sheet, retour par le bord | `tests/e2e/ios.spec.ts` | F68 |
| Q49 | **(v1.12) E2E** : éditeur de blocs → aperçu → publication → rendu public (aucun HTML injecté), Livre (lecture + swipe), Dock Applications, Redémarrer…, Wi-Fi/infobulles, Corbeille Finder, mémo vocal (micro factice Chromium `--use-fake-device-for-media-stream`) | `tests/e2e/blocks.spec.ts`, `book.spec.ts`, `menubar.spec.ts`, `voice.spec.ts` | F69–F74, A7 |
| Q50 | **(v1.12) Perf + navigateurs** : budgets PLAN §1 decies (taille des chunks au build, Lighthouse mobile ≥ 0.90, LCP ≤ 2.5 s, CLS < 0.05), suite e2e sur **chromium, webkit, firefox** ; a11y 1.00 | `tests/e2e/`, `playwright.config.ts` | F75, A8 |
| Q23 | **(v1.8) Settings `boot`** : défauts (≈ 40 lignes), validations (couleur, délai, 200 car., non trimé, ≤ 500, speed, hiddenChance), `lines` remplacé, fusion des autres champs ; CSP YouTube ; seed `youtube`, `play`, `pause`, `next`, `prev` ; action `music` (op invalide 400, `track` > 120 → 400, dans `sequence`) | `tests/api/settings.test.ts` | B25 |
| Q24 | **(v1.8) Historique API** : POST 204 (troncature 200, UUID invalide 400, `resolved` null), **aucune IP/UA en base** (inspection du schéma et des lignes), limiteur 429 + exclusion du global, GET admin 401/filtres/pagination, CSV (en-tête, BOM, anti-injection `=1+1`), DELETE plage / `all` / sans paramètre 400, purge 90 j (horloge injectée) | `tests/api/terminalHistory.test.ts` | B26 |
| Q25 | **(v1.8) E2E** : 1re visite → boot → bienvenue → bureau ; 2e visite sans boot ; Passer / Échap ; reduced-motion rapide ; consentement Non → aucun POST historique, vignette YouTube ; Oui → POST envoyé, iframe nocookie ; bascule fond du Centre de contrôle ; `play <titre>` lance la piste sans ouvrir Musique + notification, titre inconnu → message ; axe | `tests/e2e/*.spec.ts` | F37–F41 |
| Q22 | **(v1.7.2) Terminal** : API `hidden`/`trigger` défauts, trigger invalide (touche, longueur) 400, doublon 409, `effect` (liste, durée 500..15000, dans `sequence`), URL à jetons (`https://{1}` OK, `{1}://x` 400), GET public inclut les cachées, seed migration ; e2e `sudo` (texte + `effect-overlay`), cachée absente de `help`, `google chats` → Safari page « ne peut pas être affiché », Konami sur le bureau → confetti, ignoré dans un champ | `tests/api/terminal.test.ts`, `tests/e2e/terminal.spec.ts` | B24, F36 |
| Q21 | **(v1.7.1) Audio** : uploads mp3 (ID3 et trame), m4a, aac, ogg, wav, flac → 201 `kind: "audio"` ; texte renommé → 415 ; > `UPLOAD_AUDIO_MAX_MB` → 413 ; `/api/tracks` (CRUD, visibilité, ordre, validations) ; e2e Musique (lecture) | `tests/api/uploads.test.ts`, `tests/api/tracks.test.ts`, `tests/e2e/*.spec.ts` | B23, F32 |
| Q18 | **(v1.7) Vidéos API** : CRUD, visibilité, ordre, 401, max 100 | `tests/api/videos.test.ts` | B21 |
| Q19 | **(v1.7) E2E** : Safari (route GitHub mockée, adresse, bouton externe, LinkedIn), Admin > Bureau (déplacer/masquer/renommer → persistant après rechargement), glisser visiteur non persistant, Musique (lecture d'une piste), QuickTime (lecture), axe | `tests/e2e/*.spec.ts` | F28–F34 |
| Q9 | **(v1.3) E2E Apparence** : login → Admin > Apparence → téléverser une image → mode « Image » → le fond du bureau affiche l'image (`wallpaper-image`) → recharger la page : persistant → revenir à « Scène 3D » ; photo de profil changée visible dans À propos, puis « Rétablir ». Vérifier en mobile que le fond image s'applique. | `tests/e2e/appearance.spec.ts` | F18, Q6 |

### Sécurité (`securite`, lecture seule, rapport `docs/SECURITY-AUDIT.md`)

| # | Tâche | Dépend de |
|---|---|---|
| S1 | **(v1.9) Audit SSRF de `/api/browser/check`** (plages, redirections, rebinding, délais, taille, en-têtes) et du **sandbox Safari** (attributs, `self`, CSP `frame-src https:`), badge LinkedIn (chargement conditionné au consentement) ; puis audit global avant dockerisation | B28, F44, F45 |
| S2 | **(v1.10) Revue — audit ciblé replay** : vie privée du replay (masquage effectif, blocages, iframes tierces, admin), absence de consentement **et d'opposition intégrée, GPC ignoré** (risque juridique résiduel, art. 82 / art. 21 / intérêt légitime, information, droits par e-mail) — **relire la version finale**, endpoints d'ingestion (DoS, taille, bombe gzip, plafonds, limiteurs, idempotence), **injection dans le player** (chunks forgés, isolation `srcdoc`, CSP), export/suppression ; puis : conformité CNIL de la mesure d'audience (exemption : finalité, données, sel, conservation, opposition, information) ; easter eggs (aucune exécution, textes rendus en texte, URL règle U, `sound`/`wallpaper` limités aux fichiers autorisés, abus du compteur) ; CSV ; limiteurs | B33, B35–B39, F51, F53, F55–F58 |
| S3 | **(v1.11) Revue** : proxy Nominatim (hôte fixe, abus, cache, politique d'usage), vie privée des repères (arrondi, domicile), CSP tuiles/worker, Markdown de l'Assistant, import JSON de thème, **recommandations** (pot de miel, origine, texte brut, e-mail non publié), levée du masquage du replay (risque à consigner), égalité `frame.url` dans le lecteur | B41–B43, F63, A4 |
| S4 | **(v1.12) Revue avant production** : schéma `Block[]` + `BlockRenderer` (XSS, URL, `MediaUrl`, imbrication, DoS), conversion Tiptap → `Inline[]`, Livre (texte brut), connexions (photo https : référent, traçage), Corbeille (noms, chemins), **messages vocaux** (multipart, octets magiques, stockage privé, accès admin, `Permissions-Policy`, quota, RGPD : consentement, conservation, registre), CSP Terre (EOX/AWS, conditions d'usage, transferts hors UE), « Redémarrer… » sans perte de session ; **puis audit global de mise en production** | B45–B49, F69, F71, F73, F74, A7, A8 |

### Ordre conseillé / parallélisme

```
Architecte (fait) ─┬─> B1→B2→B3→B4→{B5,B6}→{B7,B8,B9,B10,B11}→B12
                   ├─> F1→{F2,F3,F4,F5,F7}→F6→{F8,F9..F13}→F14→{F15,F16}→F17→F18→F19
                   └─> Q1→Q2,Q3 (rédaction immédiate) → exécution quand backend prêt → Q4 → Q5 → Q6 → Q7 → Q8 → Q9
v1.12 : **F68 (iPhone) d'abord**, en parallèle B45 → {B46, B47, B48, B49} ; B46 → F69 → F70 ; B47 → {F71, A7} ; F72 immédiat ; B48 → F73 ; A8 → (origines) → B49 → F74 ; F75 en dernier ; Q46/Q47 dès maintenant [API v1.12], Q48 après F68, Q49/Q50 après livraison ; S4 dès maintenant (conception) puis après livraison
v1.11 : B40 → {B41, B42, B43} ; F60 → {F61, F62} ; F63 ; A1 → A5 → {F64, F65} ; A2 → F66 ; A3, A4 en parallèle ; B44 → {A6, F67} ; Q39 dès maintenant, Q40–Q43 après livraison ; S3 dès maintenant
v1.10 : B32 (migrations) → {B33, B34, B35} ; F48 immédiatement → F49 ; F50 → {F51, F52} ; F53 → F54 ; F55 ; F56 → F57 → F58 ; F59 ; B36, B37 → B38 ; B39 ; Q32, Q33, Q36, Q37 rédigeables dès maintenant [API v1.10], Q34, Q35, Q38 après le frontend ; S2 dès maintenant (conception) puis après livraison
v1.7 : {B19, B20, B21} en parallèle ; F28, F34 immédiatement ; F29 (B19), F31 (B20), F32 (B23), F33 (B21) ; Q15/Q17/Q18 dès maintenant, Q19 après le frontend
v1.6 : {B17, B18} en parallèle [API v1.6] ; F25 immédiatement ; F24 (après B17), F26 → F27 (après B18), F30 ; Q13–Q14 rédigeables dès maintenant, Q16 après le frontend
v1.5 : B16 → F23 → Q12 (tests API Q12 rédigeables dès maintenant)
v1.4 : {B14, B15} en parallèle ; F20 → F21 (après B14), F22 (après B15) ; Q10/Q11 côté API dès maintenant [API v1.4]
v1.3 : B13 (fait) → F18 → Q8 (client) / Q9 ; F19 en parallèle de F18 (mêmes fichiers `os/` à coordonner : F18 ne touche que Wallpaper/Avatar/Admin)
```

## 10. Scripts racine

| Script | Effet |
|---|---|
| `npm run dev` | `concurrently` : `dev -w server` (port 3001) + `dev -w client` (Vite 5173, proxy `/api` et `/uploads`). **Sur la machine de l'utilisateur, 5173 est occupé par l'ancien V2** : le team-lead lance le client sur **5180** (`client/node_modules/.bin/vite --port 5180 --strictPort`) ; e2e isolés sur 3101/5181 (voir HANDOFF) |
| `npm run build` | build `client` puis `server` |
| `npm start` | `start -w server` |
| `npm test` | `vitest run --config tests/vitest.config.ts` |
| `npm run test:e2e` | `playwright test --config tests/e2e/playwright.config.ts` |
| `npm run typecheck` / `lint` | sur les deux workspaces |
| `npm run seed` | `seed -w server` |
| `npm run -s hash-password -w server` (saisie masquée ou stdin) | génère `ADMIN_PASSWORD_HASH` ; plus d'argument (audit S-07) |
| `npm run reset-admin` | (v1.4) réécrit le compte admin en base depuis `ADMIN_*` du `.env` et invalide toutes les sessions (récupération) |

## 11. Décisions à valider par l'utilisateur

1. ~~Projets statiques~~ → **Projets gérés en base via l'Admin** (validé). **CV, profil et compétences restent statiques** dans `client/src/content/` ; à dire si le CV doit aussi devenir éditable (v1.2 du contrat).
2. **Seed des projets** : seuls 2 projets réels sont identifiables dans PORTFOLIO-V2 (Portfolio V2 lui-même, et ce nouveau portfolio). Les projets de la base V2 sont fictifs et ne sont pas repris. Les vrais projets seront ajoutés depuis l'Admin.
3. **Expériences, formation, CV PDF à fournir** : rien de réel n'a été trouvé dans les anciens dossiers.
4. **Compétences** : liste issue de PORTFOLIO-V2 uniquement (logos + FAQ), sans niveaux en pourcentage.
5. **SQLite** (`server/data/portfolio.db`) et **uploads sur disque** (`server/uploads/`) : penser à sauvegarder ces deux dossiers sur le VPS.
6. **Un seul compte admin** (`ADMIN_EMAIL` + mot de passe), jeton de 12 h, pas de 2FA (l'ancien V2 en avait une).
7. **Admin caché** : pas d'icône tant qu'on n'est pas connecté ; connexion via le menu logo (+ raccourci `Cmd/Ctrl+Shift+L`). La Prospection n'est plus une app autonome, c'est une section de l'Admin.
8. **Messages de contact stockés en base** et consultables dans Admin > Messages, même sans SMTP.
9. **Hors périmètre v1** : chatbot, agenda de réservation, analytics / session replay (présents dans V2).
10. **Avatar** `moi.png` de V2 (= `Photo3.png`) ; `maintenance-avatar.png` de V2 (= `Photo4.png`, casque de chantier) pour les états vides / « en construction ».
11. **Couleurs** (thème V2 `index.css`) : fond `#111d30`, surface `#364152`, accent bleu `#3b82f6`, vert « disponible » `#22c55e` ; rose `#ff005e` (liens des particules de l'accueil V2) en accent secondaire possible pour la scène 3D.
12. **Langue** : français uniquement en v1.
13. **Discord** `https://discord.gg/945MSs9n8a` : à confirmer qu'il est toujours valide.
14. **Déploiement** : un seul process Node derrière Nginx (`SERVE_CLIENT=true`) ; l'ancien CMS `admin.ressane.fr` n'est plus utilisé.
15. **Pas de react-query** : l'exigence `useFetch` maison couvre les besoins ; pas de cache partagé entre fenêtres (chaque app recharge à l'ouverture, ce qui est acceptable pour ce volume).
16. **(v1.3) Apparence** : fond d'écran et photo de profil modifiables depuis l'Admin ; remplacer une image ne supprime pas l'ancien fichier de `server/uploads/` (nettoyage manuel si besoin).
17. **(v1.3) Design macOS haute fidélité** (Sonoma/Sequoia), sans logo, police ni fond d'écran officiels Apple (§1 ter).
18. **(v1.4) Chat** : **chat direct sans bot** (FAQ V2 non reprise), conversation créée au 1er message, polling (pas d'IA, pas de WebSocket) ; conversations conservées jusqu'à suppression par l'admin.
19. **(v1.4) Compte admin en base** : mot de passe ≥ 12 caractères, changement depuis Admin > Compte ; `ADMIN_*` ne servent qu'à l'amorçage et à `reset-admin`.
20. **(v1.5) Bureau modulable** : tout le bureau (fond animé au choix, widget photo, texte d'accueil, widgets) se règle dans Admin > Apparence ; liste des scènes définie dans le code client.
