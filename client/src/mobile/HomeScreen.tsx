import { useSettingsStore } from "@/store/settings";
import { lazy, memo, Suspense, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { getApp, visibleApps } from "@/apps/registry";
import { cn } from "@/components/ui";
import { useAdminChatStore } from "@/store/adminChat";
import { useIsAuthenticated } from "@/store/auth";
import { useChatStore } from "@/store/chat";
import { DesktopHeadline } from "@/os/DesktopWidgets";
import { HomeIcon } from "./HomeIcon";
import { buildPages, DOCK_APPS, type ExtraWidget, type HomeLayout } from "./layout";
import { RECENTS_MAX, useLaunchStore } from "./launch";
import { HomeWidget } from "./widgets";
import { WIDGET_CELLS } from "@/widgets/Widgets";

/** Points de pagination iOS : un seul contrôle « ajustable » (flèches ou toucher à gauche / à droite). */
// Spotlight et Bibliothèque d'apps (v1.12) : chunks séparés, montés seulement quand le visiteur fait défiler vers
// eux (aucune requête ni code en plus au chargement de l'accueil).
const SpotlightPage = lazy(async () => ({ default: (await import("./SpotlightPage")).SpotlightPage }));
const AppLibrary = lazy(async () => ({ default: (await import("./AppLibrary")).AppLibrary }));

/** Nom d'une position du défilement : 0 = Spotlight, dernière = Bibliothèque d'apps, sinon page d'accueil. */
function positionLabel(position: number, pages: number): string {
  if (position === 0) return "Spotlight";
  if (position === pages + 1) return "Bibliothèque d'apps";
  return `Page ${position} sur ${pages}`;
}

/**
 * Points de page iOS : un point par page d'accueil, masqués sur Spotlight et la Bibliothèque d'apps (comme iOS).
 * Le curseur (clavier, toucher à gauche / à droite) parcourt toutes les positions, Spotlight et Bibliothèque compris.
 */
function PageControl({
  pages,
  position,
  onChange,
}: {
  pages: number;
  position: number;
  onChange: (position: number) => void;
}) {
  const last = pages + 1;
  const onHome = position > 0 && position < last;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    onChange(Math.min(last, Math.max(0, position + delta)));
  };
  return (
    <div className="flex h-11 shrink-0 justify-center">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Page de l'écran d'accueil"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={position}
        aria-valuetext={positionLabel(position, pages)}
        onKeyDown={onKeyDown}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const delta = event.clientX < rect.left + rect.width / 2 ? -1 : 1;
          onChange(Math.min(last, Math.max(0, position + delta)));
        }}
        data-testid="mobile-page-control"
        className={cn(
          "flex h-11 min-w-11 items-center gap-[9px] rounded-full px-3 outline-none transition-opacity duration-200 focus-visible:outline-[3px] focus-visible:outline-white motion-reduce:transition-none",
          !onHome && "opacity-0 focus-visible:opacity-100",
        )}
      >
        {Array.from({ length: pages }, (_, index) => (
          <span
            key={index}
            className={cn(
              "h-[7px] w-[7px] rounded-full transition-opacity duration-200 motion-reduce:transition-none",
              index + 1 === position ? "bg-[#fff]" : "bg-[#fff]/40",
            )}
          />
        ))}
      </div>
    </div>
  );
}

function useBadges(): Partial<Record<string, number>> {
  const messages = useChatStore((s) => s.unread);
  const admin = useAdminChatStore((s) => s.unreadTotal);
  return { messages, admin };
}

/** Dock : 4 apps sur iPhone ; sur iPad, favoris + séparateur + apps récentes. */
function MobileDock({ layout }: { layout: HomeLayout }) {
  const badges = useBadges();
  const authenticated = useIsAuthenticated();
  const recents = useLaunchStore((s) => s.recents);
  const tablet = layout.form === "tablet";
  const favorites = DOCK_APPS.map(getApp);
  const recentApps = tablet
    ? recents
        .filter((id) => !DOCK_APPS.includes(id) && id !== "login" && (id !== "admin" || authenticated))
        .slice(0, RECENTS_MAX)
        .map(getApp)
    : [];
  const size = tablet ? Math.round(layout.icon * 0.85) : layout.icon;
  return (
    <nav
      aria-label="Dock"
      data-testid="mobile-dock"
      className={cn(
        "mx-auto mb-[max(8px,env(safe-area-inset-bottom))] flex shrink-0 items-center bg-[rgb(255_255_255/0.22)] ring-[0.5px] ring-[#fff]/25 backdrop-blur-2xl backdrop-saturate-150",
        tablet
          ? "gap-5 rounded-[30px] px-4 py-3.5"
          : "w-[calc(100%-16px)] max-w-[420px] justify-around rounded-[34px] px-3 py-3.5",
      )}
    >
      {favorites.map((app) => (
        <HomeIcon key={app.id} app={app} size={size} label={false} badge={badges[app.id] ?? 0} eager />
      ))}
      {recentApps.length > 0 && (
        <>
          <span aria-hidden="true" className="h-[70%] w-px self-center bg-[#fff]/35" />
          {recentApps.map((app) => (
            <HomeIcon
              key={app.id}
              app={app}
              size={size}
              label={false}
              badge={badges[app.id] ?? 0}
              testId={`mobile-recent-${app.id}`}
            />
          ))}
        </>
      )}
    </nav>
  );
}

/** Écran d'accueil : texte d'accueil, pages d'icônes balayables (scroll-snap natif), points, Dock. */
export const HomeScreen = memo(function HomeScreen({
  layout: baseLayout,
  onPageAnnounce,
}: {
  layout: HomeLayout;
  onPageAnnounce: (text: string) => void;
}) {
  const authenticated = useIsAuthenticated();
  const badges = useBadges();
  // Rangées réelles : la hauteur estimée de layout.ts ignore la carte d'accueil (titre + CV) et la barre de Safari ;
  // on mesure la zone des pages pour qu'aucune rangée d'icônes ne soit coupée.
  const scroller = useRef<HTMLDivElement>(null);
  const [gridHeight, setGridHeight] = useState(0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setGridHeight(el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const layout = useMemo(() => {
    if (!gridHeight) return baseLayout;
    const tabletForm = baseLayout.form === "tablet";
    const rowMin = baseLayout.icon + (tabletForm ? 40 : 30) + (tabletForm ? 8 : 4);
    const rows = Math.max(1, Math.min(6, Math.floor((gridHeight - (tabletForm ? 24 : 12)) / rowMin)));
    if (rows === baseLayout.rows) return baseLayout;
    return { ...baseLayout, rows, widgets: rows >= 3 };
  }, [baseLayout, gridHeight]);
  const visitors = useSettingsStore(
    (s) => s.settings.visitorWidget.enabled && s.settings.visitorWidget.ios && s.settings.analytics.enabled,
  );
  const skillsWidget = useSettingsStore((s) => s.settings.widgets.skills);
  const customWidgets = useSettingsStore((s) => s.settings.widgets.custom);
  const extra = useMemo<ExtraWidget[]>(
    () => [
      ...(skillsWidget.enabled && skillsWidget.ios
        ? [{ id: "skills" as const, ...WIDGET_CELLS[skillsWidget.size] }]
        : []),
      ...(Array.isArray(customWidgets) ? customWidgets : [])
        .filter((w) => w.enabled && w.ios)
        .map((w) => ({ id: `custom-${w.id}` as const, ...WIDGET_CELLS[w.size] })),
    ],
    [skillsWidget, customWidgets],
  );
  const pages = useMemo(
    () => buildPages(visibleApps(authenticated), layout, visitors, extra),
    [authenticated, layout, visitors, extra],
  );
  // Positions du défilement : 0 = Spotlight, 1…n = pages d'accueil, n + 1 = Bibliothèque d'apps. Départ : page 1.
  const last = pages.length + 1;
  const [current, setCurrent] = useState(1);
  const position = Math.min(current, last);
  const frame = useRef(0);
  const [visited, setVisited] = useState({ spotlight: false, library: false });

  // Montage, rotation, redimensionnement : rester sur la même position (avant la première image).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = position * el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = scroller.current;
      if (!el || el.clientWidth === 0) return;
      const exact = el.scrollLeft / el.clientWidth;
      // Dès que le défilement s'approche d'une page latérale, son contenu est chargé.
      if (exact < 0.98 && !visited.spotlight) setVisited((v) => ({ ...v, spotlight: true }));
      if (exact > last - 1.02 && !visited.library) setVisited((v) => ({ ...v, library: true }));
      const next = Math.round(exact);
      if (next !== position) {
        setCurrent(next);
        onPageAnnounce(positionLabel(next, pages.length));
      }
    });
  };

  const goTo = (index: number) => {
    const el = scroller.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: index * el.clientWidth, behavior: reduced ? "auto" : "smooth" });
  };

  const tablet = layout.form === "tablet";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!layout.landscape || tablet ? (
        // Texte d'accueil : seulement sur les pages d'accueil (masqué en fondu sur Spotlight et la Bibliothèque).
        <div
          className={cn(
            "transition-opacity duration-200 motion-reduce:transition-none",
            (position === 0 || position === last) && "pointer-events-none opacity-0",
          )}
          inert={position === 0 || position === last}
        >
          <DesktopHeadline compact />
        </div>
      ) : (
        <h1 className="sr-only">Écran d'accueil</h1>
      )}
      <div
        ref={scroller}
        onScroll={onScroll}
        data-testid="mobile-grid"
        className="mobile-pages flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain"
      >
        <section
          aria-label="Spotlight"
          data-testid="mobile-spotlight-page"
          className="h-full w-full shrink-0 snap-start snap-always"
          inert={position !== 0}
        >
          {(visited.spotlight || position === 0) && (
            <Suspense fallback={null}>
              <SpotlightPage layout={layout} />
            </Suspense>
          )}
        </section>
        {pages.map((items, index) => (
          <section
            key={index}
            aria-label={`Page ${index + 1} sur ${pages.length}`}
            data-testid={`mobile-page-${index + 1}`}
            inert={position !== index + 1}
            className={cn(
              "grid h-full w-full shrink-0 snap-start snap-always grid-flow-row-dense",
              tablet
                ? "gap-x-[3%] px-[max(7%,env(safe-area-inset-left))] pt-6"
                : "gap-x-2 px-[max(18px,env(safe-area-inset-left))] pt-3",
            )}
            style={{
              gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${layout.rows}, minmax(${layout.icon + (tablet ? 40 : 30)}px, 1fr))`,
              rowGap: tablet ? 8 : 4,
            }}
          >
            {items.map((item) =>
              item.kind === "widget" ? (
                <div
                  key={item.id}
                  className="min-h-0 p-1.5 pb-6"
                  style={{ gridColumn: `span ${item.cols ?? 2}`, gridRow: `span ${item.rows ?? 2}` }}
                >
                  <HomeWidget id={item.id} eager={index === 0} />
                </div>
              ) : (
                <div key={item.app.id} className="flex justify-center pt-1">
                  <HomeIcon app={item.app} size={layout.icon} badge={badges[item.app.id] ?? 0} eager={index === 0} />
                </div>
              ),
            )}
          </section>
        ))}
        <section
          aria-label="Bibliothèque d'apps"
          data-testid="mobile-app-library-page"
          className="h-full w-full shrink-0 snap-start snap-always"
          inert={position !== last}
        >
          {(visited.library || position === last) && (
            <Suspense fallback={null}>
              <AppLibrary layout={layout} />
            </Suspense>
          )}
        </section>
      </div>
      <PageControl pages={pages.length} position={position} onChange={goTo} />
      <MobileDock layout={layout} />
    </div>
  );
});
