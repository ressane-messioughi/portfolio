import { useMemo, useState } from "react";
import { ExternalLink, Folder, Pin, Search, SquarePen } from "lucide-react";
import { cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { EXTERNAL_LINK, linkLabel } from "@/lib/openUrl";
import { SidebarHeading } from "../shared/MacSidebar";
import { RecommendForm } from "./RecommendForm";
import { RECOMMENDATIONS_PATH, RELATION_LABELS, isLinkedinUrl, type PublicRecommendation } from "./recommendations";
import { Stars } from "./Stars";

/** Jaune de l'app Notes (accent propre à l'app, comme dans macOS). */
const NOTES_YELLOW = "#e6b422";
type FolderId = "all" | "featured";

const longDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "");

function FolderButton({
  active,
  label,
  count,
  icon,
  onClick,
  testId,
}: {
  active: boolean;
  label: string;
  count: number;
  icon: React.ReactNode;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-testid={testId}
      className={cn(
        "flex h-[28px] w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
        active ? "bg-white/[0.13] text-white" : "text-white/85 hover:bg-white/[0.06]",
      )}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      <span className="text-[11.5px] text-white/60 tabular-nums">{count}</span>
    </button>
  );
}

export default function NotesApp() {
  const { data, error, loading } = useFetch<PublicRecommendation[] | { items: PublicRecommendation[] }>(
    RECOMMENDATIONS_PATH,
    { auth: false },
  );
  const all = useMemo(() => (Array.isArray(data) ? data : (data?.items ?? [])), [data]);
  const [folder, setFolder] = useState<FolderId>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);

  const featuredCount = all.filter((r) => r.featured).length;
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr");
    return all.filter(
      (r) =>
        (folder === "all" || r.featured) &&
        (!needle || `${r.name} ${r.role} ${r.text}`.toLocaleLowerCase("fr").includes(needle)),
    );
  }, [all, folder, query]);
  const selected = visible.find((r) => r.id === selectedId) ?? visible[0] ?? null;

  const compose = (
    <button
      type="button"
      onClick={() => setComposing(true)}
      className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] px-2 text-[12.5px] text-white/85 outline-none hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-mac-blue"
      data-testid="notes-compose"
    >
      <SquarePen size={16} style={{ color: NOTES_YELLOW }} aria-hidden="true" />
      Recommander Ressane
    </button>
  );

  return (
    <div className="@container h-full" data-testid="notes-app">
      <div className="grid h-full grid-cols-[minmax(0,1fr)] @[560px]:grid-cols-[230px_minmax(0,1fr)] @[820px]:grid-cols-[190px_250px_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[820px]:flex" aria-label="Dossiers">
          <SidebarHeading>Portfolio</SidebarHeading>
          <FolderButton
            active={folder === "all"}
            label="Recommandations"
            count={all.length}
            icon={<Folder size={15} style={{ color: NOTES_YELLOW }} aria-hidden="true" />}
            onClick={() => setFolder("all")}
            testId="notes-folder-all"
          />
          <FolderButton
            active={folder === "featured"}
            label="À la une"
            count={featuredCount}
            icon={<Pin size={14} style={{ color: NOTES_YELLOW }} aria-hidden="true" />}
            onClick={() => setFolder("featured")}
            testId="notes-folder-featured"
          />
        </aside>

        <section
          className="hidden min-h-0 flex-col border-r border-mac-edge bg-mac-pane @[560px]:flex"
          aria-label="Liste des recommandations"
        >
          <div className="flex shrink-0 items-center gap-2 px-3 pt-2 pb-2">
            <label className="relative flex-1">
              <span className="sr-only">Rechercher dans les recommandations</span>
              <Search
                size={13}
                className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-white/50"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Rechercher"
                data-testid="notes-search"
                className="h-7 w-full rounded-[7px] bg-white/[0.08] pr-2 pl-7 text-[13px] text-white placeholder:text-white/45 outline-none ring-1 ring-white/[0.06] focus-visible:ring-2 focus-visible:ring-mac-blue"
              />
            </label>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label="Notes">
            {error && (
              <li className="px-2 py-2 text-[12.5px] text-white/60">Impossible de charger les recommandations.</li>
            )}
            {!error && !loading && visible.length === 0 && (
              <li className="px-2 py-2 text-[12.5px] text-white/60">Aucune recommandation pour le moment.</li>
            )}
            {visible.map((r) => {
              const active = !composing && selected?.id === r.id;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(r.id);
                      setComposing(false);
                    }}
                    aria-current={active ? "true" : undefined}
                    data-testid="notes-item"
                    data-id={r.id}
                    className={cn(
                      "w-full cursor-pointer rounded-[7px] px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-mac-blue",
                      active ? "bg-[#e6b422]/30" : "hover:bg-white/[0.05]",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                      {r.featured && <Pin size={11} style={{ color: NOTES_YELLOW }} aria-label="À la une" />}
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="mt-0.5 flex gap-2 text-[12px]">
                      <span className="shrink-0 text-white/75">{shortDate(r.approvedAt)}</span>
                      <span className="truncate text-white/60">{r.text}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <article className="relative flex min-h-0 flex-col bg-mac-window" aria-label="Note">
          <div className="flex h-10 shrink-0 items-center justify-end gap-1 border-b border-white/[0.06] px-3">
            {compose}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {composing ? (
              <RecommendForm onCancel={() => setComposing(false)} />
            ) : selected ? (
              <div className="mx-auto max-w-2xl px-8 pt-4 pb-10" data-testid="notes-detail">
                <p className="text-center text-[11.5px] text-white/60">{longDate(selected.approvedAt)}</p>
                <h2 className="mt-3 text-[24px] font-bold tracking-tight text-white">{selected.name}</h2>
                <p className="mt-0.5 text-[13px] text-white/70">
                  {selected.role} · {RELATION_LABELS[selected.relation]}
                </p>
                <Stars value={selected.rating} size={16} className="mt-2" />
                <p className="mt-4 text-[14.5px] leading-relaxed whitespace-pre-line text-white/90">{selected.text}</p>
                {selected.linkedinUrl && isLinkedinUrl(selected.linkedinUrl) && (
                  <a
                    href={selected.linkedinUrl}
                    target={EXTERNAL_LINK.target}
                    rel="noopener noreferrer nofollow ugc"
                    aria-label={linkLabel(`Profil LinkedIn de ${selected.name}`, selected.linkedinUrl)}
                    className="mt-5 inline-flex cursor-pointer items-center gap-1.5 text-[13px] text-[#64a8ff] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-mac-blue"
                    data-testid="notes-linkedin-link"
                  >
                    <ExternalLink size={14} aria-hidden="true" /> Profil LinkedIn
                  </a>
                )}
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
                <p className="text-[14px] text-white/70">
                  {loading ? "Chargement…" : "Aucune recommandation publiée pour le moment."}
                </p>
              </div>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
