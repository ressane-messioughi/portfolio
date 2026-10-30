import { lazy, Suspense } from "react";
import { Spinner } from "@/components/ui";
import type { MapPickerProps } from "./MapPickerImpl";

export type { MapPickerProps, MapPickerValue } from "./MapPickerImpl";

const Impl = lazy(() => import("./MapPickerImpl"));

/**
 * Sélecteur de point (+ rayon optionnel) sur une mini-carte, pour l'Admin (Plans) et l'éditeur d'eggs `geo`.
 * MapLibre n'est téléchargé qu'au premier affichage. Accessible au clavier : champs latitude/longitude/rayon,
 * recherche de lieu (validation seulement), et « Utiliser le centre » après déplacement de la carte aux flèches.
 */
export function MapPicker(props: MapPickerProps) {
  return (
    <Suspense
      fallback={
        <div className="grid place-items-center rounded-[8px] bg-white/[0.04]" style={{ height: props.height ?? 260 }}>
          <Spinner />
        </div>
      }
    >
      <Impl {...props} />
    </Suspense>
  );
}
