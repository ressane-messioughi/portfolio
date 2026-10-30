// Contenu statique — docs/CONTENT.md §1 et §6 (v1.6 : titre et liens repris du CV).
// E-mail destinataire volontairement absent : le contact passe par le formulaire.

export type SocialLink = {
  id: "linkedin" | "github" | "discord";
  label: string;
  url: string;
};
export type Expertise = {
  title: string;
  description?: string;
  primary?: boolean;
};
export type FaqEntry = { question: string; answer: string };

export const profile = {
  name: "Ressane Messioughi",
  firstName: "Ressane",
  lastName: "Messioughi",
  title: "Développeur Web Junior",
  location: "Lyon",
  subtitle: "Développeur Fullstack React.JS · Node.JS · Bases de données",
  available: true,
  availabilityLabel: "Disponible",
  domain: "https://ressane.fr/",
  avatar: "/assets/avatar.webp",
  avatarFallback: "/assets/avatar.png",
  avatarConstruction: "/assets/avatar-construction.webp",
  bio: "Je conçois des applications web de bout en bout : interfaces React rapides et soignées, API Node.js sécurisées, bases de données solides. De l'idée jusqu'à la mise en production sur serveur, je livre des solutions fiables, maintenables et pensées pour vos utilisateurs. En entreprise comme en freelance, une même exigence : du code propre, des délais tenus et des résultats concrets.",
  expertise: [
    {
      title: "Développement web",
      description: "Rôle principal",
      primary: true,
    },
    { title: "Cybersécurité" },
    { title: "Réseau" },
  ] satisfies Expertise[],
  socials: [
    {
      id: "linkedin",
      label: "LinkedIn",
      url: "https://linkedin.com/in/ressane-messioughi",
    },
    {
      id: "github",
      label: "GitHub",
      url: "https://github.com/ressane-messioughi",
    },
    { id: "discord", label: "Discord", url: "https://discord.gg/945MSs9n8a" },
  ] satisfies SocialLink[],
  codeSnippet: `const dev = {
  nom: "Ressane Messioughi",
  role: "Développeur FullStack",
  stack: ["React", "Node.js", "Express", "SQL"],
  disponible: true,
};

while (dev.disponible) {
  dev.coder("votre projet");
}`,
  faq: [
    {
      question: "Quels sont tes services ?",
      answer:
        "Je conçois des projets web de A à Z : des interfaces modernes et fluides, des back-ends solides et sécurisés, des bases de données bien pensées, jusqu'au déploiement et à l'hébergement sur serveur. Site vitrine, application métier, portail d'administration, e-commerce, dashboard, API, panel sur-mesure… si ça touche au web, je peux le construire. Et je ne m'arrête pas au code : je pense aussi UX, design, performance et sécurité, pour livrer quelque chose de propre et durable.",
    },
    {
      question: "Tes technologies ?",
      answer:
        "Côté front React, JavaScript/TypeScript, Tailwind ; côté back Node.js, Express, PHP ; en base MySQL et compagnie ; sans oublier le déploiement, Nginx, la gestion de serveur Linux, la sécurité, le réseau… Je ne me limite à aucune techno : je touche à tout par passion et j'apprends vite. Ce qui compte, c'est de trouver la bonne solution, pas de rester enfermé dans un seul outil.",
    },
    {
      question: "Es-tu disponible ?",
      answer:
        "Oui ! Que ce soit pour un projet complet, une mission ponctuelle, un coup de main technique ou juste échanger sur une idée, je suis à l'écoute. Raconte-moi ce que tu as en tête et on voit ensemble comment le concrétiser.",
    },
  ] satisfies FaqEntry[],
};

/** Identité visuelle V2 (CONTENT.md §6) — miroir des tokens de styles/index.css. */
export const brand = {
  colors: {
    background: "#111d30",
    main: "#364152",
    surface: "#111d30",
    accent: "#ff9500",
    available: "#22c55e",
    particlesLink: "#ff005e",
  },
  fonts: {
    ui: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif',
    mono: '"Roboto Mono", monospace',
  },
  logo: "/assets/logo-portfolio.webp",
} as const;
