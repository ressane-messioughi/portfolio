import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField, isSafeSitePath, nullableDate, stripControl, toSingleLine, toStoredRef } from "./common.js";

// API v1.5 / v1.6 / v1.7 / v1.8 §6 bis — bureau configurable.

export const WALLPAPER_MODES = ["scene", "image", "video"] as const;
export type WallpaperMode = (typeof WALLPAPER_MODES)[number];

export const PHOTO_WIDGET_SIZES = ["small", "medium", "large"] as const;
export type PhotoWidgetSize = (typeof PHOTO_WIDGET_SIZES)[number];

export const SCENE_PATTERN = /^[a-z0-9-]{1,40}$/;
export const HEADLINE_TITLE_MAX = 80;
export const HEADLINE_SUBTITLE_MAX = 160;

export const HEADLINE_BACKDROPS = ["none", "glass"] as const;
export type HeadlineBackdrop = (typeof HEADLINE_BACKDROPS)[number];

export const DEFAULT_SCENE = "city-night";
/** v1.6 : CV par défaut (fichier statique du client). */
export const DEFAULT_CV_URL = "/assets/CV-MESSIOUGHI-RESSANE.pdf";
/** v1.13 : `gallery` = photos supplémentaires après `imageUrl` (défilement gauche/droite), `autoplay` = défilement auto. */
export const MAX_PHOTO_GALLERY = 11;
/** v1.13 : diaporama de fond d'écran. `enabled` = proposé dans le Centre de contrôle, `default` = mode par défaut. */
export const MAX_SLIDESHOW_IMAGES = 30;
export const DEFAULT_WALLPAPER_SLIDESHOW = { enabled: false, default: false, images: [] as string[], intervalSec: 15 };
export const DEFAULT_PHOTO_WIDGET = { enabled: true, imageUrl: null as string | null, size: "medium" as PhotoWidgetSize, gallery: [] as string[], autoplay: true };
export const DEFAULT_HEADLINE = {
  enabled: true,
  backdrop: "glass" as HeadlineBackdrop,
  title: "Ressane Messioughi",
  subtitle: "Développeur Web Junior · React · Node.js · Express",
} as const;
/** v1.13 : widget Compétences + widgets personnalisés (bureau et iPhone). */
export const WIDGET_SIZES = ["small", "wide", "large"] as const;
export const WIDGET_BACKGROUNDS = ["glass", "dark", "light", "accent", "color", "image"] as const;
export const CUSTOM_WIDGET_KINDS = ["note", "link", "image", "countdown", "clock", "skills", "quote"] as const;
export const MAX_CUSTOM_WIDGETS = 20;
export const MAX_WIDGET_SKILLS = 60;
export const DEFAULT_SKILLS_WIDGET = {
  enabled: true,
  ios: true,
  title: "Compétences",
  size: "large" as (typeof WIDGET_SIZES)[number],
  items: [] as string[],
  showLabels: true,
  background: "glass" as (typeof WIDGET_BACKGROUNDS)[number],
};
export const DEFAULT_WIDGETS = { calendar: true, skills: DEFAULT_SKILLS_WIDGET, custom: [] as CustomWidget[] };

// v1.7 — disposition du bureau.
export const DESKTOP_ITEM_ID = /^(app|widget|shortcut):[a-z0-9-]{1,40}$/;
export const SHORTCUT_ID = /^[a-z0-9-]{1,40}$/;
export const APP_ID = /^[a-z][a-z0-9-]{0,30}$/;
export const MAX_DESKTOP_ITEMS = 100;
export const MAX_SHORTCUTS = 30;
export const DESKTOP_LABEL_MAX = 40;
export const MAX_DESKTOP_ITEMS_MESSAGE = `Au plus ${MAX_DESKTOP_ITEMS} éléments du bureau.`;

const URL_ERROR = "Chemin /uploads/… ou /assets/…, ou URL https:// attendu.";
const BOOLEAN_ERROR = "Booléen attendu (true ou false).";

/** "/uploads/…", "/assets/…" (sans "..") ou URL https. */
export function isSettingsImageUrl(value: string): boolean {
  if (value.startsWith("/")) return isSafeSitePath(value);
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

const nullableSettingsUrl = z
  .string({ error: "Chaîne ou null attendu." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => v === "" || isSettingsImageUrl(v), { error: URL_ERROR })
  .transform((v) => (v === "" ? null : toStoredRef(v)))
  .nullable();

/** v1.6 : cvUrl non nullable (null ou "" → 400). */
const requiredSettingsUrl = z
  .string({ error: "URL du CV attendue." })
  .trim()
  .min(1, { error: "URL du CV attendue." })
  .max(500, { error: "Au plus 500 caractères." })
  .refine(isSettingsImageUrl, { error: URL_ERROR }).transform(toStoredRef);

const bool = z.boolean({ error: BOOLEAN_ERROR });

const wallpaperScene = z
  .string({ error: "Identifiant de scène attendu." })
  .trim()
  .regex(SCENE_PATTERN, { error: "Identifiant de scène invalide : minuscules, chiffres et tirets (40 au plus)." });

const photoWidgetSize = z.enum(PHOTO_WIDGET_SIZES, { error: "Valeur attendue : small, medium ou large." });

const headlineBackdrop = z.enum(HEADLINE_BACKDROPS, { error: "Valeur attendue : none ou glass." });

const headlineTitle = z
  .string({ error: "Le titre est obligatoire." })
  .trim()
  .min(1, { error: "Le titre est obligatoire." })
  .max(HEADLINE_TITLE_MAX, { error: `Le titre doit contenir au plus ${HEADLINE_TITLE_MAX} caractères.` });

const headlineSubtitle = z
  .string({ error: "Chaîne ou null attendu." })
  .trim()
  .max(HEADLINE_SUBTITLE_MAX, { error: `Le sous-titre doit contenir au plus ${HEADLINE_SUBTITLE_MAX} caractères.` })
  .transform((v) => (v === "" ? null : v))
  .nullable();

// --- v1.7 : bureau ---

const desktopLabel = z
  .string({ error: "Libellé ou null attendu." })
  .trim()
  .min(1, { error: "Le libellé est obligatoire." })
  .max(DESKTOP_LABEL_MAX, { error: `Le libellé doit contenir au plus ${DESKTOP_LABEL_MAX} caractères.` });

const percent = z
  .number({ error: "Nombre attendu (0 à 100) ou null." })
  .min(0, { error: "Valeur entre 0 et 100 attendue." })
  .max(100, { error: "Valeur entre 0 et 100 attendue." });

/** Élément envoyé : fusion par id ; null = défaut du champ ; `reset: true` supprime la surcharge. */
const desktopItemPatch = z.object(
  {
    id: z.string({ error: "Identifiant attendu." }).trim().regex(DESKTOP_ITEM_ID, {
      error: "Identifiant invalide : app:<id>, widget:<id> ou shortcut:<id>.",
    }),
    reset: z.literal(true, { error: "reset vaut true ou est omis." }).optional(),
    x: percent.nullable().optional(),
    y: percent.nullable().optional(),
    hidden: z.boolean({ error: BOOLEAN_ERROR }).nullable().optional(),
    label: desktopLabel.nullable().optional(),
    iconUrl: nullableSettingsUrl.optional(),
  },
  { error: "Objet attendu." },
);
export type DesktopItemPatch = z.infer<typeof desktopItemPatch>;

const desktopItemsPatch = z
  .array(desktopItemPatch, { error: "Liste attendue." })
  .max(MAX_DESKTOP_ITEMS, { error: MAX_DESKTOP_ITEMS_MESSAGE })
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, i) => {
      if (seen.has(item.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: "Identifiant en double." });
      seen.add(item.id);
    });
  });

const httpsUrl = z
  .string({ error: "URL attendue." })
  .trim()
  .max(500, { error: "Au plus 500 caractères." })
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, { error: "URL https:// attendue." });

const shortcutAction = z.discriminatedUnion(
  "type",
  [
    z.object({ type: z.literal("open-app"), appId: z.string({ error: "Identifiant d'application attendu." }).trim().regex(APP_ID, { error: "Identifiant d'application invalide." }) }),
    z.object({ type: z.literal("open-url"), url: httpsUrl, inSafari: z.boolean({ error: BOOLEAN_ERROR }).default(false) }),
    z.object({
      type: z.literal("open-file"),
      url: z.string({ error: "URL du fichier attendue." }).trim().min(1, { error: "URL du fichier attendue." }).max(500, { error: "Au plus 500 caractères." }).refine(isSettingsImageUrl, { error: URL_ERROR }).transform(toStoredRef),
    }),
  ],
  { error: "Type d'action attendu : open-app, open-url ou open-file." },
);

const desktopShortcut = z.object(
  {
    id: z.string({ error: "Identifiant attendu." }).trim().regex(SHORTCUT_ID, { error: "Identifiant invalide : minuscules, chiffres et tirets (40 au plus)." }),
    label: desktopLabel,
    iconUrl: nullableSettingsUrl.default(null),
    action: shortcutAction,
  },
  { error: "Objet attendu." },
);
export type DesktopShortcut = z.infer<typeof desktopShortcut>;

const desktopShortcuts = z
  .array(desktopShortcut, { error: "Liste attendue." })
  .max(MAX_SHORTCUTS, { error: `Au plus ${MAX_SHORTCUTS} raccourcis.` })
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    list.forEach((s, i) => {
      if (seen.has(s.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: "Identifiant en double." });
      seen.add(s.id);
    });
  });

// --- v1.8 : démarrage façon MS-DOS ---

export const BOOT_COLORS = ["default", "gray", "white", "green", "yellow", "red", "cyan", "blue", "magenta"] as const;
export type BootLine = { text: string; color: (typeof BOOT_COLORS)[number]; delayMs: number; hidden: boolean };
export const MAX_BOOT_LINES = 500;
export const BOOT_TEXT_MAX = 200;
export const BOOT_WELCOME_MAX = 80;

/** v1.8 : lignes de démarrage par défaut (CONTENT.md §10). */
export const DEFAULT_BOOT_LINES: BootLine[] = [
  { text: "RM-BIOS v4.02  (C) 1996-2026 Ressane Messioughi Systems", color: "white", delayMs: 0, hidden: false },
  { text: "CPU : Neural-Lyon 486DX2 @ 66 MHz", color: "gray", delayMs: 40, hidden: false },
  { text: "Test mémoire : 640K conventionnelle ...", color: "gray", delayMs: 40, hidden: false },
  { text: "640K OK", color: "green", delayMs: 300, hidden: false },
  { text: "Mémoire étendue : 65536K ... OK", color: "gray", delayMs: 60, hidden: false },
  { text: "Détection des disques IDE ...", color: "gray", delayMs: 60, hidden: false },
  { text: "  Maître primaire  : PORTFOLIO-HDD 2026 Mo", color: "gray", delayMs: 120, hidden: false },
  { text: "  Esclave primaire : CAFE-ROM 52x", color: "gray", delayMs: 60, hidden: false },
  { text: "Clavier ............... OK", color: "gray", delayMs: 60, hidden: false },
  { text: "Souris ................ OK", color: "gray", delayMs: 60, hidden: false },
  { text: "Appuyez sur SUPPR pour entrer dans le SETUP", color: "yellow", delayMs: 200, hidden: false },
  { text: "", color: "default", delayMs: 300, hidden: false },
  { text: "Démarrage depuis C:\\ ...", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de HIMEM.SYS ............ OK", color: "default", delayMs: 120, hidden: false },
  { text: "Chargement de EMM386.EXE ........... OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de REACT.SYS v19 ........ OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de NODE.SYS v22 ......... OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de EXPRESS.DRV .......... OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de TAILWIND.DRV ......... OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de SQLITE.DRV ........... OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de THREE.VXD ............ OK", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de CAFE.SYS ............. OK (tasse pleine)", color: "default", delayMs: 80, hidden: false },
  { text: "Chargement de MOTIVATION.SYS ....... 100 %", color: "magenta", delayMs: 60, hidden: true },
  { text: "", color: "default", delayMs: 200, hidden: false },
  { text: "C:\\> AUTOEXEC.BAT", color: "cyan", delayMs: 60, hidden: false },
  { text: "SET PATH=C:\\PORTFOLIO;C:\\PROJETS;C:\\CV", color: "default", delayMs: 60, hidden: false },
  { text: "SET VILLE=LYON", color: "default", delayMs: 60, hidden: false },
  { text: "SET TITRE=\"Développeur Web Junior\"", color: "default", delayMs: 60, hidden: false },
  { text: "SET STACK=REACT+NODE+EXPRESS", color: "default", delayMs: 60, hidden: false },
  { text: "LH C:\\DRIVERS\\MOUSE.COM", color: "default", delayMs: 60, hidden: false },
  { text: "LH C:\\DRIVERS\\GITHUB.COM /USER:ressane-messioughi", color: "default", delayMs: 60, hidden: false },
  { text: "Recherche de bugs ...... 0 trouvé (pour l'instant)", color: "green", delayMs: 60, hidden: false },
  { text: "Astuce : tapez « help » dans le Terminal.", color: "yellow", delayMs: 60, hidden: true },
  { text: "Easter egg détecté ... à vous de le trouver.", color: "magenta", delayMs: 60, hidden: true },
  { text: "", color: "default", delayMs: 200, hidden: false },
  { text: "C:\\> CD PORTFOLIO", color: "cyan", delayMs: 60, hidden: false },
  { text: "C:\\PORTFOLIO> BUREAU.EXE /MODE:MACOS", color: "cyan", delayMs: 60, hidden: false },
  { text: "Initialisation de l'interface graphique ...", color: "default", delayMs: 300, hidden: false },
  { text: "Prêt.", color: "green", delayMs: 400, hidden: false },
];

export const DEFAULT_BOOT = {
  enabled: true,
  welcomeText: "Bienvenue",
  showAvatar: true,
  speed: 1,
  hiddenChance: 10,
} as const;

const bootColor = z.enum(BOOT_COLORS, { error: `Couleur attendue : ${BOOT_COLORS.join(", ")}.` });
const bootDelay = z
  .number({ error: "Délai en millisecondes attendu (entier 0 à 2000)." })
  .int({ error: "Délai en millisecondes attendu (entier 0 à 2000)." })
  .min(0, { error: "Délai entre 0 et 2000 ms." })
  .max(2000, { error: "Délai entre 0 et 2000 ms." });

// Texte NON trimé (alignements des lignes, comme print.lines du Terminal).
const bootLine = z.object(
  {
    text: z.string({ error: "Texte attendu." }).max(BOOT_TEXT_MAX, { error: `Au plus ${BOOT_TEXT_MAX} caractères.` }),
    color: bootColor.default("default"),
    delayMs: bootDelay.default(60),
    hidden: z.boolean({ error: BOOLEAN_ERROR }).default(false),
  },
  { error: "Objet attendu." },
);

const bootFields = {
  enabled: bool,
  welcomeText: z
    .string({ error: "Le texte d'accueil est obligatoire." })
    .trim()
    .min(1, { error: "Le texte d'accueil est obligatoire." })
    .max(BOOT_WELCOME_MAX, { error: `Au plus ${BOOT_WELCOME_MAX} caractères.` }),
  showAvatar: bool,
  speed: z
    .number({ error: "Vitesse attendue (0.25 à 4)." })
    .min(0.25, { error: "Vitesse entre 0.25 et 4." })
    .max(4, { error: "Vitesse entre 0.25 et 4." }),
  hiddenChance: z
    .number({ error: "Entier attendu (2 à 100)." })
    .int({ error: "Entier attendu (2 à 100)." })
    .min(2, { error: "Entier entre 2 et 100." })
    .max(100, { error: "Entier entre 2 et 100." }),
  /** Remplacée entièrement si fournie. */
  lines: z.array(bootLine, { error: "Liste de lignes attendue." }).max(MAX_BOOT_LINES, { error: `Au plus ${MAX_BOOT_LINES} lignes.` }),
};

/** Objet imbriqué de PATCH : tous champs facultatifs, au moins un champ reconnu (sinon 400 au chemin de l'objet). */
// --- v1.13 : widgets (Compétences, personnalisés) ---

const widgetText = (max: number) =>
  z.string({ error: "Texte attendu." }).trim().max(max, { error: `Au plus ${max} caractères.` });
const widgetUrl = nullableSettingsUrl;
const widgetSkills = z
  .array(widgetText(40).pipe(z.string().min(1, { error: "Nom de compétence vide." })), { error: "Liste attendue." })
  .max(MAX_WIDGET_SKILLS, { error: `Au plus ${MAX_WIDGET_SKILLS} compétences.` });
const widgetSize = z.enum(WIDGET_SIZES, { error: "Taille attendue : small, wide ou large." });
const widgetBackground = z.enum(WIDGET_BACKGROUNDS, {
  error: "Fond attendu : glass, dark, light, accent, color ou image.",
});
const hexColor = z
  .string({ error: "Couleur attendue (#rrggbb)." })
  .regex(/^#[0-9a-fA-F]{6}$/, { error: "Couleur attendue (#rrggbb)." })
  .nullable();

const skillsWidgetBody = z.object({
  enabled: z.boolean({ error: BOOLEAN_ERROR }),
  ios: z.boolean({ error: BOOLEAN_ERROR }),
  title: widgetText(40),
  size: widgetSize,
  items: widgetSkills,
  showLabels: z.boolean({ error: BOOLEAN_ERROR }),
  background: widgetBackground,
});

const customWidget = z.object({
  id: z.string({ error: "Identifiant attendu." }).regex(/^[a-z0-9-]{1,30}$/, { error: "Identifiant invalide." }),
  kind: z.enum(CUSTOM_WIDGET_KINDS, { error: `Type attendu : ${CUSTOM_WIDGET_KINDS.join(", ")}.` }),
  enabled: z.boolean({ error: BOOLEAN_ERROR }),
  ios: z.boolean({ error: BOOLEAN_ERROR }),
  title: widgetText(60),
  text: widgetText(500),
  url: widgetUrl,
  imageUrl: widgetUrl,
  /** countdown : date cible ISO ; clock : fuseau IANA. */
  date: z.string({ error: "Date attendue." }).max(40).nullable(),
  timezone: z.string({ error: "Fuseau horaire attendu." }).regex(/^[A-Za-z_]+(\/[A-Za-z_+-]+){0,2}$/, { error: "Fuseau horaire invalide." }).nullable(),
  items: widgetSkills,
  size: widgetSize,
  background: widgetBackground,
  color: hexColor,
});
export type CustomWidget = z.infer<typeof customWidget>;
const customWidgetsBody = z
  .array(customWidget, { error: "Liste de widgets attendue." })
  .max(MAX_CUSTOM_WIDGETS, { error: `Au plus ${MAX_CUSTOM_WIDGETS} widgets.` })
  .refine((list) => new Set(list.map((w) => w.id)).size === list.length, { error: "Identifiants de widgets en double." });

const nestedPatch = <T extends z.ZodRawShape>(shape: T, name: string) =>
  z
    .object(shape, { error: `Objet attendu pour « ${name} ».` })
    .partial()
    .refine(atLeastOneField, AT_LEAST_ONE_FIELD);

// --- v1.9 : page LinkedIn de Safari (CONTENT §12) ---

export const LINKEDIN_VANITY = /^[a-z0-9-]{3,100}$/;
export const MAX_LINKEDIN_EXPERIENCES = 30;
export const MAX_LINKEDIN_EDUCATION = 20;
export const MAX_LINKEDIN_SKILLS = 50;
export const MAX_LINKEDIN_RECOMMENDATIONS = 20;

export type LinkedinExperience = { title: string; company: string; location: string | null; start: string; end: string | null; description: string };
export type LinkedinEducation = { school: string; degree: string; start: string | null; end: string | null; description: string };
export type LinkedinRecommendation = { author: string; role: string; text: string };
export type Linkedin = {
  vanity: string;
  name: string;
  headline: string;
  location: string | null;
  connections: string | null;
  about: string;
  bannerUrl: string | null;
  photoUrl: string | null;
  experiences: LinkedinExperience[];
  education: LinkedinEducation[];
  skills: string[];
  recommendations: LinkedinRecommendation[];
  showBadge: boolean;
};

/** CONTENT §2 : liste exacte, dans cet ordre. */
const CV_SKILLS = [
  "JavaScript", "TypeScript", "Express", "React", "Vue.JS", "Tailwind", "PHP", "Symfony", "Agile", "Git/GitHub",
  "API REST", "Postman", "Socket", "HTML/CSS", "Docker", "Vitest", "Jest", "POO", "Figma", "Python", "SQL", "NoSQL",
  "NodeJS", "CLI", "Linux", "LLM", "Claude", "Ollama", "Spring boot", "CI/CD",
];

/** CONTENT §12 (pré-rempli depuis le CV, §4). */
export const DEFAULT_LINKEDIN: Linkedin = {
  vanity: "ressane-messioughi",
  name: "Ressane Messioughi",
  headline: "Développeur Web Junior · React · Node.js · Express",
  location: "Lyon, Auvergne-Rhône-Alpes, France",
  connections: null,
  about:
    "Développeur Web junior spécialisé dans l'écosystème JavaScript (React, Node.JS, Express). Passionné par la conception d'interfaces modernes et d'API REST performantes, je recherche une opportunité pour mettre à profit mes compétences au sein d'une équipe agile.",
  bannerUrl: null,
  photoUrl: null,
  experiences: [
    {
      title: "Développeur Web",
      company: "La Plateforme",
      location: "Lyon",
      start: "2025",
      end: "2026",
      description: [
        "Conception et développement Frontend & Backend, collaboration avec plusieurs équipes sur des projets variés.",
        "BookFoot : Développement d'une plateforme de réservation pour un club sportif de football.",
        "MediaTech : Développement d'une médiathèque numérique (films, livres, jeux).",
        "MarsAi : Développement d'une plateforme de concours de court métrage pour la ville de Marseille.",
      ].join("\n"),
    },
    {
      title: "Freelance",
      company: "MR.WEB",
      location: "Lyon",
      start: "2026",
      end: null,
      description: "Agence Web — Création de site vitrine, SaaS, boutique e-commerce.",
    },
  ],
  education: [
    { school: "La Plateforme", degree: "Titre RNCP niveau 5 Développeur Web & Web mobile", start: null, end: null, description: "" },
    {
      school: "Lycée Professionnel Jacques de Flesselles",
      degree: "Bac Professionnel Système Électronique et Numérique",
      start: null,
      end: null,
      description: "",
    },
  ],
  skills: [...CV_SKILLS],
  recommendations: [],
  showBadge: true,
};

const cloneLinkedin = (l: Linkedin): Linkedin => structuredClone(l);

/** Texte obligatoire min..max (trimé). */
const reqText = (max: number, label = "Ce champ") =>
  z
    .string({ error: `${label} est obligatoire.` })
    .trim()
    .min(1, { error: `${label} est obligatoire.` })
    .max(max, { error: `Au plus ${max} caractères.` });

/** Texte facultatif 0..max ("" conservé). */
const optText = (max: number) =>
  z.string({ error: "Texte attendu." }).trim().max(max, { error: `Au plus ${max} caractères.` });

/** Texte nullable 0..max ("" → null). */
const nullText = (max: number) =>
  optText(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const linkedinExperience = z.object(
  {
    title: reqText(100, "Le poste"),
    company: reqText(100, "L'entreprise"),
    location: nullText(100).default(null),
    start: reqText(20, "La date de début"),
    end: nullText(20).default(null),
    description: optText(2000).default(""),
  },
  { error: "Expérience attendue (objet)." },
);

const linkedinEducation = z.object(
  {
    school: reqText(150, "L'établissement"),
    degree: optText(150).default(""),
    start: nullText(20).default(null),
    end: nullText(20).default(null),
    description: optText(2000).default(""),
  },
  { error: "Formation attendue (objet)." },
);

const linkedinRecommendation = z.object(
  {
    author: reqText(100, "L'auteur"),
    role: optText(150).default(""),
    text: reqText(3000, "Le texte"),
  },
  { error: "Recommandation attendue (objet)." },
);

const linkedinFields = {
  vanity: z
    .string({ error: "Identifiant de profil attendu." })
    .trim()
    .regex(LINKEDIN_VANITY, { error: "Identifiant de profil : 3 à 100 minuscules, chiffres ou tirets." }),
  name: reqText(100, "Le nom"),
  headline: reqText(220, "Le titre"),
  location: nullText(100),
  connections: nullText(20),
  about: optText(2600),
  bannerUrl: nullableSettingsUrl,
  photoUrl: nullableSettingsUrl,
  /** Tableaux remplacés entièrement si fournis. */
  experiences: z
    .array(linkedinExperience, { error: "Liste d'expériences attendue." })
    .max(MAX_LINKEDIN_EXPERIENCES, { error: `Au plus ${MAX_LINKEDIN_EXPERIENCES} expériences.` }),
  education: z
    .array(linkedinEducation, { error: "Liste de formations attendue." })
    .max(MAX_LINKEDIN_EDUCATION, { error: `Au plus ${MAX_LINKEDIN_EDUCATION} formations.` }),
  skills: z
    .array(reqText(80, "La compétence"), { error: "Liste de compétences attendue." })
    .max(MAX_LINKEDIN_SKILLS, { error: `Au plus ${MAX_LINKEDIN_SKILLS} compétences.` }),
  recommendations: z
    .array(linkedinRecommendation, { error: "Liste de recommandations attendue." })
    .max(MAX_LINKEDIN_RECOMMENDATIONS, { error: `Au plus ${MAX_LINKEDIN_RECOMMENDATIONS} recommandations.` }),
  showBadge: bool,
};

// --- v1.10 : accent, bouton CV, widget Visiteurs, mesure d'audience ---

export const ACCENT_COLORS = ["orange", "blue", "purple", "pink", "red", "yellow", "green", "graphite"] as const;
export type AccentColor = (typeof ACCENT_COLORS)[number];
export const DEFAULT_ACCENT: AccentColor = "orange";
export const CV_BUTTON_PLACEMENTS = ["headline", "widget"] as const;
export const CV_BUTTON_LABEL_MAX = 40;
export const DEFAULT_CV_BUTTON = { enabled: true, label: "Télécharger le CV (PDF)", desktopPlacement: "headline", ios: true } as const;
export const DEFAULT_VISITOR_WIDGET = { enabled: true, ios: true, showToday: true } as const;
export const RETENTION_MONTHS_MAX = 13;
export const DEFAULT_ANALYTICS = {
  enabled: true,
  retentionMonths: RETENTION_MONTHS_MAX,
  historyRetentionDays: 90,
  replayEnabled: true,
  replayRetentionDays: 30,
  replayQuotaMb: 1024,
} as const;
/** v1.10 : ancien défaut, remplacé par la migration 024 s'il est encore en place. */
export const DEFAULT_NOTICE_TEXT_V110 =
  "Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session) pour l'améliorer. Aucun champ de formulaire n'est enregistré. En savoir plus";
/** v1.11 (CONTENT §11). */
export const DEFAULT_NOTICE_TEXT =
  "Ce portfolio enregistre votre parcours (pages, applications, commandes du Terminal, sites ouverts dans Safari, rejeu de session de l'écran) pour l'améliorer. Les mots de passe, le formulaire de contact et la messagerie ne sont jamais enregistrés. En savoir plus";
export const DEFAULT_PRIVACY = { noticeText: DEFAULT_NOTICE_TEXT, noticeVersion: 1, controllerName: "Ressane Messioughi", contactEmail: null } as const;

const accentColor = z.enum(ACCENT_COLORS, { error: `Couleur attendue : ${ACCENT_COLORS.join(", ")}.` });
const cvButtonPlacement = z.enum(CV_BUTTON_PLACEMENTS, { error: "Valeur attendue : headline ou widget." });
const cvButtonLabel = z
  .string({ error: "Le libellé est obligatoire." })
  .trim()
  .min(1, { error: "Le libellé est obligatoire." })
  .max(CV_BUTTON_LABEL_MAX, { error: `Au plus ${CV_BUTTON_LABEL_MAX} caractères.` });
const intRange = (min: number, max: number, unit: string) =>
  z
    .number({ error: `Entier attendu (${min} à ${max}).` })
    .int({ error: `Entier attendu (${min} à ${max}).` })
    .min(min, { error: `Valeur entre ${min} et ${max} ${unit}.` })
    .max(max, { error: `Valeur entre ${min} et ${max} ${unit}.` });
const retentionDays = intRange(7, 90, "jours");
const replayQuotaMb = intRange(100, 10_000, "Mo");
const noticeText = z
  .string({ error: "Le texte est obligatoire." })
  .trim()
  .min(1, { error: "Le texte est obligatoire." })
  .max(400, { error: "Au plus 400 caractères." });
const controllerName = z
  .string({ error: "Le nom est obligatoire." })
  .trim()
  .min(1, { error: "Le nom est obligatoire." })
  .max(100, { error: "Au plus 100 caractères." });
const contactEmail = z
  .string({ error: "E-mail ou null attendu." })
  .trim()
  .max(254, { error: "Au plus 254 caractères." })
  .refine((v) => z.email().safeParse(v).success, { error: "Adresse e-mail invalide." })
  .nullable();
const retentionMonths = z
  .number({ error: `Entier attendu (1 à ${RETENTION_MONTHS_MAX}).` })
  .int({ error: `Entier attendu (1 à ${RETENTION_MONTHS_MAX}).` })
  .min(1, { error: `Durée entre 1 et ${RETENTION_MONTHS_MAX} mois.` })
  .max(RETENTION_MONTHS_MAX, { error: `Durée entre 1 et ${RETENTION_MONTHS_MAX} mois.` });


// --- v1.11 : thème, Skull, assistant (CONTENT §15) ---

export const THEME_SHADOWS = ["none", "subtle", "standard", "strong"] as const;
export const DOCK_POSITIONS = ["bottom", "left", "right"] as const;
/** Personnalisation avancée ; clair/sombre reste la bascule du visiteur (plus de préréglage, v1.11 révisée). */
export const DEFAULT_THEME = {
  highlightColor: "accent",
  materialOpacity: 0.72,
  materialBlurPx: 30,
  windowRadius: 10,
  shadows: "standard",
  fontScale: 1,
  increaseContrast: false,
  reduceTransparency: false,
  reduceMotion: false,
  dock: { size: 48, magnification: true, magnifiedSize: 80, position: "bottom" },
  menuBar: "translucent",
  trafficLights: "color",
  largeCursor: false,
} as const;
const numRange = (min: number, max: number) =>
  z
    .number({ error: `Nombre attendu (${min} à ${max}).` })
    .min(min, { error: `Valeur entre ${min} et ${max}.` })
    .max(max, { error: `Valeur entre ${min} et ${max}.` });
const themeFields = {
  highlightColor: z.enum([...ACCENT_COLORS, "accent"], { error: `Couleur attendue : accent, ${ACCENT_COLORS.join(", ")}.` }),
  materialOpacity: numRange(0.4, 1),
  materialBlurPx: numRange(0, 60),
  windowRadius: numRange(0, 20),
  shadows: z.enum(THEME_SHADOWS, { error: "Valeur attendue : none, subtle, standard ou strong." }),
  fontScale: numRange(0.85, 1.3),
  increaseContrast: z.boolean({ error: "Booléen attendu (true ou false)." }),
  reduceTransparency: z.boolean({ error: "Booléen attendu (true ou false)." }),
  reduceMotion: z.boolean({ error: "Booléen attendu (true ou false)." }),
  menuBar: z.enum(["translucent", "opaque"], { error: "Valeur attendue : translucent ou opaque." }),
  trafficLights: z.enum(["color", "graphite"], { error: "Valeur attendue : color ou graphite." }),
  largeCursor: z.boolean({ error: "Booléen attendu (true ou false)." }),
};
const dockFields = {
  size: intRange(32, 96, "px"),
  magnification: z.boolean({ error: "Booléen attendu (true ou false)." }),
  magnifiedSize: intRange(48, 128, "px"),
  position: z.enum(DOCK_POSITIONS, { error: "Valeur attendue : bottom, left ou right." }),
};

export const SKULL_ZONE_IDS = ["shoulder", "arm", "elbow", "forearm", "wrist", "carpals", "metacarpals", "fingers"] as const;
export type SkullZone = { id: (typeof SKULL_ZONE_IDS)[number]; label: string; text: string; bones: number | null; muscles: number | null; fibonacci: string };
const zone = (id: SkullZone["id"], label: string, bones: number | null, muscles: number | null, fibonacci: string, text: string): SkullZone => ({
  id, label, text, bones, muscles, fibonacci,
});
/** CONTENT §15 (valeurs pédagogiques approximatives). */
export const DEFAULT_SKULL = {
  title: "Le bras et la main",
  intro: "Du bras aux doigts, l'anatomie suit la suite de Fibonacci : 1, 1, 2, 3, 5, 8… 34.",
  disclaimer: "Représentation pédagogique stylisée — valeurs pédagogiques approximatives, sources variables",
  zones: [
    zone("shoulder", "Épaule", null, null, "", "Articulation la plus mobile du corps."),
    zone("arm", "Bras", 1, 5, "1", "Un seul os, l'humérus. Environ 5 muscles (approx.)."),
    zone("elbow", "Coude", null, null, "", "Charnière entre le bras et l'avant-bras."),
    zone("forearm", "Avant-bras", 2, 20, "1, 2", "Deux os, le radius et l'ulna. Environ 20 muscles (approx.)."),
    zone("wrist", "Poignet", null, null, "", "Relie l'avant-bras aux 8 os du carpe."),
    zone("carpals", "Carpe", 8, null, "8", "Huit petits os forment le poignet."),
    zone("metacarpals", "Métacarpe", 5, null, "5", "Cinq métacarpiens, un par doigt."),
    zone("fingers", "Doigts", 14, 34, "3, 5, 34",
      "3 phalanges par doigt, 2 pour le pouce : 14 au total. Environ 34 muscles meuvent les doigts et le pouce (approx.)."),
  ] as SkullZone[],
};
const cloneSkull = (v: typeof DEFAULT_SKULL) => ({ ...v, zones: v.zones.map((z) => ({ ...z })) });
/** S-27 : textes admin sans contrôle ni bidi (R-73). */
const plain = (min: number, max: number, what: string) =>
  z
    .string({ error: `${what} attendu.` })
    .transform(stripControl)
    .pipe(
      z
        .string()
        .trim()
        .min(min, { error: `${what} obligatoire.` })
        .max(max, { error: `Au plus ${max} caractères.` }),
    );
/** S-27 : variante sur une ligne (CR/LF/tabulations → espace). */
const plainLine = (min: number, max: number, what: string) =>
  z
    .string({ error: `${what} attendu.` })
    .transform(toSingleLine)
    .pipe(
      z
        .string()
        .trim()
        .min(min, { error: `${what} obligatoire.` })
        .max(max, { error: `Au plus ${max} caractères.` }),
    );
const nullableCount = z
  .number({ error: "Entier (0 à 100) ou null attendu." })
  .int({ error: "Entier (0 à 100) ou null attendu." })
  .min(0, { error: "Valeur entre 0 et 100." })
  .max(100, { error: "Valeur entre 0 et 100." })
  .nullable();
const skullZone = z.object({
  id: z.enum(SKULL_ZONE_IDS, { error: `Zone attendue : ${SKULL_ZONE_IDS.join(", ")}.` }),
  label: plain(1, 40, "Le libellé"),
  text: plain(0, 2000, "Le texte"),
  bones: nullableCount,
  muscles: nullableCount,
  fibonacci: plain(0, 200, "Le texte"),
});
const skullFields = {
  title: plain(1, 80, "Le titre"),
  intro: plain(0, 2000, "Le texte"),
  disclaimer: plain(1, 200, "L'avertissement"),
  zones: z
    .array(skullZone, { error: "Liste de zones attendue." })
    .max(SKULL_ZONE_IDS.length, { error: `Au plus ${SKULL_ZONE_IDS.length} zones.` })
    .refine((list) => new Set(list.map((z) => z.id)).size === list.length, { error: "Chaque zone ne peut apparaître qu'une fois." }),
};

export const MAX_SAVED_THEMES = 20;
export const DEFAULT_RECOMMENDATIONS = { enabled: true, notifyEmail: true, rejectedRetentionDays: 30, eraseEmailOnApproval: false } as const;
const recommendationsFields = {
  enabled: z.boolean({ error: "Booléen attendu (true ou false)." }),
  notifyEmail: z.boolean({ error: "Booléen attendu (true ou false)." }),
  rejectedRetentionDays: intRange(1, 365, "jours"),
  eraseEmailOnApproval: z.boolean({ error: "Booléen attendu (true ou false)." }),
};

export const DEFAULT_ASSISTANT = {
  name: "Ressane Code",
  command: "rcode",
  welcome: "Bienvenue dans Ressane Code. Pose-moi une question sur Ressane, ses projets ou ce portfolio. Tape `help` pour des idées.",
  defaultAnswer: "Je n'ai pas encore de réponse à ça. Essaie une autre formulation, ou écris à Ressane via l'app Contact.",
  typingSpeed: 60,
} as const;
const assistantFields = {
  name: plain(1, 40, "Le nom"),
  command: z
    .string({ error: "Commande attendue." })
    .trim()
    .regex(/^[a-z][a-z0-9-]{0,30}$/, { error: "Commande : une minuscule puis jusqu'à 30 minuscules, chiffres ou tirets." }),
  welcome: plain(0, 500, "Le texte"),
  defaultAnswer: plain(1, 1000, "La réponse"),
  typingSpeed: intRange(0, 200, "caractères/s"),
};

// --- v1.12 (API §6 quindecies) : barre de menus et messages vocaux ---

/** R-73 : objet imbriqué strict (clé inconnue, dont `__proto__`/`constructor`/`prototype`, → 400). */
const strictNestedPatch = <T extends z.ZodRawShape>(shape: T, name: string) =>
  z
    .strictObject(shape, { error: `Objet attendu pour « ${name} ».` })
    .partial()
    .refine(atLeastOneField, AT_LEAST_ONE_FIELD);

export const AVAILABILITY_STATUSES = ["available", "busy", "away", "unavailable"] as const;
export const DEFAULT_STATUS_BAR = {
  availability: { enabled: true, status: "available", label: "Disponible", details: "", nextSlots: [] as string[], returnDate: null as string | null },
  battery: { enabled: true, level: 100, charging: false, text: "" },
  wifi: { enabled: true, title: "Réseau de Ressane" },
} as const;
const cloneStatusBar = () => ({
  availability: { ...DEFAULT_STATUS_BAR.availability, nextSlots: [] as string[] },
  battery: { ...DEFAULT_STATUS_BAR.battery },
  wifi: { ...DEFAULT_STATUS_BAR.wifi },
});
const availabilityFields = {
  enabled: z.boolean({ error: "Booléen attendu (true ou false)." }),
  status: z.enum(AVAILABILITY_STATUSES, { error: `Statut attendu : ${AVAILABILITY_STATUSES.join(", ")}.` }),
  label: plainLine(1, 60, "Le libellé"),
  details: plain(0, 300, "Le texte"), // multiligne
  /** Remplacés entièrement si fournis. */
  nextSlots: z.array(plainLine(1, 80, "Le créneau"), { error: "Liste de créneaux attendue." }).max(5, { error: "Au plus 5 créneaux." }),
  returnDate: nullableDate,
};
const batteryFields = {
  enabled: z.boolean({ error: "Booléen attendu (true ou false)." }),
  level: intRange(0, 100, "%"),
  charging: z.boolean({ error: "Booléen attendu (true ou false)." }),
  text: plainLine(0, 120, "Le texte"),
};
const wifiFields = {
  enabled: z.boolean({ error: "Booléen attendu (true ou false)." }),
  title: plainLine(1, 40, "Le titre"),
};

export const DEFAULT_VOICE = { enabled: true, maxDurationSec: 120, notifyEmail: true, retentionDays: 90 } as const;
const voiceFields = {
  enabled: z.boolean({ error: "Booléen attendu (true ou false)." }),
  maxDurationSec: intRange(10, 120, "secondes"),
  notifyEmail: z.boolean({ error: "Booléen attendu (true ou false)." }),
  retentionDays: intRange(1, 365, "jours"),
};

const savedTheme = z.object(
  {
    name: plain(1, 40, "Le nom"),
    values: z.object({ ...themeFields, dock: z.object(dockFields, { error: "Objet attendu pour « dock »." }) }, { error: "Thème complet attendu." }),
  },
  { error: "Thème attendu ({ name, values })." },
);

/** PATCH /api/settings : fusion par objet imbriqué ; omis = inchangé, null = effacé. Mode image ⇒ URL vérifié après fusion (service). */
export const updateSettingsBody = z
  .object({
    // v1.3 : "three" reste accepté comme alias de "scene".
    wallpaperMode: z
      .enum([...WALLPAPER_MODES, "three"], { error: "Valeur attendue : scene, image ou video." })
      .transform((v): WallpaperMode => (v === "three" ? "scene" : v)),
    wallpaperScene,
    wallpaperImageUrl: nullableSettingsUrl,
    wallpaperVideoUrl: nullableSettingsUrl,
    wallpaperVideoPosterUrl: nullableSettingsUrl,
    avatarUrl: nullableSettingsUrl,
    cvUrl: requiredSettingsUrl,
    photoWidget: nestedPatch(
      {
        enabled: bool,
        imageUrl: nullableSettingsUrl,
        size: photoWidgetSize,
        gallery: z
          .array(nullableSettingsUrl.unwrap().pipe(z.string({ error: URL_ERROR })), { error: "Liste d'images attendue." })
          .max(MAX_PHOTO_GALLERY, { error: `Au plus ${MAX_PHOTO_GALLERY} photos supplémentaires.` }),
        autoplay: bool,
      },
      "photoWidget",
    ),
    headline: nestedPatch({ enabled: bool, backdrop: headlineBackdrop, title: headlineTitle, subtitle: headlineSubtitle }, "headline"),
    widgets: nestedPatch({ calendar: bool, skills: skillsWidgetBody, custom: customWidgetsBody }, "widgets"),
    desktop: nestedPatch({ items: desktopItemsPatch, shortcuts: desktopShortcuts }, "desktop"),
    boot: nestedPatch(bootFields, "boot"),
    linkedin: nestedPatch(linkedinFields, "linkedin"),
    accentColor,
    cvButton: nestedPatch({ enabled: bool, label: cvButtonLabel, desktopPlacement: cvButtonPlacement, ios: bool }, "cvButton"),
    visitorWidget: nestedPatch({ enabled: bool, ios: bool, showToday: bool }, "visitorWidget"),
    wallpaperSlideshow: nestedPatch(
      {
        enabled: bool,
        default: bool,
        images: z
          .array(nullableSettingsUrl.unwrap().pipe(z.string({ error: URL_ERROR })), { error: "Liste d'images attendue." })
          .max(MAX_SLIDESHOW_IMAGES, { error: `Au plus ${MAX_SLIDESHOW_IMAGES} images.` }),
        intervalSec: z
          .number({ error: "Durée en secondes attendue." })
          .int({ error: "Durée en secondes attendue (entier)." })
          .min(3, { error: "Entre 3 et 600 secondes." })
          .max(600, { error: "Entre 3 et 600 secondes." }),
      },
      "wallpaperSlideshow",
    ),
    analytics: nestedPatch(
      { enabled: bool, retentionMonths, historyRetentionDays: retentionDays, replayEnabled: bool, replayRetentionDays: retentionDays, replayQuotaMb },
      "analytics",
    ),
    // `noticeVersion` : lecture seule (clé retirée), incrémentée par le serveur quand `noticeText` change.
    privacy: nestedPatch({ noticeText, controllerName, contactEmail }, "privacy"),
    // v1.11 : `theme.dock` fusionné par champ ; `skull.zones` remplacé entièrement.
    theme: nestedPatch({ ...themeFields, dock: nestedPatch(dockFields, "theme.dock") }, "theme"),
    // Thèmes nommés : remplacés entièrement ; `values` = thème complet.
    savedThemes: z
      .array(savedTheme, { error: "Liste de thèmes attendue." })
      .max(MAX_SAVED_THEMES, { error: `Au plus ${MAX_SAVED_THEMES} thèmes.` })
      .superRefine((list, ctx) => {
        const seen = new Set<string>();
        list.forEach((t, i) => {
          const key = t.name.toLocaleLowerCase("fr");
          if (seen.has(key)) ctx.addIssue({ code: "custom", path: [i, "name"], message: "Ce nom de thème existe déjà." });
          seen.add(key);
        });
      }),
    recommendations: nestedPatch(recommendationsFields, "recommendations"),
    skull: nestedPatch(skullFields, "skull"),
    assistant: nestedPatch(assistantFields, "assistant"),
    // v1.12 : fusion par champ (availability, battery, wifi fusionnés chacun par champ ; nextSlots remplacés).
    statusBar: strictNestedPatch(
      {
        availability: strictNestedPatch(availabilityFields, "statusBar.availability"),
        battery: strictNestedPatch(batteryFields, "statusBar.battery"),
        wifi: strictNestedPatch(wifiFields, "statusBar.wifi"),
      },
      "statusBar",
    ),
    voice: strictNestedPatch(voiceFields, "voice"),
  })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateSettingsInput = z.infer<typeof updateSettingsBody>;

// --- Lecture des objets JSON stockés : défaut champ par champ (jamais d'erreur 500 sur une valeur ancienne/abîmée) ---

const stored = <T extends z.ZodType>(schema: T, fallback: z.output<T>) => schema.catch(fallback);

export const storedPhotoWidget = z.object({
  enabled: stored(z.boolean(), DEFAULT_PHOTO_WIDGET.enabled),
  imageUrl: stored(z.string().nullable(), DEFAULT_PHOTO_WIDGET.imageUrl),
  size: stored(photoWidgetSize, DEFAULT_PHOTO_WIDGET.size),
  gallery: stored(z.array(z.string()).max(MAX_PHOTO_GALLERY), []),
  autoplay: stored(z.boolean(), DEFAULT_PHOTO_WIDGET.autoplay),
});
export type PhotoWidget = z.infer<typeof storedPhotoWidget>;

export const storedHeadline = z.object({
  enabled: stored(z.boolean(), DEFAULT_HEADLINE.enabled),
  backdrop: stored(headlineBackdrop, DEFAULT_HEADLINE.backdrop),
  title: stored(z.string().min(1), DEFAULT_HEADLINE.title),
  subtitle: stored(z.string().nullable(), DEFAULT_HEADLINE.subtitle),
});
export type Headline = z.infer<typeof storedHeadline>;

export const storedWidgets = z.object({
  calendar: stored(z.boolean(), DEFAULT_WIDGETS.calendar),
  skills: stored(skillsWidgetBody, DEFAULT_SKILLS_WIDGET),
  custom: stored(customWidgetsBody, []),
});
export type Widgets = z.infer<typeof storedWidgets>;

const storedItem = z.object({
  id: z.string().regex(DESKTOP_ITEM_ID),
  x: stored(percent.nullable(), null),
  y: stored(percent.nullable(), null),
  hidden: stored(z.boolean(), false),
  label: stored(z.string().min(1).nullable(), null),
  iconUrl: stored(z.string().nullable(), null),
});
export type DesktopItem = z.infer<typeof storedItem>;

/** Lecture tolérante : un élément ou raccourci abîmé est ignoré, jamais d'erreur 500. */
const tolerantArray = <T extends z.ZodType>(schema: T) =>
  z
    .array(z.unknown())
    .catch([])
    .transform((list) => list.flatMap((v) => {
      const r = schema.safeParse(v);
      return r.success ? [r.data as z.output<T>] : [];
    }));

export const storedDesktop = z.object({
  items: tolerantArray(storedItem),
  shortcuts: tolerantArray(desktopShortcut),
});
export type Desktop = z.infer<typeof storedDesktop>;

/** Lignes absentes (jamais réglées) = lignes par défaut ; [] réglé par l'admin reste vide. */
export const storedBoot = z.object({
  enabled: stored(z.boolean(), DEFAULT_BOOT.enabled),
  welcomeText: stored(z.string().min(1).max(BOOT_WELCOME_MAX), DEFAULT_BOOT.welcomeText),
  showAvatar: stored(z.boolean(), DEFAULT_BOOT.showAvatar),
  speed: stored(bootFields.speed, DEFAULT_BOOT.speed),
  hiddenChance: stored(bootFields.hiddenChance, DEFAULT_BOOT.hiddenChance),
  lines: z
    .unknown()
    .optional()
    .transform((v): BootLine[] => {
      if (v === undefined) return DEFAULT_BOOT_LINES.map((l) => ({ ...l }));
      if (!Array.isArray(v)) return DEFAULT_BOOT_LINES.map((l) => ({ ...l }));
      return v.flatMap((l) => {
        const r = bootLine.safeParse(l);
        return r.success ? [r.data] : [];
      });
    }),
});
export type Boot = z.infer<typeof storedBoot>;

export const storedScene = stored(z.string().regex(SCENE_PATTERN), DEFAULT_SCENE);

/** v1.10 : lectures tolérantes, défauts champ par champ. */
export const storedAccent = stored(accentColor, DEFAULT_ACCENT);
export const storedCvButton = z.object({
  enabled: stored(z.boolean(), DEFAULT_CV_BUTTON.enabled),
  label: stored(cvButtonLabel, DEFAULT_CV_BUTTON.label),
  desktopPlacement: stored(cvButtonPlacement, DEFAULT_CV_BUTTON.desktopPlacement),
  ios: stored(z.boolean(), DEFAULT_CV_BUTTON.ios),
});
export type CvButton = z.infer<typeof storedCvButton>;
export const storedVisitorWidget = z.object({
  enabled: stored(z.boolean(), DEFAULT_VISITOR_WIDGET.enabled),
  ios: stored(z.boolean(), DEFAULT_VISITOR_WIDGET.ios),
  showToday: stored(z.boolean(), DEFAULT_VISITOR_WIDGET.showToday),
});
export type VisitorWidget = z.infer<typeof storedVisitorWidget>;
export const storedWallpaperSlideshow = z.object({
  enabled: stored(z.boolean(), DEFAULT_WALLPAPER_SLIDESHOW.enabled),
  default: stored(z.boolean(), DEFAULT_WALLPAPER_SLIDESHOW.default),
  images: stored(z.array(z.string()).max(MAX_SLIDESHOW_IMAGES), []),
  intervalSec: stored(z.number().int().min(3).max(600), DEFAULT_WALLPAPER_SLIDESHOW.intervalSec),
});
export type WallpaperSlideshow = z.infer<typeof storedWallpaperSlideshow>;
export const storedAnalytics = z.object({
  enabled: stored(z.boolean(), DEFAULT_ANALYTICS.enabled),
  retentionMonths: stored(retentionMonths, DEFAULT_ANALYTICS.retentionMonths),
  historyRetentionDays: stored(retentionDays, DEFAULT_ANALYTICS.historyRetentionDays),
  replayEnabled: stored(z.boolean(), DEFAULT_ANALYTICS.replayEnabled),
  replayRetentionDays: stored(retentionDays, DEFAULT_ANALYTICS.replayRetentionDays),
  replayQuotaMb: stored(replayQuotaMb, DEFAULT_ANALYTICS.replayQuotaMb),
});
export type Analytics = z.infer<typeof storedAnalytics>;
export const storedPrivacy = z.object({
  noticeText: stored(noticeText, DEFAULT_PRIVACY.noticeText),
  noticeVersion: stored(z.number().int().min(1), DEFAULT_PRIVACY.noticeVersion),
  controllerName: stored(controllerName, DEFAULT_PRIVACY.controllerName),
  contactEmail: stored(contactEmail, DEFAULT_PRIVACY.contactEmail),
});
export type Privacy = z.infer<typeof storedPrivacy>;

/** Tableau stocké : absent (jamais réglé) = défaut ; élément abîmé ignoré ; [] réglé par l'admin reste vide. */
const storedList = <T extends z.ZodType>(schema: T, fallback: () => z.output<T>[]) =>
  z
    .unknown()
    .optional()
    .transform((v): z.output<T>[] => {
      if (!Array.isArray(v)) return fallback();
      return v.flatMap((item) => {
        const r = schema.safeParse(item);
        return r.success ? [r.data as z.output<T>] : [];
      });
    });

/** v1.9 : lecture tolérante de `linkedin`, défauts CONTENT §12 champ par champ. */
export const storedLinkedin = z
  .object({
    vanity: stored(linkedinFields.vanity, DEFAULT_LINKEDIN.vanity),
    name: stored(linkedinFields.name, DEFAULT_LINKEDIN.name),
    headline: stored(linkedinFields.headline, DEFAULT_LINKEDIN.headline),
    location: stored(z.string().max(100).nullable(), DEFAULT_LINKEDIN.location),
    connections: stored(z.string().max(20).nullable(), DEFAULT_LINKEDIN.connections),
    about: stored(z.string().max(2600), DEFAULT_LINKEDIN.about),
    bannerUrl: stored(z.string().nullable(), DEFAULT_LINKEDIN.bannerUrl),
    photoUrl: stored(z.string().nullable(), DEFAULT_LINKEDIN.photoUrl),
    experiences: storedList(linkedinExperience, () => cloneLinkedin(DEFAULT_LINKEDIN).experiences),
    education: storedList(linkedinEducation, () => cloneLinkedin(DEFAULT_LINKEDIN).education),
    skills: storedList(linkedinFields.skills.element, () => [...DEFAULT_LINKEDIN.skills]),
    recommendations: storedList(linkedinRecommendation, () => cloneLinkedin(DEFAULT_LINKEDIN).recommendations),
    showBadge: stored(z.boolean(), DEFAULT_LINKEDIN.showBadge),
  })
  .catch(() => cloneLinkedin(DEFAULT_LINKEDIN));

/** v1.11 : lectures tolérantes, défauts champ par champ. */
export const storedTheme = z.object({
  highlightColor: stored(themeFields.highlightColor, DEFAULT_THEME.highlightColor),
  materialOpacity: stored(themeFields.materialOpacity, DEFAULT_THEME.materialOpacity),
  materialBlurPx: stored(themeFields.materialBlurPx, DEFAULT_THEME.materialBlurPx),
  windowRadius: stored(themeFields.windowRadius, DEFAULT_THEME.windowRadius),
  shadows: stored(themeFields.shadows, DEFAULT_THEME.shadows),
  fontScale: stored(themeFields.fontScale, DEFAULT_THEME.fontScale),
  increaseContrast: stored(z.boolean(), DEFAULT_THEME.increaseContrast),
  reduceTransparency: stored(z.boolean(), DEFAULT_THEME.reduceTransparency),
  reduceMotion: stored(z.boolean(), DEFAULT_THEME.reduceMotion),
  dock: z
    .object({
      size: stored(dockFields.size, DEFAULT_THEME.dock.size),
      magnification: stored(z.boolean(), DEFAULT_THEME.dock.magnification),
      magnifiedSize: stored(dockFields.magnifiedSize, DEFAULT_THEME.dock.magnifiedSize),
      position: stored(dockFields.position, DEFAULT_THEME.dock.position),
    })
    .catch({ ...DEFAULT_THEME.dock }),
  menuBar: stored(themeFields.menuBar, DEFAULT_THEME.menuBar),
  trafficLights: stored(themeFields.trafficLights, DEFAULT_THEME.trafficLights),
  largeCursor: stored(z.boolean(), DEFAULT_THEME.largeCursor),
});
export type Theme = z.infer<typeof storedTheme>;

export const storedSkull = z
  .object({
    title: stored(skullFields.title, DEFAULT_SKULL.title),
    intro: stored(skullFields.intro, DEFAULT_SKULL.intro),
    disclaimer: stored(skullFields.disclaimer, DEFAULT_SKULL.disclaimer),
    zones: storedList(skullZone, () => cloneSkull(DEFAULT_SKULL).zones),
  })
  .catch(() => cloneSkull(DEFAULT_SKULL));
export type Skull = z.infer<typeof storedSkull>;

export const storedAssistant = z.object({
  name: stored(assistantFields.name, DEFAULT_ASSISTANT.name),
  command: stored(assistantFields.command, DEFAULT_ASSISTANT.command),
  welcome: stored(assistantFields.welcome, DEFAULT_ASSISTANT.welcome),
  defaultAnswer: stored(assistantFields.defaultAnswer, DEFAULT_ASSISTANT.defaultAnswer),
  typingSpeed: stored(assistantFields.typingSpeed, DEFAULT_ASSISTANT.typingSpeed),
});
export type AssistantSettings = z.infer<typeof storedAssistant>;

export const storedSavedThemes = storedList(z.object({ name: z.string().min(1).max(40), values: storedTheme }), () => []);
export type SavedTheme = { name: string; values: Theme };

export const storedRecommendations = z.object({
  enabled: stored(z.boolean(), DEFAULT_RECOMMENDATIONS.enabled),
  notifyEmail: stored(z.boolean(), DEFAULT_RECOMMENDATIONS.notifyEmail),
  rejectedRetentionDays: stored(recommendationsFields.rejectedRetentionDays, DEFAULT_RECOMMENDATIONS.rejectedRetentionDays),
  eraseEmailOnApproval: stored(z.boolean(), DEFAULT_RECOMMENDATIONS.eraseEmailOnApproval),
});
export type RecommendationSettings = z.infer<typeof storedRecommendations>;

/** v1.12 : lecture tolérante, défauts champ par champ (CONTENT §16). */
const storedAvailability = z
  .object({
    enabled: stored(z.boolean(), DEFAULT_STATUS_BAR.availability.enabled),
    status: stored(availabilityFields.status, DEFAULT_STATUS_BAR.availability.status),
    label: stored(availabilityFields.label, DEFAULT_STATUS_BAR.availability.label),
    details: stored(availabilityFields.details, DEFAULT_STATUS_BAR.availability.details),
    nextSlots: stored(availabilityFields.nextSlots, []),
    returnDate: stored(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), null),
  })
  .catch(() => cloneStatusBar().availability);
export const storedStatusBar = z
  .object({
    availability: z.unknown().optional().transform((v) => storedAvailability.parse(v ?? {})),
    battery: z
      .object({
        enabled: stored(z.boolean(), DEFAULT_STATUS_BAR.battery.enabled),
        level: stored(batteryFields.level, DEFAULT_STATUS_BAR.battery.level),
        charging: stored(z.boolean(), DEFAULT_STATUS_BAR.battery.charging),
        text: stored(batteryFields.text, DEFAULT_STATUS_BAR.battery.text),
      })
      .catch(() => cloneStatusBar().battery)
      .optional()
      .transform((v) => v ?? cloneStatusBar().battery),
    wifi: z
      .object({
        enabled: stored(z.boolean(), DEFAULT_STATUS_BAR.wifi.enabled),
        title: stored(wifiFields.title, DEFAULT_STATUS_BAR.wifi.title),
      })
      .catch(() => cloneStatusBar().wifi)
      .optional()
      .transform((v) => v ?? cloneStatusBar().wifi),
  })
  .catch(() => cloneStatusBar());
export type StatusBar = z.infer<typeof storedStatusBar>;

export const storedVoice = z.object({
  enabled: stored(z.boolean(), DEFAULT_VOICE.enabled),
  maxDurationSec: stored(voiceFields.maxDurationSec, DEFAULT_VOICE.maxDurationSec),
  notifyEmail: stored(z.boolean(), DEFAULT_VOICE.notifyEmail),
  retentionDays: stored(voiceFields.retentionDays, DEFAULT_VOICE.retentionDays),
});
export type VoiceSettings = z.infer<typeof storedVoice>;
