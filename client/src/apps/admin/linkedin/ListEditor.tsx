import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";

const iconButton =
  "grid h-7 w-7 place-items-center rounded-[6px] text-white/65 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-30 disabled:hover:bg-transparent";

/** Liste éditable et réordonnable (Admin > LinkedIn) : chaque entrée est rendue par `renderItem`. */
export function ListEditor<T>({
  title,
  items,
  max,
  onChange,
  create,
  renderItem,
  itemLabel,
  testId,
}: {
  title: string;
  items: T[];
  max: number;
  onChange: (items: T[]) => void;
  create: () => T;
  renderItem: (item: T, update: (patch: Partial<T>) => void, index: number) => ReactNode;
  itemLabel: (item: T, index: number) => string;
  testId: string;
}) {
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  return (
    <section className="mt-6" aria-label={title} data-testid={testId}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-white">
          {title} <span className="font-normal text-white/50">({items.length})</span>
        </h2>
        <Button
          size="sm"
          icon={<Plus size={13} />}
          disabled={items.length >= max}
          onClick={() => onChange([...items, create()])}
          data-testid={`${testId}-add`}
        >
          Ajouter
        </Button>
      </div>
      <ol className="flex flex-col gap-2">
        {items.map((item, index) => {
          const label = itemLabel(item, index);
          return (
            // Clé = position : les entrées n'ont aucun état local (champs contrôlés par `items`).
            <li key={index} className="rounded-[10px] bg-white/[0.04] p-3 hairline">
              <div className="mb-2 flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-white/70">{label}</span>
                <button
                  type="button"
                  className={iconButton}
                  onClick={() => move(index, -1)}
                  disabled={index === 0}
                  aria-label={`Monter « ${label} »`}
                >
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  onClick={() => move(index, 1)}
                  disabled={index === items.length - 1}
                  aria-label={`Descendre « ${label} »`}
                >
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  onClick={() => onChange(items.filter((_, i) => i !== index))}
                  aria-label={`Supprimer « ${label} »`}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
              {renderItem(
                item,
                (patch) => onChange(items.map((entry, i) => (i === index ? { ...entry, ...patch } : entry))),
                index,
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
