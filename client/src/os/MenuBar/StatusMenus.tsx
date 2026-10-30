import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Check, Lock } from "lucide-react";
import { useMotionPreset } from "@/animations";
import type { AvailabilityStatus, StatusBarSettings } from "@/api/types";
import { CONNECTIONS_PATH, type Connection } from "@/api/v112";
import type { ItemsResponse } from "@/api/types";
import { cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { assetUrl } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";
import { useColorScheme } from "@/store/theme";
import { BatteryGlyph, WifiGlyph } from "./StatusIcons";

export const STATUS_LABELS: Record<AvailabilityStatus, string> = {
  available: "Disponible",
  busy: "Occupé",
  away: "Absent",
  unavailable: "Indisponible",
};
export const STATUS_COLORS: Record<AvailabilityStatus, string> = {
  available: "#30d158",
  busy: "#ff453a",
  away: "#ffd60a",
  unavailable: "#8e8e93",
};
const longDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/** « De retour le 3 novembre 2026 » (date AAAA-MM-JJ lue en date locale). */
export function returnText(date: string | null): string | null {
  if (!date) return null;
  const [y, mo, d] = date.split("-").map(Number);
  if (!y || !mo || !d) return null;
  return `De retour le ${longDate.format(new Date(y, mo - 1, d))}`;
}

/** Lignes de l'infobulle de disponibilité (desktop et iOS). */
export function availabilityLines(a: StatusBarSettings["availability"]): string[] {
  return [
    a.label || STATUS_LABELS[a.status],
    a.details,
    ...(a.status !== "available" ? [returnText(a.returnDate) ?? ""] : []),
    ...(a.nextSlots.length ? [`Prochains créneaux : ${a.nextSlots.join(" · ")}`] : []),
  ].filter(Boolean);
}

export function batteryLines(b: StatusBarSettings["battery"]): string[] {
  return [`Batterie : ${Math.round(b.level)} %${b.charging ? ", en charge" : ""}`, b.text].filter(Boolean);
}

/** Infobulle au survol et au focus (desktop) : verre sombre sous l'icône, comme les info-bulles système. */
function Tooltip({ id, lines, align = "center" }: { id: string; lines: string[]; align?: "center" | "right" }) {
  const preset = useMotionPreset("fade");
  return (
    <m.div
      {...preset}
      id={id}
      role="tooltip"
      className={cn(
        "glass-strong pointer-events-none absolute top-[calc(100%+6px)] z-[60] w-max max-w-[260px] rounded-[8px] px-2.5 py-1.5 text-left text-[12px] leading-snug text-white shadow-window [text-shadow:none]",
        align === "center" ? "left-1/2 -translate-x-1/2" : "right-0",
      )}
    >
      {lines.map((line, index) => (
        <p key={index} className={index === 0 ? "font-semibold" : "text-white/75"}>
          <bdi>{line}</bdi>
        </p>
      ))}
    </m.div>
  );
}

function HoverStatus({
  lines,
  testId,
  className,
  children,
}: {
  lines: string[];
  testId: string;
  className?: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <span
      className={cn("relative", className)}
      onPointerEnter={() => setShown(true)}
      onPointerLeave={() => setShown(false)}
    >
      <button
        type="button"
        aria-label={lines.join(". ")}
        aria-describedby={shown ? id : undefined}
        onFocus={() => setShown(true)}
        onBlur={() => setShown(false)}
        onKeyDown={(event) => event.key === "Escape" && setShown(false)}
        data-testid={testId}
        className="flex h-[22px] items-center gap-1.5 rounded-[5px] px-[7px] outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-mac-blue/70"
      >
        {children}
      </button>
      <AnimatePresence>
        {shown && <Tooltip key="tip" id={id} lines={lines} align={testId === "menubar-battery" ? "right" : "center"} />}
      </AnimatePresence>
    </span>
  );
}

/** Disponibilité (v1.12) : pastille colorée + libellé, infobulle détails / retour / créneaux. */
export function AvailabilityItem() {
  const a = useSettingsStore((s) => s.settings.statusBar.availability);
  if (!a.enabled) return null;
  return (
    <HoverStatus lines={availabilityLines(a)} testId="menubar-availability" className="mr-0.5 hidden lg:block">
      <span
        aria-hidden="true"
        className="h-[7px] w-[7px] rounded-full"
        style={{ background: STATUS_COLORS[a.status], boxShadow: `0 0 6px ${STATUS_COLORS[a.status]}cc` }}
      />
      <span className="text-[12.5px] text-white/90">{a.label || STATUS_LABELS[a.status]}</span>
    </HoverStatus>
  );
}

export function BatteryItem() {
  const b = useSettingsStore((s) => s.settings.statusBar.battery);
  if (!b.enabled) return null;
  return (
    <HoverStatus lines={batteryLines(b)} testId="menubar-battery" className="hidden sm:block">
      <BatteryGlyph level={Math.min(1, Math.max(0, b.level / 100))} charging={b.charging} />
    </HoverStatus>
  );
}

/** Barres de signal Wi-Fi (1 à 3), comme la liste des réseaux de macOS. */
export function SignalBars({ signal }: { signal: 1 | 2 | 3 }) {
  return (
    <svg width="17" height="13" viewBox="0 0 20 15" aria-label={`Signal ${signal} sur 3`} role="img">
      <path
        d="M10 2.2c3.1 0 5.9 1.2 8 3.2l1.3-1.4C16.9 1.6 13.6.2 10 .2S3.1 1.6.7 4l1.3 1.4c2.1-2 4.9-3.2 8-3.2Z"
        fill="currentColor"
        fillOpacity={signal >= 3 ? 1 : 0.25}
      />
      <path
        d="M10 6.2c2 0 3.8.8 5.2 2l1.4-1.4C14.8 5.2 12.5 4.2 10 4.2s-4.8 1-6.6 2.6l1.4 1.4c1.4-1.2 3.2-2 5.2-2Z"
        fill="currentColor"
        fillOpacity={signal >= 2 ? 1 : 0.25}
      />
      <path
        d="M10 10.2c.9 0 1.7.3 2.4.9l1.4-1.4c-1-.9-2.3-1.5-3.8-1.5s-2.8.6-3.8 1.5l1.4 1.4c.7-.6 1.5-.9 2.4-.9Z"
        fill="currentColor"
      />
      <path d="m10 14.6 1.9-1.9a2.7 2.7 0 0 0-3.8 0L10 14.6Z" fill="currentColor" />
    </svg>
  );
}

/** Photo ronde (initiales si absente) : jamais de référent envoyé à l'hôte de l'image. */
export function ConnectionAvatar({ connection, size = 26 }: { connection: Connection; size?: number }) {
  const [failed, setFailed] = useState(false);
  const initials = `${connection.firstName[0] ?? ""}${connection.lastName[0] ?? ""}`.toUpperCase();
  return connection.photoUrl && !failed ? (
    <img
      src={assetUrl(connection.photoUrl)}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#a1a1a6] to-[#6e6e73] text-[10px] font-semibold text-white"
      style={{ width: size, height: size }}
    >
      {initials}
    </span>
  );
}

/** Liste des connexions (menu Wi-Fi desktop et iOS) : lien LinkedIn dans un nouvel onglet. */
export function ConnectionList({ items, onPick }: { items: Connection[]; onPick?: () => void }) {
  return (
    <ul role="none" data-testid="wifi-connections">
      {items.map((c) => (
        <li key={c.id} role="none">
          <a
            role="menuitem"
            href={c.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={onPick}
            data-testid={`wifi-connection-${c.id}`}
            className="flex h-[38px] items-center gap-2.5 rounded-[5px] px-2 text-[13px] text-white/90 outline-none hover:bg-mac-accent hover:text-white focus-visible:bg-mac-accent focus-visible:text-white"
          >
            <ConnectionAvatar connection={c} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate [unicode-bidi:isolate]">
                {c.firstName} {c.lastName}
              </span>
              {c.role && <span className="block truncate text-[11px] opacity-60 [unicode-bidi:isolate]">{c.role}</span>}
            </span>
            <SignalBars signal={c.signal} />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Menu Wi-Fi (v1.12) : réseau de Ressane (connecté) puis « Autres réseaux » = connexions de développeurs. */
export function WifiItem() {
  const wifi = useSettingsStore((s) => s.settings.statusBar.wifi);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const scheme = useColorScheme();
  const preset = useMotionPreset("menuDropdown");
  const root = useRef<HTMLSpanElement>(null);
  const connections = useFetch<ItemsResponse<Connection>>(loaded ? CONNECTIONS_PATH : null);
  const items = connections.data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        root.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!wifi.enabled) return null;
  return (
    <span ref={root} className="relative hidden sm:block">
      <button
        type="button"
        aria-label={`Wi-Fi : ${wifi.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={open ? undefined : `Wi-Fi : ${wifi.title}`}
        onPointerEnter={() => setLoaded(true)}
        onFocus={() => setLoaded(true)}
        onClick={() => {
          setLoaded(true);
          setOpen((v) => !v);
        }}
        data-testid="menubar-wifi"
        className={cn(
          "flex h-[22px] items-center rounded-[5px] px-[7px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
          open ? "bg-white/20" : "hover:bg-white/10",
        )}
      >
        <WifiGlyph />
      </button>
      <AnimatePresence>
        {open && (
          <m.div
            {...preset}
            role="menu"
            aria-label="Wi-Fi"
            data-theme={scheme}
            data-testid="wifi-menu"
            className="glass-strong absolute top-[calc(100%+5px)] right-0 z-[60] w-[300px] rounded-[10px] p-[5px] text-[13px] text-white shadow-menu [text-shadow:none]"
          >
            <div className="flex h-[30px] items-center justify-between px-2 font-semibold">
              Wi-Fi
              <span aria-hidden="true" className="relative h-[20px] w-[34px] rounded-full bg-mac-accent">
                <span className="absolute top-[2px] right-[2px] h-[16px] w-[16px] rounded-full bg-white shadow" />
              </span>
            </div>
            <div className="mx-2 my-1 h-px bg-white/[0.12]" />
            <p className="px-2 pt-0.5 pb-1 text-[11.5px] font-semibold text-white/50">Réseau connu</p>
            <div className="flex h-[30px] items-center gap-2.5 px-2" data-testid="wifi-current">
              <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-mac-accent">
                <WifiGlyph size={13} />
              </span>
              <span className="flex-1 truncate [unicode-bidi:isolate]">{wifi.title}</span>
              <Lock size={12} className="text-white/55" aria-label="Sécurisé" />
              <Check size={14} className="text-white/80" aria-label="Connecté" />
            </div>
            {items.length > 0 && (
              <>
                <div className="mx-2 my-1 h-px bg-white/[0.12]" />
                <p className="px-2 pt-0.5 pb-1 text-[11.5px] font-semibold text-white/50">Autres réseaux</p>
                <div className="max-h-[320px] overflow-y-auto">
                  <ConnectionList items={items} onPick={() => setOpen(false)} />
                </div>
              </>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </span>
  );
}
