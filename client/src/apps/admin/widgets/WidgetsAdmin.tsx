import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2 } from "lucide-react";
import { updateSettings } from "@/api/settings";
import type { CustomWidget, CustomWidgetKind, SkillsWidgetSettings, WidgetBackground, WidgetSize } from "@/api/types";
import { ACCEPTED_IMAGE_TYPES } from "@/api/uploads";
import { Button, Input, SegmentedControl, Select, Switch, Textarea, cn } from "@/components/ui";
import { cvSkills } from "@/content/skills";
import { toApiError } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { CustomWidgetView, SkillsWidget } from "@/widgets/Widgets";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useImageUpload } from "../useImageUpload";

const SIZES: { value: WidgetSize; label: string }[] = [
  { value: "small", label: "Petit" },
  { value: "wide", label: "Large" },
  { value: "large", label: "Grand" },
];
const BACKGROUNDS: { value: WidgetBackground; label: string }[] = [
  { value: "glass", label: "Verre" },
  { value: "dark", label: "Sombre" },
  { value: "light", label: "Clair" },
  { value: "accent", label: "Orange" },
  { value: "color", label: "Couleur" },
  { value: "image", label: "Image" },
];
const KINDS: { value: CustomWidgetKind; label: string; hint: string }[] = [
  { value: "note", label: "Note", hint: "Titre et texte libre." },
  { value: "link", label: "Lien", hint: "Ouvre un site (Safari) ou un fichier du site au clic." },
  { value: "image", label: "Image", hint: "Une image plein cadre, avec légende facultative." },
  { value: "countdown", label: "Compte à rebours", hint: "Jours et heures jusqu'à une date." },
  { value: "clock", label: "Horloge", hint: "Heure d'un fuseau horaire (Europe/Paris, America/New_York…)." },
  { value: "skills", label: "Compétences", hint: "Une sélection de technos, avec leurs icônes." },
  { value: "quote", label: "Citation", hint: "Une phrase mise en valeur." },
];

const newWidget = (kind: CustomWidgetKind, taken: string[]): CustomWidget => {
  let n = 1;
  while (taken.includes(`${kind}-${n}`)) n += 1;
  return {
    id: `${kind}-${n}`,
    kind,
    enabled: true,
    ios: true,
    title: KINDS.find((k) => k.value === kind)?.label ?? "Widget",
    text: "",
    url: null,
    imageUrl: null,
    date: kind === "countdown" ? new Date(Date.now() + 30 * 86_400_000).toISOString() : null,
    timezone: kind === "clock" ? "Europe/Paris" : null,
    items: kind === "skills" ? ["React", "TypeScript", "NodeJS"] : [],
    size: kind === "skills" || kind === "quote" ? "wide" : "small",
    background: kind === "image" ? "image" : "glass",
    color: "#ff9500",
  };
};

/** Choix de compétences : celles du CV + ajout libre (logo reconnu si la techno est connue). */
function SkillPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [extra, setExtra] = useState("");
  const all = [...new Set([...cvSkills, ...value])];
  return (
    <div className="grid gap-2 px-3.5 py-2.5">
      <div className="flex flex-wrap gap-1.5">
        {all.map((name) => {
          const on = value.includes(name);
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== name) : [...value, name])}
              className={cn(
                "rounded-full px-2.5 py-1 text-[12px] hairline",
                on ? "bg-[#ff9f0a] text-black" : "bg-white/[0.06] text-white/75 hover:bg-white/[0.1]",
              )}
            >
              {name}
            </button>
          );
        })}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const name = extra.trim();
          if (name && !value.includes(name)) onChange([...value, name]);
          setExtra("");
        }}
      >
        <Input
          value={extra}
          maxLength={40}
          onChange={(e) => setExtra(e.target.value)}
          placeholder="Autre techno (ex. Next.js)"
        />
        <Button size="sm" type="submit" icon={<Plus size={13} />}>
          Ajouter
        </Button>
      </form>
    </div>
  );
}

function WidgetEditor({
  widget,
  busy,
  onChange,
}: {
  widget: CustomWidget;
  busy: boolean;
  onChange: (next: CustomWidget) => void;
}) {
  const [draft, setDraft] = useState(widget);
  const upload = useImageUpload();
  const input = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<CustomWidget>, commit = false) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (commit) onChange(next);
  };
  const commit = () => onChange(draft);
  const toLocal = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? ""
      : new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };
  return (
    <div className="grid gap-3 p-3.5 @[720px]:grid-cols-[1fr_auto]">
      <div className="grid gap-2.5">
        <p className="text-[11.5px] text-white/55">{KINDS.find((k) => k.value === draft.kind)?.hint}</p>
        <label className="grid gap-1 text-[12px] text-white/65">
          Titre
          <Input
            value={draft.title}
            maxLength={60}
            disabled={busy}
            onChange={(e) => set({ title: e.target.value })}
            onBlur={commit}
          />
        </label>
        {(draft.kind === "note" || draft.kind === "quote" || draft.kind === "link" || draft.kind === "image") && (
          <label className="grid gap-1 text-[12px] text-white/65">
            {draft.kind === "quote" ? "Citation" : draft.kind === "image" ? "Légende" : "Texte"}
            <Textarea
              rows={3}
              value={draft.text}
              maxLength={500}
              disabled={busy}
              onChange={(e) => set({ text: e.target.value })}
              onBlur={commit}
            />
          </label>
        )}
        <label className="grid gap-1 text-[12px] text-white/65">
          Lien au clic (facultatif)
          <Input
            value={draft.url ?? ""}
            placeholder="https://… ou /uploads/…"
            disabled={busy}
            onChange={(e) => set({ url: e.target.value || null })}
            onBlur={commit}
          />
        </label>
        {draft.kind === "countdown" && (
          <label className="grid gap-1 text-[12px] text-white/65">
            Date cible
            <Input
              type="datetime-local"
              value={toLocal(draft.date)}
              disabled={busy}
              onChange={(e) => set({ date: e.target.value ? new Date(e.target.value).toISOString() : null }, true)}
            />
          </label>
        )}
        {draft.kind === "clock" && (
          <label className="grid gap-1 text-[12px] text-white/65">
            Fuseau horaire
            <Input
              value={draft.timezone ?? ""}
              placeholder="Europe/Paris"
              disabled={busy}
              onChange={(e) => set({ timezone: e.target.value || null })}
              onBlur={commit}
            />
          </label>
        )}
        {draft.kind === "skills" && <SkillPicker value={draft.items} onChange={(items) => set({ items }, true)} />}
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-white/65">
          Taille
          <SegmentedControl
            label="Taille"
            value={draft.size}
            disabled={busy}
            onChange={(size) => set({ size }, true)}
            options={SIZES}
          />
        </div>
        {draft.kind !== "image" && (
          <div className="flex flex-wrap items-center gap-3 text-[12px] text-white/65">
            Fond
            <Select
              value={draft.background}
              disabled={busy}
              onChange={(e) => set({ background: e.target.value as WidgetBackground }, true)}
            >
              {BACKGROUNDS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </Select>
            {draft.background === "color" && (
              <input
                type="color"
                aria-label="Couleur du fond"
                value={draft.color ?? "#ff9500"}
                disabled={busy}
                onChange={(e) => set({ color: e.target.value })}
                onBlur={commit}
                className="h-7 w-10 cursor-pointer rounded bg-transparent"
              />
            )}
          </div>
        )}
        {(draft.kind === "image" || draft.background === "image") && (
          <div className="flex items-center gap-2 text-[12px] text-white/65">
            <Button size="sm" icon={<ImagePlus size={13} />} disabled={busy} onClick={() => input.current?.click()}>
              {upload.uploading
                ? `${Math.round((upload.progress ?? 0) * 100)} %`
                : draft.imageUrl
                  ? "Changer l'image"
                  : "Choisir une image…"}
            </Button>
            {upload.error && <span className="text-[#ff8a84]">{upload.error}</span>}
            <input
              ref={input}
              type="file"
              hidden
              accept={ACCEPTED_IMAGE_TYPES.join(",")}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                void upload.upload(file).then((url) => url && set({ imageUrl: url }, true));
              }}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-4">
          <Switch
            label="Sur le bureau"
            checked={draft.enabled}
            disabled={busy}
            onChange={(enabled) => set({ enabled }, true)}
          />
          <span className="text-[12px] text-white/65">Bureau</span>
          <Switch
            label="Sur iPhone et iPad"
            checked={draft.ios}
            disabled={busy}
            onChange={(ios) => set({ ios }, true)}
          />
          <span className="text-[12px] text-white/65">iPhone / iPad</span>
        </div>
      </div>
      <div className="pointer-events-none origin-top-left scale-[0.8] justify-self-start" aria-hidden="true">
        <CustomWidgetView widget={draft} />
      </div>
    </div>
  );
}

/** Admin > Widgets (v1.13) : widget Compétences et widgets personnalisés (bureau et écran d'accueil iOS). */
export function WidgetsAdmin() {
  const widgets = useSettingsStore((s) => s.settings.widgets);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<CustomWidgetKind>("note");
  const custom = Array.isArray(widgets.custom) ? widgets.custom : [];

  const save = async (patch: { skills?: SkillsWidgetSettings; custom?: CustomWidget[] }, message: string) => {
    setBusy(true);
    try {
      setSettings(await updateSettings({ widgets: patch }));
      toast.success(message);
    } catch (err) {
      toast.error("Enregistrement impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };
  const skills = widgets.skills;
  const saveSkills = (patch: Partial<SkillsWidgetSettings>, message = "Widget Compétences mis à jour") =>
    void save({ skills: { ...skills, ...patch } }, message);
  const replace = (index: number, next: CustomWidget | null, message: string) => {
    const list = [...custom];
    if (next) list[index] = next;
    else list.splice(index, 1);
    void save({ custom: list }, message);
  };
  const move = (index: number, to: number) => {
    const list = [...custom];
    list.splice(to, 0, ...list.splice(index, 1));
    void save({ custom: list }, "Ordre des widgets mis à jour");
  };

  return (
    <AppScroll>
      <div className="@container mx-auto max-w-[760px] pb-12" data-testid="admin-section-widgets">
      <SectionHeader
        title="Widgets"
        subtitle="Compétences avec les vraies icônes des technos, et vos propres widgets pour le bureau et l'iPhone. Déplacez-les directement sur le bureau (connecté en admin)."
      />
      <div className="px-6">
        <SettingsGroup title="Compétences" testId="widgets-skills">
          <div className="grid gap-3 p-3.5 @[720px]:grid-cols-[1fr_auto]">
            <div className="grid content-start gap-2.5">
              <div className="flex flex-wrap items-center gap-4 text-[12px] text-white/65">
                <Switch
                  label="Compétences sur le bureau"
                  checked={skills.enabled}
                  disabled={busy}
                  onChange={(enabled) => saveSkills({ enabled })}
                />
                Bureau
                <Switch
                  label="Compétences sur iPhone"
                  checked={skills.ios}
                  disabled={busy}
                  onChange={(ios) => saveSkills({ ios })}
                />
                iPhone / iPad
                <Switch
                  label="Afficher les noms"
                  checked={skills.showLabels}
                  disabled={busy}
                  onChange={(showLabels) => saveSkills({ showLabels })}
                />
                Noms sous les icônes
              </div>
              <label className="grid gap-1 text-[12px] text-white/65">
                Titre
                <Input
                  defaultValue={skills.title}
                  maxLength={40}
                  disabled={busy}
                  onBlur={(e) => e.target.value.trim() !== skills.title && saveSkills({ title: e.target.value.trim() })}
                />
              </label>
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-white/65">
                Taille
                <SegmentedControl
                  label="Taille du widget Compétences"
                  value={skills.size}
                  disabled={busy}
                  onChange={(size) => saveSkills({ size })}
                  options={SIZES}
                />
                Fond
                <Select
                  value={skills.background}
                  disabled={busy}
                  onChange={(e) => saveSkills({ background: e.target.value as WidgetBackground })}
                >
                  {BACKGROUNDS.filter((b) => b.value !== "color" && b.value !== "image").map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </Select>
              </div>
              <p className="text-[11.5px] text-white/55">
                {skills.items.length === 0
                  ? "Toutes les compétences du CV sont affichées. Choisissez-en pour une sélection précise :"
                  : `${skills.items.length} compétence(s) sélectionnée(s), dans cet ordre.`}
              </p>
            </div>
            <div className="pointer-events-none origin-top-left scale-[0.8]" aria-hidden="true">
              <SkillsWidget settings={skills} />
            </div>
          </div>
          <SkillPicker value={skills.items} onChange={(items) => saveSkills({ items })} />
        </SettingsGroup>

        <SettingsGroup title="Widgets personnalisés" testId="widgets-custom" footer={`${custom.length}/20 widgets.`}>
          <SettingsRow label="Nouveau widget">
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value as CustomWidgetKind)}
              aria-label="Type de widget"
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              icon={<Plus size={13} />}
              disabled={busy || custom.length >= 20}
              onClick={() =>
                void save(
                  {
                    custom: [
                      ...custom,
                      newWidget(
                        kind,
                        custom.map((w) => w.id),
                      ),
                    ],
                  },
                  "Widget ajouté",
                )
              }
              data-testid="widgets-add"
            >
              Ajouter
            </Button>
          </SettingsRow>
          {custom.map((w, i) => (
            <div key={w.id} className="border-t border-white/[0.06]">
              <div className="flex items-center justify-between px-3.5 pt-2.5 text-[12.5px] font-semibold text-white/85">
                <span>
                  {KINDS.find((k) => k.value === w.kind)?.label} ·{" "}
                  <span className="font-mono text-white/50">{w.id}</span>
                </span>
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Monter"
                    disabled={busy || i === 0}
                    onClick={() => move(i, i - 1)}
                    icon={<ArrowUp size={12} />}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Descendre"
                    disabled={busy || i === custom.length - 1}
                    onClick={() => move(i, i + 1)}
                    icon={<ArrowDown size={12} />}
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    aria-label="Supprimer"
                    disabled={busy}
                    onClick={() => replace(i, null, "Widget supprimé")}
                    icon={<Trash2 size={12} />}
                  />
                </span>
              </div>
              <WidgetEditor
                key={JSON.stringify(w)}
                widget={w}
                busy={busy}
                onChange={(next) => JSON.stringify(next) !== JSON.stringify(w) && replace(i, next, "Widget enregistré")}
              />
            </div>
          ))}
        </SettingsGroup>
      </div>
      </div>
    </AppScroll>
  );
}
