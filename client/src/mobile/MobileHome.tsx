import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { AnimatePresence } from "framer-motion";
import { getApp } from "@/apps/registry";
import { markShellRendered } from "@/hooks/useShellRendered";
import { Wallpaper } from "@/three/Wallpaper";
import { useActiveWindow, useWindowsStore } from "@/store/windows";
import { ControlCenter } from "./ControlCenter";
import { useControlCenter } from "./controlCenterStore";
import { HomeScreen } from "./HomeScreen";
import { computeLayout, type FormFactor, type HomeLayout } from "./layout";
import { useLaunchStore } from "./launch";
import { StatusBar } from "./StatusBar";
import { useDeviceClass } from "./useDeviceClass";
import { useViewport } from "./useViewport";
import "./mobile.css";

// Écran d'app en chunk séparé : l'accueil (LCP) n'attend pas son code ; préchargé au montage de l'accueil (et par
// shell.ts sur lien profond). Pas de React.lazy : une suspension retarde d'environ 300 ms l'affichage (React 19).
type AppScreenComponent = (typeof import("./AppScreen"))["AppScreen"];
let loadedAppScreen: AppScreenComponent | null = null;
async function loadAppScreen(): Promise<AppScreenComponent> {
  loadedAppScreen ??= (await import("./AppScreen")).AppScreen;
  return loadedAppScreen;
}

/** Vrai dès que le chunk de l'écran d'app est chargé (lancé au premier rendu de l'accueil). */
function useAppScreenReady(): boolean {
  const [ready, setReady] = useState(() => loadedAppScreen !== null);
  useEffect(() => {
    if (ready) return;
    let alive = true;
    const load = async () => {
      try {
        await loadAppScreen();
        if (alive) setReady(true);
      } catch {
        // Chunk indisponible : l'accueil reste utilisable, nouvel essai au prochain montage.
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [ready]);
  return ready;
}

/** Écran d'app chargé (composant stable une fois le chunk arrivé). */
function LoadedAppScreen(props: Parameters<AppScreenComponent>[0]) {
  const Screen = loadedAppScreen;
  return Screen ? <Screen {...props} /> : null;
}

/**
 * Navigation accueil ↔ app : accueil inerte (et masqué aux lecteurs d'écran) tant qu'une app est ouverte, apps
 * fermées ajoutées aux récentes, annonce « … fermé » et focus rendu à l'icône qui avait ouvert l'app.
 */
function useNavigationEffects(home: RefObject<HTMLDivElement | null>, announce: (text: string) => void): void {
  useEffect(
    () =>
      useWindowsStore.subscribe((state, previous) => {
        const element = home.current;
        const appOpen = state.windows.length > 0;
        if (element && element.inert !== appOpen) {
          element.inert = appOpen;
          if (appOpen) element.setAttribute("aria-hidden", "true");
          else element.removeAttribute("aria-hidden");
        }
        const open = new Set(state.windows.map((w) => w.appId));
        const { pushRecent } = useLaunchStore.getState();
        for (const w of previous.windows) if (!open.has(w.appId)) pushRecent(w.appId);
        if (!appOpen && previous.windows.length > 0) {
          const last = previous.windows[previous.windows.length - 1];
          announce(`${getApp(last.appId).title} fermé. Écran d'accueil`);
          const { trigger } = useLaunchStore.getState();
          requestAnimationFrame(() => {
            const target = trigger?.isConnected
              ? trigger
              : document.querySelector<HTMLButtonElement>('[data-testid="mobile-grid"] button');
            target?.focus({ preventScroll: true });
          });
        }
      }),
    [home, announce],
  );
}

/** App au premier plan (plein écran), animée à l'ouverture et à la fermeture. */
function AppLayer({ layout }: { layout: HomeLayout }) {
  const active = useActiveWindow();
  const ready = useAppScreenReady();
  return (
    <AnimatePresence>
      {ready && active && <LoadedAppScreen key={active.id} win={active} layout={layout} />}
    </AnimatePresence>
  );
}

export function MobileHome({ device }: { device?: FormFactor }) {
  const detected = useDeviceClass();
  const form: FormFactor = device ?? (detected === "tablet" ? "tablet" : "phone");
  const viewport = useViewport();
  useEffect(markShellRendered, []);
  const brightness = useControlCenter((s) => s.brightness);
  const layout = useMemo(() => computeLayout(form, viewport), [form, viewport]);
  const home = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const timer = useRef(0);
  const announce = useCallback((text: string) => {
    window.clearTimeout(timer.current);
    setAnnouncement("");
    timer.current = window.setTimeout(() => setAnnouncement(text), 60);
  }, []);
  useNavigationEffects(home, announce);

  return (
    <div
      className="fixed inset-0 h-dvh w-full overflow-hidden bg-transparent text-[#fff]"
      data-testid="mobile-home"
      data-device={form}
      data-orientation={layout.landscape ? "landscape" : "portrait"}
      // Luminosité du Centre de contrôle : vrai filtre CSS sur tout l'écran.
      style={brightness < 1 ? { filter: `brightness(${brightness})` } : undefined}
    >
      <Wallpaper variant="mobile" />
      <div ref={home} className="relative z-10 flex h-full flex-col pr-[env(safe-area-inset-right)]">
        <StatusBar layout={layout} />
        <main className="flex min-h-0 flex-1 flex-col" aria-label="Écran d'accueil">
          <HomeScreen layout={layout} onPageAnnounce={announce} />
        </main>
      </div>
      <AppLayer layout={layout} />
      <ControlCenter />
      <p className="sr-only" aria-live="polite" data-testid="mobile-announcer">
        {announcement}
      </p>
    </div>
  );
}

export default MobileHome;
