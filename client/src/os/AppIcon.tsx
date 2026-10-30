import { cn } from "@/components/ui";
import type { AppDefinition } from "@/apps/registry";

/** Icône d'app (squircle SVG dans public/icons). */
export function AppIcon({ app, size, className }: { app: AppDefinition; size?: number; className?: string }) {
  return (
    <img
      src={app.icon}
      alt=""
      draggable={false}
      width={size}
      height={size}
      className={cn("pointer-events-none block select-none drop-shadow-[0_6px_10px_rgb(0_0_0/0.35)]", className)}
    />
  );
}
