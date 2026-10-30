# syntax=docker/dockerfile:1.7
# ════════════════════════════════════════════════════════════════════
#  Portfolio « bureau macOS » : image de production (client + API).
#  Garanties : docs/SECURITY-AUDIT.md §4. Usage : docs/HANDOFF.md « Déploiement Docker ».
#    docker compose build && docker compose up -d
#  Aucun secret dans l'image : tout passe par env_file (docker-compose.yml).
# ════════════════════════════════════════════════════════════════════

# Image de base épinglée par DIGEST (audit §12.3) : index multi-arch relevé le 2026-10-30 sur Docker Hub.
# Mise à jour (au moins mensuelle, correctifs de sécurité) : relever le nouveau digest du tag puis le remplacer ici :
#   docker pull node:22-bookworm-slim && docker image inspect node:22-bookworm-slim --format '{{index .RepoDigests 0}}'
ARG NODE_IMAGE=node:22-bookworm-slim@sha256:4b150b48b4116e2a22f2c39cc27025fbf4f153e2078fd3b14d159fdb5c7279da

# ─── 1. Build : client (Vite) + serveur (tsc) ───────────────────────
FROM ${NODE_IMAGE} AS build
WORKDIR /app
# Outils de compilation : repli si le binaire précompilé de better-sqlite3 est indisponible.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
RUN npm ci --no-audit --no-fund

COPY client/ client/
COPY server/ server/
# VITE_API_URL vide = même origine (Express sert client/dist).
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build -w client && npm run build -w server

# ─── 2. Dépendances de production (serveur uniquement) ──────────────
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
RUN npm ci --omit=dev -w server --no-fund \
 && npm audit --omit=dev -w server --audit-level=high \
 && npm cache clean --force
# Notices de licence tierces (libvips = LGPL-3.0-or-later, embarquée par sharp) regroupées
# en plus de leur emplacement d'origine dans node_modules (jamais supprimées).
RUN mkdir -p /licenses \
 && for d in node_modules/@img/*/; do \
      n="$(basename "$d")"; mkdir -p "/licenses/$n"; \
      cp "$d"package.json "/licenses/$n/" 2>/dev/null || true; \
      cp "$d"LICENSE* "$d"README* "$d"versions.json "/licenses/$n/" 2>/dev/null || true; \
    done

# ─── 3. Exécution : node slim, non root, sans sources ni outils ─────
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    SERVE_CLIENT=true \
    PORT=3001 \
    DATABASE_PATH=/data/portfolio.db \
    UPLOAD_DIR=/uploads
WORKDIR /app

COPY --from=prod-deps --chown=root:root /app/node_modules ./node_modules
COPY --from=prod-deps --chown=root:root /licenses /usr/share/doc/third-party
COPY --chown=root:root package.json ./
COPY --chown=root:root server/package.json server/package.json
COPY --from=build --chown=root:root /app/server/dist server/dist
COPY --from=build --chown=root:root /app/client/dist client/dist
# Logo des e-mails (services/mailer.ts : server/assets/email-ressane.png).
COPY --chown=root:root server/assets server/assets

# Volumes de données : seuls répertoires inscriptibles (le reste en lecture seule, utilisateur node).
RUN mkdir -p /data /uploads && chown node:node /data /uploads
VOLUME ["/data", "/uploads"]

USER node
EXPOSE 3001

# Sans curl : fetch natif de Node.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server/dist/index.js"]
