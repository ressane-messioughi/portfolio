import { useState } from "react";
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
import { ArrowDown, ArrowUp, GripVertical, Pencil, Trash2 } from "lucide-react";
import type { Project } from "@/api/types";
import { Badge, Button, Switch, cn } from "@/components/ui";
import { assetUrl } from "@/lib/api";

type RowActions = {
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => void;
  onToggle: (project: Project, field: "featured" | "published", value: boolean) => void;
  onMove: (index: number, direction: -1 | 1) => void;
};

function Row({
  project,
  index,
  count,
  busy,
  ...actions
}: { project: Project; index: number; count: number; busy: boolean } & RowActions) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: project.id,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={`admin-project-row-${project.slug}`}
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
        aria-label={`Déplacer ${project.title}`}
        data-testid={`admin-project-handle-${project.slug}`}
        className="cursor-grab touch-none rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white/80 active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </button>
      <div className="h-11 w-16 shrink-0 overflow-hidden rounded-md bg-night-800 hairline">
        {project.coverImage && <img src={assetUrl(project.coverImage)} alt="" className="h-full w-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-[13.5px] font-medium text-white">
          {project.title}
          {!project.published && <Badge tone="warning">Masqué</Badge>}
        </p>
        <p className="truncate text-[11.5px] text-white/60">
          /{project.slug}
          {project.year ? ` · ${project.year}` : ""}
        </p>
      </div>
      <div className="hidden items-center gap-4 md:flex">
        <Switch
          label="À la une"
          showLabel
          checked={project.featured}
          disabled={busy}
          onChange={(value) => actions.onToggle(project, "featured", value)}
          data-testid={`admin-project-featured-${project.slug}`}
        />
        <Switch
          label="Publié"
          showLabel
          checked={project.published}
          disabled={busy}
          onChange={(value) => actions.onToggle(project, "published", value)}
          data-testid={`admin-project-published-${project.slug}`}
        />
      </div>
      <div className="flex items-center">
        <Button
          size="sm"
          variant="ghost"
          aria-label="Monter"
          disabled={busy || index === 0}
          onClick={() => actions.onMove(index, -1)}
          data-testid={`admin-project-up-${project.slug}`}
        >
          <ArrowUp size={14} />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Descendre"
          disabled={busy || index === count - 1}
          onClick={() => actions.onMove(index, 1)}
          data-testid={`admin-project-down-${project.slug}`}
        >
          <ArrowDown size={14} />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Modifier ${project.title}`}
          onClick={() => actions.onEdit(project)}
          data-testid={`admin-project-edit-${project.slug}`}
        >
          <Pencil size={14} />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Supprimer ${project.title}`}
          onClick={() => actions.onDelete(project)}
          className="hover:!text-[#ff8a84]"
          data-testid={`admin-project-delete-${project.slug}`}
        >
          <Trash2 size={14} />
        </Button>
      </div>
    </li>
  );
}

type Props = Omit<RowActions, "onMove"> & {
  projects: Project[];
  busy: boolean;
  onReorder: (ids: number[]) => Promise<void>;
};

/** Liste réordonnable au glisser-déposer (souris, tactile et clavier) ou avec les flèches. */
export function SortableProjectList({ projects, busy, onReorder, ...actions }: Props) {
  // Ordre local (optimiste) réaligné sur la liste serveur à chaque rechargement.
  const [items, setItems] = useState(projects);
  const [source, setSource] = useState(projects);
  if (source !== projects) {
    setSource(projects);
    setItems(projects);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const commit = (next: Project[]) => {
    setItems(next);
    void onReorder(next.map((p) => p.id));
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((p) => p.id === active.id);
    const to = items.findIndex((p) => p.id === over.id);
    if (from < 0 || to < 0) return;
    commit(arrayMove(items, from, to));
  };

  const onMove = (index: number, direction: -1 | 1) => {
    const to = index + direction;
    if (to < 0 || to >= items.length) return;
    commit(arrayMove(items, index, to));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((p) => p.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-1.5" data-testid="admin-project-list">
          {items.map((project, index) => (
            <Row
              key={project.id}
              project={project}
              index={index}
              count={items.length}
              busy={busy}
              onMove={onMove}
              {...actions}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
