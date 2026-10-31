import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Play, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { EGGS_PATH, createEgg, deleteEgg, resetEggHits, updateEgg } from "@/api/eggs";
import type { EasterEgg, EasterEggInput, EggTrigger, EggTriggerType, ItemsResponse } from "@/api/types";
import { apps } from "@/apps/registry";
import { Button, ErrorState, Input, LoadingState, Select, Switch, Textarea, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { DESKTOP_ITEMS } from "@/os/desktop/items";
import { KONAMI } from "@/os/eggs/keys";
import { triggerEgg } from "@/os/eggs/runEgg";
import { confirmDialog } from "@/store/confirm";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import {
  FieldError,
  LEAF_TYPES,
  LeafEditor,
  TriggerRecorder,
  actionSummary,
  checkLeaf,
  emptyLeaf,
  errorFor,
  keyLabel,
  leafToAction,
  leafToDraft,
  type LeafDraft,
} from "../actions/ActionEditor";
import { SectionHeader } from "../SectionHeader";
import { MapPicker } from "@/apps/maps/MapPicker";

const TRIGGER_LABELS: Record<EggTriggerType, string> = {
  keys: "Séquence de touches",
  word: "Mot tapé",
  clicks: "Clics répétés sur un élément",
  date: "Date et heure",
  visits: "Nombre de visites",
  terminal: "Commande du Terminal",
  geo: "Lieu sur une carte (Plans, Terre)",
  fibonacci: "Tous les indices trouvés",
  calculator: "Calcul dans la Calculatrice",
};
/** Même forme canonique que le serveur (schemas/easterEggs.ts). */
export const normalizeCalc = (v: string): string =>
  v.replace(/\s+/g, "").replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/,/g, ".");
const RESERVED = ["help", "clear", "whoami", "ls", "history", "man", "cv download", "geo"];
const COMMAND_RE = /^[a-z][a-z0-9-]{0,30}( [a-z0-9][a-z0-9-]{0,30})?$/;
const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

type StepDraft = { key: number; delayMs: number; leaf: LeafDraft };
type Draft = {
  id: number | null;
  name: string;
  description: string;
  enabled: boolean;
  frequency: "once" | "always";
  trigger: EggTrigger;
  steps: StepDraft[];
};

let stepKey = 0;
const step = (leaf: LeafDraft, delayMs = 0): StepDraft => ({ key: ++stepKey, delayMs, leaf });

const DEFAULT_TRIGGERS: Record<EggTriggerType, EggTrigger> = {
  keys: { type: "keys", keys: KONAMI },
  word: { type: "word", word: "" },
  clicks: { type: "clicks", targetId: "menubar:logo", count: 5, windowMs: 3000 },
  date: { type: "date", month: null, day: null, time: "00:00", windowMin: 60 },
  visits: { type: "visits", count: 10, mode: "equals" },
  terminal: { type: "terminal", command: "", hidden: true },
  geo: { type: "geo", lat: 45.764, lng: 4.8357, radiusKm: 1, minZoom: 12, app: "any" },
  fibonacci: { type: "fibonacci" },
  calculator: { type: "calculator", expression: "" },
};

function toDraft(egg: EasterEgg | null): Draft {
  if (!egg)
    return {
      id: null,
      name: "",
      description: "",
      enabled: true,
      frequency: "always",
      trigger: DEFAULT_TRIGGERS.keys,
      steps: [step(emptyLeaf("rain"))],
    };
  return { ...egg, steps: egg.steps.map((s) => step(leafToDraft(s.action), s.delayMs)) };
}

function toInput(draft: Draft): EasterEggInput {
  const trigger: EggTrigger =
    draft.trigger.type === "word"
      ? { ...draft.trigger, word: draft.trigger.word.trim().toLowerCase() }
      : draft.trigger.type === "terminal"
        ? { ...draft.trigger, command: draft.trigger.command.trim().replace(/\s+/g, " ").toLowerCase() }
        : draft.trigger.type === "calculator"
          ? { ...draft.trigger, expression: normalizeCalc(draft.trigger.expression) }
          : draft.trigger;
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    enabled: draft.enabled,
    frequency: draft.frequency,
    trigger,
    steps: draft.steps.map((s) => ({ action: leafToAction(s.leaf), delayMs: s.delayMs })),
  };
}

const siteFile = (url: string | null) => url !== null && /^\/(uploads|assets)\//.test(url);

function validate(input: EasterEggInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.name.length < 1 || input.name.length > 60) errors.name = "Nom de 1 à 60 caractères.";
  if (input.description.length > 200) errors.description = "200 caractères maximum.";
  const t = input.trigger;
  if (t.type === "keys" && (t.keys.length < 2 || t.keys.length > 16)) errors.trigger = "De 2 à 16 touches.";
  if (t.type === "word" && !/^[a-z0-9]{3,32}$/.test(t.word)) errors.trigger = "3 à 32 lettres minuscules ou chiffres.";
  if (t.type === "calculator" && !/^[0-9+\-*/().%]{1,60}$/.test(t.expression))
    errors.trigger = "Calcul attendu : chiffres et + − × ÷ ( ) . % (60 caractères max).";
  if (t.type === "terminal") {
    if (!COMMAND_RE.test(t.command)) errors.trigger = "1 ou 2 mots : minuscules, chiffres, tirets.";
    else if (RESERVED.includes(t.command)) errors.trigger = "Nom réservé à une commande intégrée.";
  }
  if (t.type === "geo" && (t.radiusKm < 0.1 || t.radiusKm > 5000 || t.minZoom < 0 || t.minZoom > 22))
    errors.trigger = "Rayon de 0,1 à 5 000 km, zoom de 0 à 22.";
  if (t.type === "clicks" && (t.count < 2 || t.count > 50 || t.windowMs < 500 || t.windowMs > 10000))
    errors.trigger = "2 à 50 clics, en 500 à 10 000 ms.";
  if (t.type === "date") {
    if (t.month === null && t.day === null && t.time === null)
      errors.trigger = "Indiquez au moins un mois, un jour ou une heure.";
    if (t.day === 31 && t.month !== null && [2, 4, 6, 9, 11].includes(t.month))
      errors.trigger = "Ce mois n'a pas de 31.";
    if (t.month === 2 && t.day === 30) errors.trigger = "Février n'a pas de 30.";
    if (t.windowMin < 1 || t.windowMin > 1440) errors.trigger = "Durée de 1 à 1 440 minutes.";
  }
  if (t.type === "visits" && (t.count < 1 || t.count > 10000)) errors.trigger = "De 1 à 10 000 visites.";
  if (input.steps.length < 1 || input.steps.length > 10) errors.steps = "De 1 à 10 étapes.";
  input.steps.forEach((s, i) => {
    const prefix = `steps.${i}.action.`;
    checkLeaf(s.action, prefix, errors);
    if (s.delayMs < 0 || s.delayMs > 60000) errors[`steps.${i}.delayMs`] = "Délai de 0 à 60 000 ms.";
    // R-05 : fichiers du site uniquement (son, fond, icône) ; pas de lien externe pour date / visites.
    const a = s.action;
    if (a.type === "sound" && !siteFile(a.url)) errors[`${prefix}url`] = "Choisissez un fichier téléversé sur le site.";
    if (a.type === "wallpaper" && a.mode !== "scene" && !siteFile(a.url))
      errors[`${prefix}url`] = "Choisissez un fichier téléversé sur le site.";
    if (a.type === "notify" && a.iconUrl !== null && !siteFile(a.iconUrl))
      errors[`${prefix}iconUrl`] = "Choisissez une image téléversée sur le site.";
    if (a.type === "open-url" && (t.type === "date" || t.type === "visits"))
      errors[`${prefix}url`] = "Lien externe interdit pour un déclencheur date ou visites.";
  });
  return errors;
}

/** Éléments cliquables (API §6 decies) : barre de menus, icônes et widgets du bureau, raccourcis, Dock. */
function useClickTargets(): { value: string; label: string }[] {
  const shortcuts = useSettingsStore((s) => s.settings.desktop.shortcuts);
  return [
    { value: "menubar:logo", label: "Barre de menus : logo « R »" },
    ...DESKTOP_ITEMS.map((item) => ({ value: item.id, label: `Bureau : ${item.label}` })),
    ...shortcuts.map((s) => ({ value: `shortcut:${s.id}`, label: `Raccourci : ${s.label}` })),
    ...apps.filter((a) => !a.requiresAuth).map((a) => ({ value: `dock:${a.id}`, label: `Dock : ${a.title}` })),
    { value: "dock:github", label: "Dock : GitHub" },
    { value: "dock:linkedin", label: "Dock : LinkedIn" },
    { value: "dock:trash", label: "Dock : Corbeille" },
  ];
}

export function triggerSummary(t: EggTrigger): string {
  switch (t.type) {
    case "keys":
      return t.keys.join(",") === KONAMI.join(",") ? "Code Konami" : t.keys.map(keyLabel).join(" ");
    case "word":
      return `mot « ${t.word} »`;
    case "clicks":
      return `${t.count} clics sur ${t.targetId} en ${t.windowMs / 1000} s`;
    case "date": {
      const day = [t.day, t.month ? MONTHS[t.month - 1] : null].filter((v) => v !== null).join(" ");
      return `${day || "chaque jour"}${t.time ? ` à ${t.time} (${t.windowMin} min)` : ""}`;
    }
    case "visits":
      return t.mode === "equals" ? `${t.count}ᵉ visite` : `toutes les ${t.count} visites`;
    case "terminal":
      return `commande « ${t.command} »${t.hidden ? " (cachée)" : ""}`;
    case "geo":
      return `lieu ${t.lat.toFixed(3)}, ${t.lng.toFixed(3)} (${t.radiusKm} km, zoom ≥ ${t.minZoom}${t.app === "any" ? "" : `, ${t.app === "maps" ? "Plans" : "Terre"}`})`;
    case "fibonacci":
      return "suite d'indices complète";
    case "calculator":
      return `calcul « ${t.expression} »`;
  }
}

const num = (value: string, fallback: number) =>
  value.trim() === "" || Number.isNaN(Number(value)) ? fallback : Number(value);

function TriggerEditor({
  trigger,
  onChange,
  error,
}: {
  trigger: EggTrigger;
  onChange: (t: EggTrigger) => void;
  error?: string;
}) {
  const targets = useClickTargets();
  return (
    <div className="grid gap-2.5">
      <Select
        aria-label="Type de déclencheur"
        value={trigger.type}
        onChange={(event) => onChange(DEFAULT_TRIGGERS[event.target.value as EggTriggerType])}
        data-testid="egg-trigger-type"
      >
        {(Object.keys(TRIGGER_LABELS) as EggTriggerType[]).map((type) => (
          <option key={type} value={type}>
            {TRIGGER_LABELS[type]}
          </option>
        ))}
      </Select>
      {trigger.type === "keys" && (
        <>
          <TriggerRecorder
            value={trigger.keys}
            onChange={(keys) => onChange({ ...trigger, keys })}
            testId="egg-trigger-keys"
            hint="Séquence tapée sur le bureau (hors champs de saisie et hors Admin)."
          />
          <div>
            <Button size="sm" onClick={() => onChange({ ...trigger, keys: KONAMI })} data-testid="egg-konami">
              Préréglage : code Konami
            </Button>
          </div>
        </>
      )}
      {trigger.type === "word" && (
        <Input
          aria-label="Mot à taper (3 à 32 lettres ou chiffres)"
          value={trigger.word}
          maxLength={32}
          onChange={(event) => onChange({ ...trigger, word: event.target.value })}
          data-testid="egg-trigger-word"
        />
      )}
      {trigger.type === "terminal" && (
        <div className="flex flex-wrap items-center gap-3">
          <Input
            aria-label="Nom de la commande"
            value={trigger.command}
            maxLength={63}
            onChange={(event) => onChange({ ...trigger, command: event.target.value })}
            className="w-[220px]"
            data-testid="egg-trigger-command"
          />
          <Switch
            label="Cachée (absente de help et de Tab)"
            showLabel
            checked={trigger.hidden}
            onChange={(hidden) => onChange({ ...trigger, hidden })}
          />
        </div>
      )}
      {trigger.type === "clicks" && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Élément à cliquer"
            value={trigger.targetId}
            onChange={(event) => onChange({ ...trigger, targetId: event.target.value })}
            data-testid="egg-trigger-target"
          >
            {targets.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
          <Input
            type="number"
            min={2}
            max={50}
            aria-label="Nombre de clics"
            value={trigger.count}
            onChange={(event) => onChange({ ...trigger, count: num(event.target.value, 2) })}
            className="w-[80px]"
          />
          <span className="text-[12.5px] text-white/70">clics en</span>
          <Input
            type="number"
            min={500}
            max={10000}
            step={500}
            aria-label="Fenêtre de temps en millisecondes"
            value={trigger.windowMs}
            onChange={(event) => onChange({ ...trigger, windowMs: num(event.target.value, 3000) })}
            className="w-[100px]"
          />
          <span className="text-[12.5px] text-white/70">ms</span>
        </div>
      )}
      {trigger.type === "date" && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Mois"
            value={trigger.month ?? ""}
            onChange={(event) =>
              onChange({ ...trigger, month: event.target.value ? Number(event.target.value) : null })
            }
          >
            <option value="">Tous les mois</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Jour"
            value={trigger.day ?? ""}
            onChange={(event) => onChange({ ...trigger, day: event.target.value ? Number(event.target.value) : null })}
          >
            <option value="">Tous les jours</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </Select>
          <Input
            type="time"
            aria-label="Heure locale (vide = toute la journée)"
            value={trigger.time ?? ""}
            onChange={(event) => onChange({ ...trigger, time: event.target.value || null })}
            className="w-[110px]"
          />
          <Input
            type="number"
            min={1}
            max={1440}
            aria-label="Durée de la fenêtre en minutes"
            value={trigger.windowMin}
            onChange={(event) => onChange({ ...trigger, windowMin: num(event.target.value, 60) })}
            className="w-[90px]"
          />
          <span className="text-[12.5px] text-white/70">min (heure du visiteur)</span>
        </div>
      )}
      {trigger.type === "visits" && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Mode"
            value={trigger.mode}
            onChange={(event) => onChange({ ...trigger, mode: event.target.value as "equals" | "every" })}
          >
            <option value="equals">À la visite n°</option>
            <option value="every">Toutes les N visites</option>
          </Select>
          <Input
            type="number"
            min={1}
            max={10000}
            aria-label="Nombre de visites"
            value={trigger.count}
            onChange={(event) => onChange({ ...trigger, count: num(event.target.value, 1) })}
            className="w-[100px]"
          />
          <span className="text-[12.5px] text-white/70">visites comptées dans le navigateur du visiteur</span>
        </div>
      )}
      {trigger.type === "geo" && (
        <div className="grid gap-2.5" data-testid="egg-trigger-geo">
          <MapPicker
            value={{ lat: trigger.lat, lng: trigger.lng }}
            onChange={({ lat, lng }) => onChange({ ...trigger, lat, lng })}
            radiusKm={trigger.radiusKm}
            onRadiusChange={(radiusKm) => onChange({ ...trigger, radiusKm })}
            label="Lieu qui déclenche l'easter egg"
          />
          <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-white/75">
            <label className="flex items-center gap-2">
              Zoom minimal
              <Input
                type="number"
                min={0}
                max={22}
                value={trigger.minZoom}
                onChange={(event) =>
                  onChange({ ...trigger, minZoom: Math.max(0, Math.min(22, num(event.target.value, 0))) })
                }
                className="w-[80px]"
                data-testid="egg-trigger-geo-zoom"
              />
            </label>
            <label className="flex items-center gap-2">
              App
              <Select
                value={trigger.app}
                onChange={(event) => onChange({ ...trigger, app: event.target.value as "maps" | "earth" | "any" })}
                data-testid="egg-trigger-geo-app"
              >
                <option value="any">Plans ou Terre</option>
                <option value="maps">Plans</option>
                <option value="earth">Terre</option>
              </Select>
            </label>
          </div>
          <p className="text-[11.5px] text-white/60">
            Déclenché quand le centre de la carte s'arrête dans le cercle, au zoom indiqué ou plus (aussi par le GPS du
            Terminal, qui ouvre Terre).
          </p>
        </div>
      )}
      {trigger.type === "calculator" && (
        <div className="grid gap-1.5">
          <Input
            aria-label="Calcul à taper dans la Calculatrice"
            value={trigger.expression}
            maxLength={60}
            placeholder="1337×42"
            onChange={(event) => onChange({ ...trigger, expression: event.target.value })}
            data-testid="egg-trigger-calculator"
          />
          <p className="text-[11.5px] text-white/60">
            Déclenché quand le visiteur tape exactement ce calcul puis « = » (espaces ignorés, × et * équivalents).
          </p>
        </div>
      )}
      {trigger.type === "fibonacci" && (
        <p className="text-[12.5px] text-white/70" data-testid="egg-trigger-fibonacci">
          Déclenché quand le visiteur a trouvé tous les indices publiés (Admin &gt; Indices). Un seul easter egg de ce
          type.
        </p>
      )}
      <FieldError message={error} testId="egg-trigger-error" />
    </div>
  );
}

function EggEditor({
  initial,
  onSaved,
  onCancel,
}: {
  initial: EasterEgg | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setStep = (index: number, patch: Partial<StepDraft>) =>
    update({ steps: draft.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
  const move = (index: number, delta: number) => {
    const steps = [...draft.steps];
    const [item] = steps.splice(index, 1);
    steps.splice(index + delta, 0, item);
    update({ steps });
  };
  const types =
    draft.trigger.type === "date" || draft.trigger.type === "visits"
      ? LEAF_TYPES.filter((t) => t !== "open-url")
      : LEAF_TYPES;

  const save = async () => {
    const input = toInput(draft);
    const local = validate(input);
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      if (draft.id === null) await createEgg(input);
      else await updateEgg(draft.id, input);
      toast.success(draft.id === null ? "Easter egg créé" : "Easter egg enregistré", input.name);
      onSaved();
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "COMMAND_TAKEN" || error.code === "TRIGGER_TAKEN")
        setErrors({ trigger: error.message || "Déclencheur déjà utilisé." });
      else setErrors({ form: error.message });
    } finally {
      setSaving(false);
    }
  };

  const test = () => {
    const input = toInput(draft);
    const local = validate(input);
    setErrors(local);
    if (Object.keys(local).length) return;
    void triggerEgg({ id: -(draft.id ?? 1), frequency: "always", steps: input.steps }, { test: true });
  };

  return (
    <div className="grid gap-4 rounded-[12px] bg-white/[0.04] p-4 hairline" data-testid="egg-editor">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-[12.5px] text-white/75">
          Nom
          <Input
            value={draft.name}
            maxLength={60}
            onChange={(e) => update({ name: e.target.value })}
            data-testid="egg-name"
          />
          <FieldError message={errors.name} />
        </label>
        <label className="grid gap-1 text-[12.5px] text-white/75">
          Fréquence
          <Select
            value={draft.frequency}
            onChange={(e) => update({ frequency: e.target.value as Draft["frequency"] })}
            data-testid="egg-frequency"
          >
            <option value="always">À chaque fois</option>
            <option value="once">Une seule fois par visiteur</option>
          </Select>
        </label>
      </div>
      <label className="grid gap-1 text-[12.5px] text-white/75">
        Description (aide du Terminal si la commande est visible)
        <Textarea
          value={draft.description}
          maxLength={200}
          onChange={(e) => update({ description: e.target.value })}
          className="min-h-14"
        />
        <FieldError message={errors.description} />
      </label>
      <Switch label="Activé" showLabel checked={draft.enabled} onChange={(enabled) => update({ enabled })} />

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-[13px] font-semibold text-white">Déclencheur</legend>
        <TriggerEditor trigger={draft.trigger} onChange={(trigger) => update({ trigger })} error={errors.trigger} />
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-[13px] font-semibold text-white">Étapes ({draft.steps.length}/10)</legend>
        <ol className="grid gap-3">
          {draft.steps.map((s, index) => (
            <li key={s.key} className="grid gap-2 rounded-[10px] bg-black/20 p-3 hairline" data-testid="egg-step">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-semibold text-white/85">Étape {index + 1}</span>
                <label className="flex items-center gap-1.5 text-[12.5px] text-white/70">
                  Attendre
                  <Input
                    type="number"
                    min={0}
                    max={60000}
                    step={250}
                    value={s.delayMs}
                    aria-label={`Délai avant l'étape ${index + 1} en millisecondes`}
                    onChange={(e) => setStep(index, { delayMs: num(e.target.value, 0) })}
                    className="w-[90px]"
                  />
                  ms
                </label>
                <span className="ml-auto flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    aria-label={`Monter l'étape ${index + 1}`}
                  >
                    <ArrowUp size={13} aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={index === draft.steps.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label={`Descendre l'étape ${index + 1}`}
                  >
                    <ArrowDown size={13} aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={draft.steps.length === 1}
                    onClick={() => update({ steps: draft.steps.filter((_, i) => i !== index) })}
                    aria-label={`Supprimer l'étape ${index + 1}`}
                  >
                    <X size={13} aria-hidden="true" />
                  </Button>
                </span>
              </div>
              <LeafEditor
                leaf={s.leaf}
                onChange={(leaf) => setStep(index, { leaf })}
                errors={errors}
                prefix={`steps.${index}.action.`}
                testPrefix={`egg-step-${index}`}
                allowTypeChange
                types={types}
              />
              <FieldError message={errors[`steps.${index}.delayMs`]} />
            </li>
          ))}
        </ol>
        <div>
          <Button
            size="sm"
            icon={<Plus size={13} aria-hidden="true" />}
            disabled={draft.steps.length >= 10}
            onClick={() => update({ steps: [...draft.steps, step(emptyLeaf("notify"))] })}
            data-testid="egg-add-step"
          >
            Ajouter une étape
          </Button>
        </div>
        <FieldError message={errors.steps ?? errorFor(errors, "form")} />
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void save()} loading={saving} data-testid="egg-save">
          Enregistrer
        </Button>
        <Button icon={<Play size={13} aria-hidden="true" />} onClick={test} data-testid="egg-test">
          Tester
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

/** Admin > Easter eggs (F52) : surprises créées sans coder (API v1.10 §6 decies). */
export function EggsAdmin() {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<EasterEgg>>(EGGS_PATH, { query: { status: "all" } });
  const [editing, setEditing] = useState<EasterEgg | "new" | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const run = async (id: number, task: () => Promise<unknown>, success: string) => {
    setBusy(id);
    try {
      await task();
      toast.success(success);
      await refetch();
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (egg: EasterEgg) => {
    const ok = await confirmDialog({
      title: `Supprimer « ${egg.name} » ?`,
      message: "Cet easter egg ne pourra plus être déclenché.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (ok) await run(egg.id, () => deleteEgg(egg.id), "Easter egg supprimé");
  };

  return (
    <div className="flex h-full flex-col" data-testid="admin-section-eggs">
      <SectionHeader
        title="Easter eggs"
        subtitle="Surprises déclenchées par une séquence de touches, un mot, des clics, une date ou le Terminal."
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={13} aria-hidden="true" />}
            onClick={() => setEditing("new")}
            data-testid="egg-new"
          >
            Nouvel easter egg
          </Button>
        }
      />
      <div className="relative min-h-0 flex-1">
        <AppScroll label="Easter eggs">
          <div className="grid gap-3 p-5">
            {editing && (
              <EggEditor
                key={editing === "new" ? "new" : editing.id}
                initial={editing === "new" ? null : editing}
                onCancel={() => setEditing(null)}
                onSaved={() => {
                  setEditing(null);
                  void refetch();
                }}
              />
            )}
            {loading && !data && <LoadingState />}
            {error && <ErrorState error={error} onRetry={() => void refetch()} />}
            <ul className="grid gap-2" data-testid="egg-list">
              {(data?.items ?? []).map((egg) => (
                <li
                  key={egg.id}
                  className={cn(
                    "flex flex-wrap items-center gap-3 rounded-[10px] bg-white/[0.04] px-3.5 py-2.5 hairline",
                    !egg.enabled && "opacity-70",
                  )}
                  data-testid="egg-row"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold text-white">{egg.name}</p>
                    <p className="truncate text-[12px] text-white/65">
                      {triggerSummary(egg.trigger)} · {egg.steps.map((s) => actionSummary(s.action)).join(" → ")}
                    </p>
                  </div>
                  <span className="text-[12px] text-white/70 tabular-nums" data-testid="egg-hits">
                    {egg.hitCount} déclenchement{egg.hitCount > 1 ? "s" : ""}
                    {egg.lastHitAt && ` · ${dateFormat.format(new Date(egg.lastHitAt))}`}
                  </span>
                  <Switch
                    label={`Activer ${egg.name}`}
                    checked={egg.enabled}
                    disabled={busy === egg.id}
                    onChange={(enabled) =>
                      void run(egg.id, () => updateEgg(egg.id, { enabled }), enabled ? "Activé" : "Désactivé")
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Tester ${egg.name}`}
                    onClick={() => void triggerEgg({ ...egg, id: -egg.id, frequency: "always" }, { test: true })}
                  >
                    <Play size={13} aria-hidden="true" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Modifier ${egg.name}`} onClick={() => setEditing(egg)}>
                    <Pencil size={13} aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remettre à zéro le compteur de ${egg.name}`}
                    disabled={busy === egg.id || egg.hitCount === 0}
                    onClick={() => void run(egg.id, () => resetEggHits(egg.id), "Compteur remis à zéro")}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Supprimer ${egg.name}`}
                    onClick={() => void remove(egg)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
            {data && data.items.length === 0 && (
              <p className="text-[13px] text-white/65">Aucun easter egg pour l'instant.</p>
            )}
          </div>
        </AppScroll>
      </div>
    </div>
  );
}
