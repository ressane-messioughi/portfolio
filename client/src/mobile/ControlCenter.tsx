import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import {
  Bluetooth,
  Flashlight,
  Lock,
  Moon,
  Plane,
  RadioTower,
  RotateCcw,
  Sun,
  Volume1,
  Volume2,
  Wifi,
  Film,
  GalleryHorizontal,
  Image,
} from "lucide-react";
import { useMotionPreset } from "@/animations";
import { cn } from "@/components/ui";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useSettingsStore } from "@/store/settings";
import { useColorScheme, useThemeStore } from "@/store/theme";
import { WALLPAPER_PREF_LABELS, availableWallpaperModes, useWallpaperPref } from "@/store/wallpaperPref";
import { brightnessLevel, useControlCenter } from "./controlCenterStore";

/** Glissé vers le haut (px) qui referme le Centre de contrôle. */
const CLOSE_DISTANCE = 60;

/** Bouton rond d'un module (Wi-Fi, avion…) : couleur système quand actif, verre sinon. */
function RoundToggle({
  label,
  active,
  color,
  onToggle,
  testId,
  children,
}: {
  label: string;
  active: boolean;
  color: string;
  onToggle: () => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      onClick={onToggle}
      data-testid={testId}
      className="grid h-[60px] w-[60px] place-items-center rounded-full outline-none focus-visible:outline-[3px] focus-visible:outline-white active:scale-95 motion-reduce:active:scale-100"
      style={{ background: active ? color : "rgb(255 255 255 / 0.18)", transition: "transform 120ms" }}
    >
      {children}
    </button>
  );
}

/** Module carré (lampe, mode sombre, rotation) : blanc quand actif, comme iOS. */
function SquareToggle({
  label,
  active,
  onToggle,
  testId,
  children,
}: {
  label: string;
  active: boolean;
  onToggle: () => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={label}
      onClick={onToggle}
      data-testid={testId}
      className={cn(
        "grid aspect-square w-full place-items-center rounded-[22px] outline-none focus-visible:outline-[3px] focus-visible:outline-white",
        active ? "bg-[#fff] text-[#1c1c1e]" : "bg-[rgb(255_255_255/0.18)] text-[#fff]",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Curseur vertical façon iOS (luminosité, volume) : glisser n'importe où dans la colonne (Pointer Events),
 * flèches / Page / Début / Fin au clavier. Rôle `slider` avec valeur en pourcentage.
 */
function VerticalSlider({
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
  const track = useRef<HTMLDivElement>(null);
  const fromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect) return;
    onChange(1 - (event.clientY - rect.top) / rect.height);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = {
      ArrowUp: 0.1,
      ArrowRight: 0.1,
      ArrowDown: -0.1,
      ArrowLeft: -0.1,
      PageUp: 0.25,
      PageDown: -0.25,
    };
    if (event.key in steps) onChange(value + steps[event.key]);
    else if (event.key === "Home") onChange(0);
    else if (event.key === "End") onChange(1);
    else return;
    event.preventDefault();
  };
  const percent = Math.round(value * 100);
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent} %`}
      data-testid={testId}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        fromPointer(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) fromPointer(event);
      }}
      className="relative h-full w-full touch-none overflow-hidden rounded-[22px] bg-[rgb(255_255_255/0.18)] outline-none focus-visible:outline-[3px] focus-visible:outline-white"
    >
      <span className="absolute inset-x-0 bottom-0 bg-[#fff]" style={{ height: `${percent}%` }} aria-hidden="true" />
      <span className="absolute inset-x-0 bottom-4 grid place-items-center text-[#8e8e93]" aria-hidden="true">
        {icon}
      </span>
    </div>
  );
}

function Panel() {
  // v1.13 : fond photo / vidéo / diaporama, comme le Centre de contrôle du bureau (préférence locale).
  const settings = useSettingsStore((st) => st.settings);
  const modes = availableWallpaperModes(settings);
  const canSwitchWallpaper = modes.length > 1;
  const wallpaperPref = useWallpaperPref((st) => st.pref);
  const setWallpaperPref = useWallpaperPref((st) => st.setPref);
  const adminDefault =
    settings.wallpaperSlideshow.default && modes.includes("slideshow")
      ? "slideshow"
      : settings.wallpaperMode === "video"
        ? "video"
        : "image";
  const wallpaper = wallpaperPref && modes.includes(wallpaperPref) ? wallpaperPref : adminDefault;
  const nextWallpaper = () => setWallpaperPref(modes[(modes.indexOf(wallpaper) + 1) % modes.length] ?? "image");
  const preset = useMotionPreset("controlCenter");
  const cc = useControlCenter();
  const scheme = useColorScheme();
  const setPreference = useThemeStore((s) => s.setPreference);
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; id: number } | null>(null);
  const close = () => cc.setOpen(false);
  useFocusTrap(panel, { onEscape: close });

  // Glisser vers le haut n'importe où (hors curseurs) : fermeture, comme iOS.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('[role="slider"]')) return;
    start.current = { y: event.clientY, id: event.pointerId };
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    start.current = null;
    if (s && s.id === event.pointerId && s.y - event.clientY > CLOSE_DISTANCE) close();
  };

  return (
    <m.div
      ref={panel}
      {...preset}
      role="dialog"
      aria-modal="true"
      aria-label="Centre de contrôle"
      data-testid="control-center"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="fixed inset-0 z-[70] overflow-y-auto bg-[rgb(0_0_0/0.35)] px-[max(28px,env(safe-area-inset-left))] pt-[max(64px,calc(env(safe-area-inset-top)+20px))] pb-10 text-[#fff] backdrop-blur-[30px] backdrop-saturate-150"
    >
      <div className="mx-auto grid max-w-[340px] grid-cols-4 gap-4" onClick={(event) => event.stopPropagation()}>
        {/* Connectivité */}
        <div className="col-span-2 grid aspect-square grid-cols-2 place-items-center rounded-[26px] bg-[rgb(255_255_255/0.12)] p-3">
          <RoundToggle
            label="Mode avion"
            active={cc.airplane}
            color="#ff9f0a"
            onToggle={() => cc.toggle("airplane")}
            testId="cc-airplane"
          >
            <Plane size={26} aria-hidden="true" />
          </RoundToggle>
          <RoundToggle
            label="Données cellulaires"
            active={cc.cellular}
            color="#30d158"
            onToggle={() => cc.toggle("cellular")}
            testId="cc-cellular"
          >
            <RadioTower size={26} aria-hidden="true" />
          </RoundToggle>
          <RoundToggle
            label="Wi-Fi"
            active={cc.wifi}
            color="var(--accent-fill)"
            onToggle={() => cc.toggle("wifi")}
            testId="cc-wifi"
          >
            <Wifi size={26} aria-hidden="true" />
          </RoundToggle>
          <RoundToggle
            label="Bluetooth"
            active={cc.bluetooth}
            color="var(--accent-fill)"
            onToggle={() => cc.toggle("bluetooth")}
            testId="cc-bluetooth"
          >
            <Bluetooth size={26} aria-hidden="true" />
          </RoundToggle>
        </div>
        {/* Lecture (décoratif) */}
        <div className="col-span-2 flex aspect-square flex-col justify-between rounded-[26px] bg-[rgb(255_255_255/0.12)] p-4">
          <span className="text-[15px] font-semibold text-[rgb(255_255_255/0.6)]">Aucune lecture</span>
          <span className="flex justify-around text-[rgb(255_255_255/0.45)]" aria-hidden="true">
            <svg width="26" height="16" viewBox="0 0 26 16" fill="currentColor">
              <path d="M12 0v16L1 8zM25 0v16L14 8z" />
            </svg>
            <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor">
              <path d="M0 0l16 9-16 9z" />
            </svg>
            <svg width="26" height="16" viewBox="0 0 26 16" fill="currentColor">
              <path d="M1 0v16l11-8zM14 0v16l11-8z" />
            </svg>
          </span>
        </div>
        {/* Rotation + mode sombre */}
        <SquareToggle
          label="Verrouillage de la rotation"
          active={cc.rotationLock}
          onToggle={() => cc.toggle("rotationLock")}
          testId="cc-rotation"
        >
          <span className="relative" aria-hidden="true">
            <RotateCcw size={26} />
            <Lock size={11} className="absolute top-[7.5px] left-[7.5px]" />
          </span>
        </SquareToggle>
        <SquareToggle
          label="Mode sombre"
          active={scheme === "dark"}
          onToggle={() => setPreference(scheme === "dark" ? "light" : "dark")}
          testId="cc-dark-mode"
        >
          <Moon size={26} aria-hidden="true" />
        </SquareToggle>
        {/* Luminosité et volume : colonnes hautes */}
        <div className="row-span-2 h-[160px]">
          <VerticalSlider
            label="Luminosité"
            value={brightnessLevel(cc.brightness)}
            onChange={cc.setBrightness}
            icon={<Sun size={24} />}
            testId="cc-brightness"
          />
        </div>
        <div className="row-span-2 h-[160px]">
          <VerticalSlider
            label="Volume"
            value={cc.volume}
            onChange={cc.setVolume}
            icon={cc.volume > 0.5 ? <Volume2 size={24} /> : <Volume1 size={24} />}
            testId="cc-volume"
          />
        </div>
        <SquareToggle label="Lampe torche" active={cc.torch} onToggle={() => cc.toggle("torch")} testId="cc-torch">
          <Flashlight size={26} aria-hidden="true" />
        </SquareToggle>
        {canSwitchWallpaper ? (
          <SquareToggle
            label={`Fond d'écran : ${WALLPAPER_PREF_LABELS[wallpaper]} (toucher pour changer)`}
            active={wallpaper !== "image"}
            onToggle={nextWallpaper}
            testId="cc-wallpaper-toggle"
          >
            <span className="grid place-items-center gap-0.5" aria-hidden="true">
              {wallpaper === "video" ? (
                <Film size={24} />
              ) : wallpaper === "slideshow" ? (
                <GalleryHorizontal size={24} />
              ) : (
                <Image size={24} />
              )}
              <span className="text-[10px] font-semibold">{WALLPAPER_PREF_LABELS[wallpaper]}</span>
            </span>
          </SquareToggle>
        ) : (
          <div aria-hidden="true" />
        )}
      </div>
      <p className="mt-8 text-center text-[13px] text-[rgb(255_255_255/0.55)]">Balayez vers le haut pour fermer</p>
    </m.div>
  );
}

/** Centre de contrôle (tiré depuis le coin supérieur droit) + effets réels : halo de la lampe torche. */
export function ControlCenter() {
  const open = useControlCenter((s) => s.open);
  const torch = useControlCenter((s) => s.torch);
  return (
    <>
      <AnimatePresence>{open && <Panel key="cc" />}</AnimatePresence>
      {torch && (
        <div
          aria-hidden="true"
          data-testid="cc-torch-halo"
          className="pointer-events-none fixed inset-0 z-[80]"
          style={{
            background:
              "radial-gradient(circle at 50% 35%, rgb(255 255 255 / 0.95), rgb(255 255 255 / 0.75) 45%, rgb(255 255 255 / 0.55))",
          }}
        />
      )}
    </>
  );
}

/**
 * Zone de saisie du coin supérieur droit (au-dessus des icônes de la barre d'état) : toucher ou tirer vers le bas
 * ouvre le Centre de contrôle.
 */
export function ControlCenterHandle() {
  const setOpen = useControlCenter((s) => s.setOpen);
  const start = useRef<number | null>(null);
  return (
    <button
      type="button"
      aria-label="Ouvrir le Centre de contrôle"
      data-testid="control-center-handle"
      onPointerDown={(event) => {
        start.current = event.clientY;
      }}
      onPointerMove={(event) => {
        if (start.current !== null && event.clientY - start.current > 24) {
          start.current = null;
          setOpen(true);
        }
      }}
      onClick={() => setOpen(true)}
      className="absolute top-0 right-0 z-20 h-full w-[38%] touch-none outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
    />
  );
}
