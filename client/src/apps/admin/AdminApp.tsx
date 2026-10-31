import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Accessibility,
  BookOpen,
  Mic,
  PanelTop,
  Trash2,
  Bot,
  ChevronLeft,
  ChevronRight,
  Dock as DockIcon,
  Hand,
  Lightbulb,
  Map as MapIcon,
  NotebookPen,
  SwatchBook,
  Egg,
  ChartLine,
  ShieldCheck,
  Clapperboard,
  History,
  Power,
  FolderKanban,
  Bell,
  LayoutGrid,
  CalendarDays,
  Monitor,
  Music,
  Inbox,
  BriefcaseBusiness as LinkedinIcon,
  SquareTerminal,
  LogOut,
  MessageCircle,
  Newspaper,
  Palette,
  Search,
  Target,
  UserCog,
} from "lucide-react";
import { fetchMe, logout } from "@/api/auth";
import { MESSAGES_PATH } from "@/api/contact";
import type { ContactMessage, Paginated } from "@/api/types";
import { Button, EmptyState, LoadingState, cn } from "@/components/ui";
import { useToolbarSlot } from "@/os/Window/toolbarSlot";
import { profile } from "@/content/profile";
import { useFetch } from "@/hooks/useFetch";
import { useAdminChatStore } from "@/store/adminChat";
import { useAuthStore, useIsAuthenticated } from "@/store/auth";
import { useWindowsStore } from "@/store/windows";
import type { AppProps } from "../registry";
import { Avatar } from "../shared/Avatar";
import { AccountAdmin } from "./account/AccountAdmin";
import { AppearanceAdmin } from "./appearance/AppearanceAdmin";
import { ChatAdmin } from "./chat/ChatAdmin";
import { PostsAdmin } from "./blog/PostsAdmin";
import { MessagesInbox } from "./messages/MessagesInbox";
import { ProjectsAdmin } from "./projects/ProjectsAdmin";
import { ProspectionAdmin } from "./prospection/ProspectionAdmin";
import { TerminalAdmin } from "./terminal/TerminalAdmin";
import { EggsAdmin } from "./eggs/EggsAdmin";
import { DesktopAdmin } from "./desktop/DesktopAdmin";
import { BootAdmin } from "./boot/BootAdmin";
import { HistoryAdmin } from "./history/HistoryAdmin";
import { RgpdAdmin } from "./rgpd/RgpdAdmin";
import { VisitsAdmin } from "./visits/VisitsAdmin";
import { LinkedinAdmin } from "./linkedin/LinkedinAdmin";
import { MusicAdmin } from "./media/MusicAdmin";
import { VideosAdmin } from "./media/VideosAdmin";
import { ThemeAdmin } from "./theme/ThemeAdmin";

// v1.11 — sections chargées à la demande (MapPicker / maplibre seulement à l'ouverture de « Plans »).
const PlacesAdmin = lazy(async () => ({ default: (await import("./places/PlacesAdmin")).PlacesAdmin }));
const HintsAdmin = lazy(async () => ({ default: (await import("./hints/HintsAdmin")).HintsAdmin }));
const AssistantAdmin = lazy(async () => ({ default: (await import("./assistant/AssistantAdmin")).AssistantAdmin }));
const SkullAdmin = lazy(async () => ({ default: (await import("./skull/SkullAdmin")).SkullAdmin }));
// v1.12 — sections chargées à la demande (Tiptap/dnd-kit seulement dans l'éditeur de blocs).
const BookAdmin = lazy(async () => ({ default: (await import("./book/BookAdmin")).BookAdmin }));
const TrashAdmin = lazy(async () => ({ default: (await import("./trash/TrashAdmin")).TrashAdmin }));
const VoiceAdmin = lazy(async () => ({ default: (await import("./voice/VoiceAdmin")).VoiceAdmin }));
const NotificationsAdmin = lazy(async () => ({
  default: (await import("./notifications/NotificationsAdmin")).NotificationsAdmin,
}));
const CalendarAdmin = lazy(async () => ({ default: (await import("./calendar/CalendarAdmin")).CalendarAdmin }));
const WidgetsAdmin = lazy(async () => ({ default: (await import("./widgets/WidgetsAdmin")).WidgetsAdmin }));
const MenuBarAdmin = lazy(async () => ({ default: (await import("./menubar/MenuBarAdmin")).MenuBarAdmin }));
const RecommendationsAdmin = lazy(async () => ({
  default: (await import("./recommendations/RecommendationsAdmin")).RecommendationsAdmin,
}));

type SectionId =
  | "apparence"
  | "themes"
  | "dock"
  | "barre-de-menus"
  | "accessibilite"
  | "plans"
  | "indices"
  | "assistant"
  | "skull"
  | "recommandations"
  | "bureau"
  | "widgets"
  | "notifications"
  | "calendrier"
  | "demarrage"
  | "linkedin"
  | "historique"
  | "compte"
  | "projets"
  | "blog"
  | "livre"
  | "corbeille"
  | "vocaux"
  | "videos"
  | "musique"
  | "prospection"
  | "messages"
  | "chat"
  | "terminal"
  | "eggs"
  | "visites"
  | "rgpd";

type Section = {
  id: SectionId;
  label: string;
  icon: ComponentType<{ size?: number }>;
  color: string;
  group: number;
  /** Mots-clés de la recherche (comme Réglages Système : on trouve un réglage, pas seulement un panneau). */
  keywords: string;
};

/** Sections, groupées comme dans Réglages Système (icônes carrées arrondies colorées). */
const SECTIONS: Section[] = [
  {
    id: "apparence",
    label: "Apparence",
    icon: Palette,
    color: "from-[#ffb340] to-[#c2410c]",
    group: 0,
    keywords:
      "fond d'écran vidéo image scène accent couleur photo widget texte d'accueil bouton cv visiteurs confidentialité notification",
  },
  {
    id: "themes",
    label: "Thèmes",
    icon: SwatchBook,
    color: "from-[#5ac8fa] to-[#0a84ff]",
    group: 0,
    keywords: "thème surlignage matériaux opacité flou fenêtres arrondi ombres boutons graphite exporter importer",
  },
  {
    id: "dock",
    label: "Dock et barre de menus",
    icon: DockIcon,
    color: "from-[#3a3a3c] to-[#1c1c1e]",
    group: 0,
    keywords: "dock taille agrandissement position gauche droite barre de menus opaque translucide",
  },
  {
    id: "barre-de-menus",
    label: "Barre de menus",
    icon: PanelTop,
    color: "from-[#5ac8fa] to-[#0a84ff]",
    group: 0,
    keywords: "disponibilité statut batterie wi-fi connexions réseau créneaux retour",
  },
  {
    id: "accessibilite",
    label: "Accessibilité",
    icon: Accessibility,
    color: "from-[#3b8fe0] to-[#0a66c2]",
    group: 0,
    keywords: "contraste transparence animations mouvement curseur taille du texte police",
  },
  {
    id: "bureau",
    label: "Bureau",
    icon: Monitor,
    color: "from-[#7d7aff] to-[#5e5ce6]",
    group: 0,
    keywords: "icônes raccourcis disposition widgets",
  },
  {
    id: "widgets",
    label: "Widgets",
    icon: LayoutGrid,
    color: "from-[#ffb340] to-[#ff8a00]",
    group: 0,
    keywords: "widgets compétences skills technos icônes note lien horloge compte à rebours citation",
  },
  {
    id: "notifications",
    label: "Notifications",
    icon: Bell,
    color: "from-[#ff5f57] to-[#e0443e]",
    group: 0,
    keywords: "notifications push téléphone iphone ordinateur alertes messages",
  },
  {
    id: "demarrage",
    label: "Démarrage",
    icon: Power,
    color: "from-[#3a3a3c] to-[#1c1c1e]",
    group: 0,
    keywords: "boot ms-dos écran de démarrage lignes",
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    icon: LinkedinIcon,
    color: "from-[#3b8fe0] to-[#0a66c2]",
    group: 1,
    keywords: "profil expériences formation compétences badge",
  },
  {
    id: "projets",
    label: "Projets",
    icon: FolderKanban,
    color: "from-[#ffa94d] to-[#d9480f]",
    group: 1,
    keywords: "portfolio réalisations",
  },
  {
    id: "blog",
    label: "Blog",
    icon: Newspaper,
    color: "from-[#ffb340] to-[#ff8a00]",
    group: 1,
    keywords: "articles publications",
  },
  {
    id: "livre",
    label: "Livre",
    icon: BookOpen,
    color: "from-[#ff8a65] to-[#d84315]",
    group: 1,
    keywords: "bande dessinée bd albums planches cases bulles",
  },
  {
    id: "corbeille",
    label: "Corbeille",
    icon: Trash2,
    color: "from-[#a1a1a6] to-[#636366]",
    group: 1,
    keywords: "finder fichiers dossiers documents",
  },
  {
    id: "videos",
    label: "Vidéos",
    icon: Clapperboard,
    color: "from-[#ff9f0a] to-[#b45309]",
    group: 1,
    keywords: "quicktime",
  },
  {
    id: "musique",
    label: "Musique",
    icon: Music,
    color: "from-[#4be37f] to-[#139a43]",
    group: 1,
    keywords: "morceaux audio pistes",
  },
  {
    id: "plans",
    label: "Plans",
    icon: MapIcon,
    color: "from-[#5fd77a] to-[#1f9d55]",
    group: 1,
    keywords: "carte repères lieux adresse précision terre",
  },
  {
    id: "recommandations",
    label: "Recommandations",
    icon: NotebookPen,
    color: "from-[#ffd60a] to-[#d9a400]",
    group: 1,
    keywords: "notes avis témoignages modération",
  },
  {
    id: "assistant",
    label: "Assistant",
    icon: Bot,
    color: "from-[#bf5af2] to-[#8944ab]",
    group: 1,
    keywords: "ressane code rcode questions réponses",
  },
  {
    id: "skull",
    label: "Bras et main",
    icon: Hand,
    color: "from-[#e6e6e8] to-[#8e8e93]",
    group: 1,
    keywords: "skull anatomie os zones fibonacci",
  },
  {
    id: "terminal",
    label: "Terminal",
    icon: SquareTerminal,
    color: "from-[#636366] to-[#2c2c2e]",
    group: 1,
    keywords: "commandes",
  },
  {
    id: "eggs",
    label: "Easter eggs",
    icon: Egg,
    color: "from-[#ffcc4d] to-[#e08600]",
    group: 1,
    keywords: "surprises déclencheurs konami géo fibonacci",
  },
  {
    id: "indices",
    label: "Indices",
    icon: Lightbulb,
    color: "from-[#ffd60a] to-[#ff9f0a]",
    group: 1,
    keywords: "fibonacci fil suite indices cachés",
  },
  {
    id: "historique",
    label: "Historique",
    icon: History,
    color: "from-[#8e8e93] to-[#48484a]",
    group: 1,
    keywords: "commandes tapées terminal",
  },
  {
    id: "visites",
    label: "Visites",
    icon: ChartLine,
    color: "from-[#da8fff] to-[#8944ab]",
    group: 2,
    keywords: "audience statistiques parcours sessions rejeu replay",
  },
  {
    id: "rgpd",
    label: "RGPD",
    icon: ShieldCheck,
    color: "from-[#8e8e93] to-[#48484a]",
    group: 2,
    keywords: "registre traitements conservation données personnelles",
  },
  {
    id: "prospection",
    label: "Prospection",
    icon: Target,
    color: "from-[#ff5e8a] to-[#e6194b]",
    group: 2,
    keywords: "clients relances",
  },
  {
    id: "calendrier",
    label: "Calendrier",
    icon: CalendarDays,
    color: "from-[#ff6b5e] to-[#e0443e]",
    group: 2,
    keywords: "calendrier agenda rendez-vous créneaux réservation disponibilités",
  },
  {
    id: "messages",
    label: "Messages",
    icon: Inbox,
    color: "from-[#5fd77a] to-[#28a745]",
    group: 2,
    keywords: "contact boîte de réception",
  },
  {
    id: "vocaux",
    label: "Messages vocaux",
    icon: Mic,
    color: "from-[#ff6961] to-[#e0352b]",
    group: 2,
    keywords: "mémo vocal audio micro",
  },
  {
    id: "chat",
    label: "Chat",
    icon: MessageCircle,
    color: "from-[#5fd77a] to-[#1f9d55]",
    group: 2,
    keywords: "discussion en direct",
  },
  {
    id: "compte",
    label: "Compte",
    icon: UserCog,
    color: "from-[#a1a1a6] to-[#636366]",
    group: 3,
    keywords: "mot de passe e-mail connexion",
  },
];

const isSection = (value: string | undefined): value is SectionId => SECTIONS.some((s) => s.id === value);

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Barre d'outils unifiée façon Réglages Système : précédent / suivant et titre de la section. */
function AdminToolbar({
  title,
  canBack,
  canForward,
  onBack,
  onForward,
  sidebarShown,
}: {
  title: string;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  sidebarShown: boolean;
}) {
  const nav =
    "grid h-7 w-7 place-items-center rounded-[6px] text-white/75 outline-none hover:bg-white/[0.08] disabled:text-white/25 disabled:hover:bg-transparent focus-visible:ring-2 focus-visible:ring-mac-blue/70";
  return (
    <div className="flex h-full min-w-0 flex-1 items-center gap-1 pr-3">
      {/* La barre latérale occupe 220 px ; la zone d'outils commence à 84 px (après les feux). */}
      {sidebarShown && <div aria-hidden="true" className="w-[144px] shrink-0" />}
      <div className="no-drag flex items-center">
        <button
          type="button"
          className={nav}
          aria-label="Précédent"
          disabled={!canBack}
          onClick={onBack}
          data-testid="admin-back"
        >
          <ChevronLeft size={17} />
        </button>
        <button
          type="button"
          className={nav}
          aria-label="Suivant"
          disabled={!canForward}
          onClick={onForward}
          data-testid="admin-forward"
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <h1 className="ml-1 truncate text-[15px] font-semibold text-white/90" data-testid="admin-pane-title">
        {title}
      </h1>
    </div>
  );
}

export default function AdminApp({ windowId, route }: AppProps) {
  const authenticated = useIsAuthenticated();
  const email = useAuthStore((s) => s.email);
  const setRoute = useWindowsStore((s) => s.setRoute);
  const open = useWindowsStore((s) => s.open);
  const section: SectionId = isSection(route[0]) ? route[0] : "projets";
  const subRoute = isSection(route[0]) ? route.slice(1) : [];
  const navigate = (next: string[]) => setRoute(windowId, [section, ...next]);
  const [search, setSearch] = useState("");
  const chatUnread = useAdminChatStore((s) => s.unreadTotal);
  const toolbarSlot = useToolbarSlot();
  const rootRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(true);
  // Historique de navigation entre sections (chevrons ‹ › de la barre d'outils).
  const [history, setHistory] = useState<{ back: SectionId[]; forward: SectionId[] }>({ back: [], forward: [] });

  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 640));
    observer.observe(node);
    return () => observer.disconnect();
  }, [authenticated]);

  const go = (id: SectionId) => {
    if (id === section) return;
    setHistory((h) => ({ back: [...h.back.slice(-49), section], forward: [] }));
    setRoute(windowId, [id]);
  };
  const back = () => {
    const previous = history.back.at(-1);
    if (!previous) return;
    setHistory((h) => ({ back: h.back.slice(0, -1), forward: [section, ...h.forward] }));
    setRoute(windowId, [previous]);
  };
  const forward = () => {
    const next = history.forward[0];
    if (!next) return;
    setHistory((h) => ({ back: [...h.back, section], forward: h.forward.slice(1) }));
    setRoute(windowId, [next]);
  };
  const pendingRecommendations = useFetch<{ count: number }>(
    authenticated ? "/api/recommendations/pending-count" : null,
  );

  const voiceUnread = useFetch<{ count: number }>(authenticated ? "/api/voice-messages/unread-count" : null);

  const unread = useFetch<Paginated<ContactMessage>>(authenticated ? MESSAGES_PATH : null, {
    query: { unread: true, limit: 1 },
  });

  // Jeton révoqué ailleurs (mot de passe changé…) : les routes « Optionnel » l'ignorent sans 401, donc on vérifie
  // la session à l'ouverture, à chaque changement de section et au retour sur l'onglet (401 → déconnexion).
  useEffect(() => {
    if (!authenticated) return;
    const controller = new AbortController();
    const check = async () => {
      try {
        await fetchMe(controller.signal);
      } catch {
        // 401 : apiFetch déconnecte déjà ; erreur réseau : on ne fait rien.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [authenticated, section]);

  if (!authenticated) {
    return (
      <EmptyState
        title="Connexion requise"
        message="Connectez-vous pour accéder aux réglages."
        action={
          <Button variant="primary" onClick={() => open("login")}>
            Se connecter
          </Button>
        }
      />
    );
  }

  const unreadCount = unread.data?.total ?? 0;
  const badgeFor = (id: SectionId) =>
    id === "messages"
      ? unreadCount
      : id === "chat"
        ? chatUnread
        : id === "recommandations"
          ? (pendingRecommendations.data?.count ?? 0)
          : id === "vocaux"
            ? (voiceUnread.data?.count ?? 0)
            : 0;
  const term = normalize(search.trim());
  const visible = SECTIONS.filter(
    (item) =>
      !term ||
      normalize(item.label).includes(term) ||
      normalize(item.keywords)
        .split(/\s+/)
        .some((word) => word.startsWith(term)),
  );
  const current = SECTIONS.find((s) => s.id === section);

  /** Liste des sections au clavier : ↑/↓, Début/Fin (focus itinérant) ; ↑ sur la première revient à la recherche. */
  const onNavKey = (event: KeyboardEvent<HTMLElement>) => {
    const items = [...(navRef.current?.querySelectorAll<HTMLButtonElement>("[data-admin-nav]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const target =
      event.key === "ArrowDown"
        ? items[Math.min(items.length - 1, index + 1)]
        : event.key === "ArrowUp"
          ? index <= 0
            ? null
            : items[index - 1]
          : event.key === "Home"
            ? items[0]
            : event.key === "End"
              ? items[items.length - 1]
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    if (target === null) {
      rootRef.current?.querySelector<HTMLInputElement>('[data-testid="admin-search"]')?.focus();
      return;
    }
    target.focus();
  };

  return (
    <div ref={rootRef} className="@container h-full" data-testid="admin-app">
      {toolbarSlot &&
        createPortal(
          <AdminToolbar
            title={current?.label ?? "Réglages"}
            canBack={history.back.length > 0}
            canForward={history.forward.length > 0}
            onBack={back}
            onForward={forward}
            sidebarShown={wide}
          />,
          toolbarSlot,
        )}
      <div className="grid h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)] @[640px]:grid-cols-[220px_minmax(0,1fr)] @[640px]:grid-rows-1">
        {/* Écran étroit (mobile) : sections en ligne au-dessus du contenu. */}
        <nav
          className="flex gap-1.5 overflow-x-auto border-b border-white/[0.07] px-3 py-2 @[640px]:hidden"
          aria-label="Sections"
        >
          {SECTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              aria-current={id === section ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-full px-3 py-1 text-[12.5px]",
                id === section ? "bg-mac-accent text-white" : "bg-white/[0.08] text-white/75",
              )}
            >
              {label}
            </button>
          ))}
        </nav>
        <aside className="hidden min-h-0 flex-col px-2.5 pb-2.5 @[640px]:flex" aria-label="Sections">
          <label className="relative mb-2.5 block">
            <Search size={13} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-white/60" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && visible[0]) {
                  event.preventDefault();
                  go(visible[0].id);
                } else if (event.key === "ArrowDown") {
                  event.preventDefault();
                  navRef.current?.querySelector<HTMLButtonElement>("[data-admin-nav]")?.focus();
                } else if (event.key === "Escape" && search) {
                  event.preventDefault();
                  setSearch("");
                }
              }}
              placeholder="Rechercher"
              aria-label="Rechercher une section"
              data-testid="admin-search"
              className="h-[26px] w-full rounded-[6px] bg-white/[0.08] pr-2 pl-7 text-[13px] text-white placeholder:text-white/40 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)] focus:shadow-[0_0_0_3px_rgb(10_132_255/0.55)] focus-visible:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => go("compte")}
            className="mb-3 flex items-center gap-2.5 rounded-[7px] px-1.5 py-1.5 text-left hover:bg-white/[0.06]"
            data-testid="admin-account"
          >
            <Avatar size={36} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-white">{profile.name}</span>
              <span className="block truncate text-[11px] text-white/60">{email ?? "Administrateur"}</span>
            </span>
          </button>
          <nav
            ref={navRef}
            className="flex min-h-0 flex-col overflow-y-auto"
            onKeyDown={onNavKey}
            data-testid="admin-nav"
          >
            {visible.map(({ id, label, icon: Icon, color, group }, index) => {
              const active = id === section;
              const newGroup = index > 0 && visible[index - 1].group !== group;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => go(id)}
                  aria-current={active ? "page" : undefined}
                  data-admin-nav=""
                  tabIndex={active || (!visible.some((v) => v.id === section) && index === 0) ? 0 : -1}
                  data-testid={`admin-nav-${id}`}
                  className={cn(
                    "flex h-[28px] shrink-0 items-center gap-2 rounded-[6px] px-1.5 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
                    newGroup && "mt-3",
                    active ? "bg-mac-accent text-white" : "text-white/85 hover:bg-white/[0.06]",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-[20px] w-[20px] place-items-center rounded-[5px] bg-gradient-to-b text-white shadow-[inset_0_0.5px_0_rgb(255_255_255/0.3),0_0.5px_1px_rgb(0_0_0/0.3)]",
                      color,
                    )}
                  >
                    <Icon size={12} />
                  </span>
                  <span className="flex-1 truncate">{label}</span>
                  {badgeFor(id) > 0 && (
                    <span
                      className={cn(
                        "min-w-[18px] rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums",
                        active ? "bg-white text-mac-blue" : "bg-[#ff453a] text-white",
                      )}
                    >
                      <span className="sr-only">Non lus : </span>
                      {badgeFor(id)}
                    </span>
                  )}
                </button>
              );
            })}
            {visible.length === 0 && <p className="px-2 py-3 text-[12px] text-white/60">Aucun résultat</p>}
          </nav>
          <Button
            variant="ghost"
            size="sm"
            icon={<LogOut size={13} />}
            className="mt-auto justify-start"
            onClick={logout}
            data-testid="admin-logout"
          >
            Se déconnecter
          </Button>
        </aside>
        <section
          className="relative min-h-0 bg-mac-window"
          aria-label={current?.label}
          data-testid={`admin-pane-${section}`}
        >
          {section === "apparence" && <AppearanceAdmin />}
          {(section === "themes" || section === "dock" || section === "accessibilite") && <ThemeAdmin pane={section} />}
          <Suspense fallback={<LoadingState />}>
            {section === "plans" && <PlacesAdmin />}
            {section === "indices" && <HintsAdmin />}
            {section === "assistant" && <AssistantAdmin />}
            {section === "skull" && <SkullAdmin />}
            {section === "recommandations" && (
              <RecommendationsAdmin onPendingChange={() => void pendingRecommendations.refetch()} />
            )}
            {section === "livre" && <BookAdmin route={subRoute} navigate={navigate} />}
            {section === "corbeille" && <TrashAdmin />}
            {section === "vocaux" && <VoiceAdmin onUnreadChange={() => void voiceUnread.refetch()} />}
            {section === "barre-de-menus" && <MenuBarAdmin />}
            {section === "widgets" && <WidgetsAdmin />}
            {section === "notifications" && <NotificationsAdmin />}
            {section === "calendrier" && <CalendarAdmin />}
          </Suspense>
          {section === "bureau" && <DesktopAdmin />}
          {section === "demarrage" && <BootAdmin />}
          {section === "linkedin" && <LinkedinAdmin />}
          {section === "historique" && <HistoryAdmin />}
          {section === "videos" && <VideosAdmin />}
          {section === "musique" && <MusicAdmin />}
          {section === "compte" && <AccountAdmin />}
          {section === "terminal" && <TerminalAdmin />}
          {section === "eggs" && <EggsAdmin />}
          {section === "visites" && <VisitsAdmin route={subRoute} navigate={navigate} />}
          {section === "rgpd" && <RgpdAdmin />}
          {section === "chat" && <ChatAdmin route={subRoute} navigate={navigate} />}
          {section === "projets" && <ProjectsAdmin route={subRoute} navigate={navigate} />}
          {section === "blog" && <PostsAdmin route={subRoute} navigate={navigate} />}
          {section === "prospection" && <ProspectionAdmin route={subRoute} navigate={navigate} />}
          {section === "messages" && (
            <MessagesInbox route={subRoute} navigate={navigate} onUnreadChange={() => void unread.refetch()} />
          )}
        </section>
      </div>
    </div>
  );
}
