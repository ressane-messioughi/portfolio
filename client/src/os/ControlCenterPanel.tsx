import { useRef, useState, type ReactNode } from "react";
import { m } from "framer-motion";
import {
  Bluetooth,
  Film,
  GalleryHorizontal,
  Image,
  Maximize2,
  Minimize2,
  Moon,
  Radio,
  Sun,
  Volume2,
} from "lucide-react";
import { useMotionPreset } from "@/animations";
import { Avatar } from "@/apps/shared/Avatar";
import { cn } from "@/components/ui";
import { profile } from "@/content/profile";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useSettingsStore } from "@/store/settings";
import { useUiStore } from "@/store/ui";
import { WALLPAPER_PREF_LABELS, availableWallpaperModes, useWallpaperPref } from "@/store/wallpaperPref";
import { useColorScheme, useThemeStore } from "@/store/theme";
import { useWindowsStore } from "@/store/windows";
import { WifiGlyph } from "./MenuBar/StatusIcons";
import { fullscreenSupported, toggleFullscreen, useIsFullscreen } from "./windowActions";

function Module({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn("rounded-[14px] bg-white/[0.09] p-2.5 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)]", className)}
    >
      {children}
    </div>
  );
}

function Toggle({
  on,
  onClick,
  icon,
  title,
  subtitle,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      data-testid={testId}
      className="flex w-full items-center gap-2.5 rounded-[10px] p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70"
    >
      <span
        className={cn(
          "grid h-[28px] w-[28px] shrink-0 place-items-center rounded-full transition-colors",
          on ? "bg-mac-blue text-white" : "bg-white/15 text-white/85",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[12.5px] leading-tight font-semibold text-white">{title}</span>
        <span className="block truncate text-[11px] leading-tight text-white/60">{subtitle}</span>
      </span>
    </button>
  );
}

function Slider({
  label,
  value,
  onChange,
  icon,
  testId,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  icon: ReactNode;
  testId: string;
}) {
  return (
    <Module>
      <p className="mb-1.5 px-0.5 text-[12.5px] font-semibold text-white">{label}</p>
      <div className="relative flex h-[22px] items-center">
        <div className="absolute inset-0 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-white" style={{ width: `${value * 100}%` }} />
        </div>
        <span className="pointer-events-none absolute left-1.5 text-black/45">{icon}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(value * 100)}
          onChange={(event) => onChange(Number(event.target.value) / 100)}
          aria-label={label}
          data-testid={testId}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </Module>
  );
}

export default function ControlCenterPanel() {
  const preset = useMotionPreset("menuDropdown");
  const brightness = useUiStore((s) => s.brightness);
  const setBrightness = useUiStore((s) => s.setBrightness);
  const close = useUiStore((s) => s.closePanel);
  const open = useWindowsStore((s) => s.open);
  const fullscreen = useIsFullscreen();
  const [wifi, setWifi] = useState(true);
  const [bluetooth, setBluetooth] = useState(true);
  const [airdrop, setAirdrop] = useState(false);
  const [focus, setFocus] = useState(false);
  const [volume, setVolume] = useState(0.6);
  const panelRef = useRef<HTMLDivElement>(null);
  const scheme = useColorScheme();
  const setPreference = useThemeStore((s) => s.setPreference);
  useFocusTrap(panelRef, { onEscape: close });
  // Fond photo / vidéo / diaporama (F41, v1.13) : modes définis dans l'admin ; préférence locale, aucun appel API.
  const settings = useSettingsStore((s) => s.settings);
  const modes = availableWallpaperModes(settings);
  const canSwitchWallpaper = modes.length > 1;
  const wallpaperPref = useWallpaperPref((s) => s.pref);
  const setWallpaperPref = useWallpaperPref((s) => s.setPref);
  const adminDefault =
    settings.wallpaperSlideshow.default && modes.includes("slideshow")
      ? "slideshow"
      : settings.wallpaperMode === "video"
        ? "video"
        : "image";
  const wallpaper = wallpaperPref && modes.includes(wallpaperPref) ? wallpaperPref : adminDefault;
  const nextWallpaper = () => setWallpaperPref(modes[(modes.indexOf(wallpaper) + 1) % modes.length] ?? "image");

  return (
    <m.div
      {...preset}
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Centre de contrôle"
      data-testid="control-center"
      data-theme={scheme}
      className="glass-strong fixed top-[31px] right-2 z-[9000] w-[318px] origin-top-right rounded-[18px] p-2.5 text-white shadow-menu"
    >
      <div className="grid grid-cols-2 gap-2.5">
        <Module className="row-span-2 flex flex-col justify-between gap-1 !p-1.5">
          <Toggle
            on={wifi}
            onClick={() => setWifi((v) => !v)}
            icon={<WifiGlyph size={14} />}
            title="Wi-Fi"
            subtitle={wifi ? "Ressane-5G" : "Désactivé"}
            testId="cc-wifi"
          />
          <Toggle
            on={bluetooth}
            onClick={() => setBluetooth((v) => !v)}
            icon={<Bluetooth size={14} />}
            title="Bluetooth"
            subtitle={bluetooth ? "Activé" : "Désactivé"}
            testId="cc-bluetooth"
          />
          <Toggle
            on={airdrop}
            onClick={() => setAirdrop((v) => !v)}
            icon={<Radio size={14} />}
            title="AirDrop"
            subtitle={airdrop ? "Tout le monde" : "Contacts uniquement"}
            testId="cc-airdrop"
          />
        </Module>
        <Module className="!p-1.5">
          <Toggle
            on={focus}
            onClick={() => setFocus((v) => !v)}
            icon={<Moon size={14} />}
            title="Concentration"
            subtitle={focus ? "Ne pas déranger" : "Désactivée"}
            testId="cc-focus"
          />
        </Module>
        <Module className="!p-1.5">
          <Toggle
            on={fullscreen}
            onClick={() => void toggleFullscreen()}
            icon={fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            title="Plein écran"
            subtitle={fullscreenSupported() ? (fullscreen ? "Activé" : "Désactivé") : "Indisponible"}
            testId="cc-fullscreen"
          />
        </Module>
        <Module className="col-span-2 !p-1.5">
          <Toggle
            on={scheme === "dark"}
            onClick={() => setPreference(scheme === "dark" ? "light" : "dark")}
            icon={<Moon size={14} />}
            title="Mode sombre"
            subtitle={scheme === "dark" ? "Activé" : "Désactivé"}
            testId="cc-dark-mode"
          />
        </Module>
        {canSwitchWallpaper && (
          <Module className="col-span-2 !p-1.5">
            <Toggle
              on={wallpaper !== "image"}
              onClick={nextWallpaper}
              icon={
                wallpaper === "video" ? (
                  <Film size={14} />
                ) : wallpaper === "slideshow" ? (
                  <GalleryHorizontal size={14} />
                ) : (
                  <Image size={14} />
                )
              }
              title="Fond d'écran"
              subtitle={WALLPAPER_PREF_LABELS[wallpaper]}
              testId="cc-wallpaper-toggle"
            />
          </Module>
        )}
      </div>
      <div className="mt-2.5 grid gap-2.5">
        <Slider
          label="Affichage"
          value={brightness}
          onChange={setBrightness}
          icon={<Sun size={13} />}
          testId="cc-brightness"
        />
        <Slider label="Son" value={volume} onChange={setVolume} icon={<Volume2 size={13} />} testId="cc-volume" />
        <Module className="flex items-center gap-3">
          <Avatar size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-semibold">{profile.name}</p>
            <p className="flex items-center gap-1.5 truncate text-[11.5px] text-white/55">
              <span className="h-1.5 w-1.5 rounded-full bg-available" />
              {profile.available ? "Disponible pour vos projets" : "Indisponible"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              close();
              open("contact");
            }}
            className="rounded-full bg-white/15 px-2.5 py-1 text-[11.5px] font-medium hover:bg-white/25"
            data-testid="cc-contact"
          >
            Écrire
          </button>
        </Module>
      </div>
    </m.div>
  );
}
