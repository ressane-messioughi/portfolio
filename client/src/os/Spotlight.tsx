import { Suspense } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { useUiStore } from "@/store/ui";

import { SpotlightPanel } from "./panels";

/** Spotlight (⌘K ou loupe de la barre de menus) : apps, projets, articles et liens. */
export function Spotlight() {
  const fade = useMotionPreset("fade");
  const panel = useUiStore((s) => s.panel);
  const close = useUiStore((s) => s.closePanel);
  return (
    <AnimatePresence>
      {panel === "spotlight" && (
        <>
          <m.div
            key="spotlight-backdrop"
            className="fixed inset-0 z-[8900]"
            {...fade}
            onPointerDown={close}
            aria-hidden="true"
          />
          <Suspense key="spotlight" fallback={null}>
            <SpotlightPanel />
          </Suspense>
        </>
      )}
    </AnimatePresence>
  );
}
