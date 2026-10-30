import { lazy, Suspense, useState } from "react";
import { newBlockId, type Block } from "@/api/blocks";
import { PostView } from "@/apps/blog/PostView";
import { clearBlocksDraft } from "../blocks/drafts";
import { validateBlocks } from "../blocks/convert";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Save } from "lucide-react";
import { createPost, updatePost } from "@/api/blog";
import type { Post, PostInput, PostStatus } from "@/api/types";
import { Button, Field, Input, SegmentedControl, Select, Textarea, cn } from "@/components/ui";
import { Markdown } from "@/components/ui/Markdown";
import { toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";
import { BackButton } from "../../shared/BackButton";
import { Toolbar } from "../../shared/Toolbar";
import { applyApiErrors } from "../formErrors";
import { ImageField } from "../ImageField";

// Tiptap et dnd-kit : chargés seulement à l'ouverture d'un article en blocs (chunk Admin dédié).
const BlockEditor = lazy(() => import("../blocks/BlockEditor"));

/** Conversion simple Markdown → blocs (passage d'un article existant au format blocs) : titres et paragraphes. */
function markdownToBlocks(markdown: string): Block[] {
  return markdown
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk): Block => {
      const heading = /^(#{2,4})\s+(.+)$/.exec(chunk);
      if (heading)
        return {
          id: newBlockId(),
          type: "heading",
          level: heading[1].length as 2 | 3 | 4,
          content: [{ text: heading[2] }],
        };
      return { id: newBlockId(), type: "paragraph", content: [{ text: chunk.replace(/^#\s+/, "") }] };
    });
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const toTags = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  ),
];

const schema = z.object({
  title: z.string().trim().min(1, "Le titre est obligatoire.").max(200, "200 caractères maximum."),
  slug: z
    .string()
    .trim()
    .max(120, "120 caractères maximum.")
    .refine((v) => v === "" || SLUG_RE.test(v), "Minuscules, chiffres et tirets uniquement."),
  excerpt: z.string().trim().max(300, "300 caractères maximum."),
  tagsText: z
    .string()
    .refine((v) => toTags(v).length <= 10, "10 tags maximum.")
    .refine((v) => toTags(v).every((t) => t.length <= 30), "Chaque tag : 30 caractères maximum."),
  coverImage: z
    .string()
    .trim()
    .max(500)
    .refine(
      (v) => v === "" || /^https?:\/\/\S+$/i.test(v) || v.startsWith("/"),
      "URL http(s) ou chemin commençant par « / ».",
    ),
  content: z.string().trim().max(100000, "100 000 caractères maximum."),
  status: z.enum(["draft", "published"]),
});

type FormValues = z.infer<typeof schema>;

const FIELD_MAP = {
  title: "title",
  slug: "slug",
  excerpt: "excerpt",
  tags: "tagsText",
  coverImage: "coverImage",
  content: "content",
  status: "status",
} as const;

type Mode = "write" | "split" | "preview";

export function PostEditor({ post, onDone, onCancel }: { post?: Post; onDone: () => void; onCancel: () => void }) {
  const [mode, setMode] = useState<Mode>("split");
  // v1.12 : format Markdown (défaut) ou blocs.
  const [format, setFormat] = useState<"markdown" | "blocks">(post?.format ?? "markdown");
  const [blocks, setBlocks] = useState<Block[]>(post?.blocks ?? []);
  const draftKey = `post-${post?.id ?? "new"}`;
  const blocksDirty =
    format !== (post?.format ?? "markdown") || JSON.stringify(blocks) !== JSON.stringify(post?.blocks ?? []);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: post?.title ?? "",
      slug: post?.slug ?? "",
      excerpt: post?.excerpt ?? "",
      tagsText: post?.tags.join(", ") ?? "",
      coverImage: post?.coverImage ?? "",
      content: post?.content ?? "",
      status: post?.status ?? "draft",
    },
  });
  const content = watch("content");

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    if (format === "markdown" && !values.content.trim()) {
      setError("content", { message: "Le contenu est obligatoire." });
      return;
    }
    if (format === "blocks") {
      const problem = blocks.length === 0 ? "Ajoutez au moins un bloc." : validateBlocks(blocks);
      if (problem) {
        setFormError(problem);
        return;
      }
    }
    const input: PostInput = {
      title: values.title,
      excerpt: values.excerpt || null,
      content: format === "markdown" ? values.content : "",
      format,
      blocks: format === "blocks" ? blocks : null,
      coverImage: values.coverImage || null,
      tags: toTags(values.tagsText),
      status: values.status as PostStatus,
    };
    // Slug : envoyé seulement s'il est renseigné et, en édition, s'il a changé.
    if (values.slug && values.slug !== post?.slug) input.slug = values.slug;
    try {
      const saved = post ? await updatePost(post.id, input) : await createPost(input);
      clearBlocksDraft(draftKey);
      toast.success(
        post ? "Article enregistré" : "Article créé",
        saved.status === "published" ? "Publié" : "Brouillon",
      );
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
      data-testid="admin-post-editor"
      aria-label={post ? "Modifier l'article" : "Nouvel article"}
    >
      <Toolbar className="justify-between">
        <BackButton onClick={onCancel} label="Articles" />
        <div className="flex items-center gap-2">
          {formError && (
            <p role="alert" className="max-w-xs truncate text-[12.5px] text-[#ff8a84]" title={formError}>
              {formError}
            </p>
          )}
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select
                value={field.value}
                onChange={(e) => field.onChange(e.target.value)}
                aria-label="Statut"
                className="h-8 w-36"
                data-testid="post-status"
              >
                <option value="draft">Brouillon</option>
                <option value="published">Publié</option>
              </Select>
            )}
          />
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={post && !isDirty && !blocksDirty}
            icon={<Save size={14} />}
            data-testid="admin-post-save"
          >
            Enregistrer
          </Button>
        </div>
      </Toolbar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4 px-6 pt-5 pb-4 md:grid-cols-2">
          <Field label="Titre" error={errors.title?.message} className="md:col-span-2">
            {(props) => (
              <Input
                {...props}
                {...register("title")}
                className="h-10 text-[16px] font-semibold"
                data-testid="post-title-input"
              />
            )}
          </Field>
          <Field label="Slug (URL)" error={errors.slug?.message} hint="Vide = généré depuis le titre.">
            {(props) => <Input {...props} {...register("slug")} data-testid="post-slug" />}
          </Field>
          <Field label="Tags" error={errors.tagsText?.message} hint="Séparés par des virgules.">
            {(props) => (
              <Input {...props} {...register("tagsText")} placeholder="react, node" data-testid="post-tags" />
            )}
          </Field>
          <Field
            label="Extrait"
            error={errors.excerpt?.message}
            hint="Vide = généré depuis le contenu."
            className="md:col-span-2"
          >
            {(props) => (
              <Textarea {...props} {...register("excerpt")} rows={2} className="min-h-0" data-testid="post-excerpt" />
            )}
          </Field>
          <div className="md:col-span-2">
            <Controller
              control={control}
              name="coverImage"
              render={({ field }) => (
                <ImageField
                  label="Image de couverture"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.coverImage?.message}
                  testId="post-cover"
                />
              )}
            />
          </div>
        </div>
        <div className="px-6 pb-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl<"markdown" | "blocks">
              label="Format du contenu"
              value={format}
              onChange={(next) => {
                if (next === "blocks" && blocks.length === 0 && content.trim()) setBlocks(markdownToBlocks(content));
                setFormat(next);
              }}
              options={[
                { value: "markdown", label: "Markdown", testId: "post-format-markdown" },
                { value: "blocks", label: "Blocs", testId: "post-format-blocks" },
              ]}
            />
            {format === "markdown" && (
              <SegmentedControl<Mode>
                label="Mode d'affichage de l'éditeur"
                value={mode}
                onChange={setMode}
                options={[
                  { value: "write", label: "Écrire" },
                  { value: "split", label: "Côte à côte" },
                  { value: "preview", label: "Aperçu" },
                ]}
              />
            )}
          </div>
          {format === "blocks" ? (
            <Suspense fallback={<div className="min-h-[420px] rounded-[10px] bg-black/20" />}>
              <BlockEditor
                value={blocks}
                onChange={setBlocks}
                draftKey={draftKey}
                renderPreview={(current) => (
                  <div className="relative h-[70vh]">
                    <PostView
                      slug={post?.slug ?? "apercu"}
                      preview={{
                        id: post?.id ?? 0,
                        slug: post?.slug ?? "apercu",
                        title: watch("title") || "Sans titre",
                        excerpt: watch("excerpt"),
                        coverImage: watch("coverImage") || null,
                        tags: toTags(watch("tagsText")),
                        status: watch("status") as PostStatus,
                        publishedAt: post?.publishedAt ?? null,
                        readingTime: Math.max(1, Math.round(JSON.stringify(current).length / 1500)),
                        createdAt: post?.createdAt ?? new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                        imageVariants: post?.imageVariants,
                        content: "",
                        format: "blocks",
                        blocks: current,
                      }}
                    />
                  </div>
                )}
              />
            </Suspense>
          ) : (
            <>
              <div className={cn("grid min-h-[360px] gap-3", mode === "split" && "md:grid-cols-2")}>
                {mode !== "preview" && (
                  <Textarea
                    {...register("content")}
                    aria-label="Contenu de l'article"
                    aria-invalid={errors.content ? true : undefined}
                    className="min-h-[360px] font-mono text-[12.5px] leading-relaxed"
                    data-testid="post-content"
                  />
                )}
                {mode !== "write" && (
                  <div
                    className="min-h-[360px] overflow-y-auto rounded-lg bg-black/20 p-5 hairline"
                    data-testid="post-preview"
                  >
                    <Markdown>{content || "_L'aperçu s'affichera ici._"}</Markdown>
                  </div>
                )}
              </div>
              {errors.content && <p className="mt-1.5 text-[12px] text-[#ff8a84]">{errors.content.message}</p>}
            </>
          )}
        </div>
      </div>
    </form>
  );
}
