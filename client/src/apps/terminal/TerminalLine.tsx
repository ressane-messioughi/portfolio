import type { CSSProperties, ReactNode } from "react";
import { TechGlyph } from "@/components/ui/TechGlyph";
import { externalLinkProps } from "@/lib/openUrl";
import { isKnownTech, techStyle } from "@/lib/techIcons";
import { parseLine, TERMINAL_COLORS } from "./colors";

/** Listes « A · B · C » : logo de la techno devant chaque élément reconnu (ex. commande `skills`). */
function withTechIcons(text: string): ReactNode {
  if (!text.includes(" · ")) return text;
  return text.split(/( · )/).map((part, index) => {
    const name = part.trim();
    if (part === " · " || !isKnownTech(name)) return part;
    const lead = part.slice(0, part.indexOf(name));
    return (
      <span key={index}>
        {lead}
        <span
          className="inline-flex translate-y-[1px] pr-1"
          style={{ "--c": techStyle(name).dark.icon } as CSSProperties}
        >
          <TechGlyph glyph={techStyle(name).glyph} size={11} color="var(--c)" />
        </span>
        {name}
      </span>
    );
  });
}

/** Une ligne de sortie : texte brut stylé (aucun innerHTML), espaces conservés (pre-wrap). */
export function TerminalLine({ line, raw = false }: { line: string; raw?: boolean }) {
  if (raw || line.length === 0) return <div className="min-h-[1.35em] whitespace-pre-wrap">{line}</div>;
  return (
    <div className="min-h-[1.35em] whitespace-pre-wrap">
      {parseLine(line).map((segment, index) => {
        const style =
          segment.style === "bold"
            ? { fontWeight: 700 }
            : segment.style
              ? { color: TERMINAL_COLORS[segment.style] }
              : undefined;
        return segment.href ? (
          <a
            key={index}
            {...externalLinkProps(segment.href, segment.text)}
            className="underline decoration-white/40 underline-offset-2 hover:decoration-white"
            style={style}
          >
            {segment.text}
          </a>
        ) : (
          <span key={index} style={style}>
            {withTechIcons(segment.text)}
          </span>
        );
      })}
    </div>
  );
}
