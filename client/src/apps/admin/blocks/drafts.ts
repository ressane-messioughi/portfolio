import type { Block } from "@/api/blocks";

/** Sauvegarde locale automatique de l'éditeur de blocs (par document). */
export const DRAFT_PREFIX = "rr-blocks-draft:";
export type LocalDraft = { blocks: Block[]; at: number };

export function readDraft(key: string): LocalDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_PREFIX + key);
    const parsed = raw ? (JSON.parse(raw) as LocalDraft) : null;
    return parsed && Array.isArray(parsed.blocks) ? parsed : null;
  } catch {
    return null;
  }
}

/** Efface la sauvegarde locale après un enregistrement réussi. */
export function clearBlocksDraft(key: string): void {
  try {
    window.localStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    // Stockage indisponible.
  }
}
