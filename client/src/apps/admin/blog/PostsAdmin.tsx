import { useState } from "react";
import { Eye, EyeOff, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { POSTS_PATH, deletePost, postPath, updatePost } from "@/api/blog";
import type { Paginated, Post, PostSummary } from "@/api/types";
import { Badge, Button, EmptyState, ErrorState, Input, LoadingState, SegmentedControl } from "@/components/ui";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { formatShortDate } from "../../shared/format";
import { SectionHeader } from "../SectionHeader";
import type { AdminSectionProps } from "../types";
import { PostEditor } from "./PostEditor";

type Filter = "all" | "published" | "draft";

function EditPost({ slug, onDone, onCancel }: { slug: string; onDone: () => void; onCancel: () => void }) {
  const { data, loading, error, refetch } = useFetch<Post>(postPath(slug));
  if (loading && !data) return <LoadingState />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;
  return <PostEditor key={data.id} post={data} onDone={onDone} onCancel={onCancel} />;
}

export function PostsAdmin({ route, navigate }: AdminSectionProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 350);
  const [busyId, setBusyId] = useState<number | null>(null);
  const { data, loading, error, refetch } = useFetch<Paginated<PostSummary>>(POSTS_PATH, {
    query: { status: filter, page, limit: 50, q: q || undefined },
  });

  const done = () => {
    void refetch();
    navigate([]);
  };

  if (route[0] === "new") return <PostEditor onDone={done} onCancel={() => navigate([])} />;
  if (route[0] === "edit" && route[1]) return <EditPost slug={route[1]} onDone={done} onCancel={() => navigate([])} />;

  const togglePublish = async (post: PostSummary) => {
    setBusyId(post.id);
    try {
      const next = post.status === "published" ? "draft" : "published";
      await updatePost(post.id, { status: next });
      toast.success(next === "published" ? "Article publié" : "Article repassé en brouillon", post.title);
    } catch (err) {
      toast.error("Action impossible", toApiError(err).message);
    } finally {
      setBusyId(null);
      await refetch();
    }
  };

  const remove = async (post: PostSummary) => {
    const ok = await confirmDialog({
      title: `Supprimer « ${post.title} » ?`,
      message: "L'article sera définitivement supprimé.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setBusyId(post.id);
    try {
      await deletePost(post.id);
      toast.success("Article supprimé");
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
    } finally {
      setBusyId(null);
      await refetch();
    }
  };

  return (
    <div className="flex h-full flex-col" data-testid="admin-posts">
      <SectionHeader
        title="Blog"
        subtitle={data ? `${data.total} article${data.total > 1 ? "s" : ""}` : undefined}
        actions={
          <Button
            variant="primary"
            icon={<Plus size={14} />}
            onClick={() => navigate(["new"])}
            data-testid="admin-post-new"
          >
            Nouvel article
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-3 px-6 pb-3">
        <SegmentedControl<Filter>
          label="Filtrer les articles"
          value={filter}
          onChange={(value) => {
            setFilter(value);
            setPage(1);
          }}
          options={[
            { value: "all", label: "Tous" },
            { value: "published", label: "Publiés" },
            { value: "draft", label: "Brouillons" },
          ]}
        />
        <div className="relative w-full max-w-60">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-white/60" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher"
            aria-label="Rechercher un article"
            maxLength={100}
            className="h-8 pl-8"
          />
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {loading && !data ? (
          <LoadingState />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            title="Aucun article"
            message="Rédigez votre premier article : il restera en brouillon tant que vous ne le publiez pas."
          />
        ) : data ? (
          <AppScroll className="px-6 pb-10">
            <ul className="flex flex-col gap-1.5" data-testid="admin-post-list">
              {data.items.map((post) => (
                <li
                  key={post.id}
                  className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3.5 py-2.5 hairline"
                  data-testid={`admin-post-row-${post.slug}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-[13.5px] font-medium text-white">
                      {post.title}
                      <Badge tone={post.status === "published" ? "success" : "warning"}>
                        {post.status === "published" ? "Publié" : "Brouillon"}
                      </Badge>
                    </p>
                    <p className="truncate text-[11.5px] text-white/60">
                      {post.publishedAt
                        ? formatShortDate(post.publishedAt)
                        : `Créé le ${formatShortDate(post.createdAt)}`}
                      {post.tags.length > 0 && ` · ${post.tags.map((t) => `#${t}`).join(" ")}`}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={post.status === "published" ? <EyeOff size={14} /> : <Eye size={14} />}
                    loading={busyId === post.id}
                    onClick={() => togglePublish(post)}
                    data-testid={`admin-post-toggle-${post.slug}`}
                  >
                    {post.status === "published" ? "Dépublier" : "Publier"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Modifier ${post.title}`}
                    onClick={() => navigate(["edit", post.slug])}
                    data-testid={`admin-post-edit-${post.slug}`}
                  >
                    <Pencil size={14} />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Supprimer ${post.title}`}
                    disabled={busyId === post.id}
                    onClick={() => remove(post)}
                    className="hover:!text-[#ff8a84]"
                    data-testid={`admin-post-delete-${post.slug}`}
                  >
                    <Trash2 size={14} />
                  </Button>
                </li>
              ))}
            </ul>
            {data.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-center gap-3">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Précédent
                </Button>
                <span className="text-[12px] text-white/60 tabular-nums">
                  {data.page} / {data.totalPages}
                </span>
                <Button size="sm" variant="ghost" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>
                  Suivant
                </Button>
              </div>
            )}
          </AppScroll>
        ) : null}
      </div>
    </div>
  );
}
