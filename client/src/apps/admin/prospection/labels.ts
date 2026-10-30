import type { ProspectSort, ProspectSource, ProspectStatus } from "@/api/types";
import type { BadgeTone } from "@/components/ui";

export const statusLabels: Record<ProspectStatus, string> = {
  new: "Nouveau",
  contacted: "Contacté",
  meeting: "RDV",
  proposal: "Devis envoyé",
  won: "Gagné",
  lost: "Perdu",
};

export const statusTones: Record<ProspectStatus, BadgeTone> = {
  new: "accent",
  contacted: "violet",
  meeting: "warning",
  proposal: "rose",
  won: "success",
  lost: "neutral",
};

/** Couleurs de la barre de répartition du pipeline. */
export const statusColors: Record<ProspectStatus, string> = {
  new: "#ff9500",
  contacted: "#8b5cf6",
  meeting: "#febc2e",
  proposal: "#ff005e",
  won: "#22c55e",
  lost: "#64748b",
};

export const sourceLabels: Record<ProspectSource, string> = {
  linkedin: "LinkedIn",
  email: "E-mail",
  phone: "Téléphone",
  referral: "Recommandation",
  website: "Site web",
  contact_form: "Formulaire de contact",
  event: "Événement",
  other: "Autre",
};

export const sortLabels: Record<ProspectSort, string> = {
  updatedAt: "Dernière modification",
  createdAt: "Date de création",
  nextFollowUp: "Prochaine relance",
  name: "Nom",
  estimatedValue: "Montant estimé",
};
