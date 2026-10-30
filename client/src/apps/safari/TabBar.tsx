import { Globe, X } from "lucide-react";
import { cn } from "@/components/ui";
import { currentUrl, tabDomId, type SafariTab } from "./tabs";
import { siteFor } from "./sites";

const SITE_ICON: Partial<Record<ReturnType<typeof siteFor>, { letter: string; color: string }>> = {
  github: { letter: "G", color: "#24292f" },
  linkedin: { letter: "in", color: "#0a66c2" },
  youtube: { letter: "▶", color: "#e0383e" },
};

function TabIcon({ url }: { url: string | null }) {
  const icon = SITE_ICON[siteFor(url)];
  if (!icon) return <Globe size={13} className="shrink-0 text-white/55" aria-hidden="true" />;
  return (
    <span
      aria-hidden="true"
      className="grid h-[14px] w-[14px] shrink-0 place-items-center rounded-[3px] text-[8px] leading-none font-bold text-[#fff]"
      style={{ background: icon.color }}
    >
      {icon.letter}
    </span>
  );
}

/** Barre d'onglets (affichée dès deux onglets, comme Safari) : onglets de même largeur, fermeture au survol. */
export function TabBar({
  windowId,
  tabs,
  activeId,
  titleOf,
  onSelect,
  onClose,
}: {
  windowId: string;
  tabs: SafariTab[];
  activeId: number;
  titleOf: (url: string | null) => string;
  onSelect: (id: number) => void;
  onClose: (id: number) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Onglets"
      data-testid="safari-tabbar"
      className="flex h-[30px] shrink-0 border-b border-mac-edge bg-black/25 select-none"
    >
      {tabs.map((tab, position) => {
        const active = tab.id === activeId;
        const url = currentUrl(tab);
        const title = titleOf(url);
        const nextActive = tabs[position + 1]?.id === activeId;
        return (
          <div
            key={tab.id}
            role="presentation"
            className={cn(
              "group relative flex min-w-0 flex-1 items-center",
              active ? "bg-mac-toolbar" : "hover:bg-white/[0.05]",
              !active && !nextActive && position < tabs.length - 1 && "border-r border-white/[0.08]",
            )}
          >
            <button
              type="button"
              role="tab"
              id={tabDomId(windowId, tab.id)}
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                event.preventDefault();
                const next = tabs[(position + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
                onSelect(next.id);
                document.getElementById(tabDomId(windowId, next.id))?.focus();
              }}
              title={title}
              data-testid="safari-tab"
              data-active={active ? "true" : "false"}
              className={cn(
                "flex h-full w-full min-w-0 items-center justify-center gap-1.5 px-7 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:ring-inset",
                active ? "text-white/90" : "text-white/60",
              )}
            >
              <TabIcon url={url} />
              <span className="truncate">{title}</span>
            </button>
            <button
              type="button"
              onClick={() => onClose(tab.id)}
              aria-label={`Fermer l'onglet ${title}`}
              data-testid="safari-close-tab"
              className={cn(
                "absolute left-1.5 grid h-[18px] w-[18px] place-items-center rounded-[4px] text-white/70 outline-none hover:bg-white/15 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-mac-blue/70",
                "opacity-0 group-hover:opacity-100",
              )}
            >
              <X size={11} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
