import type { ReactNode } from "react";
import { cn } from "@/components/ui";

/** Liste groupée façon Réglages Système : titre facultatif, cadre arrondi, séparateurs fins. */
export function SettingsGroup({
  title,
  footer,
  children,
  className,
  testId,
}: {
  title?: string;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={cn("mb-6", className)} data-testid={testId}>
      {title && <h2 className="mb-1.5 px-1 text-[13px] font-semibold text-white/85">{title}</h2>}
      <div className="divide-y divide-white/[0.07] rounded-[10px] bg-white/[0.045] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.07)]">
        {children}
      </div>
      {footer && <p className="mt-1.5 px-1 text-[11.5px] leading-snug text-white/60">{footer}</p>}
    </section>
  );
}

/** Ligne d'un groupe : libellé (et description) à gauche, contrôle à droite. */
export function SettingsRow({
  label,
  description,
  children,
  className,
}: {
  label: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-[44px] items-center gap-4 px-3.5 py-2", className)}>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-white/90">{label}</div>
        {description && <div className="mt-0.5 text-[11.5px] leading-snug text-white/60">{description}</div>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
