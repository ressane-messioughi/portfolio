import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** Barre d'outils sous la barre de titre (recherche, filtres, actions). */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-white/[0.07] px-4 py-2 select-none",
        className,
      )}
    >
      {children}
    </div>
  );
}
