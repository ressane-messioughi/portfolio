import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { m } from "framer-motion";
import { ArrowUpRight, Clock3, Hourglass, Quote, X } from "lucide-react";
import type { CustomWidget, SkillsWidgetSettings, WidgetBackground, WidgetSize } from "@/api/types";
import { cn } from "@/components/ui";
import { TechGlyph } from "@/components/ui/TechGlyph";
import { cvSkills } from "@/content/skills";
import { useClock } from "@/hooks/useClock";
import { assetUrl } from "@/lib/api";
import { openUrl } from "@/lib/openUrl";
import { techStyle } from "@/lib/techIcons";

/** v1.13 : tailles des widgets du bureau (px), comme macOS (petit, large, grand). */
export const WIDGET_PX: Record<WidgetSize, { w: number; h: number }> = {
  small: { w: 170, h: 170 },
  wide: { w: 356, h: 170 },
  large: { w: 356, h: 356 },
};
/** Cases occupées sur l'écran d'accueil iOS (colonnes × rangées). */
export const WIDGET_CELLS: Record<WidgetSize, { cols: number; rows: number }> = {
  small: { cols: 2, rows: 2 },
  wide: { cols: 4, rows: 2 },
  large: { cols: 4, rows: 4 },
};

function backgroundStyle(background: WidgetBackground, color: string | null, imageUrl: string | null): CSSProperties {
  if (background === "color" && color)
    return { background: `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 65%, #000))` };
  if (background === "image" && imageUrl)
    return { backgroundImage: `url("${assetUrl(imageUrl)}")`, backgroundSize: "cover", backgroundPosition: "center" };
  return {};
}

const BG_CLASS: Record<WidgetBackground, string> = {
  glass: "glass text-white",
  dark: "bg-[#1c1c1e] text-white",
  light: "bg-[#f5f5f7] text-[#1d1d1f]",
  accent: "bg-[linear-gradient(160deg,#ff9f0a,#ff6a00)] text-white",
  color: "text-white",
  image: "bg-[#1c1c1e] text-white",
};

/** Coque commune : coins 22 px, ombre macOS ; `fill` = remplit la case (iOS) au lieu d'une taille fixe (bureau). */
export function WidgetFrame({
  size,
  background,
  color = null,
  imageUrl = null,
  fill,
  onClick,
  label,
  testId,
  children,
  className,
}: {
  size: WidgetSize;
  background: WidgetBackground;
  color?: string | null;
  imageUrl?: string | null;
  fill?: boolean;
  onClick?: () => void;
  label: string;
  testId?: string;
  children: ReactNode;
  className?: string;
}) {
  const px = WIDGET_PX[size];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-label={label}
      data-testid={testId}
      className={cn(
        "relative block shrink-0 overflow-hidden rounded-[22px] p-3.5 text-left shadow-[0_0_0_0.5px_rgb(0_0_0/0.35),inset_0_0_0_0.5px_rgb(255_255_255/0.16),0_12px_30px_-10px_rgb(0_0_0/0.55)] outline-none focus-visible:ring-[3px] focus-visible:ring-white/70",
        onClick && "transition-transform duration-200 hover:scale-[1.02] motion-reduce:hover:scale-100",
        BG_CLASS[background],
        className,
      )}
      style={{
        ...(fill ? { width: "100%", height: "100%" } : { width: px.w, height: px.h }),
        ...backgroundStyle(background, color, imageUrl),
      }}
    >
      {background === "image" && imageUrl && <span className="absolute inset-0 bg-black/35" aria-hidden="true" />}
      <span className="relative flex h-full flex-col">{children}</span>
    </Tag>
  );
}

/** Icône de techno façon icône d'app : logo de marque (simple-icons) sur une tuile arrondie. */
function SkillIcon({
  name,
  size,
  showLabel,
  light,
}: {
  name: string;
  size: number;
  showLabel: boolean;
  light: boolean;
}) {
  const style = techStyle(name);
  return (
    <span className="flex min-w-0 flex-col items-center gap-1" title={name}>
      <span
        className="grid place-items-center rounded-[28%] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.18)]"
        style={{
          width: size,
          height: size,
          background: light ? "#fff" : `color-mix(in srgb, ${style.hex} 16%, #1c1c1e)`,
        }}
      >
        <TechGlyph
          glyph={style.glyph}
          size={Math.round(size * 0.56)}
          color={light ? style.light.icon : style.dark.icon}
        />
      </span>
      {showLabel && (
        <span className={cn("w-full truncate text-center leading-tight opacity-80", size > 44 ? "text-[11.5px]" : "text-[9.5px]")}>
          {name}
        </span>
      )}
    </span>
  );
}

/** Grille d'icônes adaptée à la taille : autant que possible, le reste en « +n ». */
function SkillsGrid({
  items,
  size,
  showLabels,
  light,
}: {
  items: string[];
  size: WidgetSize;
  showLabels: boolean;
  light: boolean;
}) {
  const cols = size === "small" ? 3 : 6;
  const rows = size === "large" ? (showLabels ? 5 : 6) : 2;
  const max = cols * rows;
  const shown = items.length > max ? items.slice(0, max - 1) : items;
  const rest = items.length - shown.length;
  const icon = size === "small" ? 42 : 38;
  return (
    <span
      className={cn("grid flex-1 gap-x-1.5 gap-y-2", size === "small" ? "content-center justify-items-center pb-1" : "content-start")}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {shown.map((name) => (
        <SkillIcon key={name} name={name} size={icon} showLabel={showLabels} light={light} />
      ))}
      {rest > 0 && (
        <span
          title={`+${rest}`}
          className="grid place-items-center rounded-[28%] bg-white/10 text-[12px] font-semibold tracking-[0.15em]"
          style={{ width: icon, height: icon }}
        >
          •••
        </span>
      )}
    </span>
  );
}

/** Widget Compétences : aperçu compact (5 technos + « ••• »), un clic ouvre la liste complète en grand. */
export function SkillsWidget({ settings, fill }: { settings: SkillsWidgetSettings; fill?: boolean }) {
  const items = settings.items.length > 0 ? settings.items : cvSkills;
  const [open, setOpen] = useState(false);
  return (
    <>
      <WidgetFrame
        size={settings.size}
        background={settings.background}
        fill={fill}
        onClick={() => setOpen(true)}
        label={`${settings.title} : ${items.join(", ")}`}
        testId="widget-skills"
      >
        <span className="mb-2 flex items-baseline justify-between text-[13px] font-semibold">
          {settings.title}
          <span className="text-[11px] font-normal opacity-60">{items.length}</span>
        </span>
        <SkillsGrid
          items={items}
          size={settings.size}
          showLabels={settings.showLabels && settings.size !== "small"}
          light={settings.background === "light"}
        />
      </WidgetFrame>
      {open && <SkillsExpanded title={settings.title} items={items} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Vue agrandie du widget Compétences : toutes les technos avec leur nom. Échap ou clic hors du panneau ferme. */
function SkillsExpanded({ title, items, onClose }: { title: string; items: string[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[9500] grid place-items-center bg-black/35 p-4 backdrop-blur-[6px]"
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
      data-testid="widget-skills-expanded"
    >
      <m.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ scale: 0.88, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 32 }}
        className="glass-strong flex max-h-[min(80dvh,640px)] w-full max-w-[600px] flex-col rounded-[28px] p-5 text-white shadow-window"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">
            {title} <span className="text-[13px] font-normal text-white/55">{items.length}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            autoFocus
            className="grid h-7 w-7 place-items-center rounded-full bg-white/12 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/70 outline-none"
          >
            <X size={15} />
          </button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-x-2 gap-y-4 overflow-y-auto overscroll-contain pb-1">
          {items.map((name) => (
            <SkillIcon key={name} name={name} size={52} showLabel light={false} />
          ))}
        </div>
      </m.div>
    </m.div>,
    document.body,
  );
}

const longDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function Countdown({ date }: { date: string | null }) {
  const now = useClock();
  const target = date ? new Date(date) : null;
  if (!target || Number.isNaN(target.getTime())) return <span className="opacity-60">Date à définir</span>;
  const ms = target.getTime() - now.getTime();
  const days = Math.floor(Math.abs(ms) / 86_400_000);
  const hours = Math.floor((Math.abs(ms) % 86_400_000) / 3_600_000);
  return (
    <span className="mt-auto flex flex-col">
      <span className="text-[38px] leading-none font-semibold tabular-nums">
        {ms < 0 ? "Aujourd'hui" : `${days} j ${hours} h`}
      </span>
      <span className="mt-1 text-[12px] opacity-70">{longDate.format(target)}</span>
    </span>
  );
}

function WorldClock({ timezone }: { timezone: string | null }) {
  const now = useClock();
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone }).format(now);
  let tz = timezone ?? "Europe/Paris";
  let time: string;
  try {
    time = format(tz);
  } catch {
    tz = "Europe/Paris";
    time = format(tz);
  }
  return (
    <span className="mt-auto flex flex-col">
      <span className="text-[44px] leading-none font-light tabular-nums">{time}</span>
      <span className="mt-1 text-[12px] opacity-70">{tz.split("/").at(-1)?.replace(/_/g, " ")}</span>
    </span>
  );
}

const KIND_ICON = { countdown: Hourglass, clock: Clock3, quote: Quote, link: ArrowUpRight } as const;

/** Widget personnalisé (Admin > Bureau > Widgets) : note, lien, image, compte à rebours, horloge, compétences, citation. */
export function CustomWidgetView({ widget, fill }: { widget: CustomWidget; fill?: boolean }) {
  const light = widget.background === "light";
  const onClick = widget.url
    ? () => openUrl(assetUrl(widget.url!), { inSafari: widget.url!.startsWith("https://") })
    : undefined;
  const Icon = KIND_ICON[widget.kind as keyof typeof KIND_ICON] as (typeof KIND_ICON)[keyof typeof KIND_ICON] | undefined;
  return (
    <WidgetFrame
      size={widget.size}
      background={widget.kind === "image" ? "image" : widget.background}
      color={widget.color}
      imageUrl={widget.imageUrl}
      fill={fill}
      onClick={onClick}
      label={widget.title || "Widget"}
      testId={`widget-custom-${widget.id}`}
    >
      {(widget.title || Icon) && (
        <span className="flex items-center gap-1.5 text-[13px] font-semibold">
          {Icon && <Icon size={14} aria-hidden="true" className="opacity-80" />}
          <span className="truncate">{widget.title}</span>
        </span>
      )}
      {widget.kind === "skills" && (
        <span className="mt-2 flex flex-1">
          <SkillsGrid items={widget.items} size={widget.size} showLabels={widget.size !== "small"} light={light} />
        </span>
      )}
      {widget.kind === "countdown" && <Countdown date={widget.date} />}
      {widget.kind === "clock" && <WorldClock timezone={widget.timezone} />}
      {widget.kind === "quote" && (
        <span className="mt-2 flex flex-1 flex-col justify-center text-[15px] leading-snug font-medium italic">
          « {widget.text} »
        </span>
      )}
      {(widget.kind === "note" || widget.kind === "link" || widget.kind === "image") && widget.text && (
        <span
          className={cn(
            "mt-2 text-[13px] leading-snug whitespace-pre-line opacity-90",
            widget.kind === "image" && "mt-auto",
            widget.size === "small" ? "line-clamp-5" : "line-clamp-[12]",
          )}
        >
          {widget.text}
        </span>
      )}
    </WidgetFrame>
  );
}
