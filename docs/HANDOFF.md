# HANDOFF — reprise de l'Agent Team

Checkpoint du **2026-10-30 — v1.12 EN COURS** (contrat figé, implémentation à lancer). Dernier checkpoint terminé : FIN v1.11.

## Reprise rapide

```bash
cd /Users/ressane/Desktop/VPS/ressane.fr/NewPortfolio
claude
```
Puis le prompt :
> lis docs/HANDOFF.md et relance l'équipe (agents définis dans .claude/agents/)

- Définitions des agents : `.claude/agents/` (`architecte`, `frontend`, `backend`, `qa`, `securite`) ; **v1.11 : agent `apps`** lancé par le team-lead.
- **Agents actifs (2026-10-29)** : `team-lead`, `architecte`, `frontend`, `backend` (relancé pour B31), `qa`, `securite`. **Vérifier avec `ListAgents` avant tout `SendMessage`** : les noms changent à chaque reprise (anciens : `architecte-2`, `backend-2`…).
- **v1.12 (2026-10-30) — EN COURS, avant mise en production** (API §6 quindecies, PLAN §1 decies + §9, CONTENT §11, §14, §16) :
  - **Contrat figé v1.12** (architecte, fait) : blocs `Block[]` (blog `format` + `/api/pages`), Livre `/api/comics`, `statusBar`, `/api/connections`, `POST /api/visits/reset-total`, Corbeille `/api/trash` (`409 NAME_TAKEN`), messages vocaux `/api/voice-messages`, `microphone=(self)`, CSP Terre EOX + DEM.
  - **Backend — LIVRÉ** (S4 appliqué côté serveur, vitest **1590/1590**) : B45 (migrations 026–033, dont `033_voice_consent`), B46 (zod blocs, blog, pages), B47 (comics, connections, statusBar, reset), B48 (trash), B49 (voice + CSP Terre).
  - **Reste — frontend** : **F68 iPhone (priorité 1)**, F69 BlockEditor/Renderer, F70 blog public, F71 barre de menus + Redémarrer + reset compteur, F72 Dock Applications, F73 Corbeille Finder, F74 Mémo vocal, F75 performances. Fait en direct : notification de confidentialité réduite (titre + « Plus d'infos » / « OK »).
  - **apps** : avis S4 appliqué sur `apps/book` et `apps/earth` (tsc + lint OK : `isMediaUrl`, coordonnées bornées, 2 origines exactes, lazy, attribution EOX). 
  - **Apps — LIVRÉ** : A7 Livre (`apps/book/`, exporte `ComicReader`/`ComicEditor`), A8 Terre en relief (EOX 2016 + DEM Terrarium, 2 origines exactes).
  - **Compléments contrat (même jour)** : notification de confidentialité = titre + « Plus d'infos » / « OK », `noticeText` non affiché (déjà fait par frontend) ; A8 a vérifié les origines Terre (`tiles.maps.eox.at`, `elevation-tiles-prod.s3.amazonaws.com`, transmises à backend), zoom 15 ; **risque consigné** : EOX exige une licence commerciale pour un usage commercial (portfolio non commercial → CC BY 2016 OK).
  - **Avis S4 (R-53→R-73) intégré** dans API §6 quindecies « Avis S4 intégré » (normatif pour backend/frontend/apps/qa). **Tous adoptés** ; R-59 tranché : photos de connexions **téléversées uniquement**, accord des personnes = utilisateur, retrait sur demande. Compléments backend intégrés (`voiceDir`, `rateLimits.voice`, clés strictes, `blocks` admin seul, `pageCount`). R-71 **décidé** : transfert AWS vers les États-Unis accepté et mentionné. R-68 : **rotation des sauvegardes 30 jours** (registre fait) → **à appliquer dans le futur script de sauvegarde de production** (team-lead / déploiement).
  - **Audit global de mise en production (securite §12.3) : verdict OUI.** Points architecte traités : image de base **épinglée par digest** (`node:22-bookworm-slim@sha256:4b150b48…79da`, relevé le 2026-10-30 ; mise à jour mensuelle du digest, procédure en commentaire du Dockerfile) ; S-23 consigné au registre (e-mail conservé pour les validées) ; R-71 décidé par le team-lead (transfert AWS accepté, conditions EOX vérifiées par apps, risque licence commerciale consigné).
  - **Reste — qa** : Q46–Q50 (dont e2e 3 moteurs et budgets perf). **securite** : S4 (revue v1.12 puis audit global de mise en production).
  - **Dépendances à installer (team-lead)** : Tiptap **`3.32.0` exacte** (MIT) : `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` (Link et Underline inclus), `@tiptap/extension-text-align` → workspace client (`npm i -w client -E …@3.32.0`). Aucune autre (gestes : framer-motion ; dnd : @dnd-kit ; multer et maplibre-gl déjà présents).
- **Déploiement PM2 (sans Docker, choix utilisateur 2026-10-30)** : guide pas à pas `docs/DEPLOY-PM2.md` + `ecosystem.config.cjs` (fork, 1 instance, lit `.env.production` via dotenv) ; `docs/deploy/nginx.conf` complété (gzip, `location = /api/voice-messages` 3m — sinon 413 avec la limite globale 1m) ; sauvegarde cron `ressane-backup` rotation 30 j. Variable **`HOST`** ajoutée par backend : `127.0.0.1` en PM2 (ecosystem + guide), `0.0.0.0` par défaut (Docker) ; ufw en seconde barrière.
- **CHECKPOINT v1.11 (2026-10-30) — TERMINÉE** :
  - Livré : backend **B40–B44** (dont S-22, S-24) ; apps **A1–A6** ; frontend **F60–F67** (dont R-29/R-30) ; audit **S3 sans constat bloquant**.
  - Tests : vitest vert ; e2e **286/296** en passe complète, puis **tous les échecs corrigés et revalidés**.
  - **Problème connu** : Lighthouse perf sous le seuil (**0.79 / 0.76**) → à mesurer en production (brotli, HTTP/2) ; LCP à investiguer (cf. v1.10).
  - **Sauvegarde du jour** : `backups/2026-10-30_1228` (la plus récente ; aussi `_0917`, `_0930`), via `scripts/backup-dev.sh`.
  - **En attente de l'utilisateur** : hébergeur du VPS (nom, pays) ; **16 réponses de l'Assistant** à rédiger ; accord pour supprimer les sessions de test de la base de dev.
  - **Plus tard** : déploiement sur le VPS (section « Déploiement Docker ») ; **sous-domaine dédié au lecteur replay (S-18)**.
  - Le détail v1.11 ci-dessous est historique.
- **v1.11 (2026-10-30) — historique** (API §6 quattuordecies + §6 duodecies révisé, PLAN §1 nonies et §9, CONTENT §11 et §15) : Plans (MapLibre + OpenFreeMap, repères arrondis), Terre (globe NASA GIBS, `/api/geo/search` Nominatim), thèmes avancés, fenêtres Sequoia + Admin Réglages Système + `cursor: pointer`, replay « tout voir » (sauf mots de passe ; Admin/Contact/chat/connexion bloqués), Skull, indices Fibonacci, Assistant « Ressane Code » (`rcode`, sans LLM).
  - **Nouvel agent `apps`** (`client/src/apps/{maps,earth,skull,assistant}/`) : A1–A5. backend B40–B43 ; frontend F60–F65 ; qa Q39–Q43 ; securite S3. Dépendances : `maplibre-gl` (+ recherche floue éventuelle) → install team-lead.
  - **Avis S3** (SECURITY-AUDIT §9, R-29 à R-48) **intégré par l'architecte** (aucun point bloquant ; aucune décision utilisateur remise en cause) : durcissement de geo, arrondi public des eggs `geo`, masquage des secrets dans le replay, Markdown, import de thème, transferts hors UE (OSMF au Royaume-Uni, NASA aux États-Unis) dans Confidentialité et le registre. Le team-lead peut revenir sur n'importe lequel de ces points.
  - Défauts Skull (os, muscles approx.) dans CONTENT §15 ; **aucun indice par défaut** (fil créé par l'utilisateur).
  - **Révision utilisateur v1.11** : GPS dans le Terminal (F66, A2 `flyTo`) ; Plans précision exacte par défaut ; thèmes sans préréglages + thèmes nommés ; indices libres (pas de barre de menus, Terminal révélé par action `hint`) ; **app Notes / recommandations** (B44, A6, F67, Q44, Q45) ; R-29 assoupli. Agent `apps` : `client/src/apps/{maps,earth,skull,assistant,notes}/`.
- **CHECKPOINT v1.10 (2026-10-30) — TERMINÉE** :
  - Tests : vitest **1169/1169** ; relance e2e finale **45/45**.
  - Audit S2 : **0 point bloquant** ; S-18 (faible) = lecteur replay en option A, **sous-domaine dédié à prévoir**. Chunk forgé bloqué ; aucune fuite Safari ni Spotlight dans le replay.
  - **Problème connu — performance** : Lighthouse perf accueil **0.81**, `#/projets` **0.78** (sous les seuils) à cause du **LCP** (4.5 s et 4.9 s simulés) ; TBT 0, a11y **1.00**. À faire : investiguer l'élément LCP (photo du widget ou texte d'accueil) et mesurer en production (brotli, HTTP/2).
  - **En attente de l'utilisateur** : accord pour supprimer les sessions de test de la base de dev ; hébergeur du VPS (nom, pays) pour la page Confidentialité.
  - Le détail v1.10 ci-dessous est désormais historique.
- **v1.10 (2026-10-29) — historique** (contrat `docs/API.md` v1.10, PLAN §1 octies et §9, CONTENT §11 et §13) :
  - **Easter eggs** (§6 decies) : table dédiée, 6 déclencheurs, étapes chaînées avec délai, `once`/`always`, Tester, compteur, `409 TRIGGER_TAKEN`. **Accent orange** par défaut (8 presets AA, jetons PLAN §1 octies). **Bouton CV** (bureau, iOS, app CV, `cv download`). **Visites** (§6 undecies) : exemptées de consentement CNIL, sel quotidien, widget public, Admin > Visites, 13 mois.
  - **Complément (même jour)** : **parcours** par session (pages, apps, Safari sans query, commandes Terminal reliées par l'id de session aléatoire `visitId`) et **replay rrweb** (masquage complet, Admin/Contact/chat/connexion bloqués, jamais en session admin ni iframes tierces, gzip, 2 Mo / 30 min, lecteur isolé, 30 j) ; notification « OK », YouTube et badge LinkedIn click-to-load, base légale intérêt légitime, page Confidentialité réécrite (CONTENT §11), Admin > RGPD + registre (CONTENT §14).
  - **Décision finale utilisateur** : **aucun consentement, aucune opposition intégrée, GPC/DNT ignorés** ; seuls robots et admin exclus ; droits exercés par e-mail avec l'id de session (suppression dans l'Admin). Mémoire locale des easter eggs sans condition.
  - **Avis S2 arbitré par le team-lead** (SECURITY-AUDIT §5) : R-01 `visitor` effacé à J+1 après agrégat `visit_daily`, horodatage à la minute, « pseudonymisées » ; R-02 sel **en mémoire** seulement ; R-03 journaux Nginx sans IP complète ni UA, `access_log off` sur `/api/visits` et `/api/replays/` (fait dans `docs/deploy/nginx.conf`) ; R-04 liste blanche `PUBLIC_ROUTES` pour `path` (liste réelle à fournir par frontend) ; R-05 médias des eggs limités au site, `open-url` interdit pour `date`/`visits` ; R-06 5 visiteurs / IP tronquée / jour. **securite doit relire la version finale** (son avis portait sur une version avec consentement).
  - **Avis S2 replay arbitré** (SECURITY-AUDIT §6) : R-09 (replay en opt-in) **refusé**, R-10 refusé en partie (commandes complètes, Safari hôte + chemin + titre ≤ 120) → **risque accepté par le responsable de traitement**, consigné ; adoptés : R-13/R-14 masquage et blocages, R-16 32 Mo + `GET` paginé, R-17 quota global `replayQuotaMb` (1 Go), R-18, R-19 empreinte, R-20, R-22/R-23 CSP du lecteur, R-24.
  - **Avis S2 version finale** (SECURITY-AUDIT §7) : R-27 adopté (avertissement au démarrage du Terminal) ; **R-25, R-26 et R-28 : DÉCIDÉS par l'utilisateur** — aucune opposition possible, information seule (bouton « OK »), risque CNIL accepté. `PUBLIC_ROUTES` réelle intégrée (backend : tests visits/journey/sessions 85/85).
  - **Lecteur replay (F58)** : option A retenue (iframe `srcdoc` `allow-scripts allow-same-origin` + CSP `<meta>` stricte), car rrweb-player 2.1.7 ne fonctionne pas en origine opaque ; à vérifier par securite ; sous-domaine dédié (option C) envisagé plus tard.
  - **Risque juridique résiduel** consigné (API §6 terdecies) : sans opposition intégrée, ni l'exemption CNIL de l'audience ni le replay sans consentement ne sont couverts.
  - backend : B32 (migrations 017–020) → B33–B39. frontend : F48 → F49 ; F50 → F51, F52 ; F53 → F54 ; F55 ; F56 → F57 → F58 ; F59. qa : Q32–Q38. securite : S2 (audit ciblé replay).
  - **Dépendances npm** : `rrweb` + `rrweb-player` (versions exactes choisies par frontend) → **npm install par le team-lead**.
  - **TODO utilisateur** : hébergeur du VPS (nom, pays) pour la page Confidentialité et le registre.
  - Rien n'est encore commencé.
- **CHECKPOINT FINAL (2026-10-29) — v1.9.1 terminée** :
  - Tests : vitest **929/929** ; e2e **190/190** (WebKit iOS/iPad compris) ; Lighthouse accueil **0.85**, `#/projets` **0.81**, a11y **1.00**.
  - Audit : prêt pour Docker, **seul S-10 (Info, dépendances) reste ouvert**. Image Docker validée.
  - **Prochaine étape — l'utilisateur, sur le VPS** :
    1. fournir `.env.production` avec `ADMIN_PASSWORD_HASH='…'` entre apostrophes simples ;
    2. fournir le domaine et le certificat ;
    3. tester derrière Nginx une vidéo de 50 Mo et l'IP réelle ;
    4. **réimporter ses contenus dans l'Admin** : la base de dev a été perdue le 29/10.
  - Tout ce qui suit dans cette liste est l'historique de la session.
- **État express — 2026-10-29 (en cours de session, désormais clos)** :
  - **Backend v1.9 livré** : B28 (`/api/browser/check` anti-SSRF), B29 (`linkedin`), B30 (correctifs audit, dont `TRUST_PROXY`) + migration `016_settings_linkedin.sql`.
  - **Frontend en cours** : F44 Safari navigateur, F45 LinkedIn, F46 correctifs audit + **2 bugs WebKit** : CV sur iOS, page Confidentialité sur `ipad-mini`.
  - **QA** : Q27, Q28, Q30 **au vert** ; Q29 : statut non transmis (à confirmer avec qa).
  - **Sécurité** : S1 en cours (`docs/SECURITY-AUDIT.md`).
  - **API v1.9.1 (2026-10-29, constats S1)** : B31 ✅ **livré** (dont CSP badge `badges.linkedin.com/profile` + `static.licdn.com`) (S-13 `/assets` → 404, S-14 IPv6 en liste blanche, S-16 point final, S-17 CIDR plus large que /8 (v4) ou /16 (v6) refusé) → backend (relancé) ; F47 ✅ **livré** (S-15 badge LinkedIn en `<iframe srcdoc>` sandbox sans `allow-same-origin` + bloqué en session admin, S-16) ; Q31 → qa. Arbitrages S-14/S-15/S-17 : team-lead.
  - **Architecte** : dockerisation **construite et validée par le team-lead** (2 points restent à vérifier derrière Nginx) (`Dockerfile`, `docker-compose.yml`, `.dockerignore`, `docs/deploy/nginx.conf`) — voir « Déploiement Docker ».
  - **Données de dev** : l'API 3001 se lance avec **`.env.dev` à la racine**. La base est dans `server/data` et les uploads dans `server/uploads`. La sauvegarde se fait avec `scripts/backup-dev.sh`, qui écrit dans `backups/` (déjà dans `.gitignore` et `.dockerignore`). **Règle : jamais de données utilisateur dans `/private/tmp`.** L'ancienne base de dev, gardée dans un scratchpad, a été purgée et perdue.
- **Historique — fin du chantier v1.6 (2026-10-27)** :
  - **Fait** : backend B14–B18 + migrations `006`–`008` (`008_terminal_drop_insafari.sql`) ; frontend F24–F27, F30 (F28/F29 Safari annulés), Admin > Chat / Compte / Terminal, **mode clair**, **accessibilité clavier**.
  - **Vérifié par le team-lead** : `npm test` **449/449** ; dernier run complet de qa-2 : Playwright **101/101** (0 échec, 0 ignoré, 0 instable), vitest **449/449** ; build client + serveur OK ; `npm audit` 0 vulnérabilité.
  - **Reste ouvert (non bloquant)** : quelques fonds codés en dur en mode clair dans des apps secondaires ; sous-titre d'accueil à changer **dans l'admin** sur la base de dev (nouveau défaut « Développeur Web Junior · React · Node.js · Express » appliqué seulement aux bases neuves) ; **mise en ligne** (Nginx, section « Déploiement »).
  - Encore ouvert côté qualité : **revue de sécurité Q7**. Quelques cases plus anciennes restent non cochées faute de confirmation explicite (Apparence v1.5, Messages, F23, E2E chat/compte/axe) : probablement couvertes par le run 101/101, à confirmer avec qa à la reprise.
- **v1.7 (2026-10-27) à faire** : API **v1.7** — Safari interne rétabli (B19 GitHub, F28/F29), bureau personnalisable (B20, F31), Musique = fichiers audio (v1.7.1 : B23, F32 ; Spotify abandonné), QuickTime (B21, F33), client seul F34 ; jeux + Terminal `system`/2 mots (B22, F35) ; Terminal v1.7.2 (B24, F36) ; QA Q15, Q17–Q22. À fournir par l'utilisateur : fichiers audio.
- **v1.8 (2026-10-27) à faire** : B25 `boot`, B26 historique ; F37 démarrage, F38 cookies, F39 historique, F40 YouTube, F41 bascule fond, F42 action Terminal `music` ; **v1.8.1** : B27 variantes d'images, F43 srcset, Q26 ; Q23–Q25. **Ensuite seulement** : audit de sécurité (agent dédié), puis dockerisation.
- **v1.9 (2026-10-28)** : B28–B30 ✅ ; F44–F46 en cours ; Q27/Q28/Q30 ✅, Q29 à confirmer ; S1 en cours. Détail : « État express » ci-dessus.
- Propriété : architecte = `docs/` + fichiers racine (dont `Dockerfile`, `docker-compose.yml`, `.dockerignore`) ; frontend = `client/` ; backend = `server/` ; qa = `tests/` (signale, ne corrige pas). Détail : `docs/PLAN.md` §2 et §9.
- Contrat : `docs/API.md` **v1.11** (1.11 : Plans, Terre, thèmes, indices, Assistant, replay sans masquage ; 1.10 : easter eggs, accent, bouton CV, visites ; 1.9.1 : durcissement S1, S-13 à S-17 ; 1.9 : + correctifs audit et revue de conception securite ; Safari navigateur + `/api/browser/check` anti-SSRF, réglage `linkedin` ; 1.8.1 : variantes d'images WebP + `imageVariants` ; 1.8 : boot MS-DOS, historique Terminal, YouTube/CSP ; 1.7.3 : `man` réservé ; 1.7.2 : Terminal `hidden`/`trigger`/`effect`/arguments, easter eggs ; 1.7.1 : Spotify retiré, audio + `/api/tracks` ; 1.7 : Safari/GitHub rétablis, `desktop`, vidéos, jeux, Terminal `system` ; 1.6.1 : `print.lines` non trimé ; **1.6 : fond vidéo + uploads vidéo/PDF + `Range`, `cvUrl`, `headline.backdrop`, Terminal** — Safari interne et route GitHub retirés le jour même ; 1.4 : chat + compte admin ; 1.4.2 : mot de passe ≤ 72 octets ; 1.4.3 : chat sans bot ; **1.5 : bureau configurable** ; 1.5.1/1.5.2 : PATCH vide → « Données invalides. », convention écrite au §0) (figé ; toute question/modif → architecte, qui versionne + Historique + prévient). Contenu : `docs/CONTENT.md` (PORTFOLIO-V2 **+ CV utilisateur depuis la v1.6**, qui fait foi ; téléphone jamais recopié).
- **`npm install` : uniquement le team-lead**, à la racine. Le dossier n'est pas un dépôt git.
- Références visuelles (privées, à ne pas publier) : **`docs/reference/bureau-reference.png`** (bureau réel de l'utilisateur = cible de design) et `docs/reference/etat-avant-refonte.png`.

## Ports et processus

| Port | Quoi | Qui |
|---|---|---|
| **5173** | **Ancien PORTFOLIO-V2 de l'utilisateur — NE PAS TOUCHER, ne jamais tuer** | utilisateur |
| **5180** | Vite du client : `npm run dev -w client -- --port 5180` depuis la racine (vite 8.3.5 désormais unique, à la racine ; `client/node_modules/.bin/vite` n'existe plus) — proxy `/api`, `/uploads` → 3001 | team-lead |
| **3001** | API : `npx tsx server/src/index.ts` — **pas de `.env` à la racine**, variables lues depuis `.env.dev` à la racine (données dans `server/data`, `server/uploads`) | team-lead |
| 3101 / 5181 | API + Vite **e2e isolés** (base + uploads temporaires), gérés par Playwright | qa |

`client/vite.config.ts` déclare `port: 5173, strictPort: true` → en local, toujours passer `--port 5180`.

## Décisions utilisateur (validées)

- Bureau macOS (menu bar, Dock, fenêtres, fond animé), mobile style iOS. **Design hautement fidèle à macOS Sonoma/Sequoia** (PLAN §1 ter) **sans logo, police ni fond d'écran officiels Apple** (monogramme « R » à la place de la pomme, pile de polices système uniquement).
- React 19 + Vite 8 + TypeScript strict + Tailwind v4 ; Express 5 TS ESM ; SQLite.
- async/await (aucun `.then(`), import/export, middlewares séparés, `apiFetch` + `useFetch`, env validé par zod.
- Admin (après login) : Projets, Blog, Prospection, Messages, **Apparence** (v1.3), **Chat** et **Compte** (v1.4).
- **(v1.4) Chat direct, SANS bot** (décision utilisateur : ni FAQ ni « Parler à Ressane ») : conversation créée au 1er message, discussion par polling (pas d'IA, pas de WebSocket) ; widget photo flottant + app « Messages » façon iMessage ; Admin > Chat pour répondre.
- **(v1.5) Tout le bureau est modulable depuis Admin > Apparence** : plusieurs fonds animés au choix, widget photo (gauche, photo seule), texte d'accueil centré en haut (sans panneau), widgets activables (calendrier).
- **(v1.4) Compte admin en base** : changement de mot de passe (≥ 12) / e-mail depuis Admin > Compte ; `ADMIN_*` = amorçage + `npm run reset-admin` (récupération).
- Animations : l'utilisateur choisira → presets dans `client/src/animations/` (valeurs non figées, bornes testées — PLAN §7.4).
- **(v1.6, 2026-10-27)** : **vrai CV** (« Développeur Web Junior », CONTENT §4, PDF `CV-MESSIOUGHI-RESSANE.pdf` remplaçable via `cvUrl`) ; **fond vidéo MP4/WebM** ; **Terminal** à commandes déclaratives créées dans l'admin (aucune exécution serveur) ; **GitHub / LinkedIn = vrais sites dans un nouvel onglet** (v1.6) → **v1.7 : Safari interne rétabli** (GitHub via API, LinkedIn depuis le CV) ; **texte d'accueil avec fond `glass`** (revient sur « sans panneau »).

## Consignes utilisateur en attente (frontend sauf mention)

- [x] Widget photo **sans légende** (photo seule) — couvert par `appearance.spec`.
- [x] ~~Texte d'accueil sans panneau~~ → **remplacé en v1.6** (livré) : `headline.backdrop` `glass` par défaut / `none` (F30).
- [x] **Dock plus fluide** — mesuré à 16,8 ms par image, 0 mutation.
- [x] **Accessibilité clavier complète, WCAG 2.2 AA** (focus visible, ordre, Échap, pièges de focus dans fenêtres/menus/Spotlight, contrastes) — vérifiée par la QA avec axe.
- [x] **Fonds animés multiples** — 7 scènes, couvert par `appearance.spec`.
- [ ] **Apparence v1.5 entièrement configurable** (scène, widget photo, texte d'accueil, widgets).
- [ ] **Messages = chat direct** (sans bot, API §6 ter).
- [x] **Admin > Chat** et **Admin > Compte** (livrés, fin v1.6).
- [x] **Bug : action perdue juste après un changement de section admin** — non reproduit ; `toPass` retirés, suite verte.
- [x] **Mode clair** (livré ; reste quelques fonds codés en dur dans des apps secondaires).

## État par agent

### Architecte (`docs/`, racine) — à jour
- [x] **v1.6 (2026-10-27)** : API.md v1.6 (§3 bis vidéo/PDF/`Range`/CSP, §6 bis `video`/`cvUrl`/`backdrop`, §6 quater Terminal, code `409 COMMAND_TAKEN`) ; PLAN §1 quinquies + B17, B18, F24–F27, F30, Q13, Q14, Q16, env §5 ; CONTENT §1/§2/§3.3–3.4/§4 (CV exact)/§7 (PDF)/§9 (seed Terminal) ; `.env.example` (`UPLOAD_VIDEO_MAX_MB`). Révision le jour même (décision utilisateur) : Safari, §6 quinquies GitHub, `GITHUB_*`, `502 UPSTREAM_UNAVAILABLE`, `open-url.inSafari`, B19/F28/F29/Q15 **retirés**. **GitHub = `ressane-messioughi` avec tiret** (vérifié : `ressanemessioughi` → 404).
- [x] PLAN.md (§1 bis Apparence, §1 ter design macOS, §1 quater chat/compte, tâches B13–B16, F18–F23, Q8–Q12).
- [x] API.md **v1.5.2** : 2026-10-27, convention commune des PATCH écrite au §0 (corps vide → `message` « Données invalides. », détail `path: ""` « Au moins un champ à modifier est requis. »). Confirme la v1.5.1 : « Aucune modification. » n'existe pas dans l'API.
- [x] `package.json` racine : `"@axe-core/playwright": "4.14.0"` (dernière stable, 2026-10-15) ajouté aux devDependencies pour la suite d'accessibilité QA → **`npm install` à faire par le team-lead**.
- [x] `.env.example` + PLAN §5 : `BCRYPT_COST` (facultatif, commenté).
- [x] Avant : `vite ^8.3.5` en devDependency racine ; `.env.example` complet ; script `reset-admin`.

### Backend (`server/`) — v1.5 livrée, un écart au contrat
- [x] **B14 Chat** (§6 ter), **B15 Compte admin** (§2), **B16 bureau configurable** (§6 bis v1.5). Migrations `001`–`005` présentes et appliquées sur la base dev (`003_admin_account`, `004_chat`, `005_desktop_settings`).
- [x] B1–B13, uploads (octets magiques, 415, `Cache-Control` immutable), plus aucun `.then(` dans `server/src`.
- [x] **bcrypt configurable** : `BCRYPT_COST` (défaut 12, 10–15, 4–9 seulement si `NODE_ENV=test`) → test `account` lent résolu ; **`tests/api` 283/283 en 4,2 s** (dont `settings.test.ts:140` aligné sur v1.5.2). Documenté dans `.env.example` et PLAN §5.
- [x] **v1.5.2 appliquée** (2026-10-27) : `PATCH /api/settings` `{}` → « Données invalides. » + détail `path: ""` ; `NO_CHANGE_MESSAGE` et `validateSettingsPatch` retirés (middleware `validate` standard). `tests/api` désormais 283/283.

### Backend — v1.6
- [x] **v1.6 implémentée** (2026-10-27) : B17 (uploads vidéo/PDF, `Range`, settings vidéo/poster/`cvUrl`/`backdrop`, migration `007_settings_v16.sql`) + B18 (Terminal, migration `006_terminal_commands.sql`, `print.lines` sans trim = API v1.6.1) ; **tests/api 391/391**. (B19 GitHub annulé.)

### Frontend (`client/`) — refonte macOS largement faite, travaux interrompus
- [x] F1–F18 ; plus aucun `.then(` dans `client/src` (CvApp corrigé) ; Admin > Apparence (`apps/admin/appearance/AppearanceAdmin.tsx`, v1.3).
- [x] **F19 refonte macOS** largement faite : barre de menus, Spotlight, Centre de contrôle, Dock, fenêtres, apps façon Finder / Aperçu / Mail / Notes / Réglages, icônes du bureau (`os/desktop/`), widget photo + calendrier (`os/DesktopWidgets.tsx`), texte d'accueil.
- [~] **En cours à l'arrêt** (à vérifier par typecheck avant de reprendre) : store chat (`store/chat.ts`, `store/adminChat.ts`), app Messages (`apps/messages/MessagesApp.tsx`, `ChatView.tsx`), widget chat (`os/chat/ChatWidget.tsx`), badges du Dock (`os/Dock/`), onglet `admin-account`.
- [x] **v1.6** : F24 fond vidéo, F25 CV réel (copier le PDF), F26 Terminal, F27 Admin > Terminal, F30 liens GitHub/LinkedIn en nouvel onglet + `headline.backdrop`. (F28/F29 Safari annulés.)
- [x] Admin > Chat, Compte, Terminal livrés.
- [ ] À re-vérifier : F23 (scènes multiples + Apparence v1.5 complète, `wallpaperMode` jamais `"three"`), toutes les consignes en attente ci-dessus, bugs fiche prospect + toasts, `data-testid` à transmettre à qa.

### QA (`tests/`)
- [x] `tests/api` **283/283 en 4,2 s** (bcrypt configurable, `settings.test.ts:140` aligné). Dernier vitest complet connu : 331/332 avant ces corrections — à relancer. Playwright **13/13** au dernier run (desktop, mobile Pixel 7, admin) sur la stack isolée 3101/5181.
- [x] `tests/api/chat.test.ts`, `account.test.ts`, `settings.test.ts` (v1.5).
- [ ] E2E : Apparence v1.5, **chat en 2 contextes** (visiteur + admin), compte admin, **accessibilité axe** (`@axe-core/playwright` 4.14.0, après install du team-lead).
- [x] **v1.6** : Q13 uploads vidéo/PDF/Range + settings, Q14 Terminal API, Q16 e2e Terminal/vidéo/CV (liens externes : `external-links.spec.ts`, 13/13). (Q15 annulé.)
- [ ] Q7 revue sécurité ; relance complète vitest + Playwright après les livraisons frontend.

## Déploiement Docker (production) — préparé et validé par le team-lead le 2026-10-29

Fichiers (architecte) : `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `docs/deploy/nginx.conf`. Conformes à `docs/SECURITY-AUDIT.md` §4.

- **Image** (`Dockerfile`, 3 étapes, `node:22-bookworm-slim`) : `build` (`npm ci` + `npm run build -w client` puis `-w server`) → `prod-deps` (`npm ci --omit=dev -w server` + `npm audit --omit=dev --audit-level=high`, bloquant) → `runtime` : `USER node`, uniquement `server/dist` (migrations copiées par le build), `client/dist`, `server/assets` (logo des e-mails), `node_modules` de prod ; ni `tsx`, ni sources, ni tests ; `CMD node server/dist/index.js`. `HEALTHCHECK` via `fetch` sur `/api/health` (pas de curl). Notices **LGPL de libvips** : intactes dans `node_modules/@img/sharp-libvips-*` **et** copiées dans `/usr/share/doc/third-party/`.
- **Env figé dans l'image** : `NODE_ENV=production`, `SERVE_CLIENT=true` (Express sert `client/dist` + fallback SPA, `server/src/app.ts`), `PORT=3001`, `DATABASE_PATH=/data/portfolio.db`, `UPLOAD_DIR=/uploads` (chemins absolus acceptés par `resolveFromServer`).
- **Compose** : `env_file: .env.production` (secrets hors image, couvert par `.gitignore`/`.dockerignore` `.env.*`) ; volumes nommés `portfolio-data:/data` (SQLite + `-wal`/`-shm`) et `portfolio-uploads:/uploads` ; port publié **`127.0.0.1:3001`** seulement ; réseau fixe `172.30.0.0/24` et **`TRUST_PROXY=loopback,172.30.0.0/24`** (Nginx de l'hôte arrive par la passerelle 172.30.0.1 — S-08) ; `read_only` + `tmpfs /tmp` ; `cap_drop: [ALL]`, `no-new-privileges`, `init: true`, `mem_limit 768m`, `cpus 1.5` ; logs `json-file` 10m × 5.
- **Nginx** (`docs/deploy/nginx.conf`, sur l'hôte) : **(v1.10, R-03)** `log_format portfolio_minimal` (IP tronquée /24 ou /48, sans UA ni query) et `access_log off` sur `/api/visits` et `/api/replays/` ; vérifier aussi que l'`error_log` global reste au niveau `error` ou plus, car il contient l'IP complète ; HTTP→HTTPS, www→apex, **HSTS** 1 an (`includeSubDomains`, sans `preload`) ; `X-Forwarded-For`, `Range`, `If-Range` déclarés **au niveau `server`** (un `proxy_set_header` dans un `location` annulerait les autres) ; `/api/uploads` : `client_max_body_size 55m` (≥ `UPLOAD_VIDEO_MAX_MB`=50 + marge multipart, **à relever si la variable augmente**), `proxy_request_buffering off`, délais 300 s ; ailleurs 1 Mo. CSP et autres en-têtes : Express (helmet), non dupliqués.
- **Mise en ligne** :
  ```bash
  cp .env.example .env.production   # JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD_HASH, CORS_ORIGIN=https://ressane.fr,https://www.ressane.fr, SMTP…, JWT_EXPIRES_IN=2h
  docker compose build && docker compose up -d && docker compose ps   # « healthy » attendu
  sudo cp docs/deploy/nginx.conf /etc/nginx/sites-available/ressane.fr && sudo nginx -t && sudo systemctl reload nginx
  ```
  `ADMIN_PASSWORD` (clair) est refusé en production : générer le hash en local (`npm run -s hash-password -w server`). **Piège vérifié** : Compose interpole les `$` de `.env.production` et corrompt le hash bcrypt → écrire **`ADMIN_PASSWORD_HASH='$2b$12$...'`** (apostrophes simples, testé).
- **Exploitation** : récupération admin `docker compose exec app node server/dist/scripts/resetAdmin.js` ; sauvegarde `docker compose exec app node -e "new (require('better-sqlite3'))('/data/portfolio.db').backup('/data/backup.db')"` puis copie du volume (pas de `sqlite3` dans l'image).
- **Build validé (2026-10-29, team-lead)** : image **472 Mo**, utilisateur `node` (uid 1000), `read_only`, `cap_drop ALL`.
  - [x] `healthy` ; `/api/health`, SPA et login → 200
  - [x] binaire précompilé de better-sqlite3 installé
  - [x] upload d'image : sharp + variantes WebP
  - [x] `Range` → 206 ; HSTS et `X-Frame-Options: DENY` présents ; uploads persistants après redémarrage
  - [ ] envoi vidéo de 50 Mo derrière Nginx (non vérifié)
  - [ ] IP réelle dans le limiteur via Nginx (6ᵉ login raté → 429 pour une seule IP) (non vérifié)
- `npm audit` : **0 vulnérabilité** (2026-10-28). Journaux : purge à 30 jours au plus (page Confidentialité).

## Prochaines étapes (ordre)

0. **Après v1.9.1** : déploiement sur le VPS par l'utilisateur (`.env.production` avec le hash entre apostrophes, domaine, certificat) → vidéo de 50 Mo et IP réelle derrière Nginx → réimport des contenus dans l'Admin (base de dev perdue le 29/10) ; S-10 (Info) à suivre.
0 bis. **Après v1.6** (historique) : corriger les fonds en dur du mode clair ; changer le sous-titre dans Admin > Apparence (base de dev) ; revue de sécurité Q7 ; mise en ligne (section « Déploiement »). Les étapes 1–5 ci-dessous sont historiques.

1. Team-lead : `npm install` (axe) ; relancer 3001 / 5180 si besoin (jamais 5173).
2. QA : relance vitest complète (tests/api déjà 283/283).
3. Frontend : terminer chat (store, Messages, widget, badges), Admin > Chat / Compte, puis consignes en attente (bug section admin, a11y, Dock, widget/texte, scènes, Apparence v1.5, mode clair).
3 bis. **v1.6** (priorité utilisateur) : backend B17/B18 en parallèle ; frontend F25 tout de suite, puis F24, F26→F27, F30 ; QA Q13–Q14 dès maintenant (contrat), Q16 ensuite.
4. QA : e2e Apparence v1.5, chat 2 contextes, compte, axe ; relance complète.
5. Team-lead : contrôle navigateur 5180 (desktop + mobile, clair/sombre) vs `docs/reference/bureau-reference.png`, bilan utilisateur.

## À fournir par l'utilisateur

- ~~Expériences, formation, CV PDF~~ → **fourni** (v1.6). Restent : dates des formations, niveaux de langue, points clés / liens / captures de Devproject et ATSme, sous-titre d'accueil à aligner sur le CV ?, garder le téléphone dans le PDF public ?
- Vrais projets (via l'Admin) ; image de fond et photo de profil éventuelles (Admin > Apparence).
- Lien Discord `https://discord.gg/945MSs9n8a` toujours valide ? Liens démo/repo de Portfolio V2.
- Choix des animations.
- `.env` réel à la racine (copier `.env.example` : SMTP, `ADMIN_EMAIL`, hash via `npm run hash-password`, `JWT_SECRET`, `CORS_ORIGIN`).
