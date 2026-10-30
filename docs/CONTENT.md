# CONTENT — Contenu réutilisable extrait de PORTFOLIO-V2

**Sources : `../PORTFOLIO-V2/`** (consigne utilisateur) **et, depuis la v1.6, le CV fourni par l'utilisateur** `/Users/ressane/Documents/CV-MESSIOUGHI-RESSANE.pdf` (lecture seule, 1 page), qui **fait foi** pour l'identité, le parcours et les compétences. `PORTFOLIO VITRINE/` n'est **pas** utilisé : ni textes, ni compétences, ni assets, ni styles.

> **Téléphone** : le CV contient un numéro de téléphone. Il **n'est recopié nulle part** (ni ici, ni dans `client/src/content/`, ni dans l'UI) ; il reste uniquement dans le PDF, à la décision de l'utilisateur.

Dossiers V2 analysés (lecture seule) :
- `PORTFOLIO-V2/portfolio-frontend` (React 19 + Vite + Tailwind 4, version de référence)
- `PORTFOLIO-V2/portfolio-backend` (Express 5 + MySQL)
- `PORTFOLIO-V2/Mode_developpeur /…` (copies de travail locales du V2, contenu quasi identique ; contient des captures d'écran)

Usage :
- §1, §2, §4 → fichiers typés `client/src/content/` (tâche F3).
- §3 → **seed** de la table `projects` (tâche B3), puis gestion depuis l'app Admin.
- Les éléments **TODO** sont à fournir par l'utilisateur ; en attendant, l'UI masque la section ou affiche un état vide propre (jamais de « lorem ipsum »).

---

## 1. Identité (`content/profile.ts`)

| Champ | Valeur | Provenance V2 |
|---|---|---|
| Nom complet | **Ressane Messioughi** | `RessaneComponent.jsx`, `RessaneCodingComponent.jsx` |
| Titre | **Développeur Web Junior** (v1.6, CV) — ancien titre V2 : « Développeur Full-Stack » | CV 2026 (V2 : `index.html`) |
| Sous-titre | Développeur Fullstack React.JS · Node.JS · Bases de données | `RessaneComponent.jsx` |
| Disponibilité | Badge vert « Disponible » | `RessaneComponent.jsx` |
| Ville | Lyon | CV |
| Domaine | `https://ressane.fr/` | `index.html` (og:url), CV |
| E-mail destinataire (`MAIL_TO`) | `messioughiressane@gmail.com` — **ne pas l'afficher en clair**, passer par le formulaire | code backend V2 |
| LinkedIn | `https://linkedin.com/in/ressane-messioughi` (v1.6 : forme du CV ; V2 utilisait `fr.linkedin.com`) | CV |
| GitHub | `https://github.com/ressane-messioughi` (**avec tiret** : vérifié via l'API GitHub le 2026-10-27 ; `ressanemessioughi` n'existe pas) | CV, `RessaneComponent.jsx` |
| Discord | `https://discord.gg/945MSs9n8a` (à confirmer) | `RessaneComponent.jsx` |

### Bureau — valeurs par défaut des réglages (v1.5/v1.6, API §6 bis, modifiables dans Admin > Apparence)
- **Texte d'accueil** (`headline`, centré en haut) : titre « Ressane Messioughi », sous-titre « Développeur Web Junior · React · Node.js · Express » (validé par l'utilisateur le 2026-10-27) ; **(v1.6) fond `glass`** (verre translucide derrière le texte, pour le contraste).
- **Musique** (v1.7.1) : bibliothèque vide (**TODO utilisateur** : importer des fichiers audio dans Admin > Musique).
- **Bureau** (v1.7) : aucune surcharge, aucun raccourci.
- **CV** (`cvUrl`, v1.6) : `/assets/CV-MESSIOUGHI-RESSANE.pdf`, remplaçable depuis l'admin.
- **Widget photo** (`photoWidget`, à gauche du bureau, photo seule sans texte) : activé, taille « medium », image = photo de profil.
- **Fond** : scène animée `city-night` (« Ville de nuit »).
- **Widgets** : calendrier activé.
- **(v1.10)** Accent **orange** ; bouton CV « Télécharger le CV (PDF) » sous le texte d'accueil et sur l'écran d'accueil iOS ; widget « Visiteurs » activé (bureau + iOS, avec « aujourd'hui ») ; mesure d'audience activée, conservation 13 mois.

### Domaines d'expertise (`RessaneDescription.jsx`)
1. **Développement web** — *rôle principal* (mis en avant)
2. **Cybersécurité**
3. **Réseau**

### Bio (`RessaneDescription.jsx`, `DEFAULT_DESCRIPTION`)
> Je conçois des applications web de bout en bout : interfaces React rapides et soignées, API Node.js sécurisées, bases de données solides. De l'idée jusqu'à la mise en production sur serveur, je livre des solutions fiables, maintenables et pensées pour vos utilisateurs. En entreprise comme en freelance, une même exigence : du code propre, des délais tenus et des résultats concrets.

### Accroche « code » (`RessaneCodingComponent.jsx`, faux éditeur — idéal pour « À propos »)
```js
const dev = {
  nom: "Ressane Messioughi",
  role: "Développeur FullStack",
  stack: ["React", "Node.js", "Express", "SQL"],
  disponible: true,
};

while (dev.disponible) {
  dev.coder("votre projet");
}
```

### Services / FAQ (`ChatWidget.jsx`, ton tutoiement d'origine, emojis retirés) — **non utilisée par le chat** (v1.4 : chat sans bot) ; réutilisable ailleurs (À propos) si souhaité
- **Quels sont tes services ?** — Je conçois des projets web de A à Z : des interfaces modernes et fluides, des back-ends solides et sécurisés, des bases de données bien pensées, jusqu'au déploiement et à l'hébergement sur serveur. Site vitrine, application métier, portail d'administration, e-commerce, dashboard, API, panel sur-mesure… si ça touche au web, je peux le construire. Et je ne m'arrête pas au code : je pense aussi UX, design, performance et sécurité, pour livrer quelque chose de propre et durable.
- **Tes technologies ?** — Côté front React, JavaScript/TypeScript, Tailwind ; côté back Node.js, Express, PHP ; en base MySQL et compagnie ; sans oublier le déploiement, Nginx, la gestion de serveur Linux, la sécurité, le réseau… Je ne me limite à aucune techno : je touche à tout par passion et j'apprends vite. Ce qui compte, c'est de trouver la bonne solution, pas de rester enfermé dans un seul outil.
- **Es-tu disponible ?** — Oui ! Que ce soit pour un projet complet, une mission ponctuelle, un coup de main technique ou juste échanger sur une idée, je suis à l'écoute. Raconte-moi ce que tu as en tête et on voit ensemble comment le concrétiser.

### Chat (v1.4) — chat direct, **sans bot** (décision utilisateur)

La FAQ scriptée et le bouton « Parler avec Ressane » du `ChatWidget.jsx` de V2 **ne sont pas repris** (texte V2 conservé pour mémoire dans « Services / FAQ » ci-dessus, **non utilisé** par le chat). Le visiteur écrit directement ; le premier envoi crée la conversation.

- **En-tête** : avatar (photo de profil, `settings.avatarUrl`, pastille verte si présence), titre « Ressane Messioughi », sous-titre « Répond généralement rapidement ».
- **État vide / accueil** (affiché localement, jamais envoyé au serveur) : « 👋 Salut ! Écris-moi ici, je te réponds directement. »
- **Champ de saisie** : placeholder « Écris ton message… » (ne pas écrire « iMessage », marque Apple). Champs facultatifs nom / e-mail proposés discrètement avant ou après le 1er envoi : « Laisse ton e-mail si tu veux une réponse même après avoir fermé la page ».
- **Bulles** : visiteur à droite (bleu), Ressane à gauche (gris) avec libellé « Ressane ».
- **Erreurs** : 429 → « Doucement ! Réessaie dans un instant. » ; réseau → « Message non envoyé. Réessayer ».
- **Discussion fermée** (`status: "closed"`) : « Cette discussion est terminée. » + bouton « Nouvelle discussion » (oublie `chat_session`).

### SEO (`portfolio-frontend/index.html`)
- `<title>` : `Ressane Messioughi — Développeur Full-Stack` (V2 : « Messioughi Ressane | Développeur Full-Stack & Designer Web »)
- description : « Découvrez le portfolio de Ressane Messioughi, développeur spécialisé en React, Node.js et bases de données. Découvrez mes projets, mes compétences et contactez-moi. »
- og:description : « Explorez mes derniers projets web et mes compétences techniques. »
- og:url : `https://ressane.fr/` · og:image : `https://ressane.fr/preview-image.jpg` (**TODO** : capture du nouveau bureau en 1200×630 → `client/public/preview-image.jpg`)

---

## 2. Compétences (`content/skills.ts`) — sans niveaux en pourcentage

**(v1.6) Source : CV** (liste exacte, dans cet ordre) :
JavaScript • TypeScript • Express • React • Vue.JS • Tailwind • PHP • Symfony • Agile • Git/GitHub • API REST • Postman • Socket • HTML/CSS • Docker • Vitest • Jest • POO • Figma • Python • SQL • NoSQL • NodeJS • CLI • Linux • LLM • Claude • Ollama • Spring boot • CI/CD

Regroupement proposé pour l'affichage (mêmes éléments, aucun ajout ; l'app CV peut aussi afficher la liste brute) :
- **Langages** : JavaScript, TypeScript, PHP, Python, HTML/CSS, SQL
- **Front** : React, Vue.JS, Tailwind
- **Back** : NodeJS, Express, Symfony, Spring boot, API REST, Socket
- **Données** : SQL, NoSQL
- **Tests** : Vitest, Jest
- **DevOps / Système** : Docker, CI/CD, Linux, CLI, Git/GitHub
- **IA** : LLM, Claude, Ollama
- **Méthodes & outils** : Agile, POO, Figma, Postman

(Les compétences V2 non présentes dans le CV — Navicat, HeidiSQL, Nginx, MySQL… — ne sont plus listées dans la section Compétences ; elles restent visibles dans les stacks des projets et expériences.)

---

## 3. Projets — seed initial de la table `projects` (`server/src/db/seed.ts`)

> Les projets en base de V2 (`portfolio.sql` : RecipeBook, TravelMap, CodeArena, MusicStream, EventHub, ShopEase, EduLearn, FoodDelivery, SmartHome, BookVerse…) sont des **données fictives de test** (liens `github.com/user/...`, images picsum) → **non reprises**.

Modèle : `Project` de [API.md §3](./API.md). Correspondance : *Tagline* → `tagline`, *Description* → `description`, *Points clés* → `highlights`, *Stack* → `stack`, *Cover* → `coverImage`, *Galerie* → `gallery`, *Liens* → `demoUrl` / `repoUrl`. Tous `published: true`. Les champs **TODO** valent `null`.
Les chemins `/assets/projects/*.webp` pointent vers `client/public` (copiés par le frontend, F2) et fonctionnent tels quels (même origine).

### 3.1 Portfolio V2 — plateforme full-stack avec back-office
- **slug** `portfolio-v2` · **year** 2026 · **featured** `true` · **order** 0
- **Tagline** : Portfolio dynamique avec administration complète.
- **Description** : Portfolio personnel full-stack : site public React et API Express/MySQL, avec un back-office sécurisé pour gérer les projets, consulter les statistiques de visite et répondre aux visiteurs en temps réel.
- **Points clés** (constatés dans le code V2) :
  - Authentification JWT avec rôles et double authentification TOTP (QR code)
  - CRUD des projets depuis l'admin, avec aperçu en direct
  - Statistiques de visites et relecture de sessions
  - Prise de rendez-vous (créneaux de 30 min) et e-mails transactionnels HTML
  - Chat en direct visiteur ↔ admin (socket.io) avec FAQ automatique
  - Mini-CMS (textes, thème, liens) et mode maintenance
  - Sécurité : helmet, rate-limiting, validation, échappement HTML des e-mails
- **Stack** : React, Vite, Tailwind CSS, Node.js, Express 5, MySQL, JWT, socket.io, nodemailer
- **Cover** : `/assets/projects/portfolio-v2-admin.webp` · **Galerie** : `/assets/projects/portfolio-v2.webp`, `/assets/projects/portfolio-v2-3.webp`
- **Liens** : demoUrl `null` (**TODO** confirmer si `https://ressane.fr` doit pointer vers l'ancienne version), repoUrl `null` (**TODO**)

### 3.2 Ce portfolio « macOS »
- **slug** `portfolio-macos` · **year** 2026 · **featured** `true` · **order** 1
- **Tagline** : Un bureau macOS dans le navigateur.
- **Description** : Portfolio interactif imitant le bureau macOS : fenêtres déplaçables, Dock, fond 3D temps réel, mode iOS sur mobile, blog, et espace d'administration (projets, articles, CRM de prospection).
- **Points clés** : fenêtres déplaçables/redimensionnables ; fond 3D React Three Fiber ; admin des projets avec upload d'images ; CRM de prospection avec relances.
- **Stack** : React 19, TypeScript, Vite, Tailwind CSS v4, Three.js / React Three Fiber, framer-motion, Node.js, Express 5, SQLite, zod, JWT
- **Cover** : `null` (capture à ajouter depuis l'Admin après F17)

### 3.3 Devproject (v1.6, CV)
- **slug** `devproject` · **year** `null` · **featured** `true` · **order** 2
- **Tagline** : Plateforme de gestion de projet collaboratif pour développeur informatique.
- **Description** : Plateforme de gestion de projet collaboratif pour développeur informatique.
- **Points clés** : `[]` (**TODO utilisateur**)
- **Stack** : React, Express, Node.JS, Tailwind CSS, Socket.IO, Docker, Nginx, Vitest
- **Cover** / **Liens** : `null` (**TODO utilisateur**)

### 3.4 ATSme (v1.6, CV)
- **slug** `atsme` · **year** `null` · **featured** `true` · **order** 3
- **Tagline** : Plateforme de création de CV au format ATS avec analyse et comparaison.
- **Description** : Plateforme de création de CV au format ATS avec analyse et comparaison.
- **Points clés** : `[]` (**TODO utilisateur**)
- **Stack** : React, Three.JS, Express, Node.JS, Tailwind CSS, Nginx, PM2, Vitest
- **Cover** / **Liens** : `null` (**TODO utilisateur**)

> Seed : uniquement si la table est vide (base neuve). Sur la base existante, ajouter 3.3 et 3.4 **depuis l'Admin** (aucune migration de données).

### 3.5 – 3.n **TODO utilisateur**
Autres projets ajoutés **depuis l'app Admin** (pas besoin de toucher au code).

---

## 4. CV (`content/cv.ts`) — v1.6, contenu exact du CV fourni

Textes **à reprendre mot pour mot** (seules corrections : espaces avant « : » et ponctuation finale homogène). **Aucun numéro de téléphone.** L'e-mail n'est pas affiché en clair (formulaire de contact, §1).

```ts
type CvEntry = { title: string; org: string; location?: string; start?: string; end?: string; description?: string; bullets?: { name: string; text: string; stack: string[] }[] };

export const cv = {
  name: "Ressane Messioughi",
  title: "Développeur Web Junior",
  location: "Lyon",
  links: {
    github: "https://github.com/ressane-messioughi",
    linkedin: "https://linkedin.com/in/ressane-messioughi",
    website: "https://ressane.fr",
  },
  profile:
    "Développeur Web junior spécialisé dans l'écosystème JavaScript (React, Node.JS, Express). Passionné par la conception d'interfaces modernes et d'API REST performantes, je recherche une opportunité pour mettre à profit mes compétences au sein d'une équipe agile.",
  experiences: [
    {
      title: "Développeur Web",
      org: "La Plateforme",
      location: "Lyon",
      start: "2025",
      end: "2026",
      description: "Conception et développement Frontend & Backend, collaboration avec plusieurs équipes sur des projets variés.",
      bullets: [
        { name: "BookFoot", text: "Développement d'une plateforme de réservation pour un club sportif de football.", stack: ["React", "Tailwind CSS", "API REST", "NodeJS", "Express", "MySQL"] },
        { name: "MediaTech", text: "Développement d'une médiathèque numérique (films, livres, jeux).", stack: ["PHP", "MySQL", "CSS", "HTML"] },
        { name: "MarsAi", text: "Développement d'une plateforme de concours de court métrage pour la ville de Marseille.", stack: ["React", "Tailwind CSS", "API REST", "NodeJS", "Express", "MySQL"] },
      ],
    },
    {
      title: "Freelance",
      org: "MR.WEB",
      location: "Lyon",
      start: "2026",
      description: "Agence Web — Création de site vitrine, SaaS, boutique e-commerce.",
    },
  ] as CvEntry[],
  education: [
    { title: "Titre RNCP niveau 5 Développeur Web & Web mobile", org: "La Plateforme" },
    { title: "Bac Professionnel Système Électronique et Numérique", org: "Lycée Professionnel Jacques de Flesselles" },
  ] as CvEntry[],
  skills: [/* liste exacte du §2 */],
  languages: ["Français", "Anglais"],
  projects: [
    { name: "Devproject", text: "Plateforme de gestion de projet collaboratif pour développeur informatique.", stack: ["React", "Express", "Node.JS", "Tailwind CSS", "Socket.IO", "Docker", "Nginx", "Vitest"] },
    { name: "ATSme", text: "Plateforme de création de CV au format ATS avec analyse et comparaison.", stack: ["React", "Three.JS", "Express", "Node.JS", "Tailwind CSS", "Nginx", "PM2", "Vitest"] },
  ],
  interests: ["Football", "Jeux Vidéo", "Informatique", "Cinéma"],
  // PDF : l'app lit settings.cvUrl (API §6 bis), défaut "/assets/CV-MESSIOUGHI-RESSANE.pdf"
};
```

Notes :
- MediaTech : le CV écrit « Développement du médiathèque numérique » → corrigé en « d'une médiathèque numérique » (accord). « Cinema » → « Cinéma ».
- MR.WEB : pas de date de fin (en cours en 2026) → afficher « 2026 ». Formations : **dates non indiquées dans le CV** → ne rien afficher (pas d'invention).
- Langues : le CV ne donne **aucun niveau** → afficher les noms seuls.
- **Liens GitHub / LinkedIn (v1.7)** : ouverts dans **Safari interne** ; page LinkedIn construite uniquement depuis cet objet (en-tête nom + titre + Lyon, Infos = `profile`, Expérience, Formation, Compétences, Langues, Projets, Centres d'intérêt) ; bouton « Ouvrir sur linkedin.com ».
- **`whoami` (Terminal)** : `name`, `title` · `location`, puis `profile`.

---

## 5. Contact — reprise du formulaire PORTFOLIO-V2

Sources V2 :
- Front : `portfolio-frontend/src/components/ContactComponents/ContactComponent.jsx` (page `pages/ContactPage.jsx`)
- Back : `portfolio-backend/src/routes/contact.route.js`, `validators/contact.validator.js`, `controllers/contact.controller.js`, `services/contact.service.js` (gabarit e-mail), limiteur dans `src/server.js`

### Mise en page (fenêtre Contact)
Deux colonnes (une seule sur mobile / fenêtre étroite) séparées par un filet vertical :
- **Gauche** — illustration `/assets/illustrations/contact.webp` (alt « Illustration de contact de Ressane »), puis :
  - Titre principal (h1 de la page V2) : **« Formulaire de contact : »**
  - Sous-titre (h2) : **« Vous avez un projet ? N'hésitez pas à me contacter ! »**
  - Texte : « Que ce soit pour une demande de réalisation de site web, d'application mobile, ou toute autre question, je suis à votre écoute. Remplissez le formulaire ci-contre et je vous répondrai dans les plus brefs délais. »
- **Droite** — le formulaire. Ajout v1 (hors V2) : liens LinkedIn / GitHub / Discord sous le formulaire, et le champ caché `website` (pot de miel).

### Champs (dans cet ordre ; aucun select, aucune option, pas de champ Nom)

| Ordre | Libellé | Champ API | Type | Placeholder | Règles client (react-hook-form, `mode: "onTouched"`) |
|---|---|---|---|---|---|
| 1 | « Sujet : » | `subject` | `input type="text"` | « Ex : Demande de réalisation de site web » | requis → « Sujet obligatoire. » ; 2..100 → « Le sujet doit contenir au moins 2 caractères. » |
| 2 | « Email : » | `email` | `input type="email"` | « Ex : prenom.nom@email.com » | requis → « Email obligatoire. » ; format → « Format d'email invalide. » |
| 3 | « Message : » | `message` (V2 : `text`) | `textarea` (hauteur ~10 lignes) | « Votre message détaillé... » | requis → « Message obligatoire. » ; 10..2000 → « Le message doit contenir au moins 10 caractères. » |
| — | (caché) | `website` | `input type="text"`, `tabIndex=-1`, `autoComplete="off"`, visuellement masqué, `aria-hidden` | — | doit rester vide |

- Erreurs affichées sous chaque champ avec une icône d'alerte (`TriangleAlert` de lucide-react), reliées par `aria-invalid` + `aria-describedby="<champ>-error"`.
- Bouton : **« Envoyer le message »** (désactivé + libellé « Envoi… » pendant l'envoi, ajout v1).

### Comportement
- **Succès** (`201`) : notification **« E-mail envoyé avec succès ! »** puis (V2 : retour à l'accueil) → **fermeture de la fenêtre Contact** (mobile : retour à l'écran d'accueil). Même message si `delivered: false`.
- **400** : afficher les `details[].message` sous les champs correspondants (`path` = nom du champ).
- **429** : « Trop de messages envoyés, réessayez dans quelques minutes. »
- **Autre erreur** : « Une erreur est survenue lors de l'envoi. »
- Limite serveur V2 reprise : **5 envois / 10 min / IP**.

### E-mail reçu par Ressane (gabarit V2 à reproduire dans `server/src/services/mailer.ts`)
- From : `MAIL_FROM` tel quel (V2 utilisait le nom affiché « Portfolio Ressane: Nouveau message reçu ! ») ; To : `MAIL_TO` ; Reply-To : e-mail du visiteur ; Objet : `subject` du visiteur.
- Texte brut : `De : <email>\n\n<message>`.
- HTML (toutes les valeurs **échappées**, retours à la ligne → `<br>`) : fond `#111d30`, bordure `#2563eb` arrondie 12 px, carte intérieure `#364153` max 600 px ; logo inline `cid:logoressane` (pièce jointe `email-ressane.png`, alt « Portfolio Ressane ») ; titre « Nouveau message reçu » ; sujet ; « De : <lien mailto> » ; corps du message ; bouton « Voir le portfolio » → `https://ressane.fr` ; pied « © <année> Portfolio Ressane ».

## 6. Identité visuelle (V2)
- **Logo** : texte « Portfolio / Ressane » en dégradé bleu clair → bleu (`logo-portfolio.png`, fond transparent, 1536×1024). Pour la barre de menus, un monogramme « R » en SVG est **à créer** par le frontend.
- **Palette** (`portfolio-frontend/src/index.css`, variables `--pf-*`) : fond `--pf-bg` `#111d30` (légère transparence), principal `--pf-main` `#364152`, surface `--pf-surface` `#111d30`, accent `--pf-accent` `#3b82f6`. Vert « disponible » `#22c55e`. Particules de l'accueil V2 : points blancs reliés par des liens rose `#ff005e` (`RessaneComponent.jsx`), à reprendre éventuellement dans la scène 3D.
- **Police V2** : `Roboto Mono` (monospace, **auto-hébergée via `@fontsource`**, jamais Google Fonts). Pour le look macOS : pile système `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif`, avec `Roboto Mono` pour le code et les accents techniques.
- **Style d'illustration** : portraits dessinés de Ressane (avatars V2), cohérents pour l'avatar, les états vides et les illustrations d'apps.

## 7. Assets à copier (tâche F2 — frontend)

Chemins source relatifs à `/Users/ressane/Desktop/VPS/ressane.fr/PORTFOLIO-V2/`. **Copier, jamais déplacer.** Convertir en WebP (qualité ~80, largeur max indiquée) si possible.

| Source (dans PORTFOLIO-V2) | Destination (`client/public/…`) | Usage | Largeur max |
|---|---|---|---|
| `portfolio-frontend/src/assets/moi.png` (870×1130 ; identique à `../Photo3.png`) | `assets/avatar.webp` (+ `assets/avatar.png`) | Avatar : À propos, CV, Contact, menu logo | 600 |
| `portfolio-frontend/src/assets/maintenance-avatar.png` (800×1200, casque de chantier ; identique à `../Photo4.png`) | `assets/avatar-construction.webp` | États vides, « en construction », 404 | 600 |
| `portfolio-frontend/src/assets/logo-portfolio.png` | `assets/logo-portfolio.webp` | Logo (À propos, fenêtre de connexion) | 800 |
| `portfolio-frontend/src/assets/ressane-contact.png` | `assets/illustrations/contact.webp` | Illustration app Contact | 800 |
| `Mode_developpeur /portfolio-frontend-local/public/screenshot2.png` (2891×1719, admin V2) | `assets/projects/portfolio-v2-admin.webp` | Cover projet 3.1 | 1400 |
| `Mode_developpeur /portfolio-frontend-local/public/screenshot.png` | `assets/projects/portfolio-v2.webp` | Galerie projet 3.1 | 1400 |
| `Mode_developpeur /portfolio-frontend-local/public/screenshot.jpeg` | `assets/projects/portfolio-v2-3.webp` | Galerie projet 3.1 | 1400 |
| `portfolio-frontend/public/favicon.ico` | `favicon.ico` | Favicon (à remplacer à terme par un monogramme) | — |
| **(v1.6) `/Users/ressane/Documents/CV-MESSIOUGHI-RESSANE.pdf`** (hors V2, chemin absolu, copie à l'identique) | `assets/CV-MESSIOUGHI-RESSANE.pdf` | CV téléchargeable, défaut de `cvUrl` | — |

Côté serveur (tâche B10) : `portfolio-backend/src/config/assets/email-ressane.png` → `server/src/assets/email-ressane.png` (logo de l'e-mail HTML de contact, §5).

Non repris : `Photo3.png` de `src/assets` (variante 2 Mo différente de `moi.png`), `chatbot-avatar.png` (doublon de `moi.png`), `hero.png`, `add.png`, `react.svg`, `vite.svg`. **Aucun asset de PORTFOLIO VITRINE.**

## 8. Contenu de démo (seed serveur, tâche B3)
- **Projets** : les 2 projets du §3 (toujours, y compris en production, seulement si la table est vide).
- **Article** `bienvenue-sur-mon-nouveau-portfolio` (publié) : « Bienvenue sur mon nouveau portfolio » — court texte expliquant le concept bureau macOS, la stack (§3.2) et invitant à ouvrir les apps ; tags `portfolio`, `react`, `threejs`.
- **Article** `brouillon-exemple` (brouillon), pour tester la visibilité admin (hors production).
- **Prospects démo** (hors production) : « Boulangerie Martin » (status `contacted`, source `phone`, relance = aujourd'hui) et « Agence Horizon » (status `proposal`, source `linkedin`, estimatedValue 2500).

## 9. Terminal — commandes par défaut (seed v1.6, tâche B18, API §6 quater)

Insérées seulement si la table `terminal_commands` est vide (y compris en production). Modifiables / supprimables depuis Admin > Terminal. Intégrées côté client (non modifiables, noms réservés) : `help`, `clear`, `whoami`, `ls`, `history`.

| order | name | aliases | description | action |
|---|---|---|---|---|
| 0 | `about` | `apropos` | Qui suis-je ? | `print` : `{bold}Ressane Messioughi{/} — Développeur Web Junior · Lyon`, ligne vide, profil du CV (§4) découpé en lignes ≤ 80 caractères, ligne vide, `Tape {green}projets{/}, {green}cv{/} ou {green}contact{/} pour continuer.` |
| 1 | `projets` | `projects` | Ouvre mes projets | `open-app` `projects` |
| 2 | `cv` | `resume` | Ouvre mon CV | `open-app` `cv` |
| 3 | `skills` | `competences` | Mes compétences | `print` : `{cyan}Compétences{/}`, puis les groupes du §2, une ligne par groupe (`{bold}Front{/}  React · Vue.JS · Tailwind`…) |
| 4 | `github` | `gh` | Mon profil GitHub | `open-url` `https://github.com/ressane-messioughi`, `inSafari: true` |
| 5 | `linkedin` | `in` | Mon profil LinkedIn | `open-url` `https://linkedin.com/in/ressane-messioughi`, `inSafari: true` |
| 6 | `contact` | `mail` | M'écrire un message | `sequence` : `print` `Ouverture du formulaire de contact…` puis `open-app` `contact` |
| 7 | `blog` | — | Ouvre le blog | `open-app` `blog` |

**Ajouts v1.7** (migration, insérés une fois ; ignorés si nom/alias déjà pris) :

| order | name | aliases | description | action |
|---|---|---|---|---|
| 8 | `more info` | `infos` | Toutes mes informations | `print` (couleurs) : `{bold}Ressane Messioughi{/}` · `{cyan}Développeur Web Junior{/}` · Lyon ; `{yellow}Profil{/}` + profil (§4) en lignes ≤ 80 car. ; `{yellow}Contact{/}` : `Formulaire : tape {green}contact{/}` (aucun téléphone, e-mail non affiché) ; `{yellow}Expérience{/}` : La Plateforme 2025–2026 (BookFoot, MediaTech, MarsAi), MR.WEB 2026 ; `{yellow}Formation{/}` : les 2 entrées §4 ; `{yellow}Compétences{/}` : groupes §2 ; `{yellow}Langues{/}` : Français · Anglais ; `{yellow}Liens{/}` : GitHub, LinkedIn, ressane.fr (URL complètes) |
| 9 | `games` | `jeux` | Liste des jeux | `print` : `{cyan}Jeux{/}`, `  {green}snake{/}   Snake`, `  {green}chess{/}   Échecs contre l'ordinateur`, `  {green}tetris{/}  Tetris` |
| 10 | `snake` | — | Jouer à Snake | `open-app` `snake` |
| 11 | `chess` | `echecs` | Jouer aux échecs | `open-app` `chess` |
| 12 | `tetris` | — | Jouer à Tetris | `open-app` `tetris` |
| 13 | `con` | `login` | Connexion admin | `system` `login` |
| 14 | `fullscreen` | `fs` | Plein écran | `system` `fullscreen` |

**Ajouts v1.7.2** (migration, insérés une fois ; ignorés si nom/alias/trigger déjà pris) :

| order | name | hidden | trigger | aliases | description | action |
|---|---|---|---|---|---|---|
| 15 | `google` | non | — | — | Rechercher sur le web | `open-url` `https://www.google.com/search?q={args}`, `inSafari: true` |
| 16 | `open` | non | — | — | Ouvrir un site (ex. `open github.com`) | `open-url` `https://{1}`, `inSafari: true` |
| 17 | `sudo` | **oui** | — | — | — | `sequence` : `print` `Bien essayé 😉`, `effect` `shake` (800 ms) |
| 18 | `matrix` | **oui** | — | — | — | `effect` `matrix` (6000 ms) |
| 19 | `konami` | **oui** | `ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a` | — | — | `sequence` : `effect` `confetti` (4000 ms), `print` `{green}Code Konami activé !{/}` |

**Ajouts v1.8** (migration, insertion unique) :

| order | name | aliases | description | action |
|---|---|---|---|---|
| 20 | `youtube` | `yt` | Vidéo ou recherche YouTube (ex. `youtube https://youtu.be/…`) | `open-url` `https://www.youtube.com/results?search_query={args}`, `inSafari: true` (une URL de vidéo en argument s'affiche comme vidéo, API §6 quinquies) |
| 21 | `play` | `music` | Jouer un morceau (ex. `play nom du titre`) | `music` `play`, `track` `{args}` |
| 22 | `pause` | — | Mettre la musique en pause | `music` `pause` |
| 23 | `next` | — | Morceau suivant | `music` `next` |
| 24 | `prev` | — | Morceau précédent | `music` `prev` |

## 10. Démarrage MS-DOS — lignes par défaut (`boot.lines`, v1.8)

Format : `couleur · délai ms · texte` ; **(H)** = `hidden: true`. Modifiable dans Admin > Démarrage. Pas de marque déposée (pas de « Microsoft », « MS-DOS » ni logo).

```
white   · 0    · RM-BIOS v4.02  (C) 1996-2026 Ressane Messioughi Systems
gray    · 40   · CPU : Neural-Lyon 486DX2 @ 66 MHz
gray    · 40   · Test mémoire : 640K conventionnelle ...
green   · 300  · 640K OK
gray    · 60   · Mémoire étendue : 65536K ... OK
gray    · 60   · Détection des disques IDE ...
gray    · 120  ·   Maître primaire  : PORTFOLIO-HDD 2026 Mo
gray    · 60   ·   Esclave primaire : CAFE-ROM 52x
gray    · 60   · Clavier ............... OK
gray    · 60   · Souris ................ OK
yellow  · 200  · Appuyez sur SUPPR pour entrer dans le SETUP
default · 300  · 
default · 80   · Démarrage depuis C:\ ...
default · 120  · Chargement de HIMEM.SYS ............ OK
default · 80   · Chargement de EMM386.EXE ........... OK
default · 80   · Chargement de REACT.SYS v19 ........ OK
default · 80   · Chargement de NODE.SYS v22 ......... OK
default · 80   · Chargement de EXPRESS.DRV .......... OK
default · 80   · Chargement de TAILWIND.DRV ......... OK
default · 80   · Chargement de SQLITE.DRV ........... OK
default · 80   · Chargement de THREE.VXD ............ OK
default · 80   · Chargement de CAFE.SYS ............. OK (tasse pleine)
magenta · 60   · Chargement de MOTIVATION.SYS ....... 100 %   (H)
default · 200  · 
cyan    · 60   · C:\> AUTOEXEC.BAT
default · 60   · SET PATH=C:\PORTFOLIO;C:\PROJETS;C:\CV
default · 60   · SET VILLE=LYON
default · 60   · SET TITRE="Développeur Web Junior"
default · 60   · SET STACK=REACT+NODE+EXPRESS
default · 60   · LH C:\DRIVERS\MOUSE.COM
default · 60   · LH C:\DRIVERS\GITHUB.COM /USER:ressane-messioughi
green   · 60   · Recherche de bugs ...... 0 trouvé (pour l'instant)
yellow  · 60   · Astuce : tapez « help » dans le Terminal.   (H)
magenta · 60   · Easter egg détecté ... à vous de le trouver.   (H)
default · 200  · 
cyan    · 60   · C:\> CD PORTFOLIO
cyan    · 60   · C:\PORTFOLIO> BUREAU.EXE /MODE:MACOS
default · 300  · Initialisation de l'interface graphique ...
green   · 400  · Prêt.
```

## 11. Information et confidentialité (v1.10 — remplace la notification de consentement v1.8)

**Notification d'information** (haut à droite, style macOS) — **(v1.12) n'affiche plus que le titre « Confidentialité »** avec deux boutons **« Plus d'infos »** (ouvre la page Confidentialité) et **« OK »** ; réaffichée quand `privacy.noticeText` change. Le texte ci-dessous **n'est plus affiché dans la notification** (champ conservé dans l'Admin ; son contenu est repris par la page Confidentialité ci-après). Défaut historique de `privacy.noticeText` :
> Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session de l'écran) pour l'améliorer. Les mots de passe, le formulaire de contact et la messagerie ne sont jamais enregistrés. En savoir plus

(v1.11 — l'ancien défaut v1.10, « Aucun champ de formulaire n'est enregistré », n'est plus exact depuis la levée du masquage.)


**Page « Confidentialité »** (barre de menus > « Confidentialité… », lien de la notification) :
- **Responsable** : `privacy.controllerName` (défaut « Ressane Messioughi ») ; contact : `privacy.contactEmail` ou le formulaire de contact.
- **Ce qui est enregistré, pourquoi, combien de temps** (durées affichées depuis les réglages réels) :
  - *Mesure d'audience* (sans cookie) : page d'entrée, site d'origine (domaine seulement), interface (ordinateur, iPad, iPhone), famille de navigateur, langue, durée, heure à la minute près. Votre adresse IP et votre navigateur ne sont **jamais enregistrés** : ils servent seulement, en mémoire, à calculer un identifiant chiffré valable **une journée** (la clé n'est jamais écrite et change chaque nuit). Ces données sont **pseudonymisées** ; dès le lendemain, l'identifiant du jour est effacé et seul le nombre de visiteurs du jour est conservé. But : statistiques de fréquentation et compteur public. **13 mois.**
  - *Commandes du Terminal* : enregistrées en texte complet ; le Terminal l'annonce à son ouverture (« Les commandes tapées sont enregistrées — n'y saisissez pas d'informations personnelles. »).
  - *Parcours* (relié à un **identifiant de session aléatoire**, créé à chaque chargement de page et jamais stocké dans votre navigateur) : pages et applications ouvertes, commandes tapées dans le Terminal, sites ouverts dans Safari (adresse sans paramètres, titre abrégé, affichable ou non) — **jamais le contenu des sites tiers**. **90 jours.**
  - *Rejeu de session* (relié au même identifiant de session aléatoire) : enregistrement de l'affichage du portfolio (mouvements, clics, défilement) pour comprendre les difficultés de navigation. (v1.11) **Ce que vous tapez est visible dans le rejeu**, y compris les adresses et recherches de Safari, les titres d'onglets et Spotlight, **sauf les mots de passe** (toujours masqués) ; le fond d'écran est rejoué ; les sites tiers ouverts dans Safari apparaissent sous la forme « Site visité : adresse complète » ; le formulaire de contact, la messagerie et le chat, la connexion, l'administration et les documents affichés (CV, Aperçu) ne sont jamais enregistrés, ni les sites tiers affichés dans Safari. **30 jours.**
  - *Recommandations* (app Notes) : nom, poste/entreprise, relation, texte, lien LinkedIn facultatif, e-mail facultatif (**jamais publié**, conservé pour pouvoir vous recontacter, effaçable sur demande ; effacé dès la validation si Ressane active ce réglage). Publiées seulement après validation par Ressane ; refusées supprimées avec leur e-mail après 30 jours (réglable) ; validées conservées jusqu'à suppression (demande par e-mail).
  - *Messages vocaux* (v1.12, app Mémo vocal) : l'enregistrement audio que vous envoyez volontairement (après avoir coché la case de consentement), sa durée, et votre nom et e-mail si vous les indiquez. Le micro n'est utilisé qu'après votre clic sur « Enregistrer » et coupé à la fin. Écouté par Ressane seulement, jamais publié. **90 jours** (réglable), puis supprimé.
  - *Messages de contact et discussions* : ce que vous envoyez volontairement. Jusqu'à suppression par Ressane.
  - *Journaux techniques (sécurité)* : adresse IP tronquée, date, page demandée, code de réponse. **30 jours au plus.**
  - *Préférences locales* (dans votre navigateur uniquement, jamais envoyées) : thème, fond, démarrage déjà vu, notification lue, surprises déjà vues et nombre de visites (easter eggs).
- **Base légale** : intérêt légitime de Ressane à comprendre l'usage de son portfolio et à l'améliorer ; vos messages : votre demande.
- **Destinataires** : Ressane uniquement ; hébergeur du VPS (**TODO utilisateur** : nom et pays, à indiquer ici) ; aucun transfert, aucune revente, aucune publicité, aucun suivi entre sites.
- **Non enregistrés** : les robots et l'administrateur connecté. Tous les autres visiteurs sont enregistrés (aucune option de désactivation sur le site).
- **Contenus tiers** : vidéos YouTube et badge LinkedIn chargés **seulement si vous cliquez** dessus ; cartes des apps Plans et Terre (OpenFreeMap ; NASA, aux **États-Unis** ; v1.12 : imagerie satellite EOX IT Services, en **Autriche** ; relief Amazon Web Services « Terrain Tiles », aux **États-Unis** (transfert accepté, R-71, comme pour la NASA) ; attributions affichées dans l'app Terre) et recherche de lieux (OpenStreetMap Nominatim, au **Royaume-Uni**, via le serveur du portfolio, sans votre adresse IP) chargées **seulement à l'ouverture de ces apps** — ces fournisseurs de cartes voient alors votre adresse IP ; ces services peuvent alors déposer leurs propres cookies.
- **Vos droits** : accès, effacement, opposition, limitation, réclamation auprès de la CNIL (cnil.fr). **Par e-mail** à `privacy.contactEmail` (à défaut, formulaire de contact), en indiquant l'**identifiant de votre session**, affiché ici (bouton « Copier ») : vos données de cette session sont alors exportées ou supprimées.

## 12. Page LinkedIn de Safari — valeurs par défaut (`linkedin`, v1.9)

Pré-remplies depuis le CV (§4) ; l'utilisateur y recopie son vrai texte LinkedIn dans Admin > LinkedIn.
- `vanity` `ressane-messioughi` · `name` « Ressane Messioughi » · `headline` « Développeur Web Junior · React · Node.js · Express » · `location` « Lyon, Auvergne-Rhône-Alpes, France » · `connections` `null` (**TODO utilisateur**) · `bannerUrl` `null` (dégradé par défaut) · `photoUrl` `null` (avatar).
- `about` = profil du CV (§4).
- `experiences` : « Développeur Web » — La Plateforme — Lyon — 2025 → 2026 — description du CV + BookFoot / MediaTech / MarsAi en lignes ; « Freelance » — MR.WEB — Lyon — 2026 → `null` — « Agence Web — Création de site vitrine, SaaS, boutique e-commerce. »
- `education` : les 2 formations du §4 (dates `null`).
- `skills` : liste exacte du §2 · `recommendations` : `[]` · `showBadge` : `true`.
- **Mention** affichée : « Aperçu du profil — contenu fourni par Ressane ».

## 13. Easter eggs — seed par défaut (v1.10, API §6 decies, tâche B33)

Insérés si la table est vide (y compris en production). Textes sans emoji, sauf les emoji de `rain`.

| name | trigger | frequency | steps |
|---|---|---|---|
| Code Konami | `keys` Konami (↑ ↑ ↓ ↓ ← → ← → b a) | always | `rain` `confetti` 4000 ms ; puis (0 ms) `notify` « Code Konami » / « Bien joué, tu as trouvé le code secret ! » |
| Poisson d'avril | `date` month 4, day 1, time null | once | `splash` « Poisson d'avril ! » / « Ce portfolio est désormais entièrement écrit en COBOL. (Non.) », theme `accent`, fermeture au clic |
| Minuit | `date` time `00:00`, windowMin 15 | once | `notify` « Il est minuit » / « Les meilleurs bugs se corrigent à cette heure-ci. » |
| Ressane | `word` `ressane` | always | `rain` `emoji` [🎉, ✨, 🚀] 3000 ms |
| Logo | `clicks` `menubar:logo` × 5 en 3000 ms | always | `effect` `rainbow` 3000 ms |
| 10ᵉ visite | `visits` 10, `equals` | once | `notify` « Merci ! » / « C'est ta 10ᵉ visite. Merci de revenir ! » |

**Migration** : la commande seed `konami` (§9, n° 19) garde son nom et son action mais **perd son `trigger`** (mis à `null` si c'est encore la séquence Konami), sinon l'egg « Code Konami » serait refusé en `409 TRIGGER_TAKEN`. Le client expose l'id `menubar:logo` (logo « R » de la barre de menus) pour les déclencheurs `clicks`.

## 14. Registre des traitements — textes (v1.10, API §6 terdecies, tâche B39)

| id | Finalité | Base légale | Données | Personnes | Durée (réglage) | Sécurité |
|---|---|---|---|---|---|---|
| `visits` | Mesure d'audience, compteur public | Intérêt légitime | page d'entrée (liste blanche), domaine référent, interface, famille de navigateur, langue, durée, heure à la minute, identifiant journalier haché (effacé à J+1) | Visiteurs | `retentionMonths` mois | HMAC à sel quotidien en mémoire, ni IP ni UA, pseudonymisation réduite à J+1 |
| `journey` | Analyse de parcours | Intérêt légitime | pages, apps, sites Safari (sans query), horodatages, id de visite | Visiteurs | `historyRetentionDays` j | id de session aléatoire en mémoire, URL sans paramètres |
| `terminal-history` | Amélioration des commandes | Intérêt légitime | saisie (≤ 200 car.), commande reconnue, id de visite | Visiteurs | `historyRetentionDays` j | sans IP ni UA |
| `replay` | Compréhension de la navigation | Intérêt légitime | rejeu DOM non masqué (v1.11), sauf mots de passe et secrets ; Admin, contact, chat et connexion exclus | Visiteurs | `replayRetentionDays` j | masquage, blocage admin/contact/chat/connexion/iframes, plafonds par session et quota global, écriture liée à l'empreinte du jour, lecteur isolé à CSP stricte |
| `recommendations` | Publier des recommandations | Consentement (envoi volontaire) | nom, poste, relation, texte, LinkedIn, e-mail (non publié ; **conservé pour les validées** afin de recontacter l'auteur, `eraseEmailOnApproval` désactivé par défaut — S-23 ; effaçable sur demande) | Auteurs | `pending`/`approved` : jusqu'à suppression ; `rejected` : `rejectedRetentionDays` j | modération, pot de miel, limiteur, texte brut |
| `voice-messages` | Écouter les messages vocaux laissés (v1.12) | Consentement (case obligatoire) | enregistrement audio (voix), durée, nom et e-mail facultatifs | Visiteurs qui envoient un message | `voice.retentionDays` j (défaut 90) | consentement horodaté et versionné (`consentAt`, `consentVersion`) ; fichier privé hors `/uploads`, lecture admin seule ; sauvegardes : rotation **30 jours** (R-68) ; contrôle d'origine, limiteur, quotas |
| `connections` | Afficher le réseau de développeurs (menu Wi-Fi, v1.12) | Intérêt légitime, **accord préalable de chaque personne recueilli par Ressane** (R-59) | prénom, nom, poste, photo, lien LinkedIn | Personnes listées | jusqu'à retrait (**retrait sur simple demande** par e-mail, suppression dans l'Admin) | saisie admin, **photo téléversée uniquement** (aucune image tierce chargée chez le visiteur) |
| `contact` | Répondre aux messages | Mesures précontractuelles / demande | e-mail, sujet, message | Expéditeurs | jusqu'à suppression | admin authentifié |
| `chat` | Discussion en direct | Demande de la personne | messages, jeton de conversation | Visiteurs | jusqu'à suppression | jeton par conversation |
| `logs` | Sécurité, diagnostic | Intérêt légitime | IP tronquée, chemin, statut, date | Tous | 30 j | rotation, redaction |
| `easter-egg-hits` | Statistique de déclenchement | Intérêt légitime | compteur global (aucune donnée personnelle) | — | illimitée | — |

| `maps` | Cartes Plans et Terre, recherche de lieux | Intérêt légitime (fonction demandée par le visiteur) | IP du visiteur vers les fournisseurs de tuiles ; texte recherché vers Nominatim **via le serveur** (sans l'IP du visiteur) | Visiteurs ouvrant Plans ou Terre | aucune conservation côté portfolio (cache de recherche 7 j, sans donnée du visiteur) | chargement seulement à l'ouverture, cache, limiteurs |

Destinataires : le responsable seul ; **transferts hors UE (v1.11, R-36/R-42)** : OpenStreetMap Foundation (Nominatim, **Royaume-Uni**, décision d'adéquation) pour les recherches ; **NASA GIBS (États-Unis)**, OpenFreeMap, **EOX (Autriche, UE)** et **AWS Terrain Tiles (États-Unis, transfert accepté — R-71)** pour les tuiles (v1.12). **Sauvegardes** (v1.12, R-68) : rotation **30 jours** pour toutes les données (le script de sauvegarde de production doit l'appliquer), qui reçoivent l'IP du visiteur à l'ouverture des apps cartes. Hébergeur du VPS : **à confirmer**.

## 15. v1.11 — valeurs par défaut (Skull, Assistant, indices)

**Skull** (`skull`) : titre « Le bras et la main » ; disclaimer « Représentation pédagogique stylisée — valeurs pédagogiques approximatives, sources variables » ; intro « Du bras aux doigts, l'anatomie suit la suite de Fibonacci : 1, 1, 2, 3, 5, 8… 34. » Suite affichée : **1-1-2** (bras : 1 humérus ; avant-bras : radius + ulna = 2), **3** phalanges par doigt, **5** doigts et métacarpiens, **8** os du carpe, **34** muscles des doigts. La main compte **27 os** (8 + 5 + 14). Défauts éditables dans l'admin :
| id | label | bones | muscles | fibonacci | text |
|---|---|---|---|---|---|
| `arm` | Bras | 1 (humérus) | 5 (approx.) | 1 | « Un seul os, l'humérus. Environ 5 muscles (approx.). » |
| `forearm` | Avant-bras | 2 (radius, ulna) | 20 (approx.) | 1, 2 | « Deux os, le radius et l'ulna. Environ 20 muscles (approx.). » |
| `carpals` | Carpe | 8 | null | 8 | « Huit petits os forment le poignet. » |
| `metacarpals` | Métacarpe | 5 | null | 5 | « Cinq métacarpiens, un par doigt. » |
| `fingers` | Doigts | 14 (phalanges) | 34 (approx.) | 3, 5, 34 | « 3 phalanges par doigt, 2 pour le pouce : 14 au total. Environ 34 muscles meuvent les doigts et le pouce (approx.). » |
| `shoulder` | Épaule | null | null | — | « Articulation la plus mobile du corps. » |
| `elbow` | Coude | null | null | — | « Charnière entre le bras et l'avant-bras. » |
| `wrist` | Poignet | null | null | — | « Relie l'avant-bras aux 8 os du carpe. » |

**Assistant** : name « Ressane Code », command `rcode`, welcome « Bienvenue dans Ressane Code. Pose-moi une question sur Ressane, ses projets ou ce portfolio. Tape `help` pour des idées. », defaultAnswer « Je n'ai pas encore de réponse à ça. Essaie une autre formulation, ou écris à Ressane via l'app Contact. », typingSpeed 60. **Q&R seed** (issues de §1–§4) : « Qui es-tu ? » (bio §1), « Quelles sont tes compétences ? » (§2), « Quels projets as-tu réalisés ? » (§3), « Où trouver ton CV ? » (lien `cvUrl`, commande `cv download`), « Comment te contacter ? » (app Contact), « Comment ce portfolio est-il fait ? » (React, Vite, TypeScript, Express, SQLite, three.js, MapLibre).

**Indices** : **aucun par défaut** (révision utilisateur v1.11) — le fil (texte, valeur, emplacement, ordre, actif) est entièrement créé par l'utilisateur dans Admin > Indices.

## 16. v1.12 — valeurs par défaut (barre de menus, mémo vocal, Livre, Corbeille)

- **`statusBar`** : Disponibilité « Disponible » (`available`), détails vides, aucun créneau, pas de date de retour ; Batterie 100 %, sans charge, texte vide ; Wi-Fi « Réseau de Ressane ». Libellés des statuts : `available` « Disponible », `busy` « Occupé », `away` « Absent », `unavailable` « Indisponible » ; infobulle de retour : « De retour le {date longue} ».
- **Connexions Wi-Fi** : **aucune par défaut** (saisies par l'utilisateur dans l'Admin).
- **Mémo vocal** : titre « Mémo vocal » ; intro « Laissez un message vocal à Ressane (2 minutes maximum). » ; case « J'accepte que ce message vocal soit enregistré et écouté par Ressane » ; succès « Merci ! Votre message vocal a bien été envoyé. » ; micro refusé : « Accès au micro refusé. Autorisez-le dans les réglages du navigateur pour enregistrer un message. » ; navigateur incompatible : « Votre navigateur ne permet pas l'enregistrement audio. »
- **Livre, Pages, Corbeille** : **aucun contenu seed** (créés par l'utilisateur). Corbeille vide : « La corbeille est vide. »
- **Redémarrer…** : dialogue « Voulez-vous vraiment redémarrer ? » / « Le portfolio va rejouer son démarrage. » ; boutons « Annuler » et « Redémarrer ».
- **Réinitialisation du compteur** : dialogue « Réinitialiser le compteur de visiteurs ? » / « Le total public repartira de 0. Les statistiques et les sessions sont conservées. » ; bouton « Réinitialiser ».

