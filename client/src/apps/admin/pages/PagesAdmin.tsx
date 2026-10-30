import { lazy, Suspense, useState } from "react";
import { ExternalLink, Pencil, Plus, Save, Trash2 } from "lucide-react";
import type { Block } from "@/api/blocks";
import { createBlock } from "../blocks/convert";
import { createPage, deletePage, PAGES_PATH, updatePage, type Page, type PageInput } from "@/api/v112";
import { PageView } from "@/apps/pages/PagesApp";
import { Badge, Button, ErrorState, Field, Input, LoadingState, Select, Switch, Textarea } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";
import { AppScroll } from "../../shared/AppScroll";
import { BackButton } from "../../shared/BackButton";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { Toolbar } from "../../shared/Toolbar";
import { clearBlocksDraft } from "../blocks/drafts";
import { validateBlocks } from "../blocks/convert";
import { ImageField } from "../ImageField";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";

const BlockEditor = lazy(() => import("../blocks/BlockEditor"));
const MAX_PAGES = 50;

type Draft = Required<Omit<PageInput, "publishedAt" | "slug">> & { slug: string };

function PageEditor({ page, onDone, onCancel }: { page?: Page; onDone: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>({
    title: page?.title ?? "",
    slug: page?.slug ?? "",
    description: page?.description ?? null,
    coverImage: page?.coverImage ?? null,
    blocks: page?.blocks ?? [createBlock("paragraph")],
    status: page?.status ?? "draft",
    showInDock: page?.showInDock ?? false,
    icon: page?.icon ?? null,
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const draftKey = `page-${page?.id ?? "new"}`;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    const problem = validateBlocks(draft.blocks);
    if (problem) return toast.error("Enregistrement impossible", problem);
    setSaving(true);
    setErrors({});
    const input: PageInput = {
      title: draft.title.trim(),
      description: draft.description?.trim() || null,
      coverImage: draft.coverImage,
      blocks: draft.blocks,
      status: draft.status,
      showInDock: draft.showInDock,
      icon: draft.icon,
      ...(draft.slug.trim() && draft.slug !== page?.slug ? { slug: draft.slug.trim() } : {}),
    };
    try {
      const saved = page ? await updatePage(page.id, input) : await createPage(input);
      clearBlocksDraft(draftKey);
      toast.success(page ? "Page enregistrée" : "Page créée", saved.status === "published" ? "Publiée" : "Brouillon");
      onDone();
    } catch (err) {
      const error = toApiError(err);
      if (error.details?.length) setErrors(Object.fromEntries(error.details.map((d) => [d.path, d.message])));
      toast.error("Enregistrement impossible", error.details?.[0]?.message ?? error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col" data-testid="admin-page-editor">
      <Toolbar className="justify-between">
        <BackButton onClick={onCancel} label="Pages" />
        <div className="flex items-center gap-2">
          <Select
            value={draft.status}
            aria-label="Statut"
            className="h-8 w-36"
            data-testid="page-status"
            onChange={(e) => set({ status: e.target.value as "draft" | "published" })}
          >
            <option value="draft">Brouillon</option>
            <option value="published">Publiée</option>
          </Select>
          <Button
            variant="primary"
            icon={<Save size={14} />}
            loading={saving}
            disabled={!draft.title.trim()}
            onClick={() => void save()}
            data-testid="page-save"
          >
            Enregistrer
          </Button>
        </div>
      </Toolbar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4 px-6 pt-5 pb-4 md:grid-cols-2">
          <Field label="Titre" error={errors.title} className="md:col-span-2">
            {(field) => (
              <Input
                {...field}
                value={draft.title}
                maxLength={200}
                className="h-10 text-[16px] font-semibold"
                onChange={(e) => set({ title: e.target.value })}
                data-testid="page-title-input"
              />
            )}
          </Field>
          <Field label="Slug (URL #/page/…)" error={errors.slug} hint="Vide = généré depuis le titre.">
            {(field) => (
              <Input
                {...field}
                value={draft.slug}
                maxLength={120}
                onChange={(e) => set({ slug: e.target.value })}
                data-testid="page-slug"
              />
            )}
          </Field>
          <div className="flex items-end gap-4 pb-1">
            <Switch
              label="Dans le dossier Applications"
              showLabel
              checked={draft.showInDock}
              onChange={(showInDock) => set({ showInDock })}
              data-testid="page-show-in-dock"
            />
          </div>
          <Field label="Description" error={errors.description} className="md:col-span-2">
            {(field) => (
              <Textarea
                {...field}
                rows={2}
                className="min-h-0"
                value={draft.description ?? ""}
                maxLength={300}
                onChange={(e) => set({ description: e.target.value })}
              />
            )}
          </Field>
          <ImageField
            label="Couverture"
            value={draft.coverImage ?? ""}
            onChange={(v) => set({ coverImage: v || null })}
            error={errors.coverImage}
            testId="page-cover"
          />
          <ImageField
            label="Icône (dossier Applications)"
            value={draft.icon ?? ""}
            onChange={(v) => set({ icon: v || null })}
            error={errors.icon}
            testId="page-icon"
          />
        </div>
        <div className="px-6 pb-8">
          {errors.blocks && <p className="mb-2 text-[12px] text-[#ff8a84]">{errors.blocks}</p>}
          <Suspense fallback={<div className="min-h-[420px] rounded-[10px] bg-black/20" />}>
            <BlockEditor
              value={draft.blocks}
              onChange={(blocks: Block[]) => set({ blocks })}
              draftKey={draftKey}
              renderPreview={(blocks) => (
                <div className="relative h-[70vh]">
                  <AppScroll label="Aperçu">
                    <PageView
                      page={{
                        id: page?.id ?? 0,
                        slug: draft.slug || "apercu",
                        title: draft.title || "Sans titre",
                        description: draft.description,
                        coverImage: draft.coverImage,
                        blocks,
                        status: draft.status,
                        showInDock: draft.showInDock,
                        icon: draft.icon,
                        publishedAt: page?.publishedAt ?? null,
                        createdAt: page?.createdAt ?? "",
                        updatedAt: "",
                        imageVariants: page?.imageVariants,
                      }}
                    />
                  </AppScroll>
                </div>
              )}
            />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

function PageEditorLoader({ slug, onDone, onCancel }: { slug: string; onDone: () => void; onCancel: () => void }) {
  const { data, loading, error, refetch } = useFetch<Page>(`${PAGES_PATH}/${encodeURIComponent(slug)}`);
  if (loading && !data) return <LoadingState />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  return <PageEditor key={data.id} page={data} onDone={onDone} onCancel={onCancel} />;
}

/** Admin > Pages (v1.12, F69) : pages libres en blocs, brouillon / publication, icône du dossier Applications. */
export function PagesAdmin({ route, navigate }: { route: string[]; navigate: (next: string[]) => void }) {
  const list = useAdminList<Page>(PAGES_PATH, {});
  const open = useWindowsStore((s) => s.open);
  const done = () => {
    navigate([]);
    void list.refetch();
  };
  if (route[0] === "new") return <PageEditor onDone={done} onCancel={() => navigate([])} />;
  if (route[0]) return <PageEditorLoader slug={route[0]} onDone={done} onCancel={() => navigate([])} />;

  return (
    <AppScroll>
      <div className="mx-auto max-w-[720px] pb-12" data-testid="pages-admin">
        <SectionHeader
          title="Pages"
          subtitle="Pages libres composées de blocs, ouvertes dans l'app « Pages » (#/page/…)."
          actions={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus size={13} />}
              disabled={list.items.length >= MAX_PAGES}
              onClick={() => navigate(["new"])}
              data-testid="page-new"
            >
              Nouvelle page
            </Button>
          }
        />
        <div className="px-6">
          {list.loading && list.items.length === 0 && <LoadingState />}
          {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
          <SettingsGroup title={`Pages (${list.items.length}/${MAX_PAGES})`} testId="pages-admin-list">
            {list.items.length === 0 && !list.loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucune page.</p>
            )}
            {list.items.map((page) => (
              <SettingsRow
                key={page.id}
                label={
                  <span className="flex items-center gap-2">
                    <span className="truncate [unicode-bidi:isolate]">{page.title}</span>
                    {page.status === "draft" && <Badge tone="warning">Brouillon</Badge>}
                    {page.showInDock && <Badge>Applications</Badge>}
                  </span>
                }
                description={`#/page/${page.slug}`}
              >
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<ExternalLink size={12} />}
                  aria-label={`Ouvrir ${page.title}`}
                  disabled={page.status !== "published"}
                  onClick={() => open("pages", [page.slug])}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Pencil size={12} />}
                  aria-label={`Modifier ${page.title}`}
                  onClick={() => navigate([page.slug])}
                  data-testid={`page-edit-${page.slug}`}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={12} />}
                  aria-label={`Supprimer ${page.title}`}
                  disabled={list.busy}
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: `Supprimer « ${page.title} » ?`,
                        confirmLabel: "Supprimer",
                        danger: true,
                      })
                    )
                      await list.run(() => deletePage(page.id), "Page supprimée");
                  }}
                />
              </SettingsRow>
            ))}
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
