import {
  Boxes,
  BrainCircuit,
  Code2,
  Database,
  DatabaseZap,
  RefreshCw,
  SquareTerminal,
  Users,
  Webhook,
} from "lucide-react";
import type { GenericGlyph, TechGlyph as Glyph } from "@/lib/techIcons";

const GENERIC: Record<GenericGlyph, typeof Code2> = {
  agile: Users,
  api: Webhook,
  oop: Boxes,
  database: Database,
  nosql: DatabaseZap,
  cli: SquareTerminal,
  llm: BrainCircuit,
  cicd: RefreshCw,
  code: Code2,
};

/** Logo de techno (tracé simple-icons) ou pictogramme générique ; décoratif (le nom est écrit à côté). */
export function TechGlyph({ glyph, size = 12, color }: { glyph: Glyph; size?: number; color: string }) {
  if (glyph.kind === "generic") {
    const Icon = GENERIC[glyph.name];
    return <Icon size={size} strokeWidth={2.2} aria-hidden="true" className="shrink-0" style={{ color }} />;
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
      style={{ color }}
    >
      <path d={glyph.path} />
    </svg>
  );
}
