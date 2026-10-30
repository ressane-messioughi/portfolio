import {
  startTransition,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type UIEvent,
} from "react";
import { animate, m, useMotionValue, useTransform } from "framer-motion";
import { ChevronLeft, Ellipsis, Link2, Share, X } from "lucide-react";
import { transitions, useMotionPreset } from "@/animations";
import { getApp } from "@/apps/registry";
import { cn, ErrorBoundary } from "@/components/ui";
import { AppSkeleton } from "./AppSkeleton";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useColorScheme } from "@/store/theme";
import { useWindowsStore, type WindowState } from "@/store/windows";
import type { HomeLayout } from "./layout";
import { useLaunchStore } from "./launch";
import { StatusBar } from "./StatusBar";
import { ListGroup, ListRow, RowIcon } from "./ios/GroupedList";
import { Sheet } from "./ios/Sheet";
import type { AppDefinition } from "@/apps/registry";
import { toast } from "@/store/toasts";

/** Feuille « Plus » d'une app (v1.12) : partage du lien, copie, fermeture — listes groupées iOS. */
function AppSheet({
  app,
  open,
  onClose,
  onQuit,
}: {
  app: AppDefinition;
  open: boolean;
  onClose: () => void;
  onQuit: () => void;
}) {
  const url = `${window.location.origin}/#/${app.hashSlug}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Lien copié");
    } catch {
      toast.error("Copie impossible");
    }
    onClose();
  };
  const share = async () => {
    try {
      await navigator.share({ title: app.title, url });
    } catch {
      // Partage annulé ou indisponible : rien à faire.
    }
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={app.title} testId="mobile-app-sheet">
      <ListGroup header="Partager" testId="mobile-app-sheet-share">
        {"share" in navigator && (
          <ListRow
            icon={
              <RowIcon color="var(--accent-fill)">
                <Share size={16} />
              </RowIcon>
            }
            title="Partager…"
            onClick={() => void share()}
            testId="mobile-app-sheet-share-native"
          />
        )}
        <ListRow
          icon={
            <RowIcon color="#8e8e93">
              <Link2 size={16} />
            </RowIcon>
          }
          title="Copier le lien"
          subtitle={url.replace(/^https?:\/\//, "")}
          onClick={() => void copy()}
          chevron={false}
          testId="mobile-app-sheet-copy"
        />
      </ListGroup>
      <ListGroup>
        <ListRow
          icon={
            <RowIcon color="#ff453a">
              <X size={16} strokeWidth={3} />
            </RowIcon>
          }
          title={`Fermer ${app.title}`}
          destructive
          chevron={false}
          onClick={() => {
            onClose();
            onQuit();
          }}
          testId="mobile-app-sheet-quit"
        />
      </ListGroup>
    </Sheet>
  );
}

/** Distance (px) ou vitesse (px/ms) au-delà desquelles un geste ferme l'app. */
const BACK_RATIO = 0.33;
const HOME_DISTANCE = 90;
const FLING_SPEED = 0.6;

type Drag = { axis: "x" | "y"; start: number; time: number; id: number } | null;

/** Une app en plein écran : barre d'état, barre de navigation iOS (retour + grand titre), gestes de fermeture. */
export function AppScreen({ win, layout }: { win: WindowState; layout: HomeLayout }) {
  const scheme = useColorScheme();
  const app = getApp(win.appId);
  const AppComponent = app.component;
  const close = useWindowsStore((s) => s.close);
  // Origine lue une seule fois : ouverte depuis une icône → zoom ; depuis un lien (#/…) → affichage immédiat (LCP).
  const [origin] = useState(() => useLaunchStore.getState().origin);
  const preset = useMotionPreset("appLaunchMobile");
  const reduced = usePrefersReducedMotion();
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [sheet, setSheet] = useState(false);
  // Ouverture depuis une icône : le zoom démarre sur le squelette, l'app est montée juste après en transition
  // (rendu fractionné par React, qui laisse passer les images de l'animation).
  const [mounted, setMounted] = useState(origin === null);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useTransform(y, [-300, 0], [0.8, 1]);
  const drag = useRef<Drag>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    useLaunchStore.getState().clearOrigin();
    if (mounted) return;
    const frame = requestAnimationFrame(() => startTransition(() => setMounted(true)));
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismiss = () => close(win.id);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) return;
    const isClose = event.key === "Escape" || ((event.metaKey || event.ctrlKey) && /^[wh]$/i.test(event.key));
    if (!isClose) return;
    event.preventDefault();
    dismiss();
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const axis = event.currentTarget.dataset.axis === "x" ? "x" : "y";
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      axis,
      start: axis === "x" ? event.clientX : event.clientY,
      time: event.timeStamp,
      id: event.pointerId,
    };
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    if (d.axis === "x") x.set(Math.max(0, event.clientX - d.start));
    else y.set(Math.min(0, event.clientY - d.start));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    const delta = d.axis === "x" ? x.get() : -y.get();
    const speed = delta / Math.max(1, event.timeStamp - d.time);
    const threshold = d.axis === "x" ? window.innerWidth * BACK_RATIO : HOME_DISTANCE;
    const value = d.axis === "x" ? x : y;
    if (delta > threshold || speed > FLING_SPEED) {
      if (d.axis === "x" && !reduced) void animate(x, window.innerWidth, transitions.fadeFast);
      dismiss();
      return;
    }
    void animate(value, 0, reduced ? transitions.instant : transitions.springSoft);
  };
  const gestureProps = {
    onPointerDown: startDrag,
    onPointerMove: moveDrag,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    "aria-hidden": true as const,
  };

  // Grand titre : se replie dès que le contenu de l'app défile (hystérésis pour éviter les sauts).
  const onScrollCapture = (event: UIEvent<HTMLDivElement>) => {
    const top = (event.target as HTMLElement).scrollTop;
    if (top > 24) setCollapsed(true);
    else if (top <= 0) setCollapsed(false);
  };
  const large = layout.largeTitle && !collapsed;

  return (
    <m.section
      {...preset}
      initial={origin ? preset.initial : false}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      data-testid={`mobile-screen-${app.id}`}
      data-mobile-screen=""
      data-theme={scheme}
      className="absolute inset-0 z-30"
      style={{ transformOrigin: origin ? `${origin.x}px ${origin.y}px` : "50% 50%" }}
    >
      <m.div
        className="relative flex h-full flex-col overflow-hidden bg-mac-window text-white shadow-[-8px_0_24px_rgb(0_0_0/0.35)]"
        style={{ x, y, scale }}
      >
        <StatusBar layout={layout} tone="auto" />
        <header className="shrink-0 px-[max(8px,env(safe-area-inset-left))] pr-[max(8px,env(safe-area-inset-right))]">
          <div className="relative flex h-11 items-center">
            <button
              type="button"
              onClick={dismiss}
              aria-label={`Accueil, fermer ${app.title}`}
              data-testid="mobile-back"
              className="flex h-11 min-w-11 items-center gap-0.5 rounded-[10px] pr-2 text-[17px] text-accent-soft outline-none focus-visible:outline-[3px] focus-visible:outline-current active:opacity-50"
            >
              <ChevronLeft size={28} strokeWidth={2.4} aria-hidden="true" className="-ml-1" />
              Accueil
            </button>
            <button
              type="button"
              onClick={() => setSheet(true)}
              aria-label={`Plus d'options pour ${app.title}`}
              aria-haspopup="dialog"
              data-testid="mobile-more"
              className="ml-auto grid h-11 w-11 place-items-center rounded-full text-accent-soft outline-none focus-visible:outline-[3px] focus-visible:outline-current active:opacity-50"
            >
              <Ellipsis
                size={22}
                strokeWidth={2.4}
                aria-hidden="true"
                className="rounded-full ring-[1.8px] ring-current"
              />
            </button>
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-x-28 truncate text-center text-[17px] font-semibold transition-opacity duration-150 motion-reduce:transition-none",
                large ? "opacity-0" : "opacity-100",
              )}
            >
              {app.title}
            </span>
          </div>
          <h1
            ref={heading}
            id={titleId}
            tabIndex={-1}
            className={cn(
              "truncate px-2 font-bold tracking-[-0.02em] outline-none",
              large ? "pb-2 text-[34px] leading-[41px]" : "sr-only",
            )}
          >
            {app.title}
          </h1>
        </header>
        <div
          className="relative min-h-0 flex-1 border-t border-white/[0.08]"
          onScrollCapture={onScrollCapture}
          data-rr-block={app.replayBlocked || undefined}
        >
          <ErrorBoundary>
            <Suspense fallback={<AppSkeleton />}>
              {mounted ? <AppComponent windowId={win.id} route={win.route} /> : <AppSkeleton />}
            </Suspense>
          </ErrorBoundary>
        </div>
        {/* Barre d'accueil : glisser vers le haut pour revenir à l'écran d'accueil. */}
        <div
          {...gestureProps}
          data-axis="y"
          data-testid="mobile-home-indicator"
          className="flex h-[max(22px,env(safe-area-inset-bottom))] shrink-0 touch-none items-center justify-center"
        >
          <span className="h-[5px] w-[134px] max-w-[40%] rounded-full bg-white/70" />
        </div>
        <AppSheet app={app} open={sheet} onClose={() => setSheet(false)} onQuit={dismiss} />
        {/* Bord gauche : geste de retour. */}
        <div
          {...gestureProps}
          data-axis="x"
          data-testid="mobile-edge-back"
          className="absolute top-24 bottom-0 left-0 z-10 w-4 touch-none"
        />
      </m.div>
    </m.section>
  );
}
