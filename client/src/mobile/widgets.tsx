import { VISITS_SUMMARY_PATH, type VisitSummary } from "@/api/visits";
import { useFetch } from "@/hooks/useFetch";
import { useIdleAfterMount } from "@/hooks/useShellRendered";
import { ChevronRight, Users } from "lucide-react";
import { socialIcons } from "@/components/ui/BrandIcons";
import { profile } from "@/content/profile";
import { useClock } from "@/hooks/useClock";
import { externalLinkProps } from "@/lib/openUrl";
import { MOBILE_PHOTO_SIZES } from "@/lib/lcpPreload";
import { usePhotoWidgetSlides, useSettingsReady, useSettingsStore } from "@/store/settings";
import { useWindowsStore } from "@/store/windows";
import { cn, PhotoSlides } from "@/components/ui";
import { CustomWidgetView, SkillsWidget } from "@/widgets/Widgets";
import type { WidgetId } from "./layout";
import { iconFocus } from "./interaction";

const shell =
  "relative mx-auto block aspect-square h-full max-w-full overflow-hidden rounded-[22px] text-left shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)]";

const weekday = new Intl.DateTimeFormat("fr-FR", { weekday: "long" });
const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long" });

/** Widget Photos : la photo remplit tout le widget (ouvre À propos). */
function PhotoWidget({ eager }: { eager: boolean }) {
  const open = useWindowsStore((s) => s.open);
  const slides = usePhotoWidgetSlides();
  const autoplay = useSettingsStore((s) => s.settings.photoWidget.autoplay);
  // Pas d'image tant que /api/settings n'a pas répondu : évite de charger le portrait par défaut pour rien.
  const ready = useSettingsReady();
  return (
    <button
      type="button"
      onClick={() => open("about")}
      aria-label={`Photo de ${profile.name}, ouvrir À propos`}
      data-testid="mobile-widget-photo"
      className={cn(shell, iconFocus, "bg-[radial-gradient(circle_at_50%_30%,#3b5378,#16213a_75%)]")}
    >
      {ready && (
        <PhotoSlides
          slides={slides}
          sizes={MOBILE_PHOTO_SIZES}
          priority={eager}
          autoplay={autoplay}
          label={`Photos de ${profile.name}`}
          testId="mobile-photo-slides"
        />
      )}
    </button>
  );
}

/** Widget Calendrier : jour, date, disponibilité (ouvre Contact). */
function CalendarWidget() {
  const open = useWindowsStore((s) => s.open);
  const now = useClock();
  return (
    <button
      type="button"
      onClick={() => open("contact")}
      data-testid="mobile-widget-calendar"
      className={cn(shell, iconFocus, "flex flex-col bg-[#fff] p-4 text-[#1c1c1e]")}
    >
      <span className="text-[13px] font-semibold tracking-wide text-[#d70015] uppercase">{weekday.format(now)}</span>
      <span className="text-[44px] leading-none font-light tabular-nums">{now.getDate()}</span>
      <span className="mt-auto text-[13px] leading-snug text-[#3c3c43]">
        {monthName.format(now)} · Disponible pour un appel
      </span>
    </button>
  );
}

/** Widget Liens : LinkedIn, GitHub, Discord (nouvel onglet). */
function LinksWidget() {
  return (
    <nav
      aria-label="Réseaux"
      data-testid="mobile-widget-links"
      className={cn(shell, "flex flex-col justify-center gap-0.5 bg-[rgb(28_28_30/0.62)] p-2 backdrop-blur-xl")}
    >
      {profile.socials.map((social) => {
        const Icon = socialIcons[social.id];
        return (
          <a
            key={social.id}
            {...externalLinkProps(social.url, social.label)}
            className={cn(
              "flex min-h-11 items-center gap-2.5 rounded-[12px] px-2 text-[15px] font-medium text-[#fff] active:bg-[#fff]/15",
              iconFocus,
            )}
          >
            <Icon size={22} />
            <span className="min-w-0 flex-1 truncate">{social.label}</span>
            <ChevronRight size={16} aria-hidden="true" className="opacity-60" />
          </a>
        );
      })}
    </nav>
  );
}

const count = new Intl.NumberFormat("fr-FR");

/** Widget Visiteurs (v1.10, réglage `visitorWidget.ios`) : une requête au montage, sans polling. */
function VisitorsWidget() {
  const showToday = useSettingsStore((s) => s.settings.visitorWidget.showToday);
  const idle = useIdleAfterMount();
  const { data } = useFetch<VisitSummary>(idle ? VISITS_SUMMARY_PATH : null);
  const label = data
    ? `Visiteurs : ${count.format(data.total)} au total${showToday ? `, ${count.format(data.today)} aujourd'hui` : ""}`
    : "Visiteurs";
  return (
    <div
      role="img"
      aria-label={label}
      data-testid="mobile-widget-visitors"
      className={cn(shell, "flex flex-col bg-[linear-gradient(160deg,#2c2c2e,#1c1c1e)] p-4 text-white")}
    >
      <span className="flex items-center gap-1.5 text-[13px] font-semibold tracking-wide text-accent-soft uppercase">
        <Users size={14} aria-hidden="true" /> Visiteurs
      </span>
      <span className="mt-1 text-[40px] leading-none font-semibold tabular-nums">
        {data ? count.format(data.total) : "—"}
      </span>
      {showToday && (
        <span className="mt-auto text-[13px] text-white/70 tabular-nums">
          {data ? `${count.format(data.today)} aujourd'hui` : "\u00a0"}
        </span>
      )}
    </div>
  );
}

export function HomeWidget({ id, eager }: { id: WidgetId; eager: boolean }) {
  if (id === "visitors") return <VisitorsWidget />;
  if (id === "skills") return <HomeSkillsWidget />;
  if (id.startsWith("custom-")) return <HomeCustomWidget id={id.slice(7)} />;
  if (id === "photo") return <PhotoWidget eager={eager} />;
  if (id === "calendar") return <CalendarWidget />;
  return <LinksWidget />;
}

function HomeSkillsWidget() {
  const settings = useSettingsStore((s) => s.settings.widgets.skills);
  const open = useWindowsStore((s) => s.open);
  return <SkillsWidget settings={settings} fill onOpen={() => open("about")} />;
}

function HomeCustomWidget({ id }: { id: string }) {
  const widget = useSettingsStore((s) =>
    (Array.isArray(s.settings.widgets.custom) ? s.settings.widgets.custom : []).find((w) => w.id === id),
  );
  return widget ? <CustomWidgetView widget={widget} fill /> : null;
}
