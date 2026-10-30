import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";

export type GameStat = { label: string; value: number | string; testId?: string };

/** Barre d'outils d'un jeu : compteurs à gauche, actions à droite (style barre d'outils macOS). */
export function GameToolbar({ stats, children }: { stats: GameStat[]; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-mac-separator bg-mac-toolbar px-3 py-2">
      <dl className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {stats.map((stat) => (
          <div key={stat.label} className="flex items-baseline gap-1.5">
            <dt className="text-[11px] font-medium tracking-wide text-white/50 uppercase">{stat.label}</dt>
            <dd className="font-mono text-[13px] font-semibold text-white tabular-nums" data-testid={stat.testId}>
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="ml-auto flex items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Voile posé sur le plateau (pause, fin de partie, écran d'accueil). Le bouton reçoit le focus à l'apparition. */
export function GameOverlay({
  title,
  subtitle,
  actionLabel,
  onAction,
  testId,
  armDelay = 0,
}: {
  title: string;
  subtitle?: string;
  actionLabel: string;
  onAction: () => void;
  testId?: string;
  /** Délai (ms) avant que le bouton soit actif : une touche encore enfoncée en fin de partie ne relance rien. */
  armDelay?: number;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [armed, setArmed] = useState(armDelay <= 0);
  useEffect(() => {
    if (armDelay <= 0) return;
    const id = window.setTimeout(() => setArmed(true), armDelay);
    return () => window.clearTimeout(id);
  }, [armDelay]);
  useEffect(() => {
    if (armed) buttonRef.current?.focus({ preventScroll: true });
  }, [armed]);
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/55 p-4 text-center backdrop-blur-[2px]"
      data-testid={testId}
      data-armed={armed}
      onKeyDown={(event) => {
        if (event.repeat) event.preventDefault();
      }}
    >
      <p className="text-[20px] font-semibold tracking-tight text-[#fff]">{title}</p>
      {subtitle && <p className="max-w-[280px] text-[12.5px] leading-snug text-[#fff]/75">{subtitle}</p>}
      <Button ref={buttonRef} variant="primary" size="md" className="mt-2" onClick={onAction} disabled={!armed}>
        {actionLabel}
      </Button>
    </div>
  );
}

/** Région annoncée aux lecteurs d'écran (score, fin de partie). */
export function LiveRegion({ message }: { message: string }) {
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}

export function ToolbarButton({
  label,
  onClick,
  children,
  testId,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <Button variant="secondary" size="sm" title={label} onClick={onClick} data-testid={testId} disabled={disabled}>
      {children}
    </Button>
  );
}
