import { useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useClock } from "@/hooks/useClock";
import { Plane } from "lucide-react";
import { useMotionPreset } from "@/animations";
import type { ItemsResponse } from "@/api/types";
import { CONNECTIONS_PATH, type Connection } from "@/api/v112";
import { cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { availabilityLines, batteryLines, ConnectionList, STATUS_COLORS } from "@/os/MenuBar/StatusMenus";
import { useSettingsStore } from "@/store/settings";
import { useControlCenter } from "./controlCenterStore";
import { ControlCenterHandle } from "./ControlCenter";
import type { HomeLayout } from "./layout";
import { isNativeMobile } from "./useDeviceClass";

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const dateFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });

/** Icônes de la barre d'état, dessin original (réseau, Wi-Fi, batterie). Décoratives. */
function StatusIcons({ tablet }: { tablet: boolean }) {
  const battery = useSettingsStore((s) => s.settings.statusBar.battery);
  const level = Math.min(1, Math.max(0, battery.level / 100));
  // Centre de contrôle (v1.12) : mode avion et Wi-Fi reflétés dans la barre d'état.
  const airplane = useControlCenter((s) => s.airplane);
  const wifi = useControlCenter((s) => s.wifi);
  return (
    <span className="flex items-center gap-[5px]" aria-hidden="true">
      {airplane && <Plane size={15} fill="currentColor" strokeWidth={0} />}
      {!tablet && !airplane && (
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
      )}
      <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor" className={wifi ? undefined : "hidden"}>
        <path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.3-1.4A10.4 10.4 0 0 0 8 .3C5.2.3 2.6 1.4.7 3.2L2 4.6c1.6-1.5 3.7-2.4 6-2.4Z" />
        <path d="M8 5.6c1.4 0 2.6.5 3.6 1.4L13 5.6A7.2 7.2 0 0 0 8 3.7c-1.9 0-3.7.7-5 1.9L4.4 7c1-.9 2.2-1.4 3.6-1.4Z" />
        <path d="M8 9.1c.5 0 1 .2 1.3.5L8 11.6 6.7 9.6c.3-.3.8-.5 1.3-.5Z" />
      </svg>
      {tablet && battery.enabled && (
        <span className="text-[13px] font-medium tabular-nums">{Math.round(battery.level)} %</span>
      )}
      <svg width="27" height="13" viewBox="0 0 27 13" fill="none" className={battery.enabled ? undefined : "hidden"}>
        <rect x=".5" y=".5" width="23" height="12" rx="3.8" stroke="currentColor" strokeOpacity=".4" />
        <rect
          x="2"
          y="2"
          width={Math.max(2, 20 * level)}
          height="9"
          rx="2.5"
          fill={level <= 0.2 && !battery.charging ? "#ff453a" : "currentColor"}
        />
        {battery.charging && (
          <path d="m12.4 1.6-4 5.6h2.9l-.8 4.2 4-5.6h-2.9l.8-4.2Z" fill="#fff" stroke="#000" strokeWidth=".5" />
        )}
        <path d="M25 4.5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill="currentColor" fillOpacity=".45" />
      </svg>
    </span>
  );
}

/**
 * Statut (v1.12) touché depuis la barre d'état : disponibilité, batterie et réseau Wi-Fi (connexions), même contenu
 * que les infobulles et le menu Wi-Fi de la barre de menus desktop.
 */
function StatusPopover({ onClose, onEscape }: { onClose: () => void; onEscape: () => void }) {
  const preset = useMotionPreset("controlCenter");
  const statusBar = useSettingsStore((s) => s.settings.statusBar);
  const connections = useFetch<ItemsResponse<Connection>>(statusBar.wifi.enabled ? CONNECTIONS_PATH : null);
  const panel = useRef<HTMLDivElement>(null);
  // Échap ferme le statut et rend le focus au bouton de l'heure (comme le Centre de contrôle).
  useFocusTrap(panel, { onEscape });
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) onClose();
    };
    const timer = window.setTimeout(() => window.addEventListener("pointerdown", onPointer), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [onClose]);
  const items = connections.data?.items ?? [];
  return (
    <m.div
      ref={panel}
      {...preset}
      tabIndex={-1}
      role="dialog"
      aria-label="Statut"
      data-testid="ios-status-popover"
      className="absolute top-[calc(100%+4px)] left-[max(12px,env(safe-area-inset-left))] z-[75] w-[min(320px,calc(100vw-24px))] rounded-[20px] bg-[rgb(40_40_42/0.82)] p-3 text-[14px] font-normal text-[#fff] shadow-[0_12px_40px_rgb(0_0_0/0.45)] backdrop-blur-2xl"
    >
      {statusBar.availability.enabled && (
        <div className="px-1 pb-2">
          {availabilityLines(statusBar.availability).map((line, index) => (
            <p
              key={index}
              className={
                index === 0 ? "flex items-center gap-2 font-semibold" : "text-[13px] text-[rgb(255_255_255/0.7)]"
              }
            >
              {index === 0 && (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: STATUS_COLORS[statusBar.availability.status] }}
                />
              )}
              <bdi>{line}</bdi>
            </p>
          ))}
        </div>
      )}
      {statusBar.battery.enabled && (
        <div className="border-t border-[rgb(255_255_255/0.12)] px-1 py-2 text-[13px] text-[rgb(255_255_255/0.8)]">
          {batteryLines(statusBar.battery).join(" · ")}
        </div>
      )}
      {statusBar.wifi.enabled && (
        <div className="border-t border-[rgb(255_255_255/0.12)] pt-2">
          <p className="px-1 pb-1 text-[12px] font-semibold text-[rgb(255_255_255/0.55)]">
            Wi-Fi · <bdi>{statusBar.wifi.title}</bdi>
          </p>
          {items.length > 0 && (
            <div role="menu" aria-label="Autres réseaux" className="max-h-[40vh] overflow-y-auto">
              <ConnectionList items={items} onPick={onClose} />
            </div>
          )}
        </div>
      )}
    </m.div>
  );
}

/**
 * Barre d'état iOS / iPadOS : heure (et date sur iPad), Dynamic Island simulée sur les grands iPhone en portrait,
 * respect de l'encoche réelle via `env(safe-area-inset-*)`. `tone="auto"` suit le thème de l'app ouverte.
 */
export function StatusBar({ layout, tone = "light" }: { layout: HomeLayout; tone?: "light" | "auto" }) {
  const now = useClock();
  const tablet = layout.form === "tablet";
  // Sur un vrai iPhone / iPad, l'heure et les icônes du système sont déjà affichées : pas de doublon.
  const native = isNativeMobile();
  const island = !native && !tablet && !layout.compact;
  const availability = useSettingsStore((s) => s.settings.statusBar.availability);
  const [statusOpen, setStatusOpen] = useState(false);
  const statusButton = useRef<HTMLButtonElement>(null);
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-between font-semibold select-none",
        tone === "light" ? "text-[#fff]" : "text-white",
        native
          ? "h-[max(12px,env(safe-area-inset-top))] px-4"
          : tablet
            ? "h-[max(28px,env(safe-area-inset-top))] px-[max(20px,env(safe-area-inset-left))] text-[14px]"
            : island
              ? "h-[max(54px,env(safe-area-inset-top))] px-[max(28px,env(safe-area-inset-left))] text-[16px]"
              : "h-[max(28px,env(safe-area-inset-top))] px-[max(16px,env(safe-area-inset-left))] text-[14px]",
      )}
      data-testid="mobile-statusbar"
    >
      <button
        ref={statusButton}
        type="button"
        onClick={() => setStatusOpen((v) => !v)}
        aria-expanded={statusOpen}
        aria-label={`${timeFormat.format(now)}. Statut de Ressane`}
        data-testid="ios-status-button"
        className={cn(
          "relative z-30 flex items-center justify-center gap-1.5 outline-none focus-visible:underline",
          island && "w-[30%]",
          native && "invisible",
        )}
      >
        <time className="tabular-nums" dateTime={now.toISOString()} data-testid="mobile-clock">
          {timeFormat.format(now)}
          {tablet && <span className="ml-2 font-medium">{dateFormat.format(now)}</span>}
        </time>
        {availability.enabled && (
          <span
            aria-hidden="true"
            data-testid="ios-availability-dot"
            className="h-[7px] w-[7px] rounded-full"
            style={{ background: STATUS_COLORS[availability.status] }}
          />
        )}
      </button>
      <AnimatePresence>
        {statusOpen && (
          <StatusPopover
            key="status"
            onClose={() => setStatusOpen(false)}
            onEscape={() => {
              setStatusOpen(false);
              statusButton.current?.focus({ preventScroll: true });
            }}
          />
        )}
      </AnimatePresence>
      {island && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[11px] left-1/2 h-[35px] w-[120px] -translate-x-1/2 rounded-full bg-black"
          data-testid="mobile-dynamic-island"
        />
      )}
      {!native && (
        <span className={cn("flex", island && "w-[30%] justify-center")}>
          <StatusIcons tablet={tablet} />
        </span>
      )}
      <ControlCenterHandle />
    </div>
  );
}
