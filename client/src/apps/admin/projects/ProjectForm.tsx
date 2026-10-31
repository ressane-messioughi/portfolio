import { lazy, Suspense, useState } from "react";
import type { Block } from "@/api/blocks";
import { BlockRenderer } from "@/components/blocks/BlockRenderer";
import { validateBlocks } from "../blocks/convert";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Save } from "lucide-react";
import { createProject, updateProject } from "@/api/projects";
import type { Project, ProjectInput } from "@/api/types";
import { Button, Field, Input, SegmentedControl, Switch, Textarea } from "@/components/ui";
import { Markdown } from "@/components/ui/Markdown";
import { toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { BackButton } from "../../shared/BackButton";
import { Toolbar } from "../../shared/Toolbar";
import { applyApiErrors } from "../formErrors";
import { GalleryField, ImageField } from "../ImageField";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isUrlOrPath = (v: string) => v === "" || /^https?:\/\/\S+$/i.test(v) || v.startsWith("/");
const isHttpUrl = (v: string) => v === "" || /^https?:\/\/\S+$/i.test(v);
const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
const list = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

const schema = z.object({
  title: z.string().trim().min(1, "Le titre est obligatoire.").max(150, "150 caractères maximum."),
  slug: z
    .string()
    .trim()
    .max(120, "120 caractères maximum.")
    .refine((v) => v === "" || SLUG_RE.test(v), "Minuscules, chiffres et tirets uniquement (ex. mon-projet)."),
  year: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1990 && Number(v) <= 2100),
      "Année entre 1990 et 2100.",
    ),
  tagline: z.string().trim().max(200, "200 caractères maximum."),
  description: z.string().max(20000, "20 000 caractères maximum."),
  highlightsText: z
    .string()
    .refine((v) => lines(v).length <= 12, "12 points clés maximum.")
    .refine((v) => lines(v).every((l) => l.length <= 200), "Chaque point clé : 200 caractères maximum."),
  stackText: z
    .string()
    .refine((v) => list(v).length <= 20, "20 technologies maximum.")
    .refine((v) => list(v).every((s) => s.length <= 40), "Chaque technologie : 40 caractères maximum."),
  coverImage: z.string().trim().max(500).refine(isUrlOrPath, "URL http(s) ou chemin commençant par « / »."),
  gallery: z.array(z.string()).max(12, "12 images maximum."),
  demoUrl: z.string().trim().max(500).refine(isHttpUrl, "URL http(s) invalide."),
  repoUrl: z.string().trim().max(500).refine(isHttpUrl, "URL http(s) invalide."),
  featured: z.boolean(),
  published: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

function toFormValues(project?: Project): FormValues {
  return {
    title: project?.title ?? "",
    slug: project?.slug ?? "",
    year: project?.year ? String(project.year) : "",
    tagline: project?.tagline ?? "",
    description: project?.description ?? "",
    highlightsText: project?.highlights.join("\n") ?? "",
    stackText: project?.stack.join(", ") ?? "",
    coverImage: project?.coverImage ?? "",
    gallery: project?.gallery ?? [],
    demoUrl: project?.demoUrl ?? "",
    repoUrl: project?.repoUrl ?? "",
    featured: project?.featured ?? false,
    published: project?.published ?? true,
  };
}

const BlockEditor = lazy(() => import("../blocks/BlockEditor"));

function toInput(values: FormValues, blocks: Block[]): ProjectInput {
  return {
    title: values.title,
    ...(values.slug ? { slug: values.slug } : {}),
    year: values.year ? Number(values.year) : null,
    tagline: values.tagline,
    description: values.description,
    blocks: blocks.length > 0 ? blocks : null,
    highlights: lines(values.highlightsText),
    stack: list(values.stackText),
    coverImage: values.coverImage || null,
    gallery: values.gallery,
    demoUrl: values.demoUrl || null,
    repoUrl: values.repoUrl || null,
    featured: values.featured,
    published: values.published,
  };
}

const FIELD_MAP = {
  title: "title",
  slug: "slug",
  year: "year",
  tagline: "tagline",
  description: "description",
  highlights: "highlightsText",
  stack: "stackText",
  coverImage: "coverImage",
  gallery: "gallery",
  demoUrl: "demoUrl",
  repoUrl: "repoUrl",
} as const;

export function ProjectForm({
  project,
  onDone,
  onCancel,
}: {
  project?: Project;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [descriptionMode, setDescriptionMode] = useState<"write" | "preview">("write");
  // v1.13 : page riche du projet (éditeur de blocs de l'ex-app Pages, comme le Blog).
  const [blocks, setBlocks] = useState<Block[]>(project?.blocks ?? []);
  const [richOpen, setRichOpen] = useState((project?.blocks?.length ?? 0) > 0);
  const blocksDirty = JSON.stringify(blocks) !== JSON.stringify(project?.blocks ?? []);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: toFormValues(project) });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const problem = blocks.length > 0 ? validateBlocks(blocks) : null;
    if (problem) {
      setFormError(problem);
      return;
    }
    try {
      // PUT = remplacement complet : on envoie toujours l'objet entier.
      const input = toInput(values, blocks);
      const saved = project ? await updateProject(project.id, input) : await createProject(input);
      toast.success(project ? "Projet enregistré" : "Projet créé", saved.title);
      onDone();
    } catch (err) {
      const error = toApiError(err);
      if (!applyApiErrors(error, setError, FIELD_MAP)) setFormError(error.message);
    }
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex h-full flex-col"
      data-testid="admin-project-form"
      aria-label={project ? "Modifier le projet" : "Nouveau projet"}
    >
      <Toolbar className="justify-between">
        <BackButton onClick={onCancel} label="Projets" />
        <div className="flex items-center gap-2">
          {formError && (
            <p role="alert" className="max-w-xs truncate text-[12.5px] text-[#ff8a84]" title={formError}>
              {formError}
            </p>
          )}
          <Button onClick={onCancel}>Annuler</Button>
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={project && !isDirty && !blocksDirty}
            icon={<Save size={14} />}
            data-testid="admin-project-save"
          >
            {project ? "Enregistrer" : "Créer le projet"}
          </Button>
        </div>
      </Toolbar>
      <div className="relative min-h-0 flex-1">
        <AppScroll>
          <div className="mx-auto grid max-w-4xl gap-5 px-6 pt-5 pb-16 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="flex flex-col gap-4">
              <Field label="Titre" error={errors.title?.message}>
                {(props) => <Input {...props} {...register("title")} data-testid="project-title" />}
              </Field>
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <Field
                  label="Slug (URL)"
                  error={errors.slug?.message}
                  hint={project ? "Laisser tel quel pour conserver le lien." : "Vide = généré depuis le titre."}
                >
                  {(props) => (
                    <Input {...props} {...register("slug")} placeholder="mon-projet" data-testid="project-slug" />
                  )}
                </Field>
                <Field label="Année" error={errors.year?.message}>
                  {(props) => (
                    <Input
                      {...props}
                      {...register("year")}
                      inputMode="numeric"
                      placeholder="2026"
                      data-testid="project-year"
                    />
                  )}
                </Field>
              </div>
              <Field label="Accroche" error={errors.tagline?.message}>
                {(props) => (
                  <Input
                    {...props}
                    {...register("tagline")}
                    placeholder="Une phrase courte"
                    data-testid="project-tagline"
                  />
                )}
              </Field>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-medium text-white/70">Description (Markdown)</span>
                  <SegmentedControl
                    label="Mode d'édition de la description"
                    value={descriptionMode}
                    onChange={setDescriptionMode}
                    options={[
                      { value: "write", label: "Écrire" },
                      { value: "preview", label: "Aperçu" },
                    ]}
                  />
                </div>
                {descriptionMode === "write" ? (
                  <Textarea
                    {...register("description")}
                    rows={9}
                    aria-label="Description"
                    aria-invalid={errors.description ? true : undefined}
                    className="font-mono text-[12.5px]"
                    data-testid="project-description"
                  />
                ) : (
                  <div className="min-h-[200px] rounded-lg bg-black/20 p-4 hairline">
                    <Markdown size="sm">{watch("description") || "_Aucune description._"}</Markdown>
                  </div>
                )}
                {errors.description && <p className="text-[12px] text-[#ff8a84]">{errors.description.message}</p>}
              </div>
              <section className="flex flex-col gap-1.5" aria-label="Page du projet en blocs">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-medium text-white/70">
                    Page du projet (blocs) <span className="font-normal text-white/45">· facultatif</span>
                  </span>
                  <Button size="sm" variant="ghost" onClick={() => setRichOpen((o) => !o)} data-testid="project-blocks-toggle">
                    {richOpen ? "Masquer l'éditeur" : blocks.length ? `Modifier (${blocks.length} blocs)` : "Créer une page riche"}
                  </Button>
                </div>
                <p className="text-[11.5px] text-white/50">
                  Titres, textes, images, vidéos, colonnes, fonds… : affichée sous la description dans l'app Projets.
                </p>
                {richOpen && (
                  <Suspense fallback={<div className="min-h-[420px] rounded-[10px] bg-black/20" />}>
                    <BlockEditor
                      value={blocks}
                      onChange={setBlocks}
                      draftKey={`project-${project?.id ?? "new"}`}
                      renderPreview={(current) => (
                        <div className="max-h-[70vh] overflow-y-auto rounded-[10px] bg-mac-window p-6">
                          <BlockRenderer blocks={current} variants={project?.imageVariants} title={watch("title")} />
                        </div>
                      )}
                    />
                  </Suspense>
                )}
              </section>
              <Field label="Points clés" error={errors.highlightsText?.message} hint="Un point par ligne (12 maximum).">
                {(props) => (
                  <Textarea {...props} {...register("highlightsText")} rows={4} data-testid="project-highlights" />
                )}
              </Field>
              <Field
                label="Technologies"
                error={errors.stackText?.message}
                hint="Séparées par des virgules (ex. React, Node.js, SQLite)."
              >
                {(props) => <Input {...props} {...register("stackText")} data-testid="project-stack" />}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Démo (URL)" error={errors.demoUrl?.message}>
                  {(props) => (
                    <Input {...props} {...register("demoUrl")} placeholder="https://" data-testid="project-demo" />
                  )}
                </Field>
                <Field label="Code source (URL)" error={errors.repoUrl?.message}>
                  {(props) => (
                    <Input
                      {...props}
                      {...register("repoUrl")}
                      placeholder="https://github.com/…"
                      data-testid="project-repo"
                    />
                  )}
                </Field>
              </div>
            </div>

            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3 rounded-xl bg-white/[0.04] p-4 hairline">
                <Controller
                  control={control}
                  name="published"
                  render={({ field }) => (
                    <Switch
                      label="Publié"
                      showLabel
                      checked={field.value}
                      onChange={field.onChange}
                      data-testid="project-published"
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="featured"
                  render={({ field }) => (
                    <Switch
                      label="Mis en avant"
                      showLabel
                      checked={field.value}
                      onChange={field.onChange}
                      data-testid="project-featured"
                    />
                  )}
                />
              </div>
              <Controller
                control={control}
                name="coverImage"
                render={({ field }) => (
                  <ImageField
                    label="Image de couverture"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.coverImage?.message}
                    testId="project-cover"
                  />
                )}
              />
              <Controller
                control={control}
                name="gallery"
                render={({ field }) => (
                  <GalleryField
                    label="Galerie"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.gallery?.message}
                    testId="project-gallery"
                  />
                )}
              />
            </div>
          </div>
        </AppScroll>
      </div>
    </form>
  );
}
