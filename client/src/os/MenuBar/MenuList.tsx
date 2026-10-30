import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { m } from "framer-motion";
import { Check } from "lucide-react";
import { useMotionPreset } from "@/animations";
import { cn } from "@/components/ui";
import { useColorScheme } from "@/store/theme";

export type MenuEntry =
  | {
      kind?: "item";
      label: string;
      /** Raccourci affiché à droite, notation macOS (⌃ ⌥ ⇧ ⌘). */
      shortcut?: string;
      disabled?: boolean;
      /** Coche à gauche (élément actif d'une liste : fenêtres, mode…). */
      checked?: boolean;
      icon?: ReactNode;
      onSelect: () => void;
      testId: string;
    }
  | { kind: "separator" }
  | { kind: "header"; label: string };

export type MenuDefinition = {
  id: string;
  /** Contenu du titre dans la barre (texte ou icône). */
  title: ReactNode;
  /** Nom accessible du titre (si le titre est une icône). */
  label: string;
  entries: MenuEntry[];
  /** Titre en gras (nom de l'app active). */
  bold?: boolean;
  testId: string;
  menuTestId: string;
  /** Largeur minimale du menu déroulant (px). */
  minWidth?: number;
};

function focusableItems(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])"));
}

/** Menu déroulant macOS : coins arrondis, verre dépoli, surbrillance bleue, navigation au clavier. */
export function MenuList({
  menu,
  onClose,
  onNavigate,
  focusFirst,
}: {
  menu: MenuDefinition;
  /** `restoreFocus` : rendre le focus au titre du menu (fermeture au clavier sans action). */
  onClose: (restoreFocus?: boolean) => void;
  /** Flèches gauche/droite : menu voisin. */
  onNavigate: (direction: -1 | 1) => void;
  /** Ouvert au clavier : focus sur le premier élément. */
  focusFirst: boolean;
}) {
  const preset = useMotionPreset("menuDropdown");
  const scheme = useColorScheme();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (focusFirst) focusableItems(root)[0]?.focus();
    else root.focus({ preventScroll: true });
  }, [focusFirst]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const root = rootRef.current;
    if (!root) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      onNavigate(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    if (event.key === "Tab") {
      // Tab quitte le menu (comme une barre de menus native) : on le ferme sans piéger le focus.
      onClose(false);
      return;
    }
    const nodes = focusableItems(root);
    if (nodes.length === 0) return;
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    let next: number;
    if (event.key === "ArrowDown") next = (index + 1) % nodes.length;
    else if (event.key === "ArrowUp") next = index <= 0 ? nodes.length - 1 : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = nodes.length - 1;
    else if (event.key.length === 1 && /\S/.test(event.key)) {
      // Saisie au clavier : premier élément commençant par la lettre tapée.
      const letter = event.key.toLocaleLowerCase("fr");
      const order = [...nodes.slice(index + 1), ...nodes.slice(0, index + 1)];
      const match = order.find((node) => node.textContent?.trim().toLocaleLowerCase("fr").startsWith(letter));
      if (!match) return;
      next = nodes.indexOf(match);
    } else return;
    event.preventDefault();
    nodes[next]?.focus();
  };

  return (
    <m.div
      {...preset}
      ref={rootRef}
      tabIndex={-1}
      role="menu"
      data-theme={scheme}
      aria-label={menu.label}
      data-testid={menu.menuTestId}
      onKeyDown={onKeyDown}
      style={{ minWidth: menu.minWidth ?? 220 }}
      className="glass-strong absolute top-[calc(100%+3px)] left-0 z-50 origin-top-left rounded-[9px] p-[5px] text-[13px] shadow-menu outline-none"
    >
      {menu.entries.map((entry, index) => {
        if (entry.kind === "separator") {
          return <div key={`sep-${index}`} role="separator" className="mx-[9px] my-[5px] h-px bg-white/[0.13]" />;
        }
        if (entry.kind === "header") {
          return (
            <p key={`h-${index}`} className="px-[22px] pt-1 pb-0.5 text-[11.5px] font-semibold text-white/60">
              {entry.label}
            </p>
          );
        }
        return (
          <button
            key={entry.testId}
            type="button"
            role={entry.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={entry.checked}
            aria-disabled={entry.disabled || undefined}
            data-testid={entry.testId}
            tabIndex={-1}
            onClick={() => {
              if (entry.disabled) return;
              onClose();
              entry.onSelect();
            }}
            className={cn(
              "group/item relative flex h-[22px] w-full items-center gap-2 rounded-[5px] pr-2.5 pl-[22px] text-left whitespace-nowrap outline-none",
              entry.disabled
                ? "text-white/30"
                : "text-white/90 hover:bg-mac-accent hover:text-white focus:bg-mac-accent focus:text-white",
            )}
          >
            {entry.checked && <Check size={12} strokeWidth={3} className="absolute left-[6px]" aria-hidden="true" />}
            {entry.icon && <span className="-ml-0.5 grid w-4 place-items-center opacity-90">{entry.icon}</span>}
            <span className="flex-1">{entry.label}</span>
            {entry.shortcut && (
              <span
                className={cn(
                  "ml-8 font-[system-ui] tracking-[0.08em]",
                  entry.disabled
                    ? "text-white/25"
                    : "text-white/60 group-hover/item:text-white/80 group-focus/item:text-white/80",
                )}
              >
                {entry.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </m.div>
  );
}
