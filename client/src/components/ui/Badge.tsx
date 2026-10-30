import type { ReactNode } from "react";
import { cn } from "./cn";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "violet" | "rose";

const tones: Record<Tone, string> = {
  neutral: "bg-white/10 text-white/75",
  accent: "bg-accent/20 text-accent-soft",
  success: "bg-available/15 text-[#4ade80]",
  warning: "bg-traffic-min/15 text-[#fcd34d]",
  danger: "bg-traffic-close/15 text-[#ff8a84]",
  violet: "bg-violet-500/20 text-violet-300",
  rose: "bg-rose/15 text-[#ff6b9a]",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export type { Tone as BadgeTone };
