// CV — docs/CONTENT.md §4 (v1.6), contenu exact du CV fourni. Aucun numéro de téléphone ; e-mail non affiché.
import { cvSkills, skillGroups } from "./skills";

export type CvBullet = { name: string; text: string; stack: string[] };

export type CvEntry = {
  title: string;
  org: string;
  location?: string;
  start?: string;
  end?: string;
  description?: string;
  bullets?: CvBullet[];
};

export const cv = {
  name: "Ressane Messioughi",
  title: "Développeur Web Junior",
  location: "Lyon",
  links: {
    github: "https://github.com/ressane-messioughi",
    linkedin: "https://linkedin.com/in/ressane-messioughi",
    website: "https://ressane.fr",
  },
  profile:
    "Développeur Web junior spécialisé dans l'écosystème JavaScript (React, Node.JS, Express). Passionné par la conception d'interfaces modernes et d'API REST performantes, je recherche une opportunité pour mettre à profit mes compétences au sein d'une équipe agile.",
  experiences: [
    {
      title: "Développeur Web",
      org: "La Plateforme",
      location: "Lyon",
      start: "2025",
      end: "2026",
      description:
        "Conception et développement Frontend & Backend, collaboration avec plusieurs équipes sur des projets variés.",
      bullets: [
        {
          name: "BookFoot",
          text: "Développement d'une plateforme de réservation pour un club sportif de football.",
          stack: ["React", "Tailwind CSS", "API REST", "NodeJS", "Express", "MySQL"],
        },
        {
          name: "MediaTech",
          text: "Développement d'une médiathèque numérique (films, livres, jeux).",
          stack: ["PHP", "MySQL", "CSS", "HTML"],
        },
        {
          name: "MarsAi",
          text: "Développement d'une plateforme de concours de court métrage pour la ville de Marseille.",
          stack: ["React", "Tailwind CSS", "API REST", "NodeJS", "Express", "MySQL"],
        },
      ],
    },
    {
      title: "Freelance",
      org: "MR.WEB",
      location: "Lyon",
      start: "2026",
      description: "Agence Web — Création de site vitrine, SaaS, boutique e-commerce.",
    },
  ] as CvEntry[],
  education: [
    { title: "Titre RNCP niveau 5 Développeur Web & Web mobile", org: "La Plateforme" },
    { title: "Bac Professionnel Système Électronique et Numérique", org: "Lycée Professionnel Jacques de Flesselles" },
  ] as CvEntry[],
  skills: cvSkills,
  skillGroups,
  languages: ["Français", "Anglais"],
  projects: [
    {
      name: "Devproject",
      text: "Plateforme de gestion de projet collaboratif pour développeur informatique.",
      stack: ["React", "Express", "Node.JS", "Tailwind CSS", "Socket.IO", "Docker", "Nginx", "Vitest"],
    },
    {
      name: "ATSme",
      text: "Plateforme de création de CV au format ATS avec analyse et comparaison.",
      stack: ["React", "Three.JS", "Express", "Node.JS", "Tailwind CSS", "Nginx", "PM2", "Vitest"],
    },
  ] as CvBullet[],
  interests: ["Football", "Jeux Vidéo", "Informatique", "Cinéma"],
  /** PDF par défaut ; l'app lit settings.cvUrl (API §6 bis), remplaçable depuis l'admin. */
  pdf: "/assets/CV-MESSIOUGHI-RESSANE.pdf",
  fileName: "CV-MESSIOUGHI-RESSANE.pdf",
};
