import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import type { ApiError } from "@/lib/api";

/**
 * Reporte les erreurs VALIDATION_ERROR de l'API sur les champs du formulaire.
 * `fieldMap` traduit le premier segment du chemin API en nom de champ du formulaire.
 * Renvoie true si au moins une erreur a été placée.
 */
export function applyApiErrors<T extends FieldValues>(
  error: ApiError,
  setError: UseFormSetError<T>,
  fieldMap: Record<string, Path<T>>,
): boolean {
  if (error.code === "SLUG_TAKEN" && "slug" in fieldMap) {
    setError(fieldMap.slug, { message: error.message || "Ce slug est déjà utilisé." });
    return true;
  }
  if (error.code !== "VALIDATION_ERROR" || !error.details) return false;
  let placed = false;
  for (const detail of error.details) {
    const field = fieldMap[detail.path.split(".")[0]];
    if (field) {
      setError(field, { message: detail.message });
      placed = true;
    }
  }
  return placed;
}
