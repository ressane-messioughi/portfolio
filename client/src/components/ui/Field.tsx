import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "./cn";

const controlBase =
  "w-full rounded-[7px] bg-white/[0.055] px-3 text-[13.5px] text-white placeholder:text-white/30 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.14)] outline-none transition-shadow duration-150 focus-visible:outline-none focus:shadow-[0_0_0_3.5px_rgb(10_132_255/0.55),inset_0_0_0_0.5px_rgb(10_132_255/0.8)] disabled:opacity-60 aria-[invalid=true]:shadow-[0_0_0_1.5px_rgb(255_95_87/0.85)]";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(controlBase, "h-9", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return (
    <textarea ref={ref} className={cn(controlBase, "min-h-24 resize-y py-2 leading-relaxed", className)} {...rest} />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(controlBase, "h-9 appearance-none bg-no-repeat pr-8", className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23ffffff99' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        backgroundPosition: "right 10px center",
      }}
      {...rest}
    >
      {children}
    </select>
  );
});

type FieldProps = {
  label: string;
  error?: string;
  hint?: ReactNode;
  className?: string;
  /** Reçoit l'id à poser sur le contrôle et les attributs ARIA d'erreur. */
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
};

export function Field({ label, error, hint, className, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[12.5px] font-medium text-white/70">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error || hint ? messageId : undefined,
      })}
      {error ? (
        <p id={messageId} role="alert" className="text-[12px] text-[#ff8a84]">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-[12px] text-white/60">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
