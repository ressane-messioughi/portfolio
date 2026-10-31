import type { Db } from "./connection.js";
import { createTerminalCommandBody, type CreateTerminalCommandInput } from "../schemas/terminal.js";
import { KONAMI } from "../schemas/easterEggs.js";
import { makeExcerpt } from "../utils/excerpt.js";
import type { Logger } from "../utils/logger.js";
import { today } from "../utils/today.js";

export type SeedOptions = {
  /** Contenu de démonstration (brouillon, prospects) : à désactiver en production. */
  demo?: boolean;
  /** Fuseau pour la date de relance des prospects démo. */
  timezone?: string;
};

type SeedProject = {
  slug: string;
  title: string;
  year: number | null;
  tagline: string;
  description: string;
  highlights: string[];
  stack: string[];
  coverImage: string | null;
  gallery: string[];
  demoUrl: string | null;
  repoUrl: string | null;
  featured: boolean;
};

// Contenu : docs/CONTENT.md §3.
const PROJECTS: SeedProject[] = [
  {
    slug: "portfolio-v2",
    title: "Portfolio V2 — plateforme full-stack avec back-office",
    year: 2026,
    tagline: "Portfolio dynamique avec administration complète.",
    description:
      "Portfolio personnel full-stack : site public React et API Express/MySQL, avec un back-office sécurisé pour gérer les projets, consulter les statistiques de visite et répondre aux visiteurs en temps réel.",
    highlights: [
      "Authentification JWT avec rôles et double authentification TOTP (QR code)",
      "CRUD des projets depuis l'admin, avec aperçu en direct",
      "Statistiques de visites et relecture de sessions",
      "Prise de rendez-vous (créneaux de 30 min) et e-mails transactionnels HTML",
      "Chat en direct visiteur ↔ admin (socket.io) avec FAQ automatique",
      "Mini-CMS (textes, thème, liens) et mode maintenance",
      "Sécurité : helmet, rate-limiting, validation, échappement HTML des e-mails",
    ],
    stack: ["React", "Vite", "Tailwind CSS", "Node.js", "Express 5", "MySQL", "JWT", "socket.io", "nodemailer"],
    coverImage: "/assets/projects/portfolio-v2-admin.webp",
    gallery: ["/assets/projects/portfolio-v2.webp", "/assets/projects/portfolio-v2-3.webp"],
    demoUrl: null,
    repoUrl: null,
    featured: true,
  },
  {
    slug: "portfolio-macos",
    title: "Ce portfolio « macOS »",
    year: 2026,
    tagline: "Un bureau macOS dans le navigateur.",
    description:
      "Portfolio interactif imitant le bureau macOS : fenêtres déplaçables, Dock, fond 3D temps réel, mode iOS sur mobile, blog, et espace d'administration (projets, articles, CRM de prospection).",
    highlights: [
      "Fenêtres déplaçables et redimensionnables",
      "Fond 3D React Three Fiber",
      "Admin des projets avec upload d'images",
      "CRM de prospection avec relances",
    ],
    stack: [
      "React 19",
      "TypeScript",
      "Vite",
      "Tailwind CSS v4",
      "Three.js / React Three Fiber",
      "framer-motion",
      "Node.js",
      "Express 5",
      "SQLite",
      "zod",
      "JWT",
    ],
    coverImage: null,
    gallery: [],
    demoUrl: null,
    repoUrl: null,
    featured: true,
  },
];

const WELCOME_CONTENT = `Bienvenue sur mon nouveau portfolio !

Plutôt qu'un site classique fait de pages, j'ai voulu recréer **le bureau d'un Mac** directement dans le navigateur : une barre de menus, un Dock et des fenêtres que l'on peut déplacer, redimensionner, réduire ou agrandir.

## Ce que vous pouvez faire

- Ouvrir l'app **Projets** pour découvrir mes réalisations ;
- Consulter mon **CV** ;
- Lire les articles du **Blog** ;
- M'écrire depuis l'app **Contact**.

Sur mobile, le bureau laisse place à un écran d'accueil façon iOS.

## Sous le capot

Le site est construit avec **React 19**, **TypeScript**, **Vite** et **Tailwind CSS v4**. Le fond d'écran est une scène 3D temps réel réalisée avec **Three.js / React Three Fiber**, et les animations utilisent **framer-motion**.

Côté serveur, une API **Node.js / Express 5** avec une base **SQLite**, une validation **zod** et une authentification **JWT** alimente les projets, le blog et un petit espace d'administration.

Bonne visite, et n'hésitez pas à ouvrir quelques fenêtres !`;

const DRAFT_CONTENT = `Ceci est un article **brouillon** de démonstration.

Il n'est visible que par l'administrateur connecté et sert à vérifier la gestion des brouillons dans l'app Admin.`;

type SeedPost = { slug: string; title: string; content: string; tags: string[]; status: "draft" | "published" };

const POSTS: SeedPost[] = [
  {
    slug: "bienvenue-sur-mon-nouveau-portfolio",
    title: "Bienvenue sur mon nouveau portfolio",
    content: WELCOME_CONTENT,
    tags: ["portfolio", "react", "threejs"],
    status: "published",
  },
];

const DEMO_POSTS: SeedPost[] = [
  { slug: "brouillon-exemple", title: "Brouillon d'exemple", content: DRAFT_CONTENT, tags: ["demo"], status: "draft" },
];

// Terminal : docs/CONTENT.md §9 (profil : CONTENT §4 ; compétences : regroupement de CONTENT §2).
const CV_PROFILE =
  "Développeur Web junior spécialisé dans l'écosystème JavaScript (React, Node.JS, Express). Passionné par la conception d'interfaces modernes et d'API REST performantes, je recherche une opportunité pour mettre à profit mes compétences au sein d'une équipe agile.";

const SKILL_GROUPS: [string, string[]][] = [
  ["Langages", ["JavaScript", "TypeScript", "PHP", "Python", "HTML/CSS", "SQL"]],
  ["Front", ["React", "Vue.JS", "Tailwind"]],
  ["Back", ["NodeJS", "Express", "Symfony", "Spring boot", "API REST", "Socket"]],
  ["Données", ["SQL", "NoSQL"]],
  ["Tests", ["Vitest", "Jest"]],
  ["DevOps / Système", ["Docker", "CI/CD", "Linux", "CLI", "Git/GitHub"]],
  ["IA", ["LLM", "Claude", "Ollama"]],
  ["Méthodes & outils", ["Agile", "POO", "Figma", "Postman"]],
];

/** Découpe un texte en lignes de `width` caractères au plus, sur les espaces. */
export function wrapText(text: string, width = 80): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const TERMINAL_COMMANDS: unknown[] = [
  {
    name: "about",
    aliases: ["apropos"],
    description: "Qui suis-je ?",
    action: {
      type: "print",
      lines: [
        "{bold}Ressane Messioughi{/} — Développeur Web Junior · Lyon",
        "",
        ...wrapText(CV_PROFILE),
        "",
        "Tape {green}projets{/}, {green}cv{/} ou {green}contact{/} pour continuer.",
      ],
    },
  },
  { name: "projets", aliases: ["projects"], description: "Ouvre mes projets", action: { type: "open-app", appId: "projects" } },
  { name: "cv", aliases: ["resume"], description: "Ouvre mon CV", action: { type: "open-app", appId: "cv" } },
  {
    name: "skills",
    aliases: ["competences"],
    description: "Mes compétences",
    action: {
      type: "print",
      lines: ["{cyan}Compétences{/}", ...SKILL_GROUPS.map(([group, items]) => `{bold}${group}{/}  ${items.join(" · ")}`)],
    },
  },
  {
    name: "github",
    aliases: ["gh"],
    description: "Mon profil GitHub",
    action: { type: "open-url", url: "https://github.com/ressane-messioughi", inSafari: true },
  },
  {
    name: "linkedin",
    aliases: ["in"],
    description: "Mon profil LinkedIn",
    action: { type: "open-url", url: "https://linkedin.com/in/ressane-messioughi", inSafari: true },
  },
  {
    name: "contact",
    aliases: ["mail"],
    description: "M'écrire un message",
    action: {
      type: "sequence",
      steps: [
        { type: "print", lines: ["Ouverture du formulaire de contact…"] },
        { type: "open-app", appId: "contact" },
      ],
    },
  },
  { name: "blog", aliases: [], description: "Ouvre le blog", action: { type: "open-app", appId: "blog" } },
];

/** v1.7 (CONTENT §9, ajouts) : aussi insérées une fois sur les bases existantes par la migration 011 (générée depuis cette liste). */
export const TERMINAL_COMMANDS_V17: unknown[] = [
  {
    name: "more info",
    aliases: ["infos"],
    description: "Toutes mes informations",
    action: {
      type: "print",
      lines: [
        "{bold}Ressane Messioughi{/} · {cyan}Développeur Web Junior{/} · Lyon",
        "",
        "{yellow}Profil{/}",
        ...wrapText(CV_PROFILE),
        "",
        "{yellow}Contact{/}",
        "Formulaire : tape {green}contact{/}",
        "",
        "{yellow}Expérience{/}",
        "{bold}Développeur Web{/} — La Plateforme, Lyon · 2025–2026",
        "  BookFoot   Plateforme de réservation pour un club de football",
        "  MediaTech  Médiathèque numérique (films, livres, jeux)",
        "  MarsAi     Concours de court métrage pour la ville de Marseille",
        "{bold}Freelance{/} — MR.WEB, Lyon · 2026",
        "  Agence Web — site vitrine, SaaS, boutique e-commerce",
        "",
        "{yellow}Formation{/}",
        "Titre RNCP niveau 5 Développeur Web & Web mobile — La Plateforme",
        "Bac Professionnel Système Électronique et Numérique — Lycée Professionnel Jacques de Flesselles",
        "",
        "{yellow}Compétences{/}",
        ...SKILL_GROUPS.map(([group, items]) => `{bold}${group}{/}  ${items.join(" · ")}`),
        "",
        "{yellow}Langues{/}",
        "Français · Anglais",
        "",
        "{yellow}Liens{/}",
        "GitHub    https://github.com/ressane-messioughi",
        "LinkedIn  https://linkedin.com/in/ressane-messioughi",
        "Site      https://ressane.fr",
      ],
    },
  },
  {
    name: "games",
    aliases: ["jeux"],
    description: "Liste des jeux",
    action: {
      type: "print",
      lines: ["{cyan}Jeux{/}", "  {green}snake{/}   Snake", "  {green}chess{/}   Échecs contre l'ordinateur", "  {green}tetris{/}  Tetris"],
    },
  },
  { name: "snake", aliases: [], description: "Jouer à Snake", action: { type: "open-app", appId: "snake" } },
  { name: "chess", aliases: ["echecs"], description: "Jouer aux échecs", action: { type: "open-app", appId: "chess" } },
  { name: "tetris", aliases: [], description: "Jouer à Tetris", action: { type: "open-app", appId: "tetris" } },
  { name: "sudo root", aliases: ["su", "login"], description: "Connexion admin", action: { type: "system", op: "login" } },
  { name: "fullscreen", aliases: ["fs"], description: "Plein écran", action: { type: "system", op: "fullscreen" } },
];

/** v1.7.2 (CONTENT §9, ajouts) : aussi insérées une fois sur les bases existantes par la migration 013 (générée depuis cette liste). */
export const TERMINAL_COMMANDS_V172: unknown[] = [
  {
    name: "google",
    description: "Rechercher sur le web",
    action: { type: "open-url", url: "https://www.google.com/search?q={args}", inSafari: true },
  },
  {
    name: "open",
    description: "Ouvrir un site (ex. open github.com)",
    action: { type: "open-url", url: "https://{1}", inSafari: true },
  },
  {
    name: "sudo",
    hidden: true,
    action: {
      type: "sequence",
      steps: [
        { type: "print", lines: ["Bien essayé 😉"] },
        { type: "effect", effect: "shake", durationMs: 800 },
      ],
    },
  },
  { name: "matrix", hidden: true, action: { type: "effect", effect: "matrix", durationMs: 6000 } },
  {
    // v1.10 (CONTENT §13) : plus de `trigger` — la séquence Konami appartient à l'easter egg « Code Konami ».
    name: "konami",
    hidden: true,
    action: {
      type: "sequence",
      steps: [
        { type: "effect", effect: "confetti", durationMs: 4000 },
        { type: "print", lines: ["{green}Code Konami activé !{/}"] },
      ],
    },
  },
];

/** v1.8 (CONTENT §9, ajouts) : aussi insérées une fois sur les bases existantes par la migration 015 (générée depuis cette liste). */
export const TERMINAL_COMMANDS_V18: unknown[] = [
  {
    name: "youtube",
    aliases: ["yt"],
    description: "Vidéo ou recherche YouTube (ex. youtube https://youtu.be/…)",
    action: { type: "open-url", url: "https://www.youtube.com/results?search_query={args}", inSafari: true },
  },
  {
    name: "play",
    aliases: ["music"],
    description: "Jouer un morceau (ex. play nom du titre)",
    action: { type: "music", op: "play", track: "{args}" },
  },
  { name: "pause", description: "Mettre la musique en pause", action: { type: "music", op: "pause" } },
  { name: "next", description: "Morceau suivant", action: { type: "music", op: "next" } },
  { name: "prev", description: "Morceau précédent", action: { type: "music", op: "prev" } },
];

/** v1.11 (API §6 quattuordecies) : aussi insérées une fois sur les bases existantes par la migration 024 (générée depuis cette liste). */
export const TERMINAL_COMMANDS_V111: unknown[] = [
  { name: "skull", description: "Bras et main en 3D", action: { type: "open-app", appId: "skull" } },
  { name: "rcode", description: "Ressane Code", action: { type: "open-app", appId: "assistant" } },
];

/** v1.12 (API §6 quindecies) : aussi insérées une fois sur les bases existantes par la migration 032 (générée depuis cette liste). */
export const TERMINAL_COMMANDS_V112: unknown[] = [
  { name: "livre", description: "Ouvrir le Livre (bandes dessinées)", action: { type: "open-app", appId: "book" } },
  { name: "corbeille", description: "Ouvrir la Corbeille", action: { type: "open-app", appId: "trash" } },
  { name: "memo", description: "Laisser un mémo vocal", action: { type: "open-app", appId: "voice" } },
];

/** Commandes Terminal par défaut (validées par le schéma de l'API), insérées seulement si la table est vide. */
export function seedTerminalCommands(db: Db): boolean {
  if (count(db, "terminal_commands") > 0) return false;
  const commands: CreateTerminalCommandInput[] = [
    ...TERMINAL_COMMANDS,
    ...TERMINAL_COMMANDS_V17,
    ...TERMINAL_COMMANDS_V172,
    ...TERMINAL_COMMANDS_V18,
    ...TERMINAL_COMMANDS_V111,
    ...TERMINAL_COMMANDS_V112,
  ].map((c) =>
    createTerminalCommandBody.parse(c),
  );
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO terminal_commands (name, aliases, description, action, enabled, hidden, trigger_keys, sort_order, created_at, updated_at)
     VALUES (@name, @aliases, @description, @action, @enabled, @hidden, @trigger, @order, @now, @now)`,
  );
  db.transaction(() => {
    commands.forEach((c, order) =>
      insert.run({
        name: c.name,
        aliases: JSON.stringify(c.aliases),
        description: c.description,
        action: JSON.stringify(c.action),
        enabled: c.enabled ? 1 : 0,
        hidden: c.hidden ? 1 : 0,
        trigger: c.trigger ? JSON.stringify(c.trigger) : null,
        order,
        now,
      }),
    );
  })();
  return true;
}

/** v1.10 (CONTENT §13) : easter eggs par défaut, insérés par la migration 018 (générée depuis cette liste). */
export const EASTER_EGGS: unknown[] = [
  {
    name: "Code Konami",
    frequency: "always",
    trigger: { type: "keys", keys: KONAMI },
    steps: [
      { action: { type: "rain", style: "confetti", durationMs: 4000 } },
      { action: { type: "notify", title: "Code Konami", body: "Bien joué, tu as trouvé le code secret !" }, delayMs: 0 },
    ],
  },
  {
    name: "Poisson d'avril",
    frequency: "once",
    trigger: { type: "date", month: 4, day: 1, time: null },
    steps: [
      {
        action: {
          type: "splash",
          title: "Poisson d'avril !",
          text: "Ce portfolio est désormais entièrement écrit en COBOL. (Non.)",
          theme: "accent",
          durationMs: null,
        },
      },
    ],
  },
  {
    name: "Minuit",
    frequency: "once",
    trigger: { type: "date", month: null, day: null, time: "00:00", windowMin: 15 },
    steps: [{ action: { type: "notify", title: "Il est minuit", body: "Les meilleurs bugs se corrigent à cette heure-ci." } }],
  },
  {
    name: "Ressane",
    frequency: "always",
    trigger: { type: "word", word: "ressane" },
    steps: [{ action: { type: "rain", style: "emoji", emoji: ["🎉", "✨", "🚀"], durationMs: 3000 } }],
  },
  {
    name: "Logo",
    frequency: "always",
    trigger: { type: "clicks", targetId: "menubar:logo", count: 5, windowMs: 3000 },
    steps: [{ action: { type: "effect", effect: "rainbow", durationMs: 3000 } }],
  },
  {
    name: "10ᵉ visite",
    frequency: "once",
    trigger: { type: "visits", count: 10, mode: "equals" },
    steps: [{ action: { type: "notify", title: "Merci !", body: "C'est ta 10ᵉ visite. Merci de revenir !" } }],
  },
];

const count = (db: Db, table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

/**
 * Insère le contenu initial (idempotent) :
 * - projets : seulement si la table est vide ;
 * - articles : ceux dont le slug n'existe pas encore ;
 * - démo (brouillon, prospects) : si `demo`, prospects seulement si la table est vide.
 */
export async function seed(db: Db, opts: SeedOptions = {}): Promise<void> {
  const demo = opts.demo ?? false;
  const now = new Date().toISOString();

  db.transaction(() => {
    if (count(db, "projects") === 0) {
      const insert = db.prepare(
        `INSERT INTO projects (slug, title, year, tagline, description, highlights, stack, cover_image, gallery,
           demo_url, repo_url, featured, published, sort_order, created_at, updated_at)
         VALUES (@slug, @title, @year, @tagline, @description, @highlights, @stack, @coverImage, @gallery,
           @demoUrl, @repoUrl, @featured, 1, @order, @now, @now)`,
      );
      PROJECTS.forEach((p, order) =>
        insert.run({
          ...p,
          highlights: JSON.stringify(p.highlights),
          stack: JSON.stringify(p.stack),
          gallery: JSON.stringify(p.gallery),
          featured: p.featured ? 1 : 0,
          order,
          now,
        }),
      );
    }

    const insertPost = db.prepare(
      `INSERT OR IGNORE INTO posts (slug, title, excerpt, content, cover_image, tags, status, published_at, created_at, updated_at)
       VALUES (@slug, @title, @excerpt, @content, NULL, @tags, @status, @publishedAt, @now, @now)`,
    );
    for (const post of demo ? [...POSTS, ...DEMO_POSTS] : POSTS) {
      insertPost.run({
        ...post,
        excerpt: makeExcerpt(post.content),
        tags: JSON.stringify(post.tags),
        publishedAt: post.status === "published" ? now : null,
        now,
      });
    }

    db.prepare(
      `INSERT OR IGNORE INTO site_settings (id, wallpaper_mode, wallpaper_image_url, avatar_url, updated_at)
       VALUES (1, 'three', NULL, NULL, ?)`,
    ).run(now);

    seedTerminalCommands(db);

    if (demo && count(db, "prospects") === 0) {
      const insertProspect = db.prepare(
        `INSERT INTO prospects (name, company, email, phone, website, source, status, estimated_value, notes,
           next_follow_up, last_contacted_at, created_at, updated_at)
         VALUES (@name, @company, NULL, NULL, NULL, @source, @status, @estimatedValue, @notes, @nextFollowUp, NULL, @now, @now)`,
      );
      insertProspect.run({
        name: "Boulangerie Martin",
        company: "Boulangerie Martin",
        source: "phone",
        status: "contacted",
        estimatedValue: null,
        notes: "Prospect de démonstration : site vitrine avec horaires et commande en ligne.",
        nextFollowUp: today(opts.timezone ?? "Europe/Paris"),
        now,
      });
      insertProspect.run({
        name: "Agence Horizon",
        company: "Agence Horizon",
        source: "linkedin",
        status: "proposal",
        estimatedValue: 2500,
        notes: "Prospect de démonstration : refonte du site de l'agence, devis envoyé.",
        nextFollowUp: null,
        now,
      });
    }
  })();
}

const AUTO_SEED_KEY = "auto_seeded_at";
/** v1.6 : clé distincte, pour que les bases déjà amorcées reçoivent aussi les commandes Terminal (une seule fois). */
const TERMINAL_SEED_KEY = "terminal_seeded_at";

/** Seed automatique au premier démarrage uniquement (un contenu supprimé depuis l'Admin ne réapparaît pas). */
export async function autoSeed(db: Db, opts: SeedOptions & { logger?: Logger } = {}): Promise<void> {
  const meta = db.prepare("SELECT value FROM app_meta WHERE key = ?");
  const mark = db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)");
  if (!meta.get(AUTO_SEED_KEY)) {
    await seed(db, opts); // inclut les commandes Terminal
    mark.run(AUTO_SEED_KEY, new Date().toISOString());
    mark.run(TERMINAL_SEED_KEY, new Date().toISOString());
    opts.logger?.info("contenu initial inséré (seed automatique)");
    return;
  }
  // Base amorcée avant la v1.6 : commandes Terminal par défaut une seule fois (supprimées ensuite = ne reviennent pas).
  if (!meta.get(TERMINAL_SEED_KEY)) {
    if (seedTerminalCommands(db)) opts.logger?.info("commandes Terminal par défaut insérées");
    mark.run(TERMINAL_SEED_KEY, new Date().toISOString());
  }
}

/** v1.11 (CONTENT §15, d'après §1–§4) : Q&R de l'assistant, insérées par la migration 023 (générée depuis cette liste). */
export const ASSISTANT_QA: unknown[] = [
  {
    question: "Qui es-tu ?",
    variants: ["Présente-toi", "Qui est Ressane ?", "À propos"],
    tags: ["profil"],
    answer:
      "**Ressane Messioughi**, développeur web junior basé à Lyon (React · Node.js · Express).\n\n" +
      "Je conçois des applications web de bout en bout : interfaces React rapides et soignées, API Node.js sécurisées, bases de données solides. " +
      "De l'idée jusqu'à la mise en production sur serveur, je livre des solutions fiables, maintenables et pensées pour vos utilisateurs. " +
      "En entreprise comme en freelance, une même exigence : du code propre, des délais tenus et des résultats concrets.",
  },
  {
    question: "Quelles sont tes compétences ?",
    variants: ["Tes technologies ?", "Quelle est ta stack ?", "Que sais-tu faire ?"],
    tags: ["competences"],
    answer: [
      "- **Langages** : JavaScript, TypeScript, PHP, Python, HTML/CSS, SQL",
      "- **Front** : React, Vue.JS, Tailwind",
      "- **Back** : NodeJS, Express, Symfony, Spring boot, API REST, Socket",
      "- **Données** : SQL, NoSQL",
      "- **Tests** : Vitest, Jest",
      "- **DevOps / Système** : Docker, CI/CD, Linux, CLI, Git/GitHub",
      "- **IA** : LLM, Ollama", // aucune marque Anthropic dans l'assistant (API §6 quattuordecies)
      "- **Méthodes & outils** : Agile, POO, Figma, Postman",
    ].join("\n"),
  },
  {
    question: "Quels projets as-tu réalisés ?",
    variants: ["Tes projets ?", "Montre-moi tes réalisations"],
    tags: ["projets"],
    answer: [
      "- **Portfolio V2** : portfolio dynamique avec administration complète.",
      "- **Ce portfolio « macOS »** : un bureau macOS dans le navigateur.",
      "- **Devproject** : plateforme de gestion de projet collaboratif pour développeur informatique.",
      "- **ATSme** : plateforme de création de CV au format ATS avec analyse et comparaison.",
      "",
      "Ouvre l'app **Projets** pour les détails.",
    ].join("\n"),
  },
  {
    question: "Où trouver ton CV ?",
    variants: ["Ton CV ?", "Télécharger le CV"],
    tags: ["cv"],
    answer: "Ouvre l'app **CV**, utilise le bouton « Télécharger le CV (PDF) », ou tape `cv download` dans le Terminal.",
  },
  {
    question: "Comment te contacter ?",
    variants: ["Contact", "Comment t'écrire ?"],
    tags: ["contact"],
    answer: "Écris-moi depuis l'app **Contact**, ou discute en direct dans **Messages**. LinkedIn : [ressane-messioughi](https://linkedin.com/in/ressane-messioughi).",
  },
  {
    question: "Comment ce portfolio est-il fait ?",
    variants: ["Avec quoi est fait ce site ?", "Quelle techno pour ce portfolio ?"],
    tags: ["portfolio"],
    answer: "React, Vite et TypeScript côté client ; Express et SQLite côté serveur ; three.js pour les fonds 3D et MapLibre pour les cartes.",
  },
];
