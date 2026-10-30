import type { Analytics, Privacy } from "../schemas/settings.js";

// API v1.10 §6 terdecies — registre des traitements (textes CONTENT §14 ; durées et responsable issus des réglages).

export type ProcessingActivity = {
  id: "visits" | "journey" | "terminal-history" | "replay" | "contact" | "chat" | "logs" | "easter-egg-hits";
  purpose: string;
  legalBasis: string;
  dataCategories: string[];
  dataSubjects: string;
  retention: string;
  recipients: string;
  transfersOutsideEU: string;
  security: string[];
};
export type ProcessingRegister = {
  generatedAt: string;
  controller: { name: string; contactEmail: string | null };
  activities: ProcessingActivity[];
};

const RECIPIENTS = "Le responsable de traitement seul";
const TRANSFERS = "Aucun (à confirmer selon l'hébergeur du VPS)";
const months = (n: number) => `${n} mois`;
const days = (n: number) => `${n} jours`;

export function buildRegister(settings: { analytics: Analytics; privacy: Privacy }, at: Date = new Date()): ProcessingRegister {
  const a = settings.analytics;
  const base = { recipients: RECIPIENTS, transfersOutsideEU: TRANSFERS };
  const activities: ProcessingActivity[] = [
    {
      id: "visits",
      purpose: "Mesure d'audience, compteur public",
      legalBasis: "Intérêt légitime",
      dataCategories: [
        "page d'entrée (liste blanche)",
        "domaine référent",
        "interface",
        "famille de navigateur",
        "langue",
        "durée",
        "heure à la minute",
        "identifiant journalier haché (effacé à J+1)",
      ],
      dataSubjects: "Visiteurs",
      retention: months(a.retentionMonths),
      ...base,
      security: ["HMAC à sel quotidien en mémoire", "ni IP ni UA", "pseudonymisation réduite à J+1"],
    },
    {
      id: "journey",
      purpose: "Analyse de parcours",
      legalBasis: "Intérêt légitime",
      dataCategories: ["pages", "apps", "sites Safari (sans query)", "horodatages", "id de visite"],
      dataSubjects: "Visiteurs",
      retention: days(a.historyRetentionDays),
      ...base,
      security: ["id de session aléatoire en mémoire", "URL sans paramètres"],
    },
    {
      id: "terminal-history",
      purpose: "Amélioration des commandes",
      legalBasis: "Intérêt légitime",
      dataCategories: ["saisie (≤ 200 car.)", "commande reconnue", "id de visite"],
      dataSubjects: "Visiteurs",
      retention: days(a.historyRetentionDays),
      ...base,
      security: ["sans IP ni UA"],
    },
    {
      id: "replay",
      purpose: "Compréhension de la navigation",
      legalBasis: "Intérêt légitime",
      dataCategories: ["rejeu DOM masqué"],
      dataSubjects: "Visiteurs",
      retention: days(a.replayRetentionDays),
      ...base,
      security: [
        "masquage",
        "blocage admin/contact/chat/connexion/iframes",
        "plafonds par session et quota global",
        "écriture liée à l'empreinte du jour",
        "lecteur isolé à CSP stricte",
      ],
    },
    {
      id: "contact",
      purpose: "Répondre aux messages",
      legalBasis: "Mesures précontractuelles / demande",
      dataCategories: ["e-mail", "sujet", "message"],
      dataSubjects: "Expéditeurs",
      retention: "jusqu'à suppression",
      ...base,
      security: ["admin authentifié"],
    },
    {
      id: "chat",
      purpose: "Discussion en direct",
      legalBasis: "Demande de la personne",
      dataCategories: ["messages", "jeton de conversation"],
      dataSubjects: "Visiteurs",
      retention: "jusqu'à suppression",
      ...base,
      security: ["jeton par conversation"],
    },
    {
      id: "logs",
      purpose: "Sécurité, diagnostic",
      legalBasis: "Intérêt légitime",
      dataCategories: ["IP tronquée", "chemin", "statut", "date"],
      dataSubjects: "Tous",
      retention: days(30),
      ...base,
      security: ["rotation", "redaction"],
    },
    {
      id: "easter-egg-hits",
      purpose: "Statistique de déclenchement",
      legalBasis: "Intérêt légitime",
      dataCategories: ["compteur global (aucune donnée personnelle)"],
      dataSubjects: "—",
      retention: "illimitée",
      ...base,
      security: ["—"],
    },
  ];
  return {
    generatedAt: at.toISOString(),
    controller: { name: settings.privacy.controllerName, contactEmail: settings.privacy.contactEmail },
    activities,
  };
}
