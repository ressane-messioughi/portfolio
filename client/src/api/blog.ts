import { apiFetch } from "@/lib/api";
import type { Post, PostInput } from "./types";

export const POSTS_PATH = "/api/blog/posts";
export const TAGS_PATH = "/api/blog/tags";
export const postPath = (slug: string) => `${POSTS_PATH}/${encodeURIComponent(slug)}`;

export function createPost(input: PostInput): Promise<Post> {
  return apiFetch<Post>(POSTS_PATH, { method: "POST", body: input });
}

export function updatePost(id: number, input: Partial<PostInput>): Promise<Post> {
  return apiFetch<Post>(`${POSTS_PATH}/${id}`, { method: "PATCH", body: input });
}

export function deletePost(id: number): Promise<void> {
  return apiFetch<void>(`${POSTS_PATH}/${id}`, { method: "DELETE" });
}
