import { lazy, Suspense, type ComponentProps } from "react";
import { useAfterLoad } from "@/hooks/useAfterLoad";

// Indices v1.11 hors du chargement initial : le composant (et son store) n'est téléchargé qu'après le chargement.
const HintSpotImpl = lazy(async () => ({ default: (await import("./HintSpotImpl")).HintSpot }));

export function HintSpot(props: ComponentProps<typeof HintSpotImpl>) {
  const afterLoad = useAfterLoad();
  if (!afterLoad) return null;
  return (
    <Suspense fallback={null}>
      <HintSpotImpl {...props} />
    </Suspense>
  );
}
