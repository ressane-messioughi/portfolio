/** Libellés et messages du formulaire V2 (docs/CONTENT.md §5) — exportés pour les tests. */
export const CONTACT_TEXT = {
  title: "Formulaire de contact :",
  subtitle: "Vous avez un projet ? N'hésitez pas à me contacter !",
  intro:
    "Que ce soit pour une demande de réalisation de site web, d'application mobile, ou toute autre question, je suis à votre écoute. Remplissez le formulaire ci-contre et je vous répondrai dans les plus brefs délais.",
  illustrationAlt: "Illustration de contact de Ressane",
  labels: { subject: "Sujet :", email: "Email :", message: "Message :" },
  placeholders: {
    subject: "Ex : Demande de réalisation de site web",
    email: "Ex : prenom.nom@email.com",
    message: "Votre message détaillé...",
  },
  errors: {
    subjectRequired: "Sujet obligatoire.",
    subjectLength: "Le sujet doit contenir au moins 2 caractères.",
    emailRequired: "Email obligatoire.",
    emailFormat: "Format d'email invalide.",
    messageRequired: "Message obligatoire.",
    messageLength: "Le message doit contenir au moins 10 caractères.",
  },
  submit: "Envoyer le message",
  submitting: "Envoi…",
  success: "E-mail envoyé avec succès !",
  rateLimited: "Trop de messages envoyés, réessayez dans quelques minutes.",
  error: "Une erreur est survenue lors de l'envoi.",
} as const;
