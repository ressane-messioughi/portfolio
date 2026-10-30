import { useEffect, useRef } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Lock } from "lucide-react";
import { useMotionPreset } from "@/animations";
import { profile } from "@/content/profile";
import { useClock } from "@/hooks/useClock";
import { useLockStore } from "@/store/lock";
import { Avatar } from "@/apps/shared/Avatar";

const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function LockPanel() {
  const unlock = useLockStore((s) => s.unlock);
  const now = useClock();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = () => unlock();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [unlock]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={unlock}
      aria-label="Écran verrouillé : cliquer ou appuyer sur une touche pour déverrouiller"
      data-testid="lock-screen"
      className="flex h-full w-full flex-col items-center bg-black/35 pt-[12vh] text-white backdrop-blur-2xl outline-none"
    >
      <span className="text-[17px] font-medium capitalize opacity-90">{day.format(now)}</span>
      <span className="text-[96px] leading-none font-semibold tracking-tight tabular-nums">{time.format(now)}</span>
      <span className="mt-auto mb-[12vh] flex flex-col items-center gap-2">
        <Avatar size={64} />
        <span className="text-[14px] font-semibold">{profile.name}</span>
        <span className="flex items-center gap-1.5 text-[12px] text-white/80">
          <Lock size={12} aria-hidden="true" /> Cliquez ou appuyez sur une touche
        </span>
      </span>
    </button>
  );
}

/** Écran verrouillé décoratif façon macOS (sans mot de passe). */
export function LockScreen() {
  const locked = useLockStore((s) => s.locked);
  const fade = useMotionPreset("fade");
  return (
    <AnimatePresence>
      {locked && (
        <m.div
          {...fade}
          className="fixed inset-0 z-[9900]"
          role="dialog"
          aria-modal="true"
          aria-label="Écran verrouillé"
        >
          <LockPanel />
        </m.div>
      )}
    </AnimatePresence>
  );
}
