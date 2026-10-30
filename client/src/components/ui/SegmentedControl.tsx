import { cn } from "./cn";

type Option<T extends string> = { value: T; label: string; testId?: string };

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  disabled,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex rounded-[7px] bg-white/[0.07] p-[2px] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)]",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onKeyDown={(event) => {
              // Groupe radio : flèches = option voisine (sélection et focus), comme un contrôle natif.
              const step =
                event.key === "ArrowRight" || event.key === "ArrowDown"
                  ? 1
                  : event.key === "ArrowLeft" || event.key === "ArrowUp"
                    ? -1
                    : 0;
              if (!step) return;
              event.preventDefault();
              const index = options.findIndex((o) => o.value === option.value);
              const next = options[(index + step + options.length) % options.length];
              onChange(next.value);
              const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=radio]");
              buttons?.[(index + step + options.length) % options.length]?.focus();
            }}
            disabled={disabled}
            data-testid={option.testId}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-[5px] px-3 py-[3px] text-[12.5px] font-medium transition-colors duration-150 disabled:opacity-50",
              active
                ? "bg-mac-segment text-white shadow-[0_1px_2px_rgb(0_0_0/0.3),inset_0_0.5px_0_rgb(255_255_255/0.15)]"
                : "text-white/75 hover:text-white",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
