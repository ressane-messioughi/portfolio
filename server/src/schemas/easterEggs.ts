import { z } from "zod";
import { leafAction } from "./actions.js";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";
import { TRIGGER_KEY, TRIGGER_MAX, TRIGGER_MIN, commandName } from "./terminal.js";

// API v1.10 §6 decies — easter eggs : déclencheur + étapes (actions Terminal partagées). Aucune exécution serveur.

export const MAX_EASTER_EGGS = 100;
export const MAX_EGG_STEPS = 10;
export const MAX_EGGS_MESSAGE = "Nombre maximal d'easter eggs atteint.";
export const EGG_FREQUENCIES = ["once", "always"] as const;
export const EGG_WORD = /^[a-z0-9]{3,32}$/;
export const CLICK_TARGET = /^(app|widget|shortcut|menubar|dock):[a-z0-9-]{1,40}$/;
export const EGG_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

const intBetween = (min: number, max: number) =>
  z
    .number({ error: `Entier attendu (${min} à ${max}).` })
    .int({ error: `Entier attendu (${min} à ${max}).` })
    .min(min, { error: `Valeur entre ${min} et ${max}.` })
    .max(max, { error: `Valeur entre ${min} et ${max}.` });

const bool = z.boolean({ error: "Booléen attendu (true ou false)." });

const terminalTrigger = z.object({
  type: z.literal("terminal"),
  command: commandName,
  hidden: bool.default(true),
});

const keysTrigger = z.object({
  type: z.literal("keys"),
  keys: z
    .array(
      z.string({ error: "Touche attendue." }).regex(TRIGGER_KEY, {
        error: "Touche attendue : ArrowUp, ArrowDown, ArrowLeft, ArrowRight, a–z ou 0–9.",
      }),
      { error: "Liste de touches attendue." },
    )
    .min(TRIGGER_MIN, { error: `Entre ${TRIGGER_MIN} et ${TRIGGER_MAX} touches.` })
    .max(TRIGGER_MAX, { error: `Entre ${TRIGGER_MIN} et ${TRIGGER_MAX} touches.` }),
});

const wordTrigger = z.object({
  type: z.literal("word"),
  // Tapé n'importe où, insensible à la casse côté client ; stocké tel que validé (minuscules).
  word: z
    .string({ error: "Mot attendu." })
    .trim()
    .regex(EGG_WORD, { error: "3 à 32 lettres (a–z) ou chiffres." }),
});

const clicksTrigger = z.object({
  type: z.literal("clicks"),
  targetId: z
    .string({ error: "Identifiant d'élément attendu." })
    .trim()
    .regex(CLICK_TARGET, { error: "Identifiant attendu : app:, widget:, shortcut:, menubar: ou dock: suivi de 1 à 40 minuscules, chiffres ou tirets." }),
  count: intBetween(2, 50),
  windowMs: intBetween(500, 10_000).default(3000),
});

/** Jours max par mois (février : 29, l'année n'est pas connue). */
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const dateTrigger = z
  .object({
    type: z.literal("date"),
    month: intBetween(1, 12).nullable().default(null),
    day: intBetween(1, 31).nullable().default(null),
    time: z.string({ error: "Heure attendue (HH:MM)." }).regex(EGG_TIME, { error: "Heure attendue (HH:MM)." }).nullable().default(null),
    windowMin: intBetween(1, 1440).default(60),
  })
  .refine((t) => t.month !== null || t.day !== null || t.time !== null, {
    error: "Indiquez au moins un mois, un jour ou une heure.",
    path: ["month"],
  })
  .refine((t) => t.month === null || t.day === null || t.day <= DAYS_IN_MONTH[t.month - 1]!, {
    error: "Ce jour n'existe pas dans ce mois.",
    path: ["day"],
  });

const visitsTrigger = z.object({
  type: z.literal("visits"),
  count: intBetween(1, 10_000),
  mode: z.enum(["equals", "every"], { error: "Mode attendu : equals ou every." }),
});

const numberBetween = (min: number, max: number) =>
  z
    .number({ error: `Nombre attendu (${min} à ${max}).` })
    .min(min, { error: `Valeur entre ${min} et ${max}.` })
    .max(max, { error: `Valeur entre ${min} et ${max}.` });

/** v1.11 : centre de la vue Plans/Terre dans le cercle et zoom ≥ minZoom. */
export const EGG_GEO_APPS = ["maps", "earth", "any"] as const;
const geoTrigger = z.object({
  type: z.literal("geo"),
  lat: numberBetween(-90, 90),
  lng: numberBetween(-180, 180),
  radiusKm: numberBetween(0.1, 5000),
  minZoom: numberBetween(0, 22),
  app: z.enum(EGG_GEO_APPS, { error: "Application attendue : maps, earth ou any." }).default("any"),
});

/** v1.13 : calcul tapé dans la Calculatrice (forme canonique : sans espaces, × → *, ÷ → /, virgule → point). */
export const CALC_EXPRESSION = /^[0-9+\-*/().%]{1,60}$/;
export const normalizeCalc = (v: string): string =>
  v.replace(/\s+/g, "").replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/,/g, ".");
const calculatorTrigger = z.object({
  type: z.literal("calculator"),
  expression: z
    .string({ error: "Calcul attendu." })
    .transform(normalizeCalc)
    .pipe(z.string().regex(CALC_EXPRESSION, { error: "Calcul attendu : chiffres et + − × ÷ ( ) . % (60 caractères max)." })),
});

/** v1.11 : tous les indices publiés trouvés ; un seul egg de ce type (trigger_key "fibonacci"). */
const fibonacciTrigger = z.object({ type: z.literal("fibonacci") });

export const eggTrigger = z.discriminatedUnion(
  "type",
  [terminalTrigger, keysTrigger, wordTrigger, clicksTrigger, dateTrigger, visitsTrigger, geoTrigger, fibonacciTrigger, calculatorTrigger],
  { error: "Déclencheur attendu : terminal, keys, word, clicks, date, visits, geo, fibonacci ou calculator." },
);
export type EggTrigger = z.infer<typeof eggTrigger>;

const eggStep = z.object(
  {
    action: leafAction,
    delayMs: intBetween(0, 60_000).default(0),
  },
  { error: "Étape attendue (objet)." },
);
export type EggStep = z.infer<typeof eggStep>;

const steps = z
  .array(eggStep, { error: "Liste d'étapes attendue." })
  .min(1, { error: "Au moins une étape." })
  .max(MAX_EGG_STEPS, { error: `Au plus ${MAX_EGG_STEPS} étapes.` });

const name = z
  .string({ error: "Le nom est obligatoire." })
  .trim()
  .min(1, { error: "Le nom est obligatoire." })
  .max(60, { error: "Au plus 60 caractères." });

const description = z.string({ error: "Texte attendu." }).trim().max(200, { error: "Au plus 200 caractères." });
const frequency = z.enum(EGG_FREQUENCIES, { error: "Fréquence attendue : once ou always." });

/** R-05 : `open-url` interdit dans un egg déclenché sans geste du visiteur (`date`, `visits`). Chemins des étapes fautives. */
export function forbiddenOpenUrlSteps(trigger: EggTrigger, list: EggStep[]): string[] {
  if (trigger.type !== "date" && trigger.type !== "visits") return [];
  return list.flatMap((s, i) => (s.action.type === "open-url" ? [`steps.${i}.action`] : []));
}
export const OPEN_URL_FORBIDDEN = "Ouverture d'URL interdite pour un déclencheur date ou visites.";

export const createEggBody = z
  .object({
    name,
    description: description.default(""),
    enabled: bool.default(true),
    frequency: frequency.default("always"),
    trigger: eggTrigger,
    steps,
  })
  .superRefine((egg, ctx) => {
    for (const p of forbiddenOpenUrlSteps(egg.trigger, egg.steps)) {
      ctx.addIssue({ code: "custom", message: OPEN_URL_FORBIDDEN, path: p.split(".").map((k) => (/^\d+$/.test(k) ? Number(k) : k)) });
    }
  });
export type CreateEggInput = z.infer<typeof createEggBody>;

/** PATCH : partiel, au moins un champ ; `trigger` et `steps` remplacés entièrement. */
export const updateEggBody = z
  .object({ name, description, enabled: bool, frequency, trigger: eggTrigger, steps })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateEggInput = z.infer<typeof updateEggBody>;

export const eggListQuery = z.object({
  status: z.enum(["enabled", "all"], { error: "Valeur attendue : enabled ou all." }).default("all"),
});
export type EggListQuery = z.infer<typeof eggListQuery>;

/** Lecture tolérante d'une valeur stockée (null si abîmée). */
export const storedTrigger = eggTrigger;
export const storedSteps = steps;

/** Forme canonique d'une séquence tapée : `keys` tels quels, `word` lettre par lettre (tampon commun côté client). */
export const keySequence = (keys: string[]): string => keys.join(" ");
export const wordSequence = (word: string): string => keySequence([...word]);

/** Clé d'unicité entre eggs (colonne `trigger_key`) ; null pour clicks, date, visits, geo. */
export function triggerKey(trigger: EggTrigger): string | null {
  if (trigger.type === "terminal") return `cmd:${trigger.command}`;
  if (trigger.type === "keys") return `seq:${keySequence(trigger.keys)}`;
  if (trigger.type === "word") return `seq:${wordSequence(trigger.word)}`;
  if (trigger.type === "fibonacci") return "fibonacci";
  if (trigger.type === "calculator") return `calc:${trigger.expression}`;
  return null;
}
