import { z } from "zod";
import { AT_LEAST_ONE_FIELD, atLeastOneField } from "./common.js";
import { mediaUrl } from "./blocks.js";

// API v1.12 §6 quindecies — Corbeille = Finder.

export const MAX_TRASH_NODES = 500;
export const MAX_TRASH_DEPTH = 8;
export const TRASH_KINDS = ["folder", "text", "file"] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];

const name = z
  .string({ error: "Nom attendu." })
  .trim()
  .min(1, { error: "Ce champ est obligatoire." })
  .max(120, { error: "Au plus 120 caractères." })
  .refine((v) => !v.includes("/") && !/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(v), {
    error: "Le nom ne peut contenir ni « / » ni caractère de contrôle ou de direction (bidi).",
  })
  .refine((v) => v !== "." && v !== "..", { error: "Les noms « . » et « .. » sont réservés." });
const parentId = z
  .number({ error: "Identifiant de dossier ou null attendu." })
  .int({ error: "Identifiant invalide." })
  .positive({ error: "Identifiant invalide." })
  .nullable();
const content = z.string({ error: "Texte attendu." }).max(20000, { error: "Au plus 20000 caractères." });
/** Fichier déjà uploadé : "/uploads/…" uniquement. */
const fileUrl = mediaUrl.refine((v) => v.startsWith("/uploads/"), { error: "Chemin /uploads/… attendu." });
const hidden = z.boolean({ error: "Booléen attendu (true ou false)." });

export const createTrashNodeBody = z
  .object({
    parentId: parentId.default(null),
    kind: z.enum(TRASH_KINDS, { error: "Type attendu : folder, text ou file." }),
    name,
    content: content.nullable().optional(),
    fileUrl: fileUrl.nullable().optional(),
    hidden: hidden.default(false),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "file" && !v.fileUrl) ctx.addIssue({ code: "custom", path: ["fileUrl"], message: "Ce champ est obligatoire." });
    if (v.kind !== "file" && v.fileUrl) ctx.addIssue({ code: "custom", path: ["fileUrl"], message: "Réservé aux nœuds de type file." });
    if (v.kind !== "text" && v.content !== undefined && v.content !== null) {
      ctx.addIssue({ code: "custom", path: ["content"], message: "Réservé aux nœuds de type text." });
    }
  });
export type CreateTrashNodeInput = z.infer<typeof createTrashNodeBody>;

export const updateTrashNodeBody = z
  .object({
    parentId,
    name,
    content,
    fileUrl,
    hidden,
    order: z.number({ error: "Entier ≥ 0 attendu." }).int({ error: "Entier ≥ 0 attendu." }).min(0, { error: "Entier ≥ 0 attendu." }),
  })
  .partial()
  .refine(atLeastOneField, AT_LEAST_ONE_FIELD);
export type UpdateTrashNodeInput = z.infer<typeof updateTrashNodeBody>;
