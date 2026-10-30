import { forwardRef, type ReactNode } from "react";
import { cn } from "@/components/ui";

/**
 * Zone défilante d'une app (le texte y est sélectionnable). Région focalisable (tabIndex 0) pour pouvoir
 * défiler au clavier même sans élément interactif à l'intérieur (WCAG 2.1.1, règle axe scrollable-region-focusable).
 */
export const AppScroll = forwardRef<HTMLDivElement, { children: ReactNode; className?: string; label?: string }>(
  function AppScroll({ children, className, label = "Contenu" }, ref) {
    return (
      <div
        ref={ref}
        role="region"
        aria-label={label}
        tabIndex={0}
        className={cn(
          "absolute inset-0 overflow-y-auto overscroll-contain outline-none select-text focus-visible:shadow-[inset_0_0_0_3px_rgb(10_132_255/0.7)]",
          className,
        )}
      >
        {children}
      </div>
    );
  },
);
