import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";
import { Spinner } from "./Spinner";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
};

const variants: Record<Variant, string> = {
  primary:
    "bg-mac-accent text-white shadow-[inset_0_0.5px_0_rgb(255_255_255/0.3),0_0.5px_1px_rgb(0_0_0/0.4)] hover:brightness-110 active:brightness-95",
  secondary:
    "bg-mac-button text-white/90 shadow-[inset_0_0.5px_0_rgb(255_255_255/0.18),0_0.5px_1px_rgb(0_0_0/0.4)] hover:brightness-110 active:brightness-95",
  ghost: "text-white/75 hover:bg-white/10 hover:text-white active:bg-white/15",
  // Rouge assombri : texte blanc ≥ 4.5:1 (blanc littéral, le jeton `white` s'inverse en thème clair).
  danger: "bg-[#d93036] text-[#fff] hover:bg-[#c92a30] active:bg-[#b5252a]",
};

const sizes: Record<Size, string> = {
  sm: "h-[26px] px-2.5 text-[12.5px] gap-1.5 rounded-[6px]",
  md: "h-[30px] px-3.5 text-[13px] gap-2 rounded-[7px]",
  lg: "h-9 px-5 text-sm gap-2 rounded-[9px]",
};

const baseClasses =
  "inline-flex shrink-0 select-none items-center justify-center font-medium whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50";

export function buttonClasses(variant: Variant = "secondary", size: Size = "md", className?: string): string {
  return cn(baseClasses, variants[variant], sizes[size], className);
}

/** Lien stylé comme un bouton (liens externes : nouvel onglet sécurisé). */
export function LinkButton({
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  external = true,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size; icon?: ReactNode; external?: boolean }) {
  return (
    <a
      className={buttonClasses(variant, size, className)}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      {...rest}
    >
      {icon}
      {children}
    </a>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    loading = false,
    icon,
    className,
    children,
    disabled,
    type = "button",
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {loading ? <Spinner size={14} /> : icon}
      {children}
    </button>
  );
});
