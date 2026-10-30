import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, m } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  EyeOff,
  FilePlus2,
  FolderPlus,
  LayoutGrid,
  List,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useMotionPreset } from "@/animations";
import {
  TRASH_PATH,
  createTrashNode,
  deleteTrashNode,
  updateTrashNode,
  type TrashInput,
  type TrashNode,
} from "@/api/v112";
import type { ItemsResponse } from "@/api/types";
import { cn } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { apiUpload, assetUrl, toApiError } from "@/lib/api";
import { useToolbarSlot } from "@/os/Window/toolbarSlot";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { SidebarHeading, SidebarItem } from "../shared/MacSidebar";
import { fileFamily, kindLabel, NodeIcon } from "./icons";

type View = "icons" | "list" | "columns";
type FolderId = number | null;

const EMPTY_TEXT = "La corbeille est vide.";
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

/** Tri Finder : dossiers d'abord, puis ordre, puis nom. */
const byFinderOrder = (a: TrashNode, b: TrashNode) =>
  Number(b.kind === "folder") - Number(a.kind === "folder") || a.order - b.order || a.name.localeCompare(b.name, "fr");

function errorMessage(err: unknown): string {
  const error = toApiError(err);
  return error.code === "NAME_TAKEN" ? "Un élément porte déjà ce nom dans ce dossier." : error.message;
}

/** Nom libre dans un dossier : « Nouveau dossier », « Nouveau dossier 2 »… (unicité insensible à la casse). */
function freeName(siblings: TrashNode[], base: string): string {
  const taken = new Set(siblings.map((n) => n.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

/** Coup d'œil (barre d'espace) : aperçu du document sélectionné, comme Quick Look. */
function QuickLook({ node, onClose }: { node: TrashNode; onClose: () => void }) {
  const preset = useMotionPreset("modal");
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(panel, { onEscape: onClose });
  const family = fileFamily(node.fileUrl);
  const url = node.fileUrl ? assetUrl(node.fileUrl) : "";
  let body: ReactNode;
  if (node.kind === "text") {
    body = (
      <pre className="h-full overflow-auto bg-[#fff] p-5 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-[#1d1d1f]">
        {node.content || ""}
      </pre>
    );
  } else if (node.kind === "folder") {
    body = (
      <div className="grid h-full place-items-center">
        <NodeIcon node={node} size={128} />
      </div>
    );
  } else if (family === "image") {
    body = <img src={url} alt={node.name} className="h-full w-full object-contain" />;
  } else if (family === "pdf") {
    body = (
      <iframe
        src={url}
        title={node.name}
        allow="microphone 'none'; camera 'none'; geolocation 'none'"
        className="h-full w-full bg-[#fff]"
      />
    );
  } else if (family === "audio") {
    body = (
      <div className="grid h-full place-items-center p-6">
        <audio src={url} controls className="w-full" />
      </div>
    );
  } else if (family === "video") {
    body = <video src={url} controls className="h-full w-full bg-black" />;
  } else {
    body = (
      <div className="grid h-full place-items-center">
        <NodeIcon node={node} size={128} />
      </div>
    );
  }
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-black/25 p-6" onClick={onClose}>
      <m.div
        {...preset}
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={`Coup d'œil : ${node.name}`}
        data-testid="trash-quicklook"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === " ") {
            event.preventDefault();
            onClose();
          }
        }}
        className="glass-strong flex h-[min(78%,520px)] w-[min(86%,640px)] flex-col overflow-hidden rounded-[12px] shadow-window"
      >
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-black/30 px-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le Coup d'œil"
            data-testid="trash-quicklook-close"
            className="grid h-6 w-6 place-items-center rounded-[5px] text-white/75 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-mac-blue/70"
          >
            <X size={14} />
          </button>
          <span className="flex-1 truncate text-center text-[13px] font-semibold text-white/90">{node.name}</span>
          <span className="w-6" />
        </div>
        <div className="min-h-0 flex-1">{body}</div>
      </m.div>
    </div>
  );
}

/**
 * Corbeille façon Finder (v1.12, F73) : barre latérale, vues icônes / liste / colonnes, barre de chemin, Coup d'œil
 * (espace). Lecture seule pour les visiteurs ; `editable` (Admin > Corbeille) : créer, renommer, supprimer, importer,
 * glisser-déposer (déplacement d'un dossier à l'autre, fichiers déposés depuis l'ordinateur).
 */
export function Finder({ editable = false, unified = true }: { editable?: boolean; unified?: boolean }) {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<TrashNode>>(TRASH_PATH);
  const nodes = useMemo(() => data?.items ?? [], [data]);
  const [rawFolder, setFolder] = useState<FolderId>(null);
  const [nav, setNav] = useState<{ back: FolderId[]; forward: FolderId[] }>({ back: [], forward: [] });
  const [view, setView] = useState<View>("icons");
  const [selected, setSelected] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [quickLook, setQuickLook] = useState(false);
  const [dropTarget, setDropTarget] = useState<FolderId | "none">("none");
  const [editingText, setEditingText] = useState<TrashNode | null>(null);
  const slot = useToolbarSlot();
  const main = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const childrenOf = (id: FolderId) => nodes.filter((n) => n.parentId === id).sort(byFinderOrder);
  // Dossier supprimé ailleurs (une fois chargé) : affichage de la racine.
  const folder = rawFolder !== null && data && !byId.has(rawFolder) ? null : rawFolder;
  const items = childrenOf(folder);
  const current = folder === null ? null : byId.get(folder);
  const path: TrashNode[] = [];
  for (let n = current; n; n = n.parentId === null ? undefined : byId.get(n.parentId)) path.unshift(n);
  const title = current?.name ?? "Corbeille";
  const selectedNode = selected === null ? undefined : byId.get(selected);

  const go = (id: FolderId) => {
    if (id === folder) return;
    setNav((h) => ({ back: [...h.back.slice(-49), folder], forward: [] }));
    setFolder(id);
    setSelected(null);
  };
  const back = () => {
    const previous = nav.back.at(-1);
    if (previous === undefined) return;
    setNav((h) => ({ back: h.back.slice(0, -1), forward: [folder, ...h.forward] }));
    setFolder(previous);
    setSelected(null);
  };
  const forward = () => {
    const next = nav.forward[0];
    if (next === undefined) return;
    setNav((h) => ({ back: [...h.back, folder], forward: h.forward.slice(1) }));
    setFolder(next);
    setSelected(null);
  };
  const openNode = (node: TrashNode) => {
    if (node.kind === "folder") go(node.id);
    else if (editable && node.kind === "text") setEditingText(node);
    else {
      setSelected(node.id);
      setQuickLook(true);
    }
  };

  // ─── Écritures (admin) ───────────────────────────────────────────
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      toast.error("Action impossible", errorMessage(err));
    } finally {
      await refetch();
    }
  };
  const create = (input: Omit<TrashInput, "parentId" | "hidden">) =>
    run(async () => {
      const node = await createTrashNode({ ...input, parentId: folder, hidden: false });
      setSelected(node.id);
      if (node.kind !== "file") setRenaming(node.id);
    });
  const newFolder = () =>
    create({ kind: "folder", name: freeName(items, "Nouveau dossier"), content: null, fileUrl: null });
  const newText = () => create({ kind: "text", name: freeName(items, "Sans titre.txt"), content: "", fileUrl: null });
  const uploadFiles = async (files: FileList | File[], parentId: FolderId) => {
    for (const file of Array.from(files)) {
      await run(async () => {
        const uploaded = await apiUpload(file);
        const siblings = childrenOf(parentId);
        await createTrashNode({
          parentId,
          kind: "file",
          name: freeName(siblings, file.name.slice(0, 120) || "Fichier"),
          content: null,
          fileUrl: uploaded.url,
          hidden: false,
        });
      });
    }
  };
  const rename = (node: TrashNode, name: string) => {
    setRenaming(null);
    const next = name.trim();
    if (!next || next === node.name) return;
    void run(() => updateTrashNode(node.id, { name: next }));
  };
  const remove = async (node: TrashNode) => {
    const ok = await confirmDialog({
      title: `Supprimer « ${node.name} » définitivement ?`,
      message:
        node.kind === "folder" ? "Le dossier et tout son contenu seront supprimés." : "Cette action est irréversible.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setSelected(null);
    await run(() => deleteTrashNode(node.id));
  };
  const move = (id: number, parentId: FolderId) => {
    const node = byId.get(id);
    if (!node || node.parentId === parentId || node.id === parentId) return;
    void run(() => updateTrashNode(id, { parentId }));
  };

  // ─── Glisser-déposer (admin) ─────────────────────────────────────
  const dropProps = (target: FolderId) =>
    editable
      ? {
          onDragOver: (event: DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = event.dataTransfer.types.includes("Files") ? "copy" : "move";
            setDropTarget(target);
          },
          onDragLeave: () => setDropTarget("none"),
          onDrop: (event: DragEvent) => {
            event.preventDefault();
            event.stopPropagation();
            setDropTarget("none");
            if (event.dataTransfer.files.length > 0) {
              void uploadFiles(event.dataTransfer.files, target);
              return;
            }
            const id = Number(event.dataTransfer.getData("application/x-trash-node"));
            if (id) move(id, target);
          },
        }
      : {};
  const dragProps = (node: TrashNode) =>
    editable && renaming !== node.id
      ? {
          draggable: true,
          onDragStart: (event: DragEvent) => {
            event.dataTransfer.setData("application/x-trash-node", String(node.id));
            event.dataTransfer.effectAllowed = "move";
          },
        }
      : {};

  // ─── Clavier ─────────────────────────────────────────────────────
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (renaming !== null || (event.target as HTMLElement).closest("input, textarea")) return;
    const list = view === "columns" ? childrenOf(selectedNode?.parentId ?? folder) : items;
    const index = list.findIndex((n) => n.id === selected);
    const step = {
      ArrowDown: 1,
      ArrowRight: view === "icons" ? 1 : 0,
      ArrowUp: -1,
      ArrowLeft: view === "icons" ? -1 : 0,
    }[event.key];
    if (event.key === " " && selectedNode) {
      event.preventDefault();
      setQuickLook((v) => !v);
    } else if ((event.key === "Enter" && !editable) || (event.metaKey && event.key === "ArrowDown")) {
      if (selectedNode) {
        event.preventDefault();
        openNode(selectedNode);
      }
    } else if (event.key === "Enter" && editable && selectedNode) {
      event.preventDefault();
      setRenaming(selectedNode.id);
    } else if (event.metaKey && event.key === "ArrowUp") {
      event.preventDefault();
      if (current) go(current.parentId);
    } else if (editable && (event.key === "Backspace" || event.key === "Delete") && selectedNode) {
      event.preventDefault();
      void remove(selectedNode);
    } else if (view === "columns" && event.key === "ArrowRight" && selectedNode?.kind === "folder") {
      event.preventDefault();
      const first = childrenOf(selectedNode.id)[0];
      if (first) setSelected(first.id);
    } else if (view === "columns" && event.key === "ArrowLeft" && selectedNode && selectedNode.parentId !== folder) {
      event.preventDefault();
      setSelected(selectedNode.parentId);
    } else if (step) {
      event.preventDefault();
      const next = list[Math.min(list.length - 1, Math.max(0, index < 0 ? 0 : index + step))];
      if (next) setSelected(next.id);
    }
  };

  // ─── Rendu d'un nom (renommable) ─────────────────────────────────
  const nameOf = (node: TrashNode, className?: string) =>
    renaming === node.id ? (
      <input
        autoFocus
        defaultValue={node.name}
        maxLength={120}
        aria-label="Nouveau nom"
        data-testid="trash-rename-input"
        onClick={(event) => event.stopPropagation()}
        onFocus={(event) => {
          const dot = node.kind === "folder" ? -1 : event.target.value.lastIndexOf(".");
          event.target.setSelectionRange(0, dot > 0 ? dot : event.target.value.length);
        }}
        onBlur={(event) => rename(node, event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") rename(node, event.currentTarget.value);
          if (event.key === "Escape") setRenaming(null);
        }}
        className="w-full rounded-[3px] bg-[#fff] px-1 text-[12px] text-[#000] outline-none ring-2 ring-mac-blue/70"
      />
    ) : (
      <span className={cn("truncate", className)}>
        {node.name}
        {node.hidden && <EyeOff size={11} className="ml-1 inline align-[-1px] text-white/50" aria-label="(masqué)" />}
      </span>
    );

  const itemButton = (node: TrashNode, children: ReactNode, className: string) => {
    const active = node.id === selected;
    return (
      <div
        key={node.id}
        role="option"
        aria-selected={active}
        tabIndex={-1}
        data-testid={`trash-item-${node.id}`}
        data-kind={node.kind}
        onClick={(event) => {
          event.stopPropagation();
          setSelected(node.id);
        }}
        onDoubleClick={() => openNode(node)}
        {...dragProps(node)}
        {...(node.kind === "folder" ? dropProps(node.id) : {})}
        className={cn(className, node.kind === "folder" && dropTarget === node.id && "ring-2 ring-mac-blue")}
        data-active={active || undefined}
      >
        {children}
      </div>
    );
  };

  // ─── Vues ────────────────────────────────────────────────────────
  const iconsView = (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] content-start gap-x-2 gap-y-3 p-4">
      {items.map((node) =>
        itemButton(
          node,
          <>
            <span className="grid h-[64px] w-[64px] place-items-center rounded-[6px] group-data-[active]:bg-white/[0.12]">
              <NodeIcon node={node} size={56} />
            </span>
            <span className="mt-1 max-w-full rounded-[4px] px-1 text-center text-[12px] leading-tight text-white/90 group-data-[active]:bg-mac-accent group-data-[active]:text-white">
              {nameOf(node, "line-clamp-2 break-words whitespace-normal")}
            </span>
          </>,
          "group flex cursor-default flex-col items-center rounded-[6px] p-1 outline-none",
        ),
      )}
    </div>
  );

  const listView = (
    <div className="min-w-[420px]" role="presentation">
      <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_170px_120px] border-b border-white/[0.08] bg-mac-window px-3 py-1 text-[11.5px] text-white/60">
        <span>Nom</span>
        <span>Date de modification</span>
        <span>Type</span>
      </div>
      {items.map((node, index) =>
        itemButton(
          node,
          <>
            <span className="flex min-w-0 items-center gap-2">
              <NodeIcon node={node} size={18} />
              {nameOf(node)}
            </span>
            <span className="truncate text-white/60 group-data-[active]:text-white/90">
              {dateFormat.format(new Date(node.updatedAt))}
            </span>
            <span className="truncate text-white/60 group-data-[active]:text-white/90">{kindLabel(node)}</span>
          </>,
          cn(
            "group grid h-[24px] cursor-default grid-cols-[minmax(0,1fr)_170px_120px] items-center mx-1.5 rounded-[5px] px-1.5 text-[12.5px] text-white/90 outline-none data-[active]:bg-mac-accent data-[active]:text-white",
            index % 2 === 1 && "bg-white/[0.03]",
          ),
        ),
      )}
    </div>
  );

  // Vue en colonnes : une colonne par niveau sélectionné, puis l'aperçu du document.
  const columnChain: FolderId[] = [folder];
  const trail: TrashNode[] = [];
  for (let n = selectedNode; n && n.id !== folder; n = n.parentId === null ? undefined : byId.get(n.parentId))
    trail.unshift(n);
  if (trail.length && trail[0].parentId !== folder) trail.length = 0;
  trail.forEach((n) => n.kind === "folder" && columnChain.push(n.id));
  const columnsView = (
    <div className="flex h-full min-w-max">
      {columnChain.map((parent) => (
        <div
          key={String(parent)}
          className="h-full w-[220px] shrink-0 overflow-y-auto border-r border-white/[0.08] py-1"
          role="listbox"
          aria-label={parent === null ? "Corbeille" : byId.get(parent)?.name}
          {...dropProps(parent)}
        >
          {childrenOf(parent).map((node) =>
            itemButton(
              node,
              <>
                <NodeIcon node={node} size={16} />
                {nameOf(node, "flex-1")}
                {node.kind === "folder" && <ChevronRight size={12} className="text-white/50" />}
              </>,
              cn(
                "group mx-1.5 flex h-[22px] cursor-default items-center gap-1.5 rounded-[5px] px-1.5 text-[12.5px] text-white/90 outline-none data-[active]:text-white",
                trail.some((t) => t.id === node.id) && (node.id === selected ? "bg-mac-accent" : "bg-white/[0.12]"),
              ),
            ),
          )}
        </div>
      ))}
      {selectedNode && selectedNode.kind !== "folder" && (
        <div
          className="flex h-full w-[260px] shrink-0 flex-col items-center gap-3 overflow-y-auto p-5 text-center"
          data-testid="trash-column-preview"
        >
          <NodeIcon node={selectedNode} size={128} />
          <p className="text-[13px] font-semibold text-white/90">{selectedNode.name}</p>
          <p className="text-[11.5px] text-white/60">
            {kindLabel(selectedNode)} · modifié le {dateFormat.format(new Date(selectedNode.updatedAt))}
          </p>
          {selectedNode.kind === "text" && (
            <p className="line-clamp-6 text-left text-[11.5px] whitespace-pre-wrap text-white/70">
              {selectedNode.content}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const toolButton =
    "grid h-7 min-w-7 place-items-center rounded-[6px] px-1 text-white/75 outline-none hover:bg-white/[0.08] disabled:text-white/25 disabled:hover:bg-transparent focus-visible:ring-2 focus-visible:ring-mac-blue/70";
  const views: { id: View; label: string; icon: ReactNode }[] = [
    { id: "icons", label: "Icônes", icon: <LayoutGrid size={15} /> },
    { id: "list", label: "Liste", icon: <List size={16} /> },
    { id: "columns", label: "Colonnes", icon: <Columns3 size={15} /> },
  ];
  const toolbar = (
    <div className="flex h-full min-w-0 flex-1 items-center gap-1 pr-3" data-testid="trash-toolbar">
      {unified && <div aria-hidden="true" className="w-[104px] shrink-0 @max-[620px]:hidden" />}
      <div className="no-drag flex items-center">
        <button
          type="button"
          className={toolButton}
          aria-label="Précédent"
          disabled={!nav.back.length}
          onClick={back}
          data-testid="trash-back"
        >
          <ChevronLeft size={17} />
        </button>
        <button
          type="button"
          className={toolButton}
          aria-label="Suivant"
          disabled={!nav.forward.length}
          onClick={forward}
          data-testid="trash-forward"
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <h1 className="ml-1 min-w-0 flex-1 truncate text-[15px] font-semibold text-white/90" data-testid="trash-title">
        {title}
      </h1>
      <div role="radiogroup" aria-label="Présentation" className="no-drag flex rounded-[7px] bg-white/[0.07] p-[2px]">
        {views.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={view === v.id}
            aria-label={v.label}
            title={v.label}
            onClick={() => setView(v.id)}
            data-testid={`trash-view-${v.id}`}
            className={cn(
              "grid h-[22px] w-[30px] place-items-center rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
              view === v.id ? "bg-white/[0.16] text-white" : "text-white/65 hover:text-white/90",
            )}
          >
            {v.icon}
          </button>
        ))}
      </div>
      {editable && (
        <div className="no-drag ml-2 flex items-center gap-0.5">
          <button
            type="button"
            className={toolButton}
            aria-label="Nouveau dossier"
            title="Nouveau dossier"
            onClick={() => void newFolder()}
            data-testid="trash-new-folder"
          >
            <FolderPlus size={16} />
          </button>
          <button
            type="button"
            className={toolButton}
            aria-label="Nouveau document texte"
            title="Nouveau document texte"
            onClick={() => void newText()}
            data-testid="trash-new-text"
          >
            <FilePlus2 size={16} />
          </button>
          <button
            type="button"
            className={toolButton}
            aria-label="Importer des fichiers"
            title="Importer des fichiers"
            onClick={() => fileInput.current?.click()}
            data-testid="trash-upload"
          >
            <Upload size={16} />
          </button>
          <button
            type="button"
            className={toolButton}
            aria-label={selectedNode?.hidden ? "Afficher aux visiteurs" : "Masquer aux visiteurs"}
            title={selectedNode?.hidden ? "Afficher aux visiteurs" : "Masquer aux visiteurs"}
            disabled={!selectedNode}
            onClick={() =>
              selectedNode && void run(() => updateTrashNode(selectedNode.id, { hidden: !selectedNode.hidden }))
            }
            data-testid="trash-toggle-hidden"
          >
            <EyeOff size={16} />
          </button>
          <button
            type="button"
            className={toolButton}
            aria-label="Supprimer"
            title="Supprimer"
            disabled={!selectedNode}
            onClick={() => selectedNode && void remove(selectedNode)}
            data-testid="trash-delete"
          >
            <Trash2 size={16} />
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept="image/*,video/mp4,video/webm,audio/*,application/pdf"
            onChange={(event) => {
              if (event.target.files) void uploadFiles(event.target.files, folder);
              event.target.value = "";
            }}
          />
        </div>
      )}
    </div>
  );

  const rootFolders = childrenOf(null).filter((n) => n.kind === "folder");
  return (
    <div className="@container relative h-full" data-testid={editable ? "trash-admin" : "trash-app"}>
      {unified && slot ? (
        createPortal(toolbar, slot)
      ) : (
        <div className="h-[44px] border-b border-white/[0.08] px-2">{toolbar}</div>
      )}
      <div
        className={cn(
          "grid h-full grid-cols-1 @[620px]:grid-cols-[180px_minmax(0,1fr)]",
          !unified || !slot ? "h-[calc(100%-44px)]" : "",
        )}
      >
        <aside
          className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[620px]:flex"
          aria-label="Emplacements"
        >
          <SidebarHeading>Favoris</SidebarHeading>
          <div {...dropProps(null)} className={cn("rounded-[6px]", dropTarget === null && "ring-2 ring-mac-blue")}>
            <SidebarItem
              icon={<Trash2 size={14} className="text-accent-soft" />}
              label="Corbeille"
              active={folder === null}
              onClick={() => go(null)}
              count={childrenOf(null).length}
              testId="trash-sidebar-root"
            />
          </div>
          {rootFolders.length > 0 && <SidebarHeading>Dossiers</SidebarHeading>}
          {rootFolders.map((node) => (
            <div
              key={node.id}
              {...dropProps(node.id)}
              className={cn("rounded-[6px]", dropTarget === node.id && "ring-2 ring-mac-blue")}
            >
              <SidebarItem
                icon={<NodeIcon node={node} size={16} />}
                label={node.name}
                active={folder === node.id}
                onClick={() => go(node.id)}
                testId={`trash-sidebar-${node.id}`}
              />
            </div>
          ))}
        </aside>
        <section className="relative flex min-h-0 flex-col bg-mac-window" aria-label={title}>
          <div
            ref={main}
            role="listbox"
            aria-label={`Contenu de ${title}`}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onClick={() => setSelected(null)}
            data-testid="trash-content"
            data-view={view}
            {...dropProps(folder)}
            className={cn(
              "min-h-0 flex-1 overflow-auto outline-none",
              dropTarget === folder && "shadow-[inset_0_0_0_2px_var(--color-mac-blue)]",
            )}
          >
            {loading && !data ? null : error ? (
              <p className="p-6 text-center text-[13px] text-white/65">Impossible de charger la corbeille.</p>
            ) : nodes.length === 0 ? (
              <p className="grid h-full place-items-center text-[13px] text-white/55" data-testid="trash-empty">
                {EMPTY_TEXT}
              </p>
            ) : view === "icons" ? (
              iconsView
            ) : view === "list" ? (
              listView
            ) : (
              columnsView
            )}
          </div>
          {/* Barre de chemin, comme Présentation > Afficher la barre du chemin d'accès. */}
          <nav
            aria-label="Chemin d'accès"
            className="flex h-[24px] shrink-0 items-center gap-1 overflow-x-auto border-t border-white/[0.08] px-2 text-[11.5px] text-white/70"
            data-testid="trash-pathbar"
          >
            <button
              type="button"
              onClick={() => go(null)}
              {...dropProps(null)}
              className="flex shrink-0 items-center gap-1 rounded px-1 outline-none hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
            >
              <Trash2 size={11} /> Corbeille
            </button>
            {[...path, ...(selectedNode && selectedNode.parentId === folder ? [selectedNode] : [])].map((node) => (
              <span key={node.id} className="flex shrink-0 items-center gap-1">
                <ChevronRight size={10} className="text-white/40" />
                <button
                  type="button"
                  onClick={() => (node.kind === "folder" ? go(node.id) : setSelected(node.id))}
                  {...(node.kind === "folder" ? dropProps(node.id) : {})}
                  className="flex items-center gap-1 rounded px-1 outline-none hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
                >
                  <NodeIcon node={node} size={12} />
                  {node.name}
                </button>
              </span>
            ))}
            <span className="ml-auto shrink-0 pl-3 text-white/60">
              {items.length} élément{items.length > 1 ? "s" : ""}
            </span>
          </nav>
        </section>
      </div>
      <AnimatePresence>
        {quickLook && selectedNode && (
          <QuickLook
            key="ql"
            node={selectedNode}
            onClose={() => {
              setQuickLook(false);
              main.current?.focus();
            }}
          />
        )}
      </AnimatePresence>
      {editingText && (
        <TextEditor
          node={editingText}
          onClose={() => setEditingText(null)}
          onSave={(content) => {
            const node = editingText;
            setEditingText(null);
            void run(() => updateTrashNode(node.id, { content }));
          }}
        />
      )}
    </div>
  );
}

/** Édition d'un document texte (admin) : TextEdit minimal, texte brut. */
function TextEditor({
  node,
  onClose,
  onSave,
}: {
  node: TrashNode;
  onClose: () => void;
  onSave: (content: string) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(node.content ?? "");
  useFocusTrap(panel, { onEscape: onClose });
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-black/30 p-6">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={node.name}
        className="glass-strong flex h-[80%] w-[min(90%,640px)] flex-col overflow-hidden rounded-[12px] shadow-window"
        data-testid="trash-text-editor"
      >
        <p className="border-b border-black/30 py-2 text-center text-[13px] font-semibold text-white/90">{node.name}</p>
        <textarea
          autoFocus
          value={value}
          maxLength={20000}
          onChange={(event) => setValue(event.target.value)}
          aria-label="Contenu"
          className="min-h-0 flex-1 resize-none bg-[#fff] p-4 text-[13px] leading-relaxed text-[#1d1d1f] outline-none"
        />
        <div className="flex justify-end gap-2 border-t border-black/30 p-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-7 rounded-[6px] bg-white/[0.12] px-3 text-[13px] text-white"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => onSave(value)}
            className="h-7 rounded-[6px] bg-mac-accent px-3 text-[13px] text-white"
            data-testid="trash-text-save"
          >
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}
