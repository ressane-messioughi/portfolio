# Déploiement sur VPS avec PM2 (sans Docker)

Guide pas à pas pour mettre **ressane.fr** en ligne sur un VPS Debian 12 ou Ubuntu 22.04/24.04.
Une seule application Node sert l'API **et** le client construit (`SERVE_CLIENT=true`) ; Nginx est devant, en HTTPS.

```
Internet ──443──> Nginx (TLS, gzip, journaux sans IP complète) ──> 127.0.0.1:3001 Node/Express (PM2) ──> SQLite + fichiers
```

Conventions de ce guide :
- `$` = commande lancée par **ton compte d'administration** (sudo) ; `ressane$` = commande lancée par l'utilisateur système **`ressane`** (`sudo -iu ressane`).
- Code : `/var/www/ressane.fr` · Données : `/var/lib/ressane/{data,uploads}` (hors du dossier du code) · Sauvegardes : `/var/backups/ressane`.
- **Aucun secret dans ce document.** Les valeurs entre `<…>` sont à remplacer.

> Hébergeur du VPS : **à compléter dans Confidentialité** (nom et pays : Admin > RGPD / `docs/CONTENT.md` §11 et §14).

---

## 1. Prérequis du VPS

```bash
$ sudo apt update && sudo apt full-upgrade -y
$ sudo apt install -y curl ca-certificates gnupg git rsync build-essential python3 sqlite3 nginx certbot python3-certbot-nginx ufw
```
- `build-essential` + `python3` : compilation de **better-sqlite3** (et de **sharp** si son binaire précompilé n'est pas disponible).
- `sqlite3` : sauvegardes à chaud (`.backup`).

**Node.js 22 LTS** (dépôt NodeSource) :
```bash
$ curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
$ sudo bash /tmp/nodesource_setup.sh
$ sudo apt install -y nodejs
$ node -v    # doit afficher v22.x
$ npm -v
```

**PM2** (version exacte, publiée depuis plus de deux mois ; licence AGPL-3.0, utilisée comme outil, non modifiée) :
```bash
$ sudo npm install -g pm2@7.0.4
$ pm2 -v     # 7.0.4
```

---

## 2. Utilisateur système et dossiers

```bash
$ sudo adduser --system --group --home /home/ressane --shell /bin/bash ressane
$ sudo mkdir -p /var/www/ressane.fr /var/lib/ressane/data /var/lib/ressane/uploads /var/backups/ressane
$ sudo chown -R ressane:ressane /var/www/ressane.fr /var/lib/ressane /var/backups/ressane
$ sudo chmod 750 /var/lib/ressane /var/backups/ressane
```
L'application tourne **toujours** sous `ressane`, jamais sous root.

### Transfert du code

**Option A — rsync depuis le Mac** (dans le dossier `NewPortfolio`) :
```bash
rsync -avz --delete \
  --exclude node_modules --exclude '*/node_modules' --exclude '*/dist' \
  --exclude backups --exclude test-results --exclude playwright-report --exclude blob-report --exclude coverage --exclude shots \
  --exclude '.env' --exclude '.env.dev' --exclude '.env.production' \
  --exclude server/data --exclude server/uploads \
  --exclude .DS_Store --exclude .claude \
  ./ <compte-admin>@<ip-du-vps>:/tmp/ressane-src/
```
Puis sur le VPS :
```bash
$ sudo rsync -a --delete --exclude .env.production /tmp/ressane-src/ /var/www/ressane.fr/
$ sudo chown -R ressane:ressane /var/www/ressane.fr && rm -rf /tmp/ressane-src
```
> `--exclude .env.production` côté VPS protège le fichier de production de `--delete`.

**Option B — git** (si le projet est dans un dépôt privé) :
```bash
$ sudo -iu ressane
ressane$ git clone <url-du-depot> /var/www/ressane.fr
```

---

## 3. Installation et build

```bash
$ sudo -iu ressane
ressane$ cd /var/www/ressane.fr
ressane$ npm ci                 # dépendances des 2 workspaces (lock partagé) ; compile better-sqlite3 si besoin
ressane$ npm run build          # = npm run build -w client (tsc -b && vite build) && npm run build -w server (tsc + copie des migrations)
```
Résultat attendu : `client/dist/` (site) et `server/dist/` (API, avec `server/dist/db/migrations/`).
`VITE_API_URL` doit rester **vide** au build (même origine).

Contrôle rapide :
```bash
ressane$ ls client/dist/index.html server/dist/index.js server/dist/db/migrations | head
```

---

## 4. Fichier `.env.production`

Le serveur ne lit lui-même que `.env` ; **en production, `ecosystem.config.cjs` lit `.env.production` et le transmet à PM2** (sans interpolation des `$`). Ne crée **pas** de `.env` en production.

### 4.1 Générer les secrets (sur le VPS)

```bash
ressane$ cd /var/www/ressane.fr
ressane$ openssl rand -hex 32                     # → JWT_SECRET (64 caractères)
ressane$ node server/dist/scripts/hashPassword.js # saisie masquée → hash bcrypt "$2b$12$…" pour ADMIN_PASSWORD_HASH
```
Ne passe jamais le mot de passe en argument (visible dans `ps` et l'historique).

### 4.2 Contenu (exemple **sans secret**)

```bash
ressane$ nano /var/www/ressane.fr/.env.production
```
```dotenv
# ── Général ──────────────────────────────────────────────
NODE_ENV=production
# Adresse et port d'écoute de l'API : boucle locale seulement, Nginx seul y accède (ufw, étape 8, en seconde barrière).
HOST=127.0.0.1
PORT=3001
# Origines du site (CORS + contrôle d'origine des recommandations et messages vocaux), sans slash final
CORS_ORIGIN=https://ressane.fr,https://www.ressane.fr
APP_TIMEZONE=Europe/Paris
# Express sert client/dist (forcé à true par ecosystem.config.cjs)
SERVE_CLIENT=true
# Nginx sur la même machine → seul 127.0.0.1/::1 est de confiance pour X-Forwarded-For. Jamais "true".
TRUST_PROXY=loopback

# ── Stockage (chemins ABSOLUS, hors du dossier du code) ──
DATABASE_PATH=/var/lib/ressane/data/portfolio.db
# Messages vocaux : dossier automatique <dossier de DATABASE_PATH>/voice → /var/lib/ressane/data/voice (privé, jamais servi)
UPLOAD_DIR=/var/lib/ressane/uploads
UPLOAD_MAX_MB=5
UPLOAD_VIDEO_MAX_MB=50
UPLOAD_AUDIO_MAX_MB=20

# ── Admin ────────────────────────────────────────────────
JWT_SECRET=<résultat de openssl rand -hex 32>
JWT_EXPIRES_IN=2h
ADMIN_EMAIL=<ton-email-admin>
# TOUJOURS entre apostrophes simples (le hash contient des "$")
ADMIN_PASSWORD_HASH='$2b$12$<reste-du-hash-genere>'
# ADMIN_PASSWORD est INTERDIT en production (refus au démarrage)

# ── E-mails (contact, chat, recommandations, messages vocaux) ──
MAIL_ENABLED=true
SMTP_HOST=<smtp.fournisseur.tld>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<identifiant-smtp>
SMTP_PASS=<mot-de-passe-smtp-ou-d-application>
MAIL_FROM="Portfolio Ressane <no-reply@ressane.fr>"
MAIL_TO=<adresse-de-reception>

# ── GitHub (page GitHub de Safari) ───────────────────────
GITHUB_USERNAME=ressane-messioughi
# Facultatif (jeton sans scope)
GITHUB_TOKEN=
```

| Variable | Rôle |
|---|---|
| `NODE_ENV` | `production` : refuse `ADMIN_PASSWORD`, désactive le contenu de démo, active les durcissements. |
| `HOST` | Adresse d'écoute : `127.0.0.1` (forcée aussi par `ecosystem.config.cjs`) → le 3001 n'est joignable que localement. Défaut `0.0.0.0` (Docker uniquement). |
| `PORT` | Port d'écoute de l'API (Nginx → `127.0.0.1:3001`). |
| `CORS_ORIGIN` | Origines autorisées (CORS, contrôle `Origin` des formulaires publics). |
| `APP_TIMEZONE` | Fuseau de « aujourd'hui » (relances, stats du jour). |
| `SERVE_CLIENT` | Express sert `client/dist` + repli SPA. |
| `TRUST_PROXY` | Proxys de confiance pour l'IP réelle (`loopback` : Nginx local). |
| `DATABASE_PATH` | Fichier SQLite (+ `-wal`, `-shm`) ; son dossier contient aussi `voice/`. |
| `UPLOAD_DIR` | Fichiers téléversés, servis sur `/uploads/…`. |
| `UPLOAD_*_MAX_MB` | Tailles max (images, vidéos, audio). Nginx doit accepter ≥ `UPLOAD_VIDEO_MAX_MB` sur `/api/uploads`. |
| `JWT_SECRET` | Signature des sessions admin (≥ 32 caractères, aléatoire). Le changer déconnecte l'admin. |
| `JWT_EXPIRES_IN` | Durée d'une session admin (2h recommandé). |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` | Amorçage du compte admin au **premier** démarrage seulement (ensuite la base fait foi ; voir § 12 pour la récupération). |
| `MAIL_*`, `SMTP_*` | Envoi des notifications ; vide ou `MAIL_ENABLED=false` = pas d'e-mail (tout reste en base). |
| `GITHUB_*` | Profil GitHub affiché dans Safari (cache 1 h). |

```bash
ressane$ chmod 600 /var/www/ressane.fr/.env.production
```

---

## 5. Migration des données de dev (depuis le Mac)

Sur le Mac, **serveur de dev arrêté**, dans `NewPortfolio` :
```bash
sqlite3 server/data/portfolio.db ".backup 'server/data/portfolio-export.db'"
rsync -avz server/data/portfolio-export.db <compte-admin>@<ip-du-vps>:/tmp/portfolio.db
rsync -avz server/uploads/ <compte-admin>@<ip-du-vps>:/tmp/uploads/
[ -d server/data/voice ] && rsync -avz server/data/voice/ <compte-admin>@<ip-du-vps>:/tmp/voice/
rm server/data/portfolio-export.db
```
Sur le VPS (application **arrêtée** : `sudo -iu ressane pm2 stop ressane-portfolio` si elle tourne déjà) :
```bash
$ sudo install -o ressane -g ressane -m 640 /tmp/portfolio.db /var/lib/ressane/data/portfolio.db
$ sudo rsync -a /tmp/uploads/ /var/lib/ressane/uploads/
$ [ -d /tmp/voice ] && sudo rsync -a /tmp/voice/ /var/lib/ressane/data/voice/
$ sudo chown -R ressane:ressane /var/lib/ressane
$ sudo rm -rf /tmp/portfolio.db /tmp/uploads /tmp/voice
```
- Les **migrations** s'appliquent seules au démarrage.
- Le **compte admin** de la base copiée reste celui du dev (la base fait foi) : change le mot de passe dans Admin > Compte après la mise en ligne, ou applique `reset-admin` (§ 12).
- Pense à supprimer dans l'Admin les sessions de test (Visites, replays) si tu ne veux pas les garder.

---

## 6. PM2

`ecosystem.config.cjs` (racine du projet) : **mode fork, 1 instance** (SQLite), `max_memory_restart` 700 Mo, arrêt propre en 12 s, journaux horodatés dans `~ressane/.pm2/logs/`.

```bash
$ sudo -iu ressane
ressane$ cd /var/www/ressane.fr
ressane$ pm2 start ecosystem.config.cjs
ressane$ pm2 status                     # ressane-portfolio : online
ressane$ curl -s http://127.0.0.1:3001/api/health   # {"status":"ok",...,"db":"ok"}
ressane$ pm2 save                       # mémorise la liste des processus
```

Démarrage automatique au boot (systemd) :
```bash
ressane$ pm2 startup systemd -u ressane --hp /home/ressane
# PM2 affiche une commande « sudo env PATH=… pm2 startup systemd -u ressane --hp /home/ressane » :
$ <copier-coller la commande affichée, avec ton compte sudo>
$ sudo systemctl status pm2-ressane     # active (running)
```
> `pm2 save` écrit `~/.pm2/dump.pm2`, qui contient les variables d'environnement (donc les secrets) : `chmod 600 /home/ressane/.pm2/dump.pm2`.

Rotation des journaux :
```bash
ressane$ pm2 install pm2-logrotate
ressane$ pm2 set pm2-logrotate:max_size 10M
ressane$ pm2 set pm2-logrotate:retain 30
ressane$ pm2 set pm2-logrotate:compress true
```
(30 jours au plus, conforme à la durée des journaux annoncée dans Confidentialité.)

Commandes utiles :
```bash
ressane$ pm2 status
ressane$ pm2 logs ressane-portfolio --lines 100
ressane$ pm2 reload ressane-portfolio                     # redémarrage (1 instance : coupure d'environ 1 s)
ressane$ pm2 reload ecosystem.config.cjs --update-env && pm2 save   # après modification de .env.production
ressane$ pm2 monit
```

---

## 7. Nginx + HTTPS

1. **Certificat d'abord** (Nginx par défaut encore actif, DNS `ressane.fr` et `www.ressane.fr` → IP du VPS) :
```bash
$ sudo mkdir -p /var/www/certbot
$ sudo certbot certonly --nginx -d ressane.fr -d www.ressane.fr --agree-tos -m <ton-email> --no-eff-email
```
2. **Configuration du site** : copier `docs/deploy/nginx.conf` (déjà prêt : proxy `127.0.0.1:3001`, en-têtes `X-Forwarded-*`/`X-Real-IP`, `Range`/`If-Range`, `client_max_body_size 55m` sur `/api/uploads` (vidéo 50 Mo + marge multipart), `3m` sur `/api/voice-messages`, `1m` ailleurs, `access_log off` sur `/api/visits` et `/api/replays/`, journaux à IP tronquée, gzip, HSTS, redirections HTTP→HTTPS et www→apex) :
```bash
$ sudo cp /var/www/ressane.fr/docs/deploy/nginx.conf /etc/nginx/sites-available/ressane.fr
$ sudo ln -s /etc/nginx/sites-available/ressane.fr /etc/nginx/sites-enabled/ressane.fr
$ sudo rm -f /etc/nginx/sites-enabled/default
$ sudo nginx -t && sudo systemctl reload nginx
```
- Les en-têtes de sécurité (CSP, X-Frame-Options, Permissions-Policy…) et le **cache des assets** (`Cache-Control: immutable` sur les fichiers hachés et `/uploads`) viennent d'**Express** : ne pas les dupliquer dans Nginx.
- Le fichier contient `map` et `log_format` (contexte `http`) : il doit rester inclus depuis `sites-enabled` (inclus dans `http {}` par défaut sur Debian/Ubuntu).
3. **Renouvellement** : automatique (timer `certbot.timer`). Test : `sudo certbot renew --dry-run`.

---

## 8. Pare-feu

```bash
$ sudo ufw default deny incoming
$ sudo ufw default allow outgoing
$ sudo ufw allow 22/tcp
$ sudo ufw allow 80/tcp
$ sudo ufw allow 443/tcp
$ sudo ufw enable
$ sudo ufw status verbose   # seulement 22, 80, 443
```
Le port **3001 n'est jamais ouvert** : l'API écoute sur `127.0.0.1` (`HOST`) et ufw le bloque en plus.
> Si SSH écoute sur un autre port, ouvre-le **avant** `ufw enable`.

---

## 9. Sauvegardes (quotidiennes, rotation 30 jours)

Script `/usr/local/bin/ressane-backup` :
```bash
$ sudo tee /usr/local/bin/ressane-backup >/dev/null <<'EOF'
#!/bin/sh
# Sauvegarde quotidienne : base (à chaud, cohérente), uploads, messages vocaux. Rotation 30 jours (registre, R-68).
set -eu
DEST=/var/backups/ressane
DATA=/var/lib/ressane
STAMP=$(date +%Y-%m-%d_%H%M)
TMP="$DEST/.tmp-$STAMP"
umask 077
mkdir -p "$TMP"
sqlite3 "$DATA/data/portfolio.db" ".backup '$TMP/portfolio.db'"
sqlite3 "$TMP/portfolio.db" "PRAGMA integrity_check;" | grep -qx ok
tar -C "$DATA" -czf "$TMP/uploads.tar.gz" uploads
if [ -d "$DATA/data/voice" ]; then tar -C "$DATA/data" -czf "$TMP/voice.tar.gz" voice; fi
mv "$TMP" "$DEST/$STAMP"
find "$DEST" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime +30 -exec rm -rf {} +
echo "Sauvegarde OK : $DEST/$STAMP"
EOF
$ sudo chmod 755 /usr/local/bin/ressane-backup
$ sudo -u ressane /usr/local/bin/ressane-backup     # test
```
Cron quotidien (3 h 15) pour l'utilisateur `ressane` :
```bash
$ echo '15 3 * * * ressane /usr/local/bin/ressane-backup >> /var/backups/ressane/backup.log 2>&1' | sudo tee /etc/cron.d/ressane-backup
$ sudo chmod 644 /etc/cron.d/ressane-backup
```
> Copie hors du VPS recommandée (ex. `rsync` régulier vers ton Mac ou un stockage externe), **en conservant la même rotation de 30 jours**.

### Restauration

```bash
$ sudo -iu ressane pm2 stop ressane-portfolio
$ B=/var/backups/ressane/<AAAA-MM-JJ_HHMM>
$ sudo -u ressane cp /var/lib/ressane/data/portfolio.db /var/lib/ressane/data/portfolio.db.avant-restauration
$ sudo rm -f /var/lib/ressane/data/portfolio.db-wal /var/lib/ressane/data/portfolio.db-shm
$ sudo install -o ressane -g ressane -m 640 "$B/portfolio.db" /var/lib/ressane/data/portfolio.db
$ sudo -u ressane tar -C /var/lib/ressane -xzf "$B/uploads.tar.gz"
$ [ -f "$B/voice.tar.gz" ] && sudo -u ressane tar -C /var/lib/ressane/data -xzf "$B/voice.tar.gz"
$ sudo -iu ressane pm2 start ressane-portfolio
$ curl -s http://127.0.0.1:3001/api/health
```

---

## 10. Mise à jour du site

```bash
# 0. Sauvegarde AVANT (les migrations s'appliquent automatiquement au démarrage)
$ sudo -u ressane /usr/local/bin/ressane-backup

# 1. Nouveau code : rsync (§ 2, option A) ou git
$ sudo -iu ressane
ressane$ cd /var/www/ressane.fr
ressane$ git pull --ff-only          # (option git)

# 2. Dépendances + build
ressane$ npm ci
ressane$ npm run build

# 3. Redémarrage + contrôle
ressane$ pm2 reload ressane-portfolio
ressane$ pm2 logs ressane-portfolio --lines 30 --nostream
ressane$ curl -s http://127.0.0.1:3001/api/health
```
Si le démarrage échoue après une migration : `pm2 stop`, restauration (§ 9) **et** retour au code précédent, puis `npm ci && npm run build && pm2 start`.
Si `docs/deploy/nginx.conf` a changé : recopier puis `sudo nginx -t && sudo systemctl reload nginx`.

---

## 11. Vérifications après mise en ligne

```bash
# Santé
curl -s https://ressane.fr/api/health
# En-têtes de sécurité (CSP, HSTS, X-Frame-Options, Permissions-Policy avec microphone=(self), nosniff)
curl -sI https://ressane.fr/ | grep -iE 'content-security-policy|strict-transport|x-frame|permissions-policy|x-content-type'
# Compression
curl -sI -H 'Accept-Encoding: gzip' https://ressane.fr/ | grep -i content-encoding
# Redirections
curl -sI http://ressane.fr/ | head -3 ; curl -sI https://www.ressane.fr/ | head -3
# Range (206) sur un fichier téléversé
curl -s -o /dev/null -w '%{http_code}\n' -H 'Range: bytes=0-99' https://ressane.fr/uploads/<un-fichier-existant>
# Le port 3001 ne doit PAS répondre depuis l'extérieur (depuis le Mac)
curl -m 5 http://<ip-du-vps>:3001/api/health || echo "fermé : OK"
```
Dans le navigateur :
- [ ] Bureau, apps, iPhone (mobile réel) et Admin fonctionnent ; connexion admin OK.
- [ ] **Upload d'une vidéo de ~50 Mo** dans l'Admin : succès (sinon `413` Nginx → § 12).
- [ ] Lecture d'une vidéo : la barre de progression permet de sauter (réponses **206**).
- [ ] **Admin > Visites** : une visite depuis ton téléphone (4G) montre une IP tronquée **différente** de `127.0.0.0` (sinon `TRUST_PROXY`/en-têtes Nginx).
- [ ] Message vocal de test (micro autorisé) puis écoute dans l'Admin ; e-mail de contact reçu.
- [ ] Plans/Terre : tuiles chargées, aucune erreur CSP dans la console.
- [ ] **Lighthouse** (Chrome, navigation privée, mobile puis desktop) sur `https://ressane.fr/` et `#/projets` : noter performance, LCP, CLS dans `docs/HANDOFF.md`.
- [ ] Page Confidentialité : **compléter l'hébergeur** (nom, pays) dans Admin > RGPD.

---

## 12. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `Error: … better_sqlite3.node … NODE_MODULE_VERSION` ou `invalid ELF header` | `node_modules` copié depuis le Mac, ou Node mis à jour | Ne jamais copier `node_modules` ; `ressane$ rm -rf node_modules && npm ci` (ou `npm rebuild better-sqlite3`). |
| `Could not load the "sharp" module` | binaire de plateforme manquant | `ressane$ npm rebuild sharp` (ou `rm -rf node_modules && npm ci`) ; vérifier `build-essential`. |
| `Configuration invalide : …` dans `pm2 logs` | variable manquante/invalide dans `.env.production` | Corriger, puis `pm2 reload ecosystem.config.cjs --update-env && pm2 save`. Hash : apostrophes simples. |
| `EACCES` / `SQLITE_CANTOPEN` / `SQLITE_READONLY` | droits sur `/var/lib/ressane` | `$ sudo chown -R ressane:ressane /var/lib/ressane` ; le dossier de la base doit être inscriptible (fichiers `-wal`/`-shm`). |
| `502 Bad Gateway` | l'API ne tourne pas ou n'écoute pas sur 3001 | `pm2 status`, `pm2 logs`, `curl http://127.0.0.1:3001/api/health`, `PORT` du `.env.production` = port de `upstream` Nginx. |
| `413 Request Entity Too Large` (page Nginx) | upload plus gros que `client_max_body_size` | Vérifier la `location /api/uploads` (55m) / `/api/voice-messages` (3m) puis `nginx -t && systemctl reload nginx`. `413` JSON = limite Express (`UPLOAD_*_MAX_MB`). |
| `429 Too Many Requests` partout | toutes les requêtes vues avec la même IP (127.0.0.1) | `TRUST_PROXY=loopback` et en-têtes `X-Forwarded-For` de `nginx.conf` (niveau `server`, jamais dans un `location`). Sinon attendre la fenêtre (`Retry-After`). |
| Mot de passe admin perdu | — | Mettre `ADMIN_EMAIL` + nouveau `ADMIN_PASSWORD_HASH` dans `.env.production`, puis : `ressane$ cd /var/www/ressane.fr && (set -a && . ./.env.production && set +a && node server/dist/scripts/resetAdmin.js)` |
| L'app ne redémarre pas au boot | `pm2 startup` non appliqué ou `pm2 save` oublié | Refaire § 6 (startup + save) ; `sudo systemctl status pm2-ressane`. |
| Erreurs CSP dans la console | ressource externe non prévue | Ne pas assouplir la CSP à la main : signaler (contrat `docs/API.md`). |
