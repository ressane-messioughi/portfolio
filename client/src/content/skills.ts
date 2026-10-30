// Compétences — docs/CONTENT.md §2 (v1.6 : liste exacte du CV, sans niveaux).

export type SkillGroup = { id: string; label: string; items: string[] };

/** Liste brute du CV, dans l'ordre. */
export const cvSkills = [
  "JavaScript",
  "TypeScript",
  "Express",
  "React",
  "Vue.JS",
  "Tailwind",
  "PHP",
  "Symfony",
  "Agile",
  "Git/GitHub",
  "API REST",
  "Postman",
  "Socket",
  "HTML/CSS",
  "Docker",
  "Vitest",
  "Jest",
  "POO",
  "Figma",
  "Python",
  "SQL",
  "NoSQL",
  "NodeJS",
  "CLI",
  "Linux",
  "LLM",
  "Claude",
  "Ollama",
  "Spring boot",
  "CI/CD",
];

/** Regroupement d'affichage (mêmes éléments, aucun ajout). */
export const skillGroups: SkillGroup[] = [
  { id: "languages", label: "Langages", items: ["JavaScript", "TypeScript", "PHP", "Python", "HTML/CSS", "SQL"] },
  { id: "front", label: "Front", items: ["React", "Vue.JS", "Tailwind"] },
  { id: "back", label: "Back", items: ["NodeJS", "Express", "Symfony", "Spring boot", "API REST", "Socket"] },
  { id: "data", label: "Données", items: ["SQL", "NoSQL"] },
  { id: "tests", label: "Tests", items: ["Vitest", "Jest"] },
  { id: "devops", label: "DevOps / Système", items: ["Docker", "CI/CD", "Linux", "CLI", "Git/GitHub"] },
  { id: "ai", label: "IA", items: ["LLM", "Claude", "Ollama"] },
  { id: "methods", label: "Méthodes & outils", items: ["Agile", "POO", "Figma", "Postman"] },
];

/** Logos affichés dans PORTFOLIO-V2. */
export const technologies = [
  "Express.js",
  "React",
  "JavaScript",
  "Node.js",
  "PHP",
  "TypeScript",
  "Figma",
  "Postman",
  "Navicat",
  "HeidiSQL",
  "GitHub",
  "Git",
];
