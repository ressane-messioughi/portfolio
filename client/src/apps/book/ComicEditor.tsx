import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Copy, ImagePlus, MessageSquarePlus, Plus, SquarePlus, Trash2 } from "lucide-react";
import type { ImageVariants } from "@/api/types";
import { cn, Input, Select, Textarea } from "@/components/ui";
import {
  LIMITS,
  clampRect,
  isMediaUrl,
  rectStyle,
  uid,
  type Bubble,
  type BubbleKind,
  type BubbleTail,
  type ComicPage,
  type PageAspect,
  type Panel,
} from "./comics";
import { ComicPageView } from "./ComicPageView";
import { ComicReader } from "./ComicReader";
import { TEMPLATES, newPage } from "./templates";

export type ComicEditorProps = {
  pages: ComicPage[];
  onChange: (pages: ComicPage[]) => void;
  readingDirection?: "ltr" | "rtl";
  title?: string;
  imageVariants?: Record<string, ImageVariants>;
  /** Choix d'une image (téléversement de l'Admin) : renvoie un chemin `/uploads/…` ou `null`. */
  onPickImage?: () => Promise<string | null>;
};

type Selection = { panelId: string; bubbleId?: string } | null;
type Rect = { x: number; y: number; w: number; h: number };
type Drag = { mode: "move" | "resize"; startX: number; startY: number; start: Rect; boxW: number; boxH: number };

const ASPECTS: { value: PageAspect; label: string }[] = [
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Paysage" },
  { value: "square", label: "Carré" },
];
const KINDS: { value: BubbleKind; label: string }[] = [
  { value: "speech", label: "Dialogue" },
  { value: "thought", label: "Pensée" },
  { value: "caption", label: "Récitatif" },
  { value: "shout", label: "Cri" },
];
const TAILS: { value: BubbleTail; label: string }[] = [
  { value: "none", label: "Aucune" },
  { value: "bottom-left", label: "Bas gauche" },
  { value: "bottom-right", label: "Bas droite" },
  { value: "top-left", label: "Haut gauche" },
  { value: "top-right", label: "Haut droite" },
  { value: "left", label: "Gauche" },
  { value: "right", label: "Droite" },
];
const SMALL_BTN =
  "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] bg-white/[0.08] px-2.5 text-[12px] text-white/85 outline-none hover:bg-white/[0.14] focus-visible:ring-2 focus-visible:ring-mac-blue disabled:cursor-default disabled:opacity-40";
const ICON_BTN =
  "grid h-6 w-6 cursor-pointer place-items-center rounded-[5px] text-white/75 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-mac-blue disabled:cursor-default disabled:opacity-30";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[11.5px] font-medium text-white/70">
      {label}
      {children}
    </label>
  );
}

function RectFields({ rect, onChange, testId }: { rect: Rect; onChange: (r: Rect) => void; testId: string }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {(["x", "y", "w", "h"] as const).map((key) => (
        <Row key={key} label={{ x: "X %", y: "Y %", w: "L %", h: "H %" }[key]}>
          <Input
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={rect[key]}
            onChange={(event) => {
              const n = Number(event.target.value);
              if (event.target.value !== "" && Number.isFinite(n)) onChange(clampRect({ ...rect, [key]: n }));
            }}
            className="h-7 px-1.5 text-[12px]"
            data-testid={`${testId}-${key}`}
          />
        </Row>
      ))}
    </div>
  );
}

/**
 * Éditeur de planches pour l'Admin : gabarits, cases et bulles déplaçables / redimensionnables à la souris
 * et au clavier (flèches, Option + flèches, Maj = 5 %), bulles en texte brut, aperçu dans le lecteur.
 */
export function ComicEditor({
  pages,
  onChange,
  readingDirection = "ltr",
  title = "Aperçu",
  imageVariants = {},
  onPickImage,
}: ComicEditorProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [selection, setSelection] = useState<Selection>(null);
  const [preview, setPreview] = useState(false);
  const [templateId, setTemplateId] = useState("three-strips");
  const dragRef = useRef<Drag | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const index = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const page = pages[index] as ComicPage | undefined;
  const panel = page?.panels.find((p) => p.id === selection?.panelId);
  const bubble = panel?.bubbles.find((b) => b.id === selection?.bubbleId);

  const setPages = (next: ComicPage[]) => onChange(next);
  const updatePage = (fn: (p: ComicPage) => ComicPage) => {
    if (!page) return;
    setPages(pages.map((p, i) => (i === index ? fn(p) : p)));
  };
  const updatePanel = (panelId: string, fn: (p: Panel) => Panel) =>
    updatePage((p) => ({ ...p, panels: p.panels.map((c) => (c.id === panelId ? fn(c) : c)) }));
  const updateBubble = (panelId: string, bubbleId: string, fn: (b: Bubble) => Bubble) =>
    updatePanel(panelId, (c) => ({ ...c, bubbles: c.bubbles.map((b) => (b.id === bubbleId ? fn(b) : b)) }));

  const removeSelected = () => {
    if (!selection) return;
    if (selection.bubbleId) {
      updatePanel(selection.panelId, (c) => ({ ...c, bubbles: c.bubbles.filter((b) => b.id !== selection.bubbleId) }));
      setSelection({ panelId: selection.panelId });
    } else {
      updatePage((p) => ({ ...p, panels: p.panels.filter((c) => c.id !== selection.panelId) }));
      setSelection(null);
    }
  };

  const setRect = (sel: NonNullable<Selection>, rect: Rect) => {
    if (sel.bubbleId) updateBubble(sel.panelId, sel.bubbleId, (b) => ({ ...b, ...clampRect(rect) }));
    else updatePanel(sel.panelId, (c) => ({ ...c, ...clampRect(rect) }));
  };

  // Clavier : flèches = déplacer, Option/Alt + flèches = redimensionner, Maj = pas de 5 %, Suppr = supprimer.
  const onItemKeyDown = (event: KeyboardEvent, sel: NonNullable<Selection>, rect: Rect) => {
    const step = event.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (event.key in delta) {
      event.preventDefault();
      event.stopPropagation();
      const [dx, dy] = delta[event.key];
      setSelection(sel);
      setRect(
        sel,
        event.altKey ? { ...rect, w: rect.w + dx, h: rect.h + dy } : { ...rect, x: rect.x + dx, y: rect.y + dy },
      );
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      removeSelected();
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      setSelection(sel);
    } else if (event.key === "Escape") {
      setSelection(sel.bubbleId ? { panelId: sel.panelId } : null);
    }
  };

  /** `scale` = part de la planche occupée par le repère du rectangle (1 pour une case, la case pour une bulle). */
  const startDrag = (event: PointerEvent<HTMLElement>, mode: Drag["mode"], rect: Rect, scale = { w: 1, h: 1 }) => {
    const box = pageRef.current;
    if (event.button !== 0 || !box) return;
    event.stopPropagation();
    const bounds = box.getBoundingClientRect();
    dragRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      start: rect,
      boxW: bounds.width * scale.w,
      boxH: bounds.height * scale.h,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: PointerEvent<HTMLElement>, sel: NonNullable<Selection>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = ((event.clientX - drag.startX) / drag.boxW) * 100;
    const dy = ((event.clientY - drag.startY) / drag.boxH) * 100;
    const r = drag.start;
    setRect(sel, drag.mode === "move" ? { ...r, x: r.x + dx, y: r.y + dy } : { ...r, w: r.w + dx, h: r.h + dy });
  };
  const endDrag = () => {
    dragRef.current = null;
  };

  const describe = (r: Rect) =>
    `x ${Math.round(r.x)} %, y ${Math.round(r.y)} %, ${Math.round(r.w)} × ${Math.round(r.h)} %`;

  const handle = (rect: Rect, sel: NonNullable<Selection>, scale?: { w: number; h: number }) => (
    <span
      aria-hidden="true"
      className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-[2px] border border-white bg-mac-blue"
      onPointerDown={(event) => startDrag(event, "resize", rect, scale)}
      onPointerMove={(event) => moveDrag(event, sel)}
      onPointerUp={endDrag}
    />
  );

  const overlay = page && (
    <div className="absolute inset-0" onPointerDown={() => setSelection(null)}>
      {page.panels.map((c, ci) => {
        const sel = { panelId: c.id };
        const active = selection?.panelId === c.id && !selection.bubbleId;
        return (
          <div
            key={c.id}
            role="button"
            tabIndex={0}
            aria-pressed={active}
            aria-label={`Case ${ci + 1}, ${describe(c)}`}
            data-testid="comic-editor-panel"
            className={cn(
              "absolute cursor-move outline-none",
              active ? "ring-2 ring-mac-blue" : "ring-1 ring-black/25 hover:ring-mac-blue/70",
              "focus-visible:ring-2 focus-visible:ring-mac-blue",
            )}
            style={rectStyle(c)}
            onPointerDown={(event) => {
              setSelection(sel);
              startDrag(event, "move", c);
            }}
            onPointerMove={(event) => moveDrag(event, sel)}
            onPointerUp={endDrag}
            onKeyDown={(event) => onItemKeyDown(event, sel, c)}
            onFocus={() => setSelection((s) => (s?.panelId === c.id ? s : sel))}
          >
            {active && handle(c, sel)}
          </div>
        );
      })}
      {/* Bulles : calque frère (pas d'éléments interactifs imbriqués), coordonnées converties case → planche. */}
      {page.panels.map((c, ci) => (
        <div key={`b-${c.id}`} className="pointer-events-none absolute" style={rectStyle(c)}>
          {c.bubbles.map((b, bi) => {
            const bsel = { panelId: c.id, bubbleId: b.id };
            const bActive = selection?.bubbleId === b.id;
            return (
              <div
                key={b.id}
                role="button"
                tabIndex={0}
                aria-pressed={bActive}
                aria-label={`Bulle ${bi + 1} de la case ${ci + 1} : ${b.text.slice(0, 40)}, ${describe(b)}`}
                data-testid="comic-editor-bubble"
                className={cn(
                  "pointer-events-auto absolute cursor-move rounded-[4px] outline-none",
                  bActive ? "ring-2 ring-[#ff9f0a]" : "hover:ring-1 hover:ring-[#ff9f0a]/80",
                  "focus-visible:ring-2 focus-visible:ring-[#ff9f0a]",
                )}
                style={rectStyle(b)}
                onPointerDown={(event) => {
                  setSelection(bsel);
                  startDrag(event, "move", b, { w: c.w / 100, h: c.h / 100 });
                }}
                onPointerMove={(event) => moveDrag(event, bsel)}
                onPointerUp={endDrag}
                onKeyDown={(event) => onItemKeyDown(event, bsel, b)}
                onFocus={() => setSelection(bsel)}
              >
                {bActive && handle(b, bsel, { w: c.w / 100, h: c.h / 100 })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );

  const movePage = (from: number, to: number) => {
    if (to < 0 || to >= pages.length) return;
    const next = [...pages];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setPages(next);
    setPageIndex(to);
  };

  const applyTemplate = (id: string) => {
    const template = TEMPLATES.find((t) => t.id === id);
    if (!template || !page) return;
    const fresh = newPage(id, page.aspect).panels;
    // Les cases existantes gardent image et bulles, dans l'ordre.
    updatePage((p) => ({
      ...p,
      template: id,
      panels: fresh.map((rect, i) =>
        p.panels[i] ? { ...p.panels[i], x: rect.x, y: rect.y, w: rect.w, h: rect.h } : rect,
      ),
    }));
    setSelection(null);
  };

  const pickImage = async (panelId: string) => {
    if (!onPickImage) return;
    const url = await onPickImage();
    if (url) updatePanel(panelId, (c) => ({ ...c, imageUrl: url }));
  };

  if (preview) {
    return (
      <div
        className="flex h-[640px] flex-col overflow-hidden rounded-[10px] ring-1 ring-white/10"
        data-testid="comic-editor-preview"
      >
        <div className="flex h-10 shrink-0 items-center justify-end bg-[#1c1c1e] px-3" data-theme="dark">
          <button type="button" className={SMALL_BTN} onClick={() => setPreview(false)}>
            Retour à l'édition
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <ComicReader comic={{ title, pages, readingDirection, imageVariants }} initialPage={index} />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3 @container lg:grid-cols-[132px_minmax(0,1fr)_260px]" data-testid="comic-editor">
      {/* Planches */}
      <div className="flex flex-col gap-2" aria-label="Planches" role="group">
        <div className="flex gap-1">
          <Select
            value={templateId}
            onChange={(event) => setTemplateId(event.target.value)}
            aria-label="Gabarit de la nouvelle planche"
            className="h-7 cursor-pointer px-2 text-[11.5px]"
            data-testid="comic-editor-template"
          >
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <button
            type="button"
            className={ICON_BTN}
            aria-label="Ajouter une planche"
            disabled={pages.length >= LIMITS.pages}
            onClick={() => {
              const next = [...pages];
              next.splice(index + 1, 0, newPage(templateId, page?.aspect));
              setPages(next);
              setPageIndex(pages.length === 0 ? 0 : index + 1);
              setSelection(null);
            }}
            data-testid="comic-editor-add-page"
          >
            <Plus size={15} aria-hidden="true" />
          </button>
        </div>
        <ol className="flex max-h-[560px] flex-col gap-2 overflow-y-auto pr-1">
          {pages.map((p, i) => (
            <li key={p.id} className="flex items-start gap-1">
              <span className="w-4 pt-1 text-right text-[10.5px] text-white/60 tabular-nums">{i + 1}</span>
              <button
                type="button"
                onClick={() => {
                  setPageIndex(i);
                  setSelection(null);
                }}
                aria-label={`Planche ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                className={cn(
                  "w-[84px] cursor-pointer rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue",
                  i === index ? "ring-2 ring-mac-blue" : "opacity-80 hover:opacity-100",
                )}
                data-testid="comic-editor-page"
              >
                <span aria-hidden="true" className="block">
                  <ComicPageView page={p} variants={imageVariants} className="pointer-events-none shadow-none" />
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {/* Planche courante */}
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={SMALL_BTN}
            disabled={!page || page.panels.length >= LIMITS.panels}
            onClick={() => {
              const panelNew: Panel = {
                id: uid("case"),
                x: 30,
                y: 30,
                w: 40,
                h: 30,
                imageUrl: null,
                fit: "cover",
                focalX: 50,
                focalY: 50,
                background: "white",
                bubbles: [],
              };
              updatePage((p) => ({ ...p, panels: [...p.panels, panelNew] }));
              setSelection({ panelId: panelNew.id });
            }}
            data-testid="comic-editor-add-panel"
          >
            <SquarePlus size={14} aria-hidden="true" /> Case
          </button>
          <button
            type="button"
            className={SMALL_BTN}
            disabled={!panel || panel.bubbles.length >= LIMITS.bubbles}
            onClick={() => {
              if (!panel) return;
              const b: Bubble = {
                id: uid("bulle"),
                kind: "speech",
                x: 10,
                y: 8,
                w: 45,
                h: 22,
                text: "Texte",
                tail: "bottom-left",
                fontSize: "md",
              };
              updatePanel(panel.id, (c) => ({ ...c, bubbles: [...c.bubbles, b] }));
              setSelection({ panelId: panel.id, bubbleId: b.id });
            }}
            data-testid="comic-editor-add-bubble"
          >
            <MessageSquarePlus size={14} aria-hidden="true" /> Bulle
          </button>
          <span className="mx-1 h-4 w-px bg-white/15" aria-hidden="true" />
          <button
            type="button"
            className={ICON_BTN}
            aria-label="Monter la planche"
            disabled={index === 0}
            onClick={() => movePage(index, index - 1)}
          >
            <ArrowUp size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={ICON_BTN}
            aria-label="Descendre la planche"
            disabled={index >= pages.length - 1}
            onClick={() => movePage(index, index + 1)}
          >
            <ArrowDown size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={ICON_BTN}
            aria-label="Dupliquer la planche"
            disabled={!page || pages.length >= LIMITS.pages}
            onClick={() => {
              if (!page) return;
              const copy: ComicPage = { ...structuredClone(page), id: uid("page") };
              copy.panels = copy.panels.map((c) => ({
                ...c,
                id: uid("case"),
                bubbles: c.bubbles.map((b) => ({ ...b, id: uid("bulle") })),
              }));
              const next = [...pages];
              next.splice(index + 1, 0, copy);
              setPages(next);
              setPageIndex(index + 1);
            }}
          >
            <Copy size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={ICON_BTN}
            aria-label="Supprimer la planche"
            disabled={!page}
            onClick={() => {
              setPages(pages.filter((_, i) => i !== index));
              setPageIndex(Math.max(0, index - 1));
              setSelection(null);
            }}
            data-testid="comic-editor-delete-page"
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          <span className="flex-1" />
          <button
            type="button"
            className={SMALL_BTN}
            disabled={pages.length === 0}
            onClick={() => setPreview(true)}
            data-testid="comic-editor-preview-button"
          >
            Aperçu
          </button>
        </div>
        <div className="grid min-h-[420px] place-items-center rounded-[10px] bg-[#3a3a3c] p-4">
          {page ? (
            <div ref={pageRef} className="w-full max-w-[380px]" style={{ touchAction: "none" }}>
              <ComicPageView page={page} variants={imageVariants}>
                {overlay}
              </ComicPageView>
            </div>
          ) : (
            <p className="text-[13px] text-white/75">Aucune planche : choisissez un gabarit puis « + ».</p>
          )}
        </div>
        <p className="text-[11.5px] text-white/65">
          Clic : sélectionner · glisser : déplacer · poignée : redimensionner. Au clavier : Tab puis flèches pour
          déplacer, Option + flèches pour redimensionner, Maj pour un pas de 5 %, Suppr pour supprimer.
        </p>
      </div>

      {/* Inspecteur */}
      <div className="flex flex-col gap-3 text-[12px]" aria-label="Inspecteur" role="group">
        {page && (
          <section className="flex flex-col gap-2 rounded-[8px] bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
            <p className="text-[12px] font-semibold text-white">Planche {index + 1}</p>
            <Row label="Format">
              <Select
                value={page.aspect}
                onChange={(event) => updatePage((p) => ({ ...p, aspect: event.target.value as PageAspect }))}
                className="h-7 cursor-pointer px-2 text-[12px]"
                data-testid="comic-editor-aspect"
              >
                {ASPECTS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </Select>
            </Row>
            <Row label="Appliquer un gabarit">
              <Select
                value={page.template ?? ""}
                onChange={(event) => applyTemplate(event.target.value)}
                className="h-7 cursor-pointer px-2 text-[12px]"
                data-testid="comic-editor-apply-template"
              >
                <option value="" disabled>
                  Libre
                </option>
                {TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Row>
          </section>
        )}
        {panel && !bubble && (
          <section
            className="flex flex-col gap-2 rounded-[8px] bg-white/[0.04] p-3 ring-1 ring-white/[0.06]"
            data-testid="comic-editor-panel-inspector"
          >
            <p className="text-[12px] font-semibold text-white">Case</p>
            <RectFields rect={panel} onChange={(r) => setRect({ panelId: panel.id }, r)} testId="comic-editor-panel" />
            <Row label="Image (/uploads/… ou /assets/…)">
              <div className="flex gap-1">
                <Input
                  value={panel.imageUrl ?? ""}
                  maxLength={500}
                  onChange={(event) => {
                    const v = event.target.value.trim();
                    updatePanel(panel.id, (c) => ({ ...c, imageUrl: v === "" ? null : v }));
                  }}
                  className="h-7 px-2 text-[12px]"
                  placeholder="/uploads/…"
                  data-testid="comic-editor-image"
                  aria-invalid={panel.imageUrl !== null && !isMediaUrl(panel.imageUrl) ? true : undefined}
                  title="Chemin /uploads/… ou /assets/… (lettres, chiffres, . _ - /)"
                />
                {onPickImage && (
                  <button
                    type="button"
                    className={ICON_BTN}
                    aria-label="Choisir une image"
                    onClick={() => void pickImage(panel.id)}
                  >
                    <ImagePlus size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </Row>
            <div className="grid grid-cols-2 gap-1.5">
              <Row label="Cadrage">
                <Select
                  value={panel.fit}
                  onChange={(event) =>
                    updatePanel(panel.id, (c) => ({ ...c, fit: event.target.value as Panel["fit"] }))
                  }
                  className="h-7 cursor-pointer px-2 text-[12px]"
                >
                  <option value="cover">Remplir</option>
                  <option value="contain">Contenir</option>
                </Select>
              </Row>
              <Row label="Fond">
                <Select
                  value={panel.background}
                  onChange={(event) =>
                    updatePanel(panel.id, (c) => ({ ...c, background: event.target.value as Panel["background"] }))
                  }
                  className="h-7 cursor-pointer px-2 text-[12px]"
                >
                  <option value="white">Blanc</option>
                  <option value="paper">Papier</option>
                  <option value="black">Noir</option>
                </Select>
              </Row>
            </div>
            {(["focalX", "focalY"] as const).map((key) => (
              <Row
                key={key}
                label={
                  key === "focalX"
                    ? `Point focal horizontal : ${panel[key]} %`
                    : `Point focal vertical : ${panel[key]} %`
                }
              >
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={panel[key]}
                  onChange={(event) => updatePanel(panel.id, (c) => ({ ...c, [key]: Number(event.target.value) }))}
                  className="mac-slider cursor-pointer"
                />
              </Row>
            ))}
            <button type="button" className={SMALL_BTN} onClick={removeSelected} data-testid="comic-editor-delete">
              <Trash2 size={13} aria-hidden="true" /> Supprimer la case
            </button>
          </section>
        )}
        {panel && bubble && (
          <section
            className="flex flex-col gap-2 rounded-[8px] bg-white/[0.04] p-3 ring-1 ring-white/[0.06]"
            data-testid="comic-editor-bubble-inspector"
          >
            <p className="text-[12px] font-semibold text-white">Bulle</p>
            <Row label={`Texte (${bubble.text.length} / ${LIMITS.bubbleText})`}>
              <Textarea
                value={bubble.text}
                maxLength={LIMITS.bubbleText}
                rows={3}
                onChange={(event) => updateBubble(panel.id, bubble.id, (b) => ({ ...b, text: event.target.value }))}
                className="min-h-16 text-[12.5px]"
                data-testid="comic-editor-text"
              />
            </Row>
            <div className="grid grid-cols-3 gap-1.5">
              <Row label="Type">
                <Select
                  value={bubble.kind}
                  onChange={(event) =>
                    updateBubble(panel.id, bubble.id, (b) => ({ ...b, kind: event.target.value as BubbleKind }))
                  }
                  className="h-7 cursor-pointer px-1.5 text-[12px]"
                >
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </Select>
              </Row>
              <Row label="Pointe">
                <Select
                  value={bubble.tail}
                  onChange={(event) =>
                    updateBubble(panel.id, bubble.id, (b) => ({ ...b, tail: event.target.value as BubbleTail }))
                  }
                  className="h-7 cursor-pointer px-1.5 text-[12px]"
                >
                  {TAILS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Row>
              <Row label="Taille">
                <Select
                  value={bubble.fontSize}
                  onChange={(event) =>
                    updateBubble(panel.id, bubble.id, (b) => ({
                      ...b,
                      fontSize: event.target.value as Bubble["fontSize"],
                    }))
                  }
                  className="h-7 cursor-pointer px-1.5 text-[12px]"
                >
                  <option value="sm">Petite</option>
                  <option value="md">Moyenne</option>
                  <option value="lg">Grande</option>
                </Select>
              </Row>
            </div>
            <RectFields
              rect={bubble}
              onChange={(r) => setRect({ panelId: panel.id, bubbleId: bubble.id }, r)}
              testId="comic-editor-bubble"
            />
            <button type="button" className={SMALL_BTN} onClick={removeSelected} data-testid="comic-editor-delete">
              <Trash2 size={13} aria-hidden="true" /> Supprimer la bulle
            </button>
          </section>
        )}
        {page && !panel && (
          <p className="text-[12px] text-white/65">Sélectionnez une case ou une bulle pour la modifier.</p>
        )}
      </div>
    </div>
  );
}
