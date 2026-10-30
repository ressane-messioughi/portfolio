import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, Plus, RotateCcw, Trash2 } from "lucide-react";
import { updateSettings } from "@/api/settings";
import { BOOT_COLORS, type BootColor, type BootLine, type BootSettings } from "@/api/types";
import { Button, Input, Select, Switch, cn } from "@/components/ui";
import { DEFAULT_BOOT_LINES } from "@/content/boot";
import { toApiError } from "@/lib/api";
import { BOOT_PALETTE } from "@/os/boot/palette";
import { useBootStore } from "@/os/boot/store";
import { confirmDialog } from "@/store/confirm";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { SectionHeader } from "../SectionHeader";

const COLOR_LABELS: Record<BootColor, string> = {
  default: "Gris clair",
  gray: "Gris",
  white: "Blanc",
  green: "Vert",
  yellow: "Jaune",
  red: "Rouge",
  cyan: "Cyan",
  blue: "Bleu",
  magenta: "Magenta",
};
const MAX_LINES = 500;
const MONO = "ui-monospace,Menlo,Consolas,monospace";

type Row = BootLine & { key: number };

let keyCounter = 0;
const withKeys = (lines: BootLine[]): Row[] => lines.map((line) => ({ ...line, key: ++keyCounter }));
const stripKeys = (rows: Row[]): BootLine[] =>
  rows.map((row) => ({ text: row.text, color: row.color, delayMs: row.delayMs, hidden: row.hidden }));

/** Admin > Démarrage (F37, API §6 bis `boot`) : réglages, éditeur de lignes, aperçu et « Rejouer ». */
export function BootAdmin() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const start = useBootStore((s) => s.start);
  const replay = useBootStore((s) => s.replay);
  const [saving, setSaving] = useState(false);

  // Brouillon réinitialisé quand la valeur enregistrée change (et seulement alors).
  const [draft, setDraft] = useState<Omit<BootSettings, "lines">>(settings.boot);
  const [rows, setRows] = useState<Row[]>(() => withKeys(settings.boot.lines));
  const [saved, setSaved] = useState(settings.boot);
  if (saved !== settings.boot) {
    setSaved(settings.boot);
    setDraft(settings.boot);
    setRows(withKeys(settings.boot.lines));
  }

  const current: BootSettings = { ...draft, lines: stripKeys(rows) };
  const dirty = JSON.stringify(current) !== JSON.stringify(settings.boot);
  const totalMs = rows.reduce((sum, r) => sum + Math.max(0, r.delayMs), 0) / Math.max(0.25, draft.speed);

  const update = (key: number, patch: Partial<BootLine>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, delta: number) =>
    setRows((list) => {
      const target = index + delta;
      if (target < 0 || target >= list.length) return list;
      const next = [...list];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  const insertAfter = (index: number, line?: BootLine) =>
    setRows((list) => {
      if (list.length >= MAX_LINES) return list;
      const next = [...list];
      next.splice(index + 1, 0, {
        ...(line ?? { text: "", color: "default", delayMs: 100, hidden: false }),
        key: ++keyCounter,
      });
      return next;
    });

  const save = async () => {
    setSaving(true);
    try {
      setSettings(await updateSettings({ boot: current }));
      toast.success("Démarrage enregistré");
    } catch (err) {
      const error = toApiError(err);
      toast.error("Enregistrement impossible", error.details?.[0]?.message ?? error.message);
    } finally {
      setSaving(false);
    }
  };

  const resetLines = async () => {
    const ok = await confirmDialog({
      title: "Rétablir les lignes par défaut ?",
      message: "Les lignes du brouillon seront remplacées (rien n'est enregistré avant « Enregistrer »).",
      confirmLabel: "Rétablir",
    });
    if (ok) setRows(withKeys(DEFAULT_BOOT_LINES));
  };

  return (
    <div className="flex h-full flex-col" data-testid="admin-section-demarrage">
      <SectionHeader
        title="Démarrage"
        subtitle="Écran façon MS-DOS à la première visite, puis écran de session ouvert au défilement."
        actions={
          <>
            <Button
              size="sm"
              icon={<Eye size={13} />}
              onClick={() => start(current, { preview: true })}
              data-testid="boot-preview"
            >
              Aperçu
            </Button>
            <Button
              size="sm"
              icon={<RotateCcw size={13} />}
              onClick={() => replay(settings.boot)}
              data-testid="boot-replay"
            >
              Rejouer
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty}
              loading={saving}
              onClick={() => void save()}
              data-testid="boot-save"
            >
              Enregistrer
            </Button>
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
        <div className="grid gap-x-6 gap-y-3 rounded-[10px] bg-white/[0.04] p-4 hairline @[760px]:grid-cols-2">
          <Switch
            checked={draft.enabled}
            onChange={(enabled) => setDraft((d) => ({ ...d, enabled }))}
            label="Activer le démarrage à la première visite"
            showLabel
            data-testid="boot-enabled"
          />
          <Switch
            checked={draft.showAvatar}
            onChange={(showAvatar) => setDraft((d) => ({ ...d, showAvatar }))}
            label="Afficher la photo sur l'écran de session"
            showLabel
            data-testid="boot-show-avatar"
          />
          <label className="flex flex-col gap-1 text-[12.5px] text-white/70">
            Texte de bienvenue
            <Input
              value={draft.welcomeText}
              maxLength={80}
              onChange={(event) => setDraft((d) => ({ ...d, welcomeText: event.target.value }))}
              data-testid="boot-welcome-text"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12.5px] text-white/70">
              Vitesse (×{draft.speed})
              <input
                type="range"
                min={0.25}
                max={4}
                step={0.25}
                value={draft.speed}
                onChange={(event) => setDraft((d) => ({ ...d, speed: Number(event.target.value) }))}
                className="accent-mac-accent"
                data-testid="boot-speed"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12.5px] text-white/70">
              Lignes cachées : 1 chance sur
              <Input
                type="number"
                min={2}
                max={100}
                value={draft.hiddenChance}
                onChange={(event) =>
                  setDraft((d) => ({ ...d, hiddenChance: Math.min(100, Math.max(2, Number(event.target.value) || 2)) }))
                }
                data-testid="boot-hidden-chance"
              />
            </label>
          </div>
        </div>

        <div className="mt-5 mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] text-white/60">
            {rows.length} ligne{rows.length > 1 ? "s" : ""} · durée ≈ {(totalMs / 1000).toFixed(1)} s
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => void resetLines()} data-testid="boot-reset-lines">
              Lignes par défaut
            </Button>
            <Button
              size="sm"
              icon={<Plus size={13} />}
              disabled={rows.length >= MAX_LINES}
              onClick={() => insertAfter(rows.length - 1)}
              data-testid="boot-line-add"
            >
              Ajouter une ligne
            </Button>
          </div>
        </div>

        <ol
          className="divide-y divide-white/[0.06] overflow-hidden rounded-[10px] bg-[#0b0b0b] hairline"
          data-theme="dark"
          aria-label="Lignes"
        >
          {rows.map((row, index) => (
            <li
              key={row.key}
              className={cn(
                "grid grid-cols-[28px_minmax(0,1fr)_108px_92px_auto_auto] items-center gap-2 px-2.5 py-1",
                row.hidden && "bg-white/[0.04]",
              )}
              data-testid="boot-line"
            >
              <span className="w-7 text-right text-[11px] text-white/35 tabular-nums">{index + 1}</span>
              <input
                value={row.text}
                maxLength={200}
                onChange={(event) => update(row.key, { text: event.target.value })}
                aria-label={`Texte de la ligne ${index + 1}`}
                spellCheck={false}
                className="h-7 min-w-0 rounded-[5px] bg-transparent px-1.5 text-[13px] outline-none focus:bg-white/[0.06] focus:shadow-[0_0_0_2px_rgb(10_132_255/0.55)]"
                style={{ color: BOOT_PALETTE[row.color], fontFamily: MONO }}
                data-testid="boot-line-text"
              />
              <Select
                value={row.color}
                onChange={(event) => update(row.key, { color: event.target.value as BootColor })}
                aria-label={`Couleur de la ligne ${index + 1}`}
                data-testid="boot-line-color"
              >
                {BOOT_COLORS.map((color) => (
                  <option key={color} value={color}>
                    {COLOR_LABELS[color]}
                  </option>
                ))}
              </Select>
              <label className="flex items-center gap-1 text-[11.5px] text-white/60">
                <Input
                  type="number"
                  min={0}
                  max={10000}
                  step={20}
                  value={row.delayMs}
                  onChange={(event) =>
                    update(row.key, { delayMs: Math.min(10000, Math.max(0, Number(event.target.value) || 0)) })
                  }
                  aria-label={`Délai de la ligne ${index + 1} en millisecondes`}
                  className="w-[62px] px-1.5"
                  data-testid="boot-line-delay"
                />
                ms
              </label>
              <label className="flex items-center gap-1.5 text-[11.5px] text-white/70">
                <input
                  type="checkbox"
                  checked={row.hidden}
                  onChange={(event) => update(row.key, { hidden: event.target.checked })}
                  className="accent-mac-accent"
                  data-testid="boot-line-hidden"
                />
                Cachée
              </label>
              <span className="flex">
                <IconButton
                  label={`Monter la ligne ${index + 1}`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={13} />
                </IconButton>
                <IconButton
                  label={`Descendre la ligne ${index + 1}`}
                  disabled={index === rows.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={13} />
                </IconButton>
                <IconButton
                  label={`Dupliquer la ligne ${index + 1}`}
                  disabled={rows.length >= MAX_LINES}
                  onClick={() => insertAfter(index, row)}
                >
                  <Copy size={13} />
                </IconButton>
                <IconButton
                  label={`Supprimer la ligne ${index + 1}`}
                  onClick={() => setRows((list) => list.filter((r) => r.key !== row.key))}
                >
                  <Trash2 size={13} />
                </IconButton>
              </span>
            </li>
          ))}
          {rows.length === 0 && (
            <li className="px-4 py-6 text-center text-[12.5px] text-white/55">
              Aucune ligne : l'écran de session s'affiche directement.
            </li>
          )}
        </ol>
      </div>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-7 w-7 place-items-center rounded-[5px] text-white/60 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-25"
    >
      {children}
    </button>
  );
}
