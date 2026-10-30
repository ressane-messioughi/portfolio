import { create } from "zustand";
import { TRACKS_PATH } from "@/api/tracks";
import type { ItemsResponse, Track } from "@/api/types";
import { apiFetch, assetUrl } from "@/lib/api";
import { toast } from "./toasts";

/**
 * Lecteur audio global (F42, v1.8) : un seul `<audio>` hors de l'arbre React, partagé par l'app Musique
 * et l'action Terminal `music` ; la lecture continue fenêtre fermée.
 */
type MusicState = {
  tracks: Track[];
  loaded: boolean;
  currentId: number | null;
  playing: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  setTracks: (tracks: Track[]) => void;
  play: (id?: number) => void;
  toggle: () => void;
  pause: () => void;
  stop: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
};

let audio: HTMLAudioElement | null = null;
let loading: Promise<ItemsResponse<Track>> | null = null;

function element(): HTMLAudioElement {
  if (audio) return audio;
  const el = new Audio();
  el.preload = "metadata";
  const set = useMusicStore.setState;
  el.addEventListener("play", () => set({ playing: true }));
  el.addEventListener("pause", () => set({ playing: false }));
  el.addEventListener("timeupdate", () => set({ position: el.currentTime }));
  el.addEventListener("loadedmetadata", () => {
    if (Number.isFinite(el.duration)) set({ duration: el.duration });
  });
  el.addEventListener("ended", () => {
    const { tracks, currentId, next } = useMusicStore.getState();
    if (tracks.findIndex((t) => t.id === currentId) < tracks.length - 1) next();
  });
  audio = el;
  return el;
}

/** Un refus du navigateur (lecture automatique bloquée) laisse simplement le lecteur en pause. */
async function start(el: HTMLAudioElement): Promise<void> {
  try {
    await el.play();
  } catch {
    // L'événement « play » n'arrive pas : l'état reste « en pause ».
  }
}

const publishedOnly = (tracks: Track[]) => tracks.filter((t) => t.published !== false);

export const useMusicStore = create<MusicState>()((set, get) => ({
  tracks: [],
  loaded: false,
  currentId: null,
  playing: false,
  position: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  setTracks: (tracks) => {
    const list = publishedOnly(tracks);
    const previous = get().tracks;
    if (!get().loaded || list.length !== previous.length || list.some((t, i) => t !== previous[i]))
      set({ tracks: list, loaded: true });
  },
  play: (id) => {
    const { tracks, currentId } = get();
    const track = tracks.find((t) => t.id === (id ?? currentId)) ?? (id === undefined ? tracks[0] : undefined);
    if (!track) return;
    const el = element();
    el.volume = get().volume;
    el.muted = get().muted;
    if (track.id !== currentId || !el.src) {
      el.src = assetUrl(track.url);
      set({ currentId: track.id, position: 0, duration: track.durationSec ?? 0 });
    }
    void start(el);
  },
  toggle: () => {
    if (audio && !audio.paused) audio.pause();
    else get().play();
  },
  pause: () => audio?.pause(),
  stop: () => {
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    set({ position: 0 });
  },
  next: () => {
    const { tracks, currentId } = get();
    const index = tracks.findIndex((t) => t.id === currentId);
    const target = tracks[index + 1];
    if (target) get().play(target.id);
  },
  previous: () => {
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const { tracks, currentId } = get();
    const index = tracks.findIndex((t) => t.id === currentId);
    const target = tracks[Math.max(0, index - 1)];
    if (target) get().play(target.id);
  },
  seek: (seconds) => {
    if (audio) audio.currentTime = seconds;
    set({ position: seconds });
  },
  setVolume: (volume) => {
    if (audio) {
      audio.volume = volume;
      audio.muted = volume === 0;
    }
    set({ volume, muted: volume === 0 });
  },
  setMuted: (muted) => {
    if (audio) audio.muted = muted;
    set({ muted });
  },
}));

/** Charge les pistes publiées une seule fois (requêtes concurrentes partagées). */
export async function ensureTracks(): Promise<Track[]> {
  const state = useMusicStore.getState();
  if (state.loaded) return state.tracks;
  loading ??= apiFetch<ItemsResponse<Track>>(TRACKS_PATH, { auth: false });
  try {
    const data = await loading;
    useMusicStore.getState().setTracks(data.items);
  } finally {
    loading = null;
  }
  return useMusicStore.getState().tracks;
}

/** Minuscules sans accents. */
const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Recherche (API §6 quater, `music.track`) : titre, puis artiste, puis identifiant numérique. */
export function findTrack(tracks: Track[], query: string): Track | undefined {
  const q = fold(query);
  if (!q) return undefined;
  return (
    tracks.find((t) => fold(t.title) === q) ??
    tracks.find((t) => fold(t.title).includes(q)) ??
    tracks.find((t) => fold(t.artist).includes(q)) ??
    (/^\d+$/.test(q) ? tracks.find((t) => t.id === Number(q)) : undefined)
  );
}

export type MusicOp = "play" | "pause" | "toggle" | "next" | "prev" | "stop";

/** Notification « ♪ Titre — Artiste » de la piste en cours. */
function announce(): void {
  const { tracks, currentId } = useMusicStore.getState();
  const track = tracks.find((t) => t.id === currentId);
  if (track) toast.info(`♪ ${track.title} — ${track.artist}`);
}

/**
 * Exécute une opération du lecteur global (Terminal). Renvoie le message d'erreur éventuel
 * (`Aucun morceau trouvé : …`) ou null.
 */
export async function runMusicOp(op: MusicOp, track?: string): Promise<string | null> {
  let tracks: Track[];
  try {
    tracks = await ensureTracks();
  } catch {
    return "Bibliothèque musicale indisponible.";
  }
  const store = useMusicStore.getState();
  if (op === "play" && track) {
    const found = findTrack(tracks, track);
    if (!found) return `Aucun morceau trouvé : ${track}`;
    store.play(found.id);
    announce();
    return null;
  }
  if (!tracks.length) return "Aucun morceau pour le moment.";
  const before = store.currentId;
  if (op === "play") store.play();
  else if (op === "toggle") store.toggle();
  else if (op === "pause") store.pause();
  else if (op === "stop") store.stop();
  else if (op === "next") store.next();
  else store.previous();
  if (op === "play" || ((op === "next" || op === "prev") && useMusicStore.getState().currentId !== before)) announce();
  return null;
}
