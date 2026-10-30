import type { CSSProperties } from "react";
import { techStyle } from "@/lib/techIcons";
import { cn } from "./cn";
import { TechGlyph } from "./TechGlyph";

/** Badge de techno : logo et couleur de la marque (simple-icons), texte AA en thème sombre et clair. */
export function TechBadge({
  name,
  prefix = "",
  className,
  icon = true,
}: {
  name: string;
  prefix?: string;
  className?: string;
  icon?: boolean;
}) {
  const style = techStyle(name);
  const vars = {
    "--tech-fg": style.dark.fg,
    "--tech-icon": style.dark.icon,
    "--tech-bg": style.dark.bg,
    "--tech-fg-light": style.light.fg,
    "--tech-icon-light": style.light.icon,
    "--tech-bg-light": style.light.bg,
  } as CSSProperties;
  return (
    <span
      data-tech={name}
      data-tech-known={style.known ? "true" : "false"}
      style={vars}
      className={cn(
        "tech-badge inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] leading-[1.35] font-medium whitespace-nowrap",
        className,
      )}
    >
      {icon && <TechGlyph glyph={style.glyph} color="var(--tech-icon-current)" size={11} />}
      {prefix}
      {name}
    </span>
  );
}
