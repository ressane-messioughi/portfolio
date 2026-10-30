import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Columns2,
  Copy,
  FileCode2,
  GalleryHorizontal,
  GripVertical,
  Heading,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  Minus,
  MousePointerClick,
  MoveVertical,
  Pilcrow,
  Plus,
  Quote,
  Strikethrough,
  Trash2,
  Underline,
  Upload,
  Video,
  X,
} from "lucide-react";
import {
  isSafeHref,
  type Background,
  type Block,
  type BlockType,
  type Inline,
  type MediaItem,
  type Width,
} from "@/api/blocks";
import { Button, cn, Input, Select, Switch, Textarea } from "@/components/ui";
import { apiUpload, assetUrl, toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";
import { cloneBlock, countBlocks, createBlock, isMediaPath, youtubeId } from "./convert";
import { clearBlocksDraft, DRAFT_PREFIX, readDraft, type LocalDraft } from "./drafts";
import { InlineEditor } from "./InlineEditor";

// ─── Catalogue (menu « / » et bouton +) ─────────────────────────────
type CatalogEntry = { type: BlockType; label: string; hint: string; icon: ReactNode; keywords: string };
const CATALOG: CatalogEntry[] = [
  { type: "paragraph", label: "Texte", hint: "Paragraphe", icon: <Pilcrow size={15} />, keywords: "texte paragraphe" },
  {
    type: "heading",
    label: "Titre",
    hint: "Titre de section",
    icon: <Heading size={15} />,
    keywords: "titre h2 h3 h4",
  },
  { type: "list", label: "Liste", hint: "À puces ou numérotée", icon: <List size={15} />, keywords: "liste puces" },
  { type: "quote", label: "Citation", hint: "Bloc de citation", icon: <Quote size={15} />, keywords: "citation" },
  { type: "code", label: "Code", hint: "Bloc de code", icon: <FileCode2 size={15} />, keywords: "code" },
  { type: "image", label: "Image", hint: "Image téléversée", icon: <ImageIcon size={15} />, keywords: "image photo" },
  {
    type: "gallery",
    label: "Galerie",
    hint: "Grille, carrousel, mosaïque",
    icon: <GalleryHorizontal size={15} />,
    keywords: "galerie images carrousel",
  },
  { type: "video", label: "Vidéo", hint: "Fichier ou YouTube", icon: <Video size={15} />, keywords: "video youtube" },
  { type: "columns", label: "Colonnes", hint: "2 à 4 colonnes", icon: <Columns2 size={15} />, keywords: "colonnes" },
  {
    type: "cta",
    label: "Bouton",
    hint: "Appel à l'action",
    icon: <MousePointerClick size={15} />,
    keywords: "bouton cta lien site",
  },
  {
    type: "divider",
    label: "Séparateur",
    hint: "Ligne, points, espace",
    icon: <Minus size={15} />,
    keywords: "separateur ligne",
  },
  {
    type: "spacer",
    label: "Espacement",
    hint: "Espace vertical",
    icon: <MoveVertical size={15} />,
    keywords: "espace",
  },
];
const TYPE_LABEL = Object.fromEntries(CATALOG.map((c) => [c.type, c.label])) as Record<BlockType, string>;

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const filterCatalog = (query: string, nested: boolean) =>
  CATALOG.filter(
    (c) =>
      (!nested || c.type !== "columns") && (!query || normalize(`${c.label} ${c.keywords}`).includes(normalize(query))),
  );

// ─── Arbre ──────────────────────────────────────────────────────────
function findBlock(blocks: Block[], id: string): Block | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.type === "columns")
      for (const column of block.columns) {
        const found = findBlock(column, id);
        if (found) return found;
      }
  }
  return undefined;
}
function replaceBlock(blocks: Block[], id: string, next: Block): Block[] {
  return blocks.map((block) => {
    if (block.id === id) return next;
    if (block.type === "columns")
      return { ...block, columns: block.columns.map((column) => replaceBlock(column, id, next)) };
    return block;
  });
}

// ─── Barre de mise en forme ──────────────────────────────────────────
function FormatToolbar({ editor }: { editor: Editor | null }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      underline: e?.isActive("underline") ?? false,
      strike: e?.isActive("strike") ?? false,
      code: e?.isActive("code") ?? false,
      link: e?.isActive("link") ?? false,
      href: (e?.getAttributes("link").href as string | undefined) ?? "",
    }),
  });
  const [linking, setLinking] = useState<string | null>(null);
  const button = (active: boolean, label: string, icon: ReactNode, run: () => void, testId: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={!editor}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
      data-testid={testId}
      className={cn(
        "grid h-7 w-7 place-items-center rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-35",
        active ? "bg-white/[0.16] text-white" : "text-white/70 hover:bg-white/[0.08]",
      )}
    >
      {icon}
    </button>
  );
  const chain = () => editor?.chain().focus();
  return (
    <div className="flex items-center gap-0.5" role="toolbar" aria-label="Mise en forme">
      {button(!!state?.bold, "Gras (⌘B)", <Bold size={14} />, () => chain()?.toggleBold().run(), "fmt-bold")}
      {button(
        !!state?.italic,
        "Italique (⌘I)",
        <Italic size={14} />,
        () => chain()?.toggleItalic().run(),
        "fmt-italic",
      )}
      {button(
        !!state?.underline,
        "Souligné (⌘U)",
        <Underline size={14} />,
        () => chain()?.toggleUnderline().run(),
        "fmt-underline",
      )}
      {button(!!state?.strike, "Barré", <Strikethrough size={14} />, () => chain()?.toggleStrike().run(), "fmt-strike")}
      {button(!!state?.code, "Code", <Code size={14} />, () => chain()?.toggleCode().run(), "fmt-code")}
      {button(
        !!state?.link,
        "Lien (⌘K)",
        <LinkIcon size={14} />,
        () => setLinking(state?.href || "https://"),
        "fmt-link",
      )}
      {linking !== null && (
        <form
          className="ml-1 flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            const href = linking.trim();
            if (!href) chain()?.extendMarkRange("link").unsetLink().run();
            else if (isSafeHref(href)) chain()?.extendMarkRange("link").setLink({ href }).run();
            else return toast.error("Lien refusé", "Lien https, mailto, /chemin ou #/route attendu.");
            setLinking(null);
          }}
        >
          <Input
            autoFocus
            value={linking}
            onChange={(event) => setLinking(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setLinking(null)}
            aria-label="Adresse du lien"
            className="h-7 w-56 text-[12px]"
            data-testid="fmt-link-input"
          />
          <Button type="submit" size="sm">
            OK
          </Button>
        </form>
      )}
    </div>
  );
}

// ─── Média (upload `/uploads/…`) ─────────────────────────────────────
function MediaPicker({
  value,
  accept,
  label,
  onChange,
  kind = "image",
}: {
  value: string;
  accept: string;
  label: string;
  onChange: (url: string) => void;
  kind?: "image" | "video";
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange((await apiUpload(file)).url);
    } catch (err) {
      toast.error("Téléversement impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3">
      {value && isMediaPath(value) ? (
        kind === "image" ? (
          <img src={assetUrl(value)} alt="" className="h-16 w-24 rounded-[6px] object-cover" />
        ) : (
          <video src={assetUrl(value)} className="h-16 w-24 rounded-[6px] bg-black object-cover" muted />
        )
      ) : (
        <span className="grid h-16 w-24 place-items-center rounded-[6px] bg-white/[0.06] text-white/35">
          {kind === "image" ? <ImageIcon size={18} /> : <Video size={18} />}
        </span>
      )}
      <Button
        type="button"
        size="sm"
        icon={<Upload size={12} />}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? "Envoi…" : value ? "Remplacer" : label}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif";

// ─── Contenu éditable de chaque type ─────────────────────────────────
type EditorContext = {
  nested: boolean;
  setActiveEditor: (editor: Editor) => void;
  slash: SlashState | null;
  setSlash: (slash: SlashState | null) => void;
  slashKey: (event: KeyboardEvent) => boolean;
};
type SlashState = { blockId: string; query: string; index: number };

function BlockContent({
  block,
  onChange,
  onEnter,
  onRemove,
  ctx,
  renderNested,
}: {
  block: Block;
  onChange: (block: Block) => void;
  onEnter: () => void;
  onRemove: () => void;
  ctx: EditorContext;
  renderNested: (blocks: Block[], onChange: (blocks: Block[]) => void) => ReactNode;
}) {
  const inline = (
    content: Inline[],
    set: (c: Inline[]) => void,
    placeholder: string,
    className: string,
    extra = {},
  ) => (
    <InlineEditor
      value={content}
      onChange={set}
      label={TYPE_LABEL[block.type]}
      placeholder={placeholder}
      className={className}
      onFocusEditor={ctx.setActiveEditor}
      testId={`block-input-${block.id}`}
      {...extra}
    />
  );
  switch (block.type) {
    case "paragraph":
      return inline(
        block.content,
        (content) => onChange({ ...block, content }),
        "Tapez « / » pour insérer un bloc",
        "text-[15px] leading-[1.65] text-white/90",
        {
          onEnter,
          onRemoveEmpty: onRemove,
          onSlash: (query: string | null) =>
            ctx.setSlash(query === null ? null : { blockId: block.id, query, index: 0 }),
          slashKey: (event: KeyboardEvent) => (ctx.slash?.blockId === block.id ? ctx.slashKey(event) : false),
        },
      );
    case "heading":
      return inline(
        block.content,
        (content) => onChange({ ...block, content }),
        "Titre",
        cn(
          "font-bold tracking-tight text-white",
          { 2: "text-[24px]", 3: "text-[19px]", 4: "text-[16px]" }[block.level],
        ),
        { onEnter },
      );
    case "quote":
      return (
        <div className="border-l-[3px] border-mac-accent/80 pl-3">
          {inline(
            block.content,
            (content) => onChange({ ...block, content }),
            "Citation",
            "text-[15px] italic text-white/85",
          )}
          <Input
            value={block.cite ?? ""}
            maxLength={200}
            placeholder="Source (facultatif)"
            aria-label="Source de la citation"
            className="mt-2 h-8 text-[12.5px]"
            onChange={(event) => onChange({ ...block, cite: event.target.value || null })}
          />
        </div>
      );
    case "list":
      return (
        <ul className={cn("space-y-1 pl-5", block.ordered ? "list-decimal" : "list-disc")}>
          {block.items.map((item, index) => (
            <li key={index} className="marker:text-white/45">
              <InlineEditor
                value={item}
                label={`Élément ${index + 1}`}
                placeholder="Élément de liste"
                className="text-[15px] leading-[1.6] text-white/90"
                onFocusEditor={ctx.setActiveEditor}
                autoFocus={index > 0 && index === block.items.length - 1 && item.length === 0}
                onChange={(next) =>
                  onChange({ ...block, items: block.items.map((it, i) => (i === index ? next : it)) })
                }
                onEnter={() => {
                  if (block.items.length >= 100) return;
                  const items = [...block.items];
                  items.splice(index + 1, 0, []);
                  onChange({ ...block, items });
                }}
                onRemoveEmpty={() => {
                  if (block.items.length === 1) return onRemove();
                  onChange({ ...block, items: block.items.filter((_, i) => i !== index) });
                }}
              />
            </li>
          ))}
        </ul>
      );
    case "code":
      return (
        <div className="overflow-hidden rounded-[8px] bg-[#1e1e20] text-[#e6e6e6] [color-scheme:dark]">
          <Input
            value={block.language ?? ""}
            placeholder="langage (ts, css…)"
            aria-label="Langage"
            maxLength={20}
            className="h-7 rounded-none border-0 bg-transparent font-mono text-[11.5px] shadow-none"
            onChange={(event) => {
              const language = event.target.value.toLowerCase().replace(/[^a-z0-9+#-]/g, "");
              onChange({ ...block, language: language || null });
            }}
          />
          <Textarea
            value={block.code}
            maxLength={20000}
            spellCheck={false}
            aria-label="Code"
            className="min-h-28 rounded-none border-0 bg-transparent font-mono text-[12.5px] shadow-none"
            onChange={(event) => onChange({ ...block, code: event.target.value })}
          />
        </div>
      );
    case "image":
      return (
        <div className="space-y-2">
          <MediaPicker
            value={block.url}
            accept={IMAGE_ACCEPT}
            label="Choisir une image"
            onChange={(url) => onChange({ ...block, url })}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={block.alt}
              maxLength={300}
              placeholder="Texte alternatif (vide = décoratif)"
              aria-label="Texte alternatif"
              onChange={(e) => onChange({ ...block, alt: e.target.value })}
            />
            <Input
              value={block.caption ?? ""}
              maxLength={300}
              placeholder="Légende (facultatif)"
              aria-label="Légende"
              onChange={(e) => onChange({ ...block, caption: e.target.value || null })}
            />
          </div>
        </div>
      );
    case "gallery":
      return <GalleryEditor block={block} onChange={onChange} />;
    case "video":
      return (
        <div className="space-y-2">
          <Select
            value={block.source.kind}
            aria-label="Source de la vidéo"
            className="h-8 w-48 text-[12.5px]"
            onChange={(event) =>
              onChange({
                ...block,
                source:
                  event.target.value === "youtube"
                    ? { kind: "youtube", videoId: "" }
                    : { kind: "upload", url: "", posterUrl: null },
              })
            }
          >
            <option value="youtube">YouTube</option>
            <option value="upload">Fichier vidéo</option>
          </Select>
          {block.source.kind === "youtube" ? (
            <YoutubeField
              videoId={block.source.videoId}
              onChange={(videoId) => onChange({ ...block, source: { kind: "youtube", videoId } })}
            />
          ) : (
            <>
              <MediaPicker
                kind="video"
                value={block.source.url}
                accept="video/mp4,video/webm"
                label="Choisir une vidéo"
                onChange={(url) =>
                  block.source.kind === "upload" && onChange({ ...block, source: { ...block.source, url } })
                }
              />
              <MediaPicker
                value={block.source.posterUrl ?? ""}
                accept={IMAGE_ACCEPT}
                label="Image d'aperçu"
                onChange={(posterUrl) =>
                  block.source.kind === "upload" && onChange({ ...block, source: { ...block.source, posterUrl } })
                }
              />
            </>
          )}
          <Input
            value={block.caption ?? ""}
            maxLength={300}
            placeholder="Légende (facultatif)"
            aria-label="Légende"
            onChange={(e) => onChange({ ...block, caption: e.target.value || null })}
          />
        </div>
      );
    case "divider":
      return block.style === "dots" ? (
        <p className="text-center tracking-[0.8em] text-white/45">•••</p>
      ) : block.style === "space" ? (
        <div className="h-6 rounded border border-dashed border-white/15" />
      ) : (
        <hr className="my-2 border-white/20" />
      );
    case "spacer":
      return (
        <div
          className={cn(
            "grid place-items-center rounded border border-dashed border-white/15 text-[11px] text-white/40",
            { sm: "h-4", md: "h-8", lg: "h-14", xl: "h-24" }[block.size],
          )}
        >
          Espacement
        </div>
      );
    case "columns":
      return (
        <div
          className={cn(
            "grid gap-3",
            {
              "1-1": "grid-cols-2",
              "1-2": "grid-cols-[1fr_2fr]",
              "2-1": "grid-cols-[2fr_1fr]",
              "1-1-1": "grid-cols-3",
              "1-1-1-1": "grid-cols-4",
            }[block.ratio],
          )}
        >
          {block.columns.map((column, index) => (
            <div key={index} className="min-w-0 rounded-[8px] border border-dashed border-white/12 p-1.5">
              {renderNested(column, (next) =>
                onChange({ ...block, columns: block.columns.map((c, i) => (i === index ? next : c)) }),
              )}
            </div>
          ))}
        </div>
      );
    case "cta":
      return (
        <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]">
          <Input
            value={block.label}
            maxLength={60}
            placeholder="Libellé"
            aria-label="Libellé du bouton"
            onChange={(e) => onChange({ ...block, label: e.target.value })}
          />
          <Input
            value={block.href}
            maxLength={500}
            placeholder="https://…, mailto:…, /chemin ou #/route"
            aria-label="Lien du bouton"
            aria-invalid={!isSafeHref(block.href)}
            onChange={(e) => onChange({ ...block, href: e.target.value })}
          />
        </div>
      );
  }
}

function YoutubeField({ videoId, onChange }: { videoId: string; onChange: (id: string) => void }) {
  const [text, setText] = useState(videoId);
  const id = youtubeId(text);
  return (
    <div>
      <Input
        value={text}
        placeholder="Lien ou identifiant YouTube"
        aria-label="Lien YouTube"
        onChange={(event) => {
          setText(event.target.value);
          onChange(youtubeId(event.target.value) ?? "");
        }}
      />
      <p className={cn("mt-1 text-[11.5px]", id ? "text-white/50" : "text-[#ff9f9a]")}>
        {id ? `Identifiant : ${id} (seul l'identifiant est enregistré)` : text ? "Lien YouTube non reconnu." : ""}
      </p>
    </div>
  );
}

function GalleryEditor({
  block,
  onChange,
}: {
  block: Extract<Block, { type: "gallery" }>;
  onChange: (b: Block) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const setImage = (index: number, patch: Partial<MediaItem>) =>
    onChange({ ...block, images: block.images.map((im, i) => (i === index ? { ...im, ...patch } : im)) });
  const add = async (files: FileList | null) => {
    if (!files) return;
    setBusy(true);
    const added: MediaItem[] = [];
    for (const file of Array.from(files).slice(0, 60 - block.images.length)) {
      try {
        added.push({ url: (await apiUpload(file)).url, alt: "", caption: null });
      } catch (err) {
        toast.error("Téléversement impossible", toApiError(err).message);
      }
    }
    setBusy(false);
    onChange({ ...block, images: [...block.images, ...added] });
  };
  return (
    <div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {block.images.map((image, index) => (
          <li key={`${image.url}-${index}`} className="relative rounded-[8px] bg-white/[0.04] p-1.5">
            <img src={assetUrl(image.url)} alt="" className="aspect-[4/3] w-full rounded-[5px] object-cover" />
            <Input
              value={image.alt}
              maxLength={300}
              placeholder="Texte alternatif"
              aria-label={`Texte alternatif de l'image ${index + 1}`}
              className="mt-1.5 h-7 text-[11.5px]"
              onChange={(e) => setImage(index, { alt: e.target.value })}
            />
            <Input
              value={image.caption ?? ""}
              maxLength={300}
              placeholder="Légende"
              aria-label={`Légende de l'image ${index + 1}`}
              className="mt-1 h-7 text-[11.5px]"
              onChange={(e) => setImage(index, { caption: e.target.value || null })}
            />
            <button
              type="button"
              aria-label={`Retirer l'image ${index + 1}`}
              onClick={() => onChange({ ...block, images: block.images.filter((_, i) => i !== index) })}
              className="absolute top-2.5 right-2.5 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <X size={12} />
            </button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        size="sm"
        className="mt-2"
        icon={<Plus size={12} />}
        disabled={busy || block.images.length >= 60}
        onClick={() => input.current?.click()}
      >
        {busy ? "Envoi…" : "Ajouter des images"}
      </Button>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ─── Inspecteur ──────────────────────────────────────────────────────
function Inspector({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  const segment = <T extends string>(
    value: T,
    options: [T, ReactNode, string][],
    set: (v: T) => void,
    label: string,
  ) => (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[7px] bg-white/[0.07] p-[2px]">
      {options.map(([v, content, title]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          aria-label={title}
          title={title}
          onClick={() => set(v)}
          className={cn(
            "grid h-6 min-w-8 place-items-center rounded-[5px] px-1.5 text-[11.5px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
            value === v ? "bg-white/[0.16] text-white" : "text-white/65",
          )}
        >
          {content}
        </button>
      ))}
    </div>
  );
  const bg: Background = block.background ?? { kind: "none" };
  const row = (label: string, control: ReactNode) => (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="text-[12px] text-white/70">{label}</span>
      {control}
    </div>
  );
  return (
    <div className="space-y-1" data-testid="block-inspector">
      <p className="mb-2 text-[12px] font-semibold text-white/85">{TYPE_LABEL[block.type]}</p>
      {row(
        "Alignement",
        segment(
          block.align ?? "left",
          [
            ["left", <AlignLeft size={13} />, "Gauche"],
            ["center", <AlignCenter size={13} />, "Centré"],
            ["right", <AlignRight size={13} />, "Droite"],
          ],
          (align) => onChange({ ...block, align }),
          "Alignement",
        ),
      )}
      {row(
        "Largeur",
        <Select
          value={block.width ?? "normal"}
          aria-label="Largeur"
          className="h-7 w-32 text-[12px]"
          data-testid="inspector-width"
          onChange={(e) => onChange({ ...block, width: e.target.value as Width })}
        >
          <option value="narrow">Étroite (640)</option>
          <option value="normal">Normale (760)</option>
          <option value="wide">Large (1100)</option>
          <option value="full">Pleine largeur</option>
        </Select>,
      )}
      {row(
        "Fond",
        <Select
          value={bg.kind === "color" ? bg.color : bg.kind}
          aria-label="Fond"
          className="h-7 w-32 text-[12px]"
          data-testid="inspector-background"
          onChange={(e) => {
            const v = e.target.value;
            onChange({
              ...block,
              background:
                v === "none"
                  ? { kind: "none" }
                  : v === "image"
                    ? { kind: "image", url: "", dim: 0.4 }
                    : { kind: "color", color: v as "gray" },
            });
          }}
        >
          <option value="none">Aucun</option>
          <option value="gray">Gris</option>
          <option value="accent">Accent</option>
          <option value="dark">Sombre</option>
          <option value="light">Clair</option>
          <option value="image">Image</option>
        </Select>,
      )}
      {bg.kind === "image" && (
        <div className="space-y-2 pb-1">
          <MediaPicker
            value={bg.url}
            accept={IMAGE_ACCEPT}
            label="Image de fond"
            onChange={(url) => onChange({ ...block, background: { ...bg, url } })}
          />
          {row(
            `Assombrir (${Math.round(bg.dim * 100)} %)`,
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.05}
              value={bg.dim}
              aria-label="Assombrissement"
              className="w-28 accent-[var(--color-mac-accent)]"
              onChange={(e) => onChange({ ...block, background: { ...bg, dim: Number(e.target.value) } })}
            />,
          )}
        </div>
      )}
      <div className="my-2 h-px bg-white/[0.08]" />
      {block.type === "heading" &&
        row(
          "Niveau",
          segment(
            String(block.level) as "2" | "3" | "4",
            [
              ["2", "H2", "Titre 2"],
              ["3", "H3", "Titre 3"],
              ["4", "H4", "Titre 4"],
            ],
            (v) => onChange({ ...block, level: Number(v) as 2 | 3 | 4 }),
            "Niveau",
          ),
        )}
      {block.type === "list" &&
        row(
          "Numérotée",
          <Switch
            label="Liste numérotée"
            checked={block.ordered}
            onChange={(ordered) => onChange({ ...block, ordered })}
          />,
        )}
      {block.type === "gallery" && (
        <>
          {row(
            "Disposition",
            segment(
              block.layout,
              [
                ["grid", "Grille", "Grille"],
                ["carousel", "Carrousel", "Carrousel"],
                ["masonry", "Mosaïque", "Mosaïque"],
              ],
              (layout) => onChange({ ...block, layout }),
              "Disposition",
            ),
          )}
          {row(
            "Colonnes",
            segment(
              String(block.columns) as "2" | "3" | "4",
              [
                ["2", "2", "2 colonnes"],
                ["3", "3", "3 colonnes"],
                ["4", "4", "4 colonnes"],
              ],
              (v) => onChange({ ...block, columns: Number(v) as 2 | 3 | 4 }),
              "Colonnes",
            ),
          )}
        </>
      )}
      {block.type === "divider" &&
        row(
          "Style",
          segment(
            block.style,
            [
              ["line", "Ligne", "Ligne"],
              ["dots", "•••", "Points"],
              ["space", "Espace", "Espace"],
            ],
            (style) => onChange({ ...block, style }),
            "Style",
          ),
        )}
      {block.type === "spacer" &&
        row(
          "Taille",
          segment(
            block.size,
            [
              ["sm", "S", "Petit"],
              ["md", "M", "Moyen"],
              ["lg", "L", "Grand"],
              ["xl", "XL", "Très grand"],
            ],
            (size) => onChange({ ...block, size }),
            "Taille",
          ),
        )}
      {block.type === "columns" &&
        row(
          "Répartition",
          <Select
            value={block.ratio}
            aria-label="Répartition"
            className="h-7 w-32 text-[12px]"
            onChange={(e) => {
              const ratio = e.target.value as typeof block.ratio;
              const count = ratio.split("-").length;
              const columns = Array.from({ length: count }, (_, i) => block.columns[i] ?? [createBlock("paragraph")]);
              if (block.columns.length > count)
                columns[count - 1] = [...columns[count - 1], ...block.columns.slice(count).flat()];
              onChange({ ...block, ratio, columns });
            }}
          >
            <option value="1-1">1 / 1</option>
            <option value="1-2">1 / 2</option>
            <option value="2-1">2 / 1</option>
            <option value="1-1-1">1 / 1 / 1</option>
            <option value="1-1-1-1">1 / 1 / 1 / 1</option>
          </Select>,
        )}
      {block.type === "cta" && (
        <>
          {row(
            "Style",
            segment(
              block.style,
              [
                ["primary", "Principal", "Principal"],
                ["secondary", "Secondaire", "Secondaire"],
              ],
              (style) => onChange({ ...block, style }),
              "Style",
            ),
          )}
          {row(
            "Nouvel onglet",
            <Switch
              label="Ouvrir dans un nouvel onglet"
              checked={block.newTab}
              onChange={(newTab) => onChange({ ...block, newTab })}
            />,
          )}
        </>
      )}
    </div>
  );
}

// ─── Menu d'insertion ────────────────────────────────────────────────
function InsertMenu({
  items,
  active,
  onPick,
  onClose,
}: {
  items: CatalogEntry[];
  active: number;
  onPick: (type: BlockType) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      role="listbox"
      aria-label="Insérer un bloc"
      data-testid="block-insert-menu"
      className="glass-strong absolute top-full left-6 z-30 mt-1 max-h-[300px] w-[260px] overflow-y-auto rounded-[10px] p-1 shadow-menu"
    >
      {items.length === 0 && <p className="px-2.5 py-2 text-[12px] text-white/55">Aucun bloc</p>}
      {items.map((item, index) => (
        <button
          key={item.type}
          type="button"
          role="option"
          aria-selected={index === active}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(item.type)}
          data-testid={`block-insert-${item.type}`}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-left outline-none",
            index === active ? "bg-mac-accent text-white" : "text-white/90 hover:bg-white/[0.08]",
          )}
        >
          <span className="grid h-7 w-7 place-items-center rounded-[6px] bg-white/[0.08]">{item.icon}</span>
          <span className="min-w-0">
            <span className="block text-[13px]">{item.label}</span>
            <span className="block truncate text-[11px] opacity-60">{item.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

// ─── Liste triable ───────────────────────────────────────────────────
function SortableBlock({
  block,
  selected,
  onSelect,
  children,
  actions,
}: {
  block: Block;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onFocusCapture={onSelect}
      onPointerDown={onSelect}
      data-testid={`block-${block.type}`}
      data-block-id={block.id}
      className={cn(
        "group/block relative flex gap-1 rounded-[8px] py-1.5 pr-2 pl-0.5",
        selected ? "bg-white/[0.045] shadow-[inset_0_0_0_1px_rgb(10_132_255/0.45)]" : "hover:bg-white/[0.025]",
        isDragging && "z-20 bg-white/[0.08] shadow-window",
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Déplacer le bloc ${TYPE_LABEL[block.type]}`}
        className="mt-0.5 h-6 w-5 shrink-0 cursor-grab touch-none rounded text-white/30 opacity-0 group-hover/block:opacity-100 hover:bg-white/10 hover:text-white/70 focus-visible:opacity-100 active:cursor-grabbing"
      >
        <GripVertical size={14} className="mx-auto" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      <div className="flex shrink-0 items-start gap-0.5 opacity-0 group-hover/block:opacity-100 focus-within:opacity-100">
        {actions}
      </div>
    </div>
  );
}

function BlockList({
  blocks,
  onChange,
  nested,
  selectedId,
  setSelectedId,
  ctx,
}: {
  blocks: Block[];
  onChange: (blocks: Block[]) => void;
  nested: boolean;
  selectedId: string | null;
  setSelectedId: (id: string) => void;
  ctx: EditorContext;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const [menuAt, setMenuAt] = useState<string | "end" | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);

  const insertAfter = (id: string | null, block: Block) => {
    const index = id === null ? blocks.length - 1 : blocks.findIndex((b) => b.id === id);
    const next = [...blocks];
    next.splice(index + 1, 0, block);
    onChange(next);
    setSelectedId(block.id);
    // Nouveau bloc de texte : le curseur y passe aussitôt (après montage de l'éditeur Tiptap).
    const focus = (tries: number) =>
      window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-testid="block-input-${block.id}"]`);
        if (el) el.focus();
        else if (tries > 0) focus(tries - 1);
      });
    focus(5);
  };
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = blocks.findIndex((b) => b.id === active.id);
    const to = blocks.findIndex((b) => b.id === over.id);
    onChange(arrayMove(blocks, from, to));
  };
  const actionButton = (label: string, icon: ReactNode, run: () => void) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={run}
      className="grid h-6 w-6 place-items-center rounded-[5px] text-white/50 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:outline-none"
    >
      {icon}
    </button>
  );
  const slashItems = ctx.slash ? filterCatalog(ctx.slash.query, nested) : [];

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-0.5">
          {blocks.map((block) => (
            <div key={block.id} className="relative">
              <SortableBlock
                block={block}
                selected={selectedId === block.id}
                onSelect={() => setSelectedId(block.id)}
                actions={
                  <>
                    {actionButton("Dupliquer", <Copy size={12} />, () => insertAfter(block.id, cloneBlock(block)))}
                    {actionButton("Supprimer le bloc", <Trash2 size={12} />, () =>
                      onChange(blocks.filter((b) => b.id !== block.id)),
                    )}
                  </>
                }
              >
                <BlockContent
                  block={block}
                  ctx={ctx}
                  onChange={(next) => onChange(blocks.map((b) => (b.id === block.id ? next : b)))}
                  onEnter={() => insertAfter(block.id, createBlock("paragraph"))}
                  onRemove={() => {
                    if (blocks.length === 1 && nested) return;
                    const index = blocks.findIndex((b) => b.id === block.id);
                    onChange(blocks.filter((b) => b.id !== block.id));
                    const previous = blocks[index - 1];
                    if (previous) {
                      setSelectedId(previous.id);
                      window.requestAnimationFrame(() =>
                        document.querySelector<HTMLElement>(`[data-testid="block-input-${previous.id}"]`)?.focus(),
                      );
                    }
                  }}
                  renderNested={(children, set) => (
                    <BlockList
                      blocks={children}
                      onChange={set}
                      nested
                      selectedId={selectedId}
                      setSelectedId={setSelectedId}
                      ctx={ctx}
                    />
                  )}
                />
              </SortableBlock>
              {ctx.slash?.blockId === block.id && (
                <InsertMenu
                  items={slashItems}
                  active={Math.min(ctx.slash.index, Math.max(0, slashItems.length - 1))}
                  onClose={() => ctx.setSlash(null)}
                  onPick={(type) => {
                    ctx.setSlash(null);
                    const next = { ...createBlock(type), id: block.id };
                    onChange(blocks.map((b) => (b.id === block.id ? next : b)));
                  }}
                />
              )}
            </div>
          ))}
        </div>
      </SortableContext>
      <div className="relative mt-1">
        <button
          type="button"
          onClick={() => {
            setMenuAt(menuAt ? null : "end");
            setMenuIndex(0);
          }}
          aria-expanded={menuAt === "end"}
          data-testid={nested ? undefined : "block-add"}
          className="flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-[12px] text-white/50 outline-none hover:bg-white/[0.06] hover:text-white/85 focus-visible:ring-2 focus-visible:ring-mac-blue/70"
        >
          <Plus size={13} /> Ajouter un bloc
        </button>
        {menuAt === "end" && (
          <InsertMenu
            items={filterCatalog("", nested)}
            active={menuIndex}
            onClose={() => setMenuAt(null)}
            onPick={(type) => {
              setMenuAt(null);
              insertAfter(null, createBlock(type));
            }}
          />
        )}
      </div>
    </DndContext>
  );
}

/**
 * Éditeur de blocs (v1.12, F69) : texte enrichi Tiptap converti en `Inline[]`, glisser-déposer (dnd-kit), menu
 * « / », inspecteur (alignement, largeur, fond, options du type), aperçu, sauvegarde locale automatique.
 */
export default function BlockEditor({
  value,
  onChange,
  draftKey,
  renderPreview,
}: {
  value: Block[];
  onChange: (blocks: Block[]) => void;
  /** Clé de la sauvegarde locale (ex. « post-12 », « page-new »). */
  draftKey: string;
  renderPreview: (blocks: Block[]) => ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [restore, setRestore] = useState<LocalDraft | null>(() => {
    const draft = readDraft(draftKey);
    return draft && JSON.stringify(draft.blocks) !== JSON.stringify(value) ? draft : null;
  });
  const first = useRef(true);

  // Sauvegarde locale (débounce 800 ms) : un onglet fermé par erreur ne perd rien.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(DRAFT_PREFIX + draftKey, JSON.stringify({ blocks: value, at: Date.now() }));
      } catch {
        // Quota dépassé ou stockage indisponible : sans sauvegarde locale.
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [value, draftKey]);

  const slashItems = useMemo(() => (slash ? filterCatalog(slash.query, false) : []), [slash]);
  const slashKey = (event: KeyboardEvent): boolean => {
    if (!slash) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setSlash({
        ...slash,
        index: (slash.index + delta + Math.max(1, slashItems.length)) % Math.max(1, slashItems.length),
      });
      return true;
    }
    if (event.key === "Enter" && slashItems.length) {
      const type = slashItems[Math.min(slash.index, slashItems.length - 1)].type;
      const target = findBlock(value, slash.blockId);
      setSlash(null);
      if (target) onChange(replaceBlock(value, target.id, { ...createBlock(type), id: target.id }));
      return true;
    }
    if (event.key === "Escape") {
      setSlash(null);
      return true;
    }
    return false;
  };
  const ctx: EditorContext = { nested: false, setActiveEditor, slash, setSlash, slashKey };
  const selected = selectedId ? findBlock(value, selectedId) : undefined;
  const total = countBlocks(value);

  return (
    <div
      className="flex min-h-[420px] flex-col rounded-[10px] bg-black/20 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.08)]"
      data-testid="block-editor"
    >
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-t-[10px] border-b border-white/[0.07] bg-mac-window/95 px-2 py-1.5 backdrop-blur">
        <div role="radiogroup" aria-label="Mode" className="inline-flex rounded-[7px] bg-white/[0.07] p-[2px]">
          {(["edit", "preview"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              data-testid={`block-editor-${m}`}
              className={cn(
                "h-6 rounded-[5px] px-2.5 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
                mode === m ? "bg-white/[0.16] text-white" : "text-white/65",
              )}
            >
              {m === "edit" ? "Modifier" : "Aperçu"}
            </button>
          ))}
        </div>
        {mode === "edit" && <FormatToolbar editor={activeEditor} />}
        <span className={cn("ml-auto text-[11px] tabular-nums", total > 300 ? "text-[#ff9f9a]" : "text-white/40")}>
          {total}/300 blocs
        </span>
      </div>
      {restore && (
        <div
          className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] bg-mac-blue/10 px-3 py-2 text-[12px] text-white/85"
          role="status"
          data-testid="block-editor-restore"
        >
          Une sauvegarde locale du {new Date(restore.at).toLocaleString("fr-FR")} existe.
          <Button
            size="sm"
            onClick={() => {
              onChange(restore.blocks);
              setRestore(null);
            }}
          >
            Restaurer
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              clearBlocksDraft(draftKey);
              setRestore(null);
            }}
          >
            Ignorer
          </Button>
        </div>
      )}
      {mode === "preview" ? (
        <div className="min-h-0 flex-1 overflow-hidden rounded-b-[10px] bg-mac-window">{renderPreview(value)}</div>
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_230px]">
          <div className="min-w-0">
            {value.length === 0 && (
              <p className="px-6 py-2 text-[13px] text-white/45">Document vide : ajoutez un premier bloc.</p>
            )}
            <BlockList
              blocks={value}
              onChange={onChange}
              nested={false}
              selectedId={selectedId}
              setSelectedId={setSelectedId}
              ctx={ctx}
            />
          </div>
          <aside
            className="rounded-[8px] bg-white/[0.035] p-3 lg:sticky lg:top-12 lg:self-start"
            aria-label="Inspecteur"
          >
            {selected ? (
              <Inspector block={selected} onChange={(next) => onChange(replaceBlock(value, next.id, next))} />
            ) : (
              <p className="text-[12px] text-white/50">
                Sélectionnez un bloc pour régler son alignement, sa largeur et son fond.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
