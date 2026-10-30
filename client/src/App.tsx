import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { useAfterLoad } from "@/hooks/useAfterLoad";
import { useShellRendered } from "@/hooks/useShellRendered";
import { LazyMotion, MotionConfig } from "framer-motion";
import { EffectOverlay, loadMotionFeatures } from "@/animations";
import { ConfirmDialog, Toaster } from "@/components/ui";
import { useLcpImagePreload } from "@/lib/lcpPreload";
import { useDeviceClass } from "@/mobile/useDeviceClass";
import { BootGate } from "@/os/boot/BootGate";
import { useHashSync } from "@/os/hashSync";
import { useSessionWatcher } from "@/os/useSessionWatcher";
import { useAdminChatBadge } from "@/store/adminChat";
import { useChatEngine } from "@/store/chat";
import { useSettingsLoader, useSettingsStore } from "@/store/settings";

import { Desktop, MobileHome, useShellReady } from "@/shell";

/** v1.10 — hors du chemin critique : chargés après l'affichage (notification d'information, effets des actions). */
const PrivacyNotice = lazy(async () => ({ default: (await import("@/os/privacy/PrivacyNotice")).PrivacyNotice }));
const ActionLayer = lazy(async () => ({ default: (await import("@/os/actions/ActionLayer")).ActionLayer }));

export function App() {
  // phone / tablet → interface iOS / iPadOS ; desktop → bureau macOS.
  const device = useDeviceClass();
  const shellReady = useShellReady();
  // L'habillage de la coquille d'index.html (barre de menus / d'état, démarrage) s'efface au montage ; son fond
  // reste dessous jusqu'à ce que le vrai fond soit peint (three/Wallpaper.tsx).
  useLayoutEffect(() => {
    if (shellReady) document.documentElement.setAttribute("data-app-mounted", "");
  }, [shellReady]);
  useHashSync();
  useSessionWatcher();
  useSettingsLoader();
  useLcpImagePreload(device);
  useChatEngine();
  useAdminChatBadge();
  // v1.10 — mesure d'audience : module chargé après l'affichage (aucun impact sur le premier rendu).
  // Q35 : jamais avant que le bureau / l'accueil iOS soit réellement affiché, puis au premier temps mort.
  const afterLoad = useAfterLoad();
  const rendered = useShellRendered();
  useEffect(() => {
    if (!afterLoad || !rendered) return;
    const layout = device === "desktop" ? "desktop" : device === "tablet" ? "ipad" : "iphone";
    const track = async () => {
      const { trackVisit, getVisitId } = await import("@/analytics/visit");
      await trackVisit(layout);
      const sessionId = getVisitId();
      if (!sessionId) return;
      // v1.10 §6 duodecies — parcours puis replay (rrweb chargé en différé, seulement si activé).
      const { startJourney } = await import("@/analytics/journey");
      startJourney(sessionId);
      if (!useSettingsStore.getState().settings.analytics.replayEnabled) return;
      const { startReplay } = await import("@/analytics/replay");
      await startReplay(sessionId);
    };
    const idle = () => void track();
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(idle, { timeout: 2000 });
    else window.setTimeout(idle, 200);
  }, [afterLoad, rendered, device]);
  const reduceMotion = useSettingsStore((st) => st.settings.theme.reduceMotion);
  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
      <LazyMotion features={loadMotionFeatures}>
        {shellReady && (
          <Suspense fallback={null}>{device === "desktop" ? <Desktop /> : <MobileHome device={device} />}</Suspense>
        )}
        <Toaster />
        <EffectOverlay />
        {afterLoad && (
          <Suspense fallback={null}>
            <ActionLayer />
          </Suspense>
        )}
        <ConfirmDialog />
        {afterLoad && rendered && (
          <Suspense fallback={null}>
            <PrivacyNotice />
          </Suspense>
        )}
        <BootGate />
      </LazyMotion>
    </MotionConfig>
  );
}
