import type { ReactNode } from "react";

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 px-6 pt-5 pb-4">
      <div className="min-w-0">
        <h1 className="text-[20px] font-bold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[12.5px] text-white/60">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
