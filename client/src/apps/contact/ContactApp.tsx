import type { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { m } from "framer-motion";
import { Inbox, Paperclip, Send, TriangleAlert } from "lucide-react";
import { useScrollReveal } from "@/animations";
import { sendContact } from "@/api/contact";
import { Spinner, cn } from "@/components/ui";
import { socialIcons } from "@/components/ui/BrandIcons";
import { profile } from "@/content/profile";
import { toApiError } from "@/lib/api";
import { useWindowsStore } from "@/store/windows";
import { toast } from "@/store/toasts";
import type { AppProps } from "../types";
import { Avatar } from "../shared/Avatar";
import { SidebarHeading } from "../shared/MacSidebar";
import { CONTACT_TEXT } from "./contactText";
import { externalLinkProps } from "@/lib/openUrl";

const E = CONTACT_TEXT.errors;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Règles client = règles API v1.2 §5 (le premier message en échec est affiché).
const schema = z.object({
  subject: z.string().trim().min(1, E.subjectRequired).min(2, E.subjectLength).max(100, E.subjectLength),
  email: z.string().trim().min(1, E.emailRequired).max(254, E.emailFormat).regex(EMAIL_RE, E.emailFormat),
  message: z.string().trim().min(1, E.messageRequired).min(10, E.messageLength).max(2000, E.messageLength),
  website: z.string(),
});

type ContactForm = z.infer<typeof schema>;
type FieldName = "subject" | "email" | "message";
const FIELDS: readonly FieldName[] = ["subject", "email", "message"];

/** Ligne d'en-tête façon Mail : libellé gris à gauche, champ sans bordure, erreur sous la ligne. */
function ContactField({
  name,
  error,
  multiline = false,
  children,
}: {
  name: FieldName;
  error?: string;
  multiline?: boolean;
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = `contact-${name}`;
  const errorId = `${name}-error`;
  return (
    <div
      className={cn(
        "border-b border-white/[0.08] px-4 transition-shadow focus-within:shadow-[inset_0_-2px_0_rgb(10_132_255/0.85)]",
        multiline && "flex min-h-0 flex-1 flex-col border-b-0",
      )}
    >
      <div className={cn("flex gap-2", multiline ? "flex-col pt-3" : "h-[38px] items-center")}>
        <label htmlFor={id} className="shrink-0 text-[13px] text-white/60">
          {CONTACT_TEXT.labels[name]}
        </label>
        {children({
          id,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": error ? errorId : undefined,
        })}
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="flex items-center gap-1.5 pb-2 text-[12px] text-[#ff8a84]"
          data-testid={`contact-${name}-error`}
        >
          <TriangleAlert size={13} aria-hidden="true" className="shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

const fieldClass =
  "min-w-0 flex-1 bg-transparent text-[13.5px] text-white placeholder:text-white/30 focus:outline-none focus-visible:outline-none";

/** Présentation (texte V2) : barre latérale sur grand écran, en tête du message sur petit écran. */
function Intro({ compact = false }: { compact?: boolean }) {
  const reveal = useScrollReveal(0);
  return (
    <m.div {...reveal} className={cn(compact ? "border-b border-white/[0.08] p-4" : "mt-auto pt-4")}>
      <img
        src="/assets/illustrations/contact.webp"
        alt={CONTACT_TEXT.illustrationAlt}
        className={cn("rounded-[10px] object-cover", compact ? "float-right ml-3 h-20 w-20" : "mb-3 h-auto w-full")}
        data-testid={compact ? undefined : "contact-illustration"}
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
      />
      <h1 className="text-[14px] leading-snug font-bold text-white">{CONTACT_TEXT.title}</h1>
      <h2 className="mt-1 text-[12.5px] font-semibold text-accent-soft">{CONTACT_TEXT.subtitle}</h2>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/55">{CONTACT_TEXT.intro}</p>
    </m.div>
  );
}

export default function ContactApp({ windowId }: AppProps) {
  const closeWindow = useWindowsStore((s) => s.close);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ContactForm>({
    mode: "onTouched",
    resolver: zodResolver(schema),
    defaultValues: { subject: "", email: "", message: "", website: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      // `website` (pot de miel) est toujours envoyé, vide pour un humain. Même message si delivered = false.
      await sendContact({
        subject: values.subject,
        email: values.email,
        message: values.message,
        website: values.website,
      });
      reset();
      toast.success(CONTACT_TEXT.success);
      closeWindow(windowId); // bureau : ferme la fenêtre ; mobile : retour à l'écran d'accueil
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "VALIDATION_ERROR" && error.details?.length) {
        let mapped = false;
        for (const detail of error.details) {
          const field = detail.path.split(".")[0] as FieldName;
          if (FIELDS.includes(field)) {
            setError(field, { message: detail.message }, { shouldFocus: !mapped });
            mapped = true;
          }
        }
        if (mapped) return;
      }
      toast.error(
        error.status === 429 || error.code === "RATE_LIMITED" ? CONTACT_TEXT.rateLimited : CONTACT_TEXT.error,
      );
    }
  });

  return (
    <div className="@container h-full" data-testid="contact-app">
      <div className="grid h-full grid-cols-1 @[640px]:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[640px]:flex" aria-label="Boîtes">
          <SidebarHeading>Boîtes aux lettres</SidebarHeading>
          <span className="flex h-[26px] items-center gap-2 rounded-[6px] bg-white/[0.13] px-2 text-[13px] text-white">
            <Inbox size={14} className="text-accent-soft" /> Nouveau message
          </span>
          <SidebarHeading>Réseaux</SidebarHeading>
          {profile.socials.map((social) => {
            const Icon = socialIcons[social.id];
            return (
              <a
                key={social.id}
                {...externalLinkProps(social.url, social.label)}
                data-testid={`social-${social.id}`}
                className="flex h-[26px] items-center gap-2 rounded-[6px] px-2 text-[13px] text-white/85 hover:bg-white/[0.06]"
              >
                <Icon size={14} className="text-white/70" /> {social.label}
              </a>
            );
          })}
          <Intro />
        </aside>

        <form
          onSubmit={onSubmit}
          noValidate
          className="flex min-h-0 flex-col bg-mac-window"
          data-testid="contact-form"
          aria-label="Formulaire de contact"
        >
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-mac-edge bg-mac-toolbar px-3">
            <button
              type="submit"
              disabled={isSubmitting}
              aria-label={isSubmitting ? CONTACT_TEXT.submitting : CONTACT_TEXT.submit}
              title={CONTACT_TEXT.submit}
              data-testid="contact-submit"
              className="flex h-[28px] items-center gap-1.5 rounded-[7px] bg-mac-accent px-3 text-[13px] font-medium text-white shadow-[inset_0_0.5px_0_rgb(255_255_255/0.3)] hover:brightness-110 disabled:opacity-60"
            >
              {isSubmitting ? <Spinner size={13} /> : <Send size={14} />}
              {isSubmitting ? CONTACT_TEXT.submitting : CONTACT_TEXT.submit}
            </button>
            <span className="ml-auto flex items-center gap-3 text-white/75" aria-hidden="true">
              <Paperclip size={15} />
              <span className="text-[13px] font-semibold">Aa</span>
            </span>
          </div>

          <div className="@[640px]:hidden">
            <Intro compact />
          </div>

          <div className="flex h-[38px] items-center gap-2 border-b border-white/[0.08] px-4">
            <span className="text-[13px] text-white/60">À :</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mac-blue/25 py-[2px] pr-2.5 pl-[3px] text-[12.5px] text-white">
              <Avatar size={18} className="!ring-0" />
              {profile.name}
            </span>
          </div>
          <ContactField name="subject" error={errors.subject?.message}>
            {(props) => (
              <input
                {...props}
                {...register("subject")}
                type="text"
                placeholder={CONTACT_TEXT.placeholders.subject}
                data-testid="contact-subject"
                className={fieldClass}
              />
            )}
          </ContactField>
          <ContactField name="email" error={errors.email?.message}>
            {(props) => (
              <input
                {...props}
                {...register("email")}
                type="email"
                autoComplete="email"
                placeholder={CONTACT_TEXT.placeholders.email}
                data-testid="contact-email"
                className={fieldClass}
              />
            )}
          </ContactField>
          <ContactField name="message" error={errors.message?.message} multiline>
            {(props) => (
              <textarea
                {...props}
                {...register("message")}
                rows={10}
                placeholder={CONTACT_TEXT.placeholders.message}
                data-testid="contact-message"
                className={cn(fieldClass, "min-h-40 resize-none pb-4 leading-relaxed")}
              />
            )}
          </ContactField>
          {/* Pot de miel : hors écran, ignoré par les humains et les lecteurs d'écran. */}
          <div className="hp-field" aria-hidden="true">
            <label htmlFor="contact-website">Site web</label>
            <input
              id="contact-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              {...register("website")}
              data-testid="contact-website"
            />
          </div>
        </form>
      </div>
    </div>
  );
}
