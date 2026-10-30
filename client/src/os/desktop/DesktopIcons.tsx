import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Globe } from "lucide-react";
import type { DesktopShortcut } from "@/api/types";
import { m } from "framer-motion";
import { useListItemMotion } from "@/animations";
import { apps, getApp, type AppId } from "@/apps/registry";
import { assetUrl } from "@/lib/api";
import { ResponsiveImage, cn } from "@/components/ui";
import { GithubIcon, LinkedinIcon } from "@/components/ui/BrandIcons";
import { profile } from "@/content/profile";
import { linkHint, openUrl } from "@/lib/openUrl";
import { useIsAuthenticated } from "@/store/auth";
import { useNewPublicationCount } from "@/store/newPublications";
import { useAvatarSrc, useSettingsImageVariants, useSettingsReady, useSettingsStore } from "@/store/settings";
import { useWindowsStore } from "@/store/windows";
import { prefetchProps } from "../prefetch";
import { useDesktopDrag } from "./useDesktopDrag";
import {
  PLACED_LAYER,
  placedStyle,
  placement,
  shortcutItemId,
  useDesktopOverrides,
  useDesktopShortcuts,
} from "./items";
import { DocumentIcon, FolderIcon, GLYPHS, TAGS, type TagColor } from "./FinderIcons";

type ItemAction = { app: AppId; route?: string[] } | { url: string; inSafari?: boolean } | { download: string };

type DesktopItem = {
  /** Identifiant du contrat (`app:projects`, `shortcut:<id>`…). */
  id: string;
  /** Suffixe historique des data-testid `desktop-icon-<testKey>`. */
  testKey: string;
  label: string;
  tag?: TagColor;
  icon: ReactNode;
  action: ItemAction;
  requiresAuth?: boolean;
};

const ICON = 64;

/** Icône d'application (même dessin que dans le Dock), comme un .app posé sur le bureau. */
function AppIcon({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      width={ICON}
      height={ICON}
      className="drop-shadow-[0_3px_5px_rgb(0_0_0/0.4)]"
      style={{ width: ICON, height: ICON }}
    />
  );
}

/** Vignette « Moi.png » : suit la photo de profil réglée dans l'Admin. */
function AvatarThumb() {
  const src = useAvatarSrc();
  const variants = useSettingsImageVariants(useSettingsStore((st) => st.settings.avatarUrl));
  const ready = useSettingsReady();
  if (!ready) return null;
  return (
    <ResponsiveImage
      src={src}
      variants={variants}
      sizes="64px"
      alt=""
      draggable={false}
      className="h-full w-full object-cover object-top"
    />
  );
}

function social(id: "github" | "linkedin") {
  return profile.socials.find((s) => s.id === id)?.url ?? "#";
}

const ITEMS: DesktopItem[] = [
  {
    id: "app:projects",
    testKey: "projects",
    label: "PROJETS",
    tag: "orange",
    icon: <FolderIcon color="orange" glyph={GLYPHS.code} size={ICON} />,
    action: { app: "projects" },
  },
  {
    id: "app:blog",
    testKey: "blog",
    label: "Blog",
    icon: <AppIcon src={getApp("blog").icon} />,
    action: { app: "blog" },
  },
  {
    id: "app:contact",
    testKey: "contact",
    label: "CONTACT",
    tag: "green",
    icon: <FolderIcon color="green" glyph={GLYPHS.mail} size={ICON} />,
    action: { app: "contact" },
  },
  {
    id: "app:cv",
    testKey: "cv",
    label: "CV-MESSIOUGHI-RESSANE.pdf",
    icon: (
      <DocumentIcon size={ICON}>
        <rect x="14" y="16" width="20" height="24" rx="2" fill="var(--accent)" opacity="0.85" />
        <path
          d="M40 20h22M40 27h18M40 34h20M14 50h50M14 57h44M14 64h48M14 71h40M14 78h46"
          stroke="#9aa6b8"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <text
          x="40"
          y="94"
          fontSize="9"
          fontWeight="700"
          textAnchor="middle"
          fill="#e5484d"
          fontFamily="-apple-system, sans-serif"
        >
          PDF
        </text>
      </DocumentIcon>
    ),
    action: { app: "cv" },
  },
  {
    id: "app:about",
    testKey: "about",
    label: "Moi.png",
    tag: "orange",
    icon: (
      <span
        className="block overflow-hidden rounded-[3px] bg-[linear-gradient(160deg,#1e3a5f,#0f1f36)] p-0 shadow-[0_3px_6px_rgb(0_0_0/0.45)] ring-2 ring-white"
        style={{ width: ICON * 0.78, height: ICON }}
      >
        <AvatarThumb />
      </span>
    ),
    action: { app: "about" },
  },
  {
    id: "app:arcade",
    testKey: "arcade",
    label: "JEUX",
    tag: "purple",
    icon: <FolderIcon color="purple" glyph={GLYPHS.gamepad} size={ICON} />,
    action: { app: "arcade" },
  },
  {
    id: "app:github",
    testKey: "github",
    label: "GitHub",
    icon: (
      <span className="relative block">
        <DocumentIcon size={ICON} />
        <span className="absolute inset-x-0 top-[38%] flex justify-center" style={{ color: "#1f2328" }}>
          <GithubIcon size={24} />
        </span>
      </span>
    ),
    action: { url: social("github") },
  },
  {
    id: "app:linkedin",
    testKey: "linkedin",
    label: "LinkedIn",
    icon: (
      <span className="relative block">
        <DocumentIcon size={ICON} />
        <span className="absolute inset-x-0 top-[38%] flex justify-center" style={{ color: "#0a66c2" }}>
          <LinkedinIcon size={24} />
        </span>
      </span>
    ),
    action: { url: social("linkedin") },
  },
  {
    id: "app:admin",
    testKey: "admin",
    label: "RÉGLAGES",
    tag: "gray",
    icon: <FolderIcon color="gray" glyph={GLYPHS.gear} size={ICON} />,
    action: { app: "admin" },
    requiresAuth: true,
  },
];

/** Image d'icône choisie dans l'admin (iconUrl), en remplacement du dessin par défaut. */
function CustomIcon({ src }: { src: string }) {
  return (
    <img
      src={assetUrl(src)}
      alt=""
      draggable={false}
      className="max-h-[64px] max-w-[64px] object-contain drop-shadow-[0_3px_5px_rgb(0_0_0/0.4)]"
    />
  );
}

const VIDEO_RE = /\.(mp4|webm)(\?|#|$)/i;
const PREVIEW_RE = /\.(pdf|png|jpe?g|webp|gif|avif)(\?|#|$)/i;

/** Raccourci créé dans l'admin → élément de bureau (icône par défaut selon l'action). */
function shortcutToItem(shortcut: DesktopShortcut): DesktopItem | null {
  const { action } = shortcut;
  const base = { id: shortcutItemId(shortcut), testKey: `shortcut-${shortcut.id}`, label: shortcut.label };
  if (action.type === "open-app") {
    const app = apps.find((a) => a.id === action.appId);
    if (!app) return null;
    return { ...base, icon: <AppIcon src={app.icon} />, action: { app: app.id }, requiresAuth: app.requiresAuth };
  }
  if (action.type === "open-url") {
    return {
      ...base,
      icon: (
        <span className="relative block">
          <DocumentIcon size={ICON} />
          <span className="absolute inset-x-0 top-[38%] flex justify-center text-[var(--accent-fill)]">
            <Globe size={24} strokeWidth={1.8} />
          </span>
        </span>
      ),
      action: { url: action.url, inSafari: action.inSafari },
    };
  }
  // open-file (API §6 bis) : PDF/image → Aperçu, MP4/WebM → QuickTime, sinon téléchargement.
  const file = [encodeURIComponent(action.url)];
  return {
    ...base,
    icon: <DocumentIcon size={ICON} />,
    action: VIDEO_RE.test(action.url)
      ? { app: "quicktime", route: file }
      : PREVIEW_RE.test(action.url)
        ? { app: "preview", route: file }
        : { download: action.url },
  };
}

/** Téléchargement d'un fichier (raccourci open-file d'un type non affichable). */
function downloadFile(url: string) {
  const link = document.createElement("a");
  link.href = assetUrl(url);
  link.download = "";
  link.rel = "noopener";
  link.click();
}

function DesktopIconButton({
  item,
  index,
  placedAt,
  selected,
  onSelect,
  onOpen,
  onSelectOther,
  tapToOpen,
}: {
  item: DesktopItem;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
  /** Sélectionne l'icône focalisée au clavier. */
  onSelectOther: (button: HTMLButtonElement) => void;
  tapToOpen: boolean;
  /** Position absolue définie dans l'admin (calque plein bureau), sinon emplacement dans la colonne. */
  placedAt?: CSSProperties;
}) {
  const motionProps = useListItemMotion(index);
  const { itemProps, handleKey, moving } = useDesktopDrag(item.id, item.label, placedAt);
  const fresh = useNewPublicationCount(item.id === "app:projects" ? "projects" : item.id === "app:blog" ? "blog" : "");
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (handleKey(event)) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
      return;
    }
    // Flèches : icône précédente / suivante (ordre de la grille), Début / Fin.
    const list = Array.from(
      event.currentTarget
        .closest("[data-testid='desktop-icons']")
        ?.querySelectorAll<HTMLButtonElement>("button[data-icon-id]") ?? [],
    );
    const index = list.indexOf(event.currentTarget);
    const next =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? list[index + 1]
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? list[index - 1]
          : event.key === "Home"
            ? list[0]
            : event.key === "End"
              ? list.at(-1)
              : undefined;
    if (!next) return;
    event.preventDefault();
    next.focus();
    onSelectOther(next);
  };
  return (
    <div {...itemProps} className="relative">
      <m.button
        {...motionProps}
        type="button"
        data-testid={`desktop-icon-${item.testKey}`}
        aria-describedby="desktop-move-hint"
        data-icon-id={item.id}
        aria-pressed={selected}
        onClick={(event) => {
          event.stopPropagation();
          if (tapToOpen) onOpen();
          else onSelect();
        }}
        onDoubleClick={onOpen}
        onKeyDown={onKeyDown}
        {...prefetchProps("app" in item.action ? item.action.app : null)}
        className="group flex w-[120px] flex-col items-center gap-1 rounded-md pt-1 pb-0.5 outline-none select-none"
      >
        <span
          aria-hidden="true"
          className={cn(
            "relative grid h-[74px] w-[84px] place-items-center rounded-[6px] transition-colors",
            selected ? "bg-white/[0.18] ring-1 ring-white/25" : "group-focus-visible:bg-white/10",
            moving && "ring-2 ring-dashed ring-white/80",
            "group-focus-visible:ring-[3px] group-focus-visible:ring-mac-blue/80",
          )}
        >
          {item.icon}
          {fresh > 0 && (
            <span
              className="absolute top-0 right-1.5 grid h-[20px] min-w-[20px] place-items-center rounded-full bg-[#ff3b30] px-1.5 text-[11.5px] font-semibold text-white shadow-[0_1px_3px_rgb(0_0_0/0.4)]"
              data-testid={`desktop-icon-${item.testKey}-badge`}
            >
              {fresh > 99 ? "99+" : fresh}
            </span>
          )}
        </span>
        <span
          className={cn(
            "flex max-w-[120px] items-center gap-1 rounded-[4px] px-1 py-[1px] text-center text-[12px] leading-tight font-medium text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.85),0_0_4px_rgb(0_0_0/0.6),0_0_10px_rgb(0_0_0/0.45)]",
            selected && "bg-mac-accent [text-shadow:none]",
          )}
        >
          {item.tag && (
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/20"
              style={{ background: TAGS[item.tag].dot }}
            />
          )}
          {/* Jamais de coupure au milieu d'un mot : retour à la ligne seulement entre deux mots. */}
          <span className="line-clamp-2 [overflow-wrap:normal] break-normal hyphens-none">{item.label}</span>
          <span className="sr-only">
            {"url" in item.action
              ? `, ${item.action.inSafari ? "s'ouvre dans Safari" : linkHint(item.action.url)}`
              : "download" in item.action
                ? ", télécharger"
                : ", ouvrir"}
            {fresh > 0 && `, ${fresh} nouvelle${fresh > 1 ? "s" : ""} publication${fresh > 1 ? "s" : ""}`}
          </span>
        </span>
      </m.button>
    </div>
  );
}

/** Icônes du bureau (colonne de droite, comme le Finder) : clic = sélection, double-clic = ouverture. */
export function DesktopIcons() {
  const authenticated = useIsAuthenticated();
  const open = useWindowsStore((s) => s.open);
  const [selected, setSelected] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [tapToOpen] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  useEffect(() => {
    const clear = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setSelected(null);
    };
    window.addEventListener("pointerdown", clear);
    return () => window.removeEventListener("pointerdown", clear);
  }, []);

  const overrides = useDesktopOverrides();
  const shortcuts = useDesktopShortcuts();

  // Éléments fixes + raccourcis de l'admin, surcharges appliquées (masquage, libellé, icône).
  const items = [...ITEMS, ...shortcuts.map(shortcutToItem).filter((item): item is DesktopItem => item !== null)]
    .filter((item) => (!item.requiresAuth || authenticated) && !overrides.get(item.id)?.hidden)
    .map((item) => {
      const override = overrides.get(item.id);
      return {
        ...item,
        label: override?.label?.trim() || item.label,
        icon: override?.iconUrl ? <CustomIcon src={override.iconUrl} /> : item.icon,
      };
    });
  const flow = items.filter((item) => !placement(overrides.get(item.id)));
  const placed = items.filter((item) => placement(overrides.get(item.id)));

  const openItem = (item: DesktopItem) => {
    setSelected(item.id);
    if ("app" in item.action) open(item.action.app, item.action.route);
    else if ("download" in item.action) downloadFile(item.action.download);
    else openUrl(item.action.url, { inSafari: item.action.inSafari });
  };

  const button = (item: DesktopItem, index: number, placedAt?: CSSProperties) => (
    <DesktopIconButton
      key={item.id}
      item={item}
      index={index}
      placedAt={placedAt}
      selected={selected === item.id}
      onSelect={() => setSelected(item.id)}
      onOpen={() => openItem(item)}
      onSelectOther={(next) => setSelected(next.dataset.iconId ?? null)}
      tapToOpen={tapToOpen}
    />
  );

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="Icônes du bureau"
      data-testid="desktop-icons"
      className="pointer-events-none absolute inset-0 z-[2] [&_[data-desktop-item]]:pointer-events-auto"
    >
      <div className="desktop-icons absolute top-[40px] right-2 bottom-[96px] grid content-start gap-y-1.5">
        {flow.map((item, index) => button(item, index))}
      </div>
      {placed.length > 0 && (
        <div className={PLACED_LAYER}>
          {placed.map((item, index) => {
            const position = placement(overrides.get(item.id));
            return position ? button(item, flow.length + index, placedStyle(position)) : null;
          })}
        </div>
      )}
    </div>
  );
}
