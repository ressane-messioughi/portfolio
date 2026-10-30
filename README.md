# Portfolio — Ressane Messioughi

Portfolio interactif qui imite le bureau macOS (barre de menus, Dock, fenêtres, fond 3D) avec un mode iOS sur mobile.
Applications : Projets, CV, Contact, Blog, et une app Admin (après connexion) pour gérer projets, articles, prospects et messages.

- `client/` — React 19, Vite, TypeScript, Tailwind CSS v4, React Three Fiber, framer-motion
- `server/` — Node.js, Express 5, TypeScript, SQLite (better-sqlite3), zod, JWT, nodemailer
- `tests/` — vitest + supertest, Testing Library, Playwright
- `docs/` — [PLAN](docs/PLAN.md) · [API](docs/API.md) · [CONTENT](docs/CONTENT.md)

## Démarrage

```bash
cp .env.example .env      # puis renseigner CORS_ORIGIN, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD(_HASH), SMTP…
npm install
npm run seed              # optionnel : contenu de démo
npm run dev               # API sur :3001, client sur http://localhost:5173
```

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` | Lance serveur et client en parallèle |
| `npm run build` | Build du client puis du serveur |
| `npm start` | Démarre le serveur compilé (sert `client/dist` si `SERVE_CLIENT=true`) |
| `npm test` | Tests API et composants (vitest) |
| `npm run test:e2e` | Tests de bout en bout (Playwright) |
| `npm run typecheck` | Vérification TypeScript des deux workspaces |
| `npm run hash-password -- "mdp"` | Génère `ADMIN_PASSWORD_HASH` |

## Production

`npm run build`, puis `SERVE_CLIENT=true NODE_ENV=production npm start` derrière Nginx. Sauvegarder `server/data/` (base SQLite) et `server/uploads/` (images téléversées).
