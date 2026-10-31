import { apiFetch } from "@/lib/api";

export type Relation = "colleague" | "manager" | "client" | "trainer" | "other";

/** API §6 quattuordecies : vue publique (approuvées, jamais d'e-mail). */
export type PublicRecommendation = {
  id: number;
  name: string;
  role: string;
  relation: Relation;
  text: string;
  rating: number | null;
  linkedinUrl: string | null;
  featured: boolean;
  order: number;
  approvedAt: string | null;
};

export type RecommendationInput = {
  name: string;
  role: string;
  relation: Relation;
  text: string;
  rating: number;
  linkedinUrl?: string;
  email?: string;
  publishConsent: true;
  /** Pot de miel : toujours envoyé, vide pour un humain. */
  website: string;
};

export const RECOMMENDATIONS_PATH = "/api/recommendations";

export const RELATION_LABELS: Record<Relation, string> = {
  colleague: "Collègue",
  manager: "Manager",
  client: "Client",
  trainer: "Formateur",
  other: "Autre",
};

export async function sendRecommendation(input: RecommendationInput): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(RECOMMENDATIONS_PATH, { method: "POST", body: input, auth: false });
}

/** R-49 côté client (le serveur fait foi) : https, sans identifiants ni port, hôte linkedin.com ou sous-domaine. */
export function isLinkedinUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !host.includes("xn--") &&
      (host === "linkedin.com" || host.endsWith(".linkedin.com"))
    );
  } catch {
    return false;
  }
}
