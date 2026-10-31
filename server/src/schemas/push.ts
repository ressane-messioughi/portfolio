import { z } from "zod";

/** Services de push des navigateurs (Chrome/Edge, Firefox, Safari, Windows) : seuls hôtes acceptés (anti-SSRF). */
export const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
  "push.services.mozilla.com",
];

export function isPushEndpoint(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
    return PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

const base64url = (max: number) =>
  z
    .string({ error: "Clé attendue." })
    .max(max, { error: "Clé trop longue." })
    .regex(/^[A-Za-z0-9_-]+=*$/, { error: "Clé base64url attendue." });

export const subscribeBody = z.object({
  endpoint: z
    .string({ error: "Adresse d'abonnement attendue." })
    .max(1000, { error: "Adresse trop longue." })
    .refine(isPushEndpoint, { error: "Service de notifications du navigateur non reconnu." }),
  keys: z.object({ p256dh: base64url(200), auth: base64url(100) }, { error: "Clés d'abonnement attendues." }),
  label: z.string({ error: "Nom attendu." }).trim().max(80, { error: "Au plus 80 caractères." }).default(""),
});
export type SubscribeInput = z.infer<typeof subscribeBody>;

export const unsubscribeBody = z.object({
  endpoint: z.string({ error: "Adresse d'abonnement attendue." }).max(1000),
});

/** Préférences : un booléen par type d'événement (clés inconnues refusées). */
export const prefsBody = z
  .object({
    contact: z.boolean(),
    chat: z.boolean(),
    voice: z.boolean(),
    recommendation: z.boolean(),
    booking: z.boolean(),
    visit: z.boolean(),
    cv: z.boolean(),
    like: z.boolean(),
  })
  .partial()
  .strict();
export type PrefsInput = z.infer<typeof prefsBody>;
