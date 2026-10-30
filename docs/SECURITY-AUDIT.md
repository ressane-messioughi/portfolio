# Audit de sécurité — portfolio « bureau macOS »

- **Date** : 2026-10-28 (audit initial, API v1.8.1) — **mise à jour 2026-10-29 (audit S1, API v1.9 ; contre-vérification finale v1.9.1 : S-12 à S-17 corrigés)** — **Auteur** : agent sécurité
- **Référentiel** : OWASP ASVS 4.0.3 niveau 2, OWASP Top 10 (2021)
- **Méthode** :
  - revue de code complète de `server/src` et des points sensibles de `client/src` ;
  - tests actifs sur une **instance isolée** : API sur le port 3201, `NODE_ENV=production`, `SERVE_CLIENT=true`, base SQLite et uploads temporaires dans le scratchpad, secrets de test propres à l'audit ;
  - v1.9 : banc anti-SSRF qui exécute le **vrai** `realBrowserNet.request` contre un **serveur TLS de redirection local sur le port 3202** (certificat auto-signé, `NODE_EXTRA_CA_CERTS`). `https.request` est redirigé vers 127.0.0.1:3202 et la résolution DNS est simulée.
- **Limites** : aucun test vers Internet ni vers un tiers. Le badge LinkedIn et Bing n'ont donc pas été chargés. Aucun port de l'équipe n'a été touché, et les instances 3201 et 3202 ont été arrêtées en fin d'audit.

## 1. Résumé exécutif

**Verdict : prêt pour la dockerisation, oui.** Contre-vérification finale (v1.9.1, 2026-10-29) : **S-12 à S-17 sont corrigés**. Seul **S-10** (Info, suivi des dépendances) reste ouvert.

- **Correctifs v1.9** : les 11 constats de l'audit initial sont corrigés, sauf S-10 (suivi des dépendances, Info). Je les ai tous revérifiés sur l'instance 3201 ou dans le code.
- **Anti-SSRF de `/api/browser/check`** : il est solide. Ont été refusés :
  - les notations IPv4 ambiguës, les identifiants dans l'URL, les ports autres que 443, `http:` et les zones IPv6 ;
  - les IPv4 embarquées (mappées, compatibles, NAT64, 6to4) ;
  - les redirections vers une adresse privée, une IP décimale, `http:`, un autre port ou des identifiants.
  
  Le DNS rebinding est neutralisé : une seule résolution par vérification, et la connexion est épinglée sur l'IP validée, avec SNI et vérification du certificat sur le nom d'hôte.
- **CSP du badge** : chemin exact, sans `unsafe-inline` ni `unsafe-eval`. L'anti-cadrage est conforme partout depuis la correction de S-13.

| Gravité | Ouverts | Corrigés |
|---|---|---|
| Critique | 0 | 0 |
| Élevée | 0 | 0 |
| Moyenne | 0 | 3 (S-01, S-08, S-12) |
| Faible | 0 | 7 (S-02 à S-06, S-13, S-15) |
| Info | **1** (S-10) | 6 (S-07, S-09, S-11, S-14, S-16, S-17) |

**Constats ouverts par l'audit S1 v1.9, tous corrigés depuis** (détail au §2) :

| ID | Gravité | En bref |
|---|---|---|
| **S-12** | Moyenne | Après le délai de 5 s, la socket de `browser/check` n'est pas fermée. Un site qui « goutte » maintient les connexions indéfiniment (10 sur 10 encore ouvertes à 55 s), d'où un déni de service par épuisement des descripteurs. |
| **S-13** | Faible | `/assets/<inexistant>` renvoie la SPA avec `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN`. Le portfolio peut donc être cadré par lui-même, contrairement au contrat. |
| **S-15** | Faible | Le script du badge LinkedIn s'exécute dans l'origine du portfolio et peut lire le JWT admin du `localStorage`. C’est un risque tiers (**hypothèse**, non testé hors ligne). **Atténué** : le badge n’est jamais chargé pendant une session admin. |
| S-14 | Info | Plages IPv6 spéciales non bloquées. Le code est conforme au contrat. |
| S-16 | Info | Point final (`ressane.fr.`) non reconnu comme `self`. Compensé par `X-Frame-Options: DENY`. |
| S-17 | Info | `TRUST_PROXY=0.0.0.0/0` est accepté (confiance totale). |

### Reproduire l'instance de test

```bash
# Depuis la racine du projet. Valeurs de TEST uniquement ; $SCRATCH = dossier temporaire.
env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production PORT=3201 CORS_ORIGIN=https://audit.example \
  DATABASE_PATH=$SCRATCH/data/audit.db UPLOAD_DIR=$SCRATCH/uploads SERVE_CLIENT=true \
  JWT_SECRET=<48 caractères aléatoires de test> ADMIN_EMAIL=admin@audit.test \
  ADMIN_PASSWORD_HASH='<hash bcrypt d’un mot de passe de test>' MAIL_ENABLED=false \
  node_modules/.bin/tsx server/src/index.ts > $SCRATCH/server.log 2>&1
TOKEN=$(curl -s -XPOST localhost:3201/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@audit.test","password":"<mot de passe de test>"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
```

**Banc SSRF (v1.9)**

- `redir-server.mjs` : serveur HTTPS sur 127.0.0.1:3202, avec les routes `/r/private`, `/r/meta`, `/r/mapped`, `/r/http`, `/r/port`, `/r/creds`, `/r/rel`, `/r/decimal`, `/r/self`, `/r/loop/N`, `/r/rebind`, `/xfo`, `/fa`, `/fa2`, `/big` (10 Mo) et `/slow` (1 octet toutes les 2 s) ;
- `ssrf-harness.mts` : importe `createBrowserCheckService` et `realBrowserNet`, remplace `https.request` pour viser 3202, et simule `lookup`.

## 2. Constats

| ID | Gravité | CWE | Fichier:ligne | Constat | Statut | Propriétaire |
|---|---|---|---|---|---|---|
| **S-12** | **Moyenne** | CWE-400 / CWE-772 | `server/src/services/browserCheck.service.ts:61-104`, `:241-252` | Socket sortante non détruite après le délai global de 5 s | **Corrigé**, contre-vérifié (10 sockets lentes → 0 ouverte dès 5 s) | — |
| **S-13** | Faible | CWE-1021 | `server/src/app.ts:207`, `:228-238` | Fallback SPA sous `/assets/*` cadrable en `'self'` | **Corrigé**, contre-vérifié (`/assets/<absent>` → 404, DENY) | — |
| **S-15** | Faible | CWE-829 | `client/src/apps/safari/pages/linkedin/LinkedinBadge.tsx:12-23` | Script tiers exécuté dans l'origine qui détient le JWT | **Corrigé** (iframe `srcdoc` sandbox sans `allow-same-origin`, absent en session admin) | — |
| S-14 | Info | CWE-918 | `server/src/utils/ipRanges.ts:60-98` | `::ffff:0:0:0/96`, `64:ff9b:1::/48`, Teredo `2001::/32`, `100::/64` et `192.88.99/24` sont jugés publics | **Corrigé**, contre-vérifié (liste blanche `2000::/3`) | — |
| S-16 | Info | CWE-178 | `server/src/services/browserCheck.service.ts:194-202`, `:258` | `self` contourné par un point final (`audit.example.`) | **Corrigé**, contre-vérifié (serveur et client) | — |
| S-17 | Info | CWE-348 | `server/src/config/env.ts:123-143` | `TRUST_PROXY` accepte `0.0.0.0/0` et `::/0` | **Corrigé**, contre-vérifié (`/0`–`/7` v4 et `/0`–`/15` v6 refusés) | — |
| S-10 | Info | CWE-1104 | `package.json` (×3) | Plages `^`, lockfile v3, `npm audit` : 0 | Ouvert (suivi) | team-lead, architecte |
| S-01 | Moyenne | CWE-532 | `server/src/app.ts:173-192` | JWT et `X-Chat-Token` dans les logs | **Corrigé**, revérifié | — |
| S-08 | Moyenne | CWE-348 | `server/src/app.ts:138`, `config/env.ts:135` | `trust proxy` figé | **Corrigé**, revérifié | — |
| S-02 | Faible | CWE-359 | `server/src/app.ts:178-185` | IP et user-agent dans les logs | **Corrigé**, revérifié | — |
| S-03 | Faible | CWE-613 | `server/src/routes/auth.ts:30-33`, `client/src/api/auth.ts:29-47` | Déconnexion locale seulement | **Corrigé**, revérifié | — |
| S-04 | Faible | CWE-1021 | `client/src/apps/safari/pages/YoutubePage.tsx:24-30` | iframe YouTube sans sandbox | **Corrigé**, revérifié (code) | — |
| S-05 | Faible | CWE-434 | `server/src/app.ts:58`, `:216-223` | Fichiers non images servis sans CSP | **Corrigé** (team-lead) | — |
| S-06 | Faible | CWE-177 | `server/src/schemas/settings.ts` | `%2e%2e` dans les URL des réglages | **Corrigé** (team-lead) | — |
| S-07 | Info | CWE-214 | `server/src/scripts/hashPassword.ts:8-14` | Mot de passe en argument | **Corrigé**, revérifié | — |
| S-09 | Info | CWE-693 | `server/src/app.ts:57`, `:166-169` | `Permissions-Policy` absent | **Corrigé**, revérifié | — |
| S-11 | Info | CWE-521 | `server/src/config/env.ts:182-191`, `:244-247` | 72 octets, entropie, durée JWT | **Corrigé**, revérifié | — |

### S-12 — Sockets de `/api/browser/check` jamais fermées après le délai (Moyenne, CWE-400 / CWE-772)

**Constat**

Le délai total de 5 s est appliqué par `Promise.race([net.request(…), deadline])`. Quand `deadline` gagne, la requête HTTPS sous-jacente n'est **ni abandonnée ni détruite**. L'option `timeout` de `https.request` n'est qu'un délai d'**inactivité** de la socket : un serveur qui envoie un octet toutes les 2 s ne le déclenche jamais.

Le flux lent n'est pas non plus coupé par la borne de 64 Ko, puisqu'il n'atteint jamais 64 Ko.

**Preuve** (banc 3202, `slow.mts`)

Dix vérifications de `https://slow.test/slow?i=N`, où le serveur répond `405` à HEAD, puis 200 au GET avec 1 octet toutes les 2 s :

```
avant          open=0
→ timeout ×10, après 5 s :  open=10
après 25 s :                open=10
après 55 s :                open=10   (le serveur voit toujours 10 sockets ouvertes)
```

**Impact**

Il suffit d'un serveur HTTPS public intégrable contrôlé par l'attaquant. Chaque requête, avec une URL différente pour contourner le cache, laisse une socket et un tampon ouverts jusqu'à ce que le serveur distant ferme.

- Limiteur dédié de 30 par minute et global de 300 par 15 min, soit environ 28 800 sockets par jour et par IP ; davantage avec plusieurs IP.
- Conséquence : épuisement des descripteurs de fichiers et de la mémoire du conteneur, puis déni de service de toute l'API (SQLite et uploads compris).
- Fait aggravant : aucun cumul n'est visible dans les logs.

**Correctif**

- Dans `realBrowserNet.request`, accepter un `AbortSignal` et le passer à `https.request({ …, signal })`. Ajouter aussi un minuteur **absolu** qui appelle `req.destroy()` à `timeoutMs`, et pas seulement l'option `timeout` d'inactivité.
- Dans `run()`, créer un `AbortController` par vérification, et appeler `abort()` dans le `finally` et à l'expiration de `deadline`.
- Test conseillé : avec `BrowserNet` injecté et un faux serveur qui goutte, vérifier qu'aucune socket ne reste ouverte 6 s après la réponse `timeout`.

### S-13 — La SPA est cadrable par elle-même sous `/assets/*` (Faible, CWE-1021)

**Constat**

`allowSameOriginFraming` est monté sur `["/uploads", "/assets"]` **avant** le `express.static` du client et le fallback SPA. Toute URL `/assets/<inexistant>` reçoit donc `index.html` avec `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN`.

Le contrat (§3 bis v1.9) exige au contraire que « l'iframe `allow-same-origin` de Safari ne [puisse] jamais afficher le portfolio lui-même ».

**Preuve**

```bash
curl -sD- -o- localhost:3201/assets/inexistant | grep -iE 'x-frame|frame-ancestors|<!doctype'
# X-Frame-Options: SAMEORIGIN ; frame-ancestors 'self' ; <!doctype html> (SPA complète)
curl -sD- -o/dev/null localhost:3201/ | grep -i x-frame      # → DENY (conforme)
```

**Impact** (scénario déduit du code, **non joué dans un navigateur**)

1. Un site tiers intégrable, affiché dans Safari, navigue son propre cadre vers `https://<portfolio>/assets/x#<deep-link>`.
2. La barre d'adresse ne suit pas les navigations internes au cadre, et `X-Frame-Options` ne bloque plus cette page.
3. Le seul ancêtre étant le portfolio, `frame-ancestors 'self'` laisse charger la SPA dans l'iframe `allow-scripts allow-same-origin`. Elle est alors de même origine que la fenêtre parente : la sandbox est neutralisée, et le `localStorage` (JWT admin) est partagé.
4. Le code exécuté reste celui du portfolio, ce qui explique la gravité faible : imbrication, confusion d'interface, ouverture d'apps par `#hash`.

**Correctif**

- Exclure `/assets` du fallback SPA : un fichier absent doit renvoyer 404, comme `/uploads`.
- N'appliquer `frame-ancestors 'self'` et `SAMEORIGIN` que dans `setHeaders` des fichiers réellement servis (PDF, images de `/uploads` et `/assets`).
- Test conseillé : `GET /assets/inexistant` doit répondre 404, ou au minimum avec `X-Frame-Options: DENY`.

### S-15 — Le badge LinkedIn s'exécute dans l'origine qui détient le JWT admin (Faible, CWE-829)

**Constat**

`profile.js` est injecté dans le document principal. La CSP au chemin exact limite **quel** fichier est chargé, mais pas ce qu'il fait. Une fois exécuté, il a accès au `localStorage`, où se trouve le jeton admin (`ressane-portfolio-auth`), ainsi qu'au DOM de l'admin s'il est ouvert.

Le chargement n'a lieu qu'après consentement ou clic, ce qui est conforme.

**Preuve**

- Revue de code : `LinkedinBadge.tsx:18-22` (`document.body.appendChild(script)`) ;
- CSP mesurée : `script-src 'self' https://platform.linkedin.com/badges/js/profile.js`.

L'exploitation suppose une compromission ou un comportement indésirable du script tiers : c'est une **hypothèse**. Je n'ai pas non plus vérifié hors ligne si le badge injecte d'autres scripts, ce qui le casserait sous la CSP.

**Correctif**

1. Ne pas charger le badge quand une session admin est active, ou bien vider ou recharger la page avant ;
2. mieux : héberger le badge sur une **origine distincte** (sous-domaine statique) dans une iframe `sandbox="allow-scripts allow-popups"` ;
3. à terme, jeton admin hors de portée du JavaScript (cookie `HttpOnly; Secure; SameSite=Strict`), ce qui demande une évolution du contrat.

### S-14 — Plages IPv6 spéciales jugées publiques (Info, CWE-918)

**Constat** : `isPublicIp` renvoie `true` pour les adresses suivantes (banc, sans connexion) :
- `::ffff:0:a9fe:a9fe` (IPv4 traduite, RFC 2765) ;
- `64:ff9b:1::a9fe:a9fe` (NAT64 local, RFC 8215) ;
- `2001:0:4136:e378:8000:63bf:3fff:fdd2` (Teredo, IPv4 obfusquée) ;
- `100::1` (discard) ;
- `192.88.99.1` (relais 6to4).

La liste du contrat est respectée.

**Impact** : **hypothèse**, aucune route NAT64 locale ni Teredo n'existe sur un VPS classique. Le risque n'apparaît que si l'hébergeur fournit un NAT64 local.

**Correctif** :
- architecte : passer à une liste blanche IPv6 `2000::/3` (unicast global), en retirant `2001::/23` (dont Teredo), `2001:db8::/32` et `2002::/16` (6to4, déjà traité en IPv4) ;
- ajouter `64:ff9b:1::/48`, `::ffff:0:0:0/96` et `192.88.99.0/24`.

### S-16 — Origine du portfolio écrite avec un point final (Info, CWE-178)

**Constat**

`https://audit.example./` (et sa redirection depuis un site tiers, `/r/self`) n'est pas reconnu comme `self`. La vérification est alors effectuée (banc : `http-error 404` au lieu de `self`). Côté client, `isOwnOrigin` ne retire pas non plus le point final.

**Impact** : nul aujourd'hui, car l'application répond `X-Frame-Options: DENY` et la raison devient `x-frame-options`. Cette défense ne tient qu'à une seule couche.

**Correctif** : normaliser l'hôte avec `host.replace(/\.$/, "")` avant la comparaison, côté serveur (`portfolioHosts`) et côté client (`isOwnOrigin`) ; comparer aussi `www.` et l'apex côté serveur.

### S-17 — `TRUST_PROXY` accepte une confiance totale (Info, CWE-348)

**Constat** : `TRUST_PROXY=0.0.0.0/0` est accepté (banc `cfg.ts`), de même que `::/0`. Les valeurs `6` et `true` sont bien refusées. Avec une confiance totale, n'importe quel client fixe son IP par `X-Forwarded-For`, ce qui contourne toutes les limites de débit.

**Correctif** : refuser les masques `/0` à `/7` en IPv4 et `/0` à `/15` en IPv6, et le documenter dans `.env.example`.

### Contre-vérification finale v1.9.1 (2026-10-29, instances 3201 et 3202, puis arrêtées)

- **S-12** : `AbortController` par vérification, `signal` transmis à `https.request`, minuteur absolu `req.destroy()` (`browserCheck.service.ts:74-141`, `:270-365`). Banc `slow.mts` : 10 vérifications `timeout` donnent **0 socket ouverte** à 5 s, 6,5 s et 21 s (contre 10 sur 10 à 55 s avant). `/big` est toujours coupé à 64 Ko.
- **S-13** : `/assets/inexistant`, `/assets/x/y.html` et `/uploads/none.png` → **404 JSON**, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, sans SPA. Un fichier `/assets/*.js` existant → 200 avec SAMEORIGIN et `'self'`. `/` → DENY.
- **S-14** : `isPublicIp` renvoie `false` pour `::ffff:0:a9fe:a9fe`, `64:ff9b:1::a9fe:a9fe`, Teredo `2001:0:4136:…`, `100::1` et `192.88.99.1`. Les adresses publiques `::ffff:8.8.8.8`, `2606:4700::1111` et `1.1.1.1` restent `true` (évaluées hors ligne).
- **S-15** (revue de code et CSP mesurée) :
  - le badge est rendu dans une iframe `srcDoc`, `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`, sans `allow-same-origin`, donc avec une origine opaque ;
  - l'iframe est en `referrerPolicy="no-referrer"`, et `vanity` est échappé (et validé côté serveur `^[a-z0-9-]{3,100}$`) ;
  - le badge est absent en session admin (`linkedin-badge-admin`) ;
  - CSP mesurée : `script-src` limité à `'self'`, `platform.linkedin.com/badges/js/profile.js` et `https://badges.linkedin.com/profile` (chemins exacts), `style-src` avec `+ https://static.licdn.com`. Le badge lui-même n'a pas été chargé (pas d'Internet).
- **S-16** : `https://audit.example./` et `https://www.audit.example/` → `self` sans requête. Les redirections tierces vers ces hôtes → `self`. Le client retire aussi le point final et `www.`.
- **S-17** : `0.0.0.0/0`, `10.0.0.0/7`, `::/0` et `fc00::/15` → refusés au démarrage ; `10.0.0.0/8`, `172.18.0.0/16`, `fc00::/16`, `1` et `loopback` → acceptés.
- **Non-régression SSRF** (banc complet) : identique à l'audit S1 (privé, métadonnées, mappée, décimale → `blocked-address` ; http, port, identifiants → `not-https` ; boucle → `too-many-redirects` ; rebinding : 1 seule résolution).

### Constats de l'audit initial — revérification v1.9

- **S-01 et S-02 — Journaux**
  - après connexion, `/me` et logout, `grep -c "<jeton>" server.log` renvoie **0** ;
  - une ligne de log type : `{"req":{"id":11,"method":"POST","path":"/api/auth/login","ip":"198.51.100.0/24"},"res":{"statusCode":200}}`, sans en-têtes, user-agent, port ni requête ;
  - IP tronquée en /24 (IPv4) ou /48 (IPv6).
- **S-03 — Déconnexion**
  - `POST /api/auth/logout` sans jeton → 401 ; avec jeton → **204** et corps vide ;
  - ensuite, l'ancien jeton **et un second jeton émis avant** → 401 (`tv` incrémenté), et un logout rejoué → 401 ;
  - une nouvelle connexion → 200 ;
  - client : `logout()` efface la session locale puis appelle `POST /api/auth/logout` (`keepalive`, échec ignoré) depuis Admin (`AdminApp.tsx:235`), la barre de menus (`useMenus.tsx`) et l'action Terminal `system logout` (`systemActions.ts:17`).
- **S-04 — YouTube** :
  - `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"` ;
  - `allow="autoplay; encrypted-media; picture-in-picture; fullscreen"`, ni accéléromètre ni presse-papiers ;
  - `referrerPolicy="strict-origin-when-cross-origin"`, requis par le lecteur ;
  - chargement seulement après consentement ou clic.
- **S-07 — `hash-password`**
  - un argument est refusé (code de sortie 1, message explicite) ;
  - la lecture se fait sur stdin ou par saisie masquée ;
  - au-delà de 72 octets → refus.
- **S-08 — `TRUST_PROXY`**
  - par défaut (`loopback`) : `X-Forwarded-For` est pris en compte depuis le bouclage (IP journalisée `198.51.100.0/24`) ;
  - avec `TRUST_PROXY=172.18.0.0/16` et une source `::1` non fiable : 6 tentatives avec 6 `X-Forwarded-For` différents donnent `400 ×5`, puis **429**, avec une seule IP journalisée. L'en-tête est bien ignoré ;
  - `6` et `true` sont refusés au démarrage (voir S-17 pour `/0`).
- **S-09 — En-têtes** : `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` est présent. `img-src` et `media-src https:` restent larges, ce qui est accepté par le contrat (fonds vidéo https).
- **S-11 — Configuration**
  - en production, un `JWT_SECRET` peu varié est refusé ;
  - `JWT_EXPIRES_IN=31d` est refusé (30 jours maximum, `30d` accepté) ;
  - `ADMIN_PASSWORD` de 80 octets est refusé au démarrage.
- **S-05 et S-06** : corrigés et revérifiés par le team-lead. J'ai mesuré la CSP `default-src 'none'; frame-ancestors 'self'; sandbox` sur `/uploads/*` hors PDF (`app.ts:58`, `:222`).

### Hypothèses et risques acceptés

- **Navigation interne au cadre Safari** : un site intégrable peut naviguer son cadre vers un autre hôte intégrable. La barre d'adresse continue alors d'afficher le `finalUrl` vérifié, puisque l'emplacement d'un cadre d'une autre origine n'est pas lisible. C'est le risque résiduel accepté par le contrat (§6 nonies). La combinaison avec S-13 est traitée ci-dessus.
- **CSV précédé d'un espace** et **limiteurs en mémoire** : inchangés depuis l'audit initial (acceptables avec une seule instance).

## 3. Points vérifiés et conformes

### Authentification et session
- **JWT**
  - signature HS256 avec `algorithms: ["HS256"]` imposé à la vérification ;
  - refusés (401) : `alg: none`, autre secret, jeton expiré, jeton sans `exp`.
- **Claims et révocation**
  - claims vérifiés : `sub` comparé à l'e-mail en base, `role`, `tv` entier égal à `token_version` ;
  - révocation vérifiée après changement de mot de passe (ancien jeton 401, nouveau 200) ;
  - `reset-admin` incrémente `token_version` (`ON CONFLICT … +1`).
- **bcrypt**
  - coût 12 par défaut (10 minimum hors test) ;
  - nouveau mot de passe : 12 caractères minimum, 72 octets maximum, refus explicite au-delà ;
  - vérifié : 40 × « é » (80 octets) → 400 avec message dédié.
- **Énumération et timing**
  - pas d'énumération : réponse identique pour un e-mail inconnu et un mauvais mot de passe ;
  - bcrypt est toujours exécuté, et l'e-mail est comparé en temps constant (`timingSafeEqual` sur SHA-256).
- **Rate limit**
  - connexion : 5 échecs par 15 min → 429 avec `Retry-After`, et `skipSuccessfulRequests` ;
  - compte : 5 échecs par 15 min ;
  - global : 300 requêtes par 15 min ;
  - chat : 3 ouvertures par 30 min (vérifié : 4ᵉ → 429), 20 messages par minute, 60 lectures par minute ;
  - historique : 60 envois par 10 min.
- **Mauvais mot de passe actuel** : `PATCH /password` et `/account` renvoient 400 et non 401.

### Autorisation
- Les 41 routes admin du contrat renvoient 401 sans jeton (liste testée : auth, projects, uploads, blog, contact, prospects, settings, terminal, history, csv, videos, tracks, chat inbox).
- **Anonyme** : `status=all` est ignoré sur projects, blog, terminal, videos et tracks ; aucun brouillon ni commande désactivée n'est exposé.
- **Mass assignment** : `id`, `createdAt` et `sortOrder` envoyés sur `POST /api/projects` sont ignorés. Les champs inconnus sont retirés par zod (`strip`).
- **Après nettoyage** : un PATCH qui ne contient que des champs inconnus renvoie 400 « Au moins un champ… ».
- **IDOR** : sans objet, il n'y a qu'un seul compte. Les conversations de chat sont cloisonnées par jeton : le jeton d'une conversation sur un autre UUID → 404, un `:id` non UUID → 404.

### Entrées et injections
- **SQL** : 100 % de requêtes préparées. Les fragments dynamiques (`ORDER BY`, colonnes, `IN`) viennent de listes blanches ou d'enums zod, et `LIKE` est échappé (`ESCAPE '\'`). Une injection dans `after` → 400.
- **Path traversal sur `/uploads`**
  - motifs testés : `../`, `%2e%2e/`, `..%2f`, `%5c`, `....//`, `.env` → 403 ;
  - octet nul (`%00`) → 400 ;
  - `dotfiles: "deny"` et `fallthrough: false`.
- **ReDoS** : toutes les regex sont bornées ou linéaires. Un e-mail de 800 Ko → 400 en 5 ms, un `sessionId` de 500 Ko → 400 en 2 ms ; la limite du JSON est de 1 Mo (413 au-delà).
- **Pollution de prototype** : `__proto__` et `constructor.prototype` à la racine et dans `headline` ou `boot` sont retirés par zod et n'atteignent pas `Object.prototype` (vérifié). `mergeDefined` ne copie que les clés existantes.

### Uploads
- **Contrôles à l'entrée**
  - liste blanche MIME + extension, plus les octets magiques ;
  - SVG refusé, qu'il soit déclaré `image/svg+xml` ou `image/png` (415) ;
  - faux PNG (signature seule, puis du HTML) → 415 « Image illisible ».
- **Traitement des images**
  - ré-encodage par sharp : la marque EXIF (`Copyright`, `Artist`) est absente de l'original stocké et des variantes ;
  - les données ajoutées après l'IEND d'un PNG sont supprimées ;
  - image de 48 Mpx → 400, et le fichier est supprimé (vérifié : aucun résidu dans le dossier).
- **Fichiers stockés et réponses**
  - nom de stockage `<uuid>.<ext>`, le nom d'origine n'est pas utilisé ;
  - `Content-Type` exact, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-site`, `Cache-Control: immutable` sur tous les fichiers servis.
- **Range**
  - `0-99`, `4000-` et `-10` → 206 avec des `Content-Range` exacts ;
  - `5000-6000`, `10-5` et `4096-` → 416 avec `Content-Range: bytes */4096` et un corps vide ;
  - plages multiples ou mal formées → 200 complet.

### XSS côté client
- **Sinks HTML** : aucun `dangerouslySetInnerHTML`, `innerHTML`, `eval` ni `new Function` dans `client/src`, y compris `mobile/` et `apps/games/`.
- **Markdown** : `react-markdown` + `rehype-sanitize`, testé hors ligne.
  - `javascript:`, `JaVaScRiPt:`, `&#106;avascript:`, `data:` et `vbscript:` → `href` supprimé ;
  - `<script>`, `<img onerror>` et `<iframe>` sont neutralisés.
- **Terminal**
  - le rendu se fait en texte et en `<span>` ;
  - les couleurs passent par une liste fermée ;
  - les liens ne sont détectés qu'en `https://` et passent par `externalLinkProps` ;
  - `{args}` est encodé avec `encodeURIComponent`, sauf juste après `https://` (choix du contrat : le schéma reste https) ;
  - le serveur revalide l'URL avec les jetons remplacés.
- **Démarrage et coquille** : les lignes de démarrage sont rendues en texte. `shell.js` filtre les URL lues dans `localStorage` (`SAFE_URL`, motif `lqip` en `data:image` base64, couleur au format `#hex`).
- **URL**
  - `openUrl` n'accepte que `http:`, `https:` et `mailto:`, et ouvre avec `noopener,noreferrer` ;
  - raccourcis `open-url` : https uniquement côté serveur ;
  - `open-file` et Aperçu : seulement `/uploads/`, `/assets/` ou `https://`, 500 caractères maximum ;
  - Safari : seuls `http(s)` sont acceptés.
- **iframe PDF** : affichée seulement pour une même origine, et la CSP `frame-src` est cohérente.

### En-têtes
- **CSP**
  - `script-src 'self'` sans `unsafe-inline`, `script-src-attr 'none'`, `object-src 'none'` ;
  - v1.8 : `frame-src 'self' https://www.youtube-nocookie.com` → v1.9 : `frame-src 'self' https:`, `frame-ancestors 'none'` (voir le bloc v1.9 ci-dessous) ;
  - `base-uri` et `form-action` à `'self'`, `upgrade-insecure-requests`.
- **Autres en-têtes**
  - HSTS `max-age=31536000; includeSubDomains` ;
  - `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-site` ;
  - `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` (v1.9 ; `SAMEORIGIN` sur `/uploads` et `/assets`), `nosniff` ;
  - `x-powered-by` désactivé.
- **CORS**
  - origine non autorisée ou `null` : pas de `Access-Control-Allow-Origin` ;
  - origine autorisée : renvoyée telle quelle ;
  - `credentials: false`.
- **Cookies** : aucun cookie n'est émis.

### Vie privée et RGPD
- **Historique Terminal**
  - table sans IP ni user-agent (`input`, `resolved`, `session_id`, `created_at`) ;
  - `POST` exclu des logs (vérifié : user-agent marqueur absent) ;
  - purge à 90 jours au démarrage, puis toutes les 24 h ;
  - envoi côté client seulement si `hasConsent()` ; `sessionId` en `sessionStorage`.
- **YouTube** : aucune requête avant le consentement ou le clic.
- **Export CSV**
  - préfixe `'` devant `= + - @ \t \r` ;
  - échappement RFC 4180 ;
  - `Cache-Control: no-store`, en pièce jointe.

### Chat
- **Jeton visiteur**
  - `randomBytes(32)`, stocké haché en SHA-256 et comparé en temps constant ;
  - absent, faux ou appartenant à une autre conversation → 404 ;
  - le body n'accepte aucun `status` ni rôle (ignorés).
- **E-mails**
  - testés hors ligne avec nodemailer `streamTransport` ;
  - un CRLF dans le sujet est replié dans le `Subject:`, sans `Bcc` ni `X-Injected` ;
  - un CRLF dans l'e-mail est refusé par zod ;
  - le HTML est échappé.

### Configuration
- **`.env.example`** : aucun secret (valeurs vides ; seul le nom d'utilisateur GitHub, public, est renseigné). `.env` et `.env.*` sont ignorés par `.gitignore`.
- **Validation zod de l'environnement**
  - arrêt avec message clair ;
  - en production, `ADMIN_PASSWORD` est interdit et `ADMIN_PASSWORD_HASH` requis ;
  - `BCRYPT_COST` au moins 10 hors test.
- **Erreurs**
  - 500 générique « Une erreur interne est survenue. », sans stack (aucune stack dans le log de session) ;
  - JSON invalide → 400 ;
  - URI mal encodée → 400 « Requête invalide. » ;
  - corps de plus de 1 Mo → 413.
- **Jeton GitHub** : transmis seulement à l'API GitHub ; jamais renvoyé ni journalisé (le log d'échec ne contient que `username` et `reason`).

### v1.9 — Safari navigateur, `/api/browser/check`, badge, anti-cadrage (vérifié le 2026-10-29)

- **Entrée de `browser/check`** (instance 3201) — **400** pour :
  - `https://2130706433/`, `0x7f000001`, `0177.0.0.1`, `127.1`, `0x7f.1`, `127.0.0.1.` ;
  - `[fe80::1%25en0]`, `user:p@…`, `:8443`, `http:`, `https://example.com:443@127.0.0.1/` ;
  - `https:\\127.0.0.1/`, `javascript:` et une URL vide.
- **Adresses bloquées** (`blocked-address`, sans aucune connexion) :
  - `127.0.0.1`, `localhost`, `LOCALHOST.`, `[::1]`, `[::]` ;
  - `[::ffff:127.0.0.1]`, `[::ffff:7f00:1]`, `[::127.0.0.1]`, `[64:ff9b::a9fe:a9fe]`, `[2002:a9fe:a9fe::]`, `[fd00::1]`, `[ff02::1]` ;
  - `169.254.169.254`, `100.64.0.1`, `0.0.0.0`, `192.0.0.8` ;
  - à la résolution DNS : un hôte qui résout vers une adresse publique **et** une privée, ainsi qu'un hôte qui résout vers `::ffff:192.168.1.1`.
- **Redirections** (banc 3202, code réseau réel) :
  - vers `127.0.0.1`, `169.254.169.254`, `[::ffff:a9fe:a9fe]` ou une IP décimale → `blocked-address` ;
  - vers `http:`, un port 3201 ou des identifiants → `not-https` ;
  - `Location` relative `../final?x=1#frag` → résolue (`https://redir.test/final?x=1`, fragment retiré) ;
  - boucle → `too-many-redirects` après 5.
- **DNS rebinding** : `rebind.test` (public, puis `127.0.0.1` au second appel) n'est résolu **qu'une fois**. La connexion part vers l'IP épinglée (`host` = IP, `servername` = nom), et le certificat est vérifié sur le nom d'hôte.
- **Requête sortante**
  - en-têtes envoyés : `accept`, `host`, `user-agent` (+ `connection`) uniquement, sans cookie ni en-tête du visiteur ;
  - corps de 10 Mo → lecture coupée à 64 Ko (le serveur n'a pu émettre que 320 Ko, tampons TCP compris) ;
  - `title` borné à 200 caractères, entités décodées.
- **Décision**
  - `X-Frame-Options: DENY` → `x-frame-options` ;
  - `frame-ancestors https://audit.example` → `ok` ;
  - `frame-ancestors` en Report-Only seulement → ignoré (`ok`), comme dans un navigateur.
- **Limiteur** : la 31ᵉ requête en une minute → **429**. Les requêtes invalides sont comptées, car le limiteur passe avant la validation.
- **CSP de l'application** (mesurée)
  - `script-src 'self' https://platform.linkedin.com/badges/js/profile.js`, `script-src-attr 'none'`, sans `unsafe-inline` ni `unsafe-eval` ;
  - `style-src 'self' 'unsafe-inline' https://platform.linkedin.com` ;
  - `frame-src 'self' https:` ;
  - `frame-ancestors 'none'`.
- **Anti-cadrage** : `X-Frame-Options: DENY` et `frame-ancestors 'none'` sur `/`, `/desktop`, `/api/*`, `/api/<404>` et `/favicon.svg` ; `SAMEORIGIN` et `'self'` sur `/assets/<fichier>.js` et `/uploads/*`. Exception : S-13.
- **Safari (client, revue de code)**
  - `FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"`, **aucun `allow-top-navigation`** dans `client/src` ;
  - `referrerPolicy="no-referrer"`, `allow="fullscreen"` ;
  - iframe sur `finalUrl`, seulement si `embeddable` et si l'origine n'est pas celle du portfolio (`isOwnOrigin`, qui couvre aussi `localhost` et `*.localhost`) ;
  - refus `self` et `blocked-address` : pas de bouton « nouvel onglet ».
- **Barre d'adresse** : elle affiche `finalUrl` (`SafariApp.tsx:49`). L'hôte est découpé par `new URL().hostname`, donc en punycode (protection contre les homographes), et précédé du cadenas. Le bandeau « Site externe : <hôte> » apparaît au premier affichage d'un domaine dans la session (`WebPage.tsx:88-115`).
- **Badge LinkedIn** : le script n'est injecté que si `consent === "granted"` ou après un clic sur « Charger le badge LinkedIn ». Sinon, aucune requête n'est faite. La page Confidentialité le mentionne. Il n’est jamais injecté pendant une session admin (S-15 atténué, revérifié après la livraison finale du frontend).

## 4. Préparation Docker — garanties à fournir

1. **Utilisateur non root**
   - `USER node` (UID 1000) dans l'image finale ;
   - `server/data` et `server/uploads` appartiennent à cet utilisateur ;
   - système de fichiers racine en lecture seule (`read_only: true`), avec un `tmpfs` pour `/tmp`.
2. **Image minimale, en plusieurs étapes**
   - build avec `npm ci` puis `npm run build` ;
   - image d'exécution `node:22-slim` ou `-bookworm-slim` (glibc pour les binaires libvips de sharp ; avec Alpine, utiliser les binaires `linuxmusl`) ;
   - seulement `server/dist`, `client/dist`, les `node_modules` de production (`npm ci --omit=dev`) et les migrations ;
   - ni `tsx`, ni sources, ni tests ;
   - exécution par `node dist/index.js`, et non `tsx` ;
   - conserver les notices de licence, notamment LGPL pour libvips.
3. **Volumes nommés**
   - un pour la base SQLite (`DATABASE_PATH=/data/portfolio.db`, avec ses fichiers `-wal` et `-shm` dans le même volume) ;
   - un pour `UPLOAD_DIR=/uploads` ;
   - ne jamais les monter dans l'image ;
   - prévoir une sauvegarde (`sqlite3 .backup`).
4. **Secrets passés par l'environnement**
   - via `env_file` hors image ou Docker secrets, jamais `COPY .env` ;
   - `.dockerignore` couvrant `.env*`, `node_modules`, `tests`, `docs/reference`, `*.db` et `uploads`.
5. **Healthcheck** : `HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`, sans curl dans l'image.
6. **Réseau et proxy**
   - corriger **S-08** (`TRUST_PROXY`) avant tout ;
   - publier le port Node seulement sur le réseau interne ou sur `127.0.0.1`, jamais sur `0.0.0.0` ;
   - Nginx : `client_max_body_size 50m` sur `/api/uploads` ;
   - transmettre `Range` et `If-Range` sur `/uploads` ;
   - `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for`.
7. **Journaux**
   - corriger **S-01** et **S-02** ;
   - pilote de logs avec rotation (`max-size: 10m`, `max-file: 5`).
8. **Arrêt propre** : le serveur gère déjà `SIGTERM`. Utiliser `init: true` (tini) pour la transmission des signaux.
9. **Contraintes d'exécution** : `NODE_ENV=production`, `SERVE_CLIENT=true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, limites mémoire et CPU (sharp consomme beaucoup de mémoire sur une image de 40 Mpx).
10. **(v1.9) Sortie réseau** : `/api/browser/check` n'a besoin que de sorties TCP 443 et DNS. Si possible, une politique de sortie du conteneur interdit les plages privées : une défense en profondeur de l'anti-SSRF applicatif, qui couvre aussi S-14. S-12 est corrigé ; fixer quand même `ulimit nofile` à une valeur explicite.
11. **(v1.9) Statut des préalables** : S-01, S-02 et S-08 sont **corrigés**. `TRUST_PROXY` doit valoir le CIDR du réseau Docker du proxy (par exemple `172.18.0.0/16`), jamais `/0` (S-17).

## 5. Revue de conception S2 — API v1.10, avant implémentation (2026-10-29)

Revue **sur papier** de `docs/API.md` (§6 decies, §6 undecies, §7) et de `docs/CONTENT.md` §11. Rien n'est encore testé : l'audit actif S2 suivra B35 et F53. **R-xx** désigne une recommandation de conception, pas un constat vérifié.

**Exemption CNIL.** La conception est **globalement compatible** avec les conditions d'exemption : une seule finalité (mesure d'audience pour le compte de l'éditeur), aucun recoupement ni transmission à des tiers, aucun suivi entre sites, information et opposition prévues, conservation de 13 mois au plus (sous le plafond CNIL de 25 mois pour les données). L'empreinte côté serveur (HMAC d'IP + UA) relève des lignes directrices « traceurs », d'où ces réserves :

| ID | Priorité | Recommandation |
|---|---|---|
| R-01 | Haute | **Pseudonyme, pas anonyme.** Tant que le sel existe, `visitor` se recalcule à partir d'IP + UA. Après la rotation, les 32 bits de `visitor`, l'horodatage à la seconde, le chemin, le référent, le navigateur et la langue permettent encore d'isoler une personne sur un site peu fréquenté. Recommandation : à la rotation, agréger les visiteurs uniques du jour, puis **mettre `visitor` à null** (ou supprimer la colonne) pour les jours passés, et tronquer `createdAt` à l'heure. Remplacer « statistiques anonymes » par « pseudonymisées le jour même, puis anonymisées » dans CONTENT §11. |
| R-02 | Haute | **Sel et sauvegardes.** Un sel stocké dans `visit_salts` se retrouve dans toute sauvegarde SQLite faite dans la journée, ce qui rend le recalcul possible longtemps après. Garder le sel **en mémoire seulement** (un redémarrage crée un nouveau sel et double un peu le comptage du jour, ce qui est acceptable), ou exclure explicitement la table des sauvegardes. |
| R-03 | Haute | **Journaux Nginx.** Le format `combined` par défaut enregistre l'IP complète et l'UA, ce qui contredit « jamais enregistrés ». Il faut un `log_format` sans UA, avec IP tronquée, ou `access_log off` sur `/api/visits` (à ajouter à HANDOFF « Déploiement »). |
| R-04 | Moyenne | **`path` libre (1 à 200 caractères)**, stocké puis affiché dans l'admin et le CSV. C'est un vecteur de pollution des statistiques et de stockage de données personnelles (par exemple un e-mail dans le chemin). Imposer une **liste blanche** de routes ou `^(\/|#\/[a-z0-9\/-]{1,80})$`, et l'afficher en texte seulement. |
| R-05 | Moyenne | **Effets non sollicités sur des tiers.** `sound`, `wallpaper` (image ou vidéo) et `notify.iconUrl` acceptent la règle U, donc `https://…` : un egg `date` ou `visits` déclenche une requête vers un tiers **sans consentement ni geste** (fuite d'IP). Limiter ces champs à `/uploads/` et `/assets/` dans les easter eggs, ou exiger le consentement. Interdire `open-url` pour les déclencheurs sans geste (`date`, `visits`), car l'ouverture serait bloquée ou inattendue. |
| R-06 | Faible | **Gonflement du compteur public.** En faisant tourner l'UA depuis une même IP, on crée autant de « visiteurs uniques » que de requêtes (30 / 10 min / IP). Plafonner le nombre de `visitor` distincts par HMAC(sel, IP) et par jour (par exemple 5). |
| R-07 | Faible | **Exclusion admin et beacon.** `sendBeacon` ne peut pas envoyer `Authorization`, mais c'est sans effet, puisqu'aucune visite n'est créée pour l'admin. À garder ainsi : l'exclusion repose sur `POST /api/visits`, envoyé avec `fetch keepalive` et l'en-tête. |
| R-08 | Info | **Mémoire locale.** Gater `egg_visits` et `egg_seen` par le consentement est correct, car ces données ne sont pas strictement nécessaires. `analytics_optout` est bien exempté. Le tampon de frappe `word`/`keys` ne doit jamais être persisté ni envoyé. |

**CSV des visites.** Il faut la même protection qu'au §6 octies, avec un test sur les cellules `path` et `referrerHost` qui commencent par `=`, `+`, `-`, `@`, tab ou CR. R-04 réduit déjà la surface.

**Limiteurs (§7).**
- `visits` et `end` partagent 30 / 10 min / IP, et `hits` est à 30 / 10 min / IP, tous exclus du global. C'est cohérent : un seul chargement par page, et des réponses 204 silencieuses suffisent.
- Ils dépendent de `TRUST_PROXY` (S-08 et S-17, corrigés).
- `GET /api/visits/summary` reste sous le limiteur global, avec un cache de 60 s : c'est suffisant.

**Easter eggs.** La conception est saine : uniquement des données, sans `sequence`, réutilisation du schéma Terminal (règles et validations déjà auditées), compteur de déclenchements sans aucune donnée visiteur et ignoré pour l'admin. Points de contrôle pour l'audit actif :
- `notify`, `splash` et `print` doivent être rendus en **texte** ;
- les bornes de 100 eggs, 10 étapes et 60 s par étape doivent être appliquées ;
- `409` en cas d'unicité croisée ;
- `404` pour un egg désactivé.

## 6. Revue de conception S2 (suite) — parcours, replay et absence de consentement, avant implémentation (2026-10-29)

Revue **sur papier** de `docs/API.md` §6 duodecies, §6 terdecies et §7, et de `docs/CONTENT.md` §11 et §14. L'audit actif suivra B37, F57 et F58. L'analyse juridique est celle d'un auditeur technique ; **elle n'a pas valeur d'avis juridique** et les références CNIL sont citées de mémoire, à confirmer.

### 6.1 Absence de consentement — avis

| ID | Priorité | Avis |
|---|---|---|
| R-09 | **Haute** (juridique) | **Le replay sans consentement n'est pas conforme.** La CNIL limite l'exemption aux outils de mesure d'audience strictement nécessaires, et range explicitement l'enregistrement de session (*session replay*) parmi les traitements soumis au consentement. Le script lit les interactions de l'utilisateur dans son terminal (souris, clics, défilement, DOM), ce qui relève de l'art. 82. L'intérêt légitime (art. 6 RGPD) **ne remplace pas** le consentement de l'art. 82 ; un bouton « OK » unique n'est pas un consentement (ni libre, ni refusable aussi facilement). Recommandation : **replay en opt-in** (« Accepter / Refuser » de même poids, refus par défaut), la mesure d'audience exemptée (§6 undecies) restant sans consentement. |
| R-10 | Haute | **Parcours : à réduire pour tenir sans consentement.** Pages et apps du portfolio, en agrégat, peuvent rester dans l'exemption, puisqu'il s'agit d'ergonomie interne. En revanche, `safari.url` et `title`, c'est-à-dire **les sites tiers visités**, sortent du périmètre (suivi de la navigation hors du site). Les commandes Terminal brutes, du texte libre, peuvent contenir des données personnelles et étaient soumises au consentement en v1.8. Recommandation : ne garder que `host` (ou rien) pour Safari, et pour le Terminal seulement `resolved` (le nom de la commande reconnue), pas `input`, sauf consentement. |
| R-11 | Moyenne | **Information.** Le texte de la notification est clair. La page Confidentialité doit indiquer que les **commandes Terminal** sont des saisies libres (« n'y tapez pas d'informations personnelles »). Le fait que l'id de visite ne vive qu'en mémoire est correct. |
| R-12 | Info | GPC et DNT donnent `204` sans `visitId`, donc rien n'est enregistré. L'opposition en `localStorage` est strictement nécessaire. L'arrêt à la connexion admin est conforme. |

### 6.2 Masquage du replay (rrweb)

| ID | Priorité | Recommandation |
|---|---|---|
| R-13 | **Haute** | **La barre d'adresse Safari fuit la recherche.** Constaté dans le code : `SafariToolbar.tsx:39-44` affiche `pathname + search` (par exemple `bing.com/search?q=…`) dans une **couche de texte**, pas dans un `input`. Ni `maskAllInputs` ni `maskTextSelector` ne la couvrent, alors que le parcours retire la requête. Il faut poser `data-rr-mask` sur cette couche, sur les **titres d'onglets** (`TabBar.tsx:78`), sur l'historique et les favoris de Safari, et sur le bandeau « Site externe ». |
| R-14 | Haute | **Autres zones à couvrir par `data-rr-block` ou `data-rr-mask`** : le **widget de chat flottant** (pas seulement l'app Messages), les notifications qui affichent des réponses du chat, Spotlight (résultats), la sortie du Terminal (elle répète les commandes ; à masquer si R-10 est retenu), la page Confidentialité (id de visite affiché), ainsi que toute iframe, y compris le PDF du CV et l'Aperçu de même origine. Prévoir un test e2e qui rejoue un enregistrement et vérifie l'absence de texte témoin. |
| R-15 | Moyenne | `blockSelector` doit être posé **dès le montage** des fenêtres concernées, et pas après l'ouverture. Garder les options obligatoires du contrat (`recordCanvas: false`, `recordCrossOriginIframes: false`, `inlineImages: false`, `collectFonts: false`) en **constante figée** et les tester. |

### 6.3 Ingestion — déni de service et disque

| ID | Priorité | Recommandation |
|---|---|---|
| R-16 | **Haute** | **Mémoire à la lecture.** Le plafond de 2 Mo compressés par session ne borne pas le volume décompressé. Avec des chunks très compressibles (environ 4 Ko → 4 Mo), et plusieurs IP sur le même `sessionId`, `GET /api/replays/:id` peut avoir à concaténer des centaines de Mo en mémoire, et donc provoquer un OOM quand l'admin ouvre le replay. Il faut **plafonner le cumul décompressé** par session (par exemple 32 Mo, compteur stocké à l'ingestion) et refuser au-delà (`409`). Mieux : servir les chunks un par un (pagination par `seq`) plutôt qu'un JSON unique. |
| R-17 | **Haute** | **Épuisement du disque.** Une IP peut envoyer 150 chunks de 256 Ko par 30 min, soit environ 1,8 Go par jour, conservés 30 jours, et l'exclusion des robots par UA se contourne trivialement. Il faut un **quota global** de stockage des replays (par exemple 1 Go, réglable) au-delà duquel l'ingestion répond 204 sans effet, ou purge les plus anciens ; un plafond de sessions avec replay par jour ; et l'espace libre dans `/api/health` (ou une alerte). |
| R-18 | Haute | **Bombe gzip.** Décompresser avec `zlib.gunzip(buf, { maxOutputLength: 4 Mo })`, ou en flux avec abandon, et **jamais** `gunzipSync` sans borne. Appliquer la même borne au relu de `GET /api/replays`. Utiliser `express.raw({ type: "application/octet-stream", limit: "256kb" })` **sur la seule route** des chunks. |
| R-19 | Moyenne | **Intégrité.** `visitId` sert de seul jeton d'écriture : quiconque le connaît peut injecter des événements ou des chunks dans la session d'un autre (voir 6.4). C'est acceptable, puisque l'UUID v4 est en mémoire seulement, mais il faut **figer la première IP tronquée (/24) ou un HMAC IP+UA** de la visite et refuser les écritures d'une autre empreinte (204), sans rien stocker de plus que l'empreinte du jour (R-01). |
| R-20 | Moyenne | **Validation des événements.** `safari.url` doit être **renormalisé côté serveur** (`https:` seulement, query et fragment retirés, punycode), sans faire confiance au client ; `path` doit suivre une liste blanche (R-04) ; `title` doit être du texte, de 200 caractères au plus. Les bornes `at` et `500 par session` sont correctes. |
| R-21 | Info | Les limiteurs du §7 sont cohérents (events 60 / 10 min, chunks 150 / 30 min, exclus du global). Ils dépendent de `TRUST_PROXY`. Les routes d'ingestion ne doivent pas être journalisées (`autoLogging.ignore` : `/api/visits/*/events`, `/api/replays/*/chunks`). |

### 6.4 Lecteur — chunks forgés et CSP

| ID | Priorité | Recommandation |
|---|---|---|
| R-22 | Haute | **Isolation : bonne conception.** `srcdoc` avec `sandbox="allow-scripts"`, sans `allow-same-origin`, plus `postMessage`, `UNSAFE_replayCanvas: false` et une iframe de rejeu sans `allow-scripts` : un chunk forgé n'exécute rien dans l'origine de l'Admin. Côté parent, `postMessage` doit viser la cible `"*"` uniquement vers `iframe.contentWindow` ; côté lecteur, il faut **vérifier `event.source === parent`** et n'accepter qu'un format strict. Le parent ne doit **jamais** utiliser `innerHTML` avec des données renvoyées par le lecteur. |
| R-23 | Haute | **Requêtes sortantes depuis un chunk forgé.** Le DOM rejoué peut contenir `<img src="https://attaquant/…">`, des CSS `url()`, `@import`, `<link>` ou `<meta http-equiv="refresh">`. Le navigateur de l'admin contacte alors l'attaquant (IP de l'admin, signal « replay consulté », exfiltration CSS du contenu rejoué). La CSP héritée autorise `img-src https:`. Il faut ajouter **dans le `srcdoc`** une CSP en `<meta>`, plus stricte et cumulative : `default-src 'none'; script-src <chemin exact du bundle du lecteur>; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'none'; frame-src 'self' blob: about:; connect-src 'none'`, ainsi que `referrerpolicy="no-referrer"` sur l'iframe. **Hypothèse à tester** : la résolution de `'self'` dans un `srcdoc` d'origine opaque, d'où le chargement du bundle par chemin exact. |
| R-24 | Moyenne | **Taille et profondeur.** Un chunk forgé peut contenir un DOM énorme, très profond ou mal formé : le lecteur peut geler l'onglet admin, sans fuite. Le validateur doit borner la profondeur JSON (par exemple 64) et le nombre de nœuds par snapshot. Le lecteur doit charger les sessions de plus de N Mo à la demande. |

### 6.5 Export, suppression, registre

- **Export et suppression par id** : c'est correct pour un site sans compte, puisque l'UUID non devinable fait office de preuve. Points d'attention :
  - **ne jamais envoyer l'export à une autre adresse** que celle du demandeur ;
  - consigner la demande ;
  - l'export **sans** les événements rrweb est acceptable, à condition de préciser qu'il est disponible sur demande ;
  - `DELETE` doit purger aussi les chunks sur disque ou en base, avec un `VACUUM` ou un `incremental_vacuum` périodique pour la suppression physique.
- **Registre CSV** : il faut la même protection contre l'injection de formules que pour le terminal (§6 octies). L'activité `journey` doit refléter R-10, et `replay` doit indiquer « consentement » si R-09 est retenu. La mention « transferts hors UE : aucun » est à confirmer selon l'hébergeur.
- `GET /api/sessions?q=` : `LIKE` échappé (`ESCAPE '\'`), comme ailleurs.

## 7. Revue de conception S2 — version finale v1.10 (2026-10-29, avant implémentation)

**Décisions de l'utilisateur** :
- aucun consentement, aucune opposition intégrée, GPC et DNT ignorés ;
- replay, parcours et historique actifs pour tous, hors robots et admin ;
- droits exercés par e-mail avec l'id de session ;
- mémoire locale des easter eggs sans condition.

**Adoptés** : R-01 à R-06. Le contrat les reflète, en particulier sel en mémoire, `visitor` à null à J+1, horodatage à la minute, liste blanche de `path`, médias des easter eggs limités au site, plafond de 5 visiteurs par IP tronquée.

### 7.1 Avis juridique (avis d'auditeur technique, à faire confirmer par un juriste)

| ID | Priorité | Avis |
|---|---|---|
| R-25 | **Haute** | **Non-conformité probable, sur trois fondements.** (1) art. 82 de la loi Informatique et Libertés : le replay, le parcours et l'empreinte IP + UA ne bénéficient plus d'aucune exemption, puisque l'exemption « audience » exige une opposition simple, et qu'ils requièrent donc un consentement ; (2) art. 21 RGPD : avec l'intérêt légitime pour base légale, l'opposition doit être **effective**, ce qu'elle n'est pas en pratique (voir R-26) ; (3) mise en balance de l'intérêt légitime : un enregistrement d'écran systématique, des saisies libres du Terminal et l'absence d'opposition pèsent contre. Le registre et la page Confidentialité ne doivent donc pas présenter le replay comme fondé sur l'intérêt légitime sans réserve. |
| R-26 | **Haute** | **L'exercice des droits par id de session est illusoire après coup.** L'id ne vit qu'en mémoire, pour un seul chargement de page : un visiteur qui écrit après avoir fermé l'onglet **ne peut plus fournir d'id**, et le responsable ne peut pas retrouver ses données. Il ne peut pas non plus s'opposer aux visites **futures**, puisque chaque visite crée un nouvel id. **Mesure minimale proposée, au coût quasi nul** : un interrupteur « Ne pas enregistrer mes visites » en `localStorage`, qui est strictement nécessaire et donc exempté de consentement, et la prise en compte de `Sec-GPC: 1`. Les choix de conception restent identiques par ailleurs, et l'opposition devient effective. |
| R-27 | Moyenne | **Terminal en texte libre, toujours enregistré.** Les visiteurs peuvent y taper des données personnelles (nom, e-mail, voire mot de passe par erreur). Il faut au minimum l'avertissement « n'y tapez pas d'informations personnelles » (R-11), et idéalement ne stocker que `resolved` (R-10). |
| R-28 | Faible | **Mémoire locale des easter eggs sans condition.** `egg_visits` et `egg_seen` sont écrits dans le terminal sans être strictement nécessaires : l'art. 82 s'applique même si rien n'est transmis. Le risque pratique est faible ; il faut au moins le mentionner (CONTENT §11 le fait). |

### 7.2 Recommandations techniques encore ouvertes (non intégrées au contrat final)

À reprendre dans B37, F57 et F58. Elles seront **contrôlées pendant l'audit actif** :
- **Haute**
  - R-13 : couche texte de la barre Safari (requête de recherche) et titres d'onglets à masquer ;
  - R-14 : widget de chat flottant, notifications du chat, Spotlight, sortie du Terminal, page Confidentialité et iframes de même origine à bloquer ou masquer ;
  - R-16 : cumul **décompressé** par session plafonné (OOM à la lecture) ;
  - R-17 : **quota disque global** des replays ;
  - R-18 : `maxOutputLength` et `express.raw` limité à 256 Ko ;
  - R-23 : CSP `<meta>` stricte dans le `srcdoc` du lecteur (requêtes sortantes depuis un chunk forgé).
- **Moyenne**
  - R-19 : écriture liée à l'empreinte du jour ;
  - R-20 : `safari.url` renormalisé côté serveur ;
  - R-24 : profondeur et nombre de nœuds bornés.
- **Conforme sur le papier** : R-22 (isolation du lecteur), exclusion admin, arrêt à la connexion, plafonds de 64 Ko, 500 événements, 256 Ko, 4 Mo et 2 Mo, limiteurs du §7, CSV protégé.

## 8. Audit actif S2 — v1.10 (2026-10-29)

**Méthode** :
- instance 3201 en production, base neuve et secrets de test dans le scratchpad ;
- un script HTTP rejouable (`s2.mjs`, `s2b.mjs`, `quota.mjs`) ;
- revue de code de `server/src` (visites, parcours, replay, eggs) et du lecteur (`client/src/apps/admin/visits/ReplayPlayer.tsx`, `client/replay/host.js`).

Les instances ont été arrêtées.

**Non fait** : le rejeu de chunks forgés **dans un navigateur** n'a pas été réalisé. La conclusion sur le lecteur repose sur la revue de code, sur la CSP du `srcdoc` et sur la vérification de bout en bout annoncée par frontend (requêtes rejouées bloquées). Ce rejeu est à couvrir par un e2e QA (Q34/Q35).

**Décisions juridiques** : aucun consentement, aucune opposition, GPC et DNT ignorés. Ce risque est accepté par le responsable de traitement et consigné en §6 terdecies (voir R-25 à R-28). Il n'est pas rediscuté ici.

### 8.1 Vérifié et conforme

- **Visites**
  - le robot (`Googlebot`), l'UA vide et l'admin donnent 204 sans rien stocker ; `Sec-GPC: 1` est compté, conformément au contrat ;
  - `path` en liste blanche : `/x?email=…`, `#/projets?q=1`, `#/inconnu`, `#/admin`, `../`, `javascript:` et `=cmd|…` → 400, `#/projets/mon-projet` → 201 ;
  - pour le référent, seul le domaine est gardé (`https://www.Evil.com/p?q=secret` → `evil.com`) ;
  - `createdAt` est arrondi à la minute ;
  - **plafond de 5 visiteurs par IP tronquée** : 7 UA distincts dans le même /24 comptent pour 5 visiteurs ;
  - aucune table de sel en base (R-02) ;
  - **R-01** : une visite déplacée à J-1, puis redémarrage → `visitor_hash` passe à null et `visit_daily` contient `2026-10-28|1`.
- **Empreinte (R-19)** : `end`, `events` et `chunks` envoyés avec une autre IP → 204 sans effet ; avec un jeton admin → 204 sans effet.
- **Parcours**
  - 64 Ko → 413 ; le type `command` → 400 ;
  - 550 événements envoyés pour **500 stockés** ;
  - `at` en 1999 → borné à `createdAt` ;
  - Safari : `https://user:pw@WWW.Bing.com/search?q=…#frag` est stocké `https://www.bing.com/search`, l'hôte est recalculé, l'événement `http:` est ignoré et `title` est tronqué à 120 caractères (contenu HTML conservé comme texte : le client l'affiche en texte, sans aucun sink HTML dans `client/src`).
- **Chunks** :
  - 300 Ko → 413 ;
  - **bombe gzip** de 5 173 o (5 Mo une fois décompressée) → 413 ;
  - non gzip, JSON invalide ou `type` 9 → 400 ;
  - profondeur 100 → 400 ;
  - `<meta HTTP-EQUIV>` dans un snapshot → 400 ;
  - `seq` 10000 → 400, `seq` rejoué → 204 sans effet ;
  - session inconnue → 204 ;
  - **cumul décompressé** : 8 chunks de 3,84 Mo acceptés, le 9ᵉ → **409** (plafond de 32 Mo) ;
  - lecture admin **paginée** (`nextSeq`) ;
  - **quota global** (`replayQuotaMb=100`) : après environ 110 Mo envoyés, le total stocké vaut 96,8 Mo et la session la plus ancienne est purgée.
- **Admin et RGPD**
  - 15 des 16 routes admin v1.10 → 401 sans jeton. La 16ᵉ, `GET /api/easter-eggs?status=all` en anonyme, renvoie la liste publique sans `hitCount`, ce qui est conforme ;
  - `export` → pièce jointe `session-<id>.json` (visite, événements, métadonnées du replay) ;
  - `DELETE /api/sessions/:id` supprime la visite et les 8 chunks ; ensuite le replay et la session répondent 404 ;
  - `visites.csv` et `registre-traitements.csv` sont envoyés en pièce jointe et passent par `csvCell` (protection contre les formules du §6 octies) ;
  - `q` avec `%_` → 0 résultat (LIKE échappé).
- **Easter eggs**
  - `sound`, `wallpaper` et `notify.iconUrl` en `https://` → 400, de même que `/uploads/%2e%2e/.env` (R-05) ;
  - `open-url` avec un déclencheur `date` → 400, **y compris via un PATCH du seul déclencheur** ;
  - `hits` : 30 réponses 204 puis 429, l'admin n'est pas compté, un egg inexistant → 404.
- **Journaux** : aucun `POST /api/visits*` ni `POST /api/replays/*/chunks` dans les logs, aucun user-agent, IP tronquée.
- **Lecteur** (revue de code)
  - iframe `srcdoc` `sandbox="allow-scripts allow-same-origin"`, `referrerPolicy="no-referrer"` ;
  - CSP `<meta>` : `default-src 'none'`, `script-src` réduit à l'URL exacte `/replay/player-2.1.7.js`, `img-src 'self' data: blob:`, `font-src 'self' data:`, `media-src`, `connect-src` et `form-action 'none'`, `base-uri 'none'`, et `frame-src` qui retombe sur `'none'`. Cette CSP se cumule avec celle, héritée, de l'Admin ;
  - `UNSAFE_replayCanvas: false` ; l'iframe de rejeu de rrweb est sans `allow-scripts`, et les drapeaux de sandbox se propagent ;
  - `event.source` est contrôlé dans les deux sens (`ReplayPlayer.tsx:87`, `host.js:82`) ;
  - les `<meta http-equiv>` des nœuds ajoutés sont retirés ;
  - aucun `innerHTML` ni `dangerouslySetInnerHTML`.

### 8.2 Constats

| ID | Gravité | CWE | Fichier:ligne | Constat | Preuve | Correctif | Propriétaire |
|---|---|---|---|---|---|---|---|
| S-18 | Faible | CWE-1021 / CWE-829 | `client/src/apps/admin/visits/ReplayPlayer.tsx:142` | **Option A : le lecteur a la même origine que l'Admin.** `allow-scripts allow-same-origin` en `srcdoc` : tout défaut de rrweb-player, ou de la CSP, qui ferait exécuter du code issu d'un chunk aurait **accès au jeton admin** (`localStorage`). Il ne reste qu'une barrière (la CSP), au lieu de deux. | Revue de code. Aucune exécution obtenue (test navigateur non fait). | **Option C** : servir le lecteur depuis un sous-domaine dédié sans jeton, ce qui rétablit l'origine distincte. En attendant, figer la version de rrweb-player et suivre ses avis de sécurité. | architecte, frontend |
| S-19 | Info | CWE-184 | `server/src/services/replay.service.ts:43-45`, `client/replay/host.js:16-37` | Le filtre `meta http-equiv` ne voit que les nœuds **ajoutés**. Une **mutation d'attribut** (`source: 0`, `attributes: {"http-equiv": …}`) est acceptée par le serveur (204) et n'est pas filtrée par le lecteur. | Chunk de mutation d'attribut → 204 sur 3201. | Refuser aussi la clé `http-equiv` dans les mutations d'attributs, côté serveur et côté lecteur. Impact probablement nul : un `meta` déjà inséré n'est pas retraité, et `frame-src` qui retombe sur `'none'` bloque la navigation. **Hypothèse, non testée dans un navigateur.** | backend, frontend |
| S-20 | Info | CWE-400 | `server/src/services/replay.service.ts:152-163` | **Le quota global peut servir à effacer les replays légitimes.** Des sessions forgées depuis plusieurs IP poussent le total au-delà du quota, et les replays réels les plus anciens sont purgés. | `quota.mjs` : la session la plus ancienne disparaît une fois le quota dépassé. | Acceptable : c'est le prix de R-17. Éventuellement, plafonner le nombre de sessions avec replay par IP tronquée et par jour. | backend (facultatif) |
| S-21 | Info | — | `server/src/services/replay.service.ts:14` | **Hypothèse fonctionnelle** : `MAX_DEPTH = 64` vaut environ 30 niveaux de DOM (`childNodes` + objet). Un snapshot complet du bureau, très imbriqué, pourrait être refusé (400) et le replay serait alors perdu. | Non mesuré sur un vrai enregistrement. | QA : enregistrer une session réelle et vérifier `204` sur le chunk 0 ; sinon passer la limite à 256 (le parcours est itératif, donc sans risque de pile). | qa, backend |

**Bilan S2** : 0 Critique, 0 Élevée, 0 Moyenne, 1 Faible (S-18), 3 Info (S-19 à S-21), plus le risque juridique accepté (R-25 à R-28).

## 9. Revue de conception S3 — API v1.11, avant implémentation (2026-10-30)

Revue **sur papier** de `docs/API.md` §6 quattuordecies et §6 duodecies (révision v1.11) et de `docs/CONTENT.md` §11 et §14. L'audit actif suivra B41 à B43, F63 et A4. Les **R-xx** sont des recommandations de conception, pas des constats vérifiés.

### 9.1 Risque consigné — replay sans masquage (décision de l'utilisateur)

Depuis la v1.11, le replay enregistre **toutes les saisies sauf les mots de passe** : Terminal, Notes, recherches, Spotlight, barre d'adresse Safari avec la requête, titres d'onglets. L'événement `frame` garde l'**URL complète** des sites affichés. Cela **annule R-13 et R-14** pour ces zones.

C'est un **risque accepté par le responsable de traitement** :
- un visiteur peut saisir des données personnelles, ou des secrets par erreur, dans un champ non-mot de passe ;
- les URL tierces peuvent contenir des jetons (liens de réinitialisation, `code=` OAuth, `token=`, `key=`), conservés 30 jours.

Atténuations restantes : mots de passe masqués ; Admin, Contact, chat et connexion bloqués ; iframes tierces non capturées ; information du visiteur (CONTENT §11, « ce que vous tapez est visible »).

| ID | Priorité | Recommandation (compatible avec « tout voir ») |
|---|---|---|
| R-29 | Moyenne | **`frame.url` : retirer au minimum les paramètres de secret connus** (`token`, `code`, `state`, `key`, `apikey`, `password`, `pass`, `secret`, `session`, `sid`, `auth`, `access_token`, `id_token`) **et le fragment**, avant l'enregistrement côté client et à nouveau côté serveur, puisque les chunks sont validés sans être interprétés : à faire au moins côté client. Ce ne sont pas des données utiles à l'analyse du parcours. |
| R-30 | Moyenne | **Masquer aussi les champs « mot de passe affiché »** (bascule de visibilité, `type=text` temporaire) et tout champ `autocomplete="current-password|new-password|one-time-code|cc-*"`, via `maskInputFn` ou `data-rr-mask` : `maskInputOptions.password` ne couvre que `type=password`. |
| R-31 | Moyenne | **Incohérence documentaire** : CONTENT §14, activité `replay`, dit encore « rejeu DOM **masqué** » et « masquage », alors que la v1.11 lève le masquage. Le registre doit refléter le traitement réel (art. 30 RGPD). |

### 9.2 Proxy Nominatim (`/api/geo/search`)

| ID | Priorité | Recommandation |
|---|---|---|
| R-32 | **Haute** | **File d'attente bornée.** Avec « 1 requête/s pour tout le serveur », une file non bornée grossit sans limite : 20 / min / IP × N IP donne une latence de plusieurs minutes pour tous et une croissance mémoire. Il faut une **file de 10 à 20 éléments au plus**, puis `503`/`429` immédiat ; un délai par requête de 5 s ; et l'abandon des requêtes dont le client s'est déconnecté. |
| R-33 | Haute | **Plafond quotidien global** (par exemple 1 000 requêtes vers Nominatim par jour). Ajouter un contrôle `Origin`/`Sec-Fetch-Site: same-origin` : sans cela, le portfolio devient un **géocodeur public gratuit** pour des tiers, ce qui enfreint la politique d'usage de Nominatim, et le serveur risque d'être banni. |
| R-34 | Haute | **Construction de l'URL** : `new URL("https://nominatim.openstreetmap.org/search")` et `searchParams.set("q", …)`, **jamais** de concaténation, pour qu'un `&format=xml&limit=50` dans `q` ne puisse pas injecter de paramètres. Pas de redirection suivie (`redirect: "error"`). Corps de réponse borné (par exemple 256 Ko). Réponse validée par zod (nombres finis, chaînes ≤ 300), puis **réémise** champ par champ, sans transmettre la réponse brute. |
| R-35 | Moyenne | **Cache** : clé normalisée en NFC, minuscules et espaces réduits ; **nombre d'entrées borné** (LRU, par exemple 2 000) ; mettre en cache seulement les 200. Aucun en-tête ni IP du visiteur transmis (UA fixe seulement). |
| R-36 | Faible | **Vie privée** : la requête tapée part vers OSMF, au Royaume-Uni, qui bénéficie d'une décision d'adéquation. À ajouter au registre CONTENT §14 (destinataire, transfert). `q` n'apparaît pas dans les journaux, puisque le chemin y est déjà inscrit sans requête : à conserver. |

### 9.3 Repères Plans — vie privée

| ID | Priorité | Recommandation |
|---|---|---|
| R-37 | **Haute** | **Fuite par l'egg `geo`** : `PublicEasterEgg.trigger` expose `lat`, `lng` et `radiusKm` **exacts** à tout visiteur (`GET /api/easter-eggs`). Un egg placé sur le domicile contourne l'arrondi des repères. Il faut le même avertissement dans l'Admin, et idéalement **arrondir le centre public** à 2 décimales (~1 km), ou n'exposer que le centre arrondi et le rayon. |
| R-38 | Moyenne | L'arrondi doit s'appliquer à **toutes** les sorties publiques : liste, détail, futur export ou flux. L'arrondi doit se faire **par troncature vers le centre de la maille**, et non par un arrondi qui laisse deviner le point à partir de plusieurs repères voisins. Tester qu'aucune réponse anonyme ne contient plus de N décimales. Les champs libres (`title`, `description`, `url`) peuvent contenir l'adresse : à couvrir par le même avertissement dans l'Admin. |
| R-39 | Info | Les images des repères (`imageUrl`) passent par le ré-encodage sharp, donc sans EXIF ni GPS (vérifié en audit initial). `Permissions-Policy: geolocation=()` reste en place : l'app ne demande jamais la position du visiteur. |

### 9.4 CSP des cartes

| ID | Priorité | Recommandation |
|---|---|---|
| R-40 | Moyenne | Ajouter **uniquement** les deux origines exactes (`https://tiles.openfreemap.org`, `https://gibs.earthdata.nasa.gov`) à `connect-src` et `img-src`, sans joker. `worker-src 'self' blob:` est nécessaire à la version standard de MapLibre. **Pas de `'unsafe-eval'`** : si MapLibre en avait besoin, utiliser sa version CSP (`maplibre-gl-csp.js` avec un worker servi en `'self'`). |
| R-41 | Faible | Le **style JSON OpenFreeMap** est un contenu tiers qui pilote MapLibre (sources, sprites, glyphes). Il vaut mieux l'**auto-héberger** (`/assets/maps/style.json`, version figée), pour que seules les tuiles restent tierces et que le style ne puisse pas changer de domaine. La CSP bloque de toute façon les autres domaines. |
| R-42 | Faible | Ajouter NASA (États-Unis, **transfert hors UE** de l'IP à l'ouverture de Terre) au registre et à la page Confidentialité. Le chargement au seul geste de l'utilisateur est correct. |

### 9.5 Assistant (Markdown) et import de thème

| ID | Priorité | Recommandation |
|---|---|---|
| R-43 | Haute | **Markdown** : `react-markdown` + `rehype-sanitize` avec le **schéma par défaut**, **jamais `rehype-raw`**. Protocoles de liens limités à `https` et `mailto`. Liens externes avec `target="_blank" rel="noopener noreferrer"`. Images Markdown limitées à `/uploads`/`/assets` via `urlTransform`, ou retirées (pixel de suivi). **Effet de frappe** sur le texte source, rendu par react-markdown, **jamais** par `innerHTML` progressif. Même règle pour `defaultAnswer` et `welcome`. |
| R-44 | Moyenne | **Recherche floue** : si une regex est construite à partir de la saisie, **échapper** les caractères spéciaux (ReDoS, erreurs). Borner la saisie à 200 caractères et le calcul (distance d'édition bornée). |
| R-45 | Moyenne | **Import JSON de thème** : fichier ≤ 64 Ko, `JSON.parse` seulement, objet attendu, clés inconnues ignorées, `__proto__` et `constructor` rejetés. **Aucune application locale avant la réponse 200 du serveur**. Les valeurs ne doivent atteindre le CSS que sous forme de **nombres ou d'énumérations validés** (`style.setProperty("--radius", n + "px")`), jamais en concaténant une chaîne importée dans une feuille de style (injection CSS, par exemple `url()` vers un tiers). |

### 9.6 Lecteur — nouveaux événements `wallpaper` et `frame`

| ID | Priorité | Recommandation |
|---|---|---|
| R-46 | Haute | Les événements personnalisés viennent de chunks **forgeables**. Il faut donc, dans `host.js` : panneau « Site visité » en **texte** (`textContent`), URL **non cliquable** (copie seulement, pour éviter l'hameçonnage de l'admin par une URL forgée), pastille calculée par `new URL(url).hostname[0]` avec repli. Pour `wallpaper` : n'utiliser `url` que si elle commence par `/uploads/` ou `/assets/` après normalisation, et `scene` comme texte. La CSP `<meta>` (R-23) reste la barrière de fond. |
| R-47 | Moyenne | « Égalité `frame.url` » (PLAN S3) : afficher la mention « URL déclarée par l'enregistrement », et, quand c'est possible, la comparer à l'événement `safari` du parcours, côté serveur, normalisé. Signaler visuellement un écart, qui indique un chunk forgé, plutôt que de faire confiance au replay. |
| R-48 | Faible | `mouseTail` et l'affichage des clics : sans effet de sécurité. |

### 9.7 Révisions v1.11 (2026-10-30) — avis complémentaire

- **R-29 assoupli** (team-lead) : seuls les paramètres dont le nom contient `token`, `code`, `password`, `session`, `key` ou `auth` sont retirés, dans la query comme dans le fragment. **Risque résiduel accepté** : `state`, `sid`, `secret`, `sig`/`signature`, `otp` et `jwt` restent visibles. Je recommande d'ajouter au moins `secret`, `sig` et `jwt` à la liste, sans changer le principe.
- **Plans, précision exacte par défaut** (décision de l'utilisateur) : risque accepté. R-37 (arrondi public des eggs `geo` à 2 décimales, rayon d'au moins 1 km) est maintenu.
- **Recommandations publiques** (`/api/recommendations`) :

| ID | Priorité | Recommandation |
|---|---|---|
| R-49 | Haute | **Hôte LinkedIn** : `new URL(v).hostname` égal à `linkedin.com` ou se terminant par `.linkedin.com`. Refuser `evillinkedin.com`, `linkedin.com.evil.tld`, les identifiants (`user@`), un port, `http:` et les hôtes punycode. Au rendu : `rel="noopener noreferrer nofollow ugc"`. |
| R-50 | Haute | **Contrôle d'origine** : un `Origin` **absent** doit donner `403` (et non une autorisation). Il ne protège que contre les navigateurs tiers, puisqu'un script peut forger `Origin` ; l'anti-spam repose donc sur le pot de miel, la limite de 3 / 24 h / IP et la modération. Ajouter un **plafond global de `pending`** (par exemple 50, au-delà `429` ou `503`) pour éviter qu'un flot multi-IP n'inonde la modération ou la boîte mail. |
| R-51 | Moyenne | **Données de tiers** : `name` et `role` sont publiés, et l'**usurpation** (fausse recommandation au nom d'une vraie personne) n'est arrêtée que par la modération. Prévoir une case « J'accepte la publication de mon nom, de mon poste et de mon texte », obligatoire et non pré-cochée, une **activité `recommendations` au registre** (CONTENT §14) avec durées et retrait sur demande, et la **suppression de l'`email` après approbation ou rejet**, s'il ne sert qu'à recontacter (minimisation). |
| R-52 | Faible | E-mail de notification : `name` et `role` dans le sujet ou le corps passent par nodemailer, ce qui protège contre l'injection CRLF (vérifié en audit initial). Échapper le HTML. Le lien Admin ne doit pas contenir de jeton. |

- **GPS dans le Terminal** (client) : le parseur DMS doit être **linéaire** (regex sans quantificateurs imbriqués, saisie de 200 caractères au plus). Ces coordonnées sont enregistrées dans l'historique Terminal et dans le replay. Un visiteur qui tape sa propre position la livre donc, ce que couvre l'avertissement du Terminal (risque accepté).
- **Action `hint`** : `hintId` entier, indice non publié ignoré ; le texte est rendu en texte. Rien à signaler.

## 10. Audit actif S3 — v1.11 (2026-10-30)

**Méthode** :
- instance 3201 en production, **base temporaire neuve** dans le scratchpad (jamais `server/data`), secrets de test, script rejouable `s3.mjs` ;
- banc **hors ligne** du proxy géo (`geo.mts`, `fetch` simulé, **aucun appel à Nominatim**) ;
- mesure du parseur GPS (`gps.mts`) ;
- revue de code du lecteur (`client/replay/host.js`), de `analytics/replay.ts`, de l'Assistant, de l'import de thème et de Notes.

Aucun trafic Internet, et l'instance a été arrêtée.

### 10.1 Vérifié et conforme

- **Proxy géo**
  - hôte fixe `nominatim.openstreetmap.org` ;
  - `q = "Lyon&format=xml&limit=50#x"` est transmis **comme valeur** (`format` = `["jsonv2"]`, `limit` = `["5"]`), **pas d'injection de paramètre** ;
  - `redirect: "error"`, UA identifié, aucun en-tête du visiteur ;
  - la clé de cache est normalisée (casse, espaces) ;
  - réponse revalidée : latitude 999 ou `name` de plus de 500 caractères → élément ignoré ;
  - corps de 400 Ko → 502 ;
  - **file bornée** : 30 requêtes distinctes simultanées donnent 5 réponses 200 (attente ≤ 5 s) et 25 réponses 429 ;
  - `q` d'1 caractère ou de 200 caractères → 400 ;
  - `Origin` tiers → 403, `Sec-Fetch-Site: cross-site` → 403.
- **Repères**
  - arrondi public : `exact` 45.76401, `street` 45.764, `city` 45.8, `region` 46. Les valeurs saisies (7 décimales) ne sortent jamais ;
  - les brouillons sont absents, et `status=all` est ignoré en anonyme ;
  - `lat` 91, `url` en `http:` et `imageUrl` avec `%2e%2e` → 400 ;
  - précision exacte par défaut pour `home` : conforme à la décision de l'utilisateur.
- **Egg `geo` (R-37)** : en public `45.76, 4.84`, `radiusKm` 1 ; en admin, les valeurs exactes et `radiusKm` 0.2.
- **Recommandations**
  - sans `Origin` ou avec un `Origin` tiers → 403 ;
  - pot de miel → 201 **sans rien stocker** ; sans `publishConsent` → 400 ;
  - **LinkedIn** : `linkedin.com`, `www.` et `fr.` acceptés ; `evillinkedin.com`, `linkedin.com.evil.tld`, `u:p@`, `:8443`, `http:`, punycode et `javascript:` → 400 ;
  - **3 / 24 h** : la 4ᵉ → 429 ;
  - **plafond de 50 `pending`** : au-delà → 429 ;
  - en public, aucun `email` (champs `id`, `name`, `role`, `relation`, `text`, `linkedinUrl`, `featured`, `order`, `approvedAt`) ;
  - les `pending` ne sont pas visibles ;
  - les caractères de contrôle C0 et C1 sont retirés ;
  - `<script>` est conservé en texte brut, et le client le rend en texte.
- **Admin** : 15 routes v1.11 sur 15 → 401 sans jeton.
- **Réglages `theme`** : une valeur CSS injectée (`"10px;background:url(…)"`) → 400 ; `__proto__` ignoré, `Object.prototype` non pollué.
- **CSP** :
  - `connect-src` et `img-src` ne gagnent que les deux origines exactes (OpenFreeMap, GIBS) ;
  - `worker-src 'self' blob:` ;
  - `script-src` inchangé, sans `unsafe-eval` ;
  - MapLibre ESM sans `eval`, avec un worker servi depuis `'self'` et des styles intégrés (R-41, déclaré par apps).
- **Client** (revue de code)
  - Assistant : `rehype-sanitize` avec le schéma par défaut, sans `rehype-raw` ; liens limités à `https`, `mailto` et aux fichiers du site, images limitées au site ; frappe par nœuds texte ; aucune regex construite depuis la saisie ;
  - `new RegExp` n'apparaît que sur des listes fixes (couleurs du Terminal) ;
  - import de thème : 64 Ko au plus, `JSON.parse`, `normalizeTheme` (valeurs bornées), application après le 200 ;
  - **parseur GPS** : entrées hostiles de 5 000 à 12 000 caractères traitées en moins de 0,1 ms, sans ReDoS.
- **Replay**
  - `maskInputFn` masque `autocomplete` `current-password`, `new-password`, `one-time-code`, `cc-*` et `[data-sensitive]` (R-30) ;
  - paramètres `token`, `code`, `password`, `session`, `key`, `auth`, `secret`, `sig` et `jwt` → `[masqué]`, à l'enregistrement et dans le lecteur (R-29) ;
  - lecteur : panneau « Site visité » en **pseudo-élément CSS**, donc en texte et jamais en lien, avec `cssString` qui échappe `\`, `"` et les contrôles ; mention « URL déclarée par l'enregistrement » et signal « absente du parcours » (R-46, R-47) ;
  - fond accepté seulement si `SITE_PATH` correspond (`/uploads` ou `/assets`) ;
  - formulaire Notes en `data-rr-block`.

### 10.2 Constats

| ID | Gravité | CWE | Fichier:ligne | Constat | Preuve | Correctif | Propriétaire |
|---|---|---|---|---|---|---|---|
| S-22 | Faible | CWE-451 | `server/src/schemas/recommendations.ts:14` | **Caractères de contrôle bidirectionnels conservés** (U+202E RLO, et donc U+202A–U+202E, U+2066–U+2069, U+200E/F). Une recommandation **publique** peut inverser l'affichage d'un nom ou d'un rôle, et ainsi tromper le visiteur ou le modérateur. | Texte contenant `‮` → 201, stocké tel quel. | Retirer ces caractères dans `CONTROL` (nom, rôle, texte). Côté client, `unicode-bidi: isolate` (ou `<bdi>`) sur les champs publiés. | backend (frontend en défense en profondeur) |
| S-23 | Info | CWE-359 | `server/src/services/recommendations.service.ts:162-163` | **R-51 partiel** : l'`email` n'est effacé à l'approbation que si le réglage `eraseEmailOnApproval` est actif. Sur la base neuve, l'e-mail est **conservé** après approbation. | Approbation, puis `GET ?status=all` → `email` toujours présent. | Activer `eraseEmailOnApproval` par défaut (minimisation), ou l'indiquer au registre (durée « jusqu'à suppression »). | backend, architecte |
| S-24 | Info | CWE-400 | `server/src/services/geo.service.ts:110-125` | **Le quota quotidien est consommé avant la file** : une requête refusée en 429 (file pleine) décompte quand même le quota. Un flot multi-IP **épuise les 1 000 recherches du jour** pour tous, ce qui revient à un déni de service fonctionnel de la recherche. | Revue de code, plus le banc (25 refus en 429 qui ont chacun pris une place du quota). | Prendre la place du quota **après** l'admission dans la file, et éventuellement réserver une part aux requêtes de l'admin. Risque accepté si le quota reste à 1 000. | backend |

**Bilan S3** : 0 Critique, 0 Élevée, 0 Moyenne, 1 Faible (S-22), 2 Info (S-23, S-24).

**Suivi (2026-10-30)** :
- **S-22 corrigé** : `CONTROL` couvre U+200E, U+200F, U+202A–U+202E et U+2066–U+2069 (`schemas/recommendations.ts:15`, revu) ;
- **S-24 corrigé** : `assertAdmissible()` passe avant `takeDailySlot()` (`geo.service.ts:193-194`, revu ; banc hors ligne rejoué sans régression, 5 réponses 200 et 25 réponses 429) ;
- **S-23 transmis à l'architecte** : le défaut `eraseEmailOnApproval=false` est fixé par le contrat ;
- R-04 étendu (plans, terre, bras-et-main, assistant, notes) : vérifié, `#/admin`, `#/inconnu`, `?q=` et majuscules restent refusés. Les risques acceptés sont consignés au §9 : replay sans masquage, R-29 assoupli, précision exacte des repères.

## 11. Revue de conception S4 — API v1.12, avant implémentation (2026-10-30)

> Revue **sur papier** du contrat figé v1.12 (§6 quindecies) et de l'état actuel de `server/src/app.ts`. Aucune requête n'a encore été jouée : les points marqués **(hypothèse)** seront confirmés ou levés pendant la revue d'implémentation sur 3201/3202. Les décisions juridiques déjà prises ne sont pas rediscutées.

### 11.1 Modèle `Block[]`, BlockRenderer et Tiptap

- **R-53 — Chemins internes (`link.href`, `cta.href`)**. La règle « commence par `/`, pas `//` » ne suffit pas : le parseur d'URL du navigateur traite `\` comme `/`, et il **supprime** les tabulations et sauts de ligne. Ainsi `/\evil.example` et `/<TAB>/evil.example` deviennent `//evil.example`, soit un lien externe déguisé en lien interne (CWE-601).
  - Côté serveur, refuser `\`, les espaces et les caractères de contrôle (U+0000–U+001F, U+007F, bidi S-22) dans tout `href`.
  - Côté client, vérifier aussi `new URL(href, location.origin).origin === location.origin` pour un chemin interne.
  - Restreindre `#/…` au jeu `[A-Za-z0-9/_\-?=&.%]`.
- **R-54 — `MediaUrl`**. La valeur sert de `src`, de `poster` **et de `background-image` CSS**. Imposer `^/(uploads|assets)/[A-Za-z0-9._/-]{1,480}$` et refuser `..`, `%`, les guillemets, les parenthèses, `?` et `#`, avec la même normalisation que S-06. Le rendu en fond passe par `style={{ backgroundImage: \`url("${encodeURI(url)}")\` }}` sur une valeur déjà validée, jamais par une chaîne CSS concaténée à la main.
- **R-55 — Bloc `code`**. Aucun colorateur qui renvoie du HTML (hljs, Prism, Shiki suivis de `dangerouslySetInnerHTML`). Si une coloration est ajoutée, elle doit produire des **jetons** rendus en `<span>` React. `language` ne sert que de `data-language` ou de libellé, jamais de nom de classe concaténé sans validation (le schéma `^[a-z0-9+#-]{1,20}$` y suffit).
- **R-56 — Tiptap**.
  - **Ne jamais stocker `editor.getHTML()`.** Convertir le JSON ProseMirror en `Block[]`/`Inline[]` par une liste blanche (nœuds et marques inconnus **abandonnés**, pas copiés), puis laisser le serveur faire la validation zod finale.
  - Extension Link : `protocols: []`, `autolink` et `linkOnPaste` réglés sur la règle R-53, avec une fonction `validate` identique à celle du serveur.
  - L'aperçu passe par le **même** BlockRenderer que la publication, sans rendu Tiptap en lecture.
  - **(hypothèse)** Le collage de HTML externe dans Tiptap est analysé dans un document inerte ; à confirmer sur la version installée, sans `onerror` exécuté.
- **R-57 — Bornes**.
  - `.strict()` à **chaque** niveau (Mark, Inline, Background, source vidéo, image de galerie).
  - Imbrication des `columns` refusée **avant** la descente récursive.
  - Unicité des `id` calculée sur l'arbre entier.
  - Le comptage des 300 médias inclut `posterUrl`, `background.url`, `coverImage` et `icon`.
  - Les 512 Ko sont mesurés sur `JSON.stringify` **après** validation.
  - Limite de corps de ces routes : vérifier qu'elle reste 1 Mo et que l'on n'a pas relevé la limite globale de `express.json`.

### 11.2 Pages, Livre, connexions, Corbeille

- **R-58 — Pages et Livre**.
  - Un anonyme n'obtient jamais de brouillon, ni dans la liste ni par slug (`404`), ni ses `blocks`/`pages` par le listing.
  - Le texte des bulles est en **texte brut** (A7 annoncé : nœuds React, aucun `innerHTML`).
  - Coordonnées en nombres finis 0..100, injectées en `%` numériques, jamais en chaîne CSS libre.
  - **Coût (hypothèse)** : 300 pages × 16 cases × 12 bulles reste borné par le corps de 1 Mo. Mesurer le temps de validation zod d'un corps de 1 Mo au pire cas (cible < 100 ms).
- **R-59 — Connexions : `photoUrl` https externe**. Le `img-src` actuel contient déjà `https:` (`app.ts:281`), donc la photo s'affiche. En revanche, chaque ouverture du menu Wi-Fi envoie **l'IP et l'user-agent du visiteur** à un hôte tiers choisi par l'admin : pixel de suivi, et transfert non décrit dans Confidentialité.
  - **Recommandé** : photos en `/uploads` uniquement (téléversement manuel par l'admin), ou à défaut chargement **seulement à l'ouverture** du menu, avec `referrerpolicy="no-referrer"` (déjà prévu) et `loading="lazy"`.
  - Ces photos, noms et rôles sont des **données personnelles de tiers publiées**. Il faut l'accord des personnes listées, une ligne « Connexions » au registre et un moyen d'en demander le retrait.
  - `linkedinUrl` suit R-49.
- **R-60 — Corbeille**.
  - `name` : même filtre `CONTROL` que S-22 (bidi compris), plus le refus de `.`, de `..` et des espaces de tête ou de fin. L'unicité est insensible à la casse **après** normalisation NFC.
  - Pour un anonyme, **tout le sous-arbre** d'un dossier `hidden` est masqué, côté serveur et pas seulement côté client.
  - Le contrôle de cycle et de profondeur ≤ 8 se fait dans la **même transaction** que la mise à jour du `parentId`.
  - `fileUrl` vaut `/uploads/…` selon R-54. Coup d'œil : PDF et vidéo depuis `/uploads`, qui reste en `SAMEORIGIN` avec `nosniff`. Aucun type SVG ou HTML n'est accepté par l'upload (déjà conforme).
  - La suppression récursive se fait dans une transaction.
- **R-61 — `reset-total`** : `{ confirm: "RESET" }` en `.strict()`, réservé à l'admin, et l'auth Bearer évite le CSRF. Conforme sur le papier ; ajouter une ligne de journal `info` sans données personnelles.

### 11.3 Messages vocaux (CONTENT §11, §14)

- **R-62 — Ordre du pipeline** : vérifier `voice.enabled`, puis l'**origine**, puis `voiceLimiter`, puis les plafonds globaux (50 non écoutés, 200 Mo), et **ensuite seulement** multer. Ainsi un refus ne fait jamais lire 2 Mo.
- **R-63 — multer** :
  - `memoryStorage()` avec `limits: { fileSize: 2 MiB, files: 1, fields: 6, fieldSize: 1 KiB, fieldNameSize: 32, parts: 8, headerPairs: 20 }` ;
  - champ inconnu, second fichier ou dépassement → `400`/`413`, jamais `500` ;
  - aucun nom de fichier client réutilisé : `uuid` côté serveur, extension et `mime` **déduits des octets magiques** et jamais du `Content-Type` déclaré ;
  - formats acceptés :
    - WebM : `1A 45 DF A3`, puis DocType `webm` ;
    - MP4/M4A : `ftyp` à l'offset 4, avec une marque en liste blanche (`M4A `, `isom`, `mp42`, `iso5`…) ;
    - Ogg : `OggS`, si accepté ;
  - écriture en `wx` (O_EXCL), puis insertion en base ; fichier supprimé si l'insertion échoue.
- **R-64 — Lecture admin** :
  - `:id` est un entier ou un uuid validé, et le chemin vient **de la base** : jamais de `req.params` dans `path.join` ;
  - `Content-Type` limité à la liste blanche, avec `nosniff`, `no-store`, `CSP: sandbox` et `Content-Disposition: inline` ;
  - `Range` traité comme `/uploads`, avec `416` et des bornes valides.
  - Client : `new Blob([buf], { type: <mime de la liste blanche> })`, lecture par `<audio>` uniquement, sans navigation ni `window.open`, puis `URL.revokeObjectURL` à la fermeture.
- **R-65 — Quotas** :
  - le limiteur en mémoire se remet à zéro au redémarrage (acceptable, à consigner) ;
  - les plafonds 50 et 200 Mo sont relus **après** réception, dans la transaction d'insertion : un léger dépassement est possible sous concurrence, borné par le nombre de requêtes simultanées multiplié par 2 Mo ;
  - le pot de miel `website` renvoie `201` **sans** écrire de fichier.
- **R-66 — `durationSec` déclaré** (Info) : il n'est pas vérifié. La taille de 2 Mo borne le stockage réel ; un audio annoncé à 10 s peut en durer davantage. Parser la durée d'un en-tête WebM ou MP4 est facultatif ; à défaut, l'Admin l'affiche « déclarée ».
- **R-67 — E-mail de notification** :
  - `name` et `email` n'entrent **jamais** dans `Subject`, `From`, `Reply-To` ni aucun autre en-tête, sauf `Reply-To` validé et sans CR/LF ;
  - corps échappé, sans pièce jointe, sans URL signée.
- **R-68 — RGPD** :
  - stocker `consentAt` et la **version du texte** de la case (preuve du consentement) ;
  - expliquer dans Confidentialité le retrait et la demande de suppression par Contact ;
  - la purge à 90 jours supprime la ligne **et** le fichier, et rattrape les fichiers orphelins (balayage du dossier `voice/`) ;
  - les **sauvegardes** conservent les fichiers au-delà de 90 jours : à indiquer au registre (durée de rotation des sauvegardes) ;
  - les journaux pino ne contiennent ni corps multipart ni `req.file`, et ni `name` ni `email` ;
  - `email` reste facultatif (minimisation).
- **R-69 — `Permissions-Policy: microphone=(self)`** (hypothèse à vérifier en navigateur) :
  - la liste par défaut d'une iframe **de même origine** sans attribut `allow` hérite de `self`. Le lecteur de replay (`srcdoc` + `allow-same-origin`, S-18) pourrait donc demander le micro si une injection y réussissait ;
  - ajouter `allow="microphone 'none'; camera 'none'; geolocation 'none'"` à l'iframe du replay, et vérifier que les iframes Safari (`allow="fullscreen"`, `WebPage.tsx:87`) et YouTube (`YoutubePage.tsx:26`) n'ajoutent jamais `microphone` ;
  - en dehors du clic explicite, `getUserMedia` n'est appelé ni par un lien profond `#/memo-vocal`, ni par une action d'easter egg, ni par une commande Terminal `memo` : ces chemins ouvrent la fenêtre et c'est tout.

### 11.4 Terre (CSP, conditions, transferts)

- **R-70 — CSP** : le contrat et A8 donnent les origines **exactes** `https://tiles.maps.eox.at` et `https://elevation-tiles-prod.s3.amazonaws.com`. En revue d'implémentation, je vérifierai l'absence de `https://s3.amazonaws.com` ou de `*.amazonaws.com` dans `connect-src`. Sous le style d'URL par chemin, ces valeurs autoriseraient **n'importe quel bucket S3**, y compris celui d'un attaquant, comme canal d'exfiltration (CWE-942).
- **R-71 — Conditions et transferts** (**hypothèses**, rien n'a été vérifié faute d'accès à Internet) :
  - AWS Terrain Tiles est un jeu Open Data servi depuis `us-east-1`, sans SLA ; je ne connais pas de plafond de débit public. Chaque tuile transmet l'IP du visiteur aux **États-Unis**. L'éventuelle adhésion d'Amazon au DPF reste à confirmer et à citer dans Confidentialité ;
  - EOX (Autriche, UE) : la page licence et la politique d'usage (débit, mise en cache, usage commercial) sont à relire par `apps` avant la mise en production. Le risque commercial est déjà consigné ;
  - les deux sources ne sont chargées **qu'à l'ouverture de Terre**, jamais au démarrage du bureau ;
  - `Referrer-Policy` : la politique globale (helmet) s'applique aux requêtes de tuiles, sans rien à ajouter.

### 11.5 « Redémarrer… »

- **R-72** : action **client seule**, déclenchée uniquement par un geste de l'utilisateur dans le menu.
  - Elle ne doit **pas** être exposée comme action `system` d'un easter egg ni comme commande Terminal seed. Un déclencheur de date ou de visite provoquerait sinon une **boucle de rechargement** (même raisonnement que R-05).
  - Elle ne déconnecte pas l'admin et n'efface pas le jeton.
  - Une nouvelle visite ou session de replay au rechargement est attendue, et le dédoublonnage de `verify` (R-19) s'applique.

### 11.6 Réglages

- **R-73** : `statusBar` et `voice` passent par la même fusion par champ que les autres réglages : schémas `.strict()`, refus de `__proto__`, `constructor` et `prototype`, conformes en v1.9. Tous les textes (`label`, `details`, `nextSlots`, `text`, `title`) sont rendus en **texte brut**, avec le filtre `CONTROL` (bidi compris).

**Priorités pour l'implémentation** : R-53, R-54, R-56, R-62, R-63, R-64, R-69 et R-70 d'abord ; R-59 et R-68 sont à arbitrer (vie privée) ; les autres relèvent du durcissement.

**Suivi (2026-10-30)** : R-53 à R-73 adoptés par le team-lead et intégrés au contrat v1.12 (§6 quindecies, « Avis S4 intégré »).
- **R-59** : photos des connexions **téléversées uniquement** ; retrait sur demande ; ligne `connections` au registre. Le recueil de l'accord des personnes listées revient à l'utilisateur.
- **R-71** : le cadre du transfert vers les États-Unis (AWS) reste à confirmer.

Prochaine étape : revue d'implémentation sur 3201/3202, puis audit global de mise en production.

## 12. Revue de l'implémentation S4 et audit global de mise en production (2026-10-30)

> Une seule passe sur une instance isolée : API en `NODE_ENV=production` sur le port 3201, base SQLite neuve dans le scratchpad, valeurs de test propres à l'audit, `MAIL_ENABLED=false`. Les scripts sont dans le scratchpad (`s4.mjs`, `s4v.mjs`, `s4c.mjs`). L'instance est arrêtée et aucun port d'écoute ne reste ouvert.

### 12.1 Vérifié et conforme (S4)

- **Routes admin v1.12** : 20 routes (pages, comics, connexions, `reset-total`, trash, voice-messages) → **401** sans jeton.
- **R-53, règle URL** :
  - refusées (400) : `/\evil.example`, `/<TAB>/…`, `/<LF>/…`, `//…`, `javascript:` (casse mixte, espace de tête), `data:`, `http:`, `https://user:pw@…`, bidi U+202E et `mailto:` vide ;
  - acceptées : `/ok`, `#/…`, `https://…`, `mailto:a@b.c`, ainsi que `/%2F%2Fevil.example`, qui reste un chemin de même origine ;
  - le client applique la même règle (`isSafeHref`) avec un contrôle d'origine.
- **R-54, `MediaUrl`** : `..`, `%2e`, guillemet et parenthèse, `//`, `/.`, `?` et URL externe → 400 ; `/assets/x.png` → 201. Le serveur refuse `..` (`isMediaUrl`), ce qui couvre aussi le motif client plus large.
- **R-57, bornes** :
  - clé inconnue dans un bloc ou une marque → 400 ;
  - `columns` dans `columns`, ids en double et 301 blocs → 400 ;
  - `__proto__` dans un bloc → 400, sans pollution du prototype ;
  - 300 blocs pleins (309 Ko) validés en **17 ms** ; album de 794 Ko (40 pages × 16 cases × 12 bulles) en **46 ms** ; au-delà de 1 Mo → **413**.
- **R-55/R-56** : aucun `dangerouslySetInnerHTML`, `innerHTML` ni `getHTML` dans `client/src` ; l'aperçu passe par le même BlockRenderer.
- **R-58** : un brouillon de page est absent de la liste anonyme et donne **404** par slug ; la liste anonyme n'expose aucun `blocks`.
- **Livre** :
  - `x + w > 100` → 400 ; `imageUrl` externe → 400 ; clé inconnue → 400 ;
  - une bulle contenant du HTML est stockée en texte brut et rendue par React (A7).
- **R-59** : photo de connexion `https://…` → **400** et `/uploads/…` → 201 ; `linkedin.com.evil.example` → 400 ; `id`, `order` et `createdAt` envoyés par le client sont ignorés.
- **R-60, Corbeille** :
  - le sous-arbre `hidden` est invisible pour un anonyme, sur trois niveaux ;
  - noms bidi et `..` → 400 ; doublon de casse et doublon NFD (`caché` contre `caché`) → **409** ;
  - cycle → 400 ; `fileUrl` en `/assets` → 400 ; profondeur 9 → refusée.
- **R-61** : `confirm: "reset"` et clé en plus → 400 ; `RESET` → 200.
- **R-73** : `__proto__` dans `statusBar` → 400, sans pollution ; `battery.level` 200 → 400 ; `voice.maxDurationSec` 999 → 400.
- **R-62 à R-65, messages vocaux** :
  - **Accès et ordre du pipeline** :
    - `Origin` absente ou étrangère → 403 ; `Sec-Fetch-Site: cross-site` → 403 ; JSON au lieu de multipart → 400 ;
    - 4ᵉ envoi de la même IP → **429**, et un 5ᵉ envoi de 2 Mo est refusé en **2 ms** : le limiteur passe donc avant multer.
  - **Fichier et champs** :
    - fichier de plus de 2 Mo → 413 ; deux fichiers → 400 ; champ de 2 Ko → 400 ;
    - HTML ou fichier vide → **415** ;
    - consentement absent ou `on` → 400 ; `durationSec` 0, 121, `1e3`, `NaN`, `Infinity` ou -1 → 400 ;
    - e-mail avec CRLF → 400 ; pot de miel → 201, sans rien stocker.
  - **Stockage** : dossier `voice/` en 0700 et fichiers en 0600, dans le volume de la base et hors `/uploads` (`/uploads/..%2fdata%2fvoice` → 403) ; noms uuid ; type déduit des octets.
  - **Lecture admin** :
    - en-têtes `audio/webm`, `nosniff`, `default-src 'none'; sandbox`, `no-store` et `inline` ;
    - Range : `0-9` et `-5` → 206 ; au-delà de la taille, `5-2`, plages multiples, `abc` et `-0` → **416** avec `bytes */N` ;
    - id `../1`, `1.5`, `-1` et `0` → 400 ou 404 ;
    - `PATCH` avec un champ `file` en plus → le champ est ignoré.
  - **Journaux et notification** : aucun nom ni e-mail de déposant dans les journaux (requêtes journalisées avec IP tronquée) ; e-mail de notification avec sujet fixe, nom échappé et aucun en-tête variable.
  - **Preuve du consentement** : `consentAt` et `consentVersion` sont stockés (R-68).
- **R-69** : `Permissions-Policy: camera=(), microphone=(self), …`. Les iframes de même origine (Replay, Coup d'œil de la Corbeille, Aperçu, CV) portent `allow="microphone 'none'; camera 'none'; geolocation 'none'"`. `getUserMedia` n'est appelé qu'à un seul endroit, `VoiceApp.tsx:126`, au clic.
- **R-70** : `connect-src` liste les origines **exactes** `https://tiles.maps.eox.at` et `https://elevation-tiles-prod.s3.amazonaws.com`, sans joker `amazonaws`.
- **R-72** : « Redémarrer… » n'existe que dans le menu (livraison du frontend), sans action d'easter egg.

### 12.2 Constats S4

| ID | Gravité | CWE | Fichier:ligne | Constat | Preuve | Correctif | Propriétaire |
|---|---|---|---|---|---|---|---|
| S-25 | Faible | CWE-434 | `server/src/services/voice.service.ts:58-62` | **Octets magiques trop larges (R-63 partiel)**. `ftyp` est accepté **quelle que soit la marque** (image `heic`, vidéo `qt  `), et l'en-tête EBML l'est **sans vérifier le DocType `webm`**. Un fichier quelconque de 2 Mo précédé de 4 à 8 octets est donc stocké sous le type `audio/*`. L'impact reste limité : la lecture est réservée à l'admin, avec `nosniff`, `sandbox` et un Blob retypé. | `POST /api/voice-messages` avec `00 00 00 18 'ftypheic'` + données → 201 ; `1A 45 DF A3` + `<html>…` → 201. | Pour `ftyp`, liste blanche des marques (`M4A `, `mp42`, `isom`, `iso5`, `iso6`, `dash`). Pour EBML, exiger l'élément DocType `42 82` = `webm` dans les 64 premiers octets. Pour Ogg, exiger `OpusHead` ou `\x01vorbis` dans la première page. | backend |
| S-26 | Info | CWE-150 | `server/src/schemas/voice.ts:20` | Le **`name` public** du message vocal conserve **CR/LF et les caractères bidi**. Il apparaît dans le corps de l'e-mail texte et dans la liste Admin, mais jamais dans un en-tête : le sujet est fixe. | `name="Bob\r\nBcc: x@y ‮"` → 201, stocké tel quel. | Appliquer le filtre `CONTROL` des recommandations (S-22). | backend |
| S-27 | Info | CWE-451 | `server/src/schemas/settings.ts:659-676`, `schemas/common.ts:64` (`text`) | **R-73 partiel** : les textes saisis par l'admin (`statusBar.*`, titre de page, prénom de connexion) acceptent les bidi. Le risque est faible, car aucun tiers ne les saisit : la Corbeille seule applique le filtre. | `PATCH /api/settings {statusBar:{availability:{label:"a‮b"}}}` → 200 ; `POST /api/pages` titre bidi → 201 ; `POST /api/connections` prénom bidi → 201. | Filtre `CONTROL` commun dans `text()` et `nullableText()`, ou `unicode-bidi: isolate` au rendu. | backend (frontend en défense) |

**Bilan S4** : 0 Critique, 0 Élevée, 0 Moyenne, 1 Faible (S-25), 2 Info (S-26, S-27).

### 12.3 Audit global de mise en production

- **Dépendances** :
  - `npm audit` (tout l'arbre, et `--omit=dev`) : **0** vulnérabilité ; lockfile v3 ;
  - plages `^` dans les `package.json` (S-10, Info, inchangé), compensées par `npm ci` sur le lockfile et par `npm audit --audit-level=high` dans l'étape `prod-deps` du Dockerfile ;
  - licences des paquets de premier niveau : aucune GPL, AGPL, SSPL ni NC hors **libvips (LGPL-3.0-or-later, via sharp)**, dont les notices sont copiées dans `/usr/share/doc/third-party`.
- **Configuration** :
  - `.env.example` ne contient que des valeurs vides ou des gabarits (`'$2b$12$...'`) ;
  - l'environnement est validé par zod au démarrage ;
  - une erreur 500 renvoie `INTERNAL_ERROR` **sans stack**, que l'on garde dans le journal serveur ;
  - `trust proxy` est explicite (`loopback,172.30.0.0/24` dans compose, jamais `true`).
- **En-têtes (production)** :
  - CSP sans `unsafe-inline` dans `script-src` et `frame-ancestors 'none'` ;
  - `X-Frame-Options: DENY` ;
  - HSTS `max-age=31536000; includeSubDomains` ;
  - COOP `same-origin`, CORP `same-site`, `nosniff` et `Referrer-Policy: no-referrer` ;
  - CORS : une origine étrangère ne reçoit **aucun** `Access-Control-Allow-Origin`.
- **Docker** (§4, garanties vérifiées sur les fichiers) :
  - utilisateur `node`, non root ; image `node:22-bookworm-slim` en plusieurs étapes, sans sources ni outils de compilation à l'exécution ;
  - volumes `/data` (base, `-wal`/`-shm` et `voice/`) et `/uploads` ;
  - `read_only: true`, `tmpfs /tmp`, `cap_drop: ALL` et `no-new-privileges` ;
  - limites mémoire, CPU et PID ; port publié sur **127.0.0.1** seulement ;
  - secrets fournis par `env_file` hors image, et `.dockerignore` qui exclut `.env*` (sauf `.env.example`) ainsi que les données ;
  - healthcheck par `fetch` natif et `init: true` (SIGTERM).
  - **Corrigé** : l'image de base est épinglée par **digest** (`@sha256:4b150b48…`), selon l'information du team-lead. La reconstruction périodique reste recommandée pour suivre les correctifs Debian.
- **Points ouverts hors code** :
  - **S-23**, défaut de `eraseEmailOnApproval` (architecte) ;
  - **R-71**, cadre du transfert vers les États-Unis (AWS) et conditions d'usage EOX/AWS, non vérifiés faute d'accès à Internet ;
  - **S-18**, lecteur de replay de même origine (option A, risque accepté ; option C prévue) ;
  - le **test navigateur d'un chunk de replay forgé** n'a pas été fait ; il est à couvrir par un test e2e de la QA.

**Verdict de mise en production : oui.** Aucun constat Critique, Élevé ou Moyen n'est ouvert. S-25 (Faible) est à corriger rapidement mais ne bloque pas la mise en production ; S-26, S-27 et l'épinglage par digest sont des durcissements.

**Suivi §12.3 (2026-10-30)** :
- **Image Docker** : désormais épinglée par **digest** (`@sha256:4b150b48…`), selon l'information du team-lead. Clos.
- **R-71** : le transfert AWS vers les États-Unis est accepté par le team-lead et mentionné dans Confidentialité et le registre. La licence EOX 2016 en CC BY 4.0 a été confirmée par `apps` (WMTSCapabilities) ; le risque de licence commerciale est consigné. Clos.
- **S-23** : `eraseEmailOnApproval=false` est maintenu par décision. Le registre indique la conservation de l'e-mail et son effacement sur demande. Clos (risque accepté).
- **Écart client `isMediaUrl`** : `client/src/api/blocks.ts:51` accepte `..` ; c'est sans effet, car le serveur refuse (R-54, vérifié). Signalé au frontend comme défense en profondeur.
- **S-27 (client, défense en profondeur)** : le frontend isole les caractères bidi au rendu (`<bdi>` / `unicode-bidi: isolate`) dans la barre d'état, les connexions, les pages et le nom des messages vocaux dans l'Admin. Le filtre `CONTROL` côté serveur reste attendu du backend.
- **Écart client `isMediaUrl` corrigé** (`client/src/api/blocks.ts:51-55`, revu) : la règle refuse désormais `//` et les segments `.` et `..`. Elle accepte encore `a..b` dans un nom de fichier, ce qui est sans risque : le serveur, qui fait autorité, refuse toute occurrence de `..`. Clos.

**Contre-vérification S-25 à S-27 (2026-10-30, base neuve sur 3201, script `s4r.mjs`)** :
- **S-25 corrigé** :
  - acceptés (201) : vrai WebM (DocType `webm`), `ftyp M4A `, Ogg `OpusHead` et Ogg `\x01vorbis` ;
  - refusés (415) : DocType `matroska`, EBML suivi de `<html>`, `ftyp heic`, `ftyp qt  ` et Ogg dont le premier paquet est inconnu.
- **S-26 corrigé** : `"Bob\r\nBcc: x@y ‮"` est stocké `"Bob Bcc: x@y"`.
- **S-27 corrigé** : `statusBar.availability.label`, le titre de page et le prénom de connexion `"a‮b"` deviennent `"ab"` ; les sauts de ligne des champs multi-lignes (`details`) sont conservés. Le client isole aussi ces textes au rendu (défense en profondeur).

**Bilan S4 final** : aucun constat ouvert. Verdict de mise en production : **oui**. Restent des risques acceptés et consignés : S-18, la décision S-23 et le transfert R-71. Le test navigateur d'un chunk forgé reste à couvrir par un e2e de la QA.
