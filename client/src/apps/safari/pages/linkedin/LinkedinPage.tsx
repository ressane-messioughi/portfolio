import { useState, type CSSProperties, type ReactNode } from "react";
import { ExternalLink, Info, MapPin, MessageSquare } from "lucide-react";
import type { LinkedinExperience, LinkedinProfile } from "@/api/types";
import { cn } from "@/components/ui";
import { linkedinUrl } from "@/content/linkedin";
import { assetUrl } from "@/lib/api";
import { EXTERNAL_LINK, NEW_TAB_HINT } from "@/lib/openUrl";
import { useSettingsStore } from "@/store/settings";
import { useWindowsStore } from "@/store/windows";
import { Avatar } from "../../../shared/Avatar";
import { AppScroll } from "../../../shared/AppScroll";
import { LinkedinBadge } from "./LinkedinBadge";

/** Couleurs de LinkedIn (thème sombre / clair), en variables pour toute la page. */
const THEME =
  "[--li-bg:#000] [--li-card:#1b1f23] [--li-text:rgb(255_255_255/0.9)] [--li-muted:rgb(255_255_255/0.6)] [--li-line:rgb(255_255_255/0.12)] [--li-blue:#71b7fb] [--li-on-blue:#000] [--li-hover:rgb(113_183_251/0.12)] " +
  "[[data-theme=light]_&]:[--li-bg:#f4f2ee] [[data-theme=light]_&]:[--li-card:#fff] [[data-theme=light]_&]:[--li-text:rgb(0_0_0/0.9)] [[data-theme=light]_&]:[--li-muted:rgb(0_0_0/0.6)] [[data-theme=light]_&]:[--li-line:rgb(0_0_0/0.08)] [[data-theme=light]_&]:[--li-blue:#0a66c2] [[data-theme=light]_&]:[--li-on-blue:#fff] [[data-theme=light]_&]:[--li-hover:rgb(10_102_194/0.08)]";

const card = "overflow-hidden rounded-[8px] bg-[var(--li-card)] shadow-[0_0_0_1px_var(--li-line)]";
const pill =
  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70";

const MONOGRAM_COLORS = ["#0a66c2", "#915907", "#057642", "#8f5849", "#5f4b8b", "#b24020"];
const monogramColor = (text: string) =>
  MONOGRAM_COLORS[[...text].reduce((sum, c) => sum + c.charCodeAt(0), 0) % MONOGRAM_COLORS.length];

function Monogram({ name }: { name: string }) {
  const letters = name
    .split(/[\s.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      className="grid h-12 w-12 shrink-0 place-items-center rounded-[4px] text-[16px] font-bold text-[#fff]"
      style={{ background: monogramColor(name) }}
    >
      {letters}
    </span>
  );
}

/** Texte long replié sur quelques lignes, avec « …voir plus » comme sur LinkedIn. */
function Expandable({ text, lines = 3 }: { text: string; lines?: number }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > lines;
  return (
    <div className="text-[14px] leading-[1.45] whitespace-pre-line text-[var(--li-text)]">
      <p
        className={cn(!open && long && "line-clamp-[var(--li-lines)]")}
        style={{ "--li-lines": lines } as CSSProperties}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="mt-0.5 text-[14px] font-semibold text-[var(--li-muted)] hover:text-[var(--li-blue)] hover:underline"
        >
          {open ? "voir moins" : "…voir plus"}
        </button>
      )}
    </div>
  );
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className={cn(card, "px-6 pt-5 pb-3")} aria-label={title} data-testid={testId}>
      <h2 className="mb-3 text-[20px] font-semibold text-[var(--li-text)]">{title}</h2>
      {children}
    </section>
  );
}

const period = (start: string | null, end: string | null) =>
  start ? `${start} – ${end ?? "aujourd'hui"}` : end ? `Jusqu'en ${end}` : null;

function ExperienceItem({ item }: { item: LinkedinExperience }) {
  return (
    <li className="flex gap-3 border-b border-[var(--li-line)] py-3 last:border-0">
      <Monogram name={item.company} />
      <div className="min-w-0 flex-1">
        <h3 className="text-[16px] leading-snug font-semibold text-[var(--li-text)]">{item.title}</h3>
        <p className="text-[14px] text-[var(--li-text)]">{item.company}</p>
        <p className="text-[14px] text-[var(--li-muted)]">{period(item.start, item.end)}</p>
        {item.location && <p className="text-[14px] text-[var(--li-muted)]">{item.location}</p>}
        {item.description && (
          <div className="mt-2">
            <Expandable text={item.description} />
          </div>
        )}
      </div>
    </li>
  );
}

function Skills({ skills }: { skills: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? skills : skills.slice(0, 6);
  return (
    <>
      <ul>
        {shown.map((skill) => (
          <li
            key={skill}
            className="border-b border-[var(--li-line)] py-3 text-[16px] font-semibold text-[var(--li-text)] last:border-0"
          >
            {skill}
          </li>
        ))}
      </ul>
      {skills.length > 6 && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          aria-expanded={all}
          className="-mx-6 mt-1 w-[calc(100%+3rem)] border-t border-[var(--li-line)] py-2.5 text-[15px] font-semibold text-[var(--li-muted)] hover:bg-[var(--li-hover)]"
        >
          {all ? "Afficher moins" : `Afficher les ${skills.length} compétences`}
        </button>
      )}
    </>
  );
}

/**
 * Profil LinkedIn haute fidélité (API v1.9 §6 nonies) depuis `settings.linkedin` (Admin > LinkedIn) : bannière,
 * photo, en-tête, Infos, Expérience, Formation, Compétences, Recommandations ; badge officiel chargé au clic.
 * Ni logo LinkedIn en grand, ni formulaire de connexion.
 */
export function LinkedinPage() {
  const profile: LinkedinProfile = useSettingsStore((s) => s.settings.linkedin);
  const open = useWindowsStore((s) => s.open);
  const url = linkedinUrl(profile.vanity);

  return (
    <AppScroll label="Profil LinkedIn" className={cn(THEME, "bg-[var(--li-bg)]")}>
      <div className="mx-auto max-w-[1128px] px-4 py-5 @container/li" data-testid="linkedin-page">
        <p
          className="mb-3 flex items-center gap-2 text-[12px] text-[var(--li-muted)]"
          data-testid="linkedin-disclaimer"
        >
          <Info size={13} aria-hidden="true" />
          Aperçu du profil — contenu fourni par Ressane
        </p>
        <div className="flex flex-col gap-4 @[860px]/li:flex-row @[860px]/li:items-start">
          <main className="flex min-w-0 flex-1 flex-col gap-2">
            <section className={card} aria-label="Présentation">
              <div
                aria-hidden="true"
                className="relative aspect-[4/1] max-h-[200px] w-full bg-[linear-gradient(120deg,#0a66c2,#4f8fd8_45%,#93c4f5)]"
              >
                {profile.bannerUrl && (
                  <img
                    src={assetUrl(profile.bannerUrl)}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                    decoding="async"
                  />
                )}
              </div>
              <div className="relative px-6 pb-6">
                <div className="-mt-[76px] mb-2 w-fit rounded-full border-4 border-[var(--li-card)] bg-[var(--li-card)] @max-[560px]/li:-mt-12">
                  <Avatar
                    size={152}
                    src={profile.photoUrl ? assetUrl(profile.photoUrl) : undefined}
                    className="ring-0 @max-[560px]/li:!h-24 @max-[560px]/li:!w-24"
                  />
                </div>
                <h1 className="text-[24px] leading-tight font-semibold text-[var(--li-text)]">{profile.name}</h1>
                <p className="mt-1 text-[16px] leading-snug text-[var(--li-text)]">{profile.headline}</p>
                {profile.location && (
                  <p className="mt-2 flex items-center gap-1 text-[14px] text-[var(--li-muted)]">
                    <MapPin size={13} aria-hidden="true" />
                    {profile.location}
                  </p>
                )}
                {profile.connections && (
                  <p className="mt-1 text-[14px] font-semibold text-[var(--li-blue)]">
                    {profile.connections} relations
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={url}
                    {...EXTERNAL_LINK}
                    aria-label={`Voir le profil sur LinkedIn, ${NEW_TAB_HINT}`}
                    data-testid="linkedin-open"
                    className={cn(pill, "bg-[var(--li-blue)] text-[var(--li-on-blue)] hover:brightness-110")}
                  >
                    Voir le profil sur LinkedIn <ExternalLink size={14} aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => open("contact")}
                    className={cn(
                      pill,
                      "border border-[var(--li-blue)] text-[var(--li-blue)] hover:bg-[var(--li-hover)]",
                    )}
                  >
                    <MessageSquare size={15} aria-hidden="true" /> Contacter
                  </button>
                </div>
              </div>
            </section>

            {profile.about && (
              <Section title="Infos">
                <div className="pb-3">
                  <Expandable text={profile.about} />
                </div>
              </Section>
            )}

            {profile.experiences.length > 0 && (
              <Section title="Expérience">
                <ul>
                  {profile.experiences.map((item, index) => (
                    <ExperienceItem key={`${item.company}-${item.title}-${index}`} item={item} />
                  ))}
                </ul>
              </Section>
            )}

            {profile.education.length > 0 && (
              <Section title="Formation">
                <ul>
                  {profile.education.map((item, index) => (
                    <li
                      key={`${item.school}-${index}`}
                      className="flex gap-3 border-b border-[var(--li-line)] py-3 last:border-0"
                    >
                      <Monogram name={item.school} />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[16px] leading-snug font-semibold text-[var(--li-text)]">{item.school}</h3>
                        {item.degree && <p className="text-[14px] text-[var(--li-text)]">{item.degree}</p>}
                        {period(item.start, item.end) && (
                          <p className="text-[14px] text-[var(--li-muted)]">{period(item.start, item.end)}</p>
                        )}
                        {item.description && (
                          <div className="mt-2">
                            <Expandable text={item.description} />
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {profile.skills.length > 0 && (
              <Section title="Compétences">
                <Skills skills={profile.skills} />
              </Section>
            )}

            {profile.recommendations.length > 0 && (
              <Section title="Recommandations">
                <ul>
                  {profile.recommendations.map((item, index) => (
                    <li key={`${item.author}-${index}`} className="border-b border-[var(--li-line)] py-3 last:border-0">
                      <p className="text-[16px] font-semibold text-[var(--li-text)]">{item.author}</p>
                      {item.role && <p className="text-[14px] text-[var(--li-muted)]">{item.role}</p>}
                      <div className="mt-2">
                        <Expandable text={item.text} />
                      </div>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </main>

          <aside className="flex w-full shrink-0 flex-col gap-2 @[860px]/li:w-[300px]" aria-label="Badge et liens">
            {profile.showBadge && (
              <section className={cn(card, "p-4")} aria-label="Badge LinkedIn">
                <h2 className="mb-3 text-[16px] font-semibold text-[var(--li-text)]">Badge LinkedIn</h2>
                <LinkedinBadge vanity={profile.vanity} />
              </section>
            )}
            <section className={cn(card, "p-4")} aria-label="URL du profil">
              <h2 className="text-[16px] font-semibold text-[var(--li-text)]">Profil public et URL</h2>
              <p className="mt-1 text-[14px] break-all text-[var(--li-muted)]">www.linkedin.com/in/{profile.vanity}</p>
            </section>
          </aside>
        </div>
      </div>
    </AppScroll>
  );
}
