import { validationError } from "../utils/HttpError.js";

/** `PUT …/order` : la liste doit contenir exactement tous les identifiants existants (modèle des projets/vidéos). */
export function assertExactIds(existing: number[], ids: number[], what: string): void {
  const wanted = new Set(ids);
  const existingSet = new Set(existing);
  const missing = existing.filter((id) => !wanted.has(id));
  const unknown = ids.filter((id) => !existingSet.has(id));
  if (!missing.length && !unknown.length) return;
  const parts = [
    missing.length ? `identifiants manquants : ${missing.join(", ")}` : "",
    unknown.length ? `identifiants inconnus : ${unknown.join(", ")}` : "",
  ].filter(Boolean);
  throw validationError([{ path: "ids", message: `La liste doit contenir exactement ${what} (${parts.join(" ; ")}).` }]);
}
