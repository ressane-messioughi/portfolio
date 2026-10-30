import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Lock, Plus, RotateCw, Search, Share } from "lucide-react";
import { cn } from "@/components/ui";
import { EXTERNAL_LINK, NEW_TAB_HINT } from "@/lib/openUrl";
import { externalHost } from "./sites";
import { scrubUrl } from "@/analytics/replayEvents";

const toolButton =
  "no-drag grid h-7 w-8 shrink-0 place-items-center rounded-[6px] text-white/75 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-30 disabled:hover:bg-transparent";

function ToolButton({
  label,
  testId,
  onClick,
  disabled,
  children,
}: {
  label: string;
  testId: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={toolButton}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

/**
 * Adresse découpée pour l'affichage : hôte (sans www.), chemin, puis requête et fragment, sans le schéma https.
 */
function addressParts(url: string | null): { host: string; rest: string; query: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const rest = parsed.pathname === "/" ? "" : parsed.pathname;
    return {
      host: parsed.hostname.replace(/^www\./, ""),
      rest: safeDecode(rest),
      query: safeDecode(`${parsed.search}${parsed.hash}`),
    };
  } catch {
    return null;
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

/**
 * Barre d'outils de Safari (macOS Sequoia, disposition « séparée ») : précédent / suivant, champ d'adresse et de
 * recherche centré avec barre de progression, partager (nouvel onglet du vrai navigateur) et nouvel onglet.
 */
export function SafariToolbar({
  url,
  loading,
  canBack,
  canForward,
  onBack,
  onForward,
  onSubmit,
  onReload,
  onNewTab,
  bookmarked,
  onToggleBookmark,
}: {
  url: string | null;
  loading: boolean;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onSubmit: (input: string) => void;
  onReload: () => void;
  onNewTab: () => void;
  /** Favori : null = page non ajoutable (page de démarrage). */
  bookmarked: boolean | null;
  onToggleBookmark: () => void;
}) {
  const [draft, setDraft] = useState(url ?? "");
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const parts = addressParts(url);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEditing(false);
    inputRef.current?.blur();
    onSubmit(draft);
  };

  return (
    <div className="@container/toolbar flex h-full w-full min-w-0 items-center gap-1 pr-3">
      <ToolButton label="Précédent" testId="safari-back" onClick={onBack} disabled={!canBack}>
        <ChevronLeft size={19} aria-hidden="true" />
      </ToolButton>
      <ToolButton label="Suivant" testId="safari-forward" onClick={onForward} disabled={!canForward}>
        <ChevronRight size={19} aria-hidden="true" />
      </ToolButton>
      <form onSubmit={submit} className="no-drag mx-auto flex w-full max-w-[600px] min-w-0 px-2" role="search">
        <label className="relative flex h-[30px] w-full items-center overflow-hidden rounded-[8px] bg-white/[0.09] shadow-[inset_0_0_0_0.5px_var(--color-mac-hairline)] before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-[''] focus-within:shadow-[0_0_0_3px_rgb(10_132_255/0.5)] pointer-coarse:h-11 pointer-coarse:min-h-11 [[data-mobile-screen]_&]:h-11 [[data-mobile-screen]_&]:min-h-11 [[data-mobile-screen]_&]:rounded-[10px]">
          <span className="pointer-events-none absolute left-2.5 text-white/55">
            {url && !editing ? <Lock size={11} aria-hidden="true" /> : <Search size={13} aria-hidden="true" />}
          </span>
          <input
            ref={inputRef}
            value={editing ? draft : (url ?? "")}
            onFocus={(event) => {
              setEditing(true);
              setDraft(url ?? "");
              event.currentTarget.select();
            }}
            onBlur={() => setEditing(false)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setEditing(false);
                event.currentTarget.blur();
              }
            }}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Rechercher ou saisir un nom de site web"
            aria-label="Adresse du site web ou recherche"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="go"
            maxLength={500}
            data-testid="safari-address"
            data-replay-url
            className={cn(
              "h-full w-full truncate bg-transparent pr-8 pl-7 text-[13px] outline-none placeholder:text-white/45",
              !editing && "text-center",
              // Hors édition, l'adresse est dessinée par la couche hôte/chemin ci-dessous (cn ne fusionne pas les classes).
              !editing && parts ? "text-transparent caret-transparent" : "text-white",
            )}
          />
          {!editing && parts && (
            // Hôte réel toujours visible, en gras (anti-hameçonnage, §6 nonies) ; seul le chemin peut être tronqué.
            <span
              aria-hidden="true"
              data-testid="safari-host"
              data-replay-url-text
              className="pointer-events-none absolute inset-y-0 right-8 left-7 flex items-center justify-center text-[13px] whitespace-nowrap"
            >
              <span className="shrink-0 font-semibold text-white">{parts.host}</span>
              <span className="min-w-0 truncate text-white/60">
                {parts.rest}
                {parts.query}
              </span>
            </span>
          )}
          {url && (
            <button
              type="button"
              onClick={onReload}
              aria-label="Recharger la page"
              title="Recharger la page"
              data-testid="safari-reload"
              className="absolute right-1 grid h-6 w-6 place-items-center rounded-[5px] text-white/60 hover:bg-white/10"
            >
              <RotateCw size={12} aria-hidden="true" />
            </button>
          )}
          <span
            aria-hidden="true"
            data-testid="safari-progress"
            data-loading={loading ? "true" : "false"}
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-mac-blue transition-[transform,opacity] duration-[1600ms] ease-out motion-reduce:transition-none",
              loading ? "scale-x-[0.85] opacity-100" : "scale-x-100 opacity-0 duration-300",
            )}
          />
        </label>
      </form>
      {bookmarked !== null && (
        <button
          type="button"
          className={toolButton}
          onClick={onToggleBookmark}
          aria-pressed={bookmarked}
          aria-label={bookmarked ? "Retirer des favoris" : "Ajouter aux favoris"}
          title={bookmarked ? "Retirer des favoris" : "Ajouter aux favoris"}
          data-testid="safari-bookmark"
        >
          {bookmarked ? (
            <BookmarkCheck size={16} className="text-mac-blue" aria-hidden="true" />
          ) : (
            <Bookmark size={16} aria-hidden="true" />
          )}
        </button>
      )}
      {url ? (
        <a
          // R-29 : le DOM (donc le replay) ne porte que l'URL sans identifiants ni secrets ; le clic ouvre l'URL réelle.
          href={scrubUrl(url) ?? undefined}
          {...EXTERNAL_LINK}
          onClick={(event) => {
            event.preventDefault();
            window.open(url, "_blank", "noopener,noreferrer");
          }}
          aria-label={`Ouvrir sur ${externalHost(url)}, ${NEW_TAB_HINT}`}
          title={`Ouvrir sur ${externalHost(url)}`}
          data-testid="safari-open-external"
          className={toolButton}
        >
          <Share size={16} aria-hidden="true" />
        </a>
      ) : (
        <span className="w-8 shrink-0" aria-hidden="true" />
      )}
      <ToolButton label="Nouvel onglet" testId="safari-new-tab" onClick={onNewTab}>
        <Plus size={18} aria-hidden="true" />
      </ToolButton>
    </div>
  );
}
