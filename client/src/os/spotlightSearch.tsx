import { useMemo, type ReactNode } from "react";
import { FileText, FolderOpen, Link2 } from "lucide-react";
import { POSTS_PATH } from "@/api/blog";
import { PROJECTS_PATH } from "@/api/projects";
import type { ItemsResponse, Paginated, PostSummary, Project } from "@/api/types";
import { apps, type AppId } from "@/apps/registry";
import { cv } from "@/content/cv";
import { profile } from "@/content/profile";
import { useFetch } from "@/hooks/useFetch";
import { openUrl } from "@/lib/openUrl";
import { useIsAuthenticated } from "@/store/auth";

/** Index de recherche Spotlight, partagé par le panneau du bureau et la page Spotlight de l'iPhone (v1.12). */
export type SpotlightResult = {
  id: string;
  group: "Applications" | "Projets" | "Articles" | "Documents" | "Liens";
  title: string;
  subtitle?: string;
  icon: ReactNode;
  keywords: string;
  run: () => void;
};

/** Minuscules sans accents, pour une recherche tolérante. */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const APP_KEYWORDS: Partial<Record<AppId, string>> = {
  terminal: "console shell commande ligne zsh",
  safari: "navigateur web internet github linkedin profil depots",
  quicktime: "video lecteur film player",
  arcade: "jeux games dossier snake echecs tetris",
  snake: "jeu serpent game",
  chess: "echecs jeu game ia",
  tetris: "jeu briques blocs game",
  music: "musique audio morceaux playlist lecteur son",
  projects: "finder realisations portfolio travaux",
  cv: "curriculum experience formation competences apercu pdf",
  blog: "notes articles ecrits",
  contact: "mail message email ecrire",
  messages: "chat discussion discuter parler direct",
  about: "moi presentation bio qui",
  admin: "reglages systeme administration parametres",
  login: "connexion administrateur",
  privacy: "cookies confidentialite donnees vie privee rgpd session droits",
  maps: "plans carte lieux reperes lyon itineraire",
  earth: "terre globe monde planete satellite gps coordonnees",
  skull: "bras main anatomie os squelette 3d fibonacci",
  assistant: "ressane code rcode assistant questions reponses aide",
  notes: "notes recommandations avis temoignages recommander",
};

export const GROUP_ORDER: SpotlightResult["group"][] = ["Applications", "Documents", "Projets", "Articles", "Liens"];
const MAX_PER_GROUP = 5;

/** Résultats groupés (5 par groupe) ; requête vide → applications seules. `open` ouvre une app (fenêtre ou écran). */
export function useSpotlightResults(query: string, open: (appId: AppId, route?: string[]) => void): SpotlightResult[] {
  const authenticated = useIsAuthenticated();
  const projects = useFetch<ItemsResponse<Project>>(PROJECTS_PATH);
  const posts = useFetch<Paginated<PostSummary>>(POSTS_PATH, { query: { limit: 50 } });

  const all = useMemo<SpotlightResult[]>(() => {
    const appSpotlightResults = apps
      .filter((app) => (authenticated ? app.id !== "login" : !app.requiresAuth))
      .map<SpotlightResult>((app) => ({
        id: `app-${app.id}`,
        group: "Applications",
        title: app.id === "admin" ? "Réglages Système" : app.title,
        icon: <img src={app.icon} alt="" className="h-7 w-7" />,
        keywords: `${app.title} ${APP_KEYWORDS[app.id] ?? ""}`,
        run: () => open(app.id),
      }));
    const projectSpotlightResults = (projects.data?.items ?? []).map<SpotlightResult>((project) => ({
      id: `project-${project.slug}`,
      group: "Projets",
      title: project.title,
      subtitle: project.tagline,
      icon: <FolderOpen size={20} className="text-accent-soft" />,
      keywords: `${project.title} ${project.tagline} ${project.stack.join(" ")}`,
      run: () => open("projects", [project.slug]),
    }));
    const postSpotlightResults = (posts.data?.items ?? []).map<SpotlightResult>((post) => ({
      id: `post-${post.slug}`,
      group: "Articles",
      title: post.title,
      subtitle: post.excerpt,
      icon: <FileText size={20} className="text-[#ffd60a]" />,
      keywords: `${post.title} ${post.excerpt} ${post.tags.join(" ")}`,
      run: () => open("blog", [post.slug]),
    }));
    const links: SpotlightResult[] = [
      ...profile.socials.map<SpotlightResult>((social) => ({
        id: `link-${social.id}`,
        group: "Liens",
        title: social.label,
        subtitle: social.url.replace(/^https?:\/\//, ""),
        icon: <Link2 size={18} className="text-white/70" />,
        keywords: `${social.label} reseau social`,
        run: () => openUrl(social.url),
      })),
      {
        id: "link-cv",
        group: "Documents",
        title: cv.fileName,
        subtitle: "Ouvrir dans Aperçu",
        icon: <FileText size={18} className="text-[#ff6961]" />,
        keywords: "cv pdf telecharger curriculum apercu",
        run: () => open("cv"),
      } satisfies SpotlightResult,
    ];
    return [...appSpotlightResults, ...projectSpotlightResults, ...postSpotlightResults, ...links];
  }, [authenticated, open, posts.data, projects.data]);

  const results = useMemo(() => {
    const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const matching = terms.length
      ? all.filter((r) => {
          const haystack = normalize(`${r.title} ${r.keywords}`);
          return terms.every((term) => haystack.includes(term));
        })
      : all.filter((r) => r.group === "Applications");
    return GROUP_ORDER.flatMap((group) => matching.filter((r) => r.group === group).slice(0, MAX_PER_GROUP));
  }, [all, query]);

  return results;
}
