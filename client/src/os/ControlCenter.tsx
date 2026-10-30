import { Suspense } from "react";
import { AnimatePresence } from "framer-motion";
import { useUiStore } from "@/store/ui";

// Panneau chargé à la première ouverture.
import { ControlCenterPanel } from "./panels";

/** Centre de contrôle (icône à droite de la barre de menus). */
export function ControlCenter() {
  const panel = useUiStore((s) => s.panel);
  const close = useUiStore((s) => s.closePanel);
  return (
    <AnimatePresence>
      {panel === "control-center" && (
        <>
          <div key="cc-backdrop" className="fixed inset-0 z-[8900]" onPointerDown={close} aria-hidden="true" />
          <Suspense key="cc" fallback={null}>
            <ControlCenterPanel />
          </Suspense>
        </>
      )}
    </AnimatePresence>
  );
}
