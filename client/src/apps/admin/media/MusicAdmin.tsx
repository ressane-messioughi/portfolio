import { createTrack, deleteTrack, reorderTracks, TRACKS_PATH, updateTrack } from "@/api/tracks";
import type { Track } from "@/api/types";
import { MediaLibraryAdmin, type MediaDraft, type MediaLibraryConfig } from "./MediaLibraryAdmin";

const toInput = (d: MediaDraft) => ({
  title: d.title.trim(),
  artist: d.artist.trim(),
  album: d.album.trim() || null,
  url: d.url,
  coverUrl: d.imageUrl,
  durationSec: d.durationSec,
  published: d.published,
});

const minutes = (s: number | null) => (s ? ` · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");

const config: MediaLibraryConfig<Track> = {
  testId: "admin-section-musique",
  title: "Musique",
  subtitle: "Morceaux de l'app Musique : importez vos fichiers audio et leur pochette.",
  path: TRACKS_PATH,
  kind: "audio",
  noun: "morceau",
  nounPlural: "morceaux",
  imageLabel: "Pochette",
  withArtist: true,
  imageOf: (track) => track.coverUrl,
  subtitleOf: (track) => `${track.artist}${track.album ? ` · ${track.album}` : ""}${minutes(track.durationSec)}`,
  toDraft: (track) => ({
    title: track.title,
    artist: track.artist,
    album: track.album ?? "",
    url: track.url,
    imageUrl: track.coverUrl,
    published: track.published,
    durationSec: track.durationSec,
  }),
  create: (d) => createTrack(toInput(d)),
  update: (id, d) => updateTrack(id, toInput(d)),
  remove: deleteTrack,
  reorder: reorderTracks,
};

/** Admin > Musique (API v1.7.1 §6 septies). */
export function MusicAdmin() {
  return (
    <MediaLibraryAdmin config={config} toPublishPatch={(track, published) => updateTrack(track.id, { published })} />
  );
}
