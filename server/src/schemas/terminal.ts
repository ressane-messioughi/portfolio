import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";
import { terminalAction } from "./actions.js";

// v1.10 : les actions (Terminal + easter eggs) vivent dans `schemas/actions.ts` (schéma unique) ; ré-exportées ici.
export {
  APP_ID_PATTERN,
  EFFECTS,
  EFFECT_MAX_MS,
  EFFECT_MIN_MS,
  MUSIC_OPS,
  MAX_PRINT_LINES,
  MAX_PRINT_LINE_LENGTH,
  MAX_PRINT_TOTAL,
  MAX_SEQUENCE_STEPS,
  MUSIC_TRACK_MAX,
  SYSTEM_OPS,
  leafAction,
  terminalAction,
  type TerminalAction,
  type TerminalLeafAction,
} from "./actions.js";

// API v1.6 §6 quater — commandes Terminal déclaratives. Une commande est une DONNÉE : aucune exécution serveur.

/** Commandes intégrées du client : noms réservés (étendre la liste = version mineure du contrat). */
/** v1.10 : + `cv download` (nom complet ; `cv` seul reste libre). */
export const RESERVED_COMMAND_NAMES = ["help", "clear", "whoami", "ls", "history", "man", "cv download", "geo"] as const;
const RESERVED = new Set<string>(RESERVED_COMMAND_NAMES);

/** v1.7 : 1 ou 2 mots séparés par un seul espace. */
export const COMMAND_NAME_PATTERN = /^[a-z][a-z0-9-]{0,30}( [a-z0-9][a-z0-9-]{0,30})?$/;
/** v1.7.2 : touches d'un déclencheur secret. */
export const TRIGGER_KEY = /^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|[a-z0-9])$/;
export const TRIGGER_MIN = 2;
export const TRIGGER_MAX = 16;
export const MAX_TERMINAL_COMMANDS = 100;
export const MAX_ALIASES = 5;
export const DESCRIPTION_MAX = 200;

export const RESERVED_NAME_MESSAGE = "Nom réservé à une commande intégrée.";
export const MAX_COMMANDS_MESSAGE = "Nombre maximal de commandes atteint.";

const NAME_FORMAT_ERROR =
  "1 ou 2 mots : minuscule en premier, puis minuscules, chiffres ou tirets (31 caractères au plus par mot).";

/** Espaces multiples normalisés en un seul, avant validation. */
const normalizeSpaces = (v: string): string => v.trim().replace(/\s+/g, " ");

export const commandName = z
  .string({ error: "Le nom est obligatoire." })
  .transform(normalizeSpaces)
  .pipe(z.string().min(1, { error: "Le nom est obligatoire." })
  .regex(COMMAND_NAME_PATTERN, { error: NAME_FORMAT_ERROR })
  .refine((v) => !RESERVED.has(v), { error: RESERVED_NAME_MESSAGE }));

const alias = z
  .string({ error: "Alias attendu." })
  .transform(normalizeSpaces)
  .pipe(
    z
      .string()
      .regex(COMMAND_NAME_PATTERN, { error: NAME_FORMAT_ERROR })
      .refine((v) => !RESERVED.has(v), { error: RESERVED_NAME_MESSAGE }),
  );

/** 0..5 alias, doublons retirés (l'alias égal au nom est retiré ensuite, quand le nom est connu). */
const aliases = z
  .array(alias, { error: "Liste d'alias attendue." })
  .max(MAX_ALIASES, { error: `Au plus ${MAX_ALIASES} alias.` })
  .transform((list) => [...new Set(list)]);

const description = z
  .string({ error: "Texte attendu." })
  .trim()
  .max(DESCRIPTION_MAX, { error: `Au plus ${DESCRIPTION_MAX} caractères.` });

const enabled = z.boolean({ error: "Booléen attendu (true ou false)." });

/** Retire l'alias égal au nom (si le nom est fourni dans le même corps). */
function dropNameFromAliases<T extends { name?: string; aliases?: string[] }>(value: T): T {
  if (value.name === undefined || value.aliases === undefined) return value;
  return { ...value, aliases: value.aliases.filter((a) => a !== value.name) };
}

const hidden = z.boolean({ error: "Booléen attendu (true ou false)." });

/** v1.7.2 : null ou 2..16 touches. */
export const trigger = z
  .array(
    z.string({ error: "Touche attendue." }).regex(TRIGGER_KEY, {
      error: "Touche attendue : ArrowUp, ArrowDown, ArrowLeft, ArrowRight, a–z ou 0–9.",
    }),
    { error: "Liste de touches ou null attendue." },
  )
  .min(TRIGGER_MIN, { error: `Entre ${TRIGGER_MIN} et ${TRIGGER_MAX} touches.` })
  .max(TRIGGER_MAX, { error: `Entre ${TRIGGER_MIN} et ${TRIGGER_MAX} touches.` })
  .nullable();

export const createTerminalCommandBody = z
  .object({
    name: commandName,
    aliases: aliases.default([]),
    description: description.default(""),
    action: terminalAction,
    enabled: enabled.default(true),
    hidden: hidden.default(false),
    trigger: trigger.default(null),
  })
  .transform(dropNameFromAliases);
export type CreateTerminalCommandInput = z.infer<typeof createTerminalCommandBody>;

/** PATCH : partiel, au moins un champ ; `action` remplacée entièrement (jamais fusionnée). */
export const updateTerminalCommandBody = z
  .object({ name: commandName, aliases, description, action: terminalAction, enabled, hidden, trigger })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD)
  .transform(dropNameFromAliases);
export type UpdateTerminalCommandInput = z.infer<typeof updateTerminalCommandBody>;

export const terminalListQuery = z.object({
  status: z.enum(["enabled", "all"], { error: "Valeur attendue : enabled ou all." }).default("enabled"),
});
export type TerminalListQuery = z.infer<typeof terminalListQuery>;

export const terminalOrderBody = z.object({
  ids: z
    .array(z.number({ error: "Identifiant invalide." }).int({ error: "Identifiant invalide." }).positive({ error: "Identifiant invalide." }), {
      error: "Liste d'identifiants attendue.",
    })
    .refine((ids) => new Set(ids).size === ids.length, { error: "La liste contient des doublons." }),
});
export type TerminalOrderBody = z.infer<typeof terminalOrderBody>;
