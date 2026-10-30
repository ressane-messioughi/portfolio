import { useCallback, useState, type ReactNode } from "react";
import { m, useTransform } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { cn } from "@/components/ui";
import { registerDockIcon } from "../dockRegistry";
import { useDockSlot } from "./useDockMagnify";

type DockItemProps = {
  /** Clé du registre de positions (animation de réduction) et du grossissement. */
  registryKey: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  running?: boolean;
  /** Fait rebondir l'icône au clic (lancement d'une app non ouverte). */
  bounceOnClick?: boolean;
  testId: string;
  indicatorTestId?: string;
  ariaLabel?: string;
  /** Pastille rouge de non-lus (0 ou absent : masquée). */
  badge?: number;
  /** Intention d'ouvrir (survol, focus, appui) : préchargement du chunk de l'app. */
  onIntent?: () => void;
  /** Pile (dossier du Dock) : état ouvert, annoncé par `aria-expanded`. */
  expanded?: boolean;
};

/**
 * Élément du Dock. Grossissement, décalage et élévation de l'info-bulle sont des MotionValues (transform
 * uniquement, aucun rendu React au survol) ; rebond au lancement ; point lumineux si l'app est ouverte.
 */
export function DockItem({
  registryKey,
  label,
  icon,
  onClick,
  running = false,
  bounceOnClick = false,
  testId,
  indicatorTestId,
  ariaLabel,
  badge = 0,
  onIntent,
  expanded,
}: DockItemProps) {
  const bounce = useMotionPreset("dockBounce");
  const [bounceKey, setBounceKey] = useState(0);
  const { attach, scale, x, lift, iconSize, position } = useDockSlot(registryKey);
  const vertical = position !== "bottom";
  // Info-bulle : au-dessus (Dock en bas), à droite (Dock à gauche), à gauche (Dock à droite).
  const tipLift = useTransform(lift, (v) => (position === "left" ? -v : v));
  const setButtonRef = useCallback(
    (node: HTMLButtonElement | null) => registerDockIcon(registryKey, node),
    [registryKey],
  );
  const label_ =
    badge > 0
      ? `${ariaLabel ?? label}, ${badge} nouvelle${badge > 1 ? "s" : ""} publication${badge > 1 ? "s" : ""}`
      : (ariaLabel ?? label);

  return (
    <m.div
      ref={attach}
      style={vertical ? { y: x, height: iconSize } : { x: x, width: iconSize }}
      className={cn(
        "group/dock relative flex shrink-0 items-center",
        vertical ? (position === "left" ? "flex-row" : "flex-row-reverse") : "flex-col",
      )}
    >
      <m.span
        aria-hidden="true"
        style={vertical ? { x: tipLift } : { y: lift }}
        className={cn(
          "pointer-events-none absolute z-10",
          position === "bottom" && "-top-[40px]",
          position === "left" && "left-full ml-3",
          position === "right" && "right-full mr-3",
        )}
      >
        <span className="relative block rounded-[7px] bg-[#2b2b2d]/90 px-2.5 py-[3px] text-[13px] whitespace-nowrap text-white/95 opacity-0 shadow-[0_0_0_0.5px_rgb(0_0_0/0.6),inset_0_0_0_0.5px_rgb(255_255_255/0.15),0_4px_12px_rgb(0_0_0/0.35)] transition-opacity duration-100 group-hover/dock:opacity-100 group-has-[:focus-visible]/dock:opacity-100">
          {label}
          <span
            className={cn(
              "absolute h-2 w-2 rotate-45 bg-[#2b2b2d]/90",
              position === "bottom" && "-bottom-[4px] left-1/2 -translate-x-1/2",
              position === "left" && "top-1/2 -left-[4px] -translate-y-1/2",
              position === "right" && "top-1/2 -right-[4px] -translate-y-1/2",
            )}
          />
        </span>
      </m.span>
      <m.button
        ref={setButtonRef}
        type="button"
        data-dock-button=""
        onClick={() => {
          if (bounceOnClick) setBounceKey((k) => k + 1);
          onClick();
        }}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        onPointerDown={onIntent}
        aria-label={label_}
        aria-expanded={expanded}
        aria-haspopup={expanded === undefined ? undefined : "dialog"}
        data-testid={testId}
        data-open={running ? "true" : "false"}
        style={{
          scale: scale,
          width: iconSize,
          height: iconSize,
          originX: position === "left" ? 0 : position === "right" ? 1 : 0.5,
          originY: position === "bottom" ? 1 : 0.5,
        }}
        className="relative flex items-end justify-center rounded-[14px] outline-none will-change-transform focus-visible:outline-none"
      >
        <m.span
          key={bounceKey}
          className="relative block h-full w-full rounded-[14px] group-has-[:focus-visible]/dock:ring-[3px] group-has-[:focus-visible]/dock:ring-mac-blue/80"
          initial={{ y: 0 }}
          animate={bounceKey > 0 ? bounce.animate : { y: 0 }}
          transition={bounce.transition}
        >
          {icon}
          {badge > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-[3px] -right-[3px] grid h-[20px] min-w-[20px] place-items-center rounded-full bg-[#ff3b30] px-1.5 text-[11.5px] font-semibold text-white shadow-[0_1px_3px_rgb(0_0_0/0.4)]"
              data-testid={`${testId}-badge`}
            >
              {badge > 99 ? "99+" : badge}
            </span>
          )}
        </m.span>
      </m.button>
      <span
        aria-hidden="true"
        data-testid={indicatorTestId}
        className={cn(
          "absolute h-[4px] w-[4px] rounded-full bg-white/85 transition-opacity duration-200",
          position === "bottom" && "-bottom-[4px]",
          position === "left" && "-left-[4px]",
          position === "right" && "-right-[4px]",
          running ? "opacity-100" : "opacity-0",
        )}
      />
    </m.div>
  );
}

/** Séparateur vertical : suit le décalage des icônes sans grossir. */
export function DockSeparator({ id }: { id: string }) {
  const { attach, x, iconSize, position } = useDockSlot(`separator-${id}`, false);
  const vertical = position !== "bottom";
  return (
    <m.div
      ref={attach}
      aria-hidden="true"
      style={vertical ? { y: x, width: iconSize * 0.8 } : { x: x, height: iconSize * 0.8 }}
      className={cn("shrink-0 bg-white/25", vertical ? "my-[6px] h-px self-center" : "mx-[6px] mb-[6px] w-px self-end")}
    />
  );
}
