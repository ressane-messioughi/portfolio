import { useMemo, useRef, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, Download, GripVertical, Pencil, Play, Plus, Trash2, Upload, X } from "lucide-react";
import {
  TERMINAL_COMMANDS_PATH,
  createTerminalCommand,
  deleteTerminalCommand,
  reorderTerminalCommands,
  updateTerminalCommand,
} from "@/api/terminal";
import type {
  ItemsResponse,
  TerminalAction,
  TerminalActionType,
  TerminalCommand,
  TerminalCommandInput,
} from "@/api/types";
import { runCommand } from "@/lib/terminalRun";
import {
  FieldError,
  LeafEditor,
  TYPE_LABELS,
  TriggerRecorder,
  actionSummary as summary,
  checkLeaf,
  emptyLeaf,
  errorFor,
  keyLabel,
  leafToAction,
  leafToDraft,
  type LeafDraft,
} from "../actions/ActionEditor";
import { Badge, Button, ErrorState, Input, LoadingState, Select, Switch, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError, type ApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { TerminalLine } from "../../terminal/TerminalLine";
import { SectionHeader } from "../SectionHeader";

const NAME_RE = /^[a-z][a-z0-9-]{0,30}( [a-z0-9][a-z0-9-]{0,30})?$/;
const ALIAS_RE = /^[a-z][a-z0-9-]{0,30}$/;
const RESERVED = ["help", "clear", "whoami", "ls", "history", "man", "cv download", "geo"];
const MAX_STEPS = 10;

type Draft = {
  id: number | null;
  name: string;
  aliases: string;
  description: string;
  enabled: boolean;
  hidden: boolean;
  trigger: string[];
  type: TerminalActionType;
  leaf: LeafDraft;
  steps: LeafDraft[];
};

function toDraft(command: TerminalCommand | null): Draft {
  if (!command) {
    return {
      id: null,
      name: "",
      aliases: "",
      description: "",
      enabled: true,
      hidden: false,
      trigger: [],
      type: "print",
      leaf: emptyLeaf(),
      steps: [emptyLeaf()],
    };
  }
  const { action } = command;
  return {
    id: command.id,
    name: command.name,
    aliases: command.aliases.join(", "),
    description: command.description,
    enabled: command.enabled,
    hidden: command.hidden ?? false,
    trigger: command.trigger ?? [],
    type: action.type,
    leaf: action.type === "sequence" ? emptyLeaf() : leafToDraft(action),
    steps: action.type === "sequence" ? action.steps.map(leafToDraft) : [emptyLeaf()],
  };
}

function toInput(draft: Draft): TerminalCommandInput {
  const action: TerminalAction =
    draft.type === "sequence"
      ? { type: "sequence", steps: draft.steps.map(leafToAction) }
      : leafToAction({ ...draft.leaf, type: draft.type });
  return {
    name: draft.name.trim().replace(/\s+/g, " ").toLowerCase(),
    aliases: draft.aliases
      .split(/[\s,]+/)
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean),
    description: draft.description.trim(),
    action,
    enabled: draft.enabled,
    hidden: draft.hidden,
    trigger: draft.trigger.length ? draft.trigger : null,
  };
}

/** Modèles prêts à l'emploi pour une nouvelle commande. */
const TEMPLATES: { id: string; label: string; hint: string; draft: () => Draft }[] = [
  {
    id: "safari",
    label: "Site dans Safari",
    hint: "ouvre une page dans le Safari du bureau",
    draft: () => ({
      ...toDraft(null),
      name: "site",
      description: "Ouvre un site dans Safari",
      type: "open-url",
      leaf: { ...emptyLeaf("open-url"), url: "https://github.com/ressane-messioughi", inSafari: true },
    }),
  },
  {
    id: "search",
    label: "Recherche avec arguments",
    hint: "« cherche react hooks » → {args} dans l'URL",
    draft: () => ({
      ...toDraft(null),
      name: "cherche",
      description: "Recherche sur le web : cherche <mots>",
      type: "open-url",
      leaf: { ...emptyLeaf("open-url"), url: "https://duckduckgo.com/?q={args}" },
    }),
  },
  {
    id: "egg",
    label: "Easter egg caché",
    hint: "cachée de help, déclenchée par une séquence de touches",
    draft: () => ({
      ...toDraft(null),
      name: "secret",
      description: "Surprise !",
      hidden: true,
      trigger: ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "r"],
      type: "sequence",
      steps: [
        { ...emptyLeaf("effect"), effect: "confetti" },
        { ...emptyLeaf("print"), lines: "{magenta}Bravo, vous avez trouvé un secret !{/}" },
      ],
    }),
  },
  {
    id: "music",
    label: "Jouer un morceau",
    hint: "« play titre » lance la musique sans ouvrir Musique",
    draft: () => ({
      ...toDraft(null),
      name: "play",
      description: "Joue un morceau : play <titre>",
      type: "music",
      leaf: { ...emptyLeaf("music"), track: "{args}" },
    }),
  },
  {
    id: "sequence",
    label: "Séquence",
    hint: "plusieurs actions à la suite",
    draft: () => ({
      ...toDraft(null),
      name: "demo",
      description: "Présentation rapide",
      type: "sequence",
      steps: [
        { ...emptyLeaf("print"), lines: "{green}Ouverture des projets…{/}" },
        { ...emptyLeaf("open-app"), appId: "projects" },
      ],
    }),
  },
];

/** Validation locale (le serveur reste la référence). Clés = chemins de l'API. */
function validate(input: TerminalCommandInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!NAME_RE.test(input.name))
    errors.name = "1 ou 2 mots : minuscules, chiffres et tirets ; commence par une lettre (31 max par mot).";
  else if (RESERVED.includes(input.name)) errors.name = "Nom réservé à une commande intégrée.";
  if (input.aliases.length > 5) errors.aliases = "5 alias maximum.";
  input.aliases.forEach((alias, i) => {
    if (!ALIAS_RE.test(alias)) errors[`aliases.${i}`] = `Alias invalide : ${alias}`;
    else if (RESERVED.includes(alias)) errors[`aliases.${i}`] = `Alias réservé : ${alias}`;
  });
  if (input.description.length > 200) errors.description = "200 caractères maximum.";
  if (input.trigger && (input.trigger.length < 2 || input.trigger.length > 16))
    errors.trigger = "La séquence doit compter de 2 à 16 touches.";
  if (input.action.type === "sequence")
    input.action.steps.forEach((step, i) => checkLeaf(step, `action.steps.${i}.`, errors));
  else checkLeaf(input.action, "action.", errors);
  return errors;
}

function CommandEditor({
  initial,
  seed,
  onSaved,
  onCancel,
}: {
  initial: TerminalCommand | null;
  seed?: Draft;
  onSaved: (command: TerminalCommand) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => seed ?? toDraft(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [testOutput, setTestOutput] = useState<string[] | null>(null);
  const [sampleArgs, setSampleArgs] = useState("react hooks");
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Commande provisoire construite à partir du brouillon (aperçu en direct et essai réel).
  const pseudo = useMemo((): TerminalCommand => {
    const input = toInput(draft);
    const now = new Date(0).toISOString();
    return { ...input, name: input.name || "commande", id: -1, order: 0, createdAt: now, updatedAt: now };
  }, [draft]);
  const args = sampleArgs.trim() ? sampleArgs.trim().split(/\s+/) : [];
  const usesArgs = JSON.stringify(pseudo.action).match(/\{(args|1|2)\}/) !== null;
  const preview = runCommand(pseudo, args, { dryRun: true });

  const save = async () => {
    const input = toInput(draft);
    const local = validate(input);
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      const saved =
        draft.id === null ? await createTerminalCommand(input) : await updateTerminalCommand(draft.id, input);
      toast.success(draft.id === null ? "Commande créée" : "Commande enregistrée", saved.name);
      onSaved(saved);
    } catch (err) {
      const error: ApiError = toApiError(err);
      if (error.code === "COMMAND_TAKEN") setErrors({ name: error.message || "Nom ou alias déjà utilisé." });
      else if (error.code === "VALIDATION_ERROR" && error.details?.length) {
        setErrors(Object.fromEntries(error.details.map((d) => [d.path || "form", d.message])));
      } else toast.error("Enregistrement impossible", error.message);
    } finally {
      setSaving(false);
    }
  };

  /** Essai réel sans enregistrer : apps, liens et effets s'exécutent (actions système décrites seulement). */
  const test = () => {
    const safe: TerminalCommand =
      pseudo.action.type === "system"
        ? {
            ...pseudo,
            action: { type: "print", lines: [`{gray}Action système ${pseudo.action.op} (non exécutée en essai){/}`] },
          }
        : pseudo.action.type === "sequence"
          ? {
              ...pseudo,
              action: {
                type: "sequence",
                steps: pseudo.action.steps.map((step) =>
                  step.type === "system"
                    ? { type: "print", lines: [`{gray}Action système ${step.op} (non exécutée en essai){/}`] }
                    : step,
                ),
              },
            }
          : pseudo;
    setTestOutput(runCommand(safe, args));
  };

  return (
    <form
      className="mx-6 mb-5 grid gap-3.5 rounded-xl bg-white/[0.04] p-4 hairline"
      data-testid="terminal-command-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-white">
          {draft.id === null ? "Nouvelle commande" : `Modifier « ${initial?.name} »`}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Fermer l'éditeur"
          className="rounded-md p-1 text-white/60 hover:bg-white/10"
        >
          <X size={15} />
        </button>
      </div>
      {draft.id === null && (
        <div className="grid gap-1.5">
          <p className="text-[12px] font-medium text-white/70">Partir d'un modèle</p>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => {
                  setDraft(template.draft());
                  setErrors({});
                  setTestOutput(null);
                }}
                data-testid={`terminal-template-${template.id}`}
                className="grid rounded-[8px] bg-white/[0.06] px-3 py-1.5 text-left outline-none hairline hover:bg-white/[0.1] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
              >
                <span className="text-[12.5px] font-medium text-white">{template.label}</span>
                <span className="text-[11px] text-white/55">{template.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-[12.5px] font-medium text-white/70">
          Nom
          <Input
            value={draft.name}
            onChange={(event) => update({ name: event.target.value.toLowerCase() })}
            aria-invalid={errors.name ? true : undefined}
            spellCheck={false}
            className="font-mono"
            data-testid="terminal-command-name"
          />
          <FieldError message={errors.name} testId="terminal-command-name-error" />
        </label>
        <label className="grid gap-1.5 text-[12.5px] font-medium text-white/70">
          Alias (séparés par des virgules)
          <Input
            value={draft.aliases}
            onChange={(event) => update({ aliases: event.target.value.toLowerCase() })}
            spellCheck={false}
            className="font-mono"
            data-testid="terminal-command-aliases"
          />
          <FieldError message={errorFor(errors, "aliases")} />
        </label>
      </div>
      <label className="grid gap-1.5 text-[12.5px] font-medium text-white/70">
        Description (affichée par help)
        <Input
          value={draft.description}
          maxLength={200}
          onChange={(event) => update({ description: event.target.value })}
          data-testid="terminal-command-description"
        />
        <FieldError message={errors.description} />
      </label>
      <label className="grid gap-1.5 text-[12.5px] font-medium text-white/70">
        Action
        <Select
          value={draft.type}
          onChange={(event) => update({ type: event.target.value as TerminalActionType })}
          data-testid="terminal-action-type"
        >
          {(Object.keys(TYPE_LABELS) as TerminalActionType[]).map((type) => (
            <option key={type} value={type}>
              {TYPE_LABELS[type]}
            </option>
          ))}
        </Select>
      </label>
      {draft.type === "sequence" ? (
        <ol className="grid gap-3" data-testid="terminal-sequence">
          {draft.steps.map((step, index) => (
            <li key={index} className="grid gap-2 rounded-lg bg-black/20 p-3 hairline">
              <div className="flex items-center justify-between text-[12px] text-white/70">
                <span>Étape {index + 1}</span>
                <button
                  type="button"
                  disabled={draft.steps.length === 1}
                  onClick={() => update({ steps: draft.steps.filter((_, i) => i !== index) })}
                  aria-label={`Retirer l'étape ${index + 1}`}
                  className="rounded-md p-1 text-white/60 hover:bg-white/10 disabled:opacity-35"
                  data-testid={`terminal-step-${index}-remove`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <LeafEditor
                leaf={step}
                onChange={(leaf) => update({ steps: draft.steps.map((s, i) => (i === index ? leaf : s)) })}
                errors={errors}
                prefix={`action.steps.${index}.`}
                testPrefix={`terminal-step-${index}`}
                allowTypeChange
              />
            </li>
          ))}
          <li>
            <Button
              size="sm"
              icon={<Plus size={13} aria-hidden="true" />}
              disabled={draft.steps.length >= MAX_STEPS}
              onClick={() => update({ steps: [...draft.steps, emptyLeaf()] })}
              data-testid="terminal-step-add"
            >
              Ajouter une étape
            </Button>
          </li>
        </ol>
      ) : (
        <LeafEditor
          leaf={{ ...draft.leaf, type: draft.type }}
          onChange={(leaf) => update({ leaf })}
          errors={errors}
          prefix="action."
          testPrefix="terminal-action"
          allowTypeChange={false}
        />
      )}
      <FieldError message={errors.form ?? errorFor(errors, "action")} />
      <div className="grid gap-2 rounded-lg bg-black/20 p-3 hairline">
        <label className="flex items-center gap-2 text-[12.5px] text-white/85">
          <input
            type="checkbox"
            checked={draft.hidden}
            onChange={(event) => update({ hidden: event.target.checked })}
            className="accent-mac-accent"
            data-testid="terminal-command-hidden"
          />
          Cachée (easter egg) : absente de help, ls et de la complétion, mais exécutable si on la tape
        </label>
        <TriggerRecorder value={draft.trigger} onChange={(trigger) => update({ trigger })} error={errors.trigger} />
      </div>
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] font-medium text-white/70">Aperçu en direct</p>
          {usesArgs && (
            <label className="flex items-center gap-1.5 text-[12px] text-white/70">
              Arguments d'essai
              <Input
                value={sampleArgs}
                onChange={(event) => setSampleArgs(event.target.value)}
                className="w-[180px] font-mono"
                aria-label="Arguments d'essai"
                data-testid="terminal-command-sample-args"
              />
            </label>
          )}
        </div>
        <div
          className="max-h-48 overflow-auto rounded-[7px] bg-[#1e1e1e] px-2.5 py-2 font-mono text-[12px] leading-[1.35] text-[#e5e5ea] [font-family:ui-monospace,Menlo,Monaco,monospace]"
          role="group"
          aria-label="Aperçu en direct de la commande"
          data-testid="terminal-command-preview"
        >
          <div className="text-white/60">
            ressane@portfolio ~ % {pseudo.name}
            {usesArgs && args.length ? ` ${args.join(" ")}` : ""}
          </div>
          {preview.map((line, i) => (
            <TerminalLine key={i} line={line} />
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <Switch
          label="Activée"
          showLabel
          checked={draft.enabled}
          onChange={(enabled) => update({ enabled })}
          data-testid="terminal-command-enabled"
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            icon={<Play size={13} aria-hidden="true" />}
            onClick={test}
            data-testid="terminal-command-test"
          >
            Tester
          </Button>
          <Button size="sm" onClick={onCancel}>
            Annuler
          </Button>
          <Button size="sm" type="submit" variant="primary" disabled={saving} data-testid="terminal-command-save">
            Enregistrer
          </Button>
        </div>
      </div>
      {testOutput && (
        <div
          role="status"
          className="rounded-[7px] bg-[#1e1e1e] px-2.5 py-2 font-mono text-[12px] leading-[1.35] text-[#e5e5ea] [font-family:ui-monospace,Menlo,Monaco,monospace]"
          data-testid="terminal-command-test-output"
        >
          <div className="text-white/60">ressane@portfolio ~ % {draft.name || "commande"}</div>
          {testOutput.map((line, i) => (
            <TerminalLine key={i} line={line} />
          ))}
        </div>
      )}
    </form>
  );
}

function Row({
  command,
  busy,
  onEdit,
  onDuplicate,
  onDelete,
  onToggle,
}: {
  command: TerminalCommand;
  busy: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: command.id,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={`terminal-command-row-${command.name}`}
      className={cn(
        "flex items-center gap-3 rounded-xl bg-white/[0.04] px-2.5 py-2 hairline",
        isDragging && "relative z-10 bg-white/[0.1] shadow-window",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Déplacer ${command.name}`}
        data-testid={`terminal-command-handle-${command.name}`}
        className="cursor-grab touch-none rounded-md p-1 text-white/60 hover:bg-white/10 active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate font-mono text-[13px] text-white">
          {command.name}
          {command.aliases.length > 0 && (
            <span className="text-[11.5px] text-white/60">({command.aliases.join(", ")})</span>
          )}
          {!command.enabled && <Badge tone="warning">Désactivée</Badge>}
          {command.hidden && <Badge tone="violet">Cachée</Badge>}
          {command.trigger && command.trigger.length > 0 && (
            <span className="font-sans text-[11px] text-[#d8b4fe]" title="Déclencheur clavier">
              ⌨ {command.trigger.map(keyLabel).join(" ")}
            </span>
          )}
        </p>
        <p className="truncate text-[11.5px] text-white/60">
          {command.description || "—"} · {TYPE_LABELS[command.action.type]} · {summary(command.action)}
        </p>
      </div>
      <Switch
        label={`Activer ${command.name}`}
        checked={command.enabled}
        disabled={busy}
        onChange={onToggle}
        data-testid={`terminal-command-enabled-${command.name}`}
      />
      <Button
        size="sm"
        icon={<Pencil size={13} aria-hidden="true" />}
        onClick={onEdit}
        data-testid={`terminal-command-edit-${command.name}`}
      >
        Modifier
      </Button>
      <button
        type="button"
        onClick={onDuplicate}
        aria-label={`Dupliquer ${command.name}`}
        className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
        data-testid={`terminal-command-duplicate-${command.name}`}
      >
        <Copy size={14} />
      </button>
      <button
        type="button"
        onClick={onDelete}
        disabled={busy}
        aria-label={`Supprimer ${command.name}`}
        className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-[#ff8a84]"
        data-testid={`terminal-command-delete-${command.name}`}
      >
        <Trash2 size={14} />
      </button>
    </li>
  );
}

/** Admin > Terminal (API §6 quater) : commandes déclaratives, réordonnables, activables. */
export function TerminalAdmin() {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<TerminalCommand>>(TERMINAL_COMMANDS_PATH, {
    query: { status: "all" },
  });
  const [items, setItems] = useState<TerminalCommand[] | null>(null);
  const [lastData, setLastData] = useState(data);
  if (lastData !== data) {
    setLastData(data);
    setItems(data?.items ?? null);
  }
  const [editing, setEditing] = useState<{ key: string; initial: TerminalCommand | null; seed?: Draft } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const editorKey = useRef(0);
  const [busy, setBusy] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const list = items ?? [];

  const replace = (command: TerminalCommand) =>
    setItems((current) => {
      const all = current ?? [];
      return all.some((c) => c.id === command.id)
        ? all.map((c) => (c.id === command.id ? command : c))
        : [...all, command];
    });

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const previous = list;
    const next = arrayMove(
      list,
      list.findIndex((c) => c.id === active.id),
      list.findIndex((c) => c.id === over.id),
    );
    setItems(next);
    try {
      setItems((await reorderTerminalCommands(next.map((c) => c.id))).items);
    } catch (err) {
      setItems(previous);
      toast.error("Réorganisation impossible", toApiError(err).message);
    }
  };

  const toggle = async (command: TerminalCommand, enabled: boolean) => {
    setBusy(true);
    try {
      replace(await updateTerminalCommand(command.id, { enabled }));
    } catch (err) {
      toast.error("Modification impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (toDelete: TerminalCommand) => {
    const ok = await confirmDialog({
      title: `Supprimer « ${toDelete.name} » ?`,
      message: "La commande disparaîtra du Terminal pour tous les visiteurs.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteTerminalCommand(toDelete.id);
      setItems((current) => (current ?? []).filter((c) => c.id !== toDelete.id));
      toast.success("Commande supprimée", toDelete.name);
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const duplicate = (command: TerminalCommand) => {
    const taken = new Set(list.flatMap((c) => [c.name, ...c.aliases]));
    const base = command.name.split(" ")[0].slice(0, 24);
    let name = `${base}-copie`;
    for (let n = 2; taken.has(name); n += 1) name = `${base}-copie-${n}`;
    const seed: Draft = { ...toDraft(command), id: null, name, aliases: "", trigger: [] };
    setEditing({ key: `dup-${(editorKey.current += 1)}`, initial: null, seed });
  };

  /** Export JSON (commandes sans id ni dates), réimportable ici. */
  const exportJson = () => {
    const payload = list.map(
      ({ name, aliases, description, action, enabled, hidden, trigger }): TerminalCommandInput => ({
        name,
        aliases,
        description,
        action,
        enabled,
        hidden: hidden ?? false,
        trigger: trigger ?? null,
      }),
    );
    const blob = new Blob([JSON.stringify({ version: "1.7.2", commands: payload }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "terminal-commandes.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Import JSON : chaque commande est validée puis créée ; les noms déjà pris sont ignorés. */
  const importJson = async (file: File) => {
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      toast.error("Import impossible", "Le fichier n'est pas un JSON valide.");
      return;
    }
    const entries: unknown[] = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray((raw as { commands?: unknown }).commands)
        ? (raw as { commands: unknown[] }).commands
        : [];
    if (!entries.length) {
      toast.error("Import impossible", "Aucune commande trouvée dans le fichier.");
      return;
    }
    setBusy(true);
    let created = 0;
    let skipped = 0;
    for (const entry of entries) {
      const value = entry as Partial<TerminalCommandInput>;
      if (typeof value.name !== "string" || !value.action || typeof value.action !== "object") {
        skipped += 1;
        continue;
      }
      const input: TerminalCommandInput = {
        name: value.name.trim().replace(/\s+/g, " ").toLowerCase(),
        aliases: Array.isArray(value.aliases) ? value.aliases.filter((a): a is string => typeof a === "string") : [],
        description: typeof value.description === "string" ? value.description : "",
        action: value.action,
        enabled: value.enabled !== false,
        hidden: value.hidden === true,
        trigger: Array.isArray(value.trigger) ? value.trigger : null,
      };
      if (Object.keys(validate(input)).length) {
        skipped += 1;
        continue;
      }
      try {
        replace(await createTerminalCommand(input));
        created += 1;
      } catch {
        skipped += 1;
      }
    }
    setBusy(false);
    if (created)
      toast.success("Import terminé", `${created} commande(s) créée(s)${skipped ? `, ${skipped} ignorée(s)` : ""}.`);
    else toast.error("Rien n'a été importé", `${skipped} commande(s) invalide(s) ou déjà existante(s).`);
  };

  return (
    <AppScroll label="Terminal">
      <div className="pb-16" data-testid="admin-section-terminal">
        <SectionHeader
          title="Terminal"
          subtitle="Commandes de l'app Terminal. Intégrées et non modifiables : help, clear, whoami, ls, history, man."
          actions={
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<Upload size={13} aria-hidden="true" />}
                onClick={() => importRef.current?.click()}
                disabled={busy}
                data-testid="terminal-import"
              >
                Importer
              </Button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                data-testid="terminal-import-file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void importJson(file);
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                icon={<Download size={13} aria-hidden="true" />}
                onClick={exportJson}
                disabled={list.length === 0}
                data-testid="terminal-export"
              >
                Exporter
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Plus size={13} aria-hidden="true" />}
                onClick={() => setEditing({ key: `new-${(editorKey.current += 1)}`, initial: null })}
                data-testid="terminal-command-new"
              >
                Nouvelle commande
              </Button>
            </>
          }
        />
        {editing && (
          <CommandEditor
            key={editing.key}
            initial={editing.initial}
            seed={editing.seed}
            onCancel={() => setEditing(null)}
            onSaved={(command) => {
              replace(command);
              setEditing(null);
            }}
          />
        )}
        {loading && !items ? (
          <LoadingState />
        ) : error && !items ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void onDragEnd(e)}>
            <SortableContext items={list.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <ul className="grid gap-2 px-6" data-testid="terminal-command-list">
                {list.map((command) => (
                  <Row
                    key={command.id}
                    command={command}
                    busy={busy}
                    onEdit={() => setEditing({ key: `edit-${command.id}`, initial: command })}
                    onDuplicate={() => duplicate(command)}
                    onDelete={() => void remove(command)}
                    onToggle={(enabled) => void toggle(command, enabled)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </AppScroll>
  );
}
