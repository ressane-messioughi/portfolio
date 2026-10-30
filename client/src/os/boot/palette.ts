import type { BootColor } from "@/api/types";

/** Palette VGA 16 couleurs (texte clair sur fond noir). */
export const BOOT_PALETTE: Record<BootColor, string> = {
  default: "#c4c4c4",
  gray: "#8a8a8a",
  white: "#ffffff",
  green: "#55ff55",
  yellow: "#ffff55",
  red: "#ff5555",
  cyan: "#55ffff",
  blue: "#6f6fff",
  magenta: "#ff55ff",
};
