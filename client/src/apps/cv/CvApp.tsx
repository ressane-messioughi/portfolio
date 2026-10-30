import { useRef, useState, type ReactNode } from "react";
import { m } from "framer-motion";
import { Download, ExternalLink, Minus, Plus } from "lucide-react";
import { useScrollReveal } from "@/animations";
import type { AppProps } from "@/apps/registry";
import { SegmentedControl } from "@/components/ui";
import { TechBadge } from "@/components/ui/TechBadge";
import { GithubIcon, LinkedinIcon } from "@/components/ui/BrandIcons";
import { cv, type CvEntry } from "@/content/cv";
import { externalLinkProps } from "@/lib/openUrl";
import { isIOS } from "@/lib/platform";
import { cvDownloadProps } from "@/lib/cvDownload";
import { useCvUrl, useSettingsStore } from "@/store/settings";
import { Avatar } from "../shared/Avatar";
import { PdfCard } from "../shared/PdfCard";

type View = "pdf" | "texte";

/** Paliers de zoom ; `null` = « Ajuster à la largeur » (affichage par défaut d'Aperçu). */
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const FIT_PREV = 1;
const FIT_NEXT = 3;

const OUTLINE = [
  { id: "cv-profil", title: "Profil" },
  { id: "cv-experiences", title: "Expérience" },
  { id: "cv-formation", title: "Formation" },
  { id: "cv-competences", title: "Compétences" },
  { id: "cv-langues", title: "Langues" },
  { id: "cv-projets", title: "Projets" },
  { id: "cv-interets", title: "Centres d'intérêt" },
];

/** Un PDF ne s'affiche en <iframe> que s'il est servi par le site lui-même (CSP `frame-src 'self'`). */
function isSameOrigin(url: string): boolean {
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

function Section({ id, title, children, index }: { id: string; title: string; children: ReactNode; index: number }) {
  const reveal = useScrollReveal(index);
  return (
    <m.section {...reveal} id={id} aria-labelledby={`${id}-titre`} className="mt-7 scroll-mt-6">
      <h2
        id={`${id}-titre`}
        className="mb-3 border-b border-black/10 pb-1.5 text-[11.5px] font-bold tracking-[0.14em] text-[var(--accent-text-l)] uppercase"
      >
        {title}
      </h2>
      {children}
    </m.section>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-[#f0f0f3] px-2.5 py-[3px] text-[12px] font-medium text-[#3a3a3c]">
      {children}
    </span>
  );
}

function Stack({ items }: { items: string[] }) {
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {items.map((tech) => (
        <TechBadge key={tech} name={tech} className="px-1.5 py-0 text-[11px]" />
      ))}
    </span>
  );
}

function Timeline({ entries }: { entries: CvEntry[] }) {
  return (
    <ol className="relative ml-1.5 border-l border-black/10">
      {entries.map((entry) => {
        const period = [entry.start, entry.end].filter(Boolean).join(" — ");
        return (
          <li key={`${entry.title}-${entry.org}`} className="relative pb-5 pl-5 last:pb-0">
            <span
              aria-hidden="true"
              className="absolute top-1.5 -left-[5px] h-2.5 w-2.5 rounded-full bg-[var(--accent-l)] ring-4 ring-[#fff]"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h3 className="text-[14px] font-semibold text-[#1d1d1f]">{entry.title}</h3>
              {period && <span className="text-[12px] text-[#6e6e73] tabular-nums">{period}</span>}
            </div>
            <p className="text-[13px] text-[var(--accent-text-l)]">
              {entry.org}
              {entry.location && <span className="text-[#6e6e73]"> · {entry.location}</span>}
            </p>
            {entry.description && (
              <p className="mt-1 text-[13px] leading-relaxed text-[#424245]">{entry.description}</p>
            )}
            {entry.bullets && (
              <ul className="mt-2 grid gap-2.5">
                {entry.bullets.map((bullet) => (
                  <li key={bullet.name} className="text-[13px] leading-relaxed text-[#424245]">
                    <span className="font-semibold text-[#1d1d1f]">{bullet.name}</span> : {bullet.text}
                    <Stack items={bullet.stack} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Version texte du CV (CONTENT §4), lisible au lecteur d'écran et zoomable. */
function CvPage({ zoom }: { zoom: number }) {
  const links = [
    { id: "github", label: "GitHub", url: cv.links.github, icon: <GithubIcon size={13} /> },
    { id: "linkedin", label: "LinkedIn", url: cv.links.linkedin, icon: <LinkedinIcon size={13} /> },
    { id: "website", label: "ressane.fr", url: cv.links.website, icon: <ExternalLink size={12} aria-hidden="true" /> },
  ];
  return (
    <article
      data-paper=""
      className="mx-auto max-w-full bg-[#fff] px-6 pt-8 pb-12 text-[#1d1d1f] shadow-[0_0_0_0.5px_rgb(0_0_0/0.4),0_10px_30px_rgb(0_0_0/0.45)] @[600px]:px-12 @[600px]:pt-11 @[600px]:pb-14"
      style={{ width: 760, zoom }}
      data-testid="cv-page"
    >
      <header className="flex flex-wrap items-center gap-5">
        <Avatar size={84} className="!ring-black/10" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[26px] leading-tight font-bold tracking-tight">{cv.name}</h1>
          <p className="mt-0.5 text-[14px] text-[#515154]" data-testid="cv-title">
            {cv.title} · {cv.location}
          </p>
          <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]" aria-label="Liens">
            {links.map((link) => (
              <li key={link.id}>
                <a
                  {...externalLinkProps(link.url, link.label)}
                  className="inline-flex items-center gap-1.5 text-[var(--accent-text-l)] hover:underline"
                  data-testid={`social-${link.id}`}
                >
                  {link.icon} {link.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </header>

      <Section id="cv-profil" title="Profil" index={0}>
        <p className="text-[13.5px] leading-relaxed text-[#424245]">{cv.profile}</p>
      </Section>

      <Section id="cv-experiences" title="Expérience" index={1}>
        <Timeline entries={cv.experiences} />
      </Section>

      <Section id="cv-formation" title="Formation" index={2}>
        <Timeline entries={cv.education} />
      </Section>

      <Section id="cv-competences" title="Compétences" index={3}>
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {cv.skillGroups.map((group) => (
            <div key={group.id}>
              <h3 className="text-[13px] font-semibold">{group.label}</h3>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {group.items.map((item) => (
                  <TechBadge key={item} name={item} className="px-2.5 py-[3px] text-[12px]" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="cv-langues" title="Langues" index={4}>
        <div className="flex flex-wrap gap-2">
          {cv.languages.map((language) => (
            <Chip key={language}>{language}</Chip>
          ))}
        </div>
      </Section>

      <Section id="cv-projets" title="Projets" index={5}>
        <ul className="grid gap-3">
          {cv.projects.map((project) => (
            <li key={project.name} className="text-[13px] leading-relaxed text-[#424245]">
              <span className="font-semibold text-[#1d1d1f]">{project.name}</span> : {project.text}
              <Stack items={project.stack} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="cv-interets" title="Centres d'intérêt" index={6}>
        <div className="flex flex-wrap gap-2">
          {cv.interests.map((interest) => (
            <Chip key={interest}>{interest}</Chip>
          ))}
        </div>
      </Section>
    </article>
  );
}

function PdfView({ url, zoom }: { url: string; zoom: number | null }) {
  if (!isSameOrigin(url)) {
    return (
      <div className="grid h-full place-items-center p-6 text-center" data-testid="cv-pdf-external">
        <div className="max-w-[340px]">
          <p className="text-[13.5px] text-white/80">
            Ce PDF est hébergé sur un autre site et ne peut pas s'afficher ici.
          </p>
          <a
            {...externalLinkProps(url, "Ouvrir le PDF")}
            className="mt-3 inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-mac-accent px-3 text-[12.5px] font-medium text-white"
          >
            <ExternalLink size={13} aria-hidden="true" /> Ouvrir le PDF
          </a>
        </div>
      </div>
    );
  }
  // iOS / iPadOS : l'<iframe> PDF reste blanche → carte « Ouvrir » / « Télécharger ».
  if (isIOS()) return <PdfCard url={url} fileName={cv.fileName} testId="cv-pdf-card" />;
  // Paramètres d'ouverture PDF standard : sans barre d'outils du lecteur, zoom piloté par Aperçu.
  const params = `toolbar=0&navpanes=0&view=FitH${zoom === null ? "" : `&zoom=${Math.round(zoom * 100)}`}`;
  return (
    <iframe
      data-rr-block
      allow="microphone 'none'; camera 'none'; geolocation 'none'"
      key={`${url}#${params}`}
      src={`${url}#${params}`}
      title={`${cv.fileName} (aperçu du PDF)`}
      className="h-full w-full border-0 bg-mac-canvas"
      data-testid="cv-pdf-frame"
    />
  );
}

/** CV façon Aperçu : PDF réel (settings.cvUrl) ou version texte, vignette et plan à gauche, zoom et téléchargement. */
export default function CvApp({ route }: AppProps) {
  const pdfUrl = useCvUrl();
  const cvSetting = useSettingsStore((s) => s.settings.cvUrl);
  const cvLabel = useSettingsStore((s) => s.settings.cvButton.label);
  const routeView: View = route[0] === "texte" ? "texte" : "pdf";
  const [view, setView] = useState<View>(routeView);
  const [lastRouteView, setLastRouteView] = useState(routeView);
  if (lastRouteView !== routeView) {
    setLastRouteView(routeView);
    setView(routeView);
  }
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const zoom = zoomIndex === null ? null : ZOOMS[zoomIndex];

  const zoomOut = () => setZoomIndex((i) => (i === null ? FIT_PREV : Math.max(0, i - 1)));
  const zoomIn = () => setZoomIndex((i) => (i === null ? FIT_NEXT : Math.min(ZOOMS.length - 1, i + 1)));
  const goTo = (id: string) => {
    setView("texte");
    requestAnimationFrame(() =>
      scrollRef.current?.querySelector(`#${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  return (
    <div className="@container h-full" data-testid="cv-app" data-view={view}>
      <div className="grid h-full grid-cols-1 @[600px]:grid-cols-[168px_minmax(0,1fr)]">
        <aside
          className="hidden min-h-0 flex-col items-center overflow-y-auto px-3 pt-2 pb-4 @[600px]:flex"
          aria-label="Vignettes et plan du CV"
        >
          <button
            type="button"
            onClick={() => (view === "texte" ? scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" }) : undefined)}
            className="rounded-[4px] p-1 ring-[3px] ring-mac-blue/80 outline-none focus-visible:ring-white"
            aria-label="Page 1"
            aria-current="page"
          >
            <span
              aria-hidden="true"
              className="block h-[132px] w-[102px] overflow-hidden rounded-[2px] bg-[#fff] p-2 shadow-[0_2px_6px_rgb(0_0_0/0.4)]"
            >
              <span className="flex items-center gap-1.5">
                <span className="h-5 w-5 rounded-full bg-[#c7d7ee]" />
                <span className="h-1.5 w-12 rounded bg-[#1d1d1f]/70" />
              </span>
              {Array.from({ length: 11 }, (_, i) => (
                <span
                  key={i}
                  className="mt-[5px] block h-[3px] rounded bg-[#d2d2d7]"
                  style={{ width: `${60 + ((i * 37) % 40)}%` }}
                />
              ))}
            </span>
          </button>
          <span className="mt-1.5 text-[11px] text-white/60" aria-hidden="true">
            1
          </span>
          <nav className="mt-4 w-full" aria-label="Plan">
            <p className="mb-1 px-1.5 text-[11px] font-semibold text-white/60" aria-hidden="true">
              Plan
            </p>
            {OUTLINE.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goTo(item.id)}
                className="block w-full truncate rounded-[5px] px-1.5 py-[3px] text-left text-[12px] text-white/75 hover:bg-white/[0.07]"
                data-testid={`cv-outline-${item.id.replace("cv-", "")}`}
              >
                {item.title}
              </button>
            ))}
          </nav>
        </aside>

        <div className="flex min-h-0 flex-col bg-mac-canvas">
          <div className="flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-mac-edge bg-mac-toolbar px-3 py-1.5 select-none">
            <span className="min-w-0 truncate text-[12px] text-white/60">
              {view === "pdf" ? "Document PDF" : "Version texte"}
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <SegmentedControl
                label="Affichage du CV"
                value={view}
                onChange={setView}
                options={[
                  { value: "pdf", label: "PDF", testId: "cv-view-pdf" },
                  { value: "texte", label: "Texte", testId: "cv-view-text" },
                ]}
              />
              <div className="flex overflow-hidden rounded-[6px] bg-white/[0.08] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)]">
                <button
                  type="button"
                  aria-label="Zoom arrière"
                  disabled={zoomIndex === 0}
                  onClick={zoomOut}
                  className="grid h-[24px] w-[28px] place-items-center text-white/80 hover:bg-white/10 disabled:opacity-35"
                  data-testid="cv-zoom-out"
                >
                  <Minus size={13} aria-hidden="true" />
                </button>
                <span className="w-px bg-black/40" />
                <button
                  type="button"
                  aria-label="Zoom avant"
                  disabled={zoomIndex === ZOOMS.length - 1}
                  onClick={zoomIn}
                  className="grid h-[24px] w-[28px] place-items-center text-white/80 hover:bg-white/10 disabled:opacity-35"
                  data-testid="cv-zoom-in"
                >
                  <Plus size={13} aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setZoomIndex(null)}
                className="w-[52px] rounded-[5px] text-center text-[11.5px] text-white/75 tabular-nums hover:bg-white/10"
                aria-label={zoom === null ? "Ajusté à la largeur" : `${Math.round(zoom * 100)} %, ajuster à la largeur`}
                data-testid="cv-zoom-level"
              >
                {zoom === null ? "Ajusté" : `${Math.round(zoom * 100)} %`}
              </button>
              <a
                {...cvDownloadProps(cvSetting)}
                className="inline-flex h-[24px] items-center gap-1.5 rounded-[6px] bg-mac-accent px-2.5 text-[12px] font-medium text-white hover:brightness-110"
                data-testid="cv-download"
              >
                <Download size={13} aria-hidden="true" /> {cvLabel}
              </a>
            </div>
          </div>

          {view === "pdf" ? (
            <div className="min-h-0 flex-1" data-testid="cv-pdf">
              <PdfView url={pdfUrl} zoom={zoom} />
            </div>
          ) : (
            <div
              ref={scrollRef}
              role="region"
              aria-label="CV, version texte"
              tabIndex={0}
              className="min-h-0 flex-1 overflow-auto overscroll-contain px-3 py-4 outline-none select-text focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:ring-inset @[600px]:px-6 @[600px]:py-7"
            >
              <CvPage zoom={zoom ?? 1} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
