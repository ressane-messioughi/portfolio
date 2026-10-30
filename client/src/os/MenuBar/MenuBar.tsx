import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence } from "framer-motion";
import { cn } from "@/components/ui";
import { useUiStore } from "@/store/ui";
import { MENUBAR_HEIGHT } from "../constants";
import { trackFocusOutsideMenus } from "../windowActions";
import { Clock } from "./Clock";
import { MenuList } from "./MenuList";
import { ControlCenterGlyph, SearchGlyph } from "./StatusIcons";
import { AvailabilityItem, BatteryItem, WifiItem } from "./StatusMenus";
import { useMenus } from "./useMenus";

type OpenState = { id: string; keyboard: boolean } | null;

function StatusItem({
  label,
  onClick,
  active,
  children,
  testId,
  className,
}: {
  label: string;
  onClick?: () => void;
  active?: boolean;
  children: ReactNode;
  testId: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={onClick ? active : undefined}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "flex h-[22px] items-center rounded-[5px] px-[7px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
        active ? "bg-white/20" : "hover:bg-white/10",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Barre de menus macOS : logo, app active en gras, menus déroulants, icônes d'état, date et heure. */
export function MenuBar() {
  const menus = useMenus();
  const [open, setOpen] = useState<OpenState>(null);
  /** Tabulation itinérante : un seul titre de menu dans l'ordre de Tab. */
  const [rovingIndex, setRovingIndex] = useState(0);
  const rootRef = useRef<HTMLElement>(null);
  const panel = useUiStore((s) => s.panel);
  const togglePanel = useUiStore((s) => s.togglePanel);

  useEffect(() => trackFocusOutsideMenus(), []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      rootRef.current?.querySelector<HTMLElement>(`[data-menu-title="${open.id}"]`)?.focus();
      setOpen(null);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Un panneau système (Spotlight, Centre de contrôle) ferme les menus.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (panel) setOpen(null);
  }, [panel]);

  /** Titres visibles de la barre (certains sont masqués sur petit écran). */
  const titles = () =>
    Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-menu-title]") ?? []).filter(
      (node) => node.offsetParent !== null,
    );

  /** Flèches gauche/droite, Début/Fin entre les titres quand aucun menu n'est ouvert (pattern ARIA menubar). */
  const moveTitleFocus = (from: HTMLElement, key: string): boolean => {
    const list = titles();
    const index = list.indexOf(from);
    const next =
      key === "ArrowRight"
        ? list[(index + 1) % list.length]
        : key === "ArrowLeft"
          ? list[(index - 1 + list.length) % list.length]
          : key === "Home"
            ? list[0]
            : key === "End"
              ? list.at(-1)
              : undefined;
    if (!next) return false;
    next.focus();
    return true;
  };

  const navigate = (fromId: string, direction: -1 | 1) => {
    const index = menus.findIndex((m) => m.id === fromId);
    const next = menus[(index + direction + menus.length) % menus.length];
    setOpen({ id: next.id, keyboard: true });
  };

  return (
    <header
      ref={rootRef}
      role="banner"
      data-testid="menubar"
      data-menubar=""
      style={{ height: MENUBAR_HEIGHT }}
      className="fixed inset-x-0 top-0 z-[8000] flex items-center justify-between pr-2.5 pl-2.5 text-[13px] text-white select-none [text-shadow:0_0.5px_1.5px_rgb(0_0_0/0.25)]"
    >
      {/* Verre en calque séparé : un backdrop-filter sur la barre empêcherait le flou des menus déroulants. */}
      <div aria-hidden="true" className="glass-menubar absolute inset-0 -z-10" />
      <nav aria-label="Menus" className="flex min-w-0 items-center" role="menubar">
        {menus.map((menu, index) => {
          const isOpen = open?.id === menu.id;
          return (
            <div
              key={menu.id}
              className={cn("relative", index > 2 && "hidden md:block", index === 2 && "hidden sm:block")}
            >
              <button
                type="button"
                role="menuitem"
                tabIndex={index === rovingIndex ? 0 : -1}
                onFocus={() => setRovingIndex(index)}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                aria-label={menu.id === "logo" ? menu.label : undefined}
                data-menu-title={menu.id}
                data-egg-target={menu.id === "logo" ? "menubar:logo" : undefined}
                data-testid={menu.testId}
                onClick={() => setOpen(isOpen ? null : { id: menu.id, keyboard: false })}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setOpen({ id: menu.id, keyboard: true });
                  } else if (moveTitleFocus(event.currentTarget, event.key)) {
                    event.preventDefault();
                  }
                }}
                onPointerEnter={() => {
                  if (open && !isOpen) setOpen({ id: menu.id, keyboard: false });
                }}
                className={cn(
                  "flex h-[22px] items-center rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
                  menu.id === "logo" ? "px-[11px]" : "px-[9px]",
                  menu.bold && "max-w-[180px] truncate font-bold",
                  isOpen ? "bg-white/20" : "hover:bg-white/10",
                )}
              >
                {menu.title}
              </button>
              <AnimatePresence>
                {isOpen && (
                  <MenuList
                    menu={menu}
                    focusFirst={open.keyboard}
                    onClose={(restoreFocus) => {
                      setOpen(null);
                      if (restoreFocus)
                        rootRef.current?.querySelector<HTMLElement>(`[data-menu-title="${menu.id}"]`)?.focus();
                    }}
                    onNavigate={(direction) => navigate(menu.id, direction)}
                  />
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-[3px]">
        <AvailabilityItem />
        <StatusItem label="FR, source de saisie : Français" testId="menubar-input" className="hidden lg:flex">
          <span
            aria-hidden="true"
            className="rounded-[3px] border border-white/80 px-[3px] text-[9px] leading-[12px] font-bold tracking-wide"
          >
            FR
          </span>
        </StatusItem>
        <WifiItem />
        <BatteryItem />
        <StatusItem
          label="Rechercher (⌘K)"
          testId="menubar-search"
          onClick={() => togglePanel("spotlight")}
          active={panel === "spotlight"}
        >
          <SearchGlyph />
        </StatusItem>
        <StatusItem
          label="Centre de contrôle"
          testId="menubar-control-center"
          onClick={() => togglePanel("control-center")}
          active={panel === "control-center"}
        >
          <ControlCenterGlyph />
        </StatusItem>
        <span className="ml-1.5 pr-0.5">
          <Clock />
        </span>
      </div>
    </header>
  );
}
