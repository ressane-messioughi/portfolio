import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ImagePlus, Link2, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { updateSettings } from "@/api/settings";
import type { DesktopItemOverride, DesktopItemPatch, DesktopShortcut, DesktopShortcutAction } from "@/api/types";
import { apps } from "@/apps/registry";
import { Button, Input, Select, Switch, cn } from "@/components/ui";
import { assetUrl, toApiError } from "@/lib/api";
import { DESKTOP_ITEMS, type DesktopItemMeta } from "@/os/desktop/items";
import { PHOTO_WIDGET_SIZES } from "@/os/desktopLayout";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { SectionHeader } from "../SectionHeader";
import { acceptFor, useFileUpload } from "../useImageUpload";

/** Bureau de référence (px) pour l'aperçu : 1440 × 872 sous la barre de menus. */
const REF_W = 1440;
const REF_H = 872;
const SHORTCUT_ID_RE = /^[a-z0-9-]{1,40}$/;
const FILE_RE = /^(\/uploads\/|\/assets\/|https:\/\/)\S{1,490}$/;

type Override = Omit<DesktopItemOverride, "id">;
const DEFAULT_OVERRIDE: Override = { x: null, y: null, hidden: false, label: null, iconUrl: null };
const isDefault = (o: Override) => o.x === null && o.y === null && !o.hidden && o.label === null && o.iconUrl === null;

type PreviewItem = DesktopItemMeta & { size: { w: number; h: number }; defaultPos: { x: number; y: number } };

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** Emplacements par défaut (approximation du bureau réel, en % de la zone de référence). */
function buildPreviewItems(metas: DesktopItemMeta[], photoSide: number): PreviewItem[] {
  let iconRow = 0;
  return metas.map((meta) => {
    if (meta.kind === "icon") {
      // Colonnes de droite à gauche, comme le Finder (6 icônes par colonne sous la barre de menus, Dock exclu).
      const perColumn = Math.max(1, Math.floor((REF_H - 12 - 96) / 118));
      const column = Math.floor(iconRow / perColumn);
      const row = iconRow % perColumn;
      const pos = { x: ((REF_W - 128 - column * 124) / REF_W) * 100, y: ((12 + row * 118) / REF_H) * 100 };
      iconRow += 1;
      return { ...meta, size: { w: 120, h: 112 }, defaultPos: pos };
    }
    if (meta.id === "widget:headline") {
      return {
        ...meta,
        size: { w: 520, h: 76 },
        defaultPos: { x: ((REF_W - 520) / 2 / REF_W) * 100, y: (12 / REF_H) * 100 },
      };
    }
    if (meta.id === "widget:photo") {
      return {
        ...meta,
        size: { w: photoSide, h: photoSide },
        defaultPos: { x: (20 / REF_W) * 100, y: (16 / REF_H) * 100 },
      };
    }
    return {
      ...meta,
      size: { w: 170, h: 170 },
      defaultPos: { x: (20 / REF_W) * 100, y: ((32 + photoSide) / REF_H) * 100 },
    };
  });
}

function newShortcutId(label: string, taken: string[]): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "raccourci";
  let id = base;
  let n = 2;
  while (taken.includes(id)) id = `${base}-${n++}`;
  return id;
}

/** Aperçu du bureau : glisser (souris, toucher) ou flèches (±1 %, Maj ±5 %) pour fixer la position. */
function Preview({
  items,
  overrides,
  onMove,
  wallpaper,
}: {
  items: PreviewItem[];
  overrides: Record<string, Override>;
  onMove: (id: string, pos: { x: number; y: number }) => void;
  wallpaper: string | null;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const drag = useRef<{ id: string; startX: number; startY: number; origin: { x: number; y: number } } | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const scale = width / REF_W;
  const height = REF_H * scale;

  const clampPos = (item: PreviewItem, pos: { x: number; y: number }) => ({
    x: round1(Math.min(Math.max(pos.x, 0), 100 - (item.size.w / REF_W) * 100)),
    y: round1(Math.min(Math.max(pos.y, 0), 100 - (item.size.h / REF_H) * 100)),
  });

  const positionOf = (item: PreviewItem) => {
    const o = overrides[item.id] ?? DEFAULT_OVERRIDE;
    return o.x !== null && o.y !== null ? { x: o.x, y: o.y } : item.defaultPos;
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, item: PreviewItem) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: item.id, startX: event.clientX, startY: event.clientY, origin: positionOf(item) };
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>, item: PreviewItem) => {
    const state = drag.current;
    if (!state || state.id !== item.id) return;
    const dx = ((event.clientX - state.startX) / width) * 100;
    const dy = ((event.clientY - state.startY) / height) * 100;
    onMove(item.id, clampPos(item, { x: state.origin.x + dx, y: state.origin.y + dy }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, item: PreviewItem) => {
    const step = event.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = delta[event.key];
    if (!d) return;
    event.preventDefault();
    const pos = positionOf(item);
    onMove(item.id, clampPos(item, { x: pos.x + d[0], y: pos.y + d[1] }));
  };

  return (
    <div
      ref={boxRef}
      className="relative w-full overflow-hidden rounded-[10px] bg-[linear-gradient(160deg,#1d2b4a,#0b1222)] shadow-[0_0_0_0.5px_var(--color-mac-hairline),0_10px_30px_-12px_rgb(0_0_0/0.6)]"
      style={{ height }}
      data-testid="admin-desktop-preview"
    >
      {wallpaper && (
        <img src={assetUrl(wallpaper)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" />
      )}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[6px] bg-black/40" />
      {items.map((item) => {
        const o = overrides[item.id] ?? DEFAULT_OVERRIDE;
        const pos = positionOf(item);
        const custom = o.x !== null && o.y !== null;
        const label = o.label ?? item.label;
        return (
          <button
            key={item.id}
            type="button"
            onPointerDown={(event) => onPointerDown(event, item)}
            onPointerMove={(event) => onPointerMove(event, item)}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(event) => onKeyDown(event, item)}
            aria-label={`${label} : ${custom ? `position ${Math.round(pos.x)} %, ${Math.round(pos.y)} %` : "position par défaut"}. Flèches pour déplacer.`}
            data-testid={`admin-desktop-preview-${item.id}`}
            data-custom={custom ? "true" : undefined}
            className={cn(
              "absolute grid cursor-grab touch-none place-items-center overflow-hidden rounded-[6px] text-center text-[10px] leading-tight font-medium text-white outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-mac-blue",
              item.kind === "icon" ? "bg-white/[0.08]" : "bg-white/[0.16] backdrop-blur-sm",
              custom ? "ring-1 ring-mac-blue" : "ring-1 ring-white/25 ring-dashed",
              o.hidden && "opacity-30",
            )}
            style={{
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              width: item.size.w * scale,
              height: item.size.h * scale,
            }}
          >
            {o.iconUrl && item.kind === "icon" ? (
              <img src={assetUrl(o.iconUrl)} alt="" className="h-[60%] w-[60%] object-contain" draggable={false} />
            ) : (
              <span className="line-clamp-2 px-0.5 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">{label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function IconPicker({
  value,
  onChange,
  label,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  label: string;
}) {
  const upload = useFileUpload("image");
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-1.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-[6px] bg-white/[0.06] hairline">
        {value ? (
          <img src={assetUrl(value)} alt="" className="h-full w-full object-contain" />
        ) : (
          <ImagePlus size={14} className="text-white/40" aria-hidden="true" />
        )}
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => ref.current?.click()}
        disabled={upload.uploading}
        aria-label={`Choisir l'icône de ${label}`}
      >
        {upload.uploading ? `${Math.round((upload.progress ?? 0) * 100)} %` : "Icône…"}
      </Button>
      {value && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onChange(null)}
          aria-label={`Icône par défaut pour ${label}`}
        >
          <RotateCcw size={13} />
        </Button>
      )}
      <input
        ref={ref}
        type="file"
        accept={acceptFor("image")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const url = await upload.upload(file);
          if (url) onChange(url);
        }}
      />
      {upload.error && (
        <span role="alert" className="text-[11.5px] text-[#ff8a84]">
          {upload.error}
        </span>
      )}
    </div>
  );
}

/** Fichier d'un raccourci open-file : saisie d'une adresse ou téléversement (PDF, image, vidéo). */
function FileField({ value, onChange, testId }: { value: string; onChange: (url: string) => void; testId: string }) {
  const pdf = useFileUpload("pdf");
  const image = useFileUpload("image");
  const video = useFileUpload("video");
  const ref = useRef<HTMLInputElement>(null);
  const busy = pdf.uploading || image.uploading || video.uploading;
  const error = pdf.error ?? image.error ?? video.error;
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="/uploads/… ou https://…"
        aria-label="Adresse du fichier"
        className="min-w-[180px] flex-1"
        data-testid={testId}
      />
      <Button type="button" size="sm" icon={<Upload size={13} />} onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? "Envoi…" : "Importer"}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={[acceptFor("pdf"), acceptFor("image"), acceptFor("video")].join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const uploader = file.type.startsWith("video/") ? video : file.type.startsWith("image/") ? image : pdf;
          const url = await uploader.upload(file);
          if (url) onChange(url);
        }}
      />
      {error && (
        <span role="alert" className="w-full text-[11.5px] text-[#ff8a84]">
          {error}
        </span>
      )}
    </div>
  );
}

function ShortcutRow({
  shortcut,
  onChange,
  onRemove,
  error,
}: {
  shortcut: DesktopShortcut;
  onChange: (next: DesktopShortcut) => void;
  onRemove: () => void;
  error?: string;
}) {
  const { action } = shortcut;
  const setAction = (next: DesktopShortcutAction) => onChange({ ...shortcut, action: next });
  return (
    <li
      className="grid gap-2 rounded-xl bg-white/[0.04] p-3 hairline"
      data-testid={`admin-desktop-shortcut-${shortcut.id}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={shortcut.label}
          maxLength={40}
          onChange={(event) => onChange({ ...shortcut, label: event.target.value })}
          aria-label="Libellé du raccourci"
          className="w-[180px]"
          data-testid={`admin-desktop-shortcut-label-${shortcut.id}`}
        />
        <Select
          value={action.type}
          aria-label="Action du raccourci"
          onChange={(event) => {
            const type = event.target.value as DesktopShortcutAction["type"];
            if (type === "open-app") setAction({ type, appId: "projects" });
            else if (type === "open-url") setAction({ type, url: "https://", inSafari: false });
            else setAction({ type, url: "" });
          }}
          data-testid={`admin-desktop-shortcut-type-${shortcut.id}`}
        >
          <option value="open-app">Ouvrir une application</option>
          <option value="open-url">Ouvrir un lien</option>
          <option value="open-file">Ouvrir un fichier</option>
        </Select>
        <IconPicker
          value={shortcut.iconUrl}
          onChange={(iconUrl) => onChange({ ...shortcut, iconUrl })}
          label={shortcut.label || "raccourci"}
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onRemove}
          aria-label={`Supprimer le raccourci ${shortcut.label}`}
          className="ml-auto"
        >
          <Trash2 size={14} />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {action.type === "open-app" && (
          <Select
            value={action.appId}
            aria-label="Application à ouvrir"
            onChange={(event) => setAction({ type: "open-app", appId: event.target.value })}
          >
            {apps
              .filter((app) => app.id !== "preview")
              .map((app) => (
                <option key={app.id} value={app.id}>
                  {app.title}
                </option>
              ))}
          </Select>
        )}
        {action.type === "open-url" && (
          <>
            <Input
              type="url"
              value={action.url}
              onChange={(event) => setAction({ ...action, url: event.target.value })}
              aria-label="Adresse https"
              className="min-w-[220px] flex-1"
              data-testid={`admin-desktop-shortcut-url-${shortcut.id}`}
            />
            <label className="flex items-center gap-1.5 text-[12.5px] text-white/80">
              <input
                type="checkbox"
                checked={action.inSafari}
                onChange={(event) => setAction({ ...action, inSafari: event.target.checked })}
                className="accent-mac-accent"
              />
              Dans Safari
            </label>
          </>
        )}
        {action.type === "open-file" && (
          <FileField
            value={action.url}
            onChange={(url) => setAction({ type: "open-file", url })}
            testId={`admin-desktop-shortcut-file-${shortcut.id}`}
          />
        )}
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-[#ff8a84]">
          {error}
        </p>
      )}
    </li>
  );
}

/** Admin > Bureau (API v1.7 §6 bis) : position, masquage, libellé et icône des éléments, raccourcis. */
export function DesktopAdmin() {
  const settings = useSettingsStore((s) => s.settings);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const saved = settings.desktop;

  const initialOverrides = useMemo(
    () => Object.fromEntries(saved.items.map(({ id, ...rest }) => [id, rest])) as Record<string, Override>,
    [saved.items],
  );
  const [overrides, setOverrides] = useState<Record<string, Override>>(initialOverrides);
  const [shortcuts, setShortcuts] = useState<DesktopShortcut[]>(saved.shortcuts);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // Réglages rechargés (autre onglet, enregistrement) : on repart de l'état serveur.
  const [lastSaved, setLastSaved] = useState(saved);
  if (lastSaved !== saved) {
    setLastSaved(saved);
    setOverrides(initialOverrides);
    setShortcuts(saved.shortcuts);
  }

  const metas: DesktopItemMeta[] = [
    ...DESKTOP_ITEMS,
    ...shortcuts.map((s) => ({
      id: `shortcut:${s.id}`,
      kind: "icon" as const,
      label: s.label || "Raccourci",
      customizable: false,
    })),
  ];
  const photoSide = PHOTO_WIDGET_SIZES[settings.photoWidget.size] ?? PHOTO_WIDGET_SIZES.medium;
  const previewItems = buildPreviewItems(metas, photoSide);

  const get = (id: string) => overrides[id] ?? DEFAULT_OVERRIDE;
  const patch = (id: string, value: Partial<Override>) =>
    setOverrides((all) => ({ ...all, [id]: { ...(all[id] ?? DEFAULT_OVERRIDE), ...value } }));
  const reset = (id: string) => setOverrides((all) => ({ ...all, [id]: DEFAULT_OVERRIDE }));

  const dirty =
    JSON.stringify(shortcuts) !== JSON.stringify(saved.shortcuts) ||
    metas.some((m) => JSON.stringify(get(m.id)) !== JSON.stringify(initialOverrides[m.id] ?? DEFAULT_OVERRIDE));

  const validate = (): Record<string, string> => {
    const result: Record<string, string> = {};
    for (const meta of DESKTOP_ITEMS) {
      const label = get(meta.id).label;
      if (label !== null && (label.trim().length < 1 || label.trim().length > 40))
        result[meta.id] = "Libellé : 1 à 40 caractères.";
    }
    for (const s of shortcuts) {
      const key = `shortcut:${s.id}`;
      if (!s.label.trim() || s.label.trim().length > 40) result[key] = "Libellé : 1 à 40 caractères.";
      else if (s.action.type === "open-url" && !/^https:\/\/\S+$/.test(s.action.url))
        result[key] = "Adresse https:// requise.";
      else if (s.action.type === "open-file" && !FILE_RE.test(s.action.url))
        result[key] = "Fichier requis : importez-le ou saisissez /uploads/…, /assets/… ou https://…";
    }
    return result;
  };

  const save = async () => {
    const local = validate();
    setErrors(local);
    if (Object.keys(local).length) {
      toast.error("Réglages du bureau incomplets", "Corrigez les champs signalés.");
      return;
    }
    const shortcutIds = new Set(shortcuts.map((s) => `shortcut:${s.id}`));
    const items: DesktopItemPatch[] = [];
    for (const meta of metas) {
      const next = get(meta.id);
      const before = initialOverrides[meta.id];
      if (JSON.stringify(next) === JSON.stringify(before ?? DEFAULT_OVERRIDE)) continue;
      if (isDefault(next)) {
        if (before) items.push({ id: meta.id, reset: true });
      } else {
        items.push({ id: meta.id, ...next, label: next.label?.trim() || null });
      }
    }
    // Surcharges de raccourcis supprimés : le serveur les retire avec la liste (API §6 bis).
    const body = {
      desktop: {
        items: items.filter((i) => !i.id.startsWith("shortcut:") || shortcutIds.has(i.id)),
        shortcuts: shortcuts.map((s) => ({ ...s, label: s.label.trim() })),
      },
    };
    setSaving(true);
    try {
      setSettings(await updateSettings(body));
      toast.success("Bureau enregistré", "Les visiteurs voient la nouvelle disposition.");
    } catch (err) {
      const error = toApiError(err);
      toast.error("Enregistrement impossible", error.details?.[0]?.message ?? error.message);
    } finally {
      setSaving(false);
    }
  };

  const addShortcut = () => {
    const id = newShortcutId(
      "raccourci",
      shortcuts.map((s) => s.id),
    );
    setShortcuts((list) => [
      ...list,
      { id, label: "Nouveau raccourci", iconUrl: null, action: { type: "open-url", url: "https://", inSafari: false } },
    ]);
  };

  return (
    <AppScroll label="Bureau">
      <div className="pb-16" data-testid="admin-section-bureau">
        <SectionHeader
          title="Bureau"
          subtitle="Disposition par défaut vue par les visiteurs. Ils peuvent déplacer les éléments, mais rien n'est conservé après un rechargement."
          actions={
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                icon={<RotateCcw size={13} />}
                onClick={() => {
                  setOverrides(Object.fromEntries(metas.map((m) => [m.id, DEFAULT_OVERRIDE])));
                }}
              >
                Tout par défaut
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={saving}
                disabled={!dirty}
                onClick={() => void save()}
                data-testid="desktop-save"
              >
                Enregistrer
              </Button>
            </>
          }
        />
        <div className="grid gap-6 px-6">
          <section aria-labelledby="desk-preview">
            <h2 id="desk-preview" className="mb-2 text-[13px] font-semibold text-white">
              Aperçu
            </h2>
            <Preview
              items={previewItems}
              overrides={overrides}
              wallpaper={settings.wallpaperMode === "image" ? settings.wallpaperImageUrl : null}
              onMove={(id, pos) => patch(id, pos)}
            />
            <p className="mt-2 text-[12px] text-white/55">
              Glissez un élément (ou flèches, Maj pour aller plus vite). Contour pointillé = position par défaut. Sur
              mobile, les positions sont ignorées.
            </p>
          </section>

          <section aria-labelledby="desk-items">
            <h2 id="desk-items" className="mb-2 text-[13px] font-semibold text-white">
              Éléments
            </h2>
            <ul className="flex flex-col gap-1.5">
              {DESKTOP_ITEMS.map((meta) => {
                const o = get(meta.id);
                const custom = o.x !== null && o.y !== null;
                return (
                  <li
                    key={meta.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2 hairline"
                    data-testid={`admin-desktop-item-${meta.id}`}
                  >
                    <span className="w-[150px] min-w-0 truncate text-[13px] font-medium text-white">
                      {meta.label}
                      <span className="block text-[11px] font-normal text-white/55">
                        {custom ? `${Math.round(o.x ?? 0)} %, ${Math.round(o.y ?? 0)} %` : "Position par défaut"}
                        {meta.requiresAuth ? " · admin connecté" : ""}
                      </span>
                    </span>
                    {meta.customizable && (
                      <>
                        <Input
                          value={o.label ?? ""}
                          placeholder={meta.label}
                          maxLength={40}
                          onChange={(event) => patch(meta.id, { label: event.target.value || null })}
                          aria-label={`Libellé de ${meta.label}`}
                          className="w-[190px]"
                          data-testid={`admin-desktop-label-${meta.id}`}
                        />
                        <IconPicker
                          value={o.iconUrl}
                          onChange={(iconUrl) => patch(meta.id, { iconUrl })}
                          label={meta.label}
                        />
                      </>
                    )}
                    <Switch
                      label={`Masquer ${meta.label}`}
                      showLabel
                      checked={o.hidden}
                      onChange={(hidden) => patch(meta.id, { hidden })}
                      data-testid={`admin-desktop-hide-${meta.id}`}
                      className="ml-auto"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => reset(meta.id)}
                      disabled={isDefault(o)}
                      aria-label={`Rétablir ${meta.label} par défaut`}
                    >
                      <RotateCcw size={13} />
                    </Button>
                    {errors[meta.id] && (
                      <p role="alert" className="w-full text-[12px] text-[#ff8a84]">
                        {errors[meta.id]}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="desk-shortcuts">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 id="desk-shortcuts" className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                <Link2 size={14} aria-hidden="true" /> Raccourcis ({shortcuts.length}/30)
              </h2>
              <Button
                type="button"
                size="sm"
                icon={<Plus size={13} />}
                onClick={addShortcut}
                disabled={shortcuts.length >= 30}
                data-testid="desktop-shortcut-new"
              >
                Nouveau raccourci
              </Button>
            </div>
            {shortcuts.length === 0 ? (
              <p className="rounded-xl bg-white/[0.03] px-3 py-4 text-center text-[12.5px] text-white/55 hairline">
                Aucun raccourci. Ajoutez un lien, une application ou un fichier à poser sur le bureau.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {shortcuts.map((shortcut, index) => (
                  <ShortcutRow
                    key={shortcut.id}
                    shortcut={shortcut}
                    error={errors[`shortcut:${shortcut.id}`]}
                    onChange={(next) => setShortcuts((list) => list.map((s, i) => (i === index ? next : s)))}
                    onRemove={() => setShortcuts((list) => list.filter((_, i) => i !== index))}
                  />
                ))}
              </ul>
            )}
            {shortcuts.some((s) => !SHORTCUT_ID_RE.test(s.id)) && (
              <p role="alert" className="mt-2 text-[12px] text-[#ff8a84]">
                Identifiant de raccourci invalide.
              </p>
            )}
          </section>
        </div>
      </div>
    </AppScroll>
  );
}
