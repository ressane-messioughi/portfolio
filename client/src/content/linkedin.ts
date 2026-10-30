// Page LinkedIn de Safari — valeurs par défaut (docs/CONTENT.md §12, v1.9), pré-remplies depuis le CV (§4).
import type { LinkedinProfile } from "@/api/types";
import { cv } from "./cv";

const bullets = (cv.experiences[0].bullets ?? []).map((b) => `• ${b.name} — ${b.text}`).join("\n");

export const DEFAULT_LINKEDIN: LinkedinProfile = {
  vanity: "ressane-messioughi",
  name: "Ressane Messioughi",
  headline: "Développeur Web Junior · React · Node.js · Express",
  location: "Lyon, Auvergne-Rhône-Alpes, France",
  connections: null,
  about: cv.profile,
  bannerUrl: null,
  photoUrl: null,
  experiences: [
    {
      title: "Développeur Web",
      company: "La Plateforme",
      location: "Lyon",
      start: "2025",
      end: "2026",
      description: `${cv.experiences[0].description ?? ""}\n${bullets}`,
    },
    {
      title: "Freelance",
      company: "MR.WEB",
      location: "Lyon",
      start: "2026",
      end: null,
      description: "Agence Web — Création de site vitrine, SaaS, boutique e-commerce.",
    },
  ],
  education: cv.education.map((entry) => ({
    school: entry.org,
    degree: entry.title,
    start: null,
    end: null,
    description: "",
  })),
  skills: [...cv.skills],
  recommendations: [],
  showBadge: true,
};

/** URL publique du profil. */
export const linkedinUrl = (vanity: string) => `https://www.linkedin.com/in/${vanity}`;
