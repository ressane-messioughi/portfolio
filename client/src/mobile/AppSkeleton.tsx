/** Squelette d'app iOS (lignes grises statiques) pendant le chargement du chunk : aucun calcul, aucune animation. */
export function AppSkeleton() {
  return (
    <div
      role="status"
      aria-label="Chargement…"
      className="flex h-full flex-col gap-3 px-4 pt-4"
      data-testid="mobile-app-skeleton"
    >
      {[0, 1, 2, 3, 4, 5].map((row) => (
        <div key={row} className="flex items-center gap-3" aria-hidden="true">
          <span className="h-11 w-11 shrink-0 rounded-[10px] bg-white/[0.08]" />
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="h-3 w-3/5 rounded-full bg-white/[0.1]" />
            <span className="h-3 w-2/5 rounded-full bg-white/[0.06]" />
          </span>
        </div>
      ))}
    </div>
  );
}
