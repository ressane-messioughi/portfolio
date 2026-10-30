import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { ComicEditor, type Comic, type ComicPage, type ComicSummary } from "@/apps/book";
import { COMICS_PATH, comicPath } from "@/apps/book/comics";
import { Button, ErrorState, Field, Input, LoadingState, Select, Switch, Textarea } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { apiFetch, apiUpload, toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { ImageField } from "../ImageField";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";

type ComicInput = {
  title: string;
  slug?: string;
  description: string | null;
  coverUrl: string | null;
  status: "draft" | "published";
  readingDirection: "ltr" | "rtl";
  pages: ComicPage[];
};

/** Sélecteur de fichier image → upload → chemin `/uploads/…` (cases de l'éditeur de planches). */
function pickImage(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp,image/gif,image/avif";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        resolve((await apiUpload(file)).url);
      } catch (err) {
        toast.error("Téléversement impossible", toApiError(err).message);
        resolve(null);
      }
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

function ComicForm({ slug, onBack }: { slug: string; onBack: () => void }) {
  const { data, loading, error, refetch } = useFetch<Comic>(comicPath(slug));
  if (loading && !data) return <LoadingState />;
  if (error || !data) return error ? <ErrorState error={error} onRetry={refetch} /> : null;
  return <ComicFormLoaded key={data.id} comic={data} onBack={onBack} />;
}

function ComicFormLoaded({ comic, onBack }: { comic: Comic; onBack: () => void }) {
  const [draft, setDraft] = useState<ComicInput>({
    title: comic.title,
    slug: comic.slug,
    description: comic.description,
    coverUrl: comic.coverUrl,
    status: comic.status,
    readingDirection: comic.readingDirection,
    pages: comic.pages,
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      await apiFetch<Comic>(`${COMICS_PATH}/${comic.id}`, { method: "PATCH", body: draft });
      toast.success("Album enregistré");
    } catch (err) {
      const e = toApiError(err);
      if (e.details?.length) setErrors(Object.fromEntries(e.details.map((d) => [d.path, d.message])));
      toast.error("Enregistrement impossible", e.details?.[0]?.message ?? e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <AppScroll>
      <div className="pb-12" data-testid="book-admin-editor">
        <SectionHeader
          title={draft.title || "Album"}
          subtitle={
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-0.5 text-mac-blue hover:underline"
            >
              <ChevronLeft size={13} /> Tous les albums
            </button>
          }
          actions={
            <Button
              size="sm"
              variant="primary"
              disabled={saving || !draft.title.trim()}
              onClick={() => void save()}
              data-testid="book-admin-save"
            >
              Enregistrer
            </Button>
          }
        />
        <div className="grid gap-3 px-6 sm:grid-cols-2">
          <Field label="Titre" error={errors.title}>
            {(field) => (
              <Input
                {...field}
                value={draft.title}
                maxLength={200}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            )}
          </Field>
          <Field label="Slug" error={errors.slug}>
            {(field) => (
              <Input
                {...field}
                value={draft.slug ?? ""}
                maxLength={120}
                onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
              />
            )}
          </Field>
          <Field label="Description" error={errors.description} className="sm:col-span-2">
            {(field) => (
              <Textarea
                {...field}
                value={draft.description ?? ""}
                maxLength={500}
                onChange={(e) => setDraft({ ...draft, description: e.target.value || null })}
              />
            )}
          </Field>
          <ImageField
            label="Couverture"
            value={draft.coverUrl ?? ""}
            onChange={(coverUrl) => setDraft({ ...draft, coverUrl: coverUrl || null })}
            error={errors.coverUrl}
          />
          <div className="flex flex-col gap-3">
            <Field label="Sens de lecture">
              {(field) => (
                <Select
                  {...field}
                  value={draft.readingDirection}
                  onChange={(e) => setDraft({ ...draft, readingDirection: e.target.value as "ltr" | "rtl" })}
                >
                  <option value="ltr">De gauche à droite</option>
                  <option value="rtl">De droite à gauche (manga)</option>
                </Select>
              )}
            </Field>
            <Switch
              label="Publié"
              showLabel
              checked={draft.status === "published"}
              onChange={(on) => setDraft({ ...draft, status: on ? "published" : "draft" })}
            />
          </div>
        </div>
        <div className="mt-5 px-6">
          {errors.pages && <p className="mb-2 text-[12px] text-[#ff9f9a]">{errors.pages}</p>}
          <ComicEditor
            pages={draft.pages}
            onChange={(pages) => setDraft({ ...draft, pages })}
            readingDirection={draft.readingDirection}
            title={draft.title}
            imageVariants={comic.imageVariants}
            onPickImage={pickImage}
          />
        </div>
      </div>
    </AppScroll>
  );
}

/** Admin > Livre (v1.12) : albums de bande dessinée, ordre, publication ; éditeur de planches de l'app Livre. */
export function BookAdmin({ route, navigate }: { route: string[]; navigate: (next: string[]) => void }) {
  const list = useAdminList<ComicSummary>(COMICS_PATH, {});
  const comics = [...list.items].sort((a, b) => a.order - b.order);
  const [title, setTitle] = useState("");
  if (route[0]) return <ComicForm slug={route[0]} onBack={() => navigate([])} />;

  const move = (index: number, delta: -1 | 1) => {
    const ids = comics.map((c) => c.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void list.run(() => apiFetch(`${COMICS_PATH}/order`, { method: "PUT", body: { ids } }));
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[720px] pb-12" data-testid="book-admin">
        <SectionHeader title="Livre" subtitle="Bandes dessinées : albums, planches, cases et bulles." />
        <div className="px-6">
          <SettingsGroup title="Nouvel album">
            <form
              className="flex gap-2 p-3"
              onSubmit={async (event) => {
                event.preventDefault();
                const created = await list.run(
                  () =>
                    apiFetch<Comic>(COMICS_PATH, {
                      method: "POST",
                      body: { title: title.trim(), status: "draft", readingDirection: "ltr", pages: [] },
                    }),
                  "Album créé",
                );
                if (created) {
                  setTitle("");
                  navigate([created.slug]);
                }
              }}
            >
              <Input
                value={title}
                maxLength={200}
                placeholder="Titre de l'album"
                aria-label="Titre de l'album"
                onChange={(e) => setTitle(e.target.value)}
                data-testid="book-admin-new-title"
              />
              <Button
                type="submit"
                size="sm"
                variant="primary"
                icon={<Plus size={13} />}
                disabled={!title.trim() || list.busy}
                data-testid="book-admin-create"
              >
                Créer
              </Button>
            </form>
          </SettingsGroup>
          {list.loading && list.items.length === 0 && <LoadingState />}
          {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
          <SettingsGroup title={`Albums (${comics.length}/30)`} testId="book-admin-list">
            {comics.length === 0 && !list.loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucun album.</p>
            )}
            {comics.map((comic, index) => (
              <SettingsRow
                key={comic.id}
                label={comic.title}
                description={`${comic.pageCount} page${comic.pageCount > 1 ? "s" : ""} · ${comic.status === "published" ? "Publié" : "Brouillon"}`}
              >
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<ArrowUp size={12} />}
                  aria-label="Monter"
                  disabled={index === 0 || list.busy}
                  onClick={() => move(index, -1)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<ArrowDown size={12} />}
                  aria-label="Descendre"
                  disabled={index === comics.length - 1 || list.busy}
                  onClick={() => move(index, 1)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Pencil size={12} />}
                  aria-label={`Modifier ${comic.title}`}
                  onClick={() => navigate([comic.slug])}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={12} />}
                  aria-label={`Supprimer ${comic.title}`}
                  disabled={list.busy}
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: `Supprimer « ${comic.title} » ?`,
                        confirmLabel: "Supprimer",
                        danger: true,
                      })
                    )
                      await list.run(
                        () => apiFetch(`${COMICS_PATH}/${comic.id}`, { method: "DELETE" }),
                        "Album supprimé",
                      );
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
