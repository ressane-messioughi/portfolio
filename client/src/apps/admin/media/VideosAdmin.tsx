import { createVideo, deleteVideo, reorderVideos, updateVideo, VIDEOS_PATH } from "@/api/videos";
import type { Video } from "@/api/types";
import { MediaLibraryAdmin, type MediaLibraryConfig } from "./MediaLibraryAdmin";

const config: MediaLibraryConfig<Video> = {
  testId: "admin-section-videos",
  title: "Vidéos",
  subtitle: "Bibliothèque de QuickTime Player : seules les vidéos publiées sont visibles.",
  path: VIDEOS_PATH,
  kind: "video",
  noun: "vidéo",
  nounPlural: "vidéos",
  imageLabel: "Image d'aperçu (poster)",
  imageOf: (video) => video.posterUrl,
  subtitleOf: (video) => decodeURIComponent(video.url.split("/").pop() ?? video.url),
  toDraft: (video) => ({
    title: video.title,
    artist: "",
    album: "",
    url: video.url,
    imageUrl: video.posterUrl,
    published: video.published,
    durationSec: null,
  }),
  create: (d) => createVideo({ title: d.title.trim(), url: d.url, posterUrl: d.imageUrl, published: d.published }),
  update: (id, d) =>
    updateVideo(id, { title: d.title.trim(), url: d.url, posterUrl: d.imageUrl, published: d.published }),
  remove: deleteVideo,
  reorder: reorderVideos,
};

/** Admin > Vidéos (API v1.7 §6 sexies). */
export function VideosAdmin() {
  return (
    <MediaLibraryAdmin config={config} toPublishPatch={(video, published) => updateVideo(video.id, { published })} />
  );
}
