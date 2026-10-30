import { useSettingsStore } from "@/store/settings";

export type SkullZoneId = "shoulder" | "arm" | "elbow" | "forearm" | "wrist" | "carpals" | "metacarpals" | "fingers";
export type SkullZone = {
  id: SkullZoneId;
  label: string;
  text: string;
  bones: number | null;
  muscles: number | null;
  fibonacci: string;
};
export type SkullSettings = { title: string; intro: string; disclaimer: string; zones: SkullZone[] };

/** Ordre anatomique, de l'épaule aux doigts. */
export const ZONE_ORDER: SkullZoneId[] = [
  "shoulder",
  "arm",
  "elbow",
  "forearm",
  "wrist",
  "carpals",
  "metacarpals",
  "fingers",
];
export const JOINTS: SkullZoneId[] = ["shoulder", "elbow", "wrist"];

/** Défauts CONTENT §15 (muscles non renseignés : aucun chiffre inventé). */
export const DEFAULT_SKULL: SkullSettings = {
  title: "Le bras et la main",
  intro: "Du bras aux doigts, les os suivent la suite de Fibonacci : 1, 2, 3, 5, 8.",
  disclaimer: "Représentation pédagogique stylisée",
  zones: [
    { id: "shoulder", label: "Épaule", text: "", bones: null, muscles: null, fibonacci: "articulation" },
    { id: "arm", label: "Bras", text: "Un seul os : l'humérus.", bones: 1, muscles: null, fibonacci: "1 os" },
    { id: "elbow", label: "Coude", text: "", bones: null, muscles: null, fibonacci: "articulation" },
    {
      id: "forearm",
      label: "Avant-bras",
      text: "Deux os : le radius et l'ulna.",
      bones: 2,
      muscles: null,
      fibonacci: "2 os",
    },
    { id: "wrist", label: "Poignet", text: "", bones: null, muscles: null, fibonacci: "articulation" },
    {
      id: "carpals",
      label: "Carpe",
      text: "Huit petits os en deux rangées.",
      bones: 8,
      muscles: null,
      fibonacci: "8 os",
    },
    {
      id: "metacarpals",
      label: "Métacarpe",
      text: "Cinq os, un par doigt.",
      bones: 5,
      muscles: null,
      fibonacci: "5 os, 5 doigts",
    },
    {
      id: "fingers",
      label: "Doigts",
      text: "Quatorze phalanges.",
      bones: 14,
      muscles: null,
      fibonacci: "3 phalanges par doigt (2 pour le pouce)",
    },
  ],
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** `settings.skull` (API v1.11) complété par les défauts ; tolère un serveur antérieur. */
export function useSkullSettings(): SkullSettings {
  const raw = useSettingsStore((s) => (s.settings as unknown as Record<string, unknown>).skull);
  if (!isRecord(raw)) return DEFAULT_SKULL;
  const zones = Array.isArray(raw.zones) ? (raw.zones as SkullZone[]) : DEFAULT_SKULL.zones;
  return {
    title: typeof raw.title === "string" && raw.title ? raw.title : DEFAULT_SKULL.title,
    intro: typeof raw.intro === "string" ? raw.intro : DEFAULT_SKULL.intro,
    disclaimer: typeof raw.disclaimer === "string" && raw.disclaimer ? raw.disclaimer : DEFAULT_SKULL.disclaimer,
    zones: [...zones].sort((a, b) => ZONE_ORDER.indexOf(a.id) - ZONE_ORDER.indexOf(b.id)),
  };
}
