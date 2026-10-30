import { Archive, BookMarked, Building2, Code2, GitFork, Link2, MapPin, RefreshCw, Star, Users } from "lucide-react";
import { GITHUB_PROFILE_PATH } from "@/api/github";
import type { GithubProfile, GithubRepo } from "@/api/types";
import { Spinner } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { EXTERNAL_LINK, NEW_TAB_HINT, newTabLabel } from "@/lib/openUrl";
import { tagColor } from "@/lib/techIcons";
import { AppScroll } from "../../shared/AppScroll";
import { formatShortDate } from "../../shared/format";

const compact = new Intl.NumberFormat("fr-FR", { notation: "compact" });

function RepoCard({ repo }: { repo: GithubRepo }) {
  return (
    <li data-testid="github-repo" data-repo={repo.name}>
      <a
        href={repo.htmlUrl}
        {...EXTERNAL_LINK}
        className="flex h-full flex-col gap-2 rounded-[10px] bg-white/[0.035] p-3.5 shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)] outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
      >
        <span className="flex items-center gap-2">
          <BookMarked size={14} className="shrink-0 text-white/55" aria-hidden="true" />
          <span className="truncate text-[13.5px] font-semibold text-[#64b5ff] [[data-theme=light]_&]:text-[#0969da]">
            {repo.name}
          </span>
          <span className="ml-auto shrink-0 rounded-full px-2 py-[1px] text-[10.5px] text-white/60 shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)]">
            {repo.archived ? "Archivé" : repo.fork ? "Fork" : "Public"}
          </span>
        </span>
        <span className="line-clamp-2 min-h-[2lh] text-[12px] leading-snug text-white/65">
          {repo.description ?? "Pas de description."}
        </span>
        {repo.topics.length > 0 && (
          <span className="flex flex-wrap gap-1">
            {repo.topics.slice(0, 4).map((topic) => (
              <span
                key={topic}
                className="rounded-full bg-[#1f6feb]/20 px-2 py-[1px] text-[10.5px] text-[#9fd0ff] [[data-theme=light]_&]:bg-[#ddf4ff] [[data-theme=light]_&]:text-[#0550ae]"
              >
                {topic}
              </span>
            ))}
          </span>
        )}
        <span className="mt-auto flex items-center gap-3.5 text-[11.5px] text-white/60 tabular-nums">
          {repo.language && (
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: tagColor(repo.language) }}
              />
              {repo.language}
            </span>
          )}
          <span className="flex items-center gap-1" aria-label={`${repo.stars} étoiles`}>
            <Star size={12} aria-hidden="true" /> {repo.stars}
          </span>
          <span className="flex items-center gap-1" aria-label={`${repo.forks} forks`}>
            <GitFork size={12} aria-hidden="true" /> {repo.forks}
          </span>
          {repo.archived && <Archive size={12} aria-label="Archivé" />}
          {repo.pushedAt && <span className="ml-auto">Mis à jour le {formatShortDate(repo.pushedAt)}</span>}
        </span>
        <span className="sr-only">, {NEW_TAB_HINT}</span>
      </a>
    </li>
  );
}

/** Profil GitHub reconstruit depuis GET /api/github/profile (sans logo officiel, sans connexion). */
export function GithubPage({ url }: { url: string }) {
  const { data, loading, error, refetch } = useFetch<GithubProfile>(GITHUB_PROFILE_PATH);

  if (loading && !data) {
    return (
      <div className="grid h-full place-items-center" data-testid="github-page" data-state="loading">
        <Spinner />
      </div>
    );
  }
  if (!data) {
    const upstream = error?.status === 502;
    return (
      <div className="grid h-full place-items-center p-8 text-center" data-testid="github-page" data-state="error">
        <div className="flex max-w-[400px] flex-col items-center gap-3">
          <h2 className="text-[18px] font-semibold text-white">
            {upstream ? "GitHub ne répond pas pour le moment" : "Profil GitHub indisponible"}
          </h2>
          <p className="text-[13px] text-white/65">
            {upstream
              ? "Le service GitHub est momentanément injoignable. Réessayez dans quelques minutes."
              : (error?.message ?? "Le profil n'a pas pu être chargé.")}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-white/10 px-3 text-[13px] text-white hover:bg-white/15"
            >
              <RefreshCw size={13} aria-hidden="true" /> Réessayer
            </button>
            <a
              href={url}
              {...EXTERNAL_LINK}
              aria-label={newTabLabel("Ouvrir sur github.com")}
              className="inline-flex h-8 items-center rounded-[7px] bg-mac-accent px-3 text-[13px] font-medium text-white"
            >
              Ouvrir sur github.com
            </a>
          </div>
        </div>
      </div>
    );
  }

  const { user, repos } = data;
  const own = repos.filter((r) => !r.fork);
  const languages = [...new Set(own.map((r) => r.language).filter((l): l is string => !!l))].slice(0, 6);

  return (
    <AppScroll label="Profil GitHub" className="bg-[#0d1117] [[data-theme=light]_&]:bg-[#fff]">
      <div data-testid="github-page" data-state={data.stale ? "stale" : "ready"}>
        <header className="flex h-12 items-center gap-3 border-b border-white/[0.08] bg-[#010409] px-5 [[data-theme=light]_&]:bg-[#f6f8fa]">
          <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-white text-[#0d1117]">
            <Code2 size={15} />
          </span>
          <span className="text-[13.5px] font-semibold text-white">{user.login}</span>
          <span className="ml-auto text-[11.5px] text-white/55">
            Données publiques · mises à jour le {formatShortDate(data.fetchedAt)}
          </span>
        </header>
        {data.stale && (
          <p
            className="border-b border-[#d29922]/40 bg-[#d29922]/15 px-5 py-2 text-[12px] text-[#fcd34d] [[data-theme=light]_&]:text-[#7d4e00]"
            role="status"
          >
            GitHub ne répond pas : ces informations peuvent dater un peu.
          </p>
        )}
        <div className="mx-auto grid max-w-[1080px] gap-7 px-6 py-6 @[760px]/safari:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-3">
            <img
              src={user.avatarUrl}
              alt={`Avatar de ${user.name ?? user.login}`}
              className="aspect-square w-[160px] rounded-full shadow-[0_0_0_1px_rgb(255_255_255/0.12)] @[760px]/safari:w-full"
            />
            <div>
              <h1 className="text-[22px] leading-tight font-semibold text-white">{user.name ?? user.login}</h1>
              <p className="text-[16px] font-light text-white/60">{user.login}</p>
            </div>
            {user.bio && <p className="text-[13px] leading-relaxed text-white/80">{user.bio}</p>}
            <p className="flex items-center gap-1.5 text-[12.5px] text-white/65 tabular-nums">
              <Users size={14} aria-hidden="true" />
              <strong className="text-white">{compact.format(user.followers)}</strong> abonnés ·{" "}
              <strong className="text-white">{compact.format(user.following)}</strong> abonnements
            </p>
            <ul className="flex flex-col gap-1.5 text-[12.5px] text-white/75">
              {user.company && (
                <li className="flex items-center gap-2">
                  <Building2 size={14} aria-hidden="true" /> {user.company}
                </li>
              )}
              {user.location && (
                <li className="flex items-center gap-2">
                  <MapPin size={14} aria-hidden="true" /> {user.location}
                </li>
              )}
              {user.blog && (
                <li className="flex items-center gap-2">
                  <Link2 size={14} aria-hidden="true" /> <span className="truncate">{user.blog}</span>
                </li>
              )}
            </ul>
            {languages.length > 0 && (
              <div className="border-t border-white/[0.08] pt-3">
                <h2 className="mb-2 text-[13px] font-semibold text-white">Langages</h2>
                <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-[12px] text-white/75">
                  {languages.map((language) => (
                    <li key={language} className="flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: tagColor(language) }}
                      />
                      {language}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
          <section aria-label="Dépôts">
            <nav className="mb-4 flex gap-5 border-b border-white/[0.08] text-[13px]" aria-label="Onglets du profil">
              <span className="-mb-px flex items-center gap-1.5 border-b-2 border-[#f78166] pb-2 font-semibold text-white">
                <BookMarked size={14} aria-hidden="true" /> Dépôts
                <span className="rounded-full bg-white/10 px-1.5 text-[11px] tabular-nums">{user.publicRepos}</span>
              </span>
            </nav>
            {repos.length === 0 ? (
              <p className="py-10 text-center text-[13px] text-white/60">Aucun dépôt public.</p>
            ) : (
              <ul className="grid gap-3 @[620px]/safari:grid-cols-2">
                {repos.map((repo) => (
                  <RepoCard key={repo.fullName} repo={repo} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </AppScroll>
  );
}
