import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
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
import { GripVertical, ImagePlus, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { Badge, Button, Field, Input, Spinner, Switch, cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { assetUrl, toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import type { ItemsResponse } from "@/api/types";
import { AppScroll } from "../../shared/AppScroll";
import { SectionHeader } from "../SectionHeader";
import { acceptFor, useFileUpload } from "../useImageUpload";

/** Élément commun d'une bibliothèque (vidéos QuickTime, morceaux Musique). */
export type MediaItem = {
  id: number;
  title: string;
  url: string;
  published: boolean;
  order: number;
};

export type MediaDraft = {
  title: string;
  artist: string;
  album: string;
  url: string;
  imageUrl: string | null;
  published: boolean;
  durationSec: number | null;
};

export type MediaLibraryConfig<T extends MediaItem> = {
  testId: string;
  title: string;
  subtitle: string;
  path: string;
  kind: "video" | "audio";
  /** Libellés : « vidéo », « morceau »… */
  noun: string;
  nounPlural: string;
  imageLabel: string;
  withArtist?: boolean;
  imageOf: (item: T) => string | null;
  subtitleOf: (item: T) => string;
  toDraft: (item: T) => MediaDraft;
  create: (draft: MediaDraft) => Promise<T>;
  update: (id: number, draft: MediaDraft) => Promise<T>;
  remove: (id: number) => Promise<void>;
  reorder: (ids: number[]) => Promise<ItemsResponse<T>>;
};

const EMPTY: MediaDraft = {
  title: "",
  artist: "",
  album: "",
  url: "",
  imageUrl: null,
  published: true,
  durationSec: null,
};

/** Durée lue sur le fichier téléversé (`loadedmetadata`), sans bloquer l'enregistrement si elle échoue. */
async function readDuration(url: string, kind: "video" | "audio"): Promise<number | null> {
  const media = document.createElement(kind);
  media.preload = "metadata";
  const seconds = await new Promise<number | null>((resolve) => {
    const done = (value: number | null) => {
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => done(null), 8000);
    media.onloadedmetadata = () => done(Number.isFinite(media.duration) ? media.duration : null);
    media.onerror = () => done(null);
    media.src = assetUrl(url);
  });
  media.removeAttribute("src");
  return seconds && seconds >= 1 ? Math.min(86400, Math.round(seconds)) : null;
}

function UploadBar({ value }: { value: number | null }) {
  const percent = Math.round((value ?? 0) * 100);
  return (
    <div
      className="mt-2 h-1 w-full max-w-[220px] overflow-hidden rounded-full bg-white/10"
      role="progressbar"
      aria-label="Téléversement en cours"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full bg-mac-blue" style={{ width: `${percent}%` }} />
    </div>
  );
}

function FilePicker({
  label,
  accept,
  onFile,
  disabled,
  testId,
  icon,
}: {
  label: string;
  accept: string;
  onFile: (file: File) => void;
  disabled?: boolean;
  testId: string;
  icon: ReactNode;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" size="sm" icon={icon} onClick={() => ref.current?.click()} disabled={disabled}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={testId}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

function Editor<T extends MediaItem>({
  config,
  initial,
  onSaved,
  onCancel,
}: {
  config: MediaLibraryConfig<T>;
  initial: T | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<MediaDraft>(() => (initial ? config.toDraft(initial) : EMPTY));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const media = useFileUpload(config.kind);
  const image = useFileUpload("image");
  const update = (patch: Partial<MediaDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const onMedia = async (file: File) => {
    const url = await media.upload(file);
    if (!url) return;
    const durationSec = await readDuration(url, config.kind);
    const title = draft.title || file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120);
    update({ url, durationSec, title });
  };

  const onImage = async (file: File) => {
    const url = await image.upload(file);
    if (url) update({ imageUrl: url });
  };

  const save = async () => {
    const local: Record<string, string> = {};
    if (!draft.title.trim()) local.title = "Titre requis.";
    else if (draft.title.trim().length > 120) local.title = "120 caractères maximum.";
    if (config.withArtist && !draft.artist.trim()) local.artist = "Artiste requis.";
    if (!draft.url) local.url = `Importez un fichier ${config.kind === "video" ? "vidéo" : "audio"}.`;
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      if (initial) await config.update(initial.id, draft);
      else await config.create(draft);
      toast.success(
        initial
          ? "Modifications enregistrées"
          : `${config.noun.charAt(0).toUpperCase()}${config.noun.slice(1)} ajouté(e)`,
        draft.title,
      );
      onSaved();
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "VALIDATION_ERROR" && error.details?.length) {
        setErrors(Object.fromEntries(error.details.map((d) => [d.path || "form", d.message])));
      } else toast.error("Enregistrement impossible", error.message);
    } finally {
      setSaving(false);
    }
  };

  const fileName = draft.url ? decodeURIComponent(draft.url.split("/").pop() ?? draft.url) : null;

  return (
    <form
      className="mx-6 mb-5 grid gap-3.5 rounded-xl bg-white/[0.04] p-4 hairline"
      data-testid={`${config.testId}-form`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-white">
          {initial ? `Modifier « ${initial.title} »` : `Ajouter un(e) ${config.noun}`}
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

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium text-white/80">
          Fichier {config.kind === "video" ? "vidéo (MP4, WebM)" : "audio (MP3, M4A, AAC, OGG, WAV, FLAC)"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <FilePicker
            label={draft.url ? "Remplacer le fichier" : "Importer un fichier"}
            accept={acceptFor(config.kind)}
            onFile={(file) => void onMedia(file)}
            disabled={media.uploading}
            testId={`${config.testId}-file`}
            icon={<Upload size={13} />}
          />
          {media.uploading && (
            <Button type="button" size="sm" variant="ghost" onClick={media.cancel}>
              Annuler
            </Button>
          )}
          {fileName && !media.uploading && (
            <span className="truncate text-[12px] text-white/60" title={fileName}>
              {fileName}
              {draft.durationSec
                ? ` · ${Math.floor(draft.durationSec / 60)}:${String(draft.durationSec % 60).padStart(2, "0")}`
                : ""}
            </span>
          )}
        </div>
        {media.uploading && <UploadBar value={media.progress} />}
        {(media.error ?? errors.url) && (
          <p role="alert" className="mt-1.5 text-[12px] text-[#ff8a84]">
            {media.error ?? errors.url}
          </p>
        )}
      </div>

      <div className={cn("grid gap-3", config.withArtist && "@[560px]:grid-cols-3")}>
        <Field label="Titre" error={errors.title}>
          {(props) => (
            <Input
              {...props}
              value={draft.title}
              maxLength={120}
              onChange={(event) => update({ title: event.target.value })}
              data-testid={`${config.testId}-title`}
            />
          )}
        </Field>
        {config.withArtist && (
          <>
            <Field label="Artiste" error={errors.artist}>
              {(props) => (
                <Input
                  {...props}
                  value={draft.artist}
                  maxLength={120}
                  onChange={(event) => update({ artist: event.target.value })}
                  data-testid={`${config.testId}-artist`}
                />
              )}
            </Field>
            <Field label="Album (facultatif)" error={errors.album}>
              {(props) => (
                <Input
                  {...props}
                  value={draft.album}
                  maxLength={120}
                  onChange={(event) => update({ album: event.target.value })}
                  data-testid={`${config.testId}-album`}
                />
              )}
            </Field>
          </>
        )}
      </div>

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium text-white/80">{config.imageLabel} (facultatif)</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[8px] bg-white/[0.06] hairline">
            {draft.imageUrl ? (
              <img src={assetUrl(draft.imageUrl)} alt="" className="h-full w-full object-cover" />
            ) : (
              <ImagePlus size={18} className="text-white/40" aria-hidden="true" />
            )}
          </span>
          <FilePicker
            label={draft.imageUrl ? "Changer l'image" : "Choisir une image"}
            accept={acceptFor("image")}
            onFile={(file) => void onImage(file)}
            disabled={image.uploading}
            testId={`${config.testId}-image`}
            icon={<ImagePlus size={13} />}
          />
          {draft.imageUrl && (
            <Button type="button" size="sm" variant="ghost" onClick={() => update({ imageUrl: null })}>
              Retirer
            </Button>
          )}
        </div>
        {image.uploading && <UploadBar value={image.progress} />}
        {image.error && (
          <p role="alert" className="mt-1.5 text-[12px] text-[#ff8a84]">
            {image.error}
          </p>
        )}
      </div>

      <Switch
        label="Publié (visible des visiteurs)"
        showLabel
        checked={draft.published}
        onChange={(published) => update({ published })}
        data-testid={`${config.testId}-published`}
      />
      {errors.form && (
        <p role="alert" className="text-[12px] text-[#ff8a84]">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={saving}
          disabled={media.uploading || image.uploading}
          data-testid={`${config.testId}-save`}
        >
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

function Row<T extends MediaItem>({
  item,
  config,
  busy,
  onEdit,
  onDelete,
  onToggle,
}: {
  item: T;
  config: MediaLibraryConfig<T>;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: (published: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });
  const image = config.imageOf(item);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={`${config.testId}-row-${item.id}`}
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
        aria-label={`Déplacer ${item.title}`}
        className="cursor-grab touch-none rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white/80 active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </button>
      <span className="h-11 w-11 shrink-0 overflow-hidden rounded-md bg-night-800 hairline">
        {image && <img src={assetUrl(image)} alt="" className="h-full w-full object-cover" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-[13.5px] font-medium text-white">
          {item.title}
          {!item.published && <Badge tone="warning">Masqué</Badge>}
        </p>
        <p className="truncate text-[11.5px] text-white/60">{config.subtitleOf(item)}</p>
      </div>
      <Switch label={`Publier ${item.title}`} checked={item.published} disabled={busy} onChange={onToggle} />
      <Button type="button" size="sm" variant="ghost" onClick={onEdit} aria-label={`Modifier ${item.title}`}>
        <Pencil size={14} />
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onDelete} aria-label={`Supprimer ${item.title}`}>
        <Trash2 size={14} />
      </Button>
    </li>
  );
}

/** Bibliothèque de médias de l'admin : liste triable (dnd-kit + clavier), ajout, modification, publication. */
export function MediaLibraryAdmin<T extends MediaItem>({
  config,
  toPublishPatch,
}: {
  config: MediaLibraryConfig<T>;
  toPublishPatch: (item: T, published: boolean) => Promise<T>;
}) {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<T>>(config.path, { query: { status: "all" } });
  const [items, setItems] = useState<T[]>(data?.items ?? []);
  const [lastData, setLastData] = useState(data);
  if (data !== lastData) {
    setLastData(data);
    if (data) setItems(data.items);
  }
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    const previous = items;
    const next = arrayMove(items, from, to);
    setItems(next);
    try {
      const result = await config.reorder(next.map((i) => i.id));
      setItems(result.items);
    } catch (err) {
      setItems(previous);
      toast.error("Ordre non enregistré", toApiError(err).message);
    }
  };

  const remove = async (item: T) => {
    const ok = await confirmDialog({
      title: `Supprimer « ${item.title} » ?`,
      message: "Le fichier reste sur le serveur, mais il disparaît de la bibliothèque.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    try {
      await config.remove(item.id);
      setItems((list) => list.filter((i) => i.id !== item.id));
      toast.success("Supprimé", item.title);
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
    }
  };

  const toggle = async (item: T, published: boolean) => {
    setBusy(true);
    try {
      const saved = await toPublishPatch(item, published);
      setItems((list) => list.map((i) => (i.id === saved.id ? saved : i)));
    } catch (err) {
      toast.error("Modification impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppScroll label={config.title}>
      <div className="pb-16" data-testid={config.testId}>
        <SectionHeader
          title={config.title}
          subtitle={config.subtitle}
          actions={
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={14} />}
              onClick={() => setEditing("new")}
              data-testid={`${config.testId}-new`}
            >
              Ajouter
            </Button>
          }
        />
        {editing && (
          <Editor
            key={editing === "new" ? "new" : editing.id}
            config={config}
            initial={editing === "new" ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void refetch();
            }}
          />
        )}
        <div className="px-6">
          {loading && !data ? (
            <div className="grid place-items-center py-10">
              <Spinner />
            </div>
          ) : error && !data ? (
            <p className="py-10 text-center text-[13px] text-white/60">{error.message}</p>
          ) : items.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-white/60" data-testid="empty-state">
              Aucun(e) {config.noun} pour le moment.
            </p>
          ) : (
            <>
              <p className="mb-2 text-[12px] text-white/55">
                {items.length} {items.length > 1 ? config.nounPlural : config.noun} · glissez la poignée (ou Espace puis
                flèches) pour changer l'ordre.
              </p>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void onDragEnd(e)}>
                <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                  <ul className="flex flex-col gap-1.5">
                    {items.map((item) => (
                      <Row
                        key={item.id}
                        item={item}
                        config={config}
                        busy={busy}
                        onEdit={() => setEditing(item)}
                        onDelete={() => void remove(item)}
                        onToggle={(published) => void toggle(item, published)}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            </>
          )}
        </div>
      </div>
    </AppScroll>
  );
}
