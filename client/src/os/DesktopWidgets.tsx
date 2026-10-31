import { lazy, Suspense, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { m } from "framer-motion";
import { useDesktopLayoutStore } from "@/store/desktopLayout";
import { useDesktopDrag } from "./desktop/useDesktopDrag";
import { PLACED_LAYER, placedStyle, placement, useDesktopOverrides } from "./desktop/items";
import { useListItemMotion, useMotionPreset } from "@/animations";
import { useAfterLoad } from "@/hooks/useAfterLoad";
import { CvButton } from "./CvButton";
import { cn, PhotoSlides } from "@/components/ui";
import { profile } from "@/content/profile";
import { useClock } from "@/hooks/useClock";
import { usePhotoWidgetSlides, useSettingsReady, useSettingsStore } from "@/store/settings";
import { useWindowsStore } from "@/store/windows";
import { PHOTO_WIDGET_SIZES } from "./desktopLayout";
import { CustomWidgetView, SkillsWidget, WIDGET_PX } from "@/widgets/Widgets";
import { dockThickness } from "./dockGeometry";

/** v1.10 — widget Visiteurs chargé à la demande (jamais au premier rendu). */
const VisitorsWidget = lazy(async () => ({ default: (await import("./VisitorsWidget")).VisitorsWidget }));

const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const month = new Intl.DateTimeFormat("fr-FR", { month: "long" });

const widgetShell =
  "relative block shrink-0 overflow-hidden rounded-[22px] text-left text-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.35),inset_0_0_0_0.5px_rgb(255_255_255/0.16),0_12px_30px_-10px_rgb(0_0_0/0.55)] outline-none transition-transform duration-200 ease-out hover:scale-[1.02] focus-visible:ring-[3px] focus-visible:ring-mac-blue/70 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent motion-reduce:transition-none motion-reduce:hover:scale-100";

/** Enveloppe déplaçable (souris, toucher, clavier) d'un widget du bureau. */
function Draggable({
  id,
  label,
  placedAt,
  children,
}: {
  id: string;
  label: string;
  placedAt?: CSSProperties;
  children: ReactNode;
}) {
  const { itemProps, handleKey, moving } = useDesktopDrag(id, label, placedAt);
  return (
    <div
      {...itemProps}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => void handleKey(event)}
      className={cn("relative rounded-[22px]", moving && "outline-2 outline-offset-4 outline-white/80 outline-dashed")}
    >
      {children}
    </div>
  );
}

/** Widget Photos façon macOS : la photo remplit tout le widget, sans aucune légende. */
function PhotoWidget({ index }: { index: number }) {
  const open = useWindowsStore((s) => s.open);
  const size = useSettingsStore((s) => s.settings.photoWidget.size);
  const slides = usePhotoWidgetSlides();
  const autoplay = useSettingsStore((s) => s.settings.photoWidget.autoplay);
  const ready = useSettingsReady();
  const appear = useListItemMotion(index);
  const side = PHOTO_WIDGET_SIZES[size] ?? PHOTO_WIDGET_SIZES.medium;
  return (
    <m.button
      {...appear}
      type="button"
      onClick={() => open("about")}
      data-testid="desktop-photo-widget"
      data-size={size}
      aria-label={`Photo de ${profile.name} — ouvrir À propos`}
      className={`${widgetShell} bg-[radial-gradient(circle_at_50%_30%,#3b5378,#16213a_75%)]`}
      style={{ width: side, height: side }}
    >
      {ready && (
        <PhotoSlides
          slides={slides}
          sizes={`${side}px`}
          priority
          autoplay={autoplay}
          label={`Photos de ${profile.name}`}
          imageTestId="desktop-photo-widget-image"
          testId="desktop-photo-slides"
        />
      )}
    </m.button>
  );
}

/** Widget Calendrier (petit format) : jour, date, mention de disponibilité. */
function CalendarWidget({ index }: { index: number }) {
  const open = useWindowsStore((s) => s.open);
  const now = useClock();
  const appear = useListItemMotion(index);
  return (
    <m.button
      {...appear}
      type="button"
      onClick={() => open("contact")}
      data-testid="widget-calendar"
      className={`${widgetShell} glass flex h-[170px] w-[170px] flex-col p-4`}
    >
      <span className="text-[12px] font-semibold tracking-wide text-[#ff453a] uppercase">{weekday.format(now)}</span>
      <span className="text-[44px] leading-none font-light tabular-nums">{now.getDate()}</span>
      <span className="mt-auto text-[11.5px] leading-snug text-white/70">
        {month.format(now)} · Disponible pour un appel
      </span>
    </m.button>
  );
}

/**
 * Texte d'accueil : texte seul, centré sous la barre de menus, sans panneau ni carte.
 * Le contraste est assuré par un halo sombre flou (utilitaire `text-halo`), identique sur tout fond.
 */
export function DesktopHeadline({ compact = false }: { compact?: boolean }) {
  const { enabled, title, subtitle, backdrop } = useSettingsStore((s) => s.settings.headline);
  const cvButton = useSettingsStore((s) => s.settings.cvButton);
  // iOS (compact) : réglage `cvButton.ios` ; bureau : placement « headline ».
  const withCv = cvButton.enabled && (compact ? cvButton.ios : cvButton.desktopPlacement === "headline");
  const override = useDesktopOverrides().get("widget:headline");
  const appear = useMotionPreset("fade");
  if (!enabled || override?.hidden) return <h1 className="sr-only">{profile.name}</h1>;
  const glass = backdrop === "glass";
  // Position de l'admin (bureau uniquement ; ignorée sur mobile).
  const position = compact ? null : placement(override);
  const header = (
    <m.header
      {...appear}
      data-testid="desktop-headline"
      data-backdrop={glass ? "glass" : "none"}
      className={cn(
        "max-w-[640px] text-center text-white select-none",
        glass
          ? "headline-glass rounded-[14px] px-5 py-2.5 shadow-[0_0_0_0.5px_rgb(0_0_0/0.3),inset_0_0_0_0.5px_rgb(255_255_255/0.16),0_8px_24px_-10px_rgb(0_0_0/0.5)]"
          : "",
      )}
    >
      <HeadlineText title={title} subtitle={subtitle} glass={glass} compact={compact} />
      {withCv && (
        <CvButton
          className={compact ? "mt-2 h-11 px-4 text-[14px]" : "mt-2.5"}
          testId={compact ? "mobile-cv-button" : "desktop-cv-button"}
        />
      )}
    </m.header>
  );
  if (position) {
    return (
      <div className={cn(PLACED_LAYER, "z-[1] [&>*]:pointer-events-none")} data-testid="desktop-item-widget:headline">
        <div style={placedStyle(position, { w: 640, h: 80 })}>{header}</div>
      </div>
    );
  }
  return (
    <div
      className={
        compact
          ? "pointer-events-none flex justify-center px-4 pt-3 pb-1"
          : "pointer-events-none absolute inset-x-0 top-[40px] z-[1] flex justify-center px-6"
      }
      data-testid={compact ? undefined : "desktop-item-widget:headline"}
    >
      {header}
    </div>
  );
}

function HeadlineText({
  title,
  subtitle,
  glass,
  compact,
}: {
  title: string;
  subtitle: string | null;
  glass: boolean;
  compact: boolean;
}) {
  return (
    <>
      <h1
        className={cn(
          "font-semibold tracking-[-0.01em] leading-tight",
          glass ? "[text-shadow:0_1px_2px_rgb(0_0_0/0.35)]" : "text-halo",
          compact ? "text-[18px]" : glass ? "text-[20px]" : "text-[24px]",
        )}
      >
        {title}
      </h1>
      {subtitle && (
        <p
          className={cn(
            "mt-0.5 font-medium",
            glass ? "text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]" : "text-halo",
            compact ? "text-[12px]" : "text-[13px]",
          )}
        >
          {subtitle}
        </p>
      )}
    </>
  );
}

/** Aide clavier (référencée par aria-describedby) et annonces du mode déplacement. */
function MoveAnnouncer() {
  const announcement = useDesktopLayoutStore((s) => s.announcement);
  return (
    <>
      <p id="desktop-move-hint" className="sr-only">
        Touche M pour déplacer sur le bureau.
      </p>
      <p className="sr-only" aria-live="polite" data-testid="desktop-move-announcer">
        {announcement}
      </p>
    </>
  );
}

/** Widgets du bureau façon macOS Sonoma (colonne de gauche) + texte d'accueil centré en haut. */
export function DesktopWidgets() {
  const photo = useSettingsStore((s) => s.settings.photoWidget.enabled);
  const calendar = useSettingsStore((s) => s.settings.widgets.calendar);
  const skills = useSettingsStore((s) => s.settings.widgets.skills);
  const custom = useSettingsStore((s) => s.settings.widgets.custom);
  const openWindow = useWindowsStore((s) => s.open);
  const photoSize = useSettingsStore((s) => s.settings.photoWidget.size);
  const overrides = useDesktopOverrides();
  const photoSide = PHOTO_WIDGET_SIZES[photoSize] ?? PHOTO_WIDGET_SIZES.medium;
  const cvButton = useSettingsStore((s) => s.settings.cvButton);
  const visitors = useSettingsStore((s) => s.settings.visitorWidget.enabled && s.settings.analytics.enabled);
  // Dock à gauche : la colonne de widgets se décale pour ne pas passer dessous.
  const dockLeft = useSettingsStore((s) =>
    s.settings.theme.dock.position === "left" ? dockThickness(s.settings.theme.dock.size) + 6 : 0,
  );
  // Chargé en différé (après l'affichage) : aucune requête au premier rendu.
  const afterLoad = useAfterLoad();
  const headlineShown =
    useSettingsStore((s) => s.settings.headline.enabled) && !overrides.get("widget:headline")?.hidden;
  // « headline » sans texte d'accueil affiché → bouton autonome (API v1.10).
  const cvWidget = cvButton.enabled && (cvButton.desktopPlacement === "widget" || !headlineShown);
  const widgets = [
    {
      id: "widget:photo",
      label: "le widget photo",
      on: photo,
      size: { w: photoSide, h: photoSide },
      render: () => <PhotoWidget index={0} />,
    },
    // Grand widget juste sous la photo : la colonne suivante reste étroite et ne passe pas sous le titre centré.
    {
      id: "widget:skills",
      label: "le widget Compétences",
      on: skills.enabled,
      size: WIDGET_PX[skills.size],
      render: () => <SkillsWidget settings={skills} onOpen={() => openWindow("about")} />,
    },
    {
      id: "widget:calendar",
      label: "le widget calendrier",
      on: calendar,
      size: { w: 170, h: 170 },
      render: () => <CalendarWidget index={1} />,
    },
    {
      id: "widget:visitors",
      label: "le widget Visiteurs",
      on: visitors && afterLoad,
      size: { w: 170, h: 100 },
      render: () => (
        <Suspense fallback={null}>
          <VisitorsWidget />
        </Suspense>
      ),
    },
    ...(Array.isArray(custom) ? custom : []).map((w) => ({
      id: `widget:custom-${w.id}`,
      label: `le widget ${w.title || "personnalisé"}`,
      on: w.enabled,
      size: WIDGET_PX[w.size],
      render: () => <CustomWidgetView widget={w} />,
    })),
    {
      id: "widget:cv-download",
      label: "le bouton CV",
      on: cvWidget,
      size: { w: 260, h: 44 },
      render: () => <CvButton />,
    },
  ].filter((w) => w.on && !overrides.get(w.id)?.hidden);
  const flow = widgets.filter((w) => !placement(overrides.get(w.id)));
  const placed = widgets.filter((w) => placement(overrides.get(w.id)));
  return (
    <>
      <DesktopHeadline />
      <MoveAnnouncer />
      <section
        className="absolute top-[44px] left-5 z-[1] hidden h-[calc(100dvh-150px)] flex-col flex-wrap content-start items-start gap-4 md:flex"
        style={dockLeft ? { left: 20 + dockLeft } : undefined}
        data-testid="desktop-widgets"
        aria-label="Widgets"
      >
        {flow.map((w) => (
          <Draggable key={w.id} id={w.id} label={w.label}>
            {w.render()}
          </Draggable>
        ))}
      </section>
      {placed.length > 0 && (
        <div className={cn(PLACED_LAYER, "z-[1] hidden md:block")} aria-label="Widgets placés" role="group">
          {placed.map((w) => {
            const position = placement(overrides.get(w.id));
            return position ? (
              <Draggable key={w.id} id={w.id} label={w.label} placedAt={placedStyle(position, w.size)}>
                {w.render()}
              </Draggable>
            ) : null;
          })}
        </div>
      )}
    </>
  );
}
