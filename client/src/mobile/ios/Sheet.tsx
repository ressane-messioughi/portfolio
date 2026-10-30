import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, m, useAnimationControls, type PanInfo } from "framer-motion";
import { X } from "lucide-react";
import { useMotionPreset } from "@/animations";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

export type SheetDetent = "medium" | "large";

/** Part de la feuille masquée sous l'écran en détente « medium » (la feuille fait la hauteur « large »). */
const MEDIUM_OFFSET = "48%";
/** Glissé vers le bas (px) ou vitesse (px/s) au-delà desquels la feuille descend d'un cran ou se ferme. */
const DISMISS_DISTANCE = 110;
const FLING_SPEED = 550;

function SheetPanel({
  title,
  onClose,
  initialDetent,
  children,
  testId,
}: {
  title: string;
  onClose: () => void;
  initialDetent: SheetDetent;
  children: ReactNode;
  testId: string;
}) {
  const preset = useMotionPreset("iosSheet");
  const reduced = usePrefersReducedMotion();
  const controls = useAnimationControls();
  const [detent, setDetent] = useState<SheetDetent>(initialDetent);
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(panel, { onEscape: onClose });

  // Toute détente (ouverture, glissé, double-tap sur la poignée) passe par l'animation de transform uniquement.
  useEffect(() => {
    void controls.start({ y: detent === "medium" ? MEDIUM_OFFSET : 0 }, preset.transition);
  }, [controls, detent, preset.transition]);

  const onDragEnd = (_event: unknown, info: PanInfo) => {
    const down = info.offset.y > DISMISS_DISTANCE || info.velocity.y > FLING_SPEED;
    const up = info.offset.y < -DISMISS_DISTANCE / 2 || info.velocity.y < -FLING_SPEED;
    if (down) {
      if (detent === "large" && info.velocity.y < FLING_SPEED * 2) setDetent("medium");
      else onClose();
      return;
    }
    if (up) setDetent("large");
    // Même détente : retour à sa position.
    void controls.start({ y: detent === "medium" ? MEDIUM_OFFSET : 0 }, preset.transition);
  };

  return (
    <m.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      data-detent={detent}
      initial={preset.initial}
      animate={controls}
      exit={preset.exit}
      drag={reduced ? false : "y"}
      dragDirectionLock
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.08, bottom: 0.9 }}
      onDragEnd={onDragEnd}
      className="absolute inset-x-0 bottom-0 z-50 flex h-[calc(100%-max(54px,env(safe-area-inset-top))-10px)] flex-col rounded-t-[12px] bg-[var(--ios-elevated)] text-[var(--ios-label)] shadow-[0_-4px_30px_rgb(0_0_0/0.3)]"
    >
      {/* Poignée : glisser, ou toucher pour alterner medium / large (accessible au clavier). */}
      <button
        type="button"
        onClick={() => setDetent(detent === "medium" ? "large" : "medium")}
        aria-label={detent === "medium" ? "Agrandir la feuille" : "Réduire la feuille"}
        data-testid={`${testId}-grabber`}
        className="mx-auto mt-[5px] flex h-[20px] w-16 shrink-0 cursor-grab items-start justify-center outline-none focus-visible:outline-2 focus-visible:outline-[var(--ios-blue)]"
        style={{ minHeight: 20 }}
      >
        <span className="h-[5px] w-9 rounded-full bg-[var(--ios-tertiary)]" />
      </button>
      <header className="flex shrink-0 items-center justify-between px-4 pb-2">
        <h2 className="text-[20px] leading-[25px] font-bold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          data-testid={`${testId}-close`}
          className="grid h-[30px] w-[30px] place-items-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-secondary)] outline-none focus-visible:outline-2 focus-visible:outline-[var(--ios-blue)]"
        >
          <X size={16} strokeWidth={2.8} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2">{children}</div>
    </m.div>
  );
}

/**
 * Feuille iOS (sheet) : détentes medium / large, poignée, glissé vers le bas pour réduire puis fermer, fond assombri
 * (toucher = fermer), Échap. Rendue en absolu dans l'écran parent (`relative`). Animations : preset `iosSheet`.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  initialDetent = "medium",
  testId = "ios-sheet",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  initialDetent?: SheetDetent;
  testId?: string;
}) {
  const fade = useMotionPreset("fade");
  return (
    <AnimatePresence>
      {open && (
        <m.div key="backdrop" {...fade} className="absolute inset-0 z-40 bg-[rgb(0_0_0/0.4)]" onClick={onClose} />
      )}
      {open && (
        <SheetPanel key="sheet" title={title} onClose={onClose} initialDetent={initialDetent} testId={testId}>
          {children}
        </SheetPanel>
      )}
    </AnimatePresence>
  );
}
