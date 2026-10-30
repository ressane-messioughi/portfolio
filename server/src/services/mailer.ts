import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import type { Config } from "../config/env.js";
import type { Logger } from "../utils/logger.js";
import { SERVER_ROOT } from "../utils/paths.js";

export type MailAttachment = { filename: string; path: string; cid: string };

export type MailMessage = {
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: MailAttachment[];
};

/** Interface injectable dans `createApp` (mockable en test). */
export type Mailer = {
  enabled: boolean;
  send(message: MailMessage): Promise<void>;
};

const LOGO_PATH = path.join(SERVER_ROOT, "assets", "email-ressane.png");

export function createMailer(mail: Config["mail"], logger?: Logger): Mailer {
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

  return {
    enabled: true,
    send: async (message) => {
      await transporter.sendMail({
        from,
        to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
        ...(message.attachments ? { attachments: message.attachments } : {}),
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

/** Gabarit de l'e-mail « Nouveau message reçu » repris de PORTFOLIO-V2 (valeurs échappées). */
export function buildContactEmail(input: { email: string; subject: string; message: string }): MailMessage {
  const safeSubject = escapeHtml(input.subject);
  const safeEmail = escapeHtml(input.email);
  const safeMessage = escapeHtml(input.message).replaceAll("\n", "<br>");
  const year = new Date().getFullYear();
  const hasLogo = fs.existsSync(LOGO_PATH);

  const html = `
<div style="font-family: Arial, sans-serif; padding: 20px; background: #111d30; border: 2px solid #2563eb; border-radius: 12px;">
  <div style="max-width: 600px; margin: auto; background: #364153; padding: 40px; border-radius: 12px; box-shadow: 0 5px 15px rgba(0,0,0,0.08);">
    ${hasLogo ? `<div style="text-align:center;"><img src="cid:logoressane" alt="Portfolio Ressane" style="max-width:220px;" /></div>` : ""}
    <h2 style="color:#919db0; text-align:center; padding:10px; background-color:#111d30; border-radius:8px; font-style:italic; font-weight:bold;">
      Nouveau message reçu
    </h2>
    <h2 style="color:#000; text-align:center; padding:10px; background-color:#fff; border-radius:8px;">
      ${safeSubject}
    </h2>
    <p style="color:#111d30; text-align:center; padding:8px; margin:0 0 4px; background-color:#fff; border-radius:8px; font-size:14px;">
      De : <a href="mailto:${safeEmail}" style="color:#2563eb;">${safeEmail}</a>
    </p>
    <div style="background:#fff; padding:20px; border-radius:8px; color:#000; text-align:left; font-size:16px; line-height:1.6; font-family: Arial, sans-serif;">
      ${safeMessage}
    </div>
    <div style="text-align:center;">
      <a href="https://ressane.fr" style="display:inline-block; margin-top:30px; padding:14px 24px; background:#111d30; color:white; text-decoration:none; border-radius:8px; font-weight:bold;">
        Voir le portfolio
      </a>
    </div>
    <p style="margin-top:40px; color:#fff; font-size:12px; text-align:center;">© ${year} Portfolio Ressane</p>
  </div>
</div>`;

  return {
    subject: input.subject,
    text: `De : ${input.email}\n\n${input.message}`,
    html,
    replyTo: input.email,
    ...(hasLogo ? { attachments: [{ filename: "email-ressane.png", path: LOGO_PATH, cid: "logoressane" }] } : {}),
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
  const safeName = escapeHtml(name);
  const safeEmail = input.email ? escapeHtml(input.email) : null;
  const safeMessage = escapeHtml(message).replaceAll("\n", "<br>");
  const year = new Date().getFullYear();
  const hasLogo = fs.existsSync(LOGO_PATH);

  const html = `
<div style="font-family: Arial, sans-serif; padding: 20px; background: #111d30; border: 2px solid #2563eb; border-radius: 12px;">
  <div style="max-width: 600px; margin: auto; background: #364153; padding: 40px; border-radius: 12px; box-shadow: 0 5px 15px rgba(0,0,0,0.08);">
    ${hasLogo ? `<div style="text-align:center;"><img src="cid:logoressane" alt="Portfolio Ressane" style="max-width:220px;" /></div>` : ""}
    <h2 style="color:#919db0; text-align:center; padding:10px; background-color:#111d30; border-radius:8px; font-style:italic; font-weight:bold;">
      ${subject}
    </h2>
    <p style="color:#111d30; text-align:center; padding:8px; margin:0 0 4px; background-color:#fff; border-radius:8px; font-size:14px;">
      ${safeName}${safeEmail ? ` — <a href="mailto:${safeEmail}" style="color:#2563eb;">${safeEmail}</a>` : ""} · ${escapeHtml(date)}
    </p>
    <div style="background:#fff; padding:20px; border-radius:8px; color:#000; text-align:left; font-size:16px; line-height:1.6; font-family: Arial, sans-serif;">
      ${safeMessage}
    </div>
    <p style="margin-top:20px; color:#fff; font-size:14px; text-align:center;">Répondez depuis Admin &gt; Chat sur le portfolio.</p>
    <p style="margin-top:40px; color:#fff; font-size:12px; text-align:center;">© ${year} Portfolio Ressane</p>
  </div>
</div>`;

  return {
    subject,
    text: `${subject}\n\nDe : ${name} (${emailText})\nLe : ${date}\n\n${message}\n\nRépondez depuis Admin > Chat sur le portfolio.`,
    html,
    ...(input.email ? { replyTo: input.email } : {}),
    ...(hasLogo ? { attachments: [{ filename: "email-ressane.png", path: LOGO_PATH, cid: "logoressane" }] } : {}),
  };
}

/** v1.11 (R-52) : notification d'une recommandation — nom et rôle échappés, sans le texte, lien Admin sans jeton. */
export function buildRecommendationEmail(input: { name: string; role: string; adminUrl: string | null }): MailMessage {
  const subject = "Nouvelle recommandation à valider sur le portfolio";
  const safeName = escapeHtml(input.name);
  const safeRole = escapeHtml(input.role);
  const link = input.adminUrl
    ? `<p style="text-align:center;"><a href="${escapeHtml(input.adminUrl)}" style="color:#2563eb;">Ouvrir l'Admin</a></p>`
    : "";
  const html = `
<div style="font-family: Arial, sans-serif; padding: 20px; background: #111d30; border: 2px solid #2563eb; border-radius: 12px;">
  <div style="max-width: 600px; margin: auto; background: #fff; padding: 32px; border-radius: 12px; color: #000;">
    <h2 style="text-align:center;">${subject}</h2>
    <p style="text-align:center;">${safeName} — ${safeRole}</p>
    <p style="text-align:center;">Le texte est à lire et à valider dans Admin &gt; Recommandations.</p>
    ${link}
  </div>
</div>`;
  return {
    subject,
    text: `${subject}\n\nDe : ${safeName} — ${safeRole}\n\nÀ valider dans Admin > Recommandations${input.adminUrl ? ` : ${input.adminUrl}` : "."}`,
    html,
  };
}

/** v1.12 : nouveau message vocal (nom échappé, durée, lien Admin sans jeton, aucune pièce jointe). */
export function buildVoiceEmail(input: { name: string | null; durationSec: number; adminUrl: string | null }): MailMessage {
  const subject = "Nouveau message vocal sur le portfolio";
  const safeName = escapeHtml(input.name ?? "Anonyme");
  const duration = `${Math.round(input.durationSec)} s`;
  const link = input.adminUrl
    ? `<p style="text-align:center;"><a href="${escapeHtml(input.adminUrl)}" style="color:#2563eb;">Ouvrir l'Admin</a></p>`
    : "";
  const html = `
<div style="font-family: Arial, sans-serif; padding: 20px; background: #111d30; border: 2px solid #2563eb; border-radius: 12px;">
  <div style="max-width: 600px; margin: auto; background: #fff; padding: 32px; border-radius: 12px; color: #000;">
    <h2 style="text-align:center;">${subject}</h2>
    <p style="text-align:center;">De : ${safeName} — durée ${duration}</p>
    <p style="text-align:center;">À écouter dans Admin &gt; Messages vocaux.</p>
    ${link}
  </div>
</div>`;
  return {
    subject,
    text: `${subject}\n\nDe : ${safeName} — durée ${duration}\n\nÀ écouter dans Admin > Messages vocaux${input.adminUrl ? ` : ${input.adminUrl}` : "."}`,
    html,
  };
}
