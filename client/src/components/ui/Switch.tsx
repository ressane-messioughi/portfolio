import { cn } from "./cn";

type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  showLabel?: boolean;
  className?: string;
  "data-testid"?: string;
};

export function Switch({ checked, onChange, label, disabled, showLabel = false, className, ...rest }: SwitchProps) {
  return (
    <label className={cn("inline-flex items-center gap-2 select-none", disabled && "opacity-50", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={showLabel ? undefined : label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        data-testid={rest["data-testid"]}
        className={cn(
          "relative h-[20px] w-[34px] shrink-0 rounded-full shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.25)] transition-colors duration-200",
          checked ? "bg-mac-blue" : "bg-white/[0.16]",
        )}
      >
        <span
          className={cn(
            "absolute top-[2px] left-[2px] h-[16px] w-[16px] rounded-full bg-[#fff] shadow-[0_1px_2px_rgb(0_0_0/0.35),0_0_0_0.5px_rgb(0_0_0/0.1)] transition-transform duration-200",
            checked && "translate-x-[14px]",
          )}
        />
      </button>
      {showLabel && <span className="text-[13px] text-white/80">{label}</span>}
    </label>
  );
}
