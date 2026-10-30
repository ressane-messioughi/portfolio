import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useSettingsStore } from "@/store/settings";
import { bootSeen, useBootStore } from "./store";

// Écran de démarrage (et son animation d'ouverture) chargé seulement quand il doit s'afficher.
const BootLayer = lazy(() => import("./BootScreen"));

/** Décide une seule fois, réglages chargés, s'il faut jouer le démarrage (1re visite, `boot.enabled`). */
export function BootGate() {
  const status = useSettingsStore((s) => s.status);
  const active = useBootStore((s) => s.run !== null);
  const [mounted, setMounted] = useState(false);
  if (active && !mounted) setMounted(true);
  const decided = useRef(false);
  useEffect(() => {
    if (status !== "ready" || decided.current) return;
    decided.current = true;
    const { boot } = useSettingsStore.getState().settings;
    if (boot.enabled && !bootSeen()) useBootStore.getState().start(boot);
  }, [status]);
  // 1re visite, réglages pas encore chargés : noir, comme la coquille de démarrage d'index.html (pas de flash
  // du bureau entre la coquille et l'écran de démarrage). Si `boot.enabled` est faux, il disparaît aussitôt.
  const [firstVisit] = useState(() => !bootSeen());
  if (!mounted) {
    return status !== "ready" && firstVisit ? (
      <div className="fixed inset-0 z-[10000] bg-black" aria-hidden="true" data-testid="boot-pending" />
    ) : null;
  }
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[10000] bg-black" aria-hidden="true" />}>
      <BootLayer />
    </Suspense>
  );
}
