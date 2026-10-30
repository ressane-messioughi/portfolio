import { useEffect, type CSSProperties } from "react";
import { Music, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { TRACKS_PATH } from "@/api/tracks";
import type { ItemsResponse, Track } from "@/api/types";
import { ResponsiveImage, Spinner, cn, variantsOf } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { useMusicStore } from "@/store/music";

const GREEN = "#2fd16b";

function time(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Cover({ track, className }: { track: Track | undefined; className?: string }) {
  if (track?.coverUrl) {
    return (
      <ResponsiveImage
        src={track.coverUrl}
        variants={variantsOf(track.imageVariants, track.coverUrl)}
        sizes="150px"
        className={cn("object-cover", className)}
        draggable={false}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn("grid place-items-center bg-[linear-gradient(135deg,#1f3d2b,#0f1a14)] text-[#2fd16b]", className)}
    >
      <Music className="h-[40%] w-[40%]" strokeWidth={1.6} />
    </span>
  );
}

const iconButton =
  "grid place-items-center rounded-full text-[#b3b3b3] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#2fd16b] disabled:opacity-30 disabled:hover:text-[#b3b3b3]";

/** Range stylé (progression, volume) : remplissage vert jusqu'à la valeur. */
function Slider({
  value,
  max,
  onChange,
  label,
  valueText,
  className,
  testId,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  valueText?: string;
  className?: string;
  testId?: string;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <input
      type="range"
      min={0}
      max={max || 1}
      step="any"
      value={Math.min(value, max || 1)}
      onChange={(event) => onChange(Number(event.target.value))}
      aria-label={label}
      aria-valuetext={valueText}
      data-testid={testId}
      className={cn("music-slider cursor-pointer appearance-none", className)}
      style={{ "--track": `linear-gradient(to right, ${GREEN} ${percent}%, #4d4d4d ${percent}%)` } as CSSProperties}
    />
  );
}

/** Progression : seul composant abonné à la position (plusieurs mises à jour par seconde). */
function Progress() {
  const position = useMusicStore((s) => s.position);
  const duration = useMusicStore((s) => s.duration);
  const seek = useMusicStore((s) => s.seek);
  return (
    <div className="flex w-full max-w-[520px] items-center gap-2 text-[11px] text-[#b3b3b3] tabular-nums">
      <span className="w-9 text-right">{time(position)}</span>
      <Slider
        value={position}
        max={duration}
        label="Position dans le morceau"
        valueText={`${time(position)} sur ${time(duration)}`}
        testId="music-progress"
        className="flex-1"
        onChange={seek}
      />
      <span className="w-9">{time(duration)}</span>
    </div>
  );
}

/** Musique : lecteur des morceaux importés par l'admin (GET /api/tracks), aucun service tiers. Lecteur global (F42). */
export default function MusicApp() {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<Track>>(TRACKS_PATH);
  const setTracks = useMusicStore((s) => s.setTracks);
  const tracks = useMusicStore((s) => s.tracks);
  const currentId = useMusicStore((s) => s.currentId);
  const playing = useMusicStore((s) => s.playing);
  const volume = useMusicStore((s) => s.volume);
  const muted = useMusicStore((s) => s.muted);
  const { play, toggle, next, previous, setVolume, setMuted } = useMusicStore.getState();

  useEffect(() => {
    if (data) setTracks(data.items);
  }, [data, setTracks]);

  const index = Math.max(
    0,
    tracks.findIndex((t) => t.id === currentId),
  );
  const current = tracks[index];
  const playAt = (i: number) => {
    const track = tracks[i];
    if (track) play(track.id);
  };

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const totalTime = tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0);

  return (
    <div className="@container flex h-full flex-col bg-[#121212] text-white" data-theme="dark" data-testid="music-app">
      <div className="min-h-0 flex-1 overflow-y-auto" role="region" aria-label="Bibliothèque" tabIndex={0}>
        <header className="flex items-end gap-5 bg-[linear-gradient(180deg,#1d6b3d_0%,#14341f_70%,#121212_100%)] px-6 pt-8 pb-6">
          <Cover
            track={current}
            className="h-[150px] w-[150px] shrink-0 rounded-[6px] shadow-[0_8px_30px_rgb(0_0_0/0.5)]"
          />
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-white/80">Playlist</p>
            <h1 className="mt-1 text-[34px] leading-none font-extrabold tracking-tight">Ma musique</h1>
            <p className="mt-3 text-[12.5px] text-white/75">
              {tracks.length} morceau{tracks.length > 1 ? "x" : ""}
              {totalTime > 0 && ` · ${Math.round(totalTime / 60)} min`}
            </p>
          </div>
        </header>
        <div className="flex items-center gap-4 px-6 py-4">
          <button
            type="button"
            onClick={() => (current ? toggle() : playAt(0))}
            disabled={tracks.length === 0}
            aria-label={playing ? "Pause" : "Lire la playlist"}
            className="grid h-12 w-12 place-items-center rounded-full bg-[#2fd16b] text-black shadow-[0_6px_16px_rgb(0_0_0/0.4)] outline-none hover:scale-105 hover:bg-[#3be27a] focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40 motion-reduce:hover:scale-100"
          >
            {playing ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" className="ml-0.5" />
            )}
          </button>
        </div>

        {loading && !data ? (
          <div className="grid place-items-center py-14">
            <Spinner />
          </div>
        ) : error && !data ? (
          <div className="py-12 text-center text-[13px] text-[#b3b3b3]">
            {error.message}
            <button type="button" onClick={() => void refetch()} className="mt-2 block w-full text-[#2fd16b]">
              Réessayer
            </button>
          </div>
        ) : tracks.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-[#b3b3b3]" data-testid="empty-state">
            <Music size={34} strokeWidth={1.3} aria-hidden="true" />
            <p className="text-[13px]">Aucun morceau pour le moment.</p>
          </div>
        ) : (
          <ol className="px-4 pb-6" aria-label="Morceaux">
            <li
              aria-hidden="true"
              className="mb-1 grid grid-cols-[32px_minmax(0,1fr)_56px] gap-3 border-b border-white/10 px-2 pb-2 text-[11.5px] tracking-wide text-[#b3b3b3] uppercase @[640px]:grid-cols-[32px_minmax(0,1.4fr)_minmax(0,1fr)_56px]"
            >
              <span className="text-right">#</span>
              <span>Titre</span>
              <span className="hidden @[640px]:block">Album</span>
              <span className="text-right">Durée</span>
            </li>
            {tracks.map((track, i) => {
              const active = track.id === currentId;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => (active ? toggle() : playAt(i))}
                    aria-current={active ? "true" : undefined}
                    data-testid="music-track"
                    data-track-id={track.id}
                    className={cn(
                      "group grid w-full grid-cols-[32px_minmax(0,1fr)_56px] items-center gap-3 rounded-[6px] px-2 py-1.5 text-left outline-none hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-[#2fd16b] @[640px]:grid-cols-[32px_minmax(0,1.4fr)_minmax(0,1fr)_56px]",
                      active && "bg-white/[0.06]",
                    )}
                  >
                    <span className="text-right text-[13px] text-[#b3b3b3] tabular-nums">
                      {active && playing ? (
                        <span className="text-[#2fd16b]">♪</span>
                      ) : (
                        <>
                          <span className="group-hover:hidden">{i + 1}</span>
                          <Play size={13} fill="currentColor" className="ml-auto hidden text-white group-hover:block" />
                        </>
                      )}
                    </span>
                    <span className="flex min-w-0 items-center gap-3">
                      <Cover track={track} className="h-10 w-10 shrink-0 rounded-[4px]" />
                      <span className="min-w-0">
                        <span className={cn("block truncate text-[14px]", active ? "text-[#2fd16b]" : "text-white")}>
                          {track.title}
                        </span>
                        <span className="block truncate text-[12.5px] text-[#b3b3b3]">{track.artist}</span>
                      </span>
                    </span>
                    <span className="hidden truncate text-[12.5px] text-[#b3b3b3] @[640px]:block">
                      {track.album ?? "—"}
                    </span>
                    <span className="text-right text-[12.5px] text-[#b3b3b3] tabular-nums">
                      {track.durationSec ? time(track.durationSec) : ""}
                    </span>
                    {active && playing && <span className="sr-only">, en lecture</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <footer
        className="grid h-[76px] shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-4 border-t border-white/[0.06] bg-[#181818] px-4 @[640px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]"
        data-testid="music-player"
        data-state={playing ? "playing" : "paused"}
        aria-label="Lecteur"
        role="group"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Cover track={current} className="h-12 w-12 shrink-0 rounded-[4px]" />
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-white">{current?.title ?? "Aucun morceau"}</p>
            <p className="truncate text-[11.5px] text-[#b3b3b3]">{current?.artist ?? ""}</p>
          </div>
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              className={cn(iconButton, "h-8 w-8")}
              onClick={previous}
              disabled={!current}
              aria-label="Morceau précédent"
              data-testid="music-previous"
            >
              <SkipBack size={17} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={() => (current ? toggle() : playAt(0))}
              disabled={tracks.length === 0}
              aria-label={playing ? "Pause" : "Lecture"}
              data-testid="music-toggle"
              className="grid h-9 w-9 place-items-center rounded-full bg-white text-black outline-none hover:scale-105 focus-visible:ring-2 focus-visible:ring-[#2fd16b] disabled:opacity-40 motion-reduce:hover:scale-100"
            >
              {playing ? (
                <Pause size={16} fill="currentColor" />
              ) : (
                <Play size={16} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            <button
              type="button"
              className={cn(iconButton, "h-8 w-8")}
              onClick={next}
              disabled={!current || index >= tracks.length - 1}
              aria-label="Morceau suivant"
              data-testid="music-next"
            >
              <SkipForward size={17} fill="currentColor" />
            </button>
          </div>
          <Progress />
        </div>
        <div className="hidden items-center justify-end gap-2 @[640px]:flex">
          <button
            type="button"
            className={cn(iconButton, "h-7 w-7")}
            onClick={() => setMuted(!muted)}
            aria-label={muted ? "Réactiver le son" : "Couper le son"}
            aria-pressed={muted}
          >
            <VolumeIcon size={17} />
          </button>
          <Slider
            value={muted ? 0 : volume}
            max={1}
            label="Volume"
            valueText={`${Math.round((muted ? 0 : volume) * 100)} %`}
            testId="music-volume"
            className="w-[110px]"
            onChange={setVolume}
          />
        </div>
      </footer>
    </div>
  );
}
