import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import type { Config } from "../config/env.js";
import { sharedGeoLookup, type GeoLookup } from "../utils/geoip.js";
import type { Logger } from "../utils/logger.js";
import { SERVER_ROOT } from "../utils/paths.js";
import { currentRequestMeta, type RequestMeta } from "../utils/requestContext.js";

export type MailAttachment = { filename: string; path: string; cid: string };

export type MailMessage = {
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: MailAttachment[];
  /** v1.13 : notification push envoyée aux appareils de l'admin (texte brut, jamais de HTML). */
  push?: { title: string; body: string; url: string; event?: string };
};

/** Texte de notification push : brut, sans chevrons (aucun balisage ne survit, même mal interprété). */
export const pushText = (value: string, max = 180) => value.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

/** Interface injectable dans `createApp` (mockable en test). */
export type Mailer = {
  enabled: boolean;
  send(message: MailMessage): Promise<void>;
};

const LOGO_PATH = path.join(SERVER_ROOT, "assets", "email-mountain.png");
const LOGO_CID = "rmosx-logo";
/** Emplacement du bloc « Visiteur » (IP, heure, localisation), rempli à l'envoi depuis le contexte de la requête. */
const VISITOR_SLOT = "<!--rmosx:visiteur-->";

export function createMailer(mail: Config["mail"], logger?: Logger, timezone = "Europe/Paris"): Mailer {
  if (!mail.enabled || !mail.host || !mail.to) {
    return {
      enabled: false,
      send: async () => {},
    };
  }

  const transporter = nodemailer.createTransport({
    host: mail.host,
    port: mail.port,
    secure: mail.secure,
    ...(mail.user ? { auth: { user: mail.user, pass: mail.pass ?? "" } } : {}),
  });
  const to = mail.to;
  const from = mail.from ?? mail.user ?? to;
  const geo = sharedGeoLookup(mail.geoipDbPath);
  const hasLogo = fs.existsSync(LOGO_PATH);

  return {
    enabled: true,
    send: async (message) => {
      const meta = currentRequestMeta();
      const html = message.html.replace(VISITOR_SLOT, meta ? visitorBlock(meta, geo, timezone) : "");
      const text = meta ? `${message.text}\n\n${visitorText(meta, geo, timezone)}` : message.text;
      await transporter.sendMail({
        from,
        to,
        subject: message.subject,
        text,
        html,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
        attachments: [
          ...(message.attachments ?? []),
          ...(hasLogo && html.includes(`cid:${LOGO_CID}`) ? [{ filename: "rm-osx.png", path: LOGO_PATH, cid: LOGO_CID }] : []),
        ],
      });
      logger?.info({ subject: message.subject }, "e-mail envoyé");
    },
  };
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// ── Gabarit RM-OSX : fenêtre macOS sombre, accent orange, une colonne qui s'adapte à l'iPhone ──

const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const C = {
  page: "#0b0b0f",
  window: "#1c1c1e",
  bar: "#2c2c2e",
  line: "#3a3a3c",
  card: "#242426",
  text: "#f5f5f7",
  muted: "#a1a1a6",
  accent: "#ff9500",
};

type Row = { label: string; value: string };

function rowsTable(rows: Row[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:${C.card};border:1px solid ${C.line};border-radius:12px;">
${rows
  .map(
    (r, i) => `<tr><td style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font:13px/1.4 ${FONT};color:${C.muted};width:38%;vertical-align:top;">${r.label}</td>
<td style="padding:12px 16px;${i ? `border-top:1px solid ${C.line};` : ""}font:14px/1.4 ${FONT};color:${C.text};word-break:break-word;">${r.value}</td></tr>`,
  )
  .join("\n")}
</table>`;
}

function button(label: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:28px auto 0;"><tr>
<td style="border-radius:999px;background:${C.accent};background-image:linear-gradient(180deg,#ffab3d,#ff8a00);">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:13px 26px;font:600 15px/1 ${FONT};color:#1c1c1e;text-decoration:none;border-radius:999px;">${label}</a>
</td></tr></table>`;
}

/** Fenêtre RM-OSX : barre de titre avec les trois pastilles, logo montagne, titre, contenu, bloc visiteur, pied. */
function layout(input: { appName: string; title: string; subtitle?: string; body: string }): string {
  const year = new Date().getFullYear();
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${input.title}</title>
<style>@media (max-width:620px){.rm-pad{padding:22px 18px!important}.rm-outer{padding:12px 8px!important}.rm-title{font-size:21px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${C.page};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td class="rm-outer" align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.window};border:1px solid ${C.line};border-radius:14px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.55);">
<tr><td style="background:${C.bar};border-bottom:1px solid ${C.line};padding:10px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="60" style="font-size:0;line-height:0;white-space:nowrap;">
<span style="display:inline-block;width:12px;height:12px;border-radius:6px;background:#ff5f57;margin-right:7px;"></span><span style="display:inline-block;width:12px;height:12px;border-radius:6px;background:#febc2e;margin-right:7px;"></span><span style="display:inline-block;width:12px;height:12px;border-radius:6px;background:#28c840;"></span>
</td>
<td align="center" style="font:600 13px/1 ${FONT};color:${C.muted};">${input.appName}</td>
<td width="60"></td>
</tr></table>
</td></tr>
<tr><td class="rm-pad" style="padding:32px 36px 30px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<img src="cid:${LOGO_CID}" width="40" height="40" alt="RM-OSX" style="display:block;border:0;margin:0 auto 14px;">
<div style="font:600 12px/1 ${FONT};letter-spacing:.14em;text-transform:uppercase;color:${C.accent};margin-bottom:10px;">RM-OSX Portfolio</div>
<h1 class="rm-title" style="margin:0;font:700 24px/1.25 ${FONT};color:${C.text};">${input.title}</h1>
${input.subtitle ? `<p style="margin:8px 0 0;font:14px/1.5 ${FONT};color:${C.muted};">${input.subtitle}</p>` : ""}
</td></tr></table>
<div style="height:24px;line-height:24px;">&nbsp;</div>
${input.body}
${VISITOR_SLOT}
</td></tr>
<tr><td style="border-top:1px solid ${C.line};padding:16px 24px;text-align:center;font:12px/1.5 ${FONT};color:${C.muted};">
© ${year} RM-OSX Portfolio · Messioughi Ressane — <a href="https://ressane.fr" style="color:${C.accent};text-decoration:none;">ressane.fr</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function messageCard(html: string): string {
  return `<div style="margin-top:16px;background:${C.card};border:1px solid ${C.line};border-left:3px solid ${C.accent};border-radius:12px;padding:18px 20px;font:15px/1.6 ${FONT};color:${C.text};word-break:break-word;">${html}</div>`;
}

const ua = (raw: string) => {
  const s = raw.toLowerCase();
  const os = /iphone|ipad/.test(s) ? "iOS" : s.includes("android") ? "Android" : s.includes("mac os") ? "macOS" : s.includes("windows") ? "Windows" : s.includes("linux") ? "Linux" : "Système inconnu";
  const browser = s.includes("edg/") ? "Edge" : s.includes("firefox") ? "Firefox" : s.includes("chrome") || s.includes("crios") ? "Chrome" : s.includes("safari") ? "Safari" : "Navigateur inconnu";
  return `${browser} · ${os}`;
};

function visitorRows(meta: RequestMeta, geo: GeoLookup, timezone: string) {
  const at = meta.at.toLocaleString("fr-FR", { timeZone: timezone, dateStyle: "full", timeStyle: "medium" });
  const g = meta.ip ? geo(meta.ip) : null;
  const place = g ? [g.city, g.region, g.country].filter(Boolean).join(", ") : "";
  const coords = g && g.latitude !== null && g.longitude !== null ? { lat: g.latitude, lon: g.longitude } : null;
  return { at, ip: meta.ip || "inconnue", place: place || "inconnue", coords, browser: meta.userAgent ? ua(meta.userAgent) : "inconnu" };
}

function visitorBlock(meta: RequestMeta, geo: GeoLookup, timezone: string): string {
  const v = visitorRows(meta, geo, timezone);
  const coords = v.coords
    ? `<a href="https://www.openstreetmap.org/?mlat=${v.coords.lat}&amp;mlon=${v.coords.lon}#map=11/${v.coords.lat}/${v.coords.lon}" style="color:${C.accent};text-decoration:none;">${v.coords.lat.toFixed(3)}, ${v.coords.lon.toFixed(3)}</a>`
    : "inconnues";
  return `<div style="height:28px;line-height:28px;">&nbsp;</div>
<div style="font:600 12px/1 ${FONT};letter-spacing:.1em;text-transform:uppercase;color:${C.muted};margin:0 0 10px 4px;">Visiteur</div>
${rowsTable([
  { label: "Date et heure", value: escapeHtml(v.at) },
  { label: "Adresse IP", value: `<span style="font-family:ui-monospace,Menlo,Consolas,monospace;">${escapeHtml(v.ip)}</span>` },
  { label: "Localisation", value: escapeHtml(v.place) },
  { label: "Coordonnées", value: coords },
  { label: "Navigateur", value: escapeHtml(v.browser) },
])}
<p style="margin:8px 4px 0;font:11px/1.4 ${FONT};color:#6e6e73;">Localisation approximative déduite de l'IP · IP Geolocation by DB-IP (CC BY 4.0)</p>`;
}

function visitorText(meta: RequestMeta, geo: GeoLookup, timezone: string): string {
  const v = visitorRows(meta, geo, timezone);
  return `— Visiteur —\nDate et heure : ${v.at}\nAdresse IP : ${v.ip}\nLocalisation : ${v.place}${v.coords ? `\nCoordonnées : ${v.coords.lat}, ${v.coords.lon}` : ""}\nNavigateur : ${v.browser}`;
}

// ── Messages ──

/** « Nouveau message reçu » (formulaire Contact), valeurs échappées. */
export function buildContactEmail(input: { name?: string | null; email: string; subject: string; message: string }): MailMessage {
  const safeEmail = escapeHtml(input.email);
  const rows: Row[] = [
    ...(input.name ? [{ label: "Nom", value: escapeHtml(input.name) }] : []),
    { label: "E-mail", value: `<a href="mailto:${safeEmail}" style="color:${C.accent};text-decoration:none;">${safeEmail}</a>` },
    { label: "Objet", value: escapeHtml(input.subject) },
  ];
  const html = layout({
    appName: "Mail — Contact",
    title: "Nouveau message reçu",
    subtitle: "Quelqu'un vous a écrit depuis le portfolio.",
    body: `${rowsTable(rows)}${messageCard(escapeHtml(input.message).replaceAll("\n", "<br>"))}${button(`Répondre à ${safeEmail}`, `mailto:${input.email}`)}`,
  });
  return {
    subject: input.subject,
    push: {
      title: pushText(`Nouveau message de ${input.name || input.email}`, 80),
      body: pushText(`${input.subject} — ${input.message}`),
      url: "/#/admin/messages", event: "contact",
    },
    text: `De : ${input.email}\n\n${input.message}`,
    html,
    replyTo: input.email,
  };
}

/** Notification de chat (API v1.4.1 §6 ter) : création ou nouveau message visiteur, valeurs échappées. */
export function buildChatEmail(input: {
  kind: "start" | "message";
  name: string | null;
  email: string | null;
  message: string | null;
  createdAt: string;
  timezone: string;
}): MailMessage {
  const subject = input.kind === "start" ? "Nouvelle discussion sur le portfolio" : "Nouveau message sur le chat du portfolio";
  const message = input.message ?? "Le visiteur souhaite discuter avec vous.";
  const date = new Date(input.createdAt).toLocaleString("fr-FR", { timeZone: input.timezone });
  const name = input.name ?? "Anonyme";
  const emailText = input.email ?? "non renseigné";
  const safeEmail = input.email ? escapeHtml(input.email) : null;
  const html = layout({
    appName: "Messages — Chat",
    title: input.kind === "start" ? "Nouvelle discussion" : "Nouveau message",
    subtitle: "Répondez depuis Admin › Chat sur le portfolio.",
    body: `${rowsTable([
      { label: "Nom", value: escapeHtml(name) },
      { label: "E-mail", value: safeEmail ? `<a href="mailto:${safeEmail}" style="color:${C.accent};text-decoration:none;">${safeEmail}</a>` : "non renseigné" },
      { label: "Envoyé le", value: escapeHtml(date) },
    ])}${messageCard(escapeHtml(message).replaceAll("\n", "<br>"))}${button("Ouvrir le chat", "https://ressane.fr/#/admin")}`,
  });

  return {
    subject,
    push: { title: subject, body: pushText(`${name} : ${message}`), url: "/#/admin/chat", event: "chat" },
    text: `${subject}\n\nDe : ${name} (${emailText})\nLe : ${date}\n\n${message}\n\nRépondez depuis Admin > Chat sur le portfolio.`,
    html,
    ...(input.email ? { replyTo: input.email } : {}),
  };
}

/** v1.11 (R-52) : notification d'une recommandation — nom et rôle échappés, sans le texte, lien Admin sans jeton. */
export function buildRecommendationEmail(input: { name: string; role: string; adminUrl: string | null }): MailMessage {
  const subject = "Nouvelle recommandation à valider sur le portfolio";
  const safeName = escapeHtml(input.name);
  const safeRole = escapeHtml(input.role);
  const html = layout({
    appName: "Notes — Recommandations",
    title: "Nouvelle recommandation",
    subtitle: "Le texte est à lire et à valider dans Admin › Recommandations.",
    body: `${rowsTable([
      { label: "Auteur", value: safeName },
      { label: "Rôle", value: safeRole },
    ])}${input.adminUrl ? button("Ouvrir l'Admin", input.adminUrl) : ""}`,
  });
  return {
    subject,
    push: { title: "Nouvelle recommandation", body: pushText(`${input.name} — ${input.role}`), url: "/#/admin/recommandations", event: "recommendation" },
    text: `${subject}\n\nDe : ${safeName} — ${safeRole}\n\nÀ valider dans Admin > Recommandations${input.adminUrl ? ` : ${input.adminUrl}` : "."}`,
    html,
  };
}

/** v1.12 : nouveau message vocal (nom échappé, durée, lien Admin sans jeton, aucune pièce jointe). */
export function buildVoiceEmail(input: { name: string | null; durationSec: number; adminUrl: string | null }): MailMessage {
  const subject = "Nouveau message vocal sur le portfolio";
  const safeName = escapeHtml(input.name ?? "Anonyme");
  const duration = `${Math.round(input.durationSec)} s`;
  const html = layout({
    appName: "Mémo vocal",
    title: "Nouveau message vocal",
    subtitle: "À écouter dans Admin › Messages vocaux.",
    body: `${rowsTable([
      { label: "De", value: safeName },
      { label: "Durée", value: duration },
    ])}${input.adminUrl ? button("Écouter dans l'Admin", input.adminUrl) : ""}`,
  });
  return {
    subject,
    push: { title: "Nouveau message vocal", body: pushText(`${input.name ?? "Anonyme"} — ${duration}`), url: "/#/admin/vocaux", event: "voice" },
    text: `${subject}\n\nDe : ${safeName} — durée ${duration}\n\nÀ écouter dans Admin > Messages vocaux${input.adminUrl ? ` : ${input.adminUrl}` : "."}`,
    html,
  };
}

/** v1.13 : créneau réservé depuis le Calendrier (valeurs échappées, réponse directe au visiteur). */
export function buildBookingEmail(input: { name: string; email: string; message: string; when: string }): MailMessage {
  const subject = `Rendez-vous réservé : ${input.when}`;
  const safeEmail = escapeHtml(input.email);
  const html = layout({
    appName: "Calendrier",
    title: "Nouveau rendez-vous",
    subtitle: "Un visiteur a réservé un de vos créneaux.",
    body: `${rowsTable([
      { label: "Quand", value: escapeHtml(input.when) },
      { label: "Nom", value: escapeHtml(input.name) },
      { label: "E-mail", value: `<a href="mailto:${safeEmail}" style="color:${C.accent};text-decoration:none;">${safeEmail}</a>` },
    ])}${input.message ? messageCard(escapeHtml(input.message).replaceAll("\n", "<br>")) : ""}${button(`Répondre à ${safeEmail}`, `mailto:${input.email}`)}`,
  });
  return {
    subject,
    push: { title: "Nouveau rendez-vous", body: pushText(`${input.name} — ${input.when}`), url: "/#/admin/calendrier", event: "booking" },
    text: `${subject}\n\nDe : ${input.name} (${input.email})\n\n${input.message}`,
    html,
    replyTo: input.email,
  };
}
