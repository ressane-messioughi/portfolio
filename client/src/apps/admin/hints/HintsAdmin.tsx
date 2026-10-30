import { useState } from "react";
import { Lightbulb, Pencil, Plus, Trash2 } from "lucide-react";
import {
  createHint,
  deleteHint,
  fibonacci,
  HINT_LOCATIONS,
  HINTS_PATH,
  updateHint,
  type Hint,
  type HintInput,
  type HintLocation,
} from "@/api/v111";
import { Button, ErrorState, Field, Input, LoadingState, Select, Switch } from "@/components/ui";
import { confirmDialog } from "@/store/confirm";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";

export const HINT_LOCATION_LABELS: Record<HintLocation, string> = {
  boot: "Démarrage",
  desktop: "Bureau",
  dock: "Dock",
  terminal: "Terminal (révélé par l'action « hint »)",
  maps: "Plans",
  earth: "Terre",
  skull: "Bras et main",
  wallpaper: "Fond d'écran",
  about: "À propos",
  cv: "CV",
  projects: "Projets",
  blog: "Blog",
  safari: "Safari",
  spotlight: "Spotlight",
  assistant: "Assistant",
  notes: "Notes",
  music: "Musique",
  quicktime: "QuickTime",
  games: "Jeux",
};

const MAX_HINTS = 30;

function HintForm({
  initial,
  takenIndexes,
  busy,
  errors,
  onCancel,
  onSubmit,
}: {
  initial: HintInput;
  takenIndexes: number[];
  busy: boolean;
  errors: Record<string, string>;
  onCancel: () => void;
  onSubmit: (input: HintInput) => void;
}) {
  const [draft, setDraft] = useState<HintInput>(initial);
  const indexTaken = takenIndexes.includes(draft.index);
  return (
    <form
      className="grid gap-3 p-3.5 sm:grid-cols-2"
      data-testid="hint-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!indexTaken) onSubmit({ ...draft, text: draft.text.trim() });
      }}
    >
      <Field label="Position dans le fil (1 à 30)" error={indexTaken ? "Position déjà utilisée." : errors.index}>
        {(field) => (
          <>
            <Input
              {...field}
              type="number"
              min={1}
              max={MAX_HINTS}
              value={draft.index}
              data-testid="hint-index"
              onChange={(event) =>
                setDraft({ ...draft, index: Math.max(1, Math.min(MAX_HINTS, Number(event.target.value) || 1)) })
              }
            />
          </>
        )}
      </Field>
      <Field
        label="Valeur affichée"
        error={errors.value}
        hint={`Suite de Fibonacci : F(${draft.index}) = ${fibonacci(draft.index)}`}
      >
        {(field) => (
          <>
            <div className="flex gap-2">
              <Input
                {...field}
                type="number"
                min={0}
                max={1_000_000_000}
                value={draft.value}
                data-testid="hint-value"
                onChange={(event) =>
                  setDraft({ ...draft, value: Math.max(0, Math.trunc(Number(event.target.value) || 0)) })
                }
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-testid="hint-value-fib"
                onClick={() => setDraft({ ...draft, value: fibonacci(draft.index) })}
              >
                F({draft.index})
              </Button>
            </div>
          </>
        )}
      </Field>
      <Field label="Emplacement" error={errors.location}>
        {(field) => (
          <>
            <Select
              {...field}
              value={draft.location}
              data-testid="hint-location"
              onChange={(event) => setDraft({ ...draft, location: event.target.value as HintLocation })}
            >
              {HINT_LOCATIONS.map((location) => (
                <option key={location} value={location}>
                  {HINT_LOCATION_LABELS[location]}
                </option>
              ))}
            </Select>
          </>
        )}
      </Field>
      <div className="flex items-end pb-1">
        <Switch
          label="Actif (publié)"
          showLabel
          checked={draft.published}
          onChange={(published) => setDraft({ ...draft, published })}
          data-testid="hint-published"
        />
      </div>
      <Field label={`Texte (${draft.text.length}/200)`} error={errors.text} className="sm:col-span-2">
        {(field) => (
          <>
            <Input
              {...field}
              value={draft.text}
              maxLength={200}
              required
              data-testid="hint-text"
              onChange={(event) => setDraft({ ...draft, text: event.target.value })}
            />
          </>
        )}
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={busy || indexTaken || !draft.text.trim()}
          data-testid="hint-save"
        >
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

/** Admin > Indices (F64/F65) : fil des indices Fibonacci, entièrement défini ici (aucun indice par défaut). */
export function HintsAdmin() {
  const { items, loading, error, refetch, run, busy, errors } = useAdminList<Hint>(HINTS_PATH);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const hints = [...items].sort((a, b) => a.index - b.index);
  const nextIndex =
    Array.from({ length: MAX_HINTS }, (_, i) => i + 1).find((n) => !hints.some((h) => h.index === n)) ?? MAX_HINTS;

  return (
    <AppScroll>
      <div className="mx-auto max-w-[720px] pb-12" data-testid="hints-admin">
        <SectionHeader
          title="Indices"
          subtitle="Fil d'indices discrets à trouver sur le site. Tous trouvés : l'easter egg « fibonacci » se déclenche."
          actions={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus size={13} />}
              disabled={hints.length >= MAX_HINTS}
              onClick={() => setEditing("new")}
              data-testid="hint-new"
            >
              Nouvel indice
            </Button>
          }
        />
        <div className="px-6">
          {loading && items.length === 0 && <LoadingState />}
          {error && <ErrorState error={error} onRetry={() => void refetch()} />}
          {editing === "new" && (
            <SettingsGroup title="Nouvel indice">
              <HintForm
                initial={{
                  index: nextIndex,
                  value: fibonacci(nextIndex),
                  text: "",
                  location: "desktop",
                  published: false,
                }}
                takenIndexes={hints.map((h) => h.index)}
                busy={busy}
                errors={errors}
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  if (await run(() => createHint(input), "Indice ajouté")) setEditing(null);
                }}
              />
            </SettingsGroup>
          )}
          <SettingsGroup
            title={`Fil (${hints.length}/${MAX_HINTS})`}
            testId="hints-list"
            footer="Un indice « Terminal » n'apparaît jamais seul : il est révélé par une action « hint » (commande cachée ou easter egg)."
          >
            {hints.length === 0 && !loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucun indice. Le fil est vide.</p>
            )}
            {hints.map((hint) =>
              editing === hint.id ? (
                <HintForm
                  key={hint.id}
                  initial={hint}
                  takenIndexes={hints.filter((h) => h.id !== hint.id).map((h) => h.index)}
                  busy={busy}
                  errors={errors}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (input) => {
                    if (await run(() => updateHint(hint.id, input), "Indice enregistré")) setEditing(null);
                  }}
                />
              ) : (
                <SettingsRow
                  key={hint.id}
                  label={
                    <span className="flex items-center gap-2" data-testid="hint-row">
                      <span className="grid h-6 min-w-6 place-items-center rounded-full bg-white/[0.1] px-1.5 text-[11px] font-semibold tabular-nums">
                        {hint.index}
                      </span>
                      <Lightbulb size={12} className="text-[#ffd60a]" aria-hidden="true" />
                      <span className="tabular-nums">{hint.value}</span>
                      <span className="truncate text-white/70">— {hint.text}</span>
                    </span>
                  }
                  description={HINT_LOCATION_LABELS[hint.location]}
                >
                  <Switch
                    label={`Indice ${hint.index} actif`}
                    checked={hint.published}
                    disabled={busy}
                    onChange={(published) => void run(() => updateHint(hint.id, { published }))}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Pencil size={12} />}
                    aria-label={`Modifier l'indice ${hint.index}`}
                    onClick={() => setEditing(hint.id)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={12} />}
                    aria-label={`Supprimer l'indice ${hint.index}`}
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Supprimer l'indice ${hint.index} ?`,
                          confirmLabel: "Supprimer",
                          danger: true,
                        })
                      )
                        await run(() => deleteHint(hint.id), "Indice supprimé");
                    }}
                  />
                </SettingsRow>
              ),
            )}
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
