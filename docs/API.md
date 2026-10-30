# Contrat d'API — Portfolio « macOS Desktop »

> **Statut : FIGÉ (v1.12).** Frontend et backend implémentent ce contrat en parallèle, sans se concerter.
> Toute modification passe par l'architecte, qui incrémente la version et note le changement en bas du fichier.

## 0. Conventions générales

| Sujet | Règle |
|---|---|
| Préfixe | Toutes les routes commencent par `/api`. |
| Format | JSON UTF-8. Les requêtes avec corps envoient `Content-Type: application/json`. Taille max du corps : **1 Mo** (sinon `413`). |
| Dates-heures | Chaînes ISO 8601 UTC, ex. `"2026-10-26T14:03:00.000Z"`. |
| Dates seules | `"YYYY-MM-DD"` (ex. date de relance). Le « aujourd'hui » serveur est calculé dans le fuseau `APP_TIMEZONE` (défaut `Europe/Paris`). |
| Identifiants | Entiers positifs (`id`). Un `:id` non entier → `400 VALIDATION_ERROR`. |
| Champs inconnus | Ignorés silencieusement (zod `strip`). |
| Champs optionnels nullables | Dans un `PATCH`, envoyer `null` efface la valeur ; omettre le champ ne la modifie pas. |
| Chemins internes (v1.9, audit S-06) | Toute URL de fichier relative (règle U, `coverImage`, `gallery`, icônes…) est **normalisée avant contrôle** : décodage, refus de `%2f`, `%5c`, `\\` et de tout segment `.`/`..` après décodage, puis `new URL(v, "https://x.invalid").pathname` doit commencer par `/uploads/` ou `/assets/` ; la valeur stockée est ce chemin normalisé. Sinon `400`. |
| Journalisation (v1.9, audit S-01/S-02) | Journaux serveur minimaux : méthode, chemin, statut, durée, id de requête, **IP tronquée** (/24 en IPv4, /48 en IPv6) ; **jamais** `Authorization`, `X-Chat-Token`, `Cookie`, `Set-Cookie`, corps de requête, user-agent ni port source (redaction `[masqué]`). Conservation : rotation 5 × 10 Mo, **30 jours au plus** (HANDOFF « Déploiement »). |
| Chaînes | Les chaînes sont `trim()`ées côté serveur avant validation. Une chaîne optionnelle vide `""` est convertie en `null` (sauf `notes`, qui reste `""`). Exception (v1.6.1) : les lignes `print.lines` du Terminal ne sont **pas** `trim()`ées (§6 quater). |
| Pagination | Query `page` (≥1, défaut 1) et `limit` (défaut et max indiqués par route). Réponse : enveloppe `Paginated<T>` ci-dessous. |
| CORS | Origines autorisées = `CORS_ORIGIN` (liste séparée par des virgules). En-têtes autorisés : `Content-Type`, `Authorization`, `X-Chat-Token` (v1.4, §6 ter). Pas de credentials (pas de cookie). |
| Base URL client | Le client préfixe chaque chemin par `VITE_API_URL` (ex. `http://localhost:3001` ou `""` en même origine) ; les chemins de ce document incluent déjà `/api`. |

### Enveloppe paginée

```ts
type Paginated<T> = {
  items: T[];
  page: number;       // page courante
  limit: number;      // taille de page effective
  total: number;      // nombre total d'éléments correspondant au filtre
  totalPages: number; // Math.max(1, Math.ceil(total / limit))
};
```

### Format d'erreur (toutes routes)

```ts
type ApiError = {
  error: {
    code: ErrorCode;
    message: string;              // message lisible en français, affichable tel quel
    details?: { path: string; message: string }[]; // uniquement pour VALIDATION_ERROR
  };
};
```

| HTTP | `code` | Quand |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Corps, query ou paramètre invalide. `details[].path` = chemin zod joint par `.` (ex. `"tags.2"`, `"email"`). |
| 400 | `INVALID_JSON` | Corps non parsable. |
| 401 | `UNAUTHORIZED` | Jeton absent, invalide ou expiré sur une route admin. |
| 401 | `INVALID_CREDENTIALS` | Mauvais mot de passe au login. |
| 404 | `NOT_FOUND` | Ressource inexistante **ou** route `/api/*` inconnue. |
| 409 | `SLUG_TAKEN` | Slug d'article déjà utilisé. |
| 409 | `CONVERSATION_CLOSED` | (v1.4) Envoi d'un message dans une conversation de chat fermée (§6 ter). |
| 409 | `COMMAND_TAKEN` | (v1.6) Nom ou alias de commande Terminal déjà utilisé par une autre commande (§6 quater). (v1.10) Aussi : nom déjà pris par le déclencheur `terminal` d'un easter egg, et inversement (§6 decies). |
| 403 | `FORBIDDEN_ORIGIN` | (v1.11, R-33) `GET /api/geo/search` appelé hors du portfolio (`Sec-Fetch-Site` ≠ `same-origin`/`none`, ou `Origin` hors `CORS_ORIGIN`). |
| 409 | `REPLAY_LIMIT_REACHED` | (v1.10) Replay de session : plafond de 2 Mo ou de 30 min atteint pour la session (§6 duodecies) ; le client arrête l'enregistrement. |
| 409 | `TRIGGER_TAKEN` | (v1.10) Déclencheur d'easter egg (`keys`, `word`) identique à celui d'un autre easter egg ou au `trigger` d'une commande Terminal, et inversement (§6 decies). |
| 409 | `NAME_TAKEN` | (v1.12) Nom déjà pris dans le même dossier de la Corbeille (§6 quindecies). |
| 413 | `PAYLOAD_TOO_LARGE` | Corps JSON > 1 Mo, ou fichier uploadé > `UPLOAD_MAX_MB`. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Upload d'un type de fichier non autorisé. |
| 416 | — | (v1.6) `GET /uploads/*` avec un en-tête `Range` hors limites (réponse statique, sans corps JSON). |
| 429 | `RATE_LIMITED` | Limite de débit atteinte. En-têtes `RateLimit-*` (draft-7) et `Retry-After` présents. |
| 502 | `UPSTREAM_UNAVAILABLE` | (v1.7) `GET /api/github/profile` : GitHub en échec et aucun cache (§6 quinquies). |
| 500 | `INTERNAL_ERROR` | Erreur inattendue (jamais de stack trace dans la réponse). |
| 503 | — | Uniquement `/api/health` si la base est indisponible (format spécifique, voir §1). |

**Convention commune des PATCH (v1.5.1, toutes routes `PATCH`)** : un corps sans aucun champ reconnu (`{}`, ou vide après suppression des clés inconnues) → `400 VALIDATION_ERROR` avec **`message` « Données invalides. »** (message générique, identique à toute autre erreur de validation) et `details: [{ path: "", message: "Au moins un champ à modifier est requis." }]`. Le message « Aucune modification. » **n'existe pas** dans l'API.

## Authentification

- Un seul compte : l'administrateur (propriétaire du site). Pas d'utilisateur, pas d'inscription.
- **(v1.4) Le compte vit en base** (table `admin_account`, une seule ligne `id = 1` : `email`, `password_hash` bcrypt, `token_version`, `updated_at`).
  - **Amorçage** : **en code, à l'initialisation de `createApp`** (pas dans le seed), si la table est vide, la ligne est créée depuis `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH` (ou `ADMIN_PASSWORD`, alors haché en bcrypt coût 12 avant stockage — le clair n'est jamais stocké). Ensuite **la base fait foi** : modifier `ADMIN_*` dans `.env` n'a plus d'effet (les variables restent validées au démarrage, inchangé).
  - `token_version` vaut **0** à la création.
  - **Récupération** (mot de passe oublié) : `npm run reset-admin` (script serveur) réécrit la ligne depuis `ADMIN_EMAIL` + `ADMIN_PASSWORD_HASH`/`ADMIN_PASSWORD` du `.env` et incrémente `token_version`. `npm run hash-password -- "…"` reste disponible pour produire le hash.
- Le login renvoie un **JWT HS256** signé avec `JWT_SECRET`, durée `JWT_EXPIRES_IN` (défaut `12h`). Payload : `{ "sub": "<email du compte>", "role": "admin", "tv": <token_version>, "iat", "exp" }`.
- Vérification par le middleware `requireAdmin` (`server/src/middlewares/auth.ts`) : signature, expiration, `role`, **`sub` = e-mail actuel du compte (insensible à la casse) et `tv` = `token_version` actuel**. Un jeton **sans `tv`** (émis avant v1.4) est traité comme **`tv = 0`** : il reste valable tant qu'aucun changement de mot de passe/e-mail n'a eu lieu (pas de déconnexion au déploiement). Un jeton périmé par un changement → `401 UNAUTHORIZED`.
- Le client envoie `Authorization: Bearer <token>` sur les routes admin. Pas de cookie (donc pas de CSRF).
- Déconnexion : purement côté client (oubli du jeton). Pas de route.
- Légende des tableaux : **Public** = sans jeton ; **Admin** = jeton requis (`401 UNAUTHORIZED` sinon) ; **Optionnel** = public, mais un jeton **valide** élargit la réponse. Un jeton invalide/expiré sur une route « Optionnel » est **ignoré** (traité comme anonyme, pas de 401).

## Récapitulatif des routes

| Méthode | Route | Accès | Succès |
|---|---|---|---|
| GET | `/api/health` | Public | 200 |
| POST | `/api/auth/login` | Public (rate-limit) | 200 |
| GET | `/api/auth/me` | Admin | 200 |
| PATCH | `/api/auth/password` | Admin (rate-limit) | 200 |
| PATCH | `/api/auth/account` | Admin (rate-limit) | 200 |
| POST | `/api/auth/logout` | Admin (v1.9) | 204 |
| GET | `/api/projects` | Optionnel | 200 |
| GET | `/api/projects/:slug` | Optionnel | 200 |
| POST | `/api/projects` | Admin | 201 |
| PUT | `/api/projects/order` | Admin | 200 |
| PUT | `/api/projects/:id` | Admin | 200 |
| DELETE | `/api/projects/:id` | Admin | 204 |
| POST | `/api/uploads` | Admin | 201 |
| GET | `/uploads/<fichier>` | Public (statique, **hors** `/api`, `Range` accepté) | 200 / 206 |
| GET | `/api/blog/posts` | Optionnel | 200 |
| GET | `/api/blog/posts/:slug` | Optionnel | 200 |
| GET | `/api/blog/tags` | Public | 200 |
| POST | `/api/blog/posts` | Admin | 201 |
| PATCH | `/api/blog/posts/:id` | Admin | 200 |
| DELETE | `/api/blog/posts/:id` | Admin | 204 |
| POST | `/api/contact` | Public (rate-limit) | 201 |
| GET | `/api/contact/messages` | Admin | 200 |
| PATCH | `/api/contact/messages/:id` | Admin | 200 |
| DELETE | `/api/contact/messages/:id` | Admin | 204 |
| GET | `/api/prospects` | Admin | 200 |
| GET | `/api/prospects/stats` | Admin | 200 |
| GET | `/api/prospects/:id` | Admin | 200 |
| POST | `/api/prospects` | Admin | 201 |
| PATCH | `/api/prospects/:id` | Admin | 200 |
| DELETE | `/api/prospects/:id` | Admin | 204 |
| GET | `/api/settings` | Public | 200 |
| PATCH | `/api/settings` | Admin | 200 |
| POST | `/api/chat/conversations` | Public (rate-limit, pot de miel) | 201 |
| GET | `/api/chat/conversations/:id/messages` | Visiteur (`X-Chat-Token`) | 200 |
| POST | `/api/chat/conversations/:id/messages` | Visiteur (`X-Chat-Token`, rate-limit) | 201 |
| POST | `/api/chat/conversations/:id/ping` | Visiteur (`X-Chat-Token`) | 204 |
| GET | `/api/chat/inbox` | Admin | 200 |
| GET | `/api/chat/inbox/:id` | Admin | 200 |
| POST | `/api/chat/inbox/:id/messages` | Admin | 201 |
| PATCH | `/api/chat/inbox/:id` | Admin | 200 |
| DELETE | `/api/chat/inbox/:id` | Admin | 204 |
| GET | `/api/github/profile` | Public (v1.7) | 200 |
| GET | `/api/browser/check` | Public (v1.9, rate-limit) | 200 |
| GET | `/api/tracks` | Optionnel (v1.7.1) | 200 |
| POST | `/api/tracks` | Admin (v1.7.1) | 201 |
| PUT | `/api/tracks/order` | Admin (v1.7.1) | 200 |
| PATCH | `/api/tracks/:id` | Admin (v1.7.1) | 200 |
| DELETE | `/api/tracks/:id` | Admin (v1.7.1) | 204 |
| GET | `/api/videos` | Optionnel (v1.7) | 200 |
| POST | `/api/videos` | Admin (v1.7) | 201 |
| PUT | `/api/videos/order` | Admin (v1.7) | 200 |
| PATCH | `/api/videos/:id` | Admin (v1.7) | 200 |
| DELETE | `/api/videos/:id` | Admin (v1.7) | 204 |
| POST | `/api/terminal/history` | Public (v1.8, rate-limit) | 204 |
| GET | `/api/terminal/history` | Admin (v1.8) | 200 |
| GET | `/api/terminal/history.csv` | Admin (v1.8) | 200 |
| DELETE | `/api/terminal/history` | Admin (v1.8) | 200 |
| GET | `/api/terminal/commands` | Optionnel (v1.6) | 200 |
| POST | `/api/terminal/commands` | Admin (v1.6) | 201 |
| PUT | `/api/terminal/commands/order` | Admin (v1.6) | 200 |
| PATCH | `/api/terminal/commands/:id` | Admin (v1.6) | 200 |
| DELETE | `/api/terminal/commands/:id` | Admin (v1.6) | 204 |
| GET | `/api/easter-eggs` | Optionnel (v1.10) | 200 |
| POST | `/api/easter-eggs` | Admin (v1.10) | 201 |
| PATCH | `/api/easter-eggs/:id` | Admin (v1.10) | 200 |
| DELETE | `/api/easter-eggs/:id` | Admin (v1.10) | 204 |
| POST | `/api/easter-eggs/:id/hits` | Public (v1.10, rate-limit) | 204 |
| DELETE | `/api/easter-eggs/:id/hits` | Admin (v1.10) | 200 |
| POST | `/api/visits` | Public (v1.10, rate-limit) | 201 / 204 |
| POST | `/api/visits/:visitId/end` | Public (v1.10, rate-limit) | 204 |
| GET | `/api/visits/summary` | Public (v1.10) | 200 |
| GET | `/api/visits` | Admin (v1.10) | 200 |
| GET | `/api/visits/stats` | Admin (v1.10) | 200 |
| GET | `/api/visits.csv` | Admin (v1.10) | 200 |
| DELETE | `/api/visits` | Admin (v1.10) | 200 |
| GET | `/api/places` | Optionnel (v1.11) | 200 |
| POST | `/api/places` | Admin (v1.11) | 201 |
| PUT | `/api/places/order` | Admin (v1.11) | 200 |
| PATCH | `/api/places/:id` | Admin (v1.11) | 200 |
| DELETE | `/api/places/:id` | Admin (v1.11) | 204 |
| GET | `/api/geo/search` | Public (v1.11, rate-limit) | 200 |
| POST | `/api/recommendations` | Public (v1.11, rate-limit, pot de miel) | 201 |
| GET | `/api/recommendations` | Optionnel (v1.11) | 200 |
| GET | `/api/recommendations/pending-count` | Admin (v1.11) | 200 |
| PUT | `/api/recommendations/order` | Admin (v1.11) | 200 |
| PATCH | `/api/recommendations/:id` | Admin (v1.11) | 200 |
| DELETE | `/api/recommendations/:id` | Admin (v1.11) | 204 |
| GET | `/api/hints` | Optionnel (v1.11) | 200 |
| POST | `/api/hints` | Admin (v1.11) | 201 |
| PATCH | `/api/hints/:id` | Admin (v1.11) | 200 |
| DELETE | `/api/hints/:id` | Admin (v1.11) | 204 |
| GET | `/api/assistant/qa` | Optionnel (v1.11) | 200 |
| POST | `/api/assistant/qa` | Admin (v1.11) | 201 |
| PUT | `/api/assistant/qa/order` | Admin (v1.11) | 200 |
| PATCH | `/api/assistant/qa/:id` | Admin (v1.11) | 200 |
| DELETE | `/api/assistant/qa/:id` | Admin (v1.11) | 204 |
| POST | `/api/visits/:visitId/events` | Public (v1.10, rate-limit) | 204 |
| POST | `/api/replays/:sessionId/chunks` | Public (v1.10, rate-limit) | 204 |
| GET | `/api/sessions` | Admin (v1.10) | 200 |
| GET | `/api/sessions/:sessionId` | Admin (v1.10) | 200 |
| GET | `/api/sessions/:sessionId/export` | Admin (v1.10) | 200 |
| DELETE | `/api/sessions/:sessionId` | Admin (v1.10) | 200 |
| GET | `/api/replays/:sessionId` | Admin (v1.10) | 200 |
| DELETE | `/api/replays/:sessionId` | Admin (v1.10) | 204 |
| GET | `/api/privacy/register` | Admin (v1.10) | 200 |
| GET | `/api/privacy/register.csv` | Admin (v1.10) | 200 |
| POST | `/api/visits/reset-total` | Admin (v1.12) | 200 |
| GET | `/api/pages` | Optionnel (v1.12) | 200 |
| GET | `/api/pages/:slug` | Optionnel (v1.12) | 200 |
| POST | `/api/pages` | Admin (v1.12) | 201 |
| PATCH | `/api/pages/:id` | Admin (v1.12) | 200 |
| DELETE | `/api/pages/:id` | Admin (v1.12) | 204 |
| GET | `/api/comics` | Optionnel (v1.12) | 200 |
| GET | `/api/comics/:slug` | Optionnel (v1.12) | 200 |
| POST | `/api/comics` | Admin (v1.12) | 201 |
| PUT | `/api/comics/order` | Admin (v1.12) | 200 |
| PATCH | `/api/comics/:id` | Admin (v1.12) | 200 |
| DELETE | `/api/comics/:id` | Admin (v1.12) | 204 |
| GET | `/api/connections` | Public (v1.12) | 200 |
| POST | `/api/connections` | Admin (v1.12) | 201 |
| PUT | `/api/connections/order` | Admin (v1.12) | 200 |
| PATCH | `/api/connections/:id` | Admin (v1.12) | 200 |
| DELETE | `/api/connections/:id` | Admin (v1.12) | 204 |
| GET | `/api/trash` | Optionnel (v1.12) | 200 |
| POST | `/api/trash` | Admin (v1.12) | 201 |
| PATCH | `/api/trash/:id` | Admin (v1.12) | 200 |
| DELETE | `/api/trash/:id` | Admin (v1.12) | 204 |
| POST | `/api/voice-messages` | Public (v1.12, rate-limit, multipart) | 201 |
| GET | `/api/voice-messages` | Admin (v1.12) | 200 |
| GET | `/api/voice-messages/unread-count` | Admin (v1.12) | 200 |
| GET | `/api/voice-messages/:id/audio` | Admin (v1.12) | 200/206 |
| PATCH | `/api/voice-messages/:id` | Admin (v1.12) | 200 |
| DELETE | `/api/voice-messages/:id` | Admin (v1.12) | 204 |

> Attention : projets et articles se **lisent** par `:slug` mais se **modifient/suppriment** par `:id` (le slug peut changer).
> (v1.10) `GET /api/visits/summary`, `GET /api/visits/stats` et `GET /api/visits.csv` sont déclarées **avant** toute route paramétrée de `/api/visits`.
> (v1.12) `PUT /api/comics/order`, `PUT /api/connections/order`, `POST /api/visits/reset-total` et `GET /api/voice-messages/unread-count` sont déclarées **avant** leurs routes paramétrées.
> Les routes `/api/prospects/stats`, `PUT /api/projects/order` et `PUT /api/terminal/commands/order`, `PUT /api/videos/order`, `PUT /api/tracks/order` doivent être déclarées **avant** leurs routes `/:id`.

---

## 1. Santé

### `GET /api/health` — Public

200 :
```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime": 1234,
  "timestamp": "2026-10-26T14:03:00.000Z",
  "db": "ok",
  "mail": "enabled"
}
```
- `version` = version du `server/package.json`. `uptime` = secondes entières depuis le démarrage.
- `mail` = `"enabled"` si `MAIL_ENABLED` ≠ `false` **et** `SMTP_HOST` **et** `MAIL_TO` non vides, sinon `"disabled"`.
- Si `SELECT 1` échoue : **503** avec le même objet mais `"status": "error"`, `"db": "error"`.

---

## 2. Authentification

### `POST /api/auth/login` — Public

Rate-limit : **5 tentatives / 15 min / IP** (les succès ne comptent pas) → `429 RATE_LIMITED`.

Requête :
```json
{ "email": "string, e-mail valide, max 254", "password": "string, 1..200" }
```

200 :
```json
{ "token": "eyJhbGciOi...", "expiresAt": "2026-10-27T02:03:00.000Z" }
```
Erreurs : `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS` (message unique : `"Identifiants incorrects."`, sans préciser lequel est faux), `429 RATE_LIMITED`.
- E-mail comparé sans tenir compte de la casse. Mot de passe comparé en temps constant (`bcrypt.compare`, ou `crypto.timingSafeEqual` pour le mode clair). Le hash est vérifié même si l'e-mail est faux (pas de fuite par le temps de réponse).

### `GET /api/auth/me` — Admin

200 :
```json
{ "authenticated": true, "email": "admin@ressane.fr", "role": "admin", "expiresAt": "2026-10-27T02:03:00.000Z" }
```
Erreur : `401 UNAUTHORIZED`. Le client l'appelle au démarrage pour valider un jeton stocké.

### `PATCH /api/auth/password` — Admin (v1.4)

Rate-limit `accountLimiter` : **5 échecs / 15 min / IP** (succès non comptés), partagé avec `PATCH /api/auth/account` → `429 RATE_LIMITED`.

Requête :
```ts
{ currentPassword: string; /* 1..200 */ newPassword: string; /* 12..200 caractères ET ≤ 72 octets UTF-8 */ }
```
Règles et erreurs (toutes en `400 VALIDATION_ERROR`, avec `details[].path`) :

| Cas | `path` | Message |
|---|---|---|
| `newPassword` < 12 caractères | `newPassword` | « Le mot de passe doit contenir au moins 12 caractères. » |
| `newPassword` > 200 caractères | `newPassword` | « Le mot de passe ne doit pas dépasser 200 caractères. » |
| `newPassword` > 72 octets en UTF-8 (limite de bcrypt, qui ignorerait silencieusement la suite) | `newPassword` | « Le mot de passe est trop long (72 caractères maximum, moins s'il contient des accents ou des emojis). » |
| `currentPassword` incorrect | `currentPassword` | « Mot de passe actuel incorrect. » |
| `newPassword` identique à l'actuel | `newPassword` | « Le nouveau mot de passe doit être différent de l'actuel. » |

- Un mauvais mot de passe actuel renvoie **400 et non 401** : côté client, un 401 sur une requête authentifiée déclenche la déconnexion automatique (PLAN §7.2) ; `401 UNAUTHORIZED` reste réservé au jeton absent/invalide.
- Vérification en temps constant (`bcrypt.compare`) ; nouveau hash bcrypt coût 12.
- Succès : `password_hash` remplacé, **`token_version` incrémenté** (tous les jetons existants, sur tous les appareils, deviennent invalides) et un **nouveau jeton** est renvoyé pour la session courante.

200 :
```json
{ "token": "eyJhbGciOi...", "expiresAt": "2026-10-27T02:03:00.000Z", "email": "admin@ressane.fr" }
```
Le client remplace immédiatement son jeton stocké par celui-ci.

### `PATCH /api/auth/account` — Admin (v1.4)

Même rate-limit que ci-dessus. Change l'e-mail de connexion.

Requête :
```ts
{ email: string; /* e-mail valide, max 254, stocké en minuscules */ currentPassword: string; /* 1..200 */ }
```
Erreurs `400 VALIDATION_ERROR` : e-mail invalide (`email`, « L'e-mail n'est pas valide. »), identique à l'actuel (`email`, « Le nouvel e-mail est identique à l'actuel. »), `currentPassword` incorrect (`currentPassword`, « Mot de passe actuel incorrect. »).
Succès : e-mail remplacé, `token_version` incrémenté, nouveau jeton (même forme que ci-dessus, avec le nouvel `email`). L'e-mail de destination des notifications (`MAIL_TO`) **n'est pas** modifié.

### `POST /api/auth/logout` — Admin (v1.9, audit S-03)

Corps vide. Incrémente `token_version` : **tous** les jetons admin émis jusque-là deviennent invalides (compte unique). **204**. Erreur `401`. Le client l'appelle au clic sur « Se déconnecter » puis efface le jeton local (même en cas d'échec réseau).

---

## 3. Projets

### Modèle

```ts
type Project = {
  id: number;
  slug: string;
  title: string;
  year: number | null;          // ex. 2026
  tagline: string;              // phrase courte, "" par défaut
  description: string;          // Markdown
  highlights: string[];         // puces
  stack: string[];              // technologies, ordre de saisie
  coverImage: string | null;    // URL http(s) ou chemin "/assets/..." ou "/uploads/..."
  gallery: string[];            // mêmes règles que coverImage
  demoUrl: string | null;
  repoUrl: string | null;
  featured: boolean;            // mis en avant
  published: boolean;           // false = visible seulement par l'admin
  order: number;                // ordre d'affichage (0 = premier)
  createdAt: string;
  updatedAt: string;
};
```

Règles de validation (corps de POST et PUT) :

| Champ | Règle |
|---|---|
| `title` | requis, 1..150 |
| `slug` | optionnel, 1..120, `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` ; défaut = `slugify(title)` (mêmes règles que le blog §4, suffixe `-2`… si généré et pris ; `409 SLUG_TAKEN` si fourni et pris par **un autre** projet) |
| `year` | entier 1990..2100, nullable, défaut `null` |
| `tagline` | 0..200, défaut `""` |
| `description` | 0..20000, défaut `""` |
| `highlights` | max 12 éléments, chacun 1..200, défaut `[]` |
| `stack` | max 20 éléments, chacun 1..40, doublons retirés, défaut `[]` |
| `coverImage` | URL http(s) ou chemin commençant par `/`, max 500, nullable, défaut `null` |
| `gallery` | max 12 éléments, mêmes règles que `coverImage`, défaut `[]` |
| `demoUrl`, `repoUrl` | URL http(s), max 500, nullable, défaut `null` |
| `featured` | booléen, défaut `false` |
| `published` | booléen, défaut `true` |

### `GET /api/projects` — Optionnel

Query : `featured=true` (seulement les projets mis en avant), `status` = `published` | `all` (défaut `published` ; **anonyme : forcé à `published`**).
Tri : `order ASC`, puis `id ASC`. Pas de pagination.

200 :
```json
{ "items": [ /* Project[] */ ] }
```

### `GET /api/projects/:slug` — Optionnel
200 : `Project`. `404 NOT_FOUND` si inexistant, ou non publié et appelant anonyme.

### `POST /api/projects` — Admin
Corps : voir tableau. `order` = (`order` max existant + 1), ou 0 si aucun projet.
201 : `Project`. Erreurs : `400`, `401`, `409 SLUG_TAKEN`.

### `PUT /api/projects/:id` — Admin
**Remplacement complet** : même schéma que POST ; tout champ optionnel omis reprend sa **valeur par défaut** (le client envoie donc toujours l'objet complet issu du formulaire). `order` n'est pas modifiable ici (voir `PUT /api/projects/order`). Si `slug` est omis, le slug actuel est **conservé** (pas de régénération).
200 : `Project`. Erreurs : `400`, `401`, `404`, `409 SLUG_TAKEN`.

### `PUT /api/projects/order` — Admin
Réordonne tous les projets en une transaction.
Requête :
```json
{ "ids": [3, 1, 2] }
```
`ids` doit contenir **exactement** tous les identifiants de projets existants, sans doublon (sinon `400 VALIDATION_ERROR`). Le projet `ids[i]` reçoit `order = i`.
200 : `{ "items": Project[] }` (tous les projets, nouvel ordre, y compris non publiés).

### `DELETE /api/projects/:id` — Admin
204. Erreurs : `401`, `404`. Les fichiers uploadés référencés ne sont **pas** supprimés.

---

## 3 bis. Upload de fichiers (images ; vidéos et PDF en v1.6)

### `POST /api/uploads` — Admin

- `Content-Type: multipart/form-data`, un seul champ fichier nommé **`file`**.
- Types acceptés (vérifiés par MIME, extension **et signature binaire** — octets magiques), avec une **limite de taille par famille** :

| Famille (`kind`) | MIME | Extensions | Signature vérifiée | Taille max |
|---|---|---|---|---|
| `image` | `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif` | `.jpg/.jpeg`, `.png`, `.webp`, `.gif`, `.avif` | octets magiques habituels | `UPLOAD_MAX_MB` (défaut 5 Mo) |
| `video` (v1.6) | `video/mp4`, `video/webm` | `.mp4`, `.webm` | MP4 : `ftyp` aux octets 4–7 ; WebM : `1A 45 DF A3` (EBML) aux octets 0–3 | `UPLOAD_VIDEO_MAX_MB` (défaut 50 Mo) |
| `audio` (v1.7.1) | `audio/mpeg`, `audio/mp4` (`audio/x-m4a`), `audio/aac`, `audio/ogg`, `audio/wav` (`audio/x-wav`, `audio/wave`), `audio/flac` (`audio/x-flac`) | `.mp3`, `.m4a`, `.aac`, `.ogg`/`.oga`, `.wav`, `.flac` | MP3 : `ID3` ou synchro de trame `FF Ex/Fx` ; M4A : `ftyp` aux octets 4–7 ; AAC (ADTS) : `FF F1`/`FF F9` ; OGG : `OggS` ; WAV : `RIFF`…`WAVE` (octets 8–11) ; FLAC : `fLaC` | `UPLOAD_AUDIO_MAX_MB` (défaut 20) |
| `pdf` (v1.6) | `application/pdf` | `.pdf` | `%PDF-` aux octets 0–4 | **10 Mo** (fixe) |

- **SVG refusé** (risque XSS) ; tout autre type → `415`.
- **(v1.9, audit S-05) GIF ré-encodé** par sharp (`animated: true`, métadonnées retirées ; `size` = taille après ré-encodage) ; GIF non décodable → `415` « Image illisible ou corrompue. ». Toujours sans variantes.
- **(v1.9) En-tête sur `/uploads/*`** (sauf PDF) : `Content-Security-Policy: default-src 'none'; sandbox`.
- La limite de multer est la plus grande des trois ; la limite propre à la famille est vérifiée après réception → `413` et fichier supprimé si dépassée.
- Stocké dans `UPLOAD_DIR` (défaut `server/uploads/`) sous un nom aléatoire `<uuid>.<ext>` (le nom d'origine n'est jamais utilisé comme chemin).

201 :
```json
{ "url": "/uploads/5f1c2b3a-....webp", "filename": "5f1c2b3a-....webp", "size": 183245, "mimeType": "image/webp", "kind": "image" }
```
(v1.6) `kind` ∈ `"image" | "video" | "pdf"` (v1.7.1 : `| "audio"`) ajouté ; (v1.8.1) `variants` (ci-dessous) ; les autres champs sont inchangés.
Erreurs : `400 VALIDATION_ERROR` (champ `file` absent), `401`, `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE` (type non accepté **ou** contenu dont la signature binaire ne correspond pas au type déclaré, ex. texte renommé en `.png` ; le fichier est alors supprimé, même message d'erreur).

L'`url` renvoyée est utilisable telle quelle dans `coverImage` / `gallery` / `coverImage` d'article. Les fichiers sont servis en statique par Express sur `GET /uploads/<fichier>` (en dev, Vite proxifie `/uploads` comme `/api`). Réponse avec `Cache-Control: public, max-age=31536000, immutable` (1 an) : un fichier n'est jamais réécrit sous le même nom (UUID), remplacer une image = nouvelle URL.

**(v1.8.1) Variantes d'images** (`kind: "image"` sauf GIF) :
- À l'upload, le serveur (sharp) **réécrit l'original** dans son format (orientation EXIF appliquée, **toutes les métadonnées retirées**) et génère 3 variantes **WebP** de largeur **480, 960, 1600 px** (jamais agrandies : si l'original est plus étroit, la variante garde la largeur d'origine). Image > 40 mégapixels → `400 VALIDATION_ERROR` (`path` `"file"`), fichier supprimé. Image (hors GIF) à signature valide mais non décodable par sharp → `415 UNSUPPORTED_MEDIA_TYPE` « Image illisible ou corrompue. », fichier supprimé. GIF : accepté tel quel, sans variantes.
- **Nommage (contrat)** : original `/uploads/<uuid>.<ext>` → `/uploads/<uuid>-w480.webp`, `/uploads/<uuid>-w960.webp`, `/uploads/<uuid>-w1600.webp`, servis comme tout `/uploads` (`Cache-Control: public, max-age=31536000, immutable`).
- Réponse d'upload : champ `variants: ImageVariants | null` (`null` pour GIF, vidéo, audio, PDF).
```ts
type ImageVariants = { w480: string; w960: string; w1600: string }; // URL
```
- **Objets exposés** : tout objet de premier niveau renvoyant des URL d'images (`Project`, `BlogPost`, `SiteSettings`, `Video`, `Track`) inclut `imageVariants: Record<string, ImageVariants>` — clé = URL `/uploads/…` telle qu'elle apparaît dans l'objet (`coverImage`, `gallery[]`, `avatarUrl`, `photoWidget.imageUrl`, `wallpaperImageUrl`, `wallpaperVideoPosterUrl`, `desktop.items[].iconUrl`, `desktop.shortcuts[].iconUrl`, `posterUrl`, `coverUrl`, image de couverture d'article). Seules les images `/uploads` ayant des variantes y figurent (`/assets/…`, `https://…`, GIF : absentes → le client utilise l'URL d'origine). `{}` si aucune.
- **Rattrapage** : `npm run images:backfill -w server` génère les variantes manquantes des fichiers existants de `UPLOAD_DIR` (idempotent, n'altère pas les originaux, journal du nombre traité/ignoré/en erreur).

**(v1.6) Requêtes `Range`** (lecture et avance rapide vidéo, PDF) : `GET /uploads/*` envoie `Accept-Ranges: bytes`, répond **`206 Partial Content`** avec `Content-Range` à une requête `Range: bytes=…` valide, **`416`** si hors limites, et `200` sans `Range`. `ETag` / `Last-Modified` conservés (comportement natif d'`express.static`). Les PDF sont servis avec `Content-Type: application/pdf` et `Content-Disposition: inline` (affichables dans une `<iframe>` de même origine). `X-Content-Type-Options: nosniff` sur tous les fichiers.

**(v1.9) CSP** : `frame-src 'self' https:` (Safari = navigateur ; `http:` refusé) ; `script-src` + **chemin exact** `https://platform.linkedin.com/badges/js/profile.js` (jamais `'unsafe-inline'` ni `'unsafe-eval'` ; pas de joker ajouté sans vérifier ce que le badge injecte). **(v1.9.1)** `script-src` + chemin exact **`https://badges.linkedin.com/profile`** (JSONP chargé par `profile.js`) ; `style-src` + **`https://static.licdn.com`**. Remplace les `frame-src` ci-dessous.
**(v1.9) Anti-cadrage** : l'application (HTML de la SPA, `/api/*`) envoie `frame-ancestors 'none'` + `X-Frame-Options: DENY` ; seuls `/uploads/*` et `/assets/*` envoient `frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN` (CV PDF et Aperçu en iframe). Ainsi l'iframe `allow-same-origin` de Safari ne peut jamais afficher le portfolio lui-même. **(v1.9.1, S-13)** Un fichier absent sous `/uploads/*` **ou `/assets/*`** → `404` JSON `NOT_FOUND`, **jamais** le fallback SPA (qui ne s'applique qu'hors `/api`, `/uploads` et `/assets`).

**(v1.6) CSP** : `media-src 'self' https:` (vidéos de fond) ; `frame-src 'self' https://www.youtube-nocookie.com` (PDF de même origine ; v1.8 lecteur YouTube de Safari ; v1.7.1 : `open.spotify.com` retiré). (v1.8.1) Polices auto-hébergées (`@fontsource`) : `style-src 'self' 'unsafe-inline'` et `font-src 'self' data:` — `fonts.googleapis.com` et `fonts.gstatic.com` **retirés**. Le reverse proxy de production doit accepter des corps de `UPLOAD_VIDEO_MAX_MB` sur `/api/uploads` (Nginx `client_max_body_size`).

---

## 4. Blog

### Modèles

```ts
type PostStatus = "draft" | "published";

type PostSummary = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string | null;   // URL absolue ou chemin absolu ("/assets/...")
  tags: string[];              // minuscules, triés par ordre de saisie
  status: PostStatus;
  publishedAt: string | null;  // ISO ; null si jamais publié
  readingTime: number;         // minutes, entier ≥ 1 = ceil(mots(content) / 200)
  createdAt: string;
  updatedAt: string;
};

type Post = PostSummary & {
  content: string;             // Markdown brut (le client le rend et l'assainit)
};
```

### `GET /api/blog/posts` — Optionnel

Query :
| Param | Type | Défaut | Règle |
|---|---|---|---|
| `page` | int ≥ 1 | 1 | |
| `limit` | int 1..50 | 10 | |
| `tag` | string | — | filtre exact (insensible à la casse) |
| `q` | string 1..100 | — | recherche `LIKE` dans `title` et `excerpt` |
| `status` | `published` \| `draft` \| `all` | `published` | **Anonyme : toujours forcé à `published`** (le paramètre est ignoré). |

Tri : `publishedAt DESC` puis `createdAt DESC` (les brouillons, `publishedAt = null`, en dernier).

200 : `Paginated<PostSummary>`.

### `GET /api/blog/posts/:slug` — Optionnel

200 : `Post`. `404 NOT_FOUND` si le slug n'existe pas **ou** si l'article est un brouillon et que l'appelant est anonyme.

### `GET /api/blog/tags` — Public

200 (articles publiés uniquement, tri `count DESC` puis `tag ASC`) :
```json
{ "items": [ { "tag": "react", "count": 3 }, { "tag": "node", "count": 1 } ] }
```

### `POST /api/blog/posts` — Admin

Requête :
```ts
{
  title: string;                 // requis, 1..200
  slug?: string;                 // 1..120, /^[a-z0-9]+(?:-[a-z0-9]+)*$/ ; défaut = slugify(title)
  excerpt?: string | null;       // 0..300 ; défaut/null = 200 premiers caractères du contenu sans Markdown, coupés au mot, + "…"
  content: string;               // requis, 1..100000 (Markdown)
  coverImage?: string | null;    // URL http(s) ou chemin commençant par "/", max 500
  tags?: string[];               // max 10 ; chacun 1..30, converti en minuscules, doublons retirés
  status?: PostStatus;           // défaut "draft"
  publishedAt?: string | null;   // ISO ; si status = "published" et absent → maintenant
}
```
- `slugify` : minuscules, suppression des accents (NFD), tout caractère non `[a-z0-9]` → `-`, tirets multiples fusionnés, tirets en bord retirés, tronqué à 120.
- Si le slug **fourni** existe déjà → `409 SLUG_TAKEN`. Si le slug **généré** existe déjà → suffixe `-2`, `-3`, … (pas d'erreur).

201 : `Post`. Erreurs : `400`, `401`, `409`.

### `PATCH /api/blog/posts/:id` — Admin

Requête : tous les champs du POST, tous optionnels (au moins un champ, sinon `400`).
- Passage à `status: "published"` alors que `publishedAt` est `null` → `publishedAt = maintenant`.
- Repassage en `draft` : `publishedAt` est **conservé**.
- `updatedAt` mis à jour à chaque PATCH.

200 : `Post`. Erreurs : `400`, `401`, `404`, `409 SLUG_TAKEN`.

### `DELETE /api/blog/posts/:id` — Admin

204 sans corps. Erreurs : `401`, `404`.

---

## 5. Contact

### Modèle

```ts
type ContactMessage = {
  id: number;
  name: string | null;   // v1.2 : facultatif (le formulaire V2 n'a pas de champ nom)
  email: string;
  subject: string;
  message: string;
  delivered: boolean;  // e-mail effectivement envoyé via SMTP
  read: boolean;
  createdAt: string;
};
```

### `POST /api/contact` — Public

Rate-limit : **5 envois / 10 min / IP** (comme PORTFOLIO-V2) → `429 RATE_LIMITED`.

Requête :
```ts
{
  subject: string;        // 2..100   — « Le sujet doit contenir au moins 2 caractères. »
  email: string;          // e-mail valide, max 254 — « L'e-mail est obligatoire. » / « L'e-mail n'est pas valide. »
  message: string;        // 10..2000 — « Le message doit contenir au moins 10 caractères. »
  name?: string | null;   // 0..100, facultatif (non affiché par le formulaire V2 ; "" → null)
  website?: string;       // POT DE MIEL : champ caché du formulaire, doit rester vide/absent
}
```
Comportement :
1. Validation (`400 VALIDATION_ERROR` sinon).
2. Si `website` non vide → **ne rien enregistrer ni envoyer**, répondre quand même `201 { "ok": true, "delivered": false }` (le robot spammeur ne doit rien remarquer).
3. Sinon : enregistrer en base **toujours**, puis tenter l'envoi SMTP si activé (vers `MAIL_TO`, `replyTo` = e-mail du visiteur, objet = `subject`, contenu HTML échappé selon le gabarit V2 décrit dans CONTENT.md §5). Un échec SMTP est journalisé, **jamais** renvoyé en 5xx.

201 :
```json
{ "ok": true, "delivered": true }
```
`delivered` = `false` si SMTP désactivé ou en échec.

### `GET /api/contact/messages` — Admin

Query : `page` (défaut 1), `limit` (1..100, défaut 20), `unread` (`true` → seulement non lus).
Tri : `createdAt DESC`. 200 : `Paginated<ContactMessage>`.

### `PATCH /api/contact/messages/:id` — Admin

Requête : `{ "read": boolean }` (requis). 200 : `ContactMessage`. Erreurs : `400`, `401`, `404`.

### `DELETE /api/contact/messages/:id` — Admin

204. Erreurs : `401`, `404`.

---

## 6. Prospection (CRM) — toutes routes Admin

### Modèle

```ts
type ProspectStatus = "new" | "contacted" | "meeting" | "proposal" | "won" | "lost";
// Libellés FR (côté client) : Nouveau, Contacté, RDV, Devis envoyé, Gagné, Perdu

type ProspectSource = "linkedin" | "email" | "phone" | "referral" | "website" | "contact_form" | "event" | "other";
// Libellés FR : LinkedIn, E-mail, Téléphone, Recommandation, Site web, Formulaire de contact, Événement, Autre

type Prospect = {
  id: number;
  name: string;                    // personne de contact
  company: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  source: ProspectSource;
  status: ProspectStatus;
  estimatedValue: number | null;   // montant estimé en euros (≥ 0, 2 décimales max)
  notes: string;                   // texte libre (Markdown accepté), "" par défaut
  nextFollowUp: string | null;     // "YYYY-MM-DD" date de relance
  lastContactedAt: string | null;  // "YYYY-MM-DD"
  createdAt: string;
  updatedAt: string;
};
```

Règles de validation (POST ; identiques en PATCH mais tout optionnel, au moins un champ) :

| Champ | Règle |
|---|---|
| `name` | requis, 1..120 |
| `company` | 0..120, nullable |
| `email` | e-mail valide, max 254, nullable |
| `phone` | 0..30, caractères `[0-9 +().-]`, nullable |
| `website` | URL http(s), max 500, nullable |
| `source` | enum, défaut `"other"` |
| `status` | enum, défaut `"new"` |
| `estimatedValue` | nombre 0..10 000 000, nullable |
| `notes` | 0..10000, défaut `""` |
| `nextFollowUp` | `YYYY-MM-DD` date réelle, nullable |
| `lastContactedAt` | `YYYY-MM-DD` date réelle, nullable |

### `GET /api/prospects`

Query :
| Param | Type | Défaut | Règle |
|---|---|---|---|
| `page` | int ≥ 1 | 1 | |
| `limit` | int 1..200 | 50 | |
| `status` | liste CSV d'enum | — | ex. `status=new,contacted` |
| `source` | enum | — | |
| `q` | string 1..100 | — | `LIKE` sur `name`, `company`, `email`, `notes` |
| `due` | `true` | — | `nextFollowUp <= aujourd'hui` **et** `status` ∉ {`won`,`lost`} |
| `sort` | `nextFollowUp` \| `updatedAt` \| `createdAt` \| `name` \| `estimatedValue` | `updatedAt` | |
| `order` | `asc` \| `desc` | `desc` (mais `asc` par défaut si `sort=nextFollowUp` ou `sort=name`) | Les `null` sont **toujours en dernier**. |

200 : `Paginated<Prospect>`.

### `GET /api/prospects/stats`

200 :
```json
{
  "total": 12,
  "byStatus": { "new": 3, "contacted": 4, "meeting": 1, "proposal": 2, "won": 1, "lost": 1 },
  "due": 2,
  "overdue": 1,
  "pipelineValue": 4500
}
```
- `byStatus` contient **toujours** les 6 clés (0 si vide).
- `due` = relances `<= aujourd'hui` hors `won`/`lost` ; `overdue` = relances `< aujourd'hui` hors `won`/`lost`.
- `pipelineValue` = somme des `estimatedValue` non nuls hors `won`/`lost`.

### `GET /api/prospects/:id`
200 : `Prospect`. `404`.

### `POST /api/prospects`
201 : `Prospect`. Erreurs : `400`, `401`.

### `PATCH /api/prospects/:id`
200 : `Prospect`. Erreurs : `400`, `401`, `404`. `updatedAt` mis à jour.

### `DELETE /api/prospects/:id`
204. Erreurs : `401`, `404`.

---

## 6 bis. Apparence et bureau configurables (v1.3, étendu en v1.5 et v1.6)

Réglages globaux uniques (une seule ligne en base, créée par migration avec les valeurs par défaut). Tout ce qui compose le bureau est modifiable depuis Admin > Apparence.

### Modèle

```ts
type PhotoWidgetSize = "small" | "medium" | "large";

type SiteSettings = {
  // Fond d'écran
  wallpaperMode: "scene" | "image" | "video"; // "scene" = scène animée ; "image" = image fixe ; v1.6 "video" = vidéo en boucle. (v1.3 : "three" ⇒ lu et renvoyé "scene")
  wallpaperScene: string;             // v1.5 — identifiant de scène animée, ^[a-z0-9-]{1,40}$ ; défaut "city-night"
  wallpaperImageUrl: string | null;   // "/uploads/...", "/assets/..." ou URL https ; requis si wallpaperMode = "image"
  wallpaperVideoUrl: string | null;   // v1.6 — MP4 ou WebM ("/uploads/...", "/assets/..." ou https) ; requis si wallpaperMode = "video" ; défaut null
  wallpaperVideoPosterUrl: string | null; // v1.6 — image affichée avant lecture / si autoplay impossible / reduced-motion ; facultatif ; défaut null

  // Photo de profil (À propos, CV, Contact, Messages, menu du logo…)
  avatarUrl: string | null;           // null = avatar par défaut du client (/assets/avatar.webp)

  // v1.6 — CV téléchargeable (app CV, Terminal, LinkedIn simulé) ; PDF remplaçable depuis l'admin
  cvUrl: string;                      // "/uploads/...", "/assets/..." ou https ; NON nullable ; défaut "/assets/CV-MESSIOUGHI-RESSANE.pdf"

  // v1.5 — widget photo, à gauche du bureau : photo UNIQUEMENT, sans texte
  photoWidget: {
    enabled: boolean;                 // défaut true
    imageUrl: string | null;          // null = avatarUrl, sinon avatar par défaut ; mêmes règles d'URL
    size: PhotoWidgetSize;            // défaut "medium"
  };

  // v1.5 — texte d'accueil discret, centré en haut du bureau
  headline: {
    enabled: boolean;                 // défaut true
    backdrop: "none" | "glass";       // v1.6 — "glass" = fond verre translucide derrière le texte (contraste) ; "none" = texte seul ; défaut "glass"
    title: string;                    // 1..80 ; défaut « Ressane Messioughi »
    subtitle: string | null;          // 0..160 ("" → null) ; défaut « Développeur Web Junior · React · Node.js · Express »
  };

  // v1.5 — autres widgets du bureau (objet extensible : chaque nouvelle clé = booléen, ajoutée par version mineure)
  widgets: {
    calendar: boolean;                // défaut true
  };

  // v1.9 — page LinkedIn de Safari (contenu fourni par Ressane, pré-rempli depuis le CV)
  linkedin: LinkedinProfile;

  // v1.8 — démarrage façon MS-DOS (1re visite, client)
  boot: {
    enabled: boolean;         // défaut true
    welcomeText: string;      // 1..80, défaut "Bienvenue"
    showAvatar: boolean;      // défaut true
    speed: number;            // 0.25..4, défaut 1 (multiplie la vitesse ; délai effectif = delayMs / speed)
    hiddenChance: number;     // entier 2..100, défaut 10 : une ligne hidden s'affiche avec une probabilité 1/hiddenChance
    lines: BootLine[];        // ≤ 500 ; défaut = CONTENT.md §10
  };

  // v1.10 — couleur d'accent de toute l'interface (boutons, sélections, liens, focus, curseurs, bascules)
  accentColor: AccentColor;           // défaut "orange"

  // v1.10 — bouton « Télécharger le CV (PDF) » (pointe toujours vers cvUrl)
  cvButton: {
    enabled: boolean;                 // défaut true ; false = ni bureau ni iOS (l'app CV et `cv download` restent)
    label: string;                    // 1..40, défaut "Télécharger le CV (PDF)"
    desktopPlacement: "headline" | "widget"; // défaut "headline" : sous le texte d'accueil ; "widget" = bouton autonome positionnable (id "widget:cv-download")
    ios: boolean;                     // défaut true : bouton sur l'écran d'accueil iOS
  };

  // v1.10 — widget public « Visiteurs » (§6 undecies)
  visitorWidget: {
    enabled: boolean;                 // défaut true : bureau (id "widget:visitors", positionnable via desktop.items)
    ios: boolean;                     // défaut true : écran d'accueil iOS
    showToday: boolean;               // défaut true : affiche « aujourd'hui » en plus du total
  };

  // v1.10 — mesure d'audience, parcours et replay (§6 undecies, §6 duodecies, §6 terdecies) ; information sans consentement
  analytics: {
    enabled: boolean;                 // défaut true ; false = beacons ignorés (204), widget masqué, aucun parcours ni replay
    retentionMonths: number;          // visites : entier 1..13, défaut 13
    historyRetentionDays: number;     // historique Terminal + événements de parcours : entier 7..90, défaut 90
    replayEnabled: boolean;           // défaut true
    replayRetentionDays: number;      // entier 7..90, défaut 30
    replayQuotaMb: number;            // entier 100..10000, défaut 1024 : quota global des replays (R-17)
  };

  // v1.10 — notification d'information (un seul bouton « OK ») et responsable de traitement
  privacy: {
    noticeText: string;               // 1..400 ; défaut CONTENT §11 — (v1.12) N'EST PLUS AFFICHÉ dans la notification (champ conservé, éditable, sert de version) 
    noticeVersion: number;            // lecture seule (ignoré en PATCH) : +1 à chaque changement de noticeText → notification réaffichée
    controllerName: string;           // 1..100, défaut "Ressane Messioughi"
    contactEmail: string | null;      // e-mail affiché (droits RGPD) ; null = formulaire de contact seulement
  };

  // v1.7 — disposition du bureau (Admin). Défaut { items: [], shortcuts: [] }
  desktop: {
    items: DesktopItem[];             // surcharges par id, ≤ 100
    shortcuts: DesktopShortcut[];     // raccourcis ajoutés par l'admin, ≤ 30
  };


  updatedAt: string;                  // ISO 8601
};
```

```ts
// v1.7
type DesktopItem = {
  id: string;                 // ^(app|widget|shortcut):[a-z0-9-]{1,40}$ — ids définis côté client (PLAN §1 sexies) ou "shortcut:<id>"
  x: number | null;           // position du coin haut-gauche en % de la zone du bureau, 0..100 ; null = position par défaut
  y: number | null;
  hidden: boolean;            // défaut false
  label: string | null;       // 1..40 ; null = libellé par défaut
  iconUrl: string | null;     // règle U ; null = icône par défaut
};
type DesktopShortcut = {
  id: string;                 // ^[a-z0-9-]{1,40}$, unique
  label: string;              // 1..40
  iconUrl: string | null;     // règle U ; null = icône générique selon l'action
  action:
    | { type: "open-app"; appId: string }                 // ^[a-z][a-z0-9-]{0,30}$
    | { type: "open-url"; url: string; inSafari: boolean } // https ; inSafari défaut false
    | { type: "open-file"; url: string };                 // règle U ; ouvert selon l'extension : PDF/image → Aperçu, MP4/WebM → QuickTime, sinon téléchargement
};
```
```ts
// v1.10
type AccentColor = "orange" | "blue" | "purple" | "pink" | "red" | "yellow" | "green" | "graphite";
```
```ts
// v1.8
type BootLine = {
  text: string;      // 0..200, NON trimé (comme print.lines)
  color: "default" | "gray" | "white" | "green" | "yellow" | "red" | "cyan" | "blue" | "magenta"; // défaut "default"
  delayMs: number;   // entier 0..2000, défaut 60 (attente avant la ligne)
  hidden: boolean;   // défaut false
};
```
```ts
// v1.9
type LinkedinProfile = {
  vanity: string;              // ^[a-z0-9-]{3,100}$, défaut "ressane-messioughi" → https://www.linkedin.com/in/<vanity>
  name: string;                // 1..100
  headline: string;            // 1..220
  location: string | null;     // 0..100
  connections: string | null;  // 0..20, texte libre affiché (ex. "500+")
  about: string;               // 0..2600
  bannerUrl: string | null;    // règle U (upload image)
  photoUrl: string | null;     // règle U ; null = avatarUrl
  experiences: { title: string; company: string; location: string | null; start: string; end: string | null; description: string }[]; // ≤ 30 ; title/company 1..100, location 0..100, start 1..20, end 0..20 (null = « aujourd'hui »), description 0..2000
  education: { school: string; degree: string; start: string | null; end: string | null; description: string }[]; // ≤ 20 ; school 1..150, degree 0..150, dates 0..20, description 0..2000
  skills: string[];            // ≤ 50, 1..80
  recommendations: { author: string; role: string; text: string }[]; // ≤ 20 ; author 1..100, role 0..150, text 1..3000
  showBadge: boolean;          // défaut true (badge officiel, chargé au clic — v1.10)
};
```
**Règle U** (URLs de fichiers) : `/uploads/…`, `/assets/…` ou `https://…`, max 500.

Valeurs par défaut (CONTENT.md §1 « Bureau ») :
```json
{
  "wallpaperMode": "scene", "wallpaperScene": "city-night", "wallpaperImageUrl": null,
  "wallpaperVideoUrl": null, "wallpaperVideoPosterUrl": null,
  "avatarUrl": null,
  "cvUrl": "/assets/CV-MESSIOUGHI-RESSANE.pdf",
  "photoWidget": { "enabled": true, "imageUrl": null, "size": "medium" },
  "headline": { "enabled": true, "backdrop": "glass", "title": "Ressane Messioughi", "subtitle": "Développeur Web Junior · React · Node.js · Express" },
  "widgets": { "calendar": true },
  "accentColor": "orange",
  "cvButton": { "enabled": true, "label": "Télécharger le CV (PDF)", "desktopPlacement": "headline", "ios": true },
  "visitorWidget": { "enabled": true, "ios": true, "showToday": true },
  "analytics": { "enabled": true, "retentionMonths": 13, "historyRetentionDays": 90, "replayEnabled": true, "replayRetentionDays": 30, "replayQuotaMb": 1024 },
  "privacy": { "noticeText": "/* CONTENT §11 */", "noticeVersion": 1, "controllerName": "Ressane Messioughi", "contactEmail": null },
  "desktop": { "items": [], "shortcuts": [] },
  "boot": { "enabled": true, "welcomeText": "Bienvenue", "showAvatar": true, "speed": 1, "hiddenChance": 10, "lines": [ /* CONTENT §10 */ ] },
  "linkedin": { /* CONTENT §12 */ }
}
```

**Scènes animées** : la **liste est définie côté client** (`client/src/wallpaper/scenes.ts` : `id`, libellé, aperçu). Le serveur ne valide que le format (`^[a-z0-9-]{1,40}$`). Un identifiant inconnu du client ⇒ le client affiche la scène par défaut `city-night` (jamais d'écran vide).

**Rétrocompatibilité v1.3** : la base existante contenant `wallpaperMode = "three"` est lue comme `"scene"` (migration ou conversion à la lecture, au choix du backend) ; `GET` ne renvoie **jamais** `"three"`. En `PATCH`, `"three"` reste accepté comme alias et stocké `"scene"`. Les champs v1.3 gardent nom, type et sens.

### `GET /api/settings` — Public

200 → `SiteSettings` **complet** (tous les champs, objets imbriqués compris, valeurs par défaut appliquées). Lu au démarrage du client.

### `PATCH /api/settings` — Admin

Corps : sous-ensemble de `{ wallpaperMode, wallpaperScene, wallpaperImageUrl, wallpaperVideoUrl, wallpaperVideoPosterUrl, avatarUrl, cvUrl, photoWidget, headline, widgets, desktop, boot, linkedin, accentColor, cvButton, visitorWidget, analytics, privacy }`. (v1.10) `cvButton`, `visitorWidget`, `analytics`, `privacy` : fusion par champ ; `privacy.noticeVersion` ignoré (incrémenté par le serveur si `noticeText` change) ; `privacy.contactEmail` e-mail valide ≤ 254 ou `null` ; `historyRetentionDays` et `replayRetentionDays` entiers 7..90 ; `replayQuotaMb` entier 100..10 000 (réduire → purge immédiate des plus anciens) ; `accentColor` hors liste → `400` (`path` `"accentColor"`) ; `cvButton.label` 1..40 ; `cvButton.desktopPlacement` ∈ `headline|widget` ; `analytics.retentionMonths` entier 1..13 (réduire une durée purge immédiatement les données plus anciennes concernées). (v1.9) `linkedin` : fusion par champ, tableaux remplacés entièrement. (v1.8) `boot` : fusion par champ ; `boot.lines` **remplacé entièrement** si fourni. (v1.7.1) Une clé `spotify` envoyée est ignorée (`strip`) et n'est plus renvoyée.

- **Fusion profonde à un niveau** : chaque objet imbriqué est fusionné champ par champ. Ex. `{ "photoWidget": { "size": "large" } }` ne modifie que `photoWidget.size` ; `enabled` et `imageUrl` restent inchangés. Sémantique PATCH du §0 dans les objets (`null` efface un champ nullable, champ omis inchangé).
- Corps vide `{}` → `400 VALIDATION_ERROR` selon la **convention commune des PATCH** : `message` « Données invalides. », `details: [{ path: "", message: "Au moins un champ à modifier est requis." }]`. Un objet imbriqué vide, ou vide après suppression des clés inconnues (`{ "headline": {} }`, `{ "widgets": { "meteo": true } }`) → `400`, même message, `path` = nom de l'objet. Un objet imbriqué à `null` (`{ "photoWidget": null }`) → `400` (les objets ne sont pas nullables).
- Types stricts : `enabled` et `widgets.*` booléens ; `size` ∈ `small|medium|large` ; `wallpaperScene` selon la regex ; `headline.title` 1..80 (non nullable), `headline.subtitle` 0..160 ou `null`. Clé inconnue dans `widgets` → ignorée (zod `strip`).
- URLs (`wallpaperImageUrl`, `wallpaperVideoUrl`, `wallpaperVideoPosterUrl`, `avatarUrl`, `cvUrl`, `photoWidget.imageUrl`) : chemin `/uploads/…` ou `/assets/…`, ou URL `https://` (max 500 caractères). Sinon `400 VALIDATION_ERROR`. Le serveur ne vérifie **pas** le type du fichier pointé (le client n'envoie que des URL issues d'un upload du bon `kind`).
- (v1.6) `cvUrl` n'est pas nullable : `null` ou `""` → `400`. Pour revenir au CV par défaut, envoyer `"/assets/CV-MESSIOUGHI-RESSANE.pdf"`.
- (v1.6) `headline.backdrop` ∈ `none|glass`, sinon `400` (`path` `"headline.backdrop"`).
- (v1.10) **Accent (client)** : chaque preset définit des jetons CSS (`--accent`, `--accent-fill`, `--accent-on-fill`, `--accent-text`) en clair et en sombre (valeurs : PLAN §1 octies), tous **conformes WCAG AA** : texte sur bouton plein ≥ 4.5:1, texte/lien accent sur fond de fenêtre ≥ 4.5:1, anneau de focus ≥ 3:1. Appliqué sans rechargement après `PATCH` ; valeur inconnue côté client → `orange`.
- (v1.10) **Bouton CV (client)** : `<a href={cvUrl} download>` (même origine) ou nouvel onglet si `cvUrl` est en `https://` d'une autre origine ; `desktopPlacement = "headline"` avec `headline.enabled = false` → affiché comme `"widget"`. L'app CV montre toujours ce bouton (même libellé).
- Après fusion avec l'état actuel, `wallpaperMode = "image"` avec `wallpaperImageUrl = null` → `400 VALIDATION_ERROR` (champ `wallpaperImageUrl`, « Choisissez une image de fond d'écran. »). (v1.6) De même, `wallpaperMode = "video"` avec `wallpaperVideoUrl = null` → `400` (champ `wallpaperVideoUrl`, « Choisissez une vidéo de fond d'écran. »). Changer de mode ne vide jamais les URL des autres modes.
- (v1.6) **Affichage vidéo (client)** : `<video autoplay muted loop playsinline>` avec `poster` ; si `prefers-reduced-motion`, ou si la lecture échoue, afficher le poster (à défaut la scène par défaut) ; vidéo en pause quand l'onglet est masqué.
- `details[].path` utilise le chemin complet (ex. `"headline.title"`, `"photoWidget.size"`, `"desktop.items.3.x"`).
- (v1.7) **`desktop.items`** : **fusion par `id`** — chaque élément envoyé est fusionné champ par champ avec l'élément de même `id` (créé avec les défauts s'il n'existe pas ; `null` = retour au défaut du champ) ; les ids absents du corps sont inchangés. `{ "id": "…", "reset": true }` supprime la surcharge. Doublon d'`id` dans le corps → `400`. Au-delà de 100 éléments après fusion → `400`.
- (v1.7) **`desktop.shortcuts`** : **remplacement complet** de la liste si fournie (≤ 30, `id` uniques sinon `400`). Supprimer un raccourci supprime aussi la surcharge `shortcut:<id>`.
- (v1.7) Les déplacements d'icônes par un **visiteur** sont purement client, en mémoire (ni API ni `localStorage`) : rechargement = disposition de l'admin.
- Les images, vidéos et PDF s'envoient d'abord via `POST /api/uploads` (§3 bis), puis leur `url` est passée ici. Remplacer un fichier ne supprime pas l'ancien.

200 → `SiteSettings` complet mis à jour. Erreurs : `400`, `401`.

---

## 6 ter. Chat — discussion en direct (v1.4)

Inspiré du ChatWidget de PORTFOLIO-V2, **sans bot** (décision utilisateur) : chat direct. Le **premier message** du visiteur **crée la conversation** côté serveur (`POST /api/chat/conversations` avec `message`). Le visiteur écrit, l'admin répond depuis Admin > Chat, chacun reçoit les messages par **polling HTTP** (pas de WebSocket). Le PORTFOLIO-V2 n'avait pas de back-end de chat dans ce dépôt (il appelait l'ancien CMS) : les routes ci-dessous sont nouvelles.

### Modèles

```ts
type ChatSender = "visitor" | "admin";

type ChatMessage = {
  id: number;              // entier auto-incrémenté, croissant dans toute la base : sert de curseur `after`
  conversationId: string;  // UUID de la conversation
  sender: ChatSender;
  text: string;            // texte brut (jamais interprété comme HTML/Markdown côté client)
  createdAt: string;       // ISO 8601
};

type ChatConversationStatus = "open" | "closed";

// Vue visiteur
type ChatConversationPublic = {
  id: string;              // UUID v4 généré par le SERVEUR (jamais choisi par le client)
  status: ChatConversationStatus;
  createdAt: string;
};

// Vue admin (liste et détail)
type ChatConversationSummary = {
  id: string;                       // UUID
  name: string | null;              // facultatif, saisi par le visiteur
  email: string | null;             // facultatif, saisi par le visiteur
  status: ChatConversationStatus;
  createdAt: string;
  lastMessageAt: string;            // = createdAt tant qu'aucun message
  lastMessagePreview: string | null; // 120 premiers caractères du dernier message
  lastMessageSender: ChatSender | null;
  unreadCount: number;              // messages visiteur non lus par l'admin
  visitorLastSeenAt: string | null; // dernier ping de présence du visiteur
  visitorOnline: boolean;           // visitorLastSeenAt < 30 s
};
```

### Identifiant et jeton visiteur

- L'identifiant de conversation est un **UUID v4 généré par le serveur** à la création. Dans les routes, un `:id` qui n'est pas un UUID valide → `404 NOT_FOUND` (exception à la règle des `:id` entiers du §0).
- À la création, le serveur génère un **`visitorToken` secret** (32 octets aléatoires, base64url) ; il n'est renvoyé **qu'une fois** et seul son **hash SHA-256** est stocké. Comparaison en temps constant.
- Le client le conserve en `localStorage` (clé `chat_session` = `{ id, token }`) et l'envoie dans l'en-tête **`X-Chat-Token`** sur les routes visiteur, avec `auth: false` (jamais de `Authorization` admin sur ces routes).
- Jeton absent, faux, ou conversation inexistante/supprimée → **`404 NOT_FOUND`** (pas de 401 : ne révèle pas l'existence de la conversation et ne déclenche pas la déconnexion admin côté client). Le client oublie alors `chat_session` et affiche une conversation vide (le prochain envoi en recrée une).

### `POST /api/chat/conversations` — Public

Rate-limit `chatStartLimiter` : **3 / 30 min / IP** → `429`.

Requête :
```ts
{
  name?: string | null;    // 1..80 ("" → null)
  email?: string | null;   // e-mail valide, max 254 ("" → null) — « L'e-mail n'est pas valide. »
  message?: string;        // 1..2000 : premier message du visiteur (le client l'envoie toujours ; facultatif dans le contrat)
  website?: string;        // POT DE MIEL : doit rester vide/absent
}
```
Comportement :
1. Validation (`400 VALIDATION_ERROR`).
2. `website` non vide → **rien n'est enregistré ni envoyé** ; réponse `201` de même forme avec un UUID et un jeton factices (les appels suivants renverront 404, le robot spammeur ne remarque rien).
3. Sinon : création (`status: "open"`), enregistrement de `message` s'il est fourni, puis **notification e-mail** (voir ci-dessous).

**Notification e-mail à `MAIL_TO`** (si l'envoi est actif, même transport que §5) : à la création **et** à chaque nouveau message visiteur, **au plus 1 e-mail / 15 min / conversation** (horodatage `notified_at`). Objet « Nouvelle discussion sur le portfolio » (création) ou « Nouveau message sur le chat du portfolio » ; contenu échappé (nom, e-mail, message ou « Le visiteur souhaite discuter avec vous. », date) ; `replyTo` = e-mail du visiteur s'il est fourni. Un échec SMTP est journalisé, jamais renvoyé.

201 :
```ts
{ conversation: ChatConversationPublic; visitorToken: string; messages: ChatMessage[] /* 0 ou 1 */ }
```

### `GET /api/chat/conversations/:id/messages` — Visiteur (`X-Chat-Token`)

Query : `after` (entier ≥ 0, défaut 0) → messages d'`id > after`, ordre croissant, **100 max** (s'il y en a plus, le client rappelle avec le dernier `id`).

200 :
```ts
{ status: ChatConversationStatus; messages: ChatMessage[] }
```
Contient les messages des deux côtés : le client dédoublonne par `id` (il a déjà affiché les siens via la réponse du POST).

**Polling recommandé** : toutes les **4 s** quand la fenêtre de chat est ouverte et l'onglet visible ; **20 s** quand la fenêtre est réduite/fermée mais la conversation ouverte (badge de non-lus) ; **arrêt** quand l'onglet est masqué (`document.hidden`) ou que `status = "closed"`. Une seule requête en vol à la fois (pas de chevauchement).

### `POST /api/chat/conversations/:id/messages` — Visiteur (`X-Chat-Token`)

Rate-limit `chatMessageLimiter` : **20 / min / IP** → `429`.

Requête : `{ text: string /* 1..2000 */ }` — « Le message ne peut pas être vide. » / « Le message ne doit pas dépasser 2000 caractères. »
201 → `ChatMessage`. Erreurs : `400`, `404` (jeton), `409 CONVERSATION_CLOSED` (« Cette discussion est terminée. »), `429`. Peut déclencher la notification e-mail (au plus 1 / 15 min / conversation).

### `POST /api/chat/conversations/:id/ping` — Visiteur (`X-Chat-Token`)

Présence : le client l'appelle **toutes les 10 à 15 s tant que le widget ou l'app Messages est ouvert** (et l'onglet visible). Met à jour `visitorLastSeenAt` ; l'admin voit « en ligne » si `< 30 s`. Corps vide. **204**. Erreur `404` (jeton). Soumis à `chatPollLimiter`.

### `GET /api/chat/inbox` — Admin

Query : `status` (`open` | `closed` | `all`, défaut `all`), `page`, `limit` (défaut 50, max 100).
Tri : **conversations avec non-lus d'abord**, puis `lastMessageAt` décroissant.

200 :
```ts
Paginated<ChatConversationSummary> & { unreadTotal: number /* non-lus, toutes conversations */ }
```
`unreadTotal` alimente le badge de l'icône Admin / de la section Chat.

### `GET /api/chat/inbox/:id` — Admin

Query : `after` (défaut 0) → comme côté visiteur, 100 messages max par appel.
200 → `{ conversation: ChatConversationSummary; messages: ChatMessage[] }`. Erreur `404`. **Ne marque pas** comme lu (voir PATCH).

### `POST /api/chat/inbox/:id/messages` — Admin

Requête : `{ text: string /* 1..2000 */ }`. 201 → `ChatMessage` (`sender: "admin"`). Marque aussi la conversation comme lue. Erreurs : `400`, `404`, `409 CONVERSATION_CLOSED` (rouvrir d'abord via PATCH).

### `PATCH /api/chat/inbox/:id` — Admin

Requête : sous-ensemble de `{ status: "open" | "closed"; read: true }` (`read: true` = tous les messages visiteur de la conversation passent en lus). 200 → `ChatConversationSummary`. Erreurs : `400`, `404`.

### `DELETE /api/chat/inbox/:id` — Admin

Supprime la conversation et ses messages. 204. Erreur `404`.

**Polling admin recommandé** : liste toutes les **10 s** quand la section Chat est affichée (sinon `unreadTotal` toutes les **30 s** pour le badge) ; conversation ouverte toutes les **4 s** avec `after`. Même règles d'arrêt (onglet masqué, une requête en vol).

Les routes de lecture/présence du chat (`GET /api/chat/conversations/:id/messages`, `POST …/ping`, `GET /api/chat/inbox*`) sont **exclues du limiteur global** et soumises à `chatPollLimiter` (**60 / min / IP**), sinon un polling de 4 s épuiserait les 300 requêtes globales. Les polls recommandés (4 s + ping 10–15 s ≈ 20 / min) restent largement dessous.

---

## 6 quater. Terminal — commandes déclaratives (v1.6)

L'app **Terminal** du bureau exécute des commandes **créées par l'admin**. **Aucune exécution côté serveur** (pas de shell, pas d'`eval`, pas de code utilisateur) : une commande est une **donnée** décrivant une action que le client interprète.

### Modèle

```ts
type TerminalAction =
  | { type: "print"; lines: string[] }                       // texte affiché, petite syntaxe de couleurs (ci-dessous)
  | { type: "open-app"; appId: string }                      // ouvre une app du bureau (ex. "projects", "cv", "contact")
  | { type: "open-url"; url: string; inSafari: boolean }     // https ; v1.7 inSafari (défaut false) = Safari interne, sinon nouvel onglet
  | { type: "system"; op: "fullscreen" | "login" | "logout" | "theme-toggle" | "lock" } // v1.7 — client uniquement
  | { type: "effect"; effect: "confetti" | "matrix" | "shake" | "invert" | "rainbow" | "crt" | "party"; durationMs?: number } // v1.7.2 — client uniquement
  | { type: "music"; op: "play" | "pause" | "toggle" | "next" | "prev" | "stop"; track?: string } // v1.8 — client uniquement
  | { type: "rain"; style: "confetti" | "emoji"; emoji: string[]; durationMs: number }  // v1.10 — pluie ; emoji 0..10 (1..8 caractères chacun), requis ≥ 1 si style "emoji" ; durationMs 500..15000
  | { type: "notify"; title: string; body: string; iconUrl: string | null; durationMs: number } // v1.10 — notification macOS ; title 1..60, body 0..200, iconUrl /uploads/ ou /assets/ SEULEMENT (R-05), durationMs 2000..15000 (défaut 5000)
  | { type: "wallpaper"; mode: "scene" | "image" | "video"; scene: string | null; url: string | null; durationMs: number | null } // v1.10 — fond TEMPORAIRE (client, jamais enregistré) ; scene requis si "scene", url /uploads/ ou /assets/ SEULEMENT (R-05) si "image"/"video" ; durationMs 1000..600000, null = jusqu'au rechargement
  | { type: "sound"; url: string; volume: number }           // v1.10 — son (upload kind "audio", /uploads/ ou /assets/ SEULEMENT, R-05) ; volume 0..1 (défaut 1)
  | { type: "splash"; title: string; text: string; theme: "dark" | "light" | "accent"; durationMs: number | null } // v1.10 — message plein écran ; title 1..80, text 0..500, durationMs 1000..30000, null = fermeture au clic/Échap
  | { type: "sequence"; steps: TerminalLeafAction[] };      // 1..10 actions exécutées dans l'ordre, SANS imbrication

type TerminalLeafAction = Exclude<TerminalAction, { type: "sequence" }>;

type TerminalCommand = {
  id: number;
  name: string;            // v1.7 : 1 ou 2 mots, ^[a-z][a-z0-9-]{0,30}( [a-z0-9][a-z0-9-]{0,30})?$ (un seul espace interne), unique
  aliases: string[];       // 0..5, même regex, uniques (entre elles, et vs noms/alias des autres commandes)
  description: string;     // 0..200 (affichée par `help`), défaut ""
  action: TerminalAction;
  enabled: boolean;        // défaut true ; false = invisible du public
  hidden: boolean;         // v1.7.2 — défaut false ; true = absente de help, ls et Tab, mais exécutable si tapée (easter egg)
  trigger: string[] | null; // v1.7.2 — défaut null ; séquence de touches secrète (voir règles)
  order: number;           // ordre d'affichage dans `help` (0 = premier)
  createdAt: string;
  updatedAt: string;
};
```

Règles de validation (POST ; en PATCH tout est optionnel, au moins un champ, `action` **remplacée entièrement**, jamais fusionnée) :

| Champ | Règle |
|---|---|
| `name` | requis, `^[a-z][a-z0-9-]{0,30}( [a-z0-9][a-z0-9-]{0,30})?$` (v1.7 : 1 ou 2 mots, espaces multiples normalisés en un seul **avant** validation ; le client met la saisie en minuscules) ; **nom réservé → `400`** (« Nom réservé à une commande intégrée. ») ; déjà pris (nom **ou** alias d'une autre commande) → **`409 COMMAND_TAKEN`** |
| `aliases` | 0..5 éléments, même regex ; doublons retirés ; alias = `name` → retiré ; alias réservé → `400` (`path` `"aliases.<i>"`) ; alias pris par une autre commande → `409 COMMAND_TAKEN` |
| `description` | 0..200, défaut `""` |
| `action.type` | `print` \| `open-app` \| `open-url` \| `sequence`, sinon `400` (union discriminée zod) |
| `print.lines` | 1..200 éléments, chacun 0..500 caractères (ligne vide autorisée) ; total ≤ 20 000 caractères. (v1.6.1) Lignes **stockées et renvoyées telles quelles, sans `trim()`** (indentation et alignement conservés, exception au §0) |
| `open-app.appId` | `^[a-z][a-z0-9-]{0,30}$` (format seulement ; app inconnue ⇒ le Terminal affiche `commande : application introuvable`). Apps connues (v1.7, indicatif) : `projects`, `cv`, `blog`, `messages`, `contact`, `about`, `login`, `admin`, `terminal`, `safari`, `quicktime`, **`snake`, `chess`, `tetris`** (jeux, purement client), **`music`** (v1.7.1, remplace `spotify`) |
| `open-url.url` | URL **`https://`** uniquement, max 500 ; (v1.7) `inSafari` booléen, défaut `false` (absent dans une commande existante = `false`) |
| `system.op` | (v1.7) `fullscreen` (bascule le plein écran du navigateur), `login` (ouvre la connexion admin), `logout`, `theme-toggle` (clair/sombre), `lock` (écran verrouillé décoratif, déverrouillage par clic/touche, sans mot de passe) ; autre valeur → `400`. **Exécuté uniquement par le client** |
| `sequence.steps` | 1..10 actions `print` / `open-app` / `open-url` / `system` / `effect` / `music` / (v1.10) `rain` / `notify` / `wallpaper` / `sound` / `splash` ; une `sequence` dans `steps` → `400` |
| (v1.10) `rain`, `notify`, `wallpaper`, `sound`, `splash` | Actions **partagées** avec les easter eggs (§6 decies), autorisées aussi dans les commandes Terminal ; **client uniquement** ; textes affichés comme texte (jamais `innerHTML`) ; `prefers-reduced-motion` : `rain` atténuée, `wallpaper` vidéo → poster/image ; `sound` : échec de lecture (pas de geste utilisateur) ignoré silencieusement. Schéma zod **unique** (`schemas/actions.ts`) pour les deux modèles |
| `enabled` | booléen, défaut `true` |
| `hidden` | (v1.7.2) booléen, défaut `false` |
| `trigger` | (v1.7.2) `null` ou 2..16 touches, chacune `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`, une lettre `a`–`z` (minuscule) ou un chiffre `0`–`9` ; même séquence qu'une autre commande → `409 COMMAND_TAKEN` (`path` `"trigger"`) |
| `music` | (v1.8) `op` dans la liste ; `track` facultatif, 1..120, jetons `{args}` `{1}` `{2}` admis. Client : lecteur audio **global** en arrière-plan (sans ouvrir Musique), notification « ♪ Titre — Artiste » ; `track` résolu sur les pistes publiées (§6 septies) par recherche insensible à la casse et aux accents sur le titre puis l'artiste, sinon par id numérique ; aucune correspondance → `Aucun morceau trouvé : <track>` ; `play` sans `track` reprend, ou lance la 1re piste |
| `effect` | (v1.7.2) `effect` dans la liste ; `durationMs` entier 500..15000, défaut côté client 3000 ; autorisé dans `sequence` |

- **Commandes intégrées (client, non modifiables)** : `help`, `clear`, `whoami`, `ls`, `history`, `man` (v1.7.3), **`cv download`** (v1.10 : télécharge `cvUrl` comme le bouton CV et affiche « Téléchargement du CV… » ; une commande admin existante nommée ou aliasée `cv download` est renommée `cv download-old` par migration ; `cv` seul reste une commande admin). Réservation sur le **nom complet** (`man page` reste autorisé). Ces noms sont **réservés** côté serveur (liste exportée par le schéma ; l'étendre = version mineure du contrat). Les intégrées priment toujours sur les commandes de l'admin.
- **Arguments (v1.7.2, client)** : les mots tapés après le nom résolu sont les arguments. Jetons `{args}` (tous, séparés par un espace), `{1}`, `{2}` remplacés dans `print.lines` (texte brut) et `open-url.url` (**`encodeURIComponent`**, sauf jeton placé juste après `https://`, inséré tel quel comme hôte/chemin). Le résultat doit être une URL `https:` valide, sinon le Terminal affiche une erreur. Jeton présent sans argument → `usage : <nom> <argument>`. Serveur : valide `url` après remplacement des jetons par `x` (doit rester une URL `https://`).
- **Effets (v1.7.2, client)** : superposition plein écran non bloquante ; `prefers-reduced-motion` → effet remplacé par une version atténuée (fondu court) ou ignoré.
- **Déclencheur (v1.7.2, client)** : écoute globale `keydown` sur le bureau, tampon des 16 dernières touches ; ignoré si le focus est dans un champ (`input`, `textarea`, `select`, `contenteditable`) ; séquence reconnue → la commande s'exécute sans ouvrir le Terminal (commandes `enabled` seulement).
- **`GET` public** : renvoie aussi les commandes `hidden` (nécessaires à l'exécution) ; le client ne les affiche jamais.
- **Résolution (client, v1.7)** : saisie normalisée (minuscules, espaces multiples → un) ; on cherche d'abord une commande (intégrée, puis nom/alias) égale aux **deux premiers mots**, sinon au **premier mot** ; le reste est ignoré.
- **Syntaxe de couleurs de `print`** : `{couleur}texte{/}`, couleurs `green`, `red`, `yellow`, `blue`, `magenta`, `cyan`, `white`, `gray`, plus `{bold}`. Pas d'imbrication ; une balise inconnue ou non fermée est affichée **telle quelle**. Le client rend le texte comme **texte** (jamais `innerHTML`) ; les URL `https://` d'une ligne peuvent être rendues cliquables (`rel="noopener noreferrer"`). Le serveur stocke les lignes sans les interpréter.
- **Nombre max** : 100 commandes (au-delà → `400`, `path` `""`, « Nombre maximal de commandes atteint. »).
- **Seed** : si la table est vide, commandes par défaut de CONTENT.md §9 (y compris en production). (v1.7) Les commandes v1.7 du §9 sont ajoutées **une seule fois** sur une base existante par migration (insertion ignorée si le nom ou un alias existe déjà).

### `GET /api/terminal/commands` — Optionnel

Query : `status` = `enabled` | `all` (défaut `enabled` ; **anonyme : forcé à `enabled`**). Tri `order ASC, id ASC`. Pas de pagination.
200 : `{ "items": TerminalCommand[] }`.

### `POST /api/terminal/commands` — Admin
`order` = max + 1 (0 si vide). 201 : `TerminalCommand`. Erreurs : `400`, `401`, `409 COMMAND_TAKEN`.

### `PATCH /api/terminal/commands/:id` — Admin
Partiel (convention commune des PATCH, §0) ; mêmes règles ; l'unicité ignore la commande elle-même. 200 : `TerminalCommand`. Erreurs : `400`, `401`, `404`, `409`.

### `PUT /api/terminal/commands/order` — Admin
`{ "ids": number[] }` = **exactement** tous les ids existants, sans doublon (sinon `400`) ; transaction ; `ids[i]` reçoit `order = i`. 200 : `{ "items": TerminalCommand[] }` (toutes, y compris désactivées).

### `DELETE /api/terminal/commands/:id` — Admin
204. Erreurs : `401`, `404`.

---

## 6 quinquies. GitHub (Safari interne) — v1.7

GitHub et LinkedIn refusent les iframes : l'app **Safari** affiche des pages construites par le portfolio. GitHub = cette route (vraie API publique) ; LinkedIn = contenu du CV (client, aucun appel). **Jamais de formulaire de connexion ni de saisie d'identifiants** dans ces pages.

### `GET /api/github/profile` — Public

Le serveur appelle `GET https://api.github.com/users/{GITHUB_USERNAME}` et `…/users/{u}/repos?per_page=100&sort=pushed&type=owner` (`User-Agent: ressane-portfolio`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Authorization: Bearer <GITHUB_TOKEN>` seulement si défini ; délai 8 s).

```ts
type GithubProfile = {
  user: { login: string; name: string | null; avatarUrl: string; bio: string | null; htmlUrl: string;
          blog: string | null; location: string | null; company: string | null;
          followers: number; following: number; publicRepos: number; createdAt: string };
  repos: { name: string; fullName: string; description: string | null; htmlUrl: string; homepage: string | null;
           language: string | null; stars: number; forks: number; topics: string[];
           fork: boolean; archived: boolean; pushedAt: string | null; updatedAt: string }[]; // non-forks d'abord, puis stars DESC, pushedAt DESC
  fetchedAt: string;
  stale: boolean;   // true = GitHub en échec, ancien cache servi
};
```
- Cache mémoire **1 h** ; requêtes simultanées = un seul appel amont ; échec mémorisé 5 min. Échec GitHub : ancien cache + `stale: true`, sinon **`502 UPSTREAM_UNAVAILABLE`**. `GITHUB_USERNAME` absent ou utilisateur inconnu → `404`. `Cache-Control: public, max-age=300`. Seuls les champs ci-dessus (jamais le jeton ni la réponse brute). Limiteur global.

**(v1.9, audit S-04) iframe YouTube** : `sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"`, `allow="autoplay; encrypted-media; picture-in-picture; fullscreen"`.

**(v1.10) YouTube = click-to-load** : vignette locale + bouton « Lire la vidéo (YouTube) » ; l'iframe `youtube-nocookie.com` n'est créée qu'au clic, pour la vidéo cliquée. Plus aucune dépendance au consentement.

**(v1.9) Safari = navigateur** : voir §6 nonies ; les pages spéciales GitHub, LinkedIn et YouTube ci-dessous restent prioritaires.

**Safari (client)** : barre d'adresse = URL réelle (`https://github.com/<login>`, `https://linkedin.com/in/ressane-messioughi`) ; bouton « Ouvrir sur github.com » / « Ouvrir sur linkedin.com » (nouvel onglet, `noopener noreferrer`) ; autre URL (ex. `open-url` + `inSafari`) → page « Ce site ne peut pas être affiché dans le portfolio » + bouton « Ouvrir dans un nouvel onglet » (v1.7.2) ; jamais d'iframe de site tiers. **(v1.8) YouTube** : `youtube.com/watch?v=<id>`, `youtu.be/<id>`, `youtube.com/shorts/<id>` (`<id>` = `[A-Za-z0-9_-]{11}`), ainsi que `youtube.com/results?search_query=<une de ces URL>` → page vidéo avec l'iframe `https://www.youtube-nocookie.com/embed/<id>` ; sans consentement accepté → vignette « Cliquer pour charger la vidéo (YouTube) » (aucune requête vers YouTube avant le clic) ; autres pages YouTube → « Ce site ne peut pas être affiché dans le portfolio ». Pas de logos officiels.

---

## 6 sexies. Vidéos — QuickTime Player (v1.7)

```ts
type Video = {
  id: number;
  title: string;            // 1..120
  url: string;              // règle U (§6 bis) — MP4/WebM, lu via Range (§3 bis)
  posterUrl: string | null; // règle U
  published: boolean;       // défaut true
  order: number;
  createdAt: string; updatedAt: string;
};
```
- `GET /api/videos` — Optionnel : `status` = `published` | `all` (anonyme forcé à `published`), tri `order, id`. 200 `{ items: Video[] }`.
- `POST /api/videos` — Admin : 201 `Video` (`order` = max + 1). `PATCH /api/videos/:id` — Admin : partiel (convention §0), 200. `PUT /api/videos/order` — Admin : `{ ids }` = tous les ids (sinon 400), 200 `{ items }`. `DELETE /api/videos/:id` — Admin : 204 (fichiers non supprimés). Max 100 vidéos.

---

## 6 septies. Musique — bibliothèque audio (v1.7.1)

App « Musique » : lecture de fichiers audio importés (aucun service tiers). Même modèle de routes que §6 sexies.

```ts
type Track = {
  id: number;
  title: string;              // 1..120
  artist: string;             // 1..120
  album: string | null;       // 0..120, "" → null
  url: string;                // règle U — fichier audio (upload kind "audio"), lu via Range
  coverUrl: string | null;    // règle U — pochette
  durationSec: number | null; // entier 1..86400
  published: boolean;         // défaut true
  order: number;
  createdAt: string; updatedAt: string;
};
```
`GET /api/tracks` (Optionnel, `status` = `published`|`all`, anonyme forcé à `published`, tri `order, id`) → `{ items }` ; `POST` 201 ; `PATCH /:id` partiel (§0) ; `PUT /order` `{ ids }` (tous) ; `DELETE /:id` 204 (fichiers conservés). Max 500.

---

## 6 octies. Historique des commandes Terminal (v1.8)

Commandes tapées par **tous les visiteurs**. **(v1.10, R-27)** Le Terminal affiche au démarrage une ligne discrète (couleur `gray`) : « Les commandes tapées sont enregistrées — n'y saisissez pas d'informations personnelles. » (non supprimable, hors `print` admin). **(v1.10) Plus de consentement** : envoyées pour toute visite enregistrée (§6 duodecies : pas d'envoi en session admin ni sans `visitId`) ; `sessionId` = **`visitId`** de la visite en cours (relie l'historique au parcours ; plus de `sessionStorage`). Ancien `sessionId` UUID v4 quelconque toujours accepté (rétrocompatible), simplement non relié. **Aucune IP ni user-agent stocké** (l'IP n'existe qu'en mémoire dans le limiteur ; la route n'est pas journalisée par `pino-http`).

```ts
type TerminalHistoryEntry = {
  id: number;
  input: string;           // saisie, tronquée à 200 caractères par le serveur
  resolved: string | null; // nom de la commande exécutée (intégrée ou admin) ; null = inconnue
  sessionId: string;       // UUID v4 aléatoire du visiteur (sessionStorage, nouvelle valeur à chaque onglet)
  createdAt: string;       // horodatage serveur
};
```

### `POST /api/terminal/history` — Public
Corps `{ input: string (1..2000, tronqué à 200), resolved: string | null (≤ 64), sessionId: string (UUID v4) }`. **204**. Erreurs `400`, `429`. Limiteur `terminalHistoryLimiter` **60 / 10 min / IP**, route **exclue du global**.

### `GET /api/terminal/history` — Admin
Query : `page`, `limit` (défaut 50, max 100), `q` (sous-chaîne de `input`, insensible à la casse), `from`, `to` (`YYYY-MM-DD` inclus, fuseau `APP_TIMEZONE`), `unknown=true` (seulement `resolved = null`). Tri `createdAt DESC`. 200 `Paginated<TerminalHistoryEntry>`.

### `GET /api/terminal/history.csv` — Admin
Mêmes filtres, sans pagination. `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="terminal-history.csv"`, BOM UTF-8, en-tête `id,createdAt,sessionId,input,resolved`. Protection injection CSV : cellule commençant par `=`, `+`, `-`, `@`, tab ou CR → préfixée par `'`.

### `DELETE /api/terminal/history` — Admin
Query `from` et/ou `to` (plage) **ou** `all=true` (tout) ; aucun des deux → `400`. 200 `{ "deleted": number }`.

**Conservation : 90 jours** ((v1.10) `analytics.historyRetentionDays`, 7..90). Purge des entrées plus anciennes au démarrage puis toutes les 24 h.

---

## 6 nonies. Safari navigateur — vérification d'intégrabilité (v1.9)

Safari affiche tout site **qui accepte l'intégration** dans `<iframe sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer">` (**jamais** `allow-top-navigation`). **Aucun proxy** : le contenu vient directement du site. Refus (X-Frame-Options / `frame-ancestors`) → page « Ce site refuse l'affichage intégré » + « Ouvrir dans un nouvel onglet ». Pages spéciales (GitHub, LinkedIn, YouTube) : pas de vérification.

### `GET /api/browser/check?url=<https://…>` — Public

200 :
```ts
type BrowserCheck = {
  url: string;              // URL normalisée demandée
  finalUrl: string;         // après redirections
  embeddable: boolean;
  reason: "ok" | "x-frame-options" | "frame-ancestors" | "self" | "not-https" | "blocked-address"
        | "too-many-redirects" | "http-error" | "timeout" | "unreachable";
  status: number | null;    // dernier code HTTP
  title: string | null;     // <title> si un GET a été fait, sinon null
};
```
- **Entrée** : `url` `https://` seulement, ≤ 2000, port absent ou 443, sans identifiants (`user:pass@`), IP littérale en notation ambiguë refusée (décimale entière, octale, hexadécimale, IPv4 abrégée, IPv6 avec zone `%`) → sinon `400 VALIDATION_ERROR`. Normalisation (clé de cache) : hôte en minuscules et en punycode, fragment retiré.
- **Requête** : `HEAD`, puis `GET` (en-têtes + 64 Ko de corps max) si `HEAD` échoue ou renvoie 405/501 ; le flux est **interrompu à 64 Ko** (lecture bornée, jamais lu en entier). En-têtes fixes (`User-Agent: ressane-portfolio-browser/1.0`, `Accept: text/html`), **aucun cookie ni en-tête du visiteur**. Délai **5 s** au total.
- **Redirections** : suivies à la main, **5 max** (`too-many-redirects`), `Location` relative résolue sur l'URL courante, chacune revérifiée (https, port 443, DNS ci-dessous) ; vers `http:` → `not-https`.
- **SSRF** : résolution DNS de chaque hôte ; **refus si une seule adresse** est non publique → `blocked-address` : IPv4 `0/8`, `10/8`, `100.64/10`, `127/8`, `169.254/16` (dont métadonnées `169.254.169.254`), `172.16/12`, `192.0.0/24`, `192.0.2/24`, **`192.88.99/24`** (v1.9.1), `192.168/16`, `198.18/15`, `198.51.100/24`, `203.0.113/24`, `224/4`, `240/4`. **IPv6 (v1.9.1, S-14) = liste blanche** : seule `2000::/3` est publique, **moins** `2001::/23` (dont Teredo `2001::/32`) et `2001:db8::/32` ; toute autre adresse IPv6 est refusée (dont `::`, `::1`, `100::/64`, `64:ff9b:1::/48`, `::ffff:0:0:0/96`, `fc00::/7`, `fe80::/10`, `ff00::/8`), **sauf** les IPv4 embarquées `::ffff:0:0/96`, `64:ff9b::/96` et `2002::/16` (6to4), extraites puis vérifiées comme IPv4. IP littérale acceptée seulement si publique. **Connexion épinglée** sur l'IP validée (SNI/Host = nom d'hôte) : pas de second DNS (anti-rebinding).
- **Décision** : `X-Frame-Options` présent (`DENY`, `SAMEORIGIN`, `ALLOW-FROM`) → non ; CSP `frame-ancestors` → oui seulement si `*`, `https:` ou l'origine du portfolio y figure ; aucun des deux → oui. Hôte = origine du portfolio (`CORS_ORIGIN`) → `self` (non : le sandbox `allow-same-origin` serait contournable).
- **`title`** : texte brut (entités décodées, espaces normalisés), **tronqué à 200** ; affiché comme texte par le client.
- **Cache** 10 min par URL normalisée (tous résultats). **Limiteur** `browserCheckLimiter` **30 / min / IP réelle** (`TRUST_PROXY`, en plus du global).
- **`TRUST_PROXY` (v1.9.1, S-17)** : CIDR plus large que **`/8` en IPv4** ou **`/16` en IPv6** **refusé au démarrage** (`/0`–`/7` et `/0`–`/15`, ex. `0.0.0.0/0`, `::/0`) ; `true` déjà refusé (PLAN §5).
- **Client — origine propre** : refuser aussi `self` après normalisation (apex, `www.`, `localhost`, IP de l'hôte, **point final retiré** : `ressane.fr.` — v1.9.1, S-16) avant tout appel. Serveur : même normalisation du point final pour `self`.
- **Client — anti-hameçonnage** : la barre d'adresse affiche **toujours** l'hôte réel de la page (`finalUrl`), avec cadenas et hôte en gras, non masquable ; au premier affichage d'un domaine dans la session, bandeau « Site externe : <hôte> ». Risque résiduel accepté : un site tiers intégrable peut afficher son propre formulaire dans le cadre.
- Recherche (client) : moteur **Bing** par défaut (`https://www.bing.com/search?q=…`, intégrable au 2026-10-28 ; DuckDuckGo, Brave, Startpage, Qwant envoient `X-Frame-Options: SAMEORIGIN`) ; la page de résultats passe par la même vérification.

### Page LinkedIn (client)
1. **Badge officiel** (`https://platform.linkedin.com/badges/js/profile.js`, `data-vanity` = `linkedin.vanity`) chargé **seulement au clic** sur « Charger le badge LinkedIn » (v1.10 : click-to-load, plus de dépendance au consentement) et si `showBadge`. **(v1.9.1, S-15) Isolé** : le badge (script + `<div>` `data-vanity`) est rendu dans une `<iframe srcdoc>` **`sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`, jamais `allow-same-origin`** (origine opaque : aucun accès au `localStorage`, donc au JWT admin, ni au DOM du portfolio) ; `referrerpolicy="no-referrer"`. La CSP du portfolio (héritée par `srcdoc`) reste inchangée : `script-src` au chemin exact du badge. **En plus**, jamais chargé pendant une session admin (jeton admin présent → page profil seule, mention « Badge désactivé pendant la session admin ») ; à la connexion admin, l'iframe est **retirée du DOM** (aucun rechargement de page exigé).
2. **Page profil haute fidélité** depuis `settings.linkedin` (bannière, photo, nom, titre, lieu, relations, À propos, Expérience, Formation, Compétences, Recommandations) ; lien « Voir le profil sur LinkedIn » (nouvel onglet) ; mention « Aperçu du profil — contenu fourni par Ressane ». Ni logo LinkedIn en grand, ni formulaire de connexion.

---

## 6 decies. Easter eggs (v1.10)

Atelier **Admin > Easter eggs** : surprises créées sans coder. **Table dédiée `easter_eggs`** (et non une extension de `terminal_commands`, dont les règles `name`/`aliases`/`order` ne s'appliquent pas aux autres déclencheurs) ; les **actions réutilisent exactement le schéma Terminal** (§6 quater, `TerminalLeafAction`). Rétrocompatible : `terminal_commands` et ses routes sont inchangées (seuls les contrôles d'unicité croisée s'ajoutent). **Aucune exécution serveur.**

### Modèle

```ts
type EggTrigger =
  | { type: "terminal"; command: string; hidden: boolean }   // nom Terminal (même regex que TerminalCommand.name, noms réservés interdits) ; hidden défaut true
  | { type: "keys"; keys: string[] }                          // 2..16 touches, même alphabet que TerminalCommand.trigger ; Konami = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"]
  | { type: "word"; word: string }                            // ^[a-z0-9]{3,32}$ tapé n'importe où sur le bureau (insensible à la casse)
  | { type: "clicks"; targetId: string; count: number; windowMs: number } // targetId ^(app|widget|shortcut|menubar|dock):[a-z0-9-]{1,40}$ ; count 2..50 ; windowMs 500..10000 (défaut 3000)
  | { type: "date"; month: number | null; day: number | null; time: string | null; windowMin: number } // heure LOCALE du visiteur ; month 1..12, day 1..31, time "HH:MM" ; au moins un non null ; windowMin 1..1440 (défaut 60)
  | { type: "visits"; count: number; mode: "equals" | "every" };  // count 1..10000 ; visites comptées LOCALEMENT (voir règles)

type EggStep = { action: TerminalLeafAction; delayMs: number }; // delayMs 0..60000 (défaut 0), attente AVANT l'action

type EasterEgg = {
  id: number;
  name: string;              // 1..60 (libellé admin)
  description: string;       // 0..200, défaut "" (help du Terminal si trigger terminal non caché)
  enabled: boolean;          // défaut true
  frequency: "once" | "always"; // "once" = une seule fois par visiteur ; défaut "always"
  trigger: EggTrigger;
  steps: EggStep[];          // 1..10, exécutées dans l'ordre (chaînage)
  hitCount: number;          // admin uniquement ; nombre de déclenchements publics
  lastHitAt: string | null;  // admin uniquement
  createdAt: string;
  updatedAt: string;
};
type PublicEasterEgg = Pick<EasterEgg, "id" | "description" | "frequency" | "trigger" | "steps">;
```

Validation (POST ; PATCH partiel, convention §0, `trigger` et `steps` **remplacés entièrement**) :

| Champ | Règle |
|---|---|
| `trigger.terminal.command` | regex et noms réservés de §6 quater (`400`) ; égal au nom/alias d'une commande Terminal ou au `command` d'un autre egg → **`409 COMMAND_TAKEN`** (`path` `"trigger.command"`) ; réciproquement, créer/renommer une commande Terminal sur ce nom → `409 COMMAND_TAKEN` |
| `trigger.keys.keys` / `trigger.word.word` | même séquence/mot qu'un autre egg, ou séquence = `trigger` d'une commande Terminal → **`409 TRIGGER_TAKEN`** (`path` `"trigger"`) ; réciproquement pour `TerminalCommand.trigger` |
| `trigger.date` | `time` `^([01]\d|2[0-3]):[0-5]\d$` ; `day` 31 avec `month` 2/4/6/9/11 → `400` ; tous null → `400` |
| `steps[].action` | union `TerminalLeafAction` (§6 quater), **pas de `sequence`** (le chaînage passe par `steps`) ; (R-05) avec un déclencheur `date` ou `visits`, **`open-url` interdit** → `400` (`path` `"steps.<i>.action"`) ; `sound.url`, `wallpaper.url`, `notify.iconUrl` : fichiers du site seulement (`/uploads/`, `/assets/`), `https://` → `400` |
| `frequency` | `once` \| `always` |
| Nombre max | 100 easter eggs (`400`, `path` `""`, « Nombre maximal d'easter eggs atteint. ») |

**Règles client (déclenchement)** :
- Écouteurs uniquement sur le bureau (pas dans l'Admin) ; frappe ignorée si le focus est dans un champ (`input`, `textarea`, `select`, `contenteditable`) ; tampon commun aux séquences `keys`, aux `word` et aux `trigger` Terminal.
- `terminal` : résolu par le Terminal après les intégrées (noms uniques entre les deux tables) ; arguments `{args}` `{1}` `{2}` comme §6 quater ; non caché → listé par `help`/`ls`/Tab avec `description`.
- `clicks` : `count` clics sur l'élément `targetId` en moins de `windowMs` (le clic garde son effet normal).
- `date` : vérifié au chargement puis chaque minute ; actif si l'heure locale est dans `[time, time + windowMin[` (ou toute la journée si `time` null) ; au plus **une fois par chargement de page**.
- `visits` : compteur local incrémenté une fois par chargement ; `equals` = à la Nᵉ visite, `every` = toutes les N visites.
- **Mémoire locale** : le compteur de visites et la mémoire de `frequency: "once"` utilisent `localStorage` (`egg_visits`, `egg_seen`), sans consentement (information : CONTENT §11). `localStorage` indisponible → `visits` ne se déclenche jamais et `once` = une fois par chargement de page.
- Exécution : `print` hors Terminal ouvre le Terminal puis affiche les lignes ; jeu = `open-app` `snake` | `chess` | `tetris` ; un egg en cours n'est pas relancé avant sa fin ; Échap interrompt les étapes restantes (`splash` fermé).
- Après déclenchement **public**, `POST /api/easter-eggs/:id/hits` (sans attendre, erreurs ignorées). **Jamais** pour « Tester » dans l'Admin, ni avec une session admin active.
- **Admin > Easter eggs** : liste (nom, déclencheur résumé, activé, compteur, dernier déclenchement), éditeur (déclencheur avec préréglage « Code Konami », enregistrement de séquence au clavier, sélection de l'élément pour `clicks`, étapes réordonnables avec délai), **« Tester »** = exécution locale immédiate sans déclencheur ni compteur ; « Remettre à zéro le compteur ».

### `GET /api/easter-eggs` — Optionnel
Anonyme : `{ "items": PublicEasterEgg[] }` (activés seulement). Admin : query `status` = `enabled` | `all` (défaut `all`), `{ "items": EasterEgg[] }`. Tri `id ASC`. Chargement **différé** par le client (après l'affichage du bureau).

### `POST /api/easter-eggs` — Admin
201 `EasterEgg` (`hitCount` 0). Erreurs `400`, `401`, `409 COMMAND_TAKEN`, `409 TRIGGER_TAKEN`.

### `PATCH /api/easter-eggs/:id` — Admin
200 `EasterEgg`. Unicité hors l'egg lui-même. Erreurs `400`, `401`, `404`, `409`.

### `DELETE /api/easter-eggs/:id` — Admin
204. Erreurs `401`, `404`.

### `POST /api/easter-eggs/:id/hits` — Public
Corps vide. Incrémente `hitCount`, met `lastHitAt`. **Rien d'autre n'est stocké** (ni IP, ni UA, ni identifiant). Egg absent ou désactivé → `404`. 204. Limiteur `eggHitLimiter` **30 / 10 min / IP**, exclu du global. Requête avec jeton admin valide → 204 sans comptage.

### `DELETE /api/easter-eggs/:id/hits` — Admin
Remet `hitCount` à 0 et `lastHitAt` à null. 200 `EasterEgg`.

**Seed** (table vide, y compris en production) : CONTENT §13. La migration retire le `trigger` Konami de la commande seed `konami` (sinon conflit `TRIGGER_TAKEN`).

---

## 6 undecies. Visites — mesure d'audience (v1.10)

**Information sans consentement ni opposition intégrée** (décision utilisateur, §6 terdecies) : **aucun cookie, aucun stockage sur le terminal, ni IP ni user-agent bruts stockés**. Données **pseudonymisées le jour même, puis réduites** (R-01) — jamais présentées comme « anonymes ».

- **Identifiant de visiteur du jour** : `visitorHash = HMAC-SHA256(selDuJour, ip + "\n" + userAgent)`, tronqué à 16 octets (hex). `selDuJour` = 32 octets aléatoires **en mémoire uniquement** (jamais en base ni dans une sauvegarde — audit R-02), régénéré à minuit (`APP_TIMEZONE`) et à chaque démarrage (un redémarrage dans la journée peut compter un visiteur deux fois : accepté).
- **Réduction à la rotation (R-01)** : à minuit (et au démarrage pour les jours manquants), les visiteurs uniques de chaque jour passé sont agrégés dans `visit_daily (day, visitors)`, puis **`visitor` est mis à `null`** sur les visites de ces jours. `createdAt` est **arrondi à la minute** dès l'enregistrement.
- **Plafond par IP (R-06)** : au plus **5** `visitor` distincts par jour pour une même IP tronquée (/24 IPv4, /48 IPv6, clé `HMAC(selDuJour, ipTronquée)` en mémoire) ; au-delà, la visite est enregistrée mais rattachée au 5ᵉ `visitor` (pas de nouveau visiteur unique).
- **Exclus (seulement)** : robots (user-agent reconnu par une liste de motifs : `bot`, `crawl`, `spider`, `headless`, `lighthouse`, `preview`…, ou UA vide), requête avec jeton admin valide, `analytics.enabled = false` → `204` sans rien stocker. Client : n'envoie rien si `navigator.webdriver` ou session admin active. **`Sec-GPC` et `DNT` ne sont pas pris en compte ; aucune opposition intégrée** (décision utilisateur ; droits exercés par e-mail, §6 terdecies).

### Modèle

```ts
type Visit = {
  id: string;                 // UUID v4 aléatoire (serveur) = id de session
  day: string;                // YYYY-MM-DD (APP_TIMEZONE)
  createdAt: string;          // arrondi à la minute (R-01)
  visitor: string | null;     // 8 premiers caractères de visitorHash ; null pour les jours passés (R-01)
  path: string;               // chemin d'entrée (R-04) : ^(\/|#\/[a-z0-9-]{1,40}(\/[a-z0-9-]{1,80})?)$ — "/" ou route hash du client ("#/projets", "#/blog/mon-article") ; segment d'app ∈ liste blanche (ci-dessous)
  referrerHost: string | null; // domaine du référent (minuscules, sans "www.") ; null = direct ou interne
  layout: "desktop" | "ipad" | "iphone"; // interface affichée par le portfolio
  browser: "chrome" | "safari" | "firefox" | "edge" | "opera" | "samsung" | "other"; // déduit du UA côté serveur, UA jamais stocké
  lang: string | null;        // sous-étiquette principale BCP 47, ^[a-z]{2,3}$ (ex. "fr")
  durationSec: number | null; // null tant que le beacon de fin n'est pas reçu
};
```

### `POST /api/visits` — Public
Corps `{ path: string (R-04 : regex ci-dessus **et** premier segment ∈ liste blanche `PUBLIC_ROUTES` exportée par le schéma serveur : `projets`, `cv`, `blog`, `messages`, `contact`, `terminal`, `safari`, `quicktime`, `musique`, `jeux`, `apercu`, `a-propos`, `confidentialite`, `connexion` (plus `"/"`) — liste réelle du client ; **`admin` exclu** ; s'applique aussi au `path` des événements `page` ; étendre = version mineure ; sinon `400`), referrer: string | null (≤ 500, document.referrer brut ; le serveur n'en garde que le domaine, null si même domaine que CORS_ORIGIN ou invalide), layout, lang: string | null (≤ 35, réduit à la sous-étiquette principale) }`. 201 `{ "visitId": "<uuid>" }` ; ignoré (exclusions) → **204**. Erreurs `400`, `429`. Envoyé **une fois par chargement de page**, après l'affichage du bureau (`requestIdleCallback`), en `fetch` `keepalive`.

### `POST /api/visits/:visitId/end` — Public
Corps `{ durationSec: number }` (entier 0..86400, borné à **14 400** au stockage). Envoyé à `pagehide` / `visibilitychange: hidden` par `navigator.sendBeacon` (Blob `application/json`) ; seule la plus grande valeur est gardée ; visite de plus de 24 h ou inconnue → **204** sans effet (pas d'énumération). Erreurs `400`, `429`.

### `GET /api/visits/summary` — Public
200 `{ "total": number, "today": number, "since": "YYYY-MM-DD" }` — `today` = visiteurs uniques du jour, `total` = somme des visiteurs uniques de chaque jour depuis `since` (compteur agrégé `visit_totals`, **non purgé**, sans donnée individuelle). `Cache-Control: public, max-age=60` ; cache serveur 60 s. `analytics.enabled = false` → `404`.

### `GET /api/visits` — Admin
Query : `page`, `limit` (défaut 50, max 200), `from`, `to` (`YYYY-MM-DD` inclus), `path` (égalité), `layout`, `browser`, `referrer` (domaine exact, ou `direct` = null). Tri `createdAt DESC`. 200 `Paginated<Visit>`.

### `GET /api/visits/stats` — Admin
Query : `from`, `to` (défaut : 30 derniers jours), `granularity` = `day` | `week` (défaut `day` ; semaine ISO, `period` = lundi `YYYY-MM-DD`), mêmes filtres que la liste.
200 :
```ts
type VisitStats = {
  from: string; to: string; granularity: "day" | "week";
  series: { period: string; visitors: number | null; visits: number; avgDurationSec: number | null }[]; // périodes vides incluses (0) ; visitors des jours passés = visit_daily (sans filtre) ; avec un filtre, visitors = null hors jour courant (R-01)
  topPages: { path: string; visits: number }[];               // 10 max
  topReferrers: { host: string | null; visits: number }[];    // 10 max, null = direct
  layouts: Record<"desktop" | "ipad" | "iphone", number>;
  browsers: Record<Visit["browser"], number>;
  totals: { visits: number; visitors: number; avgDurationSec: number | null };
};
```

### `GET /api/visits.csv` — Admin
Mêmes filtres. `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="visites.csv"`, BOM UTF-8, en-tête `id,day,createdAt,visitor,path,referrerHost,layout,browser,lang,durationSec`. **Protection injection de formules** identique au §6 octies (cellule commençant par `=`, `+`, `-`, `@`, tab ou CR → préfixée par `'`).

### `DELETE /api/visits` — Admin
Query `from` et/ou `to` **ou** `all=true` (sinon `400`). 200 `{ "deleted": number }`. `all=true&totals=true` remet aussi `visit_totals` à zéro (`since` = aujourd'hui).

**Conservation** : visites supprimées au-delà de `analytics.retentionMonths` (défaut **13 mois**, max 13), au démarrage puis toutes les 24 h. Routes `/api/visits*` et `/api/replays/*` publiques **non journalisées** par `pino-http`.

**Client** : widget « Visiteurs » (style widget macOS : total en grand, « aujourd'hui » dessous, `aria-label` complet), chargé en différé, une requête `summary` au montage (pas de polling) ; écran d'accueil iOS idem. **Admin > Visites** : cartes de totaux, courbe par jour/semaine (SVG léger, sans bibliothèque lourde, tableau de données équivalent pour l'accessibilité), top pages, top référents, répartition appareils/navigateurs, historique paginé filtrable, export CSV, suppression (plage / tout, confirmation), réglage de conservation.

---

## 6 duodecies. Parcours et replay de session (v1.10)

**Information sans consentement** (décision utilisateur ; base légale annoncée : **intérêt légitime** — amélioration du portfolio). **Toujours actif pour tous les visiteurs, sans opposition intégrée** (décision utilisateur) ; **seules exclusions** : session admin (jeton présent, et arrêt immédiat à la connexion), robots, `analytics.enabled = false` (et `replayEnabled = false` pour le replay). La session = la **visite** : **id de session aléatoire** (`sessionId` = `visitId`, UUID v4, en mémoire seulement, un par chargement de page), auquel sont reliés parcours, historique Terminal et replay.

### Événements de parcours

```ts
type JourneyEvent =
  | { type: "page"; at: string; path: string }                           // même règle que Visit.path (R-04)
  | { type: "app"; at: string; appId: string; action: "open" | "close" } // ^[a-z][a-z0-9-]{0,30}$
  | { type: "safari"; at: string; url: string; host: string; title: string | null;
      embeddable: boolean; reason: BrowserCheck["reason"] }              // résultat de §6 nonies
  | { type: "command"; at: string; input: string; resolved: string | null }; // LECTURE seulement : vient de terminal_history (§6 octies)
```
- **Safari** (R-10 arbitré, R-20) : `url` **renormalisée par le serveur** (`new URL`, `https:` seulement sinon événement ignoré, identifiants, query et fragment retirés, hôte en minuscules et punycode, chemin ≤ 300) = `https://` + hôte + chemin, ≤ 500 ; `host` **recalculé** depuis `url` (valeur client ignorée) ; `title` texte brut **tronqué à 120**. **Aucun contenu des pages tierces** n'est capturé (iframes tierces exclues du replay).
- `at` envoyé par le client, **borné** par le serveur à `[visit.createdAt, maintenant]`.
- **Écriture liée à l'empreinte (R-19)** : toute écriture rattachée à une visite (`/events`, `/end`, `/chunks`, `terminal/history` avec ce `sessionId`) n'est acceptée que si `HMAC(selDuJour, ip + UA)` de la requête est **égal à l'empreinte complète** mémorisée à la création de la visite (table en mémoire `visitId → empreinte`, vidée à la rotation) ; sinon **204** sans effet. Conséquences acceptées : changement d'IP ou redémarrage du serveur en cours de visite → fin des écritures de cette visite.

### `POST /api/visits/:visitId/events` — Public
Corps `{ events: (JourneyEvent sans "command")[] }` (1..50 ; corps ≤ **64 Ko**). Envoi groupé toutes les 15 s et à `pagehide` (`sendBeacon`). Visite inconnue, de plus de 24 h, ou plafond de **500 événements par session** atteint → **204** sans effet. 204. Erreurs `400`, `413`, `429`.

### Replay (rrweb)

- **Client** : `rrweb` (`record`, MIT, version exacte figée par le frontend) **chargé en différé** (après le rendu du bureau, `import()` dynamique). Options **obligatoires** (révision **v1.11**, décision utilisateur « tout voir ») : `maskAllInputs: false` + `maskInputOptions: { password: true }` + `maskInputFn` (**R-30** : masque aussi tout champ `autocomplete` ∈ `current-password`, `new-password`, `one-time-code`, `cc-*`, et tout champ marqué `data-sensitive`, posé sur les mots de passe affichés en clair) — **mots de passe et secrets toujours masqués**, `blockSelector: "[data-rr-block]"` sur **l'Admin, le formulaire Contact, le formulaire de recommandation (Notes), Messages, le widget et les notifications du chat, la connexion** et les iframes (tierces : non capturables ; même origine : PDF, Aperçu). **Plus masqués** (v1.11, annule R-13/R-14 pour ces zones) : barre d'adresse Safari (query comprise), titres d'onglets, Spotlight, saisies des autres apps (Terminal, Notes, recherche…). **Événements personnalisés** (`record.addCustomEvent`) : `wallpaper` `{ mode, url, scene }` au démarrage et à chaque changement (`url` = image ou **poster** de la vidéo, chemin du site `/uploads|/assets` ; `scene` = id de scène, le canvas 3D n'étant pas capturé) ; `frame` `{ url, title }` à chaque iframe Safari affichée (`url` complète **sans identifiants** (`user:pass@`), ≤ 2000, **R-29 (arbitrage team-lead)** : seuls les **paramètres secrets sont retirés** — dans la query **et** dans un fragment de forme `k=v` — c.-à-d. tout paramètre dont le nom, insensible à la casse, **contient** `token`, `code`, `password`, `session`, `key`, `auth`, `secret`, `sig` ou `jwt` ; le reste de l'URL (chemin, autres paramètres, fragment) reste visible ; `title` ≤ 200). Nettoyage fait par l'enregistreur **et** refait par le lecteur. `recordCanvas: false`, `recordCrossOriginIframes: false`, `collectFonts: false`, `inlineImages: false`, échantillonnage `mousemove` 50 ms, `scroll` 150 ms, `input: "last"`. Pas de capture de la console ni du réseau.
- **Envoi** : tous les **15 s** et à `pagehide`, événements accumulés → JSON → **gzip** (`CompressionStream`) ; sans `CompressionStream` → pas de replay. Corps binaire `Content-Type: application/octet-stream`, query `seq` (entier 0..9999, croissant).
- **Arrêt** : 30 min après le premier chunk, à `409 REPLAY_LIMIT_REACHED`, à la connexion admin, et si l'onglet est masqué plus de 5 min (reprise impossible : nouvelle visite au rechargement).

### `POST /api/replays/:sessionId/chunks?seq=<n>` — Public
- Corps gzip ≤ **256 Ko** : `express.raw` limité à 256 Ko **sur cette seule route** (sinon `413`) ; **décompression bornée** (`zlib.gunzip` avec `maxOutputLength` = 4 Mo, R-18 ; au-delà → `413`, anti-bombe) ; contenu = tableau JSON de 1..5000 objets `{ type: entier 0..6, timestamp: number, data: object }` (sinon `400`). **Structure bornée (R-24)** : profondeur JSON ≤ 64, ≤ 200 000 valeurs par chunk, chaîne ≤ 1 Mo ; **nœud `meta` avec attribut `http-equiv` refusé** (`400`, anti-`refresh`). Stocké **compressé** tel que reçu, avec sa taille décompressée.
- `sessionId` = `visitId` existant, de moins de 24 h, non exclu ; sinon **204** sans effet. Jeton admin valide / `replayEnabled = false` → 204 sans effet. `seq` déjà reçu → 204 (idempotent).
- Plafonds par session : **2 Mo compressés** cumulés, **32 Mo décompressés** cumulés (R-16) et **30 min** depuis le premier chunk → `409 REPLAY_LIMIT_REACHED`.
- **Quota global (R-17)** : total compressé des replays ≤ `analytics.replayQuotaMb` (défaut **1024**, 100..10 000) ; à chaque dépassement, **purge des replays les plus anciens** (sessions entières) jusqu'à 90 % du quota ; le chunk courant est accepté.
- 204. Erreurs `400`, `409`, `413`, `429`.

### `GET /api/sessions` — Admin
Query : `page`, `limit` (défaut 50, max 100), `from`, `to`, `layout`, `hasReplay` (`true|false`), `q` (sous-chaîne du `sessionId`). Tri `createdAt DESC`.
200 `Paginated<SessionSummary>` :
```ts
type SessionSummary = Pick<Visit, "id" | "day" | "createdAt" | "path" | "layout" | "browser" | "referrerHost" | "durationSec"> & {
  counts: { pages: number; apps: number; sites: number; commands: number };
  replay: { sizeBytes: number; durationMs: number; chunks: number } | null;
};
```

### `GET /api/sessions/:sessionId` — Admin
200 `{ session: SessionSummary, events: JourneyEvent[] }` (chronologique, `command` fusionnées depuis `terminal_history`). `404` si inconnue.

### `GET /api/sessions/:sessionId/export` — Admin
Droit d'accès : JSON complet (visite, événements, commandes, métadonnées du replay — **sans** les événements rrweb), `Content-Disposition: attachment; filename="session-<id>.json"`.

### `DELETE /api/sessions/:sessionId` — Admin
Droit à l'effacement : supprime visite, événements, commandes liées et replay. 200 `{ "deleted": { "visits": n, "events": n, "commands": n, "replayChunks": n } }`. (`visit_totals` inchangé : agrégat anonyme.)

### `GET /api/replays/:sessionId` — Admin
Query `fromSeq` (défaut 0). **Paginé (R-16)** : chunks décompressés dans l'ordre de `seq`, à partir de `fromSeq`, jusqu'à **8 Mo décompressés** par réponse (au moins un chunk). 200 `{ sessionId, startedAt, durationMs, sizeBytes, events: unknown[], nextSeq: number | null }` (`null` = fin). Le lecteur charge les pages successives. `404` si aucun replay.

### `DELETE /api/replays/:sessionId` — Admin
204 (replay seul).

**Lecture (Admin > Visites > Parcours)** : `rrweb-player` (2.1.7, figée par le frontend) **cloisonné** : rendu dans une `<iframe srcdoc>` `sandbox="allow-scripts allow-same-origin"` (**révision v1.10, option A** : le Replayer doit lire `contentDocument` de sa propre iframe de rejeu, impossible depuis une origine opaque — constat frontend sous Chromium). Cette iframe partage l'origine de l'Admin : **la barrière de sécurité est donc la CSP `<meta>` ci-dessous** (aucun script inline, seul le bundle du lecteur au chemin exact, aucune ressource ni connexion externe), héritée par l'iframe de rejeu `about:blank`, elle-même **sans `allow-scripts`** ; aucun autre drapeau de sandbox (ni `allow-top-navigation`, ni `allow-popups`, ni `allow-forms`). Évolution prévue (option C, hors v1.10) : servir le lecteur depuis un sous-domaine dédié pour retrouver une origine distincte. événements transmis par `postMessage` (le lecteur n'accepte que les messages dont `event.source === window.parent`, R-22 ; l'Admin vérifie `event.source` de la réponse) ; dans le lecteur, `UNSAFE_replayCanvas: false`, iframe de rejeu **sans** `allow-scripts`, `referrerpolicy="no-referrer"`. **CSP `<meta>` stricte dans le `srcdoc` (R-23), aucune ressource externe** : `default-src 'none'; script-src <chemin exact du bundle du lecteur>; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' data: blob:; font-src 'self' data:; media-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'` (`'unsafe-inline'` en `style-src` est requis par les `<style>` reconstruits par rrweb ; sans risque d'exfiltration car `img-src`/`font-src` interdisent tout domaine externe). Le lecteur retire aussi tout `<meta http-equiv>` avant rejeu. Ainsi un chunk forgé ne peut jamais exécuter de code dans l'origine de l'Admin. Contrôles : lecture/pause, vitesse ×1/×2/×4, saut des inactivités, timeline marquée des événements de parcours (commandes, apps, sites), clavier accessible. **(v1.11)** `mouseTail` activé et clics affichés ; fond rejoué depuis l'événement `wallpaper` (image/poster du site, ou aplat + nom de la scène) ; à la place de chaque iframe tierce, panneau **« Site visité : <URL complète> »** + titre + **pastille à l'initiale de l'hôte** (aucun favicon externe : CSP R-23). **R-46** : panneau rendu **en texte**, URL **non cliquable** ; `wallpaper.url` ignorée si elle ne commence pas par `/uploads/` ou `/assets/`. **R-47** : mention « URL déclarée par l'enregistrement » et badge « absente du parcours » si aucun événement `safari` de la session ne porte le même hôte + chemin.

**Conservation** : replays `analytics.replayRetentionDays` (défaut **30 j**, 7..90) ; événements de parcours `historyRetentionDays` (défaut 90 j) ; purge au démarrage puis toutes les 24 h. Routes d'ingestion **non journalisées**.

---

## 6 terdecies. Information et RGPD (v1.10)

- **Aucun consentement** n'est demandé (décision utilisateur) : la notification v1.8 « Oui / Non » devient une **notification d'information** à un seul bouton **« OK »** (`privacy.noticeText`, lien « En savoir plus » → page Confidentialité) — **(v1.12) réduite à son titre fixe « Confidentialité »** + boutons **« Plus d'infos »** (ouvre la page Confidentialité, seul endroit des explications) et **« OK »** ; `noticeText` **n'est plus affiché** (conservé en base ; le modifier incrémente toujours `noticeVersion` et réaffiche la notification), réaffichée quand `noticeVersion` change (`localStorage` `privacy_notice_seen` = version). La clé v1.8 `consent` n'est plus lue (supprimée au chargement). YouTube et badge LinkedIn : **click-to-load**. **Aucun mécanisme d'opposition intégré, `Sec-GPC`/`DNT` ignorés** (décision utilisateur finale).
- **Page Confidentialité** (CONTENT §11) : responsable (`controllerName`, `contactEmail`), finalités, base légale (intérêt légitime), données, durées (valeurs **réelles** lues dans `analytics`), destinataires (aucun), droits (accès, effacement, opposition, limitation, réclamation CNIL) **exercés par e-mail** (`contactEmail`, à défaut formulaire de contact) en joignant l'**id de session en cours, affiché et copiable** ; aucun bouton d'opposition. Accessible depuis la barre de menus (« Confidentialité… ») et la notification.
- **Risque résiduel (à connaître)** : la CNIL n'exempte de consentement que la mesure d'audience strictement limitée (§6 undecies) ; le **replay de session** et l'historique de parcours relèvent en principe du consentement (art. 82 loi Informatique et Libertés / ePrivacy dès qu'il y a lecture ou écriture sur le terminal, et mise en balance de l'intérêt légitime au titre du RGPD). **Sans opposition intégrée ni prise en compte de GPC, l'exemption CNIL de la mesure d'audience ne s'applique plus non plus** (elle exige une opposition simple) ; et l'intérêt légitime impose d'honorer le droit d'opposition (art. 21 RGPD) — ici par e-mail, avec suppression par id de session. **Risque accepté par le responsable de traitement (2026-10-29)** : l'avis S2 de `securite` (SECURITY-AUDIT §6, R-09/R-10) recommandait le replay en opt-in (« Accepter / Refuser », refus par défaut), l'URL et le titre Safari réduits à l'hôte et la seule commande reconnue ; le responsable de traitement, informé, a **refusé l'opt-in** et maintenu le texte complet des commandes, l'hôte + chemin et le titre tronqué de Safari. Atténuations retenues : aucun identifiant stocké sur le terminal (`visitId` en mémoire), sel en mémoire, pseudonymisation réduite à J+1, masquage complet, exclusion admin, conservation courte, information claire. À réévaluer par `securite` (S2, version finale).
- **Admin > RGPD** : durées de conservation, notification, responsable ; recherche par id de session → export / suppression (§6 duodecies) ; registre des traitements.

### `GET /api/privacy/register` — Admin
200 :
```ts
type ProcessingRegister = {
  generatedAt: string;
  controller: { name: string; contactEmail: string | null };
  activities: {
    id: "visits" | "journey" | "terminal-history" | "replay" | "contact" | "chat" | "logs" | "easter-egg-hits";
    purpose: string; legalBasis: string; dataCategories: string[]; dataSubjects: string;
    retention: string;          // valeur réelle issue des réglages (ex. "13 mois", "30 jours")
    recipients: string; transfersOutsideEU: string; security: string[];
  }[];
};
```
Contenu des activités : CONTENT §14 (textes fixes ; seules les durées et le responsable viennent des réglages).

### `GET /api/privacy/register.csv` — Admin
Une ligne par activité (tableaux joints par ` ; `), BOM UTF-8, protection injection de formules (§6 octies), `filename="registre-traitements.csv"`.

---

## 6 quattuordecies. Plans, Terre, indices Fibonacci, Assistant, thèmes (v1.11)

### Plans — repères (`/api/places`)

```ts
type Place = {
  id: number;
  title: string;                 // 1..80
  category: "home" | "work" | "experience" | "education" | "other";
  icon: string;                  // ^[a-z0-9-]{1,40}$ (nom d'icône lucide), défaut selon la catégorie
  color: string;                 // ^#[0-9a-fA-F]{6}$, défaut "#FF9500"
  description: string;           // 0..2000, texte brut
  url: string | null;            // https:// ≤ 500
  imageUrl: string | null;       // règle U
  published: boolean;            // défaut false
  lat: number; lng: number;      // admin : valeurs saisies ; PUBLIC : valeurs ARRONDIES côté serveur (ci-dessous)
  precision: "exact" | "street" | "city" | "region"; // défaut "exact" pour toutes les catégories (révision utilisateur v1.11) ; arrondi = option par repère
  order: number; createdAt: string; updatedAt: string;
};
```
- **Arrondi serveur** (option par repère) : réponse anonyme `lat`/`lng` = `Math.round(x * 10^n) / 10^n` avec n = 5 (`exact`), 3 (`street`, ~100 m), 1 (`city`, ~10 km), 0 (`region`) ; les valeurs saisies ne sortent jamais vers le public au-delà de la précision choisie. Réponse anonyme : tous les champs (dont `precision`, `createdAt`, `updatedAt`). Admin : **aide discrète** à côté de l'option de précision (« Arrondir masque l'emplacement exact au public »), **pas d'avertissement permanent**.
- `GET` : anonyme = publiés, arrondis ; admin `status=all`. Tri `order, id`. CRUD + `PUT /order` sur le modèle des projets ; 200 repères max (201ᵉ → `400`, `path` `""`).

### `GET /api/geo/search?q=` — Public
Recherche de lieu pour Terre et le sélecteur de l'Admin, **proxy Nominatim** (`https://nominatim.openstreetmap.org/search`, hôte fixe, `format=jsonv2&limit=5&accept-language=fr`), conforme à sa politique d'usage : `User-Agent: ressane-portfolio/1.11 (+https://ressane.fr)`, **1 requête/s au plus pour tout le serveur** (file d'attente), **cache 7 jours** par requête normalisée (minuscules, espaces), **pas d'autocomplétion** (le client n'interroge qu'à la validation). `q` 2..120 sinon `400`. **Durcissement (S3)** : URL construite par `URLSearchParams` (jamais de concaténation), `redirect: "error"`, délai 5 s, corps ≤ 256 Ko, réponse **revalidée par zod** (R-34) ; file d'attente **bornée à 20** et attente ≤ 5 s, sinon `429` + `Retry-After` (R-32) ; **plafond global de 1000 requêtes amont par jour** (les réponses en cache ne comptent pas), au-delà `429` (R-33) ; appel refusé hors du portfolio → `403 FORBIDDEN_ORIGIN` (R-33) — `same-site` est aussi refusé : le client doit **toujours** appeler l'API en chemin relatif `/api` (même origine ; proxy Vite en dev), jamais via `VITE_API_URL` vers un autre sous-domaine pour `/api/geo/search` et `/api/recommendations` ; cache **LRU borné à 5000 entrées** (R-35). 200 `{ items: { name, displayName, lat, lng, bbox: [s, w, n, e] | null, type }[] }` ; Nominatim indisponible et pas de cache → `502 UPSTREAM_UNAVAILABLE`. Limiteur `geoLimiter` **20 / min / IP**. Attribution « © OpenStreetMap contributors » affichée près des résultats.

### Cartes (client, apps « Plans » et « Terre », chargées en lazy)
- **MapLibre GL** (BSD-3, version exacte fixée par l'agent `apps`, installée par le team-lead). Plans : style vectoriel **OpenFreeMap** (`https://tiles.openfreemap.org`), **style JSON copié dans `/assets/maps/`** (recommandé, R-41 : seules les tuiles et glyphes viennent d'OpenFreeMap) ; Terre : projection `globe`, imagerie **NASA GIBS Blue Marble** (`https://gibs.earthdata.nasa.gov`, domaine public). Attributions toujours visibles (OSM / OpenFreeMap, NASA). Aucune marque Google, aucune clé, aucune facturation.
- Tuiles chargées **seulement à l'ouverture de l'app** (geste de l'utilisateur) ; mention dans Confidentialité (le fournisseur de tuiles voit l'IP).
- **CSP** (backend) : `connect-src` + `https://tiles.openfreemap.org https://gibs.earthdata.nasa.gov` ; `img-src` + les mêmes ; `worker-src 'self' blob:` ; `font-src`/glyphes servis par OpenFreeMap via `connect-src`. **R-40** : origines exactes, aucun joker, jamais `'unsafe-eval'` (build CSP de MapLibre).

### GPS dans le Terminal (client)
- Saisies reconnues **après** les commandes (intégrées, admin, eggs), saisie ≤ 200 caractères, parseur linéaire (aucune regex à retour arrière) : `45.764, 4.8357` ; `45.764 4.8357` ; `geo 45.764 4.8357` ; DMS `45°45'50"N 4°50'9"E` (`′`/`″` acceptés, `S`/`W` = négatif, espaces souples). `lat` −90..90, `lng` −180..180, sinon `coordonnées invalides`. **`geo`** devient une **intégrée réservée** (migration : une commande admin `geo` est renommée `geo-old`).
- Effet : ouvre **Terre** et vole jusqu'au point (zoom 12) ; à l'arrêt, `geo:moveend` déclenche les eggs `geo` correspondants. Le Terminal affiche `Vol vers 45.76400, 4.83570…`.
- Contrat interne : `client/src/os/geoBus.ts` (frontend) : `requestFlyTo({ lat, lng, zoom })` (mis en attente si Terre n'est pas encore montée), `consumePendingFlyTo()`, `emitGeoMoveEnd({ app, lat, lng, zoom })` ; l'app Terre (`apps`) expose `flyTo` et consomme la demande en attente au montage.

### Easter eggs — nouveaux déclencheurs (§6 decies)
- `{ type: "geo"; lat: number; lng: number; radiusKm: number; minZoom: number; app: "maps" | "earth" | "any" }` — lat −90..90, lng −180..180, radiusKm 0.1..5000, minZoom 0..22, `app` défaut `"any"` ; déclenché au `moveend` quand le centre de la vue est dans le cercle **et** zoom ≥ `minZoom`. Admin : point choisi sur une mini-carte. **R-37** (invisible pour l'utilisateur) : dans `GET /api/easter-eggs` **public**, `lat`/`lng` arrondis à **2 décimales** (~1 km) et `radiusKm` relevé à 1 au minimum ; valeurs exactes réservées à l'admin.
- `{ type: "fibonacci" }` — déclenché quand **tous** les indices publiés ont été trouvés. Un seul egg `fibonacci` (sinon `409 TRIGGER_TAKEN`, `path` `"trigger"`).
- Nouvelle action (partagée, §6 quater) `{ type: "hint"; hintId: number }` : révèle l'indice (dans le Terminal s'il est ouvert, sinon en notification) et le marque trouvé ; indice inconnu ou non publié → ignorée.

### Indices Fibonacci (`/api/hints`) — **aucun par défaut**, fil entièrement défini dans l'Admin
```ts
type Hint = {
  id: number;
  index: number;          // ordre dans le fil, 1..30, unique (sinon 409 TRIGGER_TAKEN, path "index")
  value: number;          // valeur affichée, entier 0..1 000 000 000, choisie par l'admin (l'Admin propose F(index) : 1 1 2 3 5 8 13…)
  text: string;           // 1..200, texte brut
  location: "boot" | "desktop" | "dock" | "terminal" | "maps" | "earth" | "skull" | "wallpaper" | "about" | "cv" | "projects" | "blog" | "safari" | "spotlight" | "assistant" | "notes" | "music" | "quicktime" | "games"; // tout sauf la barre de menus
  published: boolean;     // défaut false (« actif »)
  createdAt: string; updatedAt: string;
};
```
Anonyme : publiés, tri `index`. 30 indices max (`400`, `path` `""`). Client : affichage **discret** à l'emplacement (petit glyphe avec la valeur, accessible au clavier, `aria-label`) ; activer = afficher le texte et marquer « trouvé » (`localStorage` `fib_found`, ids). **`terminal` : jamais affiché spontanément** — révélé uniquement par une action `hint` (commande cachée ou egg définis par l'admin). Suite complète (tous les publiés trouvés) → egg `fibonacci`.

### Assistant « Ressane Code » (`/api/assistant/qa`)
Interface de **terminal agentique** (app `assistant`, commande seed `rcode`) **sans nom, logo ni charte d'Anthropic** ; **aucun appel à un LLM**.
```ts
type AssistantQA = {
  id: number;
  question: string;       // 1..200
  variants: string[];     // 0..20, 1..200 chacune
  answer: string;         // Markdown 1..5000 (client : react-markdown + rehype-sanitize, jamais de HTML brut)
  tags: string[];         // 0..10, ^[a-z0-9-]{1,30}$
  published: boolean;     // défaut true
  order: number; createdAt: string; updatedAt: string;
};
```
CRUD + `PUT /order` ; 300 entrées max (301ᵉ → `400`, `path` `""`). **R-43** : rendu `react-markdown` + `rehype-sanitize` (schéma par défaut), **jamais `rehype-raw`** ; liens `https:` et `mailto:` seulement (`rel="noopener noreferrer"`) ; images limitées à `/uploads/` et `/assets/` ; effet de frappe par nœuds texte, jamais `innerHTML`. Client : recherche **floue** locale (R-44 : saisie **échappée** avant toute construction de regex) (question + variantes + tags, normalisation accents/casse ; implémentation maison ou bibliothèque légère installée par le team-lead), seuil de confiance, sinon `assistant.defaultAnswer` ; effet de frappe (`assistant.typingSpeed`, désactivé en reduced-motion).

### Recommandations — app « Notes » (`/api/recommendations`)

```ts
type Recommendation = {
  id: number;
  name: string;                 // 2..80
  role: string;                 // 2..120 (poste / entreprise)
  relation: "colleague" | "manager" | "client" | "trainer" | "other";
  text: string;                 // 50..2000, TEXTE BRUT (caractères de contrôle retirés, jamais interprété comme HTML)
  linkedinUrl: string | null;   // ≤ 300 ; R-49 : `new URL()`, protocole https:, sans identifiants ni port, hostname (minuscules, ASCII, sans punycode `xn--`) === "linkedin.com" ou se terminant par ".linkedin.com" ; sinon 400. Rendu : rel="noopener noreferrer nofollow ugc"
  email: string | null;         // ≤ 254, ADMIN UNIQUEMENT (jamais publié)
  status: "pending" | "approved" | "rejected";
  featured: boolean;            // défaut false
  order: number;
  createdAt: string; updatedAt: string; approvedAt: string | null;
};
type PublicRecommendation = Pick<Recommendation, "id" | "name" | "role" | "relation" | "text" | "linkedinUrl" | "featured" | "order" | "approvedAt">;
```
- `POST /api/recommendations` — Public : corps `{ name, role, relation, text, linkedinUrl?, email?, publishConsent: true, website }` ; **`publishConsent`** doit valoir `true` (case obligatoire **non pré-cochée** « J'accepte que mon nom, mon poste et ce texte soient publiés sur ce portfolio après validation », R-51 ; sinon `400`) ; **pot de miel** `website` non vide → `201` sans rien stocker ; **contrôle d'origine** comme `/api/geo/search`, **`Origin` absent → `403 FORBIDDEN_ORIGIN`** (R-50) ; **plafond global de 50 `pending`** : au-delà `429` + `Retry-After: 3600` (R-50, anti-inondation multi-IP) ; `recommendations.enabled = false` → `404`. 201 `{ "message": "Merci ! Votre recommandation sera visible après validation par Ressane." }`, statut `pending`. E-mail à `MAIL_TO` si `recommendations.notifyEmail` et mail activé (sans le texte complet : nom et rôle **échappés en HTML**, lien Admin **sans jeton** — R-52). Limiteur `recommendationLimiter` **3 / 24 h / IP**.
- `GET /api/recommendations` — Optionnel : anonyme = `approved` seulement, `PublicRecommendation[]`, tri `featured DESC, order ASC, approvedAt DESC` ; admin : `status` = `pending|approved|rejected|all` (défaut `all`), objets complets.
- `GET /api/recommendations/pending-count` — Admin : `{ "count": number }` (pastille de l'Admin).
- `PATCH /api/recommendations/:id` — Admin : `status`, `name`, `role`, `relation`, `text`, `linkedinUrl`, `featured`, `email: null` (mêmes règles) ; passage à `approved` → `approvedAt` = maintenant. `PUT /api/recommendations/order` — Admin : ids des **approuvées**, exactement. `DELETE /api/recommendations/:id` — Admin, 204.
- **Conservation** : `rejected` supprimées après `recommendations.rejectedRetentionDays` (1..365, défaut 30), purge 24 h ; `pending`/`approved` jusqu'à suppression.
- Réglage `recommendations: { enabled: boolean (true); notifyEmail: boolean (true); rejectedRetentionDays: number (30); eraseEmailOnApproval: boolean (false) }`.
- **E-mail de l'auteur** : jamais publié ; conservé pour les `approved` (recontact), **sauf** si `eraseEmailOnApproval` (alors mis à `null` au passage à `approved`) ; effaçable à la main (`PATCH { email: null }`, seule modification d'`email` admise) ; supprimé avec les `rejected` purgées.
- **Client** : app **Notes** (icône originale de bloc-notes, pas celle d'Apple) : liste façon Notes (barre latérale, recherche locale, mise en avant), bouton « Recommander Ressane » → formulaire (texte brut, compteur 50..2000) **bloqué dans le replay** (`data-rr-block`, comme Contact).

### Réglages ajoutés (§6 bis, fusion par champ)
```ts
theme: {                                          // personnalisation avancée ; clair/sombre reste la bascule existante du visiteur (pas de préréglage)
  highlightColor: AccentColor | "accent";         // défaut "accent"
  materialOpacity: number;                        // 0.4..1, défaut 0.72
  materialBlurPx: number;                         // 0..60, défaut 30
  windowRadius: number;                           // 0..20, défaut 10
  shadows: "none" | "subtle" | "standard" | "strong"; // défaut "standard" (fenêtre active plus marquée qu'inactive)
  fontScale: number;                              // 0.85..1.3, défaut 1
  increaseContrast: boolean; reduceTransparency: boolean; reduceMotion: boolean; // défaut false (s'ajoutent aux préférences système)
  dock: { size: number; magnification: boolean; magnifiedSize: number; position: "bottom" | "left" | "right" }; // 32..96 (48), true, 48..128 (80), "bottom"
  menuBar: "translucent" | "opaque";              // défaut "translucent"
  trafficLights: "color" | "graphite";            // défaut "color"
  largeCursor: boolean;                           // défaut false
};
skull: { title: string; intro: string; disclaimer: string; zones: { id: "shoulder" | "arm" | "elbow" | "forearm" | "wrist" | "carpals" | "metacarpals" | "fingers"; label: string; text: string; bones: number | null; muscles: number | null; fibonacci: string }[] };
  // title 1..80, intro 0..2000, disclaimer 1..200 (défaut « Représentation pédagogique stylisée »), zones ≤ 8 (ids uniques), label 1..40, text 0..2000, bones/muscles entiers 0..100 ou null, fibonacci 0..200 ; défauts CONTENT §15
assistant: { name: string; command: string; welcome: string; defaultAnswer: string; typingSpeed: number };
  // name 1..40 (« Ressane Code »), command ^[a-z][a-z0-9-]{0,30}$ (« rcode », informatif : la commande Terminal seed l'utilise), welcome 0..500, defaultAnswer 1..1000 Markdown, typingSpeed 0..200 caractères/s (0 = instantané), défauts CONTENT §15
```
- **Thèmes nommés** : `savedThemes: { name: string; values: Theme }[]` (≤ 20, `name` 1..40 unique insensible à la casse, sinon `400`), **remplacé entièrement** en PATCH. Admin : créer depuis le thème courant, renommer, supprimer, **appliquer** (= `PATCH { theme: values }`), exporter un thème (`{ name, values }` en JSON), importer. `Theme` = type de `theme`.
- **Import** : client — lecture locale (**fichier ≤ 64 Ko**, R-45) puis `PATCH /api/settings { savedThemes }` ; **rien n'est appliqué avant la réponse 200** (400 détaillé sinon). Tous les champs de `theme` sont des nombres bornés, booléens ou énumérations : **aucune chaîne CSS libre**.
- **Fenêtres, Admin façon Réglages Système, `cursor: pointer`** : client seulement (PLAN §1 nonies).

**Seed (migration)** : commandes Terminal `skull` (`open-app skull`, « Bras et main en 3D ») et `rcode` (`open-app assistant`, « Ressane Code ») ajoutées si absentes ; Q&R par défaut CONTENT §15 ; **aucun indice**. **`privacy.noticeText`** : base **neuve** → défaut v1.11, `noticeVersion` = **1** ; base **existante** dont le texte stocké est l'ancien défaut v1.10 → remplacé, `noticeVersion` + 1 (notification réaffichée) ; texte personnalisé → inchangé.

## 6 quindecies. Blocs (blog et pages), Livre, barre de menus, connexions, Corbeille, messages vocaux (v1.12)

> **Rétrocompatible.** Tout le reste du contrat est inchangé. Côté client seul (aucune route) : iPhone fidèle, Dock « Applications », « Redémarrer… », Terre en relief, performances (PLAN §1 decies).

### Modèle de blocs partagé (`Block[]`) : **JSON validé par zod, jamais de HTML**

Le serveur valide l'arbre complet (schéma strict, clés inconnues **refusées** → `400`), le stocke en JSON. Le client le rend **uniquement par composants React** (pas de `dangerouslySetInnerHTML`, pas de Markdown dans les blocs).

```ts
type Mark = { type: "bold" | "italic" | "underline" | "strike" | "code" } | { type: "link"; href: string }; // href : règle URL ci-dessous
type Inline = { text: string; marks?: Mark[] };        // text 0..5000 ; marks ≤ 6, types uniques
type Align = "left" | "center" | "right";
type Width = "narrow" | "normal" | "wide" | "full";   // 640 / 760 / 1100 px / pleine largeur (client)
type Background = { kind: "none" } | { kind: "color"; color: "gray" | "accent" | "dark" | "light" } | { kind: "image"; url: string; dim: number }; // dim 0..0.8 ; url = MediaUrl
type MediaUrl = string;                                // chemin "/uploads/…" ou "/assets/…" UNIQUEMENT (aucune URL externe), ≤ 500
type BlockBase = { id: string; align?: Align; width?: Width; background?: Background }; // id ^[a-z0-9-]{1,40}$ unique dans le document

type Block = BlockBase & (
  | { type: "paragraph"; content: Inline[] }                          // ≤ 200 Inline
  | { type: "heading"; level: 2 | 3 | 4; content: Inline[] }          // h1 = titre du document
  | { type: "list"; ordered: boolean; items: Inline[][] }             // ≤ 100 éléments
  | { type: "quote"; content: Inline[]; cite: string | null }         // cite ≤ 200
  | { type: "code"; language: string | null; code: string }           // language ^[a-z0-9+#-]{1,20}$ ; code ≤ 20000, affiché en texte (coloration client facultative, sans HTML)
  | { type: "image"; url: MediaUrl; alt: string; caption: string | null }      // alt 0..300 (vide = décoratif), caption ≤ 300
  | { type: "gallery"; layout: "grid" | "carousel" | "masonry"; columns: 2 | 3 | 4; images: { url: MediaUrl; alt: string; caption: string | null }[] } // 1..60 images
  | { type: "video"; source: { kind: "upload"; url: MediaUrl; posterUrl: MediaUrl | null } | { kind: "youtube"; videoId: string }; caption: string | null } // videoId ^[A-Za-z0-9_-]{11}$ — jamais d'URL stockée
  | { type: "divider"; style: "line" | "dots" | "space" }
  | { type: "spacer"; size: "sm" | "md" | "lg" | "xl" }
  | { type: "columns"; ratio: "1-1" | "1-2" | "2-1" | "1-1-1" | "1-1-1-1"; columns: Block[][] } // nb de colonnes = ratio ; imbrication max 1 (pas de columns dans columns)
  | { type: "cta"; label: string; href: string; style: "primary" | "secondary"; newTab: boolean } // label 1..60
);
```
- **Règle URL** (`link.href`, `cta.href`) : `https:`, `mailto:`, chemin interne commençant par `/` (pas `//`) ou route `#/…` ; ≤ 500 ; tout le reste (`javascript:`, `data:`, `http:`…) → `400`. Lien externe rendu `rel="noopener noreferrer"` + `target="_blank"` ; `cta` « Accéder au site » = un `cta` ordinaire.
- **Plafonds techniques** (« médias illimités » pour l'usage réel, borne anti-abus) : **≤ 300 blocs** au total (colonnes comprises), **≤ 300 médias** référencés, JSON sérialisé **≤ 512 Ko** ; au-delà `400` avec `path` `"blocks"`.
- **YouTube** : rendu en click-to-load `youtube-nocookie.com` (CSP existante, comme v1.10). Vidéo uploadée : `/api/uploads` existant (`UPLOAD_VIDEO_MAX_MB`).
- `imageVariants` (§3 bis) de l'objet couvre **toutes** les `MediaUrl` des blocs.
- `readingTime` / `excerpt` par défaut calculés sur le texte des blocs (Inline concaténés, code compris).

### Blog : articles en blocs (§4 étendu)

- `Post` gagne `format: "markdown" | "blocks"` et `blocks: Block[] | null`. `format` **défaut `"markdown"`** pour les articles existants (aucune migration de contenu) ; `content` reste requis seulement si `format = "markdown"` (sinon `""` accepté, ignoré).
- `POST`/`PATCH /api/blog/posts` acceptent `format` et `blocks` (requis non vides si `format = "blocks"`) ; `PATCH` peut convertir.
- **Aperçu** : `GET /api/blog/posts/:slug` en admin renvoie aussi les brouillons (inchangé) ; le client a un mode « Aperçu » qui rend l'article tel que publié **avant** l'enregistrement, à partir de l'état local (aucune route).

### Pages libres (`/api/pages`)

```ts
type Page = { id: number; slug: string; title: string; description: string | null; coverImage: MediaUrl | null;
  blocks: Block[]; status: "draft" | "published"; showInDock: boolean; icon: MediaUrl | null;
  publishedAt: string | null; createdAt: string; updatedAt: string; imageVariants: Record<string, ImageVariants> };
```
- `GET /api/pages` — Optionnel : anonyme = `published` **sans `blocks`** ; admin = toutes, **avec `blocks`**. `GET /api/pages/:slug` — Optionnel : `404` si brouillon et anonyme.
- `POST /api/pages` (201, **`blocks` requis**), `PATCH /api/pages/:id` (200), `DELETE /api/pages/:id` (204) — Admin. Corps en **clés strictes** (clé inconnue → `400`). Règles `slug`/`SLUG_TAKEN`/`publishedAt` identiques au blog. `title` 1..200, `description` ≤ 300, **≤ 50 pages**.
- Client : route `#/page/<slug>` (`page` ajouté à `PUBLIC_ROUTES`, §6 undecies), fenêtre « Pages » ; `showInDock` → icône dans le dossier Applications.

### Livre — bandes dessinées (`/api/comics`)

```ts
type Bubble = { id: string; kind: "speech" | "thought" | "caption" | "shout"; x: number; y: number; w: number; h: number; // % de la case, 0..100
  text: string; tail: "none" | "bottom-left" | "bottom-right" | "top-left" | "top-right" | "left" | "right"; fontSize: "sm" | "md" | "lg" }; // text 1..500, TEXTE BRUT
type Panel = { id: string; x: number; y: number; w: number; h: number;        // % de la planche (grille libre), 0..100
  imageUrl: MediaUrl | null; fit: "cover" | "contain"; focalX: number; focalY: number; // 0..100
  background: "white" | "black" | "paper"; bubbles: Bubble[] };               // ≤ 12 bulles
type ComicPage = { id: string; aspect: "portrait" | "landscape" | "square"; template: string | null; panels: Panel[] }; // ≤ 16 cases ; template = nom de gabarit client (informatif, ≤ 40)
type Comic = { id: number; slug: string; title: string; description: string | null; coverUrl: MediaUrl | null;
  status: "draft" | "published"; readingDirection: "ltr" | "rtl"; pages: ComicPage[]; order: number;
  publishedAt: string | null; createdAt: string; updatedAt: string; imageVariants: Record<string, ImageVariants> };
```
- `GET /api/comics` — Optionnel : **toujours sans `pages`**, avec `pageCount` (anonyme : `published` seulement ; admin : tous), tri `order`. `GET /api/comics/:slug` — Optionnel (brouillon → `404` anonyme).
- `POST /api/comics` (201, **`pages` requis**, `[]` admis), `PATCH /api/comics/:id` (200, `pages` **remplacé entièrement** ; corps en **clés strictes**, clé inconnue → `400`), `PUT /api/comics/order` (200, ids exacts), `DELETE /api/comics/:id` (204) — Admin.
- Bornes : **≤ 30 albums**, **≤ 300 pages/album**, ids uniques par niveau (`^[a-z0-9-]{1,40}$`), coordonnées nombres finis 0..100 (x + w ≤ 100, y + h ≤ 100 sinon `400`), JSON ≤ 1 Mo (limite du corps).
- Client (agent `apps`, `apps/book/`) : bibliothèque d'albums → lecteur page par page (clavier ←/→, swipe mobile, double page en paysage desktop, préchargement page suivante) ; éditeur Admin de planches (gabarits, glisser/redimensionner cases et bulles, au clavier aussi). Route `#/livre[/slug]` (`livre` ajouté à `PUBLIC_ROUTES`).

### Barre de menus : disponibilité, batterie, Wi-Fi « connexions »

Réglage ajouté (§6 bis, fusion par champ) :
```ts
statusBar: {
  availability: { enabled: boolean; status: "available" | "busy" | "away" | "unavailable"; label: string; // label 1..60 (défaut « Disponible »)
    details: string;                // 0..300, texte brut (ex. « Ouvert aux missions freelance »)
    nextSlots: string[];            // ≤ 5, chacun 1..80 (« Lun. 3 nov. après-midi »)
    returnDate: string | null };    // AAAA-MM-JJ, affiché « De retour le … » si status ≠ available
  battery: { enabled: boolean; level: number; charging: boolean; text: string }; // level 0..100 (défaut 100), text 0..120 (infobulle)
  wifi: { enabled: boolean; title: string };   // title 1..40 (défaut « Réseau de Ressane »)
};
```
- Défauts : `availability` `{ enabled: true, status: "available", label: "Disponible", details: "", nextSlots: [], returnDate: null }`, `battery` `{ enabled: true, level: 100, charging: false, text: "" }`, `wifi` `{ enabled: true, title: "Réseau de Ressane" }`.
- Client : icônes de la barre (desktop) et de la barre d'état iOS ; infobulle au survol/focus (desktop), au toucher (mobile).

**Connexions (`/api/connections`)** — réseau de développeurs listé dans le menu Wi-Fi :
```ts
type Connection = { id: number; firstName: string; lastName: string; role: string | null; // 1..60, 1..60, ≤ 120
  photoUrl: string | null;          // R-59 : MediaUrl "/uploads/…" UNIQUEMENT (téléversée, regex R-54) ; toute URL externe → 400
  linkedinUrl: string;              // REQUIS, règle R-49 (hôte linkedin.com strict), rendu rel="noopener noreferrer nofollow"
  signal: 1 | 2 | 3;                // barres affichées (défaut 3, purement décoratif)
  order: number; createdAt: string; updatedAt: string };
```
- `GET /api/connections` — Public, tri `order`. `POST` (201), `PATCH /:id` (200), `PUT /order` (200), `DELETE /:id` (204) — Admin. **≤ 100**.
- **Aucune intégration LinkedIn** : pas d'API, pas de scraping ; tout est saisi à la main (photo : **téléversement uniquement**, R-59).
- **Personnes publiées** : leur accord relève de l'utilisateur (responsable de traitement) ; **retrait sur simple demande** par e-mail (suppression dans l'Admin) ; ligne `connections` au registre (CONTENT §14).

### Compteur de visiteurs : réinitialisation

- `POST /api/visits/reset-total` — Admin, corps `{ confirm: "RESET" }` exactement (sinon `400`). Met `visit_totals.total = 0` et `since = maintenant` ; **ne touche ni `visits` ni `visit_daily`** (stats et sessions conservées). 200 `{ total: 0, since }`. Déclarée **avant** `/api/visits/:visitId`. Client : bouton « Réinitialiser le compteur » + dialogue de confirmation (Admin > Visites).

### Corbeille = Finder (`/api/trash`)

```ts
type TrashNode = { id: number; parentId: number | null; kind: "folder" | "text" | "file"; name: string; // name 1..120, sans "/" ni caractères de contrôle, unique dans le dossier (insensible à la casse) → sinon 409 NAME_TAKEN
  content: string | null;           // kind "text" : 0..20000, TEXTE BRUT ; sinon null
  fileUrl: MediaUrl | null;         // kind "file" : "/uploads/…" (image, PDF, audio, vidéo déjà uploadés) ; sinon null
  hidden: boolean; order: number; createdAt: string; updatedAt: string };
```
- `GET /api/trash` — Optionnel : arbre plat (`TrashNode[]`) ; anonyme sans les `hidden`. `POST` (201), `PATCH /:id` (200 ; déplacement par `parentId`, **cycle refusé** → `400`), `DELETE /:id` (204, **récursif**) — Admin. Bornes : **≤ 500 nœuds**, profondeur ≤ 8.
- Nouveau code **`409 NAME_TAKEN`**. Client : fenêtre Finder (barre latérale, vues icônes/liste/colonnes, chemin, Coup d'œil sur espace) **en lecture seule** pour les visiteurs ; Admin > Corbeille : CRUD + glisser-déposer.

### Messages vocaux (`/api/voice-messages`)

- `POST /api/voice-messages` — Public, **`multipart/form-data`** : champ fichier `audio` + champs `durationSec` (1..120, nombre déclaré par le client), `name` (0..80, facultatif), `email` (0..254, facultatif, format e-mail si non vide), `consent` = `"true"` (case obligatoire **non pré-cochée** : « J'accepte que ce message vocal soit enregistré et écouté par Ressane », sinon `400`), `website` (pot de miel → `201` sans rien stocker).
  - Fichier **≤ 2 Mo** (`413` au-delà, coupé au flux par multer `limits.fileSize`, 1 seul fichier, aucun autre fichier) ; types `audio/webm`, `audio/ogg`, `audio/mp4` **vérifiés par octets magiques** (EBML `1A 45 DF A3`, `OggS`, `ftyp` à l'octet 4) sinon `415` ; nom de fichier client ignoré (UUID serveur).
  - **Stockage privé** : `<dossier de DATABASE_PATH>/voice/<uuid>.<ext>` (volume `/data`), **jamais sous `/uploads`** ni servi statiquement.
  - Mêmes protections que les recommandations : **contrôle d'origine** (`Origin` absent ou étranger → `403 FORBIDDEN_ORIGIN`), limiteur **`voiceLimiter` 3 / 24 h / IP**, plafond global **50 messages non écoutés** (`429` + `Retry-After: 3600`), quota disque **200 Mo** (au-delà `429`), `voice.enabled = false` → `404`.
  - 201 `{ "message": "Merci ! Votre message vocal a bien été envoyé." }`. E-mail de notification à `MAIL_TO` si activé (nom échappé, durée, lien Admin sans jeton, **sans pièce jointe**).
- `GET /api/voice-messages` — Admin : `{ id, name, email, durationSec, sizeBytes, mime, listened: boolean, createdAt }[]`, plus récents d'abord. `GET /api/voice-messages/unread-count` — Admin.
- `GET /api/voice-messages/:id/audio` — **Admin**, `Range` (206/416), `Content-Type` stocké, `Cache-Control: no-store`, `Content-Disposition: inline`, CSP `sandbox`. Le client le lit via `apiFetch` → `Blob` → `URL.createObjectURL` (jeton Bearer, pas de cookie).
- `PATCH /api/voice-messages/:id` — Admin `{ listened: boolean }`. `DELETE /api/voice-messages/:id` — Admin, 204, **supprime le fichier**.
- **Interne (tests, PLAN §7.1)** : `createApp({ voiceDir? })` facultatif — défaut `<dossier de DATABASE_PATH>/voice` ; base `:memory:` → dossier temporaire créé par le serveur ; `config.rateLimits.voice` injectable comme les autres limiteurs.
- **Conservation** : `voice.retentionDays` (1..365, défaut **90**), purge 24 h (ligne + fichier).
- Réglage `voice: { enabled: boolean (true); maxDurationSec: number (120, 10..120); notifyEmail: boolean (true); retentionDays: number (90) }` — `durationSec` > `maxDurationSec` → `400`.
- **`Permissions-Policy`** : `microphone=(self)` (au lieu de `microphone=()`) ; tout le reste inchangé.
- Client : app/fenêtre « Mémo vocal » (accès aussi depuis Contact) : `MediaRecorder` (préférence `audio/webm;codecs=opus`, repli `audio/mp4` pour Safari), arrêt automatique à `maxDurationSec`, réécoute avant envoi, **bloqué dans le replay** (`data-rr-block`) ; jamais d'enregistrement avant un clic explicite ; piste micro arrêtée après l'enregistrement. Admin > Messages vocaux : liste, lecture, marquer écouté, supprimer, pastille.

### Terre en relief (client, CSP)

- Imagerie : **EOX Sentinel-2 cloudless 2016** (`s2cloudless_3857`, **CC BY 4.0** — attribution « Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016) ») ; **ne pas** utiliser les millésimes 2018+ (CC BY-NC-SA). GIBS conservé au faible zoom.
- Relief : `raster-dem` **Terrarium** des AWS Terrain Tiles (jeu public, attribution des sources à afficher selon leur documentation) + `hillshade` ; `terrain` MapLibre avec exagération réglable, inclinaison ≤ 85°, rotation.
- **CSP** (vérifié par `apps`) : `img-src`/`connect-src` + origines **exactes** `https://tiles.maps.eox.at` et `https://elevation-tiles-prod.s3.amazonaws.com`. Aucune ressource Google. Zoom max **15** pour les deux sources.
- **Attributions affichées** : « EOxCloudless 2016 by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0 » ; « Relief : Mapzen Terrain Tiles (AWS Open Data) — SRTM, GMTED2010, ETOPO1, Copernicus EU-DEM et autres ».
- **Risque consigné** : la page licence d'EOX demande une licence commerciale pour tout usage commercial d'EOxCloudless, sans distinguer les millésimes ; acceptable pour un **portfolio personnel non commercial** sous CC BY 4.0 (2016). À réévaluer si le site devient commercial.
- Conditions d'usage des deux fournisseurs (débit, mise en cache) **à vérifier par `apps` et `securite`** avant mise en production ; transferts hors UE à ajouter à Confidentialité / registre (CONTENT §11, §14).

### Réglages et seed (migration)

- `settings.statusBar`, `settings.voice` (défauts ci-dessus). `PUBLIC_ROUTES` + `page`, `livre`, `corbeille`, `memo-vocal`.
- Registre (CONTENT §14) : traitement « Messages vocaux » ajouté. Confidentialité (CONTENT §11) : paragraphe messages vocaux + fournisseurs de tuiles EOX/AWS.
- Commandes Terminal seed (si absentes) : `livre` (`open-app book`), `corbeille` (`open-app trash`), `memo` (`open-app voice`).


### Avis S4 intégré (SECURITY-AUDIT §11, R-53 à R-73) — **normatif**

- **R-53 URL** (`link.href`, `cta.href`) : en plus de la règle URL, **refus** de `\`, espaces, caractères de contrôle (U+0000–U+001F, U+007F) et bidi (U+200E/F, U+202A–E, U+2066–9) → `400` ; client : un chemin interne n'est suivi que si `new URL(href, location.origin).origin === location.origin`.
- **R-54 `MediaUrl`** : `^/(uploads|assets)/[A-Za-z0-9._/-]+$`, sans `..` (ni `%`, guillemets, parenthèses) → sinon `400` ; client : `background-image` construit uniquement à partir d'une `MediaUrl` validée.
- **R-55/R-56** : aucun colorateur de code produisant du HTML ; Tiptap : **jamais `getHTML()`**, conversion JSON ProseMirror → `Block[]` par **liste blanche** (nœuds/marques inconnus ignorés) ; extension Link avec `validate` identique à R-53 ; l'Aperçu passe par le même `BlockRenderer`.
- **R-57** : `.strict()` à **chaque** niveau ; profondeur de `columns` vérifiée **avant** récursion ; décompte des médias incluant `posterUrl`, fond, `coverImage`, `icon`.
- **R-58** : brouillons (pages, articles, albums) jamais exposés à un anonyme, y compris dans les listes ; coordonnées du Livre : nombres finis uniquement.
- **R-60 Corbeille** : `name` sans caractères de contrôle ni bidi, `.` et `..` refusés ; sous-arbre d'un nœud `hidden` masqué **côté serveur** pour l'anonyme ; cycle et profondeur vérifiés **dans la transaction**.
- **R-61** : `reset-total` journalisé (événement, sans donnée personnelle).
- **R-62/R-63/R-64 Messages vocaux** : ordre des middlewares **`enabled` → origine → limiteur → plafonds (50 non écoutés, quota) → multer** ; multer `limits` : `fileSize` 2 Mo, `files` 1, `fields` 6, `fieldSize` 1 Ko, `parts` 8 ; mime et extension **déduits des octets** (jamais du client), nom UUID serveur, écriture `flag: "wx"` ; lecture : chemin **issu de la base** uniquement, `Range` invalide → 416 ; client : `Blob` typé par la liste blanche, `URL.revokeObjectURL` à la fermeture.
- **R-66** : `durationSec` reste **déclaratif** (non vérifié côté serveur, borne de taille seule garantie) — accepté.
- **R-67** : nom et e-mail du visiteur **jamais dans les en-têtes** du mail (ni `Subject`, ni `Reply-To`).
- **R-68** : la ligne stocke `consentAt` (ISO) et `consentVersion` (entier, version du libellé CONTENT §16, 1 au départ) ; la purge supprime ligne **et** fichier, plus les fichiers orphelins de `voice/` ; aucune donnée personnelle ni corps multipart dans les journaux. Champs exposés à l'admin dans `GET /api/voice-messages`.
- **R-69 Micro** : toute iframe de même origine (dont le lecteur de replay `srcdoc`) porte `allow="microphone 'none'; camera 'none'; geolocation 'none'"` ; **aucun** chemin automatique (lien profond `#/memo-vocal`, easter egg, commande `memo`, restauration de fenêtres) n'appelle `getUserMedia` : seul le clic « Enregistrer » le fait.
- **R-70** : CSP Terre limitée aux **deux origines exactes** ; jamais `s3.amazonaws.com` ni `*.amazonaws.com`.
- **R-72** : « Redémarrer… » est réservé au menu R : **pas** d'action Terminal ni d'action d'easter egg `restart` (risque de boucle).
- **R-73** : réglages `statusBar` et `voice` en `.strict()`, clés `__proto__`/`constructor`/`prototype` refusées, textes rendus en **texte brut**.
- **R-59 (adopté)** : photos des connexions **téléversées uniquement** (`/uploads`) ; accord des personnes = responsabilité de l'utilisateur ; retrait sur demande. **R-71 (décidé)** : transfert AWS vers les États-Unis **accepté** et mentionné (Confidentialité, registre), comme NASA. **R-68** : sauvegardes en rotation **30 jours** (registre ; script de sauvegarde de production).
- R-53 à R-73 **adoptés tels quels** par le team-lead.

---

## 7. Limites de débit (récapitulatif)

| Portée | Limite |
|---|---|
| `POST /api/auth/login` | 5 échecs / 15 min / IP |
| `POST /api/contact` | 5 / 10 min / IP |
| `POST /api/terminal/history` (v1.8) | 60 / 10 min / IP (exclue du global) |
| `GET /api/browser/check` (v1.9) | 30 / min / IP (en plus du global) |
| `POST /api/easter-eggs/:id/hits` (v1.10) | 30 / 10 min / IP (exclue du global) |
| `POST /api/visits`, `POST /api/visits/:visitId/end` (v1.10) | 30 / 10 min / IP, partagé (exclues du global) |
| `POST /api/recommendations` (v1.11) | 3 / 24 h / IP |
| `POST /api/voice-messages` (v1.12) | 3 / 24 h / IP (+ 50 non écoutés, 200 Mo) |
| `GET /api/geo/search` (v1.11) | 20 / min / IP (+ 1 req/s global vers Nominatim) |
| `POST /api/visits/:visitId/events` (v1.10) | 60 / 10 min / IP (exclue du global) |
| `POST /api/replays/:sessionId/chunks` (v1.10) | 150 / 30 min / IP (exclue du global) |
| `POST /api/uploads` | 30 / 15 min / IP (tous types confondus) |
| `PATCH /api/auth/password`, `PATCH /api/auth/account` (v1.4) | 5 échecs / 15 min / IP (partagé) |
| `POST /api/chat/conversations` (v1.4) | 3 / 30 min / IP |
| `POST /api/chat/conversations/:id/messages` (v1.4) | 20 / min / IP |
| Lectures et présence du chat : `GET /api/chat/conversations/:id/messages`, `POST …/ping`, `GET /api/chat/inbox*` (v1.4) | 60 / min / IP (exclues du global) |
| Toutes les autres routes `/api` | 300 / 15 min / IP |

En test (`NODE_ENV=test`), les limites restent actives mais le serveur doit permettre de les injecter via `createApp({ config })` (voir PLAN.md §5) pour que la QA puisse les tester rapidement.

---

## Historique

| Version | Date | Changement |
|---|---|---|
| 1.0 | 2026-10-26 | Version initiale figée. |
| 1.1 | 2026-10-26 | Ajout §3 Projets (`/api/projects`, CRUD admin + ordre) et §3 bis Upload (`/api/uploads`, `/uploads/*`). Login : champ `email` ajouté (`ADMIN_EMAIL`), `/me` renvoie `email`. CORS via `CORS_ORIGIN`. Code d'erreur `415 UNSUPPORTED_MEDIA_TYPE`. Champ d'ordre des projets nommé `order`. Avant tout code écrit : pas de rétrocompatibilité à gérer. |
| 1.2 | 2026-10-26 | Contact aligné sur le formulaire PORTFOLIO-V2 : `name` devient **facultatif** (`string \| null` dans `ContactMessage`), `subject` 2..100 (au lieu de 3..150), `message` 10..2000 (au lieu de 10..5000), messages d'erreur FR fixés, rate-limit 5 / 10 min / IP (au lieu de 5 / heure). Aucun autre changement. |
| 1.3 | 2026-10-26 | Ajout §6 bis Apparence : `GET /api/settings` (public) et `PATCH /api/settings` (admin) pour le fond d'écran (scène 3D ou image) et la photo de profil. Aucune route existante modifiée. |
| 1.3.1 | 2026-10-26 | Précisions §3 bis (sans changement de forme) : `415` aussi si la signature binaire du fichier ne correspond pas au type déclaré (fichier supprimé) ; `GET /uploads/*` servi avec `Cache-Control: public, max-age=31536000, immutable`. |
| 1.4 | 2026-10-26 | **Compte admin en base** (`admin_account`, amorcé depuis `ADMIN_*` si vide, puis la base fait foi ; `npm run reset-admin` pour la récupération) ; JWT avec `tv` (token_version) vérifié par `requireAdmin` ; ajout `PATCH /api/auth/password` et `PATCH /api/auth/account` (400 sur mot de passe actuel faux, nouveau jeton renvoyé, anciens jetons invalidés). **Chat** §6 ter : conversations visiteur (`X-Chat-Token`), polling `after`, boîte admin `/api/chat/inbox`, notification e-mail à la création, pot de miel. Nouveau code `409 CONVERSATION_CLOSED`, en-tête CORS `X-Chat-Token`, 4 nouveaux limiteurs (§7). Routes existantes inchangées ; seuls les jetons émis avant v1.4 deviennent invalides (reconnexion). |
| 1.4.1 | 2026-10-26 | Arbitrage team-lead **avant toute implémentation** de v1.4 : jeton sans `tv` = `tv 0` (pas de déconnexion au déploiement) ; amorçage du compte en code dans `createApp` ; id de conversation = **UUID serveur** (`string`) ; message visiteur ≤ **2000** ; limites chat **20 envois / min / IP** et **60 lectures / min / IP** (remplacent 20/5 min/conversation, 60/15 min et 900/15 min) ; notification e-mail à la création **et** aux nouveaux messages visiteur, **max 1 / 15 min / conversation** ; ajout `POST /api/chat/conversations/:id/ping` (présence, 10–15 s, « en ligne » < 30 s). |
| 1.4.2 | 2026-10-26 | `PATCH /api/auth/password` : `newPassword` limité aussi à **72 octets UTF-8** (bcrypt n'utilise que les 72 premiers octets ; on refuse plutôt que tronquer en silence) → `400 VALIDATION_ERROR` sur `newPassword`. Le login et `currentPassword` (1..200) sont inchangés. |
| 1.4.3 | 2026-10-26 | Précisions rédactionnelles, **contrat inchangé** : le chat n'a plus de bot FAQ ni de bouton « Parler à Ressane » (décision utilisateur) ; la conversation est créée au premier envoi (`POST /api/chat/conversations` avec `message`). « Bot » dans les pots de miel = robot spammeur. |
| 1.5 | 2026-10-26 | §6 bis **bureau configurable** (rétrocompatible) : `wallpaperMode` `"scene" \| "image"` (`"three"` = alias lu/accepté, jamais renvoyé) + `wallpaperScene` (slug, liste côté client, défaut `city-night`) ; nouveaux objets `photoWidget { enabled, imageUrl, size }`, `headline { enabled, title, subtitle }`, `widgets { calendar }` ; `PATCH` en fusion par objet imbriqué, `{}` ou objet imbriqué vide → 400 ; `GET` renvoie l'objet complet avec défauts. |
| 1.5.1 | 2026-10-26 | Précision §6 bis : `{}` suit la convention commune des PATCH (« Données invalides. » + détail `path: ""` « Au moins un champ à modifier est requis. »), au lieu de « Aucune modification. » ; objet imbriqué vide après `strip` → 400 ; objet imbriqué `null` → 400. |
| 1.5.2 | 2026-10-27 | Rédactionnel, **contrat inchangé** : la convention commune des PATCH (corps vide → « Données invalides. » + détail `path: ""` « Au moins un champ à modifier est requis. ») est désormais écrite au §0 ; confirme la v1.5.1 pour `PATCH /api/settings` (le message principal « Aucune modification. » encore renvoyé par le backend et attendu par `tests/api/settings.test.ts` est **non conforme**). |
| 1.6 | 2026-10-27 | **Rétrocompatible.** §3 bis : upload de **vidéos** (`video/mp4`, `video/webm`, signature `ftyp`/EBML, `UPLOAD_VIDEO_MAX_MB` défaut 50) et de **PDF** (`%PDF-`, 10 Mo), champ `kind` dans la réponse ; `/uploads/*` accepte `Range` (206/416), PDF `inline` ; CSP `media-src`/`frame-src`. §6 bis : `wallpaperMode` `"video"` + `wallpaperVideoUrl` (requis en mode vidéo) + `wallpaperVideoPosterUrl` ; `cvUrl` (non nullable, défaut `/assets/CV-MESSIOUGHI-RESSANE.pdf`) ; `headline.backdrop` `none\|glass` (défaut `glass`). Nouveau §6 quater **Terminal** (commandes déclaratives, aucune exécution serveur, CRUD admin + ordre, noms réservés `help/clear/whoami/ls/history`, `open-url` = nouvel onglet, code `409 COMMAND_TAKEN`). *Révisée le même jour avant toute implémentation (décision utilisateur)* : Safari interne, `GET /api/github/profile`, `GITHUB_*`, code `502 UPSTREAM_UNAVAILABLE` et `open-url.inSafari` **retirés** — GitHub et LinkedIn ouvrent les vrais sites dans un nouvel onglet. |
| 1.6.1 | 2026-10-27 | Précision §0 / §6 quater : `print.lines` n'est pas `trim()`é (indentation conservée), seule exception au trim des chaînes. Implémentation backend déjà conforme. |
| 1.7 | 2026-10-27 | **Rétrocompatible.** Safari interne rétabli (décision utilisateur) : §6 quinquies `GET /api/github/profile` (cache 1 h, `502 UPSTREAM_UNAVAILABLE`, `GITHUB_USERNAME`/`GITHUB_TOKEN`) ; Terminal `open-url.inSafari` (défaut false), action `system` (`fullscreen|login|logout|theme-toggle|lock`, client seul), noms à 1 ou 2 mots, seed v1.7 par migration ; apps jeux `snake`, `chess`, `tetris`. §6 bis : `desktop` (`items` fusionnés par id : position %, masquage, libellé, icône ; `shortcuts` open-app/open-url/open-file) et `spotify` (`enabled`, `embedUrl` normalisé) ; CSP `frame-src https://open.spotify.com`. §6 sexies vidéos QuickTime (CRUD + ordre). |
| 1.7.1 | 2026-10-27 | Décision utilisateur : **plus de Spotify** — réglage `spotify` et `frame-src https://open.spotify.com` retirés (clé ignorée). Upload `kind: "audio"` (mp3, m4a, aac, ogg, wav, flac ; signatures ; `UPLOAD_AUDIO_MAX_MB` défaut 20). §6 septies `/api/tracks` (bibliothèque audio, CRUD + ordre). App `music`. |
| 1.7.2 | 2026-10-27 | Terminal (rétrocompatible) : `hidden` (défaut false), `trigger` (séquence de touches, défaut null), action `effect` (client seul), jetons d'arguments `{args}` `{1}` `{2}` dans `print`/`open-url` ; Safari : page « Ce site ne peut pas être affiché dans le portfolio » pour les URL tierces ; seed v1.7.2 par migration. |
| 1.7.3 | 2026-10-27 | Nom réservé `man` ajouté (intégrée client) ; réservation sur le nom complet. |
| 1.8 | 2026-10-27 | **Rétrocompatible.** §6 bis réglage `boot` (démarrage MS-DOS : lignes ≤ 500 avec couleur, délai, `hidden` + `hiddenChance`, `welcomeText`, `showAvatar`, `speed`). §6 octies historique des commandes Terminal (POST public avec consentement client, sans IP ni UA, limiteur 60/10 min ; admin : liste filtrée, CSV, suppression ; purge 90 j). CSP `frame-src https://www.youtube-nocookie.com`. Terminal : action `music` (client seul). |
| 1.8.1 | 2026-10-27 | Performance (rétrocompatible) : variantes WebP 480/960/1600 générées à l'upload (sharp, original réécrit sans métadonnées, orientation appliquée, > 40 MP → 400), nommage `/uploads/<uuid>-w<largeur>.webp` immutable ; `variants` dans la réponse d'upload ; `imageVariants` dans `Project`, `BlogPost`, `SiteSettings`, `Video`, `Track` ; script `images:backfill`. CSP : Google Fonts retiré (polices auto-hébergées). |
| 1.9 | 2026-10-28 | **Rétrocompatible.** §6 nonies Safari navigateur : `GET /api/browser/check` (HEAD/GET limité, X-Frame-Options / frame-ancestors, 5 redirections, **protection SSRF** avec épinglage DNS, 5 s, 64 Ko, cache 10 min, 30/min/IP), iframe sandboxée sans `allow-top-navigation`. §6 bis réglage `linkedin` (page profil éditable, badge officiel après consentement). CSP `frame-src https:`, `script-src`/`style-src` + `platform.linkedin.com`. Correctifs de l'audit (`docs/SECURITY-AUDIT.md`) : `POST /api/auth/logout` (S-03), journalisation minimale + IP tronquée + 30 j (S-01/S-02), GIF ré-encodé + CSP `sandbox` sur `/uploads` (S-05), chemins internes normalisés (S-06), iframe YouTube sandboxée (S-04). Revue de conception securite : `frame-ancestors 'none'` + `X-Frame-Options: DENY` sur l'application (`'self'` pour `/uploads`, `/assets`), `script-src` au chemin exact du badge, hôte réel toujours affiché + bandeau « Site externe », précisions check (IP ambiguës, punycode, `Location` relative, flux coupé à 64 Ko, `title` ≤ 200). |
| 1.9.1 | 2026-10-29 | **Rétrocompatible, durcissement (audit S1)** : §3 bis `/assets/<inexistant>` → 404 JSON, jamais la SPA (S-13) ; §6 nonies SSRF : IPv6 en **liste blanche** `2000::/3` moins `2001::/23` et `2001:db8::/32`, IPv4 embarquées (`::ffff:0:0/96`, `64:ff9b::/96`, `2002::/16`) vérifiées comme IPv4, + `192.88.99/24` (S-14) ; `self` reconnu avec point final (S-16) ; `TRUST_PROXY` : CIDR plus large que `/8` (v4) ou `/16` (v6) refusé au démarrage (S-17) ; badge LinkedIn isolé dans une `<iframe srcdoc>` sandbox **sans** `allow-same-origin` (origine opaque) **et** jamais chargé pendant une session admin (S-15, arbitrage team-lead ; iframe retirée du DOM à la connexion admin, pas de rechargement) ; CSP badge : `script-src` + `https://badges.linkedin.com/profile`, `style-src` + `https://static.licdn.com`. |
| 1.10 | 2026-10-29 | **Rétrocompatible.** §6 decies **Easter eggs** (table dédiée `easter_eggs` ; déclencheurs `terminal`, `keys` (Konami), `word`, `clicks`, `date`, `visits` ; étapes chaînées avec délai réutilisant `TerminalLeafAction` ; `once`/`always` ; compteur `POST …/hits` ; code `409 TRIGGER_TAKEN` ; unicité croisée avec les commandes Terminal). §6 quater : actions partagées `rain`, `notify`, `wallpaper` (temporaire), `sound`, `splash` ; intégrée réservée `cv download`. §6 bis : `accentColor` (8 presets macOS, défaut **orange**, AA), `cvButton`, `visitorWidget`, `analytics`. §6 undecies **Visites** (exemptée de consentement CNIL : sans cookie, HMAC IP+UA au sel quotidien supprimé à la rotation, robots/GPC/DNT/admin exclus, opposition locale ; beacons début/fin ; résumé public ; liste, stats jour/semaine, top pages/référents, CSV protégé, suppression ; conservation 1..13 mois, défaut 13). Limiteurs §7. *Complétée le même jour avant toute implémentation (décision utilisateur)* : §6 duodecies **parcours** (`POST /api/visits/:visitId/events`, Safari sans query, apps, pages, commandes reliées par `sessionId` = `visitId`) et **replay rrweb** (chunks gzip ≤ 256 Ko, 2 Mo / 30 min par session, `409 REPLAY_LIMIT_REACHED`, masquage obligatoire, lecteur isolé en origine opaque, 30 j) ; §6 terdecies **information sans consentement** (notification « OK », YouTube et badge LinkedIn en click-to-load, opposition locale, GPC, base légale intérêt légitime, page Confidentialité, Admin > RGPD, registre des traitements) ; §6 octies : plus de consentement, `sessionId` = `visitId`, conservation réglable ; réglages `analytics.*Retention*`, `replayEnabled`, `privacy`. *Révision finale le même jour (décision utilisateur + arbitrage de l'avis S2)* : **aucune opposition intégrée, GPC/DNT ignorés** (seuls robots et admin exclus ; droits par e-mail avec l'id de session) ; R-01 `visitor` effacé à J+1 après agrégat `visit_daily`, `createdAt` à la minute, « pseudonymisées » ; R-02 sel en mémoire seulement (plus de `visit_salts`) ; R-04 `path` regex + liste blanche `PUBLIC_ROUTES` ; R-05 `sound`/`wallpaper`/`notify.iconUrl` limités à `/uploads`/`/assets`, `open-url` interdit pour `date`/`visits` ; R-06 5 visiteurs distincts / IP tronquée / jour ; mémoire locale des eggs sans condition. *Arbitrage de l'avis S2 replay (R-09 à R-24)* : R-09 refusé et R-10 refusé en partie (risque accepté, consigné §6 terdecies) ; R-13/R-14 masquage (`rr-mask` : query de la barre Safari, titres d'onglets, Spotlight) et blocage (widget et notifications du chat, iframes de même origine) ; R-16 32 Mo décompressés par session + `GET /api/replays` paginé (`fromSeq`, `nextSeq`) ; R-17 quota global `replayQuotaMb` avec purge des plus anciens ; R-18 décompression bornée ; R-19 écritures liées à l'empreinte du jour ; R-20 URL Safari renormalisée serveur, titre ≤ 120 ; R-22/R-23 `event.source`, CSP `<meta>` stricte du lecteur ; R-24 profondeur/taille bornées, `meta http-equiv` refusé. *Compléments* : R-27 avertissement d'enregistrement affiché au démarrage du Terminal ; R-04 `PUBLIC_ROUTES` = liste réelle du client (`admin` exclu). R-25, R-26 et R-28 relayés à l'utilisateur (décision inchangée : aucun opt-out). *Révision lecteur (F58)* : iframe `srcdoc` du lecteur en `allow-scripts allow-same-origin` (rrweb-player 2.1.7 l'exige), la CSP `<meta>` stricte devient la barrière principale ; sous-domaine dédié envisagé plus tard. |
| 1.11 | 2026-10-30 | **Rétrocompatible.** §6 quattuordecies : **Plans** (`/api/places`, arrondi serveur selon `precision`, `home` → ville par défaut), **`/api/geo/search`** (proxy Nominatim : 1 req/s, cache 7 j, UA identifié, 20/min/IP), **Terre** (MapLibre globe + NASA GIBS), CSP tuiles + `worker-src blob:` ; eggs `geo` et `fibonacci` ; **indices** `/api/hints` ; **Assistant** `/api/assistant/qa` (sans LLM ni marque Anthropic) ; réglages `theme`, `skull`, `assistant` ; seed `skull` et `rcode`. §6 duodecies (décision utilisateur) : replay **sans masquage** de Safari/onglets/Spotlight/saisies (mots de passe toujours masqués ; Admin/Contact/chat/connexion bloqués), événements `wallpaper` et `frame`, `mouseTail`, panneau « Site visité ». *Avis S3 intégré* : R-29 paramètres sensibles masqués dans `frame.url` ; R-30 `maskInputFn` (autocomplete sensibles, `data-sensitive`) ; R-32/R-33/R-34/R-35 durcissement de `/api/geo/search` (file 20, 5 s, 1000/j, `403 FORBIDDEN_ORIGIN`, `URLSearchParams`, zod, LRU) ; R-37/R-38 arrondi public des eggs `geo`, avertissement domicile ; R-40 CSP exacte ; R-41 style local ; R-43/R-44 Markdown et regex ; R-45 import ≤ 64 Ko ; R-46/R-47 panneau « Site visité » en texte, URL déclarée. *Révision utilisateur (même jour, avant implémentation)* : **GPS dans le Terminal** (formats décimal et DMS, intégrée `geo`, `geoBus`, vol vers Terre) ; Plans : précision **exacte par défaut**, aide discrète au lieu d'avertissement ; thèmes : **plus de préréglages**, `savedThemes` nommés ; indices : **aucun seed**, `value` libre, emplacements sans barre de menus, `terminal` révélé seulement par l'action `hint` ; **recommandations** (app Notes, `/api/recommendations`, modération, pot de miel, 3/24 h, rejets purgés) ; R-29 assoupli (seuls les paramètres secrets retirés) ; précisions qa : `noticeVersion` = 1 sur base neuve, formule d'arrondi, 400 `path` `""` au-delà des maxima. *Avis S3 sur les révisions* : R-49 contrôle strict de l'hôte LinkedIn + `rel` ; R-50 `Origin` absent → 403, plafond global de 50 `pending` ; R-51 case `publishConsent` obligatoire ; R-52 e-mail échappé, lien sans jeton ; GPS ≤ 200 caractères. Filtre R-29 étendu à `secret`, `sig`, `jwt` ; réglage `eraseEmailOnApproval` (défaut false), e-mail effaçable à la main. |
| 1.12 | 2026-10-30 | **Rétrocompatible.** §6 quindecies : **modèle de blocs** `Block[]` (JSON strict zod, jamais de HTML : paragraphe/titres/listes/citation/code/image/galerie/vidéo upload ou YouTube par `videoId`/séparateur/espacement/colonnes/CTA, alignement, largeur, fond ; URL règle https/mailto/interne ; ≤ 300 blocs, ≤ 300 médias, ≤ 512 Ko) ; blog `format` `markdown`\|`blocks` (défaut markdown) ; **pages libres** `/api/pages` ; **Livre** `/api/comics` (albums → pages → cases → bulles en %) ; réglage **`statusBar`** (disponibilité, batterie, Wi-Fi) ; **connexions** `/api/connections` (saisie manuelle, aucune intégration LinkedIn) ; `POST /api/visits/reset-total` (confirmation `RESET`, stats conservées) ; **Corbeille Finder** `/api/trash` + `409 NAME_TAKEN` ; **messages vocaux** `/api/voice-messages` (multipart ≤ 2 Mo, ≤ 120 s, octets magiques, stockage privé hors `/uploads`, origine, 3/24 h, 50 non écoutés, 200 Mo, consentement, 90 j) ; `Permissions-Policy` `microphone=(self)` ; CSP Terre EOX s2cloudless 2016 (CC BY 4.0) + DEM Terrarium ; `PUBLIC_ROUTES` + `page`, `livre`, `corbeille`, `memo-vocal`. iPhone, Dock Applications, « Redémarrer… », performances : client seul (PLAN §1 decies). *Compléments (même jour)* : notification de confidentialité réduite au titre « Confidentialité » + « Plus d'infos » / « OK », `noticeText` non affiché (§6 terdecies) ; origines Terre exactes `tiles.maps.eox.at` et `elevation-tiles-prod.s3.amazonaws.com`, attributions, zoom 15, risque licence commerciale EOX consigné. *Avis S4 intégré (même jour, avant implémentation)* : R-53 (URL : `\\`, contrôle, bidi, contrôle d'origine client), R-54 (`MediaUrl` regex), R-55/R-56 (Tiptap sans `getHTML`, liste blanche), R-57, R-58, R-60, R-61, R-62/R-63/R-64 (ordre et limites multer, `wx`), R-66 accepté, R-67, R-68 (`consentAt`, `consentVersion`, orphelins), R-69 (`allow` des iframes, jamais de `getUserMedia` automatique), R-70, R-72 (pas d'action `restart`), R-73. R-59 et R-71 soumis au team-lead. *Arbitrage team-lead* : R-53→R-73 adoptés ; **R-59 : photos des connexions téléversées uniquement**, accord des personnes à la charge de l'utilisateur, retrait sur demande. *Compléments backend* : `createApp({ voiceDir })` facultatif (temporaire si `:memory:`), `rateLimits.voice`, pages et albums en clés strictes avec `blocks`/`pages` requis à la création, `GET /api/pages` renvoie `blocks` en admin seulement, `GET /api/comics` toujours sans `pages` avec `pageCount`. R-71 : transfert AWS (États-Unis) accepté ; R-68 : rotation des sauvegardes 30 j. |
