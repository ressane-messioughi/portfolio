import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/components/ui";

/** Liste groupée en encart (style iOS « inset grouped ») : en-tête, cellules arrondies, pied facultatif. */
export function ListGroup({
  header,
  footer,
  children,
  testId,
  className,
}: {
  header?: string;
  footer?: ReactNode;
  children: ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <section className={cn("mx-4 mb-8", className)} data-testid={testId}>
      {header && (
        <h2 className="mb-1.5 px-4 text-[13px] leading-[18px] font-normal text-[var(--ios-secondary)] uppercase">
          {header}
        </h2>
      )}
      <ul className="overflow-hidden rounded-[10px] bg-[var(--ios-cell)]" role="list">
        {children}
      </ul>
      {footer && <p className="mt-1.5 px-4 text-[13px] leading-[18px] text-[var(--ios-secondary)]">{footer}</p>}
    </section>
  );
}

/** Pastille d'icône carrée arrondie (comme dans Réglages). */
export function RowIcon({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      className="grid h-[29px] w-[29px] shrink-0 place-items-center rounded-[7px] text-[#fff]"
      style={{ background: color }}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

/**
 * Cellule de liste : icône, titre, sous-titre, valeur à droite, chevron. Bouton si `onClick`, sinon contenu statique.
 * Séparateur iOS : trait fin décalé à gauche (après l'icône), absent sous la dernière cellule.
 */
export function ListRow({
  icon,
  title,
  subtitle,
  detail,
  onClick,
  chevron = !!onClick,
  destructive,
  testId,
  accessory,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  detail?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  testId?: string;
  accessory?: ReactNode;
}) {
  const content = (
    <>
      {icon}
      <span className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 border-b border-[var(--ios-separator)] py-[11px] pr-4 group-last/row:border-b-0">
        <span className="min-w-0 flex-1 text-left">
          <span
            className={cn(
              "block truncate text-[17px] leading-[22px]",
              destructive ? "text-[var(--ios-red)]" : "text-[var(--ios-label)]",
            )}
          >
            {title}
          </span>
          {subtitle && (
            <span className="block truncate text-[15px] leading-5 text-[var(--ios-secondary)]">{subtitle}</span>
          )}
        </span>
        {detail && <span className="shrink-0 text-[17px] text-[var(--ios-secondary)]">{detail}</span>}
        {accessory}
        {chevron && (
          <ChevronRight
            size={18}
            strokeWidth={2.6}
            className="shrink-0 text-[var(--ios-tertiary)]"
            aria-hidden="true"
          />
        )}
      </span>
    </>
  );
  const rowClass = "flex w-full items-center gap-3 pl-4 text-left";
  return (
    <li className="group/row">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          data-testid={testId}
          className={cn(
            rowClass,
            "outline-none active:bg-[var(--ios-cell-pressed)] focus-visible:bg-[var(--ios-cell-pressed)]",
          )}
        >
          {content}
        </button>
      ) : (
        <div className={rowClass} data-testid={testId}>
          {content}
        </div>
      )}
    </li>
  );
}
