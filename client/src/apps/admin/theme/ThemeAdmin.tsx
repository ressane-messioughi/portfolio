import { useRef, useState, type ChangeEvent } from "react";
import { Check, Download, Pencil, Trash2, Upload } from "lucide-react";
import { ACCENT_COLORS, type AccentColor, type SavedTheme, type ThemeSettings } from "@/api/types";
import { Button, Input, SegmentedControl, Switch, cn } from "@/components/ui";
import { saveBlob } from "@/lib/saveBlob";
import { confirmDialog } from "@/store/confirm";
import { applyTheme, DEFAULT_THEME, useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useSettingsSave } from "../useSettingsSave";

export type ThemePane = "themes" | "dock" | "accessibilite";

/** Taille maximale d'un fichier de thème importé (R-45). */
const IMPORT_MAX_BYTES = 64 * 1024;
const NAME_MAX = 40;
const SAVED_MAX = 20;

type ThemePatch = Partial<Omit<ThemeSettings, "dock">> & { dock?: Partial<ThemeSettings["dock"]> };

const merge = (theme: ThemeSettings, patch: ThemePatch): ThemeSettings => ({
  ...theme,
  ...patch,
  dock: { ...theme.dock, ...patch.dock },
});

const HIGHLIGHT_LABELS: Record<AccentColor | "accent", { label: string; color: string }> = {
  accent: { label: "Couleur d'accent", color: "var(--accent)" },
  orange: { label: "Orange", color: "#ff9f0a" },
  blue: { label: "Bleu", color: "#0a84ff" },
  purple: { label: "Violet", color: "#bf5af2" },
  pink: { label: "Rose", color: "#ff375f" },
  red: { label: "Rouge", color: "#ff453a" },
  yellow: { label: "Jaune", color: "#ffd60a" },
  green: { label: "Vert", color: "#32d74b" },
  graphite: { label: "Graphite", color: "#98989d" },
};

/** Curseur façon Réglages Système : aperçu en direct pendant le glissement, enregistrement au relâchement. */
function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onPreview,
  onCommit,
  testId,
  minLabel,
  maxLabel,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onPreview: (v: number) => void;
  onCommit: (v: number) => void;
  testId: string;
  minLabel?: string;
  maxLabel?: string;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const current = draft ?? value;
  const commit = () => {
    if (draft === null) return;
    const next = draft;
    setDraft(null);
    if (next !== value) onCommit(next);
  };
  return (
    <div className="flex w-[260px] flex-col gap-0.5">
      <div className="flex items-center gap-2">
        {minLabel && <span className="text-[11px] text-white/55">{minLabel}</span>}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={current}
          aria-label={label}
          aria-valuetext={format(current)}
          data-testid={testId}
          onChange={(event) => {
            const next = Number(event.target.value);
            setDraft(next);
            onPreview(next);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          className="mac-slider min-w-0 flex-1"
          style={{ ["--fill" as string]: `${((current - min) / (max - min)) * 100}%` }}
        />
        {maxLabel && <span className="text-[11px] text-white/55">{maxLabel}</span>}
      </div>
      <span className="text-right text-[11px] text-white/55 tabular-nums" aria-hidden="true">
        {format(current)}
      </span>
    </div>
  );
}

function HighlightPicker({
  value,
  onChange,
  disabled,
}: {
  value: ThemeSettings["highlightColor"];
  onChange: (value: ThemeSettings["highlightColor"]) => void;
  disabled: boolean;
}) {
  const options: (AccentColor | "accent")[] = ["accent", ...ACCENT_COLORS];
  return (
    <div role="radiogroup" aria-label="Couleur de surlignage" className="flex gap-2" data-testid="theme-highlight">
      {options.map((option) => {
        const selected = option === value;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={HIGHLIGHT_LABELS[option].label}
            title={HIGHLIGHT_LABELS[option].label}
            aria-disabled={disabled || undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => !disabled && onChange(option)}
            onKeyDown={(event) => {
              const step =
                event.key === "ArrowRight" || event.key === "ArrowDown"
                  ? 1
                  : event.key === "ArrowLeft" || event.key === "ArrowUp"
                    ? -1
                    : 0;
              if (!step) return;
              event.preventDefault();
              const next = options[(options.indexOf(value) + step + options.length) % options.length];
              if (!disabled) onChange(next);
              const group = event.currentTarget.parentElement;
              window.requestAnimationFrame(() =>
                group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus(),
              );
            }}
            className={cn(
              "grid h-[18px] w-[18px] place-items-center rounded-full shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.25)] outline-none focus-visible:ring-[3px] focus-visible:ring-mac-blue/70",
              option === "accent" && "bg-[conic-gradient(#ff453a,#ffd60a,#32d74b,#0a84ff,#bf5af2,#ff453a)]",
            )}
            style={option === "accent" ? undefined : { background: HIGHLIGHT_LABELS[option].color }}
          >
            {selected && <Check size={10} strokeWidth={3} className="text-[#fff] drop-shadow" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

/** Lit un fichier de thème (≤ 64 Ko) : `{ name, values }` ou un thème nu ; validation laissée au serveur. */
async function readThemeFile(file: File): Promise<SavedTheme> {
  if (file.size > IMPORT_MAX_BYTES) throw new Error("Fichier trop volumineux (64 Ko au plus).");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.");
  }
  if (typeof parsed !== "object" || parsed === null) throw new Error("Thème invalide.");
  const record = parsed as Record<string, unknown>;
  const values = typeof record.values === "object" && record.values !== null ? record.values : record;
  const rawName = typeof record.name === "string" ? record.name.trim() : file.name.replace(/\.json$/i, "");
  const name = (rawName || "Thème importé").slice(0, NAME_MAX);
  // Valeurs non bornées côté client : le serveur valide et répond 400 si une valeur sort des bornes (R-45).
  // Seuls les champs absents sont complétés par les défauts.
  const raw = values as Record<string, unknown>;
  const dock = typeof raw.dock === "object" && raw.dock !== null ? raw.dock : {};
  return { name, values: { ...DEFAULT_THEME, ...raw, dock: { ...DEFAULT_THEME.dock, ...dock } } as ThemeSettings };
}

function uniqueName(name: string, themes: SavedTheme[]): string {
  const taken = new Set(themes.map((t) => t.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; i < 100; i++) {
    const candidate = `${name.slice(0, NAME_MAX - 5)} (${i})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return name;
}

const fileDate = () => new Date().toISOString().slice(0, 10);
const slug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "theme";

function exportTheme(theme: SavedTheme): void {
  const blob = new Blob([JSON.stringify(theme, null, 2)], { type: "application/json" });
  saveBlob(blob, `theme-${slug(theme.name)}-${fileDate()}.json`);
}

/** Thèmes nommés : créer depuis le thème courant, appliquer, renommer, exporter, importer, supprimer. */
function SavedThemes({ theme }: { theme: ThemeSettings }) {
  const { settings, save, saving } = useSettingsSave();
  const themes = settings.savedThemes;
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<{ index: number; value: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const saveList = (next: SavedTheme[], message: string) => save({ savedThemes: next }, message);

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (themes.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("Nom déjà utilisé", "Choisissez un autre nom de thème.");
      return;
    }
    if (await saveList([...themes, { name: trimmed, values: theme }], `Thème « ${trimmed} » enregistré`)) setName("");
  };

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const imported = await readThemeFile(file);
      if (themes.length >= SAVED_MAX) throw new Error(`${SAVED_MAX} thèmes au plus.`);
      const entry = { ...imported, name: uniqueName(imported.name, themes) };
      // Rien n'est appliqué : le thème rejoint la liste seulement après la réponse 200 (R-45).
      await saveList([...themes, entry], `Thème « ${entry.name} » importé`);
    } catch (err) {
      toast.error("Import impossible", err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <SettingsGroup
      title="Thèmes enregistrés"
      testId="theme-saved"
      footer={`${themes.length} / ${SAVED_MAX} thèmes. Appliquer un thème remplace tous les réglages ci-dessus ; l'import ajoute le thème à la liste sans l'appliquer.`}
    >
      {themes.length === 0 && (
        <p className="px-3.5 py-3 text-[12.5px] text-white/60" data-testid="theme-saved-empty">
          Aucun thème enregistré.
        </p>
      )}
      {themes.map((saved, index) => (
        <div
          key={saved.name}
          className="flex min-h-[44px] items-center gap-2 px-3.5 py-2"
          data-testid="theme-saved-item"
        >
          {renaming?.index === index ? (
            <form
              className="flex flex-1 items-center gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                const value = renaming.value.trim();
                if (!value) return;
                const others = themes.filter((_, i) => i !== index);
                if (others.some((t) => t.name.toLowerCase() === value.toLowerCase())) {
                  toast.error("Nom déjà utilisé");
                  return;
                }
                const next = themes.map((t, i) => (i === index ? { ...t, name: value } : t));
                if (await saveList(next, "Thème renommé")) setRenaming(null);
              }}
            >
              <Input
                autoFocus
                value={renaming.value}
                maxLength={NAME_MAX}
                aria-label="Nouveau nom du thème"
                data-testid="theme-rename-input"
                onChange={(event) => setRenaming({ index, value: event.target.value })}
                onKeyDown={(event) => event.key === "Escape" && setRenaming(null)}
                className="h-7 flex-1"
              />
              <Button type="submit" size="sm" variant="primary" disabled={saving}>
                OK
              </Button>
            </form>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate text-[13px] text-white/90">{saved.name}</span>
              <Button
                size="sm"
                variant="primary"
                disabled={saving}
                data-testid="theme-apply"
                onClick={() => void save({ theme: saved.values }, `Thème « ${saved.name} » appliqué`)}
              >
                Appliquer
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Pencil size={12} />}
                aria-label={`Renommer ${saved.name}`}
                data-testid="theme-rename"
                onClick={() => setRenaming({ index, value: saved.name })}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<Download size={12} />}
                aria-label={`Exporter ${saved.name}`}
                data-testid="theme-export"
                onClick={() => exportTheme(saved)}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 size={12} />}
                aria-label={`Supprimer ${saved.name}`}
                data-testid="theme-delete"
                disabled={saving}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: `Supprimer le thème « ${saved.name} » ?`,
                    confirmLabel: "Supprimer",
                    danger: true,
                  });
                  if (ok)
                    await saveList(
                      themes.filter((_, i) => i !== index),
                      "Thème supprimé",
                    );
                }}
              />
            </>
          )}
        </div>
      ))}
      <form
        className="flex flex-wrap items-center gap-2 px-3.5 py-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <Input
          value={name}
          maxLength={NAME_MAX}
          placeholder="Nom du thème"
          aria-label="Nom du nouveau thème"
          data-testid="theme-new-name"
          onChange={(event) => setName(event.target.value)}
          className="h-7 min-w-[160px] flex-1"
        />
        <Button
          type="submit"
          size="sm"
          disabled={saving || !name.trim() || themes.length >= SAVED_MAX}
          data-testid="theme-create"
        >
          Enregistrer le thème actuel
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          icon={<Upload size={12} />}
          disabled={saving || themes.length >= SAVED_MAX}
          data-testid="theme-import"
          onClick={() => fileRef.current?.click()}
        >
          Importer…
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          icon={<Download size={12} />}
          data-testid="theme-export-current"
          onClick={() => exportTheme({ name: "Thème actuel", values: theme })}
        >
          Exporter le thème actuel
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          data-testid="theme-import-input"
          onChange={(event) => void onImport(event)}
        />
      </form>
    </SettingsGroup>
  );
}

const pct = (v: number) => `${Math.round(v * 100)} %`;
const px = (v: number) => `${v} px`;

/**
 * Thème avancé (F60, API v1.11) en trois panneaux façon Réglages Système : Thèmes (matériaux, fenêtres, surlignage,
 * thèmes enregistrés), Dock et barre de menus, Accessibilité. Chaque contrôle s'applique et s'enregistre aussitôt ;
 * les curseurs prévisualisent en direct et enregistrent au relâchement.
 */
export function ThemeAdmin({ pane }: { pane: ThemePane }) {
  const theme = useSettingsStore((s) => s.settings.theme);
  const { save, saving } = useSettingsSave();

  const preview = (patch: ThemePatch) => applyTheme(merge(theme, patch));
  const commit = async (patch: ThemePatch) => {
    const ok = await save({ theme: patch }, "Réglage enregistré");
    if (!ok) applyTheme(useSettingsStore.getState().settings.theme);
  };
  const set = (patch: ThemePatch) => {
    preview(patch);
    void commit(patch);
  };
  const reset = async () => {
    const ok = await confirmDialog({
      title: "Rétablir le thème par défaut ?",
      message: "Tous les réglages de thème reviennent à leur valeur d'origine.",
      confirmLabel: "Rétablir",
    });
    if (ok) await save({ theme: DEFAULT_THEME }, "Thème par défaut rétabli");
  };

  const titles: Record<ThemePane, { title: string; subtitle: string }> = {
    themes: { title: "Thèmes", subtitle: "Matériaux, fenêtres et thèmes enregistrés, appliqués à tout le site." },
    dock: { title: "Dock et barre de menus", subtitle: "Taille, agrandissement et position du Dock." },
    accessibilite: { title: "Accessibilité", subtitle: "S'ajoute aux préférences du système du visiteur." },
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[680px] pb-12" data-testid={`theme-pane-${pane}`}>
        <SectionHeader
          title={titles[pane].title}
          subtitle={titles[pane].subtitle}
          actions={
            pane === "themes" ? (
              <Button size="sm" variant="ghost" onClick={() => void reset()} data-testid="theme-reset">
                Rétablir les valeurs par défaut
              </Button>
            ) : undefined
          }
        />
        <div className="px-6">
          {pane === "themes" && (
            <>
              <SettingsGroup title="Apparence" testId="theme-appearance">
                <SettingsRow label="Couleur de surlignage" description="Sélection de texte.">
                  <HighlightPicker
                    value={theme.highlightColor}
                    disabled={saving}
                    onChange={(highlightColor) => set({ highlightColor })}
                  />
                </SettingsRow>
              </SettingsGroup>
              <SettingsGroup title="Matériaux" testId="theme-materials">
                <SettingsRow label="Opacité" description="Barre de menus, Dock, menus et barres latérales.">
                  <Slider
                    label="Opacité des matériaux"
                    testId="theme-material-opacity"
                    value={theme.materialOpacity}
                    min={0.4}
                    max={1}
                    step={0.02}
                    format={pct}
                    onPreview={(materialOpacity) => preview({ materialOpacity })}
                    onCommit={(materialOpacity) => void commit({ materialOpacity })}
                  />
                </SettingsRow>
                <SettingsRow label="Flou">
                  <Slider
                    label="Flou des matériaux"
                    testId="theme-material-blur"
                    value={theme.materialBlurPx}
                    min={0}
                    max={60}
                    step={1}
                    format={px}
                    onPreview={(materialBlurPx) => preview({ materialBlurPx })}
                    onCommit={(materialBlurPx) => void commit({ materialBlurPx })}
                  />
                </SettingsRow>
              </SettingsGroup>
              <SettingsGroup title="Fenêtres" testId="theme-windows">
                <SettingsRow label="Arrondi des coins">
                  <Slider
                    label="Arrondi des fenêtres"
                    testId="theme-window-radius"
                    value={theme.windowRadius}
                    min={0}
                    max={20}
                    step={1}
                    format={px}
                    onPreview={(windowRadius) => preview({ windowRadius })}
                    onCommit={(windowRadius) => void commit({ windowRadius })}
                  />
                </SettingsRow>
                <SettingsRow label="Ombres" description="La fenêtre active reste plus marquée que les autres.">
                  <SegmentedControl
                    label="Ombres des fenêtres"
                    value={theme.shadows}
                    disabled={saving}
                    onChange={(shadows) => set({ shadows })}
                    options={[
                      { value: "none", label: "Aucune", testId: "theme-shadows-none" },
                      { value: "subtle", label: "Légères", testId: "theme-shadows-subtle" },
                      { value: "standard", label: "Standard", testId: "theme-shadows-standard" },
                      { value: "strong", label: "Marquées", testId: "theme-shadows-strong" },
                    ]}
                  />
                </SettingsRow>
                <SettingsRow label="Boutons des fenêtres">
                  <SegmentedControl
                    label="Couleur des boutons des fenêtres"
                    value={theme.trafficLights}
                    disabled={saving}
                    onChange={(trafficLights) => set({ trafficLights })}
                    options={[
                      { value: "color", label: "Couleur", testId: "theme-traffic-color" },
                      { value: "graphite", label: "Graphite", testId: "theme-traffic-graphite" },
                    ]}
                  />
                </SettingsRow>
              </SettingsGroup>
              <SavedThemes theme={theme} />
            </>
          )}

          {pane === "dock" && (
            <>
              <SettingsGroup title="Dock" testId="theme-dock">
                <SettingsRow label="Taille">
                  <Slider
                    label="Taille du Dock"
                    testId="theme-dock-size"
                    value={theme.dock.size}
                    min={32}
                    max={96}
                    step={1}
                    format={px}
                    minLabel="Petite"
                    maxLabel="Grande"
                    onPreview={() => undefined}
                    onCommit={(size) => void commit({ dock: { size } })}
                  />
                </SettingsRow>
                <SettingsRow label="Agrandissement">
                  <Switch
                    label="Agrandissement du Dock"
                    checked={theme.dock.magnification}
                    disabled={saving}
                    onChange={(magnification) => set({ dock: { magnification } })}
                    data-testid="theme-dock-magnification"
                  />
                </SettingsRow>
                <SettingsRow label="Taille agrandie">
                  <Slider
                    label="Taille agrandie du Dock"
                    testId="theme-dock-magnified"
                    value={theme.dock.magnifiedSize}
                    min={48}
                    max={128}
                    step={1}
                    format={px}
                    minLabel="Min"
                    maxLabel="Max"
                    onPreview={() => undefined}
                    onCommit={(magnifiedSize) => void commit({ dock: { magnifiedSize } })}
                  />
                </SettingsRow>
                <SettingsRow label="Position à l'écran">
                  <SegmentedControl
                    label="Position du Dock"
                    value={theme.dock.position}
                    disabled={saving}
                    onChange={(position) => set({ dock: { position } })}
                    options={[
                      { value: "left", label: "Gauche", testId: "theme-dock-left" },
                      { value: "bottom", label: "En bas", testId: "theme-dock-bottom" },
                      { value: "right", label: "Droite", testId: "theme-dock-right" },
                    ]}
                  />
                </SettingsRow>
              </SettingsGroup>
              <SettingsGroup title="Barre de menus" testId="theme-menubar">
                <SettingsRow label="Fond de la barre de menus">
                  <SegmentedControl
                    label="Fond de la barre de menus"
                    value={theme.menuBar}
                    disabled={saving}
                    onChange={(menuBar) => set({ menuBar })}
                    options={[
                      { value: "translucent", label: "Translucide", testId: "theme-menubar-translucent" },
                      { value: "opaque", label: "Opaque", testId: "theme-menubar-opaque" },
                    ]}
                  />
                </SettingsRow>
              </SettingsGroup>
            </>
          )}

          {pane === "accessibilite" && (
            <>
              <SettingsGroup title="Affichage" testId="theme-display">
                <SettingsRow label="Augmenter le contraste" description="Bordures et libellés secondaires renforcés.">
                  <Switch
                    label="Augmenter le contraste"
                    checked={theme.increaseContrast}
                    disabled={saving}
                    onChange={(increaseContrast) => set({ increaseContrast })}
                    data-testid="theme-increase-contrast"
                  />
                </SettingsRow>
                <SettingsRow label="Réduire la transparence" description="Matériaux opaques, sans flou.">
                  <Switch
                    label="Réduire la transparence"
                    checked={theme.reduceTransparency}
                    disabled={saving}
                    onChange={(reduceTransparency) => set({ reduceTransparency })}
                    data-testid="theme-reduce-transparency"
                  />
                </SettingsRow>
                <SettingsRow label="Taille du texte" description="Contenu des fenêtres.">
                  <Slider
                    label="Taille du texte"
                    testId="theme-font-scale"
                    value={theme.fontScale}
                    min={0.85}
                    max={1.3}
                    step={0.05}
                    format={pct}
                    minLabel="A"
                    maxLabel="A"
                    onPreview={() => undefined}
                    onCommit={(fontScale) => void commit({ fontScale })}
                  />
                </SettingsRow>
              </SettingsGroup>
              <SettingsGroup title="Mouvement et pointeur" testId="theme-motion">
                <SettingsRow label="Réduire les animations">
                  <Switch
                    label="Réduire les animations"
                    checked={theme.reduceMotion}
                    disabled={saving}
                    onChange={(reduceMotion) => set({ reduceMotion })}
                    data-testid="theme-reduce-motion"
                  />
                </SettingsRow>
                <SettingsRow label="Grand curseur">
                  <Switch
                    label="Grand curseur"
                    checked={theme.largeCursor}
                    disabled={saving}
                    onChange={(largeCursor) => set({ largeCursor })}
                    data-testid="theme-large-cursor"
                  />
                </SettingsRow>
              </SettingsGroup>
            </>
          )}
        </div>
      </div>
    </AppScroll>
  );
}
