import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** Titre de groupe d'une barre latérale (Finder : « Favoris », « Tags »…). */
export function SidebarHeading({ children }: { children: ReactNode }) {
  return <p className="mt-3 mb-0.5 px-2 text-[11px] font-semibold text-white/60 first:mt-0">{children}</p>;
}

/** Élément de barre latérale façon Finder : icône colorée, sélection gris clair (bleu si `accent`). */
export function SidebarItem({
  icon,
  label,
  active,
  onClick,
  count,
  testId,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  count?: number;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      data-testid={testId}
      className={cn(
        "flex h-[26px] w-full items-center gap-2 rounded-[6px] px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
        active ? "bg-white/[0.13] text-white" : "text-white/85 hover:bg-white/[0.06]",
      )}
    >
      <span className="grid w-4 shrink-0 place-items-center">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {count !== undefined && <span className="text-[11.5px] text-white/60 tabular-nums">{count}</span>}
    </button>
  );
}
