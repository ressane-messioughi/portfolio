import { logout } from "@/api/auth";
import { apps, getApp, type AppId } from "@/apps/registry";
import { cv } from "@/content/cv";
import { profile } from "@/content/profile";
import { useIsAuthenticated } from "@/store/auth";
import { confirmDialog } from "@/store/confirm";
import { useSettingsStore } from "@/store/settings";
import { useUiStore } from "@/store/ui";
import { useActiveWindow, useWindowsStore, type TileLayout } from "@/store/windows";
import {
  bringAllToFront,
  closeActiveWindow,
  fullscreenSupported,
  minimizeActiveWindow,
  minimizeOtherWindows,
  runEditCommand,
  showDesktop,
  toggleFullscreen,
  toggleMaximizeActiveWindow,
  useIsFullscreen,
} from "../windowActions";
import { useBootStore } from "../boot/store";
import type { MenuDefinition, MenuEntry } from "./MenuList";
import { Monogram } from "./Monogram";
import { openUrl } from "@/lib/openUrl";

const SEPARATOR: MenuEntry = { kind: "separator" };

/**
 * « Redémarrer… » (v1.12, pour tous) : confirmation, fermeture des fenêtres puis démarrage rejoué sans
 * rechargement de la page (la session admin, en mémoire et en stockage local, est conservée).
 */
async function restart(): Promise<void> {
  const ok = await confirmDialog({
    title: "Voulez-vous vraiment redémarrer ?",
    message: "Le portfolio va rejouer son démarrage.",
    confirmLabel: "Redémarrer",
    cancelLabel: "Annuler",
  });
  if (!ok) return;
  useWindowsStore.getState().closeAll();
  const { boot } = useSettingsStore.getState().settings;
  useBootStore.getState().replay(boot);
}

/** Placements du menu Fenêtre (v1.11, façon Sequoia). */
const TILE_ENTRIES: [TileLayout, string, string][] = [
  ["fill", "Remplir", "⌃⌥F"],
  ["center", "Centrer", "⌃⌥C"],
  ["left", "Placer à gauche", "⌃⌥←"],
  ["right", "Placer à droite", "⌃⌥→"],
  ["top", "Placer en haut", "⌃⌥↑"],
  ["bottom", "Placer en bas", "⌃⌥↓"],
];

/** Raccourcis du menu Aller (⇧⌘ + lettre), gérés aussi par useGlobalShortcuts. */
export const GO_SHORTCUTS: Partial<Record<AppId, string>> = {
  projects: "P",
  cv: "C",
  blog: "B",
  messages: "D",
  contact: "M",
  about: "A",
};

function social(id: "github" | "linkedin" | "discord"): string {
  return profile.socials.find((s) => s.id === id)?.url ?? profile.domain;
}

/** Nom affiché en gras dans la barre : app au premier plan, sinon « Finder » (le bureau). */
export function useActiveAppName(): string {
  const active = useActiveWindow();
  if (!active) return "Finder";
  const app = getApp(active.appId);
  return app.menuTitle ?? app.title;
}

/** Menus de la barre, recalculés selon l'app active, la connexion et le plein écran. */
export function useMenus(): MenuDefinition[] {
  const authenticated = useIsAuthenticated();
  const active = useActiveWindow();
  const windows = useWindowsStore((s) => s.windows);
  const open = useWindowsStore((s) => s.open);
  const focus = useWindowsStore((s) => s.focus);
  const closeAll = useWindowsStore((s) => s.closeAll);
  const openPanel = useUiStore((s) => s.openPanel);
  const fullscreen = useIsFullscreen();
  const appName = useActiveAppName();
  const noWindow = active === null;
  const settingsApp: AppId = authenticated ? "admin" : "login";

  const logoMenu: MenuDefinition = {
    id: "logo",
    title: <Monogram size={15} />,
    label: "Menu principal",
    testId: "menubar-logo",
    menuTestId: "apple-menu",
    minWidth: 250,
    entries: [
      { label: `À propos de ${profile.firstName}`, onSelect: () => open("about"), testId: "menu-about" },
      SEPARATOR,
      {
        label: authenticated ? "Réglages Système…" : "Connexion administrateur…",
        shortcut: "⇧⌘L",
        onSelect: () => open(settingsApp),
        testId: authenticated ? "menu-admin" : "menu-login",
      },
      { label: "Rechercher…", shortcut: "⌘K", onSelect: () => openPanel("spotlight"), testId: "menu-spotlight" },
      { label: "Confidentialité…", onSelect: () => open("privacy"), testId: "menu-privacy" },
      SEPARATOR,
      { label: "Forcer à quitter…", shortcut: "⌥⌘W", onSelect: closeAll, testId: "menu-close-all" },
      SEPARATOR,
      { label: "Redémarrer…", onSelect: () => void restart(), testId: "menu-restart" },
      ...(authenticated
        ? ([
            SEPARATOR,
            { label: "Se déconnecter…", shortcut: "⇧⌘Q", onSelect: logout, testId: "menu-logout" },
          ] satisfies MenuEntry[])
        : []),
    ],
  };

  const appMenu: MenuDefinition = {
    id: "app",
    title: appName,
    label: appName,
    bold: true,
    testId: "menubar-active-app",
    menuTestId: "menu-dropdown-app",
    entries: [
      {
        label: noWindow ? `À propos de ${profile.firstName}` : `À propos de ${appName}`,
        onSelect: () => open("about"),
        testId: "menu-item-app-about",
      },
      SEPARATOR,
      { label: "Réglages…", shortcut: "⌘,", onSelect: () => open(settingsApp), testId: "menu-item-app-settings" },
      SEPARATOR,
      {
        label: `Masquer ${appName}`,
        shortcut: "⌘H",
        disabled: noWindow,
        onSelect: minimizeActiveWindow,
        testId: "menu-item-hide",
      },
      { label: "Masquer les autres", shortcut: "⌥⌘H", onSelect: minimizeOtherWindows, testId: "menu-item-hide-others" },
      { label: "Tout afficher", onSelect: bringAllToFront, testId: "menu-item-show-all" },
      SEPARATOR,
      {
        label: `Quitter ${appName}`,
        shortcut: "⌘Q",
        disabled: noWindow,
        onSelect: closeActiveWindow,
        testId: "menu-item-quit",
      },
    ],
  };

  const fileMenu: MenuDefinition = {
    id: "file",
    title: "Fichier",
    label: "Fichier",
    testId: "menubar-menu-file",
    menuTestId: "menu-dropdown-file",
    entries: [
      { label: "Nouveau message", shortcut: "⌘N", onSelect: () => open("contact"), testId: "menu-item-new-message" },
      { label: "Ouvrir…", shortcut: "⌘O", onSelect: () => openPanel("spotlight"), testId: "menu-item-open" },
      SEPARATOR,
      {
        label: `Ouvrir ${cv.fileName}`,
        onSelect: () => open("cv"),
        testId: "menu-item-download-cv",
      },
      SEPARATOR,
      {
        label: "Fermer la fenêtre",
        shortcut: "⌘W",
        disabled: noWindow,
        onSelect: closeActiveWindow,
        testId: "menu-item-close",
      },
      {
        label: "Tout fermer",
        shortcut: "⌥⌘W",
        disabled: windows.length === 0,
        onSelect: closeAll,
        testId: "menu-item-close-all",
      },
    ],
  };

  const editMenu: MenuDefinition = {
    id: "edit",
    title: "Édition",
    label: "Édition",
    testId: "menubar-menu-edit",
    menuTestId: "menu-dropdown-edit",
    entries: [
      { label: "Annuler", shortcut: "⌘Z", onSelect: () => void runEditCommand("undo"), testId: "menu-item-undo" },
      { label: "Rétablir", shortcut: "⇧⌘Z", onSelect: () => void runEditCommand("redo"), testId: "menu-item-redo" },
      SEPARATOR,
      { label: "Couper", shortcut: "⌘X", onSelect: () => void runEditCommand("cut"), testId: "menu-item-cut" },
      { label: "Copier", shortcut: "⌘C", onSelect: () => void runEditCommand("copy"), testId: "menu-item-copy" },
      { label: "Coller", shortcut: "⌘V", onSelect: () => void runEditCommand("paste"), testId: "menu-item-paste" },
      {
        label: "Tout sélectionner",
        shortcut: "⌘A",
        onSelect: () => void runEditCommand("selectAll"),
        testId: "menu-item-select-all",
      },
      SEPARATOR,
      { label: "Rechercher", shortcut: "⌘K", onSelect: () => openPanel("spotlight"), testId: "menu-item-find" },
    ],
  };

  const viewMenu: MenuDefinition = {
    id: "view",
    title: "Présentation",
    label: "Présentation",
    testId: "menubar-menu-view",
    menuTestId: "menu-dropdown-view",
    entries: [
      {
        label: active?.maximized ? "Rétablir la taille" : "Agrandir la fenêtre",
        disabled: noWindow,
        onSelect: toggleMaximizeActiveWindow,
        testId: "menu-item-zoom",
      },
      { label: "Afficher le bureau", shortcut: "F11", onSelect: showDesktop, testId: "menu-item-show-desktop" },
      SEPARATOR,
      {
        label: fullscreen ? "Quitter le mode plein écran" : "Passer en plein écran",
        shortcut: "⌃⌘F",
        disabled: !fullscreenSupported(),
        onSelect: () => void toggleFullscreen(),
        testId: "menu-item-fullscreen",
      },
    ],
  };

  const goMenu: MenuDefinition = {
    id: "go",
    title: "Aller",
    label: "Aller",
    testId: "menubar-menu-go",
    menuTestId: "menu-dropdown-go",
    entries: [
      ...apps
        .filter((app) => app.id !== "login" && app.id !== "admin")
        .map((app): MenuEntry => ({
          label: app.title,
          shortcut: GO_SHORTCUTS[app.id] ? `⇧⌘${GO_SHORTCUTS[app.id]}` : undefined,
          icon: <img src={app.icon} alt="" className="h-4 w-4" />,
          onSelect: () => open(app.id),
          testId: `menu-item-go-${app.id}`,
        })),
      SEPARATOR,
      { label: "GitHub", onSelect: () => openUrl(social("github")), testId: "menu-item-go-github" },
      { label: "LinkedIn", onSelect: () => openUrl(social("linkedin")), testId: "menu-item-go-linkedin" },
      { label: "Discord", onSelect: () => openUrl(social("discord")), testId: "menu-item-go-discord" },
      SEPARATOR,
      {
        label: authenticated ? "Réglages Système" : "Connexion administrateur…",
        shortcut: "⇧⌘L",
        onSelect: () => open(settingsApp),
        testId: "menu-item-go-settings",
      },
    ],
  };

  const sorted = [...windows].sort((a, b) => a.z - b.z);
  const windowMenu: MenuDefinition = {
    id: "window",
    title: "Fenêtre",
    label: "Fenêtre",
    testId: "menubar-menu-window",
    menuTestId: "menu-dropdown-window",
    entries: [
      {
        label: "Placer dans le Dock",
        shortcut: "⌘M",
        disabled: noWindow,
        onSelect: minimizeActiveWindow,
        testId: "menu-item-minimize",
      },
      {
        label: "Réduire/agrandir",
        disabled: noWindow,
        onSelect: toggleMaximizeActiveWindow,
        testId: "menu-item-window-zoom",
      },
      SEPARATOR,
      ...TILE_ENTRIES.map(([layout, label, shortcut]): MenuEntry => ({
        label,
        shortcut,
        disabled: noWindow,
        onSelect: () => active && useWindowsStore.getState().tile(active.id, layout),
        testId: `menu-item-tile-${layout}`,
      })),
      {
        label: "Revenir à la taille précédente",
        shortcut: "⌃⌥R",
        disabled: !active?.restoreBounds,
        onSelect: () => active && useWindowsStore.getState().untile(active.id),
        testId: "menu-item-tile-restore",
      },
      {
        label: "Mission Control",
        shortcut: "F3",
        disabled: noWindow,
        onSelect: () => useWindowsStore.getState().setMissionControl(true),
        testId: "menu-item-mission-control",
      },
      SEPARATOR,
      {
        label: "Tout ramener au premier plan",
        disabled: windows.length === 0,
        onSelect: bringAllToFront,
        testId: "menu-item-front",
      },
      ...(sorted.length > 0
        ? ([
            SEPARATOR,
            ...sorted.map((w): MenuEntry => ({
              label: getApp(w.appId).title,
              checked: w.id === active?.id,
              onSelect: () => focus(w.id),
              testId: `menu-item-window-${w.appId}`,
            })),
          ] satisfies MenuEntry[])
        : []),
    ],
  };

  const helpMenu: MenuDefinition = {
    id: "help",
    title: "Aide",
    label: "Aide",
    testId: "menubar-menu-help",
    menuTestId: "menu-dropdown-help",
    minWidth: 260,
    entries: [
      {
        label: "Rechercher dans le portfolio",
        shortcut: "⌘K",
        onSelect: () => openPanel("spotlight"),
        testId: "menu-item-help-search",
      },
      SEPARATOR,
      { label: "Qui est Ressane ?", onSelect: () => open("about"), testId: "menu-item-help-about" },
      { label: "Me contacter", onSelect: () => open("contact"), testId: "menu-item-help-contact" },
      { label: "Confidentialité", onSelect: () => open("privacy"), testId: "menu-item-help-privacy" },
      { label: "Code source sur GitHub", onSelect: () => openUrl(social("github")), testId: "menu-item-help-github" },
      SEPARATOR,
      { kind: "header", label: "Astuces" },
      {
        label: "Double-cliquez sur une icône du bureau",
        disabled: true,
        onSelect: () => undefined,
        testId: "menu-item-tip-1",
      },
      {
        label: "Double-cliquez sur une barre de titre pour agrandir",
        disabled: true,
        onSelect: () => undefined,
        testId: "menu-item-tip-2",
      },
    ],
  };

  return [logoMenu, appMenu, fileMenu, editMenu, viewMenu, goMenu, windowMenu, helpMenu];
}
